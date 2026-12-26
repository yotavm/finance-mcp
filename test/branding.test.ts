import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderLoginPage } from '../src/ui/monitor/login-page.js';
import { startTestApp } from './helpers.js';

test('first sign-in instructions distinguish the owner from a member', () => {
  const options = { csrf: 'fake', passkeysEnabled: false };
  const owner = renderLoginPage(options);
  assert.match(owner, /Where do I find my key/);
  assert.match(owner, /secrets\/client-access.json/);
  assert.match(owner, /Settings → Security/);
  const member = renderLoginPage({ ...options, username: 'member' });
  assert.match(member, /workspace administrator/);
  assert.doesNotMatch(member, /client-access.json/);
  assert.doesNotMatch(
    renderLoginPage({ ...options, passkeysEnabled: true }),
    /first-signin/,
  );
});

test('login mark and favicon load without an authenticated session', async () => {
  const app = await startTestApp();
  try {
    for (const asset of ['mark', 'favicon']) {
      const response = await app.request('/monitor/brand/' + asset + '.svg');
      assert.equal(response.status, 200);
      assert.match(
        response.headers.get('content-type') ?? '',
        /image\/svg\+xml/,
      );
      assert.match(await response.text(), /viewBox="0 0 32 32"/);
    }
  } finally {
    await app.close();
  }
});
