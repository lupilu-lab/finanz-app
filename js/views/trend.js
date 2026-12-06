// Verlaufsdiagramm: Ausgaben pro Kategorie und Monat als gestapelte Säulen.
// Kategorien lassen sich über die Legende ein- und ausblenden, ein Monat lässt sich antippen.

import * as store from '../store.js';
import { monthlySeries, monthRange, shiftMonth, niceTicks } from '../stats.js';
import { formatEuro, formatMonth, todayISO, esc } from '../format.js';

// Zustand bleibt erhalten, wenn man zwischen Ansichten wechselt
let monthsBack = 12;
const hidden = new Set();   // ausgeblendete Reihen (Kategorie-IDs bzw. "other")
let selected = null;        // angetippter Monat ("2026-12")
let root;

const euroShort = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const axisLabel = (cents) => `${euroShort.format(cents / 100)} €`;
const MONTHS_SHORT = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const HATCH_CSS = 'repeating-linear-gradient(45deg, #a3aca7 0 3px, #6f7873 3px 6px)';

export function renderTrend(el) {
  root = el;
  const current = todayISO().slice(0, 7);
  const months = monthRange(shiftMonth(current, -(monthsBack - 1)), current);
  const { series } = monthlySeries(store.getTransactions(), months, store.getCategory);
  if (!selected || !months.includes(selected)) selected = current;

  const visible = series.filter((s) => !hidden.has(s.id));
  const hiddenCount = series.length - visible.length;

  el.innerHTML = `
    <div class="seg-control" role="group" aria-label="Zeitraum">
      ${[6, 12, 24].map((n) => `<button data-months="${n}" aria-pressed="${n === monthsBack}">${n} Monate</button>`).join('')}
    </div>

    ${series.length ? `
      <div class="legend" role="group" aria-label="Kategorien ein- und ausblenden">
        ${series.map((s) => `
          <button class="chip" data-series="${esc(s.id)}" aria-pressed="${!hidden.has(s.id)}">
            <span class="swatch-rect" style="background:${s.isOther ? HATCH_CSS : s.color}"></span>${esc(s.name)}
          </button>`).join('')}
      </div>
      <p class="muted small legend-hint">
        Tippe auf eine Kategorie, um sie ein- oder auszublenden.
        ${hiddenCount ? `<button class="btn-ghost" id="show-all">Alle einblenden</button>` : ''}
      </p>
      <div class="chart" id="chart"></div>
      <div class="readout" id="readout" aria-live="polite"></div>
      <details class="table-view">
        <summary>Als Tabelle anzeigen</summary>
        <div class="table-scroll">${tableHTML(months, series)}</div>
      </details>
    ` : '<p class="empty">Noch keine Ausgaben in diesem Zeitraum.</p>'}
  `;

  el.querySelectorAll('[data-months]').forEach((b) =>
    b.addEventListener('click', () => { monthsBack = Number(b.dataset.months); renderTrend(root); }));
  el.querySelectorAll('[data-series]').forEach((b) =>
    b.addEventListener('click', () => {
      const id = b.dataset.series;
      if (hidden.has(id)) hidden.delete(id); else hidden.add(id);
      renderTrend(root);
    }));
  el.querySelector('#show-all')?.addEventListener('click', () => { hidden.clear(); renderTrend(root); });

  if (!series.length) return;
  const chart = el.querySelector('#chart');
  if (!visible.length) {
    chart.innerHTML = '<p class="empty">Alle Kategorien ausgeblendet.</p>';
    return;
  }
  chart.innerHTML = chartSVG(months, visible, chart.clientWidth || 340);
  chart.querySelectorAll('[data-month]').forEach((hit) => {
    const pick = () => { selected = hit.dataset.month; renderTrend(root); };
    hit.addEventListener('click', pick);
    hit.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
  });
  renderReadout(el.querySelector('#readout'), months, visible, hiddenCount);
}

// ---------- Diagramm (SVG) ----------

