import { el } from './ui.js';
import { framePolicy, cleanForFrame } from './mail-safety.js';
import { fillWidth, giveMargin, tidyHeldImages } from './mail-fill.js';

// The Sealed frame (Mail 7): a mail's own html shown with no permissions at all. Its scripts never run (no script permission, and a
// content policy that allows none); nothing is fetched from the network unless `images` says the sender's images may load; a
// link opens only after you press it, in a new tab, never inside the frame. The one thing the frame allows is that this page reads
// its height and handles its links: with no script permission nothing in it can run, with that allowed or not.
// fill: a mail built around a fixed width uses the whole width there is (mail-fill.js).
export function sealedFrame(html, { images = false, fill = false, onLink = (href) => window.open(href, '_blank', 'noopener,noreferrer') } = {}) {
  const frame = el('iframe', { class: 'sealed-frame', title: 'The mail', sandbox: 'allow-same-origin', referrerpolicy: 'no-referrer', loading: 'eager' });
  frame.srcdoc = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${framePolicy(images)}"><base target="_blank"><style>html{overflow-y:hidden}body{font:14px/1.44 sans-serif;margin:0;overflow-wrap:anywhere}img{max-width:100%;height:auto}</style>${cleanForFrame(html, { images })}`;
  frame.addEventListener('load', () => {
    const doc = frame.contentDocument;
    if (!doc?.body) return;
    if (!images) tidyHeldImages(doc);
    let filled = fill && fillWidth(doc);
    if (fill) giveMargin(doc);
    // As high as the mail is: the page scrolls, never the frame. Measured again when its width changes and when a picture has come.
    const measure = () => {
      const scroller = frame.closest('.mail-reader-col');
      const at = scroller?.scrollTop;
      frame.style.height = '80px';
      const need = doc.documentElement.scrollHeight;
      const across = doc.documentElement.scrollWidth > doc.documentElement.clientWidth ? 17 : 0; // room for the bar that scrolls sideways
      if (need > frame.clientHeight) frame.style.height = `${Math.min(60_000, need + across + 1)}px`;
      if (scroller) scroller.scrollTop = at;
    };
    measure();
    let last = frame.clientWidth;
    new ResizeObserver(() => {
      if (!frame.isConnected || frame.clientWidth === last) return;
      last = frame.clientWidth;
      if (fill && !filled) filled = fillWidth(doc);
      measure();
    }).observe(frame);
    doc.addEventListener('load', measure, true); // a picture
    doc.addEventListener('click', (event) => {
      const a = event.target.closest?.('a[href]');
      if (!a) return;
      event.preventDefault();
      if (/^https?:\/\//i.test(a.href)) onLink(a.href);
    });
  });
  return frame;
}
