import express, { type Express, type RequestHandler } from 'express';
import type Provider from 'oidc-provider';
import type { Users } from './users.js';
import type { BankService } from './mcp.js';
import { createAuditStore, type AuditStore } from './audit.js';
import { mountMonitor } from './monitor.js';
import type { TrafficLimits } from './http-security.js';

const workspaceCookie = '__Host-finance_workspace';
// This cookie selects a workspace only. Its separate random session cookie authenticates it.
function selectedWorkspace(cookie: string | undefined) {
  return (
    cookie
      ?.split(';')
      .map((c) => c.trim())
      .find((c) => c.startsWith(workspaceCookie + '='))
      ?.slice(workspaceCookie.length + 1) ?? 'owner'
  );
}
export function createWorkspaces(
  users: Users,
  ownerService: BankService,
  ownerAudit: AuditStore,
  provider: Provider,
  traffic: TrafficLimits,
) {
  const services = new Map<string, BankService>();
  const audits = new Map<string, AuditStore>();
  const consoles = new Map<string, { version: number; app: Express }>();
  const service = (id: string) => {
    if (id === 'owner') return ownerService;
    let value = services.get(id);
    if (!value) {
      value = ownerService.forConfig(users.config(id));
      services.set(id, value);
    }
    return value;
  };
  const audit = (id: string) => {
    if (id === 'owner') return ownerAudit;
    let value = audits.get(id);
    if (!value) {
      const config = users.config(id);
      value = createAuditStore(config.storage?.path ?? config.auditDbPath);
      audits.set(id, value);
    }
    return value;
  };
  const route: RequestHandler = (req, res, next) => {
    if (req.path !== '/monitor' && !req.path.startsWith('/monitor/'))
      return next();
    if (
      req.method === 'GET' &&
      req.path === '/monitor/login' &&
      req.query.user !== undefined
    ) {
      const id = req.query.user;
      if (typeof id !== 'string' || !users.active(id)) {
        res.status(404).send('Workspace unavailable.');
        return;
      }
      res.cookie(workspaceCookie, id, {
        secure: true,
        httpOnly: true,
        sameSite: 'strict',
        path: '/',
      });
      res.redirect(303, '/monitor/login');
      return;
    }
    const id = selectedWorkspace(req.headers.cookie);
    if (!users.active(id)) {
      res
        .status(403)
        .send(
          'Workspace unavailable. Return to /monitor/login?user=owner or choose your own username.',
        );
      return;
    }
    res.locals.accountId = id;
    res.locals.workspaceAudit = audit(id);
    if (id === 'owner') return next();
    let runtime = consoles.get(id);
    if (!runtime || runtime.version !== users.version(id)) {
      const app = express();
      app.disable('x-powered-by');
      app.enable('case sensitive routing');
      app.enable('strict routing');
      const version = users.version(id);
      mountMonitor(app, users.config(id), audit(id), traffic, {
        provider,
        service: service(id),
        isActive: () => users.active(id) && users.version(id) === version,
      });
      runtime = { version: users.version(id), app };
      consoles.set(id, runtime);
    }
    runtime.app(req, res, () => res.sendStatus(404));
  };
  return {
    service,
    audit,
    route,
    close: () => {
      for (const value of audits.values()) value.close();
    },
  };
}
