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
  const byCat = new Map();
  let totalCents = 0;
  let count = 0;

  for (const t of transactions) {
    if (t.type !== 'expense' || !t.date.startsWith(monthKey)) continue;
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
