// The splash screen shows on a fresh open only (once for each time the app is opened, not on a reload), and a tap
// skips it. This runs before the page is drawn, so a reload never flashes it. Without this file the splash still
// leaves by itself: phone.css fades it out.
(() => {
  const KEY = 'sovran.phone.splash-seen';
  let seen = false;
  try { seen = sessionStorage.getItem(KEY) === '1'; sessionStorage.setItem(KEY, '1'); } catch { /* private browsing: it shows each time */ }
  if (seen) { document.documentElement.classList.add('no-splash'); return; }
  addEventListener('DOMContentLoaded', () => {
    const splash = document.getElementById('splash');
    if (!splash) return;
    const leave = () => splash.remove();
    splash.addEventListener('pointerdown', leave, { once: true });
    splash.addEventListener('animationend', (event) => { if (event.animationName === 'splash-out') leave(); });
  });
})();
