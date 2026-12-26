const dialog = document.querySelector<HTMLDialogElement>('#add-bank-dialog');
if (dialog) {
  const form = dialog.querySelector<HTMLFormElement>('form')!;
  const provider = form.querySelector<HTMLSelectElement>(
    '[data-bank-provider]',
  )!;
  const fields = form.querySelector<HTMLFieldSetElement>('[data-bank-fields]')!;
  const name = form.querySelector<HTMLInputElement>('[data-bank-name]')!;
  const save = form.querySelector<HTMLButtonElement>('[type=submit]')!;
  let opener: HTMLButtonElement | undefined;
  document
    .querySelectorAll<HTMLButtonElement>('[data-add-bank-open]')
    .forEach((button) => {
      button.addEventListener('click', () => {
        opener = button;
        dialog.showModal();
        const company = button.dataset.addBankProvider;
        if (
          company &&
          [...provider.options].some((option) => option.value === company)
        ) {
          provider.value = company;
          provider.dispatchEvent(new Event('change'));
        }
      });
    });
  dialog
    .querySelectorAll('[data-add-bank-close]')
    .forEach((button) =>
      button.addEventListener('click', () => dialog.close()),
    );
  provider.addEventListener('change', () => {
    const option = provider.selectedOptions[0]!;
    const label = option.textContent!;
    const required = option.dataset.fields!.split(' ');
    const loginFields = form.querySelector<HTMLElement>(
      '[data-bank-login-fields]',
    )!;
    for (const field of required)
      loginFields.append(
        form.querySelector<HTMLElement>(
          '[data-credential-field="' + field + '"]',
        )!,
      );
    form
      .querySelectorAll<HTMLElement>('[data-credential-field]')
      .forEach((wrapper) => {
        const input = wrapper.querySelector('input')!;
        const active = required.includes(input.name);
        wrapper.hidden = !active;
        input.disabled = !active;
        input.required = active;
        input.value = '';
      });
    form.querySelector<HTMLElement>('[data-one-zero-help]')!.hidden =
      provider.value !== 'oneZero';
    const words = ['Cedar', 'Olive', 'Maple', 'Willow', 'Oak', 'Pine'];
    const random = crypto.getRandomValues(new Uint32Array(2));
    name.value =
      label +
      ' ' +
      words[random[0]! % words.length] +
      ' ' +
      (1000 + (random[1]! % 9000));
    fields.disabled = false;
    fields.hidden = false;
    name.focus();
    name.select();
  });
  dialog.addEventListener('close', () => {
    form.reset();
    fields.disabled = true;
    fields.hidden = true;
    form
      .querySelectorAll<HTMLElement>('[data-credential-field]')
      .forEach((wrapper) => {
        wrapper.hidden = true;
        const input = wrapper.querySelector('input')!;
        input.disabled = true;
        input.required = false;
      });
    save.disabled = false;
    save.textContent = 'Save bank';
    opener?.focus();
  });
  form.addEventListener('submit', () => {
    save.disabled = true;
    save.textContent = 'Saving…';
  });
}
export {};
