# Sovran Central

Your trusty companion on your Sovran Quest journey: a journal, the people who matter to you,
notes, and an AI assistant that knows them, all on your own computer.

- **Yours, on your computer.** Everything you write is kept in the app's `data` folder on your
  own computer. There is no account and no sign-in.
- **Sovran Advisor** is your own Claude (Claude Code, with your own Claude subscription) or,
  if you use ChatGPT instead, your own ChatGPT (OpenAI's Codex, with your own ChatGPT plan).
  Choose in Settings › Sovran Advisor's AI. It reads and writes your notes, journal and contacts
  when you ask. The **Check** button there tests that it is installed, signed in and answering,
  and if not, gives every step to put it right. When a sign-in has run out, **Sign in to Claude**
  (or **Sign in to ChatGPT**) there opens the sign-in page in your browser: no Terminal needed.
  **Save chat to Inbox** (the whole chat as one Inbox card, added to each time) and **Share to Group Circle** sit in their own row beneath a reply, above the source links.
  The Inbox button and navigation use the same white tray inside a red circle, and Group Circle uses the same purple three-circle icon as the sidebar.
  Ask for a plain text, Markdown or PDF file and **Download** shows under the reply. With **Settings › Sovran Advisor downloads › Save directly to Downloads when I ask** on, a copy also goes to your Downloads folder when you ask for that.
- **The Sovran Library.** Paste the key you were given in Settings, and Sovran Advisor can also
  search the Sovran teaching and, if you have them, your own decodes. At the start of every chat it
  reads Daniel's guide for how to answer from the Library, fresh; when the Library can't be reached it
  uses the last copy it got (and knows how old it is), and without a key a short guide built in.
  Your key goes to the Library in a hidden header, never in the web address (since 14 Dec 2026).
- **More when you want it.** Tasks, Planner, Calendar and My Life are built in and switched off.
  Switch them on in Settings › Modules. The Calendar shows a day, three days or a week.
  Also off until you switch them on: **My Life in depth** (Habits, a rhythm you keep, such as
  "Run 3× a week") and **Mail** (your own mail kept in the app; it needs a Google sign-in of your
  own, and directions for setting that up will follow, so leave it off for now).
- **Help pages** (off until you switch them on): a "?" after every page's title opens a short page on
  what it is for and how to use it, and Sovran Advisor answers "how does this work?" from the same pages.
- **Model and effort** (on; switch it off in Settings › Modules): for each chat, choose which model answers
  (Claude: Haiku quick and light, Sonnet balanced, Opus deep thinking, Fable the most capable; ChatGPT:
  GPT-6 Luna, GPT-6.1 Terra, GPT-6.1 Sol, GPT-6 Astra) and how long it thinks (Low to Max). **Usual** leaves it to the AI itself.
- **Boards** (off until you switch it on): a Boards tab in Notes. Each board is an endless whiteboard (with Full screen and Hide notes for the most room): bring your
  notes, journal entries and Inbox items onto it from a list beside it, add quick cards (and make one a real note),
  join cards with arrows, and put cards in coloured groups that move together.
- **Reports** (on from the start; switch it off in Settings › Modules): your own Sovran reports from your Sovran Library (with your Library key),
  to read section by section, with the PDF and the file for your AI to download. Highlight words and add your own comments:
  they stay only in your app, the report itself is never changed, and Sovran Advisor reads them with the report.
- **A daily backup** of your database is kept in `data/backups` (the last 14 days), and every picture and file you add gets one copy in `data/backups/files`. If a kept file goes missing, the app puts its copy back.
- **The words of a PDF or picture** (on a Mac): when you add one to a note, journal entry or task, you're asked whether to keep it, make a note of its words, or both. The words are read by the Mac itself, on your computer; nothing is sent anywhere. A kept picture has **Lift the words** under it.
- **Backups and moving** (off until you switch it on): your daily backups each checked, and one
  moving file that takes everything to a new computer. No cloud account, nothing to pay.
- **go Sovran** (on in a new install; it was called Sovran Go, and before that Phone capture): Sovran Central, with the crown icon, on your iPhone or
  Android phone. It asks what you would like to do: **Ask my AI** opens the Claude app; a **Journal entry**
  lands in your Journal on the day you wrote it; **My reports** lets you read your Sovran reports there, in
  the same Ivory & Gold look, and highlight or comment (it matches the computer); **My own thought** or **From someone else** (speak with
  the keyboard's microphone, or type) lands in your Inbox, even if your computer is off at the time. Each thought is scrambled on the phone and waits,
  unreadable, in the Sovran drop box until your computer saves it. If the connection drops and the same note arrives again, the computer keeps just one copy.
  Offline, go Sovran checks that the phone kept your words before it says **Saved**.
  If your link stops working, your notes wait on the phone until you link it again.
  **Keep this chat saved**: with your library key, Claude can offer to save a chat about your reports to
  your Inbox, one item per chat, sealed so that only your computer can read it.
  On your computer it is tidied: names and course words spelled right (your glossary and the Sovran
  glossary, `sovran-glossary.json`), and commas and full stops added by your own assistant.
  **Carry on a saved chat**: when you go on with a saved chat in Sovran Advisor, it reads the whole recent conversation,
  up to 64,000 characters, newest first, and is told if older messages were left out. Chats you already carried on
  pick this up on their next reply.
- **Folders for your Sovran Advisor chats.** Keep chats in your own folders, up to three levels deep. **+ New** beside *Folders* makes one;
  drag a chat onto a folder, or use **Move to…** above the open chat. **Find a chat** searches every folder.
  Deleting a folder deletes no chats: what it held moves up one level, and Undo puts it back.
  **Link to…** links a folder or one chat to a person, company, note or My Life item; that page then lists it under **Advisor chats**.

## Before you start

- **What you need:** a Mac or a Windows computer, and a paid Claude plan (Pro or higher) with
  Claude Code, or a ChatGPT plan (Plus or higher is best) with OpenAI's Codex. The installer and the
  assistant both run on the one you choose. Installing takes about 20 to 30 minutes.
- **What stays private:** your notes, journal and contacts are stored only on your computer. When
  you talk to the assistant, your question and the notes it looks at are sent to Claude (or ChatGPT)
  to write the answer, under your own account, the same as any chat there. Your notes, journal and
  contacts are never sent to Daniel. Daniel sees only what you choose to share with him:
  - what you send with **Tell Daniel** (the window shows exactly what goes with it before you send:
    your words, and for example the answer, report or note you sent it from; the whole chat only if
    you tick **Add the whole chat**). Claude, which helps Daniel, reads it first to find out what
    went wrong, under Daniel's own account;
  - what you post in **Group Circle**, which your Quest group sees too;
  - your **Sovran Quest** progress: the lessons you watched to the end, the homework you marked Done,
    and your practice ticks (never what you wrote);
  - in the **Destiny Quest**, once it opens for you: each choice you save, what your charts say about each step, and
    what you write to him there. Your own notes, what you set aside and your talks with Sovran Advisor stay with you. If
    you'd rather he didn't see your choices, tell him: he switches it off for you, and what he had of them is deleted.

  With a Sovran Library key, the assistant searches Daniel's library for you. A search can carry a
  few of your own words, for example from your question or from a note. Your notes themselves are
  not sent. The search is matched by meaning with the help of an AI service, and the library keeps
  the question as one plain sentence, with nothing beside it that says who asked. Thoughts you leave on your phone with
  go Sovran wait in the Sovran drop box scrambled, so nobody but your own computer can read them,
  until your computer collects them, then they're deleted from the drop box.
- **If something goes wrong:** message Daniel directly with a screenshot and a sentence on what you
  were doing. Your notes are copied every day into `data/backups`, so a problem with the app does
  not lose them.

## Install

Paste this into Claude Code on your computer (or, if you use ChatGPT, into OpenAI's Codex app):

> Install Sovran Central for me by following https://github.com/Daniel-Piatek/sovran-advisor-app/blob/main/INSTALL.md

It does the rest and tells you when it needs you. To get a newer version later, tell it:
"update Sovran Central".

## Make it your own

Ask Claude to change your copy the way you like it. `CUSTOMISING.md` explains how, and how
your changes stay safe when you update.

## For the curious

- Start it by hand: `npm start`, then open http://127.0.0.1:3300.
- On a Mac the computer itself looks after the app: it starts when you log in, stops when you log
  out, and starts again if it ever stops (`scripts/login-agent.js`, set up by the app icon). An app
  left running after a log-out can't see your Claude sign-in, so this keeps the assistant working.
  `npm run login-agent -- --remove` switches it off; the icon then starts the app the old way.
- The Mac's Sovran Central icon takes the app's current picture by itself when the app starts after an
  update (`scripts/icon-refresh.js`); the Dock blinks once while it draws the new one.
- Tests: `npm install`, `npm run test:setup` once, then `npm test`.
- How the app is built and the rules Claude follows when changing it: `AGENTS.md`.

Copyright (c) 2026 Daniel Piatek. All rights reserved; see `LICENSE`.
- **Tags** (schema 78–79 and 89; Settings › Modules › Tags, on since 2026-12-27, with Sovran Quest, Destiny Quest and Offer One there from the start): **Select** in a notes list ticks many notes and **Tag these** / **Take a tag off** changes them all at once, with Undo (2026-12-29); **+ Tag** under a note, a journal entry, a person, a company, a task or an Inbox item and above a chat with Sovran Advisor (what is saved from the chat gets its tags), or **#word** in the writing. The **Tags** button over each list shows only what carries the tags you pick; the **Tags** tab in Notes lists them by your groups, and one tag's page shows each kind with its count and newest two, with **Open all** and **Narrow with another tag**. A tag can be pinned to the sidebar. Settings › Tags: groups of any size, rename, join, remove with Undo. Every tag has the same small tag shape and no colour of its own. Sovran Advisor may suggest tags for an Inbox item; you tap to put one on. Each tag can have a few words on what it is and a picture; **Add the Sovran starter tags** adds the 13 characters and 5 Quests with theirs (the pictures come once from the Sovran cloud with your key). Tags stay on this computer.
- **Sizes** (2026-12-27): the two A's in the top row make the page you are on smaller or larger, in five sizes; each section remembers its own. Five sizes for the menu stand at the top of Arrange. Both are kept in the browser.
- **Writing an email** (2026-12-27, schema 87–88; Settings › Modules › Mail, off until switched on; [docs/mail.md](docs/mail.md#writing-an-email)): a large window over Mail, or in the corner. What you paste keeps its lists, links, colours, fonts and sizes. **A group** is one name in To, and nobody sees the others unless you say so. **Say it** writes the email from what you tell it. **See it as they will** shows it on a computer and on a phone before it goes.
