// Kör ett helt race med ritade bilder genom detektor och domare.
import { createDetector } from '../src/detector.js';
import { createReferee } from '../src/referee.js';
import { BOXES, CAR_LENGTH, FPS, drawFrame, drive } from './scene.js';

export const GONE = -CAR_LENGTH - 1;
const ms = 1000 / FPS;

export function play({ laps, before = {}, after, light = 0 }) {
  const referee = createReferee({ detector: createDetector(BOXES), laps }), events = [];
  let i = 0;
  const step = scene => {
    const frame = drawFrame(scene);
    if (scene.light) frame.data.forEach((v, k) => { if (k % 4 < 3) frame.data[k] = v + scene.light; });
    const got = referee.frame(frame, i * ms, i * ms + 20);
    events.push(...got);
    i++;
    return got;
  };
  referee.start(0);
  while (!events.some(e => e.type === 'go') && i < 600) step(before);
  for (const scene of after) step(scene);
  return { events, snap: referee.snapshot(), count: type => events.filter(e => e.type === type).length };
}
/** Banor var för sig: listor av nosens y, null när bilen är borta. */
export const both = (a, b) => Array.from({ length: Math.max(a.length, b.length) }, (_, i) => ({ cars: [a[i] ?? null, b[i] ?? null] }));
export const away = n => Array(n).fill(null);
export const lap = v => [...away(90), ...drive(330, GONE, v)];

