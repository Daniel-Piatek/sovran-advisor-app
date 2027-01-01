import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { Buffer } from 'node:buffer';
import MarkdownIt from 'markdown-it';
import pdfmake from 'pdfmake';
import fonts from 'pdfmake/fonts/Roboto.js';
import { cleanName } from './files.js';

const formats = new Map([
  ['txt', 'text/plain; charset=utf-8'],
  ['md', 'text/markdown; charset=utf-8'],
  ['pdf', 'application/pdf'],
]);
const maxBytes = 10 * 1024 * 1024;
const formatOf = (name) => path.extname(name).slice(1).toLowerCase();
const markdown = new MarkdownIt({ html: false }).enable('table');
const fail = (status, message) => Object.assign(new Error(message), { status });
const fontPaths = new Set(Object.values(fonts.Roboto));
pdfmake.addFonts(fonts);
pdfmake.setUrlAccessPolicy(() => false);
pdfmake.setLocalAccessPolicy((file) => fontPaths.has(file));

export const exportTool = {
  name: 'export_chat_file',
  description: 'Create a downloadable TXT, Markdown or PDF in the current chat, only when the owner asks for a file. Supply the complete document as Markdown and a short filename. Set to_downloads only if the current request explicitly asks to put it in Downloads. The app supplies the attachment and reports where it was saved.',
  inputSchema: {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'Short filename, optionally without the extension.' },
      format: { type: 'string', enum: ['txt', 'md', 'pdf'] },
      content: { type: 'string', description: 'Complete document in Markdown.' },
      to_downloads: { type: 'boolean' },
    },
    required: ['name', 'format', 'content'],
  },
};

export function exportSettings(db) {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'assistant.direct_downloads' AND deleted_at IS NULL").get();
  return { enabled: row?.value === 'true', computer: os.hostname() };
}

export function setExportSettings(db, enabled) {
  if (typeof enabled !== 'boolean') throw fail(400, 'Choose whether to allow direct saves.');
  const now = new Date().toISOString();
  db.prepare("INSERT INTO settings (id, created_at, updated_at, key, value) VALUES (?, ?, ?, 'assistant.direct_downloads', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, deleted_at = NULL")
    .run(randomUUID(), now, now, JSON.stringify(enabled));
  return exportSettings(db);
}

