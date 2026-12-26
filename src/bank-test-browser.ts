import { startVerification } from './max-verification-browser.js';
import { bankTestFeedback } from './bank-test-messages.js';

// Keep bank tests on this page; never display upstream response bodies.
const dialog = document.querySelector<HTMLDialogElement>('#bank-test-dialog');
if (dialog) {
  const heading = dialog.querySelector<HTMLElement>('[data-test-heading]')!;
  const message = dialog.querySelector<HTMLElement>('[data-test-message]')!;
  const elapsed = dialog.querySelector<HTMLElement>('[data-test-elapsed]')!;
  const guidance = dialog.querySelector<HTMLElement>('[data-test-guidance]')!;
  const steps = dialog.querySelector<HTMLOListElement>('[data-test-steps]')!;
  const runningNote = dialog.querySelector<HTMLElement>(
    '[data-test-running-note]',
  )!;
  const progress = dialog.querySelector<HTMLElement>('[data-test-progress]')!;
  const icon = dialog.querySelector<HTMLElement>('[data-test-icon]')!;
  const responseDetails = dialog.querySelector<HTMLDetailsElement>(
    '[data-test-response]',
  )!;
  const responseJson = dialog.querySelector<HTMLElement>('[data-test-json]')!;
  const showResponse = (result: Record<string, unknown>) => {
    responseJson.textContent = JSON.stringify(result, null, 2);
    responseDetails.hidden = false;
  };
  const debugLink = dialog.querySelector<HTMLAnchorElement>(
    '[data-test-debug-link]',
  )!;
  const debugNote = dialog.querySelector<HTMLElement>(
    '[data-test-debug-note]',
  )!;
  const close = dialog.querySelector<HTMLButtonElement>('[data-test-close]')!;
  let running = false;
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', (event) => {
    if (running) event.preventDefault();
  });
  document.addEventListener('submit', async (event) => {
    const form = event.target;
    if (
      !(form instanceof HTMLFormElement) ||
      !form.hasAttribute('data-bank-test')
    )
      return;
    event.preventDefault();
    if (running) return;
    running = true;
    debugLink.hidden = true;
    debugLink.removeAttribute('href');
    debugNote.hidden = true;
    dialog.dataset.state = 'running';
    guidance.hidden = true;
    steps.replaceChildren();
    runningNote.hidden = false;
    icon.textContent = '';
    responseDetails.hidden = true;
    responseDetails.open = false;
    responseJson.textContent = '';
    const buttons = [
      ...document.querySelectorAll<HTMLButtonElement>(
        '[data-bank-test] button',
      ),
    ];
    buttons.forEach((button) => (button.disabled = true));
    close.disabled = true;
    progress.hidden = false;
    heading.textContent = 'Testing ' + form.dataset.bankTest;
    message.textContent =
      'Sending one request and waiting for the bank connection result…';
    elapsed.textContent = '0 seconds elapsed';
    dialog.showModal();
    const started = Date.now();
    const timer = window.setInterval(() => {
      elapsed.textContent =
        Math.floor((Date.now() - started) / 1000) + ' seconds elapsed';
    }, 1000);
    const fields = new URLSearchParams();
    new FormData(form).forEach((value, key) => {
      if (typeof value === 'string') fields.set(key, value);
    });
    const debugRequested = fields.get('debug') === 'on';
    const checkbox = form.querySelector<HTMLInputElement>('[name=debug]');
    if (checkbox) checkbox.checked = false;
    const key = form.querySelector<HTMLInputElement>('[name=ownerKey]');
    if (key) key.value = '';
    const windowed = form.querySelector<HTMLInputElement>('[name=windowed]');
    if (windowed?.checked) {
      heading.textContent = 'Testing Max with windowed Chromium';
      windowed.checked = false;
    }
    const manual = form.querySelector<HTMLInputElement>('[data-max-manual]');
    const stopVerification = manual?.checked
      ? startVerification(dialog, fields)
      : undefined;
    if (manual) manual.checked = false;
    let httpStatus: number | null = null;
    try {
      const response = await fetch(form.action, {
        method: 'POST',
        credentials: 'same-origin',
        redirect: 'error',
        headers: { Accept: 'application/json' },
        body: fields,
        signal: AbortSignal.timeout(105_000),
      });
      httpStatus = response.status;
      if (
        !response.ok ||
        !response.headers.get('content-type')?.includes('application/json')
      ) {
        throw new Error(String(response.status));
      }
      const result: unknown = await response.json();
      if (
        !result ||
        typeof result !== 'object' ||
        !('success' in result) ||
        typeof result.success !== 'boolean' ||
        !('message' in result) ||
        typeof result.message !== 'string'
      )
        throw new Error('Invalid result');
      const reason =
        'reason' in result && typeof result.reason === 'string'
          ? result.reason
          : null;
      const feedback = bankTestFeedback(result.success, reason);
      heading.textContent = feedback.heading;
      message.textContent = feedback.message;
      for (const text of feedback.steps) {
        const step = document.createElement('li');
        step.textContent = text;
        steps.append(step);
      }
      guidance.hidden = feedback.steps.length === 0;
      dialog.dataset.state = result.success ? 'success' : 'error';
      icon.textContent = result.success ? '✓' : '!';
      if (debugRequested) {
        debugNote.hidden = false;
        const url =
          'debugUrl' in result &&
          typeof result.debugUrl === 'string' &&
          /^\/monitor\/settings\/debug\/[a-f0-9-]{36}$/.test(result.debugUrl)
            ? result.debugUrl
            : null;
        if (url) {
          debugLink.href = url;
          debugLink.hidden = false;
        }
        debugNote.textContent = url
          ? 'Private debug report available for 15 minutes. Screenshots may contain account details.'
          : 'No debug report is available. The process may have stopped before capture, or private storage was unavailable.';
      }
      showResponse({
        httpStatus,
        success: result.success,
        reason:
          'reason' in result && typeof result.reason === 'string'
            ? result.reason
            : null,
        message: result.message,
      });
    } catch {
      dialog.dataset.state = 'error';
      icon.textContent = '!';
      showResponse({ httpStatus, success: null, reason: 'RESULT_UNAVAILABLE' });
      heading.textContent = 'Result unavailable';
      message.textContent =
        'The connection was interrupted, your session expired, or the server could not finish the request. The bank login may have been attempted. Check Activity before retrying; wait at least 60 seconds. No automatic retry was made.';
    } finally {
      stopVerification?.();
      fields.delete('ownerKey');
      window.clearInterval(timer);
      progress.hidden = true;
      runningNote.hidden = true;
      elapsed.textContent =
        'Test finished after ' +
        Math.ceil((Date.now() - started) / 1000) +
        ' seconds.';
      running = false;
      close.disabled = false;
      buttons.forEach((button) => (button.disabled = false));
      close.focus();
    }
  });
}
export {};
