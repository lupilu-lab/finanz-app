// Der Datenspeicher der App.
// Alle Daten liegen als ein JSON-Objekt im localStorage des Browsers, also nur auf diesem Gerät.
// Nur dieses Modul liest und schreibt Daten. Die Ansichten rufen die Funktionen hier auf.

import { toISODate } from './format.js';

const STORAGE_KEY = 'finanzen';
const CURRENT_VERSION = 3;

// Kräftige, gut unterscheidbare Farben (mit Neon-Tönen). Nebeneinanderliegende Farben
// sind bewusst sehr verschieden, weil Kategorien der Reihe nach eingefärbt werden.
export const COLORS = [
  '#00d26a', // Neon-Grün
  '#2f6bff', // Blau
  '#ff7a00', // Neon-Orange
  '#ff1f5a', // Neon-Rot
  '#b026ff', // Neon-Lila
  '#ffd400', // Neon-Gelb
  '#00d9ff', // Neon-Cyan
  '#ff4fd8', // Neon-Pink
  '#a6e22e', // Limette
  '#8b5a2b', // Braun
  '#1f3a93', // Dunkelblau
  '#0f8f7f', // Petrol
  '#6b8e23', // Oliv
  '#ff9aa2', // Rosa
];

// Die Farben bis Version 2: wer noch eine davon hat, bekommt beim Umstellen die neuen
const OLD_COLORS = [
  '#2e9e6b', '#3b7dd8', '#e0803a', '#c9445b', '#8e5cc9',
  '#d4a62a', '#2ba3b5', '#7a8c3d', '#d0629e', '#7d7d7d',
];

const DEFAULT_CATEGORIES = [
  ['Lebensmittel', ['Supermarkt', 'Bäckerei', 'Drogerie']],
  ['Wohnen', ['Miete', 'Nebenkosten', 'Strom', 'Internet']],
  ['Mobilität', ['ÖPNV', 'Tanken', 'Auto']],
  ['Essen gehen', ['Restaurant', 'Café', 'Lieferdienst']],
  ['Freizeit', ['Hobbys', 'Kultur', 'Sport']],
  ['Shopping', ['Kleidung', 'Haushalt', 'Elektronik']],
  ['Gesundheit', ['Apotheke', 'Arzt']],
  ['Verträge', ['Versicherungen', 'Abos', 'Handy']],
  ['Geschenke', []],
  ['Sonstiges', []],
];

const DEFAULT_INCOME_CATEGORIES = [
  ['Gehalt', []],
  ['Erstattungen', []],
  ['Geschenke & Sonstiges', []],
];

function makeCategories(list, kind) {
  return list.map(([name, subs], i) => ({
    id: uid(),
    name,
    kind,
    color: COLORS[i % COLORS.length],
    order: i,
    archived: false,
    subcategories: subs.map((s) => ({ id: uid(), name: s, archived: false })),
  }));
}

/** Erzeugt eine eindeutige ID. */
export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function createDefaultState() {
  return {
    version: CURRENT_VERSION,
    categories: [
      ...makeCategories(DEFAULT_CATEGORIES, 'expense'),
      ...makeCategories(DEFAULT_INCOME_CATEGORIES, 'income'),
    ],
    transactions: [],
    rules: [],              // gelernte Zuordnungen für den CSV-Import
    inbox: [],              // importierte Positionen, die noch kategorisiert werden müssen
    ignoredImportKeys: [],  // beim Prüfen ignorierte Positionen (kommen beim nächsten Import nicht wieder)
    budgets: {},
    recurring: [],
    savings: { startCents: 0, startDate: null },
    settings: { lastBackupAt: null, createdAt: new Date().toISOString() },
  };
}

// ---------- Laden & Speichern ----------

let state = load();

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const data = migrate(JSON.parse(raw));
      persist(data); // umgewandelte Daten sofort dauerhaft speichern
      return data;
    }
  } catch (err) {
    console.error('Daten konnten nicht geladen werden', err);
    alert('Achtung: Die gespeicherten Daten konnten nicht gelesen werden. Bitte ein Backup importieren.');
  }
  const fresh = createDefaultState();
  persist(fresh);
  return fresh;
}

