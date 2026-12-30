import { announce } from './announcer.js';
import { openCamera, startFrames } from './camera.js';
import { createDetector } from './detector.js';
import { createRace } from './race.js';
import { createRaceScreens } from './race-screens.js';
import { loadSettings, saveSettings } from './settings.js';
import { createSetupScreen } from './setup-screen.js';
import { beep, say, signal, stopSpeech, unlock } from './sound.js';

const $ = id => document.getElementById(id);
const PROBLEMS = {
  denied: 'Appen får inte använda kameran. Öppna menyn i adressfältet, välj Webbplatsinställningar och tillåt kameran. Försök sedan igen.',
  missing: 'Jag hittar ingen kamera på den här enheten.',
  insecure: 'Kameran fungerar bara på en säker adress som börjar med https.',
  other: 'Något gick fel med kameran. Stäng andra appar som använder den och försök igen.',
};
const BACKGROUND = 'Racet avbröts för att appen lades i bakgrunden.';

const settings = loadSettings(window.localStorage);
const save = () => saveSettings(window.localStorage, settings);
let detector = createDetector(settings.boxes);
let race = null;               // finns bara medan raceskärmen visas
let screen = 'intro';
let stream = null, stopFrames = null, wakeLock = null;
let lastFrame = 0, frameTimes = [], fpsShown = 0;

function show(name) {
  screen = name;
  for (const el of document.querySelectorAll('.screen')) el.classList.toggle('active', el.id === name);
  $('overlay').hidden = name !== 'setup';
}

// --- Kameran ---

async function startCamera() {
  try {
    stream = await openCamera($('video'));
  } catch (e) {
    stream = null;
    $('problem-text').textContent = PROBLEMS[e.reason] ?? PROBLEMS.other;
    show('problem');
    return false;
  }
  stopFrames?.();
  detector.reset();
  stopFrames = startFrames($('video'), onFrame);
  keepAwake();
  return true;
}

async function keepAwake() {
  try {
    if (!wakeLock || wakeLock.released) wakeLock = await navigator.wakeLock?.request('screen');
  } catch { /* går inte alltid, till exempel vid låg batterinivå */ }
}

function onFrame(frame, t) {
  lastFrame = t;
  const passages = detector.push(frame, t);
  if (screen === 'setup') {
    for (const p of passages) { setup.passage(p.lane); beep(p.lane); }
    showFps(t);
  }
  if (race) {
    if (passages.length) handle(race.passages(passages, performance.now()));
    advance();
  }
}

function showFps(t) {
  frameTimes.push(t);
  while (t - frameTimes[0] > 2000) frameTimes.shift();
  if (t - fpsShown < 1000 || t - frameTimes[0] < 900) return;
  fpsShown = t;
  setup.fps(Math.round((frameTimes.length - 1) / (t - frameTimes[0]) * 1000));
}

// --- Inställning ---

const setup = createSetupScreen($('setup'), $('overlay'), {
  onChange(boxes) {
    settings.boxes = boxes;
    detector = createDetector(boxes);
  },
  onDone() {
    settings.calibrated = true;
    save();
    openNewRace();
  },
});

function openSetup(confirm) {
  frameTimes = [];
  setup.open(settings.boxes, { confirm });
  show('setup');
}

async function begin() {
  unlock();
  if (await startCamera()) openSetup(settings.calibrated);
}

// --- Racet ---

const screens = createRaceScreens(
  { newRace: $('new-race'), race: $('race'), falseStart: $('false-start'), result: $('result') },
  {
    onLaps(laps) { settings.laps = laps; save(); },
    onStart() {
      unlock();
      detector.reset();
      race = createRace({ laps: settings.laps });
      race.start(performance.now());
      show('race');
      advance();
      requestAnimationFrame(loop);
    },
    onCancel() { abortRace(); openNewRace(); },
    onAgain: () => openNewRace(),
    onSettings: () => openSetup(false),
  },
);

function openNewRace(notice) {
  screens.renderNewRace(settings.laps, notice);
  show('new-race');
}

function abortRace() {
  race?.cancel();
  race = null;
  stopSpeech();
}

// Nedräkningen drivs även av skärmen, så att den inte väntar på nästa kamerabild.
function loop() {
  if (!race) return;
  advance();
  requestAnimationFrame(loop);
}

function advance() {
  if (!race) return;
  handle(race.tick(performance.now(), detector.stillFor(lastFrame)));
  if (race) screens.renderRace(race.snapshot(), performance.now());
}

function handle(events) {
  for (const event of events) {
    const sound = announce(event);
    if (sound.beep) beep(sound.beep);
    if (sound.signal) signal(sound.signal);
    if (sound.say) say(sound.say, { priority: sound.priority });

    // Bilden är stilla och bilarna på plats: utgå från precis det här.
    if (event.type === 'count' && event.n === 3) detector.reset();
    if (event.type === 'falseStart') {
      race = null;
      screens.renderFalseStart(event.lanes);
      show('false-start');
    }
    if (event.type === 'over') {
      screens.renderResult(race.snapshot());
      race = null;
      show('result');
    }
  }
}

// --- Bakgrunden ---

document.addEventListener('visibilitychange', async () => {
  if (document.hidden) {
    if (race) { abortRace(); openNewRace(BACKGROUND); }
    return;
  }
  if (!stream) return;
  if (stream.getTracks().some(t => t.readyState === 'ended')) {
    await startCamera();
  } else {
    $('video').play().catch(() => {});
    detector.reset();
    keepAwake();
  }
});

$('open-camera').addEventListener('click', begin);
$('retry').addEventListener('click', begin);
show('intro');
