// Ansicht "Auswertung": Ausgaben eines Monats nach Kategorien, aufklappbar in Unterkategorien.

import * as store from '../store.js';
import { monthSummary, shiftMonth, formatShare } from '../stats.js';
import { formatEuro, formatMonth, todayISO, esc } from '../format.js';

let root;
let monthKey = todayISO().slice(0, 7);
const expanded = new Set(); // aufgeklappte Kategorien

export function render(el) {
  root = el;
  const currentMonth = todayISO().slice(0, 7);
  if (monthKey > currentMonth) monthKey = currentMonth;

  const summary = monthSummary(store.getTransactions(), monthKey, store.getCategory);
  const { totalCents, count, categories } = summary;
  const maxCents = categories[0]?.totalCents ?? 0;

  el.innerHTML = `
    <div class="month-nav">
      <button id="prev" aria-label="Vorheriger Monat">‹</button>
      <h1>${esc(formatMonth(monthKey))}</h1>
      <button id="next" aria-label="Nächster Monat" ${monthKey >= currentMonth ? 'disabled' : ''}>›</button>
    </div>

    <div class="month-total">
      <div class="muted">Ausgaben</div>
      <div class="value">${formatEuro(totalCents)}</div>
      <div class="muted small">${count} ${count === 1 ? 'Buchung' : 'Buchungen'}</div>
    </div>

    ${count === 0 ? '<p class="empty">Keine Ausgaben in diesem Monat.</p>' : `
      <div class="seg" role="img" aria-label="Aufteilung: ${esc(categories.map((c) => `${c.name} ${formatShare(c.totalCents, totalCents)}`).join(', '))}">
        ${categories.map((c) => `
          <span data-seg="${c.id}" style="flex-grow:${c.totalCents};background:${c.color}"
                title="${esc(c.name)}: ${formatEuro(c.totalCents)}"></span>`).join('')}
      </div>

      <div class="card report">
        ${categories.map((c) => categoryRow(c, totalCents, maxCents)).join('')}
      </div>
      <p class="muted small" style="text-align:center">Tippe auf eine Kategorie für die Unterkategorien.</p>
    `}
  `;

  el.querySelector('#prev').addEventListener('click', () => { monthKey = shiftMonth(monthKey, -1); render(root); });
  el.querySelector('#next').addEventListener('click', () => { monthKey = shiftMonth(monthKey, 1); render(root); });
  el.querySelectorAll('[data-toggle]').forEach((btn) =>
    btn.addEventListener('click', () => toggle(btn.dataset.toggle)));
  el.querySelectorAll('[data-seg]').forEach((seg) =>
    seg.addEventListener('click', () => {
      expanded.add(seg.dataset.seg);
      render(root);
      root.querySelector(`[data-toggle="${seg.dataset.seg}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }));
}

function toggle(id) {
  if (expanded.has(id)) expanded.delete(id);
  else expanded.add(id);
  render(root);
}

function categoryRow(c, totalCents, maxCents) {
  const open = expanded.has(c.id);
  const subMax = c.subs[0]?.totalCents ?? 0;
  return `
    <div class="rep-group ${open ? 'open' : ''}">
      <button class="rep-row" data-toggle="${c.id}" aria-expanded="${open}">
        <span class="rep-line">
          <span class="dot" style="background:${c.color}"></span>
          <span class="name">${esc(c.name)}</span>
          <span class="amt">${formatEuro(c.totalCents)}</span>
          <span class="pct">${formatShare(c.totalCents, totalCents)}</span>
          <span class="chev" aria-hidden="true">›</span>
        </span>
        <span class="bar"><span style="width:${barWidth(c.totalCents, maxCents)}%"></span></span>
      </button>
      ${open ? `
        <div class="rep-subs">
          ${c.subs.map((s) => `
            <div class="rep-sub">
              <span class="rep-line">
                <span class="name">${esc(s.name)}</span>
                <span class="amt">${formatEuro(s.totalCents)}</span>
                <span class="pct">${formatShare(s.totalCents, c.totalCents)}</span>
              </span>
              <span class="bar"><span style="width:${barWidth(s.totalCents, subMax)}%"></span></span>
            </div>`).join('')}
        </div>` : ''}
    </div>`;
}

/** Balkenlänge relativ zum größten Wert. Mindestens 1 %, damit kleine Beträge sichtbar bleiben. */
function barWidth(cents, max) {
  if (!max) return 0;
  return Math.max(1, (cents / max) * 100);
}
