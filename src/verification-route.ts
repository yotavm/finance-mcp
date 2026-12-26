import express, { type Express, type Request } from 'express';
import { z } from 'zod';
import type { OwnerSession } from './passkeys.js';
import type { Verification } from './max-verification.js';

export function mountVerification(
  app: Express,
  origin: string,
  lookup: (req: Request) => OwnerSession | undefined,
) {
  const pending = new WeakMap<
    OwnerSession,
    { run: string; verification: Verification; cancel: () => void }
  >();
  const body = z
    .object({
      csrf: z.string(),
      run: z.uuid(),
      action: z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('poll') }).strict(),
        z.object({ kind: z.literal('cancel') }).strict(),
        z
          .object({
            kind: z.literal('tap'),
            id: z.uuid(),
            x: z.number().gt(0).lt(1),
            y: z.number().gt(0).lt(1),
          })
          .strict(),
      ]),
    })
    .strict();
  app.post(
    '/monitor/integrations/verification',
    express.json({ limit: '1kb' }),
    (req, res) => {
      const session = lookup(req);
      const input = body.safeParse(req.body);
      if (
        !session?.authorized ||
        req.headers.origin !== origin ||
        !input.success ||
        input.data.csrf !== session.csrf
      ) {
        res.sendStatus(403);
        return;
      }
      const current = pending.get(session);
      if (!current || input.data.run !== current.run) {
        res.sendStatus(404);
        return;
      }
      const { action } = input.data;
      const v = current.verification;
      if (action.kind === 'cancel') {
        current.cancel();
        pending.delete(session);
        res.sendStatus(204);
        return;
      }
      if (action.kind === 'tap') {
        if (!v.tap || !v.prompt || v.prompt.id !== action.id) {
          res.sendStatus(409);
          return;
        }
        v.prompt = undefined;
        v.tap(action);
        res.sendStatus(204);
        return;
      }
      res.json({ prompt: v.prompt ?? null });
    },
  );
  return {
    start(session: OwnerSession, run: string, cancel: () => void) {
      if (pending.has(session)) return;
      const verification: Verification = {};
      pending.set(session, { run, verification, cancel });
      return {
        verification,
        close: () => {
          if (pending.get(session)?.verification === verification)
            pending.delete(session);
        },
      };
    },
  };
}