/** Bringt ältere Datenstände (und ältere Backups) auf die aktuelle Version. */
function migrate(data) {
  // Fehlende Felder mit Standardwerten auffüllen
  const base = createDefaultState();
  const result = {
    ...base,
    ...data,
    savings: { ...base.savings, ...data.savings },
    settings: { ...base.settings, ...data.settings },
    version: CURRENT_VERSION,
  };
  // Version 1 → 2: Einnahme-Kategorien gab es noch nicht
  if (!result.categories.some((c) => c.kind === 'income')) {
    result.categories = [...result.categories, ...makeCategories(DEFAULT_INCOME_CATEGORIES, 'income')];
  }
  // Version 2 → 3: kräftigere Farben, jede Kategorie bekommt eine eigene
  if ((data.version ?? 1) < 3) {
    for (const kind of ['expense', 'income']) {
      result.categories
        .filter((c) => c.kind === kind)
        .sort((a, b) => a.order - b.order)
        .forEach((c, i) => { if (OLD_COLORS.includes(c.color)) c.color = COLORS[i % COLORS.length]; });
    }
  }
  return result;
}

function persist(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (err) {
    console.error(err);
    alert('Speichern fehlgeschlagen! Ist der Speicher voll? Bitte sofort ein Backup exportieren.');
  }
}

function save() {
  persist(state);
}

// ---------- Kategorien ----------

/** Kategorien, sortiert nach der eingestellten Reihenfolge. */
export function getCategories({ kind = 'expense', includeArchived = false } = {}) {
  return state.categories
    .filter((c) => c.kind === kind && (includeArchived || !c.archived))
    .sort((a, b) => a.order - b.order);
}

export function getCategory(id) {
  return state.categories.find((c) => c.id === id) ?? null;
}

export function getSubcategory(categoryId, subId) {
  return getCategory(categoryId)?.subcategories.find((s) => s.id === subId) ?? null;
}

export function addCategory({ name, color, kind = 'expense', subcategories = [] }) {
  const maxOrder = Math.max(-1, ...state.categories.map((c) => c.order));
  const cat = {
    id: uid(),
    name: name.trim(),
    kind,
    color,
    order: maxOrder + 1,
    archived: false,
    subcategories: subcategories.map((s) => ({ id: uid(), name: s.trim(), archived: false })),
  };
  state.categories.push(cat);
  save();
  return cat;
}

/** Speichert Name, Farbe und Unterkategorien einer Kategorie. */
export function updateCategory(id, { name, color, subcategories }) {
  const cat = getCategory(id);
  if (!cat) return;
  if (name !== undefined) cat.name = name.trim();
  if (color !== undefined) cat.color = color;
  if (subcategories !== undefined) {
    // subcategories: [{ id (oder null für neue), name, archived }]
    cat.subcategories = subcategories.map((s) => ({
      id: s.id ?? uid(),
      name: s.name.trim(),
      archived: !!s.archived,
    }));
  }
  save();
}

export function setCategoryArchived(id, archived) {
  const cat = getCategory(id);
  if (!cat) return;
  cat.archived = archived;
  save();
}

/** Löscht eine Kategorie nur, wenn keine Buchung sie benutzt. Sonst: false. */
export function deleteCategory(id) {
  if (isCategoryUsed(id)) return false;
  state.categories = state.categories.filter((c) => c.id !== id);
  delete state.budgets[id];
  save();
  return true;
}

export function isCategoryUsed(id) {
  return state.transactions.some((t) => t.categoryId === id);
}

export function isSubcategoryUsed(subId) {
  return state.transactions.some((t) => t.subcategoryId === subId);
}

/** Verschiebt eine Kategorie in der Reihenfolge um eine Position nach oben (-1) oder unten (+1). */
export function moveCategory(id, direction) {
  const list = getCategories({ kind: getCategory(id).kind, includeArchived: true });
  const i = list.findIndex((c) => c.id === id);
  const j = i + direction;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  list.forEach((c, idx) => { c.order = idx; });
  save();
}

