import { readFileSync, statSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { z } from 'zod';
import { createUsers } from './users.js';
import { join, dirname } from 'node:path';
import type { TenantStore } from './db/tenant.js';
import { CompanyTypes } from 'israeli-bank-scrapers-core';
import { providerInfo } from './providers.js';
import { isIP } from 'node:net';

export const companySchema = z.enum(
  Object.values(CompanyTypes) as [`${CompanyTypes}`, ...`${CompanyTypes}`[]],
);
export const profileSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9_-]{1,40}$/),
    company: companySchema,
    displayName: z.string().trim().min(1).max(80).optional(),
    credentials: z
      .object({
        username: z.string().min(1).max(256).optional(),
        userCode: z.string().min(1).max(256).optional(),
        id: z.string().min(1).max(256).optional(),
        num: z.string().min(1).max(256).optional(),
        card6Digits: z
          .string()
          .regex(/^[0-9]{6}$/)
          .optional(),
        nationalID: z.string().min(1).max(256).optional(),
        email: z.email().max(256).optional(),
        otpLongTermToken: z.string().min(1).max(4096).optional(),
        password: z.string().min(1).max(256),
      })
      .strict(),
  })
  .strict()
  .superRefine((profile, ctx) => {
    const fields = providerInfo(profile.company).fields;
    for (const name of fields)
      if (!profile.credentials[name])
        ctx.addIssue({
          code: 'custom',
          path: ['credentials', name],
          message: 'Required login field',
        });
    for (const name of Object.keys(profile.credentials))
      if (!fields.includes(name as (typeof fields)[number]))
        ctx.addIssue({
          code: 'custom',
          path: ['credentials', name],
          message: 'Unexpected login field',
        });
  });
export type Profile = z.infer<typeof profileSchema>;
export const settingsSchema = z
  .object({
    profiles: z
      .array(profileSchema)
      .max(10)
      .refine(
        (profiles) =>
          new Set(profiles.map((p) => p.id)).size === profiles.length,
      ),
    disabledClientIds: z
      .array(z.string().min(1).max(256))
      .max(10)
      .transform((ids) => [...new Set(ids)]),
    apiEnabled: z.boolean(),
  })
  .strict();

export const clientSchema = z
  .object({
    client_id: z.string().min(1),
    client_secret: z.string().min(32),
    client_name: z.string().min(1).max(80),
    redirect_uris: z
      .array(
        z.url().refine((value) => {
          const url = new URL(value);
          return (
            url.protocol === 'https:' &&
            !url.username &&
            !url.password &&
            !url.hash
          );
        }),
      )
      .min(1),
  })
  .strict();

const secretsSchema = z.object({
  OWNER_KEY_SHA256: z.string().regex(/^[a-f0-9]{64}$/),
  MCP_TOKEN_SHA256: z.string().regex(/^[a-f0-9]{64}$/),
  COOKIE_KEY: z.string().min(43),
  BANK_PROFILES_JSON: z
    .string()
    .transform((value) => JSON.parse(value) as unknown)
    .pipe(
      z
        .array(profileSchema)
        .max(10)
        .refine(
          (profiles) =>
            new Set(profiles.map((p) => p.id)).size === profiles.length,
        ),
    ),
  OAUTH_CLIENTS_JSON: z
    .string()
    .transform((value) => JSON.parse(value) as unknown)
    .pipe(
      z
        .array(clientSchema)
        .min(1)
        .max(10)
        .refine(
          (clients) =>
            new Set(clients.map((c) => c.client_id)).size === clients.length,
        ),
    ),
});

export interface Config {
  storage?: TenantStore;
  credentialsKeyFile?: string;
  accountId?: string;
  userMode?: 'single' | 'multi';
  publicUrl: string;
  host: string;
  port: number;
  ownerKeyHash: string;
  apiTokenHash: string;
  cookieKey: string;
  clients: z.infer<typeof clientSchema>[];
  profiles: Profile[];
  executablePath: string;
  auditDbPath?: string;
  trustedProxyIps?: string[];
  settingsPath?: string;
  disabledClientIds?: string[];
  apiEnabled?: boolean;
}

export function loadConfig(env = process.env): Config {
  const path = env.SECRETS_FILE ?? 'secrets/finance.env';
  const stat = statSync(path);
  if (!stat.isFile() || (stat.mode & 0o077) !== 0) {
    throw new Error('Secret file must be a regular file with mode 0600.');
  }
  const secrets = secretsSchema.parse(parseEnv(readFileSync(path, 'utf8')));
  const publicUrl = new URL(env.PUBLIC_URL ?? 'https://finance.example.com');
  if (
    publicUrl.protocol !== 'https:' ||
    publicUrl.pathname !== '/' ||
    publicUrl.search ||
    publicUrl.hash ||
    publicUrl.username ||
    publicUrl.password
  ) {
    throw new Error('PUBLIC_URL must be an HTTPS origin.');
  }
  const settingsPath = env.SETTINGS_FILE ?? 'private-settings/settings.json';
  const config: Config = {
    credentialsKeyFile:
      env.CREDENTIALS_KEY_FILE ?? join(dirname(path), 'credentials.key'),
    userMode: z
      .enum(['single', 'multi'])
      .parse(env.FINANCE_USER_MODE ?? 'multi'),
    publicUrl: publicUrl.origin,
    host: env.BIND_HOST ?? '127.0.0.1',
    port: z.coerce
      .number()
      .int()
      .min(1)
      .max(65535)
      .parse(env.PORT ?? 3847),
    ownerKeyHash: secrets.OWNER_KEY_SHA256,
    apiTokenHash: secrets.MCP_TOKEN_SHA256,
    cookieKey: secrets.COOKIE_KEY,
    clients: secrets.OAUTH_CLIENTS_JSON,
    profiles: secrets.BANK_PROFILES_JSON,
    disabledClientIds: [],
    apiEnabled: true,
    settingsPath,
    executablePath: env.CHROMIUM_PATH ?? '/usr/bin/chromium',
    auditDbPath: env.AUDIT_DB_PATH ?? 'data/audit.sqlite',
    trustedProxyIps: z
      .array(z.string().refine((ip) => isIP(ip) !== 0))
      .parse(env.TRUSTED_PROXY_IPS?.split(',').map((ip) => ip.trim()) ?? []),
  };
  createUsers(config);
  return config;
}
