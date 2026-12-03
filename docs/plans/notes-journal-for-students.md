# Notes and Journal on go Sovran, for students (a plan, not built)

Written 3 Dec 2026, when Notes and Journal were added to go Sovran for Daniel alone. Nothing here is built.

## What exists now

- On Daniel's phone only, go Sovran shows two tiles, **Notes** and **Journal**, above **Ask my Sovran Advisor**.
- They read the hourly cloud copy of Daniel's own Notes and Journal, through a read-only door in APP Daniel
  (`scripts/cloud/go-sovran-read` in the `sovran-advisor` repo). The door opens only for the phone that Daniel's own
  app names. On every student's phone it says "closed", and the tiles never show.
- The screens (`phone/read.js`) only ask a "source" (`phone/read-source.js`) five questions. They do not know or
  care where the words come from.

## What students would get

- A switch per student in Sovran Central: **Settings › go Sovran › Read my Notes and Journal on my phone**.
  Off by default. Each student turns it on or off for themselves.
- With it on, the same two tiles and the same four screens as Daniel's: Notes with search, a note in full, the
  Journal's days newest first with Go to a date, and a day in full.
- With it off, the tiles go away and the copy on the shelf is emptied.

## Where a student's words would come from

- From **the student's own computer**, never from Daniel's cloud. Sovran Central would seal a copy of the
  student's Notes and Journal with the key that only their computer and their phone have, and put it on their
  phone's own shelf, the same way My Reports works today (`phone-shelf.js`).
- The phone would open the sealed copy itself. Only one file changes on the phone: `read-source.js` gains a second
  source (for example `shelfSource`). The screens stay as they are.
- A new link in Settings › go Sovran closes the box and its shelf, as it does for reports.
- Students' words must arrive sealed, as reports do. Daniel's own Notes and Journal are the one exception to
  go Sovran's "sealed only" rule (Daniel's yes, 3 Dec 2026, "for my own Notes and Journal only"). The students'
  version must not use that exception without asking Daniel first.

## Daniel can never read a student's words

- The copy is sealed with the student's own key. Daniel's apps, Daniel's cloud copy and the cloud itself hold
  no key that opens it.
- Students' words never go into Daniel's cloud copy (`daniel_private`), and the door Daniel uses stays Daniel's alone.
- Nothing about a student's Notes or Journal (not even how many there are) is shown to Daniel.

## Open questions for later

- How much to copy: everything, or only the notes changed and the days written in the last few months.
- Search on the phone: it would search the sealed copy on the phone itself, so a very large copy may be slow.
- How often to copy: with the reports (at each start and every 6 hours), or more often.
