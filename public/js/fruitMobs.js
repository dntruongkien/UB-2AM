import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Quái, NPC, trái nằm đất, thanh máu và bóng chân của chế độ Trái Lạ.
// Mỗi loại quái chỉ tốn 5 lượt vẽ dù có bao nhiêu con: từng bộ phận là một InstancedMesh.
// Hệ trục: -z là trước mặt (yaw = 0), y lên, x bên phải. Gốc ở giữa hai bàn chân, đơn vị mét.

const smooth = (v) => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t); };
const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ');
const P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color();

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

// ---------------------------------------------------------------- gom khối màu đỉnh; glow: phần tự phát sáng
class Kit {
  constructor() { this.list = []; }
  add(geo, color, at = [0, 0, 0], rot = [0, 0, 0], glow = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(M.makeRotationFromEuler(new THREE.Euler(...rot)).setPosition(...at));
    g.deleteAttribute('uv');
    const n = g.attributes.position.count, c = new Float32Array(n * 3), e = new Float32Array(n).fill(glow);
    C.set(color);
    for (let i = 0; i < n; i++) { c[i * 3] = C.r; c[i * 3 + 1] = C.g; c[i * 3 + 2] = C.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.setAttribute('aGlow', new THREE.BufferAttribute(e, 1));
    this.list.push(g);
    return this;
  }
  box(w, h, d, color, at, rot, glow) { return this.add(new THREE.BoxGeometry(w, h, d), color, at, rot, glow); }
  tube(r0, r1, h, color, at, rot, glow, seg = 9) { return this.add(new THREE.CylinderGeometry(r0, r1, h, seg), color, at, rot, glow); }
  ball(r, color, at, glow, sy = 1) { return this.add(new THREE.SphereGeometry(r, 12, 9).scale(1, sy, 1), color, at, undefined, glow); }
  // tảng đá: khối 20 mặt bị bóp méo, mặt phẳng sắc cạnh
  rock(r, color, at, seed, glow, sq = [1, 1, 1]) {
    const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position, seen = new Map(), rnd = rng(seed);
    for (let i = 0; i < p.count; i++) {
      const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join();
      if (!seen.has(k)) seen.set(k, 0.78 + rnd() * 0.36);
      const m = seen.get(k);
      p.setXYZ(i, p.getX(i) * m * sq[0], p.getY(i) * m * sq[1], p.getZ(i) * m * sq[2]);
    }
    g.computeVertexNormals();
    return this.add(g, color, at, [0, 0, 0], glow);
  }
  geo() { return mergeGeometries(this.list, false); }
}

let MAT = null;
function material() {
  if (MAT) return MAT;
  MAT = new THREE.MeshLambertMaterial({ vertexColors: true });
  MAT.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vGlow;');
  };
  return MAT;
}

// ---------------------------------------------------------------- hình từng loại
const SKIN = 0xc99672;
/** Người: thân, tay, chân tách rời để cử động. look: màu áo quần, mũ, vũ khí. */
function human(look) {
  const body = new Kit(), arm = [new Kit(), new Kit()], leg = [new Kit(), new Kit()];
  body.tube(0.20, 0.165, 0.52, look.top, [0, 1.14, 0], [0, 0, 0], 0, 12);
  body.ball(0.195, look.top, [0, 1.38, 0], 0, 0.5);
  body.tube(0.17, 0.175, 0.14, look.pants, [0, 0.87, 0], [0, 0, 0], 0, 12);
  body.box(0.36, 0.045, 0.30, look.belt ?? 0x1c1917, [0, 0.93, 0]);
  body.tube(0.055, 0.062, 0.12, SKIN, [0, 1.46, 0]);
  body.ball(0.125, SKIN, [0, 1.62, 0], 0, 1.12);
  body.box(0.03, 0.035, 0.035, 0xb98460, [0, 1.60, -0.13]);
  for (const s of [-1, 1]) body.box(0.032, 0.016, 0.02, 0x111111, [s * 0.048, 1.645, -0.115]);
  look.extra?.(body);
  for (const i of [0, 1]) {
    const s = i ? 1 : -1;
    const sleeve = look.sleeve ?? 0.15;
    arm[i].ball(0.070, sleeve ? look.top : SKIN, [0, 0, 0]);
    if (sleeve) arm[i].tube(0.066, 0.060, sleeve, look.top, [0, -sleeve / 2, 0]);
    arm[i].tube(0.050, 0.038, 0.50, look.long ? look.top : SKIN, [0, -0.27, 0]);
    arm[i].box(0.06, 0.09, 0.07, SKIN, [0, -0.56, 0]);
    look.arm?.(arm[i], s);
    leg[i].tube(0.088, 0.060, 0.76, look.pants, [0, -0.38, 0]);
    look.leg?.(leg[i], s);
    leg[i].box(0.095, 0.07, 0.25, look.shoe ?? 0x18181b, [0, -0.81, -0.045]);
  }
  return { body, arm, leg, shoulder: [0.27, 1.37], hip: [0.095, 0.85] };
}

