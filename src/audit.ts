import { DatabaseSync } from 'node:sqlite';
import { chmodSync, closeSync, mkdirSync, openSync } from 'node:fs';
import { dirname } from 'node:path';
import { isIP } from 'node:net';
import { transaction } from './db/database.js';
import { z } from 'zod';

export const auditEvents = [
  'service_started',
  'mcp_request',
  'tool_profiles',
  'tool_profile_info',
  'tool_transactions',
  'tool_overview',
  'tool_spending',
  'tool_compare',
  'tool_subscriptions',
  'tool_search',
  'oauth_login',
  'oauth_token',
  'monitor_login',
  'monitor_access',
  'monitor_logout',
  'http_blocked',
  'passkey_changed',
  'passkey_denied',
  'settings_updated',
  'bank_connection_test',
] as const;
export type AuditEvent = (typeof auditEvents)[number];
export type Actor =
  'anonymous' | 'owner' | 'member' | 'api' | 'claude' | 'chatgpt' | 'oauth';
const reasons = [
  'unauthorized',
  'bad_origin',
  'bad_host',
  'rate_limit',
  'invalid_request',
  'request_failed',
  'INVALID_INPUT',
  'PROFILE_NOT_CONFIGURED',
  'SCRAPER_BUSY',
  'COOLDOWN_WAIT_60_SECONDS',
  'SCRAPE_FAILED',
  'BROWSER_START_FAILED',
  'BROWSER_START_TIMEOUT',
  'PROVIDER_SETUP_FAILED',
  'MAX_START_UNAVAILABLE',
  'MAX_UNEXPECTED_RESPONSE',
  'MAX_FORM_UNAVAILABLE',
  'MAX_VERIFICATION_INCOMPLETE',
  'BANK_LOGIN_FAILED',
  'BANK_LOGIN_TIMEOUT',
  'DATA_FETCH_FAILED',
  'DATA_FETCH_TIMEOUT',
  'INVALID_PASSWORD',
  'CHANGE_PASSWORD',
  'ACCOUNT_BLOCKED',
  'TIMEOUT',
  'CANCELLED',
  'TWO_FACTOR_RETRIEVER_MISSING',
] as const;
const entrySchema = z
  .object({
    event: z.enum(auditEvents),
    actor: z
      .enum([
        'anonymous',
        'owner',
        'member',
        'api',
        'claude',
        'chatgpt',
        'oauth',
      ])
      .default('anonymous'),
    outcome: z.enum(['success', 'denied', 'error', 'cancelled']),
    reason: z.enum(reasons).nullable().default(null),
    status: z.number().int().min(100).max(599).nullable().default(null),
    durationMs: z.number().int().min(0).max(3_600_000).nullable().default(null),
    peer: z
      .string()
      .refine((value) => isIP(value) !== 0)
      .nullable()
      .default(null),
  })
  .strict();
type Entry = z.input<typeof entrySchema>;
export type AuditRow = z.output<typeof entrySchema> & {
  id: number;
  time: number;
  occurrences: number;
};
const day = 86400_000;

