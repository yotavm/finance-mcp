import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  mkdtempSync,
  rmSync,
  renameSync,
  existsSync,
  writeFileSync,
  readFileSync,
  chmodSync,
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createUsers } from '../src/users.js';
import { createAuditStore } from '../src/audit.js';
import { loadConfig } from '../src/config.js';
import { testConfig } from './helpers.js';

test('missing initialized tenant or platform databases fail closed instead of resetting permissions', () => {
  const dir = mkdtempSync(join(tmpdir(), 'finance-lost-database-'));
  const config = {
    ...testConfig(),
    settingsPath: join(dir, 'settings.json'),
    credentialsKeyFile: join(dir, 'keys', 'credentials.key'),
  };
  const users = createUsers(config);
  users.create({ id: 'alex', name: 'Alex' });
  const paths = [
    config.storage!.path,
    users.config('alex').storage!.path,
    join(dir, 'platform.sqlite'),
  ];
  users.close();
  try {
    for (const path of paths) {
      renameSync(path, path + '.saved');
      assert.throws(
        () => createUsers({ ...config, storage: undefined }),
        /missing/,
      );
      assert.equal(existsSync(path), false);
      renameSync(path + '.saved', path);
    }
    const ownerPath = paths[0]!;
    renameSync(ownerPath, ownerPath + '.saved');
    writeFileSync(ownerPath, '', { mode: 0o600 });
    assert.throws(
      () => createUsers({ ...config, storage: undefined }),
      /missing/,
    );
    assert.equal(readFileSync(ownerPath).length, 0);
    rmSync(ownerPath);
    renameSync(ownerPath + '.saved', ownerPath);
    const restored = createUsers({ ...config, storage: undefined });
    assert.equal(restored.config('owner').profiles.length, 1);
    assert.equal(restored.active('alex'), true);
    restored.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('audit batch failure rolls back all buckets before retrying', () => {
  const dir = mkdtempSync(join(tmpdir(), 'finance-audit-batch-'));
  const path = join(dir, 'audit.sqlite');
  let now = Date.now();
  const audit = createAuditStore(path, () => now);
  const db = new DatabaseSync(path);
  try {
    audit.record({ event: 'mcp_request', outcome: 'denied' });
    db.exec(
      "CREATE TRIGGER reject_second_bucket BEFORE INSERT ON audit WHEN NEW.event='monitor_login' BEGIN SELECT RAISE(ABORT,'test failure'); END",
    );
    now += 60_000;
    assert.equal(
      audit.record({ event: 'monitor_login', outcome: 'denied' }),
      false,
    );
    assert.equal(db.prepare('SELECT count(*) AS n FROM audit').get()!.n, 0);
    db.exec('DROP TRIGGER reject_second_bucket');
    assert.equal(audit.snapshot().counts.denied, 2);
    assert.equal(audit.snapshot().counts.denied, 2);
  } finally {
    db.close();
    audit.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('legacy audit without occurrences migrates with one occurrence per row', () => {
  const dir = mkdtempSync(join(tmpdir(), 'finance-old-audit-'));
  const path = join(dir, 'old.sqlite');
  const db = new DatabaseSync(path);
  db.exec(
    'CREATE TABLE audit (id INTEGER PRIMARY KEY,time INTEGER,event TEXT,actor TEXT,outcome TEXT,reason TEXT,status INTEGER,durationMs INTEGER,peer TEXT)',
  );
  db.prepare(
    "INSERT INTO audit VALUES (1,?,'monitor_login','owner','success',NULL,200,NULL,NULL)",
  ).run(Date.now());
  db.close();
  chmodSync(path, 0o600);
  const config = {
    ...testConfig(),
    settingsPath: join(dir, 'settings.json'),
    auditDbPath: path,
  };
  const users = createUsers(config);
  const audit = createAuditStore(config.storage!.path);
  try {
    assert.equal(audit.snapshot().events[0]!.occurrences, 1);
  } finally {
    audit.close();
    users.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('banks editor preserves concurrent access restrictions and redacts configuration failures', () => {
  const dir = mkdtempSync(join(tmpdir(), 'finance-banks-race-'));
  const script = (name: string) =>
    fileURLToPath(new URL('../scripts/' + name + '.ts', import.meta.url));
  const run = (name: string, env = process.env) =>
    execFileSync(
      process.execPath,
      ['--import', import.meta.resolve('tsx'), script(name)],
      { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] },
    );
  let users: ReturnType<typeof createUsers> | undefined;
  try {
    run('setup');
    const editor = join(dir, 'editor.cjs');
    writeFileSync(
      editor,
      `#!/usr/bin/env node
const fs=require('fs'),{DatabaseSync}=require('node:sqlite'),p=require('path');
const platform=new DatabaseSync('private-settings/platform.sqlite');
const id=platform.prepare("SELECT tenant_id FROM users WHERE id='owner'").get().tenant_id;
platform.close();
const db=new DatabaseSync(p.join('private-settings/tenants',id,'finance.sqlite'));
db.exec("UPDATE access_settings SET api_enabled=0; INSERT INTO disabled_clients (id) VALUES ('finance-claude')");
db.close();
fs.writeFileSync(process.argv[2],JSON.stringify([{id:'max',company:'max',credentials:{username:'fake-user',password:'fake-password'}}]));
`,
      { mode: 0o700 },
    );
    run('banks', { ...process.env, EDITOR: editor });
    const config = loadConfig({
      SECRETS_FILE: join(dir, 'secrets/finance.env'),
      SETTINGS_FILE: join(dir, 'private-settings/settings.json'),
    });
    users = createUsers(config);
    assert.equal(config.apiEnabled, false);
    assert.deepEqual(config.disabledClientIds, ['finance-claude']);
    assert.equal(config.profiles[0]!.id, 'max');
    const secretPath = join(dir, 'secrets/finance.env');
    const env = readFileSync(secretPath, 'utf8').replace(
      /^BANK_PROFILES_JSON=.*$/m,
      "BANK_PROFILES_JSON='[sensitive-marker-that-must-not-print'",
    );
    writeFileSync(secretPath, env, { mode: 0o600 });
    const existingEdit = join(dir, 'secrets/.profiles-edit.json');
    writeFileSync(existingEdit, 'owned by another edit session', {
      mode: 0o600,
    });
    const failure = spawnSync(
      process.execPath,
      ['--import', import.meta.resolve('tsx'), script('banks')],
      { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
    assert.equal(failure.status, 1);
    assert.doesNotMatch(
      failure.stdout + failure.stderr,
      /sensitive-marker|SyntaxError|ZodError/,
    );
    assert.match(failure.stderr, /Profiles were not saved/);
    assert.equal(
      readFileSync(existingEdit, 'utf8'),
      'owned by another edit session',
    );
  } finally {
    users?.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
