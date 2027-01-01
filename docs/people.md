---
title: People
paths: ^/(people|companies)(/|$)
---
Your address book with a memory: the people and companies that matter to you, with what you know and wrote about them.

## How you use it

- **New person** (or press **n**) adds someone. **Companies** has its own list.
- **Groups**, beside **People** and **Companies**, lists your email groups, such as the people in your class. **New group** makes one by its name.
- On a group's page, type a name or an address under the list to add someone. **×** takes someone out. **Delete** lets the group go, and **Undo** brings it back.
- If the group has an address that is not someone's main one, their row says so. **Use their main** or **Make this their main** settles it.
- To write to everyone in a group, type a subject under **Emails to the group** and press **Write in Gmail**. Gmail opens with everyone in Bcc, so nobody sees the others' addresses. Write the email and send it there.
- **Your mail app** does the same in your computer's own mail app, if you don't use Gmail.
- Each email you write this way is listed on the group's page. If you didn't send it after all, **×** takes it off. An email to just one person in the group isn't listed.
- **Tagged** lists what carries a tag with the group's name: give a note, a journal entry or a task the tag SQ02, and it shows on the SQ02 page.
- A person's page holds their details, your notes about them, and everything that mentions them.
- **Emails**: one address on each line. Type a new one under the last and press **Enter**. Give an address a label, such as Work or Personal, in the small list beside it.
- The groups someone is in are named under their emails, and each name opens the group.
- With two or more addresses, one is marked **Main**. Group emails and calendar invitations go to it. **Make main** beside another address makes that one the main one. **×** takes an address away.
- The page also lists your **mail** with them, their **events**, documents and files. **Timeline**, beside **Page**, shows all of it by date.
- Once you invite people to your offering in the Destiny Quest, **My invitations** stands at the top of the list. Somebody who has said yes has their welcome, what you agreed on and your meetings at the top of their page.
- **Import** (at the top) brings in your contacts, and helps you join two entries for the same person. Before anything is added, it lists who would come in, each with a red **×**: take off anyone you don’t want, then **Import** adds who is left.
- A person has initials in a circle; a company has a letter in a square.
- With **People in depth** on (Settings › Modules):
  - Type **@** in any text to name a person, or **@@** for a company. Their page lists every place you named them.
  - Log a call, a coffee or a message in one line, with when it happened.
  - Give someone a rhythm (for example every month) and see who is due in the **Reconnect** list.

## How it works

People and companies are rows in the `people` and `companies` tables (`schema.sql`), kept by `people.js`. The main address is the first line of `people.emails`; labels are `people.email_labels`. Groups are `public/people-groups.js` over the `mail_groups` table (`mail-groups.js`, `/api/mail/groups`); an email written in Gmail from a group's page is a row in `mail_group_writes` (schema 93), and the page reads `/api/mail/groups/<id>/history`. The pages are `public/people.js`. Mentions are kept by `links.js`, logged moments by `interactions.js`, and the reconnect rhythm by `reconnect.js`. Importing contacts is `import-contacts.js`; merging two entries for the same person is `merge-people.js`.
