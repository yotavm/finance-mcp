import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SCRAPERS, CompanyTypes } from 'israeli-bank-scrapers-core';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { companySchema, profileSchema } from '../src/config.js';
import { providers, credentialFields } from '../src/providers.js';
import { ownerKey, startTestApp, testConfig } from './helpers.js';

const fakeValue = (name: string) =>
  name === 'card6Digits'
    ? '123456'
    : name === 'email'
      ? 'fake@example.com'
      : 'fake-value';
test('provider catalog covers the installed library and validates only the correct login fields', () => {
  assert.deepEqual(
    providers.map((p) => p.id).sort(),
    Object.values(CompanyTypes).sort(),
  );
  for (const provider of providers) {
    assert.equal(companySchema.parse(provider.id), provider.id);
    if (provider.id !== 'oneZero')
      assert.deepEqual(provider.fields, SCRAPERS[provider.id].loginFields);
    for (const name of provider.fields) assert.ok(credentialFields[name]);
    const credentials = Object.fromEntries(
      provider.fields.map((name) => [name, fakeValue(name)]),
    );
    const profile = { id: 'test-profile', company: provider.id, credentials };
    assert.equal(profileSchema.safeParse(profile).success, true);
    const missing = { ...credentials };
    delete missing[provider.fields[0]!];
    assert.equal(
      profileSchema.safeParse({ ...profile, credentials: missing }).success,
      false,
    );
    assert.equal(
      profileSchema.safeParse({
        ...profile,
        credentials: { ...credentials, extraSecret: 'not-allowed' },
      }).success,
      false,
    );
  }
  assert.equal(
    profileSchema.safeParse({
      id: 'test',
      company: 'isracard',
      credentials: {
        id: 'fake-id',
        password: 'fake-password',
        card6Digits: '12345x',
      },
    }).success,
    false,
  );
});

test('every provider can be saved with its own fields; credential values never appear in settings HTML', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'finance-providers-'));
  const config = { ...testConfig(), settingsPath: join(dir, 'settings.json') };
  const app = await startTestApp(config);
  try {
    const form = await app.request('/monitor/login');
    const nonce = /name="csrf" value="([^"]+)"/.exec(await form.text())![1]!;
    const post = (path: string, fields: Record<string, string>) =>
      app.request(path, {
        method: 'POST',
        headers: {
          origin: config.publicUrl,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams(fields),
      });
    await post('/monitor/login', { csrf: nonce, ownerKey });
    const page = await app.request('/monitor/integrations');
    const html = await page.text();
    const csrf = /name="csrf" value="([^"]+)"/.exec(html)![1]!;
    for (const provider of providers) {
      assert.match(html, new RegExp('value="' + provider.id + '"'));
      const credentials = Object.fromEntries(
        provider.fields.map((name) => [name, fakeValue(name)]),
      );
      const response = await post('/monitor/settings/banks', {
        csrf,
        ownerKey,
        action: 'create',
        company: provider.id,
        displayName: 'My ' + provider.name,
        ...credentials,
      });
      assert.equal(response.status, 303, provider.id);
      const profile = config.profiles.find(
        (p) => p.displayName === 'My ' + provider.name,
      )!;
      assert.match(profile.id, /^[a-z0-9_-]{1,40}$/);
      assert.deepEqual(profile.credentials, credentials);
      const rendered = await (
        await app.request('/monitor/integrations')
      ).text();
      assert.doesNotMatch(rendered, /fake-value|fake@example.com/);
      const deleted = await post('/monitor/settings/banks', {
        csrf,
        ownerKey,
        action: 'delete',
        profileId: profile.id,
        company: provider.id,
      });
      assert.equal(deleted.status, 303);
      assert.equal(
        config.profiles.some((p) => p.id === profile.id),
        false,
      );
    }
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
