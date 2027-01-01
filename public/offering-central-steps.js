// What the student does with the other parts of Sovran Central, step by step (offering-central.js has the pieces).
// This repository is public, so the words of the steps aren't here: T('10.3') is the third text of step 10, and comes with the
// course from the cloud (../offering-central.js, `words`).
// Each entry: title, home (where it's kept), view(n), act { what its buttons do }, extra (a second way out beside “my own way”).
import { C, T, V, unpaid, val, set, act, redraw, readField, again, e, today, nowAt, addDays, daysFrom, short, weekday, long, onDay, cap, first, low, clock, count, numberIn, said, whoFor,
  btn, go, gold, link, chip, chips, lead, p, q, quiet, actions, next, form, stack, field, row, ok, av, ringMark, tick, item, items, mic, home, told, wait, waited, putChoice, askAdvisor, say, about, tableWords } from './offering-central.js';
import { beginsInvitations } from './offering-central-people.js';

const number = (n) => count(n, '', '').trim().toLowerCase();
const people = (n) => (C.people ?? []).filter((x) => x.in?.includes(n));
const event = (id) => C.events[id];
const onItsDay = (e) => ({ to: `/calendar/${e.at.slice(0, 10)}` }); // the calendar opens where the thing is, also when that is next week
const talked = (x) => Boolean(x.event && event(x.event) && event(x.event).at <= nowAt());
const note = (n, key = 'note') => C.notes[val(n, key)];
const add = async (n, op, input, ...clear) => { const done = await act(op, { step: n, ...input }); if (done && clear.length) set(n, Object.fromEntries(clear.map((k) => [k, '']))); redraw(); if (done && clear.length) again(n, clear[0]); return done; };
const put = (n, words, label = 'Put this in My choice') => go(label, 'put', { n, words });
const PUT = { put(d) { putChoice(Number(d.n), d.words); } };
const nameForm = (n, { ask = 'First name', how = 'How do you know each other?', ph = '', howPh = '', sc = 'addPerson', label = 'Add' } = {}) => form(field(n, 'name', ask, { ph }), field(n, 'how', how, { ph: howPh }), btn(label, sc));
const addPerson = (n, kind = 'need') => () => add(n, 'person', { name: readField(n, 'name'), how: readField(n, 'how'), from: n, kind }, 'name', 'how');
const privately = () => quiet(T('x.1'));
const copyBox = (id, words, rows = 5) => `<textarea class="sc-message" id="${id}" rows="${rows}" aria-label="The message">${e(words)}</textarea>${actions(btn('Copy the message', 'copy', { from: id }))}`;
const steps = () => (C.board?.groups ?? []).filter((g) => g.kind === 'step');
const inGroup = (id) => (C.board?.cards ?? []).filter((c) => c.group === id);
const loose = () => (C.board?.cards ?? []).filter((c) => !c.group || C.board.groups.find((g) => g.id === c.group)?.kind === 'unsorted');
const later = () => { const g = C.board?.groups.find((x) => x.kind === 'later'); return g ? inGroup(g.id) : []; };
const openBoard = (words = T('x.2')) => told('board', words, { to: `/boards/${C.board.id}`, show: 'Open the board' });
const MINUTES = [30, 60, 90, 120, 180, 240];
const lasting = (m) => (m < 60 ? `${m} minutes` : m === 60 ? T('x.3') : m % 60 ? T('x.4', Math.floor(m / 60)) : `${m / 60} hours`);

