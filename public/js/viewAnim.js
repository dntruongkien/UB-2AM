import * as THREE from 'three';
import { Kit, M } from './gunKit.js';

// Dao cầm tay và hoạt ảnh góc nhìn thứ nhất: cầm, rút, bắn, nạp đạn, ngắm, chạy nhảy, ném, đặt bom, inspect (phím F).
// Hệ trục của vmScene: camera ở gốc, nhìn về -Z. vmRoot mang nhịp bước, trễ chuột, giật và ngắm; group của vũ khí mang các đoạn hoạt ảnh.
// ViewAnimator lo toàn bộ chuyển động của súng và tay; tactical.js chỉ báo trạng thái và các sự kiện (bắn, nạp, đổi, ném).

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
const C_GLOVE = new THREE.Color(0x3a4150), C_PAD = new THREE.Color(0x5d687a), C_TIP = new THREE.Color(0x2b303b), C_SLEEVE = new THREE.Color(0x344054);

// gộp nhiều khối thành một lưới có màu đỉnh để cả bàn tay chỉ tốn vài lượt vẽ
export function mergeColored(list) {
  const P = [], C = [];
  for (const [geo, color, m] of list) {
    const g = geo.index ? geo.toNonIndexed() : geo; if (m) g.applyMatrix4(m);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); C.push(color.r, color.g, color.b); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals();
  return g;
}
const bevBox = (w, h, d, c) => { const s = new THREE.Shape([[-w / 2 + c, -h / 2], [w / 2 - c, -h / 2], [w / 2, -h / 2 + c], [w / 2, h / 2 - c], [w / 2 - c, h / 2], [-w / 2 + c, h / 2], [-w / 2, h / 2 - c], [-w / 2, -h / 2 + c]].map((q) => new THREE.Vector2(...q))); const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * c, bevelEnabled: true, bevelThickness: c, bevelSize: c * 0.8, bevelOffset: -c * 0.8, bevelSegments: 1 }); g.translate(0, 0, -(d - 2 * c) / 2); return g; };

let HAND_GEO = null;
function handGeo() {
  if (HAND_GEO) return HAND_GEO;
  const at = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
  const tube = (r0, r1, z0, z1, n = 9) => { const g = new THREE.CylinderGeometry(r1, r0, z1 - z0, n, 1); g.rotateX(Math.PI / 2); g.translate(0, 0, (z0 + z1) / 2); return g; };
  HAND_GEO = {
    palm: mergeColored([[bevBox(0.026, 0.056, 0.092, 0.008), C_GLOVE, at(0.0265, 0.010, -0.002)], [bevBox(0.010, 0.040, 0.066, 0.004), C_PAD, at(0.0405, 0.010, -0.004)], [bevBox(0.030, 0.030, 0.050, 0.008), C_GLOVE, at(0.021, 0.032, 0.012)]]),
    arm: mergeColored([[tube(0.026, 0.028, -0.008, 0.05), C_GLOVE], [tube(0.0325, 0.0325, 0.022, 0.036), C_PAD], [tube(0.036, 0.040, 0.048, 0.075), C_PAD], [tube(0.038, 0.060, 0.07, 0.62), C_SLEEVE]]),
    seg: new THREE.CapsuleGeometry(1, 1, 2, 7).toNonIndexed(), knuckle: bevBox(0.014, 0.014, 0.017, 0.004),
    mat: new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.74, metalness: 0.04, flatShading: true }),
    segMat: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.74, flatShading: true }),
  };
  return HAND_GEO;
}

// Bàn tay đeo găng ôm quanh trục Z của nó: ngón cái phía -Z, đốt ngón phía -Y, mu bàn tay phía +X. left = tay trái (đối xứng gương).
function buildHand(left = false, scale = 1) {
  const G = handGeo(), pose = new THREE.Group(), hand = new THREE.Group();
  hand.scale.set(left ? -scale : scale, scale, scale); pose.add(hand);
  hand.add(new THREE.Mesh(G.palm, G.mat));
  const arm = new THREE.Mesh(G.arm, G.mat); arm.position.set(0.024, 0.036, 0.024); hand.add(arm);
  const segs = new THREE.InstancedMesh(G.seg, G.segMat, 14), knuckles = new THREE.InstancedMesh(G.knuckle, G.segMat, 4);
  segs.frustumCulled = knuckles.frustumCulled = false; hand.add(segs, knuckles);
  for (let i = 0; i < 4; i++) { knuckles.setColorAt(i, C_PAD); for (let j = 0; j < 3; j++) segs.setColorAt(i * 3 + j, j === 2 ? C_TIP : C_GLOVE); }
  segs.setColorAt(12, C_GLOVE); segs.setColorAt(13, C_TIP);
  const R = [0.0106, 0.0099, 0.0090], A = V(0, 0, 0), B = V(0, 0, 0), D = V(0, 0, 0), S = V(1, 1, 1), UP = V(0, 1, 0), m = new THREE.Matrix4(), q = new THREE.Quaternion(), Z = V(0, 0, 1);
  const place = (i, a, b, r) => { D.subVectors(b, a); const l = D.length(); q.setFromUnitVectors(UP, D.divideScalar(l || 1)); D.addVectors(a, b).multiplyScalar(0.5); segs.setMatrixAt(i, m.compose(D, q, S.set(r, (l + r * 1.5) / 3, r))); };
  let last = null;
  // curl: 1 = nắm chặt, 0 = duỗi; index = riêng ngón trỏ (bóp cò, xoay dao)
  const setCurl = (curl, index) => {
    const key = Math.round(curl * 400) * 1000 + Math.round(index * 400); if (key === last) return; last = key;
    FINGERS.forEach((f, i) => {
      const c = i === 0 ? index : curl * (1 - 0.06 * i * (1 - curl));
      let ang = lerp(262 - i * 3, 215, c) * DEG; A.set(0.030, -0.013, f.z);
      knuckles.setMatrixAt(i, m.compose(D.set(0.033, -0.013, f.z), q.setFromAxisAngle(Z, lerp(0.2, -0.35, c)), S.set(1, 1, 1)));
      const L = [0.029, 0.027, 0.021], rel = [0, lerp(-14, -58, c) * DEG, lerp(-10, -66, c) * DEG];
      for (let j = 0; j < 3; j++) { ang += rel[j]; const l = L[j] * f.s; B.set(A.x + Math.cos(ang) * l, A.y + Math.sin(ang) * l, f.z + (1 - c) * (i - 1.5) * 0.004 * (j + 1)); place(i * 3 + j, A, B, R[j]); A.copy(B); }
    });
    const t = curl; A.set(0.024, 0.030, -0.010); B.set(lerp(0.014, -0.004, t), lerp(0.050, 0.0285, t), lerp(-0.036, -0.032, t)); place(12, A, B, 0.012); A.copy(B); B.set(lerp(0.004, -0.0195, t), lerp(0.068, 0.0135, t), lerp(-0.052, -0.044, t)); place(13, A, B, 0.0102);
    segs.instanceMatrix.needsUpdate = knuckles.instanceMatrix.needsUpdate = true;
  };
  setCurl(1, 1);
  return { pose, hand, arm, setCurl };
}

export function buildKnife() {
  const group = new THREE.Group(), { group: blade, muzzle } = knifeMesh(), spin = new THREE.Group();
  spin.add(blade); group.add(spin);
  return { group, muzzle, rig: { spin } };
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
// nội suy Hermite có tiếp tuyến kẹp: đi qua các mốc liền mạch, không vọt quá mốc. keys = [[t, v1..vn], ...]
const out = new Array(N).fill(0);
function sample(keys, t, n = N, res = out) {
  if (keys.length === 1) { for (let c = 1; c <= n; c++) res[c - 1] = keys[0][c]; return res; }
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1], p = keys[i - 1], q = keys[i + 2], h = b[0] - a[0], u = Math.min(1, Math.max(0, (t - a[0]) / h)), u2 = u * u, u3 = u2 * u;
  const tan = (d1, d2, h1, h2) => (d1 * d2 <= 0 ? 0 : (3 * (h1 + h2)) / ((2 * h2 + h1) / d1 + (h2 + 2 * h1) / d2));
  for (let c = 1; c <= n; c++) {
    const d = (b[c] - a[c]) / h, m0 = p ? tan((a[c] - p[c]) / (a[0] - p[0]), d, a[0] - p[0], h) : 0, m1 = q ? tan(d, (q[c] - b[c]) / (q[0] - b[0]), h, q[0] - b[0]) : 0;
    res[c - 1] = a[c] * (2 * u3 - 3 * u2 + 1) + m0 * h * (u3 - 2 * u2 + u) + b[c] * (3 * u2 - 2 * u3) + m1 * h * (u3 - u2);
  }
  return res;
}
const smooth = (u) => { const k = Math.min(1, Math.max(0, u)); return k * k * (3 - 2 * k); };
const Q = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));

