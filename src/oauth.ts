import {
  clientEnabled,
  clientFor,
  accessLabels,
  type ClientAccess,
} from './workspace-clients.js';
import { generateKeyPairSync } from 'node:crypto';
import Provider, { errors, type Configuration } from 'oidc-provider';
import type { Express } from 'express';
import express from 'express';
import type { TrafficLimits } from './http-security.js';
import type { Config } from './config.js';
import { escapeHtml, matchesSecret } from './security.js';
import { createOAuthStore } from './oauth-store.js';
import { oauthActor, type Actor, type AuditStore } from './audit.js';
import type { Users } from './users.js';
const stores = new WeakMap<Provider, ReturnType<typeof createOAuthStore>>();
export function revokeClientAccess(
  provider: Provider,
  clientId: string,
  accountId?: string,
) {
  stores.get(provider)!.revokeClient(clientId, accountId);
}
export function clientConnectionCount(
  provider: Provider,
  clientId: string,
  accountId?: string,
) {
  return stores.get(provider)!.connectionCount(clientId, accountId);
}

export function revokeAccountAccess(provider: Provider, accountId: string) {
  stores.get(provider)!.revokeAccount(accountId);
}

function clientMetadata(client: Config['clients'][number]) {
  return {
    ...client,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'] as const,
    token_endpoint_auth_method: 'client_secret_post' as const,
    id_token_signed_response_alg: 'ES256' as const,
  };
}

export function createOAuth(config: Config, users?: Users): Provider {
  const resource = `${config.publicUrl}/mcp`;
  const store = createOAuthStore((id) => {
    const workspace = users?.clientWorkspace(id) ?? config;
    if (!workspace.storage?.clients.has(id) || !clientEnabled(workspace, id))
      return;
    const client = clientFor(workspace, id);
    return client && clientMetadata(client);
  });
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const configuration: Configuration = {
    adapter: store,
    clientAuthMethods: ['client_secret_post'],
    clients: config.clients.map(clientMetadata),
    jwks: {
      keys: [
        {
          ...privateKey.export({ format: 'jwk' }),
          use: 'sig',
          alg: 'ES256',
          kid: 'finance',
        },
      ],
    },
    cookies: {
      keys: [config.cookieKey],
      long: { sameSite: 'lax' },
      short: { sameSite: 'lax' },
    },
    claims: { openid: ['sub'] },
    scopes: ['openid', 'offline_access'],
    discovery: { scopes_supported: ['openid', 'offline_access', 'bank:read'] },
    pkce: { required: () => true },
    features: {
      devInteractions: { enabled: false },
      revocation: { enabled: true },
      resourceIndicators: {
        enabled: true,
        defaultResource: () => resource,
        useGrantedResource: () => true,
        getResourceServerInfo: (_ctx, requestedResource) => {
          if (requestedResource !== resource) throw new errors.InvalidTarget();
          return {
            scope: 'bank:read',
            audience: resource,
            accessTokenTTL: 900,
            accessTokenFormat: 'opaque',
          };
        },
      },
    },
    ttl: {
      AccessToken: 900,
      IdToken: 900,
      AuthorizationCode: 60,
      RefreshToken: 86400,
      Session: 3600,
      Interaction: 600,
      Grant: 86400,
    },
    issueRefreshToken: (_ctx, client, token) =>
      client.grantTypeAllowed('refresh_token') &&
      token.scopes.has('offline_access'),
    rotateRefreshToken: true,
    findAccount: (_ctx, id) =>
      (users ? users.active(id) : id === 'owner')
        ? { accountId: id, claims: () => ({ sub: id }) }
        : undefined,
    interactions: {
      url: (_ctx, interaction) => `/interaction/${interaction.uid}`,
    },
    renderError: (ctx) => {
      ctx.type = 'text';
      ctx.body = 'Authorization failed. Start the connection again.';
    },
  };
  // Sessions and grants deliberately live in memory: a restart revokes all OAuth access.
  const provider = new Provider(config.publicUrl, configuration);
  stores.set(provider, store);
  provider.proxy = true;
  provider.on('server_error', () => console.error('OAuth server error'));
  return provider;
}

