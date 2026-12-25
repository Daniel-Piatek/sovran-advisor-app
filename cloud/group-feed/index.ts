// Supabase web function group-feed: the door to Group (module group-feed). Deploy with JWT checking off: each call
// carries a key instead, as "Authorization: Bearer <key>". A student's key is their Sovran Library key (sovran_...);
// D's is a guide key (guide_...); a student's phone has its own (phone_..., Group Circle only). Only the SHA-256 of a key reaches the database, and every rule (which group a
// student sees, who may post announcements, pausing, closing) is in cloud/group-feed.sql, which finds the group from
// the key and never from what the app asks for.
//
// POST {action, ...}            JSON in, JSON out (actions below)
// POST {action:'tell', kind, why, place, context, version}; {action:'tells', status?, before?}; {action:'tell_status', id, status, note?}
//      {action:'tell_reply', id, body} (Daniel or the report's student); {action:'tell_mine'} | {action:'tell_seen', id}
//      (the student's own reports and replies); {action:'tell_ask', id, question} (Daniel asks his Claude)
//      {action:'tell_desk'} | {action:'tell_send', id, body} | {action:'tell_later', id, later} | {action:'tell_approve', problem, yes, words?}
//      | {action:'tell_switch', name, on}   Daniel's student reports desk (cloud/tell-desk.sql)
//      Tell Daniel (cloud/tell-daniel.sql)
// POST {action:'alerts', since?}  what is new for this key since that moment: {now, items} (cloud/group-alerts.sql)
// POST {action:'push_key'} | {action:'push_sub', endpoint, kinds, old?} | {action:'push_state'|'push_take', endpoint}
//      alerts on the phone (cloud/group-push.sql, push.js): a phone keeps its push address, then fetches what waits
// POST {action:'quest_remind', remind, days, times, tz} | {action:'quest_ticked', day, count}   Training Reminders
//      (cloud/quest-remind.sql): a phone keeps its days and times; a STOP Training tick skips that time's reminder
// POST {action:'quest_tick', week, day, practice, count, stop?} | {action:'quest_ticks'}   the rings on Every day, shared by
//      the student's phone and computer (cloud/quest-ticks.sql)
// POST {action:'quest_mark', week, kind: 'film'|'homework', item, done}   a lesson watched to the end, a homework Done
//      | {action:'quest_summary', group}   the guide's read of each student (cloud/quest-summary.sql)
// POST {action:'offer_page'} | {action:'offer_save', step, text, left_out, at} | {action:'offer_reading', step, reading, ai}
//      | {action:'offer_write', step, body} | {action:'offer_seen', step}   Your Offering Unfolds, the student (cloud/offering.sql)
//      Daniel: {action:'offer_desk', group} | {action:'offer_student', student} | {action:'offer_mark', student, step, mark, why}
//      | {action:'offer_tell', student, step, body, wants_answer} | {action:'offer_read', student, step} | {action:'offer_switch', student, on}
// POST {action:'remind_tick'}   the database's own every-minute call (quest-remind-cron.sql): sends what is due
// POST {action:'picture_put', jpeg: <base64>}   a picture the app already shrank; returns {path}
// POST {action:'quest_weeks', group?} | {action:'quest_transcript', number, group?} | {action:'quest_publish', group, number, week}
//      | {action:'quest_links', group?} | {action:'quest_link_set', student, url}   the Sovran Quest shelf (cloud/quest.sql)
// GET  .../group-feed/picture/<group>/<name>.jpg   the picture's bytes, if the key holder may see it
// Pictures live in the private storage bucket group-feed, reached with the service role key the function is given.
import postgres from 'npm:postgres@3.4.5';
import { makeVapid, wake } from './push.js';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 3 });
const STORAGE = `${Deno.env.get('SUPABASE_URL')}/storage/v1/object/group-feed`;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type, authorization' };
const json = (code: number, body: unknown) =>
  new Response(JSON.stringify(body), { status: code, headers: { ...cors, 'content-type': 'application/json' } });