// ============================================================================ Thông số cầm từng loại súng (mét, hệ trục súng: -Z là nòng)
//  grip: tâm tay cầm, tilt: độ dốc, ads: tâm kính ngắm (y), eject: chỗ văng vỏ đạn, bolt: tay với lên đạn, act: kiểu lên đạn
//  kick: [lùi, hất nòng, lệch ngang, nghiêng], slide: hành trình khoá nòng khi bắn
const HANDS = 1.12;
const GUNS = {
  pistol: { grip: [0, -0.046, 0.004], tilt: 0.26, two: 1, kick: [0.030, 0.17, 0.02, 0.05], slide: 0.032, eject: [0.016, 0.046, -0.07], bolt: [0, 0.052, 0.0], clip: 'pistol' },
  revolver: { grip: [0, -0.050, 0.018], tilt: 0.34, two: 1, kick: [0.050, 0.34, 0.03, 0.10], slide: 0, clip: 'revolver' },
  smg: { grip: [0, -0.052, 0.004], tilt: 0.28, kick: [0.021, 0.034, 0.018, 0.04], slide: 0, eject: [0.026, 0.046, -0.08], bolt: [-0.036, 0.040, -0.10], act: 'slap', clip: 'rifle' },
  shotgun: { grip: [0, -0.054, 0.006], tilt: 0.28, kick: [0.075, 0.17, 0.03, 0.08], slide: 0.045, eject: [0.03, 0.04, -0.10], bolt: [0.012, 0.062, -0.10], act: 'over', clip: 'rifle', shell: 1 },
  rifle: { grip: [0, -0.054, 0.003], tilt: 0.30, ads: 0.097, kick: [0.036, 0.052, 0.026, 0.060], slide: 0.045, eject: [0.028, 0.056, -0.10], bolt: [0.014, 0.060, -0.105], act: 'over', clip: 'rifle' },
  rifle_silenced: { grip: [0, -0.052, 0.003], tilt: 0.28, ads: 0.086, kick: [0.029, 0.042, 0.022, 0.050], slide: 0, eject: [0.028, 0.050, -0.10], bolt: [-0.036, 0.040, -0.08], act: 'slap', clip: 'rifle' },
  sniper: { grip: [0, -0.054, 0.003], tilt: 0.26, ads: 0.102, kick: [0.10, 0.20, 0.03, 0.10], slide: 0, eject: [0.032, 0.046, -0.11], bolt: [0.050, 0.034, -0.062], act: 'bolt', clip: 'sniper' },
  util: { grip: [0, 0.0, -0.06], tilt: 0, clip: 'util' },
};
// skin dựng riêng: tay cầm và tâm kính nằm khác súng gốc
const SKINS = {
  vandal_kuronami: { grip: [0, -0.052, -0.090], ads: 0.14, act: 'slap', slide: 0, bolt: [-0.040, 0.035, -0.15] },
  vandal_gaia: { grip: [0, -0.052, -0.055], ads: 0.14, act: 'slap', slide: 0, bolt: [-0.040, 0.035, -0.12] },
  phantom_oni: { grip: [0, -0.052, -0.048], ads: 0.14, bolt: [-0.040, 0.035, -0.12] },
  phantom_blastx: { grip: [0, -0.052, -0.060], ads: 0.14, bolt: [-0.044, 0.035, -0.12] },
};

// Mô hình skin riêng đặt tay cầm lệch bao nhiêu so với súng gốc (người chơi khác cầm súng theo chỗ của súng gốc)
export function skinGripShift(model, skinId) { const s = SKINS[skinId]; return s ? GUNS[model].grip.map((v, i) => v - s.grip[i]) : [0, 0, 0]; }

