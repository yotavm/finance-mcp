import { renderClientSecret } from './ui/client-secret.js';
import {
  clientEnabled,
  clientFor,
  clientInput,
  clientAccess,
  newClient,
} from './workspace-clients.js';
import { mountVerification } from './verification-route.js';
import { IntegrationsPage } from './ui/integrations-page.js';
import { renderBankDebug } from './ui/settings/bank-debug-view.js';
import { bankTestFeedback } from './bank-test-messages.js';
import { Settings, settingsTabs, type SettingsTab } from './settings-view.js';
import { renderPage } from './ui/document.js';
import express, { type Express, type Request } from 'express';
import type Provider from 'oidc-provider';
import { credentialFields, providerInfo } from './providers.js';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { companySchema, profileSchema, type Config } from './config.js';
import type { createBankService } from './mcp.js';
import { clientConnectionCount, revokeClientAccess } from './oauth.js';
import { saveSettings } from './settings-store.js';
import { ownerConfirmed, type OwnerSession } from './passkeys.js';
import type { Users } from './users.js';
import { renderCreatedUser } from './ui/settings/users.js';
import { revokeAccountAccess } from './oauth.js';
import { safeReason, type AuditStore } from './audit.js';

export function mountSettings(
  app: Express,
  config: Config,
  provider: Provider,
  service: ReturnType<typeof createBankService>,
  audit: AuditStore,
  sessionFor: (req: Request) => OwnerSession | undefined,
  passkeyList: () => { id: string; label: string }[],
  users?: Users,
) {
  app.use(
    ['/monitor/settings', '/monitor/integrations', '/monitor/clients'],
    (req, res, next) => {
      const session = sessionFor(req);
      if (!session?.authorized) {
        res.redirect(303, '/monitor/login');
        return;
      }
      res.locals.settingsCsrf = session.csrf;
      next();
    },
  );
  const integrations = (session: OwnerSession, message?: string) =>
    renderPage(
      <IntegrationsPage
        reports={config.storage?.listDebug()}
        accountName={config.accountId}
        csrf={session.csrf}
        passkeyConfirmed={ownerConfirmed(session, undefined, config)}
        profiles={config.profiles.map(({ id, company, displayName }) => ({
          id,
          company,
          displayName,
        }))}
        message={message}
      />,
    );
  app.get('/monitor/integrations', (req, res) => {
    const session = sessionFor(req)!;
    const message = session.notice;
    delete session.notice;
    res.type('html').send(integrations(session, message));
  });
  const render = (
    csrf: string,
    message?: string,
    tab: SettingsTab | 'clients' = 'overview',
    resSession?: OwnerSession,
  ) =>
    renderPage(
      <Settings
        users={users?.list()}
        tab={tab}
        config={{
          publicUrl: config.publicUrl,
          accountName: config.accountId ?? 'owner',
          workspaceClients: [...(config.storage?.clients.values() ?? [])].map(
            ({ id, app, name, access }) => ({
              access,
              id,
              app,
              name,
              redirects: clientFor(config, id)?.redirect_uris ?? [],
              enabled: !!clientFor(config, id) && clientEnabled(config, id),
              connections: clientConnectionCount(
                provider,
                id,
                config.accountId ?? 'owner',
              ),
            }),
          ),
          apiAvailable: !config.accountId || config.accountId === 'owner',
          apiEnabled: config.apiEnabled,
          disabledClientIds: config.disabledClientIds,
          profiles: config.profiles.map(({ id, company, displayName }) => ({
            id,
            company,
            displayName,
          })),
          clients: config.clients.map(
            ({ client_id, client_name, redirect_uris }) => ({
              client_id,
              client_name,
              redirect_uris,
            }),
          ),
        }}
        csrf={csrf}
        passkeyConfirmed={ownerConfirmed(resSession, undefined, config)}
        message={message}
        passkeys={passkeyList()}
        connections={Object.fromEntries(
          config.clients.map((c) => [
            c.client_id,
            clientConnectionCount(
              provider,
              c.client_id,
              config.accountId ?? 'owner',
            ),
          ]),
        )}
      />,
    );
  app.get('/monitor/clients', (req, res) => {
    const session = sessionFor(req)!;
    res.type('html').send(render(session.csrf, undefined, 'clients', session));
  });
  app.get('/monitor/settings', (req, res) => {
    if (req.query.section === 'banks') {
      res.redirect(303, '/monitor/integrations');
      return;
    }
    const session = sessionFor(req)!;
    const message = session.notice;
    delete session.notice;
    if (req.query.section === 'users' && !users) {
      res.sendStatus(403);
      return;
    }
    const tab =
      typeof req.query.section === 'string' &&
      Object.hasOwn(settingsTabs, req.query.section)
        ? (req.query.section as SettingsTab)
        : 'overview';
    res
      .type('html')
      .send(render(res.locals.settingsCsrf, message, tab, session));
  });
  app.get(
    [
      '/monitor/settings/debug/:id',
      '/monitor/settings/debug/:id/image',
      '/monitor/settings/debug/:id/image/:index',
      '/monitor/settings/debug/:id/log',
    ],
    (req, res) => {
      const id = req.params.id as string;
      if (!/^[a-f0-9-]{36}$/.test(id)) {
        res.sendStatus(404);
        return;
      }
      const report = config.storage?.readDebug(id);
      if (!report) {
        res.status(404).send('Debug report unavailable or expired.');
        return;
      }
      if (req.path.endsWith('/log')) {
        res.attachment('bank-test-log.json').json({
          outcome: report.outcome,
          reason: report.reason,
          elapsedMs: report.elapsedMs,
          phase: report.phase,
          events: report.events ?? report.timeline,
          omitted: report.omitted,
          frames: report.frames?.map(({ image, ...metadata }) => metadata),
        });
        return;
      }
      if (req.path.endsWith('/image') || req.params.index !== undefined) {
        const index = req.params.index;
        const image =
          index === undefined
            ? report.screenshot
            : typeof index === 'string' && /^[0-9]$/.test(index)
              ? report.frames?.[Number(index)]?.image
              : undefined;
        if (!image) {
          res.sendStatus(404);
          return;
        }
        res.set(
          'Content-Disposition',
          'inline; filename="private-bank-debug.webp"',
        );
        res.type('image/webp').send(Buffer.from(image, 'base64'));
        return;
      }
      res
        .type('html')
        .send(
          renderBankDebug(
            report,
            id,
            res.locals.settingsCsrf,
            ownerConfirmed(sessionFor(req), undefined, config),
          ),
        );
    },
  );
  app.use(
    '/monitor/settings',
    express.urlencoded({ extended: false, limit: '8kb' }),
    (req, res, next) => {
      if (
        req.method !== 'POST' ||
        req.headers.origin !== config.publicUrl ||
        req.body?.csrf !== res.locals.settingsCsrf ||
        !ownerConfirmed(sessionFor(req), req.body?.ownerKey, config)
      ) {
        res.sendStatus(403);
        return;
      }
      next();
    },
  );
  const base = z.object({ csrf: z.string(), ownerKey: z.string().optional() });
  app.post('/monitor/settings/debug/:id/delete', (req, res) => {
    if (!/^[a-f0-9-]{36}$/.test(req.params.id as string)) {
      res.sendStatus(404);
      return;
    }
    config.storage?.deleteDebug(req.params.id as string);
    res.redirect(303, '/monitor/integrations');
  });
  app.post('/monitor/settings/users', (req, res) => {
    if (!users || (config.accountId && config.accountId !== 'owner')) {
      res.sendStatus(403);
      return;
    }
    try {
      const input = base
        .extend({
          action: z.enum(['create', 'disable', 'enable', 'reset']),
          id: z.string(),
          name: z.string().optional(),
        })
        .strict()
        .parse(req.body);
      if (input.action === 'create') {
        const created = users.create({ id: input.id, name: input.name ?? '' });
        audit.record({
          event: 'settings_updated',
          actor:
            config.accountId && config.accountId !== 'owner'
              ? 'member'
              : 'owner',
          outcome: 'success',
        });
        res.type('html').send(renderCreatedUser(created.id, created.key));
        return;
      }
      if (input.action === 'reset') {
        const created = users.resetKey(input.id);
        revokeAccountAccess(provider, input.id);
        audit.record({
          event: 'settings_updated',
          actor:
            config.accountId && config.accountId !== 'owner'
              ? 'member'
              : 'owner',
          outcome: 'success',
        });
        res.type('html').send(renderCreatedUser(created.id, created.key));
        return;
      }
      users.setEnabled(input.id, input.action === 'enable');
      revokeAccountAccess(provider, input.id);
      audit.record({
        event: 'settings_updated',
        actor:
          config.accountId && config.accountId !== 'owner' ? 'member' : 'owner',
        outcome: 'success',
      });
      res.redirect(303, '/monitor/settings?section=users');
    } catch {
      res
        .status(400)
        .send(
          'User was not changed. Check the username, name and private storage.',
        );
    }
  });
  app.post('/monitor/settings/banks', (req, res) => {
    try {
      const input = base
        .extend({
          action: z.enum(['create', 'save', 'delete']),
          profileId: z
            .string()
            .regex(/^[a-z0-9_-]{1,40}$/)
            .optional(),
          displayName: z.string().trim().min(1).max(80).optional(),
          company: companySchema,
          username: z.string().max(256).optional(),
          userCode: z.string().max(256).optional(),
          id: z.string().max(256).optional(),
          num: z.string().max(256).optional(),
          card6Digits: z.string().max(6).optional(),
          nationalID: z.string().max(256).optional(),
          email: z.string().max(256).optional(),
          otpLongTermToken: z.string().max(4096).optional(),
          password: z.string().max(256).optional(),
        })
        .strict()
        .parse(req.body);
      const expectedFields = providerInfo(input.company).fields;
      if (
        Object.keys(credentialFields).some(
          (name) =>
            !expectedFields.includes(name as (typeof expectedFields)[number]) &&
            input[name as keyof typeof credentialFields],
        )
      )
        throw new Error('Unexpected login field');
      const profileId =
        input.action === 'create'
          ? input.company.toLowerCase() + '-' + randomBytes(8).toString('hex')
          : input.profileId;
      if (!profileId) throw new Error('Missing profile');
      const existing = config.profiles.find((p) => p.id === profileId);
      if (input.action === 'create' && (!input.displayName || existing))
        throw new Error('Invalid new profile');
      if (input.action === 'delete' && !existing)
        throw new Error('Missing profile');
      if (existing && existing.company !== input.company)
        throw new Error('Provider mismatch');
      const profiles = config.profiles.filter((p) => p.id !== profileId);
      if (input.action !== 'delete')
        profiles.push(
          profileSchema.parse({
            id: profileId,
            company: input.company,
            ...(input.displayName
              ? { displayName: input.displayName }
              : existing?.displayName
                ? { displayName: existing.displayName }
                : {}),
            credentials: Object.fromEntries(
              providerInfo(input.company).fields.map((name) => [
                name,
                input[name],
              ]),
            ),
          }),
        );
      saveSettings(config, {
        profiles,
        disabledClientIds: config.disabledClientIds ?? [],
        apiEnabled: config.apiEnabled !== false,
      });
      audit.record({
        event: 'settings_updated',
        actor:
          config.accountId && config.accountId !== 'owner' ? 'member' : 'owner',
        outcome: 'success',
      });
      if (input.action === 'delete')
        sessionFor(req)!.notice = 'Integration removed.';
      res.redirect(303, '/monitor/integrations');
    } catch {
      res
        .status(400)
        .type('html')
        .send(
          integrations(
            sessionFor(req)!,
            'Changes were not saved. Check the provider and login details, then try again.',
          ),
        );
    }
  });
  app.post('/monitor/settings/clients', (req, res) => {
    const session = sessionFor(req)!;
    const fail = (message: string) =>
      res
        .status(400)
        .type('html')
        .send(render(session.csrf, message, 'clients', session));
    const input = z
      .discriminatedUnion('action', [
        base
          .extend({ action: z.literal('create'), ...clientInput.shape })
          .strict(),
        base
          .extend({
            action: z.literal('permissions'),
            id: z.string().max(80),
            access: clientAccess,
          })
          .strict(),
        base
          .extend({ action: z.literal('revoke'), id: z.string().max(80) })
          .strict(),
      ])
      .safeParse(req.body);
    const storage = config.storage;
    if (!input.success || !storage) {
      fail('Check the client name and application.');
      return;
    }
    const actor =
      config.accountId && config.accountId !== 'owner' ? 'member' : 'owner';
    res.set('Cache-Control', 'no-store');
    const data = input.data;
    if (data.action === 'create') {
      if (
        data.app !== 'custom' &&
        (!config.clients.some((c) => c.client_id === data.app) ||
          !clientEnabled(config, data.app))
      ) {
        fail('Enable this application before creating a client.');
        return;
      }
      if (
        [...storage.clients.values()].some(
          (c) => c.name.toLowerCase() === data.name.toLowerCase(),
        )
      ) {
        fail('A client with that name already exists. Choose another name.');
        return;
      }
      if (storage.clients.size >= 50) {
        fail(
          'This workspace already has 50 clients. Revoke an unused client first.',
        );
        return;
      }
      const parsed = newClient(data);
      if (!parsed.success) {
        fail(
          'Enter the exact HTTPS callback URL for a custom app, without a fragment, wildcard or embedded credentials.',
        );
        return;
      }
      const client = parsed.data;
      storage.saveClient(client);
      audit.record({ event: 'settings_updated', actor, outcome: 'success' });
      res
        .type('html')
        .send(renderClientSecret(client.id, client.secret, client.name));
      return;
    }
    if (!storage.clients.has(data.id)) {
      res.sendStatus(400);
      return;
    }
    if (data.action === 'permissions') {
      storage.updateAccess(data.id, data.access);
    } else storage.revokeClient(data.id);
    revokeClientAccess(provider, data.id, config.accountId ?? 'owner');
    audit.record({ event: 'settings_updated', actor, outcome: 'success' });
    res.redirect(303, '/monitor/clients');
  });
  app.post('/monitor/settings/access', (req, res) => {
    try {
      const input = base
        .extend({
          action: z.enum(['enable', 'disable', 'revoke']),
          clientId: z.string().max(256),
        })
        .strict()
        .parse(req.body);
      if (
        input.clientId !== 'api' &&
        !config.clients.some((c) => c.client_id === input.clientId)
      )
        throw new Error('Unknown client');
      if (
        input.clientId === 'api' &&
        config.accountId &&
        config.accountId !== 'owner'
      )
        throw new Error('Not available');
      if (input.clientId === 'api' && input.action === 'revoke')
        throw new Error('Invalid action');
      const disabled = new Set(config.disabledClientIds ?? []);
      if (input.clientId !== 'api') {
        if (input.action === 'disable') disabled.add(input.clientId);
        else if (input.action === 'enable') disabled.delete(input.clientId);
      }
      saveSettings(config, {
        profiles: config.profiles,
        disabledClientIds: [...disabled],
        apiEnabled:
          input.clientId === 'api'
            ? input.action === 'enable'
            : config.apiEnabled !== false,
      });
      if (input.clientId !== 'api' && input.action !== 'enable') {
        for (const client of config.storage?.clients.values() ?? []) {
          if (client.app === input.clientId)
            revokeClientAccess(
              provider,
              client.id,
              config.accountId ?? 'owner',
            );
        }
        revokeClientAccess(
          provider,
          input.clientId,
          config.accountId ?? 'owner',
        );
      }
      audit.record({
        event: 'settings_updated',
        actor:
          config.accountId && config.accountId !== 'owner' ? 'member' : 'owner',
        outcome: 'success',
      });
      res.redirect(
        303,
        input.clientId === 'api'
          ? '/monitor/settings?section=access'
          : '/monitor/clients',
      );
    } catch {
      res
        .status(400)
        .type('html')
        .send(
          render(
            res.locals.settingsCsrf,
            'Access settings were not changed. Check private storage permissions.',
            'access',
            sessionFor(req),
          ),
        );
    }
  });
  const verification = mountVerification(app, config.publicUrl, sessionFor);
  app.post('/monitor/settings/test', async (req, res) => {
    const input = base
      .extend({
        profileId: z.string().regex(/^[a-z0-9_-]{1,40}$/),
        debug: z.literal('on').optional(),
        run: z.uuid().optional(),
        windowed: z.literal('on').optional(),
      })
      .strict()
      .safeParse(req.body);
    if (!input.success) {
      res.sendStatus(400);
      return;
    }
    const controller = new AbortController();
    res.on('close', () => controller.abort());
    const startDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jerusalem',
    }).format(new Date());
    const run = input.data.run;
    if (
      (run || input.data.windowed) &&
      !config.profiles.some(
        (p) => p.id === input.data.profileId && p.company === 'max',
      )
    ) {
      res.sendStatus(400);
      return;
    }
    const active = run
      ? verification.start(sessionFor(req)!, run, () => controller.abort())
      : undefined;
    if (run && !active) {
      res.sendStatus(409);
      return;
    }
    const result = await service
      .scrape(
        { profileId: input.data.profileId, startDate },
        controller.signal,
        input.data.debug === 'on',
        active?.verification,
        input.data.windowed === 'on',
      )
      .finally(() => active?.close());
    let debugUrl: string | undefined;
    if (input.data.debug && result.debug && config.storage) {
      try {
        debugUrl =
          '/monitor/settings/debug/' +
          config.storage.saveDebug({
            ...result.debug,
            reason: result.success ? undefined : safeReason(result.error),
          });
      } catch {
        /* Debug storage failure must not expose upstream data or change the test outcome. */
      }
    }
    const reason = result.success ? null : safeReason(result.error);
    audit.record({
      event: 'bank_connection_test',
      actor:
        config.accountId && config.accountId !== 'owner' ? 'member' : 'owner',
      outcome: result.success ? 'success' : 'error',
      reason,
    });
    const feedback = bankTestFeedback(result.success, reason);
    const message = feedback.message;
    if (req.get('accept') === 'application/json') {
      res.json({
        success: result.success,
        reason,
        message,
        ...(input.data.debug ? { debugUrl: debugUrl ?? null } : {}),
      });
      return;
    }
    const session = sessionFor(req);
    if (session)
      session.notice = [
        message,
        ...feedback.steps,
        ...(input.data.debug
          ? [
              debugUrl
                ? 'A private debug report is available at ' + debugUrl
                : 'The debug report could not be captured or saved.',
            ]
          : []),
      ].join(' ');
    res.redirect(303, '/monitor/integrations');
  });
}
