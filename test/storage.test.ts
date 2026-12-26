import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  renameSync,
  statSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createUsers } from '../src/users.js';
import { createAuditStore } from '../src/audit.js';
import { saveSettings } from '../src/settings-store.js';
import { hashSecret } from '../src/security.js';
import { testConfig } from './helpers.js';
const privateWrite = (path: string, value: unknown) => {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  writeFileSync(path, JSON.stringify(value), { mode: 0o600 });
};
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'finance-sqlite-'));
  const config = {
    ...testConfig(),
    settingsPath: join(dir, 'private', 'settings.json'),
    credentialsKeyFile: join(dir, 'keys', 'credentials.key'),
    auditDbPath: join(dir, 'old-audit.sqlite'),
  };
  return { dir, config };
}

test('migration preserves users, private profiles, passkeys and audit; SQLite becomes authoritative', () => {
  const { dir, config } = fixture();
  const memberKey = 'fake-member-access-key';
  privateWrite(config.settingsPath, {
    profiles: [],
    disabledClientIds: ['test-client', 'test-client'],
    apiEnabled: false,
  });
  privateWrite(join(dirname(config.settingsPath), 'users.json'), [
    {
      id: 'alex',
      name: 'Alex',
      keyHash: hashSecret(memberKey),
      enabled: false,
    },
  ]);
  const legacyMember = join(
    dirname(config.settingsPath),
    'users',
    'alex',
    'settings.json',
  );
  privateWrite(legacyMember, {
    profiles: [
      {
        id: 'max',
        company: 'max',
        credentials: {
          username: 'migration-user-marker',
          password: 'migration-password-marker',
        },
      },
    ],
    disabledClientIds: [],
    apiEnabled: false,
  });
  const key = {
    id: 'fake-id',
    publicKey: 'fake-public-key',
    counter: 7,
    label: 'Device',
  };
  privateWrite(join(dirname(legacyMember), 'passkeys.json'), [key]);
  const oldAudit = createAuditStore(config.auditDbPath);
  oldAudit.record({
    event: 'monitor_login',
    actor: 'owner',
    outcome: 'success',
  });
  oldAudit.close();
  let users = createUsers(config);
  try {
    assert.deepEqual(config.profiles, []);
    assert.equal(config.apiEnabled, false);
    assert.deepEqual(config.disabledClientIds, ['test-client']);
    assert.equal(users.active('alex'), false);
    assert.equal(users.authenticate('alex', memberKey), undefined);
    users.setEnabled('alex', true);
    const member = users.config('alex');
    assert.equal(
      member.profiles[0]!.credentials.password,
      'migration-password-marker',
    );
    assert.deepEqual(member.storage!.readPasskeys(), [key]);
    assert.notEqual(member.storage!.path, config.storage!.path);
    assert.doesNotMatch(member.storage!.path, /alex/);
    assert.equal(statSync(member.storage!.path).mode & 0o777, 0o600);
    assert.equal(statSync(config.credentialsKeyFile).mode & 0o777, 0o600);
    assert.doesNotMatch(
      readFileSync(member.storage!.path).toString(),
      /migration-password-marker|migration-user-marker/,
    );
    const audit = createAuditStore(config.storage!.path);
    assert.equal(
      audit.snapshot().events.filter((e) => e.event === 'monitor_login').length,
      1,
    );
    audit.close();
    saveSettings(member, {
      profiles: [],
      disabledClientIds: ['test-client'],
      apiEnabled: false,
    });
    const tenantPath = member.storage!.path;
    users.close();
    // Old files are retained for rollback, but must never overwrite migrated records.
    privateWrite(legacyMember, {
      profiles: config.profiles,
      disabledClientIds: [],
      apiEnabled: true,
    });
    privateWrite(config.settingsPath, {
      profiles: testConfig().profiles,
      disabledClientIds: [],
      apiEnabled: true,
    });
    users = createUsers({ ...config, storage: undefined });
    assert.deepEqual(users.config('alex').profiles, []);
    assert.equal(users.config('alex').storage!.path, tenantPath);
    assert.equal(users.config('owner').apiEnabled, false);
    const reopenedAudit = createAuditStore(users.config('owner').storage!.path);
    assert.equal(
      reopenedAudit.snapshot().events.filter((e) => e.event === 'monitor_login')
        .length,
      1,
    );
    reopenedAudit.close();
    assert.equal(users.authenticate('alex', memberKey), 'alex');
  } finally {
    users.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('encrypted tenant storage rejects wrong keys, missing keys and cross-tenant ciphertext; writes roll back', () => {
  const { dir, config } = fixture();
  let users = createUsers(config);
  try {
    const created = users.create({ id: 'alex', name: 'Alex' });
    const member = users.config(created.id);
    saveSettings(member, {
      profiles: testConfig().profiles,
      disabledClientIds: [],
      apiEnabled: false,
    });
    const before = member.storage!.readSettings();
    assert.throws(() =>
      member.storage!.writeSettings({
        ...before,
        profiles: [],
        disabledClientIds: ['invalid'.repeat(50)],
      }),
    );
    assert.deepEqual(member.storage!.readSettings(), before);
    const fault = new DatabaseSync(member.storage!.path);
    fault.exec(
      "CREATE TRIGGER reject_profile BEFORE INSERT ON bank_profiles BEGIN SELECT RAISE(ABORT, 'test storage failure'); END",
    );
    try {
      assert.throws(() => member.storage!.writeSettings(before));
    } finally {
      fault.exec('DROP TRIGGER reject_profile');
      fault.close();
    }
    assert.deepEqual(member.storage!.readSettings(), before);

    const ownerPath = config.storage!.path,
      memberPath = member.storage!.path;
    users.close();
    renameSync(config.credentialsKeyFile, config.credentialsKeyFile + '.saved');
    assert.throws(
      () => createUsers({ ...config, storage: undefined }),
      /missing/,
    );
    writeFileSync(config.credentialsKeyFile, Buffer.alloc(32, 1), {
      mode: 0o600,
    });
    assert.throws(() => createUsers({ ...config, storage: undefined }));
    rmSync(config.credentialsKeyFile);
    renameSync(config.credentialsKeyFile + '.saved', config.credentialsKeyFile);
    users = createUsers({ ...config, storage: undefined });
    users.close();
    const ownerDb = new DatabaseSync(ownerPath),
      memberDb = new DatabaseSync(memberPath);
    const ciphertext = ownerDb
      .prepare('SELECT encrypted_credentials FROM bank_profiles WHERE id=?')
      .get('mizrahi')!.encrypted_credentials;
    memberDb
      .prepare('UPDATE bank_profiles SET encrypted_credentials=? WHERE id=?')
      .run(ciphertext!, 'mizrahi');
    ownerDb.close();
    memberDb.close();
    assert.throws(() => createUsers({ ...config, storage: undefined }));
  } finally {
    users.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('an interrupted import can resume without overwriting completed tenants; new accounts never import orphan files', () => {
  const { dir, config } = fixture();
  const userPath = join(dirname(config.settingsPath), 'users.json');
  privateWrite(userPath, [
    {
      id: 'alex',
      name: 'Alex',
      keyHash: hashSecret('fake-key'),
      enabled: true,
    },
  ]);
  const passkeyPath = join(
    dirname(config.settingsPath),
    'users',
    'alex',
    'passkeys.json',
  );
  privateWrite(passkeyPath, [{ broken: true }]);
  assert.throws(() => createUsers(config));
  privateWrite(passkeyPath, []);
  const users = createUsers({ ...config, storage: undefined });
  try {
    assert.equal(users.list()[0]!.id, 'alex');
    assert.equal(users.config('owner').profiles[0]!.id, 'mizrahi');
    privateWrite(
      join(dirname(config.settingsPath), 'users', 'orphan', 'settings.json'),
      {
        profiles: testConfig().profiles,
        disabledClientIds: [],
        apiEnabled: true,
      },
    );
    users.create({ id: 'orphan', name: 'New user' });
    assert.deepEqual(users.config('orphan').profiles, []);
  } finally {
    users.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('tenant schema version one upgrades display names without changing credentials or permissions', () => {
  const { dir, config } = fixture();
  let users = createUsers(config);
  const path = config.storage!.path;
  const before = config.storage!.readSettings();
  users.close();
  const old = new DatabaseSync(path);
  old.exec(
    'DROP TABLE debug_reports; ALTER TABLE bank_profiles DROP COLUMN display_name; PRAGMA user_version=1',
  );
  old.close();
  users = createUsers({ ...config, storage: undefined });
  try {
    const owner = users.config('owner');
    assert.deepEqual(owner.storage!.readSettings(), before);
    const profiles = owner.profiles.map((p) => ({
      ...p,
      displayName: 'Mizrahi Cedar 4821',
    }));
    owner.storage!.writeProfiles(profiles);
    assert.equal(
      owner.storage!.readSettings().profiles[0]!.displayName,
      'Mizrahi Cedar 4821',
    );
    const db = new DatabaseSync(path);
    assert.equal(db.prepare('PRAGMA user_version').get()!.user_version, 3);
    db.close();
  } finally {
    users.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('private debug reports are encrypted, tenant isolated, bounded, deleted and expired', () => {
  const { dir, config } = fixture();
  const users = createUsers(config);
  try {
    const store = config.storage!;
    const report = {
      phase: 'login',
      elapsedMs: 123,
      timeline: [{ phase: 'login', elapsedMs: 10 }],
      screenshotStatus: 'captured',
      screenshot: Buffer.from('fake-screenshot-marker').toString('base64'),
    };
    const id = store.saveDebug(report);
    assert.deepEqual(store.readDebug(id), report);
    const db = new DatabaseSync(store.path);
    try {
      const ciphertext = String(
        db
          .prepare('SELECT encrypted_report FROM debug_reports WHERE id=?')
          .get(id)!.encrypted_report,
      );
      assert.ok(!ciphertext.includes(report.screenshot));
      assert.doesNotMatch(ciphertext, /fake-screenshot-marker|timeline/);
      users.create({ id: 'debugmember', name: 'Debug member' });
      assert.equal(
        users.config('debugmember').storage!.readDebug(id),
        undefined,
      );
      for (let i = 0; i < 3; i++) store.saveDebug(report);
      assert.equal(store.readDebug(id), undefined);
      assert.equal(
        db.prepare('SELECT count(*) AS n FROM debug_reports').get()!.n,
        3,
      );
      const removed = store.saveDebug(report);
      store.deleteDebug(removed);
      assert.equal(store.readDebug(removed), undefined);
      const expired = store.saveDebug(report);
      db.prepare('UPDATE debug_reports SET expires_at=? WHERE id=?').run(
        Date.now() - 1,
        expired,
      );
      assert.equal(store.readDebug(expired), undefined);
      assert.equal(
        db.prepare('SELECT id FROM debug_reports WHERE id=?').get(expired),
        undefined,
      );
      assert.throws(() => store.saveDebug({ ...report, rawError: 'secret' }));
    } finally {
      db.close();
    }
  } finally {
    users.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('existing Claude pair migrates encrypted, survives restart and stays revoked', async () => {
  const { openTenant } = await import('../src/db/tenant.js');
  const { tenantCipher } = await import('../src/db/database.js');
  const { dir } = fixture();
  const path = join(dir, 'workspace.sqlite');
  const master = Buffer.alloc(32, 3);
  const tenant = crypto.randomUUID();
  const open = () => openTenant(path, tenant, master, testConfig());
  try {
    open().close();
    const legacy = {
      id: 'finance-claude-' + crypto.randomUUID(),
      secret: 'q'.repeat(43),
    };
    const db = new DatabaseSync(path);
    db.prepare('INSERT INTO storage_meta (key,value) VALUES (?,?)').run(
      'claude_oauth',
      tenantCipher(master, tenant).encrypt(legacy, 'claude_oauth'),
    );
    db.close();
    const migrated = open();
    assert.ok(migrated.clients.get(legacy.id)?.secret === legacy.secret);
    migrated.close();
    assert.equal(readFileSync(path).includes(legacy.secret), false);
    const restarted = open();
    assert.equal(restarted.clients.get(legacy.id)?.app, 'finance-claude');
    restarted.revokeClient(legacy.id);
    restarted.close();
    const revoked = open();
    assert.equal(revoked.clients.size, 0);
    revoked.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
