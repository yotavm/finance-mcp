import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ownerKey, apiToken, startTestApp, testConfig } from './helpers.js';
import { loadConfig } from '../src/config.js';
import { saveSettings } from '../src/settings-store.js';
import {
  isAuthorized,
  revokeClientAccess,
  clientConnectionCount,
} from '../src/oauth.js';

async function login(app: Awaited<ReturnType<typeof startTestApp>>) {
  const form = await app.request('/monitor/login');
  const csrf = (await form.text()).match(/name="csrf" value="([^"]+)"/)![1]!;
  const r = await app.request('/monitor/login', {
    method: 'POST',
    headers: {
      origin: 'https://finance.example',
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ ownerKey, csrf }),
  });
  assert.equal(r.status, 303);
  const html = await (await app.request('/monitor/settings')).text();
  return html.match(/name="csrf" value="([^"]+)"/)![1]!;
}

test('React settings require owner session, CSRF and reauthentication; persist credentials without reflecting them', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'finance-settings-'));
  const config = {
    ...testConfig(),
    settingsPath: join(dir, 'private', 'settings.json'),
  };
  const app = await startTestApp(config);
  try {
    assert.equal(
      (
        await app.request('/monitor/settings', {
          headers: { authorization: `Bearer ${apiToken}` },
        })
      ).status,
      303,
    );
    assert.equal(
      (await app.request('/monitor/settings/banks', { method: 'POST' })).status,
      303,
    );
    const csrf = await login(app);
    const post = (
      path: string,
      values: Record<string, string>,
      origin = 'https://finance.example',
    ) =>
      app.request('/monitor/settings/' + path, {
        method: 'POST',
        headers: {
          origin,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ csrf, ownerKey, ...values }),
      });
    const fields = {
      action: 'save',
      profileId: 'max-card',
      company: 'max',
      username: 'new-user-marker',
      password: 'new-password-marker-<script>',
    };
    assert.equal(
      (await post('banks', { ...fields, csrf: 'invalid' })).status,
      403,
    );
    assert.equal(
      (await post('banks', { ...fields, ownerKey: apiToken })).status,
      403,
    );
    assert.equal(
      (await post('banks', fields, 'https://attacker.example')).status,
      403,
    );
    assert.equal(
      (await post('banks', { ...fields, profileId: '../escape' })).status,
      400,
    );
    assert.equal((await post('banks', fields)).status, 303);
    assert.equal(config.profiles.length, 2);
    assert.equal(
      config.profiles.find((p) => p.id === 'max-card')!.credentials.password,
      fields.password,
    );
    assert.equal(statSync(config.storage!.path).mode & 0o777, 0o600);
    assert.equal(statSync(join(dir, 'private')).mode & 0o777, 0o700);
    const response = await app.request('/monitor/settings');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const html = await response.text();
    assert.match(html, /max-card/);
    const integrations = await (
      await app.request('/monitor/integrations')
    ).text();
    const maxTest = integrations
      .split('data-bank-test="max-card"')[1]!
      .split('</form>')[0]!;
    const [advanced, actions] = maxTest.split('</details>');
    assert.match(advanced!, /<details class="test-options"><summary>Advanced/);
    assert.doesNotMatch(
      advanced!,
      /name="windowed"|data-max-manual|Open Max directly/,
    );
    assert.equal(advanced!.match(/type="checkbox"/g)?.length, 1);
    assert.match(advanced!, /name="debug"/);
    assert.match(actions!, /Test bank connection/);
    assert.doesNotMatch(
      html,
      /new-user-marker|new-password-marker|private-user|private-password|test-owner-key|ssssssss/,
    );
    const invalid = await post('banks', { ...fields, password: '' });
    assert.equal(invalid.status, 400);
    assert.doesNotMatch(
      await invalid.text(),
      /new-user-marker|new-password-marker/,
    );
    const result = await post('test', { profileId: 'max-card' });
    assert.equal(result.status, 303);
    const checked = await (await app.request('/monitor/settings')).text();
    assert.match(checked, /Bank connection succeeded/);
    assert.doesNotMatch(
      checked,
      /accountNumber|new-password-marker|new-user-marker/,
    );
    assert.doesNotMatch(
      await (await app.request('/monitor/settings')).text(),
      /Bank connection succeeded/,
    );
    const env = join(dir, 'bootstrap.env');
    writeFileSync(
      env,
      `OWNER_KEY_SHA256=${config.ownerKeyHash}\nMCP_TOKEN_SHA256=${config.apiTokenHash}\nCOOKIE_KEY=${config.cookieKey}\nOAUTH_CLIENTS_JSON='${JSON.stringify(config.clients)}'\nBANK_PROFILES_JSON='[]'\n`,
      { mode: 0o600 },
    );
    assert.equal(
      loadConfig({
        SECRETS_FILE: env,
        SETTINGS_FILE: config.settingsPath,
        CREDENTIALS_KEY_FILE: join(dir, 'private', 'keys', 'credentials.key'),
      }).profiles.length,
      2,
    );
    assert.equal(
      (await post('access', { action: 'disable', clientId: 'api' })).status,
      303,
    );
    assert.equal(
      (
        await app.request('/mcp', {
          headers: { authorization: `Bearer ${apiToken}` },
        })
      ).status,
      401,
    );
    assert.equal(
      loadConfig({
        SECRETS_FILE: env,
        SETTINGS_FILE: config.settingsPath,
        CREDENTIALS_KEY_FILE: join(dir, 'private', 'keys', 'credentials.key'),
      }).apiEnabled,
      false,
    );
    assert.equal(
      (await post('access', { action: 'enable', clientId: 'api' })).status,
      303,
    );
    assert.equal(
      (
        await app.request('/mcp', {
          headers: { authorization: `Bearer ${apiToken}` },
        })
      ).status,
      405,
    );
    assert.equal(
      (await post('access', { action: 'disable', clientId: 'test-client' }))
        .status,
      303,
    );
    assert.deepEqual(config.disabledClientIds, ['test-client']);
    assert.equal(
      (await post('access', { action: 'enable', clientId: 'test-client' }))
        .status,
      303,
    );
    assert.deepEqual(config.disabledClientIds, []);
    assert.equal(
      (await post('access', { action: 'disable', clientId: 'unknown' })).status,
      400,
    );
    assert.equal(
      (
        await post('banks', {
          action: 'delete',
          profileId: 'max-card',
          company: 'max',
          username: '',
          password: '',
        })
      ).status,
      303,
    );
    assert.equal(config.profiles.length, 1);
    assert.doesNotMatch(
      JSON.stringify(app.audit.snapshot()),
      /new-user-marker|new-password-marker|private-password/,
    );
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('failed settings writes preserve the active configuration', () => {
  const dir = mkdtempSync(join(tmpdir(), 'finance-settings-failure-'));
  const config = { ...testConfig(), settingsPath: dir };
  try {
    assert.throws(() =>
      saveSettings(config, {
        profiles: [],
        disabledClientIds: [],
        apiEnabled: false,
      }),
    );
    assert.equal(config.profiles.length, 1);
    assert.notEqual(config.apiEnabled, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('client revocation removes grants, access and refresh tokens without affecting another client', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'finance-settings-revoke-'));
  const config = { ...testConfig(), settingsPath: join(dir, 'settings.json') };
  const app = await startTestApp(config);
  try {
    const grant = new app.provider.Grant({
      accountId: 'owner',
      clientId: 'test-client',
    });
    grant.addResourceScope(config.publicUrl + '/mcp', 'bank:read');
    const grantId = await grant.save();
    assert.equal(clientConnectionCount(app.provider, 'test-client'), 1);
    const client = await app.provider.Client.find('test-client');
    assert(client);
    const access = new app.provider.AccessToken({
      client,
      gty: 'authorization_code',
      accountId: 'owner',
      clientId: 'test-client',
      grantId,
      scope: 'bank:read',
    });
    access.resourceServer = new app.provider.ResourceServer(
      config.publicUrl + '/mcp',
      {
        audience: config.publicUrl + '/mcp',
        scope: 'bank:read',
        accessTokenTTL: 900,
        accessTokenFormat: 'opaque',
      },
    );
    const token = await access.save();
    const refresh = new app.provider.RefreshToken({
      client,
      gty: 'authorization_code',
      accountId: 'owner',
      clientId: 'test-client',
      grantId,
      scope: 'bank:read offline_access',
    });
    const refreshToken = await refresh.save();
    assert.equal(
      await isAuthorized(app.provider, `Bearer ${token}`, config),
      true,
    );
    config.disabledClientIds = ['test-client'];
    assert.equal(
      await isAuthorized(app.provider, `Bearer ${token}`, config),
      false,
    );
    config.disabledClientIds = [];
    revokeClientAccess(app.provider, 'other-client');
    assert.equal(
      await isAuthorized(app.provider, `Bearer ${token}`, config),
      true,
    );
    const csrf = await login(app);
    const revoked = await app.request('/monitor/settings/access', {
      method: 'POST',
      headers: {
        origin: config.publicUrl,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        csrf,
        ownerKey,
        clientId: 'test-client',
        action: 'revoke',
      }),
    });
    assert.equal(revoked.status, 303);
    assert.equal(clientConnectionCount(app.provider, 'test-client'), 0);
    assert.equal(
      await isAuthorized(app.provider, `Bearer ${token}`, config),
      false,
    );
    assert.equal(await app.provider.RefreshToken.find(refreshToken), undefined);
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('settings navigation renders one section with safe fallbacks and a truthful 1Password passkey action', async () => {
  const app = await startTestApp();
  try {
    await login(app);
    const overview = await (await app.request('/monitor/settings')).text();
    assert.match(overview, /<title>Overview · Finance<\/title>/);
    assert.match(overview, /Get connected/);
    assert.doesNotMatch(overview, /data-passkey="register"/);
    for (const section of ['security', 'access']) {
      const page = await app.request('/monitor/settings?section=' + section);
      assert.equal(page.status, 200);
      const html = await page.text();
      assert.match(
        html,
        new RegExp(
          'href="/monitor/settings\\?section=' +
            section +
            '" aria-current="page"',
        ),
      );
      assert.doesNotMatch(html, /private-user|private-password|test-owner-key/);
      if (section === 'security') {
        assert.match(html, /Create with 1Password/);
        assert.match(html, /data-provider="1password"/);
        assert.match(
          html,
          /action="\/monitor\/passkeys\/register-options" method="post"/,
        );
        assert.match(html, /cannot select a vault/);
        assert.doesNotMatch(html, /1password:\/\//);
      }

      if (section === 'access') {
        assert.match(html, /href="\/monitor\/clients"/);
        assert.match(
          await (await app.request('/monitor/clients')).text(),
          /test-client/,
        );
      }
    }
    const legacy = await app.request('/monitor/settings?section=banks');
    assert.equal(legacy.headers.get('location'), '/monitor/integrations');
    const integrations = await (
      await app.request('/monitor/integrations')
    ).text();
    assert.match(integrations, /id="add-bank-dialog"/);
    assert.doesNotMatch(
      integrations,
      /settings-sidebar|private-password|private-user/,
    );
    assert.match(
      integrations,
      /href="\/monitor\/integrations" aria-current="page"/,
    );
    const unknown = await (
      await app.request('/monitor/settings?section=%3Cscript%3E')
    ).text();
    assert.match(unknown, /<title>Overview · Finance<\/title>/);
    assert.doesNotMatch(unknown, /<script>/);
  } finally {
    await app.close();
  }
});

test('bank test JSON keeps owner checks and returns only safe results', async () => {
  const app = await startTestApp();
  try {
    const csrf = await login(app);
    const send = (profileId: string, nonce = csrf) =>
      app.request('/monitor/settings/test', {
        method: 'POST',
        headers: {
          origin: 'https://finance.example',
          accept: 'application/json',
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ profileId, csrf: nonce, ownerKey }),
      });
    assert.equal((await send('mizrahi', 'invalid')).status, 403);
    const success = await send('mizrahi');
    assert.equal(success.status, 200);
    assert.deepEqual(await success.json(), {
      success: true,
      reason: null,
      message: 'Bank connection succeeded. Financial results were discarded.',
    });
    const failure = await send('missing');
    const body = await failure.text();
    assert.equal(JSON.parse(body).reason, 'PROFILE_NOT_CONFIGURED');
    assert.doesNotMatch(
      body,
      /accountNumber|private-user|private-password|test-owner-key/,
    );
    const html = await (await app.request('/monitor/integrations')).text();
    assert.match(html, /id="bank-test-dialog"/);
    assert.match(html, /data-bank-test="mizrahi"/);
    assert.match(html, /src="\/monitor\/bank-test.js"/);
  } finally {
    await app.close();
  }
});

test('create-bank modal stores a display name with a separate server-generated profile ID', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'finance-bank-name-'));
  const config = { ...testConfig(), settingsPath: join(dir, 'settings.json') };
  const app = await startTestApp(config);
  try {
    const csrf = await login(app);
    const create = (displayName: string, nonce = csrf) =>
      app.request('/monitor/settings/banks', {
        method: 'POST',
        headers: {
          origin: config.publicUrl,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          action: 'create',
          company: 'max',
          displayName,
          username: 'fake-user',
          password: 'fake-password',
          csrf: nonce,
          ownerKey,
        }),
      });
    assert.equal((await create('Max Olive 4821', 'wrong')).status, 403);
    assert.equal((await create('')).status, 400);
    assert.equal(
      (await create('My card <script>alert(1)</script>')).status,
      303,
    );
    const profile = config.profiles.find((p) => p.company === 'max')!;
    assert.match(profile.id, /^max-[a-f0-9]{16}$/);
    assert.equal(profile.displayName, 'My card <script>alert(1)</script>');
    assert.equal(
      config.storage!.readSettings().profiles.find((p) => p.id === profile.id)!
        .displayName,
      profile.displayName,
    );
    const html = await (await app.request('/monitor/integrations')).text();
    assert.match(html, /id="add-bank-dialog"/);
    assert.match(html, /data-bank-provider/);
    assert.match(html, /data-bank-fields="[^"]*" disabled="" hidden=""/);
    assert.match(html, /My card &lt;script&gt;/);
    assert.doesNotMatch(html, /<script>alert|fake-user|fake-password/);
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('debug capture requires explicit consent and private report routes require a console session', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'finance-debug-'));
  const config = {
    ...testConfig(),
    settingsPath: join(dir, 'settings.json'),
    credentialsKeyFile: join(dir, 'credentials.key'),
  };
  const requested: boolean[] = [];
  const app = await startTestApp(config, async (_p, _d, _e, _s, _t, debug) => {
    requested.push(Boolean(debug));
    return {
      success: false,
      error: 'BANK_LOGIN_FAILED',
      debug: {
        phase: 'login',
        elapsedMs: 100,
        timeline: [],
        screenshotStatus: 'captured',
        events: [
          {
            phase: 'login',
            elapsedMs: 50,
            event: 'RESPONSE',
            status: 403,
            requestId: 1,
          },
        ],
        frames: [
          {
            phase: 'login',
            elapsedMs: 80,
            trigger: 'failure',
            status: 'captured',
            image: Buffer.from('fake-private-image').toString('base64'),
          },
        ],
      },
    };
  });
  try {
    const csrf = await login(app);
    const send = (debug: boolean) =>
      app.request('/monitor/settings/test', {
        method: 'POST',
        headers: {
          origin: config.publicUrl,
          accept: 'application/json',
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          csrf,
          ownerKey,
          profileId: 'mizrahi',
          ...(debug ? { debug: 'on' } : {}),
        }),
      });
    assert.equal(
      ((await (await send(false)).json()) as { debugUrl?: string }).debugUrl,
      undefined,
    );
    const result = (await (await send(true)).json()) as { debugUrl: string };
    assert.match(
      result.debugUrl,
      /^\/monitor\/settings\/debug\/[a-f0-9-]{36}$/,
    );
    assert.deepEqual(requested, [false, true]);
    const page = await app.request(result.debugUrl);
    assert.equal(page.status, 200);
    assert.equal(page.headers.get('cache-control'), 'no-store');
    assert.doesNotMatch(
      await page.text(),
      /fake-private-image|ZmFrZS1wcml2YXRl/,
    );
    assert.equal((await app.request(result.debugUrl + '/image/0')).status, 200);
    const log = await (await app.request(result.debugUrl + '/log')).text();
    assert.match(log, /RESPONSE/);
    assert.doesNotMatch(log, /ZmFrZS1wcml2YXRl|fake-private-image/);
    assert.equal((await app.request(result.debugUrl + '/image/1')).status, 404);
    assert.ok(
      (await (await app.request('/monitor/integrations')).text()).includes(
        result.debugUrl,
      ),
    );
    const anonymous = await fetch(app.base + result.debugUrl + '/image/0', {
      redirect: 'manual',
    });
    assert.equal(anonymous.status, 303);
    assert.equal(
      (await app.request(result.debugUrl + '/delete', { method: 'POST' }))
        .status,
      403,
    );
    assert.equal(
      (
        await app.request(result.debugUrl + '/delete', {
          method: 'POST',
          headers: {
            origin: config.publicUrl,
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({ csrf, ownerKey }),
        })
      ).status,
      303,
    );
    assert.equal((await app.request(result.debugUrl)).status, 404);
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('windowed Chromium is opt-in for standard Max tests and rejected for Mizrahi', async () => {
  const config = testConfig();
  config.profiles.push({
    id: 'max-window',
    company: 'max',
    credentials: { username: 'fake-user', password: 'fake-password' },
  });
  const calls: unknown[] = [];
  const app = await startTestApp(config, async (...args) => {
    calls.push([args[0].id, args[6], args[7]]);
    return { success: false, error: 'SCRAPE_FAILED' };
  });
  try {
    const csrf = await login(app);
    const send = (profileId: string, windowed = false) =>
      app.request('/monitor/settings/test', {
        method: 'POST',
        headers: { origin: config.publicUrl, accept: 'application/json' },
        body: new URLSearchParams({
          csrf,
          ownerKey,
          profileId,
          ...(windowed ? { windowed: 'on' } : {}),
        }),
      });
    assert.equal((await send('mizrahi', true)).status, 400);
    assert.equal((await send('mizrahi')).status, 200);
    assert.equal((await send('max-window', true)).status, 200);
    assert.deepEqual(calls, [
      ['mizrahi', undefined, false],
      ['max-window', undefined, true],
    ]);
  } finally {
    await app.close();
  }
});

test('Max verification is restricted to the initiating session, run and current prompt', async () => {
  const config = testConfig();
  config.profiles = [
    {
      id: 'max',
      company: 'max',
      credentials: { username: 'fake-user', password: 'fake-password' },
    },
  ];
  const run = crypto.randomUUID(),
    id = crypto.randomUUID();
  let ready!: () => void;
  const started = new Promise<void>((resolve) => {
    ready = resolve;
  });
  let taps = 0;
  const app = await startTestApp(
    config,
    async (_p, _date, _exe, signal, _timeout, _debug, v) => {
      assert.ok(v);
      v.prompt = { id, image: 'fake-challenge' };
      v.tap = () => {
        taps++;
      };
      ready();
      await new Promise<void>((resolve) =>
        signal.addEventListener('abort', () => resolve(), { once: true }),
      );
      return { success: false, error: 'CANCELLED' };
    },
  );
  try {
    const csrf = await login(app);
    const origin = config.publicUrl;
    const path = '/monitor/integrations/verification';
    const post = (
      action: object,
      token = csrf,
      attempt = run,
      source = origin,
    ) =>
      app.request(path, {
        method: 'POST',
        headers: { origin: source, 'content-type': 'application/json' },
        body: JSON.stringify({ run: attempt, csrf: token, action }),
      });
    const result = app.request('/monitor/settings/test', {
      method: 'POST',
      headers: { origin, accept: 'application/json' },
      body: new URLSearchParams({ profileId: 'max', ownerKey, csrf, run }),
    });
    await Promise.race([
      started,
      result.then(() => {
        throw new Error('Worker did not start');
      }),
    ]);
    const poll = { kind: 'poll' };
    assert.equal((await post(poll, 'wrong')).status, 403);
    assert.equal(
      (await post(poll, csrf, run, 'https://wrong.example')).status,
      403,
    );
    assert.equal((await post(poll, csrf, crypto.randomUUID())).status, 404);
    const anon = await fetch(app.base + path, {
      method: 'POST',
      redirect: 'manual',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ csrf, run, action: poll }),
    });
    assert.equal(anon.status, 303);
    const view = await post(poll);
    assert.equal(view.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await view.json(), {
      prompt: { id, image: 'fake-challenge' },
    });
    const tap = { kind: 'tap', id, x: 0.4, y: 0.5 };
    assert.equal((await post({ ...tap, x: -1 })).status, 403);
    assert.equal((await post({ ...tap, id: crypto.randomUUID() })).status, 409);
    assert.equal((await post(tap)).status, 204);
    assert.equal((await post(tap)).status, 409);
    assert.equal(taps, 1);
    assert.equal((await post({ kind: 'cancel' })).status, 204);
    assert.doesNotMatch(await (await result).text(), /fake-challenge/);
    assert.equal((await post(poll)).status, 404);
  } finally {
    await app.close();
  }
});

