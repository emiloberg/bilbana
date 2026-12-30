import { FRAME_H, FRAME_W } from './detector.js';

/** Startar bakkameran. Kastar {reason: 'denied'|'missing'|'insecure'|'other'}. */
export async function openCamera(video) {
  if (!navigator.mediaDevices?.getUserMedia) throw { reason: 'insecure' };
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 },
      },
    });
    video.srcObject = stream;
    await video.play();
    return stream;
  } catch (e) {
    const reason = { NotAllowedError: 'denied', SecurityError: 'denied', NotFoundError: 'missing',
      OverconstrainedError: 'missing' }[e?.name] ?? 'other';
    throw { reason, detail: e?.message };
  }
}

/** Den största 9:16-ytan mitt i kamerabilden. Samma som object-fit: cover visar. */
export function coverRect(videoW, videoH) {
  const w = Math.min(videoW, videoH * FRAME_W / FRAME_H), h = w * FRAME_H / FRAME_W;
  return { x: (videoW - w) / 2, y: (videoH - h) / 2, w, h };
}

/** Ger onFrame(frame, t) för varje ny kamerabild. Returnerar en funktion som stoppar. */
export function startFrames(video, onFrame) {
  const canvas = document.createElement('canvas');
  canvas.width = FRAME_W;
  canvas.height = FRAME_H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let running = true, handle, lastTime = -1;

  const grab = t => {
    if (!video.videoWidth) return;
    const r = coverRect(video.videoWidth, video.videoHeight);
    ctx.drawImage(video, r.x, r.y, r.w, r.h, 0, 0, FRAME_W, FRAME_H);
    onFrame(ctx.getImageData(0, 0, FRAME_W, FRAME_H), t);
  };
  const byVideo = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
  const next = () => { handle = byVideo ? video.requestVideoFrameCallback(onVideo) : requestAnimationFrame(onScreen); };
  function onVideo(now, meta) {
    if (!running) return;
    next();
    // Tiden då bilden togs är bäst, men bara om den går på samma klocka som sidan.
    const taken = meta.captureTime;
    grab(taken && Math.abs(now - taken) < 1000 ? taken : now);
  }
  function onScreen(now) {
    if (!running) return;
    next();
    if (video.currentTime === lastTime) return;
    lastTime = video.currentTime;
    grab(now);
  }
  next();
  return () => {
    running = false;
    if (byVideo) video.cancelVideoFrameCallback(handle); else cancelAnimationFrame(handle);
  };
}