const SUBJECT = 'https://daniel-piatek.github.io/sovran-advisor-app/'; // Sovran Go's own page, named in every wake
const WRITES = new Set(['post', 'comment', 'tell_status', 'tell_reply', 'tell_send']); // after these, phones are looked at straight away
const KEY = /^(sovran|guide|phone)_[A-Za-z0-9_-]{20,200}$/; // phone_: a student's phone (Sovran Go), Group Circle only
// The database's every-minute call for Training Reminders (quest-remind-cron.sql) carries a private key kept only in
// the database's Vault as quest_remind_tick_key (audit S5, 2026-12: before, the call carried a fixed word that is
// public in this repository, so anyone could make the function work). The function reads that same Vault entry over
// its own database connection, so nobody has to copy the key anywhere by hand. Until the Vault has it, the call is
// taken as before, so reminders never stop while it is being set up.
let tick = { hash: '', at: 0 };
async function tickKeyOk(h: string) {
  if (Date.now() - tick.at > 60000) {
    const [row] = await sql`SELECT decrypted_secret AS k FROM vault.decrypted_secrets WHERE name = 'quest_remind_tick_key'`;
    tick = { hash: row?.k ? await sha256Hex(row.k) : '', at: Date.now() };
  }
  return !tick.hash || h === tick.hash;
}
const PATH = /^[A-Z0-9-]{2,20}\/[A-Za-z0-9_-]{22}\.jpg$/;
const MAX_PICTURE = 450000; // the app sends about 200 KB; this leaves room and refuses anything big
const ERRORS: Record<string, [number, string]> = {
  nokey: [401, 'This key is not in a group, or has been switched off.'],
  noname: [409, 'Pick the name your group will see first.'],
  paused: [403, 'Posting is paused for you. Daniel can tell you more.'],
  closed: [403, 'This group has finished. You can still read everything.'],
  guideonly: [403, 'Only Daniel can do that.'],
  notyours: [403, 'You can only change what you wrote.'],
  gone: [404, 'That post is no longer there.'],
  nocomments: [403, 'Questions are turned off for this one.'],
  toomany: [429, 'That’s a lot for one day. Try again tomorrow.'],
  pictures: [400, 'Those pictures can’t go on this post.'],
  group: [400, 'Pick a group.'],
  nostudent: [404, 'No such student.'],
  noproblem: [404, 'That problem is no longer there.'],
  bad: [400, 'That didn’t look right. Check the words and try again.'],
  unknown: [401, 'This Sovran Library key isn’t known, or has been switched off.'],
};

async function sha256Hex(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const id = (x: unknown) => (Number.isSafeInteger(x) && (x as number) > 0 ? (x as number) : null);
const text = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '');
const moment = (x: unknown) => (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}T[0-9:.]+(Z|[+-]\d{2}:?\d{2})$/.test(x) && x.length <= 40 ? x : null);
const day = (x: unknown) => (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : null);
const paths = (x: unknown) => (Array.isArray(x) ? x.filter((p) => typeof p === 'string' && PATH.test(p)).slice(0, 4) : []);
const name22 = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '').slice(0, 22);

function answer(r: any) {
  if (r && typeof r === 'object' && r.error) { const [code, message] = ERRORS[r.error] ?? [400, 'That didn’t work.']; return json(code, { error: message, code: r.error }); }
  return json(200, r);
}

// The sending key pair, made the first time it is needed and kept in the database.
async function vapid() {
  let [row] = await sql`SELECT public_key, private_jwk FROM group_feed.push_vapid`;
  if (!row) {
    const made = await makeVapid();
    await sql`INSERT INTO group_feed.push_vapid (public_key, private_jwk) VALUES (${made.public_key}, ${sql.json(made.private_jwk)}) ON CONFLICT DO NOTHING`;
    [row] = await sql`SELECT public_key, private_jwk FROM group_feed.push_vapid`;
  }
  return row;
}