export function mountOAuth(
  app: Express,
  provider: Provider,
  config: Config,
  audit: AuditStore,
  traffic: TrafficLimits,
  users?: Users,
): void {
  const resource = `${config.publicUrl}/mcp`;
  provider.on('grant.success', (ctx) =>
    audit.record({
      event: 'oauth_token',
      outcome: 'success',
      actor: oauthActor(ctx.oidc.client?.clientId),
    }),
  );
  // The listener is private; only the configured HTTPS origin is authoritative.
  app.use((req, _res, next) => {
    req.headers['x-forwarded-proto'] = new URL(config.publicUrl).protocol.slice(
      0,
      -1,
    );
    req.headers['x-forwarded-host'] = new URL(config.publicUrl).host;
    delete req.headers.forwarded;
    next();
  });
  app.get(
    [
      '/.well-known/oauth-protected-resource',
      '/.well-known/oauth-protected-resource/mcp',
    ],
    (_req, res) => {
      res.json({
        resource,
        authorization_servers: [config.publicUrl],
        scopes_supported: ['bank:read', 'offline_access'],
        bearer_methods_supported: ['header'],
      });
    },
  );
  app.get('/.well-known/oauth-authorization-server', (req, res) => {
    req.url = '/.well-known/openid-configuration';
    provider.callback()(req, res);
  });
  app.get('/interaction/:uid', traffic.anonymous, async (req, res) => {
    const interaction = await provider.interactionDetails(req, res);
    const id = String(interaction.params.client_id);
    const workspace = users?.clientWorkspace(id) ?? config;
    const client = clientFor(workspace, id);
    if (!client) {
      res.sendStatus(400);
      return;
    }
    res.type('html')
      .send(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Connect Finance MCP</title><body><main>
      <h1>Connect ${escapeHtml(client.client_name)}</h1>
      <p>Allow this client to read the bank profiles belonging to the account you sign in with. It will not receive your bank passwords.</p>
      <p>Access level: ${escapeHtml(accessLabels[workspace.storage?.clients.get(id)?.access ?? 'full'])}</p>
      <p>Return address: <code>${escapeHtml(String(interaction.params.redirect_uri))}</code></p>
      <form method="post" action="/interaction/${escapeHtml(interaction.uid)}">
      <input type="hidden" name="csrf" value="${escapeHtml(interaction.uid)}">
      ${config.userMode === 'single' ? '' : '<label>Username <input name="username" autocomplete="username" value="owner" maxlength="40"></label>'}
      <label>Finance access key <input type="password" name="ownerKey" required autocomplete="current-password" maxlength="512"></label>
      <button type="submit">Authorize access</button></form>
      <p>Use your Finance recovery access key here, never your bank password. Close this page to cancel.</p>
      </main></body></html>`);
  });
  app.post(
    '/interaction/:uid',
    express.urlencoded({ extended: false, limit: '4kb' }),
    traffic.login,
    async (req, res) => {
      const interaction = await provider.interactionDetails(req, res);
      const accountId = users
        ? users.authenticate(req.body?.username, req.body?.ownerKey)
        : matchesSecret(req.body?.ownerKey, config.ownerKeyHash)
          ? 'owner'
          : undefined;
      if (
        req.headers.origin !== config.publicUrl ||
        req.body.csrf !== interaction.uid ||
        !accountId
      ) {
        res.locals.auditHandled = true;
        audit.record({
          event: 'oauth_login',
          outcome: 'denied',
          reason: 'unauthorized',
        });
        res.status(403).send('Authorization denied.');
        return;
      }
      const clientId = String(interaction.params.client_id);
      const workspace = users?.config(accountId) ?? config;
      if (!clientFor(workspace, clientId)) {
        res.sendStatus(400);
        return;
      }
      if (!clientEnabled(workspace, clientId)) {
        res.sendStatus(403);
        return;
      }
      // Never reuse a grant from a different account in this browser.
      const grant = new provider.Grant({ accountId: accountId!, clientId });
      grant.addOIDCScope('openid offline_access');
      grant.addResourceScope(resource, 'bank:read');
      const grantId = await grant.save();
      audit.record({
        event: 'oauth_login',
        outcome: 'success',
        actor: oauthActor(clientId),
      });
      await provider.interactionFinished(
        req,
        res,
        { login: { accountId: accountId! }, consent: { grantId } },
        { mergeWithLastSubmission: false },
      );
    },
  );
  app.use(traffic.anonymous, (req, res) => {
    provider.callback()(req, res);
  });
}

export async function authorizedIdentity(
  provider: Provider,
  header: string | undefined,
  config: Config,
  users?: Users,
): Promise<
  { actor: Actor; accountId: string; access: ClientAccess } | undefined
> {
  const match = /^Bearer ([A-Za-z0-9._~-]{20,512})$/i.exec(header ?? '');
  if (!match) return undefined;
  const token = match[1]!;
  if (config.apiEnabled !== false && matchesSecret(token, config.apiTokenHash))
    return { actor: 'api', accountId: 'owner', access: 'full' };
  const access = await provider.AccessToken.find(token);
  const grant = access?.grantId
    ? await provider.Grant.find(access.grantId)
    : undefined;
  if (!access?.accountId || !access.clientId || access.isExpired) return;
  if (users ? !users.active(access.accountId) : access.accountId !== 'owner')
    return;
  const workspace = users?.config(access.accountId) ?? config;
  const valid =
    !!clientFor(workspace, access.clientId) &&
    clientEnabled(workspace, access.clientId) &&
    access.aud === `${config.publicUrl}/mcp` &&
    !!access.scope?.split(' ').includes('bank:read') &&
    !!grant &&
    grant.accountId === access.accountId &&
    grant.clientId === access.clientId;
  return valid
    ? {
        actor: oauthActor(access.clientId),
        accountId: access.accountId!,
        access:
          workspace.storage?.clients.get(access.clientId)?.access ?? 'full',
      }
    : undefined;
}

export async function authorizedActor(
  provider: Provider,
  header: string | undefined,
  config: Config,
): Promise<Actor | undefined> {
  return (await authorizedIdentity(provider, header, config))?.actor;
}

export async function isAuthorized(
  provider: Provider,
  header: string | undefined,
  config: Config,
): Promise<boolean> {
  return !!(await authorizedActor(provider, header, config));
}
