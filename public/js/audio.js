export class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.volume = 1; // 0..1, mọi tiếng trong ARAM đều đi qua master nên chỉ cần gọi setVolume()
  }

  _ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      // Giao tranh đông người thì nhiều tiếng chồng nhau: nén lại để không vỡ tiếng
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -12;
      limiter.ratio.value = 8;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.2;
      this.master.connect(limiter).connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _applyGain() {
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, Number(v) || 0));
    this._applyGain();
  }

  toggleMute() {
    this.muted = !this.muted;
    this._applyGain(); // tắt luôn cả tiếng đang kêu dở (vd. tiếng xe 3 giây)
    return this.muted;
  }

  playTone(freq, duration = 0.08, type = 'triangle', gainVal = 0.08) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(gainVal, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  }

  /** Phát một AudioBuffer dựng sẵn. Trả về nguồn để đổi độ to, hướng hoặc dừng giữa chừng. */
  playBuffer(buffer, { gain = 1, pan = 0, rate = 1 } = {}) {
    const ctx = this._ensureCtx();
    if (!ctx) return null;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gain;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    src.connect(g).connect(p).connect(this.master);
    src.start();
    const voice = {
      done: false,
      place: (vol, side) => {
        g.gain.setTargetAtTime(vol, ctx.currentTime, 0.05);
        p.pan.setTargetAtTime(side, ctx.currentTime, 0.05);
      },
      stop: (fade = 0.08) => {
        if (voice.done) return;
        g.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
        src.stop(ctx.currentTime + fade);
      },
    };
    src.onended = () => { voice.done = true; p.disconnect(); };
    return voice;
  }

  attack() { this.playTone(340, 0.06, 'triangle', 0.06); }
  levelUp() {
    this.playTone(523, 0.1, 'sine', 0.09);
    setTimeout(() => this.playTone(659, 0.12, 'sine', 0.09), 80);
    setTimeout(() => this.playTone(784, 0.18, 'sine', 0.09), 160);
  }
  explosion() { this.playTone(120, 0.25, 'sawtooth', 0.11); }
}
