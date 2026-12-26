import express, { type Express, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
  type RegistrationResponseJSON,
  type AuthenticationResponseJSON,
} from '@simplewebauthn/server';
import type { Config } from './config.js';
import type { AuditStore } from './audit.js';
import { matchesSecret } from './security.js';
import { credentialsSchema, type Credential } from './db/validation.js';

export const ownerSessionMs = 15 * 60_000;

export type OwnerSession = {
  csrf: string;
  authorized: boolean;
  passkeyVerifiedAt?: number;
  challenge?: {
    value: string;
    purpose: 'register' | 'authenticate';
    expires: number;
    label?: string;
  };
  notice?: string;
  passkeyId?: string;
};
export function ownerConfirmed(
  session: OwnerSession | undefined,
  key: unknown,
  config: Config,
) {
  return (
    !!session?.authorized &&
    ((session.passkeyVerifiedAt !== undefined &&
      Date.now() - session.passkeyVerifiedAt < ownerSessionMs) ||
      matchesSecret(key, config.ownerKeyHash))
  );
}
export function mountPasskeys(
  app: Express,
  config: Config,
  audit: AuditStore,
  sessionFor: (req: Request) => OwnerSession | undefined,
  signIn: (req: Request, res: Response) => OwnerSession,
  invalidatePasskey: (id: string) => void,
) {
  let credentials: Credential[] = config.storage?.readPasskeys() ?? [];
  const save = (next: Credential[]) => {
    if (!config.settingsPath || !config.storage)
      throw new Error('Private storage unavailable');
    credentialsSchema.parse(next);
    config.storage.writePasskeys(next);
    credentials = next;
  };
  const rpID = new URL(config.publicUrl).hostname;
  app.post(
    '/monitor/passkeys/:action',
    express.json({ limit: '24kb' }),
    async (req, res) => {
      const session = sessionFor(req);
      if (
        !session ||
        req.headers.origin !== config.publicUrl ||
        req.body?.csrf !== session.csrf
      ) {
        res.sendStatus(403);
        return;
      }
      try {
        const action = req.params.action;
        if (action === 'register-options') {
          if (
            !ownerConfirmed(session, req.body.ownerKey, config) ||
            credentials.length >= 10
          )
            throw new Error('Denied');
          const label = z.string().trim().min(1).max(60).parse(req.body.label);
          const options = await generateRegistrationOptions({
            rpName: 'Finance MCP',
            rpID,
            userName: config.accountId ?? 'owner',
            userID: new TextEncoder().encode(
              'finance-' + (config.accountId ?? 'owner'),
            ),
            attestationType: 'none',
            excludeCredentials: credentials.map((k) => ({ id: k.id })),
            authenticatorSelection: {
              residentKey: 'required',
              userVerification: 'required',
            },
            supportedAlgorithmIDs: [-7, -257],
          });
          session.challenge = {
            value: options.challenge,
            purpose: 'register',
            expires: Date.now() + 300_000,
            label,
          };
          res.json(options);
          return;
        }
        if (action === 'authenticate-options') {
          if (!credentials.length) throw new Error('Denied');
          const options = await generateAuthenticationOptions({
            rpID,
            userVerification: 'required',
          });
          session.challenge = {
            value: options.challenge,
            purpose: 'authenticate',
            expires: Date.now() + 300_000,
          };
          res.json(options);
          return;
        }
        if (action === 'remove') {
          if (!ownerConfirmed(session, req.body.ownerKey, config))
            throw new Error('Denied');
          const id = z.string().max(2048).parse(req.body.id);
          if (!credentials.some((k) => k.id === id)) throw new Error('Denied');
          save(credentials.filter((k) => k.id !== id));
          // Removed passkeys cannot leave a recent-passkey authorization behind.
          session.passkeyVerifiedAt = undefined;
          invalidatePasskey(id);
          audit.record({
            event: 'passkey_changed',
            actor:
              config.accountId && config.accountId !== 'owner'
                ? 'member'
                : 'owner',
            outcome: 'success',
          });
          res.json({ redirect: '/monitor/settings' });
          return;
        }
        const challenge = session.challenge;
        delete session.challenge;
        if (!challenge || challenge.expires <= Date.now())
          throw new Error('Denied');
        if (
          action === 'register-verify' &&
          challenge.purpose === 'register' &&
          session.authorized
        ) {
          const verified = await verifyRegistrationResponse({
            response: req.body.response as RegistrationResponseJSON,
            expectedChallenge: challenge.value,
            expectedOrigin: config.publicUrl,
            expectedRPID: rpID,
            requireUserVerification: true,
          });
          if (sessionFor(req) !== session || !session.authorized)
            throw new Error('Session ended');
          if (!verified.verified || !verified.registrationInfo)
            throw new Error('Denied');
          const key = verified.registrationInfo.credential;
          if (credentials.some((k) => k.id === key.id))
            throw new Error('Denied');
          save([
            ...credentials,
            {
              id: key.id,
              publicKey: Buffer.from(key.publicKey).toString('base64url'),
              counter: key.counter,
              label: challenge.label!,
            },
          ]);
          session.passkeyVerifiedAt = Date.now();
          session.passkeyId = key.id;
          audit.record({
            event: 'passkey_changed',
            actor:
              config.accountId && config.accountId !== 'owner'
                ? 'member'
                : 'owner',
            outcome: 'success',
          });
          res.json({ redirect: '/monitor/settings' });
          return;
        }
        if (
          action === 'authenticate-verify' &&
          challenge.purpose === 'authenticate'
        ) {
          const response = req.body.response as AuthenticationResponseJSON;
          const stored = credentials.find((k) => k.id === response?.id);
          if (!stored) throw new Error('Denied');
          const verified = await verifyAuthenticationResponse({
            response,
            expectedChallenge: challenge.value,
            expectedOrigin: config.publicUrl,
            expectedRPID: rpID,
            credential: {
              id: stored.id,
              publicKey: Buffer.from(stored.publicKey, 'base64url'),
              counter: stored.counter,
            },
            requireUserVerification: true,
          });
          if (sessionFor(req) !== session) throw new Error('Session ended');
          if (!verified.verified) throw new Error('Denied');
          // Update only the currently enrolled credential; a concurrent removal must win.
          const current = credentials.find((k) => k.id === stored.id);
          if (!current || current.counter !== stored.counter)
            throw new Error('Denied');
          save(
            credentials.map((k) =>
              k.id === stored.id
                ? { ...k, counter: verified.authenticationInfo.newCounter }
                : k,
            ),
          );
          const authorized = signIn(req, res);
          authorized.passkeyVerifiedAt = Date.now();
          authorized.passkeyId = stored.id;
          audit.record({
            event: 'monitor_login',
            actor:
              config.accountId && config.accountId !== 'owner'
                ? 'member'
                : 'owner',
            outcome: 'success',
          });
          res.json({ redirect: '/monitor/settings' });
          return;
        }
        throw new Error('Denied');
      } catch {
        res.locals.auditHandled = true;
        audit.record({
          event: 'passkey_denied',
          outcome: 'denied',
          reason: 'unauthorized',
        });
        res.status(403).json({
          error:
            'Passkey action failed. Start again or use your recovery owner key.',
        });
      }
    },
  );
  return {
    list: () => credentials.map(({ id, label }) => ({ id, label })),
    enabled: () => credentials.length > 0,
  };
}
