// Hittar bilar som kör över mållinjen. In: små bildrutor. Ut: passager.
// Läser bara remsan runt linjen och de två banorna, aldrig resten av bilden.

/** @typedef {{data: Uint8ClampedArray, width: number, height: number}} Frame RGBA, ny array för varje ruta */
/** @typedef {{x0:number, x1:number}} LaneBox */
/** @typedef {{y0:number, y1:number, lanes:[LaneBox, LaneBox], dir:'up'|'down'}} Boxes andelar 0–1 av bilden */
/** @typedef {{lane: 1|2, t: number}} Passage */

export const FRAME_W = 180, FRAME_H = 320;
export const MARGIN_X = 0.03, MARGIN_Y = 0.04;

const PX = 40;            // så mycket måste en pixel ändras för att räknas som ändrad
const TH = 0.35;          // andel ändrade pixlar på linjen som startar en händelse
const PRE_TH = 0.10;      // andel ändrade pixlar strax före linjen
const PRE_WINDOW = 300;   // ms
const STILL = 300;        // ms utan rörelse för att bilden ska räknas som stilla
const STILL_PX = 25, STILL_SHARE = 0.05;
const MIN_GAP = 1000;     // ms mellan två passager i samma bana
const RETURN = 1500;      // ms: så länge får en passage ta när vi inte vet hur tom linje ser ut
const QUIET = 700;        // ms: och så länge ska linjen ha varit lugn innan
const EMPTY = 200;        // ms
const SHADE = 0.8;        // så lik är linjen sig själv i skugga
const LEAN = 0.05;        // andel av rutans höjd
const MATCH = 0.20;       // så lite får skilja när en knuff förklarar ändringen
const HOLD = 500;         // ms som en passage får vänta på den andra banan
const MAX_SHIFT_X = 16, MAX_SHIFT_Y = 32;

/** @param {Boxes} boxes */
export function createDetector(boxes) {
  const flip = boxes.dir === 'down';
  const geometry = toPixels(flip ? { ...boxes, y0: 1 - boxes.y1, y1: 1 - boxes.y0 } : boxes);
  let lanes, waiting;

  function reset() {
    lanes = geometry.lanes.map((rects, i) => createLane(i + 1, rects, geometry));
    waiting = [];
  }
  reset();

  return {
    reset,
    /** Tiden för den äldsta passage som har börjat men inte rapporterats än, annars null */
    openSince() {
      const open = [...lanes.map(l => l.openSince()), ...waiting.map(p => p.t)].filter(t => t !== null);
      return open.length ? Math.min(...open) : null;
    },
    /** ms sedan något senast rörde sig vid linjen, 0 innan första bilden */
    stillFor: t => Math.min(...lanes.map(l => l.stillFor(t))),
    /** @param {Frame} frame @param {number} t ms @returns {Passage[]} */
    push(frame, t) {
      const f = flip ? flipRows(frame) : frame;
      for (const lane of lanes) {
        const at = lane.step(f, t);
        if (at !== null) waiting.push({ lane: lane.id, t: at, since: t });
      }
      waiting.sort((a, b) => a.t - b.t);
      const out = [];
      while (waiting.length) {
        const p = waiting[0];
        const other = lanes[p.lane === 1 ? 1 : 0].openSince();
        if (other !== null && other <= p.t && t - p.since < HOLD) break;
        waiting.shift();
        out.push({ lane: p.lane, t: p.t });
      }
      return out;
    },
  };
}

