// The Check button (Settings › Sovran Advisor’s AI, ai.js, 2026-11-12, the owner’s wish): asks the AI one tiny
// question and shows one plain result. Anything but “works” comes with every step to put it right, written for
// someone who has never opened Terminal: how to open it, the exact line to type (with a Copy button), what the
// browser shows, what to press, and to press Check again at the end. The words follow the install guide’s.

import { el, request } from './ui.js';

const PLANS = { pro: 'Pro', max: 'Max', team: 'Team', enterprise: 'Enterprise' };
const HELP_LINE = 'Still stuck? Post in the Sovran WhatsApp group with a screenshot of this page and a sentence about what you did.';

// A line of words with **bold**, [keys] and `typed text`.
function rich(text) {
  const parts = [];
  const pattern = /\*\*(.+?)\*\*|\[(.+?)\]|`(.+?)`/g;
  let at = 0;
  for (const m of text.matchAll(pattern)) {
    if (m.index > at) parts.push(text.slice(at, m.index));
    if (m[1]) parts.push(el('b', {}, ...rich(m[1])));
    else if (m[2]) parts.push(el('kbd', {}, m[2]));
    else parts.push(el('code', {}, m[3]));
    at = m.index + m[0].length;
  }
  if (at < text.length) parts.push(text.slice(at));
  return parts;
}

// The exact line to type, with a Copy button beside it.
function typeLine(line) {
  const copy = el('button', { type: 'button', class: 'button button-quiet', onclick: async () => {
    try { await navigator.clipboard.writeText(line); copy.textContent = 'Copied'; } catch { copy.textContent = 'Select it by hand'; }
  } }, 'Copy');
  return el('div', { class: 'ai-check-line' }, el('code', {}, line), copy);
}

const step = (text, ...more) => el('li', {}, el('div', {}, ...rich(text)), ...more);

// The words that differ between a Mac and Windows.
function keysFor(platform) {
  const mac = platform !== 'win32';
  return mac ? {
    mac, shell: 'Terminal', enter: '[return]', paste: '[⌘ command] + [V]', click: 'hold [⌘ command] and click it',
    open: '**Open Terminal.** Press [⌘ command] + [space], type **Terminal**, and press [return]. If Terminal doesn’t appear: click **Finder** in the Dock, press [⌘ command] + [shift] + [U] to open the Utilities folder, and double-click **Terminal**.',
    close: 'Close Terminal: press [⌘ command] + [Q].',
  } : {
    mac, shell: 'PowerShell', enter: '[Enter]', paste: '[Ctrl] + [V] (or right-click)', click: 'hold [Ctrl] and click it',
    open: '**Open PowerShell.** Press the [Windows] key, type **PowerShell**, and press [Enter].',
    close: 'Close PowerShell: type `exit` and press [Enter], or close its window.',
  };
}

// The line that signs in: Claude Code’s own, or Codex’s (the one the app found, quoted when it is a path).
// On Windows `codex.cmd`: PowerShell often refuses plain `codex` (npm's .ps1 launcher) with "running scripts is disabled".
function signInLine(state) {
  if (state.provider === 'codex' && state.platform === 'win32') return 'codex.cmd login';
  if (state.provider === 'codex') return `${state.command === 'codex' ? 'codex' : `"${state.command}"`} login`;
  return 'claude auth login';
}

// Signing in, from opening Terminal to pressing Check again.
function signInSteps(state, k) {
  return state.provider === 'codex' ? codexSignInSteps(state, k) : claudeSignInSteps(state, k);
}

function claudeSignInSteps(state, k) {
  return el('ol', { class: 'ai-check-steps' },
    step(k.open),
    step(`**Type this line exactly and press ${k.enter}.** Or press **Copy**, click inside the ${k.shell} window, paste with ${k.paste}, and press ${k.enter}.`, typeLine(signInLine(state))),
    step(`If ${k.shell} says it doesn’t know \`auth\` (an older Claude Code), type \`claude\` instead and press ${k.enter}. Press ${k.enter} to accept its setup questions, and when it asks how to sign in, choose **Claude account with subscription**.`),
    step(`**Your web browser opens a Claude page.** Sign in with the Claude account that has your paid plan (Pro or higher), and press **Authorize**. If the browser doesn’t open by itself, ${k.shell} shows a long web address starting with https: ${k.click}, or copy it into your browser.`),
    step(`**If the page shows a code instead,** press its Copy button, click inside the ${k.shell} window where it says “Paste code here”, paste with ${k.paste}, and press ${k.enter}.`),
    step(`**${k.shell} says the sign-in worked** (“Login successful”). ${k.close} It doesn’t need to stay open, and neither does the Claude app. You only do this once.`),
    step('**Come back to this page and press Check again** (the button just above these steps). It should now say Sovran Advisor works.'));
}