const LOOKS = {
  // áo ba lỗ trắng, quần bò, dép, gậy gỗ
  giangho: () => human({
    top: 0xd6d3cd, pants: 0x334155, sleeve: 0, shoe: 0x3f3f46,
    extra: (b) => { b.ball(0.135, 0x18130f, [0, 1.675, 0.015], 0, 0.85); b.box(0.26, 0.03, 0.26, 0x9f1d1d, [0, 1.70, 0]); b.box(0.20, 0.13, 0.02, 0x1d4e4a, [0.05, 1.20, -0.185], [0.1, 0, 0.3]); },
    arm: (a, s) => { a.tube(0.053, 0.050, 0.10, 0x1d4e4a, [0, -0.17, 0]); if (s > 0) a.tube(0.032, 0.022, 0.85, 0x6b4a2b, [0, -0.60, -0.30], [Math.PI / 2 - 0.25, 0, 0]); },
  }),
  // đồ bảo hộ lấm than, mũ lò, khăn che mặt, cuốc chim
  thophi: () => human({
    top: 0x3b4650, pants: 0x2b2f36, long: true, shoe: 0x17181b, belt: 0x5b4128,
    extra: (b) => {
      b.tube(0.150, 0.150, 0.02, 0xa8801f, [0, 1.70, -0.01], [0, 0, 0], 0, 14); b.ball(0.135, 0xa8801f, [0, 1.70, 0], 0, 0.8);
      b.tube(0.03, 0.03, 0.04, 0xf4dca0, [0, 1.755, -0.13], [Math.PI / 2, 0, 0], 0.9);
      b.box(0.20, 0.10, 0.10, 0x6b2f25, [0, 1.565, -0.085]); b.box(0.09, 0.14, 0.04, 0x6b2f25, [0.02, 1.47, -0.15]);
      for (const x of [-0.10, 0.10]) b.box(0.035, 0.44, 0.02, 0xa9812e, [x, 1.16, -0.19], [0.06, 0, 0]);
      b.box(0.26, 0.30, 0.16, 0x4a3f31, [0, 1.20, 0.23]); for (const [x, y] of [[-0.06, 1.37], [0.05, 1.38], [0, 1.36]]) b.ball(0.06, 0x17181c, [x, y, 0.23]);
    },
    arm: (a, s) => {
      if (s < 0) return;
      a.tube(0.018, 0.022, 0.78, 0x6b4a2b, [0, -0.60, -0.28], [Math.PI / 2 - 0.2, 0, 0]);
      a.box(0.045, 0.30, 0.045, 0x6d747c, [0, -0.67, -0.65], [0.2, 0, 0]); a.box(0.035, 0.14, 0.035, 0x858d96, [0, -0.86, -0.58], [-0.35, 0, 0]);
    },
    leg: (l) => l.tube(0.078, 0.07, 0.30, 0x17181b, [0, -0.64, 0]),
  }),
  nguoithan: () => golem({ stone: [0x23242a, 0x2f3138, 0x191a1f], vein: 0xd9651b, lamp: true, seed: 3 }),
  nguoida: () => golem({ stone: [0x767a72, 0x8a8d84, 0x5f645c], vein: 0x86a35a, moss: 0x4d6b34, seed: 11 }),
  vuathan: () => golem({ stone: [0x1d1e23, 0x2a2c33, 0x141519], vein: 0xe2641a, crown: 0x101114, seed: 23, big: true }),
  thanda: () => golem({ stone: [0x6b7068, 0x81867b, 0x545a51], vein: 0x9cc26a, moss: 0x42602c, pine: true, seed: 37, big: true }),
};

