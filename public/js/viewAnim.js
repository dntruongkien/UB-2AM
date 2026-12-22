import * as THREE from 'three';
import { Kit, M } from './gunKit.js';

// Dao cầm tay và hoạt ảnh góc nhìn thứ nhất: tư thế cầm, rút dao, chém, inspect (phím F) cho dao và súng.
// Hệ trục của vmScene: camera ở gốc, nhìn về -Z. Hoạt ảnh chỉ xoay/dời group của vũ khí,
// còn lắc khi chạy và giật khi bắn vẫn do vmRoot trong tactical.js lo.

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
const lerp = THREE.MathUtils.lerp;

// ============================================================================ Mô hình dao + bàn tay
// Dao nằm dọc trục Z: mũi ở -Z, lưỡi cắt ở -Y, sống dao ở +Y. Gốc toạ độ là giữa cán.
function knifeMesh() {
  const k = new Kit((p) => p, 9);
  const steel = M(0x4b525d, 0.38, 0.25, 1.35), edge = M(0xd3d7dc, 0.22, 0.2, 1.1), grip = M(0x1d2026, 0.8, 0.05, 1.5), dark = M(0x0f1115, 0.8, 0.05), guard = M(0x767f8c, 0.35, 0.3, 1.2), red = M(0xd8404c, 0.45, 0.05, 1.1);
  // lưỡi: sống có răng cưa, mũi vát, hai lỗ giảm trọng
  k.bev([[6, 1.75], [8.6, 1.75], [9, 1.35], [9.8, 1.8], [10.2, 1.35], [11, 1.85], [11.4, 1.4], [12.2, 1.9], [12.8, 1.95], [21, 2.15], [28.4, 0.75], [24.6, -1.5], [10.4, -1.7], [9.2, -0.95], [6, -1.15]], 0.52, steel, {
    b: 0.16, d: 0.14, tone: 0.1, holes: [[[8, 0.55], [8.8, 0.95], [9.6, 0.55], [9.6, 0], [8.8, -0.35], [8, 0]]] });
  k.both([[10.4, -1.66], [24.6, -1.46], [28.3, 0.74], [23.8, -0.45], [11, -0.72]], 0.24, 0.1, edge, { b: 0.04, d: 0.04, tone: 0.05 });
  k.line([[11.4, 0.55], [21.4, 0.75]], 0.42, 0.26, 0.06, dark, { b: 0.05, d: 0.02 });
  k.line([[21.2, 1.7], [27.2, 0.75]], 0.2, 0.25, 0.08, edge, { b: 0.04, d: 0.03 });
  // chắn tay, cán ôm ngón, vòng chuôi
  k.bev([[5.1, 2.3], [6.2, 2.5], [6.5, 1.9], [6.4, -1.9], [7.1, -2.9], [6.1, -3.0], [5.1, -2.2]], 2.3, guard, { b: 0.22, d: 0.5 });
  k.bev([[5.3, 1.5], [1, 1.75], [-4.6, 1.45], [-5.9, 0.7], [-5.9, -0.8], [-4.8, -1.75], [-3, -1.3], [-1, -1.65], [1, -1.3], [3, -1.65], [5.3, -1.45]], 2.0, grip, { b: 0.3, d: 0.55, tone: 0.2 });
  for (let i = 0; i < 6; i++) k.line([[-4 + i * 1.5, 1.0], [-3.2 + i * 1.5, -1.0]], 0.28, 1.02, 0.12, dark, { b: 0.05, d: 0.04 });
  k.bolt([4.4, 0], 1.0, 0.36, guard, 0.12); k.bolt([-4.9, 0], 1.0, 0.36, guard, 0.12);
  k.bev([[5.3, 1.72], [-4.4, 1.62], [-4.4, 1.36], [5.3, 1.46]], 0.7, red, { b: 0.05, d: 0.1 });
  const ring = new THREE.TorusGeometry(1.15, 0.34, 6, 16); ring.rotateY(Math.PI / 2); ring.translate(0, 0, 7.2); k.mesh(ring, guard, 0.1);
  const g = k.build(28.4, 0.75);
  return g;
}

