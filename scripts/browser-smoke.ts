// The documented smoke command mounts this script at /app/browser-smoke.ts.
const captureModule = './dist/capture-bank-debug.js';
const { captureBankScreenshot } = await import(captureModule);
import puppeteer from 'puppeteer-core';
import { createScraper, CompanyTypes } from 'israeli-bank-scrapers-core';

const windowed = process.argv.includes('--windowed');
const browser = await puppeteer.launch({
  executablePath: windowed
    ? '/usr/local/bin/chromium-windowed'
    : '/usr/bin/chromium',
  headless: !windowed,
  pipe: true,
});
try {
  if (
    windowed &&
    browser.process()?.spawnargs.some((arg) => arg.startsWith('--headless'))
  )
    throw new Error('Unexpected headless flag');
  const page = await browser.newPage();
  await page.goto(
    'data:text/html,<title>Sandbox smoke test</title><input value=fake-password><textarea>fake-secret</textarea>',
  );
  const debug = await captureBankScreenshot(page);
  if (debug.status !== 'captured' || !debug.image)
    throw new Error('Private capture failed: ' + debug.status);
  if (
    !(await page.evaluate(() =>
      [...document.querySelectorAll('input,textarea')].every(
        (e) => getComputedStyle(e).opacity === '1',
      ),
    ))
  )
    throw new Error('Mask was not removed');
  await page.evaluate(() => {
    document.querySelector('input')!.value = 'different';
    document.querySelector('textarea')!.value = 'different';
  });
  const changed = await captureBankScreenshot(page);
  if (changed.image !== debug.image)
    throw new Error('Masked field values changed screenshot pixels');
  const traceModule = './dist/bank-trace.js';
  const { createBankTrace } = await import(traceModule);
  const messages: unknown[] = [];
  const trace = createBankTrace(
    () => ({ phase: 'login', elapsedMs: 5 }),
    (message: unknown) => messages.push(message),
  );
  const fake = createScraper({
    companyId: CompanyTypes.mizrahi,
    browser,
    skipCloseBrowser: true,
    startDate: new Date(),
    preparePage: trace.attach,
  });
  trace.beforeCleanup(fake);
  fake.onProgress((_company, event) => trace.progress(event.type));
  // Exercise actual SDK page creation and cleanup while substituting a local login.
  Object.assign(fake, {
    async login(this: { page: typeof page }) {
      await this.page.setOfflineMode(true);
      await this.page.goto(
        'data:text/html,<input value="fake-password"><h1>Sign in</h1>',
      );
      await this.page.evaluate(() => {
        console.error('fake-secret');
        document.querySelector('h1')!.textContent = 'Login failed';
      });
      return { success: false, errorType: 'GENERIC' };
    },
  });
  await fake.scrape({ username: 'fake-user', password: 'fake-password' });
  await trace.finish(false);
  const schemaModule = './dist/bank-debug.js';
  const { debugEventSchema, frameSchema } = await import(schemaModule);
  for (const message of messages as { event?: unknown; frame?: unknown }[]) {
    if (message.event) debugEventSchema.parse(message.event);
    if (message.frame) frameSchema.parse(message.frame);
  }
  const log = JSON.stringify(messages);
  if (
    !log.includes('CONSOLE_ERROR') ||
    !log.includes('PAGE_CLOSED') ||
    log.includes('fake-secret') ||
    log.includes('fake-password') ||
    (log.match(/"status":"captured"/g)?.length ?? 0) < 2 ||
    !log.includes('"trigger":"failure"')
  )
    throw new Error('SDK lifecycle trace failed');
  if ((await page.title()) !== 'Sandbox smoke test')
    throw new Error('Browser smoke test failed');
  // Use the real Max connector with all network requests fulfilled locally.
  const maxTrace: unknown[] = [];
  const apiTrace = createBankTrace(
    () => ({ phase: 'login', elapsedMs: 1 }),
    (m: unknown) => maxTrace.push(m),
    false,
  );
  let submissions = 0;
  const max = createScraper({
    companyId: CompanyTypes.max,
    browser,
    skipCloseBrowser: true,
    startDate: new Date(),
    preparePage: async (target) => {
      await apiTrace.attach(target);
      await target.setRequestInterception(true);
      target.on('request', (request) => {
        const path = new URL(request.url()).pathname;
        if (path === '/api/login/login') submissions++;
        const Result = path.endsWith('/clientcontext')
          ? { IsAuthenticated: false, Version: 'demo' }
          : { LoginStatus: 4, LoginCode: 11 };
        void request.respond({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ReturnCode: 0, Result }),
        });
      });
    },
  });
  apiTrace.beforeCleanup(max);
  const denied = await max.scrape({
    username: 'fake-user',
    password: 'fake-password',
  });
  await apiTrace.finish(false);
  if (
    denied.success ||
    denied.errorType !== 'INVALID_PASSWORD' ||
    submissions !== 1 ||
    maxTrace.some((m) => m && typeof m === 'object' && 'frame' in m)
  )
    throw new Error('Offline Max sign-in regression');
  // Local fixture only. Intercept every request before visiting the synthetic login.
  const verificationModule = './dist/max-verification.js';
  const { maxVerification } = await import(verificationModule);
  const fixture = await browser.newPage();
  await fixture.setRequestInterception(true);
  fixture.on(
    'request',
    (request) =>
      void request.respond({
        status: 200,
        contentType: 'text/html',
        body:
          request.url() === 'https://www.max.co.il/login'
            ? '<iframe style="border:none" src="https://www.google.com/recaptcha/api2/bframe"></iframe>'
            : '<body style="background:white" onclick="document.title=1">Local fixture</body>',
      }),
  );
  await fixture.goto('https://www.max.co.il/login');
  let promptId = '';
  const manual = maxVerification((prompt: { id: string } | null) => {
    promptId = prompt?.id ?? '';
  });
  try {
    manual.attach(fixture);
    for (let i = 0; i < 40 && !promptId; i++)
      await new Promise((resolve) => setTimeout(resolve, 100));
    if (!promptId) throw new Error('Local verification frame not shown');
    const child = fixture.frames().find((f) => f !== fixture.mainFrame())!;
    await manual.tap({ id: 'expired', x: 0.5, y: 0.5 });
    if (await child.title()) throw new Error('Stale click accepted');
    await manual.tap({ id: promptId, x: 0.5, y: 0.5 });
    if ((await child.title()) !== '1')
      throw new Error('Manual click did not reach local fixture');
    await fixture.evaluate(() => {
      document.querySelector('iframe')!.style.visibility = 'hidden';
    });
    await new Promise((resolve) => setTimeout(resolve, 1500));
    if (promptId) throw new Error('Hidden verification frame exposed');
  } finally {
    manual.close();
    await fixture.close();
  }
  for (const companyId of Object.values(CompanyTypes)) {
    const scraper = createScraper({
      companyId,
      browser,
      skipCloseBrowser: true,
      startDate: new Date(),
    });
    if (typeof scraper.scrape !== 'function')
      throw new Error('Scraper import failed');
  }
  console.log(
    'Chromium sandbox launch and all provider scraper constructors passed. No bank contacted.',
  );
} finally {
  await browser.close();
}
