import { clampLaps } from './settings.js';

/** Tid i ms till "2,1 s" eller "1:23,2". */
export function formatTime(ms) {
  if (ms === null) return '–';
  const tenths = Math.round(ms / 100), decimal = `,${tenths % 10}`, s = Math.floor(tenths / 10);
  return s < 60 ? `${s}${decimal} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}${decimal}`;
}

export function winnerText(winners) {
  if (!winners.length) return '';
  return winners.length === 2 ? 'OAVGJORT!' : `BANA ${winners[0]} VANN!`;
}

const laneHtml = (lane, total) => `
  <div class="lane" data-lane="${lane}">
    <p class="name">Bana ${lane}</p>
    <p class="left"></p>
    ${total ? '<p class="label">Tid</p><p class="time total"></p>' : '<p class="label">varv kvar</p>'}
    <p class="label">Snabbaste varv</p><p class="time fastest"></p>
  </div>`;

/** Skärmarna från varvval till resultat. */
export function createRaceScreens({ newRace, race, falseStart, result }, { onLaps, onStart, onCancel, onAgain, onSettings }) {
  newRace.innerHTML = `
    <button class="gear" aria-label="Ställ in kameran">⚙︎</button>
    <p class="notice" role="status"></p>
    <h1>Hur många varv?</h1>
    <div class="stepper"><button data-step="-1" aria-label="Färre varv">−</button><output></output><button data-step="1" aria-label="Fler varv">+</button></div>
    <div class="presets"><button>5</button><button>10</button><button>20</button></div>
    <p class="hint">Ställ bilarna bakom linjen och tryck:</p>
    <button class="primary start">Starta</button>`;
  race.innerHTML = `
    <p class="banner" role="status"></p>
    <div class="lanes">${laneHtml(1)}${laneHtml(2)}
      <div class="countdown"><div class="lights"><i></i><i></i><i></i></div><p></p></div>
    </div>
    <button class="cancel">Avbryt</button>`;
  falseStart.innerHTML = `
    <h1>Tjuvstart!</h1><p class="who"></p>
    <p class="hint">Ställ bilarna bakom linjen och tryck:</p>
    <button class="primary start">Starta</button><button class="back">Ändra varv</button>`;
  result.innerHTML = `
    <p class="banner" role="status"></p>
    <div class="lanes">${laneHtml(1, true)}${laneHtml(2, true)}</div>
    <button class="primary again">Kör igen</button>`;

  let laps = 10;
  function setLaps(n, tell = true) {
    laps = clampLaps(n);
    newRace.querySelector('output').textContent = laps;
    for (const b of newRace.querySelectorAll('.presets button')) b.classList.toggle('chosen', Number(b.textContent) === laps);
    if (tell) onLaps(laps);
  }
  for (const b of newRace.querySelectorAll('[data-step]')) b.addEventListener('click', () => setLaps(laps + Number(b.dataset.step)));
  for (const b of newRace.querySelectorAll('.presets button')) b.addEventListener('click', () => setLaps(Number(b.textContent)));
  newRace.querySelector('.gear').addEventListener('click', onSettings);
  for (const b of [newRace, falseStart].map(s => s.querySelector('.start'))) b.addEventListener('click', onStart);
  falseStart.querySelector('.back').addEventListener('click', onAgain);
  race.querySelector('.cancel').addEventListener('click', onCancel);
  result.querySelector('.again').addEventListener('click', onAgain);

  function fillLanes(root, snap) {
    root.querySelector('.banner').textContent = winnerText(snap.winners);
    for (const el of root.querySelectorAll('.lane')) {
      const lane = Number(el.dataset.lane), l = snap.lanes[lane];
      el.classList.toggle('won', snap.winners.includes(lane));
      el.querySelector('.left').textContent = l.left;
      el.querySelector('.fastest').textContent = formatTime(l.fastest);
      const total = el.querySelector('.total');
      if (total) total.textContent = l.total === null ? 'Ej i mål' : formatTime(l.total);
    }
  }

  return {
    renderNewRace(n, notice = '') {
      setLaps(n, false);
      newRace.querySelector('.notice').textContent = notice;
    },
    renderRace(snap, now) {
      fillLanes(race, snap);
      const justGo = snap.phase === 'running' && !snap.winners.length && now - snap.goAt < 1000;
      const waiting = snap.phase === 'ready' || snap.phase === 'countdown';
      if (snap.phase === 'ready') race.querySelector('.banner').textContent = snap.notStill ? 'Håll stilla!' : 'Gör er redo';
      if (justGo) race.querySelector('.banner').textContent = 'KÖR!';
      const cover = race.querySelector('.countdown');
      cover.hidden = !waiting;
      cover.querySelector('p').textContent = snap.count ?? '';
      cover.querySelectorAll('i').forEach((light, i) => light.classList.toggle('on', snap.count !== null && i <= 3 - snap.count));
    },
    renderFalseStart(lanes) {
      falseStart.dataset.lane = lanes.length === 2 ? 'both' : lanes[0];
      falseStart.querySelector('.who').textContent = lanes.length === 2 ? 'Båda banorna' : `Bana ${lanes[0]}`;
    },
    renderResult(snap) { fillLanes(result, snap); },
  };
}
