import { renderMonitorPage } from './ui/monitor/page.js';
import { renderLoginPage, renderLoginError } from './ui/monitor/login-page.js';
import { mountOwnerAssets } from './ui/assets.js';
import { randomBytes } from 'node:crypto';
import express, { type Express, type Request, type Response } from 'express';
import type { TrafficLimits } from './http-security.js';
import type { Config } from './config.js';
import { auditEvents, type AuditStore } from './audit.js';
import { hashSecret, matchesSecret } from './security.js';
import {
  mountPasskeys,
  ownerSessionMs,
  type OwnerSession,
} from './passkeys.js';
import { mountSettings } from './settings.js';
import type Provider from 'oidc-provider';
import type { createBankService } from './mcp.js';

import type { Users } from './users.js';
const cookieName = '__Host-finance_monitor';
type Session = OwnerSession & {
  csrf: string;
  expires: number;
  authorized: boolean;
  visitor: string;
  notice?: string;
};

export function mountMonitor(
  app: Express,
  config: Config,
  audit: AuditStore,
  traffic: TrafficLimits,
  settings: {
    provider: Provider;
    service: ReturnType<typeof createBankService>;
    users?: Users;
    isActive?: () => boolean;
  },
) {
  const sessions = new Map<string, Session>();
  const cookieOptions = {
    httpOnly: true,
    secure: true,
    sameSite: 'strict' as const,
    path: '/',
  };
  const lookup = (req: Request) => {
    if (settings.isActive && !settings.isActive()) return undefined;
    for (const [key, session] of sessions)
      if (session.expires <= Date.now()) sessions.delete(key);
    const token = req.headers.cookie
      ?.split(';')
      .map((c) => c.trim())
      .find((c) => c.startsWith(`${cookieName}=`))
      ?.slice(cookieName.length + 1);
    return token && /^[A-Za-z0-9_-]{43}$/.test(token)
      ? sessions.get(hashSecret(token))
      : undefined;
  };
  const issue = (res: Response, authorized: boolean): Session => {
    const token = randomBytes(32).toString('base64url');
    const session: Session = {
      csrf: randomBytes(32).toString('base64url'),
      expires: Date.now() + (authorized ? ownerSessionMs : 600_000),
      authorized,
      visitor: String(res.locals.visitorIp),
    };
    sessions.set(hashSecret(token), session);
    res.cookie(cookieName, token, {
      ...cookieOptions,
      maxAge: authorized ? ownerSessionMs : 600_000,
    });
    return session;
  };
  const remove = (session: Session) => {
    for (const [key, value] of sessions)
      if (value === session) sessions.delete(key);
  };
  app.use('/monitor', (req, res, next) => {
    if (lookup(req)?.authorized) {
      res.locals.actor =
        config.accountId && config.accountId !== 'owner' ? 'member' : 'owner';
      res.locals.accountId = config.accountId ?? 'owner';
      return traffic.authenticated(req, res, next);
    }
    // Login attempts have a separate limiter after the bounded form parser.
    if (req.method === 'POST' && req.path === '/login') return next();
    return traffic.anonymous(req, res, next);
  });
  mountOwnerAssets(app);
  const passkeys = mountPasskeys(
    app,
    config,
    audit,
    lookup,
    (req, res) => {
      const old = lookup(req);
      if (old) remove(old);
      return issue(res, true);
    },
    (id) => {
      for (const session of sessions.values())
        if (session.passkeyId === id) remove(session);
    },
  );
  mountSettings(
    app,
    config,
    settings.provider,
    settings.service,
    audit,
    lookup,
    passkeys.list,
    config.userMode === 'single' ? undefined : settings.users,
  );
  app.get('/monitor/login', (req, res) => {
    let session = lookup(req);
    if (session?.authorized) {
      res.redirect(303, '/monitor');
      return;
    }
    if (!session) {
      const pending = [...sessions.values()].filter(
        (s) => !s.authorized && s.visitor === res.locals.visitorIp,
      );
      if (pending.length >= 5) remove(pending[0]!);
    }
    if (!session && sessions.size >= 1000) {
      res.sendStatus(503);
      return;
    }
    session ??= issue(res, false);
    res.type('html').send(
      renderLoginPage({
        csrf: session.csrf,
        username: config.accountId ?? 'owner',
        singleUser: config.userMode === 'single',
        passkeysEnabled: passkeys.enabled(),
      }),
    );
  });
  app.post(
    '/monitor/login',
    express.urlencoded({ extended: false, limit: '4kb' }),
    traffic.login,
    (req, res) => {
      const session = lookup(req);
      if (
        !session ||
        req.headers.origin !== config.publicUrl ||
        req.body?.csrf !== session.csrf ||
        !matchesSecret(req.body?.ownerKey, config.ownerKeyHash)
      ) {
        res.locals.auditHandled = true;
        audit.record({
          event: 'monitor_login',
          outcome: 'denied',
          reason: 'unauthorized',
        });
        res.status(403).type('html').send(renderLoginError());
        return;
      }
      remove(session);
      issue(res, true);
      audit.record({
        event: 'monitor_login',
        outcome: 'success',
        actor:
          config.accountId && config.accountId !== 'owner' ? 'member' : 'owner',
      });
      res.redirect(303, '/monitor');
    },
  );
  app.get('/monitor', (req, res) => {
    const session = lookup(req);
    if (!session?.authorized) {
      res.redirect(303, '/monitor/login');
      return;
    }
    const filter = auditEvents.find((event) => event === req.query.event);
    const before =
      typeof req.query.before === 'string' &&
      /^\d{1,15}$/.test(req.query.before)
        ? Number(req.query.before)
        : undefined;
    res.type('html').send(
      renderMonitorPage({
        snapshot: audit.snapshot(filter, before),
        profileCount: config.profiles.length,
        accountName: config.accountId,
        csrf: session.csrf,
        filter,
      }),
    );
  });
  app.post(
    '/monitor/logout',
    express.urlencoded({ extended: false, limit: '4kb' }),
    (req, res) => {
      const session = lookup(req);
      if (
        !session?.authorized ||
        req.headers.origin !== config.publicUrl ||
        req.body?.csrf !== session.csrf
      ) {
        res.sendStatus(403);
        return;
      }
      remove(session);
      res.clearCookie(cookieName, cookieOptions);
      audit.record({
        event: 'monitor_logout',
        outcome: 'success',
        actor:
          config.accountId && config.accountId !== 'owner' ? 'member' : 'owner',
      });
      res.redirect(303, '/monitor/login');
    },
  );
}
