// Ansicht "Auswertung": Übersicht für einen Zeitraum (nach Kategorien, aufklappbar bis zu
// den einzelnen Buchungen) und Verlauf (gestapelte Säulen pro Monat).

import * as store from '../store.js';
import { rangeSummary, monthRange, shiftMonth, formatShare, budgetStatus } from '../stats.js';
import { formatEuro, formatMonth, todayISO, fromISODate, esc } from '../format.js';
import { openEditor } from '../editor.js';
import { renderTrend } from './trend.js';

let root;
let mode = 'trend';              // 'overview' oder 'trend' (Start: Verlauf)
let period = 'month';            // 'month', '3m', '12m', 'year', 'custom'
let monthKey = todayISO().slice(0, 7);
let customFrom = `${todayISO().slice(0, 7)}-01`;
let customTo = todayISO();
// Aufgeklappte Zeilen: Kategorie-ID bzw. "Kategorie-ID|Unterkategorie-ID"
const expanded = new Set();

const PERIODS = [
  ['month', 'Monat'],
  ['3m', 'Letzte 3 Monate'],
  ['12m', 'Letzte 12 Monate'],
  ['year', 'Dieses Jahr'],
  ['custom', 'Eigener Zeitraum'],
];

/** Start- und Enddatum ("YYYY-MM-DD") des gewählten Zeitraums. */
function currentRange() {
  const today = todayISO();
  const thisMonth = today.slice(0, 7);
  switch (period) {
    case 'month': return [`${monthKey}-01`, `${monthKey}-31`];
    case '3m': return [`${shiftMonth(thisMonth, -2)}-01`, today];
    case '12m': return [`${shiftMonth(thisMonth, -11)}-01`, today];
    case 'year': return [`${today.slice(0, 4)}-01-01`, today];
    default: return customFrom <= customTo ? [customFrom, customTo] : [customTo, customFrom];
  }
}

/** "2026-10-01", "2026-12-06" → "1. Okt. – 6. Dez. 2026" */
function formatRange(from, to) {
  const f = fromISODate(from);
  const t = fromISODate(to);
  const sameYear = f.getFullYear() === t.getFullYear();
  const left = f.toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric' });
  const right = t.toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
  return `${left} – ${right}`;
}

export function render(el) {
  root = el;
  el.innerHTML = `
    <div class="seg-control mode-switch" role="group" aria-label="Ansicht">
      <button data-mode="overview" aria-pressed="${mode === 'overview'}">Übersicht</button>
      <button data-mode="trend" aria-pressed="${mode === 'trend'}">Verlauf</button>
    </div>
    <div id="mode-body"></div>
  `;
  el.querySelectorAll('[data-mode]').forEach((b) =>
    b.addEventListener('click', () => { mode = b.dataset.mode; render(root); }));

  const body = el.querySelector('#mode-body');
  if (mode === 'trend') renderTrend(body);
  else renderOverview(body);
}

