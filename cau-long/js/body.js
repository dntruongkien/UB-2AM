import * as THREE from '../vendor/three.module.min.js';
import { dress } from './human.js';

// Vận động viên dựng bằng hình khối, tay chân tính bằng IK hai khớp để mặt vợt chạm đúng quả cầu.
// Hệ trục riêng của người: -z là hướng về lưới, +x là bên tay phải (tay cầm vợt).

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const UPPER = 0.31, FORE = 0.29, THIGH = 0.46, SHIN = 0.46, RACKET = 0.52;
const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

function elbow(a, b, l1, l2, pole) {
  const d = b.clone().sub(a);
  let len = d.length();
  const max = l1 + l2 - 0.004;
  if (len > max) { b.copy(a).addScaledVector(d, max / len); len = max; }
  d.normalize();
  const c = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
  const h = Math.sqrt(Math.max(0, l1 * l1 - c * c));
  const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  return a.clone().addScaledVector(d, c).addScaledVector(side, h);
}

function limb(r1, r2, mat) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, 1, 12), mat);
  m.castShadow = true;
  return m;
}
function place(mesh, a, b) {
  const d = b.clone().sub(a), l = d.length() || 0.001;
  mesh.position.copy(a).addScaledVector(d, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, d.divideScalar(l));
  mesh.scale.set(1, l, 1);
}
function ball(r, mat) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat);
  m.castShadow = true;
  return m;
}

function jerseyTexture(color, trim, name, number) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const g = c.getContext('2d');
  const paint = () => {
    g.fillStyle = color; g.fillRect(0, 0, 1024, 512);
    g.fillStyle = trim;
    for (const x of [0, 512]) {                      // hai sườn áo
      g.beginPath(); g.moveTo(x + 205, 512); g.lineTo(x + 307, 512); g.lineTo(x + 268, 130); g.lineTo(x + 244, 130); g.fill();
    }
    g.fillStyle = '#f4f1ea'; g.textAlign = 'center';
    g.font = '76px Anton, sans-serif'; g.fillText(name.toUpperCase(), 512, 185);
    g.font = '190px Anton, sans-serif'; g.fillText(number, 512, 400);
  };
  paint();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  document.fonts?.load('76px Anton', name.toUpperCase() + 'A2').then(() => { paint(); t.needsUpdate = true; });
  return t;
}

function buildRacket(color) {
  const g = new THREE.Group();                       // gốc ở tay, đầu vợt theo +y
  const frame = new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a1b1f, roughness: 0.7 });
  const cyl = (r, h, y, m) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), m); o.position.y = y; o.castShadow = true; g.add(o); };
  cyl(0.016, 0.2, 0.02, dark);
  cyl(0.0055, 0.3, 0.26, frame);
  const head = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.0075, 8, 36), frame);
  head.scale.y = 1.24; head.position.y = RACKET; head.castShadow = true; g.add(head);
  const pts = [];
  for (let i = -5; i <= 5; i++) {
    const u = i / 6, w = Math.sqrt(1 - u * u);
    pts.push(V(u * 0.11, RACKET - w * 0.136, 0), V(u * 0.11, RACKET + w * 0.136, 0));
    pts.push(V(-w * 0.11, RACKET + u * 0.136, 0), V(w * 0.11, RACKET + u * 0.136, 0));
  }
  g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineBasicMaterial({ color: 0xe8e6dc, transparent: true, opacity: 0.6 })));
  return g;
}

const pose = (hand, dir) => ({ h: V(...hand), d: V(...dir).normalize() });
const READY = pose([0.27, 1.06, -0.4], [-0.2, 0.75, -0.6]);
const WIND = {
  over: pose([0.3, 1.66, 0.14], [0.05, -0.45, 0.85]),
  fore: pose([0.5, 1.0, 0.12], [0.5, -0.35, 0.6]),
  back: pose([-0.2, 1.15, -0.26], [-0.75, 0.35, 0.35]),
};
const FOLLOW = {
  over: pose([-0.08, 0.98, -0.44], [-0.5, -0.7, -0.35]),
  fore: pose([-0.06, 1.5, -0.42], [-0.45, 0.75, -0.2]),
  back: pose([0.46, 1.4, -0.36], [0.65, 0.6, -0.25]),
};
const PREP = pose([0.36, 1.5, 0.06], [0.1, 0.9, 0.25]);
const mix = (a, b, t) => ({ h: a.h.clone().lerp(b.h, t), d: a.d.clone().lerp(b.d, t).normalize() });

