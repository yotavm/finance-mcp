import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { z } from 'zod';
import { loadConfig, profileSchema } from '../src/config.js';

import { createUsers, type Users } from '../src/users.js';

process.umask(0o077);
const editPath = 'secrets/.profiles-edit.json';
let users: Users | undefined;
let editCreated = false;
try {
  const managed = loadConfig();
  users = createUsers(managed);
  const profiles = managed.profiles;
  const initial =
    Array.isArray(profiles) && profiles.length
      ? profiles
      : ['mizrahi', 'max'].map((company) => ({
          id: company,
          company,
          credentials: { username: '', password: '' },
        }));
  writeFileSync(editPath, JSON.stringify(initial, null, 2) + '\n', {
    mode: 0o600,
    flag: 'wx',
  });
  editCreated = true;
  const editor = spawnSync(process.env.EDITOR ?? 'nano', [editPath], {
    stdio: 'inherit',
  });
  if (editor.error || editor.status !== 0) throw new Error('Editor failed.');
  const updated = z
    .array(profileSchema)
    .min(1)
    .max(10)
    .parse(JSON.parse(readFileSync(editPath, 'utf8')));
  if (new Set(updated.map((p) => p.id)).size !== updated.length)
    throw new Error('Duplicate profile IDs.');
  // Update only profiles; access restrictions may have changed while the editor was open.
  managed.storage!.writeProfiles(updated);
  console.log('Bank profiles saved. Recreate the MCP container to load them.');
} catch {
  console.error(
    'Profiles were not saved. Check valid JSON, unique IDs, and nonempty usernames/passwords.',
  );
  process.exitCode = 1;
} finally {
  if (editCreated) rmSync(editPath, { force: true });
  users?.close();
}
