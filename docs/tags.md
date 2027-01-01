---
title: Tags
module: tags
paths: ^/tags(/|$)
---
Tags cut across everything: one tag can be on notes, journal entries, people, companies, tasks, Inbox items and chats with Sovran Advisor at once. **Tags** (at the top of Notes) lists them, and one tag's page shows all that carries it.

## How you use it

- **Three tags are there from the start**: **Sovran Quest**, **Destiny Quest** and **Offer One** (your first offering). Rename them or remove them if you like; a tag you remove doesn't come back by itself.
- **Your Quests tag themselves**: a journal entry or a chat you start from your homework gets the tag Sovran Quest, or Destiny Quest during the Intermission, and your chats in the steps of the Destiny Quest get the tag Destiny Quest.
- **Tags on a chat**: open the chat in Sovran Advisor and press **+ Tag** above it. What Sovran Advisor then saves for you from that chat (a note, a journal entry or a task), and what you send from it to the Inbox, gets the same tags.
- **Put a tag on**: press **+ Tag** under the title of a note, a journal entry, a person, a company, a task or an Inbox item. Find a tag, or type a new name and choose **Make tag**. Or type **#word** in your writing (for example #retreat); it goes on when the words are saved, and comes off when you take the #word out.
- **Take a tag off**: the small × on the tag. The item stays as it is.
- **Tag many notes at once**: in a list of notes (a tag's notes, No tag yet, All notes or what a search found), press **Select** beside the count. Tick the notes (hold Shift and click to tick every note between two), or **Tick all**. **Tag these** puts one tag on every ticked note: find it, or type a new name. **Take a tag off** offers only the tags the ticked notes carry. Each time, **Undo** changes back exactly the notes that changed. **Done** goes back to opening notes.
- **Find everything with a tag**: in Notes, click the tag's name on the page as it opens. In the Journal, People, Tasks, the Inbox and Sovran Advisor, the **Tags** button over the list shows only what carries the tags you pick. In a search box you can also type **#retreat**.
- **One tag's page** (Notes › Tags, then a tag): a heading for each kind with how many there are and the newest two. **Open all** opens that kind's own screen with the tag picked. **Narrow with another tag** shows only what carries both.
- **A few words and a picture**: on a tag's page, **Add a description** says what the tag is about, and **Add a picture** puts a picture beside its name (it shows small in the Tags list too, never on the tags themselves). You can also write the words in Settings › Tags.
- **The Sovran starter tags**: Settings › Tags › **Add the Sovran starter tags** adds the 13 characters (Medusa to Mystic, in a group Characters) and the 5 Quests (Hero Quest, Phoenix Quest, Quantum Quest, Sovran Quest, Destiny Quest, in a group Quests), each with what it represents and its picture. A tag you already have keeps your own words, picture and group.
- **Pin to the sidebar** on a tag's page puts it under Notes in the sidebar, one click away.
- **Sovran Advisor suggests tags** for an Inbox item, under its suggestion: **Tap to add a tag**. Nothing goes on until you tap. A tag marked **new** is made when you tap it.
- **Settings › Tags** is where you look after them: make **groups** (as many or as few tags in each as you like; one tag sits in one group or none), move groups up or down, rename a tag, join two tags into one, or remove a tag. Removing a tag takes it off every item and never deletes an item; **Undo** puts it back on exactly those.
- Names ignore capitals: Retreat and retreat are one tag. Spaces are allowed.
- An Inbox item's tags go with it into the note, journal entry or task it becomes. Imports from Obsidian and Day One keep their tags.
- Your tags stay on this computer. They never go to the cloud. The starter tags' pictures come from the Sovran cloud once, with this computer's Sovran key, and are kept here after that; without a key the tag shape shows instead.

## How it works

Tags are rows in `tags`, groups in `tag_groups`, and which item carries which tag in `item_tags` (`schema.sql`, steps 78 and 89), all kept by `tags.js`. A #word puts on a tag marked `from_text`; a tag put on with + Tag stays when the words change. Many notes at once: `POST /api/item-tags/many` (`tagMany` in `tags.js`, all or nothing, up to 2000), from Select in the list of `public/notes-home.js`. The screens are `public/tags.js` (the tag row, the Tags button and its menu), `public/tags-screen.js` (the Tags tab and one tag's page) and `public/tags-settings.js` (Settings › Tags). The Inbox suggestion names tags in `capture_suggestions.tags` (`suggestions.js`); they are only offered. A tag's `description` and `picture` (step 79): the picture is a kept file's SHA-256 (`/files/…`) or `sovran:<name>`, which `tag-pictures.js` fetches once from the Supabase web function `tag-pictures` and keeps (setting `tag-picture.<name>`), served at `/api/tag-pictures/<name>`. `STARTER_TAGS` and `addStarterTags` (`/api/tags/starter`) are in `tags.js`. The three first tags are made once by `addFirstTags`, and `carryChatTags` hands a chat's tags to what is saved from it.
