// Ansicht "Liste": alle Buchungen nach Tagen gruppiert, mit Bearbeiten und Löschen.

import * as store from '../store.js';
import { formatEuro, formatDayHeading, formatMonth, todayISO, esc } from '../format.js';
import { openEditor } from '../editor.js';
import { openEntryDialog } from './entry.js';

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
      ${headerHTML()}
      <p class="empty">Noch keine Buchungen.<br>
        Importiere einen Kontoauszug unter ⚙ Einstellungen<br>oder füge oben eine Buchung manuell hinzu.</p>`;
    bindHeader(el);
    return;
  }

  // Nach Datum gruppieren (die Liste ist schon neueste-zuerst sortiert)
  const days = new Map();
  for (const t of transactions) {
    if (!days.has(t.date)) days.set(t.date, []);
    days.get(t.date).push(t);
  }

  el.innerHTML = `
    ${headerHTML()}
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
    btn.addEventListener('click', () => openEditor(btn.dataset.tx, () => { if (!root.hidden) render(root); })));
  bindHeader(el);
  el.querySelector('#go-backup')?.addEventListener('click', () =>
    document.querySelector('.tabbar [data-view="settings"]').click());
}

function headerHTML() {
  return `
    <div class="list-head">
      <h1>Buchungen</h1>
      <button class="btn-primary" id="add-manual">＋ Manuell hinzufügen</button>
    </div>`;
}

function bindHeader(el) {
  el.querySelector('#add-manual').addEventListener('click', () =>
    openEntryDialog(() => { if (!root.hidden) render(root); }));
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
