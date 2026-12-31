// Run after the app has stopped and the new files are in place (INSTALL.md, updating by hand). It names the first
// database step this copy's database ran differently from the step listed in db-steps.json, or says all is well.
// Even a read-only SQLite connection can create -wal and -shm files, so open only a temporary copy.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { unverifiedStep } from '../db.js';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(root, 'data');
function checkCopy(published) {
  const source = path.join(dataDir, 'app.db');
  if (!fs.existsSync(source)) return null; // never started: no database yet, so nothing can clash
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sovran-steps-'));
  try {
    const copy = path.join(dir, 'app.db');
    fs.copyFileSync(source, copy, fs.constants.COPYFILE_FICLONE);
    if (fs.existsSync(source + '-wal')) fs.copyFileSync(source + '-wal', copy + '-wal');
    const db = new DatabaseSync(copy, { readOnly: true });
    try { return unverifiedStep(db, published); } finally { db.close(); }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

const file = path.join(root, 'db-steps.json');
const published = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
const step = Object.keys(published).length ? checkCopy(published) : null;
console.log(step ? `Stopped at database step ${step}.` : 'Database steps are OK.');
if (step) process.exitCode = 1;
