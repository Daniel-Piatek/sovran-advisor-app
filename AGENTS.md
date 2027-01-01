# AGENTS.md

How the AI agent (Claude Code, Codex or any other) works on this project. Read it at the start of every session. It holds only the rules, so that every tool can read all of it. What there is to know about one part of the app is on that part's page in `docs/agents/`: the table under "Before you change a part of the app" says which.

## Sovran Central

- This is **Sovran Central**, the app Sovran students run on their own computer. It started as their mentor's own app and is updated from the Sovran Advisor repository on GitHub (see `INSTALL.md` for installing and updating).
- The owner's data lives in `data/` only (the database, their files, `data/backups/`). Never edit, move or delete anything in `data/`, and never commit it.
- To make it their own, the owner changes settings, switches sections on in Settings › Modules, or adds modules of their own. Changing the files that came with the app works too, but the next update may clash with those changes: say so before making one. `CUSTOMISING.md` is the owner's own guide to this.
- **`MY-CHANGES.md` is the owner's list of their own changes** (left out of git, so no update ever touches it). Read it at the start of every session. After every change to their copy, add a short entry: the date, what they asked for in their words, the files touched, and why. Write the owner's own rules, lessons learned and details of their computer and phone there too, not in this file: this file comes with the app, and an update replaces it. Create `MY-CHANGES.md` the first time it is needed.
- Prefer new files of their own (a new module, a new screen) over editing the app's files, so updates combine cleanly. Commit each finished change in their copy (it is never pushed anywhere), so an update can merge it.
- The five lines above are for a student's own copy. When you work on this repository itself, which every student gets, `MY-CHANGES.md` does not apply: a rule goes in this file and a note on its page in `docs/agents/` (see "Keeping this file short").

## Never do this

These hold everywhere. Each page in `docs/agents/` has the details for its part.

- **The owner's data.** Never edit, move, delete or commit anything in `data/`, and never point a test or made-up data at it.
- **This repository is public.** The real steps of the Destiny Quest, the Advisor's guides, the reading sheet, which decode part belongs to which step, and the tag pictures are never in it: not in a test, a comment or a commit.
- **What goes to Daniel.** From the Destiny Quest only a saved choice, a chart reading and a message. Never notes, a draft, what was set aside, or a talk with the Advisor.
- **The cloud.** Live changes (SQL, functions) need the owner's yes. Never deploy library-mcp from here, and never change the reports tables: both belong to the sovran-machine repository.
- **Keys and tokens.** Never read, print, copy or commit one: the system's key store, a capture device's token, the ElevenLabs key, and other calendars' links, which are secrets too. The Library key never reaches a page.
- **Mail, calendar and Google.** Never send a mail, never switch on a Google permission, never call the real Gmail or Google Calendar, and never read or import the owner's real mail. Tests use the stand-ins in `tests/`.
- **go Sovran.** The phone draws only what the student's own computer has sealed. There is one exception, for Daniel's own Notes and Journal. Don't use it for anything else without asking. Phones already installed depend on the name `capture.webmanifest`, its `id` and the `sovran.phone.*` storage keys: never change them.
- **Copies already in use.** Never renumber a database step that has shipped. Commit subjects on `main` are what students read as "what is new": write them in plain words.
- **Open to the internet.** Never make the app public without a login, and never set its public address on the owner's behalf.
- **Rows.** Never really remove a row, and never clear deleted rows on their own. Deleting only sets `deleted_at`.
- **The myICOR course.** Never download or export course content in bulk, even when asked.
- **Brand pictures.** Never redraw or retype the logos, the wordmark, the crowns or the Quest pictures.

## Before you change a part of the app

Open the page first and read it. These pages are not loaded by themselves.

| If you work on | Read |
|---|---|
| Any table, or the shape of the database | `docs/agents/database.md` |
| Notes, files, the editor, the slash menu, boards, tags | `docs/agents/notes-and-writing.md` |
| The assistant (Sovran Advisor), models, the Check button, voice calls | `docs/agents/assistant.md` |
| Calendar, Planner, Google Calendar | `docs/agents/calendar-and-planner.md` |
| Mail | `docs/agents/mail.md` |
| My Life, Habits | `docs/agents/my-life.md` |
| The Destiny Quest, the Course link | `docs/agents/quests.md` |
| Reports | `docs/agents/reports.md` |
| go Sovran (the phone page), chats kept saved, reports on the phone | `docs/agents/go-sovran.md` |
| Updates, backups, the demo copy, starting on the Mac, help pages | `docs/agents/updates-and-help.md` |
| Anything a person sees: colours, panels, fonts, sizes, the app icon | `docs/agents/look.md` |
| A new component or colour: what is approved already | `docs/agents/approved-components.md` |
| A test, or a fault that is hard to find | `docs/agents/lessons.md` |
| A lesson from the myICOR course | `docs/agents/myicor.md` |
| Anything not listed here (People, Journal, Inbox, Tasks, Timeline, Settings and the rest) | `docs/agents/database.md` names every table and its file. Then search `docs/agents/` for the part's name |

