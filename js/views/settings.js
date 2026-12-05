// Ansicht "Einstellungen": Kategorien verwalten, Backup exportieren und importieren.

import * as store from '../store.js';
import { esc, todayISO, parseAmount, centsToInput, formatEuro } from '../format.js';
import { showToast } from '../ui.js';

let root;

export function render(el) {
  root = el;
  const all = store.getCategories({ includeArchived: true });
  const active = all.filter((c) => !c.archived);
  const archived = all.filter((c) => c.archived);
  const lastBackup = store.getLastBackupAt();

  el.innerHTML = `
    <h1>Einstellungen</h1>

    <h2>Kategorien</h2>
    <div class="card">
      ${active.map((c, i) => categoryRow(c, i === 0, i === active.length - 1)).join('')}
    </div>
    <p><button class="btn-primary" id="add-cat" style="width:100%">＋ Neue Kategorie</button></p>

    ${archived.length ? `
      <h2>Archiviert</h2>
      <p class="muted" style="font-size:.85rem;margin-top:0">Erscheinen nicht mehr bei der Eingabe, alte Buchungen behalten sie.</p>
      <div class="card">${archived.map((c) => categoryRow(c, true, true)).join('')}</div>
    ` : ''}

    <h2>Backup</h2>
    <p class="muted" style="font-size:.85rem;margin-top:0">
      Deine Daten liegen nur auf diesem Gerät. Exportiere regelmäßig ein Backup,
      z. B. in die Dateien-App oder iCloud Drive.<br>
      Letztes Backup: <strong>${lastBackup ? esc(new Date(lastBackup).toLocaleDateString('de-DE')) : 'noch nie'}</strong>
      · ${store.countTransactions()} Buchungen
    </p>
    <div class="stack">
      <button class="btn-primary" id="export">Backup exportieren</button>
      <button id="import">Backup importieren …</button>
      <input type="file" id="import-file" hidden>
    </div>
  `;

  el.querySelector('#export').addEventListener('click', exportBackup);
  el.querySelector('#import').addEventListener('click', () => el.querySelector('#import-file').click());
  el.querySelector('#import-file').addEventListener('change', (e) => importBackup(e.target.files[0]));

  el.querySelector('#add-cat').addEventListener('click', () => openCategoryEditor(null));
  el.querySelectorAll('[data-edit]').forEach((b) =>
    b.addEventListener('click', () => openCategoryEditor(b.dataset.edit)));
  el.querySelectorAll('[data-move]').forEach((b) =>
    b.addEventListener('click', () => {
      store.moveCategory(b.dataset.id, Number(b.dataset.move));
      render(root);
    }));
  el.querySelectorAll('[data-restore]').forEach((b) =>
    b.addEventListener('click', () => {
      store.setCategoryArchived(b.dataset.restore, false);
      render(root);
    }));
}

function categoryRow(c, isFirst, isLast) {
  const subs = c.subcategories.filter((s) => !s.archived);
  const budget = store.getBudget(c.id);
  const subText = (subs.length ? subs.map((s) => s.name).join(', ') : 'keine Unterkategorien')
    + (budget ? ` · Budget ${formatEuro(budget)}` : '');
  return `
    <div class="cat-row ${c.archived ? 'archived' : ''}">
      <span class="swatch" style="background:${c.color}"></span>
      <span class="name">${esc(c.name)}<small>${esc(subText)}</small></span>
      ${c.archived
        ? `<button data-restore="${c.id}" aria-label="Wiederherstellen">↺</button>`
        : `<button data-move="-1" data-id="${c.id}" ${isFirst ? 'disabled style="visibility:hidden"' : ''} aria-label="Nach oben">↑</button>
           <button data-move="1" data-id="${c.id}" ${isLast ? 'disabled style="visibility:hidden"' : ''} aria-label="Nach unten">↓</button>
           <button data-edit="${c.id}" aria-label="Bearbeiten">✎</button>`}
    </div>`;
}

// ---------- Backup ----------

async function exportBackup() {
  const json = store.exportData();
  const filename = `finanzen-backup-${todayISO()}.json`;
  const file = new File([json], filename, { type: 'application/json' });

  // Auf dem iPhone: Teilen-Menü öffnen ("In Dateien sichern", AirDrop, Mail …)
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Finanzen-Backup' });
      render(root);
      return;
    } catch (err) {
      if (err.name === 'AbortError') { render(root); return; } // abgebrochen, ist okay
    }
  }
  // Sonst (z. B. am Computer): normaler Download
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  render(root);
}

async function importBackup(file) {
  if (!file) return;
  try {
    const data = store.parseBackup(await file.text());
    const ok = confirm(
      `Backup mit ${data.transactions.length} Buchungen und ${data.categories.length} Kategorien gefunden.\n\n` +
      'Achtung: Alle aktuellen Daten auf diesem Gerät werden dadurch ersetzt. Fortfahren?');
    if (!ok) return;
    store.importData(data);
    render(root);
    showToast('Backup importiert');
  } catch (err) {
    alert(err.message);
  } finally {
    const input = root.querySelector('#import-file');
    if (input) input.value = '';
  }
}

// ---------- Kategorie-Dialog ----------