// ChatGPT: Codex signs in with the ChatGPT account (any plan; Plus or higher is best). The words are Codex’s own
// (codex login, Codex 0.167): “Signed in to Codex” in the browser, “Successfully logged in” in Terminal.
function codexSignInSteps(state, k) {
  const line = signInLine(state);
  return el('ol', { class: 'ai-check-steps' },
    step(k.open),
    step(`**Type this line exactly and press ${k.enter}.** Or press **Copy**, click inside the ${k.shell} window, paste with ${k.paste}, and press ${k.enter}.`, typeLine(line)),
    step(`**Your web browser opens an OpenAI sign-in page.** Sign in with your ChatGPT account (the same one you use in the ChatGPT app), and press **Continue** if it asks you to allow Codex. When the page says **Signed in to Codex**, you can close that browser tab. If the browser doesn’t open by itself, ${k.shell} says “If your browser did not open, navigate to this URL” with a long web address under it: ${k.click}, or copy it into your browser.`),
    step(`**If signing in in the browser doesn’t work** (the page hangs or shows an error): click inside the ${k.shell} window, press [control] + [C] to stop, then type this line and press ${k.enter}. ${k.shell} shows a link and a one-time code: open the link, sign in to ChatGPT, and type the code there. The code works for 15 minutes.`, typeLine(`${line} --device-auth`)),
    step(`**${k.shell} says “Successfully logged in”.** ${k.close} It doesn’t need to stay open, and neither does the ChatGPT app. You only do this once.`),
    step('**Come back to this page and press Check again** (the button just above these steps). It should now say Sovran Advisor works.'));
}

function installSteps(state, k) {
  const claude = state.provider === 'claude';
  if (!claude && !k.mac) return codexWindowsSteps(state, k);
  if (!claude) return codexInstallSteps(state, k);
  const install = k.mac ? 'curl -fsSL https://claude.ai/install.sh | bash' : 'irm https://claude.ai/install.ps1 | iex';
  return el('ol', { class: 'ai-check-steps' },
    step(k.open),
    step(`**Type this line exactly and press ${k.enter}.** Or press **Copy**, click inside the ${k.shell} window, paste with ${k.paste}, and press ${k.enter}.${k.mac ? ' If it asks for your Mac password, type it (nothing shows while you type) and press [return].' : ''}`, typeLine(install)),
    step(`**Wait until it says it’s finished** (a minute or two) and you can type again.`),
    step(`**Sign in, in the same window.** Type this line and press ${k.enter}. Your browser opens a ${claude ? 'Claude' : 'ChatGPT'} page: sign in with your ${claude ? 'paid Claude account (Pro or higher) and press **Authorize**' : 'ChatGPT account and allow Codex'}.`, typeLine(claude ? 'claude auth login' : 'codex login')),
    step(`When ${k.shell} says the sign-in worked, close it. ${k.close}`),
    step('**Restart Sovran Central** so it finds the new program: press **Restart the app** lower down on this page.'),
    step('**Come back here and press Check again.**'));
}