// Wakes the phones that have something new (group_feed.push_run decides, and keeps what they will fetch).
async function pushRun(force: boolean) {
  try {
    const keys = await vapid();
    const due = await sql`SELECT sub_id, endpoint FROM group_feed.push_run(${force})`;
    for (const { sub_id, endpoint } of due) {
      const how = await wake(endpoint, keys, SUBJECT);
      await sql`SELECT group_feed.push_result(${sub_id}, ${how === 'sent' ? null : how === 'gone'})`;
    }
  } catch { /* the next call tries again */ }
}
// Training Reminders whose time has come (cloud/quest-remind.sql). Before that file is run, there is nothing to do.
async function remindRun() {
  try {
    const keys = await vapid();
    const due = await sql`SELECT sub_id, endpoint FROM group_feed.quest_remind_run()`;
    for (const { sub_id, endpoint } of due) {
      const how = await wake(endpoint, keys, SUBJECT);
      await sql`SELECT group_feed.push_result(${sub_id}, ${how === 'sent' ? null : how === 'gone'})`;
    }
  } catch { /* the next minute tries again */ }
}
const DAYS = (x: unknown) => (Array.isArray(x) ? x.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).slice(0, 7) : []);
const TIMES = (x: unknown) => (Array.isArray(x) ? x.filter((t) => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t)).slice(0, 5) : []);
const ZONE = (x: unknown) => (typeof x === 'string' && /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(x) && x.length <= 60 ? x : 'Europe/Athens');
const later = (work: Promise<unknown>) => { const rt = (globalThis as any).EdgeRuntime; if (rt?.waitUntil) rt.waitUntil(work); };
const endpoint = (x: unknown) => (typeof x === 'string' && x.startsWith('https://') && x.length <= 1000 ? x : null);

