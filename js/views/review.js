// Ansicht "Prüfen": importierte Positionen, die nicht eindeutig zugeordnet werden konnten.

import * as store from '../store.js';
import { categorize, suggestRuleMatch } from '../importer.js';
import { formatEuro, formatDayHeading, esc } from '../format.js';
import { showToast, updateBadge } from '../ui.js';

let root;

export function render(el) {
  root = el;
  updateBadge();
  const items = store.getInbox();

  if (!items.length) {
    el.innerHTML = `
      <h1>Prüfen</h1>
      <p class="empty">✓ Alles kategorisiert.<br>
        Neue Kontoauszüge importierst du unter ⚙ Einstellungen → „Kontoauszug importieren“.</p>`;
    return;
  }

  el.innerHTML = `
    <h1>Prüfen <span class="muted" style="font-weight:400">(${items.length})</span></h1>
    <p class="muted small" style="margin-top:-6px">
      Diese Positionen konnten nicht eindeutig zugeordnet werden. Tippe eine an, um sie zu buchen.
    </p>
    <div class="card">
      ${items.map((i) => `
        <button class="tx" data-item="${i.id}">
          <span class="info">
            <div class="cat">${esc(i.payee)}</div>
            <div class="sub">${esc(formatDayHeading(i.date))}${i.purpose ? ' · ' + esc(i.purpose) : ''}</div>
          </span>
          <span class="amt ${i.type === 'income' ? 'income' : ''}">${i.type === 'income' ? '+' : '−'}${formatEuro(i.amountCents)}</span>
        </button>`).join('')}
    </div>
  `;
  el.querySelectorAll('[data-item]').forEach((b) =>
    b.addEventListener('click', () => openReview(b.dataset.item)));
}

// ---------- Dialog: Position zuordnen ----------

function openReview(itemId) {
  const item = store.getInbox().find((i) => i.id === itemId);
  if (!item) return;
  const categories = store.getCategories({ kind: item.type });
  let chosenCat = null;

  const dialog = document.createElement('dialog');
  dialog.innerHTML = `
    <h1 tabindex="-1" autofocus style="margin-bottom:4px">${esc(item.payee)}</h1>
    <p class="muted small" style="margin-top:0">
      ${esc(formatDayHeading(item.date))} · <strong>${item.type === 'income' ? 'Einnahme +' : 'Ausgabe −'}${formatEuro(item.amountCents)}</strong>
      ${item.purpose ? `<br>${esc(item.purpose)}` : ''}
    </p>
    <label class="rule-check">
      <input type="checkbox" id="remember" checked>
      <span>Künftig automatisch zuordnen, wenn der Empfänger enthält:</span>
    </label>
    <input id="rule-match" type="text" value="${esc(suggestRuleMatch(item.payee))}" aria-label="Suchtext für die Regel">
    <div id="picker" style="margin-top:12px"></div>
    <div class="dialog-actions">
      <button type="button" data-action="ignore">Ignorieren</button>
      <button type="button" data-action="cancel">Später</button>
    </div>
    ${item.type === 'expense' ? `<p class="muted small">Überweisung aufs eigene Sparkonto? Einfach liegen lassen. Mit Stufe 5 kannst du sie als Umbuchung buchen.</p>` : ''}
  `;
  document.body.append(dialog);

  const remember = dialog.querySelector('#remember');
  const matchInput = dialog.querySelector('#rule-match');
  remember.addEventListener('change', () => { matchInput.disabled = !remember.checked; });

  const picker = dialog.querySelector('#picker');
  function paint() {
    if (!chosenCat) {
      picker.innerHTML = `<div class="tiles">${categories.map((c) => `
        <button class="tile" data-cat="${c.id}" style="--tile-color:${c.color}">${esc(c.name)}</button>`).join('')}</div>`;
      picker.querySelectorAll('[data-cat]').forEach((b) => b.addEventListener('click', () => {
        const cat = store.getCategory(b.dataset.cat);
        if (cat.subcategories.some((s) => !s.archived)) { chosenCat = cat; paint(); } else book(cat.id, null);
      }));
      return;
    }
    const subs = chosenCat.subcategories.filter((s) => !s.archived);
    picker.innerHTML = `
      <div class="sub-head">
        <h2>${esc(chosenCat.name)}</h2>
        <button class="btn-ghost" id="back">← andere Kategorie</button>
      </div>
      <div class="tiles">
        ${subs.map((s) => `<button class="tile" data-sub="${s.id}" style="--tile-color:${chosenCat.color}">${esc(s.name)}</button>`).join('')}
        <button class="tile plain" data-sub="">ohne Unter&shy;kategorie</button>
      </div>`;
    picker.querySelector('#back').addEventListener('click', () => { chosenCat = null; paint(); });
    picker.querySelectorAll('[data-sub]').forEach((b) =>
      b.addEventListener('click', () => book(chosenCat.id, b.dataset.sub || null)));
  }
  paint();

  const close = () => { dialog.close(); dialog.remove(); };

  function book(categoryId, subcategoryId) {
    store.bookInboxItem(item.id, categoryId, subcategoryId);
    let extra = 0;
    const match = matchInput.value.trim();
    if (remember.checked && match) {
      store.addRule({ match, type: item.type, categoryId, subcategoryId });
      extra = applyRulesToInbox();
    }
    close();
    render(root);
    const cat = store.getCategory(categoryId);
    showToast(`Gebucht: ${cat.name}${extra ? `\n${extra} weitere Position${extra === 1 ? '' : 'en'} automatisch zugeordnet` : ''}`);
  }

  dialog.querySelector('[data-action="cancel"]').addEventListener('click', close);
  dialog.querySelector('[data-action="ignore"]').addEventListener('click', () => {
    store.ignoreInboxItem(item.id);
    close();
    render(root);
    showToast('Ignoriert, wird nicht gebucht', {
      actionLabel: 'Rückgängig',
      onAction: () => { store.restoreInboxItem(item); if (!root.hidden) render(root); else updateBadge(); },
    });
  });
  dialog.addEventListener('cancel', () => setTimeout(() => dialog.remove()));
  dialog.showModal();
}

/** Wendet die (neue) Regel sofort auf die übrigen Positionen im Eingang an. Gibt die Anzahl zurück. */
function applyRulesToInbox() {
  const rules = store.getRules();
  const categories = store.getCategories({ kind: 'expense', includeArchived: true })
    .concat(store.getCategories({ kind: 'income', includeArchived: true }));
  let count = 0;
  for (const item of store.getInbox()) {
    const match = categorize(item, { rules, categories });
    if (match) {
      store.bookInboxItem(item.id, match.categoryId, match.subcategoryId);
      count++;
    }
  }
  return count;
}
