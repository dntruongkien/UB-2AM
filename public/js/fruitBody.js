import * as THREE from 'three';
import { BodyAnimator } from './fpsBodyAnim.js';
import { U, buildHeroAvatar } from './fpsHero.js';
import { updateHeroMesh } from './animator.js';

// Người chơi trong chế độ Trái Lạ: cùng nhân vật dáng thon với VALORANT nhưng tay không.
// Chân, đầu, ngã do BodyAnimator lo; file này thay phần tay: vung khi chạy, đấm, tung chiêu.
// Toạ độ bàn tay: x trước, y lên, z phải (mét), gốc giữa hai vai.

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), ZAX = V(0, 0, 1);
const lerp = THREE.MathUtils.lerp;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (v) => { const t = clamp01(v); return t * t * (3 - 2 * t); };
const twist = (q) => 2 * Math.atan2(q.z, q.w); // góc đưa chân ra trước/sau
const NO_GUN = () => null;

// Mỗi đòn đấm: tay nào, chỗ bàn tay lúc duỗi hết
const PUNCHES = [
  { side: 1, to: [0.58, 0.03, 0.02] },
  { side: -1, to: [0.58, 0.03, -0.02] },
  { side: 1, to: [0.50, 0.08, -0.16] },
  { side: -1, to: [0.52, 0.26, 0.02] },
];
export const PUNCH_TIME = 0.34;
// Tư thế ra chiêu: [phải lúc gồng, trái lúc gồng, phải lúc tung, trái lúc tung], giây gồng, giây cả động tác
const CASTS = {
  Z: { pose: [[-0.02, -0.10, 0.36], [0.30, -0.08, -0.16], [0.58, 0.02, 0.06], [0.05, -0.22, -0.30]], wind: 0.10, time: 0.42 },
  X: { pose: [[0.12, 0.50, 0.20], [0.12, 0.10, -0.30], [0.50, -0.22, 0.10], [0.02, -0.30, -0.36]], wind: 0.20, time: 0.62 },
  C: { pose: [[-0.10, -0.30, 0.34], [-0.10, -0.30, -0.34], [-0.34, -0.26, 0.34], [-0.34, -0.26, -0.34]], wind: 0.05, time: 0.42 },
  V: { pose: [[0.22, 0.44, 0.16], [0.22, 0.44, -0.16], [0.30, 0.02, 0.50], [0.30, 0.02, -0.50]], wind: 0.38, time: 0.95 },
};

class FistAnimator extends BodyAnimator {
  constructor(model) {
    super(model, NO_GUN, null);
    this.gun.visible = false;
    this.update = (fake, t) => updateHeroMesh(this.mesh, fake, t);
    this.punch = 9; this.punchI = 0; this.cast = null; this.castT = 9;
  }

  hit(i) { this.punch = 0; this.punchI = i % PUNCHES.length; this.cast = null; }
  skill(k) { this.cast = CASTS[k]; this.castT = 0; }

