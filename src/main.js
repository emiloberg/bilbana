import { openCamera, startFrames } from './camera.js';
import { createDetector } from './detector.js';
import { loadSettings, saveSettings } from './settings.js';
import { createSetupScreen } from './setup-screen.js';
import { beep, unlock } from './sound.js';

const $ = id => document.getElementById(id);
const PROBLEMS = {
  denied: 'Appen får inte använda kameran. Öppna menyn i adressfältet, välj Webbplatsinställningar och tillåt kameran. Försök sedan igen.',
  missing: 'Jag hittar ingen kamera på den här enheten.',
  insecure: 'Kameran fungerar bara på en säker adress som börjar med https.',
  other: 'Något gick fel med kameran. Stäng andra appar som använder den och försök igen.',
};

const settings = loadSettings(window.localStorage);
let detector = createDetector(settings.boxes);
let screen = 'intro';
let stopFrames = null, frameTimes = [], fpsShown = 0;

function show(name) {
  screen = name;
  for (const el of document.querySelectorAll('.screen')) el.classList.toggle('active', el.id === name);
  $('overlay').hidden = name !== 'setup';
}

const setup = createSetupScreen($('setup'), $('overlay'), {
  onChange(boxes) {
    settings.boxes = boxes;
    detector = createDetector(boxes);
  },
  onDone() {
    settings.calibrated = true;
    saveSettings(window.localStorage, settings);
    setup.saved();
  },
});

function onFrame(frame, t) {
  const passages = detector.push(frame, t);
  if (screen === 'setup') {
    for (const p of passages) { setup.passage(p.lane); beep(p.lane); }
    showFps(t);
  }
}

function showFps(t) {
  frameTimes.push(t);
  while (t - frameTimes[0] > 2000) frameTimes.shift();
  if (t - fpsShown < 1000 || t - frameTimes[0] < 900) return;
  fpsShown = t;
  setup.fps(Math.round((frameTimes.length - 1) / (t - frameTimes[0]) * 1000));
}

async function start() {
  unlock();
  try {
    await openCamera($('video'));
  } catch (e) {
    $('problem-text').textContent = PROBLEMS[e.reason] ?? PROBLEMS.other;
    show('problem');
    return;
  }
  stopFrames?.();
  detector = createDetector(settings.boxes);
  stopFrames = startFrames($('video'), onFrame);
  setup.open(settings.boxes, { confirm: settings.calibrated });
  show('setup');
}

$('open-camera').addEventListener('click', start);
$('retry').addEventListener('click', start);
show('intro');
