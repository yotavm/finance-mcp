import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config.js';
import { saveSettings } from '../src/settings-store.js';
import { hashSecret } from '../src/security.js';

test('setup, local editing and token rotation protect files and preserve special characters', () => {
  const directory = mkdtempSync(join(tmpdir(), 'finance-setup-'));
  const run = (script: string, env = process.env) =>
    execFileSync(
      process.execPath,
      [
        '--import',
        import.meta.resolve('tsx'),
        fileURLToPath(new URL(`../scripts/${script}.ts`, import.meta.url)),
      ],
      {
        cwd: directory,
        env,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
  try {
    const setupOutput = run('setup', {
      ...process.env,
      PUBLIC_URL: 'https://mcp.example.org',
    });
    const access = JSON.parse(
      readFileSync(join(directory, 'secrets/client-access.json'), 'utf8'),
    );
    assert.equal(access.url, 'https://mcp.example.org/mcp');
    const envFile = join(directory, 'secrets/finance.env');
    assert.equal(statSync(envFile).mode & 0o777, 0o600);
    assert.equal(statSync(join(directory, 'secrets')).mode & 0o777, 0o700);
    assert.equal(setupOutput.includes(access.ownerKey), false);
    assert.throws(() => run('setup'));
    const profiles = [
      {
        id: 'max',
        company: 'max',
        credentials: {
          username: 'test-user',
          password: 'quotes\'" and $dollar `backtick` \\slash',
        },
      },
    ];
    const editor = join(directory, 'fixture-editor.cjs');
    writeFileSync(
      editor,
      `#!/usr/bin/env node\nrequire('node:fs').writeFileSync(process.argv[2], ${JSON.stringify(JSON.stringify(profiles))});\n`,
      { mode: 0o700 },
    );
    run('banks', { ...process.env, EDITOR: editor });
    assert.deepEqual(
      loadConfig({
        SECRETS_FILE: envFile,
        SETTINGS_FILE: join(directory, 'private-settings/settings.json'),
      }).profiles,
      profiles,
    );
    const rotatedOutput = run('token');
    const newToken = readFileSync(
      join(directory, 'secrets/api-token.txt'),
      'utf8',
    ).trim();
    const config = loadConfig({
      SECRETS_FILE: envFile,
      SETTINGS_FILE: join(directory, 'private-settings/settings.json'),
    });
    assert.equal(config.apiTokenHash, hashSecret(newToken));
    assert.notEqual(config.apiTokenHash, hashSecret(access.apiToken));
    assert.equal(config.ownerKeyHash, hashSecret(access.ownerKey));
    assert.deepEqual(config.profiles, profiles);
    assert.equal(rotatedOutput.includes(newToken), false);
    assert.equal(statSync(envFile).mode & 0o777, 0o600);
    saveSettings(config, {
      profiles: [],
      disabledClientIds: [],
      apiEnabled: false,
    });
    run('banks', { ...process.env, EDITOR: editor });
    const managed = loadConfig({
      SECRETS_FILE: envFile,
      SETTINGS_FILE: join(directory, 'private-settings/settings.json'),
    });
    assert.deepEqual(managed.profiles, profiles);
    assert.equal(managed.apiEnabled, false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
