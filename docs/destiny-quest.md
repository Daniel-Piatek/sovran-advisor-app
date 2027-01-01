---
title: Destiny Quest
module: offering
paths: ^/destiny-quest(/(step-\d+|stage-\d+|mission(-\d+)?|offering|messages|finished))?$
---
The Destiny Quest is where you make **Your Targeted Offering**: 33 steps, one decision at a time, from your first idea to the first people you invite. Once Daniel opens it for your group, click **Quests** in your sidebar and it has its own box there, beside **Sovran Quest**.

## How you use it

- The page opens with your mission for the whole Destiny Quest. Each of the four stages has a mission too: it opens when you come to that stage, and after that it stays on the left, above the stage's steps. Click it to see it large again.
- The steps are on the left, in four stages. Each stage has its name and a picture, and the ring around the picture fills as you decide its steps. The steps have the numbers. A **✓** is a step you've decided, the **arrow** is your next one, and an orange **!** means an earlier choice changed, so look at this one again. Beside each stage you see how many of its steps you've decided and the date to finish it by, and once you've finished it, a target with an arrow in it.
- At the top you see which stage you are in and how many of the 33 steps you've decided. Point at it, or click it, and the archer opens: the arrow flies one dot further with each step, the line behind it fills in with the stage's colour, and a ring of the target fills in when you finish a stage.
- The small round arrows on both sides of the step close the columns on the left and on the right, so you have more room. Click them again to bring a column back.
- The middle holds only the step you're on: its film at the top, once there is one, with a **Watched** ring at the right of the step's name to tick for yourself (click it again to take the tick away; when a film ends, its closing picture comes up with **▶ Replay**, and once you've ticked **Watched** that picture stays in the film's place, also when you come back), **What this step is** (its first lines, then each part with a short title on the left; **Read on** for all of it, **Listen** to have it read aloud), **What your charts say** (**Go deeper** for more), and **My choice** in a colored box of its own.
- The column on the right has three parts: **My own notes**, **Advisor** (Sovran Advisor) and **Messages** (with Daniel). Click one at the top of the column to open it; the other two stay in sight there. It stays open when you scroll or go to another step, and the notes are always those of the step you're on. In a narrow window and on a phone, this column is below the step.
- When you start a film, your notes open beside it, so you can write while you watch. **Full screen** makes the film bigger and keeps the notes beside it; **Hide my notes** gives the film all the room. In a narrow window and on a phone, the notes open under the film and close when it ends, and **Show me** takes you to them. What you type is saved by itself.
- What you type is saved by itself. When the words in **My choice** are what you choose, at least for now, click **This is my choice**. Then you’re asked whether to send it to Daniel: **Yes, send it** or **Not now**. The upper right corner of the box then shows whether it was sent, **Change my choice**, and the way to the next step. When you come back to the step, your choice is at the top and everything else is below it.
- Some steps have a list to choose from, with a few examples for each name. Click one and it goes into the box, where you can change it or write your own words instead. In **The area of life**, your first click is your primary area and your second one is your secondary area; click one again to take it away. After you’ve made your choice, the list folds away; **Show the list** opens it again.
- Some steps have a small table to fill in with a few words in each field; **Enter** takes you to the next one. What you write there appears in **My choice** by itself and is saved with it, and a later step may begin with a line from it. If there’s a box for **Notes** under the table, write there whatever you like: it stays with you, and only **Sovran Advisor** can read it to help you.
- **Sovran Advisor** knows the step, what your charts say about it and every choice you've made. Just answer its question. When it offers you words, **Use these words** puts them in the box; the other ideas go under **What I set aside**. Change anything you like, then click **This is my choice**.
- **It can also look in** shows where it may read: your journal and your notes on this step are on, and your other notes and your other chats are off. Click one to switch it on or off.
- A step doesn't fit? **Not for me, leave this step out**. You can come back to it any time.
- Changed your mind? Change the words and save again. Nothing is lost: **Earlier versions** keeps every one, and later steps you may want to look at again get the orange **!**.
- **Messages** is where you write to Daniel about this step and read what he writes to you. A blue dot there means there's something from him to read or answer. **All messages**, right above the box you write in, shows them all.
- **My offering**, at the top, shows everything you've decided on one page. You can **Print** it or **Copy** it.
- A stage is finished when every step in it has a choice or is left out. The next stage then opens, once Daniel has opened it for the group. Step 10 can wait, because talking with people may take you a few days: the second stage opens as soon as you've decided steps 1 to 9, and you come back to step 10 when you're ready.

## What Daniel can see

Daniel can see which steps you've decided, each choice you've sent him, what your Advisor writes about your charts, your messages to him, which step you're on, and when you last made a choice. If you haven't made one for 14 days, he gets a note about it, so that he can write to you.

Daniel can't see the words of a choice you haven't sent him, your own notes, your **Watched** ticks, your chats with Sovran Advisor, your journal, or what you write under **What I set aside**.

If you never want to be asked whether to send a choice, write to him under **Messages** in any step, and he'll switch that off for you.

## How it works

This is the module `offering` (Settings › Modules). `offering.js` keeps everything on this computer: every version of a choice in `offer_choices`, the step's notes, draft, set aside and chart reading in `offer_steps`, the words the Advisor offered in `offer_words`, and the rest in settings rows `offer.*`. The page is `public/offering.js` with `public/offering.css`. The steps' words, and which stage is open, come from the Sovran cloud with your Sovran Library key and are kept here for when you're offline; a choice made offline goes up later. The talk in a step is one of Sovran Advisor's own chats with the step added to it (`offering-advisor.js`), so your own Claude or ChatGPT answers. It writes your chart reading too, once, from the parts of your own readings the Library hands over for that step, and then checks it line by line in a second go before you see it. When Daniel updates the readings of your charts, **What your charts say** tells you, and **Write a new one** makes a new reading; the old one stays until you do.
