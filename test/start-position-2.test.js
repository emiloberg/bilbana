import test from 'node:test';
import assert from 'node:assert/strict';
import { drive } from './scene.js';
import { GONE, away, both, lap, play } from './play.js';

test('hela racet räknas när nosen står på 133–115 vid start', () => {
  const wrong = [];
  for (let nose = 133; nose >= 115; nose -= 3) {
    for (const v of [6, 15, 30]) {
      const car = [...drive(nose, GONE, v), ...Array(2).fill(lap(v)).flat(), ...away(40)];
      const { snap } = play({ laps: 2, before: { cars: [nose, null] }, after: both(car, []) });
      if (snap.phase !== 'finished' || snap.lanes[1].left !== 0) wrong.push([nose, v, snap.lanes[1].left]);
    }
  }
  assert.deepEqual(wrong, []);
});
