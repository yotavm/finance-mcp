import type { HTTPRequest, Page } from 'puppeteer-core';
import { captureBankScreenshot } from './capture-bank-debug.js';
import {
  maxFrames,
  maxEvents,
  progressCodes,
  type DebugEvent,
  type DebugFrame,
} from './bank-debug.js';

export function errorCategory(message: unknown): DebugEvent['event'] {
  const text = typeof message === 'string' ? message : '';
  if (/waiting for selector|waiting for locator/i.test(text))
    return 'SELECTOR_TIMEOUT';
  if (/navigation timeout/i.test(text)) return 'NAVIGATION_TIMEOUT';
  if (/execution context was destroyed/i.test(text))
    return 'EXECUTION_CONTEXT_LOST';
  if (/no element found|failed to find element/i.test(text))
    return 'MISSING_ELEMENT';
  if (/net::ERR_|failed to fetch/i.test(text)) return 'NETWORK_ERROR';
  if (/timeout|timed out/i.test(text)) return 'PROVIDER_TIMEOUT';
  return 'PROVIDER_ERROR';
}
function networkFailure(text = ''): DebugEvent['failure'] {
  if (text.includes('ABORTED')) return 'aborted';
  if (text.includes('NAME_NOT_RESOLVED')) return 'dns';
  if (text.includes('CERT_')) return 'certificate';
  if (text.includes('TIMED_OUT')) return 'timeout';
  if (text.includes('BLOCKED')) return 'blocked';
  if (text.includes('CONNECTION')) return 'connection';
  return 'other';
}
type Timing = Pick<DebugEvent, 'elapsedMs' | 'phase'>;
export type TraceMessage =
  { event: DebugEvent } | { frame: DebugFrame } | { omitted: number };
export function createBankTrace(
  timing: () => Timing,
  send: (message: TraceMessage) => void,
  screenshots = true,
) {
  let page: Page | undefined, timer: ReturnType<typeof setInterval> | undefined;
  let pending: Promise<void> | undefined,
    frames = 0,
    events = 0,
    omitted = 0,
    finished = false;
  const log = (
    event: DebugEvent['event'],
    details: Omit<DebugEvent, keyof Timing | 'event'> = {},
  ) => {
    if (finished) return;
    if (
      (events >= maxEvents - 32 &&
        ['REQUEST', 'RESPONSE', 'CONSOLE_WARNING', 'CONSOLE_ERROR'].includes(
          event,
        )) ||
      events >= maxEvents
    ) {
      omitted++;
      return;
    }
    events++;
    send({ event: { ...timing(), event, ...details } });
  };
  function snap(trigger: DebugFrame['trigger'], final = false) {
    if (
      !screenshots ||
      !page ||
      pending ||
      finished ||
      frames >= maxFrames - (final ? 0 : 1) ||
      page.url() === 'about:blank'
    )
      return;
    const at = timing();
    frames++;
    pending = captureBankScreenshot(page)
      .then((result) => {
        if (!finished) {
          send({ frame: { ...at, trigger, ...result } });
          log('SCREENSHOT');
        }
      })
      .catch(() => {
        if (!finished)
          send({ frame: { ...at, trigger, status: 'unavailable' } });
      })
      .finally(() => {
        pending = undefined;
      });
  }
  const attach = async (target: Page) => {
    page = target;
    log('PAGE_READY');
    const ids = new WeakMap<HTTPRequest, number>();
    let next = 0;
    const requestInfo = (req: HTTPRequest) => {
      if (!ids.has(req)) ids.set(req, ++next);
      const resource = req.resourceType(),
        method = req.method();
      return {
        requestId: ids.get(req),
        resource: ([
          'document',
          'xhr',
          'fetch',
          'script',
          'stylesheet',
          'image',
          'font',
        ].includes(resource)
          ? resource
          : 'other') as DebugEvent['resource'],
        method: ([
          'GET',
          'POST',
          'PUT',
          'DELETE',
          'PATCH',
          'OPTIONS',
          'HEAD',
        ].includes(method)
          ? method
          : 'other') as DebugEvent['method'],
      };
    };
    target.on('request', (r) => log('REQUEST', requestInfo(r)));
    target.on('response', (r) =>
      log('RESPONSE', {
        ...requestInfo(r.request()),
        status: r.status() >= 0 && r.status() <= 599 ? r.status() : undefined,
      }),
    );
    target.on('requestfailed', (r) =>
      log('REQUEST_FAILED', {
        ...requestInfo(r),
        failure: networkFailure(r.failure()?.errorText),
      }),
    );
    target.on('framenavigated', (frame) => {
      if (frame === target.mainFrame()) log('NAVIGATION');
    });
    target.on('domcontentloaded', () => log('DOM_READY'));
    target.on('load', () => {
      log('PAGE_LOADED');
      snap('page loaded');
    });
    target.on('close', () => log('PAGE_CLOSED'));
    target.on('error', () => log('PAGE_CRASH'));
    target.on('pageerror', () => log('PAGE_ERROR'));
    target.on('console', (m) => {
      if (m.type() === 'error') log('CONSOLE_ERROR');
      else if (m.type() === 'warn') log('CONSOLE_WARNING');
    });
    timer = setInterval(() => snap('interval'), 5000);
    timer.unref();
  };
  let finalTaken = false;
  async function finalFrame(trigger: DebugFrame['trigger']) {
    clearInterval(timer);
    if (finalTaken || !page || page.isClosed()) return;
    finalTaken = true;
    // A stalled renderer must not consume the rest of the bank test deadline.
    let deadline: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        (async () => {
          await pending;
          if (finished || page?.isClosed()) return;
          snap(trigger, true);
          await pending;
        })(),
        new Promise<void>((resolve) => {
          deadline = setTimeout(resolve, 3500);
        }),
      ]);
    } finally {
      clearTimeout(deadline);
    }
  }
  return {
    attach,
    log,
    progress(type: string) {
      const code = progressCodes.find((c) => c === type);
      if (code) log(code);
      if (type === 'LOGGING_IN') snap('login');
      if (
        type === 'LOGIN_SUCCESS' ||
        type === 'LOGIN_FAILED' ||
        type === 'CHANGE_PASSWORD'
      )
        snap('login result');
    },
    beforeCleanup(scraper: object) {
      // The SDK closes the page inside terminate(), before scrape() resolves.
      if (!('terminate' in scraper) || typeof scraper.terminate !== 'function')
        return;
      const terminate = scraper.terminate.bind(scraper);
      scraper.terminate = async (success: boolean) => {
        try {
          await finalFrame(success ? 'finished' : 'failure');
        } finally {
          await terminate(success);
        }
      };
    },
    async finish(success: boolean) {
      await finalFrame('before cleanup');
      log(success ? 'TEST_PASSED' : 'TEST_FAILED');
      finished = true;
      if (omitted) send({ omitted });
    },
  };
}
