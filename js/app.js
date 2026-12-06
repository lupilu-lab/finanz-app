// Einstiegspunkt der App: kümmert sich um die Navigation zwischen den Ansichten.

import * as entryView from './views/entry.js';
import * as listView from './views/list.js';
import * as reportView from './views/report.js';
import * as reviewView from './views/review.js';
import { updateBadge, showToast } from './ui.js';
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
  const hadController = !!navigator.serviceWorker.controller;

  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      // Auf dem iPhone wird die App selten neu gestartet, meist nur aus dem Hintergrund geholt.
      // Darum auch beim Zurückkehren in die App nach einer neuen Version suchen.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
    })
    .catch((err) => console.warn('Service Worker:', err));

  // Neue Version ist aktiv → neu laden, damit sie sofort sichtbar ist.
  // Aber nicht mitten in einer Eingabe: dann nur einen Hinweis zeigen.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return; // allererste Installation, nichts zu tun
    const busy = document.querySelector('dialog[open]')
      || document.querySelector('#amount')?.value
      || document.querySelector('#note')?.value;
    if (busy) {
      showToast('Neue App-Version verfügbar', {
        actionLabel: 'Neu laden', onAction: () => location.reload(), duration: 15000,
      });
    } else {
      location.reload();
    }
  });
}

// Den Browser bitten, die Daten dauerhaft aufzubewahren (nicht automatisch löschen)
navigator.storage?.persist?.().catch(() => {});
