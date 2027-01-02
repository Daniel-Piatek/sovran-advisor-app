---
title: My Life
module: life
paths: ^/life(/|$)
---
My Life holds what you keep up for good and what you are working towards, so every note and task can have one home.

## How you use it

- **Key Elements** are the lasting parts of your life, such as Health, Family or Work.
- Under a Key Element sit its **Goals** (what you want to reach), **Projects** (work with an end) and **Topics** (areas you keep learning about).
- With **My Life in depth** on: **Habits**, a rhythm you keep, such as "Run 3× a week".
- Open an item to see its notes and open tasks, and to write in its thinking space.
- **Overview** shows all your Key Elements side by side, with what is under each.
- **Archive** on an item’s page puts away what is finished. It waits under **Archived** in the list, and **Bring back** returns it.
- Give a note or a task its **Home** in My Life, and it shows on that item's page.
- Press **n** to add a Key Element, and **/** to filter the list by name.
- Make the list wider to read it: drag the line between the list and the page to the right (or to the left to make it narrower). A double-click on the line puts it back. The width is kept on this computer.

## How it works

Every item is a row in the `life_items` table (`schema.sql`) with its kind, kept by `life.js`; rules there keep the structure honest (a Goal stands on a Key Element). The page is `public/life.js`. Sovran Advisor reads a short summary of My Life on every turn, so it knows what matters to you.

The line between the two panels that you drag is `public/col-divider.js`; the width is kept in this browser (`localStorage` `life.listWidth`), not in the database.