async function removePictures(list: string[]) {
  if (!list.length) return;
  await fetch(STORAGE, { method: 'DELETE', headers: { authorization: `Bearer ${SERVICE}`, 'content-type': 'application/json' }, body: JSON.stringify({ prefixes: list }) }).catch(() => {});
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const auth = req.headers.get('authorization') ?? '';
  const key = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!KEY.test(key)) return json(401, { error: 'Send your key.' });
  const h = await sha256Hex(key);
  try {
    if (req.method === 'GET') {
      const m = new URL(req.url).pathname.match(/\/picture\/([A-Z0-9-]{2,20}\/[A-Za-z0-9_-]{22}\.jpg)$/);
      if (!m) return json(404, { error: 'Not found.' });
      const [{ ok }] = await sql`SELECT group_feed.picture_ok(${h}, ${m[1]}) AS ok`;
      if (!ok) return json(404, { error: 'Not found.' });
      const got = await fetch(`${STORAGE}/${m[1]}`, { headers: { authorization: `Bearer ${SERVICE}` } });
      if (!got.ok) return json(404, { error: 'Not found.' });
      // A picture never changes once kept, so the app keeps its own copy and asks only once.
      return new Response(got.body, { status: 200, headers: { ...cors, 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable' } });
    }
    if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
    let msg: any;
    try { msg = JSON.parse(await req.text()); } catch { return json(400, { error: 'Not valid JSON' }); }
    if (typeof msg !== 'object' || msg === null) return json(400, { error: 'Not valid JSON' });
    if (msg.action === 'remind_tick') {
      if (!(await tickKeyOk(h))) return json(401, { error: 'Send your key.' });
      await remindRun();
      return json(200, { ok: true });
    }
    const res = await act(h, msg);
    later(pushRun(WRITES.has(msg.action) && res.ok));
    return res;
  } catch {
    return json(500, { error: 'Group had a problem. Try again in a minute.' });
  }
});

async function act(h: string, msg: any): Promise<Response> {
    const one = async (q: Promise<any>) => answer((await q)[0].r);
    switch (msg.action) {
      case 'latest': return one(sql`SELECT group_feed.latest(${h}) AS r`);
      // what is new for this key since a moment (cloud/group-alerts.sql), for the app's alerts
      case 'alerts': return one(sql`SELECT group_feed.alerts(${h}, ${moment(msg.since)}::timestamptz) AS r`);
      case 'read': return one(sql`SELECT group_feed.read(${h}, ${text(msg.tab, 8)}, ${text(msg.group, 20) || null}, ${id(msg.before)}, ${id(msg.limit) ?? 20}) AS r`);
      // the student's computer registers its phone's key (only with the library key itself; null takes it away)
      case 'phone_key': return one(sql`SELECT group_feed.phone_key(${h}, ${typeof msg.phone_hash === 'string' && /^[0-9a-f]{64}$/.test(msg.phone_hash) ? msg.phone_hash : null}) AS r`);
      case 'set_name': return one(sql`SELECT group_feed.set_name(${h}, ${text(msg.name, 80)}) AS r`);
      case 'post': return one(sql`SELECT group_feed.post(${h}, ${text(msg.tab, 8)}, ${text(msg.kind, 20) || null}, ${text(msg.group, 20) || null},
        ${text(msg.body, 5001)}, ${paths(msg.pictures)}::text[], ${day(msg.due_on)}::date, ${msg.comments_on === false ? false : true}) AS r`);
      case 'edit_post': return one(sql`SELECT group_feed.edit_post(${h}, ${id(msg.id)}, ${text(msg.body, 5001)}, ${paths(msg.pictures)}::text[],
        ${day(msg.due_on)}::date, ${typeof msg.comments_on === 'boolean' ? msg.comments_on : null}) AS r`);
      case 'delete_post': {
        const [{ r }] = await sql`SELECT group_feed.delete_post(${h}, ${id(msg.id)}) AS r`;
        if (!r.error) await removePictures(r.pictures ?? []);
        return answer({ deleted: r.deleted, error: r.error });
      }
      case 'comment': return one(sql`SELECT group_feed.comment(${h}, ${id(msg.post)}, ${text(msg.body, 2001)}, ${msg.reply_to == null ? null : id(msg.reply_to)}::bigint) AS r`);
      case 'edit_comment': return one(sql`SELECT group_feed.edit_comment(${h}, ${id(msg.id)}, ${text(msg.body, 2001)}) AS r`);
      case 'delete_comment': return one(sql`SELECT group_feed.delete_comment(${h}, ${id(msg.id)}) AS r`);
      case 'like': return one(sql`SELECT group_feed.like(${h}, ${id(msg.post)}, ${msg.on !== false}) AS r`);
      case 'done': return one(sql`SELECT group_feed.mark_done(${h}, ${id(msg.post)}, ${msg.on !== false}) AS r`);
      case 'flag': return one(sql`SELECT group_feed.flag(${h}, ${id(msg.post)}, ${id(msg.comment)}) AS r`);
      case 'picture_put': {
        const b64 = text(msg.jpeg, MAX_PICTURE * 2);
        let bytes: Uint8Array;
        try { bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)); } catch { return answer({ error: 'bad' }); }
        if (bytes.length < 100 || bytes.length > MAX_PICTURE || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return answer({ error: 'bad' });
        const [{ r }] = await sql`SELECT group_feed.picture_slot(${h}, ${name22()}, ${text(msg.group, 20) || null}) AS r`;
        if (r.error) return answer(r);
        const put = await fetch(`${STORAGE}/${r.path}`, { method: 'POST', headers: { authorization: `Bearer ${SERVICE}`, 'content-type': 'image/jpeg', 'x-upsert': 'false' }, body: bytes });
        if (!put.ok) return json(502, { error: 'The picture could not be kept. Try again in a minute.' });
        return one(sql`SELECT group_feed.picture_kept(${h}, ${r.path}, ${bytes.length}) AS r`);
      }
      // the guide only (the database refuses anyone else)
      case 'hide': return one(sql`SELECT group_feed.hide(${h}, ${msg.what === 'comment' ? 'comment' : 'post'}, ${id(msg.id)}, ${msg.on !== false}) AS r`);
      case 'flags': return one(sql`SELECT group_feed.flags_open(${h}) AS r`);
      case 'flags_clear': return one(sql`SELECT group_feed.flags_clear(${h}, ${id(msg.post)}, ${id(msg.comment)}) AS r`);
      case 'groups': return one(sql`SELECT group_feed.groups_list(${h}) AS r`);
      case 'quest_weeks': return one(sql`SELECT group_feed.quest_weeks(${h}, ${text(msg.group, 20) || null}) AS r`);
      case 'quest_transcript': return one(sql`SELECT group_feed.quest_transcript(${h}, ${Number.isInteger(msg.number) ? msg.number : -1}, ${text(msg.group, 20) || null}) AS r`);
      case 'quest_publish': {
        const week = msg.week && typeof msg.week === 'object' && !Array.isArray(msg.week) ? msg.week : null;
        const n = Number(msg.number);
        if (!week || !Number.isInteger(n) || JSON.stringify(week).length > 600000) return json(400, { error: 'That week isn’t right.' });
        return one(sql`SELECT group_feed.quest_publish(${h}, ${text(msg.group, 20)}, ${n}, ${sql.json(week)}) AS r`);
      }
      case 'quest_links': return one(sql`SELECT group_feed.quest_links(${h}, ${text(msg.group, 20) || null}) AS r`);
      case 'quest_link_set': return one(sql`SELECT group_feed.quest_link_set(${h}, ${text(msg.student, 40)}, ${text(msg.url, 2001)}) AS r`);
      // Tell Daniel (cloud/tell-daniel.sql): a student sends one; the guide reads the list and marks each one
      case 'tell': {
        const context = msg.context && typeof msg.context === 'object' && !Array.isArray(msg.context) ? msg.context : {};
        return one(sql`SELECT tell_daniel.tell(${h}, ${text(msg.kind, 20)}, ${text(msg.why, 4001)}, ${text(msg.place, 20)}, ${sql.json(context)}, ${text(msg.version, 80) || null}) AS r`);
      }
      case 'tells': return one(sql`SELECT tell_daniel.list(${h}, ${['new', 'digging', 'done'].includes(msg.status) ? msg.status : null}, ${id(msg.before)}) AS r`);
      case 'tell_status': return one(sql`SELECT tell_daniel.set_status(${h}, ${id(msg.id)}, ${text(msg.status, 10)}, ${text(msg.note, 4001) || null}) AS r`);
      // replies on a report, both ways, and Daniel's question to his Claude (2026-11-24, cloud/tell-daniel.sql)
      case 'tell_reply': return one(sql`SELECT tell_daniel.reply(${h}, ${id(msg.id)}, ${text(msg.body, 4001)}) AS r`);
      case 'tell_mine': return one(sql`SELECT tell_daniel.mine(${h}) AS r`);
      case 'tell_seen': return one(sql`SELECT tell_daniel.seen(${h}, ${id(msg.id)}) AS r`);
      case 'tell_ask': return one(sql`SELECT tell_daniel.ask_claude(${h}, ${id(msg.id)}, ${text(msg.question, 4001)}) AS r`);
      // Daniel's student reports desk (2026-12-14, cloud/tell-desk.sql): everything at once, and his buttons
      case 'tell_desk': return one(sql`SELECT tell_daniel.desk(${h}) AS r`);
      case 'tell_send': return one(sql`SELECT tell_daniel.send(${h}, ${id(msg.id)}, ${text(msg.body, 4001)}) AS r`);
      case 'tell_later': return one(sql`SELECT tell_daniel.later(${h}, ${id(msg.id)}, ${msg.later !== false}) AS r`);
      case 'tell_approve': return one(sql`SELECT tell_daniel.approve(${h}, ${id(msg.problem)}, ${msg.yes === true}, ${text(msg.words, 600) || null}) AS r`);
      case 'tell_switch': return one(sql`SELECT tell_daniel.switch(${h}, ${text(msg.name, 20)}, ${msg.on === true}) AS r`);
      case 'manage': return one(sql`SELECT group_feed.manage(${h}, ${text(msg.what, 20)}, ${text(msg.student, 40) || null}, ${text(msg.value, 80) || null}) AS r`);
      // alerts on the phone (cloud/group-push.sql): only a phone's own key keeps a push address
      case 'push_key': return json(200, { key: (await vapid()).public_key });
      case 'push_sub': return one(sql`SELECT group_feed.push_sub(${h}, ${endpoint(msg.endpoint)}, ${Array.isArray(msg.kinds) ? msg.kinds.filter((k: unknown) => typeof k === 'string').slice(0, 10) : []}::text[], ${endpoint(msg.old)}) AS r`);
      case 'push_state': return one(sql`SELECT group_feed.push_state(${h}, ${endpoint(msg.endpoint) ?? ''}) AS r`);
      case 'push_take': return one(sql`SELECT group_feed.push_take(${h}, ${endpoint(msg.endpoint) ?? ''}) AS r`);
      // Training Reminders (cloud/quest-remind.sql)
      case 'quest_remind': return one(sql`SELECT group_feed.quest_remind_set(${h}, ${msg.remind !== false}, ${DAYS(msg.days)}::int[], ${TIMES(msg.times)}::text[], ${ZONE(msg.tz)}) AS r`);
      case 'quest_ticked': return one(sql`SELECT group_feed.quest_ticked(${h}, ${day(msg.day)}::date, ${Number.isInteger(msg.count) ? msg.count : -1}) AS r`);
      // Every day's rings, shared by phone and computer (cloud/quest-ticks.sql)
      case 'quest_tick': return one(sql`SELECT group_feed.quest_tick_set(${h}, ${text(msg.week, 40)}, ${day(msg.day)}::date, ${text(msg.practice, 80)},
        ${Number.isInteger(msg.count) ? msg.count : -1}, ${msg.stop === true}) AS r`);
      case 'quest_ticks': return one(sql`SELECT group_feed.quest_ticks_get(${h}) AS r`);
      // Daniel's summary of each student (cloud/quest-summary.sql): lessons watched and homework Done, then the guide's read
      case 'quest_mark': return one(sql`SELECT group_feed.quest_mark_set(${h}, ${text(msg.week, 40)}, ${text(msg.kind, 10)}, ${text(msg.item, 80)},
        ${typeof msg.done === 'boolean' ? msg.done : null}) AS r`);
      case 'quest_summary': return one(sql`SELECT group_feed.quest_summary(${h}, ${text(msg.group, 20)}) AS r`);
      // Your Offering Unfolds, the Destiny Quest (cloud/offering.sql)
      case 'offer_page': return one(sql`SELECT offering.for_student(${h}) AS r`);
      case 'offer_save': return one(sql`SELECT offering.save(${h}, ${id(msg.step)}::int, ${typeof msg.text === 'string' ? text(msg.text, 4001) : null}, ${msg.left_out === true}, ${moment(msg.at)}::timestamptz) AS r`);
      case 'offer_reading': return one(sql`SELECT offering.reading(${h}, ${id(msg.step)}::int, ${msg.reading && typeof msg.reading === 'object' ? sql.json(msg.reading) : null}::jsonb, ${text(msg.ai, 20)}) AS r`);
      case 'offer_write': return one(sql`SELECT offering.write(${h}, ${id(msg.step)}::int, ${text(msg.body, 4001)}) AS r`);
      case 'offer_seen': return one(sql`SELECT offering.seen(${h}, ${id(msg.step)}::int) AS r`);
      case 'offer_desk': return one(sql`SELECT offering.desk(${h}, ${text(msg.group, 20)}) AS r`);
      case 'offer_student': return one(sql`SELECT offering.student(${h}, ${text(msg.student, 60)}) AS r`);
      case 'offer_mark': return one(sql`SELECT offering.mark(${h}, ${text(msg.student, 60)}, ${id(msg.step)}::int, ${typeof msg.mark === 'string' ? msg.mark.slice(0, 10) : null}, ${text(msg.why, 2000)}) AS r`);
      case 'offer_tell': return one(sql`SELECT offering.tell(${h}, ${text(msg.student, 60)}, ${id(msg.step)}::int, ${text(msg.body, 4001)}, ${msg.wants_answer === true}) AS r`);
      case 'offer_read': return one(sql`SELECT offering.guide_seen(${h}, ${text(msg.student, 60)}, ${id(msg.step)}::int) AS r`);
      case 'offer_switch': return one(sql`SELECT offering.switch(${h}, ${text(msg.student, 60)}, ${typeof msg.on === 'boolean' ? msg.on : null}) AS r`);
      default: return json(400, { error: `Unknown action: ${msg.action}` });
    }
}
