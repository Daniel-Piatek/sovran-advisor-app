---
title: Planner
module: planner
paths: ^/planner(/|$)
---
The Planner is one day where your fixed events and the tasks you choose meet, so you can see whether the day really fits.

## How you use it

- **Your day.** Events come in from the Calendar as solid blocks; you move those in the Calendar. Your tasks go around them.
- **Tasks to place**, on the left, holds what waits for a day: **Missed** (planned for an earlier day and not done), **Upcoming** and **No date**.
- Drag a task onto the day, or press **Place** to put it where there is room. The **×** on it sends it back.
- **Plan my day** (or **p**) is the quick way: it says how much time is free, you tick what belongs in the day, and press **Put them in the day**.
- **Highlight** is the one thing that makes it a good day. Press the star on a task to choose it.
- The line above the day counts honestly: your meetings and your tasks against the time you have. When it is too much it says so and suggests what to move. It never stops you.
- **Time block** (or **b**) keeps a stretch of time for one kind of work, such as **Deep Work**. Drop tasks into it.
- **Routines** are things you do again and again, like a run. Add one once, then drag it into any day.
- **Order** shows the day as a list, **Hours** shows it by the clock. **v** switches between them. In **Hours** you can see one day, **3 days** or the **Week**.
- **Week** at the top shows the seven days side by side and **This week’s goals**. **Plan my week** goes through it with you step by step. **Quarter** looks back on three months.
- **Close the day**, at the foot, ends it in a few lines: what got done, and what happens with the rest.
- **Settings**, at the top right, sets when your day starts and ends, and how long a task counts when it has no estimate.
- Make **Tasks to place** wider to read it: drag the line between it and the day to the right (or to the left to make it narrower). A double-click on the line puts it back. The width is kept on this computer.

## How it works

The day is worked out by `planner.js` from your events and your tasks. Planning a task gives it that day, so it shows on that day in Tasks too; it never goes on the Calendar. The page is `public/planner.js`; the order of the day is `public/day-order.js`, and the hours and routines (with Calendar in depth) are `public/day-hours.js`. The week and its planning are `public/planning.js`, the quarter `public/quarter.js`, closing the day `public/shutdown.js`.

The line between the two panels that you drag is `public/col-divider.js`; the width is kept in this browser (`localStorage` `planner.listWidth`), not in the database.