function golem({ stone, vein, lamp, moss, crown, pine, seed, big }) {
  const body = new Kit(), arm = [new Kit(), new Kit()], leg = [new Kit(), new Kit()];
  const rnd = rng(seed), pick = () => stone[Math.floor(rnd() * stone.length)];
  const wide = big ? 1.18 : 1;
  body.rock(0.36, stone[0], [0, 1.18, 0.02], seed, 0, [1.12 * wide, 1.0, 0.86]);
  body.rock(0.24, pick(), [0, 0.86, 0], seed + 1, 0, [1.15, 0.8, 0.95]);
  for (const s of [-1, 1]) body.rock(0.20, pick(), [s * 0.32 * wide, 1.40, 0.02], seed + 2 + s, 0, [1.1, 0.9, 1]);
  body.rock(0.17, stone[1], [0, 1.60, -0.08], seed + 5, 0, [1, 0.95, 0.95]);
  // mắt và khe nứt phát sáng
  for (const s of [-1, 1]) body.box(0.055, 0.022, 0.03, vein, [s * 0.062, 1.62, -0.235], [0, 0, s * 0.25], 1.5);
  for (const [x, y, r, l] of [[-0.10, 1.28, 0.5, 0.26], [0.06, 1.16, -0.7, 0.22], [0.15, 1.30, 0.2, 0.16], [-0.02, 1.04, 0.9, 0.15]]) body.box(0.022, l, 0.03, vein, [x * wide, y, -0.315], [0.05, 0, r], 0.75);
  if (lamp) { // mũ thợ mỏ
    body.ball(0.185, 0xa8801f, [0, 1.70, -0.06], 0, 0.72); body.tube(0.215, 0.215, 0.022, 0xa8801f, [0, 1.70, -0.08], [0, 0, 0], 0, 14);
    body.tube(0.042, 0.042, 0.05, 0xf4dca0, [0, 1.76, -0.235], [Math.PI / 2, 0, 0], 0.9);
  }
  if (moss) for (const [x, y, z, r] of [[-0.30, 1.52, 0.02, 0.15], [0.33, 1.50, 0.05, 0.12], [0.05, 1.72, -0.04, 0.12], [0.12, 1.36, 0.22, 0.16]]) body.rock(r, moss, [x * wide, y, z], seed + 40 + x * 10, 0, [1.2, 0.45, 1.1]);
  if (crown) for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; body.tube(0, 0.045, 0.24, crown, [Math.sin(a) * 0.13, 1.80, -0.08 + Math.cos(a) * 0.13], [Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35], 0, 5); body.ball(0.02, vein, [Math.sin(a) * 0.13, 1.72, -0.08 + Math.cos(a) * 0.13], 1.2); }
  if (pine) for (const [x, z, h] of [[-0.34, 0.10, 0.62], [0.30, 0.14, 0.5], [0.0, 0.26, 0.74]]) {
    body.tube(0.018, 0.026, h * 0.5, 0x4a3524, [x, 1.45 + h * 0.25, z]);
    for (let i = 0; i < 3; i++) body.tube(0, h * (0.24 - i * 0.055), h * 0.38, i % 2 ? 0x35522b : 0x2c4724, [x, 1.45 + h * (0.42 + i * 0.22), z], [0, i, 0], 0, 7);
  }
  for (const i of [0, 1]) {
    const s = i ? 1 : -1, q = seed + 10 + i * 5;
    arm[i].rock(0.13, pick(), [0, -0.14, 0], q, 0, [0.95, 1.4, 0.95]);
    arm[i].box(0.05, 0.05, 0.05, vein, [0, -0.32, 0], [0.4, 0.4, 0], 0.8);
    arm[i].rock(big ? 0.21 : 0.175, pick(), [s * 0.02, -0.52, 0], q + 1, 0, [1, 1.25, 1]);
    arm[i].rock(big ? 0.17 : 0.13, stone[0], [0, -0.74, -0.02], q + 2, 0, [1.1, 0.8, 1.1]);
    leg[i].rock(0.145, pick(), [0, -0.18, 0], q + 3, 0, [1, 1.35, 1]);
    leg[i].rock(0.16, pick(), [0, -0.55, 0], q + 4, 0, [1, 1.15, 1]);
    leg[i].box(0.22, 0.12, 0.30, stone[2], [0, -0.72, -0.03]);
  }
  return { body, arm, leg, shoulder: [0.42 * wide, 1.38], hip: [0.17, 0.78], golem: true };
}

