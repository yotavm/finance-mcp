import { chmodSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { hashSecret } from '../src/security.js';

process.umask(0o077);
const token = randomBytes(32).toString('base64url');
const path = 'secrets/finance.env';
const previous = readFileSync(path, 'utf8');
if (!/^MCP_TOKEN_SHA256=[a-f0-9]{64}$/m.test(previous))
  throw new Error('Run setup first.');
const next = previous.replace(
  /^MCP_TOKEN_SHA256=.*$/m,
  `MCP_TOKEN_SHA256=${hashSecret(token)}`,
);
writeFileSync(`${path}.next`, next, { mode: 0o600, flag: 'wx' });
renameSync(`${path}.next`, path);
chmodSync(path, 0o600);
writeFileSync('secrets/api-token.txt', `${token}\n`, { mode: 0o600 });
chmodSync('secrets/api-token.txt', 0o600);
console.log(
  'New token saved to secrets/api-token.txt. Recreate the MCP container to revoke the previous token. Update your clients; the old value in client-access.json is no longer current.',
);
