// A stand-in for the Mac's own reader (scripts/read-text.js) in tests: a "PDF" or "picture" is a text file with any name;
// its words are its content (a form feed, \f, keeps pages apart). A file whose content starts with UNREADABLE can't be read,
// like a blank or blurred page. A name ending in .pdf whose content starts with SCAN is read as a scan.
import fs from 'node:fs';

const file = process.argv[2];
const content = fs.readFileSync(file, 'utf8');
if (content.startsWith('UNREADABLE')) {
  process.stderr.write('Error: Text recognition could not read it.\n');
  process.exit(1);
}
const scan = !/\.pdf$/i.test(file) || content.startsWith('SCAN');
process.stdout.write(`${scan ? 'ocr' : 'pdf-text'}\n${content.replace(/^SCAN\n?/, '')}`);
