import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  Client,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client';
import { createAuditStore } from '../src/audit.js';
import { apiToken, ownerKey, startTestApp } from './helpers.js';

test('audit metadata persists, has bounded retention, and rejects arbitrary sensitive data', () => {
  const dir = mkdtempSync(join(tmpdir(), 'finance-audit-'));
  const path = join(dir, 'audit.sqlite');
  let now = Date.now();
  let store = createAuditStore(path, () => now);
  try {
    assert.equal(
      store.record({ event: 'mcp_request', outcome: 'success', actor: 'api' }),
      true,
    );
    store.close();
    store = createAuditStore(path, () => now);
    assert.equal(store.snapshot().counts.requests, 1);
    assert.equal(statSync(path).mode & 0o777, 0o600);
    assert.equal(
      store.record({
        event: 'mcp_request',
        outcome: 'error',
        ...{ payload: 'private-password' },
      }),
      false,
    );
    assert.doesNotMatch(JSON.stringify(store.snapshot()), /private-password/);
    now += 31 * 86400_000;
    assert.equal(store.snapshot().events.length, 0);
    store.close();
    store = createAuditStore(':memory:', () => now);
    for (let i = 0; i < 10_002; i++)
      store.record({ event: 'mcp_request', outcome: 'success', actor: 'api' });
    assert.equal(store.snapshot().counts.requests, 8_000);
    const first = store.snapshot().events;
    const older = store.snapshot(undefined, first.at(-1)!.id).events;
    assert.equal(older.length, 100);
    assert.ok(older[0]!.id < first.at(-1)!.id);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('monitor requires owner key and CSRF; rotates secure sessions and invalidates logout', async () => {
  const app = await startTestApp();
  try {
    const unauthorized = await app.request('/monitor', {
      headers: { authorization: `Bearer ${apiToken}` },
    });
    assert.equal(unauthorized.status, 303);
    assert.equal(unauthorized.headers.get('location'), '/monitor/login');
    const integrations = await app.request('/monitor/integrations');
    assert.equal(integrations.status, 303);
    assert.equal(integrations.headers.get('location'), '/monitor/login');
    const login = await app.request('/monitor/login');
    assert.equal(login.headers.get('referrer-policy'), 'same-origin');
    assert.match(login.headers.get('set-cookie')!, /HttpOnly/);
    assert.match(login.headers.get('set-cookie')!, /Secure/);
    assert.match(login.headers.get('set-cookie')!, /SameSite=Strict/);
    const oldCookie = login.headers.getSetCookie()[0]!.split(';')[0]!;
    const csrf = /name="csrf" value="([^"]+)"/.exec(await login.text())![1]!;
    const attempt = (key: string, nonce = csrf) =>
      app.request('/monitor/login', {
        method: 'POST',
        headers: {
          origin: 'https://finance.example',
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ ownerKey: key, csrf: nonce }),
      });
    assert.equal((await attempt(ownerKey, 'wrong-csrf')).status, 403);
    assert.equal((await attempt(apiToken)).status, 403);
    const accepted = await attempt(ownerKey);
    assert.equal(accepted.status, 303);
    const newCookie = accepted.headers.getSetCookie()[0]!.split(';')[0]!;
    assert.notEqual(oldCookie, newCookie);
    assert.equal(
      (
        await fetch(`${app.base}/monitor`, {
          headers: { cookie: oldCookie },
          redirect: 'manual',
        })
      ).status,
      303,
    );
    const page = await app.request('/monitor');
    assert.equal(page.status, 200);
    assert.equal(page.headers.get('cache-control'), 'no-store');
    const html = await page.text();
    assert.match(html, /Usage &amp; security/);
    assert.doesNotMatch(
      html,
      /private-user|private-password|test-owner-key|test-api-token/,
    );
    const logoutCsrf = /name="csrf" value="([^"]+)"/.exec(html)![1]!;
    const logout = await app.request('/monitor/logout', {
      method: 'POST',
      headers: {
        origin: 'https://finance.example',
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ csrf: logoutCsrf }),
    });
    assert.equal(logout.status, 303);
    assert.equal(
      (
        await fetch(`${app.base}/monitor`, {
          headers: { cookie: newCookie },
          redirect: 'manual',
        })
      ).status,
      303,
    );
    assert.equal(
      app.audit
        .snapshot()
        .events.filter(
          (e) => e.event === 'monitor_login' && e.outcome === 'denied',
        )
        .reduce((sum, event) => sum + event.occurrences, 0),
      2,
    );
  } finally {
    await app.close();
  }
});

