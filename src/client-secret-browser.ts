const credentials = document.querySelector<HTMLElement>(
  '[data-client-credentials]',
);
if (credentials) {
  for (const field of credentials.querySelectorAll('input')) {
    const actions = document.createElement('div');
    actions.className = 'credential-actions';
    const button = document.createElement('button');
    button.type = 'button';
    const secret = field.id === 'client-secret';
    button.textContent = secret ? 'Copy client secret' : 'Copy client ID';
    button.setAttribute('aria-live', 'polite');
    actions.append(button);
    if (secret) {
      const reveal = document.createElement('button');
      reveal.type = 'button';
      reveal.className = 'reveal-secret';
      reveal.textContent = 'Show';
      reveal.setAttribute('aria-controls', field.id);
      reveal.addEventListener('click', () => {
        const hidden = field.type === 'password';
        field.type = hidden ? 'text' : 'password';
        reveal.textContent = hidden ? 'Hide' : 'Show';
      });
      actions.append(reveal);
    }
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(field.value);
        button.textContent = 'Copied';
      } catch {
        if (secret && field.type === 'password') {
          button.textContent = 'Use Show to copy manually';
          return;
        }
        field.select();
        button.textContent = 'Selected. Copy manually';
      }
    });
    field.closest('label')?.after(actions);
  }
  // Drop the secret from a page retained by browser back/forward navigation.
  window.addEventListener('pagehide', () => {
    credentials.replaceChildren(
      'Secret hidden. Return to Clients to manage this connection.',
    );
  });
}
