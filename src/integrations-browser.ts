const catalog = document.querySelector<HTMLElement>('[data-provider-catalog]');
if (catalog) {
  const search = document.querySelector<HTMLInputElement>(
    '[data-provider-search]',
  )!;
  const category = document.querySelector<HTMLSelectElement>(
    '[data-provider-category]',
  )!;
  const cards = [
    ...catalog.querySelectorAll<HTMLElement>('[data-provider-name]'),
  ];
  const count = document.querySelector<HTMLElement>('[data-provider-count]')!;
  const empty = document.querySelector<HTMLElement>('[data-provider-empty]')!;
  function filter() {
    const query = search.value.trim().toLocaleLowerCase();
    let visible = 0;
    for (const card of cards) {
      card.hidden = !(
        card.dataset.providerName!.toLocaleLowerCase().includes(query) &&
        (category.value === 'all' ||
          card.dataset.providerCategory === category.value)
      );
      if (!card.hidden) visible++;
    }
    count.textContent = `${visible} ${visible === 1 ? 'provider' : 'providers'} available`;
    empty.hidden = visible > 0;
  }
  search.addEventListener('input', filter);
  category.addEventListener('change', filter);
  document
    .querySelector('[data-provider-reset]')!
    .addEventListener('click', () => {
      search.value = '';
      category.value = 'all';
      filter();
      search.focus();
    });
}
for (const card of document.querySelectorAll('.saved-integration')) {
  const dialog = card.querySelector<HTMLDialogElement>('.remove-integration')!;
  const cancel = dialog.querySelector<HTMLButtonElement>(
    '[data-cancel-remove]',
  )!;
  card
    .querySelector('[data-remove-integration]')!
    .addEventListener('click', () => {
      dialog.showModal();
      cancel.focus();
    });
  cancel.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => dialog.querySelector('form')!.reset());
}
export {};
