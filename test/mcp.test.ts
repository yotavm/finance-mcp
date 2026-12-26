import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  Client,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client';
import { createBankService, scrapeInput } from '../src/mcp.js';
import { runScraper, type ScrapeResult } from '../src/scrape.js';
import { apiToken, startTestApp, testConfig } from './helpers.js';

const input = {
  profileId: 'mizrahi',
  startDate: new Date().toISOString().slice(0, 10),
};
test('MCP client initializes, lists tools and retrieves data without exposing credentials', async () => {
  const app = await startTestApp(testConfig(), async () => ({
    success: true,
    accounts: [{ accountNumber: '123', txns: [] }],
    debug: {
      phase: 'login',
      elapsedMs: 1,
      timeline: [],
      screenshotStatus: 'captured',
      screenshot: 'cHJpdmF0ZQ==',
    },
  }));
  const client = new Client({ name: 'integration-test', version: '1.0' });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${app.base}/mcp`), {
        requestInit: { headers: { authorization: `Bearer ${apiToken}` } },
      }),
    );
    const tools = await client.listTools();
    assert.deepEqual(
      tools.tools.map((t) => t.name),
      [
        'list_bank_profiles',
        'get_profile_info',
        'get_bank_transactions',
        'get_financial_overview',
        'get_spending_summary',
        'compare_periods',
        'detect_subscriptions',
        'search_transactions',
      ],
    );
    for (const tool of tools.tools)
      assert.match(
        tool.description ?? '',
        /current request.*15 minutes.*Do not store/,
      );
    const profiles = await client.callTool({
      name: 'list_bank_profiles',
      arguments: {},
    });
    assert.match(JSON.stringify(profiles), /mizrahi/);
    assert.doesNotMatch(
      JSON.stringify(profiles),
      /private-user|private-password|credentials/,
    );
    const result = await client.callTool({
      name: 'get_bank_transactions',
      arguments: input,
    });
    assert.equal(result.isError, false);
    assert.match(JSON.stringify(result), /accountNumber/);
    const data = JSON.parse((result.content as { text: string }[])[0]!.text);
    assert.equal(Date.parse(data.useBy) - Date.parse(data.fetchedAt), 900_000);
    assert.match(data.handling, /Do not store/);
    assert.doesNotMatch(JSON.stringify(result), /debug|screenshot|cHJpdmF0ZQ/);
  } finally {
    await client.close();
    await app.close();
  }
});

test('inputs reject impossible dates, old/future dates, unknown fields and profile traversal', () => {
  assert.equal(scrapeInput.safeParse(input).success, true);
  const israelToday = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem',
  }).format(new Date());
  assert.equal(
    scrapeInput.safeParse({ ...input, startDate: israelToday }).success,
    true,
  );
  for (const startDate of [
    '2026-02-30',
    '2020-01-01',
    '2999-01-01',
    'not-date',
  ]) {
    assert.equal(scrapeInput.safeParse({ ...input, startDate }).success, false);
  }
  assert.equal(
    scrapeInput.safeParse({ ...input, profileId: '../other' }).success,
    false,
  );
  assert.equal(
    scrapeInput.safeParse({ ...input, password: 'secret' }).success,
    false,
  );
});

test('one scrape at a time, cooldown after failed login, and unknown profiles never start a worker', async () => {
  let release!: (value: ScrapeResult) => void;
  let calls = 0;
  const service = createBankService(testConfig(), async () => {
    calls++;
    return await new Promise((resolve) => {
      release = resolve;
    });
  });
  const signal = new AbortController().signal;
  const first = service.scrape(input, signal);
  assert.deepEqual(await service.scrape(input, signal), {
    success: false,
    error: 'SCRAPER_BUSY',
  });
  release({ success: false, error: 'INVALID_PASSWORD' });
  await first;
  assert.deepEqual(await service.scrape(input, signal), {
    success: false,
    error: 'COOLDOWN_WAIT_60_SECONDS',
  });
  await service.scrape({ ...input, profileId: 'unknown' }, signal);
  assert.equal(calls, 1);
});

test('worker failure and deadline return safe errors without bank login', async () => {
  const config = testConfig();
  const result = await runScraper(
    config.profiles[0]!,
    input.startDate,
    '/does-not-exist',
    new AbortController().signal,
  );
  assert.deepEqual(result, { success: false, error: 'BROWSER_START_FAILED' });
  const timed = await runScraper(
    config.profiles[0]!,
    input.startDate,
    '/does-not-exist',
    new AbortController().signal,
    1,
  );
  assert.deepEqual(timed, { success: false, error: 'TIMEOUT' });
  const partial = await runScraper(
    config.profiles[0]!,
    input.startDate,
    '/does-not-exist',
    new AbortController().signal,
    1,
    true,
  );
  assert.equal(partial.debug?.outcome, 'timeout');
  assert.equal(partial.debug?.events?.at(-1)?.event, 'WORKER_STOPPED');
});

test('source discovery uses the provider without logging in or trusting profile labels', async () => {
  const config = testConfig();
  config.profiles.push(
    {
      id: 'bank-label',
      company: 'max',
      displayName: 'Checking',
      credentials: { username: 'fake', password: 'fake' },
    },
    {
      id: 'benefits',
      company: 'behatsdaa',
      credentials: { id: 'fake', password: 'fake' },
    },
  );
  let attempts = 0;
  const app = await startTestApp(config, async () => {
    attempts++;
    return { success: false, error: 'SCRAPE_FAILED' };
  });
  const client = new Client({ name: 'source-test', version: '1' });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL(app.base + '/mcp'), {
        requestInit: { headers: { authorization: 'Bearer ' + apiToken } },
      }),
    );
    const list = await client.callTool({
      name: 'list_bank_profiles',
      arguments: {},
    });
    for (const [profileId, sourceType] of [
      ['mizrahi', 'bank'],
      ['bank-label', 'credit_card'],
      ['benefits', 'benefits'],
    ] as const) {
      const info = await client.callTool({
        name: 'get_profile_info',
        arguments: { profileId },
      });
      assert.equal(info.isError, false);
      for (const result of [info, list]) {
        const content = (result.content as { text: string }[])[0]!.text;
        assert.ok(content.includes('"sourceType":"' + sourceType + '"'));
        assert.doesNotMatch(
          content,
          /private-user|private-password|credentials|accountNumber/,
        );
      }
    }
    const invalid = await client.callTool({
      name: 'get_profile_info',
      arguments: { profileId: 'missing' },
    });
    assert.equal(invalid.isError, true);
    assert.equal(attempts, 0);
    assert.equal(app.audit.snapshot().counts.scrapeErrors, 0);
  } finally {
    await client.close();
    await app.close();
  }
});
