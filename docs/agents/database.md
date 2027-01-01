# The database: every table and the file that works with it

Read this before you change this part of the app. The rules for all work are in `AGENTS.md`.

- Every table is in one file, `schema.sql`: one table per kind of thing kept, all with the same base columns (`id` a UUID, `created_at`, `updated_at`, `deleted_at`, `origin`: typed, captured, imported or assistant). Tables so far (`captures.snoozed_until`, schema 29, is when a snoozed capture comes back; `captures.world` inner or outer, and `link_url` / `link_title`, schema 30): `notes` (each with at most one home in My Life, `home_id`),

`tasks` (`tasks.js`: one row per task line `- [ ] words @YYYY-MM-DD ~10m` in a note, entry, person's or company's notes, made again from the text on every save and matched to its line by its words, plus tasks of their own (`source_kind` own); done, date and estimate of a line live in the line, flag (must/like, never a priority), home, repeat and `start_day` (schema 90, 2027-01-01: the day to begin it; `due` is then its finish day) on the row) and `reminders` (an alarm at a time on a task, never a task of its own; `told_at`, schema 90: when `mac-alerts.js` last told the Mac of it),

`events` (`events.js`: your own events, `starts_at`/`ends_at` as local YYYY-MM-DDTHH:MM; never tasks),

`blocks` and `settings` (`planner.js`: the Planner's time blocks, which hold tasks and never go on the Calendar, and its settings with their defaults; a task's place in its day is `plan_part` and `block_id` on its row),

`highlights` and `planning` (`planner.js`: each day's one Highlight; where Weekly and Daily Planning were left, one row a week or day; a Weekly Goal is `goal_week` on the task, the Monday of its week),

`timeline.js` (the Timeline, advanced/people/2-3: no table of its own, one query per kind over notes, journal entries, finished tasks, own events and captures, put in one stream; `about` person or company narrows it by the links table),

`interactions` (`interactions.js`, advanced/people/4: a log line, kind and `happened_at` and one sentence; who it was with is a link row, `from_kind` interaction, never a column; schema 32),

`reconnect.js` (a reconnect rhythm, advanced/people/5: `people.cadence_days` 7, 14, 21, 30 or 90 or null, schema 33; last in touch is worked out from logged interactions, never kept; the Reconnect list and Remind me as a task),

`import-contacts.js` (bring your contacts in, advanced/people/6: a vCard or CSV read into people and companies, `people.source_key` (schema 34) with a unique index, matched by key then email, imported rows have `origin` imported; the page reads the file and sends its text; a dry run says what it would do),

`merge-people.js` (one person, two entries, advanced/people/7: possible duplicates by name keys and shared emails, `mergePeople` rewrites the text links and moves log lines and task mentions in one transaction, the other row gets `merged_into` and a `merge_record` of what moved so Restore undoes it, schema 35; "Not the same person" is a `people.not_duplicates` setting),

`google.js` (Google, the Mail module, advanced/mail/1: `google_accounts` and `google_log`, schema 38; one Google sign-in per account with the owner's own client; the tokens and the client's secret are kept only in the system's key store, the macOS Keychain, through the `security` command on its standard input: never in the database, `data/`, a page, a prompt, a log or a commit, and never read, printed or asked for by the agent; a permission is a switch that asks Google only the first time; every use is logged in `google_log`; tests use `tests/fake-google.js` and a folder key store, `GOOGLE_KEY_STORE_DIR`),

`capture-devices.js` (Capture from anywhere, advanced/tasks/6: `capture_devices`, `captures.device_id`, schema 41; `POST /capture` takes a capture from outside with a device token in `X-Capture-Token`; each device's token is kept only in the system's key store (service "APP Daniel · Capture", tests use a folder), shown once when made, never in the database, a log or a commit, and the agent never reads or asks for one; revoking forgets it; the address closes when Tasks in depth is off),

Writing 8 (schema 58): `ink_strokes` (`ink.js`): the pen on a board. A stroke is a row with `points` JSON `[x, y, pressure, ms since the stroke began]` (a mouse presses at 0.5), kept as drawn; `public/ink.js` draws each as one filled outline wider where the pressure is higher, in an svg layer over the cards (pointer events only while the Pen tool is on); To text renders the strokes not yet read as a PNG in the page, sends it (`POST /api/boards/:id/ink-to-text`) and the server writes it as `handwriting.png` in a new chat's own folder and asks your assistant (the owner's `claude` command, never a key) to read it with its Read tool; the answer becomes an ordinary text item on the board, the strokes get `faded` and `text_item_id` and are never deleted, nothing read leaves the ink as it was, and an edit to the words is never overwritten by a later reading; a board can lie on a page (`boards.background_*`: a kept picture or PDF, by its sha256); the stand-in assistant checks that a PNG is there and answers a fixed word.

Writing 9 (schema 57): `import-notes.js`: Settings › Import reads an Obsidian folder (the page reads each .md and sends `{ path, text }`; hidden folders such as .obsidian and non-Markdown files are left out; at most 5000 files and 3.5M characters a run) and a Day One export (a JSON of entries): every imported note or entry has origin `imported` and a `source_key` (`obsidian:<path in the vault>`, `dayone:<uuid>`, unique), so a second run finds it and adds nothing, and a note that was deleted is still found and does not come back; `notes.imported_at` is when it came in, a note whose `updated_at` is later is the owner's own and is only counted as kept, never touched; `[[Title]]`, `[[Title|words]]` and `[[Title#Heading]]` between the notes of the vault become links `[words](/notes/<id>)` (rows in links, not an edit of the owner's); a dry run says what it would do and changes nothing; every run is a row in `import_runs` and shown as an Import report; Day One entries land on the day in the time zone they were written in; the source files are never written to, and tests and the demo use made-up files only.

