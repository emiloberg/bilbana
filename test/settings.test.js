import test from 'node:test';
import assert from 'node:assert/strict';
import { BOXES, DEFAULTS, clampBoxes, loadSettings, saveSettings } from '../src/settings.js';
import { coverRect } from '../src/camera.js';
import { MARGIN_Y } from '../src/detector.js';

const memory = (value = null) => ({ value, getItem() { return this.value; }, setItem(_, v) { this.value = v; } });
const load = saved => loadSettings(() => memory(typeof saved === 'string' ? saved : JSON.stringify(saved)));

test('sparat kommer tillbaka', () => {
  const store = memory();
  const saved = { laps: 25, calibrated: true, boxes: { ...BOXES, y0: 0.5, y1: 0.6 } };
  saveSettings(() => store, saved);
  assert.deepEqual(loadSettings(() => store), saved);
});

test('trasig eller tom lagring ger standardvärden', () => {
  for (const bad of ['{trasig', 'null', '[]', '"x"', '7']) assert.deepEqual(load(bad), DEFAULTS, bad);
  assert.deepEqual(loadSettings(() => memory()), DEFAULTS);
});

test('blockerad lagring ger standardvärden och krånglar inte vid sparning', () => {
  const blocked = { getItem() { throw new Error('nej'); }, setItem() { throw new Error('nej'); } };
  assert.deepEqual(loadSettings(() => blocked), DEFAULTS);
  saveSettings(() => blocked, DEFAULTS);
});

test('varv hålls mellan 1 och 99', () => {
  assert.equal(load({ laps: 0 }).laps, 1);
  assert.equal(load({ laps: 100 }).laps, 99);
  assert.equal(load({ laps: 'x' }).laps, 10);
  assert.equal(load({ laps: 4.6 }).laps, 5);
});

test('trasiga rutor ger standardrutor och ny inställning', () => {
  for (const boxes of [null, {}, { ...BOXES, lanes: [] }, { ...BOXES, y0: 'x' }, { ...BOXES, dir: 'snett' }]) {
    const s = load({ laps: 5, calibrated: true, boxes });
    assert.deepEqual(s, { laps: 5, calibrated: false, boxes: BOXES }, JSON.stringify(boxes));
  }
});

test('standardrutorna är giltiga', () => assert.deepEqual(clampBoxes(BOXES), BOXES));

test('rutor hålls i bild, breda nog och isär', () => {
  const lanes = [
    [{ x0: -0.5, x1: -0.2 }, { x0: 1.2, x1: 1.6 }],
    [{ x0: 0.3, x1: 0.32 }, { x0: 0.31, x1: 0.33 }],
    [{ x0: 0, x1: 1 }, { x0: 0, x1: 1 }],
    [{ x0: 0.7, x1: 0.99 }, { x0: 0.6, x1: 0.95 }],
  ];
  for (const dir of ['up', 'down']) {
    for (const [y0, y1] of [[-1, -0.9], [0.95, 1.4], [0.5, 0.5], [0, 1]]) {
      for (const l of lanes) {
        const b = clampBoxes({ y0, y1, lanes: l, dir }), h = b.y1 - b.y0, [p, q] = b.lanes, e = 1e-9;
        const top = dir === 'up' ? b.y0 : b.y0 - h, bottom = dir === 'up' ? b.y1 + h : b.y1;
        assert.ok(h >= 0.05 - e && top - MARGIN_Y >= -e && bottom + MARGIN_Y <= 1 + e, JSON.stringify(b));
        assert.ok(p.x0 >= -e && q.x1 <= 1 + e && q.x0 - p.x1 >= 0.06 - e, JSON.stringify(b));
        assert.ok(p.x1 - p.x0 >= 0.15 - e && q.x1 - q.x0 >= 0.15 - e, JSON.stringify(b));
      }
    }
  }
});

test('kamerabilden beskärs till 9:16', () => {
  assert.deepEqual(coverRect(720, 1280), { x: 0, y: 0, w: 720, h: 1280 });
  assert.deepEqual(coverRect(1080, 1440), { x: 135, y: 0, w: 810, h: 1440 });
  assert.deepEqual(coverRect(900, 3200), { x: 0, y: 800, w: 900, h: 1600 });
});

test('webbläsare där lagringen inte ens går att läsa', () => {
  const forbidden = () => { throw new DOMException('nej', 'SecurityError'); };
  assert.deepEqual(loadSettings(forbidden), DEFAULTS);
  saveSettings(forbidden, DEFAULTS);
});