const FINGERS = [ // z dọc cán, tỉ lệ dài
  { z: -0.035, s: 1.0 }, { z: -0.0125, s: 1.06 }, { z: 0.0095, s: 1.0 }, { z: 0.030, s: 0.86 },
];
const DEG = Math.PI / 180;

function buildHand() {
  const hand = new THREE.Group();
  const glove = new THREE.MeshStandardMaterial({ color: 0x3a4150, roughness: 0.72, flatShading: true });
  const pad = new THREE.MeshStandardMaterial({ color: 0x5d687a, roughness: 0.5, metalness: 0.15, flatShading: true });
  const tip = new THREE.MeshStandardMaterial({ color: 0x2b303b, roughness: 0.85, flatShading: true });
  const sleeve = new THREE.MeshStandardMaterial({ color: 0x344054, roughness: 0.88, flatShading: true });
  const add = (geo, mat, p, r) => { const m = new THREE.Mesh(geo, mat); if (p) m.position.set(...p); if (r) m.rotation.set(...r); hand.add(m); return m; };
  // lòng bàn tay và mu bàn tay ở phía +X
  const bevBox = (w, h, d, c) => { const s = new THREE.Shape([[-w / 2 + c, -h / 2], [w / 2 - c, -h / 2], [w / 2, -h / 2 + c], [w / 2, h / 2 - c], [w / 2 - c, h / 2], [-w / 2 + c, h / 2], [-w / 2, h / 2 - c], [-w / 2, -h / 2 + c]].map((q) => new THREE.Vector2(...q))); const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * c, bevelEnabled: true, bevelThickness: c, bevelSize: c * 0.8, bevelOffset: -c * 0.8, bevelSegments: 1 }); g.translate(0, 0, -(d - 2 * c) / 2); return g; };
  add(bevBox(0.026, 0.056, 0.092, 0.008), glove, [0.0265, 0.010, -0.002]);
  add(bevBox(0.010, 0.040, 0.066, 0.004), pad, [0.0405, 0.010, -0.004]);
  add(bevBox(0.030, 0.030, 0.050, 0.008), glove, [0.021, 0.032, 0.012]);
  const seg = (r0, r1, mat) => { const g = new THREE.CapsuleGeometry(1, 1, 2, 7); const m = new THREE.Mesh(g, mat); m.userData.r = (r0 + r1) / 2; hand.add(m); return m; };
  const fingers = FINGERS.map((f) => ({ ...f, m: [seg(0.0108, 0.0104, glove), seg(0.0102, 0.0096, glove), seg(0.0094, 0.0086, tip)], k: add(bevBox(0.014, 0.014, 0.017, 0.004), pad) }));
  const thumb = [seg(0.0125, 0.0115, glove), seg(0.0108, 0.0096, tip)];
  // cẳng tay: dựng dọc +Z từ cổ tay, sẽ được ngắm về khuỷu mỗi khung hình
  const arm = new THREE.Group();
  const cyl = (r0, r1, z0, z1, mat, n = 9) => { const g = new THREE.CylinderGeometry(r1, r0, z1 - z0, n, 1); g.rotateX(Math.PI / 2); g.translate(0, 0, (z0 + z1) / 2); const m = new THREE.Mesh(g, mat); arm.add(m); };
  cyl(0.026, 0.028, -0.008, 0.05, glove); cyl(0.0325, 0.0325, 0.022, 0.036, pad); cyl(0.036, 0.040, 0.048, 0.075, pad); cyl(0.038, 0.060, 0.07, 0.62, sleeve);
  arm.position.set(0.024, 0.036, 0.024);
  hand.add(arm);

  const A = V(0, 0, 0), B = V(0, 0, 0), D = V(0, 0, 0), UP = V(0, 1, 0);
  const place = (m, a, b) => { D.subVectors(b, a); const l = D.length(); m.position.addVectors(a, b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(UP, D.divideScalar(l || 1)); const r = m.userData.r; m.scale.set(r, (l + r * 1.5) / 3, r); };
  // curl: 1 = nắm chặt, 0 = duỗi; index riêng để dao xoay quanh ngón trỏ
  const setCurl = (curl, index) => {
    fingers.forEach((f, i) => {
      const c = i === 0 ? index : curl * (1 - 0.06 * i * (1 - curl));
      let ang = lerp(262 - i * 3, 215, c) * DEG; A.set(0.030, -0.013, f.z); f.k.position.set(0.033, -0.013, f.z); f.k.rotation.z = lerp(0.2, -0.35, c);
      const L = [0.029, 0.027, 0.021], rel = [0, lerp(-14, -58, c) * DEG, lerp(-10, -66, c) * DEG];
      for (let j = 0; j < 3; j++) { ang += rel[j]; const l = L[j] * f.s; B.set(A.x + Math.cos(ang) * l, A.y + Math.sin(ang) * l, f.z + (1 - c) * (i - 1.5) * 0.004 * (j + 1)); place(f.m[j], A, B); A.copy(B); }
    });
    const t = curl; A.set(0.024, 0.030, -0.010); B.set(lerp(0.014, -0.004, t), lerp(0.050, 0.0285, t), lerp(-0.036, -0.032, t)); place(thumb[0], A, B); A.copy(B); B.set(lerp(0.004, -0.0195, t), lerp(0.068, 0.0135, t), lerp(-0.052, -0.044, t)); place(thumb[1], A, B);
  };
  setCurl(1, 1);
  return { hand, arm, setCurl };
}

