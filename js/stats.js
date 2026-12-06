// Berechnungen für die Auswertung. Reine Rechenfunktionen ohne Anzeige, damit sie leicht testbar sind.

/**
 * Fasst die Ausgaben eines Monats nach Kategorie und Unterkategorie zusammen.
 * Nur Buchungen vom Typ 'expense' zählen. Einnahmen und Umbuchungen aufs Sparkonto
 * tauchen hier also nie auf.
 *
 * @param transactions  alle Buchungen
 * @param monthKey      z. B. "2026-12"
 * @param getCategory   Funktion id → Kategorie (für Namen und Farben)
 * @returns { totalCents, count, categories: [{ id, name, color, totalCents, count, subs: [...] }] }
 *          Kategorien und Unterkategorien sind nach Betrag sortiert (größte zuerst).
 */
export function monthSummary(transactions, monthKey, getCategory) {
  return rangeSummary(transactions, `${monthKey}-01`, `${monthKey}-31`, getCategory);
}

/** Wie monthSummary, aber für einen beliebigen Zeitraum (beide Tage eingeschlossen, "YYYY-MM-DD"). */
export function rangeSummary(transactions, fromISO, toISO, getCategory) {
  const byCat = new Map();
  let totalCents = 0;
  let count = 0;

  for (const t of transactions) {
    if (t.type !== 'expense' || t.date < fromISO || t.date > toISO) continue;
    totalCents += t.amountCents;
    count += 1;

    const catKey = t.categoryId ?? 'none';
    if (!byCat.has(catKey)) {
      const cat = getCategory(t.categoryId);
      byCat.set(catKey, {
        id: catKey,
        name: cat?.name ?? 'Ohne Kategorie',
        color: cat?.color ?? '#7d7d7d',
        category: cat,
        totalCents: 0,
        count: 0,
        subs: new Map(),
      });
    }
    const entry = byCat.get(catKey);
    entry.totalCents += t.amountCents;
    entry.count += 1;

    const subKey = t.subcategoryId ?? 'none';
    if (!entry.subs.has(subKey)) {
      const sub = entry.category?.subcategories.find((s) => s.id === t.subcategoryId);
      entry.subs.set(subKey, { id: subKey, name: sub?.name ?? 'ohne Unterkategorie', totalCents: 0, count: 0, transactions: [] });
    }
    const subEntry = entry.subs.get(subKey);
    subEntry.totalCents += t.amountCents;
    subEntry.count += 1;
    subEntry.transactions.push(t);
  }

  const byAmount = (a, b) => b.totalCents - a.totalCents || a.name.localeCompare(b.name, 'de');
  const categories = [...byCat.values()]
    .map(({ category, subs, ...rest }) => ({
      ...rest,
      subs: [...subs.values()].sort(byAmount).map((s) => ({
        ...s,
        // einzelne Buchungen: neueste zuerst
        transactions: s.transactions.sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? '').localeCompare(a.createdAt ?? '')),
      })),
    }))
    .sort(byAmount);

  return { totalCents, count, categories };
}

/** "2026-12" plus/minus n Monate → "2027-01" usw. */
export function shiftMonth(monthKey, delta) {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Anteil in Prozent, gerundet, als Text: 0.234 → "23 %". Unter 1 % → "<1 %". */
export function formatShare(part, whole) {
  if (!whole) return '–';
  const pct = (part / whole) * 100;
  if (pct > 0 && pct < 1) return '<1 %';
  return `${Math.round(pct)} %`;
}

/**
 * Stand eines Budgets.
 * level: 'ok' (unter 80 %), 'warn' (ab 80 %), 'over' (überschritten)
 */
export function budgetStatus(spentCents, budgetCents) {
  const ratio = budgetCents ? spentCents / budgetCents : 0;
  return {
    spentCents,
    budgetCents,
    remainingCents: budgetCents - spentCents,
    ratio,
    level: ratio > 1 ? 'over' : ratio >= 0.8 ? 'warn' : 'ok',
  };
}

/** Liste der Monate von "2026-07" bis "2026-12" (beide eingeschlossen). */
export function monthRange(fromKey, toKey) {
  const months = [];
  for (let m = fromKey; m <= toKey; m = shiftMonth(m, 1)) months.push(m);
  return months;
}

/**
 * Ausgaben pro Kategorie und Monat für das Verlaufsdiagramm.
 * Die größten Kategorien (über den ganzen Zeitraum) bekommen eine eigene Reihe,
 * der Rest wird zu "Weitere" zusammengefasst, damit nicht zu viele Farben nötig sind.
 *
 * @returns { months, series: [{ id, name, color, values: [Cent pro Monat], total, isOther }] }
 *          Reihen nach Gesamtbetrag sortiert (größte zuerst, "Weitere" immer zuletzt).
 */
export function monthlySeries(transactions, months, getCategory, maxSeries = 7, pendingItems = []) {
  const index = new Map(months.map((m, i) => [m, i]));
  const byCat = new Map();
  for (const t of transactions) {
    if (t.type !== 'expense') continue;
    const i = index.get(t.date.slice(0, 7));
    if (i === undefined) continue;
    const key = t.categoryId ?? 'none';
    if (!byCat.has(key)) {
      const cat = getCategory(t.categoryId);
      byCat.set(key, {
        id: key,
        name: cat?.name ?? 'Ohne Kategorie',
        color: cat?.color ?? '#7d7d7d',
        values: months.map(() => 0),
        total: 0,
        isOther: false,
      });
    }
    const s = byCat.get(key);
    s.values[i] += t.amountCents;
    s.total += t.amountCents;
  }

  const sorted = [...byCat.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'de'));
  // Noch nicht geprüfte Ausgaben (aus dem Prüfen-Eingang): eigene Reihe, immer ganz oben
  const pending = { id: 'pending', name: 'Noch nicht geprüft', color: null, values: months.map(() => 0), total: 0, isOther: false, isPending: true };
  for (const item of pendingItems) {
    if (item.type !== 'expense') continue;
    const i = index.get(item.date.slice(0, 7));
    if (i === undefined) continue;
    pending.values[i] += item.amountCents;
    pending.total += item.amountCents;
  }
  const withPending = (list) => (pending.total ? [...list, pending] : list);

  if (sorted.length <= maxSeries + 1) return { months, series: withPending(sorted) };

  const keep = sorted.slice(0, maxSeries);
  const rest = sorted.slice(maxSeries);
  const other = {
    id: 'other',
    name: 'Weitere',
    color: null,
    values: months.map((_, i) => rest.reduce((sum, s) => sum + s.values[i], 0)),
    total: rest.reduce((sum, s) => sum + s.total, 0),
    isOther: true,
    members: rest.map((s) => s.name),
  };
  return { months, series: withPending([...keep, other]) };
}

/** Schöne Achsen-Schritte: 1, 2, 2,5 oder 5 mal Zehnerpotenz, sodass ca. `count` Linien entstehen. */
export function niceTicks(max, count = 4) {
  if (max <= 0) return [0];
  const raw = max / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * pow).find((s) => s >= raw);
  const ticks = [];
  for (let v = 0; v < max + step * 0.999; v += step) ticks.push(Math.round(v));
  return ticks;
}
