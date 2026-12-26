import type { Frame, Page } from 'puppeteer-core';
import { setTimeout as delay } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';

export type Prompt = { id: string; image: string };
export type Tap = { id: string; x: number; y: number };
export type Verification = { prompt?: Prompt; tap?: (tap: Tap) => void };

export function supportedWidget(url: string) {
  try {
    const { origin, pathname } = new URL(url);
    return (
      (['https://www.google.com', 'https://www.recaptcha.net'].includes(
        origin,
      ) &&
        /^\/recaptcha\/(api2|enterprise)\/(anchor|bframe)$/.test(pathname)) ||
      (origin === 'https://challenges.cloudflare.com' &&
        pathname.startsWith('/cdn-cgi/challenge-platform/')) ||
      (origin === 'https://newassets.hcaptcha.com' &&
        pathname.endsWith('/hcaptcha.html'))
    );
  } catch {
    return false;
  }
}

// Only the visible verification frame can receive a click. No arbitrary page controls.
async function bounds(page: Page, frame: Frame) {
  if (
    !/^https:\/\/www\.max\.co\.il\/login(?:[/?#]|$)/.test(page.url()) ||
    frame.parentFrame() !== page.mainFrame() ||
    !supportedWidget(frame.url())
  )
    return;
  const handle = await frame.frameElement();
  if (!handle) return;
  try {
    return await handle.evaluate((el) => {
      const r = el.getBoundingClientRect();
      if (
        r.width < 120 ||
        r.height < 55 ||
        r.width > 620 ||
        r.height > 850 ||
        r.x < 0 ||
        r.y < 0 ||
        r.right > innerWidth ||
        r.bottom > innerHeight
      )
        return;
      for (let node: Element | null = el; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (
          style.visibility !== 'visible' ||
          style.opacity !== '1' ||
          style.filter !== 'none'
        )
          return;
      }
      for (const x of [0.05, 0.5, 0.95])
        for (const y of [0.05, 0.5, 0.95])
          if (
            document.elementFromPoint(r.x + r.width * x, r.y + r.height * y) !==
            el
          )
            return;
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
  } finally {
    await handle.dispose();
  }
}

export function maxVerification(send: (prompt: Prompt | null) => void) {
  let active:
    | {
        frame: Frame;
        id: string;
        image: string;
        clip: NonNullable<Awaited<ReturnType<typeof bounds>>>;
      }
    | undefined;
  let closed = false,
    busy = false,
    seen = false;
  const clear = () => {
    if (active) send(null);
    active = undefined;
  };
  let page: Page;
  async function refresh() {
    if (closed || busy || !page || page.isClosed()) return;
    busy = true;
    try {
      for (const frame of page.frames().reverse()) {
        const clip = await bounds(page, frame);
        if (!clip) continue;
        const bytes = await page.screenshot({
          clip,
          type: 'webp',
          quality: 85,
          captureBeyondViewport: false,
        });
        if (
          closed ||
          bytes.length > 300000 ||
          JSON.stringify(await bounds(page, frame)) !== JSON.stringify(clip)
        )
          continue;
        const image = Buffer.from(bytes).toString('base64');
        if (
          active?.frame === frame &&
          active.image === image &&
          JSON.stringify(active.clip) === JSON.stringify(clip)
        )
          return;
        const id = randomUUID();
        active = { frame, id, clip, image };
        seen = true;
        send({ id, image });
        return;
      }
      clear();
    } catch {
      clear();
    } finally {
      busy = false;
    }
  }
  async function tap(input: Tap) {
    const current = active;
    if (
      !current ||
      closed ||
      current.id !== input.id ||
      !(input.x > 0 && input.x < 1 && input.y > 0 && input.y < 1)
    )
      return;
    clear();
    try {
      const clip = await bounds(page, current.frame);
      if (
        !clip ||
        closed ||
        JSON.stringify(clip) !== JSON.stringify(current.clip)
      )
        return;
      const x = clip.x + clip.width * input.x,
        y = clip.y + clip.height * input.y;
      const element = await current.frame.frameElement();
      if (!element) return;
      try {
        if (
          (await element.evaluate(
            (el, x, y) => document.elementFromPoint(x, y) === el,
            x,
            y,
          )) &&
          !closed
        )
          await page.mouse.click(x, y);
      } finally {
        await element.dispose();
      }
    } catch {
      /* A navigation invalidates the prompt. */
    }
  }
  let timer: ReturnType<typeof setInterval> | undefined;
  return {
    attach(target: Page) {
      page = target;
      timer = setInterval(refresh, 1200);
      timer.unref();
    },
    tap,
    get seen() {
      return seen;
    },
    close() {
      closed = true;
      clearInterval(timer);
      clear();
    },
    extendWait(scraper: object) {
      if (
        !('getLoginOptions' in scraper) ||
        typeof scraper.getLoginOptions !== 'function'
      )
        return;
      const original = scraper.getLoginOptions.bind(scraper);
      scraper.getLoginOptions = (...args: unknown[]) => {
        const options = original(...args);
        for (const key of ['checkReadiness', 'postAction']) {
          const wait = options[key];
          if (!wait) continue;
          options[key] = async () => {
            try {
              await wait();
            } catch (error) {
              if (!seen) throw error;
              // Repeat only the SDK's read-only readiness check. Never submit credentials again.
              if (key === 'checkReadiness') return wait();
              for (let i = 0; i < 55 && !closed; i++) {
                if (
                  page
                    .url()
                    .startsWith('https://www.max.co.il/homepage/personal') ||
                  (await page.$(
                    '#popupWrongDetails, #popupCardHoldersLoginError',
                  ))
                )
                  return;
                await delay(1000);
              }
              throw error;
            }
          };
        }
        return options;
      };
    },
  };
}
