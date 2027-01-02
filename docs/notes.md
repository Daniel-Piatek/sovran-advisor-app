---
title: Notes
paths: ^/($|notes/|deleted$|boards)
---
Your notes: anything you want to keep and find again, each on its own page.

## How you use it

- **New note** (at the top) opens an empty page. Give it a title and write. It saves by itself as you type; there is no Save button.
- Notes opens with the notes you **pinned**, and then a box for each of your **tags** with how many notes it holds and the newest three. Notes without a tag are in the last box, **No tag yet**. While Tags is switched off (Settings › Modules), all your notes are in one box, the newest first.
- **+ Tag** under a note's title puts a tag on it. Pick one you have, or type a new name. **Sovran Quest**, **Destiny Quest** and **Offer One** are there from the start, and you can make as many more as you like. You can also type **#word** in the note itself. See [Tags](/help/tags).
- **Tag many notes at once**: in the list on the left, press **Select** beside the count, tick the notes (Shift-click ticks a run), then **Tag these**. **Take a tag off** works the same way, and **Undo** puts things back. **Done** goes back to opening notes. See [Tags](/help/tags).
- **Click a tag's name** and its notes are listed on the left with their dates, with one of them open beside the list. Click another title to open that one. On a phone you see the list first, and then the note you tap.
- **Search** (at the top) finds a note by any word in its title or text, and shows the sentence the word is in. In a tag's list it searches only the notes with that tag. Type a tag with its sign, like **#family**, to go to that tag.
- **Pin** (at the top right of a note) puts the note in the Pinned row on top of Notes. Click it again to take it out.
- The small **round arrow** between the list and the note closes the list, so you see only the note. Click it again to bring the list back.
- Make the list wider to read it: drag the line between the list and the note to the right (or to the left to make it narrower). A double-click on the line puts it back. The width is kept on this computer.
- Type **[[** in a note to link to another note or a journal day. The page you linked to shows the link under **Linked from**.
- **Suggested links.** When a note or a journal entry names a person, a company, a My Life item or another note in plain words, a dashed box under the words says **Suggested · not added yet**. Each name is a small chip with a red **×**; with **Tags** on, your own tags that are named in the words are there too. Take off the ones you don't want, then press **Add these**: each name's first mention becomes a link, and the tags go on. **Not now** folds the box away until you open the page again. Nothing is linked or tagged until you press it, and the app only matches names it already holds: no AI is asked.
- Tables, turns and parts that open: a note brought in from elsewhere (or pasted in) can hold a table, a list of turns at the top that jumps to each turn when you click it, and parts with a small arrow that open and close when you click their title. Their text is kept as it came: typing elsewhere in the note never changes them. They can't be typed into here; the words around them can.
- Type **/** at the start of a line for the menu: headings, lists, a to-do line, a picture or a file.
- Paste or drop a picture or a file into a note, and it is kept with it.
- On a Mac, a PDF or a picture asks first what you'd like to do with it: keep it and make a note of its words, make a note of its words only, or keep it only. The note of its words is a normal note you can highlight and comment on; it says which file the words came from and links to it. A kept picture has a small **Lift the words** button under it, for later. The words are read on your own computer by the Mac itself: nothing is sent anywhere and no AI is used. A scan or a picture may get a few words wrong, so its note says "check the words". Tables in a PDF can come out jumbled.
- **Select words** and a small bar shows under them, apart from the bar for how words look: **Highlight** (yellow behind the words; on highlighted words it reads **Remove highlight**; the other colours are on the bar above), **Comment** (your comment, kept with the words under the text) and **Ask about this** (your question, kept as a comment, and Sovran Advisor answers it in the comment's thread). The words may run over several lines, as the words of a PDF do. This needs Writing and thinking on (Settings › Modules).
- **…** (at the top right of a note) holds **Delete** and the other things you can do with a note, like sharing it to Group Circle. **Delete** moves the note to **Recently deleted**, which you open with the small **trash can** at the top of every page. Nothing is ever really gone: open it there and put it back.
- **Ask your Advisor**, at the top of every page, answers questions about the note you are looking at. See [The row at the top of every page](/help/top-row).

## Boards

**Boards** (at the top of Notes) holds whiteboards of their own, each an endless space to work through ideas.

- **New board** makes one and opens it. Give it a name at the top.
- On the left is a list of your **notes**, **journal entries** and **Inbox items**. Search it, then drag one onto the board, or press its **+**. The card stays linked: change the note and the card changes too. A thing already on the board says *On the board*.
- **Card** adds a quick card of your own words (a sticky note). Hover it and press the note button to **make it a real note**; the card then points at that new note.
- **Double-click** a note, journal or Inbox card to open it on the right, read it and change it without leaving the board. **Open the page** goes to its own page.
- **Inbox** opens a window with your Inbox items (waiting and snoozed). Tick one or several and press **Put them on the board**; they stay in your Inbox.
- **Task** opens a window with all your open tasks, grouped by **Missed**, **Today**, **Upcoming**, **No date** and **Someday**, with their time, *Must* and where they live. Search it, tick one or several and press **Put them on the board**.
- **Text** puts words straight on the board. **Arrow** joins two cards with a line: press Arrow, then the card it starts from, then the card it points to.
- Boards have no Pen. Any ink drawn on a board before still shows, and **Clear drawing** takes it all away, with **Undo**.
- Cards show what they are by a coloured bar on the left: blue for a note, yellow for a journal entry, orange for a task, violet for a person, grey for an Inbox item.
- **Group** adds a coloured box with a name. Drag its name bar and the cards inside move with it; drag its corner to make it larger or smaller; hover it to change its colour.
- Make the list or the open card wider: drag the line beside it. A double-click on the line puts it back. Each width is kept on this computer.
- **Hide notes** folds the list away so the board gets the whole width (**Show notes** brings it back; it is remembered). **Full screen** fills the whole screen with the board; **Exit full screen** or Esc goes back.
- Move around by dragging the empty space, or by scrolling. Zoom with **−** and **+**, or hold Ctrl (Cmd on a Mac) and scroll. **Show all** brings everything into view.
- A board's tile in the Boards tab has a bin to delete it, with **Undo**.
- Boards you made inside a note (**/board**) stay in their note; they are listed under the tiles.

## How it works

Every note is one row in the `notes` table of your database (`schema.sql`), kept on your own computer in the `data` folder. The page as it opens, the lists and the search are `public/notes-home.js` (`GET /api/notes/overview`; its look is `public/notes.css`), and the open note is `public/notes-screens.js`; a pin is `notes.pinned_at`; tables, turn marks (`<a id="…"></a>`), links to them (`#…`) and expandable parts (`<details>`) are each one piece in the editor that keeps its own lines and writes them back unchanged (`public/kept-shapes.js`); the editor every page shares is `public/editor.js`, the / menu is `public/slash-menu.js`, the bar for how words look `public/format-bar.js`, and suggested links `public/suggest-links.js` (`POST /api/links/unlinked`, `unlinkedNames` in `links.js`). Notes are stored as Markdown. Search uses the database's own full-text index. Deleting only marks a note as deleted, so it can always come back. Links are kept in `links.js`; files you add are kept once in `data/files` by `files.js`, with a copy in `data/backups/files`. The words of a PDF or picture are read by `file-words.js` (macOS's own PDFKit and Vision, through `scripts/read-text.js`); the question is `public/file-choice.js`.

The line between the list and the note that you drag is `public/col-divider.js` (`localStorage` `notes.listWidth`).

Boards are the `boards` and `board_items` tables, kept by `boards.js`. A board of its own has `endless` set: its canvas is 20000 by 20000 units, and the page shows a window onto it that you move and zoom (`public/board.js`; where you were is remembered in this browser). A card that points at a note, a journal entry (`journal_entries`) or an Inbox item (`captures`) only keeps which one; its words are read live every time. A group is an item of kind `group` with a `color`; moving it moves the cards whose middle is inside it, in one step on the server. The Boards tab is `public/boards-list.js`, a board's page `public/board-screen.js` (with the list on the left), and the opened card on the right `public/board-peek.js`. The lines between them that you drag are `public/col-divider.js` (`localStorage` `board.notesWidth` and `board.cardWidth`). Boards have their own switch, **Boards** in Settings › Modules (off until you switch it on), and need Writing and thinking on too.