function chartSVG(months, visible, W) {
  const H = 230;
  const pad = { l: 52, r: 6, t: 10, b: 26 };
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;
  const totals = months.map((_, i) => visible.reduce((sum, s) => sum + s.values[i], 0));
  const ticks = niceTicks(Math.max(...totals));
  const max = ticks[ticks.length - 1] || 1;
  const y = (cents) => pad.t + plotH - (cents / max) * plotH;
  const band = plotW / months.length;
  const barW = Math.min(36, band * 0.68);
  const labelEvery = Math.ceil(months.length / 6);

  const parts = [];
  // Schraffur für "Weitere"
  parts.push(`<defs><pattern id="hatch" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
    <rect width="6" height="6" fill="#a3aca7"/><rect width="3" height="6" fill="#6f7873"/></pattern></defs>`);

  // Gitterlinien + Achsenbeschriftung (zurückhaltend)
  for (const t of ticks) {
    parts.push(`<line class="grid ${t === 0 ? 'base' : ''}" x1="${pad.l}" x2="${W - pad.r}" y1="${y(t)}" y2="${y(t)}"/>`);
    parts.push(`<text class="axis" x="${pad.l - 6}" y="${y(t) + 4}" text-anchor="end">${axisLabel(t)}</text>`);
  }

  months.forEach((m, i) => {
    const cx = pad.l + band * i + band / 2;
    const x = cx - barW / 2;
    if (m === selected) {
      parts.push(`<rect class="sel-band" x="${pad.l + band * i}" y="${pad.t}" width="${band}" height="${plotH}" rx="4"/>`);
    }
    // Segmente von unten nach oben; größte Kategorie unten
    let base = 0;
    const segs = visible.map((s) => ({ s, v: s.values[i] })).filter((d) => d.v > 0);
    segs.forEach(({ s, v }, k) => {
      const yTop = y(base + v);
      const yBottom = y(base);
      const isTop = k === segs.length - 1;
      // 2px Lücke zum nächsten Segment (außer ganz oben)
      const h = yBottom - yTop - (isTop ? 0 : 2);
      base += v;
      if (h < 0.5) return;
      const fill = s.isOther ? 'url(#hatch)' : s.color;
      parts.push(isTop
        ? `<path d="${roundedTop(x, yTop, barW, h, Math.min(4, h, barW / 2))}" fill="${fill}"/>`
        : `<rect x="${x}" y="${yTop + 2}" width="${barW}" height="${h}" fill="${fill}"/>`);
    });

    // Monatsbeschriftung
    if (i % labelEvery === 0 || i === months.length - 1) {
      const [yy, mm] = m.split('-');
      const label = mm === '01' || i === 0 ? `${MONTHS_SHORT[mm - 1]} ${yy.slice(2)}` : MONTHS_SHORT[mm - 1];
      parts.push(`<text class="axis ${m === selected ? 'sel' : ''}" x="${cx}" y="${H - 8}" text-anchor="middle">${label}</text>`);
    }

    // Unsichtbare Tippfläche: ganze Spalte, größer als die Säule
    parts.push(`<rect class="hit" data-month="${m}" x="${pad.l + band * i}" y="0" width="${band}" height="${H}"
      tabindex="0" role="button" aria-label="${esc(formatMonth(m))}: ${formatEuro(totals[i])}"/>`);
  });

  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img"
    aria-label="Ausgaben pro Monat, gestapelt nach Kategorie">${parts.join('')}</svg>`;
}

/** Rechteck mit abgerundeten oberen Ecken (Datenende), unten gerade an der Grundlinie. */
function roundedTop(x, y, w, h, r) {
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

// ---------- Werte des angetippten Monats ----------

function renderReadout(el, months, visible, hiddenCount) {
  const i = months.indexOf(selected);
  const rows = visible
    .map((s) => ({ s, v: s.values[i] }))
    .filter((d) => d.v > 0);
  const total = rows.reduce((sum, d) => sum + d.v, 0);
  el.innerHTML = `
    <div class="readout-head">
      <span>${esc(formatMonth(selected))}</span>
      <strong>${formatEuro(total)}</strong>
    </div>
    ${rows.length ? rows.map(({ s, v }) => `
      <div class="readout-row">
        <span class="key" style="background:${s.isOther ? HATCH_CSS : s.color}"></span>
        <strong>${formatEuro(v)}</strong>
        <span class="muted">${esc(s.name)}${s.isOther ? ` <small>(${esc(s.members.join(', '))})</small>` : ''}</span>
      </div>`).join('') : '<p class="muted small">Keine Ausgaben in diesem Monat.</p>'}
    ${hiddenCount ? `<p class="muted small">${hiddenCount} ${hiddenCount === 1 ? 'Kategorie' : 'Kategorien'} ausgeblendet, nicht in der Summe.</p>` : ''}
    <p class="muted small">Tippe auf eine Säule, um einen anderen Monat zu sehen.</p>
  `;
}

// ---------- Tabelle (alle Werte, auch ausgeblendete) ----------

function tableHTML(months, series) {
  const totals = months.map((_, i) => series.reduce((sum, s) => sum + s.values[i], 0));
  const head = months.map((m) => {
    const [yy, mm] = m.split('-');
    return `<th>${MONTHS_SHORT[mm - 1]} ${yy.slice(2)}</th>`;
  }).join('');
  const row = (name, values, strong) => `<tr${strong ? ' class="total"' : ''}><th>${esc(name)}</th>${values.map((v) => `<td>${v ? euroShort.format(v / 100) : '–'}</td>`).join('')}</tr>`;
  return `<table>
    <thead><tr><th>€</th>${head}</tr></thead>
    <tbody>
      ${series.map((s) => row(s.name, s.values)).join('')}
      ${row('Gesamt', totals, true)}
    </tbody>
  </table>`;
}
