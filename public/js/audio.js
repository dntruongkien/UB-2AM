export class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  _ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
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
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  }

  attack() { this.playTone(340, 0.06, 'triangle', 0.06); }
  skill() { this.playTone(520, 0.14, 'sawtooth', 0.07); }
  levelUp() {
    this.playTone(523, 0.1, 'sine', 0.09);
    setTimeout(() => this.playTone(659, 0.12, 'sine', 0.09), 80);
    setTimeout(() => this.playTone(784, 0.18, 'sine', 0.09), 160);
  }
  explosion() { this.playTone(120, 0.25, 'sawtooth', 0.11); }
}
