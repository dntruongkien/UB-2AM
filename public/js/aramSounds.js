// Tiếng chiêu ARAM, tổng hợp bằng WebAudio (không cần file).
// Mỗi tiếng là một công thức: { dur, vol, make(k) }. k là bộ dụng cụ Kit bên dưới, thời gian tính bằng giây từ lúc phát.
// Công thức chỉ chạy một lần lúc vào trận để dựng sẵn thành AudioBuffer; trong trận chỉ phát lại nên rất nhẹ.
// Độ to được cân tự động (xem renderSound), nên trong công thức chỉ cần chỉnh tỷ lệ giữa các lớp;
// muốn cả tiếng to/nhỏ hơn thì đổi vol.

const RATE = 44100;
const FLOOR = 0.0008;

class Kit {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.out = out;
    const len = RATE * 2;
    this.white = ctx.createBuffer(1, len, RATE);
    const d = this.white.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  // Đường biên độ: lên trong `a` giây, giữ nguyên tới `hold` phần của `d`, rồi tắt dần tới hết `d`
  _env(t, d, v, a, hold = 0) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(FLOOR, t);
    g.gain.exponentialRampToValueAtTime(Math.max(v, FLOOR), t + a);
    if (hold * d > a) g.gain.setValueAtTime(Math.max(v, FLOOR), t + hold * d);
    g.gain.exponentialRampToValueAtTime(FLOOR, t + d);
    return g;
  }

  _filter(type, f, q) {
    const flt = this.ctx.createBiquadFilter();
    flt.type = type;
    flt.frequency.value = f;
    flt.Q.value = q;
    return flt;
  }

  // Nối các mốc [giây, giá trị] vào một AudioParam
  _curve(param, t, d, pts) {
    param.setValueAtTime(pts[0][1], t);
    for (const [k, val] of pts.slice(1)) param.exponentialRampToValueAtTime(Math.max(val, 0.01), t + k * d);
  }

  tone(t, f0, f1, d, v, type = 'sine', a = 0.004, hold = 0) {
    const o = this.ctx.createOscillator();
    o.type = type;
    this._curve(o.frequency, t, d, [[0, f0], [1, f1]]);
    o.connect(this._env(t, d, v, a, hold)).connect(this.out);
    o.start(t);
    o.stop(t + d);
  }

  noise(t, d, v, type, f0, f1 = f0, q = 0.8, a = 0.004, hold = 0) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.white;
    s.loop = true;
    const flt = this._filter(type, f0, q);
    this._curve(flt.frequency, t, d, [[0, f0], [1, f1]]);
    s.connect(flt).connect(this._env(t, d, v, a, hold)).connect(this.out);
    s.start(t, Math.random());
    s.stop(t + d);
  }

  // Gió vút: to dần rồi nhỏ dần, cao độ lên rồi xuống
  whoosh(t, d, v, lo, hi, q = 1.6, peak = 0.45) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.white;
    s.loop = true;
    const flt = this._filter('bandpass', lo, q);
    this._curve(flt.frequency, t, d, [[0, lo], [peak, hi], [1, lo]]);
    s.connect(flt).connect(this._env(t, d, v, d * peak)).connect(this.out);
    s.start(t, Math.random());
    s.stop(t + d);
  }

  // Cú đập trầm
  thump(t, v, f = 130, d = 0.2) {
    this.tone(t, f, f * 0.32, d, v, 'sine', 0.003);
    this.noise(t, 0.035, v * 0.5, 'lowpass', 1400);
  }

  // Kim loại rung: các họa âm lệch nhau
  metal(t, f, d, v) {
    [1, 1.48, 1.93, 2.55, 3.9].forEach((m, i) => this.tone(t, f * m, f * m * 0.995, d / (1 + i * 0.35), v / (1.4 + i), 'sine', 0.002));
  }

  // Đồng xu, cúp
  ting(t, f, v, d = 0.25) {
    this.tone(t, f, f, d, v, 'sine', 0.002);
    this.tone(t, f * 2.76, f * 2.76, d * 0.5, v * 0.45, 'sine', 0.002);
  }

  // Tiếng lách tách: n hạt nhỏ rải trong d giây. ease > 1 thì dày ở đầu, < 1 thì dày ở cuối
  grains(t, d, n, v, f, q = 3, len = 0.02, ease = 1) {
    for (let i = 0; i < n; i++) {
      const at = t + d * Math.pow((i + Math.random() * 0.8) / n, ease);
      this.noise(at, len * (0.7 + Math.random() * 0.6), v * (0.5 + Math.random() * 0.5), 'bandpass', f * (0.75 + Math.random() * 0.5), undefined, q, 0.001);
    }
  }

  // Bi-a: hai viên chạm nhau
  click(t, v, f = 2500) {
    this.tone(t, f, f * 0.9, 0.035, v, 'sine', 0.001);
    this.tone(t, f * 1.7, f * 1.6, 0.018, v * 0.5, 'triangle', 0.001);
    this.noise(t, 0.008, v * 0.6, 'highpass', 4000, 4000, 0.7, 0.001);
  }

  // Giọng (người, mèo, dê): dây thanh qua các khoang cộng hưởng. pitch và mỗi formant là dãy mốc [phần thời gian, Hz]
  voice(t, d, v, pitch, formants, { trem = 0, depth = 0.5, rough = 0, a = 0.04 } = {}) {
    const { ctx } = this;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    this._curve(o.frequency, t, d, pitch);
    const env = this._env(t, d, v, a, 0.6);
    let src = o;
    if (trem) { // giọng rung (dê)
      const am = ctx.createGain();
      am.gain.value = 1 - depth / 2;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = trem;
      const lg = ctx.createGain();
      lg.gain.value = depth / 2;
      lfo.connect(lg).connect(am.gain);
      lfo.start(t);
      lfo.stop(t + d);
      src = o.connect(am);
    }
    for (const [i, f] of formants.entries()) {
      const flt = this._filter('bandpass', f[0][1], 5);
      this._curve(flt.frequency, t, d, f);
      const g = ctx.createGain();
      g.gain.value = 1 / (1 + i * 0.7);
      src.connect(flt).connect(g).connect(env);
    }
    env.connect(this.out);
    o.start(t);
    o.stop(t + d);
    if (rough) this.noise(t, d, v * rough, 'bandpass', formants[0][0][1] * 1.4, undefined, 1.5, a, 0.6); // hơi khàn
  }

  meow(t, d, v, f = 620) {
    this.voice(t, d, v, [[0, f * 0.8], [0.3, f * 1.25], [1, f * 0.7]], [[[0, 700], [0.4, 1500], [1, 650]], [[0, 2300], [0.4, 2700], [1, 1900]]]);
  }

  chord(t, freqs, d, v, type = 'sine', a = 0.03) {
    for (const f of freqs) this.tone(t, f, f, d, v / freqs.length, type, a, 0.45);
  }
}

