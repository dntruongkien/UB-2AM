// Động tác: đọc trạng thái người chơi trong sim rồi đặt tay, chân, thân cho nhân vật chung.
// Hệ riêng của nhân vật: -z là phía trước mặt, +x là bên phải.
import { TUNE, MOVES } from './sim.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
export const SCALE = 1.06;

export class Anim {
  constructor() { this.ph = Math.random() * 6; this.lx = 0; this.lz = 0; this.s = null; this.act = ''; this.land = 0; }

  /** p: người chơi. ball: tọa độ bóng nếu đang cầm (theo thế giới). o: { live, guard, win, lose, up } */
  pose(p, dt, ball, o) {
    const cs = Math.cos(p.face), sn = Math.sin(p.face), toL = (x, z) => [x * cs - z * sn, x * sn + z * cs];
    const [vx, vz] = toL(p.vx, p.vz), k = 1 - Math.exp(-dt * 14);
    this.lx += (vx - this.lx) * k; this.lz += (vz - this.lz) * k;
    const sp = Math.hypot(this.lx, this.lz), run = clamp(sp / 4.5, 0, 1), t = p.t, act = p.act, air = p.y > 0.02;
    const cadence = 1.5 + sp * 0.26; if (sp > 0.25) this.ph += dt * cadence * Math.PI * 1.55; else this.ph += (Math.round(this.ph / Math.PI) * Math.PI - this.ph) * k;
    const now = performance.now() / 1000 + p.i;

    // ---- Dáng cơ bản: chạy, kèm người, đứng ----
    let crouch = 0.05 + run * 0.05, lean = [this.lx * 0.022, 1, -0.05 + this.lz * 0.026], twist = Math.sin(this.ph) * 0.16 * run, wide = 0.13 - run * 0.03, pitch = 0.02, yaw = 0;
    const sw = Math.sin(this.ph) * (0.12 + 0.2 * run) * Math.min(1, sp);
    let R = [0.27, 1.02 + 0.14 * run, -0.08 - run * 0.1 + sw * 1.1], L = [-0.27, 1.02 + 0.14 * run, -0.08 - run * 0.1 - sw * 1.1];
    let palms = [null, null], rate = 15;
    if (o.guard && !air) {
      crouch = 0.2; wide = 0.27; lean[2] -= 0.14; const b = Math.sin(now * 7) * 0.02;
      R = [0.56, 1.14 + b, -0.34]; L = [-0.56, 1.2 - b, -0.34]; twist *= 0.4;
      if (o.contest) { R = [0.26, 1.98, -0.34]; crouch = 0.08; }
    }
    if (p.setScreen) { crouch = 0.1; wide = 0.27; R = [0.12, 1.12, -0.24]; L = [-0.12, 1.02, -0.24]; }
    if (p.wantBall > o.time) { R = [0.42, 1.95, -0.15]; }

    // ---- Chân ----
    const feet = [1, -1].map((s) => {
      const f = this.ph + (s < 0 ? Math.PI : 0), c = Math.sin(f), up = Math.max(0, Math.cos(f)), st = Math.min(0.48, sp * 0.085);
      const ux = sp > 0.1 ? this.lx / sp : 0, uz = sp > 0.1 ? this.lz / sp : 0;
      return { p: [s * wide + ux * c * st, up * (0.05 + 0.22 * run) * Math.min(1, sp), 0.02 + uz * c * st + s * 0.03], pitch: up * 0.55 * run, yaw: -s * (o.guard ? 0.4 : 0.14) };
    });
    let pel = [0, 0.93 - crouch + Math.abs(Math.cos(this.ph)) * 0.035 * run, 0];
    if (sp < 0.3) pel[1] += Math.sin(now * 2.6) * 0.006;

    // ---- Trên không ----
    if (air || act === 'layup' || act === 'dunk' || act === 'oop') {
      const tuck = clamp(p.y * 1.3, 0, 1);
      if (air) { feet[0] = { p: [0.13, -0.02 + 0.12 * tuck, 0.16 * tuck], pitch: 0.55, yaw: -0.1 }; feet[1] = { p: [-0.13, 0.04 * tuck, 0.05], pitch: 0.6, yaw: 0.1 }; }
    }

    // ---- Động tác riêng ----
    if (ball) {
      const [bx, bz] = toL(ball.x - p.x, ball.z - p.z), B = [bx / SCALE, (ball.y - p.y) / SCALE, bz / SCALE];
      if (act === 'shot' || act === 'fake' || !o.live || act === 'jump' || act === 'land') {
        R = [B[0] + 0.05, B[1] - 0.05, B[2] + 0.12]; L = [B[0] - 0.13, B[1], B[2] + 0.02]; palms = [[-0.2, 0.4, -1], [1, 0.1, -0.1]]; rate = 60;
        if (act === 'shot' || act === 'fake') { const q = act === 'fake' ? Math.sin(clamp(t / 0.3, 0, 1) * Math.PI) * 0.6 : ease(t / TUNE.gather); crouch = act === 'fake' ? 0.17 : 0.2 * (1 - clamp((t - 0.1) / 0.14, 0, 1)) + 0.02; pel[1] = 0.93 - crouch; twist = -0.12 * q; lean = [0, 1, air ? 0.03 : -0.08]; pitch = -0.18; wide = 0.14; }
      } else if (act === 'layup' || act === 'dunk') {
        const s = p.hand > 0 ? 0 : 1, H = [R, L]; H[s] = [B[0], B[1] - (act === 'dunk' ? -0.06 : 0.12), B[2] + 0.03]; H[1 - s] = act === 'dunk' ? [s ? 0.4 : -0.4, 1.35, -0.12] : [s ? 0.2 : -0.2, 1.4, -0.32];
        [R, L] = H; palms[s] = act === 'dunk' ? [0, -0.9, -0.4] : [0, 1, -0.2]; rate = 60; lean = [0, 1, -0.1]; pitch = -0.3; twist = (s ? 0.35 : -0.35);
        if (air) { feet[s] = { p: [s ? -0.12 : 0.12, act === 'dunk' ? 0.3 : 0.42, act === 'dunk' ? 0.22 : -0.2], pitch: act === 'dunk' ? 0.9 : 0.15, yaw: 0 }; feet[1 - s] = { p: [s ? 0.12 : -0.12, act === 'dunk' ? 0.22 : 0, act === 'dunk' ? 0.32 : 0.14], pitch: 0.8, yaw: 0 }; }
      } else {                                         // dẫn bóng: tay đón bóng ở trên, bóng thấp thì tay treo ngang hông
        const s = act === 'cross' ? ((t < 0.1) === (p.side > 0) ? 1 : 0) : p.hand > 0 ? 0 : 1, H = [R, L];
        const y = Math.max(B[1] + 0.13, 0.7); H[s] = [B[0], y, B[2] + 0.02]; H[1 - s] = [s ? 0.42 : -0.42, 1.12, -0.24]; palms[s] = [0, -1, 0]; [R, L] = H; rate = 34;
        crouch = 0.12 + run * 0.03; pel[1] = 0.93 - crouch + Math.abs(Math.cos(this.ph)) * 0.03 * run; lean[2] -= 0.1; twist = (s ? 0.18 : -0.18) + twist * 0.5;
        if (MOVES[act]) { crouch = 0.24; pel[1] = 0.93 - crouch; lean = [this.lx * 0.045, 1, act === 'step' ? 0.16 : -0.24]; if (act === 'hesi') { crouch = 0.05; pel[1] = 0.89; lean = [0, 1, 0.05]; pitch = -0.15; } }
      }
    } else {
      if (act === 'jump' || (act === 'oop' && air)) {
        const q = clamp((t - 0.02) / 0.16, 0, 1); R = mix(R, [0.17, 2.03, -0.3], q); L = mix(L, [-0.17, o.two ? 2.03 : 1.75, -0.28], q); lean = [0, 1, -0.05]; pitch = -0.3; rate = 24;
        if (!air) { crouch = 0.24; pel[1] = 0.93 - crouch; }
      }
      if (act === 'steal') { const q = Math.sin(clamp(t / 0.3, 0, 1) * Math.PI); R = [0.12, 1 - 0.2 * q, -0.3 - 0.36 * q]; crouch = 0.26; pel = [0, 0.67, -0.1 * q]; lean = [0, 1, -0.35]; rate = 30; palms[0] = [-1, 0, -0.3]; }
      if (act === 'shot' && p.done) { R = [0.14, 2.0, -0.4]; L = [-0.2, 1.72, -0.34]; palms[0] = [0, -1, -0.3]; pitch = -0.22; lean = [0, 1, 0.02]; rate = 26; }
      if (act === 'layup' && p.done) { R = [0.12, 2.0, -0.34]; pitch = -0.3; }
      if (act === 'dunk' && p.done) { const g = t < TUNE.dunk + 0.28; R = g ? [0.14, 2.06, -0.34] : [0.3, 1.7, -0.3]; L = g ? [-0.12, 2.04, -0.34] : [-0.3, 1.6, -0.3]; const w = Math.sin((t - TUNE.dunk) * 12) * 0.2; feet[0] = { p: [0.13, 0.12, 0.25 - w], pitch: 0.9, yaw: 0 }; feet[1] = { p: [-0.13, 0.2, 0.3 - w], pitch: 0.9, yaw: 0 }; pitch = 0.1; rate = 30; }
      if (p.throwT > 0) { const q = Math.sin(clamp(1 - p.throwT / 0.28, 0, 1) * Math.PI); R = [0.12, 1.36, -0.24 - 0.38 * q]; L = [-0.12, 1.36, -0.24 - 0.38 * q]; lean[2] -= 0.16 * q; rate = 40; }
      if (o.catching && !air) { R = [0.13, 1.3, -0.42]; L = [-0.13, 1.3, -0.42]; palms = [[-0.3, 0, -1], [0.3, 0, -1]]; }
    }
    if (act === 'stun') {
      const q = Math.sin(clamp(t / TUNE.ankle, 0, 1) * Math.PI), w = Math.sin(t * 22) * 0.12 * q; pel = [w * 0.5, 0.9 - 0.42 * q, 0.16 * q]; lean = [w, 1, 0.42 * q]; R = [0.6, 1.1 - 0.3 * q, 0.1]; L = [-0.6, 1.2 - 0.3 * q, 0.05]; feet[0] = { p: [0.3, 0, -0.34 * q], pitch: -0.3 * q, yaw: -0.5 }; feet[1] = { p: [-0.28, 0, 0.06], pitch: 0, yaw: 0.4 }; pitch = 0.2; rate = 22;
    }
    if (act === 'land' && !ball) { pel[1] = 0.93 - 0.17 * Math.sin(clamp(t / 0.13, 0, 1) * Math.PI); }
    if (o.win && !ball && !air) { const j = Math.abs(Math.sin(now * 6.5)); pel[1] = 0.88 + j * 0.05; R = [0.3, 1.9 + j * 0.12, -0.08]; L = o.hero ? [-0.32, 1.85 + j * 0.12, -0.06] : [-0.26, 1.1, -0.2]; pitch = -0.2; }
    if (o.lose && !air) { lean = [0, 1, -0.3]; R = [0.2, 0.72, -0.2]; L = [-0.2, 0.72, -0.2]; pitch = 0.4; pel[1] = 0.86; }

    // ---- Làm mượt giữa các động tác ----
    const want = { pelvis: pel, lean, twist, head: { pitch, yaw }, hands: [R, L], feet };
    const S = this.s; if (!S) { this.s = want; return { ...want, palms }; }
    const q = 1 - Math.exp(-dt * rate), h = 1 - Math.exp(-dt * Math.max(rate, 18));
    S.pelvis = mix(S.pelvis, pel, 1 - Math.exp(-dt * 20)); S.lean = mix(S.lean, lean, 1 - Math.exp(-dt * 13)); S.twist += (twist - S.twist) * q;
    S.head.pitch += (pitch - S.head.pitch) * q; S.head.yaw += (yaw - S.head.yaw) * q;
    S.hands = [mix(S.hands[0], R, h), mix(S.hands[1], L, h)];
    const fk = 1 - Math.exp(-dt * 26);
    S.feet = S.feet.map((f, i) => ({ p: mix(f.p, feet[i].p, fk), pitch: f.pitch + (feet[i].pitch - f.pitch) * fk, yaw: f.yaw + (feet[i].yaw - f.yaw) * fk }));
    return { ...S, palms };
  }
}
