// Ansicht "Auswertung": Ausgaben eines Monats nach Kategorien, aufklappbar in Unterkategorien.

import * as store from '../store.js';
import { monthSummary, shiftMonth, formatShare, budgetStatus } from '../stats.js';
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
  const pending = store.getInbox().filter((i) => i.type === 'expense' && i.date.startsWith(monthKey)).length;

  // Budgets: alle aktiven Kategorien mit Budget, in der eingestellten Reihenfolge
  const budgets = store.getCategories()
    .filter((c) => store.getBudget(c.id))
    .map((c) => ({ c, st: budgetStatus(store.getSpent(c.id, monthKey), store.getBudget(c.id)) }));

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

    ${pending ? `
      <div class="banner">
        ${pending} importierte ${pending === 1 ? 'Ausgabe wartet' : 'Ausgaben warten'} aus diesem Monat noch auf Prüfung
        und ${pending === 1 ? 'fehlt' : 'fehlen'} in dieser Auswertung.
        <button class="btn-ghost" id="go-review">Jetzt prüfen →</button>
      </div>` : ''}

    ${budgets.length ? budgetSection(budgets) : ''}

    ${count === 0 ? '<p class="empty">Keine Ausgaben in diesem Monat.</p>' : `
      <h2>Nach Kategorie</h2>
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
  el.querySelector('#go-review')?.addEventListener('click', () =>
    document.querySelector('.tabbar [data-view="review"]').click());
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

// ---------- Budgets ----------

function budgetSection(budgets) {
  const spent = budgets.reduce((s, b) => s + b.st.spentCents, 0);
  const total = budgets.reduce((s, b) => s + b.st.budgetCents, 0);
  return `
    <div class="sub-head">
      <h2>Budgets</h2>
      <span class="muted small">${formatEuro(spent)} von ${formatEuro(total)}</span>
    </div>
    <div class="card report">
      ${budgets.map(({ c, st }) => `
        <div class="meter-row">
          <span class="rep-line">
            <span class="dot" style="background:${c.color}"></span>
            <span class="name">${esc(c.name)}</span>
            <span class="amt">${formatEuro(st.spentCents)}</span>
            <span class="of">von ${formatEuro(st.budgetCents)}</span>
          </span>
          <span class="meter ${st.level}" role="meter" aria-valuemin="0" aria-valuemax="${st.budgetCents}"
                aria-valuenow="${st.spentCents}" aria-label="${esc(c.name)}: ${Math.round(st.ratio * 100)} % des Budgets">
            <span style="width:${Math.min(100, st.ratio * 100)}%"></span>
          </span>
          <span class="meter-note ${st.level}">${budgetNote(st)}</span>
        </div>`).join('')}
    </div>`;
}

/** Text unter dem Balken. Der Zustand steht immer auch als Symbol und Wort da, nie nur als Farbe. */
function budgetNote(st) {
  const pct = `${Math.round(st.ratio * 100)} %`;
  if (st.level === 'over') return `<b>⚠ ${formatEuro(-st.remainingCents)} überschritten</b> · ${pct}`;
  if (st.level === 'warn') return `<b>◐ Fast aufgebraucht:</b> noch ${formatEuro(st.remainingCents)} · ${pct}`;
  return `noch ${formatEuro(st.remainingCents)} · ${pct}`;
}
