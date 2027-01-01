---
title: Updating Sovran Central
paths: ^/help/updating$
---
To get the newest version of Sovran Central (an update, an upgrade, a new version), press one button in Settings.

## How you use it

1. Open **Settings** and find **Updates** near the top. When a new version is out, a small red **Update** stands under **Settings** in your sidebar, and here it says **Update ready** beside the title. The app looks every hour by itself; it never installs anything without you.
2. To look now, press **Check for updates**. You see what is new, in a short list.
3. Press **Update now**. Each step gets a tick as it goes: a whole copy of your notes, your own changes to the app kept, a mark to come back to, the new version, what it needs, a check that the new version starts, and starting again. It takes a minute or two.
4. The app restarts and the page comes back by itself, showing what came in.

Before it says **Updated**, the new version is started once on a copy of your notes, with nothing sent anywhere. If it does not start, the update is taken out again by itself and your app stays exactly as it was.

What is kept: everything you wrote (notes, journal, people, tasks), your settings, and any changes you made to your own copy. A newer version upgrades your database by itself, after keeping a whole copy of it.

**To go back** to the version before, press **Go back to the version before** under "Updated". If the update also moved your notes forward, it says so first: your notes then go back to how they were just before the update, and anything you wrote since is kept in a copy in your backups folder, so nothing is lost. Going back is checked the same way: the version before must start on the notes it will open, or nothing changes. An older version never opens notes that a newer one moved forward: it says so instead.

If your computer switches off in the middle of an update, or while going back, the app puts things back by itself the next time it starts: the version you had before, with your notes as they were. This page then says what it did, and you can try again.

**Installed from a zip?** The button works for you too: the first time it looks, it makes your copy able to update itself, without changing any of your files.

**If it says it stopped at a database step.** This only happens when you, or your AI, changed how the app stores your notes, and the new version changes that too. The app can't put those two together by itself, so it stops before it changes anything, and you can keep using your app as it is. Press **Copy** beside the line it shows and paste it into Claude Code, or into Codex on your own computer. It shows you both changes and asks you before it does anything.

**If the button can't do it** (for example the update clashes with a change you made to the app yourself, or git is not on your computer), it puts everything back as it was and shows this one line. Open **Claude Code**, start a new chat, paste it and press Enter. With ChatGPT, Codex must run on your own computer, not in the cloud (in the cloud it cannot find the app): open **Terminal**, type `cd ~/"Sovran Advisor"; codex`, press Enter, then paste the line:

> Update Sovran Central by following https://github.com/Daniel-Piatek/sovran-advisor-app/blob/main/INSTALL.md

Claude Code (or Codex) then does the update with you and asks before combining your change with the new one. To go back that way, paste "Undo the last Sovran Central update".

**Mac and Windows.** The button is made for both. It has not been tried on Windows yet, so if anything looks wrong there, use the Claude Code line above.

## How it works

From step 90 on, `db.js` saves a fingerprint of each database step it runs (in `settings`, as `db.step.N`). Before the new version comes in, the app looks at the numbers your database and the new version have both used, and stops if your database ran a different step under one of them. The new version's own steps are listed in `db-steps.json`.

Settings › Updates is `public/update-settings.js`; the steps are `app-update.js`, the same as the section "For Claude or Codex: updating it" in `INSTALL.md`. The copy of your notes is `data/backups/before-update-<time>.db` (the newest three are kept), your own changes are saved as their own git step, the mark is a tag `before-update-<day>`, and the new version comes in with `git merge` (a clash is undone with `git merge --abort`). `npm install` runs only when what the app needs changed. The hourly look (`git fetch`) is listed under Settings › Background jobs. What it knows is kept in a small file, update.json, in the data folder. Your data lives in the `data/` folder, which an update never touches.
