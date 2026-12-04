// Kleine Bausteine für die Oberfläche, die mehrere Ansichten brauchen.

const toastEl = document.getElementById('toast');
let toastTimer = null;

/**
 * Zeigt unten eine kurze Meldung an, optional mit einem Knopf (z. B. "Rückgängig").
 */
export function showToast(message, { actionLabel, onAction, duration = 4000 } = {}) {
  clearTimeout(toastTimer);
  toastEl.innerHTML = '';
  const msg = document.createElement('span');
  msg.className = 'msg';
  msg.textContent = message;
  toastEl.append(msg);
  if (actionLabel) {
    const btn = document.createElement('button');
    btn.textContent = actionLabel;
    btn.addEventListener('click', () => {
      hideToast();
      onAction();
    });
    toastEl.append(btn);
  }
  toastEl.hidden = false;
  toastTimer = setTimeout(hideToast, duration);
}

export function hideToast() {
  clearTimeout(toastTimer);
  toastEl.hidden = true;
}
