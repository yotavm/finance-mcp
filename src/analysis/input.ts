import { today } from './transactions.js';
import { z } from 'zod';
export const scrapeInput = z
  .object({
    profileId: z
      .string()
      .regex(/^[a-z0-9_-]{1,40}$/)
      .describe('Profile ID returned by list_bank_profiles.'),
    startDate: z.iso
      .date()
      .refine((value) => {
        const date = Date.parse(value);
        const now = Date.parse(today());
        return date <= now && date >= now - 366 * 86400_000;
      }, 'Use a valid date within the last 366 days.')
      .describe(
        'Earliest transaction date, YYYY-MM-DD, within the last 366 days.',
      ),
  })
  .strict();