export const STEPS = {
  // ---------- 3 → Inbox
  3: {
    title: () => T('3.1'), home: () => home('inbox'),
    view(n) {
      const all = val(n, 'captures', []);
      const wake = val(n, 'reminders', {}).look;
      return `${lead(T('3.2'))}${p(T('3.3'))}
${form(field(n, 'new', '', { ph: T('3.4'), wide: true }), btn('Add', 'add'))}${items(all.map((x) => item(x.text)))}
${all.length ? told('inbox', T('3.7', all.length === 1 ? T('3.5') : T('3.6'))) : ''}
${all.length && !waited(n, 'look') ? (wake ? wait(n, 'look', {}) : wait(n, 'look', { question: T('3.8'), words: T('3.9'), days: 3, what: T('3.10') })) : ''}
${waited(n, 'look') && all.length ? next(q(T('3.11')), p(T('3.12')), actions(gold(T('3.13'), 'advisor', { words: T('3.14', all.map((x) => x.text).join('; ')) }))) : ''}`;
    },
    act: { add: () => add(3, 'capture', { text: readField(3, 'new'), about: T('3.15') }, 'new') },
  },

  // ---------- 5 → a note
  5: {
    title: () => T('5.1'), home: () => home('notes'),
    view(n) {
      const all = val(n, 'ideas', []);
      const ready = waited(n, 'day');
      const both = all.filter((x) => x.want && x.like);
      const picked = all.find((x) => x.id === val(n, 'picked'));
      const plain = `${lead(T('5.2'))}${p(T('5.3'))}`;
      const adding = form(field(n, 'new', '', { ph: T('5.4'), wide: true }), btn('Add', 'add'));
      if (!ready) return `${plain}${adding}${items(all.map((x) => item(x.text)))}${all.length ? told('notes', T('5.5'), { to: `/notes/${val(n, 'note')}`, show: 'Open the note' }) : ''}${all.length > 1 ? wait(n, 'day', { question: T('5.6'), words: T('5.7'), what: T('5.8') }) : ''}`;
      return `${lead(T('5.9'))}${p(T('5.10'))}
<div class="sc-rows">${all.map((x) => `<div class="sc-idea"><b>${e(x.text)}</b>${chips(chip(T('5.11'), x.want, 'mark', { id: x.id, key: 'want' }), chip(T('5.12'), x.like, 'mark', { id: x.id, key: 'like' }))}</div>`).join('')}</div>${form(field(n, 'new', '', { ph: T('5.13'), wide: true }), btn('Add', 'add'))}
${both.length ? next(q(both.length === 1 ? T('5.14') : T('5.15')), chips(both.map((x) => chip(e(x.text), picked?.id === x.id, 'choose', { n, key: 'picked', value: x.id }))), picked ? `${actions(put(n, picked.text, T('5.16')))}${quiet(T('5.17'))}` : '') : next(quiet(T('5.18')))}`;
    },
    act: { ...PUT,
      async add() { const words = readField(5, 'new'); if (!words) { say(T('5.19')); return; } set(5, { ideas: [...val(5, 'ideas', []), { id: `i${Date.now()}`, text: words }] }); await add(5, 'note', { title: T('5.20'), add: `- ${words}` }, 'new'); },
      mark(d) { set(5, { ideas: val(5, 'ideas', []).map((x) => (x.id === d.id ? { ...x, [d.key]: !x[d.key] } : x)) }); redraw(); } },
  },

  // ---------- 6 → People
  6: {
    title: () => T('6.1'), home: () => home('people'),
    view(n) {
      const friend = people(n).find((x) => x.role === 'friend');
      const met = people(n).filter((x) => x.role !== 'friend');
      const sentence = field(n, 'sentence', T('6.2'), { ph: T('6.3'), or: first(said(n)), wide: true });
      if (!friend) return `${lead(T('6.4'))}${p(T('6.5'))}${form(sentence)}${form(field(n, 'name', T('6.6'), { ph: 'First name' }), btn('Add', 'friend'))}${privately()}`;
      const answer = val(n, 'answer');
      return `${form(sentence)}${q(T('6.7', e(friend.name), e(friend.name)))}${chips(chip('Yes', answer === 'yes', 'choose', { n, key: 'answer', value: 'yes' }), chip('No', answer === 'no', 'choose', { n, key: 'answer', value: 'no' }))}
${answer === 'yes' ? next(q(T('6.8')), form(field(n, 'name', 'First name'), field(n, 'how', T('6.9'), { ph: T('6.10', friend.name) }), btn('Add', 'add'))) : ''}
${answer === 'no' ? next(p(T('6.11')), actions(link(T('6.12'), 'other'))) : ''}
${met.length ? `<div class="sc-rows">${met.map((x) => row(x.name, e(x.how))).join('')}</div>${told('people', T('6.15', e(met[0].name), met.length === 1 ? T('6.13') : T('6.14')))}` : ''}
${val(n, 'sentence') && val(n, 'sentence') !== said(n) && (met.length || answer === 'yes') ? actions(put(n, cap(val(n, 'sentence')))) : ''}`;
    },
    act: { ...PUT,
      async friend() { if (!readField(6, 'sentence')) { say(T('6.16')); return; } if (await act('person', { name: readField(6, 'name'), from: 6, kind: 'friend' })) { await act('change', { id: C.last, values: { role: 'friend' } }); set(6, { name: '', how: '', answer: '' }); } redraw(); },
      add: addPerson(6),
      async other() { const x = people(6).find((f) => f.role === 'friend'); await act('change', { id: x.id, values: { role: '', in: x.in.filter((k) => k !== 6) } }); set(6, { answer: '' }); redraw(); } },
  },

  // ---------- 10 → People, Calendar
  10: {
    title: () => T('10.1'), home: () => home('people'),
    extra: (n) => (people(n).length ? '' : link(T('10.2'), 'show', { key: 'nobody' })),
    view(n) {
      const all = people(n);
      const who = whoFor();
      const verb = who.match(/^(?:people|women|men|parents|couples|families) (who|that|with|in|from) (.+)/i);
      const ask = verb ? T('10.3', verb[1] === 'who' || verb[1] === 'that' ? `who ${e(verb[2])}` : `${verb[1]} ${e(verb[2])}`) : T('10.4');
      const known = people(6).filter((x) => x.role !== 'friend' && !x.in.includes(n));
      const fromSix = known.length ? `<div class="sc-rows">${known.map((x) => row(x.name, T('10.5', e(x.how)), btn('Add', 'bring', { id: x.id }))).join('')}</div>` : '';
      const nobody = V.show.nobody && !all.length ? next(q(T('10.6')), copyBox('sc-nobody', T('10.8', verb?.[1] === 'who' ? verb[2].replace(/^(\w+) their/, '$1 their') : T('10.7')), 4), quiet(T('10.9'))) : '';
      if (!all.length) return `${lead(ask)}${p(T('10.10'))}${fromSix}${nameForm(n, { howPh: T('10.11') })}${privately()}${nobody}`;
      const heard = all.filter((x) => x.heard);
      const auto = all.find((x) => talked(x) && !x.heard) ?? all.find((x) => !x.event && !x.asked && !x.heard);
      const open = V.open[n] === undefined ? auto?.id : V.open[n];
      const finished = heard.length === all.length && heard.length > 1;
      const state = (x) => (x.heard ? ok(short(event(x.event)?.at ?? x.heard)) : talked(x) ? T('10.12') : x.event ? ok(`${cap(long(event(x.event).at))}, ${clock(event(x.event).at)}`) : x.asked ? T('10.13', long(x.asked.slice(0, 10)).match(/^(today|yesterday)$/) ? long(x.asked.slice(0, 10)) : `on ${short(x.asked)}`) : T('10.14'));
      const sub = (x) => (x.heard ? (x.tell === 'yes' ? T('10.15') : x.tell === 'no' ? T('10.16') : T('10.17')) : e(x.how));
      const list = all.map((x) => (x.id === open && !x.heard ? `<div class="sc-open">${row(x.name, e(x.how), state(x), { sc: 'open', d: { id: '' } })}${STEPS[10].one(n, x, who)}</div>` : row(x.name, sub(x), state(x), { sc: x.heard ? 'go' : 'open', d: x.heard ? { to: `/people/${x.id}`, place: 'people' } : { id: x.id } }))).join('');
      const head = finished ? lead(T('10.18', all.length === 2 ? 'both' : `all ${count(all.length, '').trim().toLowerCase()}`)) : all.some((x) => x.asked || x.event) ? lead(T('10.19')) : lead(T('10.20'));
      const firstPlanned = all.find((x) => x.event && !talked(x));
      return `${head}<div class="sc-rows">${list}</div>${firstPlanned && !finished ? told('calendar', T('10.21', e(firstPlanned.name)), onItsDay(event(firstPlanned.event))) : ''}
${heard.length ? told('people', T('10.22', e(heard[0].name), e(heard[0].name)), { to: `/people/${heard[0].id}`, show: T('10.23', e(heard[0].name)) }) : ''}
${finished ? next(q(T('10.24')), p(T('10.25')), actions(gold(T('10.26'), 'advisor', { words: T('10.27') }))) : ''}
${all.length < 4 || V.show.more10 ? (all.length >= 3 && !V.show.more10 ? actions(link(T('10.28'), 'show', { key: 'more10' })) : next(q(all.length < 3 ? T('10.29') : T('10.30')), fromSix, nameForm(n))) : ''}`;
    },
    questions: (n) => [T('10.31', val(n, 'topic') || '…'), T('10.32'), T('10.33')],
    one(n, x, who) {
      const name = e(x.name);
      const [a, b, c] = STEPS[10].questions(n);
      if (talked(x) || V.show[`told-${x.id}`]) {
        const k = (s) => `${x.id}.${s}`;
        const tell = val(n, k('tell'), '');
        return `${stack(`<p>${T('10.34', name, name)}</p>${mic()}`, field(n, k('a'), e(a), { rows: 2 }), field(n, k('b'), T('10.35', name), { rows: 2 }), field(n, k('c'), T('10.33'), { rows: 2 }))}
${q(T('10.36', name))}${chips([['yes', 'Yes'], ['no', 'No'], ['unasked', T('10.37')]].map(([v, t]) => chip(t, tell === v, 'choose', { n, key: k('tell'), value: v })))}${actions(go('Keep this', 'heard', { id: x.id }))}`;
      }
      const plan = (label) => form(field(n, `${x.id}.day`, 'Day', { type: 'date', or: addDays(today(), 2) }), field(n, `${x.id}.time`, 'Time', { type: 'time', or: '10:00' }), btn(label, 'plan', { id: x.id }));
      if (x.event) return `${p(T('10.38', onDay(event(x.event).at), clock(event(x.event).at)))}<ol class="sc-three-q"><li>${e(a)}</li><li>${e(b)}</li><li>${e(c)}</li></ol>${quiet(T('10.39', name))}${V.show[`move-${x.id}`] ? plan(T('10.40')) : ''}${actions(btn(T('10.41'), 'show', { key: `told-${x.id}` }), link(T('10.42'), 'show', { key: `move-${x.id}` }))}`;
      const words = T('10.43', x.name, who ? `for ${who}` : 'new');
      return `${val(n, 'topic') ? '' : form(field(n, 'topic', T('10.44'), { ph: T('10.45'), wide: true }))}${p(T('10.46', name))}${copyBox(`sc-msg-${x.id}`, words)}
${next(q(T('10.47', name)), plan(T('10.48')), actions(link(T('10.41'), 'show', { key: `told-${x.id}` }), x.asked ? '' : link(T('10.49', name), 'asked', { id: x.id })))}`;
    },
    act: {
      async addPerson() { if (await addPerson(10)()) V.open[10] = undefined; },
      bring: (d) => add(10, 'person', { id: d.id, from: 10 }),
      open(d) { V.open[10] = d.id || null; redraw(); },
      async asked(d) { await act('asked', { id: d.id }); V.open[10] = undefined; redraw(); },
      async plan(d) { const x = people(10).find((y) => y.id === d.id); if (await act('talk', { id: d.id, day: readField(10, `${d.id}.day`), time: readField(10, `${d.id}.time`), title: T('10.50', x.name) })) { V.show[`move-${d.id}`] = false; V.open[10] = undefined; } redraw(); },
      async heard(d) {
        const [a, b, c] = ['a', 'b', 'c'].map((k) => readField(10, `${d.id}.${k}`));
        const [qa, , qc] = STEPS[10].questions(10);
        const done = await act('heard', { id: d.id, tell: val(10, `${d.id}.tell`), parts: [[qa, a], [T('10.32'), b], [qc, c]] });
        if (!done) return;
        const rows = tableWords(10);
        const at = Math.max(0, rows.findIndex((r) => r.every((w) => !w)));
        [a, b, c].forEach((w, k) => about(`table-10-${at}-${k}`, w));
        delete V.show[`told-${d.id}`];
        V.open[10] = undefined;
        redraw();
      },
    },
  },

  // ---------- 11 → a note
  11: {
    title: () => T('11.1'), home: () => home('notes'),
    view(n) {
      const x = people(n).find((y) => !y.why);
      const kept = people(n).filter((y) => y.why);
      const again11 = kept.length ? `<div class="sc-rows">${kept.map((y) => `<blockquote class="sc-quote">${e(y.why)}<small>${e(y.name)}</small></blockquote>`).join('')}</div>${told('notes', T('11.2'), { to: `/notes/${val(n, 'note')}`, show: 'Open the note' })}` : '';
      if (!x) return `${kept.length ? '' : `${lead(T('11.3'))}${p(T('11.4'))}`}${again11}${next(kept.length ? q(T('11.5')) : '', form(field(n, 'name', 'First name'), btn('Add', 'add')))}
${kept.length ? actions(gold(T('11.6'), 'advisor', { words: T('11.7', kept.map((y) => `“${y.why}”`).join(' ')) })) : ''}`;
      return `${again11}${p(T('11.8', e(x.name)))}${copyBox('sc-why', T('11.9', x.name), 4)}
${next(field(n, 'why', T('11.10', e(x.name)), { rows: 3 }), actions(go('Keep this', 'keep', { id: x.id }), link(T('11.11'), 'drop', { id: x.id })))}`;
    },
    act: {
      add: () => add(11, 'person', { name: readField(11, 'name'), from: 11 }, 'name'),
      drop: (d) => add(11, 'unlist', { id: d.id, from: 11 }),
      async keep(d) { const words = readField(11, 'why'); const x = people(11).find((y) => y.id === d.id); if (!words) { say(T('11.12')); return; } await act('change', { id: d.id, values: { why: words } }); await add(11, 'note', { title: T('11.13'), add: `**${x.name}, ${short(today())}**\n> ${words.replace(/\n+/g, '\n> ')}\n` }, 'why'); },
    },
  },

  // ---------- 12 → Journal
  12: {
    title: () => T('12.1'), home: () => home('journal'),
    view(n) {
      const found = val(n, 'found', null);
      const entry = val(n, 'entry');
      const search = `${form(field(n, 'look', '', { ph: T('12.2'), wide: true }), btn(T('12.3'), 'find'))}${found ? (found.length ? `<div class="sc-rows">${found.map((x) => `<button type="button" class="sc-row is-button" data-sc="go" data-to="/journal/${x.id}" data-place="journal"><span class="sc-who"><b>${e(x.title || short(x.day))}</b><span>${x.title ? `${short(x.day)}. ` : ''}${e(x.line)}</span></span></button>`).join('')}</div>` : quiet(T('12.4', e(val(n, 'looked'))))) : ''}`;
      if (entry) return `${lead(T('12.5'))}${told('journal', T('12.6'), { to: `/journal/${entry}`, show: T('12.7') })}
${next(q(T('12.8')), p(T('12.9')), actions(gold(T('12.10'), 'advisor', { words: T('12.11', val(n, 'story')) })))}`;
      return `${lead(T('12.12'))}${p(T('12.13'))}${search}
${next(q(T('12.14')), p(T('12.15')), mic(), field(n, 'story', '', { ph: T('12.16'), rows: 7, wide: true }), actions(go(T('12.17'), 'keep')))}`;
    },
    act: {
      async find() { const words = readField(12, 'look'); if (!words) { say(T('12.18')); return; } await add(12, 'find', { words }); },
      async keep() { const body = readField(12, 'story'); if (!body) { say(T('12.19')); return; } set(12, { story: body }); await add(12, 'entry', { title: T('12.20'), body }); },
    },
  },

  // ---------- 13 → People, a tag
  13: {
    title: () => T('13.1'), home: () => home('people'),
    view(n) {
      const all = people(n);
      return `${lead(T('13.2'))}${p(T('13.3'))}
${nameForm(n, { howPh: T('13.4') })}${all.length ? `<div class="sc-rows">${all.map((x) => row(x.name, e(x.how), link(T('13.5'), 'drop', { id: x.id }))).join('')}</div>${told('people', T('13.9', all.length === 1 ? T('13.6') : T('13.7'), all.length === 1 ? T('13.8') : 'them'))}` : ''}`;
    },
    act: { addPerson: addPerson(13, 'knows'), drop: (d) => add(13, 'unlist', { id: d.id, from: 13 }) },
  },

  // ---------- 14 → Tasks
  14: {
    title: () => T('14.1'), home: () => home('tasks'),
    view(n) {
      const all = val(n, 'names', []);
      const stars = all.filter((x) => x.star);
      const words = tableWords(10).flat().filter(Boolean);
      const theirs = words.length ? `<details class="sc-fold"><summary>${T('14.2')}</summary><ul>${words.map((w) => `<li>${e(w)}</li>`).join('')}</ul></details>` : '';
      if (!waited(n, 'day')) return `${lead(T('14.3'))}${theirs}${form(field(n, 'new', '', { ph: 'A name', wide: true }), btn('Add', 'add'))}
${all.length ? `${quiet(T('14.4', count(all.length, 'name')))}<ul class="sc-names">${all.map((x) => `<li><button type="button" class="sc-star" aria-pressed="${Boolean(x.star)}" data-sc="star" data-id="${x.id}" aria-label="${x.star ? T('14.5') : T('14.6')} ${e(x.text)}">${x.star ? '★' : '☆'}</button><span>${e(x.text)}</span></li>`).join('')}</ul>` : ''}
${stars.length === 3 ? wait(n, 'day', { question: T('14.7'), words: T('14.8'), what: T('14.9') }) : ''}`;
      const picked = val(n, 'picked');
      return `${lead(T('14.10'))}${p(T('14.11'))}${stack(...stars.map((x) => field(n, `think-${x.id}`, T('14.12', e(x.text)), { ph: T('14.13') })))}
${q(T('14.14'))}${chips(stars.map((x) => chip(e(x.text), picked === x.id, 'choose', { n, key: 'picked', value: x.id })))}${picked ? actions(put(n, stars.find((x) => x.id === picked)?.text ?? '', T('14.15'))) : ''}`;
    },
    act: { ...PUT,
      add() { const words = readField(14, 'new'); if (!words) { say(T('14.16')); return; } set(14, { names: [...val(14, 'names', []), ...words.split(/[,;]\s+/).map((t, k) => ({ id: `n${Date.now()}${k}`, text: t }))], new: '' }); redraw(); again(14, 'new'); },
      star(d) { const all = val(14, 'names', []); const x = all.find((y) => y.id === d.id); if (!x.star && all.filter((y) => y.star).length === 3) { say(T('14.17')); return; } set(14, { names: all.map((y) => (y.id === d.id ? { ...y, star: !y.star } : y)) }); redraw(); } },
  },

  // ---------- 16 → a board
  16: {
    title: () => T('16.1'), home: () => home('board', T('16.2')),
    view(n) {
      const all = steps();
      const line = all.map((g, k) => `${k + 1}. ${g.name}${val(n, `what-${g.id}`) ? `: ${low(val(n, `what-${g.id}`)).replace(/\.$/, '')}` : ''}`).join('\n');
      return `${lead(all.length ? T('16.3') : T('16.4'))}${p(T('16.5'))}
${all.length ? `<ol class="sc-steps">${all.map((g, k) => `<li><span class="sc-n">${k + 1}</span><div><b>${e(g.name)}</b>${field(n, `what-${g.id}`, '', { ph: T('16.6') })}</div><span class="sc-st">${k ? link('Move up', 'up', { id: g.id }) : ''}<button type="button" class="sc-x" data-sc="drop" data-id="${g.id}" aria-label="Take the step “${e(g.name)}” away" title="Take it away">×</button></span></li>`).join('')}</ol>` : ''}
${all.length < 5 ? form(field(n, 'new', all.length ? T('16.7') : T('16.8'), { ph: T('16.9'), wide: true }), btn('Add', 'add')) : quiet(T('16.10'))}
${all.length ? openBoard(T('16.11')) : ''}
${all.length > 2 ? next(q(T('16.12')), p(T('16.13', e(all[0].name))), actions(put(n, line, T('16.14')))) : ''}`;
    },
    act: { ...PUT, add: () => add(16, 'group', { text: readField(16, 'new') }, 'new'), up: (d) => add(16, 'earlier', { id: d.id }), drop: (d) => add(16, 'ungroup', { id: d.id }) },
  },

  // ---------- 17 → the same board
  17: {
    title: () => T('17.1'), home: () => home('board', T('17.2')),
    view(n) {
      const cards = C.board?.cards ?? [];
      const waiting = loose();
      const groups = steps();
      if (!groups.length) return `${lead(T('17.3'))}${p(T('17.4'))}${actions(btn(T('17.5'), 'go', { to: '/destiny-quest/step-16' }))}`;
      const adding = (label = T('17.6')) => form(field(n, 'new', label, { ph: T('17.7'), wide: true }), btn('Add', 'add'));
      const cardOf = (c, x = false) => `<div class="sc-card${(C.missing ?? []).includes(c.id) ? ' is-new' : ''}"><span>${e(c.text)}</span>${x ? `<button type="button" class="sc-x" data-sc="drop" data-id="${c.id}" aria-label="Take the card “${e(c.text)}” away" title="Take it away">×</button>` : ''}</div>`;
      const grid = `<div class="sc-grid">${groups.map((g) => `<div class="sc-col"><b>${e(g.name)}</b>${inGroup(g.id).map((c) => cardOf(c)).join('')}</div>`).join('')}<div class="sc-col is-later">${T('17.8', later().map((c) => cardOf(c)).join(''))}</div></div>`;
      if (!waited(n, 'day')) return `${lead(T('17.9'))}${p(T('17.10'))}${adding()}${mic()}
<div class="sc-cards">${waiting.map((c) => cardOf(c, true)).join('')}</div>${cards.length > 2 ? wait(n, 'day', { question: T('17.11'), words: T('17.12'), what: T('17.13') }) : ''}`;
      if (waiting.length) {
        const c = waiting[0];
        return `${lead(T('17.14'))}<div class="sc-big">${e(c.text)}</div>${q(T('17.15'))}${said(7) ? p(T('17.16', e(said(7)))) : ''}
${q(T('17.17'))}${chips(groups.map((g) => chip(e(g.name), false, 'sort', { id: c.id, group: g.id })))}${q(T('17.18'))}${chips(chip(T('17.19'), false, 'sort', { id: c.id, group: 'later' }))}
${next(quiet(waiting.length === 1 ? T('17.20') : T('17.22', count(waiting.length - 1, T('17.21')))), grid)}`;
      }
      const line = (g) => `${g.name}: ${inGroup(g.id).map((c) => low(c.text)).join(', ')}`;
      const missing = cards.filter((c) => (C.missing ?? []).includes(c.id));
      const words = T('17.25', groups.filter((g) => inGroup(g.id).length).map(line).join('\n'), later().length ? `\n\n${T('17.23', later().map((c) => low(c.text)).join(', '))}` : '', missing.length ? `\n\n${T('17.24', missing.map((c) => low(c.text)).join(', '))}` : '');
      return `${lead(T('17.26'))}${p(T('17.27'))}
${form(field(n, 'new', T('17.6'), { ph: T('17.28'), wide: true }), `<label class="sc-lab">${T('17.29')}<select data-sk="${n}|into">${groups.map((g) => `<option value="${g.id}"${val(n, 'into') === g.id ? ' selected' : ''}>${e(g.name)}</option>`).join('')}</select></label>`, btn('Add', 'missing'))}${grid}${openBoard()}
${actions(put(n, words, T('17.30')))}`;
    },
    act: { ...PUT,
      add: () => add(17, 'card', { text: readField(17, 'new') }, 'new'), drop: (d) => add(17, 'uncard', { id: d.id }),
      sort: (d) => add(17, 'sort', { id: d.id, group: d.group }),
      missing: () => add(17, 'card', { text: readField(17, 'new'), group: readField(17, 'into') || steps()[0].id, missing: true }, 'new') },
  },

  // ---------- 19 → Tasks
  19: {
    title: () => (C.money === 'u' ? T('19.30') : unpaid() ? T('19.1') : T('19.2')), home: () => home('tasks'),
    view(n) {
      const price = numberIn(val(n, 'price'));
      const at = Math.max(1, numberIn(val(n, 'people')) || numberIn(said(8)) || 1);
      const enough = numberIn(val(n, 'enough')) || (unpaid() ? 0 : numberIn(said(1)));
      const times = price && enough ? Math.ceil(enough / (price * at)) : 0;
      const what = T('19.3', unpaid() ? 'answer' : 'price');
      const calm = (shown) => (waited(n, 'calm') ? next(q(T('19.4', shown)), p(T('19.5')), actions(put(n, price && !unpaid() ? T('19.8', val(n, 'price'), at > 1 ? T('19.6') : T('19.7')) : val(n, 'instead'), T('19.9')), link(T('19.10'), 'back')))
        : wait(n, 'calm', { question: T('19.11'), words: T('19.12'), days: 2, what }));
      const both = C.money === 'u' ? `${lead(T('19.27'))}${chips(chip(T('19.28'), val(n, 'way') === 'money', 'choose', { n, key: 'way', value: 'money' }), chip(T('19.29'), val(n, 'way') === 'else', 'choose', { n, key: 'way', value: 'else' }))}` : ''; // not decided yet: paid or something else
      if (both && !val(n, 'way')) return both;
      if (unpaid()) return `${both ? both + next(q(T('19.13'))) : lead(T('19.13'))}${form(field(n, 'instead', '', { ph: T('19.14'), wide: true }), btn('Look at it', 'look'))}${val(n, 'instead') ? calm(`“${e(val(n, 'instead'))}”`) : ''}`;
      return `${both ? both + next(q(T('19.15'))) : lead(T('19.15'))}${said(1) ? p(T('19.16', e(said(1)))) : ''}
${form(field(n, 'price', T('19.17'), { ph: T('19.18') }), field(n, 'people', T('19.19'), { or: String(at) }), field(n, 'enough', T('19.20'), { or: enough ? String(enough) : '' }), btn(T('19.21'), 'look'))}
${times ? `<div class="sc-sum"><b>${times === 1 ? T('19.22') : times === 2 ? T('19.23') : `${times} times`}</b><span>${T('19.26', times, at > 1 ? `${T('19.24', at)} ` : '', price.toLocaleString('en-US'), (times * at * price).toLocaleString('en-US'))}</span></div>${times > 6 ? quiet(T('19.25')) : ''}${calm(`${e(val(n, 'price'))} ${at > 1 ? T('19.6') : ''}`.trim())}` : ''}`;
    },
    act: { ...PUT, look: () => redraw(), async back() { await act('unremind', { step: 19, key: 'calm' }); set(19, { 'went-calm': false }); redraw(); again(19, 'price'); } },
  },

  // ---------- 21 → Notes
  21: {
    title: () => T('21.1'), home: () => home('notes'),
    view(n) {
      const way = val(n, 'way');
      const WAYS = { write: [T('21.2'), T('21.3')], talk: [T('21.4'), T('21.5')], draw: [T('21.6'), T('21.7')], live: [T('21.8'), T('21.9')] };
      const pages = Object.entries(val(n, 'pages', {})).filter(([, id]) => C.notes[id]);
      const groups = steps();
      return `${lead(T('21.10'))}${chips(Object.entries(WAYS).map(([k, [t]]) => chip(t, way === k, 'choose', { n, key: 'way', value: k })))}
${way ? next(p(WAYS[way][1]), pages.length ? `<div class="sc-rows">${pages.map(([, id]) => `<button type="button" class="sc-row is-button" data-sc="go" data-to="/notes/${id}" data-place="notes"><span class="sc-who"><b>${e(C.notes[id].title)}</b><span>${C.notes[id].body.trim().length > val(n, `long-${id}`, 0) + 2 ? T('21.11') : T('21.12')}</span></span><span class="sc-st">Open</span></button>`).join('')}</div>${told('notes', T('21.13'))}${actions(put(n, T('21.15', { write: 'writing', talk: 'talking', draw: 'drawing', live: T('21.14') }[way], pages.map(([, id]) => C.notes[id].title).join(', '))))}`
        : groups.length ? `${p(T('21.16', count(groups.length, 'step').toLowerCase(), groups.map((g) => `<b>${e(g.name)}</b>`).join(', ')))}${actions(go(T('21.17'), 'pages'))}` : p(T('21.18'))) : ''}`;
    },
    act: { ...PUT, async pages() { const made = { ...val(21, 'pages', {}) }; for (const g of steps()) { if (made[g.id]) continue; await act('note', { step: 21, key: `page-${g.id}`, title: g.name, body: `${T('21.20', inGroup(g.id).length ? `${T('21.19', inGroup(g.id).map((c) => `- ${c.text}`).join('\n'))}\n\n` : '')}\n` }); made[g.id] = val(21, `page-${g.id}`); set(21, { [`long-${made[g.id]}`]: C.notes[made[g.id]].body.trim().length }); } set(21, { pages: made }); await act('keep', { step: 21, values: { pages: made } }); redraw(); } },
  },

  // ---------- 22 → the board
  22: {
    title: () => T('22.1'), home: () => home('board', T('22.2')),
    view(n) {
      const all = steps();
      if (!all.length) return `${lead(T('22.3'))}${p(T('22.4'))}${actions(btn(T('22.5'), 'go', { to: '/destiny-quest/step-16' }))}`;
      const times = (g) => Number(val(n, `times-${g.id}`, 1));
      const total = all.reduce((sum, g) => sum + times(g), 0);
      const line = all.map((g) => `${g.name}: ${times(g) === 1 ? T('22.6') : count(times(g), 'meeting').toLowerCase()}${val(n, `end-${g.id}`) ? T('22.7', low(val(n, `end-${g.id}`)).replace(/\.$/, '')) : ''}.`).join('\n');
      return `${lead(T('22.8'))}<div class="sc-parts">${all.map((g) => `<div class="sc-part"><div class="sc-part-top"><div><b>${e(g.name)}</b><small>${inGroup(g.id).length ? inGroup(g.id).map((c) => e(c.text)).join(' · ') : T('22.9')}</small></div><div class="sc-count" role="group" aria-label="Meetings for ${e(g.name)}"><button type="button" data-sc="less" data-id="${g.id}" aria-label="One less"${times(g) < 1 ? ' disabled' : ''}>−</button><b>${times(g)}</b><button type="button" data-sc="more" data-id="${g.id}" aria-label="One more">+</button></div></div>
${V.show[`name-${g.id}`] ? form(field(n, `name-${g.id}`, T('22.10'), { or: g.name, wide: true }), btn(T('22.11'), 'rename', { id: g.id })) : ''}${field(n, `end-${g.id}`, T('22.12'), { ph: '' })}${V.show[`name-${g.id}`] ? '' : link(T('22.13'), 'show', { key: `name-${g.id}` })}</div>`).join('')}</div>
<div class="sc-sum"><b>${count(total, 'meeting')}</b><span>${total > 12 ? T('22.14') : said(7) ? T('22.15', e(said(7))) : T('22.16')}</span></div>
${openBoard()}${actions(put(n, T('22.17', line, count(total, 'meeting'))))}`;
    },
    act: { ...PUT,
      less(d) { set(22, { [`times-${d.id}`]: Math.max(0, Number(val(22, `times-${d.id}`, 1)) - 1) }); redraw(); }, more(d) { set(22, { [`times-${d.id}`]: Number(val(22, `times-${d.id}`, 1)) + 1 }); redraw(); },
      async rename(d) { await act('rename', { id: d.id, text: readField(22, `name-${d.id}`) }); V.show[`name-${d.id}`] = false; redraw(); } },
  },

  // ---------- 23 → Calendar, Tasks
  23: {
    title: () => T('23.1'), home: () => home('calendar'),
    view(n) {
      const planned = val(n, 'events', []).map(event).filter(Boolean).sort((a, b) => a.at.localeCompare(b.at));
      const day = val(n, 'day') || addDays(today(), 1);
      const dates = [0, 7, 14, 21].map((k) => addDays(day, k));
      const minutes = Number(val(n, 'minutes', 120));
      const tasks = val(n, 'tasks', []).map((id) => [id, C.tasks[id]]).filter(([, t]) => t);
      const choosing = `${form(field(n, 'day', T('23.2'), { type: 'date', or: day }), field(n, 'time', 'From', { type: 'time', or: '09:00' }), `<label class="sc-lab">${T('23.3')}<select data-sk="${n}|minutes">${MINUTES.map((m) => `<option value="${m}"${m === minutes ? ' selected' : ''}>${cap(lasting(m))}</option>`).join('')}</select></label>`)}
${q(T('23.4', weekday(day)))}<div class="sc-dated">${dates.map((x, k) => `<div><b>${short(x)}</b>${field(n, `what-${k}`, '', { ph: k ? '' : T('23.5') })}</div>`).join('')}</div>${actions(go(T('23.6'), 'plan'))}`;
      const ready = next(q(T('23.7')), p(T('23.8')), tasks.length ? `<div class="sc-list">${tasks.map(([id, t]) => tick(t.done, e(t.text), t.due ? T('23.9', short(t.due)) : '', 'tick', { id })).join('')}</div>` : '', form(field(n, 'ready', '', { ph: T('23.10'), wide: true }), field(n, 'by', T('23.11'), { type: 'date', or: addDays(today(), 21) }), btn('Add', 'task')), tasks.length ? told('tasks', T('23.12')) : '');
      const slot = planned[0] && T('23.13', weekday(planned[0].at), clock(planned[0].at));
      if (!planned.length) return `${lead(T('23.14'))}${p(T('23.15'))}${choosing}`;
      return `${lead(T('23.16', count(planned.length, 'time'), planned.length === 1 ? 'is' : 'are'))}<div class="sc-dated is-set">${planned.map((x) => `<div><b>${weekday(x.at).slice(0, 3)}, ${short(x.at)}, ${clock(x.at)}</b><span>${e(x.title)}</span></div>`).join('')}</div>${told('calendar', T('23.17'), onItsDay(planned[0]))}
${V.show.more23 ? next(choosing) : actions(link('Add another time in the week', 'show', { key: 'more23' }))}${ready}${tasks.length ? actions(put(n, T('23.19', slot, tasks.map(([, t]) => `${low(t.text)}${t.due ? ` ${T('23.18', short(t.due))}` : ''}`).join(', ')))) : ''}`;
    },
    act: { ...PUT,
      async plan() {
        const day = readField(23, 'day') || addDays(today(), 1); const time = readField(23, 'time') || '09:00'; const minutes = Number(readField(23, 'minutes') || 120);
        const list = [0, 1, 2, 3].map((k) => ({ title: readField(23, `what-${k}`), day: addDays(day, 7 * k), time, minutes })).filter((x) => x.title);
        if (!list.length) { say(T('23.20')); return; }
        if (await act('events', { step: 23, list })) { set(23, { 'what-0': '', 'what-1': '', 'what-2': '', 'what-3': '', day: '' }); V.show.more23 = false; }
        redraw();
      },
      task: () => add(23, 'task', { text: readField(23, 'ready'), due: readField(23, 'by') }, 'ready') },
    typed() { const b = document.activeElement; if (b?.dataset.sk === '23|day' && b.value) { const box = b.closest('.sc'); [...box.querySelectorAll('.sc-dated:not(.is-set) b')].forEach((x, k) => { x.textContent = short(addDays(b.value, 7 * k)); }); } },
  },

  // ---------- 24 → a note
  24: {
    title: () => T('24.1'), home: () => home('notes'),
    view(n) {
      const k = ['begin', 'middle', 'end', 'small'];
      const LABELS = { begin: [T('24.2'), T('24.3')], middle: [T('24.4'), T('24.5')], end: [T('24.6'), T('24.7')], small: [T('24.8'), T('24.9')] };
      const there = note(n);
      const words = k.map((x) => [LABELS[x][0], val(n, x)]).filter(([, w]) => w);
      if (there) return `${lead(T('24.10'))}${told('notes', T('24.11'), { to: `/notes/${val(n, 'note')}`, show: 'Open the note' })}${actions(put(n, words.map(([a, b]) => `${a}: ${low(b)}`).join('\n')))}`;
      return `${lead(T('24.12'))}${p(T('24.13'))}${stack(...k.map((x) => field(n, x, LABELS[x][0], { ph: LABELS[x][1], rows: 2 })))}${actions(go(T('24.14'), 'keep'))}`;
    },
    act: { ...PUT, async keep() { const all = [[T('24.2'), 'begin'], [T('24.4'), 'middle'], [T('24.6'), 'end'], [T('24.8'), 'small']].map(([t, x]) => [t, readField(24, x)]); if (!all.slice(0, 3).every(([, w]) => w)) { say(T('24.15')); return; } await add(24, 'note', { title: T('24.16'), body: all.filter(([, w]) => w).map(([t, w]) => `**${t}**\n${w}`).join('\n\n') }); } },
  },

  // ---------- 28 → Tasks, when somebody says yes
  28: {
    title: () => T('28.1'), home: () => home('tasks'),
    view(n) {
      const all = val(n, 'welcome', []);
      const WHEN = { hour: [T('28.2'), T('28.3')], day: [T('28.4'), T('28.5')], week: [T('28.6'), T('28.7')] };
      const words = Object.entries(WHEN).map(([k, [t]]) => [t, all.filter((x) => x.when === k).map((x) => low(x.text))]).filter(([, x]) => x.length);
      return `${lead(T('28.8'))}${p(T('28.9'))}
${Object.entries(WHEN).map(([k, [t, ph]]) => `<div class="sc-when"><b>${t}</b>${items(all.filter((x) => x.when === k).map((x) => item(x.text, 'drop', { id: x.id })))}${form(field(n, `new-${k}`, '', { ph: all.some((x) => x.when === k) ? '' : ph, wide: true }), btn('Add', 'add', { when: k }))}</div>`).join('')}
${words.length === 3 ? actions(put(n, words.map(([t, x]) => `${t}: ${x.join(', ')}.`).join('\n'))) : ''}`;
    },
    act: { ...PUT,
      add(d) { const words = readField(28, `new-${d.when}`); if (!words) { say(T('28.10')); return; } set(28, { welcome: [...val(28, 'welcome', []), { id: `w${Date.now()}`, when: d.when, text: words }], [`new-${d.when}`]: '' }); redraw(); again(28, `new-${d.when}`); },
      drop(d) { set(28, { welcome: val(28, 'welcome', []).filter((x) => x.id !== d.id) }); redraw(); } },
  },

  // ---------- 29
  29: {
    title: () => T('29.1'), home: () => home('people'),
    view(n) {
      const track = val(n, 'track');
      const F = [['meet', T('29.2'), T('29.3')], ['tell', T('29.4'), T('29.5')], ...(unpaid() ? [] : [['pay', T('29.6'), T('29.7')]])];
      const words = [...F.map(([k]) => val(n, k)).filter(Boolean), track === 'here' ? T('29.8') : track === 'book' ? T('29.9') : ''].filter(Boolean).map((x) => `${cap(x).replace(/\.$/, '')}.`).join('\n');
      return `${lead(T('29.10'))}${p(T('29.11'))}${stack(...F.map(([k, t, ph]) => field(n, k, t, { ph })))}
${q(T('29.12'))}${chips(chip(T('29.13'), track === 'here', 'choose', { n, key: 'track', value: 'here' }), chip(T('29.14'), track === 'book', 'choose', { n, key: 'track', value: 'book' }))}
${track === 'here' ? p(T('29.15')) : ''}${track ? actions(put(n, words)) : ''}`;
    },
    act: PUT,
  },

  // ---------- 30 → Calendar
  30: {
    title: () => T('30.1'), home: () => home('calendar'),
    view(n) {
      const begin = val(n, 'begin');
      const invite = val(n, 'invite');
      const total = steps().reduce((sum, g) => sum + Number(val(22, `times-${g.id}`, 1)), 0) || 0;
      const many = Math.min(40, numberIn(val(n, 'many')) || total || 6);
      const skip = val(n, 'skip', []);
      const dates = [];
      for (let k = 0; begin && k < 60; k += 1) { const d = addDays(begin, 7 * k); dates.push(skip.includes(d) ? { free: d } : d); if (dates.filter((x) => typeof x === 'string').length === many) break; }
      const meets = dates.filter((x) => typeof x === 'string');
      const open = val(23, 'tasks', []).map((id) => C.tasks[id]).filter((t) => t && !t.done);
      const late = begin ? open.filter((t) => t.due && t.due >= begin) : [];
      const planned = val(n, 'events', []).some((id) => event(id));
      const between = begin && invite ? daysFrom(invite, begin) : 0;
      const words = begin && invite ? T('30.2', short(invite), short(begin)) : '';
      if (planned) return `${lead(T('30.3'))}<div class="sc-two"><div><b>${cap(short(invite))}</b><span>${T('30.11')}</span></div><div><b>${cap(short(begin))}</b><span>${T('30.12')}</span></div></div>${told('calendar', T('30.4'), onItsDay(event(val(n, 'events', []).find(event))))}
${waited(n, 'calm') ? next(q(T('30.5')), actions(put(n, words, T('30.6')), link(T('30.7'), 'anew'))) : wait(n, 'calm', { question: T('30.8'), words: T('30.9'), days: 2, what: T('30.10') })}`;
      return `${lead(T('30.13'))}${form(field(n, 'begin', T('30.14'), { type: 'date' }), field(n, 'time', 'At', { type: 'time', or: '10:00' }), field(n, 'many', T('30.15'), { type: 'number', or: String(many) }), btn(T('30.16'), 'look'))}
${begin ? `${q(T('30.17', count(meets.length, 'meeting'), weekday(begin)))}<div class="sc-dates">${dates.map((x) => (typeof x === 'string' ? `<button type="button" data-sc="skip" data-day="${x}" title="Take this week off">${short(x)}</button>` : `<button type="button" class="is-free" data-sc="skip" data-day="${x.free}" title="Meet in this week after all">${T('30.18', short(x.free))}</button>`)).join('')}</div>${quiet(T('30.19'))}
${open.length ? next(q(T('30.20')), items(open.map((t) => item(`${t.text}${t.due ? T('30.21', short(t.due)) : ''}`))), late.length ? p(T('30.24', late.length === 1 ? T('30.22') : T('30.23'))) : '') : ''}
${next(q(T('30.25')), p(T('30.26')), form(field(n, 'invite', T('30.27'), { type: 'date' }), btn('Look at it', 'look')), between > 0 ? `<div class="sc-sum"><b>${between < 14 ? count(between, 'day') : count(Math.round(between / 7), 'week')}</b><span>${T('30.29')}</span></div>${actions(go(T('30.28'), 'plan'))}` : invite ? p(T('30.30')) : '')}` : ''}`;
    },
    act: { ...PUT,
      look: () => redraw(), skip(d) { const all = val(30, 'skip', []); set(30, { skip: all.includes(d.day) ? all.filter((x) => x !== d.day) : [...all, d.day] }); redraw(); },
      async plan() { const at = val(30, 'time', '10:00') || '10:00'; await act('events', { step: 30, anew: true, list: [{ title: T('30.31'), day: val(30, 'invite'), time: '09:00', minutes: 30 }, { title: T('30.32'), day: val(30, 'begin'), time: at, minutes: 90 }] }); redraw(); },
      async anew() { await act('unremind', { step: 30, key: 'calm' }); set(30, { events: [], 'went-calm': false }); redraw(); } },
  },

  // ---------- 31 → the top of My invitations
  31: {
    title: () => T('31.1'), home: () => home('people', T('31.2')),
    view(n) {
      const places = numberIn(val(n, 'places')) || numberIn(said(8)) || 1;
      const rate = Number(val(n, 'rate', 0));
      const talks = numberIn(val(n, 'talks')) || places * rate;
      const mention = numberIn(val(n, 'mention')) || talks * 4;
      const [invite, begin] = [val(30, 'invite'), val(30, 'begin')];
      const weeks = invite && begin ? Math.max(1, Math.round(daysFrom(invite, begin) / 7)) : 0;
      return `${lead(T('31.3'))}${form(field(n, 'places', '', { ph: T('31.4'), or: String(places) }))}
${q(T('31.5'))}${chips(chip(T('31.6'), rate === 3, 'rate', { v: 3 }), chip(T('31.7'), rate === 5, 'rate', { v: 5 }), chip(T('31.8'), rate === 10, 'rate', { v: 10 }))}
${rate ? `${p(T('31.9', number(rate)))}<div class="sc-three"><div><b>${places}</b><span>${places === 1 ? T('31.10') : T('31.11')} yes</span></div><div><b>${talks}</b><span>${T('31.18')}</span></div><div><b>${mention}</b><span>${T('31.19')}</span></div></div>
${weeks ? p(T('31.14', count(weeks, 'week').toLowerCase(), number(Math.ceil(mention / weeks)), Math.ceil(mention / weeks) === 1 ? 'person' : 'people', talks / weeks <= 1 ? T('31.12') : T('31.13', number(Math.ceil(talks / weeks))))) : ''}${quiet(T('31.15'))}
${actions(put(n, T('31.17', count(places, 'person', 'people'), count(talks, T('31.16')), count(mention, 'person', 'people'))))}` : ''}`;
    },
    act: { ...PUT, rate(d) { const places = numberIn(readField(31, 'places')) || 1; set(31, { rate: Number(d.v), places: String(places), talks: String(places * d.v), mention: String(places * d.v * 4) }); redraw(); } },
  },

  // ---------- 32 → People, a reminder
  32: {
    title: () => T('32.1'), home: () => home('people'),
    view(n) {
      const all = (C.people ?? []).filter((x) => x.role !== 'friend' && (x.in.some((k) => [10, 13, 32, 99].includes(k)) || (x.in.includes(6) && x.how)));
      const need = all.filter((x) => x.kind !== 'knows');
      const knows = all.filter((x) => x.kind === 'knows');
      const sub = (x) => (x.heard ? T('32.5', short(event(x.event)?.at ?? x.heard), x.tell === 'yes' ? T('32.2') : x.tell === 'no' ? T('32.3') : T('32.4')) : x.in.includes(13) && !x.in.includes(32) ? T('32.6', e(x.how)) : e(x.how) || T('32.7'));
      const kind = val(n, 'kind', 'need');
      const adding = `${form(field(n, 'name', 'First name'), field(n, 'how', 'How do you know each other?'), btn('Add', 'add'))}${chips(chip(T('32.8'), kind === 'need', 'choose', { n, key: 'kind', value: 'need' }), chip(T('32.9'), kind === 'knows', 'choose', { n, key: 'kind', value: 'knows' }))}`;
      const chosen = all.find((x) => x.id === val(n, 'first'));
      const r = val(n, 'called') === chosen?.id && val(n, 'reminders', {}).call;
      const pick = (x) => `<button type="button" class="sc-row is-button" role="radio" aria-checked="${x.id === chosen?.id}" data-sc="choose" data-n="${n}" data-key="first" data-value="${x.id}">${ringMark(x.id === chosen?.id)}<span class="sc-who"><b>${e(x.name)}</b><span>${sub(x)}</span></span></button>`;
      if (!val(n, 'chosing', false)) return `${lead(all.length ? T('32.10', count(all.length, 'person', 'people').toLowerCase()) : T('32.11'))}${all.length ? p(T('32.12')) : ''}
${need.length ? `<p class="sc-sub">${T('32.13')}</p><div class="sc-rows">${need.map((x) => row(x.name, sub(x))).join('')}</div>` : ''}${knows.length ? `<p class="sc-sub">${T('32.14')}</p><div class="sc-rows">${knows.map((x) => row(x.name, sub(x))).join('')}</div>` : ''}
${next(q(T('32.15')), p(T('32.16')), adding)}${all.length ? actions(go(T('32.17'), 'goOnTo')) : ''}`;
      return `${lead(T('32.18'))}${p(T('32.19'))}<div class="sc-rows" role="radiogroup" aria-label="${T('32.18')}">${[...(chosen ? [chosen] : []), ...all.filter((x) => x !== chosen && x.tell !== 'no')].map((x, k) => (x === chosen ? `<div class="sc-open">${pick(x)}${r ? p(ok(T('32.20', onDay(r.day), clock(r.time)))) : `${q(T('32.21', e(x.name)))}${form(field(n, 'day', 'Day', { type: 'date', or: addDays(today(), 1) }), field(n, 'time', 'Time', { type: 'time', or: '10:00' }), btn('Remind me', 'call', { id: x.id }))}`}</div>` : pick(x))).join('')}</div>
${r ? told('tasks', T('32.22')) : ''}${chosen ? actions(put(n, T('32.23', chosen.how ? `${cap(chosen.how).replace(/\.$/, '')}.` : '').trim()), quiet(T('32.24'))) : ''}${actions(link(T('32.25'), 'goBackTo'))}`;
    },
    act: { ...PUT,
      add: () => add(32, 'person', { name: readField(32, 'name'), how: readField(32, 'how'), from: 32, kind: val(32, 'kind', 'need') }, 'name', 'how'),
      goOnTo() { set(32, { chosing: true }); redraw(); }, goBackTo() { set(32, { chosing: false }); redraw(); },
      async call(d) { const x = C.people.find((y) => y.id === d.id); set(32, { called: d.id }); await act('remind', { step: 32, key: 'call', day: readField(32, 'day'), time: readField(32, 'time'), text: T('32.26', x.name) }); redraw(); } },
  },

  // ---------- 33 → a note, practice, My invitations
  33: {
    title: () => T('33.1'), home: () => home('notes'),
    view(n) {
      const about3 = [whoFor() ? T('33.2', whoFor()) : '', said(7) ? `${first(said(7))}.` : '', said(9) ? `${first(said(9))}.` : ''].filter(Boolean).join(' ');
      const asks = said(19) ? first(said(19)) : '';
      const F = [['question', T('33.3'), T('33.4'), ''], ['about', T('33.5'), T('33.6'), about3], ['asks', T('33.7'), unpaid() ? T('33.8') : T('33.9'), asks], ['come', T('33.10'), T('33.11'), ''], ['yes', T('33.12'), T('33.13'), ''], ['no', T('33.14'), T('33.15'), ''], ['unsure', T('33.16'), T('33.17'), '']];
      const there = note(n);
      if (there) return `${lead(T('33.18'))}${told('notes', T('33.19'), { to: `/notes/${val(n, 'note')}`, show: 'Open the note' })}
${next(q(T('33.20')), p(T('33.21')), actions(gold(T('33.22'), 'advisor', { words: T('33.23', there.body.replace(/\*\*(.+?)\*\*\n/g, '$1: ')) })))}
${next(q(T('33.24')), p(T('33.25')), actions(go(T('33.26'), 'go', { to: '/destiny-quest/invitations' }), put(n, val(n, 'kept'), T('33.27')).replace('of-go', '')))}`;
      return `${lead(T('33.28'))}${p(T('33.29'))}${stack(...F.map(([k, label, ph, or]) => field(n, k, label, { ph, or, rows: k === 'about' ? 4 : 2 })))}${actions(go(T('33.30'), 'keep'))}`;
    },
    act: { ...PUT, async keep() {
      const L = [[T('33.31'), 'question'], [T('33.32'), 'about'], [T('33.33'), 'asks'], [T('33.34'), 'come'], [T('33.12'), 'yes'], [T('33.14'), 'no'], [T('33.16'), 'unsure']];
      const all = L.map(([t, k]) => [t, readField(33, k), k]).filter(([, w]) => w);
      if (!all.some(([, , k]) => k === 'about')) { say(T('33.35')); return; }
      set(33, { ...Object.fromEntries(all.map(([, w, k]) => [k, w])), kept: all.map(([t, w]) => `${t}: ${w}`).join('\n') });
      await add(33, 'note', { title: T('33.36'), body: all.map(([t, w]) => `**${t}**\n${w}`).join('\n\n') });
      beginsInvitations();
    } },
  },
};
