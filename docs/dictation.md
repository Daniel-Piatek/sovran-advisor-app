---
title: Dictation and calls
module: voice
---
Speak instead of typing, anywhere in the app, or talk with Sovran Advisor as on a phone call.

## How you use it

- **Hold and speak.** Put the cursor in any field, hold the **right Option** key (**Right Alt** on Windows), speak, and let go. Your words land where the cursor is. **Escape** throws them away.
- **Hands free.** Press the microphone at the top of the page, speak, and press **Done**.
- If the cursor is in no field, your words are copied, so you can paste them.
- **Settings › Dictation** has everything you said, with a search and **Copy**, and lets you choose another key.
- **Settings › Glossary** holds the words it should get right, such as names. When you correct a word it misheard, it offers to remember it.
- **Call** (beside **Send** in Sovran Advisor) starts a call. You speak and it answers aloud. You can talk over it. When it wants to change something it asks first, and you say yes or no. The whole talk is in the chat afterwards. **End call** ends it.
- **Settings › Voice** chooses the voice and how fast it speaks.
- In Mail, **Say it** writes a whole email from what you say. See [Mail](/help/mail).

## How it works

Dictation is `public/dictation.js` with `dictation.js`; the call is `public/call.js` with `call.js`. With an ElevenLabs key (Settings › Dictation) your voice goes to ElevenLabs to be turned into words; without one, a free voice model on this computer does it and your voice never leaves it (`voice-local.js`). Every dictation is kept as text in the `dictations` table (`schema.sql`).
