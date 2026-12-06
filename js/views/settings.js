// Ansicht "Einstellungen": Kontoauszug importieren, Kategorien und Regeln verwalten, Backup.

import * as store from '../store.js';
import { esc, todayISO, parseAmount, centsToInput, formatEuro, formatDayHeading } from '../format.js';
import { showToast, updateBadge } from '../ui.js';
import { decodeFile, readStatement, planImport } from '../importer.js';

let root;
const openSections = new Set(); // aufgeklappte Bereiche (bleiben beim Neuzeichnen offen)

/** Aufklappbarer Bereich mit Überschrift und Anzahl. */
function section(key, title, count, content) {
  return `
    <details class="section" data-section="${key}" ${openSections.has(key) ? 'open' : ''}>
      <summary><span>${esc(title)}</span><span class="count">${count}</span></summary>
      <div class="section-body">${content}</div>
    </details>`;
}

function formatBackupDate(iso) {
  return iso ? new Date(iso).toLocaleDateString('de-DE') : 'noch nie';
}

export function render(el) {
  root = el;
  const all = [
    ...store.getCategories({ kind: 'expense', includeArchived: true }),
    ...store.getCategories({ kind: 'income', includeArchived: true }),
  ];
  const expense = all.filter((c) => !c.archived && c.kind === 'expense');
  const income = all.filter((c) => !c.archived && c.kind === 'income');
  const archived = all.filter((c) => c.archived);
  const rules = store.getRules();
  const lastBackup = store.getLastBackupAt();
  const rows = (list) => list.map((c, i) => categoryRow(c, i === 0, i === list.length - 1)).join('');

  el.innerHTML = `
    <h1>Einstellungen</h1>

    <h2>Kontoauszug</h2>
    <p class="muted small" style="margin-top:0">
      CSV-Datei aus dem Online-Banking (z. B. DKB → Umsätze → Export als CSV).
      Die Datei wird nur auf diesem Gerät gelesen. Schon importierte Umsätze werden übersprungen.
    </p>
    <div class="stack">
      <button class="btn-primary" id="csv-import">Kontoauszug importieren (CSV) …</button>
      <input type="file" id="csv-file" accept=".csv,text/csv,text/plain" hidden>
    </div>

    <h2>Backup</h2>
    <p class="muted" style="font-size:.85rem;margin-top:0">
      Deine Daten liegen nur auf diesem Gerät. Exportiere regelmäßig ein Backup,
      z. B. in die Dateien-App oder iCloud Drive.<br>
      Letztes Backup: <strong>${esc(formatBackupDate(lastBackup))}</strong>
      · ${store.countTransactions()} Buchungen
    </p>
    <div class="stack">
      <button class="btn-primary" id="export">Backup exportieren</button>
      <button id="import">Backup importieren …</button>
      <input type="file" id="import-file" hidden>
    </div>

    ${section('expense', 'Ausgabe-Kategorien', expense.length, `
      <div class="card">${rows(expense)}</div>
      <p><button class="btn-primary" data-add="expense" style="width:100%">＋ Neue Ausgabe-Kategorie</button></p>`)}

    ${section('income', 'Einnahme-Kategorien', income.length, `
      <div class="card">${rows(income)}</div>
      <p><button data-add="income" style="width:100%">＋ Neue Einnahme-Kategorie</button></p>`)}

    ${archived.length ? section('archived', 'Archivierte Kategorien', archived.length, `
      <p class="muted small" style="margin-top:0">Erscheinen nicht mehr bei der Eingabe, alte Buchungen behalten sie.</p>
      <div class="card">${archived.map((c) => categoryRow(c, true, true)).join('')}</div>`) : ''}

    ${rules.length ? section('rules', 'Gelernte Zuordnungen', rules.length, `
      <p class="muted small" style="margin-top:0">Beim Import: Empfänger enthält … → Kategorie.</p>
      <div class="card">${rules.map(ruleRow).join('')}</div>`) : ''}

    <p class="muted small" style="text-align:center;margin-top:24px" id="app-version">App-Version: …</p>
  `;

  showAppVersion();
  el.querySelectorAll('details[data-section]').forEach((d) =>
    d.addEventListener('toggle', () => {
      if (d.open) openSections.add(d.dataset.section); else openSections.delete(d.dataset.section);
    }));
  el.querySelector('#export').addEventListener('click', exportBackup);
  el.querySelector('#import').addEventListener('click', () =>
    askBackupFirst('Backup importieren', () => el.querySelector('#import-file').click()));
  el.querySelector('#import-file').addEventListener('change', (e) => importBackup(e.target.files[0]));

  el.querySelector('#csv-import').addEventListener('click', () =>
    askBackupFirst('Kontoauszug importieren', () => el.querySelector('#csv-file').click()));
  el.querySelector('#csv-file').addEventListener('change', (e) => importStatement(e.target.files[0]));
  el.querySelectorAll('[data-add]').forEach((b) =>
    b.addEventListener('click', () => openCategoryEditor(null, b.dataset.add)));
  el.querySelectorAll('[data-rule]').forEach((b) =>
    b.addEventListener('click', () => {
      store.deleteRule(b.dataset.rule);
      render(root);
      showToast('Zuordnung gelöscht');
    }));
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

/** Fragt den Service Worker nach der Versionsnummer und zeigt sie unten an. */
function showAppVersion() {
  const sw = navigator.serviceWorker;
  if (!sw?.controller) {
    root.querySelector('#app-version').textContent = 'App-Version: nicht installiert (Entwicklung)';
    return;
  }
  const onMessage = (e) => {
    if (!e.data?.version) return;
    sw.removeEventListener('message', onMessage);
    const el = root.querySelector('#app-version');
    if (el) el.textContent = `App-Version: ${e.data.version}`;
  };
  sw.addEventListener('message', onMessage);
  sw.controller.postMessage('version');
}

function ruleRow(r) {
  const cat = store.getCategory(r.categoryId);
  const sub = store.getSubcategory(r.categoryId, r.subcategoryId);
  return `
    <div class="cat-row">
      <span class="swatch" style="background:${cat?.color ?? '#999'}"></span>
      <span class="name">„${esc(r.match)}“<small>→ ${esc(cat?.name ?? 'gelöschte Kategorie')}${sub ? ' › ' + esc(sub.name) : ''}${r.type === 'income' ? ' (Einnahme)' : ''}</small></span>
      <button data-rule="${r.id}" aria-label="Zuordnung löschen">✕</button>
    </div>`;
}

// ---------- Kontoauszug (CSV) importieren ----------

async function importStatement(file) {
  if (!file) return;
  root.querySelector('#csv-file').value = '';
  let statement;
  try {
    statement = readStatement(decodeFile(await file.arrayBuffer()));
  } catch (err) {
    alert(err.message);
    return;
  }
  const { entries, skipped } = statement;
  const plan = planImport(entries, {
    rules: store.getRules(),
    categories: [
      ...store.getCategories({ kind: 'expense', includeArchived: true }),
      ...store.getCategories({ kind: 'income', includeArchived: true }),
    ],
    isKnown: store.isImportKeyKnown,
  });
  const newCount = plan.bookings.length + plan.review.length;
  const skippedLines = [
    plan.duplicates && `${plan.duplicates} schon früher importiert`,
    skipped.pending && `${skipped.pending} vorgemerkt (noch nicht gebucht)`,
    skipped.zero && `${skipped.zero} mit 0 €`,
    skipped.invalid && `${skipped.invalid} nicht lesbar`,
  ].filter(Boolean);

  const dialog = document.createElement('dialog');
  dialog.innerHTML = `
    <h1 tabindex="-1" autofocus>Kontoauszug</h1>
    <p class="muted small" style="margin-top:0">${esc(file.name)} · ${entries.length} Umsätze gelesen</p>
    <ul class="import-summary">
      <li><span class="n">${plan.bookings.length}</span><span>✓ automatisch zugeordnet</span></li>
      <li><span class="n">${plan.review.length}</span><span>? zum Prüfen (Tab „Prüfen“)</span></li>
      ${skippedLines.length ? `<li><span class="n">${plan.duplicates + skipped.pending + skipped.zero + skipped.invalid}</span><span class="muted">übersprungen: ${esc(skippedLines.join(', '))}</span></li>` : ''}
    </ul>
    ${plan.bookings.length ? `
      <details class="import-details">
        <summary>Zuordnungen ansehen</summary>
        ${plan.bookings.map((b) => {
          const cat = store.getCategory(b.categoryId);
          const sub = store.getSubcategory(b.categoryId, b.subcategoryId);
          return `<div><span>${esc(formatDayHeading(b.date))} · ${esc(b.note)}<br><span class="muted">→ ${esc(cat.name)}${sub ? ' › ' + esc(sub.name) : ''}</span></span><span>${b.type === 'income' ? '+' : '−'}${formatEuro(b.amountCents)}</span></div>`;
        }).join('')}
      </details>` : ''}
    <div class="dialog-actions">
      <button type="button" data-action="cancel">Abbrechen</button>
      <button type="button" class="btn-primary" data-action="ok" ${newCount ? '' : 'disabled'}>${newCount ? 'Importieren' : 'Nichts Neues'}</button>
    </div>`;
  document.body.append(dialog);
  const close = () => { dialog.close(); dialog.remove(); };
  dialog.querySelector('[data-action="cancel"]').addEventListener('click', close);
  dialog.addEventListener('cancel', () => setTimeout(() => dialog.remove()));
  dialog.querySelector('[data-action="ok"]').addEventListener('click', () => {
    store.applyImport(plan.bookings, plan.review);
    close();
    updateBadge();
    showToast(`${plan.bookings.length} gebucht${plan.review.length ? `, ${plan.review.length} zum Prüfen` : ''}`);
    if (plan.review.length) document.querySelector('.tabbar [data-view="review"]').click();
    else render(root);
  });
  dialog.showModal();
}

// ---------- Backup ----------

/** Exportiert ein Backup. Gibt true zurück, wenn es gesichert wurde (false bei Abbruch). */
async function exportBackup() {
  const json = store.exportData();
  const filename = `finanzen-backup-${todayISO()}.json`;
  const file = new File([json], filename, { type: 'application/json' });

  // Auf dem iPhone: Teilen-Menü öffnen ("In Dateien sichern", AirDrop, Mail …)
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Finanzen-Backup' });
      store.markBackupDone();
      render(root);
      return true;
    } catch (err) {
      if (err.name === 'AbortError') return false; // abgebrochen: kein Backup gemacht
    }
  }
  // Sonst (z. B. am Computer): normaler Download
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  store.markBackupDone();
  render(root);
  return true;
}

