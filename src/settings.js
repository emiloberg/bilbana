import { MARGIN_Y } from './detector.js';

const KEY = 'bilbana.v1';
const MIN_W = 0.15, MAX_W = 0.45, MIN_H = 0.05, MAX_H = 0.16, MIN_GAP = 0.06;

/** Rutornas läge från början: mitt i bilden, som i testfilmen. @type {import('./detector.js').Boxes} */
export const BOXES = {
  y0: 0.385, y1: 0.48,
  lanes: [{ x0: 0.074, x1: 0.415 }, { x0: 0.556, x1: 0.896 }],
  dir: 'up',
};
export const DEFAULTS = { laps: 10, boxes: BOXES, calibrated: false };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round = v => Math.round(v * 1e4) / 1e4;
export const clampLaps = n => clamp(Math.round(n), 1, 99);

/** Håller linjerutan, ytan före den och marginalen i bild, och banorna isär. */
export function clampBoxes({ y0, y1, lanes: [a, b], dir }) {
  const h = round(clamp(y1 - y0, MIN_H, MAX_H));
  const top = dir === 'up'
    ? clamp(round(y0), MARGIN_Y, 1 - MARGIN_Y - 2 * h)
    : clamp(round(y0), MARGIN_Y + h, 1 - MARGIN_Y - h);
  const wa = round(clamp(a.x1 - a.x0, MIN_W, MAX_W)), wb = round(clamp(b.x1 - b.x0, MIN_W, MAX_W));
  const ax = clamp(round(a.x0), 0, 1 - wa - wb - MIN_GAP);
  const bx = clamp(round(b.x0), ax + wa + MIN_GAP, 1 - wb);
  return {
    y0: round(top), y1: round(top + h),
    lanes: [{ x0: round(ax), x1: round(ax + wa) }, { x0: round(bx), x1: round(bx + wb) }],
    dir,
  };
}

function validBoxes(b) {
  return Boolean(b) && (b.dir === 'up' || b.dir === 'down') && Array.isArray(b.lanes) && b.lanes.length === 2
    && [b.y0, b.y1, ...b.lanes.flatMap(l => [l?.x0, l?.x1])].every(Number.isFinite);
}

/** getStorage är en funktion, för redan att läsa window.localStorage kan kasta fel. */
export function loadSettings(getStorage) {
  let saved = null;
  try { saved = JSON.parse(getStorage().getItem(KEY)); } catch { /* trasigt eller blockerat: börja om */ }
  const ok = validBoxes(saved?.boxes);
  return {
    laps: Number.isFinite(saved?.laps) ? clampLaps(saved.laps) : DEFAULTS.laps,
    boxes: ok ? clampBoxes(saved.boxes) : BOXES,
    calibrated: ok && saved.calibrated === true,
  };
}

export function saveSettings(getStorage, settings) {
  try { getStorage().setItem(KEY, JSON.stringify(settings)); } catch { /* går inte att spara: appen fungerar ändå */ }
}