function createLane(id, { line, pre }, geometry) {
  let base = null;                 // bild av tom linje
  let preBase, lineAnchor, preAnchor, lineSince = 0, preSince = 0, seen = false;
  let preAt = -Infinity, last = -Infinity, disturbedAt = -Infinity;
  // parked: något står på linjen, eller så blev base fel för att bilen stod där vid starten.
  // view är då den senaste stilla bilden.
  let parked = false, view = null, emptySince = null;
  let event = null;                // en påbörjad passage

  function carLeft(f, t) {
    parked = false;
    view = event = emptySince = null;
    last = t;
    preBase = preAnchor = f;
    preSince = t;
    preAt = -Infinity;
  }

  return {
    id,
    stillFor: t => (seen ? t - Math.max(lineSince, preSince) : 0),
    openSince: () => (event && !event.bump ? event.t0 : null),
    step(f, t) {
      if (!base) {
        base = preBase = lineAnchor = preAnchor = f;
        lineSince = preSince = t;
        seen = true;
        return null;
      }
      if (changed(f, lineAnchor, line, STILL_PX) >= STILL_SHARE) {
        if (t - lineSince >= QUIET) disturbedAt = t; // något rör sig efter en lugn stund
        lineAnchor = f;
        lineSince = t;
      }
      if (changed(f, preAnchor, pre, STILL_PX) >= STILL_SHARE) { preAnchor = f; preSince = t; }
      const preNow = changed(f, preBase, pre, PX) >= PRE_TH;
      if (preNow) preAt = t;
      const still = t - lineSince >= STILL;

      if (parked) {
        // En bil som kör förbi kan likna base i en enstaka bild, så likheten måste hålla i sig.
        emptySince = changed(f, base, line, PX) < TH / 2 ? emptySince ?? t : null;
        if (emptySince !== null && t - emptySince >= EMPTY) { carLeft(f, t); return null; }
        if (still && cameraMoved(base, f, line, geometry)) { carLeft(f, t); base = f; return null; }
      }

      const empty = parked ? view : base;
      const v = changed(f, empty, line, PX);
      let passage = null;
      if (!event && v >= TH) {
        event = {
          t0: t, bump: false, preBefore: t - preAt <= PRE_WINDOW, preAfter: false, startRow: 0,
          touched: new Uint8Array((line.x1 - line.x0) * (line.y1 - line.y0)),
          fromQuiet: t - disturbedAt <= PRE_WINDOW, peak: f, peakV: v, entered: entersFromPre(f, empty, line),
        };
        event.startRow = touch(event.touched, f, empty, line);
      } else if (event) {
        touch(event.touched, f, empty, line);
        if (preNow) event.preAfter = true;
        if (v > event.peakV) { event.peak = f; event.peakV = v; }
      }

      if (event) {
        if (!event.bump && v >= TH && cameraMoved(empty, f, line, geometry)) event.bump = true;
        const gone = v < TH / 2;
        if (gone || still) {
          const car = !event.bump && rightWay(event, empty, line);
          const counts = car && event.t0 - last >= MIN_GAP;
          if (!parked) {
            if (counts) passage = last = event.t0;
            if (!gone && car) { parked = true; view = f; }
            else if (!gone) base = f;
          } else if (!gone) {
            view = f; // bilen har flyttats eller lämnat linjen
          } else if (counts && event.fromQuiet && t - event.t0 <= RETURN) {
            // Något körde förbi och bilden blev som innan: view var alltså den tomma linjen.
            passage = last = event.t0;
            base = view;
            parked = false;
            view = null;
          }
          event = null;
        }
      } else if (still) {
        if (parked) view = f; else base = f;
      }
      if (t - preSince >= STILL) preBase = f;
      return passage;
    },
  };
}

/** Märker ut pixlar som ändrats under händelsen. Ger medelraden för dem som är ändrade nu. */
function touch(touched, f, empty, r) {
  const A = f.data, B = empty.data;
  let rows = 0, n = 0, k = 0;
  for (let y = r.y0; y < r.y1; y++) {
    let i = (y * f.width + r.x0) * 4;
    for (let x = r.x0; x < r.x1; x++, i += 4, k++) {
      if (Math.abs(A[i] - B[i]) > PX || Math.abs(A[i + 1] - B[i + 1]) > PX || Math.abs(A[i + 2] - B[i + 2]) > PX) {
        touched[k] = 1;
        rows += y - r.y0;
        n++;
      }
    }
  }
  return n ? rows / n : 0;
}

/**
 * Kom bilen från rätt håll? Säkrast är att ytan före linjen ändrades först, eller att den ljusa
 * bilen täckte den närmaste halvan av rutan först. En mörk bil syns bara mot själva linjen. Då
 * avgör vilken kant av den som täcktes först, om det inte bara var en skugga.
 */
function rightWay(event, empty, r) {
  if (event.preBefore || event.entered) return true;
  if (sameButDarker(event.peak, empty, r)) return false;
  const w = r.x1 - r.x0;
  let rows = 0, n = 0;
  event.touched.forEach((hit, k) => { if (hit) { rows += Math.floor(k / w); n++; } });
  const lean = (event.startRow - rows / n) / (r.y1 - r.y0);
  return lean > LEAN || (lean > -LEAN && !event.preAfter);
}

function entersFromPre(f, empty, r) {
  const mid = (r.y0 + r.y1) >> 1;
  return changed(f, empty, { ...r, y0: mid }, PX) > 2 * changed(f, empty, { ...r, y1: mid }, PX);
}

/** I en skugga syns linjen fortfarande, bara mörkare. En bil täcker den. */
function sameButDarker(f, empty, r) {
  const a = grayBand(f, r).px, b = grayBand(empty, r).px, n = a.length;
  let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
  for (let i = 0; i < n; i++) { sa += a[i]; sb += b[i]; saa += a[i] * a[i]; sbb += b[i] * b[i]; sab += a[i] * b[i]; }
  const va = saa - sa * sa / n, vb = sbb - sb * sb / n;
  return va > 0 && vb > 0 && (sab - sa * sb / n) / Math.sqrt(va * vb) > SHADE;
}

/** Andel pixlar i rutan där någon färgkanal skiljer mer än `limit`. */
function changed(a, b, r, limit, dx = 0, dy = 0) {
  if (a === b && !dx && !dy) return 0;
  const A = a.data, B = b.data, w = a.width;
  let n = 0;
  for (let y = r.y0; y < r.y1; y++) {
    let i = (y * w + r.x0) * 4, j = ((y - dy) * w + r.x0 - dx) * 4;
    for (let x = r.x0; x < r.x1; x++, i += 4, j += 4) {
      if (Math.abs(A[i] - B[j]) > limit || Math.abs(A[i + 1] - B[j + 1]) > limit
        || Math.abs(A[i + 2] - B[j + 2]) > limit) n++;
    }
  }
  return n / ((r.x1 - r.x0) * (r.y1 - r.y0));
}

