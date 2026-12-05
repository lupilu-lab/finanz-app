// Ansicht "Eintragen": Ausgabe in wenigen Sekunden erfassen.
// Ablauf: Betrag tippen → Kategorie-Kachel → Unterkategorie-Kachel → gespeichert.

import * as store from '../store.js';
import { parseAmount, formatEuro, todayISO, esc } from '../format.js';
import { showToast, hideToast } from '../ui.js';
import { budgetStatus } from '../stats.js';

// Was gerade eingegeben wird. Bleibt erhalten, wenn man kurz die Ansicht wechselt.
const draft = { amount: '', note: '', date: todayISO(), categoryId: null };

let root;

export function render(el) {
  root = el;
  // Wenn die App über Nacht offen war, ist "heute" ein anderer Tag
  if (!draft.amount && !draft.note) draft.date = todayISO();

  el.innerHTML = `
    <div class="amount-wrap">
      <input id="amount" class="amount-input" type="text" inputmode="decimal"
             placeholder="0,00" autocomplete="off" aria-label="Betrag" value="${esc(draft.amount)}">
      <span class="currency">€</span>
    </div>
    <div class="entry-extra">
      <input id="note" type="text" placeholder="Notiz (optional)" value="${esc(draft.note)}" aria-label="Notiz">
      <input id="date" type="date" value="${draft.date}" aria-label="Datum">
    </div>
    <div id="picker"></div>
  `;

  const amountEl = el.querySelector('#amount');
  amountEl.addEventListener('input', () => { draft.amount = amountEl.value; });
  el.querySelector('#note').addEventListener('input', (e) => { draft.note = e.target.value; });
  el.querySelector('#date').addEventListener('change', (e) => { draft.date = e.target.value || todayISO(); });

  renderPicker();
  amountEl.focus();
}

/** Zeigt entweder die Kategorie-Kacheln oder die Unterkategorie-Kacheln der gewählten Kategorie. */
function renderPicker() {
  const picker = root.querySelector('#picker');
  const usage = store.getUsageCounts();
  const byUsage = (a, b) => (usage[b.id] ?? 0) - (usage[a.id] ?? 0);

  const cat = draft.categoryId ? store.getCategory(draft.categoryId) : null;

  if (!cat) {
    // Stabile Sortierung: häufig genutzte zuerst, sonst eingestellte Reihenfolge
    const cats = store.getCategories().sort(byUsage);
    picker.innerHTML = cats.length
      ? `<div class="tiles">${cats.map((c) => `
          <button class="tile" data-cat="${c.id}" style="--tile-color:${c.color}">${esc(c.name)}</button>`).join('')}
        </div>`
      : '<p class="empty">Noch keine Kategorien. Lege unter ⚙ Einstellungen welche an.</p>';
    picker.querySelectorAll('[data-cat]').forEach((btn) =>
      btn.addEventListener('click', () => chooseCategory(btn.dataset.cat)));
    return;
  }

  const subs = cat.subcategories.filter((s) => !s.archived).sort(byUsage);
  picker.innerHTML = `
    <div class="sub-head">
      <h2>${esc(cat.name)}</h2>
      <button class="btn-ghost" id="back">← andere Kategorie</button>
    </div>
    <div class="tiles">
      ${subs.map((s) => `
        <button class="tile" data-sub="${s.id}" style="--tile-color:${cat.color}">${esc(s.name)}</button>`).join('')}
      <button class="tile plain" data-sub="">ohne Unter&shy;kategorie</button>
    </div>
  `;
  picker.querySelector('#back').addEventListener('click', () => {
    draft.categoryId = null;
    renderPicker();
  });
  picker.querySelectorAll('[data-sub]').forEach((btn) =>
    btn.addEventListener('click', () => saveEntry(cat.id, btn.dataset.sub || null)));
}

function chooseCategory(categoryId) {
  if (!checkAmount()) return;
  hideToast();
  const cat = store.getCategory(categoryId);
  const hasSubs = cat.subcategories.some((s) => !s.archived);
  if (!hasSubs) {
    saveEntry(categoryId, null); // Kategorie ohne Unterkategorien → sofort speichern
    return;
  }
  draft.categoryId = categoryId;
  renderPicker();
}

/** Prüft den Betrag. Wenn er ungültig ist, wackelt das Feld kurz. */
function checkAmount() {
  if (parseAmount(draft.amount) !== null) return true;
  const wrap = root.querySelector('.amount-wrap');
  wrap.classList.remove('shake');
  void wrap.offsetWidth; // Animation neu starten
  wrap.classList.add('shake');
  root.querySelector('#amount').focus();
  showToast('Bitte zuerst einen Betrag eingeben');
  return false;
}

function saveEntry(categoryId, subcategoryId) {
  if (!checkAmount()) return;
  const tx = store.addTransaction({
    type: 'expense',
    amountCents: parseAmount(draft.amount),
    date: draft.date,
    categoryId,
    subcategoryId,
    note: draft.note,
  });

  // Eingabe zurücksetzen für die nächste Ausgabe
  const previous = { ...draft };
  Object.assign(draft, { amount: '', note: '', date: todayISO(), categoryId: null });
  render(root);
  root.querySelector('#amount').blur(); // Tastatur zuklappen, damit die Meldung sichtbar ist

  const cat = store.getCategory(categoryId);
  const sub = store.getSubcategory(categoryId, subcategoryId);
  let message = `${formatEuro(tx.amountCents)} · ${cat.name}${sub ? ' › ' + sub.name : ''}`;

  // Budget-Stand der Kategorie im Monat der Buchung anhängen
  const budget = store.getBudget(categoryId);
  if (budget) {
    const st = budgetStatus(store.getSpent(categoryId, tx.date.slice(0, 7)), budget);
    message += st.level === 'over'
      ? `\n⚠ Budget um ${formatEuro(-st.remainingCents)} überschritten`
      : `\nBudget: noch ${formatEuro(st.remainingCents)}`;
  }

  showToast(message, {
    actionLabel: 'Rückgängig',
    duration: budget ? 5000 : 4000,
    onAction: () => {
      store.deleteTransaction(tx.id);
      Object.assign(draft, previous, { categoryId: null });
      if (root.isConnected && !root.hidden) render(root);
      showToast('Buchung entfernt');
    },
  });
}
