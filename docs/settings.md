---
title: Settings
paths: ^/settings$
---
Settings is where you decide how the app works for you.

## How you use it

Each part is one line; click it to open it. **Open all** opens them together. A part shows only while its module is on.

- **Modules** switches the optional parts of the app on and off: Tasks, Planner, Calendar, My Life, Dictation, Help pages and more. A part that is off disappears from the sidebar but keeps everything you wrote in it.
- **Sidebar** puts the sections of the sidebar in your own order, with thin lines between them where you want them (**Arrange the sidebar**), makes the sidebar smaller or larger, or puts it back as it came (**Reset**). See [Your sidebar](/help/sidebar).
- **Sovran Advisor's AI** chooses Claude or ChatGPT. **Check** tests that it is installed, signed in and answering (it asks one tiny question), and shows one plain result: it works, the program isn't found, it isn't signed in, a Free Claude plan (Claude Code needs Pro or higher), or what else went wrong. Anything but "works" comes with every step to put it right. If it says you aren't signed in, press **Sign in to Claude** (or **Sign in to ChatGPT**): the sign-in page opens in your web browser. Press **Authorize** there (for ChatGPT, **Continue**), come back, and Settings checks again by itself. If the Claude page shows a code instead, paste it into the box under the button and press **Send code**. If the button doesn't work, **other ways to sign in** opens the steps for Terminal, starting with restarting Sovran Central (on a Mac, click its icon), because an app left running from before you logged out can't see your sign-in. If Sovran Advisor stops answering because your Claude or ChatGPT sign-in ran out, its answer says so and points here.
- **What Sovran Advisor may do alone** sets, for each kind of action, whether it just does it or asks you first. **Always allowed** lists what you said yes to for good, and **Activity** lists everything it did.
- **Updates** gets the newest version with one press (**Check for updates**, then **Update now**), with a whole copy of your notes first and a tick for each step; **Go back to the version before** undoes it. It says **Update ready** when the app's hourly look finds a new version. See [Updating](/help/updating).
- **Sovran Library** is where you paste your library key, if you were given one.
- **Tags** is where you look after your tags and their groups. See [Tags](/help/tags).
- **Google** and **Mail** (while Mail is on) connect your Google account, say one switch at a time what the app may do there, and bring in older mail. See [Mail](/help/mail).
- **Dictation**, **Glossary**, **Voice** and **Voice log** belong to speaking instead of typing. See [Dictation and calls](/help/dictation).
- **Restart** stops the app and starts it again. Your data stays as it is.
- **Library**, the last part, shows how the app looks: every colour, font and piece the screens are built from. See the Library help page.
- Other parts show here while their module is on, such as **go Sovran** or **Backups and moving**.

## How it works

The settings are rows in the `settings` table (`schema.sql`). The list of modules and their switches is `modules.js`; each module says what belongs to it. The page is `public/settings.js`; how its parts fold is `public/settings-sections.js`. Updates is `public/update-settings.js` and `app-update.js` (`GET /api/update`, `POST /api/update/check`, `POST /api/update`, `POST /api/update/undo`). The Check button is `checkAssistant` in `ai.js` (`POST /api/assistant/check`: `--version`, then `claude auth status` or `codex login status`, then one question) and its steps are `public/ai-check.js`. **Sign in to Claude / ChatGPT** starts the program's own sign-in (`startSignIn` in `ai.js`: `claude auth login --claudeai` or `codex login`, which open the page in the browser and wait for it on this computer); `POST /api/assistant/signin` starts it, `GET` says how it is going, `POST /api/assistant/signin/code` passes on Claude's code, `DELETE` stops it. On a Mac, the app is started at log-in and ended at log-out by a login agent (`scripts/login-agent.js`, set up by the Dock icon); the icon replaces an app it finds left over from an earlier log-in.