/**
 * Wie oft wurde eine Kategorie bzw. Unterkategorie in den letzten 90 Tagen benutzt?
 * Damit werden die Kacheln in der Schnelleingabe nach Häufigkeit sortiert.
 */
export function getUsageCounts() {
  const since = new Date();
  since.setDate(since.getDate() - 90);
  const sinceISO = toISODate(since);
  const counts = {};
  for (const t of state.transactions) {
    if (t.date < sinceISO) continue;
    if (t.categoryId) counts[t.categoryId] = (counts[t.categoryId] ?? 0) + 1;
    if (t.subcategoryId) counts[t.subcategoryId] = (counts[t.subcategoryId] ?? 0) + 1;
  }
  return counts;
}

// ---------- Buchungen ----------

/** Alle Buchungen, neueste zuerst. */
export function getTransactions() {
  return [...state.transactions].sort((a, b) =>
    b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

export function getTransaction(id) {
  return state.transactions.find((t) => t.id === id) ?? null;
}

export function addTransaction({ type = 'expense', amountCents, date, categoryId = null, subcategoryId = null, note = '', direction = null, importKey = null }) {
  const tx = {
    id: uid(),
    type,
    amountCents,
    date,
    categoryId,
    subcategoryId,
    direction,
    note: note.trim(),
    recurringId: null,
    importKey,
    createdAt: new Date().toISOString(),
  };
  state.transactions.push(tx);
  save();
  return tx;
}

export function updateTransaction(id, changes) {
  const tx = getTransaction(id);
  if (!tx) return;
  Object.assign(tx, changes);
  if (typeof tx.note === 'string') tx.note = tx.note.trim();
  save();
}

export function deleteTransaction(id) {
  state.transactions = state.transactions.filter((t) => t.id !== id);
  save();
}

/** Stellt eine gelöschte Buchung wieder her (für "Rückgängig"). */
export function restoreTransaction(tx) {
  if (!getTransaction(tx.id)) state.transactions.push(tx);
  save();
}

// ---------- Backup: Export & Import ----------

/** Liefert alle Daten als JSON-Text. Das Backup-Datum steht schon mit drin. */
export function exportData() {
  const snapshot = { ...state, settings: { ...state.settings, lastBackupAt: new Date().toISOString() } };
  return JSON.stringify(snapshot, null, 2);
}

/** Merkt sich, dass gerade ein Backup gesichert wurde (erst nach erfolgreichem Teilen/Download). */
export function markBackupDone() {
  state.settings.lastBackupAt = new Date().toISOString();
  save();
}

/**
 * Prüft eine Backup-Datei. Gibt eine kurze Zusammenfassung zurück oder wirft einen Fehler
 * mit einer verständlichen Meldung.
 */
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Die Datei ist keine gültige Backup-Datei (kein JSON).');
  }
  if (!data || !Array.isArray(data.categories) || !Array.isArray(data.transactions)) {
    throw new Error('Die Datei sieht nicht wie ein Backup dieser App aus.');
  }
  if (typeof data.version !== 'number' || data.version > CURRENT_VERSION) {
    throw new Error('Das Backup stammt aus einer neueren App-Version. Bitte zuerst die App aktualisieren.');
  }
  for (const t of data.transactions) {
    if (!t.id || !Number.isInteger(t.amountCents) || !/^\d{4}-\d{2}-\d{2}$/.test(t.date)) {
      throw new Error('Das Backup enthält fehlerhafte Buchungen.');
    }
  }
  return data;
}

/** Ersetzt ALLE aktuellen Daten durch die Daten aus dem Backup. */
export function importData(data) {
  state = migrate(data);
  save();
}

export function getLastBackupAt() {
  return state.settings.lastBackupAt;
}

export function countTransactions() {
  return state.transactions.length;
}

/** true, wenn es Buchungen gibt und das letzte Backup länger als 30 Tage her ist (oder nie gemacht wurde). */
export function isBackupOverdue() {
  if (!state.transactions.length) return false;
  const since = state.settings.lastBackupAt ?? state.settings.createdAt;
  return Date.now() - new Date(since).getTime() > 30 * 24 * 60 * 60 * 1000;
}