// ============================================================================ Hoạt ảnh súng
// Mỗi đoạn có các đường riêng, thời gian tính theo tỉ lệ 0..1 của độ dài đoạn:
//  G: súng [t, x, y, z, ngửa, quay, lăn]   M: băng đạn (so với chỗ lắp)   B: khoá nòng 0..1   BR: bẻ tay khoá nòng (bắn tỉa)
//  CS: ổ quay mở ra 0..1   CP: ổ quay xoay (vòng)   LG: tay trái dính vào băng đạn 0..1
//  L / R: bàn tay [t, điểm tựa, nắm, dx, dy, dz]   ev: [t, tên] để phát tiếng và văng vỏ đạn
const RELOADS = {
  rifle: (g) => {
    const over = g.act === 'over', drum = g.shell ? 0.7 : 1;
    return {
      G: [[0, 0, 0, 0, 0, 0, 0], [0.10, -0.02, 0.022, 0.012, 0.10, 0.12, -0.20], [0.21, -0.055, 0.040, 0.02, 0.20, 0.30, -0.46], [0.265, -0.052, 0.024, 0.022, 0.13, 0.31, -0.48], [0.34, -0.058, 0.048, 0.02, 0.25, 0.32, -0.42], [0.55, -0.056, 0.042, 0.02, 0.22, 0.31, -0.46],
        [0.625, -0.052, 0.030, 0.02, 0.16, 0.30, -0.47], [0.66, -0.050, 0.066, 0.016, 0.27, 0.27, -0.42], [0.735, -0.032, 0.034, 0.012, 0.14, 0.14, over ? 0.14 : -0.24], [over ? 0.80 : 0.765, -0.026, 0.026, over ? 0.034 : 0.010, over ? 0.15 : 0.10, 0.10, over ? 0.20 : -0.12], [0.845, -0.020, 0.018, -0.010, 0.05, 0.05, 0.06], [0.93, -0.003, -0.004, 0.004, -0.015, 0, -0.015], [1, 0, 0, 0, 0, 0, 0]],
      M: [[0, 0, 0, 0, 0, 0, 0], [0.235, 0, 0, 0, 0, 0, 0], [0.285, -0.004, -0.055 * drum, -0.006, -0.12, 0, 0], [0.36, -0.07, -0.26, 0.05, -0.5, 0.2, 0.3], [0.43, -0.12, -0.42, 0.14, -0.7, 0.3, 0.4], [0.47, -0.12, -0.42, 0.14, -0.7, 0.3, 0.4], [0.555, -0.03, -0.16, 0.015, -0.28, 0.05, 0.12], [0.61, 0, -0.058, -0.004, -0.10, 0, 0], [0.63, 0, -0.050, -0.003, -0.08, 0, 0], [0.655, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0]],
      LG: [[0, 0], [0.19, 0], [0.225, 1], [0.675, 1], [0.70, 0], [1, 0]],
      L: over ? [[0, 'sup', 1], [0.19, 'mag', 0.85], [0.68, 'mag', 0.9], [0.76, 'over', 0.75], [0.785, 'over', 0.9], [0.815, 'over', 0.95, 0, 0, 0.05], [0.84, 'over', 0.35, -0.01, 0.02, 0.06], [0.94, 'sup', 0.7], [1, 'sup', 1]]
        : [[0, 'sup', 1], [0.19, 'mag', 0.85], [0.68, 'mag', 0.9], [0.735, 'slap', 0.25, -0.05, 0.005, 0.01], [0.768, 'slap', 0.3], [0.80, 'slap', 0.35, -0.02, -0.005, 0], [0.92, 'sup', 0.7], [1, 'sup', 1]],
      B: over ? [[0, 0], [0.785, 0], [0.815, 1], [0.838, 1], [0.858, 0], [1, 0]] : [[0, 0]],
      ev: [[0.245, 'magOut'], [0.648, 'magIn'], [over ? 0.80 : 0.765, over ? 'boltBack' : 'slap'], ...(over ? [[0.855, 'boltFwd']] : [])],
    };
  },
  pistol: () => ({
    G: [[0, 0, 0, 0, 0, 0, 0], [0.10, -0.050, 0.075, 0.0, 0.24, 0.16, -0.26], [0.17, -0.070, 0.105, -0.01, 0.30, 0.26, -0.36], [0.22, -0.070, 0.118, -0.01, 0.37, 0.27, -0.40], [0.50, -0.078, 0.122, -0.01, 0.38, 0.30, -0.36], [0.60, -0.074, 0.112, -0.01, 0.30, 0.28, -0.36], [0.635, -0.070, 0.138, -0.014, 0.42, 0.25, -0.34], [0.72, -0.055, 0.075, -0.01, 0.14, 0.18, 0.02], [0.79, -0.052, 0.066, 0.018, 0.18, 0.14, 0.08], [0.83, -0.046, 0.058, -0.018, 0.06, 0.11, 0.02], [0.93, -0.004, -0.003, 0.002, -0.02, 0, 0], [1, 0, 0, 0, 0, 0, 0]],
    M: [[0, 0, 0, 0, 0, 0, 0], [0.175, 0, 0, 0, 0, 0, 0], [0.235, 0, -0.10, 0.028, 0, 0, 0], [0.31, 0.01, -0.46, 0.13, 0.5, 0, 0], [0.40, -0.12, -0.46, 0.12, -0.3, 0.2, 0.3], [0.44, -0.12, -0.44, 0.12, -0.3, 0.2, 0.3], [0.545, -0.008, -0.155, 0.045, -0.05, 0, 0.05], [0.585, 0, -0.105, 0.028, 0, 0, 0], [0.63, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0]],
    LG: [[0, 0], [0.40, 0], [0.42, 1], [0.625, 1], [0.66, 0], [1, 0]],
    L: [[0, 'sup', 1], [0.12, 'sup', 0.6, -0.05, -0.04, 0], [0.28, 'pouch', 0.6], [0.42, 'pouch', 0.8], [0.64, 'mag', 0.5], [0.725, 'over', 0.6], [0.755, 'over', 0.95], [0.795, 'over', 0.95, 0, 0, 0.034], [0.82, 'over', 0.4, -0.01, 0.025, 0.045], [0.93, 'sup', 0.75], [1, 'sup', 1]],
    B: [[0, 0], [0.755, 0], [0.795, 1], [0.815, 1], [0.832, 0], [1, 0]],
    ev: [[0.175, 'magOut'], [0.622, 'magIn'], [0.78, 'boltBack'], [0.828, 'boltFwd']],
  }),
  revolver: () => ({
    G: [[0, 0, 0, 0, 0, 0, 0], [0.09, -0.04, 0.040, 0.02, 0.18, 0.12, -0.10], [0.16, -0.06, 0.050, 0.02, 0.24, 0.22, -0.42], [0.25, -0.05, 0.085, 0.05, 1.02, 0.15, -0.20], [0.30, -0.05, 0.110, 0.05, 1.08, 0.15, -0.20], [0.35, -0.05, 0.080, 0.05, 0.98, 0.15, -0.22], [0.46, -0.070, 0.066, 0.0, -0.18, 0.40, -0.42], [0.60, -0.070, 0.066, 0.0, -0.22, 0.42, -0.40], [0.645, -0.066, 0.054, -0.01, -0.25, 0.40, -0.38], [0.72, -0.05, 0.040, 0.02, 0.10, 0.20, -0.30], [0.765, -0.03, 0.036, 0.01, 0.18, 0.05, 0.42], [0.83, -0.02, 0.022, 0.005, 0.10, 0.02, 0.12], [0.93, 0, -0.003, 0, -0.02, 0, -0.01], [1, 0, 0, 0, 0, 0, 0]],
    CS: [[0, 0], [0.12, 0], [0.165, 1], [0.725, 1], [0.765, 0], [1, 0]],
    CP: [[0, 0], [0.12, 0], [0.18, 0.12], [0.70, 0.12], [0.765, 0.4], [0.84, 1.55], [0.92, 2], [1, 2]],
    L: [[0, 'sup', 1], [0.11, 'cyl', 0.6], [0.16, 'cyl', 0.7, -0.03, -0.015, 0], [0.26, 'cyl', 0.5, -0.06, -0.02, -0.06], [0.295, 'cyl', 0.8, -0.05, 0.0, -0.05], [0.32, 'cyl', 0.8, -0.055, -0.01, -0.02], [0.41, 'pouch', 0.7], [0.45, 'pouch', 0.8], [0.57, 'load', 0.8, -0.01, -0.01, 0.05], [0.63, 'load', 0.8], [0.66, 'load', 0.4, -0.02, -0.02, 0.03], [0.725, 'cyl', 0.3, -0.05, -0.01, 0], [0.765, 'cyl', 0.4, -0.005, 0, 0], [0.90, 'sup', 0.7], [1, 'sup', 1]],
    prop: [0.43, 0.645], ev: [[0.13, 'cylOpen'], [0.30, 'dump'], [0.63, 'magIn'], [0.76, 'cylClose']],
  }),
  sniper: () => ({
    G: [[0, 0, 0, 0, 0, 0, 0], [0.08, -0.02, 0.02, 0.015, 0.08, 0.10, -0.16], [0.17, -0.05, 0.038, 0.02, 0.16, 0.24, -0.38], [0.21, -0.048, 0.026, 0.022, 0.12, 0.24, -0.40], [0.27, -0.052, 0.045, 0.02, 0.20, 0.25, -0.36], [0.46, -0.05, 0.038, 0.02, 0.17, 0.25, -0.40], [0.515, -0.048, 0.030, 0.02, 0.13, 0.24, -0.40], [0.545, -0.046, 0.058, 0.018, 0.20, 0.22, -0.36], [0.63, -0.04, 0.036, 0.01, 0.10, 0.14, 0.10], [0.68, -0.042, 0.034, 0.012, 0.12, 0.15, 0.22], [0.735, -0.042, 0.032, 0.036, 0.13, 0.16, 0.16], [0.80, -0.040, 0.032, -0.006, 0.07, 0.13, 0.14], [0.835, -0.036, 0.024, 0.0, 0.05, 0.11, 0.04], [0.94, -0.003, -0.004, 0.003, -0.012, 0, -0.01], [1, 0, 0, 0, 0, 0, 0]],
    M: [[0, 0, 0, 0, 0, 0, 0], [0.185, 0, 0, 0, 0, 0, 0], [0.225, 0, -0.055, -0.004, -0.10, 0, 0], [0.29, -0.07, -0.26, 0.06, -0.5, 0.2, 0.3], [0.345, -0.12, -0.42, 0.20, -0.7, 0.3, 0.4], [0.385, -0.12, -0.42, 0.20, -0.7, 0.3, 0.4], [0.46, -0.03, -0.17, 0.02, -0.28, 0.05, 0.12], [0.505, 0, -0.056, -0.004, -0.10, 0, 0], [0.52, 0, -0.048, -0.003, -0.08, 0, 0], [0.54, 0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0, 0]],
    LG: [[0, 0], [0.15, 0], [0.18, 1], [0.555, 1], [0.58, 0], [1, 0]],
    L: [[0, 'sup', 1], [0.15, 'mag', 0.85], [0.56, 'mag', 0.9], [0.67, 'sup', 0.8], [1, 'sup', 1]],
    R: [[0, 'grip', 1], [0.58, 'grip', 1], [0.655, 'bolt', 0.7], [0.685, 'bolt', 0.85, 0.002, 0.028, 0], [0.735, 'bolt', 0.85, 0.002, 0.028, 0.075], [0.755, 'bolt', 0.85, 0.002, 0.028, 0.075], [0.80, 'bolt', 0.85, 0.002, 0.028, 0], [0.83, 'bolt', 0.8], [0.90, 'grip', 0.8], [1, 'grip', 1]],
    BR: [[0, 0], [0.655, 0], [0.685, 1], [0.80, 1], [0.83, 0], [1, 0]], B: [[0, 0], [0.685, 0], [0.735, 1], [0.755, 1], [0.80, 0], [1, 0]],
    ev: [[0.195, 'magOut'], [0.535, 'magIn'], [0.67, 'boltUp'], [0.725, 'boltBack'], [0.795, 'boltFwd']],
  }),
};
const DRAWS = {
  rifle: (g) => ({
    G: [[0, 0.07, -0.27, 0.08, -0.55, 0.40, 0.55], [0.24, 0.015, -0.07, 0.03, -0.02, 0.24, 0.10], [0.42, -0.022, 0.020, 0.008, 0.10, 0.12, -0.10], [0.54, -0.022, 0.018, 0.008, 0.09, 0.10, g.act === 'over' ? 0.14 : -0.16], [0.62, -0.020, 0.018, g.act === 'over' ? 0.026 : 0.010, 0.10, 0.08, g.act === 'over' ? 0.12 : -0.08], [0.72, -0.010, 0.008, -0.008, 0.03, 0.03, 0.02], [0.86, 0, -0.003, 0.002, -0.01, 0, 0], [1, 0, 0, 0, 0, 0, 0]],
    L: g.act === 'over' ? [[0, 'pouch', 0.5], [0.22, 'pouch', 0.5, 0.05, 0.12, -0.10], [0.48, 'over', 0.6], [0.53, 'over', 0.95], [0.61, 'over', 0.95, 0, 0, 0.05], [0.65, 'over', 0.4, -0.01, 0.02, 0.055], [0.86, 'sup', 0.7], [1, 'sup', 1]]
      : [[0, 'pouch', 0.5], [0.22, 'pouch', 0.5, 0.05, 0.12, -0.10], [0.47, 'slap', 0.25, -0.05, 0.01, 0.01], [0.55, 'slap', 0.3], [0.62, 'slap', 0.35, -0.025, 0, 0], [0.84, 'sup', 0.7], [1, 'sup', 1]],
    B: g.act === 'over' ? [[0, 0], [0.53, 0], [0.61, 1], [0.645, 1], [0.685, 0], [1, 0]] : [[0, 0]],
    ev: g.act === 'over' ? [[0.57, 'boltBack'], [0.68, 'boltFwd']] : [[0.54, 'slap']],
  }),
  smg: () => ({
    G: [[0, 0.06, -0.26, 0.07, -0.50, -0.32, -0.50], [0.32, -0.01, -0.035, 0.02, 0.10, -0.05, -0.14], [0.55, -0.014, 0.014, 0.0, 0.07, 0.05, 0.06], [0.78, 0.0, -0.003, 0.003, -0.01, 0, -0.01], [1, 0, 0, 0, 0, 0, 0]],
    L: [[0, 'pouch', 0.5], [0.25, 'pouch', 0.4, 0.05, 0.12, -0.10], [0.66, 'sup', 0.5, -0.01, -0.012, 0], [0.80, 'sup', 1], [1, 'sup', 1]], ev: [[0.72, 'slap']],
  }),
  pistol: () => ({
    G: [[0, 0.04, -0.20, 0.06, -0.65, 0.22, 0.40], [0.30, -0.025, -0.02, 0.02, 0.12, 0.14, 0.05], [0.46, -0.040, 0.026, 0.010, 0.14, 0.12, 0.05], [0.58, -0.040, 0.028, 0.022, 0.16, 0.10, 0.06], [0.68, -0.028, 0.018, -0.010, 0.04, 0.06, 0], [0.86, 0, -0.003, 0.002, -0.015, 0, 0], [1, 0, 0, 0, 0, 0, 0]],
    L: [[0, 'pouch', 0.5], [0.15, 'pouch', 0.5, 0.04, 0.12, 0], [0.42, 'over', 0.7], [0.48, 'over', 0.95], [0.58, 'over', 0.95, 0, 0, 0.034], [0.64, 'over', 0.4, -0.01, 0.025, 0.045], [0.86, 'sup', 0.7], [1, 'sup', 1]],
    B: [[0, 0], [0.48, 0], [0.58, 1], [0.62, 1], [0.665, 0], [1, 0]], ev: [[0.54, 'boltBack'], [0.65, 'boltFwd']],
  }),
  revolver: () => ({
    G: [[0, 0.04, -0.20, 0.05, -1.4, 0.15, 0.30], [0.30, -0.02, -0.03, 0.02, -0.25, 0.10, 0.10], [0.46, -0.03, 0.034, 0.03, 0.34, 0.08, -0.05], [0.62, -0.02, 0.018, 0.01, 0.12, 0.04, 0.22], [0.80, 0, -0.004, 0, -0.03, 0, 0.02], [1, 0, 0, 0, 0, 0, 0]],
    CP: [[0, 0], [0.42, 0], [0.60, 0.9], [0.82, 1], [1, 1]],
    L: [[0, 'pouch', 0.5], [0.40, 'pouch', 0.5, 0.04, 0.14, 0], [0.80, 'sup', 0.6], [1, 'sup', 1]], ev: [[0.46, 'cylOpen']],
  }),
  sniper: () => ({
    G: [[0, 0.09, -0.30, 0.10, -0.45, 0.45, 0.60], [0.30, 0.02, -0.08, 0.04, 0.02, 0.26, 0.12], [0.46, -0.016, 0.016, 0.012, 0.08, 0.12, 0.10], [0.58, -0.018, 0.016, 0.030, 0.10, 0.12, 0.12], [0.70, -0.016, 0.014, -0.004, 0.05, 0.08, 0.08], [0.88, 0, -0.004, 0.003, -0.01, 0, 0], [1, 0, 0, 0, 0, 0, 0]],
    L: [[0, 'sup', 0.6], [0.3, 'sup', 1], [1, 'sup', 1]],
    R: [[0, 'grip', 1], [0.28, 'grip', 0.9], [0.44, 'bolt', 0.7], [0.50, 'bolt', 0.85, 0.002, 0.028, 0], [0.585, 'bolt', 0.85, 0.002, 0.028, 0.075], [0.61, 'bolt', 0.85, 0.002, 0.028, 0.075], [0.69, 'bolt', 0.85, 0.002, 0.028, 0], [0.74, 'bolt', 0.8], [0.88, 'grip', 0.8], [1, 'grip', 1]],
    BR: [[0, 0], [0.44, 0], [0.50, 1], [0.69, 1], [0.74, 0], [1, 0]], B: [[0, 0], [0.50, 0], [0.585, 1], [0.61, 1], [0.69, 0], [1, 0]],
    ev: [[0.56, 'boltBack'], [0.68, 'boltFwd']],
  }),
  // lựu đạn: đưa lên, tay trái rút chốt
  util: () => ({
    G: [[0, 0.06, -0.30, 0.06, -0.5, 0.3, 0.5], [0.40, -0.075, 0.030, 0.0, 0.18, 0.25, 0.12], [0.62, -0.075, 0.034, 0.0, 0.20, 0.25, 0.15], [0.74, -0.060, 0.022, 0.004, 0.10, 0.18, -0.12], [1, 0, 0, 0, 0, 0, 0]],
    L: [[0, 'pouch', 0.5, 0.06, 0.05, 0], [0.42, 'pin', 0.8], [0.62, 'pin', 1], [0.80, 'pin', 1, -0.14, 0.03, 0.05], [1, 'pouch', 0.7]],
    P: [[0, 0], [0.62, 0], [0.63, 1], [1, 1]], ev: [[0.62, 'pin']],
  }),
};
// lên đạn sau mỗi phát bắn tỉa: bẻ khoá nòng lên, kéo ra văng vỏ, đẩy vào, gập xuống
const BOLT = {
  G: [[0, 0, 0, 0, 0, 0, 0], [0.24, -0.020, 0.010, 0.004, 0.05, 0.10, 0.06], [0.36, -0.032, 0.018, 0.008, 0.08, 0.14, 0.20], [0.48, -0.034, 0.018, 0.034, 0.11, 0.15, 0.16], [0.64, -0.032, 0.018, -0.006, 0.05, 0.12, 0.14], [0.72, -0.026, 0.012, 0, 0.03, 0.09, 0.03], [0.90, -0.002, -0.004, 0.002, -0.01, 0, -0.01], [1, 0, 0, 0, 0, 0, 0]],
  L: [[0, 'sup', 1], [1, 'sup', 1]],
  R: [[0, 'grip', 1], [0.10, 'grip', 0.9], [0.27, 'bolt', 0.7], [0.35, 'bolt', 0.85, 0.002, 0.028, 0], [0.47, 'bolt', 0.85, 0.002, 0.028, 0.075], [0.52, 'bolt', 0.85, 0.002, 0.028, 0.075], [0.64, 'bolt', 0.85, 0.002, 0.028, 0], [0.71, 'bolt', 0.8], [0.86, 'grip', 0.8], [1, 'grip', 1]],
  BR: [[0, 0], [0.27, 0], [0.35, 1], [0.64, 1], [0.71, 0], [1, 0]], B: [[0, 0], [0.35, 0], [0.47, 1], [0.52, 1], [0.64, 0], [1, 0]],
  ev: [[0.31, 'boltUp'], [0.44, 'boltBack'], [0.45, 'shell'], [0.63, 'boltFwd']],
};
// ném: mạnh = vung qua vai, nhẹ = hất từ dưới lên. Quả lựu đạn đã rời tay ngay lúc bấm.
const THROWS = {
  strong: { G: [[0, 0, 0, 0, 0, 0, 0], [0.16, -0.05, 0.16, -0.06, 0.75, 0.10, 0.10], [0.42, -0.16, 0.10, -0.20, -0.55, 0.35, -0.35], [0.70, -0.24, -0.10, -0.12, -1.15, 0.55, -0.65], [1, -0.26, -0.36, 0.0, -1.4, 0.6, -0.8]], R: [[0, 'grip', 1], [0.18, 'grip', 0.2], [0.5, 'grip', 0.05], [1, 'grip', 0.4]], L: [[0, 'pouch', 0.6], [1, 'pouch', 0.6]] },
  weak: { G: [[0, 0, 0, 0, 0, 0, 0], [0.12, -0.02, -0.03, -0.02, -0.25, 0.05, 0.05], [0.42, -0.06, 0.09, -0.17, 0.85, 0.12, 0.05], [0.68, -0.05, 0.05, -0.12, 0.95, 0.10, 0.10], [1, 0.0, -0.34, 0.0, 0.2, 0.1, 0.3]], R: [[0, 'grip', 1], [0.2, 'grip', 0.25], [0.5, 'grip', 0.05], [1, 'grip', 0.4]], L: [[0, 'pouch', 0.6], [1, 'pouch', 0.6]] },
};
const THROW_T = 0.26;