export const SOUNDS = {
  common: {
    flash: { dur: 0.32, vol: 0.55, make: (k) => { k.noise(0, 0.05, 0.5, 'highpass', 3000); k.tone(0, 420, 2300, 0.14, 0.5, 'sine', 0.01); k.whoosh(0.03, 0.27, 0.4, 900, 4200, 1.2, 0.2); } },
    heal: { dur: 0.6, vol: 0.32, make: (k) => { k.ting(0, 784, 0.35, 0.4); k.ting(0.09, 1175, 0.3, 0.45); k.noise(0, 0.5, 0.06, 'highpass', 5000, 7500, 0.7, 0.15); } },
    freeze: { dur: 0.35, vol: 0.4, make: (k) => { k.ting(0, 2650, 0.4, 0.3); k.ting(0.03, 3300, 0.25, 0.25); k.grains(0, 0.15, 8, 0.4, 6200, 4, 0.012); } },
  },
  kien: {
    // Kết ấn, bóng phân thân và khói
    q: { dur: 0.5, vol: 0.6, make: (k) => { k.tone(0, 880, 1320, 0.09, 0.25, 'triangle'); k.noise(0.04, 0.42, 0.7, 'lowpass', 2600, 350, 0.7, 0.02); k.thump(0.04, 0.4, 170, 0.12); } },
    // Hiện ra sau lưng, chém
    q2: { dur: 0.45, vol: 0.85, make: (k) => { k.whoosh(0, 0.12, 0.5, 1200, 5200, 1.4, 0.7); k.metal(0.1, 1450, 0.32, 0.5); k.noise(0.1, 0.09, 0.8, 'highpass', 2800); k.thump(0.1, 0.5, 150, 0.14); } },
    // Ngàn chim kêu: điện lách tách dày và cao
    charge: { dur: 0.55, vol: 0.7, make: (k) => { k.grains(0, 0.52, 60, 0.9, 5200, 5, 0.014, 0.8); for (let i = 0; i < 11; i++) k.tone(i * 0.047, 2600 + (i % 3) * 700, 4600 + (i % 4) * 300, 0.045, 0.2, 'square'); k.tone(0, 110, 190, 0.52, 0.3, 'sawtooth', 0.2); } },
    dash: { dur: 0.5, vol: 0.9, make: (k) => { k.noise(0, 0.07, 1, 'highpass', 1800); k.tone(0, 2400, 120, 0.3, 0.5, 'sawtooth'); k.grains(0, 0.42, 34, 0.8, 4200, 4, 0.016, 1.8); k.thump(0.02, 0.5, 110, 0.25); } },
    // Susanoo: tiếng gầm trầm và lửa
    r: { dur: 1.3, vol: 1, make: (k) => { k.tone(0, 48, 82, 1.2, 0.8, 'sawtooth', 0.25, 0.6); k.tone(0, 73, 123, 1.2, 0.5, 'sawtooth', 0.3, 0.6); k.noise(0, 1.25, 0.7, 'lowpass', 300, 1500, 0.8, 0.35); k.grains(0.2, 0.9, 26, 0.4, 1600, 2, 0.03); k.chord(0.25, [220, 262, 330], 1, 0.35, 'triangle', 0.3); } },
    // Kéo dây cung rồi mũi tên lao xuống trong 1,2 giây
    arrow: { dur: 1.2, vol: 0.75, make: (k) => { k.tone(0, 160, 95, 0.22, 0.7, 'triangle'); k.noise(0, 0.06, 0.6, 'bandpass', 1800); k.tone(0.12, 2100, 380, 1.05, 0.28, 'sine', 0.5); k.whoosh(0.1, 1.08, 0.5, 700, 3200, 2.5, 0.92); } },
    boom: { dur: 1.2, vol: 1.15, make: (k) => { k.thump(0, 1, 105, 0.7); k.noise(0, 1.1, 0.9, 'lowpass', 2400, 110, 0.7, 0.006); k.grains(0.05, 0.6, 22, 0.5, 3600, 3, 0.02, 1.6); k.tone(0, 700, 60, 0.35, 0.3, 'sawtooth'); } },
  },
  bach: {
    // Con mắt hư không: tiếng ngân méo, kéo xuống
    q: { dur: 0.55, vol: 0.65, make: (k) => { k.tone(0, 520, 170, 0.5, 0.5, 'sine', 0.03, 0.5); k.tone(0, 547, 160, 0.5, 0.45, 'sine', 0.03, 0.5); k.whoosh(0, 0.4, 0.4, 400, 1500, 2, 0.3); } },
    // Hút vào rồi nổ, bịt tai
    burst: { dur: 0.9, vol: 0.95, make: (k) => { k.tone(0, 900, 55, 0.4, 0.7, 'sine'); k.thump(0.02, 0.8, 95, 0.45); k.noise(0, 0.7, 0.6, 'lowpass', 1500, 130, 1.5); k.tone(0.08, 233, 218, 0.8, 0.3, 'triangle', 0.1); k.tone(0.08, 247, 262, 0.8, 0.3, 'triangle', 0.1); } },
    // Gió cuộn quanh người 1 giây
    wind: { dur: 1.05, vol: 0.5, make: (k) => { for (let i = 0; i < 4; i++) k.whoosh(i * 0.22, 0.4, 0.4 + i * 0.15, 350 + i * 60, 1100 + i * 350, 2.2, 0.5); } },
    dash: { dur: 0.38, vol: 0.8, make: (k) => { k.whoosh(0, 0.36, 1, 600, 5200, 1, 0.22); k.whoosh(0.02, 0.3, 0.5, 300, 1800, 2, 0.3); } },
    // Rút kunai: thép miết vào nhau
    r: { dur: 0.7, vol: 0.75, make: (k) => { k.noise(0, 0.28, 0.6, 'bandpass', 2800, 7200, 5, 0.12); k.metal(0.2, 2100, 0.45, 0.5); k.metal(0.27, 2800, 0.4, 0.35); } },
    kunai: { dur: 0.3, vol: 0.7, make: (k) => { k.whoosh(0, 0.26, 0.9, 1400, 6200, 2.4, 0.25); k.metal(0, 3100, 0.18, 0.25); } },
    kunaiHit: { dur: 0.2, vol: 0.6, make: (k) => { k.metal(0, 1750, 0.17, 0.5); k.noise(0, 0.05, 0.9, 'bandpass', 2400, 900); k.thump(0, 0.4, 170, 0.09); } },
  },
  the_anh: {
    // Tạ đòn: bánh tạ va nhau, nâng rồi hạ hai lần trong 1,5 giây
    q: { dur: 1.45, vol: 0.65, make: (k) => { for (const t of [0, 0.62, 1.22]) { k.metal(t, 410, 0.3, 0.6); k.noise(t, 0.05, 0.6, 'bandpass', 1900); k.thump(t, 0.4, 120, 0.12); } for (const t of [0.2, 0.82]) k.voice(t, 0.34, 0.5, [[0, 105], [1, 150]], [[[0, 480], [1, 640]], [[0, 1050], [1, 1200]]], { rough: 0.5 }); } },
    // Hóa to: gồng và hét
    flex: { dur: 0.95, vol: 0.95, make: (k) => { k.voice(0, 0.85, 0.9, [[0, 95], [0.35, 165], [1, 80]], [[[0, 500], [0.3, 760], [1, 480]], [[0, 1100], [0.3, 1350], [1, 950]]], { rough: 0.7, trem: 28, depth: 0.5 }); k.thump(0, 0.8, 90, 0.4); } },
    pulse: { dur: 0.32, vol: 0.5, make: (k) => { k.thump(0, 1, 88, 0.28); k.noise(0, 0.2, 0.25, 'lowpass', 500, 120); } },
    // Xe SH: đề nổ rồi lên ga, sang số, 3 giây
    engine: { dur: 3.05, vol: 0.6, make: (k) => {
      k.grains(0, 0.2, 7, 0.5, 900, 2, 0.03);
      for (const [t, d, a, b] of [[0.12, 0.8, 62, 128], [0.88, 0.95, 86, 150], [1.8, 1.25, 104, 172]]) {
        k.tone(t, a, b, d, 0.6, 'sawtooth', 0.05, 0.85);
        k.tone(t, a * 0.5, b * 0.5, d, 0.7, 'square', 0.05, 0.85);
        k.noise(t, d, 0.35, 'lowpass', 500, 1300, 1, 0.08, 0.85);
      }
    } },
    // Phanh cháy lốp, xoay một vòng rồi đập đất
    spin: { dur: 0.75, vol: 1, make: (k) => { k.tone(0, 1250, 860, 0.36, 0.3, 'sawtooth', 0.03, 0.7); k.noise(0, 0.4, 0.8, 'bandpass', 2300, 1300, 6, 0.03, 0.7); k.thump(0.02, 0.9, 100, 0.35); k.metal(0.04, 300, 0.4, 0.35); } },
    // Tụ lực 1 giây, dâng dần
    charge: { dur: 1, vol: 0.65, make: (k) => { k.tone(0, 55, 190, 0.98, 0.7, 'sawtooth', 0.8); k.tone(0, 110, 385, 0.98, 0.3, 'triangle', 0.85); k.noise(0, 0.98, 0.5, 'bandpass', 250, 1700, 1.5, 0.85); } },
    throw: { dur: 0.7, vol: 1.1, make: (k) => { k.voice(0, 0.3, 0.6, [[0, 170], [1, 100]], [[[0, 720], [1, 520]], [[0, 1250], [1, 1000]]], { rough: 0.6, a: 0.01 }); k.thump(0, 0.9, 120, 0.35); k.whoosh(0.04, 0.6, 0.8, 300, 1900, 1.2, 0.3); } },
  },
  dung: {
    // Vẩy gậy bật ra, còi hụ ngắn
    q: { dur: 0.8, vol: 0.7, make: (k) => { for (const t of [0, 0.05, 0.1]) { k.noise(t, 0.03, 0.8, 'bandpass', 2600 + t * 9000); k.metal(t, 1500, 0.08, 0.3); } k.tone(0.18, 640, 960, 0.28, 0.28, 'triangle', 0.03, 0.8); k.tone(0.46, 960, 640, 0.3, 0.28, 'triangle', 0.03, 0.7); } },
    fan: { dur: 0.26, vol: 0.55, make: (k) => { k.whoosh(0, 0.18, 0.7, 500, 2300, 1.6, 0.5); k.thump(0.08, 0.6, 190, 0.1); k.noise(0.08, 0.04, 0.6, 'bandpass', 1500); } },
    // Quay xích lấy đà
    spin: { dur: 0.32, vol: 0.55, make: (k) => { k.grains(0, 0.3, 16, 0.9, 3400, 8, 0.03); k.whoosh(0, 0.16, 0.4, 400, 1100); k.whoosh(0.15, 0.17, 0.5, 450, 1500); } },
    chain: { dur: 0.5, vol: 0.8, make: (k) => { k.whoosh(0, 0.3, 0.6, 500, 2600, 1.4, 0.3); for (let i = 0; i < 12; i++) k.metal(i * 0.032, 1900 + (i % 4) * 260, 0.07, 0.35); } },
    // Ném còng tay
    r: { dur: 0.5, vol: 0.75, make: (k) => { k.whoosh(0, 0.32, 0.5, 700, 3000, 1.6, 0.35); k.metal(0, 2300, 0.2, 0.4); k.metal(0.09, 2750, 0.2, 0.35); for (let i = 0; i < 5; i++) k.noise(0.2 + i * 0.03, 0.012, 0.7, 'bandpass', 3800, 3800, 4, 0.001); } },
    // Cửa tù sập
    prison: { dur: 1.5, vol: 1.1, make: (k) => { k.noise(0, 0.22, 0.4, 'bandpass', 700, 1100, 3, 0.1); k.metal(0.2, 175, 1.25, 1); k.metal(0.2, 262, 0.9, 0.5); k.thump(0.2, 1, 85, 0.5); k.metal(0.42, 900, 0.18, 0.4); k.noise(0.42, 0.03, 0.8, 'bandpass', 2200); } },
    release: { dur: 0.7, vol: 0.6, make: (k) => { k.metal(0, 820, 0.2, 0.5); k.noise(0.08, 0.5, 0.4, 'bandpass', 1300, 520, 4, 0.1); } },
  },
  minh: {
    // Nút bơm kim tiêm bật rồi thuốc phụt đi
    q: { dur: 0.45, vol: 0.7, make: (k) => { k.tone(0, 260, 720, 0.07, 0.8, 'sine'); k.noise(0.05, 0.34, 0.5, 'bandpass', 3800, 1500, 2.5, 0.02); for (let i = 0; i < 4; i++) k.tone(0.1 + i * 0.06, 900 + i * 130, 1500 + i * 130, 0.045, 0.2); } },
    e: { dur: 0.45, vol: 0.65, make: (k) => { k.tone(0, 210, 640, 0.32, 0.6, 'triangle', 0.01); k.whoosh(0, 0.42, 0.5, 500, 2300, 1.4, 0.4); } },
    land: { dur: 0.8, vol: 0.75, make: (k) => { k.thump(0, 0.7, 140, 0.2); k.ting(0.05, 659, 0.35, 0.5); k.ting(0.12, 988, 0.3, 0.5); k.ting(0.19, 1319, 0.25, 0.55); k.noise(0.05, 0.6, 0.12, 'highpass', 4500, 8000, 0.7, 0.1); } },
    // Máy đo nhịp tim hai tiếng "bíp" trên nền ấm
    r: { dur: 1.3, vol: 0.7, make: (k) => { k.tone(0, 1000, 1000, 0.11, 0.45, 'sine', 0.005, 0.8); k.tone(0.32, 1000, 1000, 0.11, 0.45, 'sine', 0.005, 0.8); k.chord(0, [262, 330, 392, 523], 1.25, 0.8, 'triangle', 0.35); k.noise(0, 1.1, 0.08, 'highpass', 5000, 7000, 0.7, 0.4); } },
  },
  minh_anh: {
    // Dung dịch sủi 0,7 giây, bọt nổi nhanh dần
    q: { dur: 0.72, vol: 0.55, make: (k) => { for (let i = 0; i < 14; i++) { const t = 0.68 * Math.pow(i / 14, 0.75); const f = 330 + Math.random() * 420 + i * 25; k.tone(t, f, f * 1.9, 0.055, 0.5, 'sine', 0.008); } k.noise(0, 0.7, 0.12, 'highpass', 4500, 7000, 0.7, 0.4); } },
    splash: { dur: 0.65, vol: 0.9, make: (k) => { k.noise(0, 0.3, 0.9, 'lowpass', 3800, 420, 1.2); k.thump(0, 0.7, 150, 0.18); k.grains(0.08, 0.5, 16, 0.5, 1500, 5, 0.03, 1.5); for (let i = 0; i < 5; i++) k.tone(0.12 + i * 0.08, 900 - i * 90, 420, 0.05, 0.25); } },
    // Vợt vụt: gió lớn, dây vợt căng
    e: { dur: 0.55, vol: 1, make: (k) => { k.whoosh(0, 0.4, 1, 320, 2900, 1.1, 0.4); k.tone(0.13, 640, 590, 0.24, 0.5, 'triangle', 0.002); k.tone(0.13, 1290, 1180, 0.15, 0.3, 'triangle', 0.002); k.noise(0.13, 0.04, 0.8, 'bandpass', 1900); } },
    // Dê kêu, rồi khán đài reo suốt 4 giây
    r: { dur: 4, vol: 0.7, make: (k) => {
      k.voice(0, 0.75, 1.5, [[0, 330], [0.25, 400], [1, 300]], [[[0, 750], [1, 680]], [[0, 1750], [1, 1550]]], { trem: 9, depth: 0.85, a: 0.03 });
      k.noise(0.25, 3.7, 0.5, 'bandpass', 620, 900, 0.7, 0.7, 0.8);
      k.noise(0.25, 3.7, 0.22, 'bandpass', 1700, 1400, 1, 1, 0.8);
      for (let i = 0; i < 6; i++) k.voice(0.5 + i * 0.5, 0.8, 0.14, [[0, 190 + i * 14], [1, 240 + i * 10]], [[[0, 560], [1, 680]], [[0, 980], [1, 1150]]], { a: 0.25 });
    } },
    // Một chiếc cúp rơi xuống
    cup: { dur: 0.35, vol: 0.3, make: (k) => { k.metal(0, 1180, 0.32, 0.6); k.ting(0, 1760, 0.25, 0.25); k.thump(0, 0.3, 200, 0.07); } },
  },
  dat_trinh: {
    // Gậy quét trọn vòng
    q: { dur: 0.5, vol: 0.85, make: (k) => { k.whoosh(0, 0.24, 0.7, 260, 1300, 1.5, 0.6); k.whoosh(0.15, 0.3, 0.9, 300, 1900, 1.5, 0.45); k.noise(0.3, 0.03, 0.7, 'bandpass', 1100, 1100, 3); k.tone(0.3, 430, 300, 0.08, 0.6, 'triangle', 0.002); } },
    // Chọc bi số 8 rồi bi lăn
    e: { dur: 0.95, vol: 0.7, make: (k) => { k.tone(0, 520, 400, 0.06, 0.6, 'triangle', 0.002); k.click(0.02, 0.9, 2200); k.noise(0.05, 0.85, 0.35, 'bandpass', 330, 210, 3, 0.05, 0.6); k.grains(0.08, 0.75, 14, 0.18, 700, 4, 0.03); } },
    e2: { dur: 0.45, vol: 0.85, make: (k) => { k.tone(0, 1500, 180, 0.13, 0.5, 'sine'); k.click(0.1, 0.8, 1900); k.thump(0.1, 0.9, 120, 0.28); } },
    // R: thức 1 vụt ngang, thức 2 chọc thẳng, thức 3 trải nỉ và khai cuộc
    r1: { dur: 0.6, vol: 1, make: (k) => { k.whoosh(0, 0.42, 1, 180, 1200, 1.2, 0.4); k.thump(0.13, 0.9, 115, 0.32); k.tone(0.13, 330, 210, 0.13, 0.6, 'triangle', 0.002); } },
    r2: { dur: 0.42, vol: 0.95, make: (k) => { k.whoosh(0, 0.24, 0.9, 700, 4300, 1.6, 0.75); k.click(0.17, 0.8, 1700); k.thump(0.17, 0.7, 160, 0.18); } },
    felt: { dur: 0.34, vol: 0.5, make: (k) => { k.noise(0, 0.32, 0.9, 'bandpass', 900, 2600, 1.2, 0.12); k.thump(0, 0.4, 100, 0.12); } },
    r3: { dur: 0.75, vol: 1, make: (k) => { k.click(0, 1, 2100); k.thump(0, 0.6, 180, 0.12); for (let i = 0; i < 13; i++) k.click(0.02 + 0.5 * Math.pow(i / 13, 1.7), 0.7 - i * 0.04, 2050 + Math.random() * 900); } },
    hit: { dur: 0.09, vol: 0.6, make: (k) => { k.click(0, 1, 2350); k.thump(0, 0.3, 210, 0.06); } },
  },
  dang: {
    // Đấm ngực ba cái rồi gầm, chuông võ đài
    q: { dur: 1, vol: 0.95, make: (k) => { for (const t of [0, 0.11, 0.22]) k.thump(t, 0.9, 125, 0.13); k.voice(0.26, 0.6, 0.9, [[0, 120], [0.3, 185], [1, 95]], [[[0, 560], [0.3, 780], [1, 520]], [[0, 1150], [0.3, 1300], [1, 1000]]], { rough: 0.8 }); k.metal(0.3, 1050, 0.68, 0.4); } },
    dash: { dur: 0.3, vol: 0.65, make: (k) => { k.whoosh(0, 0.28, 0.9, 400, 2100, 1.3, 0.4); k.noise(0, 0.05, 0.5, 'lowpass', 900); } },
    hit: { dur: 0.35, vol: 1, make: (k) => { k.thump(0, 1, 165, 0.24); k.noise(0, 0.07, 1, 'bandpass', 1100, 600, 0.9); k.noise(0.01, 0.13, 0.3, 'lowpass', 2600, 500); } },
    miss: { dur: 0.3, vol: 0.45, make: (k) => { k.whoosh(0, 0.18, 0.8, 500, 1500, 1.4, 0.35); k.grains(0.14, 0.13, 6, 0.4, 700, 2, 0.03); } },
    // R: đập hai găng, bốn cú đấm nhanh, cú móc kết liễu
    clap: { dur: 0.3, vol: 0.85, make: (k) => { k.noise(0, 0.05, 1, 'bandpass', 900, 700, 1); k.thump(0, 0.8, 210, 0.15); k.noise(0.02, 0.22, 0.25, 'lowpass', 1500, 300); } },
    jab: { dur: 0.17, vol: 0.75, make: (k) => { k.noise(0, 0.045, 1, 'bandpass', 1500, 850, 1); k.thump(0, 0.8, 200, 0.12); } },
    upper: { dur: 0.8, vol: 1.15, make: (k) => { k.thump(0, 1, 135, 0.5); k.noise(0, 0.12, 1, 'bandpass', 1000, 420, 0.8); k.noise(0.02, 0.6, 0.45, 'lowpass', 1900, 140); k.metal(0.02, 1050, 0.7, 0.3); } },
    // Nội tại Máu Nóng: hai nhịp tim
    blood: { dur: 0.95, vol: 0.8, make: (k) => { for (const t of [0, 0.17, 0.52, 0.69]) k.thump(t, t === 0 || t === 0.52 ? 1 : 0.65, 78, 0.22); k.tone(0, 90, 210, 0.9, 0.25, 'sawtooth', 0.6); } },
  },
  vanh: {
    // Ba nhát cào, cao dần (cao độ do nơi phát chỉnh theo nhát thứ mấy)
    claw: { dur: 0.2, vol: 0.75, make: (k) => { for (const t of [0, 0.022, 0.044]) k.noise(t, 0.11, 0.7, 'bandpass', 5200, 1900, 3.5, 0.008); k.whoosh(0, 0.16, 0.4, 900, 2900); } },
    catClaw: { dur: 0.26, vol: 0.45, make: (k) => { k.noise(0, 0.09, 0.7, 'bandpass', 6400, 2900, 4, 0.006); k.meow(0.02, 0.22, 0.6, 880); } },
    // Lao đi, mèo kêu một tiếng ở lại
    e: { dur: 0.7, vol: 0.75, make: (k) => { k.whoosh(0, 0.28, 0.9, 500, 3200, 1.3, 0.3); k.meow(0.14, 0.5, 1.1, 600); } },
    // Lao về, mèo gừ đáp lại
    back: { dur: 0.6, vol: 0.7, make: (k) => { k.whoosh(0, 0.32, 0.9, 700, 3600, 1.3, 0.65); k.voice(0.22, 0.34, 1, [[0, 520], [0.6, 900], [1, 980]], [[[0, 900], [1, 1500]], [[0, 2300], [1, 2700]]], { trem: 26, depth: 0.7 }); } },
    // Mèo lên cơn: gào dài, khàn
    r: { dur: 1.15, vol: 0.95, make: (k) => { k.voice(0, 1.05, 1.2, [[0, 420], [0.25, 860], [0.7, 980], [1, 520]], [[[0, 800], [0.4, 1450], [1, 850]], [[0, 2100], [0.4, 2800], [1, 2200]]], { trem: 17, depth: 0.45, rough: 0.35 }); k.noise(0.05, 0.8, 0.35, 'highpass', 3600, 5200, 0.8, 0.15); k.thump(0, 0.6, 105, 0.3); } },
  },
  kai: {
    // Lắc xúc xắc rồi ném
    q: { dur: 0.36, vol: 0.55, make: (k) => { k.grains(0, 0.18, 9, 1, 2400, 6, 0.018); k.whoosh(0.14, 0.2, 0.5, 600, 2100); } },
    land: { dur: 0.32, vol: 0.7, make: (k) => { for (const [t, v] of [[0, 1], [0.08, 0.7], [0.14, 0.5], [0.185, 0.35]]) { k.tone(t, 1050 - t * 900, 800, 0.035, v * 0.6, 'triangle', 0.001); k.noise(t, 0.018, v, 'bandpass', 2600, 2600, 3, 0.001); } } },
    // Kết quả xúc xắc: 1-3 trầm, 4-5 sáng hơn, 6 trúng lớn
    low: { dur: 0.45, vol: 0.75, make: (k) => { k.thump(0, 0.9, 130, 0.28); k.noise(0, 0.3, 0.6, 'lowpass', 1300, 220); k.tone(0.03, 262, 208, 0.3, 0.3, 'triangle'); } },
    mid: { dur: 0.6, vol: 0.85, make: (k) => { k.thump(0, 0.9, 125, 0.32); k.noise(0, 0.35, 0.6, 'lowpass', 1900, 260); k.ting(0.03, 523, 0.4, 0.4); k.ting(0.12, 659, 0.4, 0.45); } },
    six: { dur: 0.95, vol: 1.05, make: (k) => { k.thump(0, 1, 110, 0.45); k.noise(0, 0.45, 0.7, 'lowpass', 2800, 260); [784, 988, 1175, 1568].forEach((f, i) => k.ting(0.05 + i * 0.075, f, 0.5, 0.5)); k.grains(0.3, 0.55, 14, 0.35, 5200, 9, 0.03); } },
    // Xóc chồng phỉnh rồi lướt
    e: { dur: 0.42, vol: 0.65, make: (k) => { for (let i = 0; i < 9; i++) k.ting(i * 0.024, 2300 + (i % 3) * 330, 0.4, 0.06); k.whoosh(0.05, 0.34, 0.6, 500, 2600, 1.4, 0.35); } },
    triple: { dur: 0.4, vol: 0.7, make: (k) => { [1568, 1865, 2217].forEach((f, i) => k.ting(i * 0.045, f, 0.6, 0.25)); k.whoosh(0, 0.22, 0.4, 900, 3200); } },
    // Đẩy hết phỉnh lên bàn
    r: { dur: 0.95, vol: 0.85, make: (k) => { k.noise(0, 0.3, 0.45, 'bandpass', 1300, 2300, 1.5, 0.15); for (let i = 0; i < 16; i++) k.ting(0.1 + i * 0.018, 1900 + Math.random() * 900, 0.3, 0.06); k.thump(0.4, 0.8, 95, 0.4); k.chord(0.4, [147, 175, 220], 0.52, 0.8, 'triangle', 0.02); } },
    win: { dur: 1.35, vol: 0.95, make: (k) => { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => k.tone(i * 0.085, f, f, 0.13, 0.4, 'square', 0.004)); for (let i = 0; i < 20; i++) k.ting(0.45 + i * 0.042, 2100 + Math.random() * 1500, 0.3, 0.12); } },
    lose: { dur: 0.95, vol: 0.65, make: (k) => { [392, 370, 349, 294].forEach((f, i) => k.tone(i * 0.17, f, i === 3 ? f * 0.86 : f, i === 3 ? 0.42 : 0.16, 0.5, 'triangle', 0.012, 0.6)); } },
  },
};