// ChatGPT on a Mac: Codex comes inside OpenAI’s ChatGPT app (the install guide’s way), so the app first; Codex on
// its own (npm, next to Node.js, which Sovran Central already uses) only if the app still can’t find it.
function codexInstallSteps(state, k) {
  return el('ol', { class: 'ai-check-steps' },
    step('**Get the ChatGPT app** if it isn’t on this Mac yet. Press this link and choose the **Mac** download.',
      el('a', { href: 'https://openai.com/chatgpt/download/', target: '_blank', rel: 'noopener' }, 'Open the ChatGPT download')),
    step('**Open the download.** Click the downloaded file (it ends in **.dmg**) in your **Downloads** folder. In the small window that opens, drag the **ChatGPT** icon onto the **Applications** folder.'),
    step('**Open ChatGPT.** Press [⌘ command] + [space], type **ChatGPT**, and press [return]. If your Mac asks “Are you sure you want to open it?”, press **Open**. Sign in with your ChatGPT account.'),
    step('**Restart Sovran Central** so it finds Codex inside the ChatGPT app: press **Restart the app** lower down on this page.'),
    step('**Come back here and press Check again.** If it now says Codex isn’t signed in, follow the steps it shows.'),
    step(`**If it still says Codex isn’t found,** install Codex on its own. ${k.open.replace('**Open Terminal.**', 'Open Terminal:')} Type this line and press [return] (if it asks for your Mac password, type it: nothing shows while you type). Wait until you can type again, then restart Sovran Central and press Check again.`, typeLine('npm install -g @openai/codex')));
}

// ChatGPT on Windows (2026-12): Codex on its own, installed with npm (it comes with Node.js, which Sovran Central
// already uses). `npm.cmd` and `codex.cmd`, because PowerShell often refuses plain `npm` and `codex`. The app looks in
// npm's own folder too, so no restart is needed after installing.
function codexWindowsSteps(state, k) {
  return el('ol', { class: 'ai-check-steps' },
    step(k.open),
    step(`**Type this line exactly and press ${k.enter}.** Or press **Copy**, click inside the ${k.shell} window, paste with ${k.paste}, and press ${k.enter}.`, typeLine('npm.cmd install -g @openai/codex')),
    step('**Wait until it’s finished** (a minute or two) and you can type again. Lines saying “npm warn” are fine.'),
    step(`**Sign in, in the same window.** Type this line and press ${k.enter}. Your browser opens an OpenAI page: sign in with your ChatGPT account and press **Continue** if it asks you to allow Codex.`, typeLine(signInLine(state))),
    step(`When ${k.shell} says “Successfully logged in”, close it. ${k.close}`),
    step('**Come back here and press Check again.** It should now say Sovran Advisor works.'));
}

