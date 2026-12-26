import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import { once } from 'node:events';
import { createAuditStore } from '../src/audit.js';
import { transportSecurity } from '../src/http-security.js';
import { apiToken, ownerKey, startTestApp, testConfig } from './helpers.js';

test('anonymous floods do not lock out the owner, authenticated MCP, or health checks', async () => {
  const app = await startTestApp();
  try {
    const form = await app.request('/monitor/login');
    const csrf = (await form.text()).match(/name="csrf" value="([^"]+)"/)![1]!;
    for (let i = 0; i < 11; i++) {
      const r = await app.request('/monitor/login', { method: 'POST' });
      assert.equal(r.status, i < 10 ? 403 : 429);
      await r.text();
    }
    const login = await app.request('/monitor/login', {
      method: 'POST',
      headers: {
        origin: 'https://finance.example',
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ ownerKey, csrf }),
    });
    assert.equal(login.status, 303);
    for (let i = 0; i < 121; i++) {
      const r = await app.request('/mcp');
      await r.text();
    }
    assert.equal((await app.request('/healthz')).status, 200);
    assert.equal((await app.request('/monitor')).status, 200);
    assert.equal(
      (
        await app.request('/mcp', {
          headers: { authorization: `Bearer ${apiToken}` },
        })
      ).status,
      405,
    );
  } finally {
    await app.close();
  }
});

test('anonymous summaries retain counts, expire, and cannot evict owner events', () => {
  let now = Date.now();
  const store = createAuditStore(':memory:', () => now);
  try {
    store.record({
      event: 'monitor_login',
      actor: 'owner',
      outcome: 'success',
    });
    for (let i = 0; i < 20_000; i++)
      store.record({
        event: 'mcp_request',
        outcome: 'denied',
        status: 429,
        reason: 'rate_limit',
      });
    let s = store.snapshot();
    assert.equal(s.counts.requests, 20_000);
    assert.equal(s.events.filter((e) => e.actor === 'anonymous').length, 1);
    for (let i = 0; i < 2_010; i++) {
      now += 60_000;
      store.record({ event: 'mcp_request', outcome: 'denied' });
    }
    assert.equal(store.snapshot('monitor_login').events.length, 1);
    const all = store.snapshot();
    assert.ok(all.events.length <= 100);
    now += 31 * 86400_000;
    assert.equal(store.snapshot().events.length, 0);
  } finally {
    store.close();
  }
});

test('transport accepts forwarding metadata only from the configured tunnel and blocks insecure forms', async () => {
  const app = express();
  app.use(
    transportSecurity({ ...testConfig(), trustedProxyIps: ['127.0.0.1'] }),
  );
  app.all('/monitor/login', (_req, res) => res.send('private form'));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const headers = {
      'cf-connecting-ip': '203.0.113.10',
      'x-forwarded-proto': 'http',
    };
    const insecure = await fetch(base + '/monitor/login', {
      headers,
      redirect: 'manual',
    });
    assert.equal(insecure.status, 308);
    assert.equal(
      insecure.headers.get('location'),
      'https://finance.example/monitor/login',
    );
    assert.doesNotMatch(await insecure.text(), /private form/);
    assert.equal(
      (await fetch(base + '/monitor/login', { method: 'POST', headers }))
        .status,
      403,
    );
    const secure = await fetch(base + '/monitor/login', {
      headers: { ...headers, 'x-forwarded-proto': 'https' },
    });
    assert.equal(secure.status, 200);
    assert.equal(
      secure.headers.get('strict-transport-security'),
      'max-age=31536000',
    );
    assert.equal(
      (
        await fetch(base + '/monitor/login', {
          headers: { 'x-forwarded-proto': 'https' },
        })
      ).status,
      400,
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  const normal = await startTestApp();
  try {
    assert.equal(
      (
        await normal.request('/healthz', {
          headers: {
            'x-forwarded-proto': 'http',
            'cf-connecting-ip': 'not-an-ip',
          },
        })
      ).status,
      200,
    );
  } finally {
    await normal.close();
  }
});