export function buildKnife({ arms = true } = {}) {
  const group = new THREE.Group();
  const { group: blade, muzzle } = knifeMesh();
  const spin = new THREE.Group(); spin.add(blade); group.add(spin);
  if (!arms) return { group, muzzle, rig: null };
  const h = buildHand(); group.add(h.hand);
  return { group, muzzle, rig: { ...h, spin } };
}

// ============================================================================ Đường hoạt ảnh
// Mỗi mốc: [t, x, y, z, ngửa, quay, lăn, xoay dao, nâng dao, nắm, ngón trỏ, buông tay trái]
// ngửa > 0: mũi lên; quay > 0: mũi sang trái; xoay dao = số vòng quanh ngón trỏ.
const N = 11;
const HOLD = [0.032, -0.012, -0.03, 0.70, 0.82, 0.20, 0, 0, 1, 1, 0];
const K = (t, o = {}, base = HOLD) => { const p = [...base]; for (const [i, n] of ['x', 'y', 'z', 'rx', 'ry', 'rz', 'spin', 'lift', 'curl', 'index', 'left'].entries()) if (o[n] !== undefined) p[i] = o[n]; return [t, ...p]; };

const CLIPS = {
  // rút dao: đưa lên từ dưới, dao quay một vòng quanh ngón trỏ rồi nắm lại
  draw: [
    K(0, { x: 0.06, y: -0.34, z: 0.06, rx: 0.1, ry: 0.1, rz: -0.5, spin: -1.25, curl: 0.25 }),
    K(0.16, { x: 0.03, y: -0.08, z: -0.01, rx: 0.55, ry: 0.3, rz: 0.0, spin: -0.95, curl: 0.1 }),
    K(0.42, { x: -0.005, y: 0.022, z: -0.035, rx: 0.85, ry: 0.88, rz: 0.25, spin: -0.1, curl: 0.15 }),
    K(0.52, { x: 0.01, y: 0.0, z: -0.03, rx: 0.86, ry: 0.88, rz: 0.26, spin: 0, curl: 1 }),
    K(0.8),
  ],
  // chém ngang phải sang trái
  slashA: [
    K(0),
    K(0.055, { x: 0.10, y: 0.055, z: 0.0, rx: 0.75, ry: -0.45, rz: 0.75 }),
    K(0.12, { x: -0.10, y: 0.045, z: -0.12, rx: 0.12, ry: 0.65, rz: 1.35 }),
    K(0.19, { x: -0.30, y: -0.03, z: -0.08, rx: -0.12, ry: 1.55, rz: 1.5 }),
    K(0.27, { x: -0.33, y: -0.08, z: -0.03, rx: -0.1, ry: 1.75, rz: 1.35 }),
    K(0.5),
  ],
  // chém ngược trái sang phải
  slashB: [
    K(0),
    K(0.055, { x: -0.26, y: 0.03, z: -0.03, rx: 0.35, ry: 1.45, rz: -0.9 }),
    K(0.12, { x: -0.10, y: 0.05, z: -0.13, rx: 0.12, ry: 0.55, rz: -1.35 }),
    K(0.19, { x: 0.12, y: 0.015, z: -0.08, rx: 0.05, ry: -0.8, rz: -1.45 }),
    K(0.27, { x: 0.17, y: -0.03, z: -0.03, rx: 0.1, ry: -1.05, rz: -1.2 }),
    K(0.5),
  ],
  // đâm mạnh (chuột phải): kéo về rồi thọc thẳng vào tâm
  stab: [
    K(0),
    K(0.10, { x: 0.05, y: 0.02, z: 0.10, rx: 0.40, ry: 0.35, rz: 0.45 }),
    K(0.19, { x: -0.085, y: 0.030, z: -0.22, rx: 0.34, ry: 0.40, rz: 0.75 }),
    K(0.32, { x: -0.088, y: 0.026, z: -0.23, rx: 0.30, ry: 0.46, rz: 1.0 }),
    K(0.50, { x: -0.02, y: -0.01, z: -0.07, rx: 0.52, ry: 0.66, rz: 0.55 }),
    K(0.85),
  ],
  // inspect dao: ngắm hai mặt lưỡi, tung xoay hai vòng rồi bắt lại, xoay quanh ngón trỏ
  inspectKnife: [
    K(0),
    K(0.45, { x: -0.13, y: 0.035, z: 0.02, rx: 0.28, ry: 1.25, rz: 0.12 }),
    K(1.15, { x: -0.135, y: 0.042, z: 0.03, rx: 0.36, ry: 1.38, rz: -0.12 }),
    K(1.60, { x: -0.20, y: 0.045, z: 0.01, rx: 1.15, ry: -0.35, rz: -1.15 }),
    K(2.15, { x: -0.205, y: 0.05, z: 0.02, rx: 1.22, ry: -0.5, rz: -1.35 }),
    K(2.45, { x: -0.13, y: -0.045, z: 0.0, rx: 0.35, ry: 1.2, rz: 0.05 }),
    K(2.60, { x: -0.13, y: 0.0, z: 0.0, rx: 0.35, ry: 1.2, rz: 0.05, spin: 0.10, lift: 0.06, curl: 0.25, index: 0.3 }),
    K(2.90, { x: -0.13, y: -0.05, z: 0.0, rx: 0.35, ry: 1.2, rz: 0.05, spin: 1.05, lift: 0.22, curl: 0, index: 0 }),
    K(3.18, { x: -0.13, y: -0.02, z: 0.0, rx: 0.35, ry: 1.2, rz: 0.05, spin: 1.92, lift: 0.045, curl: 0.2, index: 0.25 }),
    K(3.26, { x: -0.13, y: -0.03, z: 0.0, rx: 0.32, ry: 1.2, rz: 0.05, spin: 2, lift: 0, curl: 1, index: 1 }),
    K(3.42, { x: -0.11, y: -0.035, z: 0.0, rx: 0.4, ry: 1.1, rz: 0.1, spin: 2, curl: 0.5 }),
    K(3.80, { x: -0.04, y: 0.01, z: -0.02, rx: 0.8, ry: 0.85, rz: 0.25, spin: 2.9, curl: 0.05 }),
    K(3.94, { x: -0.01, y: 0.0, z: -0.02, rx: 0.84, ry: 0.88, rz: 0.26, spin: 3, curl: 1 }),
    K(4.25, { spin: 3 }),
  ],
};
const ZERO = new Array(N).fill(0); ZERO[8] = ZERO[9] = 1;
const G0 = (t, o) => K(t, o, ZERO);
// inspect súng: nghiêng xem mặt trái, lật sang mặt phải, dựng lên rồi hạ về. z được đẩy xa thêm theo độ dài súng.
const gunClip = (len) => {
  const far = -Math.max(0, len - 0.22) * 0.36, s = len < 0.4 ? 0.82 : 1, side = Math.min(1, len / 0.6);
  const c = [
    G0(0, {}),
    G0(0.50, { x: -0.03 + side * 0.03, y: 0.055, z: far, rx: 0.30, ry: 1.02, rz: 0.10, left: 1 }),
    G0(1.45, { x: -0.03 + side * 0.03, y: 0.065, z: far, rx: 0.22, ry: 1.22, rz: -0.10, left: 1 }),
    G0(1.95, { x: -0.20, y: 0.06, z: far * 0.9, rx: 0.42, ry: -0.35, rz: -0.55, left: 1 }),
    G0(2.35, { x: -0.30 - side * 0.05, y: 0.05, z: far, rx: 0.26, ry: -0.98, rz: -0.16, left: 1 }),
    G0(3.05, { x: -0.30 - side * 0.05, y: 0.055, z: far, rx: 0.20, ry: -1.10, rz: 0.06, left: 1 }),
    G0(3.50, { x: -0.08, y: 0.03, z: far * 0.45, rx: 0.34, ry: 0.10, rz: 0.22, left: 0.75 }),
    G0(3.95, {}),
  ];
  return c.map(([t, ...p]) => [t * s, ...p]);
};

