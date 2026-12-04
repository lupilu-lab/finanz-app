// Einstiegspunkt der App: kümmert sich um die Navigation zwischen den Ansichten.

const views = {
  entry: { el: document.getElementById('view-entry'), render: (el) => { el.innerHTML = '<h1>Eintragen</h1>'; } },
  list: { el: document.getElementById('view-list'), render: (el) => { el.innerHTML = '<h1>Liste</h1>'; } },
  settings: { el: document.getElementById('view-settings'), render: (el) => { el.innerHTML = '<h1>Einstellungen</h1>'; } },
};

export function showView(name) {
  for (const [key, view] of Object.entries(views)) {
    view.el.hidden = key !== name;
  }
  document.querySelectorAll('.tabbar button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === name);
  });
  views[name].render(views[name].el);
  window.scrollTo(0, 0);
}

document.querySelectorAll('.tabbar button').forEach((btn) => {
  btn.addEventListener('click', () => showView(btn.dataset.view));
});

showView('entry');
