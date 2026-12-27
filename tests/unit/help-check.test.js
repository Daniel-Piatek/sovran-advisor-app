// The check that a changed screen has its help page changed with it (scripts/help-check.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { helpGaps, unknownWords, SAID_SO } from '../../scripts/help-check.js';

const docs = [{ id: 'mail', markdown: 'x `public/mail-app.js`' }, { id: 'tasks', markdown: '`public/tasks.js`' }];

test('a changed screen needs its page changed too; a file no page names is only mentioned; shared files are left to the eye', () => {
  assert.deepEqual(helpGaps(['public/mail-app.js', 'public/new.js', 'public/ui.js', 'server.js'], docs), { missing: [{ file: 'public/mail-app.js', pages: ['mail'] }], unnamed: ['public/new.js'] });
  assert.deepEqual(helpGaps(['public/mail-app.js', 'docs/mail.md'], docs).missing, []);
  assert.deepEqual(helpGaps(['public/mail-app.js', 'docs/tasks.md'], docs).missing.length, 1);
});

test('bold words the app does not hold are found, curly quotes or not; how it works is left out', () => {
  assert.deepEqual(unknownWords('**New email**, **Google’s own**, **Old button**.\n## How it works\n**Other**', "'New email' 'Google\\'s own'"), ['Old button']);
});

test('a commit can say that nothing changes for the reader, with its reason', () => {
  assert.ok(SAID_SO.test('Faster list\n\nHelp pages: nothing to change, only the speed'));
  assert.ok(!SAID_SO.test('Help pages: nothing to change'));
});
