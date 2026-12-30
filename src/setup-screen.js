import { clampBoxes } from './settings.js';

const LOW_FPS = 24;

/** Skärmen där man lägger rutorna över mållinjen och ser att bilarna räknas. */
export function createSetupScreen(root, overlay, { onChange, onDone }) {
  root.innerHTML = `
    <h2></h2>
    <div class="setup-controls">
      <div class="counts"><div></div><div></div></div>
      <p class="fps" role="status"></p>
      <button class="dir"></button><button class="reset">Nollställ</button>
      <button class="primary wide done">Klart</button>
      <button class="edit wide">Nej, flytta dem</button>
    </div>`;
  overlay.innerHTML = `
    <div class="before"></div><div class="before"></div>
    <div class="box" data-lane="1"><b>1</b><i class="grip"></i></div>
    <div class="box" data-lane="2"><b>2</b><i class="grip"></i></div>`;

  const $ = s => root.querySelector(s);
  const boxEls = [...overlay.querySelectorAll('.box')], beforeEls = [...overlay.querySelectorAll('.before')];
  const countEls = [...root.querySelectorAll('.counts div')];
  let boxes, counts = [0, 0], confirming = false;

  const percent = (el, x0, y0, x1, y1) => Object.assign(el.style, {
    left: `${x0 * 100}%`, top: `${y0 * 100}%`, width: `${(x1 - x0) * 100}%`, height: `${(y1 - y0) * 100}%`,
  });
  function draw() {
    const h = boxes.y1 - boxes.y0, y = boxes.dir === 'up' ? boxes.y1 : boxes.y0 - h;
    boxes.lanes.forEach((l, i) => {
      percent(boxEls[i], l.x0, boxes.y0, l.x1, boxes.y1);
      percent(beforeEls[i], l.x0, y, l.x1, y + h);
    });
    $('.dir').textContent = boxes.dir === 'up' ? 'Bilarna kör ↑' : 'Bilarna kör ↓';
    drawCounts();
    $('h2').textContent = confirming ? 'Ligger rutorna på mållinjen?' : 'Dra rutorna till mållinjen. Banan ska vara tom.';
    $('.done').textContent = confirming ? 'Ja' : 'Klart';
    $('.edit').hidden = !confirming;
    $('.dir').hidden = $('.reset').hidden = confirming;
  }
  function drawCounts() {
    countEls.forEach((el, i) => { el.textContent = `Bana ${i + 1}: ${counts[i]}`; });
  }
  function resetCounts() { counts = [0, 0]; }
  function update(next) {
    boxes = clampBoxes(next);
    confirming = false;
    resetCounts();
    draw();
    onChange(boxes);
  }

  boxEls.forEach((el, i) => el.addEventListener('pointerdown', e => {
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    const from = boxes, resize = e.target.classList.contains('grip'), size = overlay.getBoundingClientRect();
    const move = m => {
      const dx = (m.clientX - e.clientX) / size.width, dy = (m.clientY - e.clientY) / size.height;
      const lanes = from.lanes.map((l, k) => (k !== i ? l : { x0: l.x0 + (resize ? 0 : dx), x1: l.x1 + dx }));
      update({ ...from, lanes, y0: from.y0 + (resize ? 0 : dy), y1: from.y1 + dy });
    };
    const end = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointercancel', end);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }));
  $('.dir').addEventListener('click', () => {
    update({ ...boxes, dir: boxes.dir === 'up' ? 'down' : 'up' });
  });
  $('.reset').addEventListener('click', () => { resetCounts(); drawCounts(); });
  $('.edit').addEventListener('click', () => { confirming = false; draw(); });
  $('.done').addEventListener('click', () => onDone(boxes));

  return {
    open(current, { confirm }) { boxes = current; confirming = confirm; resetCounts(); draw(); },
    saved() { $('h2').textContent = 'Sparat! Kör några varv och se att räknarna stämmer.'; },
    passage(lane) {
      counts[lane - 1]++;
      drawCounts();
      const el = boxEls[lane - 1];
      el.classList.add('hit');
      setTimeout(() => el.classList.remove('hit'), 180);
    },
    fps(n) {
      const slow = n < LOW_FPS;
      $('.fps').classList.toggle('slow', slow);
      $('.fps').textContent = slow ? `Kameran går långsamt (${n} bilder/s). Tänd mer ljus.` : `${n} bilder/s`;
    },
  };
}
