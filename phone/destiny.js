// The Destiny Quest on go Sovran (the owner, 1 Jan 2027: "We're not building a phone app. We're just trying to give people
// access that can help them"; his answer to question 162, "small companion", and the sketch he approved the same day).
// A student does the work on their computer. Here they see where they are, watch a step's film, and read Your Turn, their
// own choices, what their charts say and Daniel's messages. Nothing is chosen or written here: each step says that the
// choice is made on the computer.
//
// The screens (each says where you are):
//   quests    Your Quests: the Destiny Quest, then the Sovran Quest, each with a line on how things stand
//   home      the Destiny Quest: the stage, how many steps are decided, the day to finish by, the next step, My Offering, the steps
//   step      one step: its film, My choice, and three bars that open (Your Turn, What your charts say, Daniel)
//   offering  My Offering: everything decided, on one page
//
// What is kept where:
//   everything shown   a sealed copy the student's computer puts on the drop box's shelf (phone-shelf.js, the item
//                      `destiny`, made by offering.js offeringShelf), so it is as new as the computer's last check
//   where a film was left, and Daniel's messages opened here   this phone
//   a message read here   goes to the computer as a sealed note (kind offer_seen), which tells the cloud

const $ = (id) => document.getElementById(id);
const FILMS = 'sovran.phone.dq-films'; // { step: { at, done } }: where each step's film was left on this phone
const SEEN = 'sovran.phone.dq-seen';   // [message id]: Daniel's messages opened on this phone
const HLS = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js'; // as the Sovran Quest's lessons (quest-new.js)
const list = (value) => (Array.isArray(value) ? value : []);
const e = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const lines = (text) => e(text).replace(/\n/g, '<br>');
const marked = (text) => e(text).replace(/__(.+?)__/g, '<u>$1</u>').replace(/\n/g, '<br>'); // as Your Turn on the computer
const clock = (seconds) => { const s = Math.max(0, Math.floor(seconds)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const day = (at) => { const d = new Date(at); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'long', day: 'numeric' }); };
const filmSrc = (f) => `https://stream.mux.com/${encodeURIComponent(f.playback_id)}.m3u8?token=${encodeURIComponent(f.token)}`;
const thumbSrc = (f) => (f.thumb ? `https://image.mux.com/${encodeURIComponent(f.playback_id)}/thumbnail.jpg?token=${encodeURIComponent(f.thumb)}` : '');

// What the shelf gave, or null when it is not the Destiny Quest's copy.
export const readDestiny = (value) => (value && Number.isInteger(value.open) && value.open > 0 && Array.isArray(value.steps) && Array.isArray(value.stages) ? value : null);
// The line under the Destiny Quest's name: how many steps are decided.
export const destinyLine = (d) => `${d.decided ?? 0} of ${d.total ?? d.steps.length} steps decided`;
// When the copy was made, in the phone's own time: "today at 9:12", "on January 3".
export function stoodAt(at, now = new Date()) {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return d.toDateString() === now.toDateString() ? `today at ${time}` : `on ${day(at)}`;
}

