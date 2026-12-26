// Served as an external script; no credentials or configuration are embedded in it.
const libraryPath = '/monitor/webauthn.js';
await import(libraryPath);
declare const SimpleWebAuthnBrowser: typeof import('@simplewebauthn/browser');
document.addEventListener('submit', async (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement) || !form.dataset.passkey) return;
  event.preventDefault();
  const status = form.querySelector<HTMLElement>('[role=status]');
  const buttons = [...form.querySelectorAll<HTMLButtonElement>('button')];
  const use1Password =
    event instanceof SubmitEvent &&
    event.submitter instanceof HTMLElement &&
    event.submitter.dataset.provider === '1password';
  const fields = Object.fromEntries(new FormData(form).entries());
  const send = async (action: string, data: Record<string, unknown>) => {
    const r = await fetch('/monitor/passkeys/' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ ...data, csrf: fields.csrf }),
    });
    const result = await r.json();
    if (!r.ok)
      throw new Error(
        'Passkey action failed. Start again or use your recovery key.',
      );
    return result;
  };
  for (const button of buttons) button.disabled = true;
  try {
    if (!window.PublicKeyCredential)
      throw new Error('Passkeys require a supported browser and HTTPS.');
    if (status)
      status.textContent = use1Password
        ? 'Choose 1Password in the passkey prompt, then save to your vault…'
        : 'Follow your device’s passkey prompt…';
    const mode = form.dataset.passkey;
    let result;
    if (mode === 'remove') result = await send('remove', fields);
    else {
      const options = await send(
        mode === 'register' ? 'register-options' : 'authenticate-options',
        fields,
      );
      // Clear the recovery key immediately; it is never persisted in browser storage.
      const recovery = form.elements.namedItem('ownerKey');
      if (recovery instanceof HTMLInputElement) recovery.value = '';
      const response =
        mode === 'register'
          ? await SimpleWebAuthnBrowser.startRegistration({
              optionsJSON: options,
            })
          : await SimpleWebAuthnBrowser.startAuthentication({
              optionsJSON: options,
            });
      result = await send(
        mode === 'register' ? 'register-verify' : 'authenticate-verify',
        { response },
      );
    }
    if (result.redirect)
      location.assign(
        mode === 'authenticate'
          ? '/monitor'
          : '/monitor/settings?section=security',
      );
  } catch {
    if (status)
      status.textContent = use1Password
        ? 'Passkey creation did not complete. Unlock 1Password, enable its passkey prompts, and try again. You can also use Create a passkey to choose another device.'
        : 'Passkey action did not complete. Try again, or use your recovery key.';
  } finally {
    for (const button of buttons) button.disabled = false;
  }
});