// nội suy Hermite có tiếp tuyến kẹp: đi qua các mốc liền mạch, không vọt quá mốc
const out = new Array(N).fill(0);
function sample(clip, t) {
  let i = 0; while (i < clip.length - 2 && t > clip[i + 1][0]) i++;
  const a = clip[i], b = clip[i + 1], p = clip[i - 1], n = clip[i + 2], h = b[0] - a[0], u = Math.min(1, Math.max(0, (t - a[0]) / h));
  const u2 = u * u, u3 = u2 * u;
  for (let c = 1; c <= N; c++) {
    const d = (b[c] - a[c]) / h, tan = (q, r, d1, d2, h1, h2) => (!q || !r || d1 * d2 <= 0 ? 0 : (3 * (h1 + h2)) / ((2 * h2 + h1) / d1 + (h2 + 2 * h1) / d2));
    const m0 = tan(p, b, p ? (a[c] - p[c]) / (a[0] - p[0]) : 0, d, p ? a[0] - p[0] : 1, h), m1 = tan(a, n, d, n ? (n[c] - b[c]) / (n[0] - b[0]) : 0, h, n ? n[0] - b[0] : 1);
    out[c - 1] = a[c] * (2 * u3 - 3 * u2 + 1) + m0 * h * (u3 - 2 * u2 + u) + b[c] * (3 * u2 - 2 * u3) + m1 * h * (u3 - u2);
  }
  return out;
}

