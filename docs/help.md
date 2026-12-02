---
title: Help
paths: ^/help$|^/told-daniel$
---
Help, in your sidebar, is where you tell Daniel about a problem or a question, read his replies, and find a short page for each part of the app.

## How you use it

- Open **Help** in your sidebar. A red number beside it means Daniel has replied to something you sent.
- **Tell Daniel** is at the top: press **Tell Daniel about a problem or a question**, say what it is, and send it. Under it is everything you sent him, newest first, with his replies. You can answer him under each one.
- **Help pages** come next: one short page for each part of the app. The **?** after a page's title opens the same page beside it.
- To get the newest version of Sovran Central, open the **Updating Sovran Central** page.

## How it works

`public/help.js` draws Help at /help: Tell Daniel and his replies first (`public/told-daniel.js`, while the `tell` module is on), then the list of pages (while the `help` module is on). Each page is a file in `docs/`, read by `docs.js`. The old address /told-daniel leads here.
