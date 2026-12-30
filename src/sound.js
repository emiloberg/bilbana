// Pip och röst. unlock() måste köras i ett knapptryck, annars är webbläsaren tyst.
let ctx = null;

export function unlock() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* finns inte överallt */ }
  const Audio = window.AudioContext ?? window.webkitAudioContext;
  if (Audio) {
    ctx ??= new Audio();
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  }
  if (window.speechSynthesis && !speechSynthesis.speaking) {
    const silent = new SpeechSynthesisUtterance(' ');
    silent.volume = 0;
    speechSynthesis.speak(silent);
  }
}

function tone(hz, ms, { type = 'square', volume = 0.25, delay = 0 } = {}) {
  if (!ctx) return;
  const at = ctx.currentTime + delay / 1000, end = at + ms / 1000;
  const osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = hz;
  gain.gain.setValueAtTime(volume, at);
  gain.gain.setValueAtTime(volume, Math.max(at, end - 0.02));
  gain.gain.linearRampToValueAtTime(0, end);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(end);
}

export const beep = lane => tone(lane === 1 ? 880 : 440, 90);

export function signal(kind) {
  if (kind === 'count') tone(520, 160, { type: 'sine', volume: 0.5 });
  if (kind === 'go') tone(1040, 600, { type: 'sine', volume: 0.6 });
  if (kind === 'false') { tone(160, 350, { type: 'sawtooth' }); tone(130, 700, { type: 'sawtooth', delay: 380 }); }
}

function swedishVoice() {
  return speechSynthesis.getVoices().find(v => /^sv\b/i.test(v.lang.replace('_', '-'))) ?? null;
}

/** Utan priority hoppas texten över om något redan sägs. Med priority avbryts det. */
export function say(text, { priority = false } = {}) {
  if (!window.speechSynthesis) return;
  const voice = swedishVoice();
  if (!voice) return; // hellre bara pip än svenska med engelsk röst
  if (speechSynthesis.speaking || speechSynthesis.pending) {
    if (!priority) return;
    speechSynthesis.cancel();
  }
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = 'sv-SE';
  u.rate = 1.15;
  speechSynthesis.speak(u);
}

export const stopSpeech = () => window.speechSynthesis?.cancel();
