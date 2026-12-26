import { isIP } from 'node:net';
import type { RequestHandler } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import type { Config } from './config.js';
import { matchesSecret } from './security.js';

export const normalizeIp = (ip: string) => ip.replace(/^::ffff:/, '');

export function transportSecurity(config: Config): RequestHandler {
  const trusted = new Set(config.trustedProxyIps ?? []);
  return (req, res, next) => {
    const peer = normalizeIp(req.socket.remoteAddress ?? '');
    res.locals.visitorIp = peer;
    res.set('Strict-Transport-Security', 'max-age=31536000');
    if (trusted.has(peer)) {
      const visitor = req.headers['cf-connecting-ip'];
      if (typeof visitor !== 'string' || !isIP(visitor)) {
        res.sendStatus(400);
        return;
      }
      res.locals.visitorIp = normalizeIp(visitor);
      if (req.headers['x-forwarded-proto'] !== 'https') {
        if (req.method === 'GET' || req.method === 'HEAD')
          res.redirect(308, config.publicUrl + req.originalUrl);
        else res.sendStatus(403);
        return;
      }
    } else if (peer !== '127.0.0.1' && peer !== '::1') {
      // Only loopback administration and the explicitly trusted tunnel may reach the origin.
      res.sendStatus(403);
      return;
    }
    next();
  };
}

export function createTrafficLimits(config: Config) {
  const options = { standardHeaders: 'draft-8' as const, legacyHeaders: false };
  return {
    anonymous: rateLimit({
      ...options,
      windowMs: 60_000,
      limit: 120,
      keyGenerator: (_req, res) => ipKeyGenerator(res.locals.visitorIp),
    }),
    authenticated: rateLimit({
      ...options,
      windowMs: 60_000,
      limit: 120,
      keyGenerator: (_req, res) =>
        String(res.locals.accountId ?? 'owner') +
        ':' +
        String(res.locals.actor),
    }),
    login: rateLimit({
      ...options,
      windowMs: 15 * 60_000,
      limit: 10,
      keyGenerator: (_req, res) => ipKeyGenerator(res.locals.visitorIp),
      // Correct owner credentials still require the route's session, CSRF and Origin checks.
      skip: (req) =>
        req.headers.origin === config.publicUrl &&
        matchesSecret(req.body?.ownerKey, config.ownerKeyHash),
    }),
  };
}
export type TrafficLimits = ReturnType<typeof createTrafficLimits>;
