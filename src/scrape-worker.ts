import { maxVerification, type Tap } from './max-verification.js';
import puppeteer from 'puppeteer-core';
import { createScraper, CompanyTypes } from 'israeli-bank-scrapers-core';
import {
  maxLoginFailure,
  scrapeFailureCode,
  type ScrapePhase,
} from './scrape-diagnostics.js';
import { createBankTrace, errorCategory } from './bank-trace.js';
import type { ScrapeJob, ScrapeResult } from './scrape.js';

process.once(
  'message',
  async ({
    profile,
    startDate,
    executablePath,
    userDataDir,
    interactive,
    windowed,
    debug,
  }: ScrapeJob) => {
    let browser;
    let phase: ScrapePhase = 'browser';
    const started = Date.now();
    const standardMax = profile.company === 'max' && !interactive;
    const trace = debug
      ? createBankTrace(
          () => ({ phase, elapsedMs: Math.min(Date.now() - started, 120_000) }),
          (trace) => process.send?.({ trace }),
          // The API page can display sensitive JSON instead of a bank form.
          !standardMax,
        )
      : undefined;
    let promptSeen = false;
    const verification =
      interactive && profile.company === 'max'
        ? maxVerification((prompt) => {
            if (prompt && !promptSeen) {
              trace?.log('MAX_VERIFICATION_SHOWN');
              promptSeen = true;
            }
            process.send?.({ prompt });
          })
        : undefined;
    if (verification)
      process.on('message', (message: { tap?: Tap }) => {
        if (message.tap) void verification.tap(message.tap);
      });
    trace?.log('WORKER_STARTED');
    let result: ScrapeResult = { success: false, error: 'SCRAPE_FAILED' };
    try {
      const headed = profile.company === 'max' && windowed === true;
      trace?.log(headed ? 'WINDOWED_BROWSER' : 'HEADLESS_BROWSER');
      browser = await puppeteer.launch({
        executablePath: headed
          ? '/usr/local/bin/chromium-windowed'
          : executablePath,
        userDataDir,
        headless: !headed,
        pipe: true,
        timeout: 20_000,
        args: ['--disable-dev-shm-usage'],
        // Chrome must keep its sandbox. A host that cannot run it fails closed.
      });
      process.send?.({ browserPid: browser.process()?.pid });
      phase = 'setup';
      trace?.log('BROWSER_READY');
      if (profile.company === 'max')
        trace?.log(standardMax ? 'MAX_STANDARD_LOGIN' : 'MAX_MANUAL_LOGIN');
      // Only a user-selected interactive test needs the older website flow.
      const factory = verification
        ? (await import('max-browser-connector')).createScraper
        : createScraper;
      const scraper = factory({
        companyId: CompanyTypes[profile.company],
        startDate: new Date(`${startDate}T00:00:00`),
        browser,
        skipCloseBrowser: true,
        combineInstallments: false,
        additionalTransactionInformation: false,
        includeRawTransaction: false,
        defaultTimeout: 20_000,
        verbose: false,
        preparePage: async (page) => {
          await trace?.attach(page);
          verification?.attach(page);
        },
      });
      verification?.extendWait(scraper);
      trace?.beforeCleanup(scraper);
      phase = 'login';
      scraper.onProgress((_company, event) => {
        if (event.type === 'LOGIN_SUCCESS') {
          verification?.close();
          phase = 'fetch';
        }
        trace?.progress(event.type);
      });
      const scraped = await scraper.scrape(
        profile.credentials as import('israeli-bank-scrapers-core').ScraperCredentials,
      );
      if (!scraped.success) trace?.log(errorCategory(scraped.errorMessage));
      result = scraped.success
        ? { success: true, accounts: scraped.accounts ?? [] }
        : {
            success: false,
            error:
              profile.company === 'max' && phase === 'login'
                ? maxLoginFailure(scraped.errorMessage, scraped.errorType)
                : scrapeFailureCode(phase, scraped.errorType),
          };
    } catch (error) {
      trace?.log(
        errorCategory(error instanceof Error ? error.message : undefined),
      );
      result = {
        success: false,
        error: scrapeFailureCode(phase, undefined, error),
      };
      // Upstream exceptions can contain account data or credentials.
    } finally {
      verification?.close();
      if (
        verification?.seen &&
        !result.success &&
        ['BANK_LOGIN_FAILED', 'BANK_LOGIN_TIMEOUT'].includes(result.error)
      )
        result.error = 'MAX_VERIFICATION_INCOMPLETE';
      await trace?.finish(result.success);
      await browser?.close().catch(() => undefined);
      process.send?.({ result }, () => process.exit(0));
    }
  },
);