test('Claude credentials are shown once, bound to a workspace and revocable', async () => {
  const config = testConfig();
  config.clients[0]!.client_id = 'finance-claude';
  const app = await startTestApp(config);
  try {
    const csrf = await login(app);
    const post = (fields: Record<string, string>) =>
      app.request('/monitor/settings/clients', {
        method: 'POST',
        headers: { origin: config.publicUrl },
        body: new URLSearchParams({
          csrf,
          ownerKey,
          ...(fields.action === 'create'
            ? { name: 'Laptop', app: 'finance-claude' }
            : {}),
          ...fields,
        }),
      });
    assert.equal((await post({ action: 'create', csrf: 'wrong' })).status, 403);
    assert.equal(
      (await post({ action: 'create', ownerKey: 'wrong' })).status,
      403,
    );
    const result = await post({ action: 'create' });
    assert.equal(result.status, 200);
    assert.equal(result.headers.get('cache-control'), 'no-store');
    const { id, secret } = [...config.storage!.clients.values()][0]!;
    assert.ok((await result.text()).includes(secret));
    assert.equal((await post({ action: 'create' })).status, 400);
    for (const callback of [
      'http://example.com/cb',
      'https://user@example.com/cb',
      'https://example.com/cb#frag',
      'https://*.example.com/cb',
      '',
      'invalid',
    ]) {
      assert.equal(
        (
          await post({
            action: 'create',
            app: 'custom',
            name: 'Other',
            callback,
          })
        ).status,
        400,
      );
    }
    assert.equal(
      (
        await post({
          action: 'create',
          app: 'finance-claude',
          name: 'Other',
          callback: 'https://example.com/cb',
        })
      ).status,
      400,
    );
    assert.equal(
      (await post({ action: 'create', name: 'Desktop' })).status,
      200,
    );
    const second = [...config.storage!.clients.values()][1]!;
    assert.equal(
      (
        await post({
          action: 'create',
          name: 'Local app',
          app: 'custom',
          callback: 'https://example.com/cb',
        })
      ).status,
      200,
    );
    const custom = [...config.storage!.clients.values()][2]!;
    assert.deepEqual(
      (await app.provider.Client.find(custom.id))?.redirectUris,
      ['https://example.com/cb'],
    );
    const page = await (await app.request('/monitor/clients')).text();
    assert.ok(page.includes(id));
    assert.ok(page.includes(second.id));
    assert.ok(!page.includes(second.secret));
    assert.ok(!page.includes(custom.secret));
    assert.doesNotMatch(page, /Direct API token/);
    assert.ok(!page.includes(secret));
    assert.ok(!page.includes(config.clients[0]!.client_secret));
    const client = await app.provider.Client.find(id);
    assert.ok(client && client.clientSecret === secret);
    assert.deepEqual(client.redirectUris, config.clients[0]!.redirect_uris);
    const grant = new app.provider.Grant({ accountId: 'owner', clientId: id });
    const grantId = await grant.save();
    assert.equal((await post({ action: 'revoke', id: 'wrong' })).status, 400);
    assert.equal((await post({ action: 'revoke', id })).status, 303);
    assert.equal(await app.provider.Grant.find(grantId), undefined);
    assert.equal(await app.provider.Client.find(id), undefined);
    assert.ok(await app.provider.Client.find('finance-claude'));
    assert.ok(await app.provider.Client.find(second.id));
    assert.ok(await app.provider.Client.find(custom.id));
    assert.equal((await post({ action: 'create' })).status, 200);
    assert.notEqual([...config.storage!.clients.values()].at(-1)!.id, id);
    assert.ok([...config.storage!.clients.values()].at(-1)!.secret !== secret);
  } finally {
    await app.close();
  }
});
