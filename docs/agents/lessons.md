# Lessons learned, each with what happened

Read this before you change this part of the app. The rules for all work are in `AGENTS.md`.

The one-line version of each is in `AGENTS.md`. A new lesson goes here with its reason; it also gets a line in `AGENTS.md` only when it holds for the whole app.

- **To prove a check fails, undo only the change you made on purpose.** Never `git checkout` a file to undo it: that also throws away the work not yet committed in that file. (2026-10-25: it wiped the new `style.css` once; it was rewritten from the session.)

- **Test a drop the way a person drops.** Dropping a file only worked when it was let go exactly over a line of text; the test had dropped it right on the first line. Tests now drag (dragenter, dragover, drop) onto the empty space, the title and other parts of the page (`dragFileTo` in `tests/e2e/attachments.spec.js`).

- **Look at the screens, not only the tests.** A stray "null" sat under the notes list with every test passing; a screenshot found it. There is now a test for stray "null"/"undefined" on every screen, but still look before reporting.

- **Check that a hint or style really shows, not only that it is set.** The editor's "Start writing" hint was set on every empty editor for days but never drawn, because `attr()` read the wrong element; tests checked the attribute, not the drawn text. Test what is drawn (for example `getComputedStyle(el, '::before').content`).

- **`replaceChildren` and `append` draw `null` as the word "null"; only `el()` skips it.** The add bar's compact Home chip showed a stray "null" (2026-10-25). Spread a list instead: `...(cond ? [x] : [])`.

- **A menu that opens beside something must stay on the screen.** The home picker opened past the phone's right edge in the Tasks app's edit strip and could not be tapped (2026-10-25); it now moves left and scrolls into view. Test menus on the phone where they open near an edge.

- **A day is not always 24 hours.** Moving an event "a day" by adding 1440 minutes put it an hour early on 25 October 2026, when the clocks went back in Athens. Move dates with `setDate` (it keeps the clock time) and minutes separately; there is a test for that night.

- **Only the latest load draws.** Two quick changes on the quarter page sent two reloads, and the older answer, arriving last, drew over the newer one: a Goal just added seemed gone (2026-10-26, a test that failed now and then). The Planner's `load` draws only its latest request.

- **Quick presses must queue.** Two moves sent before the first answer came back both started from the old time. Changes that build on the last one wait their turn (the Calendar's `move`).

- **A redraw must keep what is being typed.** Marking a Goal in the quarter redrew the page when the server answered and wiped the quarter's line being typed (2026-10-26, found by a test that failed once in a full run). A box that can be redrawn keeps its draft (`drafts` in `public/quarter.js`) and, if it had the cursor, gets it back at the end of the words: without that, the next letter typed was lost (2026-10-26, "Steady" came out "Stead"). A test types while a save is under way.

- **Give the cursor back in the same moment as the redraw, not a frame later.** The quarter's line lost letters ("Steady" became "Stea") when a redraw put the cursor back a frame later: keys pressed in between went nowhere (2026-10-26, found when the computer was busy). Draw with `wantsCursor(box)` and call `giveCursorBack(place)` right after putting it on the page (`public/ui.js`). And a test that waits for a redraw must wait for a sign that really changes: a closed day's counts don't.

- **On a phone, End doesn't move the cursor once the page can scroll.** The Ask your notes box (Ask your Advisor since 2026-12-26) made short pages a little taller than a phone screen, and four tests that pressed End typed at the start (2026-10-26). A phone has no End key: tests put the cursor at the end the way a person does, with `tapAtEnd` in `tests/e2e/fixtures.js`.

- **Test the widths between a phone and a large screen too.** At 800 px the Planner kept the Tray beside the day and squeezed a task's words to one letter a line, with every test passing: tests ran only at 1280 and on a phone (2026-10-26, found by the owner's own window). A row's words now keep a minimum width and its chips wrap; a test checks every width from 700 to 1440.

- **Commit only on the tests' own exit code.** `npm test | grep …` succeeds whatever the tests did, and once let a commit through with two failing tests (2026-10-25). Run the tests, keep their exit code, and commit only when it is 0.

- **Test typing at a person's pace around the editor.** The editor learns where the cursor is a moment after an arrow key or End; a test that presses the next key at once types in the wrong place. Use the `settle` helper in `tests/e2e/editor.spec.js` after moving the cursor. Tools that paste text in one go (not key by key) don't trigger the editor's `**`/`#` rules, so check formatting with real key presses.
