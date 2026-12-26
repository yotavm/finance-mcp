import { existsSync, lstatSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Config } from './config.js';
import { hashSecret, matchesSecret } from './security.js';
import {
  credentialKey,
  openDatabase,
  privateJson,
  transaction,
} from './db/database.js';
import { openTenant } from './db/tenant.js';
import { userSchema, usersSchema } from './db/validation.js';

export type UserSummary = { id: string; name: string; enabled: boolean };
export interface Users {
  list(): UserSummary[];
  clientWorkspace(clientId: string): Config | undefined;
  active(id: string): boolean;
  version(id: string): number;
  authenticate(id: unknown, key: unknown): string | undefined;
  create(input: { id: string; name: string }): { id: string; key: string };
  resetKey(id: string): { id: string; key: string };
  setEnabled(id: string, enabled: boolean): void;
  config(id: string): Config;
  close(): void;
}
type StoredUser = {
  id: string;
  tenantId: string;
  name: string;
  keyHash: string;
  enabled: boolean;
};
const cache = new WeakMap<Config, Users>();
const platformSchema = `
CREATE TABLE users (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL UNIQUE, name TEXT NOT NULL, key_hash TEXT NOT NULL, enabled INTEGER NOT NULL);
CREATE TABLE storage_meta (key TEXT PRIMARY KEY,value TEXT NOT NULL);
`;
export function createUsers(owner: Config): Users {
  const cached = cache.get(owner);
  if (cached) return cached;
  const single = owner.userMode === 'single';
  const root = owner.settingsPath ? dirname(owner.settingsPath) : undefined;
  const platformPath = root ? join(root, 'platform.sqlite') : ':memory:';
  if (
    root &&
    !existsSync(platformPath) &&
    existsSync(join(root, 'tenants')) &&
    readdirSync(join(root, 'tenants')).length
  )
    throw new Error(
      'The platform database is missing; restore it before startup.',
    );
  const keyPath = root
    ? (owner.credentialsKeyFile ?? join(root, 'keys', 'credentials.key'))
    : undefined;
  const master = credentialKey(keyPath, existsSync(platformPath));
  const platform = openDatabase(platformPath, platformSchema);
  const { raw } = platform;
  const configs = new Map<string, Config>();
  const versions = new Map<string, number>();
  const selectUsers =
    'SELECT id,tenant_id AS tenantId,name,key_hash AS keyHash,enabled FROM users';
  const normalize = (value: Record<string, unknown>): StoredUser =>
    ({ ...value, enabled: !!value.enabled }) as StoredUser;
  const row = (id: string) => {
    const value = raw.prepare(selectUsers + ' WHERE id=?').get(id);
    return value ? normalize(value) : undefined;
  };
  const allUsers = () => raw.prepare(selectUsers).all().map(normalize);
  const insertUser = (user: StoredUser) =>
    raw
      .prepare(
        'INSERT INTO users (id,tenant_id,name,key_hash,enabled) VALUES (?,?,?,?,?)',
      )
      .run(
        user.id,
        user.tenantId,
        user.name,
        user.keyHash,
        Number(user.enabled),
      );
  const tenantConfig = (user: StoredUser, importLegacy = true): Config => {
    if (!/^[a-f0-9-]{36}$/.test(user.tenantId))
      throw new Error('Invalid tenant identity');
    let config = configs.get(user.id);
    if (config) return config;
    const isOwner = user.id === 'owner';
    const settingsPath = isOwner
      ? owner.settingsPath
      : root
        ? join(root, 'users', user.id, 'settings.json')
        : undefined;
    config = isOwner
      ? owner
      : {
          ...owner,
          storage: undefined,
          accountId: user.id,
          profiles: [],
          disabledClientIds: [],
          apiEnabled: false,
          ownerKeyHash: user.keyHash,
          apiTokenHash: hashSecret(randomBytes(32).toString('base64url')),
          settingsPath,
          auditDbPath: settingsPath
            ? join(dirname(settingsPath), 'audit.sqlite')
            : undefined,
        };
    const path = root
      ? join(root, 'tenants', user.tenantId, 'finance.sqlite')
      : ':memory:';
    const requireExisting =
      importLegacy &&
      raw
        .prepare("SELECT value FROM storage_meta WHERE key='initialized'")
        .get()?.value === '1';
    if (
      root &&
      requireExisting &&
      (!existsSync(path) || lstatSync(path).size === 0)
    )
      throw new Error(
        'An initialized tenant database is missing; restore it before startup.',
      );
    const storage = openTenant(
      path,
      user.tenantId,
      master,
      importLegacy
        ? config
        : { ...config, settingsPath: undefined, auditDbPath: undefined },
      requireExisting,
    );
    Object.assign(config, storage.readSettings(), { storage });
    configs.set(user.id, config);
    return config;
  };
  try {
    // Serialize the whole cross-database import against other startup/CLI processes.
    transaction(raw, () => {
      if (!row('owner')) {
        const legacyPath = root ? join(root, 'users.json') : undefined;
        const legacy =
          legacyPath && existsSync(legacyPath)
            ? usersSchema.parse(privateJson(legacyPath))
            : [];
        insertUser({
          id: 'owner',
          tenantId: randomUUID(),
          name: 'Owner',
          keyHash: owner.ownerKeyHash,
          enabled: true,
        });
        for (const user of legacy)
          insertUser({ ...user, tenantId: randomUUID() });
      }
    });
    transaction(raw, () => {
      // Eagerly open every tenant so failed migrations or a wrong key fail startup closed.
      for (const user of allUsers()) tenantConfig(user);
      raw
        .prepare(
          "INSERT OR IGNORE INTO storage_meta (key,value) VALUES ('initialized','1')",
        )
        .run();
    });
    let closed = false;
    const result: Users = {
      clientWorkspace(clientId) {
        for (const [id, config] of configs) {
          if (config.storage?.clients.has(clientId) && result.active(id))
            return config;
        }
        return undefined;
      },
      list: () =>
        single
          ? []
          : allUsers()
              .filter((u) => u.id !== 'owner')
              .map(({ id, name, enabled }) => ({ id, name, enabled })),
      active: (id) => id === 'owner' || (!single && row(id)?.enabled === true),
      version: (id) => versions.get(id) ?? 0,
      authenticate(id, key) {
        const name = typeof id === 'string' && id ? id : 'owner';
        const user = row(name);
        const hash =
          name === 'owner'
            ? owner.ownerKeyHash
            : !single && user?.enabled
              ? user.keyHash
              : undefined;
        return matchesSecret(key, hash ?? '0'.repeat(64)) && hash
          ? name
          : undefined;
      },
      create(input) {
        if (single) throw new Error('User management is disabled');
        if (!root) throw new Error('Private storage is required');
        const key = randomBytes(32).toString('base64url');
        const user = userSchema.parse({
          ...input,
          keyHash: hashSecret(key),
          enabled: true,
        });
        if (row(user.id) || result.list().length >= 50)
          throw new Error('User cannot be created');
        const next = { ...user, tenantId: randomUUID() };
        // Prepare the tenant first. Failed insertion can leave only an unreferenced empty DB.
        tenantConfig(next, false);
        try {
          insertUser(next);
        } catch (error) {
          configs.get(user.id)?.storage?.close();
          configs.delete(user.id);
          throw error;
        }
        return { id: user.id, key };
      },
      resetKey(id) {
        if (single || id === 'owner' || !row(id)?.enabled)
          throw new Error('Account unavailable');
        const key = randomBytes(32).toString('base64url');
        const keyHash = hashSecret(key);
        raw.prepare('UPDATE users SET key_hash=? WHERE id=?').run(keyHash, id);
        const config = configs.get(id);
        if (config) config.ownerKeyHash = keyHash;
        versions.set(id, result.version(id) + 1);
        return { id, key };
      },
      setEnabled(id, enabled) {
        if (single || id === 'owner' || !row(id))
          throw new Error('Unknown user');
        raw
          .prepare('UPDATE users SET enabled=? WHERE id=?')
          .run(Number(enabled), id);
        versions.set(id, result.version(id) + 1);
      },
      config(id) {
        if (!result.active(id)) throw new Error('Account unavailable');
        return tenantConfig(row(id)!);
      },
      close() {
        if (closed) return;
        closed = true;
        for (const config of configs.values()) {
          config.storage?.close();
          config.storage = undefined;
        }
        platform.close();
        cache.delete(owner);
      },
    };
    cache.set(owner, result);
    return result;
  } catch (error) {
    for (const config of configs.values()) {
      config.storage?.close();
      config.storage = undefined;
    }
    platform.close();
    throw error;
  }
}
