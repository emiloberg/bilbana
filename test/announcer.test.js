import test from 'node:test';
import assert from 'node:assert/strict';
import { announce } from '../src/announcer.js';

const lap = (lane, left, leader) => ({ type: 'lap', lane, left, leader, lapTime: 2100 });
const cases = [
  ['nedräkning 3', { type: 'count', n: 3 }, { signal: 'count', say: 'Tre', priority: true }],
  ['nedräkning 2', { type: 'count', n: 2 }, { signal: 'count', say: 'Två', priority: true }],
  ['nedräkning 1', { type: 'count', n: 1 }, { signal: 'count', say: 'Ett', priority: true }],
  ['KÖR', { type: 'go' }, { signal: 'go', say: 'Kör!', priority: true }],
  ['tjuvstart bana 1', { type: 'falseStart', lanes: [1] }, { signal: 'false', say: 'Tjuvstart, bana 1!', priority: true }],
  ['tjuvstart båda', { type: 'falseStart', lanes: [1, 2] }, { signal: 'false', say: 'Tjuvstart, båda banorna!', priority: true }],
  ['ledarens varv, bana 1', lap(1, 7, true), { beep: 1, say: 'Ettan, 7 kvar' }],
  ['ledarens varv, bana 2', lap(2, 7, true), { beep: 2, say: 'Tvåan, 7 kvar' }],
  ['varv för den som ligger efter', lap(2, 7, false), { beep: 2 }],
  ['sista varvet, ledaren', lap(1, 1, true), { beep: 1, say: 'Sista varvet, bana 1!', priority: true }],
  ['sista varvet, den andra', lap(2, 1, false), { beep: 2, say: 'Sista varvet, bana 2!', priority: true }],
  ['sista varvet när någon redan vunnit', { ...lap(2, 1, false), decided: true }, { beep: 2 }],
  ['mållinjen', lap(1, 0, true), { beep: 1 }],
  ['vinst', { type: 'win', lanes: [2] }, { say: 'Bana 2 vinner!', priority: true }],
  ['oavgjort', { type: 'win', lanes: [1, 2] }, { say: 'Oavgjort!', priority: true }],
  ['inte stilla', { type: 'notStill' }, { say: 'Jag väntar på att bilden ska bli stilla', priority: true }],
  ['startpassage', { type: 'started', lane: 1 }, {}],
  ['i mål', { type: 'finish', lane: 1 }, {}],
  ['slut', { type: 'over' }, {}],
];
for (const [name, event, expected] of cases) {
  test(name, () => assert.deepEqual(announce(event), expected));
}