// ============================================================================ Vệt lưỡi dao (một dải duy nhất bám theo lưỡi)
const TRAIL = 14;
class BladeTrail {
  constructor(scene) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TRAIL * 8), 4));
    const idx = []; for (let i = 0; i < TRAIL - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.pts = []; scene.add(this.mesh);
  }
  push(a, b, now) { this.pts.unshift([a, b, now]); }
  update(now) {
    this.pts = this.pts.filter((p) => now - p[2] < 0.13).slice(0, TRAIL);
    this.mesh.visible = this.pts.length > 1; if (!this.mesh.visible) return;
    const P = this.mesh.geometry.attributes.position, C = this.mesh.geometry.attributes.color, n = this.pts.length;
    for (let i = 0; i < TRAIL; i++) { const [a, b, t] = this.pts[Math.min(i, n - 1)], f = Math.max(0, 1 - (now - t) / 0.13) * (i < n ? 1 : 0); P.setXYZ(i * 2, a.x, a.y, a.z); P.setXYZ(i * 2 + 1, b.x, b.y, b.z); C.setXYZW(i * 2, 0.62, 0.68, 0.76, 0); C.setXYZW(i * 2 + 1, 0.86, 0.90, 0.95, 0.6 * f * f); }
    P.needsUpdate = C.needsUpdate = true;
  }
}

