// Ansicht "Liste": alle Buchungen nach Tagen gruppiert, mit Bearbeiten und Löschen.

import * as store from '../store.js';
import { formatEuro, formatDayHeading, formatMonth, todayISO, parseAmount, centsToInput, esc } from '../format.js';
import { showToast } from '../ui.js';

let root;

export function render(el) {
  root = el;
  const transactions = store.getTransactions();
  const monthKey = todayISO().slice(0, 7);
  const monthTotal = transactions
    .filter((t) => t.type === 'expense' && t.date.startsWith(monthKey))
    .reduce((sum, t) => sum + t.amountCents, 0);
  const monthIncome = transactions
    .filter((t) => t.type === 'income' && t.date.startsWith(monthKey))
    .reduce((sum, t) => sum + t.amountCents, 0);

  if (!transactions.length) {
    el.innerHTML = `
      <h1>Buchungen</h1>
      <p class="empty">Noch keine Buchungen.<br>Tippe unten auf ＋, um die erste Ausgabe einzutragen.</p>`;
    return;
  }

  // Nach Datum gruppieren (die Liste ist schon neueste-zuerst sortiert)
  const days = new Map();
  for (const t of transactions) {
    if (!days.has(t.date)) days.set(t.date, []);
    days.get(t.date).push(t);
  }

  el.innerHTML = `
    <h1>Buchungen</h1>
    ${store.isBackupOverdue() ? `
      <div class="banner">
        Dein letztes Backup ist über 30 Tage her.
        <button class="btn-ghost" id="go-backup">Jetzt sichern →</button>
      </div>` : ''}
    <div class="month-total">
      <div class="muted">Ausgaben ${esc(formatMonth(monthKey))}</div>
      <div class="value">${formatEuro(monthTotal)}</div>
      ${monthIncome ? `<div class="muted small">Einnahmen: <span class="income">+${formatEuro(monthIncome)}</span></div>` : ''}
    </div>
    ${[...days].map(([date, list]) => `
      <div class="day-head">
        <span>${esc(formatDayHeading(date))}</span>
        <span>${formatEuro(list.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amountCents, 0))}</span>
      </div>
      <div class="card">${list.map(rowHTML).join('')}</div>
    `).join('')}
  `;

  el.querySelectorAll('[data-tx]').forEach((btn) =>
    btn.addEventListener('click', () => openEditor(btn.dataset.tx)));
  el.querySelector('#go-backup')?.addEventListener('click', () =>
    document.querySelector('.tabbar [data-view="settings"]').click());
}

function rowHTML(t) {
  const cat = store.getCategory(t.categoryId);
  const sub = store.getSubcategory(t.categoryId, t.subcategoryId);
  const details = [sub?.name, t.note].filter(Boolean).join(' · ');
  return `
    <button class="tx" data-tx="${t.id}">
      <span class="dot" style="background:${cat?.color ?? '#999'}"></span>
      <span class="info">
        <div class="cat">${esc(cat?.name ?? 'Ohne Kategorie')}</div>
        ${details ? `<div class="sub">${esc(details)}</div>` : ''}
      </span>
      <span class="amt ${t.type === 'income' ? 'income' : ''}">${t.type === 'income' ? '+' : ''}${formatEuro(t.amountCents)}</span>
    </button>`;
}

// ---------- Bearbeiten-Dialog ----------

function openEditor(id) {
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
    render(root);
    showToast('Gespeichert');
  });
  form.elements.amount.addEventListener('input', () => form.elements.amount.setCustomValidity(''));

  dialog.querySelector('[data-action="cancel"]').addEventListener('click', close);
  dialog.querySelector('[data-action="delete"]').addEventListener('click', () => {
    const backup = { ...tx };
    store.deleteTransaction(tx.id);
    close();
    render(root);
    showToast('Buchung gelöscht', {
      actionLabel: 'Rückgängig',
      onAction: () => {
        store.restoreTransaction(backup);
        if (!root.hidden) render(root);
      },
    });
  });
  dialog.addEventListener('cancel', () => setTimeout(() => dialog.remove()));

  dialog.showModal();
}
