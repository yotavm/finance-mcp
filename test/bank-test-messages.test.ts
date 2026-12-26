import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bankTestFeedback } from '../src/bank-test-messages.js';

test('bank test failures give specific, safe guidance without guessing the cause', () => {
  const generic = bankTestFeedback(false, 'SCRAPE_FAILED');
  assert.match(generic.message, /no specific cause/);
  assert.doesNotMatch(generic.message, /SCRAPE_FAILED|incorrect|challenge/);
  assert.ok(generic.steps.some((step) => step.includes('60 seconds')));
  assert.match(bankTestFeedback(false, 'INVALID_PASSWORD').message, /rejected/);
  assert.match(
    bankTestFeedback(false, 'ACCOUNT_BLOCKED').steps[1]!,
    /only after/,
  );
  assert.match(bankTestFeedback(false, 'SCRAPER_BUSY').heading, /Another/);
  assert.deepEqual(
    bankTestFeedback(false, 'untrusted-error-with-secret-marker'),
    generic,
  );
  assert.deepEqual(bankTestFeedback(true, null).steps, []);
});