// ---------- Budgets (Stufe 3) ----------
// Ein Monatsbudget pro Kategorie, in Cent. Gilt für jeden Monat neu, Reste verfallen.

export function getBudget(categoryId) {
  return state.budgets[categoryId] ?? null;
}

/** cents = null oder 0 entfernt das Budget. */
export function setBudget(categoryId, cents) {
  if (cents) state.budgets[categoryId] = cents;
  else delete state.budgets[categoryId];
  save();
}

/** Ausgaben einer Kategorie in einem Monat ("2026-12"), nur Typ 'expense'. */
export function getSpent(categoryId, monthKey) {
  return state.transactions
    .filter((t) => t.type === 'expense' && t.categoryId === categoryId && t.date.startsWith(monthKey))
    .reduce((sum, t) => sum + t.amountCents, 0);
}

// ---------- CSV-Import: Regeln & Prüfen-Eingang ----------

/** Gelernte Regeln: Empfänger enthält "match" → Kategorie. */
export function getRules() {
  return state.rules;
}

/** Legt eine Regel an. Eine bestehende Regel mit gleichem Suchtext und Typ wird ersetzt. */
export function addRule({ match, type, categoryId, subcategoryId = null }) {
  const m = match.trim().toLowerCase();
  if (!m) return;
  state.rules = state.rules.filter((r) => !(r.match === m && r.type === type));
  state.rules.push({ id: uid(), match: m, type, categoryId, subcategoryId });
  save();
}

export function deleteRule(id) {
  state.rules = state.rules.filter((r) => r.id !== id);
  save();
}

/** Positionen, die noch kategorisiert werden müssen (neueste zuerst). */
export function getInbox() {
  return [...state.inbox].sort((a, b) => b.date.localeCompare(a.date));
}

export function countInbox() {
  return state.inbox.length;
}

/** Wurde diese CSV-Zeile schon einmal importiert, liegt sie im Eingang oder wurde ignoriert? */
export function isImportKeyKnown(key) {
  return state.transactions.some((t) => t.importKey === key)
    || state.inbox.some((i) => i.importKey === key)
    || state.ignoredImportKeys.includes(key);
}

/**
 * Übernimmt einen Import auf einmal.
 * bookings: fertige Buchungen (mit Kategorie), inboxItems: Positionen zum Prüfen.
 */
export function applyImport(bookings, inboxItems) {
  const now = new Date().toISOString();
  for (const b of bookings) {
    state.transactions.push({
      id: uid(), direction: null, recurringId: null, note: '', subcategoryId: null,
      ...b, createdAt: now,
    });
  }
  for (const item of inboxItems) state.inbox.push({ id: uid(), ...item });
  save();
}

/** Bucht eine Position aus dem Eingang mit der gewählten Kategorie. */
export function bookInboxItem(itemId, categoryId, subcategoryId = null) {
  const item = state.inbox.find((i) => i.id === itemId);
  if (!item) return null;
  state.inbox = state.inbox.filter((i) => i.id !== itemId);
  return addTransaction({
    type: item.type,
    amountCents: item.amountCents,
    date: item.date,
    categoryId,
    subcategoryId,
    note: item.payee,
    importKey: item.importKey,
  });
}

/** Entfernt eine Position aus dem Eingang. Sie kommt bei künftigen Importen nicht wieder. */
export function ignoreInboxItem(itemId) {
  const item = state.inbox.find((i) => i.id === itemId);
  if (!item) return;
  state.inbox = state.inbox.filter((i) => i.id !== itemId);
  state.ignoredImportKeys.push(item.importKey);
  save();
}

/** Legt eine Position wieder in den Eingang (für "Rückgängig"). */
export function restoreInboxItem(item) {
  if (!state.inbox.some((i) => i.id === item.id)) state.inbox.push(item);
  state.ignoredImportKeys = state.ignoredImportKeys.filter((k) => k !== item.importKey);
  save();
}
