---
title: Sovran Advisor
paths: ^/assistant(/|$)
---
A chat with Sovran Advisor, your own AI, inside the app. It can read and write your notes, journal and tasks when you ask.

## How you use it

- **New chat** starts a conversation. Earlier chats are listed beside it.
- **Folders** keep the chats in order. They stand under *Folders*, and **+ New** beside that title makes one. A folder can hold chats and other folders, up to three levels deep (for example Clients › 2026 › one client). Click a folder to open or close it.
- **Move a chat**: drag it onto a folder, or press **Move to…** above the open chat (**Rename** and **Delete** are there too). Drag it onto *Not in a folder* to take it out. A chat is in one folder at a time.
- A folder's **•••** menu: **New chat here** (the new chat starts in that folder), **New folder inside**, **Rename**, **Move up** and **Move down** (your own order), **Move to…**, **Link to…** and **Delete folder**. Deleting a folder deletes no chat: what it held moves up one level, and **Undo** puts it back.
- **Link to…** links a folder to a person, company, note or My Life item. A small link mark with the count sits on the folder's row; it opens a pop-up of the linked pages (click one to open it, × unlinks it, Link to… adds another), and that page gets an **Advisor chats** section with the folder and its chats.
- **Link to…** above the open chat links that one chat the same way. A folder's link covers every chat in it, the chats in the folders inside it too; a chat's own link covers only that chat, never its folder.
- **Call** (beside **Send**) lets you talk with it aloud. See [Dictation and calls](/help/dictation).
- **Save chat to Inbox** under an answer keeps the whole chat, up to that answer, as one Inbox item. Press it again after more answers and the same item grows. If the item was already sorted, it says where it went and offers **Return card to Inbox and save**.
- Ask for a plain text, Markdown or PDF file, and a **Download** button shows under the reply. To have a copy put straight into your Downloads folder when you ask for that, switch on **Settings › Sovran Advisor downloads › Save directly to Downloads when I ask**.
- **Sign in to Claude** (or **Sign in to ChatGPT**) shows under an answer that couldn't come because your sign-in ran out. Press it and the sign-in page opens in your web browser. Press **Authorize** there (for ChatGPT, **Continue**). Then press **Ask again**, and your question is sent again for you.
- You don’t have to come here to ask: **Ask your Advisor** stands at the top of every page. See [The row at the top of every page](/help/top-row).
- **Tags**: **+ Tag** above the open chat puts a tag on it. What Sovran Advisor saves for you from that chat gets the same tags. See [Tags](/help/tags).
- **Find a chat or a tag** finds a chat by its name or by a tag it has, in any folder, and shows which folder it is in. **Tags**, inside the same box, shows only the chats with the tags you pick.
- Type and press **Enter** to send; **Shift+Enter** starts a new line. **Stop** ends an answer early.
- **Point it to a page**: type **[[** in the box. A list opens that narrows as you type: pages whose name fits first, then notes and journal entries with the words inside them. Pick one (arrows and Enter, or a click) and its name goes in as [[Its name]]; Sovran Advisor reads exactly that page. Don't remember the words? The last line, **Ask Sovran Advisor to find it**, puts [[find: what you typed]] in your question, and it searches by meaning. **Escape** closes the list.
- Under an answer, **Citations** are the pages it used: click one to open it.
- When it does something for you, it shows a card. A task you asked for is added at once (with **Undo**). A change you did not ask for in so many words waits for **Apply** or **Dismiss**. When you correct a note that still waits for your **Approve**, the new version takes its place, so there is one button to press.
- When several cards wait at once (a plan of many moves), **Apply all** does every one still waiting. **Dismiss** the ones you don't want first.
- Settings › **What Sovran Advisor may do alone** decides what it does by itself and what waits for your yes.
- Choose which AI answers (Claude or ChatGPT) in Settings › **Sovran Advisor's AI**.
- With **Model and effort** on (Settings › Modules; on unless you switch it off), two choices sit at the top of the chat, beside **Wide view**. **Model** picks which model answers. With Claude: Haiku is quick and light, Sonnet balanced, Opus thinks deeply, Fable is the most capable and uses your plan fastest. With ChatGPT: GPT-6 Luna is quick and light, GPT-6.1 Terra balanced, GPT-6.1 Sol for everyday work, GPT-6 Astra the most capable. **Effort** is how long it thinks before answering, from Low to Max. Each chat keeps its own choice, and a new chat starts with the last one you made. **Usual** leaves it to Claude or ChatGPT. Claude and ChatGPT each keep their own choice. A line in the chat shows when the model changed.
- Make your list of chats wider to read it: drag the line between the list and the chat to the right (or to the left to make it narrower). A double-click on the line puts it back. The width is kept on this computer.

## How it works

The assistant is Claude Code (or OpenAI's Codex) running on your own computer with your own plan; no API key is needed. `assistant.js` starts it, each conversation in its own folder. It reaches your data only through the app's own tools in `assistant-tools.js`, served to it by `mcp.js`. What it may do alone is checked by `permissions.js` at every step. The model and effort are kept by `ai-pick.js` and passed to Claude Code as `--model` and `--effort`, and to Codex as `--model` and `model_reasoning_effort`. The page is `public/assistant.js`. The [[ list is `public/chat-pages.js`, asking `GET /api/links/chat` (`chat-pages.js`: names first, then the full-text index's matches inside notes and journal entries); when you send, `pagesNamed` tells the AI which page each [[name]] is, by its id, in a line it reads with your question but that isn't shown as yours. Folders are `chat-folders.js` (tables `chat_folders` and `chat_folder_links`, and `conversations.chat_folder_id`; schema 84) and `public/chat-folders.js`; which folders are open is kept in this browser.

The line between the two panels that you drag is `public/col-divider.js`; the width is kept in this browser (`localStorage` `assistant.listWidth`), not in the database.

How it answers when you bring something from your life, or ask about the Sovran teaching or your design, comes from Daniel's guide in the Sovran Library. `library-guide.js` fetches it fresh at the start of every chat with your Library key and hands it to the AI whole; each good copy is kept in your data folder for when the Library can't be reached (the AI is told it is a kept copy, and the day its words last changed). Without a key, or before a first copy, it gets a short guide built into the app. A search sent to the Library that carries a name from your People is marked on its step under the answer and in Settings › Activity (`people-names.js`).
