import { z } from 'zod';
export const userSchema = z
  .object({
    id: z
      .string()
      .regex(/^[a-z][a-z0-9_-]{0,39}$/)
      .refine((id) => id !== 'owner'),
    name: z.string().trim().min(1).max(80),
    keyHash: z.string().regex(/^[a-f0-9]{64}$/),
    enabled: z.boolean(),
  })
  .strict();
export const usersSchema = z
  .array(userSchema)
  .max(50)
  .refine((users) => new Set(users.map((u) => u.id)).size === users.length);
export const credentialsSchema = z
  .array(
    z
      .object({
        id: z.string().regex(/^[A-Za-z0-9_-]{1,2048}$/),
        publicKey: z.string().regex(/^[A-Za-z0-9_-]{1,8192}$/),
        counter: z.number().int().nonnegative(),
        label: z.string().min(1).max(60),
      })
      .strict(),
  )
  .max(10)
  .refine((keys) => new Set(keys.map((k) => k.id)).size === keys.length);
export type Credential = z.infer<typeof credentialsSchema>[number];
