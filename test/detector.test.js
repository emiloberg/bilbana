import test from 'node:test';
import assert from 'node:assert/strict';
import { createDetector } from '../src/detector.js';
import { BOXES, CAR_LENGTH, FPS, START, drawFrame, drive, flipFrame, hold } from './scene.js';

const GONE = -CAR_LENGTH - 1;
const frameMs = 1000 / FPS;
const lane1 = ys => ys.map(y => ({ cars: [y, null] }));
const lane2 = ys => ys.map(y => ({ cars: [null, y] }));

/** Kör scenerna genom detektorn. Varje passage får även `at`, när den rapporterades. */
function run(scenes, { boxes = BOXES, extra = {}, map = f => f } = {}) {
  const detector = createDetector(boxes), out = [];
  scenes.forEach((s, i) => {
    const now = i * frameMs;
    for (const p of detector.push(map(drawFrame({ ...s, ...extra })), now)) out.push({ ...p, at: now });
  });
  return out;
}
const count = (passages, lane) => passages.filter(p => p.lane === lane).length;

function bothStart(v) {
  const n = Math.ceil((START[0] - GONE) / v);
  const scenes = [];
  for (let i = 0; i <= n; i++) scenes.push({ cars: [START[0] - v * i, START[1] - v * i] });
  return [...hold(30, { cars: START }), ...scenes, ...hold(30)];
}
const stopOnLine = seconds => [
  ...hold(30), ...lane1(drive(330, 130, 8)), ...hold(Math.round(seconds * FPS), { cars: [130, null] }),
  ...lane1(drive(130, GONE, 8)), ...hold(60),
];
const reverse = [...hold(30), ...lane1(drive(GONE, 330, 8)), ...hold(60)];
const bump = (shift, back) => [...hold(30), ...hold(back ? 4 : 60, { shift }), ...(back ? hold(60) : [])];

for (const v of [0.5, 1, 2, 3, 5, 7, 10, 20, 40, 60, 90]) {
  test(`räknar en passage per bil från start, ${v} px per ruta`, () => {
    const p = run(bothStart(v));
    assert.deepEqual([count(p, 1), count(p, 2)], [1, 1]);
  });
}

test('räknar nästa varv', () => {
  const lap = lane1(drive(330, GONE, 30));
  const p = run([...hold(30), ...lap, ...hold(90), ...lap, ...hold(30)]);
  assert.deepEqual([count(p, 1), count(p, 2)], [2, 0]);
  assert.ok(Math.abs(p[1].t - p[0].t - (lap.length + 90) * frameMs) < 1);
});

for (const s of [0.05, 0.2, 0.8, 2, 5]) {
  test(`bil som stannar på linjen i ${s} s räknas en gång`, () => {
    assert.equal(run(stopOnLine(s)).length, 1);
  });
}

test('nytt varv räknas efter att en bil stått på linjen', () => {
  const p = run([...stopOnLine(2), ...hold(30), ...lane1(drive(330, GONE, 30)), ...hold(30)]);
  assert.equal(p.length, 2);
});

test('bil åt fel håll räknas inte', () => assert.equal(run(reverse).length, 0));

for (const back of [false, true]) {
  test(`knuff räknas inte, ${back ? 'telefonen fjädrar tillbaka' : 'telefonen blir kvar'}`, () => {
    const wrong = [];
    for (let dy = -30; dy <= 30; dy += 10) {
      for (const dx of [-10, 0, 10]) {
        const p = run(bump([dx, dy], back));
        if (p.length) wrong.push([dx, dy, p.length]);
      }
    }
    assert.deepEqual(wrong, []);
  });
}

test('varv räknas efter en knuff', () => {
  const shift = [0, 12];
  const p = run([...hold(30), ...hold(60, { shift }),
    ...lane1(drive(330, GONE - 12, 30)).map(s => ({ ...s, shift })), ...hold(30, { shift })]);
  assert.deepEqual([count(p, 1), count(p, 2)], [1, 0]);
});

