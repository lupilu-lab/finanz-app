// Einstiegspunkt der App: kümmert sich um die Navigation zwischen den Ansichten.

import * as entryView from './views/entry.js';
import * as listView from './views/list.js';

const placeholder = (title) => ({ render: (el) => { el.innerHTML = `<h1>${title}</h1>`; } });

const views = {
  entry: { el: document.getElementById('view-entry'), module: entryView },
  list: { el: document.getElementById('view-list'), module: listView },
  settings: { el: document.getElementById('view-settings'), module: placeholder('Einstellungen') },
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
}

document.querySelectorAll('.tabbar button').forEach((btn) => {
  btn.addEventListener('click', () => showView(btn.dataset.view));
});

showView('entry');