// store: { get, set }; show(name): the page's screens; openShelf(name): a sealed copy from the shelf, opened;
// leave(note): seals a note for the computer; quest: { has(), line(), open() } the Sovran Quest, for Your Quests.
export function setupDestiny({ store, show, openShelf, leave, quest }) {
  const read = (key, fallback) => { try { return JSON.parse(store.get(key) ?? '') ?? fallback; } catch { return fallback; } };
  const write = (key, value) => store.set(key, JSON.stringify(value));
  let d = null;
  let films = read(FILMS, {});
  let seen = new Set(read(SEEN, []));
  let where = { s: 'home' };
  let player = null;
  const folds = {};  // 'turn', 'charts', 'daniel' per step, and each stage on the first screen: open or closed, while the app is open
  const root = () => $('dq');

  async function check() { d = readDestiny(await openShelf('destiny').catch(() => null)); return has(); }
  const has = () => Boolean(d);
  const line = () => (d ? destinyLine(d) : '');
  const isNew = (m) => m.from_daniel && !m.read_at && !seen.has(m.id);
  const unread = (n) => (d ? d.messages.filter((m) => isNew(m) && (n === undefined || m.step === n)).length : 0);
  const newLine = (count) => `${count} new ${count === 1 ? 'message' : 'messages'} from Daniel`;
  const step = (n) => d.steps.find((s) => s.n === n);
  const stageOf = (n) => d.stages.find((s) => n >= s.from && n <= s.to);
  const decided = (s) => Boolean(s?.choice);

  function stop() { player?.stop(); player = null; }
  function leaving() { stop(); document.body.classList.remove('in-dq'); }

  // ---- Going from one screen to the next: each is a step in the phone's own history, so Back works as everywhere ----
  function go(to) { history.pushState({ view: 'dq', ...to }, ''); render(to); }
  const open = () => go({ s: 'quests' });
  function render(to = {}) {
    stop();
    where = { s: to.s ?? 'home', n: to.n };
    if (!d && where.s !== 'quests') where = { s: 'quests' };
    show('dq');
    document.body.classList.toggle('in-dq', where.s !== 'quests'); // Your Quests keeps the go Sovran logo; inside the Destiny Quest its own name leads
    root().dataset.screen = where.s;
    const aStep = where.s === 'step' && step(where.n) && stageOf(where.n)?.open;
    root().innerHTML = where.s === 'quests' ? questsView() : aStep ? stepView(where.n) : where.s === 'offering' ? offeringView() : homeView();
  }
  // A bar opened or closed: on a step only the bars are drawn again, so a film that plays goes on; the first screen is drawn whole.
  function redraw() {
    const y = scrollY;
    if (where.s === 'step' && $('dq-bars')) $('dq-bars').innerHTML = barsView(where.n);
    else { root().innerHTML = homeView(); }
    scrollTo(0, y);
  }

  const back = (words) => `<div class="dq-top"><button type="button" class="dq-back" data-do="back">‹ ${e(words)}</button></div>`;
  const go_ = '<span class="dq-go" aria-hidden="true">›</span>';
  const dot = '<i class="dq-dot" aria-hidden="true"></i>';

  // ---- Your Quests ----
  function questsView() {
    const news = unread();
    const destiny = d ? `<button type="button" class="dq-box" data-go="home"><img class="dq-pic" src="brand/destiny-bullseye.svg" alt="" width="46" height="46"><span class="dq-words"><b>Destiny Quest</b><span>${e(line())}</span>${news ? `<span>${dot}${e(newLine(news))}</span>` : ''}</span>${go_}</button>` : '';
    const sovran = quest.has() ? `<button type="button" class="dq-box" data-do="sovran"><img class="dq-pic dq-pic-round" src="brand/sovran-quest-badge.png" alt="" width="46" height="46"><span class="dq-words"><b>Sovran Quest</b><span>${e(quest.line())}</span></span>${go_}</button>` : '';
    return `${back('Home')}<h1 class="dq-title">Your Quests</h1>${destiny}${sovran}`;
  }

  // ---- The Destiny Quest: where am I ----
  const filmLine = (s) => { const f = films[s.n]; return !s.film ? '' : f?.done ? 'Film watched' : f?.at > 5 ? `Carry on from ${clock(f.at)}` : 'Film not watched yet'; };
  function homeView() {
    const next = step(d.next);
    const at = stageOf(d.next) ?? d.stages.filter((s) => s.open).at(-1) ?? d.stages[0];
    const number = d.stages.indexOf(at) + 1;
    const nextBox = next
      ? `<p class="dq-sec">YOUR NEXT STEP</p><button type="button" class="dq-box dq-next" data-step="${next.n}"><span class="dq-words"><b>${next.n} · ${e(next.name)}</b>${filmLine(next) ? `<span>${filmLine(next)}</span>` : ''}</span>${go_}</button>`
      : '<p class="dq-sec">YOUR NEXT STEP</p><p class="dq-quiet">Every step that is open is decided.</p>';
    const stages = d.stages.map((s, i) => {
      const steps = d.steps.filter((x) => x.n >= s.from && x.n <= s.to);
      const done = steps.filter(decided).length;
      const facts = `${done} of ${steps.length}${s.target ? ` · by ${e(s.target)}` : ''}`;
      if (!s.open) return `<div class="dq-stage is-later"><b>${e(s.title)}</b><span>Not open yet</span></div>`;
      const on = folds[`stage.${i}`] ?? s === at;
      const rows = on ? steps.map((x) => {
        const mark = x.choice?.left_out ? '–' : decided(x) ? '✓' : x.n === d.next ? '→' : '';
        const state = x.choice?.left_out ? 'left out' : decided(x) ? 'decided' : x.n === d.next ? 'your next step' : 'not decided yet';
        return `<button type="button" class="dq-st${decided(x) ? ' is-done' : ''}${x.n === d.next ? ' is-now' : ''}" data-step="${x.n}" aria-label="Step ${x.n}, ${e(x.name)}: ${state}${unread(x.n) ? `, ${newLine(unread(x.n))}` : ''}"><i aria-hidden="true">${mark}</i><span>${x.n} · ${e(x.name)}</span>${unread(x.n) ? dot : ''}</button>`;
      }).join('') : '';
      return `<button type="button" class="dq-stage" data-fold="stage.${i}" aria-expanded="${on}"><b>${e(s.title)}</b><span>${facts}</span><em aria-hidden="true">${on ? '⌃' : '⌄'}</em></button>${rows}`;
    }).join('');
    return `${back('Your Quests')}
<h1 class="dq-logo"><img class="dq-on-light" src="brand/logo-destiny.svg" alt="Destiny Quest" height="40"><img class="dq-on-dark" src="brand/logo-destiny-dark.svg" alt="Destiny Quest" height="40"></h1>
<p class="dq-eye">STAGE ${number} OF ${d.stages.length} · ${e(String(at.title).toUpperCase())}</p>
<p class="dq-fact">${e(line())}</p>
${at.target ? `<p class="dq-fact">Finish this stage by ${e(at.target)}</p>` : ''}
<hr class="dq-hr">${nextBox}
<button type="button" class="dq-box" data-go="offering"><span class="dq-words"><b>My Offering</b><span>Everything you’ve decided, on one page</span></span>${go_}</button>
<hr class="dq-hr"><p class="dq-sec">THE STEPS</p>${stages}`;
  }

  // ---- A step ----
  const fold = (key, title, body, { news = 0, start = false } = {}) => {
    const on = folds[key] ?? start;
    return `<button type="button" class="dq-fold" data-fold="${key}" aria-expanded="${on}"><span>${news ? dot : ''}${e(title)}${news ? ` · ${news} NEW ${news === 1 ? 'MESSAGE' : 'MESSAGES'}` : ''}</span><em aria-hidden="true">${on ? '⌃' : '⌄'}</em></button>${on ? `<div class="dq-folded">${body}</div>` : ''}`;
  };
  function turnView(s) {
    if (!s.turn) return list(s.teach).map((p) => `<p>${lines(p)}</p>`).join('');
    const t = s.turn;
    const todo = list(t.do);
    return `${t.where ? `<p>${marked(t.where)}</p>` : ''}${todo.length ? `<ol>${todo.map((x) => `<li>${marked(x)}</li>`).join('')}</ol>` : ''}${t.note ? `<p>${marked(t.note)}</p>` : ''}${t.stop ? `<aside class="dq-stop"><h3>Your flashing red light</h3><p>${marked(t.stop)}</p></aside>` : ''}`;
  }
  function chartsView(r) {
    const ends = [['What this needs', r.needs], ['Watch out for', r.watch], ['Try this first', r.try]];
    return `<div class="dq-part"><small>MORE ALIGNED</small><p>${e(r.more)}</p></div><div class="dq-part"><small>LESS ALIGNED</small><p>${e(r.less)}</p></div>
${list(r.parts).map((p) => `<details class="dq-q"><summary><b>${e(p.question)}</b><span>${e(p.short)}</span></summary><p>${e(p.full)}</p></details>`).join('')}
${ends.filter(([, words]) => words).map(([name, words]) => `<div class="dq-part"><small>${name.toUpperCase()}</small><p>${e(words)}</p></div>`).join('')}`;
  }
  const danielView = (n) => d.messages.filter((m) => m.step === n).map((m) => `<div class="dq-msg${m.from_daniel ? ' is-daniel' : ''}"><small>${m.from_daniel ? 'DANIEL' : 'YOU'} · ${e(day(m.at).toUpperCase())}</small><p>${lines(m.body)}</p></div>`).join('') + '<p class="dq-quiet">To answer, open this step on your computer.</p>';
  function stepView(n) {
    const s = step(n);
    const stage = stageOf(n);
    const c = s.choice;
    const f = films[n];
    const poster = s.film ? thumbSrc(s.film) : '';
    const film = s.film ? `<div class="dq-film" id="dq-film"><button type="button" class="dq-play" data-do="play" aria-label="Play the film: ${e(s.name)}"${poster ? ` style="background-image:url('${e(poster)}')"` : ''}><span aria-hidden="true">▶</span></button></div>${f?.done ? '<p class="dq-quiet">Watched</p>' : f?.at > 5 ? `<p class="dq-quiet">Carry on from ${clock(f.at)}</p>` : ''}` : '';
    const choice = !c ? '<p class="dq-fact">No choice yet</p><p class="dq-quiet">You make your choice on your computer.</p>'
      : `<div class="dq-choice"><p>${c.left_out ? 'Left out: not for me.' : lines(c.whole || c.text)}</p><p class="dq-quiet">Decided on ${e(day(c.at))}</p>${c.left_out ? '' : `<p class="dq-quiet">${c.sent ? 'Sent to Daniel' : 'Not sent to Daniel'}</p>`}</div><p class="dq-quiet">To change it, open this step on your computer.</p>`;
    const bars = barsView(n);
    return `${back('Destiny Quest')}
<p class="dq-eye">${e(String(stage?.title ?? '').toUpperCase())} · STEP ${n} OF ${d.total ?? d.steps.length}</p>
<h1 class="dq-title">${e(s.name)}</h1>
${film}${film ? '<hr class="dq-hr">' : ''}<p class="dq-sec">MY CHOICE</p>${choice}
${bars ? `<hr class="dq-hr"><div id="dq-bars">${bars}</div>` : ''}`;
  }
  function barsView(n) {
    const s = step(n);
    return [
      s.turn || list(s.teach).length ? fold(`turn.${n}`, s.turn ? 'YOUR TURN' : 'WHAT THIS STEP IS', turnView(s), { start: !s.choice }) : '',
      s.reading ? fold(`charts.${n}`, 'WHAT YOUR CHARTS SAY', chartsView(s.reading)) : '',
      d.messages.some((m) => m.step === n) ? fold(`daniel.${n}`, 'DANIEL', danielView(n), { news: unread(n) }) : '',
    ].join('');
  }

  // ---- My Offering ----
  function offeringView() {
    const said = (n) => { const c = step(n)?.choice; return c && !c.left_out ? c.text || c.whole : ''; };
    const card = list(d.card).map(([label, ids]) => {
      const words = list(ids).map(said).filter(Boolean);
      return `<div class="dq-line"><small>${e(String(label).toUpperCase())}</small>${words.length ? `<p>${words.map(lines).join('<br>')}</p>` : `<p class="is-empty">Not decided yet (${list(ids).length > 1 ? 'steps' : 'step'} ${list(ids).join(' and ')})</p>`}</div>`;
    }).join('');
    const all = d.steps.filter((s) => said(s.n)).map((s) => `<div class="dq-line"><small>${s.n} · ${e(s.name.toUpperCase())}</small><p>${lines(said(s.n))}</p></div>`).join('');
    return `${back('Destiny Quest')}
<p class="dq-eye">DESTINY QUEST</p><h1 class="dq-title">My Offering</h1>
${d.at && stoodAt(d.at) ? `<p class="dq-quiet">As it stood on your computer ${e(stoodAt(d.at))}</p>` : ''}
${card ? `<hr class="dq-hr">${card}` : ''}
<hr class="dq-hr"><p class="dq-sec">DECIDED SO FAR</p>${all || '<p class="dq-quiet">Nothing is decided yet.</p>'}`;
  }

  // ---- Daniel's messages: opened here, so read. The computer hears it with the next sealed note. ----
  function markSeen(n) {
    const fresh = d.messages.filter((m) => m.step === n && isNew(m));
    if (!fresh.length) return;
    for (const m of fresh) seen.add(m.id);
    write(SEEN, [...seen].slice(-300));
    leave({ kind: 'offer_seen', step: n, at: new Date().toISOString() });
  }

  // ---- The film: a signed Mux film, as a Sovran Quest lesson. It starts where it was left on this phone. ----
  let hlsLoading = null;
  const loadHls = () => (hlsLoading ??= new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = HLS; s.onload = () => resolve(window.Hls); s.onerror = () => { hlsLoading = null; reject(new Error('no hls')); }; document.head.append(s); }));
  function play(n) {
    const s = step(n);
    const slot = $('dq-film');
    if (!s?.film || !slot) return;
    stop();
    const video = document.createElement('video');
    video.controls = true; video.playsInline = true; video.autoplay = true;
    video.setAttribute('aria-label', `The film: ${s.name}`);
    if (thumbSrc(s.film)) video.poster = thumbSrc(s.film);
    const start = films[n]?.done ? 0 : films[n]?.at ?? 0;
    let last = 0;
    const keep = (done = false) => { films = { ...films, [n]: { at: done ? 0 : video.currentTime, done: done || Boolean(films[n]?.done) } }; write(FILMS, films); };
    video.addEventListener('loadedmetadata', () => { if (start > 5) { try { video.currentTime = start; } catch { /* set once it can be */ } } }, { once: true });
    video.addEventListener('timeupdate', () => { if (Date.now() - last > 4000) { last = Date.now(); keep(); } });
    video.addEventListener('pause', () => keep());
    video.addEventListener('ended', () => keep(true));
    const src = filmSrc(s.film);
    let hls = null;
    // As quest-new.js: the phone's own player only where there is no other way (an iPhone).
    if (!window.MediaSource && video.canPlayType('application/vnd.apple.mpegurl')) video.src = src;
    else loadHls().then((Hls) => { if (!Hls?.isSupported()) { video.src = src; return; } hls = new Hls(); hls.loadSource(src); hls.attachMedia(video); }).catch(() => { video.src = src; });
    slot.replaceChildren(video);
    video.play?.().catch(() => {});
    player = { stop() { try { video.pause(); } catch { /* gone */ } hls?.destroy(); } };
  }

  function start() {
    root().addEventListener('click', (event) => {
      const el = event.target.closest('[data-do], [data-go], [data-step], [data-fold]');
      if (!el) return;
      if (el.dataset.do === 'back') history.back();
      else if (el.dataset.do === 'sovran') { leaving(); quest.open(); }
      else if (el.dataset.do === 'play') play(where.n);
      else if (el.dataset.go) go({ s: el.dataset.go });
      else if (el.dataset.step) { const n = Number(el.dataset.step); if (stageOf(n)?.open) go({ s: 'step', n }); }
      else if (el.dataset.fold) {
        const key = el.dataset.fold;
        folds[key] = el.getAttribute('aria-expanded') !== 'true';
        if (key.startsWith('daniel.') && folds[key]) markSeen(where.n);
        redraw();
      }
    });
  }
  start();

  return { check, has, line, unread, open, render, leaving };
}