/** NPC đứng yên: gộp thành một lưới. */
export function buildNpc(id) {
  const guard = id === 'quest';
  const h = human(guard ? {
    top: 0x2f5582, pants: 0x1e293b, long: true, belt: 0x111111, shoe: 0x0f0f12,
    extra: (b) => {
      b.tube(0.15, 0.135, 0.07, 0x1f3a5c, [0, 1.75, 0], [0, 0, 0], 0, 14); b.tube(0.17, 0.15, 0.045, 0x1f3a5c, [0, 1.80, 0], [0, 0, 0], 0, 14); b.box(0.17, 0.015, 0.10, 0x0b0b0d, [0, 1.715, -0.16], [0.2, 0, 0]);
      b.box(0.04, 0.04, 0.02, 0xd4a72c, [0, 1.785, -0.155]); b.box(0.055, 0.07, 0.02, 0xd4a72c, [-0.09, 1.30, -0.185]); b.box(0.09, 0.02, 0.03, 0x6b6660, [0, 1.565, -0.125]);
    },
  } : {
    top: 0x7a3e63, pants: 0x1c1917, long: true, shoe: 0x6b4a2b,
    extra: (b) => { b.tube(0, 0.33, 0.20, 0xd9c48f, [0, 1.80, 0], [0, 0, 0], 0, 20); b.ball(0.13, 0x17120f, [0, 1.63, 0.03], 0, 1.1); b.box(0.12, 0.26, 0.06, 0x17120f, [0, 1.45, 0.12]); },
  });
  const all = [h.body.geo()];
  for (const i of [0, 1]) {
    const s = i ? 1 : -1;
    all.push(h.arm[i].geo().applyMatrix4(M.makeRotationFromEuler(new THREE.Euler(guard ? -0.15 : -0.55, 0, s * 0.10)).setPosition(s * h.shoulder[0], h.shoulder[1], 0)));
    all.push(h.leg[i].geo().applyMatrix4(M.makeTranslation(s * h.hip[0], h.hip[1], 0)));
  }
  const g = new THREE.Group();
  g.add(new THREE.Mesh(mergeGeometries(all, false), material()));
  if (!guard) { // sạp trái cây
    const k = new Kit();
    k.box(1.7, 0.07, 0.75, 0x7c5a38, [0, 0.78, -0.75]);
    for (const x of [-0.75, 0.75]) for (const z of [-0.45, -1.05]) k.box(0.07, 0.78, 0.07, 0x5b4128, [x, 0.39, z]);
    const cols = [0x7fae9f, 0xb9552b, 0x6d9cc0, 0xa8923c, 0x5d4488, 0x9aa4a8];
    cols.forEach((c, i) => { const x = -0.65 + i * 0.26; k.ball(0.105, c, [x, 0.90, -0.66]); k.ball(0.09, c, [x + 0.1, 0.89, -0.90]); k.box(0.012, 0.07, 0.012, 0x3f5a2a, [x, 1.02, -0.66]); });
    for (const x of [-0.8, 0.8]) k.box(0.05, 2.3, 0.05, 0x5b4128, [x, 1.15, -1.1]);
    k.box(1.9, 0.04, 1.1, 0x8a2f2f, [0, 2.3, -0.75], [0.14, 0, 0]); k.box(1.9, 0.18, 0.03, 0xd8cfb8, [0, 2.14, -1.28]);
    g.add(new THREE.Mesh(k.geo(), material()));
  }
  return g;
}

