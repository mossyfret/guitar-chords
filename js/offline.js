import { h } from './dom.js';

// Registers the offline copy, and offers a reload when a newer version has been fetched.
export function goOffline() {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  const updating = Boolean(sw.controller);
  sw.addEventListener('controllerchange', () => {
    if (!updating || document.querySelector('.update')) return;
    document.body.append(h('div', { class: 'update', role: 'status' }, 'New version ready.',
      h('button', { onclick: () => location.reload() }, 'Reload')));
  });
  sw.register('sw.js').then((reg) => {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg?.update().catch(() => {});
    });
  }).catch(() => {}); // the app still works online
}
