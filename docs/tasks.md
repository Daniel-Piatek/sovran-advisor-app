---
title: Tasks
module: tasks
paths: ^/tasks$
---
Every task in one place: the ones you add here and every to-do line written in a note, a journal entry or a person's page.

## How you use it

- The tabs at the top are your views: **Today**, **Upcoming**, **All** and **Done**. The number keys switch between them. **Search tasks** finds one in any view.
- With **Tasks in depth** on (Settings › Modules) there are more: **Speedies**, **Reminders**, **Someday**, **Needs a date** and **Missed**. Missed holds tasks planned for an earlier day and not done. They keep their old date until you decide: today, another day, or let it go.
- Add a task with the add button. A task can have a day, a time, a **Must** or **Like** flag, an estimate and a repeat, like every Monday.
- In a task's pop-up, **Start** is the day to begin it and **Finish** is the day it is due. Finish is the task's date everywhere: in Today, Upcoming and the Planner. Until the start day comes, the list shows "Starts" and the day beside the task. The start day can't be after the finish day.
- A web address in a task's title or details shows as a link under the details. Click it to open the page in a new tab.
- A reminder comes in the app while a page of it is open. On your Mac it also comes as a Mac notification, with a sound, even when no page of the app is open, as long as the app is running (it keeps running after you close the browser, until the Mac shuts down). Snooze and Done are in the app. The first time, macOS may ask whether notifications may show: say Allow.
- Open a task to see its **Files** box at the bottom. **Add file** (or drop files on the box) puts a PDF, screenshot, picture or any other file on the task, up to 25 MB each. Files stay on your computer, like pictures pasted into a note. The box shows once the task exists, so add the task first.
- A reminder that you set in a step of the Destiny Quest has a button that takes you back to that step.
- Tick the box to finish a task. A task written in a note is the same task in both places, so ticking it here ticks the line there too.
- With **Tasks in depth** on (Settings › Modules): press **q** anywhere to add a task in one line, like "call Lena tomorrow 20m". Fifteen minutes or less makes it a **Speedy**.
- Keys on the list: **j** and **k** move, **e** completes, **t** today, **m** tomorrow, **x** selects several. Press **?** on this page for every key.

## How it works

Tasks are rows in the `tasks` table (`schema.sql`), kept by `tasks.js`. A to-do line in a page (`- [ ] words`) is read again each time the page is saved, so the line and the task never disagree. The page is `public/tasks.js`; quick add on q is `public/quick-add.js`, and reading a day and an estimate from your words is `public/due.js`. Files on a task are `task-files.js` (table `task_files`, the file itself kept like any pasted file by `files.js`); its box in the pop-up is `public/task-files.js`. Reminders are `public/reminders.js`; the Mac notification is `mac-alerts.js`, which asks every half minute in the background app and marks each reminder told (`reminders.told_at`), so it comes once, and again after a Snooze. It runs only for the real app on port 3300 on a Mac, while Tasks in depth is on; `MAC_ALERTS=off` switches it off. The start day is `tasks.start_day` (schema 90); the links are found by `public/task-links.js`.