Writing 6 (schema 55) and 7 (schema 56): `boards` and `board_items` (`boards.js`): a board is rows, cards, text and arrows on a canvas 1200 by 700 units drawn by `public/board.js` and scaled to its page (a card is moved with the pointer and saved; the Arrow tool joins two cards); a card can point at a note, a person or a task (`ref_table`, `ref_id`) and is then read live from that row every time, never copied; a board sits in a note as a line that is a link to `/boards/<id>` (the editor's `board_block`; the Whiteboard item of the slash menu makes it) and opens large at `/boards/:id`; `board_read` and `board_draw` are your assistant's two tools, offered only while the module is on: reading is free, drawing is a card of kind `board_draw` that follows the “Change a note or a task” switch (asks first by default), draws items with origin assistant (a dashed outline and a tag) and the card's id as `change_id`, and Undo deletes every item of that one change.

Writing 5 (schema 54): a save from the note page says which version its text started from (`base_version`, the `seq`; the page gets it with `GET /api/notes/:id?version=1`); if the note moved on since, `merge.js` merges three ways line by line (`merge3`: a line one side changed takes that change, the same change on both is one, a line both changed differently is a clash, and changes on lines right next to each other are a clash, as in git) into ONE new version labelled Merged; in a clash the winning side's words stay in the note (your typing; for an assistant card that waited, the note's words) and the other side's lines and whole text are kept in `note_clashes` until `POST /api/clashes/:id/resolve` (mine | theirs | both, each one more version, even when no word changes); the next message to your assistant carries “Note from the app” lines saying which side won (once, not shown as written by the owner); an assistant card whose note moved on is merged the same way instead of refused (only while the module is on); the page sends only title, body and home from the client, never an author.

