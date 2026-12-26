import { DatabaseSync } from 'node:sqlite';
import type { AdapterFactory, AdapterPayload } from 'oidc-provider';

// One process, bounded memory, no tokens on disk. Restarting requires clients to reconnect.
export function createOAuthStore(
  findClient?: (id: string) => AdapterPayload | undefined,
) {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE tokens (
    model TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL,
    expires INTEGER NOT NULL, grant_id TEXT, uid TEXT, user_code TEXT,
    PRIMARY KEY (model, id)
  ); CREATE INDEX by_grant ON tokens(grant_id);`);
  const purge = db.prepare('DELETE FROM tokens WHERE expires <= ?');
  const find = (
    column: 'id' | 'uid' | 'user_code',
    model: string,
    value: string,
  ) => {
    const row = db
      .prepare(
        `SELECT payload FROM tokens WHERE model = ? AND ${column} = ? AND expires > ?`,
      )
      .get(model, value, Date.now());
    return row
      ? (JSON.parse(String(row.payload)) as AdapterPayload)
      : undefined;
  };
  const factory: AdapterFactory = (model) => ({
    async upsert(id, payload, expiresIn = 86400) {
      purge.run(Date.now());
      const count = db.prepare('SELECT count(*) AS count FROM tokens').get();
      if (Number(count?.count) >= 10_000 && !find('id', model, id))
        throw new Error('OAuth store capacity exceeded');
      db.prepare(
        'INSERT OR REPLACE INTO tokens VALUES (?, ?, ?, ?, ?, ?, ?)',
      ).run(
        model,
        id,
        JSON.stringify(payload),
        Date.now() + expiresIn * 1000,
        payload.grantId ?? null,
        payload.uid ?? null,
        payload.userCode ?? null,
      );
    },
    async find(id) {
      if (model === 'Client' && findClient) return findClient(id);
      return find('id', model, id);
    },
    async findByUid(uid) {
      return find('uid', model, uid);
    },
    async findByUserCode(code) {
      return find('user_code', model, code);
    },
    async destroy(id) {
      db.prepare('DELETE FROM tokens WHERE model = ? AND id = ?').run(
        model,
        id,
      );
    },
    async consume(id) {
      db.prepare(
        "UPDATE tokens SET payload = json_set(payload, '$.consumed', ?) WHERE model = ? AND id = ? AND expires > ?",
      ).run(Math.floor(Date.now() / 1000), model, id, Date.now());
    },
    async revokeByGrantId(id) {
      db.prepare('DELETE FROM tokens WHERE grant_id = ?').run(id);
    },
  });
  return Object.assign(factory, {
    revokeAccount(accountId: string) {
      db.prepare(
        "DELETE FROM tokens WHERE json_extract(payload, '$.accountId') = ?",
      ).run(accountId);
    },
    connectionCount(clientId: string, accountId?: string) {
      return Number(
        db
          .prepare(
            "SELECT count(*) AS count FROM tokens WHERE model='Grant' AND expires > ? AND json_extract(payload, '$.clientId') = ? AND (? IS NULL OR json_extract(payload, '$.accountId') = ?)",
          )
          .get(Date.now(), clientId, accountId ?? null, accountId ?? null)
          ?.count ?? 0,
      );
    },
    revokeClient(clientId: string, accountId?: string) {
      db.prepare(
        "DELETE FROM tokens WHERE json_extract(payload, '$.clientId') = ? AND (? IS NULL OR json_extract(payload, '$.accountId') = ?)",
      ).run(clientId, accountId ?? null, accountId ?? null);
    },
  });
}