export function createAuditStore(path = ':memory:', now = Date.now) {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    closeSync(openSync(path, 'a', 0o600));
    chmodSync(path, 0o600);
  }
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA busy_timeout=5000; PRAGMA auto_vacuum=FULL; PRAGMA secure_delete=ON; PRAGMA max_page_count=4096;
    CREATE TABLE IF NOT EXISTS audit (
      id INTEGER PRIMARY KEY, time INTEGER NOT NULL, event TEXT NOT NULL, actor TEXT NOT NULL,
      outcome TEXT NOT NULL, reason TEXT, status INTEGER, durationMs INTEGER, peer TEXT
    ); CREATE INDEX IF NOT EXISTS audit_time ON audit(time);`);
  if (
    !db
      .prepare('PRAGMA table_info(audit)')
      .all()
      .some((c) => c.name === 'occurrences')
  )
    db.exec(
      'ALTER TABLE audit ADD COLUMN occurrences INTEGER NOT NULL DEFAULT 1',
    );
  let healthy = true;
  let lastFlush = now();
  const pending = new Map<
    string,
    { entry: z.output<typeof entrySchema>; count: number; time: number }
  >();
  const anonymous = (e: z.output<typeof entrySchema>) =>
    e.actor === 'anonymous' && e.event !== 'service_started';
  const insert = (e: z.output<typeof entrySchema>, count = 1, time = now()) => {
    db.prepare(
      'INSERT INTO audit (time,event,actor,outcome,reason,status,durationMs,peer,occurrences) VALUES (?,?,?,?,?,?,?,?,?)',
    ).run(
      time,
      e.event,
      e.actor,
      e.outcome,
      e.reason,
      e.status,
      e.durationMs,
      e.peer,
      count,
    );
  };
  const prune = () => {
    db.prepare('DELETE FROM audit WHERE time < ?').run(now() - 30 * day);
    db.exec(
      `DELETE FROM audit WHERE actor='anonymous' AND event!='service_started' AND id <
       (SELECT id FROM audit WHERE actor='anonymous' AND event!='service_started' ORDER BY id DESC LIMIT 1 OFFSET 1999)`,
    );
    db.exec(`DELETE FROM audit WHERE (actor!='anonymous' OR event='service_started') AND id <
      (SELECT id FROM audit WHERE actor!='anonymous' OR event='service_started' ORDER BY id DESC LIMIT 1 OFFSET 7999)`);
  };
  const flush = () => {
    transaction(db, () => {
      for (const { entry, count, time } of pending.values())
        insert(entry, count, time);
      prune();
    });
    pending.clear();
    lastFlush = now();
  };
  prune();
  return {
    get healthy() {
      return healthy;
    },
    record(input: Entry): boolean {
      // Only fixed, validated metadata crosses this boundary; no payloads or arbitrary strings.
      const parsed = entrySchema.safeParse(input);
      if (!parsed.success) {
        healthy = false;
        return false;
      }
      const e = parsed.data;
      try {
        if (anonymous(e)) {
          // Fixed schema fields bound bucket cardinality; visitor addresses never create buckets.
          const entry = { ...e, peer: null, durationMs: null };
          const key = JSON.stringify([e.event, e.outcome, e.reason, e.status]);
          const bucket = pending.get(key);
          if (bucket)
            bucket.count = Math.min(Number.MAX_SAFE_INTEGER, bucket.count + 1);
          else if (pending.size < 2048)
            pending.set(key, { entry, count: 1, time: now() });
          if (now() - lastFlush >= 60_000) flush();
        } else {
          insert(e);
          prune();
        }
        healthy = true;
        return true;
      } catch {
        healthy = false;
        return false;
      }
    },
    snapshot(filter?: AuditEvent, before?: number) {
      flush();
      const since = now() - day;
      const counts = db
        .prepare(
          `SELECT
        coalesce(sum(occurrences) FILTER (WHERE event='mcp_request')  ,0) AS requests,
        coalesce(sum(occurrences) FILTER (WHERE event GLOB 'tool_*')  ,0) AS tools,
        coalesce(sum(occurrences) FILTER (WHERE outcome='denied')  ,0) AS denied,
        coalesce(sum(occurrences) FILTER (WHERE outcome='denied' AND event='mcp_request'),0) AS mcpDenied,
        coalesce(sum(occurrences) FILTER (WHERE outcome='denied' AND event IN ('monitor_login','monitor_access','passkey_denied')),0) AS monitorDenied,
        coalesce(sum(occurrences) FILTER (WHERE outcome='denied' AND event NOT IN ('mcp_request','monitor_login','monitor_access','passkey_denied')),0) AS otherDenied,
        coalesce(sum(occurrences) FILTER (WHERE event GLOB 'tool_*' AND event NOT IN ('tool_profile_info','tool_profiles') AND outcome='error')  ,0) AS scrapeErrors
        FROM audit WHERE time >= ?`,
        )
        .get(since)!;
      const hours = db
        .prepare(
          "SELECT (time / 3600000) AS hour, sum(occurrences) AS count FROM audit WHERE time >= ? AND event='mcp_request' GROUP BY hour",
        )
        .all(since) as { hour: number; count: number }[];
      const events = db
        .prepare(
          'SELECT * FROM audit WHERE (? IS NULL OR event=?) AND (? IS NULL OR id < ?) ORDER BY id DESC LIMIT 100',
        )
        .all(
          filter ?? null,
          filter ?? null,
          before ?? null,
          before ?? null,
        ) as AuditRow[];
      return { counts, hours, events, healthy };
    },
    close() {
      flush();
      db.close();
    },
  };
}
export type AuditStore = ReturnType<typeof createAuditStore>;

export function safeReason(reason: string): (typeof reasons)[number] {
  return reasons.includes(reason as (typeof reasons)[number])
    ? (reason as (typeof reasons)[number])
    : 'request_failed';
}

export function oauthActor(clientId: string | undefined): Actor {
  return clientId === 'finance-claude' ||
    clientId?.startsWith('finance-claude-')
    ? 'claude'
    : clientId === 'finance-chatgpt' || clientId?.startsWith('finance-chatgpt-')
      ? 'chatgpt'
      : 'oauth';
}