function exportName(name, format) {
  let base = cleanName(name).replace(/\.(txt|md|pdf)$/i, '').replace(/[<>:"|?*]/g, '-').replace(/^[ .]+|[ .]+$/g, '').slice(0, 100);
  if (!base) base = 'Sovran Advisor export';
  if (/^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i.test(base)) base = '_' + base;
  return base + '.' + format;
}

function printableInline(children) {
  let link = null;
  let words = '';
  for (const token of children) {
    if (token.type === 'link_open') link = { href: token.attrGet('href'), start: words.length };
    else if (token.type === 'link_close' && link) {
      if (link.href && link.href !== words.slice(link.start)) words += ' (' + link.href + ')';
      link = null;
    } else words += ['hardbreak', 'softbreak'].includes(token.type) ? '\n' : token.content;
  }
  return words;
}

function printableBlocks(content) {
  const blocks = [];
  let depth = 0;
  let heading = false;
  let listItem = '';
  let tableRow = null;
  const lists = [];
  for (const token of markdown.parse(content, {})) {
    switch (token.type) {
      case 'heading_open': heading = true; break;
      case 'heading_close': heading = false; break;
      case 'bullet_list_open': lists.push(null); break;
      case 'ordered_list_open': lists.push(Number(token.attrGet('start') || 1)); break;
      case 'bullet_list_close':
      case 'ordered_list_close': lists.pop(); break;
      case 'blockquote_open': depth++; break;
      case 'blockquote_close': depth--; break;
      case 'list_item_open': {
        const last = lists.length - 1;
        listItem = lists[last] === null ? '• ' : lists[last]++ + '. ';
        break;
      }
      case 'list_item_close': listItem = ''; break;
      case 'tr_open': tableRow = []; break;
      case 'tr_close':
        blocks.push({ text: tableRow.join('  |  '), margin: [0, 0, 0, 4] });
        tableRow = null;
        break;
      case 'fence':
      case 'code_block': blocks.push({ text: token.content.trimEnd(), fontSize: 9, margin: [12, 0, 0, 8] }); break;
      case 'inline': {
        const words = printableInline(token.children);
        if (tableRow) tableRow.push(words);
        else blocks.push({ text: listItem + words, bold: heading, fontSize: heading ? 15 : 11, margin: [Math.max(0, lists.length - 1 + depth) * 14, 0, 0, heading ? 7 : 6] });
        listItem = '';
        break;
      }
    }
  }
  return blocks;
}

function downloadsDirectory() {
  if (process.platform === 'win32') {
    // Windows records redirected Downloads folders per user. Query the fixed known-folder ID.
    try {
      const result = execFileSync('reg.exe', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders', '/v', '{374DE290-123F-4565-9164-39C4925E467B}'], {
        encoding: 'utf8', windowsHide: true, timeout: 2000, stdio: ['ignore', 'pipe', 'ignore'],
      });
      const value = /^[ \t]*\{374DE290-123F-4565-9164-39C4925E467B\}[ \t]+REG_(?:EXPAND_)?SZ[ \t]+(.+)$/im.exec(result)?.[1]?.trim();
      if (value) return value.replace(/%([^%]+)%/g, (original, key) => process.env[key] ?? original);
    } catch { /* Windows uses the default when no redirection is recorded. */ }
  }
  return path.join(os.homedir(), 'Downloads');
}

function saveCopy(directory, name, bytes) {
  if (!path.isAbsolute(directory) || !fs.statSync(directory).isDirectory()) throw new Error('Downloads is unavailable.');
  const extension = path.extname(name);
  for (let index = 0; index < 1000; index++) {
    const chosen = index ? name.slice(0, -extension.length) + ' (' + (index + 1) + ')' + extension : name;
    const target = path.join(directory, chosen);
    let descriptor;
    try { descriptor = fs.openSync(target, 'wx', 0o600); }
    catch (error) { if (error.code === 'EEXIST') continue; throw error; }
    try { fs.writeFileSync(descriptor, bytes); }
    catch (error) { fs.closeSync(descriptor); fs.rmSync(target, { force: true }); throw error; }
    fs.closeSync(descriptor);
    return chosen;
  }
  throw new Error('Downloads has too many copies with this name.');
}

export async function makeChatExport(db, request, run) {
  const { name, format, content, to_downloads: wantsCopy } = request;
  if (!run?.recordExport) throw fail(403, 'You can export only during an active Sovran Advisor reply.');
  if (typeof name !== 'string' || !formats.has(format) || typeof content !== 'string' || !content.trim() || content.length > 200_000) {
    throw fail(400, 'Give a filename, a supported format (txt, md, or pdf), and up to 200,000 characters of text.');
  }
  const file = exportName(name, format);
  const blocks = format === 'md' ? null : printableBlocks(content);
  const bytes = format === 'pdf'
    ? await pdfmake.createPdf({
      info: { title: file.slice(0, -4) }, content: blocks.length ? blocks : [{ text: content }],
      pageMargins: [52, 48, 52, 48], defaultStyle: { font: 'Roboto', fontSize: 11, lineHeight: 1.18 },
    }).getBuffer()
    : Buffer.from(format === 'md' ? content : blocks.length ? blocks.map((block) => block.text).join('\n\n') + '\n' : content);
  if (bytes.length > maxBytes) throw fail(413, 'The exported file is too large.');

  const artifact = { id: randomUUID(), file, savedAs: null, computer: null };
  run.recordExport(artifact, bytes);
  if (wantsCopy === true && run.requestedDownloads && exportSettings(db).enabled) {
    try {
      artifact.savedAs = saveCopy(run.downloadsDirectory ? run.downloadsDirectory() : downloadsDirectory(), file, bytes);
      artifact.computer = os.hostname();
    } catch { artifact.saveError = 'Could not save to Downloads. Use the Download button.'; }
  } else if (wantsCopy === true) {
    artifact.saveError = 'Use the Download button. Direct saves require a request to save to Downloads and the opt-in setting.';
  }
  run.finishExport(artifact);
  return JSON.stringify({ file, saved_to_downloads: artifact.savedAs, computer: artifact.computer, message: artifact.saveError ?? 'The file is available in the chat’s Download button.' });
}

export function explicitlyRequestsDownloads(words) {
  const destination = /\b(?:to|in|into|under)\s+(?:(?:my|the|this|your)\s+)?downloads\b/i;
  const declined = /\b(?:do not|don['’]t|never|without|avoid)\b[^.!?\n]*\bdownloads\b/i;
  return destination.test(words) && !declined.test(words);
}

export function writeChatExport(dataDir, artifact, bytes) {
  const directory = path.join(dataDir, 'assistant-exports');
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(directory, artifact.id), bytes, { flag: 'wx', mode: 0o600 });
}

export function readChatExport(db, dataDir, messageId, index) {
  const record = db.prepare("SELECT m.steps, c.folder FROM chat_messages m JOIN conversations c ON m.conversation_id = c.id WHERE m.id = ? AND m.role = 'assistant' AND m.deleted_at IS NULL AND c.deleted_at IS NULL").get(messageId);
  const step = record && JSON.parse(record.steps)[index];
  if (step?.state !== 'done' || typeof step.file !== 'string') return null;
  const type = formats.get(formatOf(step.file));
  if (!type) return null;
  const name = cleanName(step.file).toWellFormed();
  const managed = step.tool === 'export_chat_file';
  const base = path.join(fs.realpathSync(dataDir), managed ? 'assistant-exports' : record.folder);
  const target = managed ? step.export?.id : step.file;
  if (typeof target !== 'string' || (managed && !/^[0-9a-f-]{36}$/.test(target)) || path.isAbsolute(target)) return null;
  try {
    const source = path.resolve(base, target);
    if (!source.startsWith(base + path.sep) || fs.realpathSync(source) !== source) return null;
    const stat = fs.statSync(source);
    if (!stat.isFile() || stat.size > maxBytes) return null;
    return { name, type, bytes: fs.readFileSync(source) };
  } catch { return null; }
}