function renderOverview(el) {
  const currentMonth = todayISO().slice(0, 7);
  if (monthKey > currentMonth) monthKey = currentMonth;
  const [from, to] = currentRange();

  const summary = rangeSummary(store.getTransactions(), from, to, store.getCategory);
  const { count, categories } = summary;
  // Noch nicht geprüfte Ausgaben (Prüfen-Tab) zählen mit, werden aber extra ausgewiesen
  const pendingItems = store.getInbox().filter((i) => i.type === 'expense' && i.date >= from && i.date <= to);
  const pendingCents = pendingItems.reduce((sum, i) => sum + i.amountCents, 0);
  const totalCents = summary.totalCents + pendingCents;
  const maxCents = Math.max(categories[0]?.totalCents ?? 0, pendingCents);
  const monthCount = monthRange(from.slice(0, 7), to.slice(0, 7)).length;

  // Budgets gelten pro Monat, darum nur in der Monatsansicht
  const budgets = period !== 'month' ? [] : store.getCategories()
    .filter((c) => store.getBudget(c.id))
    .map((c) => ({ c, st: budgetStatus(store.getSpent(c.id, monthKey), store.getBudget(c.id)) }));

  el.innerHTML = `
    <label class="period-select">
      <span class="muted small">Zeitraum</span>
      <select id="period">
        ${PERIODS.map(([v, label]) => `<option value="${v}" ${v === period ? 'selected' : ''}>${label}</option>`).join('')}
      </select>
    </label>

    ${period === 'month' ? `
      <div class="month-nav">
        <button id="prev" aria-label="Vorheriger Monat">‹</button>
        <h1>${esc(formatMonth(monthKey))}</h1>
        <button id="next" aria-label="Nächster Monat" ${monthKey >= currentMonth ? 'disabled' : ''}>›</button>
      </div>`
    : period === 'custom' ? `
      <div class="row custom-range">
        <label class="field"><span>Von</span><input type="date" id="from" value="${customFrom}" max="${todayISO()}"></label>
        <label class="field"><span>Bis</span><input type="date" id="to" value="${customTo}" max="${todayISO()}"></label>
      </div>`
    : `<h1 class="range-title">${esc(formatRange(from, to))}</h1>`}

    <div class="month-total">
      <div class="muted">Ausgaben${period === 'custom' ? ` · ${esc(formatRange(from, to))}` : ''}</div>
      <div class="value">${formatEuro(totalCents)}</div>
      <div class="muted small">
        ${count} ${count === 1 ? 'Buchung' : 'Buchungen'}
        ${pendingItems.length ? ` · davon ${formatEuro(pendingCents)} noch nicht geprüft (${pendingItems.length})` : ''}
        ${monthCount > 1 && totalCents ? ` · Ø ${formatEuro(Math.round(totalCents / monthCount))} pro Monat (${monthCount} Monate)` : ''}
      </div>
    </div>

    ${budgets.length ? budgetSection(budgets) : ''}

    ${count === 0 && !pendingCents ? '<p class="empty">Keine Ausgaben in diesem Zeitraum.</p>' : `
      <h2>Nach Kategorie</h2>
      <div class="seg" role="img" aria-label="Aufteilung: ${esc(categories.map((c) => `${c.name} ${formatShare(c.totalCents, totalCents)}`).join(', '))}">
        ${categories.map((c) => `
          <span data-seg="${c.id}" style="flex-grow:${c.totalCents};background:${c.color}"
                title="${esc(c.name)}: ${formatEuro(c.totalCents)}"></span>`).join('')}
        ${pendingCents ? `<span class="pending" data-pending style="flex-grow:${pendingCents}"
                title="Noch nicht geprüft: ${formatEuro(pendingCents)}"></span>` : ''}
      </div>

      <div class="card report">
        ${categories.map((c) => categoryRow(c, totalCents, maxCents)).join('')}
        ${pendingCents ? pendingRow(pendingCents, pendingItems.length, totalCents, maxCents) : ''}
      </div>
      <p class="muted small" style="text-align:center">Tippe auf eine Kategorie für die Unterkategorien<br>und auf eine Unterkategorie für die einzelnen Buchungen.</p>
    `}
  `;

  el.querySelector('#period').addEventListener('change', (e) => { period = e.target.value; render(root); });
  el.querySelector('#prev')?.addEventListener('click', () => { monthKey = shiftMonth(monthKey, -1); render(root); });
  el.querySelector('#next')?.addEventListener('click', () => { monthKey = shiftMonth(monthKey, 1); render(root); });
  el.querySelector('#from')?.addEventListener('change', (e) => { if (e.target.value) { customFrom = e.target.value; render(root); } });
  el.querySelector('#to')?.addEventListener('change', (e) => { if (e.target.value) { customTo = e.target.value; render(root); } });
  el.querySelectorAll('#go-review, [data-pending]').forEach((b) => b.addEventListener('click', () =>
    document.querySelector('.tabbar [data-view="review"]').click()));
  el.querySelectorAll('[data-toggle]').forEach((btn) =>
    btn.addEventListener('click', () => toggle(btn.dataset.toggle)));
  el.querySelectorAll('[data-edit-tx]').forEach((btn) =>
    btn.addEventListener('click', () => openEditor(btn.dataset.editTx, () => { if (!root.hidden) render(root); })));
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

/** Zeile "Noch nicht geprüft": führt direkt zum Prüfen-Tab. */
function pendingRow(cents, n, totalCents, maxCents) {
  return `
    <div class="rep-group pending-group">
      <button class="rep-row" id="go-review">
        <span class="rep-line">
          <span class="dot pending"></span>
          <span class="name">Noch nicht geprüft <small>${n} ${n === 1 ? 'Ausgabe' : 'Ausgaben'} · zum Prüfen →</small></span>
          <span class="amt">${formatEuro(cents)}</span>
          <span class="pct">${formatShare(cents, totalCents)}</span>
          <span class="chev" aria-hidden="true"></span>
        </span>
        <span class="bar"><span class="pending" style="width:${barWidth(cents, maxCents)}%"></span></span>
      </button>
    </div>`;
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
          ${c.subs.map((s) => {
            const key = `${c.id}|${s.id}`;
            const subOpen = expanded.has(key);
            return `
            <div class="rep-sub ${subOpen ? 'open' : ''}">
              <button class="rep-sub-row" data-toggle="${esc(key)}" aria-expanded="${subOpen}">
                <span class="rep-line">
                  <span class="name">${esc(s.name)}</span>
                  <span class="amt">${formatEuro(s.totalCents)}</span>
                  <span class="pct">${formatShare(s.totalCents, c.totalCents)}</span>
                  <span class="chev" aria-hidden="true">›</span>
                </span>
                <span class="bar"><span style="width:${barWidth(s.totalCents, subMax)}%"></span></span>
              </button>
              ${subOpen ? `
                <div class="rep-txs">
                  ${s.transactions.map((t) => `
                    <div class="rep-tx">
                      <span class="date">${esc(shortDate(t.date))}</span>
                      <span class="note">${esc(t.note || '–')}</span>
                      <span class="amt">${formatEuro(t.amountCents)}</span>
                      <button class="edit" data-edit-tx="${t.id}" aria-label="Buchung bearbeiten">✎</button>
                    </div>`).join('')}
                </div>` : ''}
            </div>`;
          }).join('')}
        </div>` : ''}
    </div>`;
}

/** "2026-12-03" → "03.12." */
function shortDate(iso) {
  return `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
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
