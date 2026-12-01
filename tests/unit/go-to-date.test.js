// Go to a date (public/go-to-date.js): what is typed in the Journal's box, read as a day.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readDate } from '../../public/go-to-date.js';

const now = new Date(2026, 11, 1); // 1 December 2026
const uk = { now, dayFirst: true };
const us = { now, dayFirst: false };

test('the owner’s own example, written many ways, all reach 1 January 2023', () => {
  for (const text of ['January 1, 2023', '1 January 2023', '1 Jan 2023', 'Jan 1 2023', 'jan 1st 2023', '1st Jan, 2023', '2023-01-01', '2023/1/1', '1/1/2023', '1.1.2023', '01-01-2023', '1 jan 23', 'Jan 2023', 'January 2023', '2023-01', '1/2023', '2023']) {
    assert.equal(readDate(text, uk), '2023-01-01', text);
    assert.equal(readDate(text, us), '2023-01-01', text);
  }
});

test('numbers only follow the order this computer writes dates', () => {
  assert.equal(readDate('3/4/2023', uk), '2023-04-03');
  assert.equal(readDate('3/4/2023', us), '2023-03-04');
  assert.equal(readDate('25/12/2022', uk), '2022-12-25');
  assert.equal(readDate('25/12/2022', us), null);
});

test('a day without a year is this year; today and yesterday work', () => {
  assert.equal(readDate('14 Feb', uk), '2026-02-14');
  assert.equal(readDate('Sept 9', uk), '2026-09-09');
  assert.equal(readDate('today', uk), '2026-12-01');
  assert.equal(readDate('Yesterday', uk), '2026-11-30');
  assert.equal(readDate('1 jan 99', uk), '1999-01-01');
});

test('what is not a date (yet) is null', () => {
  for (const text of ['', '  ', 'j', 'ja', 'hello', '31 Feb 2023', '2023-13-01', 'Jan Feb 2023', '12', '1 2 3 4']) {
    assert.equal(readDate(text, uk), null, text);
  }
});
