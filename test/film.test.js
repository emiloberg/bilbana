// Facit från den riktiga filmen. Filmen är privat, så testerna hoppas över där den saknas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createDetector } from '../src/detector.js';
import { BOXES } from './scene.js';

const W = 180, H = 320, FPS = 24;
const FACIT = { 1: [76, 165, 214], 2: [73, 165, 233] };
const film = new URL('../raw/film-180x320.rgb', import.meta.url);
const skip = existsSync(film) ? false : 'raw/film-180x320.rgb saknas, kör scripts/extract-film.py';

const frames = [];
let times = [];
if (!skip) {
  const rgb = readFileSync(film), size = W * H * 3;
  times = JSON.parse(readFileSync(new URL('../raw/film-times.json', import.meta.url))).map(s => s * 1000);
  for (let o = 0; o < rgb.length; o += size) {
    const data = new Uint8ClampedArray(W * H * 4).fill(255);
    for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) data[i * 4 + c] = rgb[o + i * 3 + c];
    frames.push({ data, width: W, height: H });
  }
}
const even = list => list.map((_, i) => i * 1000 / FPS);

/** Rutnummer för passagerna per bana. */
function run(list, ts, boxes = BOXES) {
  const d = createDetector(boxes), out = { 1: [], 2: [] };
  list.forEach((f, i) => { for (const p of d.push(f, ts[i])) out[p.lane].push(ts.indexOf(p.t)); });
  return out;
}
function moved(f, dx, dy, k = 1) {
  const data = new Uint8ClampedArray(f.data.length);
  const mx = Math.round(dx * k), my = Math.round(dy * k);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, j = (((y - my + H) % H) * W + (x - mx + W) % W) * 4;
      for (let c = 0; c < 4; c++) data[i + c] = f.data[j + c];
    }
  }
  return { data, width: W, height: H };
}
function blurredMove(f, dx, dy) {
  const steps = [0, 1, 2, 3, 4, 5, 6].map(q => moved(f, dx, dy, q / 6).data);
  return { data: f.data.map((_, i) => steps.reduce((s, d) => s + d[i], 0) / 7), width: W, height: H };
}
const near = (actual, message) => {
  for (const lane of [1, 2]) {
    assert.equal(actual[lane].length, FACIT[lane].length, `bana ${lane}: ${actual[lane]} ${message}`);
    actual[lane].forEach((f, i) => assert.ok(Math.abs(f - FACIT[lane][i]) <= 1, `bana ${lane}: ${actual[lane]} ${message}`));
  }
};

test('filmen ger exakt facit', { skip }, () => near(run(frames, times), ''));

test('45 rutplaceringar ger 3+3 passager', { skip }, () => {
  const wrong = [];
  for (const dx of [-0.03, 0, 0.03]) {
    for (const dy of [-0.03, -0.015, 0, 0.015, 0.03]) {
      for (const h of [0.07, 0.095, 0.12]) {
        const boxes = {
          dir: 'up', y0: BOXES.y0 + dy, y1: BOXES.y0 + dy + h,
          lanes: BOXES.lanes.map(l => ({ x0: l.x0 + dx, x1: l.x1 + dx })),
        };
        const p = run(frames, times, boxes);
        if (p[1].length !== 3 || p[2].length !== 3) wrong.push({ dx, dy, h, ...p });
      }
    }
  }
  assert.deepEqual(wrong, []);
});

test('117 knuffar av riktiga bilder ger 0', { skip }, () => {
  const still = i => frames[235 + i % 55], wrong = [];
  for (let dy = -30; dy <= 30; dy += 5) {
    for (const dx of [-10, 0, 10]) {
      for (const kind of ['kvar', 'suddig', 'tillbaka']) {
        const seq = Array.from({ length: 20 }, (_, i) => still(i)), blur = blurredMove(still(20), dx, dy);
        if (kind !== 'kvar') seq.push(blur);
        for (let i = 20; i < (kind === 'tillbaka' ? 23 : 40); i++) seq.push(moved(still(i), dx, dy));
        if (kind === 'tillbaka') { seq.push(blur); for (let i = 20; i < 40; i++) seq.push(still(i)); }
        const p = run(seq, even(seq));
        if (p[1].length || p[2].length) wrong.push({ dx, dy, kind, ...p });
      }
    }
  }
  assert.deepEqual(wrong, []);
});

test('bil som fryser på linjen ger inga extra varv', { skip }, () => {
  for (const at of [165, 166, 167]) {
    for (const n of [3, 12, 48, 120]) {
      const seq = [...frames.slice(142, at), ...Array(n).fill(frames[at]), ...frames.slice(at)];
      const p = run(seq, even(seq));
      assert.deepEqual([p[1].length, p[2].length], [2, 2], `ruta ${at}, ${n} rutor: ${JSON.stringify(p)}`);
    }
  }
});

test('brus utanför remsan ändrar inget', { skip }, () => {
  let seed = 7;
  const top = Math.floor((0.385 - 0.04) * H), bottom = Math.floor((0.575 + 0.04) * H);
  const noisy = frames.map(f => {
    const data = f.data.slice();
    for (let y = 0; y < H; y++) {
      if (y >= top && y < bottom) continue;
      for (let x = 0; x < W * 4; x++) data[y * W * 4 + x] = (seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 8;
    }
    return { data, width: W, height: H };
  });
  assert.deepEqual(run(noisy, times), run(frames, times));
});

test('nollställning med bilarna på plats före start, även om de når in i rutorna', { skip }, () => {
  for (const down of [0, 0.02, 0.045, 0.05, 0.06, 0.07, 0.08]) {
    const d = createDetector({ ...BOXES, y0: BOXES.y0 + down, y1: BOXES.y1 + down }), out = { 1: 0, 2: 0 };
    frames.forEach((f, i) => { if (i === 60) d.reset(); for (const p of d.push(f, times[i])) out[p.lane]++; });
    assert.deepEqual(out, { 1: 3, 2: 3 }, `rutorna ${down} längre ner`);
  }
});

test('ljusändringar och skuggor: högst 4 av 46 ger falska varv', { skip }, () => {
  const still = i => frames[235 + i % 55];
  const scale = (f, k) => ({ ...f, data: f.data.map((v, i) => (i % 4 === 3 ? 255 : v * k(i))) });
  const wrong = [];
  const check = (name, seq) => { const p = run(seq, even(seq)); if (p[1].length || p[2].length) wrong.push(name); };
  for (const k of [0.3, 0.5, 0.7, 1.3, 1.6, 2, 3]) {
    for (const ramp of [1, 4, 12, 24]) {
      const at = i => 1 + (k - 1) * Math.min(1, Math.max(0, (i - 20) / ramp));
      check(`ljus ${k}/${ramp}`, Array.from({ length: 45 + ramp }, (_, i) => scale(still(i), () => at(i))));
    }
  }
  for (const k of [0.3, 0.5, 0.7]) {
    for (const up of [true, false]) {
      for (const speed of [4, 10, 30]) {
        const shade = i => p => {
          const x = (p >> 2) % W, y = Math.floor((p >> 2) / W), edge = Math.max(0, (i - 20) * speed);
          return (up ? y >= H - edge : x < edge) ? k : 1;
        };
        check(`skugga ${k}/${up ? 'upp' : 'sida'}/${speed}`,
          Array.from({ length: 45 + Math.floor(320 / speed) }, (_, i) => scale(still(i), shade(i))));
      }
    }
  }
  assert.ok(wrong.length <= 4, wrong.join(', '));
});