// Sign in again, from here (2026-12-30, the owner’s wish): one button starts the program’s own sign-in (ai.js) and
// its page opens in the browser. This page waits, says what to press there, takes the code Claude’s page sometimes
// shows, and when the sign-in has worked, presses Check again by itself. The Terminal steps stay, folded, for when the
// button can’t help.
const SIGN_IN_POLL_MS = 2000;
// `done` says what follows a sign-in that worked: by default, Check again (Settings); the chat offers to ask again.
export function signInPart(state, { recheck = () => {}, done = null } = {}) {
  const claude = state.provider === 'claude';
  const name = claude ? 'Claude' : 'ChatGPT';
  const label = claude ? 'Sign in to Claude' : 'Sign in to ChatGPT'; // whole words, so the help check finds them
  const button = el('button', { type: 'button', class: 'button' }, label);
  const live = el('div', { class: 'ai-signin-live', 'aria-live': 'polite' });
  let timer = null;
  const stopWaiting = () => { clearTimeout(timer); timer = null; };

  const codeBox = () => {
    const input = el('input', { type: 'text', class: 'ai-signin-code', 'aria-label': 'Code from the Claude page', autocomplete: 'off', spellcheck: 'false' });
    const said = el('p', { class: 'empty' });
    const send = el('button', { type: 'button', class: 'button button-quiet' }, 'Send code');
    send.addEventListener('click', async () => {
      said.textContent = '';
      try { await request('POST', '/api/assistant/signin/code', { code: input.value }); said.textContent = 'Sent. Waiting for Claude…'; }
      catch (err) { said.textContent = err.message; }
    });
    return el('div', { class: 'ai-signin-paste' },
      el('p', {}, ...rich('**If the Claude page shows a code instead,** press its Copy button, then paste it here and press **Send code**.')),
      el('div', { class: 'ai-check-line' }, input, send), said);
  };

  const show = (now) => {
    if (now.state === 'waiting') {
      button.textContent = `Sign in to ${name} again`;
      const link = now.url ? el('a', { href: now.url, target: '_blank', rel: 'noopener' }, `open the ${name} page here`) : null;
      live.replaceChildren(
        el('p', { class: 'ai-check-title' }, `Waiting for you in your web browser…`),
        el('p', {}, ...rich(claude
          ? 'A **Claude** page has opened in your browser. Sign in with the Claude account that has your paid plan (Pro or higher) if it asks, and press **Authorize**. Then come back to this page: it notices by itself.'
          : 'An **OpenAI** page has opened in your browser. Sign in with your ChatGPT account if it asks, and press **Continue**. When the page says **Signed in to Codex**, come back to this page: it notices by itself.')),
        ...(link ? [el('p', {}, 'No page opened? ', link, '.')] : []),
        ...(claude && now.can_paste ? [live.querySelector('.ai-signin-paste') ?? codeBox()] : []));
      return;
    }
    stopWaiting();
    button.disabled = false;
    if (now.state === 'done') {
      button.hidden = true;
      if (done) { live.replaceChildren(...done(name)); return; }
      live.replaceChildren(el('p', { class: 'ai-check-title' }, `✓ You’re signed in to ${name}. Checking that Sovran Advisor answers…`));
      recheck();
      return;
    }
    if (now.state === 'failed') {
      button.textContent = `Sign in to ${name} again`;
      const why = now.detail === 'timed_out' ? 'It waited ten minutes and stopped.'
        : now.detail === 'stopped' ? 'It was stopped.'
        : now.detail === 'missing' ? `${state.program} couldn’t be started.`
        : now.detail ? `It said: “${now.detail}”` : '';
      live.replaceChildren(el('p', {}, `The sign-in didn’t finish. ${why} Press the button to try once more, or use the other ways in Settings › Sovran Advisor’s AI.`));
    }
  };

  const poll = async () => {
    try { show(await request('GET', '/api/assistant/signin')); } catch { /* the next look */ }
    if (timer !== null) timer = setTimeout(poll, SIGN_IN_POLL_MS);
  };

  button.addEventListener('click', async () => {
    button.disabled = true;
    stopWaiting();
    live.replaceChildren(el('p', {}, 'Opening the sign-in page…'));
    try {
      const now = await request('POST', '/api/assistant/signin', {});
      show(now);
      if (now.state === 'waiting') { button.disabled = false; timer = setTimeout(poll, SIGN_IN_POLL_MS); }
    } catch (err) {
      button.disabled = false;
      live.replaceChildren(el('p', {}, `The sign-in couldn’t start: ${err.message}`));
    }
  });

  return el('div', { class: 'ai-signin' },
    el('p', {}, ...rich(`Press **Sign in to ${name}**. A ${name} sign-in page opens in your web browser. It takes about a minute.`)),
    button, live);
}

// The Terminal way, folded: for when the button can’t help.
const byHand = (title, ...body) => el('details', { class: 'ai-check-byhand' }, el('summary', {}, title), ...body);

// Restart Sovran Central first (2026-11-17): an app left running from before a log-out can't read the computer's
// saved sign-ins, so it says “not signed in” even when you are. Starting it fresh fixes that; on a Mac the icon does.
function freshStartStep(k) {
  return k.mac
    ? step('**Restart Sovran Central first.** Click the **Sovran Central** icon in your Dock (or in your Applications folder). If Sovran Central was left running from before you last logged out, this starts it fresh. Wait until this page opens again.')
    : step('**Restart Sovran Central first.** Close its black window, then double-click the **Sovran Central** shortcut on your desktop. Wait until this page opens again.');
}

