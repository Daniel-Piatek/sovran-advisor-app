// Which names from People a piece of text carries (D, 13 Dec 2026: a search sent to the Sovran Library may carry the
// student's own words, never a name). Whole names and first names of three letters or more, matched as whole words,
// in any case. Used to flag a Library search (assistant.js); it never stops one.

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const textsOf = (value) => (typeof value === 'string' ? [value]
  : Array.isArray(value) ? value.flatMap(textsOf)
    : value && typeof value === 'object' ? Object.values(value).flatMap(textsOf) : []);

export function namesIn(db, input) {
  const text = textsOf(input).join('\n');
  if (!text.trim()) return [];
  const rows = db.prepare('SELECT name FROM people WHERE deleted_at IS NULL AND merged_into IS NULL').all();
  const found = new Set();
  for (const { name } of rows) {
    const whole = String(name ?? '').replace(/\s+/g, ' ').trim();
    if (!whole) continue;
    const first = whole.split(' ')[0];
    for (const words of new Set([whole, first])) {
      if (words.length < 3) continue;
      if (new RegExp(`(?<![\\p{L}\\p{N}])${escape(words)}(?![\\p{L}\\p{N}])`, 'iu').test(text)) { found.add(words === first ? first : whole); break; }
    }
  }
  return [...found];
}
