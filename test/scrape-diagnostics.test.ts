import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  maxLoginFailure,
  scrapeFailureCode,
} from '../src/scrape-diagnostics.js';
import { bankTestFeedback } from '../src/bank-test-messages.js';
import { createAuditStore } from '../src/audit.js';
test('scraper diagnostics distinguish safe phases and timeouts without exposing upstream secrets', () => {
  const sensitive = new Error('private-password account-number bank-response');
  assert.equal(
    scrapeFailureCode('browser', undefined, sensitive),
    'BROWSER_START_FAILED',
  );
  assert.equal(
    scrapeFailureCode('setup', 'GENERIC', sensitive),
    'PROVIDER_SETUP_FAILED',
  );
  assert.equal(
    scrapeFailureCode('login', 'GENERAL_ERROR', sensitive),
    'BANK_LOGIN_FAILED',
  );
  assert.equal(
    scrapeFailureCode('fetch', 'GENERAL_ERROR', sensitive),
    'DATA_FETCH_FAILED',
  );
  const timeout = new Error('private-token');
  timeout.name = 'TimeoutError';
  assert.equal(
    scrapeFailureCode('browser', undefined, timeout),
    'BROWSER_START_TIMEOUT',
  );
  assert.equal(scrapeFailureCode('login', 'TIMEOUT'), 'BANK_LOGIN_TIMEOUT');
  assert.equal(scrapeFailureCode('fetch', 'TIMEOUT'), 'DATA_FETCH_TIMEOUT');
  assert.equal(
    scrapeFailureCode('login', 'INVALID_PASSWORD'),
    'INVALID_PASSWORD',
  );
  const audit = createAuditStore();
  try {
    for (const phase of ['browser', 'setup', 'login', 'fetch'] as const) {
      const reason = scrapeFailureCode(phase, undefined, sensitive);
      assert.equal(
        audit.record({
          event: 'bank_connection_test',
          actor: 'owner',
          outcome: 'error',
          reason: reason as Parameters<typeof audit.record>[0]['reason'],
        }),
        true,
      );
      assert.doesNotMatch(
        JSON.stringify(bankTestFeedback(false, reason)),
        /private-password|account-number|bank-response/,
      );
    }
    assert.equal(audit.healthy, true);
    assert.match(
      bankTestFeedback(false, 'DATA_FETCH_FAILED').message,
      /successful login/,
    );
    assert.match(
      bankTestFeedback(false, 'BANK_LOGIN_FAILED').message,
      /did not report/,
    );
  } finally {
    audit.close();
  }
});

test('Max distinguishes a missing login control from rejected credentials', () => {
  assert.equal(
    maxLoginFailure('Waiting for selector secret timed out'),
    'MAX_FORM_UNAVAILABLE',
  );
  assert.equal(
    maxLoginFailure('Max API login bootstrap is unavailable or blocked'),
    'MAX_START_UNAVAILABLE',
  );
  assert.equal(
    maxLoginFailure('Max API login returned a non-JSON response or challenge'),
    'MAX_UNEXPECTED_RESPONSE',
  );
  assert.equal(
    maxLoginFailure(undefined, 'INVALID_PASSWORD'),
    'INVALID_PASSWORD',
  );
});