// What a result says, and what to do: one block.
export function checkAdvice(state, { recheck } = {}) {
  const k = keysFor(state.platform);
  const claude = state.provider === 'claude';
  const name = claude ? 'Claude' : 'ChatGPT';
  const box = (kind, title, ...body) => el('div', { class: 'ai-check-result', 'data-result': kind, 'aria-live': 'polite' },
    el('p', { class: 'ai-check-title' }, title), ...body);
  switch (state.result) {
    case 'working':
      return box('working', `✓ Sovran Advisor works. ${state.program} is installed, signed in${state.plan && PLANS[state.plan] ? ` (${name} ${PLANS[state.plan]} plan)` : ''} and answered.`);
    case 'missing':
      return box('missing', `${state.program} isn’t on this computer, or the app can’t find it.`,
        el('p', {}, `Sovran Advisor runs on ${state.program}, ${name}’s program. Install it once and sign in. It takes about five minutes.`),
        installSteps(state, k), el('p', { class: 'empty' }, HELP_LINE));
    case 'signed_out':
      return box('signed_out', `${state.program} isn’t signed in to your ${name} account.`,
        el('p', {}, claude ? 'Claude asks you to sign in again from time to time. Nothing is wrong with Sovran Central.'
          : 'ChatGPT asks you to sign in again from time to time. Any ChatGPT plan works; Plus or higher is best, Free and Go are for light use.'),
        signInPart(state, { recheck }),
        byHand('If the button doesn’t work: other ways to sign in',
          el('ol', { class: 'ai-check-steps' },
            freshStartStep(k),
            step('**Press Check again.** If it now says Sovran Advisor works, you’re done.'),
            step(`**If it still says you aren’t signed in,** sign in once, in ${k.shell}. It takes about two minutes. Follow these steps:`, signInSteps(state, k)))),
        el('p', { class: 'empty' }, HELP_LINE));
    case 'free':
      return box('free', 'Your Claude account is on the Free plan.',
        el('p', {}, ...rich('The part of Claude that runs Sovran Advisor (Claude Code) needs **Pro or higher**. If you already pay for Claude, you may be signed in with a different account: skip step 1.')),
        el('ol', { class: 'ai-check-steps' },
          step('**Upgrade your Claude account** to Pro or higher, inside the Claude app or on the plans page.',
            el('a', { href: 'https://claude.com/pricing', target: '_blank', rel: 'noopener' }, 'Open Claude’s plans page')),
          step(`**Then sign in again,** so ${state.program} sees your paid plan.`, signInPart(state, { recheck }),
            byHand(`If the button doesn’t work: sign in in ${k.shell}`, signInSteps(state, k)))),
        el('p', { class: 'empty' }, HELP_LINE));
    default:
      return box('other', 'Sovran Advisor didn’t answer.',
        ...(state.detail ? [el('p', {}, 'It said: ', el('q', { class: 'ai-check-said' }, state.detail))] : []),
        el('ol', { class: 'ai-check-steps' },
          step('**Check that this computer is online:** open any web page.'),
          step(`**If it mentions a limit** (for example “usage limit” or “hit your limit”), your plan’s allowance is used up for now. It says when it starts again: wait until then.${claude ? '' : ' On ChatGPT Free or Go the allowance is small; Plus or higher gives much more.'}`),
          step('**Restart Sovran Central:** press **Restart the app** lower down on this page.'),
          step('**Press Check again.**')),
        el('p', { class: 'empty' }, HELP_LINE));
  }
}

// The button and where its result shows. reset() clears the result (another AI was chosen).
export function checkPart() {
  const result = el('div', { class: 'ai-check-out' });
  const button = el('button', { type: 'button', class: 'button button-quiet' }, 'Check');
  const note = el('p', { class: 'empty', 'aria-live': 'polite' });
  button.addEventListener('click', async () => {
    button.disabled = true;
    result.replaceChildren();
    note.textContent = 'Checking… this can take up to a minute: it asks Sovran Advisor one tiny question.';
    try {
      const state = await request('POST', '/api/assistant/check', {});
      note.textContent = '';
      result.replaceChildren(checkAdvice(state, { recheck: () => button.click() }));
      button.textContent = 'Check again';
    } catch (err) {
      note.textContent = `The check couldn’t run: ${err.message}`;
    }
    button.disabled = false;
  });
  const part = el('div', { class: 'ai-check' },
    el('p', { class: 'empty' }, 'Not sure it works? Press Check: it tests that Sovran Advisor is installed, signed in and answering, and tells you exactly what to do if not.'),
    button, note, result);
  part.reset = () => { result.replaceChildren(); note.textContent = ''; button.textContent = 'Check'; };
  return part;
}
