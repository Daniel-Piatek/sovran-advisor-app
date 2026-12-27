---
title: The row at the top of every page
---
The same few things stand at the top right of every page, wherever you are.

## How you use it

- **Ask your Advisor.** Type a question about what you are looking at and press **Enter**. The answer opens beside the page, so you can go on reading. **Open the whole chat** takes you to the same chat on Sovran Advisor’s own page. On a phone the box is at the bottom.
- **The microphone** lets you speak instead of type. See [Dictation and calls](/help/dictation).
- **The trash can** opens **Recently deleted**. Everything you deleted waits there, and you can put it back.
- **The two A’s** make the page smaller or larger, in five sizes. Each part of the app remembers its own size. **Use this size everywhere** gives every part the same one. The sidebar has its own sizes, at the top of [Arrange](/help/sidebar).
- **Light** and **Dark** change the colours of the whole app.

## How it works

The row is drawn in `public/shell.js`; the answer beside the page is `public/advisor-panel.js`, and the sizes are `public/page-size.js` (kept in this browser under `page.sizes`).
