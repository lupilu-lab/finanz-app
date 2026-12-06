// Dialog "Buchung bearbeiten" – wird von der Liste und der Auswertung benutzt.

import * as store from './store.js';
import { parseAmount, centsToInput, esc } from './format.js';
import { showToast } from './ui.js';

/**
 * Öffnet den Bearbeiten-Dialog für eine Buchung.
 * onChange wird nach Speichern, Löschen und Rückgängig aufgerufen, damit die Ansicht sich neu zeichnet.
 */
export function openEditor(id, onChange = () => {}) {
  const tx = store.getTransaction(id);
  if (!tx) return;

  const dialog = document.createElement('dialog');
  dialog.innerHTML = `
    <form method="dialog">
      <h1 tabindex="-1" autofocus>Buchung bearbeiten</h1>
      <label class="field"><span>Betrag (€)</span>
        <input name="amount" type="text" inputmode="decimal" value="${centsToInput(tx.amountCents)}" required>
      </label>
      <label class="field"><span>Datum</span>
        <input name="date" type="date" value="${tx.date}" required>
      </label>
      <label class="field"><span>Kategorie</span>
        <select name="category"></select>
      </label>
      <label class="field"><span>Unterkategorie</span>
        <select name="subcategory"></select>
      </label>
      <label class="field"><span>Notiz</span>
        <input name="note" type="text" value="${esc(tx.note)}">
      </label>
      <div class="dialog-actions">
        <button type="button" class="btn-danger" data-action="delete">Löschen</button>
        <button type="button" data-action="cancel">Abbrechen</button>
        <button type="submit" class="btn-primary">Speichern</button>
      </div>
    </form>`;
  document.body.append(dialog);

  const form = dialog.querySelector('form');
  const catSelect = form.elements.category;
  const subSelect = form.elements.subcategory;

  // Aktive Kategorien + die aktuell verwendete (auch wenn sie archiviert ist)
  const cats = store.getCategories({ kind: tx.type === 'income' ? 'income' : 'expense', includeArchived: true })
    .filter((c) => !c.archived || c.id === tx.categoryId);
  catSelect.innerHTML = cats.map((c) =>
    `<option value="${c.id}" ${c.id === tx.categoryId ? 'selected' : ''}>${esc(c.name)}</option>`).join('');

  function fillSubs(selectedId) {
    const cat = store.getCategory(catSelect.value);
    const subs = (cat?.subcategories ?? []).filter((s) => !s.archived || s.id === selectedId);
    subSelect.innerHTML = '<option value="">– ohne –</option>' + subs.map((s) =>
      `<option value="${s.id}" ${s.id === selectedId ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
  }
  fillSubs(tx.subcategoryId);
  catSelect.addEventListener('change', () => fillSubs(null));

  const close = () => { dialog.close(); dialog.remove(); };

  form.addEventListener('submit', (e) => {
    const amountCents = parseAmount(form.elements.amount.value);
    if (amountCents === null) {
      e.preventDefault();
      form.elements.amount.setCustomValidity('Bitte einen gültigen Betrag eingeben, z. B. 12,50');
      form.elements.amount.reportValidity();
      return;
    }
    store.updateTransaction(tx.id, {
      amountCents,
      date: form.elements.date.value || tx.date,
      categoryId: catSelect.value,
      subcategoryId: subSelect.value || null,
      note: form.elements.note.value,
    });
    close();
    onChange();
    showToast('Gespeichert');
  });
  form.elements.amount.addEventListener('input', () => form.elements.amount.setCustomValidity(''));

  dialog.querySelector('[data-action="cancel"]').addEventListener('click', close);
  dialog.querySelector('[data-action="delete"]').addEventListener('click', () => {
    const backup = { ...tx };
    store.deleteTransaction(tx.id);
    close();
    onChange();
    showToast('Buchung gelöscht', {
      actionLabel: 'Rückgängig',
      onAction: () => {
        store.restoreTransaction(backup);
        onChange();
      },
    });
  });
  dialog.addEventListener('cancel', () => setTimeout(() => dialog.remove()));

  dialog.showModal();
}
