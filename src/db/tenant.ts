import {
  clientFields,
  savedClient,
  type WorkspaceClient,
} from '../workspace-clients.js';
import { randomUUID } from 'node:crypto';
import { debugReportSchema, debugRetentionMs } from '../bank-debug.js';
import { existsSync, lstatSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { settingsSchema, type Config } from '../config.js';
import { credentialsSchema, type Credential } from './validation.js';
import {
  openDatabase,
  privateJson,
  tenantCipher,
  transaction,
} from './database.js';
// Version 1 is shared by every tenant, including the original owner.
const schemaSql = `
CREATE TABLE storage_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE bank_profiles (id TEXT PRIMARY KEY, company TEXT NOT NULL, encrypted_credentials TEXT NOT NULL);
CREATE TABLE access_settings (id INTEGER PRIMARY KEY CHECK(id=1), api_enabled INTEGER NOT NULL);
CREATE TABLE disabled_clients (id TEXT PRIMARY KEY);
CREATE TABLE passkeys (id TEXT PRIMARY KEY, public_key TEXT NOT NULL, counter INTEGER NOT NULL, label TEXT NOT NULL);
CREATE TABLE audit (id INTEGER PRIMARY KEY,time INTEGER NOT NULL,event TEXT NOT NULL,actor TEXT NOT NULL,outcome TEXT NOT NULL,reason TEXT,status INTEGER,durationMs INTEGER,peer TEXT,occurrences INTEGER NOT NULL DEFAULT 1);
CREATE INDEX audit_time ON audit(time);
`;
export function openTenant(
  path: string,
  tenantId: string,
  master: Buffer,
  legacy: Config,
  requireExisting = false,
) {
  const connection = openDatabase(path, schemaSql, [
    'ALTER TABLE bank_profiles ADD COLUMN display_name TEXT',
    'CREATE TABLE debug_reports (id TEXT PRIMARY KEY,expires_at INTEGER NOT NULL,encrypted_report TEXT NOT NULL)',
  ]);
  const { raw } = connection;
  const getMeta = (key: string) =>
    raw.prepare('SELECT value FROM storage_meta WHERE key=?').get(key)?.value;
  const setMeta = (key: string, value: string) =>
    raw
      .prepare('INSERT INTO storage_meta (key,value) VALUES (?,?)')
      .run(key, value);
  const cipher = tenantCipher(master, tenantId);
  const putProfiles = (input: unknown) => {
    const profiles = settingsSchema.shape.profiles.parse(input);
    raw.exec('DELETE FROM bank_profiles');
    const insert = raw.prepare(
      'INSERT INTO bank_profiles (id,company,encrypted_credentials,display_name) VALUES (?,?,?,?)',
    );
    for (const p of profiles)
      insert.run(
        p.id,
        p.company,
        cipher.encrypt(p.credentials, p.id + ':' + p.company),
        p.displayName ?? null,
      );
  };
  const putSettings = (input: unknown) => {
    const settings = settingsSchema.parse(input);
    putProfiles(settings.profiles);
    raw
      .prepare(
        'INSERT INTO access_settings (id,api_enabled) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET api_enabled=excluded.api_enabled',
      )
      .run(Number(settings.apiEnabled));
    raw.exec('DELETE FROM disabled_clients');
    for (const id of settings.disabledClientIds)
      raw.prepare('INSERT INTO disabled_clients (id) VALUES (?)').run(id);
  };
  const putPasskeys = (input: Credential[]) => {
    const next = credentialsSchema.parse(input);
    raw.exec('DELETE FROM passkeys');
    const insert = raw.prepare(
      'INSERT INTO passkeys (id,public_key,counter,label) VALUES (?,?,?,?)',
    );
    for (const key of next)
      insert.run(key.id, key.publicKey, key.counter, key.label);
  };
  try {
    const bound = getMeta('tenant_id');
    if (bound && bound !== tenantId)
      throw new Error('Tenant database identity mismatch');
    if (requireExisting && !bound)
      throw new Error('Initialized tenant data is missing');
    if (!bound) {
      // Import completes in one transaction; a failed import is retried without overwriting a completed tenant.
      const settings =
        legacy.settingsPath && existsSync(legacy.settingsPath)
          ? privateJson(legacy.settingsPath)
          : {
              profiles: legacy.profiles,
              disabledClientIds: legacy.disabledClientIds ?? [],
              apiEnabled: legacy.apiEnabled !== false,
            };
      const keyPath = legacy.settingsPath
        ? join(dirname(legacy.settingsPath), 'passkeys.json')
        : undefined;
      const keys =
        keyPath && existsSync(keyPath)
          ? credentialsSchema.parse(privateJson(keyPath))
          : [];
      transaction(raw, () => {
        putSettings(settings);
        putPasskeys(keys);
        setMeta('tenant_id', tenantId);
      });
    }
    // CLI setup may precede the legacy Docker audit mount. Import it once when available.
    const auditPath = legacy.auditDbPath;
    const importedAudit = getMeta('legacy_audit_imported');
    if (
      !importedAudit &&
      auditPath &&
      auditPath !== path &&
      existsSync(auditPath)
    ) {
      const info = lstatSync(auditPath);
      if (!info.isFile() || (info.mode & 0o077) !== 0)
        throw new Error('Legacy audit must be private');
      raw.prepare('ATTACH DATABASE ? AS legacy_audit').run(auditPath);
      try {
        transaction(raw, () => {
          const countColumn = raw
            .prepare('PRAGMA legacy_audit.table_info(audit)')
            .all()
            .some((c) => c.name === 'occurrences')
            ? 'occurrences'
            : '1';
          raw.exec(
            'INSERT INTO audit (time,event,actor,outcome,reason,status,durationMs,peer,occurrences) SELECT time,event,actor,outcome,reason,status,durationMs,peer,' +
              countColumn +
              ' FROM legacy_audit.audit',
          );
          setMeta('legacy_audit_imported', '1');
        });
      } finally {
        raw.exec('DETACH DATABASE legacy_audit');
      }
    }
    // Detect a missing/wrong key before serving any request, even if there are no profiles.
    const proof = getMeta('key_check');
    if (proof) cipher.decrypt(String(proof), 'key_check');
    else setMeta('key_check', cipher.encrypt({ valid: true }, 'key_check'));
    const clients = new Map<string, WorkspaceClient>();
    const legacyKey = 'claude_oauth';
    const saved = getMeta(legacyKey);
    if (saved) {
      const old = clientFields
        .pick({ id: true, secret: true })
        .parse(cipher.decrypt(String(saved), legacyKey));
      const client = savedClient.parse({
        ...old,
        app: 'finance-claude',
        name: 'Claude',
      });
      transaction(raw, () => {
        const key = 'oauth:' + client.id;
        setMeta(key, cipher.encrypt(client, key));
        raw.prepare('DELETE FROM storage_meta WHERE key=?').run(legacyKey);
      });
    }
    for (const row of raw
      .prepare("SELECT key,value FROM storage_meta WHERE key GLOB 'oauth:*'")
      .all()) {
      const client = savedClient.parse(
        cipher.decrypt(String(row.value), String(row.key)),
      );
      if (row.key !== 'oauth:' + client.id)
        throw new Error('Invalid workspace client');
      clients.set(client.id, client);
    }
    const pruneDebug = () =>
      raw
        .prepare('DELETE FROM debug_reports WHERE expires_at<=?')
        .run(Date.now());
    pruneDebug();
    const cleanup = setInterval(() => {
      try {
        pruneDebug();
      } catch {
        /* Retry cleanup on the next tick/read. */
      }
    }, 60_000);
    cleanup.unref();
    return {
      clients: clients as ReadonlyMap<string, WorkspaceClient>,
      saveClient(input: WorkspaceClient) {
        const client = savedClient.parse(input);
        const key = 'oauth:' + client.id;
        setMeta(key, cipher.encrypt(client, key));
        clients.set(client.id, client);
      },
      updateAccess(id: string, access: WorkspaceClient['access']) {
        const current = clients.get(id);
        if (!current) throw new Error('Unknown client');
        const updated = savedClient.parse({ ...current, access });
        const key = 'oauth:' + id;
        raw
          .prepare('UPDATE storage_meta SET value=? WHERE key=?')
          .run(cipher.encrypt(updated, key), key);
        clients.set(id, updated);
      },
      revokeClient(id: string) {
        if (!clients.has(id)) throw new Error('Unknown client');
        raw.prepare('DELETE FROM storage_meta WHERE key=?').run('oauth:' + id);
        clients.delete(id);
      },
      saveDebug(input: unknown) {
        const report = debugReportSchema.parse(input);
        const id = randomUUID();
        transaction(raw, () => {
          pruneDebug();
          raw
            .prepare('INSERT INTO debug_reports VALUES (?,?,?)')
            .run(
              id,
              Date.now() + debugRetentionMs,
              cipher.encrypt(report, 'debug:' + id),
            );
          raw.exec(
            'DELETE FROM debug_reports WHERE id NOT IN (SELECT id FROM debug_reports ORDER BY rowid DESC LIMIT 3)',
          );
        });
        return id;
      },
      listDebug() {
        return raw
          .prepare(
            'SELECT id,expires_at FROM debug_reports WHERE expires_at>? ORDER BY rowid DESC LIMIT 3',
          )
          .all(Date.now())
          .map((row) => ({
            id: String(row.id),
            createdAt: Number(row.expires_at) - debugRetentionMs,
          }));
      },
      readDebug(id: string) {
        pruneDebug();
        const row = raw
          .prepare(
            'SELECT encrypted_report FROM debug_reports WHERE id=? AND expires_at>?',
          )
          .get(id, Date.now());
        return row
          ? debugReportSchema.parse(
              cipher.decrypt(String(row.encrypted_report), 'debug:' + id),
            )
          : undefined;
      },
      deleteDebug(id: string) {
        raw.prepare('DELETE FROM debug_reports WHERE id=?').run(id);
      },
      path,
      tenantId,
      readSettings() {
        return settingsSchema.parse({
          profiles: raw
            .prepare(
              'SELECT id,company,encrypted_credentials,display_name FROM bank_profiles',
            )
            .all()
            .map((p) => ({
              id: p.id,
              company: p.company,
              ...(p.display_name !== null
                ? { displayName: p.display_name }
                : {}),
              credentials: cipher.decrypt(
                String(p.encrypted_credentials),
                p.id + ':' + p.company,
              ),
            })),
          disabledClientIds: raw
            .prepare('SELECT id FROM disabled_clients')
            .all()
            .map((c) => c.id),
          apiEnabled: !!raw
            .prepare('SELECT api_enabled FROM access_settings')
            .get()!.api_enabled,
        });
      },
      writeProfiles: (profiles: unknown) =>
        transaction(raw, () => putProfiles(profiles)),
      writeSettings: (settings: unknown) =>
        transaction(raw, () => putSettings(settings)),
      readPasskeys: () =>
        credentialsSchema.parse(
          raw
            .prepare(
              'SELECT id,public_key AS publicKey,counter,label FROM passkeys',
            )
            .all(),
        ),
      writePasskeys: (keys: Credential[]) =>
        transaction(raw, () => putPasskeys(keys)),
      close: () => {
        clearInterval(cleanup);
        connection.close();
      },
    };
  } catch (error) {
    connection.close();
    throw error;
  }
}
export type TenantStore = ReturnType<typeof openTenant>;