test('usage counts tools and failed access without recording headers, bodies, URL secrets or financial data', async () => {
  const app = await startTestApp();
  const client = new Client({ name: 'monitor-test', version: '1' });
  try {
    await app.request('/mcp?token=query-secret-marker', {
      headers: {
        authorization: 'Bearer header-secret-marker',
        'user-agent': 'user-agent-secret-marker',
        'x-forwarded-for': '203.0.113.99',
      },
    });
    await app.request('/mcp', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${apiToken}`,
        'content-type': 'application/json',
      },
      body: '{"password":"body-secret-marker"',
    });
    await app.request('/mcp');
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${app.base}/mcp`), {
        requestInit: { headers: { authorization: `Bearer ${apiToken}` } },
      }),
    );
    await client.callTool({
      name: 'get_bank_transactions',
      arguments: {
        profileId: 'mizrahi',
        startDate: new Date().toISOString().slice(0, 10),
      },
    });
    const snapshot = app.audit.snapshot();
    assert.equal(snapshot.counts.tools, 1);
    assert.equal(snapshot.counts.denied, 1);
    assert.ok(Number(snapshot.counts.requests) >= 4);
    assert.ok(
      snapshot.events.some(
        (e) => e.event === 'tool_transactions' && e.actor === 'api',
      ),
    );
    assert.doesNotMatch(
      JSON.stringify(snapshot),
      /query-secret|header-secret|user-agent-secret|body-secret|private-password|private-user|accountNumber|203\.0\.113\.99/,
    );
    assert.ok(snapshot.events.some((e) => e.peer === '127.0.0.1'));
    assert.ok(
      app.audit
        .snapshot('tool_transactions')
        .events.every((e) => e.event === 'tool_transactions'),
    );
  } finally {
    await client.close();
    await app.close();
  }
});

test('React monitor groups header actions, escapes content, and keeps the shell scripts separate', async () => {
  const { renderMonitorPage } = await import('../src/ui/monitor/page.js');
  const { renderLoginPage } = await import('../src/ui/monitor/login-page.js');
  const audit = createAuditStore();
  try {
    const html = renderMonitorPage({
      snapshot: audit.snapshot(),
      profileCount: 0,
      csrf: 'test-csrf',
    });
    assert.match(html, /href="\/monitor\/integrations">Integrations/);
    assert.match(html, /href="\/monitor\/settings">Settings/);
    assert.match(html, /action="\/monitor\/logout"/);
    assert.match(html, /src="\/monitor\/theme.js"/);
    assert.match(html, /src="\/monitor\/passkeys.js"/);
    assert.match(html, /http-equiv="refresh" content="30"/i);
    const injected = renderLoginPage({
      csrf: '"><script>bad()</script>',
      passkeysEnabled: true,
    });
    assert.doesNotMatch(injected, /<script>bad/);
    assert.match(injected, /&lt;script&gt;/);
  } finally {
    audit.close();
  }
});

test('denial counters separate MCP requests, monitor access and OAuth without double counting', async () => {
  const app = await startTestApp();
  try {
    await app.request('/mcp');
    await app.request('/monitor/login', {
      method: 'POST',
      headers: {
        origin: 'https://finance.example',
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ ownerKey: 'wrong', csrf: 'wrong' }),
    });
    await app.request('/monitor/login', {
      method: 'POST',
      headers: { origin: 'https://untrusted.example' },
    });
    const login = await app.request('/monitor/login');
    const csrf = /name="csrf" value="([^"]+)"/.exec(await login.text())![1]!;
    const passkey = await app.request(
      '/monitor/passkeys/authenticate-options',
      {
        method: 'POST',
        headers: {
          origin: 'https://finance.example',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ csrf }),
      },
    );
    assert.equal(passkey.status, 403);
    app.audit.record({ event: 'oauth_login', outcome: 'denied' });
    const snapshot = app.audit.snapshot();
    assert.equal(snapshot.counts.mcpDenied, 1);
    assert.equal(snapshot.counts.monitorDenied, 3);
    assert.equal(snapshot.counts.otherDenied, 1);
    assert.equal(snapshot.counts.denied, 5);
    assert.ok(
      snapshot.events.some(
        (e) => e.event === 'monitor_access' && e.reason === 'bad_origin',
      ),
    );
    const { renderMonitorPage } = await import('../src/ui/monitor/page.js');
    const html = renderMonitorPage({ snapshot, profileCount: 0, csrf: 'fake' });
    assert.match(html, /MCP access denials/);
    assert.match(html, /Monitor access denials/);
    assert.match(html, /Other access denials/);
  } finally {
    await app.close();
  }
});

test('owner console sessions expire after 15 minutes without sliding renewal', async () => {
  const app = await startTestApp();
  const realNow = Date.now;
  try {
    const login = await app.request('/monitor/login');
    const csrf = /name="csrf" value="([^"]+)"/.exec(await login.text())![1]!;
    const accepted = await app.request('/monitor/login', {
      method: 'POST',
      headers: {
        origin: 'https://finance.example',
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ ownerKey, csrf }),
    });
    assert.match(accepted.headers.get('set-cookie')!, /Max-Age=900/);
    const signedInAt = realNow();
    Date.now = () => signedInAt + 14 * 60_000;
    const page = await app.request('/monitor/integrations');
    assert.equal(page.status, 200);
    assert.match(await page.text(), /name="ownerKey"/);
    Date.now = () => signedInAt + 15 * 60_000;
    assert.equal((await app.request('/monitor')).status, 303);
    assert.equal((await app.request('/monitor/settings')).status, 303);
    const change = await app.request('/monitor/settings/access', {
      method: 'POST',
      headers: {
        origin: 'https://finance.example',
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        ownerKey,
        csrf,
        clientId: 'api',
        action: 'disable',
      }),
    });
    assert.equal(change.status, 303);
  } finally {
    Date.now = realNow;
    await app.close();
  }
});
