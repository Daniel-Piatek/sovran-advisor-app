// A step of the Destiny Quest may have a small table to fill in (the step's `table`, from the cloud: { title, help, columns,
// rows, notes? }). `notes` is the name of one free field under it, which stays with the student and never goes into the choice. Its fields are kept with the student's other answers. When the choice is saved, what stands in them goes into
// the choice's own text, under the words, so that the later steps, the Advisor and every earlier version have it; and it
// is taken out again for the box. Used by the page (offering.js here), and by this computer's side of it (../offering.js).
//
//   Words of the choice
//
//   First column
//   First row: a few words
//   Second row: a few words

const list = (value) => (Array.isArray(value) ? value : []);
const oneLine = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
export const cellId = (n, row, column) => `table-${n}-${row}-${column}`;
export const tableNotesId = (n) => `table-${n}-notes`;
export const hasTable = (step) => list(step?.table?.columns).length > 0 && list(step?.table?.rows).length > 0;
export const cellsOf = (step, answers) => (hasTable(step) ? step.table.rows.map((_, r) => step.table.columns.map((__, c) => oneLine(answers?.[cellId(step.n, r, c)]))) : []);

export function withTable(step, words, answers) {
  const cells = cellsOf(step, answers);
  const parts = hasTable(step) ? step.table.columns.map((name, c) => [name, ...step.table.rows.flatMap((row, r) => (cells[r][c] ? [`${row}: ${cells[r][c]}`] : []))]).filter((part) => part.length > 1) : [];
  return [words.trim(), ...parts.map((part) => part.join('\n'))].join('\n\n');
}

// → { words, answers: { the field's id: its words } or null when the text has no table }
export function splitTable(step, text) {
  const blocks = String(text ?? '').split(/\n{2,}/);
  const answers = {};
  while (hasTable(step) && blocks.length) {
    const [name, ...rest] = blocks.at(-1).trim().split('\n');
    const c = step.table.columns.indexOf(name.trim());
    const found = rest.map((line) => { const r = step.table.rows.findIndex((row) => line.startsWith(`${row}:`)); return r < 0 ? null : [cellId(step.n, r, c), oneLine(line.slice(step.table.rows[r].length + 1))]; });
    if (c < 0 || !found.length || found.includes(null)) break;
    Object.assign(answers, Object.fromEntries(found));
    blocks.pop();
  }
  return Object.keys(answers).length ? { words: blocks.join('\n\n').trimEnd(), answers } : { words: String(text ?? ''), answers: null };
}
