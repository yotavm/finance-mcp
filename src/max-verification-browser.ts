import type { Prompt } from './max-verification.js';

export function startVerification(
  dialog: HTMLDialogElement,
  fields: URLSearchParams,
) {
  const run = crypto.randomUUID();
  fields.set('run', run);
  const csrf = fields.get('csrf');
  const panel = dialog.querySelector<HTMLElement>('[data-max-verification]')!;
  const canvas = panel.querySelector('canvas')!;
  const cancel = panel.querySelector<HTMLButtonElement>('[data-max-cancel]')!;
  const status = panel.querySelector<HTMLElement>('[data-max-status]')!;
  const context = canvas.getContext('2d')!;
  let timer: number | undefined,
    current: string | undefined,
    closed = false,
    seen = false;
  const controller = new AbortController();
  const request = (action: object) =>
    fetch('/monitor/integrations/verification', {
      method: 'POST',
      credentials: 'same-origin',
      redirect: 'error',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ csrf, run, action }),
    });
  function clear() {
    canvas.hidden = true;
    canvas.width = 0;
    current = undefined;
  }
  async function poll() {
    if (closed) return;
    try {
      const response = await request({ kind: 'poll' });
      if (!response.ok) throw new Error();
      const { prompt } = (await response.json()) as { prompt: Prompt | null };
      if (closed) return;
      if (!prompt) {
        clear();
        status.textContent = seen
          ? 'Waiting for Max to confirm…'
          : 'Waiting for a Max verification prompt…';
      } else if (current !== prompt.id) {
        const bytes = Uint8Array.from(atob(prompt.image), (c) =>
          c.charCodeAt(0),
        );
        const bitmap = await createImageBitmap(
          new Blob([bytes], { type: 'image/webp' }),
        );
        if (!closed) {
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          context.drawImage(bitmap, 0, 0);
          canvas.hidden = false;
          current = prompt.id;
          seen = true;
          status.textContent =
            'Complete the Max verification below. Click or tap directly on the prompt.';
        }
        bitmap.close();
      }
    } catch {
      clear();
      if (!closed)
        status.textContent = 'Verification view unavailable. Checking again…';
    } finally {
      if (!closed) timer = window.setTimeout(poll, 1200);
    }
  }
  panel.hidden = false;
  cancel.disabled = false;
  status.textContent = 'Waiting for a Max verification prompt…';
  canvas.onclick = async (e) => {
    if (!current || closed) return;
    const box = canvas.getBoundingClientRect();
    const action = {
      kind: 'tap',
      id: current,
      x: (e.clientX - box.left) / box.width,
      y: (e.clientY - box.top) / box.height,
    };
    clear();
    status.textContent = 'Updating verification…';
    try {
      const response = await request(action);
      if (!response.ok) throw new Error();
    } catch {
      if (!closed)
        status.textContent = 'The prompt changed. Wait for the updated view.';
    }
  };
  cancel.onclick = async () => {
    cancel.disabled = true;
    try {
      const response = await request({ kind: 'cancel' });
      if (!response.ok) throw new Error();
      clear();
      status.textContent = 'Cancelling…';
    } catch {
      if (!closed) {
        cancel.disabled = false;
        status.textContent = 'Could not cancel. Try again.';
      }
    }
  };
  timer = window.setTimeout(poll, 900);
  return () => {
    closed = true;
    controller.abort();
    clearTimeout(timer);
    clear();
    panel.hidden = true;
    cancel.onclick = null;
    canvas.onclick = null;
  };
}
