// Ritade bildrutor som liknar banan rakt uppifrån. Används i stället för riktig film.
export const W = 180, H = 320, FPS = 60;
export const BOXES = {
  y0: 0.385, y1: 0.48,
  lanes: [{ x0: 0.074, x1: 0.415 }, { x0: 0.556, x1: 0.896 }],
  dir: 'up',
};
export const CAR_LENGTH = 153, CAR_WIDTH = 74;
export const START = [157, 153]; // bilarnas nos när de står bakom linjen
const CAR_X = [12, 94];
const STRIP = [Math.floor((0.385 - 0.04) * H), Math.floor((0.575 + 0.04) * H)];

function grain(x, y) { return ((x * 73 + y * 151 + x * y * 7) % 7) - 3; }

function trackColor(x, y) {
  const rail = [36, 43, 119, 126].some(r => x >= r && x < r + 3);
  if (rail) return [150, 140, 110];
  if ([39, 122].some(g => x >= g && x < g + 4)) return [12, 12, 12];
  if (x < 10 || x >= 172) return [120, 85, 50];
  if (y >= 123 && y < 142) return [165, 160, 150];
  return [32, 33, 32];
}

function carColor(lane, x, y) {
  const window = (y > 45 && y < 70) || (y > 110 && y < 130);
  if (window && x > 12 && x < 62) return [15, 15, 18];
  if (lane === 0) return x > 28 && x < 48 && y > 75 && y < 105 ? [190, 40, 40] : [212, 208, 200];
  return x > 22 && x < 52 ? [205, 200, 195] : [25, 35, 115];
}

let noise = 1;
function random() { noise = (noise * 1103515245 + 12345) & 0x7fffffff; return noise & 255; }

const backgrounds = new Map(); // tom bana per förskjutning, så att många rutor går fort att rita
function background([dx, dy]) {
  const key = `${dx},${dy}`;
  if (!backgrounds.has(key)) {
    const data = new Uint8ClampedArray(W * H * 4).fill(255);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) put(data, x, y, trackColor(x - dx, y - dy));
    backgrounds.set(key, data);
  }
  return backgrounds.get(key);
}
function put(data, x, y, c) {
  const i = (y * W + x) * 4, n = grain(x, y);
  data[i] = c[0] + n; data[i + 1] = c[1] + n; data[i + 2] = c[2] + n;
}

/** cars: nosens y per bana, eller null. shift: hur hela bilden flyttats [dx, dy]. */
export function drawFrame({ cars = [null, null], shift = [0, 0], noiseOutside = false, paint = null } = {}) {
  const data = background(shift).slice();
  cars.forEach((nose, lane) => {
    if (nose === null) return;
    for (let cy = 0; cy < CAR_LENGTH; cy++) {
      const y = cy + Math.round(nose) + shift[1];
      if (y < 0 || y >= H) continue;
      for (let cx = 0; cx < CAR_WIDTH; cx++) {
        const x = cx + CAR_X[lane] + shift[0];
        if (x >= 0 && x < W) put(data, x, y, paint ?? carColor(lane, cx, cy));
      }
    }
  });
  if (noiseOutside) {
    for (let y = 0; y < H; y++) {
      if (y >= STRIP[0] && y < STRIP[1]) continue;
      for (let i = y * W * 4; i < (y + 1) * W * 4; i++) data[i] = random();
    }
  }
  return { data, width: W, height: H };
}

export function flipFrame(frame) {
  const row = frame.width * 4, data = new Uint8ClampedArray(frame.data.length);
  for (let y = 0; y < frame.height; y++) {
    data.set(frame.data.subarray(y * row, (y + 1) * row), (frame.height - 1 - y) * row);
  }
  return { ...frame, data };
}

/** Upprepa samma ruta n gånger. */
export const hold = (n, scene = {}) => Array.from({ length: n }, () => scene);

/** Nosen från `from` till `to` med v pixlar per ruta. */
export function drive(from, to, v) {
  const out = [];
  const dir = Math.sign(to - from);
  for (let y = from; dir * (to - y) > 0; y += dir * v) out.push(y);
  return out;
}
