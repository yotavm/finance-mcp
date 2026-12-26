import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  generateKeyPairSync,
  createHash,
  randomBytes,
  sign,
} from 'node:crypto';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isoCBOR } from '@simplewebauthn/server/helpers';
import { ownerKey, startTestApp, testConfig } from './helpers.js';
const hash = (data: string | Buffer) =>
  createHash('sha256').update(data).digest();

// Fake ES256 authenticator: real signatures exercise library verification, never a physical device.
test('passkeys verify cryptography, RP/origin, UV, single-use challenges, login rotation, persistence and removal', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'finance-passkeys-'));
  const config = { ...testConfig(), settingsPath: join(dir, 'settings.json') };
  let app = await startTestApp(config);
  const { privateKey, publicKey } = generateKeyPairSync('ec', {
    namedCurve: 'P-256',
  });
  const jwk = publicKey.export({ format: 'jwk' });
  const id = randomBytes(32);
  const id64 = id.toString('base64url');
  const publicCOSE = isoCBOR.encode(
    new Map<number, number | Uint8Array>([
      [1, 2],
      [3, -7],
      [-1, 1],
      [-2, Buffer.from(jwk.x!, 'base64url')],
      [-3, Buffer.from(jwk.y!, 'base64url')],
    ]),
  );
  let csrf = '';
  const post = (
    action: string,
    body: Record<string, unknown>,
    origin = config.publicUrl,
  ) =>
    app.request('/monitor/passkeys/' + action, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ csrf, ...body }),
    });
  const clientData = (
    challenge: string,
    type: string,
    origin = config.publicUrl,
  ) =>
    Buffer.from(
      JSON.stringify({ type, challenge, origin, crossOrigin: false }),
    );
  const assertion = (
    challenge: string,
    options: {
      origin?: string;
      rp?: string;
      uv?: boolean;
      counter?: number;
    } = {},
  ) => {
    const data = clientData(challenge, 'webauthn.get', options.origin);
    const count = Buffer.alloc(4);
    count.writeUInt32BE(options.counter ?? 1);
    const auth = Buffer.concat([
      hash(options.rp ?? 'finance.example'),
      Buffer.from([options.uv === false ? 1 : 5]),
      count,
    ]);
    return {
      id: id64,
      rawId: id64,
      type: 'public-key',
      clientExtensionResults: {},
      response: {
        clientDataJSON: data.toString('base64url'),
        authenticatorData: auth.toString('base64url'),
        signature: sign(
          'sha256',
          Buffer.concat([auth, hash(data)]),
          privateKey,
        ).toString('base64url'),
        userHandle: Buffer.from('finance-owner').toString('base64url'),
      },
    };
  };
  try {
    let page = await app.request('/monitor/login');
    csrf = (await page.text()).match(/name="csrf" value="([^"]+)"/)![1]!;
    assert.equal(
      (await post('register-options', { label: 'My device', ownerKey })).status,
      403,
    );
    assert.equal(
      (
        await post(
          'register-options',
          { label: 'My device', ownerKey },
          'https://evil.example',
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await app.request('/monitor/login', {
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
    page = await app.request('/monitor/settings');
    csrf = (await page.text()).match(/name="csrf" value="([^"]+)"/)![1]!;
    assert.equal(
      (
        await post('register-options', {
          label: 'My device',
          ownerKey: 'wrong',
        })
      ).status,
      403,
    );
    const options = await (
      await post('register-options', { label: 'My device', ownerKey })
    ).json();
    assert.equal(options.rp.id, 'finance.example');
    assert.equal(options.authenticatorSelection.userVerification, 'required');
    const data = clientData(options.challenge, 'webauthn.create');
    const length = Buffer.alloc(2);
    length.writeUInt16BE(id.length);
    const auth = Buffer.concat([
      hash('finance.example'),
      Buffer.from([0x45]),
      Buffer.alloc(4),
      Buffer.alloc(16),
      length,
      id,
      Buffer.from(publicCOSE),
    ]);
    const attestation = isoCBOR.encode(
      new Map<string, unknown>([
        ['fmt', 'none'],
        ['attStmt', new Map()],
        ['authData', auth],
      ]) as Parameters<typeof isoCBOR.encode>[0],
    );
    const response = {
      id: id64,
      rawId: id64,
      type: 'public-key',
      clientExtensionResults: { credProps: { rk: true } },
      response: {
        clientDataJSON: data.toString('base64url'),
        attestationObject: Buffer.from(attestation).toString('base64url'),
        transports: ['internal'],
      },
    };
    assert.equal((await post('register-verify', { response })).status, 200);
    assert.equal((await post('register-verify', { response })).status, 403);
    assert.equal(statSync(config.storage!.path).mode & 0o777, 0o600);
    const settings = await app.request('/monitor/settings?section=security');
    const securityHtml = await settings.text();
    assert.match(securityHtml, /My device/);
    assert.doesNotMatch(securityHtml, /name="ownerKey"/);
    app.users.create({ id: 'private-member', name: 'Private member' });
    const memberForm = await fetch(app.base + '/monitor/login', {
      headers: { cookie: '__Host-finance_workspace=private-member' },
      redirect: 'manual',
    });
    const memberCsrf = /name="csrf" value="([^"]+)"/.exec(
      await memberForm.text(),
    )![1]!;
    const memberCookie = memberForm.headers.getSetCookie()[0]!.split(';')[0]!;
    const otherKeys = await fetch(
      app.base + '/monitor/passkeys/authenticate-options',
      {
        method: 'POST',
        headers: {
          origin: config.publicUrl,
          'content-type': 'application/json',
          cookie: '__Host-finance_workspace=private-member; ' + memberCookie,
        },
        body: JSON.stringify({ csrf: memberCsrf }),
      },
    );
    assert.equal(otherKeys.status, 403);
    // Fresh device verification replaces owner-key re-entry on protected settings actions.
    assert.equal(
      (
        await app.request('/monitor/settings/access', {
          method: 'POST',
          headers: {
            origin: config.publicUrl,
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            csrf,
            clientId: 'api',
            action: 'disable',
          }),
        })
      ).status,
      303,
    );
    await app.close();
    app = await startTestApp(config);
    page = await app.request('/monitor/login');
    let html = await page.text();
    assert.match(html, /Sign in with a passkey/);
    csrf = html.match(/name="csrf" value="([^"]+)"/)![1]!;
    for (const bad of [
      { origin: 'https://evil.example' },
      { rp: 'evil.example' },
      { uv: false },
    ]) {
      const opts = await (await post('authenticate-options', {})).json();
      assert.equal(
        (
          await post('authenticate-verify', {
            response: assertion(opts.challenge, bad),
          })
        ).status,
        403,
      );
    }
    const expiring = await (await post('authenticate-options', {})).json();
    const realNow = Date.now;
    try {
      Date.now = () => realNow() + 6 * 60_000;
      assert.equal(
        (
          await post('authenticate-verify', {
            response: assertion(expiring.challenge),
          })
        ).status,
        403,
      );
    } finally {
      Date.now = realNow;
    }
    let opts = await (await post('authenticate-options', {})).json();
    const wrong = assertion(opts.challenge);
    wrong.response.signature = randomBytes(72).toString('base64url');
    assert.equal(
      (await post('authenticate-verify', { response: wrong })).status,
      403,
    );
    // A second session cannot use the first session's challenge.
    opts = await (await post('authenticate-options', {})).json();
    const other = await startTestApp({ ...config, storage: undefined });
    try {
      const p = await other.request('/monitor/login');
      const otherCsrf = (await p.text()).match(
        /name="csrf" value="([^"]+)"/,
      )![1]!;
      assert.equal(
        (
          await other.request('/monitor/passkeys/authenticate-verify', {
            method: 'POST',
            headers: {
              origin: config.publicUrl,
              'content-type': 'application/json',
            },
            body: JSON.stringify({
              csrf: otherCsrf,
              response: assertion(opts.challenge),
            }),
          })
        ).status,
        403,
      );
    } finally {
      await other.close();
    }
    const accepted = await post('authenticate-verify', {
      response: assertion(opts.challenge),
    });
    assert.equal(accepted.status, 200);
    for (const section of ['security', 'banks', 'access']) {
      const page = await app.request(
        section === 'banks'
          ? '/monitor/integrations'
          : '/monitor/settings?section=' + section,
      );
      assert.equal(page.status, 200);
      assert.doesNotMatch(await page.text(), /name="ownerKey"/);
    }

    assert.match(accepted.headers.get('set-cookie')!, /Secure/);
    assert.equal(
      (
        await post('authenticate-verify', {
          response: assertion(opts.challenge),
        })
      ).status,
      403,
    );
    page = await app.request('/monitor/settings');
    html = await page.text();
    csrf = html.match(/name="csrf" value="([^"]+)"/)![1]!;
    opts = await (await post('authenticate-options', {})).json();
    assert.equal(
      (
        await post('authenticate-verify', {
          response: assertion(opts.challenge, { counter: 1 }),
        })
      ).status,
      403,
    );
    const pendingLogout = await (await post('authenticate-options', {})).json();
    assert.equal(
      (
        await app.request('/monitor/logout', {
          method: 'POST',
          headers: {
            origin: config.publicUrl,
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({ csrf }),
        })
      ).status,
      303,
    );
    assert.equal(
      (
        await post('authenticate-verify', {
          response: assertion(pendingLogout.challenge, { counter: 2 }),
        })
      ).status,
      403,
    );
    page = await app.request('/monitor/login');
    csrf = (await page.text()).match(/name="csrf" value="([^"]+)"/)![1]!;
    opts = await (await post('authenticate-options', {})).json();
    assert.equal(
      (
        await post('authenticate-verify', {
          response: assertion(opts.challenge, { counter: 2 }),
        })
      ).status,
      200,
    );
    page = await app.request('/monitor/settings');
    csrf = (await page.text()).match(/name="csrf" value="([^"]+)"/)![1]!;
    assert.equal((await post('remove', { id: id64 })).status, 200);
    assert.equal((await app.request('/monitor/settings')).status, 303);
    page = await app.request('/monitor/login');
    html = await page.text();
    assert.doesNotMatch(html, /Sign in with a passkey/);
    assert.doesNotMatch(JSON.stringify(app.audit.snapshot()), new RegExp(id64));
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