test('omgivningen påverkar inte', () => {
  const scenes = [bothStart(3), bothStart(40), stopOnLine(0.8), reverse, bump([0, 20], false), bump([10, -20], true)];
  for (const s of scenes) assert.deepEqual(run(s, { extra: { noiseOutside: true } }), run(s));
});

test('körriktning ner', () => {
  const boxes = { ...BOXES, y0: 1 - BOXES.y1, y1: 1 - BOXES.y0, dir: 'down' };
  for (const s of [bothStart(5), bothStart(40), reverse]) {
    assert.deepEqual(run(s, { boxes, map: flipFrame }), run(s));
  }
});

test('passager kommer i tidsordning mellan banorna', () => {
  // Bana 2 når linjen först men är långsam och lämnar den sist.
  const slow = drive(158, GONE, 12), fast = drive(330, GONE, 60);
  const n = Math.max(slow.length, fast.length);
  const scenes = [...hold(30)];
  for (let i = 0; i < n; i++) scenes.push({ cars: [fast[i] ?? null, slow[i] ?? null] });
  const p = run([...scenes, ...hold(30)]);
  assert.deepEqual(p.map(x => x.lane), [2, 1]);
  assert.ok(p[0].t < p[1].t);
});

test('långsam bil fördröjer inte andra banan mer än 500 ms', () => {
  const slow = drive(158, GONE, 1), fast = drive(330, GONE, 30);
  const scenes = [...hold(30)];
  slow.forEach((y, i) => scenes.push({ cars: [i >= 30 ? fast[i - 30] ?? null : null, y] }));
  const p = run([...scenes, ...hold(30)]);
  assert.deepEqual([count(p, 1), count(p, 2)], [1, 1]);
  const quick = p.find(x => x.lane === 1);
  const passing = Math.ceil((CAR_LENGTH + 31) / 30) * frameMs;
  assert.ok(quick.at - quick.t <= passing + 500 + 2 * frameMs, `${quick.at - quick.t} ms`);
});

test('stillFor växer när inget rör sig och nollas av en bil', () => {
  const d = createDetector(BOXES);
  for (let i = 0; i <= 60; i++) d.push(drawFrame(), i * 20);
  assert.equal(d.stillFor(1200), 1200);
  d.push(drawFrame({ cars: [140, null] }), 1220);
  assert.equal(d.stillFor(1220), 0);
});

test('reset gör nästa ruta till ny utgångsbild', () => {
  const d = createDetector(BOXES);
  d.push(drawFrame(), 0);
  d.reset();
  const out = [];
  for (let i = 1; i < 60; i++) out.push(...d.push(drawFrame({ cars: [130, 130] }), i * 20));
  assert.deepEqual(out, []);
});

for (const paint of [[40, 40, 42], [25, 25, 28], [15, 15, 18], [5, 5, 5], [20, 30, 80]]) {
  test(`enfärgad mörk bil räknas, rgb ${paint}`, () => {
    for (const v of [3, 8, 20, 40]) {
      const lap = drive(330, GONE, v).map(y => ({ cars: [y, y], paint }));
      const p = run([...hold(30), ...lap, ...hold(90), ...lap, ...hold(30)]);
      assert.deepEqual([count(p, 1), count(p, 2)], [2, 2], `${v} px per ruta`);
    }
  });
  test(`enfärgad mörk bil åt fel håll räknas inte, rgb ${paint}`, () => {
    const back = drive(GONE, 330, 8).map(y => ({ cars: [y, null], paint }));
    assert.equal(run([...hold(30), ...back, ...hold(60)]).length, 0);
  });
}

test('bil som puttas på linjen och sedan kör räknas en gång', () => {
  const p = run([...hold(30), ...lane1(drive(330, 130, 8)), ...hold(90, { cars: [130, null] }),
    ...lane1(drive(130, 100, 2)), ...hold(90, { cars: [100, null] }), ...lane1(drive(100, GONE, 8)), ...hold(60)]);
  assert.equal(p.length, 1);
});

test('stillFor är noll innan någon bild kommit', () => assert.equal(createDetector(BOXES).stillFor(99999), 0));