  _armsSlim(st, now, limp) {
    const { head, arms } = this.slim, ud = this.mesh.userData, B = ud.bodyGroup;
    const Bi = this.q.copy(B.quaternion).invert();
    const look = Math.max(-0.7, Math.min(0.7, this.pitch)) * (1 - limp);
    this.aim.copy(Bi).multiply(this.q1.setFromAxisAngle(UP, -st.face));
    head.quaternion.copy(this.aim).multiply(this.q2.setFromAxisAngle(ZAX, look * 0.6));
    if (limp) head.quaternion.slerp(this.q1.setFromEuler(this.e.set(0.2, 0.5, 0.5)), limp);
    const at = (x, y, z) => V(x * U, y * U, z * U).applyQuaternion(this.aim).add(this.sh ||= V(arms[0].home.x, arms[0].home.y, 0));

    // Đứng: buông tay. Chạy: khuỷu gập, tay vung ngược chân
    const run = clamp01(st.move), air = this.air, breathe = Math.sin(now * 2.1) * 0.008;
    const swing = (leg) => Math.max(-0.75, Math.min(0.75, twist(leg.quaternion))) * run;
    const want = [ud.leftLeg, ud.rightLeg].map((leg, i) => {
      const s = i ? -1 : 1, a = swing(leg);
      const p = [lerp(0.05, 0.12 + a * 0.52, run), lerp(-0.54 + breathe, -0.34 + Math.max(0, a) * 0.36, run), s * lerp(0.335, 0.27 - Math.max(0, a) * 0.10, run)];
      return [lerp(p[0], 0.06, air), lerp(p[1], -0.10, air), lerp(p[2], s * 0.52, air)];
    });
    const mix = (i, to, k) => { for (let j = 0; j < 3; j++) want[i][j] = lerp(want[i][j], to[j], k); };

    this.punch += this.dt; this.castT += this.dt;
    if (this.punch < 1.1) { // thủ thế rồi tung đấm
      const guard = 1 - smooth((this.punch - 0.75) / 0.35), k = this.punch / PUNCH_TIME, d = PUNCHES[this.punchI];
      mix(0, [0.26, -0.06, 0.17], guard); mix(1, [0.30, -0.04, -0.15], guard);
      const out = k < 0.35 ? smooth(k / 0.35) : 1 - smooth((k - 0.45) / 0.55);
      mix(d.side > 0 ? 0 : 1, d.to, out);
    }
    if (this.cast && this.castT < this.cast.time + 0.2) {
      const { pose, wind, time } = this.cast, t = this.castT, go = smooth((t - wind) / 0.10), k = Math.min(smooth(t / 0.06), 1 - smooth((t - time) / 0.2));
      for (let i = 0; i < 2; i++) mix(i, pose[i].map((v, j) => lerp(v, pose[i + 2][j], go)), k);
    }
    const hands = [at(...want[0]), at(...want[1])];
    if (limp) { hands[0].lerp(this.c.set(0.10, 0.98, 0.62).multiplyScalar(U), limp); hands[1].lerp(this.c.set(0.16, 1.05, -0.60).multiplyScalar(U), limp); }
    arms.forEach((A) => this._bend(A, hands[A.side > 0 ? 0 : 1], 0));
  }

  place(x, y, z, s, now, dt) { this.dt = dt; super.place(x, y, z, s, now, dt); this.gun.visible = false; }
}

/** Một người chơi trong cảnh: mô hình, hoạt ảnh. */
export class FruitBody {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.hero = null;
  }

  setHero(id, cfg) {
    if (id === this.hero || !cfg) return;
    this.hero = id;
    this._drop();
    this.model = buildHeroAvatar(id, cfg, 'def');
    this.group.add(this.model);
    this.anim = new FistAnimator(this.model);
    this.mats = new Set();
    this.model.traverse((o) => { if (o.isMesh && o.material.emissive && !o.material.map) this.mats.add(o.material); });
    this.base = [...this.mats].map((m) => m.emissive.clone());
  }

  /** s: { yaw, pitch, alive, hp } */
  place(x, y, z, s, now, dt) {
    this.group.position.set(x, y, z);
    this.group.rotation.y = s.yaw;
    this.anim?.place(x, y, z, s, now, dt);
    this.flash = Math.max(0, (this.flash || 0) - dt * 5);
    const st = s.stun ? 0x24506e : s.burn ? 0x5a2408 : 0;
    const key = st + this.flash;
    if (key !== this.tintKey) {
      this.tintKey = key;
      let i = 0;
      for (const m of this.mats || []) { m.emissive.copy(this.base[i++]); if (st) m.emissive.add(TINT.setHex(st)); if (this.flash) m.emissive.add(TINT.setRGB(0.45, 0.06, 0.04).multiplyScalar(this.flash)); }
    }
  }

  _drop() {
    if (!this.model) return;
    this.group.remove(this.model);
    this.model.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    this.model = null;
  }

  dispose() { this._drop(); this.scene.remove(this.group); }
}
const TINT = new THREE.Color();