The file as it was before 29 December 2026, when all of this stood in one place, is kept unchanged in `docs/agents/long-version/`. It is there for the record: work from this file and the pages.

## The project

- **What it is:** a personal app, built one feature at a time. What it should do is in `SPEC.md`.
- **Who it is for:** its owner, who decides what it looks like and how it works.
- **Stack:** runs only on the owner's own computer (a Mac or Windows), nothing to pay for.
  - Server: `server.js`, Node's built-in `http` (Node 22.13 or newer). No framework.
  - Database: one SQLite file, `data/app.db`, opened with Node's built-in `node:sqlite`. `data/` is kept out of git.
    - Deleting only sets `deleted_at`. Never really remove a row, and never clear deleted rows on their own.
    - `db.js` brings an older database to the shape in `schema.sql`, numbered by `PRAGMA user_version`. To change the shape: change `schema.sql`, raise `SCHEMA_VERSION`, add a step in `db.js` that keeps every row, and add a test that moves an old database. Before moving a real database, `db.js` copies it to `app.db.before-v<N>.bak`.
    - Test data: `npm run seed -- <how many> <test folder>` makes made-up notes in a test folder (it refuses `data/`).
  - Web page: plain HTML, CSS and JavaScript in `public/`, no framework, no build step.
    - `public/app.js` lists the screens; `public/shell.js` is the frame (sidebar, bottom bar, moving between screens); `public/ui.js` holds shared pieces (talking to the server, elements, icons, dates, saving as you type, the Undo bar); `public/notes-screens.js` and `public/journal.js` are the screens; `public/editor.js` and `public/slash-menu.js` are the editor every screen shares.
  - Design tokens: every colour, font, size and spacing is a CSS variable in `public/tokens.css`, with a light set (the default) and a dark set (`<html data-theme="dark">`). Neither uses pure black or pure white. All other code uses `var(--…)`, never a raw colour; `npm run test:unit` fails otherwise.
  - `@playwright/test` is for tests only. Add no other dependency without a reason the owner agrees to.