/**
 * Har telefonen knuffats? Då är linjen kvar men förskjuten, och ytan mellan banorna
 * har flyttats lika mycket. En bil flyttar aldrig ytan mellan banorna.
 */
function cameraMoved(base, f, line, { band, middle }) {
  const a = grayBand(base, band), b = grayBand(f, band);
  const { dx, dy } = findShift(a, b);
  if (!dx && !dy) return false;
  if (shiftCost(a, b, dx, dy, middle) >= shiftCost(a, b, 0, 0, middle)) return false;
  const r = {
    x0: Math.max(line.x0, band.x0 + dx), x1: Math.min(line.x1, band.x1 + dx),
    y0: Math.max(line.y0, band.y0 + dy), y1: Math.min(line.y1, band.y1 + dy),
  };
  if (r.x1 - r.x0 < 8 || r.y1 - r.y0 < 5) return false;
  return changed(f, base, r, PX, dx, dy) < MATCH;
}

function findShift(a, b) {
  const a2 = halve(a), b2 = halve(b);
  const search = (p, q, xs, ys) => {
    let best = { cost: Infinity, dx: 0, dy: 0 };
    for (let dx = xs[0]; dx <= xs[1]; dx++) {
      for (let dy = ys[0]; dy <= ys[1]; dy++) {
        const cost = shiftCost(p, q, dx, dy);
        if (cost < best.cost) best = { cost, dx, dy };
      }
    }
    return best;
  };
  const rx = MAX_SHIFT_X / 2, ry = MAX_SHIFT_Y / 2;
  const c = search(a2, b2, [-rx, rx], [-ry, ry]);
  return search(a, b, [2 * c.dx - 1, 2 * c.dx + 1], [2 * c.dy - 1, 2 * c.dy + 1]);
}

/** Medelskillnad när a skjuts (dx, dy), i hela bandet eller bara kolumnerna `cols`. */
function shiftCost(a, b, dx, dy, cols = null) {
  const { w, h } = a;
  const x0 = Math.max(cols ? cols.x0 : 0, dx, 0), x1 = Math.min(cols ? cols.x1 : w, w + dx, w);
  const y0 = Math.max(0, dy), y1 = Math.min(h, h + dy);
  if (x1 <= x0 || y1 <= y0) return Infinity;
  let sum = 0;
  for (let y = y0; y < y1; y++) {
    const p = y * w, q = (y - dy) * w - dx;
    for (let x = x0; x < x1; x++) {
      const d = Math.abs(b.px[p + x] - a.px[q + x]);
      sum += d > 40 ? 40 : d;
    }
  }
  return sum / ((x1 - x0) * (y1 - y0));
}

function grayBand(f, r) {
  const w = r.x1 - r.x0, h = r.y1 - r.y0, px = new Uint8Array(w * h);
  for (let y = 0, k = 0; y < h; y++) {
    let i = ((y + r.y0) * f.width + r.x0) * 4;
    for (let x = 0; x < w; x++, i += 4) px[k++] = (f.data[i] + f.data[i + 1] + f.data[i + 2]) / 3;
  }
  return { w, h, px };
}

function halve(a) {
  const w = a.w >> 1, h = a.h >> 1, px = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = 2 * y * a.w + 2 * x;
      px[y * w + x] = (a.px[i] + a.px[i + 1] + a.px[i + a.w] + a.px[i + a.w + 1]) / 4;
    }
  }
  return { w, h, px };
}

/** Rutorna i pixlar för körriktning uppåt: förrutan ligger direkt under linjerutan. */
function toPixels({ y0, y1, lanes: [a, b] }) {
  const X = v => Math.round(v * FRAME_W), Y = v => Math.round(v * FRAME_H);
  const clampX = v => Math.max(0, Math.min(FRAME_W, v)), clampY = v => Math.max(0, Math.min(FRAME_H, v));
  const h = y1 - y0, gap = b.x0 - a.x1;
  const band = {
    x0: clampX(X(a.x0 - MARGIN_X)), x1: clampX(X(b.x1 + MARGIN_X)),
    y0: clampY(Y(y0 - MARGIN_Y)), y1: clampY(Y(y1 + h + MARGIN_Y)),
  };
  return {
    lanes: [a, b].map(l => ({
      line: { x0: X(l.x0), x1: X(l.x1), y0: Y(y0), y1: Y(y1) },
      pre: { x0: X(l.x0), x1: X(l.x1), y0: Y(y1), y1: clampY(Y(y1 + h)) },
    })),
    band,
    middle: { x0: X(a.x1 + gap / 3) - band.x0, x1: X(b.x0 - gap / 3) - band.x0 },
  };
}

/** @param {Frame} f */
function flipRows(f) {
  const row = f.width * 4, data = new Uint8ClampedArray(f.data.length);
  for (let y = 0; y < f.height; y++) data.set(f.data.subarray(y * row, (y + 1) * row), (f.height - 1 - y) * row);
  return { data, width: f.width, height: f.height };
}
