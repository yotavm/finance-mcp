import { existsSync } from 'node:fs';
import { credentialKey } from '../src/db/database.js';
process.umask(0o077);
if (!existsSync('secrets/finance.env')) throw new Error('Run setup first.');
credentialKey(
  'secrets/credentials.key',
  existsSync('private-settings/platform.sqlite'),
);
console.log('Private credential key is ready. No key material printed.');