/**
 * Fragt vor einem Import, ob ein aktuelles Backup existiert.
 * Man kann direkt hier eins machen. onContinue öffnet danach die Dateiauswahl.
 */
function askBackupFirst(actionLabel, onContinue) {
  const dialog = document.createElement('dialog');
  const paint = (justSaved) => {
    const last = store.getLastBackupAt();
    dialog.innerHTML = `
      <h1 tabindex="-1" autofocus>Backup gemacht?</h1>
      <p>Bevor du etwas importierst, sichere am besten deine aktuellen Daten.
         Falls beim Import etwas schiefgeht, kannst du so zum jetzigen Stand zurück.</p>
      <p class="muted small">Letztes Backup: <strong>${esc(formatBackupDate(last))}</strong>
        ${justSaved ? ' <span class="income">✓ gerade gesichert</span>' : ''}</p>
      <div class="stack">
        <button class="${justSaved ? '' : 'btn-primary'}" data-action="backup">${justSaved ? 'Noch ein Backup machen' : 'Jetzt Backup machen'}</button>
        <button class="${justSaved ? 'btn-primary' : ''}" data-action="continue">${justSaved ? `Weiter: ${esc(actionLabel)}` : 'Ohne neues Backup weiter'}</button>
        <button data-action="cancel">Abbrechen</button>
      </div>`;
    dialog.querySelector('[data-action="backup"]').addEventListener('click', async () => {
      if (await exportBackup()) paint(true);
    });
    dialog.querySelector('[data-action="continue"]').addEventListener('click', () => {
      close();
      onContinue(); // direkt im Tipp, sonst öffnet iOS die Dateiauswahl nicht
    });
    dialog.querySelector('[data-action="cancel"]').addEventListener('click', close);
  };
  const close = () => { dialog.close(); dialog.remove(); };
  dialog.addEventListener('cancel', () => setTimeout(() => dialog.remove()));
  document.body.append(dialog);
  paint(false);
  dialog.showModal();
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

function openCategoryEditor(id, newKind = 'expense') {
  const existing = id ? store.getCategory(id) : null;
  const kind = existing?.kind ?? newKind;
  // Arbeitskopie, damit "Abbrechen" nichts verändert
  let color = existing?.color ?? store.COLORS[store.getCategories({ includeArchived: true }).length % store.COLORS.length];
  const subs = existing ? existing.subcategories.map((s) => ({ ...s })) : [];

  const dialog = document.createElement('dialog');
  dialog.innerHTML = `
    <form method="dialog">
      <h1 tabindex="-1" autofocus>${existing ? 'Kategorie bearbeiten' : kind === 'income' ? 'Neue Einnahme-Kategorie' : 'Neue Ausgabe-Kategorie'}</h1>
      <label class="field"><span>Name</span>
        <input name="name" type="text" value="${esc(existing?.name ?? '')}" required maxlength="40">
      </label>
      <label class="field" ${kind === 'income' ? 'hidden' : ''}><span>Monatsbudget in € (optional)</span>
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
      const cat = store.addCategory({ name, color, kind, subcategories: cleanSubs.map((s) => s.name) });
      store.setBudget(cat.id, budgetCents);
    }
    close();
    render(root);
    showToast('Gespeichert');
  });

  dialog.showModal();
}
