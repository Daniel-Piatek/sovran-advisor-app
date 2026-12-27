// Emails fill the width there is (2026-12-27, the owner's wish). A newsletter is built around a fixed width, mostly 600 pixels, and stood
// in the middle of a wide page with nothing on either side. Here what holds that width is let go, from the outside in, so its words use
// the whole width; pictures and buttons keep the size they had. Works on the mail's own document in the sealed frame, from outside:
// nothing in the mail runs.

const WIDE = 380;    // narrower than this is a column, a button or a picture, not the page of the mail
const set = (node, styles) => { for (const [name, value] of Object.entries(styles)) node.style.setProperty(name, value, 'important'); };
const says = (node) => node.textContent.replace(/[\s\u00a0\u200b-\u200f\u034f\u00ad\ufeff]+/g, ' ').trim();
const clear = (colour) => colour === 'transparent' || colour.endsWith(', 0)'); // no colour of its own
const width = (node) => node.getBoundingClientRect().width;

// A button: a link on a colour of its own, few words, one or two lines high.
function isButton(node, view) {
  const box = node.getBoundingClientRect();
  if (box.height > 90 || box.height < 16 || !says(node) || says(node).length > 60) return false;
  if (node.localName !== 'a') { // a cell or a table is one only when the link is all it says, and the cell is all its table says
    const links = node.querySelectorAll('a');
    if (links.length !== 1 || says(links[0]) !== says(node) || says(node.closest('table')) !== says(node)) return false;
  }
  const style = view.getComputedStyle(node);
  return (!clear(style.backgroundColor) && style.backgroundColor !== view.getComputedStyle(node.parentElement).backgroundColor) || parseFloat(style.borderTopWidth) > 0;
}

// Something with words or a picture stands beside it: it is one of several columns, and they share the width as the mail says.
function hasNeighbour(node) {
  const mine = node.getBoundingClientRect();
  return [...node.parentElement.children].some((other) => {
    if (other === node) return false;
    const box = other.getBoundingClientRect();
    return box.width > 40 && box.top < mine.bottom - 4 && box.bottom > mine.top + 4 && (box.left >= mine.right - 4 || box.right <= mine.left + 4) && Boolean(says(other) || other.querySelector('img'));
  });
}

export function fillWidth(doc) {
  const view = doc.defaultView;
  const body = doc.body;
  const room = doc.documentElement.clientWidth;
  if (!body || room < WIDE + 100) return false;
  // What keeps its size: pictures, and buttons. One that was as wide as what it stands in stays in the middle.
  const keeps = [...body.querySelectorAll('img')].map((img) => ({ node: img, was: width(img) }));
  const buttons = [...body.querySelectorAll('a, td, table')].filter((n) => isButton(n, view));
  for (const node of buttons) if (!buttons.some((b) => b !== node && b.contains(node))) keeps.push({ node, was: width(node), button: true });
  const inButton = new Set(buttons.flatMap((b) => [b, ...b.querySelectorAll('*')]));
  for (const k of keeps) {
    const holder = k.node.closest('td, div, center, body');
    k.whole = k.node !== holder && k.was > 0 && k.was >= width(holder) * 0.8;
  }

  const wide = [...body.querySelectorAll('table, td, th, div, center, section, article, main, header, footer, p, ul, ol, h1, h2, h3')].filter((n) => !inButton.has(n))
    .map((node) => ({ node, was: width(node), before: width(node.parentElement) })).filter((n) => n.was >= WIDE);
  if (view.getComputedStyle(body).maxWidth !== 'none' || width(body) < room - 60) set(body, { 'max-width': 'none', width: 'auto' });
  for (const { node, was, before } of wide) {
    const grown = width(node.parentElement) - before;
    if (grown < 8 && before - was < 8) continue;          // as wide as what it stands in, and that did not grow
    if (width(node) - was > grown * 0.6 && grown >= 8) continue; // it grew along
    if (hasNeighbour(node)) continue;
    if (node.localName === 'td' || node.localName === 'th') { set(node, { width: '100%', 'max-width': 'none' }); continue; }
    set(node, { 'max-width': 'none', 'min-width': '0' });
    if (width(node) - was > grown * 0.6 && width(node) > was + 4) continue; // only a limit held it
    set(node, { width: '100%', 'box-sizing': 'border-box' });
  }

  for (const { node, was, whole, button } of keeps) {
    if (!was || width(node) <= was + 1) { if (whole && !button) set(node, { display: 'block', 'margin-left': 'auto', 'margin-right': 'auto' }); continue; }
    if (node.localName === 'td' || node.localName === 'th') { set(node.closest('table'), { width: 'auto', 'max-width': `${Math.ceil(was)}px`, 'min-width': `min(100%, ${Math.ceil(was)}px)`, 'margin-left': 'auto', 'margin-right': 'auto' }); continue; }
    set(node, { 'max-width': `min(100%, ${Math.ceil(was)}px)` });
    if (whole || button) set(node, { ...(node.localName === 'table' ? {} : { display: 'block' }), 'margin-left': 'auto', 'margin-right': 'auto' });
  }
  return true;
}

// Words never stand against the edge. A mail with colours of its own from edge to edge (most of it lies in wide coloured parts) has its
// own margins and reaches the edge; every other mail gets the margin that the lines above it have.
export function giveMargin(doc) {
  const { body, defaultView: view } = doc;
  const room = doc.documentElement.clientWidth;
  const coloured = [...body.querySelectorAll('table, td, div, section, center')].filter((n) => {
    const colour = view.getComputedStyle(n).backgroundColor;
    return !clear(colour) && width(n) >= room * 0.8;
  });
  const covered = coloured.filter((n) => !coloured.some((o) => o !== n && o.contains(n))).reduce((sum, n) => sum + n.getBoundingClientRect().height, 0);
  if (covered < body.scrollHeight * 0.5) set(body, { padding: '12px 16px', 'box-sizing': 'border-box' });
}

// Pictures that are held back leave no broken sign and no hole; one that is a link shows its words, so nothing you can press is lost.
export function tidyHeldImages(doc) {
  for (const img of doc.querySelectorAll('img[src="data:,"]')) {
    const words = (img.getAttribute('alt') ?? '').trim();
    if (words && img.closest('a')) { const span = doc.createElement('span'); span.textContent = words; img.replaceWith(span); } else img.remove();
  }
}
