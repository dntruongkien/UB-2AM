// Âm thanh tổng hợp bằng WebAudio, không cần file nào.
let ctx = null, out = null, noise = null, crowd = null, vol = 0.7;
export function setVolume(v) { vol = v; if (out) out.gain.value = v; }
export function unlock() {
  if (ctx) { ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ctx = new AC(); out = ctx.createGain(); out.gain.value = vol; out.connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(); s.buffer = noise; s.loop = true; f.type = 'bandpass'; f.frequency.value = 560; f.Q.value = 0.5;
  crowd = ctx.createGain(); crowd.gain.value = 0.01; s.connect(f).connect(crowd).connect(out); s.start();
}
function hiss(freq, q, dur, gain, type = 'bandpass', at = 0) {
  if (!ctx) return; const t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  s.connect(f).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + dur + 0.02);
}
function tone(a, b, dur, gain, type = 'sine', at = 0) {
  if (!ctx) return; const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02);
}
export const sfx = {
  bounce(v = 5) { const k = Math.min(1, v / 7); tone(150, 72, 0.1, 0.4 * k); hiss(900, 0.8, 0.035, 0.16 * k); },
  rim(v = 3) { const k = Math.min(1, v / 6); tone(540, 500, 0.24, 0.1 * k, 'triangle'); tone(1230, 1180, 0.16, 0.06 * k, 'triangle'); hiss(2300, 3, 0.05, 0.25 * k); },
  board(v = 3) { const k = Math.min(1, v / 6); tone(210, 130, 0.13, 0.36 * k, 'triangle'); hiss(700, 1, 0.07, 0.22 * k); },
  swish() { hiss(3600, 0.8, 0.24, 0.42); hiss(6200, 1.2, 0.14, 0.2, 'bandpass', 0.05); },
  dunk() { tone(120, 48, 0.28, 0.8); hiss(420, 0.7, 0.2, 0.6); sfx.rim(9); hiss(3600, 0.8, 0.22, 0.3, 'bandpass', 0.06); },
  block() { hiss(1500, 0.8, 0.08, 0.8); tone(260, 90, 0.12, 0.6, 'triangle'); },
  steal() { hiss(1900, 1.2, 0.05, 0.4); tone(320, 190, 0.07, 0.2, 'triangle'); },
  pass() { hiss(1100, 0.7, 0.09, 0.14); }, catch() { hiss(800, 1, 0.045, 0.25); tone(190, 130, 0.05, 0.14); },
  squeak() { const f = 2300 + Math.random() * 1100; tone(f, f * 1.25, 0.07, 0.035, 'sawtooth'); hiss(f, 12, 0.07, 0.1); },
  land() { tone(95, 60, 0.08, 0.2); }, green() { tone(880, 1320, 0.1, 0.09); },
  buzzer() { tone(210, 205, 0.55, 0.2, 'sawtooth'); tone(214, 208, 0.55, 0.16, 'square'); },
  whistle() { tone(2600, 2500, 0.2, 0.07, 'square'); tone(2680, 2600, 0.2, 0.06, 'square'); }, tick() { tone(980, 980, 0.05, 0.07); }, ui() { tone(520, 640, 0.06, 0.08); },
  cheer(p) { if (!ctx) return; const t = ctx.currentTime, g = crowd.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0.05 + p * 0.22, t + 0.15); g.exponentialRampToValueAtTime(0.01, t + 1.6 + p); },
};
