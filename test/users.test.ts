import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash, randomBytes } from 'node:crypto';
import {
  Client,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client';
import { ownerKey, startTestApp, testConfig } from './helpers.js';
import { createBankService } from '../src/mcp.js';
import { createUsers } from '../src/users.js';

test('private users isolate console sessions, banks, OAuth tools, revocation and persistence', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'finance-users-'));
  const config = {
    ...testConfig(),
    settingsPath: join(dir, 'private', 'settings.json'),
  };
  config.clients.push({ ...config.clients[0]!, client_id: 'finance-claude' });
  const app = await startTestApp(config);
  // Independent cookie jars simulate different people, on the same public hostname.
  function browser() {
    const jar = new Map<string, string>();
    return async (path: string, init: RequestInit = {}) => {
      const url = path.startsWith(config.publicUrl)
        ? path.slice(config.publicUrl.length)
        : path;
      const headers = new Headers(init.headers);
      headers.set('cookie', [...jar].map(([k, v]) => k + '=' + v).join('; '));
      const r = await fetch(app.base + url, {
        ...init,
        headers,
        redirect: 'manual',
      });
      for (const cookie of r.headers.getSetCookie()) {
        const pair = cookie.split(';')[0]!;
        jar.set(
          pair.slice(0, pair.indexOf('=')),
          pair.slice(pair.indexOf('=') + 1),
        );
      }
      return r;
    };
  }
  const admin = browser(),
    alice = browser(),
    bob = browser();
  const headers = {
    origin: config.publicUrl,
    'content-type': 'application/x-www-form-urlencoded',
  };
  const post = (
    request: ReturnType<typeof browser>,
    path: string,
    fields: Record<string, string>,
  ) =>
    request(path, {
      method: 'POST',
      headers,
      body: new URLSearchParams(fields),
    });
  const csrfFrom = (html: string) =>
    /name="csrf" value="([^"]+)"/.exec(html)![1]!;
  async function login(
    request: ReturnType<typeof browser>,
    id: string,
    key: string,
  ) {
    const choice = await request('/monitor/login?user=' + id);
    assert.equal(choice.status, 303);
    const page = await request('/monitor/login');
    const csrf = csrfFrom(await page.text());
    const result = await post(request, '/monitor/login', {
      csrf,
      ownerKey: key,
    });
    assert.equal(result.status, 303);
    return csrfFrom(await (await request('/monitor/settings')).text());
  }
  async function authorize(
    request: ReturnType<typeof browser>,
    username: string,
    key: string,
    pair = { id: 'test-client', secret: 's'.repeat(43) },
    denied = false,
  ) {
    const discovery = await (
      await request('/.well-known/oauth-authorization-server')
    ).json();
    const verifier = randomBytes(32).toString('base64url');
    const url = new URL(discovery.authorization_endpoint);
    url.search = new URLSearchParams({
      client_id: pair.id,
      response_type: 'code',
      redirect_uri: 'https://client.example/callback',
      scope: 'openid offline_access bank:read',
      resource: config.publicUrl + '/mcp',
      prompt: 'consent',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    }).toString();
    const start = await request(url.toString());
    const interaction = start.headers.get('location')!;
    const page = await request(interaction);
    const approved = await post(request, interaction, {
      username,
      ownerKey: key,
      csrf: csrfFrom(await page.text()),
    });
    if (denied) {
      assert.equal(approved.status, 400);
      return;
    }
    assert.equal(approved.status, 303);
    const finished = await request(approved.headers.get('location')!);
    const code = new URL(finished.headers.get('location')!).searchParams.get(
      'code',
    )!;
    const r = await request(discovery.token_endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: pair.id,
        client_secret: pair.secret,
        grant_type: 'authorization_code',
        code,
        code_verifier: verifier,
        redirect_uri: 'https://client.example/callback',
        resource: config.publicUrl + '/mcp',
      }),
    });
    assert.equal(r.status, 200, await r.clone().text());
    return r.json();
  }
  const clients: Client[] = [];
  try {
    const adminCsrf = await login(admin, 'owner', ownerKey);
    const created = await post(admin, '/monitor/settings/users', {
      csrf: adminCsrf,
      ownerKey,
      action: 'create',
      id: 'alice',
      name: 'Alice',
    });
    assert.equal(created.status, 200);
    const createdHtml = await created.text();
    const aliceKey = /value="([A-Za-z0-9_-]{43})"/.exec(createdHtml)![1]!;
    const bobUser = app.users.create({ id: 'bob', name: 'Bob' });
    assert.equal(
      statSync(join(dir, 'private', 'platform.sqlite')).mode & 0o777,
      0o600,
    );
    const persisted = createUsers(config);
    assert.equal(persisted.authenticate('alice', aliceKey), 'alice');
    assert.equal(persisted.authenticate('bob', aliceKey), undefined);
    assert.equal(persisted.config('alice').profiles.length, 0);
    assert.throws(() => app.users.create({ id: '../owner', name: 'bad' }));
    assert.throws(() => app.users.create({ id: 'owner', name: 'bad' }));
    const aCsrf = await login(alice, 'alice', aliceKey);
    const bCsrf = await login(bob, 'bob', bobUser.key);
    const fields = (csrf: string, key: string, password: string) => ({
      csrf,
      ownerKey: key,
      action: 'save',
      profileId: 'same-id',
      company: 'max',
      username: 'fake-user',
      password,
    });
    assert.equal(
      (
        await post(
          alice,
          '/monitor/settings/banks',
          fields(aCsrf, aliceKey, 'alice-private'),
        )
      ).status,
      303,
    );
    assert.equal(
      (
        await post(
          bob,
          '/monitor/settings/banks',
          fields(bCsrf, bobUser.key, 'bob-private'),
        )
      ).status,
      303,
    );
    assert.equal(
      app.users.config('alice').profiles[0]!.credentials.password,
      'alice-private',
    );
    assert.equal(
      app.users.config('bob').profiles[0]!.credentials.password,
      'bob-private',
    );
    assert.equal(
      createUsers(config).config('alice').profiles[0]!.credentials.password,
      'alice-private',
    );
    assert.equal(config.profiles[0]!.id, 'mizrahi');
    assert.equal((await alice('/monitor/settings?section=users')).status, 403);
    assert.equal(
      (
        await post(alice, '/monitor/settings/users', {
          csrf: aCsrf,
          ownerKey: aliceKey,
          action: 'disable',
          id: 'bob',
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await post(
          alice,
          '/monitor/settings/banks',
          fields(bCsrf, bobUser.key, 'intrusion'),
        )
      ).status,
      403,
    );
    const page = await (await alice('/monitor/settings?section=access')).text();
    assert.doesNotMatch(
      page,
      /Server users|Direct API token|alice-private|bob-private|private-password/,
    );
    const issued = await post(alice, '/monitor/settings/clients', {
      name: 'Laptop',
      access: 'summary',
      app: 'finance-claude',
      csrf: aCsrf,
      ownerKey: aliceKey,
      action: 'create',
    });
    assert.equal(issued.status, 200);
    const pair = [...app.users.config('alice').storage!.clients.values()][0]!;
    await authorize(browser(), 'bob', bobUser.key, pair, true);
    const personal = await authorize(alice, 'alice', aliceKey, pair);
    assert.equal(
      (
        await post(bob, '/monitor/settings/clients', {
          csrf: bCsrf,
          ownerKey: bobUser.key,
          action: 'revoke',
          id: pair.id,
        })
      ).status,
      400,
    );
    const tokensA = await authorize(alice, 'alice', aliceKey);
    const tokensB = await authorize(bob, 'bob', bobUser.key);
    async function connect(token: string) {
      const client = new Client({ name: 'users-test', version: '1' });
      clients.push(client);
      await client.connect(
        new StreamableHTTPClientTransport(new URL(app.base + '/mcp'), {
          requestInit: { headers: { authorization: 'Bearer ' + token } },
        }),
      );
      return client;
    }
    const restricted = await connect(personal.access_token);
    const available = (await restricted.listTools()).tools.map((t) => t.name);
    assert.deepEqual(available, [
      'list_bank_profiles',
      'get_profile_info',
      'get_financial_overview',
      'get_spending_summary',
      'compare_periods',
    ]);
    const restrictedResult = await restricted.callTool({
      name: 'get_financial_overview',
      arguments: {
        profileIds: ['same-id'],
        startDate: new Date().toISOString().slice(0, 10),
      },
    });
    assert.equal(restrictedResult.isError, false);
    for (const name of [
      'search_transactions',
      'get_bank_transactions',
      'detect_subscriptions',
    ]) {
      const denied = await restricted
        .callTool({
          name,
          arguments: {
            profileId: 'same-id',
            startDate: new Date().toISOString().slice(0, 10),
          },
        })
        .catch(() => ({ isError: true }));
      assert.equal(denied.isError, true);
    }
    assert.doesNotMatch(
      JSON.stringify(restrictedResult),
      /reportedBalances|accountNumber/,
    );
    const ca = await connect(tokensA.access_token);
    const cb = await connect(tokensB.access_token);
    const listed = JSON.stringify(
      await ca.callTool({ name: 'list_bank_profiles', arguments: {} }),
    );
    assert.match(listed, /same-id/);
    assert.doesNotMatch(listed, /mizrahi|alice-private|bob-private/);
    const blocked = await ca.callTool({
      name: 'get_bank_transactions',
      arguments: {
        profileId: 'mizrahi',
        startDate: new Date().toISOString().slice(0, 10),
      },
    });
    assert.equal(blocked.isError, true);
    assert.match(JSON.stringify(blocked), /PROFILE_NOT_CONFIGURED/);
    // Alice revokes her connection, without touching Bob's grants.
    assert.equal(
      (
        await post(alice, '/monitor/settings/access', {
          csrf: aCsrf,
          ownerKey: aliceKey,
          clientId: 'test-client',
          action: 'revoke',
        })
      ).status,
      303,
    );
    const authStatus = (token: string) =>
      app.request('/mcp', { headers: { authorization: 'Bearer ' + token } });
    assert.equal((await authStatus(personal.access_token)).status, 405);
    assert.equal(
      (
        await post(alice, '/monitor/settings/clients', {
          action: 'permissions',
          access: 'insights',
          id: pair.id,
          csrf: aCsrf,
          ownerKey: aliceKey,
        })
      ).status,
      303,
    );
    assert.equal((await authStatus(personal.access_token)).status, 401);
    const insights = await authorize(alice, 'alice', aliceKey, pair);
    const expanded = await connect(insights.access_token);
    const names = (await expanded.listTools()).tools.map((t) => t.name);
    assert.ok(names.includes('detect_subscriptions'));
    assert.ok(!names.includes('search_transactions'));
    assert.equal(
      (
        await post(alice, '/monitor/settings/clients', {
          csrf: aCsrf,
          ownerKey: aliceKey,
          action: 'revoke',
          id: pair.id,
        })
      ).status,
      303,
    );
    assert.equal((await authStatus(personal.access_token)).status, 401);
    assert.equal((await authStatus(insights.access_token)).status, 401);
    assert.equal((await authStatus(tokensA.access_token)).status, 401);
    assert.equal((await authStatus(tokensB.access_token)).status, 405);
    const disabled = await post(admin, '/monitor/settings/users', {
      csrf: adminCsrf,
      ownerKey,
      action: 'disable',
      id: 'bob',
    });
    assert.equal(disabled.status, 303);
    assert.equal((await bob('/monitor/settings')).status, 403);
    assert.equal((await authStatus(tokensB.access_token)).status, 401);
    assert.equal(
      (
        await post(admin, '/monitor/settings/users', {
          csrf: adminCsrf,
          ownerKey,
          action: 'enable',
          id: 'bob',
        })
      ).status,
      303,
    );
    assert.equal((await bob('/monitor/settings')).status, 303);
    assert.equal((await authStatus(tokensB.access_token)).status, 401);
    const reset = await post(admin, '/monitor/settings/users', {
      csrf: adminCsrf,
      ownerKey,
      action: 'reset',
      id: 'alice',
    });
    assert.equal(reset.status, 200);
    assert.equal(app.users.authenticate('alice', aliceKey), undefined);
    assert.equal((await alice('/monitor/settings')).status, 303);
    const discovery = await (
      await bob('/.well-known/oauth-authorization-server')
    ).json();
    const refreshed = await bob(
      discovery.token_endpoint.replace(config.publicUrl, ''),
      {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: tokensB.refresh_token,
          client_id: 'test-client',
          client_secret: 's'.repeat(43),
          resource: config.publicUrl + '/mcp',
        }),
      },
    );
    assert.equal(refreshed.status, 400);
    // A session cookie from Alice cannot authenticate the owner workspace.
    await alice('/monitor/login?user=owner');
    assert.equal((await alice('/monitor/settings')).status, 303);
  } finally {
    for (const client of clients) await client.close();
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('account bank services use their own credentials and share one server scrape gate', async () => {
  let finish!: () => void;
  const waiting = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const owner = testConfig();
  const service = createBankService(
    owner,
    async (profile) => {
      await waiting;
      return { success: true, accounts: [profile.credentials.username] };
    },
    0,
  );
  const member = service.forConfig({
    ...owner,
    profiles: [
      {
        id: 'mizrahi',
        company: 'mizrahi',
        credentials: { username: 'member-fake', password: 'fake' },
      },
    ],
  });
  const input = {
    profileId: 'mizrahi',
    startDate: new Date().toISOString().slice(0, 10),
  };
  const pending = member.scrape(input, new AbortController().signal);
  assert.deepEqual(await service.scrape(input, new AbortController().signal), {
    success: false,
    error: 'SCRAPER_BUSY',
  });
  finish();
  assert.deepEqual(await pending, { success: true, accounts: ['member-fake'] });
});

test('single mode blocks member authentication and management without deleting workspaces', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'finance-mode-'));
  const config = {
    ...testConfig(),
    settingsPath: join(dir, 'private', 'settings.json'),
  };
  try {
    const original = createUsers(config);
    const member = original.create({ id: 'alice', name: 'Alice' });
    original.close();
    const app = await startTestApp({ ...config, userMode: 'single' });
    try {
      assert.equal(app.users.active('alice'), false);
      assert.equal(app.users.authenticate('alice', member.key), undefined);
      assert.throws(() => app.users.config('alice'));
      assert.throws(() => app.users.create({ id: 'bob', name: 'Bob' }));
      assert.throws(() => app.users.resetKey('alice'));
      assert.throws(() => app.users.setEnabled('alice', false));
      assert.deepEqual(app.users.list(), []);
      assert.equal(
        (await app.request('/monitor/login?user=alice')).status,
        404,
      );
      const login = await (await app.request('/monitor/login')).text();
      assert.doesNotMatch(login, /workspace-switch/);
      const csrfFrom = (html: string) =>
        html.match(/name="csrf" value="([^"]+)"/)![1]!;
      const post = (url: string, csrf: string) =>
        app.request(url, {
          method: 'POST',
          headers: { origin: config.publicUrl },
          body: new URLSearchParams({ csrf, ownerKey }),
        });
      assert.equal((await post('/monitor/login', csrfFrom(login))).status, 303);
      const settings = await (await app.request('/monitor/settings')).text();
      assert.doesNotMatch(settings, /section=users/);
      assert.match(settings, /Single-user server/);
      assert.equal(
        (await app.request('/monitor/settings?section=users')).status,
        403,
      );
      assert.equal(
        (await post('/monitor/settings/users', csrfFrom(settings))).status,
        403,
      );
    } finally {
      await app.close();
    }
    const restored = createUsers({ ...config, userMode: 'multi' });
    try {
      assert.equal(restored.authenticate('alice', member.key), 'alice');
    } finally {
      restored.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
