// The short words on the Notes and Journal screens of go Sovran (read.js): dates, times and counts, one fact each.
// Kept apart from the screens so they can be tested without a browser. Day and month are written the go Sovran way
// ("2 Dec", "Wednesday 2 December"); a time follows the phone's own clock (12 or 24 hours).

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY = /^(\d{4})-(\d\d)-(\d\d)$/;
const two = (n) => String(n).padStart(2, '0');

// A day as the copy keeps it (YYYY-MM-DD, the day it was written on) is a calendar day, not a moment: read at noon.
export const parseDay = (day) => { const m = DAY.exec(String(day ?? '')); return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) : null; };
export const dayOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const isDay = (day) => { const d = parseDay(day); return !!d && dayOf(d) === day; };

const sameYear = (d, now) => d.getFullYear() === now.getFullYear();
// "2 Dec"; another year adds it: "2 Dec 2025".
export function dayShort(day, now = new Date()) {
  const d = parseDay(day);
  if (!d) return '';
  return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}${sameYear(d, now) ? '' : ` ${d.getFullYear()}`}`;
}
// "Wed 2 Dec" (a row in the Journal; the month label above it gives the year).
export function dayRow(day) {
  const d = parseDay(day);
  return d ? `${DAYS[d.getDay()].slice(0, 3)} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}` : '';
}
// "Wednesday 2 December"; another year adds it.
export function dayLong(day, now = new Date()) {
  const d = parseDay(day);
  return d ? `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}${sameYear(d, now) ? '' : ` ${d.getFullYear()}`}` : '';
}
// "December 2026": the label over each month in the Journal.
export const monthLabel = (day) => { const d = parseDay(day); return d ? `${MONTHS[d.getMonth()]} ${d.getFullYear()}` : ''; };

// A moment (ISO, as the copy keeps it) as the phone's clock shows it: "3:30 PM" or "15:30".
export function clock(iso, locale) {
  const t = new Date(iso ?? '');
  return Number.isNaN(t.getTime()) ? '' : t.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
}
// The quiet line on every screen: when the copy that is shown was made. "Copied at 3:30 PM" today,
// "Copied yesterday at 3:30 PM", else "Copied 1 Dec at 3:30 PM". Nothing when the time is not known.
export function copiedLine(iso, now = new Date(), locale) {
  const t = new Date(iso ?? '');
  if (Number.isNaN(t.getTime())) return '';
  const today = dayOf(now);
  const yesterday = dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12));
  const day = dayOf(t);
  const when = day === today ? '' : day === yesterday ? ' yesterday' : ` ${dayShort(day, now)}`;
  return `Copied${when} at ${clock(iso, locale)}`;
}
// Under a note: "Changed 1 Dec" in the list, "Changed 1 Dec · 4:15 PM" on the note itself.
export function changedLine(iso, { withTime = false, now = new Date(), locale } = {}) {
  const t = new Date(iso ?? '');
  if (Number.isNaN(t.getTime())) return '';
  return `Changed ${dayShort(dayOf(t), now)}${withTime ? ` · ${clock(iso, locale)}` : ''}`;
}
export const entriesLine = (n) => `${n} ${n === 1 ? 'entry' : 'entries'}`;
export const notesLine = (n) => `${Number(n).toLocaleString('en-US')} ${n === 1 ? 'note' : 'notes'}`;
export const foundLine = (n, more) => (n ? `${more ? `More than ${n}` : n} found` : 'Nothing found');
