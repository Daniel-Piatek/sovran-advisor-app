---
title: Timeline
module: people-plus
paths: ^/timeline$
---
The Timeline shows everything that happened in your app on one line, newest on top.

## How you use it

- A thin line marks now: what is still ahead today sits above it, what already happened below.
- The buttons at the top switch each kind on and off: Notes, Journal, Tasks, Events, Inbox, and Calls & meetings.
- **Inbox** is every thought you captured and everything else that came into your Inbox. It stays here after you've sorted it.
- **Calls & meetings** is contact outside the app, such as a call, a meeting, a coffee or a message. You add one in a line on the person's page, under Timeline.
- The search keeps the rows with every word you type.
- Click a row to open the thing where it lives.
- Each person and company page has its own Timeline tab with the same stream, for them alone.

## How it works

The Timeline keeps nothing of its own: `timeline.js` reads it each time from your notes, journal, tasks, events and captures. The page is `public/timeline.js`. Each kind has its own icon and its own word, so you can tell them apart without colour.
