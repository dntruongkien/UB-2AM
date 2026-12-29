// Tiếng của chế độ Trái Lạ, tổng hợp bằng WebAudio, không cần file.
// Mỗi tiếng là vài lớp: ['n', tần số lọc đầu, cuối, giây, to, kiểu lọc] hoặc ['t', cao độ đầu, cuối, giây, to, dạng sóng]; số cuối là trễ.
const SOUNDS = {
  swing: [['n', 1400, 500, 0.12, 0.22, 'bandpass']],
  hit: [['n', 700, 200, 0.09, 0.5, 'lowpass'], ['t', 160, 70, 0.09, 0.45, 'sine']],
  heavy: [['n', 900, 160, 0.16, 0.7, 'lowpass'], ['t', 130, 45, 0.18, 0.7, 'sine']],
  ouch: [['t', 210, 90, 0.12, 0.35, 'triangle'], ['n', 500, 200, 0.1, 0.3, 'lowpass']],
  dash: [['n', 600, 1800, 0.18, 0.25, 'bandpass']],
  step: [['n', 380, 260, 0.05, 0.09, 'bandpass']],
  ui: [['t', 620, 700, 0.05, 0.14, 'triangle']],
  coin: [['t', 1180, 1180, 0.06, 0.10, 'triangle'], ['t', 1570, 1570, 0.12, 0.10, 'triangle', 0.06]],
  fruit: [['t', 392, 392, 0.14, 0.16, 'triangle'], ['t', 523, 523, 0.14, 0.16, 'triangle', 0.12], ['t', 784, 784, 0.35, 0.16, 'triangle', 0.24]],
  level: [['t', 330, 330, 0.14, 0.18, 'triangle'], ['t', 440, 440, 0.14, 0.18, 'triangle', 0.1], ['t', 660, 660, 0.4, 0.2, 'triangle', 0.2]],
  die: [['t', 220, 55, 0.7, 0.4, 'triangle']],
  warn: [['t', 90, 120, 0.4, 0.35, 'sawtooth']],
  quake: [['n', 260, 60, 0.8, 1, 'lowpass'], ['t', 70, 28, 0.7, 0.9, 'sine']],
  gio: [['n', 500, 1600, 0.35, 0.4, 'bandpass'], ['n', 1500, 500, 0.4, 0.25, 'bandpass', 0.1]],
  gio2: [['n', 300, 900, 1.6, 0.5, 'bandpass'], ['n', 900, 350, 1.6, 0.3, 'bandpass', 0.2]],
  lua: [['n', 500, 1400, 0.3, 0.5, 'lowpass'], ['t', 140, 80, 0.2, 0.25, 'triangle']],
  lua2: [['n', 1300, 130, 0.9, 0.9, 'lowpass'], ['t', 95, 32, 0.6, 0.8, 'sine']],
  bang: [['n', 5200, 3000, 0.16, 0.22, 'highpass'], ['t', 1900, 1300, 0.12, 0.09, 'triangle'], ['t', 2600, 2100, 0.2, 0.06, 'triangle', 0.05]],
  bang2: [['n', 4200, 1400, 0.5, 0.35, 'bandpass'], ['t', 1500, 600, 0.35, 0.10, 'triangle'], ['n', 300, 90, 0.4, 0.5, 'lowpass']],
  set: [['n', 4200, 900, 0.14, 0.6, 'highpass'], ['n', 1200, 300, 0.3, 0.35, 'bandpass', 0.03]],
  set2: [['n', 3200, 500, 0.1, 0.7, 'highpass'], ['n', 480, 90, 0.9, 0.7, 'lowpass', 0.04]],
  bongtoi: [['t', 150, 60, 0.45, 0.4, 'triangle'], ['n', 400, 150, 0.4, 0.35, 'lowpass']],
  bongtoi2: [['t', 48, 110, 0.9, 0.5, 'triangle'], ['n', 180, 700, 0.9, 0.35, 'lowpass']],
  chandong: [['n', 420, 80, 0.4, 0.9, 'lowpass'], ['t', 110, 38, 0.4, 0.8, 'sine'], ['n', 3000, 1200, 0.1, 0.2, 'bandpass']],
};

export class FruitAudio {
  ensure() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const c = this.ctx = new AC();
    this.out = c.createDynamicsCompressor();
    const g = c.createGain(); g.gain.value = 0.42; g.connect(this.out); this.out.connect(c.destination); this.master = g;
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.voices = 0; this.last = {};
    return c;
  }

  resume() { this.ensure()?.resume?.(); }

  /** dist: mét tới tai mình; nghe rõ trong 6 m, tắt hẳn ở 45 m. */
  play(name, dist = 0, gain = 1) {
    const vol = gain * Math.max(0, 1 - Math.max(0, dist - 6) / 39) ** 1.6;
    if (vol < 0.02 || !SOUNDS[name] || !this.ensure() || this.voices > 22) return;
    const c = this.ctx, t0 = c.currentTime;
    if (t0 - (this.last[name] ?? -1) < 0.04) return;
    this.last[name] = t0;
    for (const [kind, a, b, dur, v, type, late = 0] of SOUNDS[name]) {
      const t = t0 + late, g = c.createGain(), pitch = 0.94 + Math.random() * 0.12;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v * vol), t + 0.008); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      let src;
      if (kind === 'n') {
        src = c.createBufferSource(); src.buffer = this.noise;
        const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(a * pitch, t); f.frequency.exponentialRampToValueAtTime(b * pitch, t + dur);
        src.connect(f).connect(g); src.start(t, Math.random(), dur + 0.05);
      } else {
        src = c.createOscillator(); src.type = type; src.frequency.setValueAtTime(a * pitch, t); src.frequency.exponentialRampToValueAtTime(b * pitch, t + dur);
        src.connect(g); src.start(t); src.stop(t + dur + 0.05);
      }
      g.connect(this.master); this.voices++; src.onended = () => { this.voices--; g.disconnect(); };
    }
  }

  close() { this.ctx?.close?.(); this.ctx = null; }
}