export class Body {
  constructor({ color, trim, name, number, skin = 0xc98f68, hair = 0x17120f, side }) {
    this.root = new THREE.Group();
    this.root.rotation.y = side > 0 ? 0 : Math.PI;
    this.side = side;
    const std = (c, r = 0.75) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
    const sk = std(skin, 0.6), shirt = std(color), shorts = std(trim), shoe = std(0xe9e6df, 0.5), sock = std(0xd9d6cf), sole = std(0x9c3b2a, 0.6);
    const add = (m) => { this.root.add(m); return m; };

    const prof = [[0.001, -0.02], [0.155, 0], [0.16, 0.1], [0.15, 0.2], [0.172, 0.34], [0.19, 0.45], [0.165, 0.53], [0.07, 0.575], [0.001, 0.58]]
      .map(([x, y]) => new THREE.Vector2(x, y));
    this.torso = add(new THREE.Mesh(new THREE.LatheGeometry(prof, 28, Math.PI),
      new THREE.MeshStandardMaterial({ map: jerseyTexture(color, trim, name, number), roughness: 0.75 })));
    this.torso.scale.set(1.08, 1, 0.7); this.torso.castShadow = true;
    this.hips = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.125, 0.09, 6, 16), shorts));
    this.hips.scale.set(1.3, 0.9, 0.95); this.hips.castShadow = true;

    this.head = add(new THREE.Group());
    const skull = ball(0.112, sk); skull.scale.set(0.88, 1.12, 0.98); this.head.add(skull);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.12, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), std(hair, 0.95));
    cap.scale.set(0.93, 1.12, 1.04); cap.position.set(0, 0.014, 0.014); cap.rotation.x = 0.36; cap.castShadow = true; this.head.add(cap);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.108, 0.011, 8, 28), shorts);
    band.scale.set(0.93, 1.02, 1.3); band.rotation.x = Math.PI / 2 + 0.12; band.position.y = 0.045; this.head.add(band);
    const eye = std(0x15110f, 0.3);
    for (const x of [-0.038, 0.038]) { const e = ball(0.011, eye); e.position.set(x, 0.008, -0.106); this.head.add(e); }
    const nose = ball(0.015, sk); nose.position.set(0, -0.018, -0.115); this.head.add(nose);
    this.neck = add(limb(0.05, 0.047, sk));

    this.arms = [1, -1].map(() => ({
      sleeve: add(limb(0.072, 0.062, shirt)), upper: add(limb(0.045, 0.038, sk)), fore: add(limb(0.038, 0.027, sk)),
      sh: add(ball(0.072, shirt)), el: add(ball(0.039, sk)), hand: add(ball(0.043, sk)),
    }));
    this.legs = [1, -1].map(() => {
      const foot = new THREE.Group();
      const top = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.15, 6, 12), shoe);
      top.rotation.x = Math.PI / 2; top.position.set(0, 0.052, -0.055); top.castShadow = true; foot.add(top);
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.022, 0.26), sole); s.position.set(0, 0.011, -0.055); foot.add(s);
      add(foot);
      return {
        shorts: add(limb(0.098, 0.105, shorts)), thigh: add(limb(0.078, 0.056, sk)), shin: add(limb(0.056, 0.036, sk)),
        knee: add(ball(0.056, sk)), sock: add(limb(0.045, 0.043, sock)), foot,
      };
    });
    this.racket = add(buildRacket(trim));
    this.phase = 0; this.lx = 0; this.lz = 0; this.crouch = 0; this.lunge = V(); this.prep = 0;
    this.follow = null; this.cur = READY; this.cheer = 0;
    dress(this);
  }

  local(p) { return V((p.x - this.root.position.x) * this.side, p.y, (p.z - this.root.position.z) * this.side); }

  hit(point) {
    const l = this.local(point);
    this.follow = { t: 0, from: this.reach(l), kind: this.kind(l) };
  }

  kind(l) { return l.y > 1.75 ? 'over' : l.x < -0.12 ? 'back' : 'fore'; }

  /** Tư thế để tâm mặt vợt nằm đúng điểm l. */
  reach(l) {
    const sh = V(0.2, this.shoulderY || 1.42, 0), d = l.clone().sub(sh), len = d.length();
    d.divideScalar(len || 1);
    const out = Math.min(UPPER + FORE - 0.01, Math.max(0.2, len - RACKET * 0.96));
    const bend = Math.max(0, UPPER + FORE - out) * 0.6;
    const h = sh.addScaledVector(d, out).add(V(0.1 * bend, -bend * 0.4, 0));
    return { h, d: l.clone().sub(h).normalize() };
  }

  /** p: người chơi trong mô phỏng. est: điểm sẽ chạm cầu {t,x,y,z}. incoming: cầu bổng đang tới. */
  update(dt, p, est, incoming, mood) {
    this.root.position.set(p.x, 0, p.z);
    const k = 1 - Math.exp(-dt * 12), t = performance.now() / 1000;
    const vx = p.vx * this.side, vz = p.vz * this.side;
    this.lx += (vx - this.lx) * k; this.lz += (vz - this.lz) * k;
    const sp = Math.hypot(this.lx, this.lz), run = Math.min(1, sp / 3);
    this.phase += sp * dt * 2.9;

    const target = p.swing && est ? this.local(est) : this.follow ? null : null;
    // Khuỵu gối, bước dài khi cầu thấp hoặc xa.
    const want = V();
    if (target) want.set(target.x - 0.2, 0, target.z).multiplyScalar(target.y < 1.5 ? 0.42 : 0.12);
    this.lunge.lerp(want, 1 - Math.exp(-dt * (target ? 16 : 6)));
    const low = target ? Math.max(0, 1.15 - target.y) * 0.34 : 0;
    this.crouch += ((mood ? 0 : 0.07) + low - this.crouch) * (1 - Math.exp(-dt * 14));

    const air = p.y;
    const pel = V(this.lunge.x * 0.6, 0.93 - this.crouch - run * 0.03 + Math.abs(Math.sin(this.phase)) * run * 0.035 + air, this.lunge.z * 0.6);
    if (sp < 0.2 && !mood) pel.y += Math.sin(t * 5 + this.side) * 0.008;
    if (mood === 'win') pel.y += Math.abs(Math.sin(t * 7)) * 0.06;
    const lean = V(this.lx * 0.022 + this.lunge.x * 0.3, 1, this.lz * 0.022 - 0.12 + this.lunge.z * 0.35);
    if (mood === 'lose') lean.z = -0.32;
    lean.normalize();

    // Tay cầm vợt
    let goal = READY, twist = 0;
    this.prep += ((incoming ? 1 : 0) - this.prep) * (1 - Math.exp(-dt * 8));
    if (this.prep > 0.01) { goal = mix(goal, PREP, this.prep); twist = -0.55 * this.prep; }
    this.shoulderY = pel.y + 0.5;
    if (p.swing) {
      this.follow = null;
      const l = target || V(0.35, 1.9, -0.6), kind = this.kind(l);
      const left = target ? est.t : Math.max(0.02, 0.3 - p.swing.age);
      const u = p.swing.age / (p.swing.age + left + 1e-4), con = this.reach(l);
      const s1 = kind === 'back' ? 0.6 : -0.6;
      if (u < 0.5) { goal = mix(this.start || goal, WIND[kind], smooth(u / 0.5)); twist = s1 * smooth(u / 0.5); }
      else { const e = (u - 0.5) / 0.5; goal = mix(WIND[kind], con, e * e * 0.6 + e * 0.4); twist = s1 * (1 - e); }
      this.cur = goal;
    } else if (this.follow) {
      const f = this.follow; f.t += dt;
      const s1 = f.kind === 'back' ? -0.45 : 0.5;
      if (f.t < 0.2) { const e = smooth(f.t / 0.2); goal = mix(f.from, FOLLOW[f.kind], Math.sqrt(e)); twist = s1 * e; }
      else { const e = smooth((f.t - 0.2) / 0.28); goal = mix(FOLLOW[f.kind], goal, e); twist = s1 * (1 - e) + twist * e; }
      if (f.t > 0.48) this.follow = null;
      this.cur = goal; this.start = goal;
    } else {
      if (mood === 'win') goal = pose([0.34, 1.95, -0.05], [0.1, 1, -0.1]);
      if (mood === 'lose') goal = pose([0.32, 0.78, -0.1], [0.1, -0.8, -0.5]);
      this.cur = mix(this.cur, goal, 1 - Math.exp(-dt * 14)); this.start = this.cur;
    }

    // Thân
    const chest = pel.clone().addScaledVector(lean, 0.5);
    this.torso.position.copy(pel).addScaledVector(lean, -0.01);
    const tilt = new THREE.Quaternion().setFromUnitVectors(UP, lean);
    this.torso.quaternion.copy(tilt).multiply(new THREE.Quaternion().setFromAxisAngle(UP, twist));
    this.hips.position.copy(pel).y -= 0.03;
    this.hips.quaternion.setFromAxisAngle(UP, twist * 0.35);
    const headPos = chest.clone().addScaledVector(lean, 0.27);
    place(this.neck, chest.clone().addScaledVector(lean, 0.05), headPos);
    this.head.position.copy(headPos);
    this.head.rotation.set(mood === 'lose' ? 0.5 : this.look || 0, twist * 0.25, 0, 'YXZ');

    const shOff = (s) => V(s * 0.205, 0, 0).applyAxisAngle(UP, twist).applyQuaternion(tilt).add(chest);
    // Tay phải
    const hand = this.cur.h.clone();
    if (!p.swing && !(this.follow && this.follow.t < 0.05)) { hand.y += pel.y - 0.93; hand.x += this.lunge.x * 0.5; hand.z += this.lunge.z * 0.5; }
    this.arm(this.arms[0], shOff(1), hand, V(0.6, -0.7, 0.35));
    this.racket.position.copy(hand);
    this.racket.quaternion.setFromUnitVectors(UP, this.cur.d);
    // Tay trái: giơ lên ngắm cầu khi chờ đánh trên đầu, còn lại giữ thăng bằng
    const l0 = V(-0.34, 1.12 + pel.y - 0.93, -0.3 + Math.sin(this.phase) * 0.12 * run);
    const l1 = V(-0.26, 1.93 + pel.y - 0.93, -0.4);
    const lh = l0.lerp(l1, this.prep);
    if (this.follow || p.swing) lh.lerp(V(-0.42, 1.08 + pel.y - 0.93, -0.02), 0.6);
    if (mood === 'win') lh.set(-0.36, 1.9, -0.1);
    if (mood === 'lose') lh.set(-0.27, 0.8, -0.12);
    this.arm(this.arms[1], shOff(-1), lh, V(-0.6, -0.7, 0.4));

    // Chân
    this.legs.forEach((L, i) => {
      const s = i ? -1 : 1, ph = this.phase + (i ? Math.PI : 0);
      const wide = 0.17 + 0.07 * (1 - run);
      const f = V(s * wide, 0.0, s * 0.06 * (1 - run));
      if (sp > 0.15) {
        const st = 0.34 * run;
        f.x += this.lx / sp * Math.sin(ph) * st; f.z += this.lz / sp * Math.sin(ph) * st;
        f.y += Math.max(0, Math.cos(ph)) * 0.17 * run;
      }
      const lead = this.lunge.x * s >= 0 ? 1.5 : -0.35;        // chân phía cầu bước dài
      f.x += this.lunge.x * lead; f.z += this.lunge.z * lead;
      if (air > 0) { f.y += air + 0.08 + (i ? 0.02 : 0.14) * Math.min(1, air * 4); f.z += i ? 0 : 0.14; }
      const hip = pel.clone().add(V(s * 0.09, -0.06, 0));
      const ank = f.clone().add(V(0, 0.085, 0));
      const kn = elbow(hip, ank, THIGH, SHIN, V(s * 0.25, 0, -1));
      place(L.thigh, hip, kn); place(L.shin, kn, ank); L.knee.position.copy(kn);
      place(L.shorts, hip.clone().add(V(0, 0.03, 0)), hip.clone().lerp(kn, 0.62));
      place(L.sock, ank.clone().add(V(0, -0.02, 0)), ank.clone().lerp(kn, 0.3));
      L.foot.position.copy(ank).y -= 0.085;
      L.foot.rotation.set(air > 0 ? 0.5 : Math.max(0, Math.cos(ph)) * 0.35 * run, -s * 0.18, 0);
    });
  }

  arm(A, sh, hand, pole) {
    const el = elbow(sh, hand, UPPER, FORE, pole);
    place(A.upper, sh, el); place(A.fore, el, hand);
    place(A.sleeve, sh, sh.clone().lerp(el, 0.6));
    A.sh.position.copy(sh); A.el.position.copy(el); A.hand.position.copy(hand);
  }
}