Writing 4 (schema 53): `note_versions` (`versions.js`): every save of a note (a new note, a change of title or text, quick capture adding to it, your assistant's edit with `author` assistant) is one more version with its `seq`, whole text, author and `label` (Restored from version 2), written in the same step as the save (`updateNote` is one savepoint), only while the module is on; the list of a note whose versions were not kept starts with its present text; two versions are compared word by word (`diffWords`, removed words first, then added); Restore is an ordinary save with a label, never over a version.

Writing 3 (schema 52): `comments` (`comments.js`): a comment on the quoted words of a note (`anchor` and which `occurrence` of them, so text added above never moves it; found again by `public/comment-marks.js`, which draws the dotted underline and offers the Comment button), threads by `parent_id`, `author` me or assistant,

`resolved_at`, and `ask` ('' | later | asked | answered): Ask my assistant now starts a turn in a new chat (`POST /api/comments/:id/ask`) that answers with the `reply_to_comment` tool, signed as the assistant; Later puts it on the list `list_comments` reads (a resolved comment is not on it); both tools only while the module is on; the note's text is never touched; the threads sit under the text (the note page has no right pane).

Writing 2 (schema 51): a link to one bullet is `((bullet id))` in the text, an inline `block_ref` in the editor, and a row in `links` with `to_kind` note, `to_id` the note the bullet lives in and `target_block_id` the bullet (made again from the text on every save, once per bullet, never to the same note, never to a bullet that is not there); alone in its line it is drawn as an embed (the bullet and what is under it, from `GET /api/bullets/:id` every time, never a copy; a gone passage answers `{ removed: true }` and reads “Removed passage”); `(( ` in the editor opens the menu of bullets; a bullet that is linked says Used in N places. With the module off the address stays plain text. `blocks.js` (Writing and thinking, advanced/writing/1, schema 50: `bullets`, the course's blocks table under another name because `blocks` is the Planner's time blocks; one row per list item of a note with `parent_id`, `position`,

`ord` (reading order), `depth`, `text` and `folded`; the note's Markdown stays the one truth and the rows are made again from it on every save, an edited or moved bullet keeping its id, a bullet that is gone marked deleted; folding lives on the row and on the editor's list item (`folded`, never written to the Markdown), so it is not an edit; `public/outline.js` has the triangle, Alt+Up/Down, Cmd . zoom and the zoom path; a list whose items are single lines is written tight, with no blank lines; the module `writing` is on until switched off, off hides the additions and keeps the rows),

`invite.js` (Mail 12: invitations in a mail, schema 49: `mail_messages.invite_ics` is the calendar file the mail carried, `events.uid` the meeting's own key (unique, so answering twice never makes two events; such an event has origin `imported`), `mail_sends.ics` the small calendar file an answer carries (METHOD:REPLY), and `mail_invites` how each meeting was answered; `parseInvite` reads the file with ical.js, `answerInvite` puts a yes or maybe in the Calendar, takes out what an earlier yes put there on a no, and sends the answer to the organiser through the same outbox as every mail, with its ten seconds; keys y, Shift Y, n; a mail read before schema 49 has no kept file until it is read in again; tests use made-up invitations and `tests/fake-gmail.js`, the agent never sends a mail),

`mail-assistant.js` (Mail 11: your assistant and your mail, schema 48: `tasks.mail_thread_id`, and a `mail_send` kind of assistant card; four tools, `mail_search`, `mail_read`, `mail_draft`, `mail_to_task`, offered only while Mail is on; `mail_draft` only ever makes a card, Send on the card puts the mail in the same outbox as a mail the owner wrote, with its ten seconds; the hard limits are in `LIMITS` and checked in `checkDraft` on every draft, never in a prompt: only to people already in the conversation, no attachment, at most 10 drafts a day; the agent never sends a mail and tests use `tests/fake-gmail.js` and the fake assistant),

`mail-people.js` and `mail-touch.js` (Mail 10: an address finds its person or company, read as shown, never copied; Shift P adds a sender as a person marked From a mail; the reconnect rhythm's last in touch counts mail while Mail is on),

`mail-confirm.js` (Mail 9: read confirmations: Opened, never Read; scanners and proxies listed and not counted; off by default and remembered per person; the one public address `GET /o/<token>.gif` is the only route meant for outside, and it exists only with a public address set by the owner: never expose the app or set that address on the owner's behalf),

`mail-send.js` (Mail 8: writing mail: `mail_sends`, the ten seconds, claim-before-send so a mail is never sent twice, threading; sends only with the Google switch “Send mail as you” on; the agent never sends a mail, never switches that on, and tests use `tests/fake-gmail.js`),

`mail-splits.js` (Mail 5: the Mail app's six splits by rules in code that can be read; the line over an open mail names the rule; Done = not in the Inbox; Spam and Trash in none),

`mail-sync.js` (Mail 4: Live with Gmail: the sync job, `mail_outbox`, the merge; off until the owner switches it on per account; writes to Gmail only with the third switch “Change your mail in Gmail” (`gmail.modify`) on; the agent never switches it on or runs it against the real Gmail, and tests use `tests/fake-gmail.js`),

`gmail.js` (Mail 3: fill from Gmail's own API and the count check, read only, through google.js's token and only with Read your mail on; every call is in the Google log; tests use `tests/fake-gmail.js`, the agent never calls the real Gmail),

`mail.js` and `mbox.js` (Mail, advanced/mail/2: `mail_accounts`, `mail_threads`, `mail_messages`, `mail_labels`, `mail_imports`, schema 39; a Google Takeout .mbox is streamed in one message at a time by `POST /api/mail/import` (never read whole into memory, never sent anywhere), each message keeps its `source_key` so a second run adds only what is new, a deleted message is not made again, rows are origin `imported` and never edited; mail is personal data: never print or commit it, tests and the demo read only the made-up mailbox of `scripts/demo-mail.js`, and the agent never reads or imports the owner's real mail),

`dictation.js` (Dictation, the Voice module, advanced/voice/1: `dictations` table, schema 36; a single-use token for ElevenLabs realtime speech to text minted with the owner's key from the file `data/elevenlabs.key` or `ELEVENLABS_API_KEY`: never sent to a page, never printed, logged or committed, never read by the agent; the hold key is the `voice.holdKey` setting),

`glossary.js` (the glossary, advanced/voice/2: `glossary` table, schema 37; hints seeded from people and companies, fixes `heard_as` → `term`, terms handed to ElevenLabs as keyterms, fixes applied by `public/glossary-learn.js` on both sides; a seeded hint you removed stays removed),

`modules.js` (Settings › Modules, advanced/people/1: an optional part of the app is a `module.<id>` row in `settings`, on until switched off; `people-plus`, `voice`,

`tasks-plus` (Tasks in depth: q, the Speedy/Task kind from the estimate, the assistant reading words; the Tasks app itself is core and never switched off) and `mail`; off hides its menus and chips and keeps what it made),

`assistant_activity` (`permissions.js`: the activity log; the permissions themselves are `assistant.*` rows in `settings`),

`capture_suggestions` (`suggestions.js`: what the assistant suggests for each capture, read in the background with read-only tools),

`assistant_actions` (`assistant-tools.js`: what the assistant did or proposes, shown as cards, with what it was before so Undo can put it back),

`conversations` and `chat_messages` (`assistant.js`: the assistant's chats, each with its own folder `assistant/<id>` in the data folder and the Claude session it continues; every message with its steps and how it ended),

`day_closes` and `reviews` (`reviews.js`: how each day was closed, with its line, counts and journal entry; a closed week's or quarter's look back kept as it was, its wins line, and a quarter's Goal marks; `tasks.due_moves` counts how often a task's day was pushed later),

`event_refs` (`event-notes.js`: the occurrence of another calendar's event that a note is about, so its link keeps working),

`calendars` (`calendars.js`: other calendars by iCal link, read every ten minutes and kept, shown read-only, never written to; the link is a secret: never print or log it), `files`,

`captures` (quick capture and the Inbox, `captures.js`; a note or entry made from one keeps `capture_id`; `home_id` is the home chosen for it in the Inbox, started from the assistant's suggestion, used when it becomes a task or a note),

`links` (`links.js`: one row per link written in a page's text, made again from the text on every save; a link points at a page's id: a note, entry, day, person, company or My Life item; since schema 31 a link can also come from a task of its own, `from_kind` task, its @ mentions, kept by `tasks.js`),

`people` and `companies` (`people.js`; a mention of someone is a link to them),

`life_items` and `life_serves` (My Life, `life.js`: Key Elements, Goals, Projects and Topics in one table with a `kind`, each but a Key Element with a home Key Element; which Goals a Project serves),

`journals` (General is always there, made by `db.js`; deleting a journal moves its entries to General) and `journal_entries` (each on a `day`, YYYY-MM-DD in the owner's time zone, with `written_at`).

- Schema numbers differ from APP Daniel's from 67 on: here 67 is the AI choice (`chat_messages.ai`, `model`), 68 Habits, 69 Mail drafts, 70 voice calls (`call_turns`, `voice_log`) (APP Daniel: 67 Habits, 68 drafts, 69 the AI choice). The window for writing an email is 87 and 88 here (APP Daniel: 97 and 98). Never renumber a step that has shipped.

- **Database steps from 90 on** (2026-12-31). A person may add a step of their own to their copy, and it can get the same number as a step this repository ships later. So that this never goes unnoticed, `db.js` saves a fingerprint of every step it runs from 90 on (`settings`, key `db.step.N`), and `db-steps.json` lists the fingerprints of the steps this repository has shipped. An update stops when a database ran a different step under a number in that list.
  - **In this repository** (a step for every student): describe the change inside the step's braces in `db.js`, even when `schema.sql` does the work, then run `node --test tests/unit/db-steps-publisher.test.js` and put the line it prints into `db-steps.json`. Keep every earlier fingerprint of a step, newest last: a student who ran the earlier one must still pass.
  - **In a person's own copy** (it has `data/app.db` or `MY-CHANGES.md`): never change `db-steps.json`. A person's own steps are not listed there, and that test is skipped.

- **If an update stops at a database step** (Settings › Updates says so, or `npm run db-steps` names step N after you brought in a new version by hand). The person's database ran a step N of their own, and the new version has a different step N. Their notes are fine and the app works as it is.
  - First tell the person in plain words what their change does and what the new one does (their step is in their Git history and `MY-CHANGES.md`, the new one in `origin/main:db.js` and `schema.sql`), say what you will do, and wait for their yes.
  - What must be true at the end: `db.js` has every shipped step exactly as shipped; the person's own change has a number the new version has not used; and their database has really had the new version's step N.
  - Do it as a step, never by hand in `data/`: give the person's change the next free number, and in that step also do on this database what the shipped step N does, then set `db.step.N` to the shipped fingerprint (the last one for N in `db-steps.json`). Setting it is the last act of work that was really done. The app then runs the step as it runs any other: a copy first, and all or nothing.
  - Try it first on a copy of the database in a scratch folder (`DATA_DIR=<that folder> npm start`), and check that both changes are there.
  - Never change `db-steps.json`, a fingerprint or the version number only to make the message go away. The next update would then leave the new version's change out, and nobody would notice.