const gunInspect = (len) => {
  const far = -Math.max(0, len - 0.22) * 0.36, T = len < 0.4 ? 3.3 : 4.1, side = Math.min(1, len / 0.6), t = (v) => v / 4.1;
  return { T, inspect: true,
    G: [[0, 0, 0, 0, 0, 0, 0], [t(0.50), -0.03 + side * 0.03, 0.055, far, 0.30, 1.02, 0.10], [t(1.45), -0.03 + side * 0.03, 0.065, far, 0.22, 1.22, -0.10], [t(1.95), -0.20, 0.06, far * 0.9, 0.42, -0.35, -0.55], [t(2.35), -0.30 - side * 0.05, 0.05, far, 0.26, -0.98, -0.16], [t(3.05), -0.30 - side * 0.05, 0.055, far, 0.20, -1.10, 0.06], [t(3.55), -0.08, 0.03, far * 0.45, 0.24, 0.10, 0.14], [t(3.88), -0.004, -0.004, 0, -0.015, 0, -0.01], [1, 0, 0, 0, 0, 0, 0]],
    L: [[0, 'sup', 1], [t(0.10), 'sup', 0.4, -0.01, -0.02, 0], [t(0.55), 'pouch', 0.5, 0, -0.1, 0], [t(3.05), 'pouch', 0.5, 0, -0.1, 0], [t(3.62), 'sup', 0.45, -0.01, -0.02, 0], [t(3.82), 'sup', 1], [1, 'sup', 1]], ev: [[t(3.78), 'slap']] };
};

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

// ============================================================================ Lựu đạn, thiết bị bom, vỏ đạn
const col = (h) => new THREE.Color(h);
const cylY = (r0, r1, h, y, n = 12) => { const g = new THREE.CylinderGeometry(r1, r0, h, n); g.translate(0, y, 0); return g; };
const bx = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };
const vtx = (o = {}) => new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.55, metalness: 0.2, flatShading: true, ...o });

