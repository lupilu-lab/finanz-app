// Hilfsfunktionen für Beträge und Datumsangaben.
// Beträge werden intern immer als ganze Cent gespeichert (12,50 € = 1250).

const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });

/** 1250 → "12,50 €" */
export function formatEuro(cents) {
  return euro.format(cents / 100);
}

/**
 * Text aus dem Eingabefeld → Cent. Gibt null zurück, wenn es keine gültige Zahl ist.
 * Akzeptiert "12,5", "12.50", "1.234,56" und "1234".
 */
export function parseAmount(text) {
  let s = String(text).trim().replace(/\s|€/g, '');
  if (!s) return null;
  if (s.includes(',')) {
    // Deutsches Format: Punkte sind Tausendertrenner, Komma ist das Dezimalzeichen
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    // "1.234" ohne Komma ist ein Tausenderpunkt
    s = s.replace(/\./g, '');
  }
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return null;
  const cents = Math.round(parseFloat(s) * 100);
  return cents > 0 ? cents : null;
}

/** 1250 → "12,50" (für Eingabefelder) */
export function centsToInput(cents) {
  return (cents / 100).toFixed(2).replace('.', ',');
}

/** Heutiges Datum als "YYYY-MM-DD" (in lokaler Zeit, nicht UTC) */
export function todayISO() {
  return toISODate(new Date());
}

export function toISODate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** "2026-12-04" → Date (lokale Mitternacht) */
export function fromISODate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Überschrift für einen Tag in der Liste: "Heute", "Gestern" oder "Mi., 2. Dez." */
export function formatDayHeading(iso) {
  const today = todayISO();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (iso === today) return 'Heute';
  if (iso === toISODate(yesterday)) return 'Gestern';
  const d = fromISODate(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('de-DE', {
    weekday: 'short', day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric',
  });
}

/** "2026-12" → "Dezember 2026" */
export function formatMonth(monthKey) {
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
}

/** Wandelt Text so um, dass er sicher in HTML eingefügt werden kann. */
export function esc(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
