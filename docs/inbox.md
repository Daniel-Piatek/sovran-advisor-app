---
title: Inbox
paths: ^/inbox$
---
The Inbox holds every thought you captured quickly and have not sorted yet. Empty it once a day.

## How you use it

- **Capture** (top of the sidebar, or **⌘K** / **Ctrl+K** anywhere) keeps a thought in seconds without deciding where it goes. It lands here.
- The newest capture stands on top. Open one on the left and sort it on the right. Each choice has a key:
  - **J** makes it a journal entry, **N** a note (or adds it to a note), **T** a task.
  - **H** snoozes it: it comes back by itself on the day you choose.
  - **D** marks it done when it needed nothing, **Backspace** deletes it.
- After each choice the next capture opens, and **Undo** takes the choice back.
- **Sort** shows what still waits. **Snoozed** shows what you put off, and the two small pictures beside it are **Done** and **Trash**, where **Restore** brings a capture back.
- **Inner** and **Outer** separate your own thoughts from things that came from others.
- Sovran Advisor reads each capture and may suggest where it goes. **Accept** takes the suggestion.
- Under its suggestion it may show **links** (pages that connect to the capture) and, with **Tags** on, a few of your **tags**, each with a red **×**. Take off the ones you don't want, then press **Accept**: what is left goes on in the same click. A tag you don't have yet is only offered: it is made when you click it.
- **From a chat with your AI** (needs **go Sovran** on and your library key in Settings › Sovran Library): in the Claude app, after its first answer about your reports or the teaching, Claude asks “Would you like me to keep this chat saved to your Sovran Central?” Say yes, and the chat arrives here as **one item**, marked **From your chat with Claude**; each new question and answer joins it. You can also type “save this” at any time. If you have edited, sorted or deleted the item, what comes after starts a new one, “(continued)”. The first time, Claude asks your permission to use the tool: choose **Always allow**.
- **From your phone** (Settings › Modules › **go Sovran**): in Settings › go Sovran, press **Make my phone link** and scan the code, add **go Sovran** to the phone's home screen, then choose **My own thought** or **From someone else** and speak or type. If the phone can’t save your words, copy them before you leave. If the drop box refuses one note, the phone keeps it separately and sends the others. What you keep arrives here within a minute of this app being open. (**Journal entry** there goes straight to your Journal, and **Ask my AI** opens the Claude app, or the ChatGPT app when ChatGPT is Sovran Advisor in Settings: scan the code once more after changing that.) Your own glossary and the Sovran glossary fix the spelling of names and course words at once, and Sovran Advisor then adds commas and full stops; **From your phone, tidied** shows the words as you said them. If something from your phone arrives damaged and can’t be read, a line in your Inbox says when it was sent, so you can do it again.
- Make the list wider to read it: drag the line between the list and the page to the right (or to the left to make it narrower). A double-click on the line puts it back. The width is kept on this computer.

## How it works

Captures are rows in the `captures` table (`schema.sql`), written by `captures.js`. The screen is `public/inbox.js` and the capture box is `public/capture.js`. The suggestions come from `suggestions.js`, which asks Sovran Advisor in the background and only reads. A link is written at the end of the capture’s words, so it goes along into the note or journal entry it becomes; a task keeps plain words. A sorted capture is kept, marked with what it became, so nothing is lost. Phone capture is `phone-drop.js` (the app side), `phone/` (the page on the phone, on GitHub Pages) and `cloud/` (the drop box): A chat saved by your AI comes the same way (`chat-saves.js`, table `chat_saves`): the Sovran Library seals each part for this computer alone, with a public key this computer registered, so it cannot be read in the cloud; a note's `kind` says where it goes (`journal` to the Journal, none to the Inbox); each thought is sealed on the phone with a key only the phone and this computer have, and deleted from the drop box once it is here.

The line between the two panels that you drag is `public/col-divider.js`; the width is kept in this browser (`localStorage` `inbox.listWidth`), not in the database.