// quả ném dựng đứng theo trục Y, dùng cho cả tay cầm và quả đang bay
export function nadeGeometry(kind, tint) {
  const c = col(tint), dark = col(0x23272e), steel = col(0x8b95a3), L = [];
  if (kind === 'frag') {
    L.push([cylY(0.022, 0.032, 0.022, -0.028), c], [cylY(0.032, 0.032, 0.036, 0.001), c], [cylY(0.032, 0.018, 0.020, 0.029), c], [cylY(0.0335, 0.0335, 0.006, 0.001), dark]);
  } else if (kind === 'smoke') {
    L.push([cylY(0.027, 0.027, 0.092, 0), c], [cylY(0.0285, 0.0285, 0.012, 0.030), dark], [cylY(0.0285, 0.0285, 0.012, -0.040), dark], [cylY(0.0278, 0.0278, 0.008, -0.004), steel], [cylY(0.027, 0.016, 0.012, 0.050), dark]);
  } else {
    L.push([cylY(0.021, 0.021, 0.084, 0), dark], [cylY(0.027, 0.027, 0.014, 0.036, 6), c], [cylY(0.027, 0.027, 0.014, -0.036, 6), c]);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; L.push([bx(0.007, 0.046, 0.007, Math.cos(a) * 0.022, 0, Math.sin(a) * 0.022), steel]); }
  }
  const top = kind === 'frag' ? 0.044 : kind === 'smoke' ? 0.062 : 0.050;
  L.push([cylY(0.010, 0.009, 0.016, top), steel], [bx(0.012, 0.006, 0.030, 0, top + 0.010, 0.006), steel]);
  return mergeColored(L);
}
export function buildNade(kind, tint) {
  const group = new THREE.Group(), body = new THREE.Group(), pin = new THREE.Group(), y = kind === 'frag' ? 0.046 : kind === 'smoke' ? 0.064 : 0.052;
  body.add(new THREE.Mesh(nadeGeometry(kind, tint), vtx()));
  const lever = new THREE.Mesh(bx(0.009, 0.060, 0.004, 0, y - 0.022, 0.030), vtx({ vertexColors: false, color: 0x9aa4b2 })); lever.rotation.x = -0.05; body.add(lever);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.0018, 6, 14), new THREE.MeshStandardMaterial({ color: 0xd9b45a, roughness: 0.4, metalness: 0.3 })); ring.position.set(-0.020, y, 0); ring.rotation.y = 0.3; pin.add(ring);
  body.position.z = pin.position.z = -0.06; group.add(body, pin);
  return { group, parts: { body, pin } };
}

function buildDevice() {
  const g = new THREE.Group(), shell = col(0x2b2f37), edge = col(0x596273), key = col(0x8b95a3), acc = col(0xd64545);
  const L = [[bx(0.21, 0.050, 0.150, 0, 0, 0), shell], [bx(0.216, 0.012, 0.156, 0, -0.012, 0), edge], [bx(0.09, 0.008, 0.050, -0.045, 0.028, -0.030), col(0x0c1116)], [bx(0.016, 0.030, 0.11, -0.112, 0.004, 0), acc], [bx(0.016, 0.030, 0.11, 0.112, 0.004, 0), acc]];
  for (let i = 0; i < 9; i++) L.push([bx(0.015, 0.008, 0.015, 0.030 + (i % 3) * 0.021, 0.028, -0.030 + ((i / 3) | 0) * 0.021), key]);
  for (let i = 0; i < 3; i++) L.push([bx(0.075, 0.005, 0.006, -0.045, 0.027, 0.020 + i * 0.014), edge]);
  g.add(new THREE.Mesh(mergeColored(L), vtx()));
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.003, 0.012), new THREE.MeshBasicMaterial({ color: 0xff4d4d })); bar.position.set(-0.045, 0.033, -0.030); g.add(bar);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3333 })); led.position.set(-0.045, 0.034, -0.052); g.add(led);
  return { g, bar, led };
}

const SHELLS = 14;
class Shells {
  constructor(scene) {
    const g = new THREE.CylinderGeometry(0.0042, 0.0042, 0.026, 7);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.35 }), SHELLS);
    this.mesh.frustumCulled = false; this.mesh.visible = false; for (let i = 0; i < SHELLS; i++) this.mesh.setColorAt(i, col(0xd9a441)); scene.add(this.mesh);
    this.list = []; this.i = 0; this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.s = V(1, 1, 1);
  }
  spawn(p, v, size = 1, color = 0xd9a441) {
    this.list.push({ p, v, size, life: 0.75, a: Math.random() * TAU, b: Math.random() * TAU, w: 14 + Math.random() * 12, color: col(color) }); if (this.list.length > SHELLS) this.list.shift();
  }
  update(dt) {
    if (!this.list.length) { this.mesh.visible = false; return; }
    for (const s of this.list) { s.life -= dt; s.v.y -= 4.6 * dt; s.p.addScaledVector(s.v, dt); s.a += s.w * dt; s.b += s.w * 0.6 * dt; }
    this.list = this.list.filter((s) => s.life > 0); this.mesh.visible = this.list.length > 0; this.mesh.count = this.list.length;
    this.list.forEach((s, i) => { this.mesh.setMatrixAt(i, this.m.compose(s.p, this.q.setFromEuler(this.e.set(s.a, 0.4, s.b)), this.s.setScalar(s.size))); this.mesh.setColorAt(i, s.color); });
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true;
  }
}

// ============================================================================ Bộ điều khiển
const ELBOW_KNIFE = V(0.36, -0.52, 0.02), ELBOW_R = V(0.40, -0.56, 0.02), ELBOW_L = V(-0.20, -0.56, -0.40);
const PIVOT = V(0, -0.004, -0.036); // ngón trỏ, tâm xoay của dao
const FWD = V(0, 0, 1);
const HIP = [0.2, -0.19, -0.42];
const REST = { G: [[0, 0, 0, 0, 0, 0, 0]], L: [[0, 'sup', 1]] };
const NS = 33, iM = 6, iB = 12, iBR = 13, iCS = 14, iCP = 15, iL = 16, iR = 24, iP = 32; // bố cục vector trạng thái súng
const CYL_C = V(0, 0.024, 0), CYL_P = V(-0.014, -0.012, 0);

// lò xo giảm chấn, tích phân bước cố định nên giống nhau ở mọi mức FPS
class Spring {
  constructor(n, k, z) { this.x = new Float64Array(n); this.v = new Float64Array(n); this.k = k; this.c = 2 * z * Math.sqrt(k); this.acc = 0; }
  step(dt, target) {
    this.acc = Math.min(0.1, this.acc + dt); const h = 1 / 240;
    while (this.acc >= h) { this.acc -= h; for (let i = 0; i < this.x.length; i++) { this.v[i] += ((target ? target[i] : 0) - this.x[i]) * this.k * h - this.v[i] * this.c * h; this.x[i] += this.v[i] * h; } }
  }
}
const damp = (r, dt) => 1 - Math.exp(-r * dt);
const clamp = (v, m) => Math.max(-m, Math.min(m, v));

export class ViewAnimator {
  constructor(scene, root) {
    this.scene = scene; this.root = root;
    this.light = new THREE.PointLight(0xfff1e0, 0, 0, 0); this.light.position.set(-0.35, 0.45, 0.25); scene.add(this.light); // đèn soi khi inspect, bình thường tắt
    this.trail = new BladeTrail(scene); this.shells = new Shells(scene);
    this.R = buildHand(false); this.L = buildHand(true);
    this.loader = new THREE.Mesh(mergeColored([[(() => { const g = new THREE.CylinderGeometry(0.021, 0.021, 0.014, 12); g.rotateX(Math.PI / 2); return g; })(), col(0x2b2f37)], ...Array.from({ length: 6 }, (_, i) => { const g = new THREE.CylinderGeometry(0.0058, 0.0058, 0.034, 7); g.rotateX(Math.PI / 2); g.translate(Math.cos((i / 6) * TAU) * 0.0145, Math.sin((i / 6) * TAU) * 0.0145, -0.018); return [g, col(0xd9a441)]; })]), vtx()); // ổ nạp nhanh của Sheriff
    this.vm = null; this.clip = null; this.run = 0; this.combo = 0; this.pose = [...HOLD]; this.S = new Float64Array(NS); this.T = new Float64Array(NS); this.F = new Float64Array(NS);
    this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.q = new THREE.Quaternion(); this.q2 = new THREE.Quaternion(); this.v = V(0, 0, 0); this.w = V(0, 0, 0); this.u = V(0, 0, 0);
    this.recoil = new Spring(6, 430, 0.58); this.sway = new Spring(4, 190, 0.72); this.body = new Spring(4, 150, 0.55); // giật súng / trễ theo chuột / thân người
    this.tgt = new Float64Array(4); this.ads = 0; this.phase = 0; this.vy = 0; this.aw = 0; this.pulse = 1; this.trig = 0; this.onSound = null;
  }

  get inspecting() { return !!this.clip?.inspect; }

