import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Config } from './config.js';

export const clientAccess = z.enum(['summary', 'insights', 'full']);
export type ClientAccess = z.infer<typeof clientAccess>;
export const accessLabels = {
  summary: 'Summaries only',
  insights: 'Summaries and subscription merchants',
  full: 'Full read access, including balances and transactions',
};
export const appTypes = [
  'finance-claude',
  'finance-chatgpt',
  'custom',
] as const;
export const clientInput = z.object({
  access: clientAccess.optional(),
  app: z.enum(appTypes),
  name: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .regex(/^[^\p{Cc}\p{Cf}]+$/u),
  callback: z.string().trim().max(2048).optional(),
});
const callbackUrl = z
  .string()
  .max(2048)
  .refine(
    (value) =>
      value.startsWith('https://') &&
      !/[\s\\#*]/.test(value) &&
      !value.split('/')[2]?.includes('@') &&
      URL.canParse(value) &&
      new URL(value).href === value &&
      !new URL(value).username &&
      !new URL(value).password,
  );
export const clientFields = z.object({
  access: clientAccess.default('full'),
  id: z.string().regex(/^finance-(claude|chatgpt|custom)-[a-f0-9-]{36}$/),
  secret: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  app: z.enum(appTypes),
  name: clientInput.shape.name,
  callback: callbackUrl.optional(),
});
export const savedClient = clientFields.refine(
  (c) => (c.app === 'custom') === !!c.callback,
);
export type WorkspaceClient = z.infer<typeof savedClient>;

export function newClient(input: z.infer<typeof clientInput>) {
  const prefix = input.app === 'custom' ? 'finance-custom' : input.app;
  return savedClient.safeParse({
    ...input,
    access: input.access ?? 'summary',
    callback: input.callback || undefined,
    id: prefix + '-' + randomUUID(),
    secret: randomBytes(32).toString('base64url'),
  });
}

export function clientFor(workspace: Config, id: string) {
  const personal = workspace.storage?.clients.get(id);
  if (!personal) return workspace.clients.find((c) => c.client_id === id);
  const base = workspace.clients.find((c) => c.client_id === personal.app);
  const redirects = personal.callback
    ? [personal.callback]
    : base?.redirect_uris;
  if (!redirects) return;
  return {
    client_id: id,
    client_secret: personal.secret,
    client_name:
      (personal.app === 'custom' ? 'Custom app' : base!.client_name) +
      ' · ' +
      personal.name,
    redirect_uris: redirects,
  };
}

export function clientEnabled(workspace: Config, id: string) {
  const app = workspace.storage?.clients.get(id)?.app ?? id;
  return !workspace.disabledClientIds?.includes(app);
}
