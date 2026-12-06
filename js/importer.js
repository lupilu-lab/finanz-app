// CSV-Import von Kontoauszügen (z. B. DKB). Läuft komplett auf dem Gerät.
// Reine Rechenfunktionen ohne Anzeige, damit sie leicht testbar sind.

// ---------- Eingebaute Regeln ----------
// Stichwort im Empfänger → [Kategorie, Unterkategorie]. Gilt nur, wenn es die Kategorie
// unter diesem Namen gibt (wer Kategorien umbenennt, bekommt diese Positionen zum Prüfen).
// Gesucht wird nach ganzen Wörtern, Groß-/Kleinschreibung egal.

const DEFAULT_EXPENSE_RULES = [
  [['lidl', 'aldi', 'rewe', 'edeka', 'netto', 'penny', 'kaufland', 'norma', 'tegut', 'globus', 'alnatura', 'denns', 'bio company', 'hit markt'], 'Lebensmittel', 'Supermarkt'],
  [['dm-drogerie', 'dm drogerie', 'dm-markt', 'rossmann', 'budni'], 'Lebensmittel', 'Drogerie'],
  [['bäckerei', 'baeckerei', 'backhaus', 'backshop'], 'Lebensmittel', 'Bäckerei'],
  [['vattenfall', 'e.on', 'eon energie', 'enbw', 'lichtblick', 'naturstrom', 'polarstern', 'yello', 'tibber', 'ostrom'], 'Wohnen', 'Strom'],
  [['deutsche bahn', 'db vertrieb', 'db fernverkehr', 'bvg', 'hvv', 'mvg', 'kvb', 'vag', 'rvf', 'flixbus', 'flixtrain', 'deutschlandticket'], 'Mobilität', 'ÖPNV'],
  [['aral', 'shell', 'esso', 'jet tankstelle', 'totalenergies', 'agip', 'tankstelle', 'star tankstelle'], 'Mobilität', 'Tanken'],
  [['restaurant', 'ristorante', 'trattoria', 'pizzeria', 'kebap', 'kebab', 'kebaphaus', 'kebabhaus', 'döner', 'doener', 'sushi', 'burger', 'mcdonalds', "mcdonald's", 'burger king', 'vapiano', 'gasthaus', 'wirtshaus'], 'Essen gehen', 'Restaurant'],
  [['café', 'cafe', 'starbucks', 'coffee', 'kaffeehaus', 'tchibo'], 'Essen gehen', 'Café'],
  [['lieferando', 'wolt', 'uber eats', 'deliveroo'], 'Essen gehen', 'Lieferdienst'],
  [['netflix', 'spotify', 'disney plus', 'disney+', 'dazn', 'audible', 'apple.com/bill', 'youtube premium', 'amazon prime'], 'Verträge', 'Abos'],
  [['apotheke'], 'Gesundheit', 'Apotheke'],
  [['mediamarkt', 'media markt', 'saturn'], 'Shopping', 'Elektronik'],
  [['h&m', 'zara', 'zalando', 'primark', 'c&a', 'about you', 'tk maxx'], 'Shopping', 'Kleidung'],
  [['ikea', 'butlers'], 'Shopping', 'Haushalt'],
];

const DEFAULT_INCOME_RULES = [
  [['gehalt', 'lohn', 'bezüge', 'bezuege', 'besoldung'], 'Gehalt', null],
  [['erstattung', 'rückerstattung', 'rueckerstattung'], 'Erstattungen', null],
];

// ---------- CSV lesen ----------

/** Datei-Inhalt (ArrayBuffer) → Text. Probiert UTF-8, sonst das alte Windows-Format. */
export function decodeFile(buffer) {
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    text = new TextDecoder('windows-1252').decode(buffer);
  }
  return text.replace(/^﻿/, '');
}

/** Zerlegt CSV-Text in Zeilen und Felder. Erkennt ; , oder Tab als Trennzeichen. */
export function parseCsv(text) {
  const firstLines = text.split(/\r?\n/).slice(0, 30).join('\n');
  const counts = { ';': 0, ',': 0, '\t': 0 };
  for (const ch of firstLines) if (ch in counts) counts[ch] += 1;
  const sep = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];

  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.map((r) => r.map((f) => f.trim()));
}

const norm = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/** Findet die Spalten anhand der Überschriften. */
function findColumns(header) {
  const h = header.map(norm);
  const find = (...tests) => h.findIndex((name) => tests.some((t) => (typeof t === 'string' ? name === t : t.test(name))));
  return {
    date: find('buchungsdatum', 'buchungstag', 'datum'),
    amount: find(/^betrag/),
    payee: find(/^zahlungsempf/, /^empfänger/, /^auftraggeber/, /^beguenstigter/, /^begünstigter/, /^name zahlungsbeteiligter/),
    payer: find(/^zahlungspflichtige/),
    purpose: find(/^verwendungszweck/),
    status: find('status'),
    kind: find('umsatztyp'),
  };
}

/** "03.12.2026" / "03.12.26" / "2026-12-03" → "2026-12-03", sonst null */
export function parseDate(s) {
  let m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/);
  if (m) {
    const year = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${year}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? s : null;
}

