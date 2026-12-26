import express, { type ErrorRequestHandler } from 'express';
import {
  NodeStreamableHTTPServerTransport,
  hostHeaderValidation,
} from '@modelcontextprotocol/node';
import type { Config } from './config.js';
import { createOAuth, authorizedIdentity, mountOAuth } from './oauth.js';
import { createBankService, createMcp } from './mcp.js';
import { createAuditStore, safeReason } from './audit.js';
import { mountMonitor } from './monitor.js';
import { createTrafficLimits, transportSecurity } from './http-security.js';

import { createUsers } from './users.js';
import { createWorkspaces } from './workspaces.js';

export function createApp(
  config: Config,
  service = createBankService(config),
  auditOverride?: ReturnType<typeof createAuditStore>,
) {
  const app = express();
  const users = createUsers(config);
  const audit =
    auditOverride ??
    createAuditStore(config.storage?.path ?? config.auditDbPath);
  const provider = createOAuth(config, users);
  const traffic = createTrafficLimits(config);
  const workspaces = createWorkspaces(users, service, audit, provider, traffic);
  app.disable('x-powered-by');
  app.enable('case sensitive routing');
  app.enable('strict routing');
  audit.record({ event: 'service_started', outcome: 'success' });
  app.use((req, res, next) => {
    const start = Date.now();
    let recorded = false;
    const record = (aborted: boolean) => {
      if (recorded) return;
      recorded = true;
      const isMcp = req.path === '/mcp';
      if (!isMcp && (res.locals.auditHandled || res.statusCode < 400)) return;
      const status = aborted ? null : res.statusCode;
      const store =
        (res.locals.workspaceAudit as typeof audit | undefined) ?? audit;
      store.record({
        event: isMcp
          ? 'mcp_request'
          : req.path === '/monitor' || req.path.startsWith('/monitor/')
            ? 'monitor_access'
            : 'http_blocked',
        actor: res.locals.actor ?? 'anonymous',
        outcome: aborted
          ? 'cancelled'
          : [401, 403, 429].includes(res.statusCode)
            ? 'denied'
            : res.statusCode >= 400
              ? 'error'
              : 'success',
        status,
        reason: res.locals.auditReason
          ? safeReason(res.locals.auditReason)
          : status === 429
            ? 'rate_limit'
            : status && status >= 400
              ? 'request_failed'
              : null,
        durationMs: Math.min(Date.now() - start, 3_600_000),
        peer: req.socket.remoteAddress ?? null,
      });
    };
    res.on('finish', () => record(false));
    res.on('close', () => record(!res.writableFinished));
    next();
  });
  const validateHost = hostHeaderValidation([
    new URL(config.publicUrl).hostname,
    '127.0.0.1',
    'localhost',
  ]);
  app.use((req, res, next) => {
    res.set({
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      // Preserve Origin on same-origin form posts for CSRF validation.
      'Referrer-Policy': 'same-origin',
      'Content-Security-Policy':
        "default-src 'none'; img-src 'self'; script-src 'self'; connect-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    });
    if (!validateHost(req, res)) {
      res.locals.auditReason = 'bad_host';
      return;
    }
    if (req.headers.origin && req.headers.origin !== config.publicUrl) {
      res.locals.auditReason = 'bad_origin';
      res.sendStatus(403);
      return;
    }
    // Keep secrets out of query strings, request logs, and proxy history.
    if (req.path === '/mcp' && req.url.includes('?')) {
      res.locals.auditReason = 'invalid_request';
      res.sendStatus(400);
      return;
    }
    next();
  });
  app.use(transportSecurity(config));
  app.get('/healthz', (_req, res) =>
    res
      .status(audit.healthy ? 200 : 503)
      .json({ status: audit.healthy ? 'ok' : 'degraded' }),
  );
  app.use(workspaces.route);
  mountMonitor(app, config, audit, traffic, { provider, service, users });
  app.all(
    '/mcp',
    async (req, res, next) => {
      const identity = await authorizedIdentity(
        provider,
        req.headers.authorization,
        config,
        users,
      );
      const actor = identity?.actor;
      res.locals.actor = actor;
      res.locals.accountId = identity?.accountId;
      res.locals.clientAccess = identity?.access;
      if (identity)
        res.locals.workspaceAudit = workspaces.audit(identity.accountId);
      const limit = actor ? traffic.authenticated : traffic.anonymous;
      limit(req, res, () => {
        if (!actor) {
          res.locals.auditReason = 'unauthorized';
          res.set(
            'WWW-Authenticate',
            `Bearer resource_metadata="${config.publicUrl}/.well-known/oauth-protected-resource/mcp", scope="bank:read"`,
          );
          res.status(401).json({ error: 'unauthorized' });
          return;
        }
        if (req.method !== 'POST') {
          res.set('Allow', 'POST').sendStatus(405);
          return;
        }
        next();
      });
    },
    express.json({ limit: '16kb', strict: true }),
    async (req, res) => {
      const controller = new AbortController();
      const mcp = createMcp(
        workspaces.service(res.locals.accountId),
        controller.signal,
        {
          audit: res.locals.workspaceAudit,
          actor: res.locals.actor,
          peer: req.socket.remoteAddress ?? null,
        },
        res.locals.clientAccess,
      );
      const transport = new NodeStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });
      res.on('close', () => {
        controller.abort();
        void mcp.close();
      });
      await mcp.connect(transport);
      await transport.handleRequest(req, res, req.body);
    },
  );
  mountOAuth(app, provider, config, audit, traffic, users);
  const errorHandler: ErrorRequestHandler = (
    error: unknown,
    _req,
    res,
    _next,
  ) => {
    if (res.headersSent) {
      res.end();
      return;
    }
    const status =
      error && typeof error === 'object' && 'status' in error
        ? error.status
        : 500;
    res
      .status(status === 413 ? 413 : status === 400 ? 400 : 500)
      .json({ error: 'request_failed' });
  };
  app.use(errorHandler);
  return {
    app,
    provider,
    audit,
    users,
    closeWorkspaces: () => {
      workspaces.close();
      users.close();
    },
  };
}
