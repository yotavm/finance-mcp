import { mkdirSync, writeFileSync, chmodSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { hashSecret } from '../src/security.js';

import { credentialKey } from '../src/db/database.js';

import { parseEnv } from 'node:util';
import { readFileSync } from 'node:fs';
const settings = existsSync('.env')
  ? parseEnv(readFileSync('.env', 'utf8'))
  : {};
const origin = new URL(
  process.env.PUBLIC_URL ??
    settings.PUBLIC_URL ??
    'https://finance.example.com',
);
if (origin.protocol !== 'https:' || origin.href !== origin.origin + '/')
  throw new Error('PUBLIC_URL must be an HTTPS origin.');
process.umask(0o077);
if (
  existsSync('secrets/finance.env') ||
  existsSync('secrets/client-access.json')
) {
  throw new Error(
    'Setup already exists. It will not be overwritten. See README for rotation.',
  );
}
mkdirSync('secrets', { recursive: true, mode: 0o700 });
chmodSync('secrets', 0o700);
const random = () => randomBytes(32).toString('base64url');
const ownerKey = random();
const apiToken = random();
const clients = [
  {
    client_id: 'finance-claude',
    client_name: 'Claude',
    client_secret: random(),
    redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
  },
  {
    client_id: 'finance-chatgpt',
    client_name: 'ChatGPT',
    client_secret: random(),
    redirect_uris: ['https://chatgpt.com/connector_platform_oauth_redirect'],
  },
];
writeFileSync(
  'secrets/finance.env',
  [
    '# Server-only secrets. Keep mode 0600. Never paste this file into chat.',
    `OWNER_KEY_SHA256=${hashSecret(ownerKey)}`,
    `MCP_TOKEN_SHA256=${hashSecret(apiToken)}`,
    `COOKIE_KEY=${random()}`,
    `OAUTH_CLIENTS_JSON='${JSON.stringify(clients)}'`,
    "BANK_PROFILES_JSON='[]'",
    '',
  ].join('\n'),
  { mode: 0o600, flag: 'wx' },
);
writeFileSync(
  'secrets/client-access.json',
  JSON.stringify(
    {
      url: origin.origin + '/mcp',
      ownerKey,
      apiToken,
      oauthClients: clients.map(
        ({ client_id, client_secret, redirect_uris }) => ({
          client_id,
          client_secret,
          redirect_uris,
        }),
      ),
    },
    null,
    2,
  ) + '\n',
  { mode: 0o600, flag: 'wx' },
);
credentialKey('secrets/credentials.key', false);
console.log(
  'Created secrets/finance.env and secrets/client-access.json (0600). No secrets printed. Configure bank profiles before scraping.',
);