/** Trái lạ: quả vườn quen thuộc (mơ, vải, na, cam, sim, mít) lốm đốm sáng màu của sức mạnh bên trong. */
const onBall = (n, fn) => { for (let i = 0; i < n; i++) { const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996; fn(Math.cos(a) * r, y, Math.sin(a) * r); } };
const FRUIT = {
  gio: (k) => { k.ball(0.17, 0xb4bf55, [0, 0, 0], 0, 0.96); k.ball(0.10, 0xc99a4a, [0.075, 0.03, -0.05]); return [0.17, 1]; },
  lua: (k) => { k.ball(0.16, 0x9c3329, [0, 0, 0]); onBall(70, (x, y, z) => k.ball(0.022, y > 0.3 ? 0xb8463a : 0x8c2c24, [x * 0.158, y * 0.158, z * 0.158])); return [0.175, 1]; },
  bang: (k) => { k.ball(0.16, 0x6f9484, [0, 0, 0]); onBall(46, (x, y, z) => k.ball(0.040, y > 0 ? 0xa3c2b2 : 0x8db3a2, [x * 0.15, y * 0.15, z * 0.15])); return [0.185, 1]; },
  set: (k) => { k.ball(0.18, 0xd07f1c, [0, 0, 0], 0, 0.92); k.ball(0.03, 0x8a6a1f, [0, 0.155, 0], 0, 0.5); return [0.18, 0.92]; },
  bongtoi: (k) => { k.ball(0.15, 0x3c2652, [0, 0, 0], 0, 1.15); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; k.tube(0, 0.035, 0.09, 0x6d5668, [Math.sin(a) * 0.07, 0.185, Math.cos(a) * 0.07], [Math.cos(a) * 0.6, 0, -Math.sin(a) * 0.6], 0, 4); } return [0.15, 1.15]; },
  chandong: (k) => { k.ball(0.19, 0x6f7a34, [0, 0, 0], 0, 1.35); onBall(90, (x, y, z) => { E.set(0, 0, 0); Q.setFromUnitVectors(P.set(0, 1, 0), S.set(x, y / 1.35, z).normalize()); E.setFromQuaternion(Q, 'XYZ'); k.tube(0, 0.024, 0.04, 0x8f9a48, [x * 0.195, y * 0.262, z * 0.195], [E.x, E.y, E.z], 0, 4); }); E.order = 'YXZ'; return [0.205, 1.35]; },
};
export function buildFruit(id, color) {
  const k = new Kit(), [r, sy] = FRUIT[id](k);
  onBall(9, (x, y, z) => k.ball(0.022, color, [x * r, y * r * sy, z * r], 1.1));
  const top = r * sy; k.tube(0.010, 0.014, 0.09, 0x4d5b2a, [0, top + 0.03, 0], [0, 0, 0.2]);
  if (id !== 'bongtoi') k.box(0.13, 0.008, 0.06, 0x55702f, [0.06, top + 0.05, 0], [0, 0.3, 0.35]);
  return new THREE.Mesh(k.geo(), material());
}

// ---------------------------------------------------------------- vẽ cả đàn
const CAP = 12;

export class MobPack {
  constructor(scene, cfg) {
    this.cfg = cfg;
    this.ids = Object.keys(cfg);
    this.group = new THREE.Group();
    scene.add(this.group);
    this.kinds = this.ids.map((id) => {
      const look = LOOKS[id](), cap = cfg[id].boss ? 2 : CAP;
      const parts = [look.body, look.arm[0], look.arm[1], look.leg[0], look.leg[1]].map((k) => {
        const m = new THREE.InstancedMesh(k.geo(), material(), cap);
        m.frustumCulled = false; m.count = 0;
        m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
        this.group.add(m); return m;
      });
      return { look, parts, cap, scale: cfg[id].scale };
    });
    this.anim = new Map(); // id quái -> trạng thái hoạt ảnh
    this.corpses = [];
  }

