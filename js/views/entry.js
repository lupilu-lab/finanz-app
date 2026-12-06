// Fenster "Manuell hinzufügen": eine Buchung in wenigen Sekunden erfassen.
// Ablauf: Betrag tippen → Kategorie-Kachel → Unterkategorie-Kachel → gespeichert.

import * as store from '../store.js';
import { parseAmount, formatEuro, todayISO, esc } from '../format.js';
import { showToast } from '../ui.js';
import { budgetStatus } from '../stats.js';

let draft;      // was gerade eingegeben wird
let body;       // Inhalt des Fensters
let dialog;
let onChange;   // wird nach Speichern/Rückgängig aufgerufen (Liste neu zeichnen)

/** Öffnet das Fenster. Muss direkt aus einem Tipp aufgerufen werden, damit die Tastatur aufgeht. */
export function openEntryDialog(changed = () => {}) {
  onChange = changed;
  draft = { type: 'expense', amount: '', note: '', date: todayISO(), categoryId: null };

  dialog = document.createElement('dialog');
  dialog.className = 'entry-dialog';
  dialog.innerHTML = `
    <div class="entry-head">
      <h1>Manuell hinzufügen</h1>
      <button class="btn-ghost close" aria-label="Schließen">✕</button>
    </div>
    <div class="entry-body"></div>`;
  document.body.append(dialog);
  body = dialog.querySelector('.entry-body');
  dialog.querySelector('.close').addEventListener('click', close);
  dialog.addEventListener('cancel', () => setTimeout(() => dialog.remove()));

  render();
  dialog.showModal();
  body.querySelector('#amount').focus();
}

function close() {
  dialog.close();
  dialog.remove();
}

function render() {
  body.innerHTML = `
    <div class="seg-control" role="group" aria-label="Art der Buchung">
      <button data-type="expense" aria-pressed="${draft.type === 'expense'}">Ausgabe</button>
      <button data-type="income" aria-pressed="${draft.type === 'income'}">Einnahme</button>
    </div>
    <div class="amount-wrap">
      <input id="amount" class="amount-input" type="text" inputmode="decimal"
             placeholder="0,00" autocomplete="off" aria-label="Betrag" value="${esc(draft.amount)}">
      <span class="currency">€</span>
    </div>
    <p class="entry-error" id="entry-error" hidden>Bitte zuerst einen Betrag eingeben.</p>
    <div class="entry-extra">
      <input id="note" type="text" placeholder="Notiz (optional)" value="${esc(draft.note)}" aria-label="Notiz">
      <input id="date" type="date" value="${draft.date}" aria-label="Datum">
    </div>
    <div id="picker"></div>
  `;

  const amountEl = body.querySelector('#amount');
  amountEl.addEventListener('input', () => {
    draft.amount = amountEl.value;
    body.querySelector('#entry-error').hidden = true;
  });
  body.querySelector('#note').addEventListener('input', (e) => { draft.note = e.target.value; });
  body.querySelector('#date').addEventListener('change', (e) => { draft.date = e.target.value || todayISO(); });
  body.querySelectorAll('[data-type]').forEach((b) =>
    b.addEventListener('click', () => {
      draft.type = b.dataset.type;
      draft.categoryId = null;
      render();
    }));

  renderPicker();
}

/** Zeigt entweder die Kategorie-Kacheln oder die Unterkategorie-Kacheln der gewählten Kategorie. */
function renderPicker() {
  const picker = body.querySelector('#picker');
  const usage = store.getUsageCounts();
  const byUsage = (a, b) => (usage[b.id] ?? 0) - (usage[a.id] ?? 0);

  const cat = draft.categoryId ? store.getCategory(draft.categoryId) : null;

  if (!cat) {
    // Häufig genutzte zuerst, sonst eingestellte Reihenfolge
    const cats = store.getCategories({ kind: draft.type }).sort(byUsage);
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
  const cat = store.getCategory(categoryId);
  if (!cat.subcategories.some((s) => !s.archived)) {
    saveEntry(categoryId, null); // Kategorie ohne Unterkategorien → sofort speichern
    return;
  }
  draft.categoryId = categoryId;
  renderPicker();
}

/** Prüft den Betrag. Wenn er ungültig ist, wackelt das Feld kurz und ein Hinweis erscheint. */
function checkAmount() {
  if (parseAmount(draft.amount) !== null) return true;
  const wrap = body.querySelector('.amount-wrap');
  wrap.classList.remove('shake');
  void wrap.offsetWidth; // Animation neu starten
  wrap.classList.add('shake');
  body.querySelector('#entry-error').hidden = false;
  body.querySelector('#amount').focus();
  return false;
}

function saveEntry(categoryId, subcategoryId) {
  if (!checkAmount()) return;
  const tx = store.addTransaction({
    type: draft.type,
    amountCents: parseAmount(draft.amount),
    date: draft.date,
    categoryId,
    subcategoryId,
    note: draft.note,
  });
  close();
  onChange();

  const cat = store.getCategory(categoryId);
  const sub = store.getSubcategory(categoryId, subcategoryId);
  let message = `${tx.type === 'income' ? '+' : ''}${formatEuro(tx.amountCents)} · ${cat.name}${sub ? ' › ' + sub.name : ''}`;

  // Budget-Stand der Kategorie im Monat der Buchung anhängen
  const budget = tx.type === 'expense' ? store.getBudget(categoryId) : null;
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
      onChange();
      showToast('Buchung entfernt');
    },
  });
}
