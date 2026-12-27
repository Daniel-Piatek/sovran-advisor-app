---
title: Journal
paths: ^/journal(/|$)
---
Your journal opens on today. Write as many entries a day as you like; each one is its own page.

## How you use it

- **New entry** (or press **n**) opens a page for a new entry on the day you are looking at. Write, and it saves by itself.
- Each entry shows its time on the day's page. Open one to give it a title or write more.
- Click a day in the week’s row or in the month to open it. **Go to a date** takes one you type, like 1 Jan 2023.
- You can keep separate journals, such as **General** and **Health**: **+ Journal** makes one. An entry belongs to one journal, and **All** shows them together.
- **From your phone** (Settings › Modules › **go Sovran**): in **go Sovran**, choose **Journal entry**, then speak or type. It lands here in **General**, on the day and at the time you wrote it, within a minute of this app being open. Names and course words are spelled right, and Sovran Advisor adds commas and full stops unless you have edited the entry first.
- Type **[[** to link an entry to a note or another day, just like in a note.

## How it works

Entries live in the `journal_entries` table and journals in `journals` (`schema.sql`); `entries.js` reads and writes them, and `public/journal.js` draws the day and the entry pages. An entry uses the same editor as a note (`public/editor.js`), so the same / menu and links work. Like a note, a deleted entry is only marked deleted and can come back. A journal entry from the phone comes in through `phone-drop.js` (a sealed note with `kind: journal`) and is tidied by `tidy.js` (`entry_tidy`).
