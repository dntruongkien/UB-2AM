// Âm thanh tổng hợp bằng WebAudio, không cần file nào.
let ctx = null, master = null, noise = null, crowd = null, volume = 0.7;

export function setVolume(v) { volume = v; if (master) master.gain.value = v; }

export function unlock() {
  if (ctx) { ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = volume; master.connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 520; f.Q.value = 0.6;
  crowd = ctx.createGain(); crowd.gain.value = 0.012;
  src.connect(f).connect(crowd).connect(master); src.start();
}

function burst(freq, q, dur, gain, type = 'bandpass') {
  const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  s.connect(f).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + dur + 0.02);
}
function tone(f0, f1, dur, gain, type = 'triangle', delay = 0) {
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02);
}

export const sfx = {
  hit(shot, q) {
    if (!ctx) return;
    if (shot === 'smash') { burst(1900, 0.8, 0.12, 0.9); tone(420, 150, 0.12, 0.5); burst(5200, 1, 0.04, 0.4); }
    else if (shot === 'drop') { burst(1500, 2, 0.05, 0.25); tone(620, 420, 0.05, 0.14); }
    else { burst(1700, 1.2, 0.08, 0.45 + q * 0.15); tone(560, 260, 0.08, 0.28); }
  },
  whiff() { if (ctx) burst(900, 0.7, 0.16, 0.12); },
  net() { if (ctx) { burst(380, 1, 0.2, 0.35); tone(160, 90, 0.12, 0.18); } },
  land() { if (ctx) { burst(700, 1.5, 0.05, 0.25); tone(240, 140, 0.05, 0.12); } },
  step() { if (ctx) burst(2600 + Math.random() * 900, 9, 0.07, 0.07); },
  ui() { if (ctx) tone(520, 620, 0.06, 0.08); },
  beep() { if (ctx) { tone(880, 880, 0.09, 0.09, 'sine'); tone(1175, 1175, 0.16, 0.09, 'sine', 0.1); } },
  cheer(power) {
    if (!ctx) return;
    const t = ctx.currentTime;
    crowd.gain.cancelScheduledValues(t);
    crowd.gain.setValueAtTime(crowd.gain.value, t);
    crowd.gain.linearRampToValueAtTime(0.05 + power * 0.2, t + 0.18);
    crowd.gain.exponentialRampToValueAtTime(0.012, t + 1.8 + power);
  },
};
