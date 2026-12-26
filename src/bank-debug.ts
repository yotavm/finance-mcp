import { z } from 'zod';
export const debugPhases = ['browser', 'setup', 'login', 'fetch'] as const;
const timing = {
  phase: z.enum(debugPhases),
  elapsedMs: z.number().int().min(0).max(120_000),
};
export const progressCodes = [
  'START_SCRAPING',
  'INITIALIZING',
  'LOGGING_IN',
  'LOGIN_SUCCESS',
  'LOGIN_FAILED',
  'CHANGE_PASSWORD',
  'TERMINATING',
  'END_SCRAPING',
] as const;
export const debugEventSchema = z
  .object({
    ...timing,
    event: z.enum([
      ...progressCodes,
      'WORKER_STARTED',
      'BROWSER_READY',
      'WINDOWED_BROWSER',
      'HEADLESS_BROWSER',
      'PAGE_READY',
      'MAX_STANDARD_LOGIN',
      'MAX_MANUAL_LOGIN',
      'MAX_VERIFICATION_SHOWN',
      'NAVIGATION',
      'DOM_READY',
      'PAGE_LOADED',
      'PAGE_CLOSED',
      'PAGE_ERROR',
      'PAGE_CRASH',
      'CONSOLE_ERROR',
      'CONSOLE_WARNING',
      'REQUEST',
      'RESPONSE',
      'REQUEST_FAILED',
      'SCREENSHOT',
      'TEST_PASSED',
      'TEST_FAILED',
      'WORKER_STOPPED',
      'SELECTOR_TIMEOUT',
      'NAVIGATION_TIMEOUT',
      'NETWORK_ERROR',
      'MISSING_ELEMENT',
      'EXECUTION_CONTEXT_LOST',
      'PROVIDER_TIMEOUT',
      'BROWSER_DISCONNECTED',
      'PROVIDER_ERROR',
    ]),
    resource: z
      .enum([
        'document',
        'xhr',
        'fetch',
        'script',
        'stylesheet',
        'image',
        'font',
        'other',
      ])
      .optional(),
    method: z
      .enum([
        'GET',
        'POST',
        'PUT',
        'DELETE',
        'PATCH',
        'OPTIONS',
        'HEAD',
        'other',
      ])
      .optional(),
    status: z.number().int().min(0).max(599).optional(),
    requestId: z.number().int().nonnegative().optional(),
    failure: z
      .enum([
        'aborted',
        'dns',
        'connection',
        'certificate',
        'timeout',
        'blocked',
        'other',
      ])
      .optional(),
  })
  .strict();
export type DebugEvent = z.infer<typeof debugEventSchema>;
const image = z
  .string()
  .max(700_000)
  .regex(/^[A-Za-z0-9+/]+={0,2}$/);
export const frameSchema = z
  .object({
    ...timing,
    trigger: z.enum([
      'page loaded',
      'login',
      'login result',
      'interval',
      'before cleanup',
      'failure',
      'finished',
    ]),
    status: z.enum([
      'captured',
      'unavailable',
      'redaction_failed',
      'too_large',
      'page_changed',
    ]),
    image: image.max(180_000).optional(),
  })
  .strict()
  .refine((f) => (f.status === 'captured') === !!f.image);
export type DebugFrame = z.infer<typeof frameSchema>;
export const maxFrames = 10;
export const maxEvents = 2000;
export const debugReportSchema = z
  .object({
    ...timing,
    timeline: z.array(z.object(timing).strict()).max(8),
    screenshotStatus: z.enum([
      'captured',
      'unavailable',
      'redaction_failed',
      'too_large',
      'not_needed',
    ]),
    screenshot: image.optional(),
    events: z.array(debugEventSchema).max(maxEvents).optional(),
    frames: z.array(frameSchema).max(maxFrames).optional(),
    omitted: z.number().int().nonnegative().optional(),
    reason: z
      .enum([
        'SCRAPE_FAILED',
        'BROWSER_START_FAILED',
        'BROWSER_START_TIMEOUT',
        'PROVIDER_SETUP_FAILED',
        'MAX_START_UNAVAILABLE',
        'MAX_UNEXPECTED_RESPONSE',
        'MAX_FORM_UNAVAILABLE',
        'MAX_VERIFICATION_INCOMPLETE',
        'BANK_LOGIN_FAILED',
        'BANK_LOGIN_TIMEOUT',
        'DATA_FETCH_FAILED',
        'DATA_FETCH_TIMEOUT',
        'INVALID_PASSWORD',
        'CHANGE_PASSWORD',
        'ACCOUNT_BLOCKED',
        'TWO_FACTOR_RETRIEVER_MISSING',
        'TIMEOUT',
        'CANCELLED',
        'request_failed',
      ])
      .optional(),
    outcome: z
      .enum(['passed', 'failed', 'timeout', 'cancelled', 'interrupted'])
      .optional(),
  })
  .strict()
  .refine((report) =>
    report.frames
      ? !report.screenshot &&
        (report.screenshotStatus === 'captured') ===
          report.frames.some((f) => !!f.image)
      : (report.screenshotStatus === 'captured') === !!report.screenshot,
  );
export type DebugReport = z.infer<typeof debugReportSchema>;
export const debugRetentionMs = 15 * 60_000;
