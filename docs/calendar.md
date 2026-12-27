---
title: Calendar
module: calendar
paths: ^/calendar(/|$)
---
The Calendar shows what is fixed in your days: meetings, calls and appointments. Tasks never come here; they belong in the Planner.

## How you use it

- Switch between **Day**, **3 days** and **Week**. The arrows step forward and back, and **Today** brings you back.
- **New event**, or a click in an empty hour, opens a new event. With **Calendar in depth** on, **In words** lets you type it the way you would say it, like “lunch with Lena thu 12:30 1h”.
- Click an event to change it or to write a **Note** about it. Delete one of your own events there too, with **Undo**.
- Drag an event to move it. Or click it once and use the arrow keys: up and down move it a quarter of an hour, left and right a day.
- A thin line shows now.
- **Colours:** your own events are green. Press the coloured dot beside a calendar under **Your calendars** to give it another colour.
- With **Calendar links** on (Settings › Modules) you can add your other calendars by their iCal link. They show beside your own, read only, each in its colour.
- **Add a calendar** (at the top) takes you to the box for a link. To show your Google Calendar, open calendar.google.com on a computer, go to your calendar's **Settings and sharing**, copy the **Secret address in iCal format** and paste it there. Keep that link private.

## How it works

Your own events are rows in the `events` table (`schema.sql`), kept by `events.js`. Other calendars read by link are kept by `calendars.js` and refreshed every ten minutes. The page is `public/calendar.js`; reading an event in words is `public/event-words.js`.