// ============================================================================ Bộ điều khiển
const ELBOW_R = V(0.36, -0.52, 0.02), DOWN = V(-0.16, -0.46, 0.10);
const PIVOT = V(0, -0.004, -0.036); // ngón trỏ, tâm xoay của dao
const FWD = V(0, 0, 1);
// tay cầm của các skin dựng riêng nằm lệch so với súng gốc: dời bàn tay cho đúng chỗ khi inspect (mét, theo Z)
const GRIP_Z = { vandal_kuronami: -0.092, vandal_gaia: -0.058, phantom_oni: -0.050, phantom_blastx: -0.062 };

export class ViewAnimator {
  constructor(scene) {
    this.light = new THREE.PointLight(0xfff1e0, 0, 0, 0); this.light.position.set(-0.35, 0.45, 0.25); scene.add(this.light); // đèn soi khi inspect, bình thường tắt
    this.trail = new BladeTrail(scene); this.vm = null; this.clip = null; this.run = 0; this.combo = 0; this.pose = [...ZERO]; this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.q = new THREE.Quaternion(); this.v = V(0, 0, 0); this.w = V(0, 0, 0);
  }

  get inspecting() { return !!this.clip?.inspect; }

  _play(keys, { inspect = false, blend = 0.06, trail = false } = {}) {
    const from = [...this.pose]; from[6] -= Math.round(from[6]); // bỏ các vòng xoay đã xong
    this.clip = { keys, inspect, trail, blend, from, start: null };
  }

  equip(vm, len, instant, skinId = null) {
    if (this.vm && this.vm !== vm) this._rest(this.vm);
    this.vm = vm; this.len = len; this.grip = GRIP_Z[skinId] || 0; this.skin = skinId; this.clip = null; this.trail.pts = []; this.combo = 0;
    this.pose = vm.rig ? [...HOLD] : [...ZERO];
    if (vm.rig && !instant) { this._play(CLIPS.draw, { blend: 0 }); }
  }

  swing(heavy) { if (!this.vm?.rig) return; this._play(heavy ? CLIPS.stab : this.combo++ % 2 ? CLIPS.slashB : CLIPS.slashA, { blend: 0.04, trail: true }); }

  inspect() { if (this.vm) this._play(this.vm.rig ? CLIPS.inspectKnife : gunClip(this.len), { inspect: true, blend: 0.12 }); }

  // ngừng inspect ngay (bắn, nạp đạn, ngắm)
  cancel() { if (this.inspecting) { const from = [...this.pose]; from[6] -= Math.round(from[6]); this.clip = { keys: null, from, blend: 0.12, start: null }; } }

  update(now, { run = 0 } = {}) {
    const dt = Math.min(0.05, Math.max(0, now - (this.last ?? now))); this.last = now;
    const vm = this.vm; if (!vm) return;
    const lit = this.inspecting ? (this.skin || vm.rig ? 0.7 : 4) : 0; // súng gốc màu rất tối nên soi mạnh hơn
    this.light.intensity += (lit - this.light.intensity) * Math.min(1, dt * 7); if (!lit && this.light.intensity < 0.01) this.light.intensity = 0;
    const knife = !!vm.rig, base = knife ? HOLD : ZERO, pose = this.pose, c = this.clip;
    let target = base;
    if (c) {
      if (c.start === null) c.start = now;
      const t = now - c.start, end = c.keys ? c.keys[c.keys.length - 1][0] : c.blend;
      if (c.keys) target = sample(c.keys, Math.min(t, end));
      const k = c.blend ? Math.min(1, t / c.blend) : 1, s = k * k * (3 - 2 * k);
      for (let i = 0; i < N; i++) pose[i] = lerp(c.from[i], target[i], s);
      if (t >= end) { this.clip = null; for (let i = 0; i < N; i++) pose[i] = base[i]; }
    } else for (let i = 0; i < N; i++) pose[i] = base[i];
    if (!knife && !this.clip) { if (this.dirty) this._rest(vm); return; }
    this._apply(vm, pose, now, run, dt, knife);
    if (knife) {
      if (c?.trail && now - c.start > 0.04 && now - c.start < 0.26) { const sp = vm.rig.spin; this.trail.push(sp.localToWorld(V(0, 0, -0.10)), sp.localToWorld(V(0, 0.004, -0.284)), now); }
      this.trail.update(now);
    }
  }

