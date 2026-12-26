import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Worker } from 'node:worker_threads';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createAuditStore } from '../src/audit.js';
import { transaction } from '../src/db/database.js';
import { createUsers } from '../src/users.js';
import { testConfig } from './helpers.js';

test('audit waits for a second connection to release its write lock', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'finance-audit-lock-'));
  const path = join(dir, 'audit.sqlite');
  const audit = createAuditStore(path);
  const worker = new Worker(
    `
    const { DatabaseSync } = require('node:sqlite');
    const { parentPort,workerData } = require('node:worker_threads');
    const db=new DatabaseSync(workerData);
    db.exec('BEGIN IMMEDIATE');
    parentPort.postMessage('locked');
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,200);
    db.exec('COMMIT');db.close();
  `,
    { eval: true, workerData: path },
  );
  const exited = once(worker, 'exit');
  try {
    await once(worker, 'message');
    assert.equal(
      audit.record({
        event: 'monitor_login',
        actor: 'owner',
        outcome: 'success',
      }),
      true,
    );
    assert.equal(audit.healthy, true);
    assert.equal(audit.snapshot().events.length, 1);
    await exited;
  } finally {
    await worker.terminate();
    audit.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('transaction preserves the original failure if SQLite already rolled back', () => {
  const db = new DatabaseSync(':memory:');
  const original = new Error('original storage failure');
  try {
    assert.throws(
      () =>
        transaction(db, () => {
          db.exec('ROLLBACK');
          throw original;
        }),
      (error) => error === original,
    );
  } finally {
    db.close();
  }
});

test('two processes safely initialize the same platform and tenant databases', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'finance-concurrent-migration-'));
  const config = {
    ...testConfig(),
    settingsPath: join(dir, 'private', 'settings.json'),
    credentialsKeyFile: join(dir, 'keys', 'credentials.key'),
  };
  const path = join(dir, 'fixture.json');
  writeFileSync(path, JSON.stringify(config), { mode: 0o600 });
  const moduleUrl = new URL('../dist/users.js', import.meta.url).href;
  const code = `import { readFileSync } from 'node:fs';import { createUsers } from ${JSON.stringify(moduleUrl)};const users=createUsers(JSON.parse(readFileSync(process.argv[1],'utf8')));if(users.config('owner').profiles.length!==1)throw Error('Incomplete migration');users.close();`;
  try {
    const run = promisify(execFile);
    await Promise.all([
      run(process.execPath, ['--input-type=module', '-e', code, path]),
      run(process.execPath, ['--input-type=module', '-e', code, path]),
    ]);
    const users = createUsers(config);
    assert.equal(users.config('owner').profiles[0]!.id, 'mizrahi');
    users.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
