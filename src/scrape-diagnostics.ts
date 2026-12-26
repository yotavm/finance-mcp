export type ScrapePhase = 'browser' | 'setup' | 'login' | 'fetch';
const bankErrors = new Set([
  'INVALID_PASSWORD',
  'CHANGE_PASSWORD',
  'ACCOUNT_BLOCKED',
  'TWO_FACTOR_RETRIEVER_MISSING',
]);
const failureCodes = {
  browser: ['BROWSER_START_FAILED', 'BROWSER_START_TIMEOUT'],
  setup: ['PROVIDER_SETUP_FAILED', 'PROVIDER_SETUP_FAILED'],
  login: ['BANK_LOGIN_FAILED', 'BANK_LOGIN_TIMEOUT'],
  fetch: ['DATA_FETCH_FAILED', 'DATA_FETCH_TIMEOUT'],
} as const;
// Only fixed phase/error codes leave the worker; upstream text can contain private data.
export function scrapeFailureCode(
  phase: ScrapePhase,
  errorType?: string,
  error?: unknown,
) {
  if (errorType && bankErrors.has(errorType)) return errorType;
  const timeout =
    errorType === 'TIMEOUT' ||
    (error instanceof Error && error.name === 'TimeoutError');
  return failureCodes[phase][timeout ? 1 : 0];
}

export function maxLoginFailure(message: string | undefined, type?: string) {
  if (message?.includes('Max API login bootstrap is unavailable or blocked'))
    return 'MAX_START_UNAVAILABLE';
  if (
    message?.includes('Max API login returned a non-JSON response or challenge')
  )
    return 'MAX_UNEXPECTED_RESPONSE';
  if (message?.includes('Waiting for selector')) return 'MAX_FORM_UNAVAILABLE';
  return scrapeFailureCode('login', type);
}