  /** Quái vừa chết: giữ lại một lúc cho nó đổ xuống. */
  die(id) { const a = this.anim.get(id); if (a) { a.dead = 0; this.corpses.push(a); this.anim.delete(id); } }
  hurt(id) { const a = this.anim.get(id); if (a) a.flash = 1; }

  /** list: [{ id, type, x, z, yaw, st, fl }] đã nội suy. */
  update(list, now, dt) {
    const seen = new Set(), rows = this.kinds.map(() => []);
    for (const m of list) {
      seen.add(m.id);
      let a = this.anim.get(m.id);
      if (!a) this.anim.set(m.id, a = { x: m.x, z: m.z, phase: Math.random() * 6, speed: 0, strike: 9, wind: 0, flash: 0, born: 0, type: m.type, seed: Math.random() * 9 });
      const v = dt > 0 ? Math.hypot(m.x - a.x, m.z - a.z) / dt : 0, k = this.kinds[m.type].scale;
      a.speed += (Math.min(v, 9) - a.speed) * Math.min(1, dt * 10);
      a.phase += (a.speed * dt * 2.9) / k;
      if (a.st >= 2 && a.st !== 3 && !(m.st >= 2 && m.st !== 3)) { a.strike = 0; a.kind = a.st; }
      a.wind = m.st >= 2 && m.st !== 3 ? Math.min(1, a.wind + dt * 3.2) : 0;
      Object.assign(a, { x: m.x, z: m.z, yaw: m.yaw, st: m.st, fl: m.fl });
      a.strike += dt; a.flash = Math.max(0, a.flash - dt * 6); a.born = Math.min(1, a.born + dt * 2.2);
      rows[m.type].push(a);
    }
    for (const id of this.anim.keys()) if (!seen.has(id)) this.anim.delete(id);
    this.corpses = this.corpses.filter((a) => (a.dead += dt) < 1.6);
    for (const a of this.corpses) rows[a.type].push(a);
    rows.forEach((r, i) => this._draw(this.kinds[i], r.slice(0, this.kinds[i].cap), now));
  }

  _draw({ look, parts, scale }, rows, now) {
    const [sx, sy] = look.shoulder, [hx, hy] = look.hip, heavy = look.golem;
    rows.forEach((a, i) => {
      const mv = Math.min(1, a.speed / 2.2), sw = Math.sin(a.phase) * (heavy ? 0.5 : 0.72) * mv, frozen = a.st === 3;
      const breath = frozen ? 0 : Math.sin(now * 1.8 + a.seed) * 0.012;
      // vung: gồng (wind) rồi đánh xuống trong 0,18 giây
      const st = a.strike < 0.5 ? a.strike : 9, hit = st < 0.18 ? smooth(st / 0.18) : st < 0.5 ? 1 - smooth((st - 0.18) / 0.32) : 0;
      const kind = a.wind ? a.st : a.kind, both = kind === 4 || kind === 5;
      const up = smooth(a.wind) * 2.5, down = hit * 1.25;
      let rx = -sw, lx = sw;
      if (a.wind || hit) { rx = a.wind ? up : down; if (both) lx = rx; }
      const fall = a.dead !== undefined ? smooth(a.dead / 0.45) : 0, sink = a.dead > 0.9 ? (a.dead - 0.9) / 0.7 : 0;
      const lean = (a.wind ? -0.16 * smooth(a.wind) : 0) + hit * 0.30 + mv * 0.10;
      const s = scale * (0.35 + 0.65 * smooth(a.born ?? 1));
      E.set(-lean + fall * 1.5, a.yaw, Math.sin(a.phase) * 0.05 * mv * (heavy ? 2 : 1));
      M.compose(P.set(a.x, -sink * scale * 0.8 + fall * 0.16 * scale + Math.abs(Math.cos(a.phase)) * 0.04 * mv * scale, a.z), Q.setFromEuler(E), S.setScalar(s));
      parts[0].setMatrixAt(i, M2.copy(M).multiply(LOCAL(0, breath, 0, 0, 0, 0)));
      parts[1].setMatrixAt(i, M2.copy(M).multiply(LOCAL(-sx, sy + breath, 0, lx, 0, -0.10 - fall * 0.8)));
      parts[2].setMatrixAt(i, M2.copy(M).multiply(LOCAL(sx, sy + breath, 0, rx, 0, 0.10 + fall * 0.8)));
      parts[3].setMatrixAt(i, M2.copy(M).multiply(LOCAL(-hx, hy, 0, -sw * 0.9 + lean, 0, 0)));
      parts[4].setMatrixAt(i, M2.copy(M).multiply(LOCAL(hx, hy, 0, sw * 0.9 + lean, 0, 0)));
      C.setRGB(1, 1, 1);
      if (frozen) C.setRGB(0.62, 0.86, 1.15); else if (a.fl & 8) C.setRGB(1.35, 0.85, 0.62); else if (a.fl & 4) C.setRGB(0.78, 0.92, 1.05);
      if (a.flash) C.lerp(WHITE, a.flash * 0.6);
      for (const p of parts) p.setColorAt(i, C);
    });
    for (const p of parts) { p.count = rows.length; p.instanceMatrix.needsUpdate = true; p.instanceColor.needsUpdate = true; }
  }

