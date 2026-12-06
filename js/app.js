// Einstiegspunkt der App: kümmert sich um die Navigation zwischen den Ansichten.

import * as entryView from './views/entry.js';
import * as listView from './views/list.js';
import * as reportView from './views/report.js';
import * as reviewView from './views/review.js';
import { updateBadge } from './ui.js';
import * as settingsView from './views/settings.js';

const views = {
  entry: { el: document.getElementById('view-entry'), module: entryView },
  list: { el: document.getElementById('view-list'), module: listView },
  review: { el: document.getElementById('view-review'), module: reviewView },
  report: { el: document.getElementById('view-report'), module: reportView },
  settings: { el: document.getElementById('view-settings'), module: settingsView },
};

export function showView(name) {
  for (const [key, view] of Object.entries(views)) {
    view.el.hidden = key !== name;
  }
  document.querySelectorAll('.tabbar button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === name);
  });
  window.scrollTo(0, 0);
  views[name].module.render(views[name].el);
  updateBadge();
}

document.querySelectorAll('.tabbar button').forEach((btn) => {
  btn.addEventListener('click', () => showView(btn.dataset.view));
});

showView('entry');

// Service Worker anmelden: macht die App offline-fähig und installierbar
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('Service Worker:', err));
}

// Den Browser bitten, die Daten dauerhaft aufzubewahren (nicht automatisch löschen)
navigator.storage?.persist?.().catch(() => {});