  // ---------------------------------------------------------------- điều khiển từ trò chơi
  // đổi vũ khí. dur = thời gian rút (giây); nếu vừa ném thì chờ tay ném xong mới đưa vũ khí mới lên
  equip(vm, len, instant, skinId = null, dur = 0.6) {
    const next = { vm, len, skinId, dur, instant };
    if (instant || !this.vm) { this.toss = null; this.next = null; this._mount(next); return; }
    if (this.toss) { this._playGun({ ...THROWS[this.toss], T: THROW_T }, 0.03); this.vm.parts.body.visible = false; this.vm.parts.pin.visible = false; this.toss = null; next.dur = Math.max(0.15, dur - THROW_T); this.next = next; return; }
    if (this.next) { this.next = next; return; }
    this._mount(next);
  }

  throwing(strong) { this.toss = strong ? 'strong' : 'weak'; }

  swing(heavy) { if (!this.vm?.rig) return; this._play(heavy ? CLIPS.stab : this.combo++ % 2 ? CLIPS.slashB : CLIPS.slashA, { blend: 0.04, trail: true }); }

  inspect() { if (!this.vm || this.next) return; if (this.vm.rig) this._play(CLIPS.inspectKnife, { inspect: true, blend: 0.12 }); else if (this.gun.clip !== 'util') this._playGun(gunInspect(this.len), 0.12); }

  // ngừng inspect ngay (bắn, nạp đạn, ngắm)
  cancel() { if (this.inspecting) this._stop(0.12); }

  reload(T) { if (this.gun && RELOADS[this.gun.clip]) this._playGun({ ...RELOADS[this.gun.clip](this.gun), T, reload: true }, 0.08); }

  fire(w) {
    const g = this.gun; if (!g?.kick) return;
    if (this.clip) this._stop(0.07);
    const [z, rx, ry, rz] = g.kick, a = this.ads > 0.5 ? 0.55 : 1, s = Math.random() < 0.5 ? -1 : 1, k = 38, v = this.recoil.v;
    v[0] += z * k * a; v[1] += rx * k * a; v[2] += (Math.random() - 0.35) * ry * k * a; v[3] += s * (0.5 + Math.random() * 0.5) * rz * k * a; v[4] += z * 0.22 * k * a;
    this.pulse = 0; this.pulseT = Math.min(0.10, 0.75 / w.rate); this.trig = 1;
    if (this.gun.clip === 'revolver') this.cylTurn = (this.cylTurn || 0) + 1 / 6;
    if (g.act === 'bolt') this.boltAt = 0.06; else if (g.eject) this._eject(g);
  }

  _eject(g) {
    this.vm.group.updateWorldMatrix(true, false); if (this.vm.group.parent === null) return;
    const p = this.vm.group.localToWorld(V(...g.eject)), r = Math.random;
    this.shells.spawn(p, V(0.75 + r() * 0.45, 0.85 + r() * 0.4, 0.12 + r() * 0.25), g.shell ? 1.9 : g.act === 'bolt' ? 1.8 : g.clip === 'pistol' ? 0.9 : 1.15, g.shell ? 0xc0392b : 0xd9a441);
  }

  // ---------------------------------------------------------------- chọn đoạn hoạt ảnh
  _play(keys, { inspect = false, blend = 0.06, trail = false } = {}) {
    const from = [...this.pose]; from[6] -= Math.round(from[6]); // bỏ các vòng xoay đã xong
    this.clip = { keys, inspect, trail, blend, from, start: null, end: keys[keys.length - 1][0] };
  }

  _playGun(c, blend) {
    const comp = (tr, base) => (tr || base).map(([t, a, curl, x = 0, y = 0, z = 0]) => { const A = this.anchor[a] || this.anchor.pouch; return { k: [t, A.p.x + x, A.p.y + y, A.p.z + z, curl], q: A.q }; });
    this.F.set(this.S); this.F[iCP] %= 1;
    const L = comp(c.L, REST.L), R = comp(c.R, [[0, 'grip', 1]]);
    this.clip = { ...c, gun: true, blend, start: null, end: c.T, ei: 0, L, Lk: L.map((e) => e.k), R, Rk: R.map((e) => e.k) };
  }

  _stop(blend) {
    if (this.vm?.rig) { const from = [...this.pose]; from[6] -= Math.round(from[6]); this.clip = { keys: null, from, blend, start: null, end: blend }; } else { this._playGun({ ...REST, T: blend }, blend); this.clip.rest = true; }
  }

  _mount({ vm, len, skinId, dur, instant }) {
    if (this.vm) this._rest(this.vm);
    this.next = null; this.root.clear(); this.root.add(vm.group); this.vm = vm; this.len = len; this.skin = skinId; this.clip = null; this.trail.pts = []; this.combo = 0; this.boltAt = 0; this.cylTurn = 0; this.recoil.x.fill(0); this.recoil.v.fill(0);
    vm.group.add(this.R.pose); this.R.pose.visible = true;
    if (vm.rig) {
      this.gun = null; this.L.pose.removeFromParent(); this.R.pose.position.set(0, 0, 0); this.R.pose.quaternion.identity(); this.R.hand.scale.setScalar(1);
      this.pose = [...HOLD]; if (!instant) this._play(CLIPS.draw, { blend: 0 });
      return;
    }
    vm.group.add(this.L.pose); this.R.hand.scale.setScalar(HANDS); this.L.hand.scale.set(-HANDS, HANDS, HANDS);
    this.gun = { ...GUNS[vm.model] || GUNS.util, ...SKINS[skinId] }; this._anchors(vm);
    this.S.fill(0); this._target(null, 0); this.S.set(this.T);
    if (!instant) { const d = DRAWS[vm.model] || DRAWS[this.gun.clip]; this._playGun({ ...d(this.gun), T: dur }, 0); }
  }

