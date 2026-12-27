// The addresses an account sends from (schema 88, 2026-12-27). Gmail can let one account send as several addresses, each with its own
// name (Gmail › Settings › Accounts › Send mail as). They are read from Gmail and kept with the account, so an email from here has the
// same address and name as one from Gmail. Nothing is ever changed in Gmail; an account that isn't read has only its own address.

import { client, canRead } from './gmail.js';

const list = (text) => { try { const v = JSON.parse(text); return Array.isArray(v) ? v : []; } catch { return []; } };
const fail = (status, message) => Object.assign(new Error(message), { status });

// [{ email, name, main }], the one Gmail itself starts with first.
export function addressesOf(account) {
  const known = list(account?.addresses);
  return known.length ? known : [{ email: String(account?.email ?? '').toLowerCase(), name: '', main: true }];
}
const accountOf = (db, id) => db.prepare('SELECT * FROM mail_accounts WHERE id = ?').get(id);

// Every address that is you, small letters: a mail from one of them is not an answer, and Reply all leaves them out.
export function yourAddresses(db, accountId) {
  const account = accountOf(db, accountId);
  return [...new Set([String(account?.email ?? '').toLowerCase(), ...addressesOf(account).map((a) => a.email)])];
}

export async function readAddresses(db, keyStore, { env = process.env, fetcher = fetch } = {}) {
  for (const account of db.prepare('SELECT * FROM mail_accounts WHERE deleted_at IS NULL').all()) {
    if (!canRead(db, account.id)) continue;
    try {
      const { sendAs = [] } = await client(db, keyStore, account.google_account_id, { env, fetcher, why: 'Reading which addresses you send from' }).get('/settings/sendAs');
      const found = sendAs.filter((s) => s.sendAsEmail && (s.isPrimary || !s.verificationStatus || s.verificationStatus === 'accepted')) // one that waits for its confirmation can't send yet
        .map((s) => ({ email: String(s.sendAsEmail).toLowerCase(), name: String(s.displayName ?? '').replace(/\s+/g, ' ').trim(), main: s.isDefault === true }))
        .sort((a, b) => b.main - a.main);
      if (found.length) db.prepare('UPDATE mail_accounts SET addresses = ? WHERE id = ?').run(JSON.stringify(found), account.id);
    } catch { /* what was known stays */ }
  }
}

// The address a mail leaves from: the one chosen; for an answer, the one of yours the mail came to; else the one Gmail starts with.
export function fromFor(db, accountId, { chosen = '', threadId = null, messageId = '' } = {}) {
  const addresses = addressesOf(accountOf(db, accountId));
  const wanted = String(chosen ?? '').trim().toLowerCase();
  if (wanted) {
    const found = addresses.find((a) => a.email === wanted);
    if (!found) throw fail(400, `Gmail doesn’t let this account send as ${wanted.slice(0, 80)}.`);
    return found;
  }
  if (threadId && addresses.length > 1) {
    const rows = db.prepare(`SELECT from_email, to_addrs, cc_addrs FROM mail_messages WHERE thread_id = ? AND deleted_at IS NULL ${messageId ? 'AND id = ?' : ''} ORDER BY sent_at DESC, rowid DESC`).all(threadId, ...(messageId ? [messageId] : []));
    for (const m of rows) {
      const there = [m.from_email, ...list(m.to_addrs).map((a) => a.email), ...list(m.cc_addrs).map((a) => a.email)].map((e) => String(e ?? '').toLowerCase());
      const found = addresses.find((a) => there.includes(a.email));
      if (found) return found;
    }
  }
  return addresses[0];
}
