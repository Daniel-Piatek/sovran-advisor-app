// Reads the words of one file with macOS itself (Documents and finances, myICOR advanced/paperwork/2). Run by doc-read.js as
//   osascript -l JavaScript scripts/read-text.js <file>
// It is JavaScript for Automation (JXA), not Node: it talks to PDFKit and Vision, which come with macOS, so nothing is
// installed and nothing leaves the computer. A PDF with its own text layer gives that text; a scanned PDF (no text layer)
// and a picture are read by text recognition, page by page (at most 20 pages). The first line of the answer says how:
// "pdf-text" or "ocr"; the words follow. On a problem it writes the reason and ends with an error.
// With --pages after the file (file-words.js: a note of a file's words, D 14 Dec 2026), the pages of a PDF are kept apart
// by a form feed (\f), so the note can give each page its own heading.

ObjC.import('Foundation');
ObjC.import('AppKit');
ObjC.import('PDFKit');
ObjC.import('Vision');

const MAX_PAGES = 20;

function recognise(handler) {
  const request = $.VNRecognizeTextRequest.alloc.init;
  request.recognitionLevel = 0; // accurate
  request.usesLanguageCorrection = true;
  if (request.respondsToSelector('setAutomaticallyDetectsLanguage:')) request.automaticallyDetectsLanguage = true;
  const error = Ref();
  if (!handler.performRequestsError($([request]), error)) throw new Error('Text recognition could not read it.');
  const results = request.results;
  const lines = [];
  for (let i = 0; i < results.count; i++) {
    const best = results.objectAtIndex(i).topCandidates(1);
    if (best.count) lines.push(ObjC.unwrap(best.objectAtIndex(0).string));
  }
  return lines.join('\n');
}

function pageImage(page) {
  const box = page.boundsForBox(0); // the media box
  const scale = 2.5; // enough pixels for small print
  const image = page.thumbnailOfSizeForBox($.NSMakeSize(box.size.width * scale, box.size.height * scale), 0);
  const rep = $.NSBitmapImageRep.imageRepWithData(image.TIFFRepresentation);
  return rep.CGImage;
}

function run(argv) {
  const file = argv[0];
  if (!file) throw new Error('Say which file to read.');
  const apart = argv[1] === '--pages';
  const url = $.NSURL.fileURLWithPath(file);
  if (/\.pdf$/i.test(file)) {
    const doc = $.PDFDocument.alloc.initWithURL(url);
    if (!doc || doc.isNil()) throw new Error('Not a PDF, or a damaged one.');
    const own = doc.string && !doc.string.isNil() ? ObjC.unwrap(doc.string) : '';
    if (own.replace(/\s+/g, '').length >= 40) {
      if (!apart) return `pdf-text\n${own}`;
      const each = [];
      for (let i = 0; i < doc.pageCount; i++) {
        const page = doc.pageAtIndex(i).string;
        each.push(page && !page.isNil() ? ObjC.unwrap(page) : '');
      }
      return `pdf-text\n${each.join('\f')}`;
    }
    const pages = [];
    for (let i = 0; i < Math.min(doc.pageCount, MAX_PAGES); i++) {
      pages.push(recognise($.VNImageRequestHandler.alloc.initWithCGImageOptions(pageImage(doc.pageAtIndex(i)), $({}))));
    }
    return `ocr\n${pages.join(apart ? '\f' : '\n\n')}`;
  }
  return `ocr\n${recognise($.VNImageRequestHandler.alloc.initWithURLOptions(url, $({})))}`;
}