function openCategoryEditor(id) {
  const existing = id ? store.getCategory(id) : null;
  // Arbeitskopie, damit "Abbrechen" nichts verändert
  let color = existing?.color ?? store.COLORS[store.getCategories({ includeArchived: true }).length % store.COLORS.length];
  const subs = existing ? existing.subcategories.map((s) => ({ ...s })) : [];

  const dialog = document.createElement('dialog');
  dialog.innerHTML = `
    <form method="dialog">
      <h1 tabindex="-1" autofocus>${existing ? 'Kategorie bearbeiten' : 'Neue Kategorie'}</h1>
      <label class="field"><span>Name</span>
        <input name="name" type="text" value="${esc(existing?.name ?? '')}" required maxlength="40">
      </label>
      <label class="field"><span>Monatsbudget in € (optional)</span>
        <input name="budget" type="text" inputmode="decimal" placeholder="kein Budget"
               value="${existing && store.getBudget(existing.id) ? centsToInput(store.getBudget(existing.id)) : ''}">
      </label>
      <div class="field"><span class="muted" style="font-size:.85rem">Farbe</span>
        <div class="colors">
          ${store.COLORS.map((c) => `<button type="button" data-color="${c}" style="background:${c}" aria-label="Farbe ${c}"></button>`).join('')}
        </div>
      </div>
      <div class="field"><span class="muted" style="font-size:.85rem">Unterkategorien</span>
        <div id="subs" style="margin-top:6px"></div>
        <button type="button" class="btn-ghost" id="add-sub">＋ Unterkategorie</button>
      </div>
      <div class="dialog-actions">
        ${existing ? '<button type="button" class="btn-danger" data-action="remove"></button>' : ''}
        <button type="button" data-action="cancel">Abbrechen</button>
        <button type="submit" class="btn-primary">Speichern</button>
      </div>
    </form>`;
  document.body.append(dialog);
  const form = dialog.querySelector('form');

  // Farbauswahl
  function paintColors() {
    dialog.querySelectorAll('[data-color]').forEach((b) =>
      b.classList.toggle('selected', b.dataset.color === color));
  }
  dialog.querySelectorAll('[data-color]').forEach((b) =>
    b.addEventListener('click', () => { color = b.dataset.color; paintColors(); }));
  paintColors();

  // Unterkategorien-Liste
  const subsEl = dialog.querySelector('#subs');
  function paintSubs() {
    subsEl.innerHTML = subs.map((s, i) => `
      <div class="sub-row">
        <input type="text" data-i="${i}" value="${esc(s.name)}" maxlength="40" ${s.archived ? 'disabled' : ''} placeholder="Name">
        ${s.archived
          ? `<button type="button" data-unarchive="${i}" aria-label="Wiederherstellen">↺</button>`
          : `<button type="button" data-remove="${i}" aria-label="Entfernen">✕</button>`}
      </div>`).join('');
    subsEl.querySelectorAll('input').forEach((inp) =>
      inp.addEventListener('input', () => { subs[inp.dataset.i].name = inp.value; }));
    subsEl.querySelectorAll('[data-remove]').forEach((b) =>
      b.addEventListener('click', () => {
        const i = Number(b.dataset.remove);
        // Benutzte Unterkategorien werden archiviert, unbenutzte wirklich entfernt
        if (subs[i].id && store.isSubcategoryUsed(subs[i].id)) subs[i].archived = true;
        else subs.splice(i, 1);
        paintSubs();
      }));
    subsEl.querySelectorAll('[data-unarchive]').forEach((b) =>
      b.addEventListener('click', () => { subs[b.dataset.unarchive].archived = false; paintSubs(); }));
  }
  paintSubs();
  dialog.querySelector('#add-sub').addEventListener('click', () => {
    subs.push({ id: null, name: '', archived: false });
    paintSubs();
    subsEl.querySelector('.sub-row:last-child input').focus();
  });

  const close = () => { dialog.close(); dialog.remove(); };
  dialog.querySelector('[data-action="cancel"]').addEventListener('click', close);
  dialog.addEventListener('cancel', () => setTimeout(() => dialog.remove()));

  // Archivieren bzw. Löschen
  const removeBtn = dialog.querySelector('[data-action="remove"]');
  if (removeBtn) {
    const used = store.isCategoryUsed(existing.id);
    removeBtn.textContent = used ? 'Archivieren' : 'Löschen';
    removeBtn.addEventListener('click', () => {
      if (used) {
        store.setCategoryArchived(existing.id, true);
        showToast(`„${existing.name}“ archiviert`);
      } else {
        if (!confirm(`Kategorie „${existing.name}“ wirklich löschen?`)) return;
        store.deleteCategory(existing.id);
        showToast(`„${existing.name}“ gelöscht`);
      }
      close();
      render(root);
    });
  }

  const budgetInput = form.elements.budget;
  budgetInput.addEventListener('input', () => budgetInput.setCustomValidity(''));

  form.addEventListener('submit', (e) => {
    const name = form.elements.name.value.trim();
    // Budget: leer = kein Budget, sonst muss es ein gültiger Betrag sein
    const budgetText = budgetInput.value.trim();
    const budgetCents = budgetText ? parseAmount(budgetText) : null;
    if (budgetText && budgetCents === null) {
      e.preventDefault();
      budgetInput.setCustomValidity('Bitte einen gültigen Betrag eingeben, z. B. 300 – oder leer lassen');
      budgetInput.reportValidity();
      return;
    }
    const cleanSubs = subs
      .map((s) => {
        // Name einer benutzten Unterkategorie geleert? → alten Namen behalten und archivieren
        if (!s.name.trim() && s.id && store.isSubcategoryUsed(s.id)) {
          const original = existing.subcategories.find((o) => o.id === s.id);
          return { ...s, name: original.name, archived: true };
        }
        return s;
      })
      .filter((s) => s.name.trim());
    if (existing) {
      store.updateCategory(existing.id, { name, color, subcategories: cleanSubs });
      store.setBudget(existing.id, budgetCents);
    } else {
      const cat = store.addCategory({ name, color, subcategories: cleanSubs.map((s) => s.name) });
      store.setBudget(cat.id, budgetCents);
    }
    close();
    render(root);
    showToast('Gespeichert');
  });

  dialog.showModal();
}
