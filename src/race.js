// Racereglerna. Vet inget om kamera, skärm eller ljud. Alla tider i ms på samma klocka.

const STILL_BEFORE_COUNT = 1000;
const NOT_STILL_AFTER = 10000;
const STEP = 1000;                // mellan 3, 2, 1 och KÖR
const FALSE_START_WINDOW = 300;   // så länge väntar vi på att även den andra tjuvstartar
const END_AFTER_WIN = 20000;

/** @typedef {'idle'|'ready'|'countdown'|'running'|'finished'|'falseStart'|'cancelled'} Phase */
/** @typedef {{started:boolean, left:number, fastest:number|null, total:number|null}} LaneState */

export function createRace({ laps }) {
  let phase, startedAt, warned, countAt, count, goAt, early, earlyAt, winners, wonAt, home, lanes;

  function clear() {
    phase = 'idle';
    startedAt = countAt = goAt = earlyAt = wonAt = null;
    warned = false;
    count = null;
    early = new Set();
    winners = [];
    home = [];               // [{lane, t}] i mål
    lanes = { 1: newLane(), 2: newLane() };
  }
  const newLane = () => ({ started: false, left: laps, fastest: null, total: null, last: null });
  clear();

  const other = lane => lanes[lane === 1 ? 2 : 1];
  const allHome = () => [lanes[1], lanes[2]].every(l => !l.started || l.left === 0);

  /** openSince: när den äldsta påbörjade men oavgjorda passagen började, eller null. */
  function tick(now, stillFor, openSince = null) {
    if (early.size && (phase === 'countdown' || phase === 'running')) {
      if (now - earlyAt < FALSE_START_WINDOW) return [];
      phase = 'falseStart';
      count = null;
      return [{ type: 'falseStart', lanes: [...early].sort() }];
    }
    if (phase === 'ready') {
      if (Math.min(stillFor, now - startedAt) >= STILL_BEFORE_COUNT) {
        phase = 'countdown';
        countAt = now;
        count = 3;
        return [{ type: 'count', n: 3 }];
      }
      if (!warned && now - startedAt >= NOT_STILL_AFTER) {
        warned = true;
        return [{ type: 'notStill' }];
      }
    }
    if (phase === 'countdown') {
      const step = Math.floor((now - countAt) / STEP);
      if (step >= 3) {
        phase = 'running';
        count = null;
        goAt = now;
        return [{ type: 'go' }];
      }
      if (3 - step < count) {
        count = 3 - step;
        return [{ type: 'count', n: count }];
      }
    }
    if (phase === 'running') {
      const events = settle(openSince);
      if (events.length) return events;
    }
    if (phase === 'running' && winners.length && now - wonAt >= END_AFTER_WIN) {
      phase = 'finished';
      return [{ type: 'over' }];
    }
    return [];
  }

  function passages(list, now, openSince = null) {
    if (phase !== 'countdown' && phase !== 'running') return [];
    const events = [];
    const sorted = [...list].sort((a, b) => a.t - b.t);
    while (sorted.length) {
      // Allt som hände i samma bildruta avgörs tillsammans, annars finns inget oavgjort.
      const t = sorted[0].t;
      const group = [];
      while (sorted.length && sorted[0].t === t) group.push(sorted.shift().lane);
      events.push(...together(group, t, now));
    }
    if (phase === 'running') events.push(...settle(openSince));
    return events;
  }

  function together(group, t, now) {
    if (t < countAt) return [];
    if (goAt === null || t < goAt) {
      for (const lane of group) {
        if (lanes[lane].started) continue;
        early.add(lane);
        earlyAt ??= now;
      }
      return [];
    }
    if (early.size || phase !== 'running') return [];

    const events = [];
    for (const lane of group) {
      const l = lanes[lane];
      if (!l.started) {
        l.started = true;
        l.last = t;
        events.push({ type: 'started', lane });
        continue;
      }
      if (l.left === 0) continue;
      const lapTime = t - l.last;
      l.last = t;
      l.left--;
      l.fastest = Math.min(l.fastest ?? Infinity, lapTime);
      events.push({ type: 'lap', lane, left: l.left, lapTime, leader: l.left < other(lane).left, decided: winners.length > 0 });
      if (l.left === 0) {
        l.total = t - goAt;
        home.push({ lane, t });
        events.push({ type: 'finish', lane });
      }
    }
    return events;
  }

  /** Målfoto: utse vinnaren, men inte medan den andra kan ha varit först över linjen. */
  function settle(openSince) {
    const events = [];
    if (home.length && !winners.length) {
      const first = Math.min(...home.map(h => h.t));
      const rival = home.length === 1 ? other(home[0].lane) : null;
      if (rival?.started && rival.left === 1 && openSince !== null && openSince <= first) return events;
      winners = home.filter(h => h.t === first).map(h => h.lane).sort();
      wonAt = first;
      events.push({ type: 'win', lanes: [...winners] });
    }
    if (winners.length && allHome()) {
      phase = 'finished';
      events.push({ type: 'over' });
    }
    return events;
  }

  return {
    start(now) { clear(); phase = 'ready'; startedAt = now; },
    cancel() { phase = 'cancelled'; count = null; },
    tick,
    passages,
    /** @returns {{phase:Phase, count:number|null, notStill:boolean, goAt:number|null, winners:number[], lanes:Record<1|2, LaneState>}} */
    snapshot() {
      const lane = ({ started, left, fastest, total }) => ({ started, left, fastest, total });
      return { phase, count, goAt, notStill: phase === 'ready' && warned, winners: [...winners], lanes: { 1: lane(lanes[1]), 2: lane(lanes[2]) } };
    },
  };
}
