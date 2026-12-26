import { newClient } from '../src/workspace-clients.js';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { isAuthorized } from '../src/oauth.js';
import { ownerKey, startTestApp, testConfig } from './helpers.js';

for (const personal of [
  undefined,
  'finance-claude',
  'finance-chatgpt',
  'custom',
] as const)
  test(`${personal ?? 'Shared'} OAuth requires PKCE and approval, rejects replay and rotates refresh tokens`, async () => {
    const config = testConfig();
    if (personal && personal !== 'custom')
      config.clients[0]!.client_id = personal;
    const app = await startTestApp(config);
    try {
      let pair = { id: 'test-client', secret: 's'.repeat(43) };
      if (personal) {
        const result = newClient({
          app: personal,
          name: 'Sample',
          callback:
            personal === 'custom'
              ? 'https://client.example/callback'
              : undefined,
        });
        assert.ok(result.success);
        config.storage!.saveClient(result.data);
        pair = result.data;
      }
      const discoveryResponse = await app.request(
        '/.well-known/oauth-authorization-server',
      );
      assert.equal(discoveryResponse.status, 200);
      const discovery = await discoveryResponse.json();
      assert.equal(discovery.issuer, config.publicUrl);
      assert.equal(
        discovery.authorization_response_iss_parameter_supported,
        true,
      );
      assert.deepEqual(discovery.code_challenge_methods_supported, ['S256']);
      assert.deepEqual(discovery.token_endpoint_auth_methods_supported, [
        'client_secret_post',
      ]);
      const verifier = randomBytes(32).toString('base64url');
      const challenge = createHash('sha256')
        .update(verifier)
        .digest('base64url');
      const authorization = new URL(discovery.authorization_endpoint);
      authorization.search = new URLSearchParams({
        client_id: pair.id,
        response_type: 'code',
        redirect_uri: 'https://client.example/callback',
        scope: 'openid offline_access bank:read',
        resource: `${config.publicUrl}/mcp`,
        state: 'test-state',
        code_challenge: challenge,
        code_challenge_method: 'S256',
        prompt: 'consent',
      }).toString();
      const missingPkce = new URL(authorization);
      missingPkce.searchParams.delete('code_challenge');
      missingPkce.searchParams.delete('code_challenge_method');
      const rejected = await app.request(missingPkce.toString());
      assert.ok(
        rejected.status === 400 ||
          rejected.headers.get('location')?.includes('invalid_request'),
      );
      const unsafeRedirect = new URL(authorization);
      unsafeRedirect.searchParams.set(
        'redirect_uri',
        'https://attacker.example/callback',
      );
      const unsafe = await app.request(unsafeRedirect.toString());
      assert.equal(unsafe.status, 400);
      assert.equal(unsafe.headers.get('location'), null);
      const wrongResource = new URL(authorization);
      wrongResource.searchParams.set('resource', 'https://other.example/mcp');
      const wrong = await app.request(wrongResource.toString());
      assert.match(
        wrong.headers.get('location') ?? (await wrong.text()),
        /invalid_target/,
      );
      const initial = await app.request(authorization.toString());
      assert.equal(initial.status, 303);
      const interactionPath = initial.headers.get('location')!;
      const form = await app.request(interactionPath);
      assert.equal(form.status, 200);
      const html = await form.text();
      assert.doesNotMatch(html, /private-password|private-user/);
      const csrf = /name="csrf" value="([^"]+)"/.exec(html)?.[1];
      assert.ok(csrf);
      const approve = (key: string, csrfValue = csrf) =>
        app.request(interactionPath, {
          method: 'POST',
          headers: {
            origin: config.publicUrl,
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({ ownerKey: key, csrf: csrfValue }),
        });
      assert.equal((await approve(ownerKey, 'wrong-csrf')).status, 403);
      assert.equal((await approve('wrong-owner-key')).status, 403);
      for (let i = 0; i < 10; i++) await approve('wrong-owner-key');
      assert.equal((await approve('wrong-owner-key')).status, 429);
      const approved = await approve(ownerKey);
      assert.equal(approved.status, 303);
      const completed = await app.request(approved.headers.get('location')!);
      assert.equal(completed.status, 303);
      const redirect = new URL(completed.headers.get('location')!);
      assert.equal(redirect.origin, 'https://client.example');
      assert.equal(redirect.searchParams.get('state'), 'test-state');
      assert.equal(redirect.searchParams.get('iss'), config.publicUrl);
      const code = redirect.searchParams.get('code');
      assert.ok(code, redirect.toString());
      const exchange = (body: Record<string, string>) =>
        app.request(discovery.token_endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: pair.id,
            client_secret: pair.secret,
            resource: `${config.publicUrl}/mcp`,
            ...body,
          }),
        });
      const codeParams = {
        grant_type: 'authorization_code',
        code,
        code_verifier: verifier,
        redirect_uri: 'https://client.example/callback',
      };
      const tokensResponse = await exchange(codeParams);
      const tokens = await tokensResponse.json();
      assert.equal(tokensResponse.status, 200, JSON.stringify(tokens));
      assert.equal(tokens.expires_in, 900);
      const monitor = await app.request('/monitor', {
        headers: { authorization: `Bearer ${tokens.access_token}` },
      });
      assert.equal(monitor.status, 303);
      assert.equal(monitor.headers.get('location'), '/monitor/login');
      assert.ok(tokens.refresh_token);
      assert.equal(
        await isAuthorized(
          app.provider,
          `Bearer ${tokens.access_token}`,
          config,
        ),
        true,
      );
      const protectedResponse = await app.request('/mcp', {
        method: 'GET',
        headers: { authorization: `Bearer ${tokens.access_token}` },
      });
      assert.equal(protectedResponse.status, 405);
      const refreshed = await exchange({
        grant_type: 'refresh_token',
        refresh_token: tokens.refresh_token,
      });
      const rotated = await refreshed.json();
      assert.equal(refreshed.status, 200, JSON.stringify(rotated));
      assert.notEqual(rotated.refresh_token, tokens.refresh_token);
      const refreshReplay = await exchange({
        grant_type: 'refresh_token',
        refresh_token: tokens.refresh_token,
      });
      assert.equal(refreshReplay.status, 400);
      assert.equal(
        await isAuthorized(
          app.provider,
          `Bearer ${rotated.access_token}`,
          config,
        ),
        false,
      );
      assert.equal((await exchange(codeParams)).status, 400);
    } finally {
      await app.close();
    }
  });