  // các điểm tay có thể bám, tính theo hệ trục của súng
  _anchors(vm) {
    const g = this.gun, a = Math.PI / 2 - g.tilt, [x, y, z] = g.grip, A = { grip: { p: V(x, y, z), q: Q(a, 0, 0) }, pouch: { p: V(-0.14, -0.46, 0.06), q: Q(1.1, 0.5, 0.2) } };
    A.sup = g.two ? { p: V(x - 0.013, y - 0.014, z - 0.020), q: Q(a + 0.10, 0.22, 0.10) } : { p: V(0, (vm.sup?.[0] ?? -0.025) + 0.042, vm.sup?.[1] ?? -0.3), q: Q(0.12, 0.10, 1.22) };
    this.magC = V(0, -0.08, -0.18); this.magO = V(0, 0, 0);
    if (vm.parts.mag) {
      vm.group.updateWorldMatrix(true, true); const inv = new THREE.Matrix4().copy(vm.group.matrixWorld).invert(), b = new THREE.Box3(), t = new THREE.Box3();
      this._setPart(vm.parts.mag, null); vm.parts.mag.updateWorldMatrix(true, true);
      vm.parts.mag.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); b.union(t.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld).applyMatrix4(inv)); } });
      b.getCenter(this.magC); vm.parts.mag.parent.getWorldPosition(this.magO).applyMatrix4(inv);
      const h = b.max.y - b.min.y, wide = Math.max(0, (b.max.x - b.min.x) / 2 - 0.018);
      A.mag = g.two ? { p: V(this.magC.x, b.min.y - 0.012, this.magC.z), q: Q(0.35, 0.5, 1.25) } : { p: V(-wide, b.min.y + Math.min(h * 0.45, 0.062), this.magC.z - 0.004), q: Q(a - 0.15, 0.55, 0) };
    }
    const bt = g.bolt || [0, 0.05, 0];
    A.bolt = { p: V(bt[0] + 0.012, bt[1] - 0.004, bt[2] + 0.012), q: Q(0.55, 0.15, -0.55) };
    A.over = { p: V(bt[0] - 0.004, bt[1] - 0.006, bt[2]), q: Q(Math.PI - 0.25, 0.10, -1.42) };
    A.slap = { p: V(bt[0], bt[1] - 0.01, bt[2] + 0.02), q: Q(1.25, 0.15, 0.10) };
    A.cyl = { p: V(-0.034, 0.012, -0.068), q: Q(1.15, 0.55, 0.35) };
    A.load = { p: V(-0.066, -0.030, 0.016), q: Q(0.95, 0.35, 0.65) };
    A.pin = { p: V(-0.040, 0.050, -0.055), q: Q(1.0, 0.2, 0.75) };
    this.anchor = A;
  }

  _hand(off, clip, kk, tr, t) {
    const T = this.T, r = sample(clip[kk], t, 4), k = clip[tr]; T[off] = r[0]; T[off + 1] = r[1]; T[off + 2] = r[2]; T[off + 7] = r[3];
    let i = 0; while (i < k.length - 2 && t > k[i + 1].k[0]) i++;
    if (k.length > 1) this.q.copy(k[i].q).slerp(k[i + 1].q, smooth((t - k[i].k[0]) / (k[i + 1].k[0] - k[i].k[0]))); else this.q.copy(k[0].q);
    this.q.toArray(T, off + 3);
  }

  _target(c, u) {
    const T = this.T; T.fill(0);
    if (!c) { const { sup, grip } = this.anchor; sup.p.toArray(T, iL); sup.q.toArray(T, iL + 3); T[iL + 7] = 1; grip.p.toArray(T, iR); grip.q.toArray(T, iR + 3); T[iR + 7] = 1; if (this.gun.clip === 'util') { this.anchor.pouch.p.toArray(T, iL); T[iP] = 1; } return; }
    if (c.rest) { this._target(null, 0); return; }
    let r = sample(c.G, u, 6); for (let i = 0; i < 6; i++) T[i] = r[i];
    if (c.M) { r = sample(c.M, u, 6); for (let i = 0; i < 6; i++) T[iM + i] = r[i]; }
    for (const [n, i] of [['B', iB], ['BR', iBR], ['CS', iCS], ['CP', iCP], ['P', iP]]) if (c[n]) T[i] = sample(c[n], u, 1)[0];
    if (this.gun.clip === 'util' && !c.P) T[iP] = 1;
    this._hand(iL, c, 'Lk', 'L', u); this._hand(iR, c, 'Rk', 'R', u);
    if (c.LG) { // tay trái đi theo băng đạn
      const lg = sample(c.LG, u, 1)[0];
      if (lg > 0.001) {
        const A = this.anchor.mag; this.q2.setFromEuler(this.e.set(T[iM + 3], T[iM + 4], T[iM + 5]));
        this.v.copy(A.p).sub(this.magC).applyQuaternion(this.q2).add(this.magC); this.v.x += T[iM]; this.v.y += T[iM + 1]; this.v.z += T[iM + 2];
        this.q2.multiply(A.q); this.q.fromArray(T, iL + 3).slerp(this.q2, lg).toArray(T, iL + 3);
        T[iL] = lerp(T[iL], this.v.x, lg); T[iL + 1] = lerp(T[iL + 1], this.v.y, lg); T[iL + 2] = lerp(T[iL + 2], this.v.z, lg);
      }
    }
  }

  // ---------------------------------------------------------------- mỗi khung hình
  // s: { p: người chơi, hs: tốc độ ngang, runSpeed, scoped, w: vũ khí, reloading, acting: 'plant'|'defuse'|null, actK: 0..1 }
  update(now, s) {
    const dt = Math.min(0.05, Math.max(0, now - (this.last ?? now))); this.last = now;
    if (!this.vm) return;
    const c0 = this.clip;
    if (s.scoped || s.reloading) this.cancel();
    if (c0?.reload && !s.reloading && c0.start !== null && now - c0.start < c0.end - 0.08) this._stop(0.12); // nạp đạn bị ngắt
    if (this.boltAt > 0 && (this.boltAt -= dt) <= 0) { this.boltAt = 0; if (!this.clip || this.clip.rest) this._playGun({ ...BOLT, T: 1.05 }, 0.08); }
    this._motion(now, dt, s);
    const own = this.skin || this.vm.isModern, lit = this.inspecting ? (own || this.vm.rig ? 0.7 : 4) : this.clip?.reload && !own ? 1.8 : 0; // súng gốc màu rất tối nên soi mạnh hơn
    this.light.intensity += (lit - this.light.intensity) * Math.min(1, dt * 7); if (!lit && this.light.intensity < 0.01) this.light.intensity = 0;
    if (this.vm.rig) this._knife(now, dt, s); else this._gun(now, dt);
    this.shells.update(dt);
    this._acting(now, dt, s);
  }

  // chuyển động thân người: bước chân, trễ theo chuột, nghiêng khi đi ngang, nhún khi nhảy và tiếp đất, ngắm, giật
  _motion(now, dt, s) {
    const p = s.p, knife = !!this.vm.rig, on = p.onGround, amt = on ? Math.min(1, s.hs / s.runSpeed) : 0;
    this.run += (amt - this.run) * damp(10, dt); const r = this.run;
    this.phase += (s.hs * dt / 2.4) * Math.PI; // mỗi bước 2.4 m, khớp tiếng bước chân
    if (p.stepAcc < (this.stepAcc || 0) - 0.5) { const d = Math.round(this.phase / Math.PI) * Math.PI - this.phase; this.phase += d * 0.5; } this.stepAcc = p.stepAcc;
    const adsOn = s.scoped && !!(s.w?.ads || s.w?.scope); this.ads += ((adsOn ? 1 : 0) - this.ads) * damp(adsOn ? 19 : 14, dt); if (Math.abs(this.ads - (adsOn ? 1 : 0)) < 0.002) this.ads = adsOn ? 1 : 0;
    const a = smooth(this.ads), free = 1 - a * 0.86;
    // chuột
    if (dt > 0) {
      const wrap = Math.atan2(Math.sin(p.yaw - (this.yaw ?? p.yaw)), Math.cos(p.yaw - (this.yaw ?? p.yaw))), ry = clamp(wrap / dt, 9), rp = clamp((p.pitch - (this.pitch ?? p.pitch)) / dt, 7); this.yaw = p.yaw; this.pitch = p.pitch;
      const vx = p.vel.x * Math.cos(p.yaw) - p.vel.z * Math.sin(p.yaw), vz = p.vel.x * Math.sin(p.yaw) + p.vel.z * Math.cos(p.yaw), T = this.tgt;
      T[0] = -ry * 0.011; T[1] = -rp * 0.010; T[2] = -vx * 0.0075 - ry * 0.006; T[3] = clamp(vz, 6) * 0.0016; this.sway.step(dt, T);
      if (on && this.air && this.fall < -1) { this.body.v[0] -= Math.min(0.95, -this.fall * 0.13); this.body.v[1] -= Math.min(2.2, -this.fall * 0.30); } // tiếp đất
      if (!on && !this.air && p.vel.y > 2) { this.body.v[0] -= 0.16; this.body.v[1] += 0.5; } // bật nhảy
      this.air = !on; if (!on) this.fall = p.vel.y;
      T[0] = on ? 0 : clamp(-p.vel.y * 0.0055, 0.03); T[1] = on ? 0 : clamp(p.vel.y * 0.020, 0.10); T[2] = p.crouch * 0.055; T[3] = p.crouch; this.body.step(dt, T); this.recoil.step(dt);
    }
    const S = this.sway.x, B = this.body.x, K = this.recoil.x, ph = this.phase, sn = Math.sin(ph), c2 = Math.cos(2 * ph), still = (1 - r) * free, k = knife ? 0.8 : 1;
    const x = r * sn * 0.012 + S[0] * 0.22 - B[3] * 0.012, y = r * (-c2 * 0.0065 - 0.010) + Math.sin(now * 1.55) * 0.0022 * still + S[1] * 0.16 + B[0] + B[3] * 0.006, z = r * 0.014 + S[3];
    const rx = r * (Math.cos(2 * ph + 0.7) * 0.011 - 0.035) + S[1] * 0.9 + B[1] * 0.55 + Math.sin(now * 1.55 + 0.7) * 0.006 * still, ry = r * (sn * 0.012 + 0.03) + S[0] * 0.9, rz = r * (sn * 0.022 + 0.03) + S[2] + B[2] + Math.sin(now * 0.9) * 0.006 * still;
    const g = this.gun, ay = -(g?.ads ?? 0.14), h = HIP;
    this.root.position.set(lerp(h[0], 0, a) + x * free * k, lerp(h[1], ay, a) + y * free * k + K[4] * (1 - a), lerp(h[2], -0.36, a) + z * free + K[0]);
    this.root.rotation.set(rx * free * k + K[1], ry * free * k + K[2], rz * free * k + K[3], 'YXZ');
    this.pulse += dt; this.trig = Math.max(0, this.trig - dt * 9);
  }

  _gun(now, dt) {
    const c = this.clip, S = this.S, T = this.T, F = this.F;
    if (c) {
      if (c.start === null) c.start = now;
      const t = now - c.start, u = Math.min(1, t / c.end);
      this._target(c, u);
      const s = c.blend ? smooth(t / c.blend) : 1;
      if (s >= 1) S.set(T); else { for (let i = 0; i < NS; i++) S[i] = lerp(F[i], T[i], s); for (const o of [iL + 3, iR + 3]) this.q.fromArray(F, o).slerp(this.q2.fromArray(T, o), s).toArray(S, o); }
      while (c.ev && c.ei < c.ev.length && u >= c.ev[c.ei][0]) this._event(c.ev[c.ei++][1]);
      if (t >= c.end) { this.clip = null; if (this.next) { this._mount(this.next); this._gunOrKnife(now, dt); return; } this._target(null, 0); S.set(T); }
    }
    this._applyGun(c);
  }
  _gunOrKnife(now, dt) { if (this.vm.rig) this._knife(now, dt, {}); else this._gun(now, dt); }

  _event(name) {
    if (name === 'shell') { this._eject(this.gun); return; }
    if (name === 'dump') { this.vm.group.updateWorldMatrix(true, false); for (let i = 0; i < 6; i++) { const p = this.vm.group.localToWorld(V(-0.045 + Math.cos(i) * 0.014, 0.004 + Math.sin(i) * 0.014, -0.03)); this.shells.spawn(p, V((Math.random() - 0.5) * 0.25, -0.35 - Math.random() * 0.3, 0.12 + Math.random() * 0.2), 1.25); } }
    this.onSound?.(name);
  }

  _setPart(o, d, piv = this.magC, off = this.magO) {
    if (!d) { o.position.set(0, 0, 0); o.quaternion.identity(); return; }
    o.quaternion.setFromEuler(this.e.set(d[iM + 3], d[iM + 4], d[iM + 5]));
    o.position.copy(off).sub(piv).applyQuaternion(o.quaternion).add(piv).sub(off); o.position.x += d[iM]; o.position.y += d[iM + 1]; o.position.z += d[iM + 2];
  }

  _applyGun(c) {
    const S = this.S, vm = this.vm, g = vm.group, P = vm.parts, gun = this.gun;
    g.position.set(S[0], S[1], S[2]); g.quaternion.setFromEuler(this.e.set(S[3], S[4], S[5]));
    if (P.mag) this._setPart(P.mag, S);
    const pt = this.pulse / (this.pulseT || 0.1), back = pt < 1 && gun.slide ? Math.sin(Math.PI * Math.pow(pt, 0.55)) : 0;
    if (P.slide) P.slide.position.z = Math.max(S[iB], back) * gun.slide;
    if (P.bolt) { const a = S[iBR] * 0.95; P.bolt.quaternion.setFromAxisAngle(FWD, a); P.bolt.position.set(0, 0.034, 0).applyQuaternion(P.bolt.quaternion).multiplyScalar(-1); P.bolt.position.y += 0.034; P.bolt.position.z = S[iB] * 0.075; }
    if (P.cyl) {
      const turn = this.cylTurn || 0; this.cylShow = (this.cylShow || 0) + (turn - (this.cylShow || 0)) * 0.35; if (!turn) this.cylShow = 0;
      const sw = S[iCS] * 1.65, sp = (S[iCP] + this.cylShow) * TAU; this.q.setFromAxisAngle(FWD, sw); this.v.copy(CYL_C).sub(CYL_P).applyQuaternion(this.q).add(CYL_P);
      P.cyl.quaternion.setFromAxisAngle(FWD, sw + sp); P.cyl.position.copy(CYL_C).applyQuaternion(P.cyl.quaternion).multiplyScalar(-1).add(this.v);
      const u = c?.prop && c.start !== null ? (this.last - c.start) / c.end : -1, show = u > 0 && u > c?.prop?.[0] && u < c.prop[1];
      if (show && this.loader.parent !== g) g.add(this.loader); this.loader.visible = show;
      if (show) { this.loader.position.set(S[iL] + 0.022, S[iL + 1] + 0.032, S[iL + 2] - 0.022); }
    }
    if (P.pin) P.pin.visible = P.body.visible && S[iP] < 0.5;
    const { L, R } = this;
    L.pose.position.fromArray(S, iL); L.pose.quaternion.fromArray(S, iL + 3).normalize(); L.setCurl(S[iL + 7], S[iL + 7]);
    R.pose.position.fromArray(S, iR); R.pose.quaternion.fromArray(S, iR + 3).normalize(); R.setCurl(S[iR + 7], gun.clip === 'util' ? S[iR + 7] : lerp(S[iR + 7] * 0.62, 0.86, this.trig) * (S[iR + 7] > 0.5 ? 1 : S[iR + 7] * 2));
    this.root.updateWorldMatrix(true, true);
    this._aim(R, ELBOW_R); this._aim(L, ELBOW_L);
  }

  _knife(now, dt, s) {
    const pose = this.pose, c = this.clip; let target = HOLD;
    if (c) {
      if (c.start === null) c.start = now;
      const t = now - c.start; if (c.keys) target = sample(c.keys, Math.min(t, c.end));
      const k = c.blend ? smooth(t / c.blend) : 1; for (let i = 0; i < N; i++) pose[i] = lerp(c.from[i], target[i], k);
      if (t >= c.end) { this.clip = null; for (let i = 0; i < N; i++) pose[i] = HOLD[i]; }
    } else for (let i = 0; i < N; i++) pose[i] = HOLD[i];
    const vm = this.vm, g = vm.group, spin = vm.rig.spin, r = this.clip ? this.run * 0.25 : this.run; let [x, y, z, rx, ry, rz] = pose;
    y += Math.sin(now * 1.7) * 0.0028 - r * 0.012; rx += Math.sin(now * 1.7 + 0.6) * 0.018 - r * 0.24; rz += Math.sin(now * 1.1) * 0.014 + r * 0.16 + Math.sin(this.phase) * 0.05 * r; ry += r * 0.20 + Math.cos(this.phase) * 0.035 * r; // thở nhẹ khi đứng yên, hạ và nghiêng dao khi chạy
    g.position.set(x, y, z); g.quaternion.setFromEuler(this.e.set(rx, ry, rz));
    const L = pose[7]; spin.quaternion.setFromAxisAngle(this.v.set(1, 0, 0), pose[6] * TAU);
    this.q.copy(g.quaternion).invert(); // nâng dao thẳng đứng theo màn hình khi tung
    spin.position.copy(PIVOT).applyQuaternion(spin.quaternion).multiplyScalar(-1).add(PIVOT).add(this.v.set(-0.1 * L, L, -0.55 * L).applyQuaternion(this.q));
    this.R.setCurl(pose[8], pose[9]); this.root.updateWorldMatrix(true, true); this._aim(this.R, ELBOW_KNIFE);
    if (c?.trail && now - c.start > 0.04 && now - c.start < 0.26) this.trail.push(spin.localToWorld(V(0, 0, -0.10)), spin.localToWorld(V(0, 0.004, -0.284)), now);
    this.trail.update(now);
  }

  // đặt / gỡ bom: hạ vũ khí, hai tay bấm thiết bị
  _acting(now, dt, s) {
    const on = !!s.acting; if (!on && this.aw === 0) return;
    if (!this.dev) { this.dev = { ...buildDevice(), R: buildHand(false, 1.05), L: buildHand(true, 1.05), t0: 0 }; this.dev.root = new THREE.Group(); this.dev.root.add(this.dev.g, this.dev.R.pose, this.dev.L.pose); this.scene.add(this.dev.root); }
    const d = this.dev; if (on && this.aw === 0) d.t0 = now; if (on) d.k = s.actK;
    this.aw = Math.max(0, Math.min(1, this.aw + (on ? dt : -dt) / 0.30));
    const down = smooth(this.aw * 1.8), up = smooth((this.aw - 0.35) / 0.65), t = now - d.t0, defuse = s.acting === 'defuse';
    this.root.position.y -= down * 0.42; this.root.rotation.x -= down * 0.7; this.root.updateWorldMatrix(true, true);
    d.root.visible = up > 0; if (!up) return;
    d.root.position.set(0.0, -0.165 - (1 - up) * 0.36 + Math.sin(now * 1.7) * 0.002, -0.44); d.root.rotation.set(0.62 - (1 - up) * 0.5, defuse ? 0.10 : -0.06, Math.sin(now * 1.3) * 0.010);
    d.bar.scale.x = Math.max(0.01, d.k || 0); d.bar.position.x = -0.045 - 0.039 * (1 - (d.k || 0)); d.bar.material.color.setHex(defuse ? 0x4ade80 : 0xff4d4d);
    const bl = (now * lerp(2, 9, d.k || 0)) % 1 < 0.5; d.led.material.color.setHex(defuse ? (bl ? 0x4ade80 : 0x14532d) : bl ? 0xff3333 : 0x4a0d0d);
    // tay phải bấm lần lượt các phím, tay trái giữ hộp
    const beat = t * 3.6, i = Math.floor(beat), f = beat - i, h = (n) => { const v = Math.sin(n * 12.9898) * 43758.5453; return Math.floor((v - Math.floor(v)) * 9); }, a = h(i), b = h(i + 1), m = smooth(f / 0.55), press = Math.max(0, Math.sin(clamp((f - 0.6) / 0.35, 1) * Math.PI) * (f > 0.6 ? 1 : 0));
    const kx = lerp(a % 3, b % 3, m), kz = lerp((a / 3) | 0, (b / 3) | 0, m);
    d.R.pose.position.set(0.052 + kx * 0.021, 0.090 - press * 0.012 + Math.sin(m * Math.PI) * 0.010, 0.062 + kz * 0.021); d.R.pose.quaternion.copy(Q(0.15, 0.25, -0.25)); d.R.setCurl(0.85, 0.12 + press * 0.06);
    d.L.pose.position.set(-0.128, 0.004, 0.010); d.L.pose.quaternion.copy(Q(0.1, 0.05, 0.55)); d.L.setCurl(0.62, 0.55);
    d.root.updateWorldMatrix(true, true); this._aim(d.R, V(0.34, -0.50, -0.02)); this._aim(d.L, V(-0.36, -0.50, -0.02));
  }

  // hướng cẳng tay từ cổ tay về khuỷu cố định ngoài màn hình
  _aim(h, elbow) { h.arm.quaternion.setFromUnitVectors(FWD, h.hand.worldToLocal(this.w.copy(elbow)).sub(h.arm.position).normalize()); h.arm.updateMatrixWorld(true); }

  _rest(vm) {
    vm.group.position.set(0, 0, 0); vm.group.quaternion.identity(); this.loader.removeFromParent();
    const P = vm.parts || {}; for (const n of ['mag', 'slide', 'bolt', 'cyl']) if (P[n]) { P[n].position.set(0, 0, 0); P[n].quaternion.identity(); } if (P.body) P.body.visible = P.pin.visible = true;
  }
}