/** "-1.234,56" / "-35,12" / "-50" / "-35.12" → Cent mit Vorzeichen, sonst null */
export function parseSignedAmount(s) {
  let t = s.replace(/\s|€|EUR/g, '');
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^[+-]?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  if (!/^[+-]?\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(parseFloat(t) * 100);
}

/**
 * Liest einen Kontoauszug. Gibt die Positionen zurück oder wirft einen Fehler mit verständlicher Meldung.
 * Übersprungen werden: vorgemerkte Umsätze (noch nicht gebucht) und Positionen mit 0 €.
 */
export function readStatement(text) {
  const rows = parseCsv(text);
  const headerIndex = rows.findIndex((r) => {
    const h = r.map(norm);
    return h.some((x) => /^(buchungsdatum|buchungstag)$/.test(x)) && h.some((x) => x.startsWith('betrag'));
  });
  if (headerIndex === -1) {
    throw new Error('In der Datei wurde keine Umsatz-Tabelle gefunden (Spalten „Buchungsdatum“ und „Betrag“). Bitte die CSV-Datei direkt aus dem Online-Banking verwenden.');
  }
  const col = findColumns(rows[headerIndex]);
  const entries = [];
  const skipped = { pending: 0, zero: 0, invalid: 0 };
  const seen = new Map();

  for (const r of rows.slice(headerIndex + 1)) {
    if (r.every((f) => !f)) continue;
    if (col.status >= 0 && /vorgemerkt/i.test(r[col.status] ?? '')) { skipped.pending++; continue; }
    const date = parseDate(r[col.date] ?? '');
    const amount = parseSignedAmount(r[col.amount] ?? '');
    if (!date || amount === null) { skipped.invalid++; continue; }
    if (amount === 0) { skipped.zero++; continue; }

    const isIncome = amount > 0;
    const counterpart = (isIncome ? r[col.payer] || r[col.payee] : r[col.payee] || r[col.payer]) ?? '';
    const purpose = r[col.purpose] ?? '';

    // Eindeutiger Schlüssel, um die Zeile bei späteren Importen wiederzuerkennen.
    // Gleiche Zeilen in derselben Datei (z. B. zweimal 3,50 € beim Bäcker) werden durchnummeriert.
    const base = [date, amount, norm(counterpart), norm(purpose)].join('|');
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);

    entries.push({
      date,
      amountCents: Math.abs(amount),
      type: isIncome ? 'income' : 'expense',
      payee: counterpart || '(ohne Namen)',
      purpose,
      importKey: `${base}|${n}`,
    });
  }
  return { entries, skipped };
}

// ---------- Kategorien zuordnen ----------

/** Sucht ein Stichwort als ganzes Wort (nicht als Teil eines anderen Wortes). */
function containsWord(haystack, word) {
  const esc = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9äöüß])${esc}($|[^a-z0-9äöüß])`).test(haystack);
}

/**
 * Bestimmt die Kategorie einer Position. Gibt { categoryId, subcategoryId } zurück
 * oder null, wenn die Zuordnung nicht eindeutig ist.
 *
 * 1. Eigene (gelernte) Regeln haben Vorrang. Passen mehrere, gewinnt die genaueste (längste).
 * 2. Sonst eingebaute Regeln, aber nur, wenn alle Treffer auf dieselbe Kategorie zeigen.
 */
export function categorize(entry, { rules, categories }) {
  const payee = norm(entry.payee);
  const active = categories.filter((c) => !c.archived && c.kind === entry.type);
  const isActive = (catId) => active.some((c) => c.id === catId);

  const own = rules
    .filter((r) => r.type === entry.type && isActive(r.categoryId) && payee.includes(r.match))
    .sort((a, b) => b.match.length - a.match.length);
  if (own.length) return { categoryId: own[0].categoryId, subcategoryId: own[0].subcategoryId };

  const defaults = entry.type === 'income' ? DEFAULT_INCOME_RULES : DEFAULT_EXPENSE_RULES;
  // Bei Einnahmen steht "Gehalt" meist im Verwendungszweck
  const haystack = entry.type === 'income' ? `${payee} ${norm(entry.purpose)}` : payee;
  const hits = new Map();
  for (const [words, catName, subName] of defaults) {
    if (!words.some((w) => containsWord(haystack, w))) continue;
    const cat = active.find((c) => norm(c.name) === norm(catName));
    if (!cat) continue;
    const sub = subName ? cat.subcategories.find((s) => !s.archived && norm(s.name) === norm(subName)) : null;
    hits.set(`${cat.id}|${sub?.id ?? ''}`, { categoryId: cat.id, subcategoryId: sub?.id ?? null });
  }
  return hits.size === 1 ? [...hits.values()][0] : null;
}

/**
 * Bereitet einen Import vor (ändert noch nichts).
 * isKnown(key) sagt, ob eine Zeile schon importiert wurde.
 */
export function planImport(entries, { rules, categories, isKnown }) {
  const bookings = [];
  const review = [];
  let duplicates = 0;
  for (const e of entries) {
    if (isKnown(e.importKey)) { duplicates++; continue; }
    const match = categorize(e, { rules, categories });
    if (match) {
      bookings.push({
        type: e.type, amountCents: e.amountCents, date: e.date,
        categoryId: match.categoryId, subcategoryId: match.subcategoryId,
        note: e.payee, importKey: e.importKey,
      });
    } else {
      review.push(e);
    }
  }
  return { bookings, review, duplicates };
}

/** Vorschlag für den Suchtext einer neuen Regel: der Empfänger ohne Zusätze wie "/Freiburg" oder "GmbH". */
export function suggestRuleMatch(payee) {
  return norm(payee)
    .split(/[\/,]/)[0]
    .replace(/\b(gmbh|ag|kg|ohg|ug|se|e\.v\.|co|&co)\b\.?/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
