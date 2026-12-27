// Puts the saved Light/Dark choice on the page before anything is drawn, so a dark
// page never flashes light first. The switch itself is in app.js.
try {
  if (localStorage.getItem('notes.theme') === 'dark') document.documentElement.dataset.theme = 'dark';
} catch { /* the browser won't say: stay light */ }
// The menu, closed the last time: closed from the start.
try {
  if (localStorage.getItem('sidebar.closed') === '1') document.documentElement.dataset.menu = 'closed';
} catch { /* the menu starts open */ }
// Its size (public/page-size.js), also from the start, so nothing jumps.
try {
  const size = localStorage.getItem('sidebar.size');
  if (['0.8', '0.9', '1.15', '1.3'].includes(size)) document.documentElement.style.setProperty('--menu-size', size);
} catch { /* its normal size */ }
