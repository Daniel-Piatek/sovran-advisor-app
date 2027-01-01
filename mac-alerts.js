// Reminders on the Mac itself (2027-01-01, D: "reminders ... even when the app is closed"). The app's own notice
// (public/reminders.js) shows only while a page of the app is open. This one runs in the background app, which keeps
// running after the browser is closed, and tells macOS, so the reminder comes in the corner of the screen like any
// other notification, whatever is open. Each reminder is told once at its time, and once more after each Snooze
// (reminders.told_at). Only on the Mac, only for the real app (port 3300 here, started in server.js), and only while
// Tasks in depth is on, the same as the app's own notice. Snooze and Done stay in the app.

import { execFile } from 'node:child_process';
import { localMinute } from './tasks.js';

const MOST_AT_ONCE = 3; // after sleep many may be due: three, and one line for the rest

// osascript with the words as arguments, never pasted into the script, so no task's words can change what it runs.
const SCRIPT = [
  'on run argv',
  'display notification (item 2 of argv) with title (item 1 of argv) sound name "Glass"',
  'end run',
];
export function macNotify(title, body) {
  return new Promise((resolve) => {
    execFile('/usr/bin/osascript', [...SCRIPT.flatMap((line) => ['-e', line]), title, body], { timeout: 10_000 }, () => resolve());
  });
}

// The reminders whose time (or snooze) has come and that the Mac has not been told of at that time yet.
export function untoldReminders(db, at = localMinute()) {
  return db.prepare(`SELECT r.id, coalesce(r.snoozed_until, r.at) AS due_at, t.text
    FROM reminders r JOIN tasks t ON t.id = r.task_id
    WHERE r.state = 'waiting' AND r.deleted_at IS NULL AND t.deleted_at IS NULL AND t.done = 0
      AND coalesce(r.snoozed_until, r.at) <= ? AND (r.told_at IS NULL OR r.told_at < coalesce(r.snoozed_until, r.at))
    ORDER BY due_at`).all(at).map((row) => ({ ...row }));
}

// One round: tells the Mac of what is new, and marks it told. notify(title, body) is macNotify, or a stand-in in tests.
export async function tellMac(db, { notify = macNotify, at = localMinute() } = {}) {
  const found = untoldReminders(db, at);
  const mark = db.prepare('UPDATE reminders SET told_at = ? WHERE id = ?');
  for (const r of found) mark.run(r.due_at, r.id);
  for (const r of found.slice(0, MOST_AT_ONCE)) await notify('Sovran Central reminder', r.text);
  if (found.length > MOST_AT_ONCE) await notify('APP Daniel reminders', `${found.length - MOST_AT_ONCE} more. Open APP Daniel to see them.`);
  return found.length;
}

// Every half minute while the app runs. isOn: Tasks in depth is on.
export function startMacAlerts(db, { every = 30_000, isOn = () => true, notify = macNotify } = {}) {
  if (!every) return { stop() {} };
  let busy = false;
  const round = async () => {
    if (busy || !isOn()) return;
    busy = true;
    try { await tellMac(db, { notify }); } catch { /* the next round tries again */ } finally { busy = false; }
  };
  const timer = setInterval(round, every);
  round();
  return { stop() { clearInterval(timer); } };
}