- **How to run it:** `npm start`, then open http://127.0.0.1:3300. `PORT` and `DATA_DIR` change the port and the database folder. The server answers only this computer (127.0.0.1). For the owner's other devices it is passed on privately by Tailscale (`tailscale serve`), with its Tailscale name in `HOSTS` (2026-10-25, the owner's choice); never make it public without a login first.
- **How to test it:**
  - Once after cloning: `npm install`, then `npm run test:setup` (downloads the test browser, about 100 MB, into `node_modules/`, never elsewhere).
  - `npm test` runs both kinds of test: `npm run test:unit` (code checks in `tests/unit/`, Node's own test runner) and `npm run test:e2e` (browser tests in `tests/e2e/` with Playwright, on a large screen, desktop, and a small one, Pixel 7, an Android phone).
  - Every browser test starts its own copy of the app on a free port with its own empty database (`tests/e2e/fixtures.js`). Never share a server or database between tests, and never point a test at `data/`.
  - Every test fails if the page logs a console error. A test that causes one on purpose names that error alone with `test.use({ expectedConsoleErrors: [/…/] })`.
  - Test data goes in through the app's own API (`app.createNote`, `app.updateNote` in the fixtures). To look at the app by eye, run it with a test database: `PORT=3310 DATA_DIR=<a scratch folder> npm start`, never with `data/`.
  - No test depends on a real AI model.
- **References:** `references/` (created when there are any), with screenshots of interfaces the owner likes and their brand library (colors, fonts, logo). Look there before any decision about looks, and ask what the owner likes about a reference before copying anything from it.

## My computer

- Not written down yet. The first time it matters, ask the owner (or look) which computer, operating system and browser they use, and write it in `MY-CHANGES.md`.
- When a prompt says "my operating system", use that system's own way of doing things.

## My phone

- Not written down yet. Ask once when it matters and write it in `MY-CHANGES.md`.

## Design rules

Every agent follows these on every screen. The look lives in `public/tokens.css`; read it before building anything you can see.

- **As uncluttered as possible** (2026-12-26, the owner's standing wish: "visually things need to be as uncluttered as possible"). It is for every screen, so the eye goes straight to what the person came to do there, and that thing gets the most room (in a new email, the words). Before a label, hint, count, line of status or button goes on a screen, ask whether the person needs it at that moment; if not, leave it out, or show it only when it is needed. A status such as "Saved" shows briefly and small; choices that belong together share one row. Where it stops: never hide a warning, something that can't be undone, or the only way to do a thing.
- **The way of thinking behind every screen** (2026-12-27, the owner: "it occurs as a way of thinking rather than a set of rules. Each element is clear. It's easy to read in terms of how it's displayed on the screen as well as how it's written. It's as simple and direct as it can be. Things don't take up more space than they need to. When I look at it, it feels organized. It doesn't feel cluttered or confusing."). Added with the owner's yes the same day: I always know where I am and what to do next, what I need is right there, and I can always get back; what matters most stands out and the rest is quiet; the same thing looks the same everywhere. The design rules here are examples of it. Hold it for everything a person sees, down to one small box in the menu, and look at pictures of the finished thing with these words in mind before the owner does: light and dark, at its smallest and largest size, and on the phone if it shows there. Change what the owner would ask to change first.
- **One accent colour, on one thing per screen.** The accent is `--color-accent`, the brand's Crimson (`#cd1f4a` light, a lighter `#ea5575` dark; 2026-11-08, from the Live Sovran brand, guide v4 since 1 January 2027, replacing the blue). Use it on exactly one thing per screen: the action that matters most there. Everything else stays black, white and grey. A screen with no main action has no accent at all.
- **One drawing and one color for each kind, everywhere** (2026-12-27, the owner: "anywhere icons are used, they match what's currently in the navigation bar", "I would really like the colors of things to match"): `icon('journal')` and the rest are the menu's own thin lines (`public/ui.js`), never a filled disc (only Tell Daniel's has one); a drawing, a page's title, the names of the parts of a page and a kind's tab all take `--line-…` (`tokens.css`, one value for each kind in each theme, dark or light enough to read). `--kind-…` is for filled places only. A new page or place that shows a kind uses these two and nothing of its own.
- **Every section's page starts the same way** (2026-11-10, the owner's wish): the title (`.top-bar-title`, My Life's `.life-overview-title`) on the left, and the page's add button (`.page-add`: New note, New entry, New person, New event, New chat, New Key Element, Plan my day) just right of it, the page's one Crimson button; the rest of the bar keeps to the right. The Assistant is laid out like the Planner: Your chats on the left and the chat on the right, each a panel on the grey; Send is a plain button.
- **Shape tells kinds apart, never colour alone.** A note, a task, a journal day, a file, a link or an event each gets its own shape or icon (a checkbox, a date block, a file icon…). Colour may add to that, but taking the colour away must leave every kind still recognisable.
- **The new look** (2026-12-26, the owner's design round; where it differs from an older line here, it goes before it). `public/frame.css` is the frame of every page, loaded after `style.css`; the two Quests are `quest-look.css` and `offering-look.css`, Notes is `notes.css`; the colours are `--x-…` in `tokens.css`.
  - The frame is white (dark: charcoal) and holds only what belongs to the whole app: the menu at the left, with a thin drawing before each name and one line for the Quests (it opens Your Quests, `public/quests.js`, a box for each of the Sovran Quest, the Destiny Quest, Group Calls and Group Circle; inside one, the way back and a small icon for each stand in the top row, `questsSwitch` in `public/shell.js`: the owner's pick of 2026-12-27, in place of a row of tabs that "kind of float up there"), and the top row with Ask your Advisor, Recently deleted and Light/Dark. The page stands on one rounded grey area, in white boxes. What belongs to one page goes inside that page's boxes.
  - What is chosen (a section, a tab, a tag's note, a day) is white inside with charcoal words and a 2px charcoal frame (`--x-sel`; near-white in the dark). No pale tints, no wash of a colour behind words.
  - A round arrow button closes the menu, and another one a column inside a page; each stays as you left it, in that browser.
  - The dark theme is a charcoal grey, not near-black.
  - On a phone the menu is the bar along the bottom, with its icons, and the top row stands at the foot of the page.
  - An answer from Ask your Advisor opens beside the page (`public/advisor-panel.js`), never over it where there is room.
- **Flat surfaces, separated by a thin line.** Surfaces are flat and divided by `var(--line)` (1px in `--color-border`). No shadows (`box-shadow`, `text-shadow`, `drop-shadow`) and no gradients.
- **No raw values.** Colours, fonts, sizes and spacing come only from `tokens.css` as `var(--…)`.
- **Ask first.** Before adding a new colour (a new colour token, or a new value for one) or a new component, show the owner what it is and where it is used, and wait for their approval. What is approved already is in `docs/agents/approved-components.md`.
- **Titles and text.** Gloock Sovran for the one main title of a page, Sora for every other title and for small labels in capitals, Manrope for menus, buttons, reading and writing (brand guide v4, 1 January 2027). Line height 1.4 for body text and 1.36 for short text, never 1.5 or more.
- **Help pages.** Every change to a view updates its page in `docs/` in the same commit. Run `npm run help-check` before you commit.
- `npm test` checks the no-raw-colour, no-shadow, no-gradient and one-accent rules. Shape over colour and "ask first" are for the agent to keep.

## How we work

- **Plan first.** Propose small steps, each ending in something the owner can see and check. Wait for a go.
- **One feature at a time.** Finish, check and commit it before starting the next one.
- **Find the cause before fixing.** Add a test that would have caught the problem.
- **Don't break what works.** Change existing code only when needed, and say what changed and why.
- **Keep it simple.** Choose the simplest solution the owner can understand. Add no dependency without a reason.
- **Ask about the owner's decisions:** looks, wording, what data is kept.

## Big picture first

- Build the big parts of the app first, simply, so the whole idea works end to end. Polish comes after that.
- When the owner goes deep into the details of one screen while the core is not built yet, say so briefly. Suggest noting the detail for later. The choice is theirs.

## Bring over what worked

- If the owner has built something similar before (a folder or a repository), ask once where it is.
- Read it, say what worked and what did not, and bring over the good parts instead of starting from scratch.

## Done means checked

Before handing work back, check it yourself:

- **The checks pass:** the tests, and types and build if the stack has them.
- **It ran for real.** Run the app with test data, never real data. Use the feature in a browser, on a large and a small screen, with no errors in the console.
- **An end-to-end test covers the main path.** Each test starts its own copy of the app with an empty database, and none depends on a real AI model.
- **Nothing the owner enters is lost.** Deleting can be undone.
- **README.md says what works now,** how to run it and why it works this way, in plain words, updated in the same commit.

## Reporting back

End with a short report:
- what now works
- how it was tested
- what is left, risky or not verified
- what the owner needs to decide

Never call something done without having checked it.

## Safety

- Never print, log or commit secrets or personal data.
- Never weaken a test to make it pass.
- Ask before anything that cannot be undone: pushing, deploying, deleting data, changing a live database.

## Git

Commit after every finished step, with a plain message that says what changed. Once there is a remote, push often so it is easy to roll back; ask before the first push.

## Lessons learned

What happened each time is in `docs/agents/lessons.md`.

- To prove a check fails, undo only the change you made on purpose. Never `git checkout` a file to undo it: that also throws away work not yet committed.
- Commit only on the tests' own exit code, never on the result of a pipe such as `npm test | grep …`.
- Look at the screens, not only the tests, and check that a hint or style is really drawn, not only that it is set.
- Test the widths between a phone and a large screen too, and menus that open near an edge.
- Test drops, typing and clicks the way a person does them.
- A redraw must keep what is being typed and give the cursor back at once. Only the latest load draws. Quick presses must queue.
- A day is not always 24 hours: move dates with `setDate`.

## Keeping this file short

Codex loads only the first 32 KB of a project's instructions by itself, and a test fails when this file passes 24,000 bytes.

- A rule goes here only when it holds for the whole app.
- What you learn or build in one part of the app goes on that part's page in `docs/agents/`, with the date and the reason.
- When something goes wrong in an owner's copy, the lesson goes in `MY-CHANGES.md`. In the repository itself it goes in `docs/agents/lessons.md`. Both get the reason.
- An owner's own rules and notes go in `MY-CHANGES.md`, never here: an update replaces this file and the pages.
- When a rule changes, change it where it stands. Don't add a second one beside it.
