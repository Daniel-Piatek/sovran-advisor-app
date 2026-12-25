---
title: Sovran Quest
module: quest
paths: ^/quest(/(week-\d+(/(transcript|daily|homework|lesson/[\w.:-]+|how/[\w.:-]+))?|calls(/week-\d+)?))?$
---
The Sovran Quest page shows your Quest group's weeks, Week 0 first: each week's lessons, the practice for every day, this week's homework, and the weekly group calls with their transcripts and replays. Daniel opens each week for the group.

**Watch the film:** [Sovran Quest in the Tour](/tour?film=quest) shows all of this in about two minutes, on your computer and on your phone.

## How you use it

- Open **Quests** in the sidebar, in its own part at the bottom with Group Circle. It shows while you are in a Quest group. The weeks are on the left; the newest is **This week** and opens first.
- Once the Destiny Quest is open for you too, a row at the top goes between **Sovran Quest**, **Destiny Quest** and **Group Calls**. **Quests** opens the one you were in last.
- A small **red dot** means something is new there: a new week, or a film, a practice or homework added to one; a replay, a summary or a transcript of a group call; a message from Daniel or a new stage in the Destiny Quest. It goes once you've opened it.
- **INTERMISSION** is the time between the two halves of the Quest: a few things to do, and no group call until the date it names.
- Each week has three tabs:
  - **Lessons**: the week's films in order, each with its own cover picture. **Continue where you left off** starts where you stopped, and each lesson has its chapters.
  - **Every day**: the practice for the whole week, Monday to Friday. Click a ring each time you do it; a day still to come can't be ticked yet. **How to do it ›** plays the practice, then **‹ Complete it** brings you back to tick it. Your rings are the same on your computer and on go Sovran.
  - **This week**: the homework cards, each with where it's done (Journal, Sovran Pattern Report, Sovran Advisor or In Real Life): **Done**, **Write in my Journal ›**, **Open my report ›**, **Ask Sovran Advisor ›** and **Stuck? Ask Daniel**. When Daniel gave a card a name, the chat or entry you start from it is called that, and the button then says **Go on with …** and opens the same one again.
- **Group Calls** lists every call. From 15 minutes before a call until it ends, a red box says **Join on Google Meet**. A call's page has the summary, the replay, **Ask Sovran Advisor about it**, and **The transcript** folded shut: open it to read the whole call and search it (↑ ↓ go from place to place). Select words in it for **Highlight**, **Comment**, **Save to my Inbox** or **Ask Sovran Advisor**; click a highlight to change its comment or remove it.
- In Sovran Advisor you can ask about any week, or "where did Daniel talk about…?": it reads the weeks and their transcripts.
- **On your phone**: once go Sovran is set up, a **Sovran Quest** square on its first screen opens this week, with the same three tabs and Group Calls. **Training Reminders** come at the times you set, and a reminder opens Every day on today. **Stuck? Ask Daniel** is on the first screen. Nothing new to set up: the phone uses the Group Circle key your computer already gave it.
- **Your own AI** (Claude or ChatGPT with your Sovran Library connected) can read your Quest too: ask it about this week's homework, or what was said in a call, and it looks it up.

## How it works

Quest is the module `quest` (Settings › Modules), on in a new install. `quest.js` (the same file as APP Daniel's) reads the weeks; `public/quest-new.js` draws the page (`showQuest` in `public/quest.js` opens it). The weeks come from the Quest shelf in the Sovran cloud with your Sovran Library key (`questWeeks` in `group-feed.js`, `cloud/quest.sql`), asked at most once a minute and kept here for when you are offline. The cloud finds your group from your key, and a week reaches you only once it has opened. The group call's day, time and **Join on Google Meet** link come with the week too (`call` in the week, set by Daniel in APP Daniel); the link is never written into the app or this guide, so a new link reaches everyone with the next week. Ticks, where each lesson was left and transcript highlights are kept on this computer in settings rows `quest.ticks`, `quest.films` and `quest.tmarks` (`setTick`, `setFilm`, `setTranscriptMarks`; `PUT /api/quest/ticks`, `/api/quest/films/:id`, `/api/quest/marks/:week`). The rings are shared with go Sovran through the cloud (`cloud/quest-ticks.sql`), and a lesson watched to the end and a homework marked Done go to Daniel's summary of each student as marks only, never what you wrote (`cloud/quest-summary.sql`). Lessons play from Mux with signed links that come with the week (hls.js from jsDelivr where the browser needs it). A lesson's cover picture is Daniel's own, kept in the cloud's private picture store and named in the week (`cover`); this computer fetches it once with your key and keeps it (`GET /api/quest/covers/<group>/<name>.jpg`, `cloud/group-feed.sql` `picture_ok`). A lesson without one shows a frame Mux picks. The character pictures are go Sovran's own files (`phone/brand/quest`), served at `/brand/quest/<name>.png`. On go Sovran the Quest is `phone/quest-new.js`, with the same shelf and the phone's own Group Circle key; `phone/quest.js` holds the helpers it shares.

The row is `questsRow` in `public/shell.js`, which also draws the red dots; what you've opened is kept in the settings row `quest.seen` (`questNews`, `markSeen`; `GET` and `PUT /api/quest/news`), and for the Destiny Quest in `offer.me` (`opened`). A week can carry its own name (`label`, and `intermission` for one between the halves), set by Daniel in APP Daniel; its number stays what links, ticks and homework are kept by, so the week after the intermission is number 8 and is called Week 7.

Until 29 Nov 2026 there was an earlier Quest page, with a plain link to the daily practice on Xperiencify; everyone moved to this one in one go.
