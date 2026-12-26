import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  Client,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client';
import {
  normalize,
  totals,
  compare,
  search,
  today,
  shiftDay,
} from '../src/analysis/transactions.js';
import { subscriptions } from '../src/analysis/subscriptions.js';
import { testConfig, apiToken, startTestApp } from './helpers.js';

const debit = (date: string, chargedAmount = -30) => ({
  description: '  מוּסיקה  Plus ',
  chargedAmount,
  chargedCurrency: 'ILS',
  status: 'completed',
  date,
  category: 'Music',
});
test('Jerusalem dates, charged amounts, credits, installments and Hebrew search', () => {
  const data = normalize(
    [
      {
        txns: [
          debit('2026-01-31T23:00:00Z', -0.1),
          debit('2026-02-12', -0.2),
          debit('2026-02-27', 0.25),
          { ...debit('2026-02-01'), status: 'pending' },
          debit('2026-03-01'),
          debit('bad'),
          {
            ...debit('2025-12-01'),
            processedDate: '2026-02-05',
            type: 'installments',
            chargedCurrency: 'USD',
            originalAmount: -500,
          },
        ],
      },
    ],
    '2026-02-01',
    '2026-02-28',
  );
  assert.equal(data.pending, 1);
  assert.equal(data.skipped, 1);
  const groups = totals(data.rows);
  assert.equal(groups[0]?.debits, 0.3);
  assert.equal(groups[0]?.netFlow, -0.05);
  assert.equal(groups[1]?.debits, 30);
  const found = search(data.rows, 'מוסיקה plus', 2);
  assert.equal(found.matchCount, 4);
  assert.equal(found.matches.length, 2);
  assert.equal(
    compare(data.rows, '2026-02-01', '2026-02-10').changes[0]?.percent,
    100,
  );
});
test('subscription candidates use independent cards, skip installments and exclude overdue costs', () => {
  const txns = [
    debit('2026-01-31'),
    debit('2026-02-28'),
    debit('2026-03-31', -35),
  ];
  const rows = normalize(
    [
      { txns },
      { txns: txns.map((t) => ({ ...t, type: 'installments' })) },
      { txns: txns.slice(1) },
    ],
    '2026-01-01',
    '2026-04-01',
  ).rows;
  const result = subscriptions(rows, '2026-04-01');
  assert.equal(result.candidates.length, 1);
  assert.equal(result.candidates[0]?.estimatedNextCharge, '2026-04-30');
  assert.equal(result.candidates[0]?.priceChange, 5);
  assert.deepEqual(result.estimatedCosts, [
    { currency: 'ILS', monthly: 35, annual: 420 },
  ]);
  assert.deepEqual(subscriptions(rows, '2026-06-01').estimatedCosts, []);
  for (const [cadence, dates] of Object.entries({
    weekly: ['2026-01-05', '2026-01-12', '2026-01-19'],
    quarterly: ['2026-01-01', '2026-04-01', '2026-07-01'],
    annual: ['2025-01-01', '2026-01-01'],
  })) {
    const entries = normalize(
      [{ txns: dates.map((d) => debit(d)) }],
      '2025-01-01',
      '2026-12-31',
    ).rows;
    assert.equal(
      subscriptions(entries, dates.at(-1)!).candidates[0]?.cadence,
      cadence,
    );
  }
});
test('five MCP reports use fresh data, reject invalid periods and omit raw fields', async () => {
  const now = today(),
    startDate = shiftDay(now, -90);
  const profileId = 'mizrahi';
  let count = 0;
  const config = testConfig();
  config.profiles.push({
    ...config.profiles[0]!,
    id: 'second',
    company: 'max',
  });
  const app = await startTestApp(config, async () => {
    count++;
    return {
      success: true,
      accounts: [
        {
          balance: 120,
          currency: 'ILS',
          accountNumber: 'private-number',
          txns: [0, -30, -60].map((days) => ({
            ...debit(shiftDay(now, days)),
            memo: 'private-memo',
          })),
        },
      ],
    };
  });
  const client = new Client({ name: 'reports', version: '1' });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL(app.base + '/mcp'), {
        requestInit: { headers: { authorization: 'Bearer ' + apiToken } },
      }),
    );
    const call = async (name: string, args: Record<string, unknown>) => {
      const result = await client.callTool({ name, arguments: args });
      assert.doesNotMatch(
        JSON.stringify(result),
        /private-number|private-memo/,
      );
      return result;
    };
    assert.ok(
      (
        await call('get_financial_overview', {
          startDate,
          profileIds: [profileId, 'missing'],
        })
      ).isError,
    );
    assert.ok(
      (
        await call('compare_periods', {
          profileId,
          startDate,
          previousStartDate: startDate,
          previousEndDate: startDate,
        })
      ).isError,
    );
    assert.equal(count, 0);
    const overview = await call('get_financial_overview', {
      profileIds: [profileId, 'second'],
      startDate,
    });
    assert.match(JSON.stringify(overview), /reportedBalances/);
    const data = JSON.parse((overview.content as { text: string }[])[0]!.text);
    for (const report of data.reports) {
      assert.equal(
        Date.parse(report.useBy) - Date.parse(report.fetchedAt),
        900_000,
      );
      assert.match(report.handling, /current request/);
    }
    assert.match(JSON.stringify(overview), /credit_card/);
    assert.match(JSON.stringify(overview), /settlement/);
    assert.equal(count, 2);
    const common = { profileId, startDate };
    const summary = await call('get_spending_summary', common);
    assert.match(JSON.stringify(summary), /debits/);
    assert.doesNotMatch(JSON.stringify(summary), /Plus|reportedBalances/);
    assert.match(
      JSON.stringify(
        await call('compare_periods', {
          profileId,
          startDate: shiftDay(now, -35),
          previousStartDate: startDate,
          previousEndDate: shiftDay(now, -36),
        }),
      ),
      /debitChange/,
    );
    assert.match(
      JSON.stringify(await call('detect_subscriptions', { profileId })),
      /monthlyEquivalent/,
    );
    assert.match(
      JSON.stringify(
        await call('search_transactions', { ...common, query: 'PLUS' }),
      ),
      /matchCount/,
    );
    assert.equal(count, 6);
    assert.equal(app.audit.snapshot().counts.tools, 6);
  } finally {
    await client.close();
    await app.close();
  }
});
