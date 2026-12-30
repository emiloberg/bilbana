// Detektor och raceregler tillsammans, precis som appen använder dem.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDetector } from '../src/detector.js';
import { createReferee } from '../src/referee.js';
import { BOXES, FPS, START, drawFrame, drive, hold } from './scene.js';
import { GONE, away, both, lap, play } from './play.js';

const ms = 1000 / FPS;

test('bil som stannar på linjen medan ljuset ändras: inga varv tappas', () => {
  for (const light of [-15, 20, 35, 41]) {
    const lit = scenes => scenes.map(s => ({ ...s, light }));
    const after = [...both(drive(START[0], GONE, 15), []), ...both(lap(15), []),
      ...both([...away(90), ...drive(330, 120, 15)], []), ...hold(60, { cars: [120, null] }), ...lit(hold(60, { cars: [120, null] })),
      ...lit(both(drive(120, GONE, 15), [])), ...lit(both(lap(15), [])), ...lit(both(lap(15), [])), ...lit(hold(40))];
    const { snap } = play({ laps: 9, before: { cars: [START[0], null] }, after });
    assert.equal(snap.lanes[1].left, 5, `ljus ${light}`);
  }
});

test('båda når linjen i samma bildruta: oavgjort fast de lämnar den olika fort', () => {
  for (const [a, b] of [[30, 25], [30, 12], [12, 30], [40, 20], [20, 12]]) {
    // första rutan där nosen är 20 px in på linjen är samma för båda
    const finish = v => { const y = []; for (let k = -20; 134 - v * k > GONE; k++) y.push(134 - v * k); return y; };
    const after = [...both(drive(START[0], GONE, 15), drive(START[1], GONE, 15)), ...hold(90), ...both(finish(a), finish(b)), ...hold(60)];
    const { snap } = play({ laps: 1, before: { cars: START }, after });
    assert.equal(snap.lanes[1].total, snap.lanes[2].total, `testet ska ge samma tid, ${a}/${b}`);
    assert.deepEqual(snap.winners, [1, 2], `${a}/${b}`);
  }
});

test('långsam bil som är först över linjen vinner', () => {
  for (const v of [2, 4, 6]) {
    const slow = drive(158, GONE, v), fast = [...away(25), ...drive(330, GONE, 20)];
    const after = [...both(drive(START[0], GONE, 15), drive(START[1], GONE, 15)), ...hold(90), ...both(fast, slow), ...hold(60)];
    const { snap } = play({ laps: 1, before: { cars: START }, after });
    assert.ok(snap.lanes[2].total < snap.lanes[1].total);
    assert.deepEqual(snap.winners, [2], `${v} px per ruta`);
  }
});

test('bil över linjen strax före KÖR är tjuvstart', () => {
  const referee = createReferee({ detector: createDetector(BOXES), laps: 3 }), events = [];
  referee.start(0);
  // KÖR kommer 4 s efter start; bilen når linjen strax innan och lämnar den efteråt.
  for (let i = 0; i < 330; i++) {
    const y = i < 234 ? START[0] : START[0] - 5 * (i - 234);
    events.push(...referee.frame(drawFrame({ cars: [y, START[1]] }), i * ms, i * ms + 5));
  }
  assert.deepEqual(events.filter(e => e.type === 'falseStart'), [{ type: 'falseStart', lanes: [1] }]);
});

test('racet avbryts om kameran slutar ge bilder', () => {
  for (const frames of [0, 30, 120, 300]) {
    const referee = createReferee({ detector: createDetector(BOXES), laps: 3 });
    referee.start(0);
    let now = 0;
    for (let i = 0; i < frames; i++) { now = i * ms; referee.frame(drawFrame({ cars: START }), now, now); }
    assert.deepEqual(referee.tick(now + 900).filter(e => e.type === 'cameraLost' || (frames === 0 && e.type === 'count')), []);
    assert.deepEqual(referee.tick(now + 1100), [{ type: 'cameraLost' }], `${frames} bilder`);
    assert.equal(referee.snapshot().phase, 'cancelled');
    assert.deepEqual(referee.tick(now + 2000), []);
  }
});
