// Where the Notes and Journal screens of go Sovran (read.js) get their words. The screens only ever call the five
// questions below, so they do not care where the words come from: today that is the cloud copy of Daniel's own
// Notes and Journal (cloudSource); later a student's phone can be given another source of the same shape (their own
// computer, or a sealed copy on their shelf), and only this file changes, never the screens.
//
// A source answers:
//   status()               { notes, days, copied_at }                      (or throws)
//   notes({ q, offset })   { notes: [{ id, title, changed }], total, more, copied_at }
//   note(id)               { note: { id, title, changed, html }, copied_at }
//   days({ at, before })   { days: [{ day, entries, preview }], more, copied_at }
//   day(day)               { day, prev, next, entries: [{ id, written_at, title, html }], copied_at }
// It throws an Error with .closed = true when this phone may not read (then the screens are not offered at all),
// and with .gone = true when one thing is not there; any other throw means no connection.

// The cloud door (APP Daniel's scripts/cloud/go-sovran-read). It opens only for the phone whose box Daniel's own app
// names in the hourly copy, so on a student's phone it always says closed and nothing is shown.
export const READ_URL = 'https://lpqzqnmwsxnojvpcqwiy.supabase.co/functions/v1/go-sovran-read';

export function cloudSource({ link, fetcher = (...a) => fetch(...a), url = READ_URL, wait = 15000 }) {
  const ask = async (action, extra = {}) => {
    let res;
    try {
      // text/plain, as the drop box is called, so the browser sends it straight away with no extra question first.
      res = await fetcher(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ action, box: link.box, drop: link.drop, ...extra }),
        signal: AbortSignal.timeout(wait) });
    } catch { throw new Error('No connection.'); }
    if (res.ok) return res.json();
    throw Object.assign(new Error(res.status === 404 ? 'Not found.' : 'Not open.'), { closed: res.status === 403 || res.status === 401, gone: res.status === 404 });
  };
  return {
    name: 'cloud',
    status: () => ask('status'),
    notes: ({ q = '', offset = 0 } = {}) => ask('notes', { q: String(q).slice(0, 200), offset }),
    note: (id) => ask('note', { id: String(id) }),
    days: ({ at, before } = {}) => ask('days', { ...(at ? { at } : {}), ...(before ? { before } : {}) }),
    day: (day) => ask('day', { day }),
  };
}

// Whether to offer Notes and Journal on the first screen, remembered on the phone so they show without signal.
// Open: kept until the source says closed. Closed: asked again after six hours (a phone that was just linked, or a
// copy that has not yet named this phone, finds out within the day), so a student's phone asks rarely.
export const READ_STATE = 'sovran.phone.read';
export const ASK_CLOSED_AFTER = 6 * 3600_000;
export async function checkOpen({ source, store, now = Date.now() }) {
  let kept = null;
  try { kept = JSON.parse(store.get(READ_STATE) ?? 'null'); } catch { kept = null; }
  if (kept && kept.open === false && now - (kept.at ?? 0) < ASK_CLOSED_AFTER) return { open: false };
  try {
    const status = await source.status();
    store.set(READ_STATE, JSON.stringify({ open: true, at: now }));
    return { open: true, status };
  } catch (err) {
    if (err.closed || err.gone) { store.set(READ_STATE, JSON.stringify({ open: false, at: now })); return { open: false }; }
    return { open: kept?.open === true, offline: true }; // no connection: as it was last time
  }
}
