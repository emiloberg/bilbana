import { createRace } from './race.js';

const CAMERA_LOST = 1000; // ms utan bild

/** Domaren: kopplar ihop detektorn med racereglerna. Alla tider i ms på samma klocka. */
export function createReferee({ detector, laps }) {
  const race = createRace({ laps });
  let frameTime = 0, frameAt = 0, over = false;

  /** Körs även mellan bilderna, så att nedräkningen inte väntar på kameran. */
  function tick(now) {
    if (over) return [];
    if (now - frameAt >= CAMERA_LOST) {
      over = true;
      race.cancel();
      return [{ type: 'cameraLost' }];
    }
    const events = race.tick(now, detector.stillFor(frameTime), detector.openSince());
    // Nu är bilden stilla och bilarna på plats: utgå från precis det här.
    if (events.some(e => e.type === 'count' && e.n === 3)) detector.reset();
    return events;
  }

  return {
    start(now) {
      detector.reset();
      race.start(now);
      frameAt = now;
    },
    /** @param t när bilden togs @param now när den behandlas */
    frame(frame, t, now) {
      frameTime = t;
      frameAt = now;
      if (over) return [];
      const events = race.passages(detector.push(frame, t), now, detector.openSince());
      return [...events, ...tick(now)];
    },
    tick,
    cancel() { over = true; race.cancel(); },
    snapshot: race.snapshot,
  };
}
