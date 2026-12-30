import { announce } from './announcer.js';
import { openCamera, startFrames } from './camera.js';
import { createDetector } from './detector.js';
import { createRaceScreens } from './race-screens.js';
import { createReferee } from './referee.js';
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
const ABORTED = {
  background: 'Racet avbröts för att appen lades i bakgrunden.',
  camera: 'Racet avbröts för att kameran stannade.',
  turned: 'Racet avbröts för att telefonen vreds.',
};

const settings = loadSettings(() => window.localStorage);
const save = () => saveSettings(() => window.localStorage, settings);
let detector = createDetector(settings.boxes);
let referee = null;            // finns bara medan raceskärmen visas
let screen = 'intro';
let stream = null, stopFrames = null, wakeLock = null;
let frameTimes = [], fpsShown = 0;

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
  if (referee) {
    handle(referee.frame(frame, t, performance.now()));
    return;
  }
  const passages = detector.push(frame, t);
  if (screen !== 'setup') return;
  for (const p of passages) { setup.passage(p.lane); beep(p.lane); }
  showFps(t);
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
      keepAwake();
      referee = createReferee({ detector, laps: settings.laps });
      referee.start(performance.now());
      show('race');
      loop();
    },
    onCancel: () => abortRace(),
    onAgain: () => openNewRace(),
    onSettings: () => openSetup(false),
  },
);

function openNewRace(notice) {
  screens.renderNewRace(settings.laps, notice);
  show('new-race');
}

function abortRace(notice) {
  referee?.cancel();
  referee = null;
  stopSpeech();
  openNewRace(notice);
}

function loop() {
  if (!referee) return;
  handle(referee.tick(performance.now()));
  if (!referee) return;
  screens.renderRace(referee.snapshot(), performance.now());
  requestAnimationFrame(loop);
}

const cameraEnded = () => stream.getTracks().some(t => t.readyState === 'ended');

function handle(events) {
  for (const event of events) {
    const sound = announce(event);
    if (sound.beep) beep(sound.beep);
    if (sound.signal) signal(sound.signal);
    if (sound.say) say(sound.say, { priority: sound.priority });

    if (event.type === 'falseStart') {
      referee = null;
      screens.renderFalseStart(event.lanes);
      show('false-start');
    }
    if (event.type === 'over') {
      screens.renderResult(referee.snapshot());
      referee = null;
      show('result');
    }
    if (event.type === 'cameraLost') {
      abortRace(ABORTED.camera);
      if (cameraEnded()) startCamera();
    }
  }
}

// --- Bakgrund och vridning ---

document.addEventListener('visibilitychange', async () => {
  if (document.hidden) {
    if (referee) abortRace(ABORTED.background);
    return;
  }
  if (!stream) return;
  if (cameraEnded()) {
    await startCamera();
  } else {
    $('video').play().catch(() => {});
    detector.reset();
    keepAwake();
  }
});

// Liggande vrids kamerabilden, så att rutorna hamnar fel.
matchMedia('(orientation: landscape) and (pointer: coarse)').addEventListener('change', e => {
  if (e.matches && referee) abortRace(ABORTED.turned);
  detector.reset();
});

$('open-camera').addEventListener('click', begin);
$('retry').addEventListener('click', begin);
show('intro');
