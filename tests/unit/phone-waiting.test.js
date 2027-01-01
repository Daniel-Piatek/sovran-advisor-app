// Run the phone page's own form and retry handlers with a pocket-sized stand-in for the browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function phone(reply, writable = true) {
  const values = new Map();
  const elements = {};
  const get = (id) => elements[id] ??= { value: '', style: {}, dataset: {}, classList: { toggle() {}, remove() {} },
    addEventListener(event, fn) { this[event] = fn; } };
  const page = fs.readFileSync(new URL('../../phone/phone.js', import.meta.url), 'utf8');
  vm.runInNewContext(page.replace('export ', '').replace(/^import .*$/gm, ''), {
    URLSearchParams, AbortSignal, location: { hash: '' }, history: {}, navigator: {}, matchMedia: () => ({ matches: true }),
    document: { getElementById: get, body: get('body'), head: { append() {} }, createElement: get, querySelectorAll: () => [],
      addEventListener() {} }, scrollTo() {}, addEventListener: (event, fn) => { elements[event] = fn; },
    localStorage: { getItem: (key) => values.get(key), removeItem() {}, setItem: (key, value) => { if (writable) values.set(key, value); } },
    readLinkPart: () => ({}), seal: async (_, item) => item, fetch: (_, options) => reply(JSON.parse(options.body).sealed),
    setupReports: () => ({ refresh: async () => false }), setupGroup: () => ({ check: async () => {}, available: () => false }),
    setupRead: () => ({}), cloudSource() {}, checkOpen: async () => ({}), setupQuestNew: () => ({}), setupDestiny: () => ({ check: async () => false, has: () => false }),
  });
  const save = (words) => {
    get('text').value = words;
    return get('form').submit({ preventDefault() {} });
  };
  return { values, get, save, retry: elements.online };
}

test('storage silently dropped the save, so keep the words and offer another try', async () => {
  const { get, save } = phone(async () => { throw new Error('offline'); }, false);
  await save('Still here');
  assert.equal(get('text').value, 'Still here');
  assert.equal(get('choose').hidden, false);
  assert.equal(get('keep').disabled, false);
  assert.match(get('status').textContent, /couldn’t save/);
});

const waiting = 'sovran.phone.waiting';
const response = (status) => ({ status, ok: status === 200, json: async () => ({}) });

test('two retries share one sender and keep a new save while the first is in flight', async () => {
  const calls = [];
  let release;
  const pause = new Promise((resolve) => { release = resolve; });
  const { values, retry, save } = phone(async (item) => {
    calls.push(item.body);
    if (item.body === 'first') { await pause; return response(200); }
    return response(503);
  });
  values.set(waiting, '[{"body":"first"}]');
  const attempts = [retry(), retry()];
  await save('added');
  release();
  await Promise.all(attempts);
  assert.equal(calls.filter((s) => s === 'first').length, 1);
  assert.deepEqual(JSON.parse(values.get(waiting)).map((item) => item.body), ['added']);
});

for (const status of [400, 404]) test('a ' + status + ' never counts as sent', async () => {
  const calls = [];
  const { values, get, retry } = phone(async (item) => {
    calls.push(item.body);
    return response(item.body === 'first' ? status : 200);
  });
  const list = [{ body: 'first' }, { body: 'second' }];
  values.set(waiting, JSON.stringify(list));
  await retry();
  const line = get('waiting-line').textContent;
  assert.doesNotMatch(line, /sent/);
  if (status === 404) {
    assert.deepEqual(calls, ['first']);
    assert.deepEqual(JSON.parse(values.get(waiting)), list);
    assert.match(line, /Link this phone again/);
  } else {
    assert.deepEqual(calls, ['first', 'second']);
    assert.deepEqual(JSON.parse(values.get(waiting)), []);
    assert.deepEqual(JSON.parse(values.get('sovran.phone.refused')), [list[0]]);
    assert.match(line, /wasn’t accepted/);
  }
});