  _apply(vm, p, now, run, dt, knife) {
    const g = vm.group; this.dirty = true;
    let [x, y, z, rx, ry, rz] = p;
    if (knife) { // thở nhẹ khi đứng yên, hạ và nghiêng dao khi chạy
      this.run += (run - this.run) * Math.min(1, dt * 9); const r = this.clip ? this.run * 0.25 : this.run;
      y += Math.sin(now * 1.7) * 0.0028 - r * 0.018; rx += Math.sin(now * 1.7 + 0.6) * 0.018 - r * 0.26; rz += Math.sin(now * 1.1) * 0.014 + r * 0.16 + Math.sin(now * 9) * 0.05 * r; ry += r * 0.20 + Math.cos(now * 9) * 0.035 * r; z += r * 0.015;
    }
    g.position.set(x, y, z); g.quaternion.setFromEuler(this.e.set(rx, ry, rz));
    if (knife) {
      const { spin, setCurl, arm } = vm.rig, a = p[6] * TAU, L = p[7];
      spin.quaternion.setFromAxisAngle(this.v.set(1, 0, 0), a);
      this.q.copy(g.quaternion).invert(); // nâng dao thẳng đứng theo màn hình khi tung
      spin.position.copy(PIVOT).applyQuaternion(spin.quaternion).multiplyScalar(-1).add(PIVOT).add(this.v.set(-0.1 * L, L, -0.55 * L).applyQuaternion(this.q));
      setCurl(p[8], p[9]);
      g.updateWorldMatrix(true, true);
      this._aim(arm, g, arm.position, 1);
    } else if (vm.arms) {
      const k = Math.min(1, p[10] * 1.25), { right, left } = vm.arms;
      g.updateWorldMatrix(true, true); this.q.copy(g.quaternion).invert();
      if (right) { const dz = this.grip * k; right.glove.position.copy(right.gpos); right.glove.position.z += dz; const w = right.wrist.clone(); w.z += dz; this._aim(right.sleeve, g, w, k, right); }
      if (left) { const d = this.v.copy(DOWN).multiplyScalar(k).applyQuaternion(this.q); left.sleeve.position.copy(left.pos).add(d); left.glove.position.copy(left.gpos).add(d); }
    }
  }

  // hướng cẳng tay từ cổ tay về khuỷu cố định ngoài màn hình
  _aim(obj, g, wrist, k, rest = null) {
    const d = g.worldToLocal(this.w.copy(ELBOW_R)).sub(wrist).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(FWD, d);
    if (!rest) { obj.quaternion.copy(q); return; }
    obj.quaternion.copy(rest.quat).slerp(q, k); obj.scale.z = 1 + k * 0.7;
    obj.position.set(0, 0, rest.half * obj.scale.z).applyQuaternion(obj.quaternion).add(wrist);
  }

  _rest(vm) {
    this.dirty = false; vm.group.position.set(0, 0, 0); vm.group.quaternion.identity();
    if (!vm.arms) return; const { right, left } = vm.arms;
    if (right) { right.sleeve.position.copy(right.pos); right.glove.position.copy(right.gpos); right.sleeve.quaternion.copy(right.quat); right.sleeve.scale.z = 1; }
    if (left) { left.sleeve.position.copy(left.pos); left.glove.position.copy(left.gpos); }
  }
}

// ghi lại tư thế gốc của tay cầm súng để inspect có thể rời tay ra rồi trả về đúng chỗ
export function armRef(sleeve, glove, half) {
  const quat = sleeve.quaternion.clone(), pos = sleeve.position.clone();
  return { sleeve, glove, half, quat, pos, gpos: glove.position.clone(), wrist: V(0, 0, -half).applyQuaternion(quat).add(pos) };
}
