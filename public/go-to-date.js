// Go to a date (2026-12-01, the owner's wish: "I was just trying to go back to January 1, 2023,
// and had to scroll through monthly"). What is typed in the Journal's "Go to a date" box is read
// here as a day, YYYY-MM-DD, or null when it is not a date yet.
//
// It reads, for example: 1 Jan 2023 · January 1, 2023 · Jan 1 2023 · 2023-01-01 · 1/1/2023 ·
// 1.1.23 · Jan 2023 (the 1st) · 2023 (1 January) · 1 Jan (this year) · today · yesterday.
// Numbers only (1/2/2023): the day and month go in the order this computer writes dates.
// No outside parts, so the same file works in the page and in the tests.

const pad = (n) => String(n).padStart(2, '0');
const dayText = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// "jan", "january", "sept": the month's number, 1 to 12.
function monthOf(word) {
  const w = word.toLowerCase().replace(/\.$/, '');
  if (w.length < 3) return null;
  const i = MONTHS.findIndex((m) => w.startsWith(m) || (w === 'sept' && m === 'sep'));
  if (i < 0) return null;
  const full = new Date(2000, i, 1).toLocaleDateString('en', { month: 'long' }).toLowerCase();
  return full.startsWith(w) || w === 'sept' ? i + 1 : null;
}

// A real day of the calendar (no 31 February).
function real(y, m, d) {
  if (!(y >= 1 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? dayText(y, m, d) : null;
}

// 23 → 2023; 99 → 1999 (a two-figure year more than a year ahead is the century before).
function fullYear(text, now) {
  const n = Number(text);
  if (text.length === 4) return n;
  if (text.length !== 2) return null;
  const year = 2000 + n;
  return year > now.getFullYear() + 1 ? year - 100 : year;
}

// Whether this computer writes the day before the month (1/2/2023 = 1 February).
export function dayComesFirst(locale) {
  const parts = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts(new Date(2023, 0, 2));
  return parts.findIndex((p) => p.type === 'day') < parts.findIndex((p) => p.type === 'month');
}

export function readDate(input, { now = new Date(), dayFirst = dayComesFirst() } = {}) {
  const text = String(input ?? '').trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/,/g, ' ').replace(/\s+/g, ' ');
  if (!text) return null;
  const shift = (n) => { const d = new Date(now); d.setDate(d.getDate() + n); return dayText(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
  if (text === 'today') return shift(0);
  if (text === 'yesterday') return shift(-1);
  if (text === 'tomorrow') return shift(1);

  // Numbers only: 2023-01-01, 2023/1/1, 1/1/2023, 1.1.23, 1-1-2023.
  let m = text.match(/^(\d{4})[-/. ](\d{1,2})[-/. ](\d{1,2})$/);
  if (m) return real(Number(m[1]), Number(m[2]), Number(m[3]));
  m = text.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2}|\d{4})$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    const year = fullYear(m[3], now);
    return dayFirst ? real(year, b, a) : real(year, a, b);
  }
  // A year alone: its first day.
  if (/^\d{4}$/.test(text)) return real(Number(text), 1, 1);
  // A month and a year in numbers: 2023-01 or 1/2023.
  m = text.match(/^(\d{4})[-/.](\d{1,2})$/);
  if (m) return real(Number(m[1]), Number(m[2]), 1);
  m = text.match(/^(\d{1,2})[-/.](\d{4})$/);
  if (m) return real(Number(m[2]), Number(m[1]), 1);

  // Words: a month's name with a day and/or a year, in any order (1 Jan 2023, January 1 2023, Jan 2023, 1 Jan).
  const words = text.split(/[ /.-]+/).filter(Boolean);
  if (words.length < 2 || words.length > 3) return null;
  let month = null; const numbers = [];
  for (const word of words) {
    if (/^\d+$/.test(word)) { numbers.push(word); continue; }
    const found = monthOf(word);
    if (!found || month) return null;
    month = found;
  }
  if (!month) return null;
  const days = numbers.filter((n) => n.length <= 2 && Number(n) <= 31);
  const years = numbers.filter((n) => n.length === 4);
  if (numbers.length === 1) {
    if (years.length) return real(Number(years[0]), month, 1); // Jan 2023
    return real(now.getFullYear(), month, Number(numbers[0])); // 1 Jan
  }
  if (years.length === 1 && days.length === 1) return real(Number(years[0]), month, Number(days[0]));
  // 1 Jan 23: the first number is the day, the last the year.
  if (numbers.length === 2 && numbers.every((n) => n.length <= 2)) return real(fullYear(numbers[1], now), month, Number(numbers[0]));
  return null;
}
