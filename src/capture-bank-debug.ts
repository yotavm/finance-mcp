import type { Page } from 'puppeteer-core';
import type { DebugFrame } from './bank-debug.js';

type Capture = Pick<DebugFrame, 'status' | 'image'>;

// Keep login controls interactive. The temporary stylesheet applies to new fields too.
// Discard the image if navigation replaces the document or masking cannot be verified.
export async function captureBankScreenshot(page: Page): Promise<Capture> {
  if (page.isClosed() || page.url() === 'about:blank')
    return { status: 'unavailable' };
  const frame = page.mainFrame();
  // Puppeteer exposes the isolated realm at runtime but omits it from its public types.
  if (!('isolatedRealm' in frame) || typeof frame.isolatedRealm !== 'function')
    return { status: 'redaction_failed' };
  const realm = frame.isolatedRealm() as Pick<Page, 'evaluateHandle'>;
  let mask;
  try {
    mask = await realm.evaluateHandle(() => {
      const selector =
        'input,textarea,select,[contenteditable],iframe,frame,object,embed';
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(
        selector +
          '{opacity:0!important;transition:none!important;animation:none!important}',
      );
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      return {
        check: () =>
          document.adoptedStyleSheets.includes(sheet) &&
          [...document.querySelectorAll(selector)].every(
            (el) => getComputedStyle(el).opacity === '0',
          ),
        remove: () => {
          document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
            (s) => s !== sheet,
          );
        },
      };
    });
    if (!(await mask.evaluate((m) => m.check())))
      return { status: 'redaction_failed' };
    const bytes = await page.screenshot({
      type: 'webp',
      quality: 48,
      fullPage: false,
    });
    if (!(await mask.evaluate((m) => m.check())))
      return { status: 'redaction_failed' };
    if (bytes.length > 135_000) return { status: 'too_large' };
    return { status: 'captured', image: Buffer.from(bytes).toString('base64') };
  } catch {
    return { status: mask ? 'page_changed' : 'unavailable' };
  } finally {
    if (mask) {
      await mask.evaluate((m) => m.remove()).catch(() => undefined);
      await mask.dispose().catch(() => undefined);
    }
  }
}