  dispose() { for (const k of this.kinds) for (const p of k.parts) { p.geometry.dispose(); p.dispose(); } }
}
const WHITE = new THREE.Color(2.4, 2.0, 1.8);
const LE = new THREE.Euler(), LQ = new THREE.Quaternion(), LM = new THREE.Matrix4(), LP = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
function LOCAL(x, y, z, rx, ry, rz) { return LM.compose(LP.set(x, y, z), LQ.setFromEuler(LE.set(rx, ry, rz)), ONE); }

// ---------------------------------------------------------------- thanh máu và bóng dưới chân, mỗi thứ một lượt vẽ
export class Bars {
  constructor(scene, cap = 64) {
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv;
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); // x, y, z, bề ngang
    this.val = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); // phần máu, màu
    g.setAttribute('aPos', this.pos); g.setAttribute('aVal', this.val);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'attribute vec4 aPos; attribute vec4 aVal; varying vec2 vUv; varying vec4 vVal; void main(){ vUv=uv; vVal=aVal; vec4 p=modelViewMatrix*vec4(aPos.xyz,1.0); p.xy+=position.xy*vec2(aPos.w,0.11); gl_Position=projectionMatrix*p; }',
      fragmentShader: 'varying vec2 vUv; varying vec4 vVal; void main(){ float e=step(0.02,vUv.x)*step(vUv.x,0.98)*step(0.18,vUv.y)*step(vUv.y,0.82); vec3 c=vUv.x<0.02+0.96*vVal.x?vVal.yzw*(0.72+0.4*vUv.y):vec3(0.09,0.10,0.13); gl_FragColor=vec4(mix(vec3(0.02),c,e),0.92);\n#include <colorspace_fragment>\n}',
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.cap = cap; this.n = 0;
    scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  add(x, y, z, w, frac, color) {
    if (this.n >= this.cap) return;
    this.pos.setXYZW(this.n, x, y, z, w); C.setHex(color); this.val.setXYZW(this.n, frac, C.r, C.g, C.b); this.n++;
  }
  end() { this.mesh.geometry.instanceCount = this.n; this.mesh.visible = this.n > 0; this.pos.needsUpdate = this.val.needsUpdate = true; }
}

export class Blobs {
  constructor(scene, cap = 80) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    r.addColorStop(0, 'rgba(0,0,0,.62)'); r.addColorStop(0.55, 'rgba(0,0,0,.32)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), cap);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.cap = cap; this.n = 0; scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  add(x, y, z, r) { if (this.n < this.cap) this.mesh.setMatrixAt(this.n++, M.makeScale(r * 2, 1, r * 2).setPosition(x, y + 0.03, z)); }
  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; }
}
