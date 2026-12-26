import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, writeFileSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request as httpRequest } from 'node:http';
import { loadConfig } from '../src/config.js';
import { hashSecret, matchesSecret } from '../src/security.js';
import { createOAuthStore } from '../src/oauth-store.js';
import { apiToken, startTestApp, testConfig } from './helpers.js';

test('secret comparison rejects absent, wrong and oversized tokens', () => {
  const digest = hashSecret(apiToken);
  assert.equal(matchesSecret(apiToken, digest), true);
  for (const input of [undefined, '', 'wrong', 'x'.repeat(513), {}])
    assert.equal(matchesSecret(input, digest), false);
});

test('env config rejects loose permissions, duplicate profiles, and unsafe public URLs', () => {
  const dir = mkdtempSync(join(tmpdir(), 'finance-config-'));
  const path = join(dir, 'finance.env');
  const config = testConfig();
  const content = (profiles: unknown) =>
    `OWNER_KEY_SHA256=${config.ownerKeyHash}\nMCP_TOKEN_SHA256=${config.apiTokenHash}\nCOOKIE_KEY=${config.cookieKey}\nOAUTH_CLIENTS_JSON='${JSON.stringify(config.clients)}'\nBANK_PROFILES_JSON='${JSON.stringify(profiles)}'\n`;
  try {
    writeFileSync(path, content(config.profiles), { mode: 0o600 });
    assert.equal(
      loadConfig({
        SETTINGS_FILE: join(dir, 'settings.json'),
        SECRETS_FILE: path,
      }).profiles.length,
      1,
    );
    assert.throws(() =>
      loadConfig({
        SETTINGS_FILE: join(dir, 'settings.json'),
        SECRETS_FILE: path,
        PUBLIC_URL: 'http://finance.example',
      }),
    );
    chmodSync(path, 0o644);
    assert.throws(
      () =>
        loadConfig({
          SETTINGS_FILE: join(dir, 'settings.json'),
          SECRETS_FILE: path,
        }),
      /0600/,
    );
    chmodSync(path, 0o600);
    writeFileSync(path, content([...config.profiles, ...config.profiles]));
    assert.throws(() =>
      loadConfig({
        SETTINGS_FILE: join(dir, 'settings.json'),
        SECRETS_FILE: path,
      }),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('HTTP protects MCP before parsing, blocks origins/hosts/query tokens, and limits bodies', async () => {
  const app = await startTestApp();
  try {
    const missing = await app.request('/mcp', {
      method: 'POST',
      body: 'not-json',
    });
    assert.equal(missing.status, 401);
    assert.match(missing.headers.get('www-authenticate')!, /resource_metadata/);
    assert.equal(
      (
        await app.request('/mcp', {
          method: 'POST',
          headers: { authorization: 'Bearer wrong' },
        })
      ).status,
      401,
    );
    assert.equal((await app.request('/mcp?access_token=secret')).status, 400);
    const badHostStatus = await new Promise<number | undefined>(
      (resolve, reject) => {
        const request = httpRequest(
          `${app.base}/healthz`,
          { headers: { host: 'attacker.example' } },
          (response) => {
            response.resume();
            resolve(response.statusCode);
          },
        );
        request.on('error', reject);
        request.end();
      },
    );
    assert.equal(badHostStatus, 403);
    assert.equal(
      (
        await app.request('/healthz', {
          headers: { origin: 'https://attacker.example' },
        })
      ).status,
      403,
    );
    const oversized = await app.request('/mcp', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${apiToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ data: 'a'.repeat(20_000) }),
    });
    assert.equal(oversized.status, 413);
    const metadata = await app.request(
      '/.well-known/oauth-protected-resource/mcp',
    );
    assert.equal(
      (await metadata.json()).resource,
      'https://finance.example/mcp',
    );
    assert.equal(metadata.headers.get('cache-control'), 'no-store');
  } finally {
    await app.close();
  }
});

test('OAuth storage enforces expiry, consumption, model separation and grant revocation', async () => {
  const factory = createOAuthStore();
  const access = factory('AccessToken');
  const refresh = factory('RefreshToken');
  await access.upsert('a', { grantId: 'g', uid: 'u' }, 60);
  await refresh.upsert('r', { grantId: 'g' }, 60);
  await access.upsert('expired', {}, -1);
  assert.equal(await access.find('expired'), undefined);
  assert.equal(await refresh.find('a'), undefined);
  assert.equal((await access.findByUid('u'))?.grantId, 'g');
  await access.consume('a');
  assert.equal(typeof (await access.find('a'))?.consumed, 'number');
  await refresh.revokeByGrantId('g');
  assert.equal(await access.find('a'), undefined);
  assert.equal(await refresh.find('r'), undefined);
});
