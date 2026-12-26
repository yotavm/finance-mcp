export function bankTestFeedback(success: boolean, reason: string | null) {
  if (success)
    return {
      heading: 'Connection succeeded',
      message: 'Bank connection succeeded. Financial results were discarded.',
      steps: [] as string[],
    };
  switch (reason) {
    case 'BROWSER_START_FAILED':
    case 'BROWSER_START_TIMEOUT':
      return {
        heading: 'The server’s browser could not start',
        message: 'The test stopped before a bank login could begin.',
        steps: [
          'Ask the server administrator to check Chromium, its sandbox support, and available memory.',
          'Share the error code in View technical details. Changing your bank password will not resolve browser startup.',
        ],
      };
    case 'PROVIDER_SETUP_FAILED':
      return {
        heading: 'The bank connector could not initialize',
        message:
          'The server could not prepare the selected provider’s connection.',
        steps: [
          'Ask the server administrator to check the provider connector and scraper installation.',
          'Share the error code in View technical details.',
        ],
      };
    case 'MAX_FORM_UNAVAILABLE':
      return {
        heading: 'Max login form did not appear',
        message:
          'The browser could not find the expected Max sign-in controls. This does not confirm a CAPTCHA or an incorrect password.',
        steps: ['Wait 60 seconds before testing the connection again.'],
      };
    case 'MAX_START_UNAVAILABLE':
      return {
        heading: 'Max could not start sign-in',
        message:
          'Max did not return the expected sign-in page data. The connector stopped before submitting your login details.',
        steps: [
          'Check Max directly for a service notice or verification request.',
        ],
      };
    case 'MAX_UNEXPECTED_RESPONSE':
      return {
        heading: 'Max returned an unexpected page',
        message:
          'Max may be requesting verification. The connector could not confirm sign-in.',
        steps: [
          'Sign in on the official Max site and complete any verification there before testing again.',
        ],
      };
    case 'MAX_VERIFICATION_INCOMPLETE':
      return {
        heading: 'Max sign-in was not confirmed',
        message:
          'A verification prompt appeared, but Max did not confirm sign-in. No automatic retry was made.',
        steps: [
          'Check your account on the official Max site. If the prompt is unsupported, complete verification there before trying again.',
        ],
      };
    case 'BANK_LOGIN_FAILED':
    case 'BANK_LOGIN_TIMEOUT':
      return {
        heading:
          reason === 'BANK_LOGIN_TIMEOUT'
            ? 'The bank login timed out'
            : 'The bank login could not be completed',
        message:
          'The browser started, but the scraper did not report a successful login. The exact cause is still unknown.',
        steps: [
          'Check that you can sign in on the bank’s own website and complete any security prompts there.',
          'If that works, the connector may need investigation for a bank website change. Share the technical error code.',
          'Wait at least 60 seconds before running another test.',
        ],
      };
    case 'DATA_FETCH_FAILED':
    case 'DATA_FETCH_TIMEOUT':
      return {
        heading: 'Signed in, but could not retrieve data',
        message:
          'The scraper reported a successful login, then failed while retrieving bank data.',
        steps: [
          'Check that your accounts and transactions open on the bank’s own website.',
          'If they do, ask the server administrator to investigate the provider’s data retrieval. Share the technical error code.',
          'Wait at least 60 seconds before running another test.',
        ],
      };

    case 'INVALID_PASSWORD':
      return {
        heading: 'Check your login details',
        message: 'The bank rejected the saved login details.',
        steps: [
          'Sign in on the bank’s own website to verify your details.',
          'Update this profile with the correct details, then wait at least 60 seconds before testing again.',
        ],
      };
    case 'CHANGE_PASSWORD':
      return {
        heading: 'Your bank requires a password change',
        message:
          'Complete the password change before this connection can be tested.',
        steps: [
          'Change your password on the bank’s own website.',
          'Update the saved password in this profile, then test again.',
        ],
      };
    case 'ACCOUNT_BLOCKED':
      return {
        heading: 'Your bank account is blocked',
        message: 'The bank reports that access to this account is blocked.',
        steps: [
          'Contact the bank or follow its account-unlock process.',
          'Test again only after the bank restores access.',
        ],
      };
    case 'TIMEOUT':
      return {
        heading: 'The connection took too long',
        message:
          'The test reached its time limit before a result was available.',
        steps: [
          'Check that you can sign in on the bank’s own website.',
          'Wait at least 60 seconds before running one more test.',
        ],
      };
    case 'SCRAPER_BUSY':
      return {
        heading: 'Another connection check is running',
        message: 'The server can check only one bank connection at a time.',
        steps: [
          'Wait for the current request to finish, then test this profile again.',
        ],
      };
    case 'COOLDOWN_WAIT_60_SECONDS':
      return {
        heading: 'Please wait before testing again',
        message: 'This profile was tested recently.',
        steps: [
          'Wait at least 60 seconds after the previous attempt before starting another test.',
        ],
      };
    case 'PROFILE_NOT_CONFIGURED':
      return {
        heading: 'This bank profile is unavailable',
        message:
          'The profile may have been removed since this page was opened.',
        steps: [
          'Close this dialog and refresh Integrations.',
          'Select an existing profile or add a new connection.',
        ],
      };
    case 'TWO_FACTOR_RETRIEVER_MISSING':
      return {
        heading: 'Additional verification is needed',
        message:
          'This connection requires a bank verification step that the server cannot complete automatically.',
        steps: [
          'Check your provider’s setup requirements and complete any prompts on the bank’s own website.',
          'For One Zero, confirm that you supplied a valid long-term authentication token. Never share verification codes in chat.',
        ],
      };
    case 'CANCELLED':
      return {
        heading: 'The connection check was interrupted',
        message: 'The request stopped before we could confirm a result.',
        steps: [
          'Check Activity before retrying; a bank login may have been attempted.',
          'Wait at least 60 seconds before starting another test.',
        ],
      };
    default:
      return {
        heading: 'We couldn’t complete the connection',
        message:
          'We couldn’t finish checking this connection, and no specific cause was available.',
        steps: [
          'Sign in on the bank’s own website and complete any security prompts shown there.',
          'If that works, wait at least 60 seconds before running one more test.',
          'If the problem continues, open View technical details and share the error code when asking for help.',
        ],
      };
  }
}