const LOUD = 0.16; // độ to chung (RMS của đoạn 50 ms to nhất) trước khi nhân vol
const PEAK = 0.95;

/** Dựng một công thức thành AudioBuffer đã cân độ to. */
export async function renderSound({ dur, vol, make }) {
  const ctx = new OfflineAudioContext(1, Math.ceil((dur + 0.02) * RATE), RATE);
  make(new Kit(ctx, ctx.destination));
  const buf = await ctx.startRendering();
  const d = buf.getChannelData(0);
  const win = Math.round(RATE * 0.05);
  let peak = 0;
  let loud = 0;
  for (let i = 0; i < d.length; i += win) {
    let sum = 0;
    const end = Math.min(d.length, i + win);
    for (let j = i; j < end; j++) { sum += d[j] * d[j]; peak = Math.max(peak, Math.abs(d[j])); }
    loud = Math.max(loud, Math.sqrt(sum / win));
  }
  const k = Math.min((LOUD * vol) / Math.max(loud, 1e-6), PEAK / Math.max(peak, 1e-6));
  const fade = Math.round(RATE * 0.012); // cuối tiếng tắt êm, không lụp bụp
  for (let i = 0; i < d.length; i++) d[i] *= k * Math.min(1, (d.length - i) / fade);
  return buf;
}
