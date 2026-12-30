import test from 'node:test';
import assert from 'node:assert/strict';
import { formatTime, winnerText } from '../src/race-screens.js';

test('tider visas med en decimal och komma', () => {
  assert.equal(formatTime(null), '–');
  assert.equal(formatTime(2100), '2,1 s');
  assert.equal(formatTime(2149), '2,1 s');
  assert.equal(formatTime(20000), '20,0 s');
  assert.equal(formatTime(59940), '59,9 s');
  assert.equal(formatTime(59960), '1:00,0');
  assert.equal(formatTime(83240), '1:23,2');
});
test('vinnartext', () => {
  assert.equal(winnerText([1]), 'BANA 1 VANN!');
  assert.equal(winnerText([2]), 'BANA 2 VANN!');
  assert.equal(winnerText([1, 2]), 'OAVGJORT!');
  assert.equal(winnerText([]), '');
});
