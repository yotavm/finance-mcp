import { DatabaseSync } from 'node:sqlite';
import {
  closeSync,
  existsSync,
  fsyncSync,
  lstatSync,
  linkSync,
  rmSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname } from 'node:path';
import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from 'node:crypto';

export function privateJson(path: string): unknown {
  const info = lstatSync(path);
  if (!info.isFile() || (info.mode & 0o077) !== 0)
    throw new Error('Storage must be a private regular file');
  return JSON.parse(readFileSync(path, 'utf8'));
}
export function privateDirectory(path: string) {
  mkdirSync(path, { recursive: true, mode: 0o700 });
  const info = lstatSync(path);
  if (!info.isDirectory() || (info.mode & 0o077) !== 0)
    throw new Error('Storage directory must be private');
}
export function credentialKey(
  path: string | undefined,
  existing: boolean,
): Buffer {
  if (!path) return randomBytes(32);
  if (!existsSync(path)) {
    if (existing)
      throw new Error('Existing database encryption key is missing');
    privateDirectory(dirname(path));
    const temp = path + '.' + randomBytes(12).toString('hex') + '.tmp';
    const fd = openSync(temp, 'wx', 0o600);
    try {
      writeFileSync(fd, randomBytes(32));
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    try {
      // Publish a complete key atomically; a concurrent initializer keeps the winner.
      try {
        linkSync(temp, path);
      } catch (error) {
        if (!(
          error &&
          typeof error === 'object' &&
          'code' in error &&
          error.code === 'EEXIST'
        ))
          throw error;
      }
    } finally {
      rmSync(temp);
    }
  }
  const info = lstatSync(path);
  if (!info.isFile() || (info.mode & 0o077) !== 0)
    throw new Error('Encryption key must be private');
  const key = readFileSync(path);
  if (key.length !== 32)
    throw new Error('Encryption key must contain 32 bytes');
  return key;
}
export function openDatabase(
  path: string,
  schemaSql: string,
  migrations: string[] = [],
) {
  if (path !== ':memory:') {
    privateDirectory(dirname(path));
    if (existsSync(path)) {
      const info = lstatSync(path);
      if (!info.isFile() || (info.mode & 0o077) !== 0)
        throw new Error('Database must be private');
    }
    closeSync(openSync(path, 'a', 0o600));
  }
  const raw = new DatabaseSync(path);
  try {
    raw.exec(
      'PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON;',
    );
    transaction(raw, () => {
      const version = Number(
        raw.prepare('PRAGMA user_version').get()!.user_version,
      );
      if (version > 1 + migrations.length)
        throw new Error('Unsupported database schema version');
      if (version === 0) {
        raw.exec(schemaSql);
        raw.exec('PRAGMA user_version=1');
      }
      for (
        let target = Math.max(1, version) + 1;
        target <= 1 + migrations.length;
        target++
      ) {
        raw.exec(migrations[target - 2]!);
        raw.exec('PRAGMA user_version=' + target);
      }
    });
    return { raw, close: () => raw.close() };
  } catch (error) {
    raw.close();
    throw error;
  }
}
export function transaction<T>(raw: DatabaseSync, work: () => T): T {
  raw.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    raw.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      if (raw.isTransaction) raw.exec('ROLLBACK');
    } catch {
      /* Preserve the original storage error. */
    }
    throw error;
  }
}
export function tenantCipher(master: Buffer, tenantId: string) {
  const key = Buffer.from(
    hkdfSync('sha256', master, tenantId, 'finance-bank-credentials-v1', 32),
  );
  return {
    encrypt(value: unknown, profile: string) {
      const nonce = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, nonce);
      cipher.setAAD(Buffer.from(tenantId + ':' + profile));
      const data = Buffer.concat([
        cipher.update(JSON.stringify(value), 'utf8'),
        cipher.final(),
      ]);
      return Buffer.concat([nonce, cipher.getAuthTag(), data]).toString(
        'base64',
      );
    },
    decrypt(value: string, profile: string): unknown {
      const data = Buffer.from(value, 'base64');
      const cipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
      cipher.setAAD(Buffer.from(tenantId + ':' + profile));
      cipher.setAuthTag(data.subarray(12, 28));
      return JSON.parse(
        Buffer.concat([
          cipher.update(data.subarray(28)),
          cipher.final(),
        ]).toString('utf8'),
      );
    },
  };
}
