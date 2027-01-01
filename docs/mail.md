---
title: Mail
module: mail
paths: ^/mail(/|$)
---
Your own mail, kept in the app, live with Gmail.

## How you use it

- **Your list.** The newest conversation stands on top. The name of the sender is in turquoise.
- **Inbox, Drafts, Sent and the others are folded away.** The small word beside the title says where you are, usually **Inbox**. Press it, and its arrow opens two rows: **Inbox**, **Drafts**, **Sent** and **Done**, and under them your Inbox split up into **Important**, **Calendar**, **Money**, **Newsletters** and **Other**. Press it again to fold them away. If an email did not go, it says so there.
- The app sorts your Inbox into those five by itself. What fits none of the first four goes to **Other**. Hold the pointer on an email’s subject to see why it’s where it is.
- **Reading.** An email fills the whole width and height there is. Above it stand two short lines: the subject, then **From** and **To**. They stay small when you make the page larger. The plus beside a stranger adds them to People.
- **Show images** loads the pictures in an email, and remembers it for that sender. Until you press it no picture loads, so the sender can't see that you opened it. Nothing in an email can run on your computer.
- **Reply** opens your answer in the conversation. **Task** makes a task of the email. The bin moves it to Gmail’s Trash.
- **Keys:** **e** done (it leaves the Inbox), **h** remind me later, **r** reply, **c** new email, **t** task, **j** and **k** the next and the previous one, **⌘K** for everything else.
- Drag the line between the list and the email to give either one more room.
- With more than one account, the buttons above the list show all of them together or one at a time. **Settings › Mail › Import and sync** brings in older mail and shows how the link with Gmail is going.

## Writing an email

- **New email** opens a large window over Mail. Type a name, an address or a group into **To**.
- **Make a group once, then use its name.** Paste all the addresses into **To**. Right under it, press **Keep these … as a group**, type a name, such as Family, and press it again. From then on you type the name. Click the group’s name in **To** to see who is in it, add someone or take someone out.
- A group follows your contacts. Someone in People gets group emails at their main address, so when you change it on their page, the group changes with it.
- If a group has an address that is not their main one, the group's box says so under their name. **Use their main** sends to the main address from now on. **Make this their main** makes the group's address the main one on their page.
- With more than one person **nobody sees the others**: they go in Bcc and your own address stands in To. “Let them see each other” changes that.
- **From** is there when Gmail lets you send from more than one address (Gmail › Settings › Accounts › Send mail as). A new email starts from the address you used last; an answer leaves from the address the email came to.
- Paste from Gmail, a document or a web page: lists, bold, links, colours, fonts and sizes come along. On the dark theme the colours look a little lighter here, so you can read them; the email goes out with the real ones, and **See it as they will** shows them. Select words to change how they look, or use the small tools at the foot.
- **Say it** (with Dictation on): talk the way you talk, press **Write it**, and your Advisor writes the email, with a subject, and to the person or group you named if you know only one by that name. In an email that has words already, say what to change or add. It never sends: you read it, and “Put it back as it was” undoes it.
- The eye shows the email **the way they will get it**, on a computer and on a phone.
- The arrow beside Send is **Send later**: this evening, tomorrow, Monday, or a day and time of your own. The app has to be open then.
- What you write is saved as you type and waits in Drafts. The small bin throws it away, with Undo.

## How it works

Mail needs your own Google sign-in (`google.js`). Messages are kept in the `mail_messages` and `mail_threads` tables (`schema.sql`); `mail-sync.js` keeps them live with Gmail, and `mail-send.js` sends. **Say it** is `mail-say.js`: your Advisor’s AI gets what you said, the email so far and the email you’re answering, runs once with no tools, and gives back the words. The page is `public/mail-app.js`; the window for writing is `public/mail-window.js`, its people and groups `public/mail-people.js`, and what a paste becomes `public/paste-words.js`; an email you read stands in `public/sealed-frame.js`; importing is `public/mail.js`; what stands above an email is `public/mail-head.js`, and `public/mail-fill.js` lets a fixed width go so the email fills the frame.
