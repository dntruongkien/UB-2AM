// Trụ, nhà lính, nhà chính và lính của map ARAM.
//   Phe Xanh: linh xà đá tím sừng vàng, ngọc lam.  Phe Đỏ: thần rừng áo choàng gỗ sẫm, hoa hồng.
// Mỗi công trình là 1 khối gộp màu theo đỉnh + tinh thể động. Lính vẽ bằng InstancedMesh nên đông vẫn nhẹ.
// Quy ước: mặt trước của mọi mô hình hướng về +x.
import * as THREE from 'three';
import { setLiteMaterials } from './graphics.js';
import { Geo, worldMaterial, glowPoints, kitTextures, makeRng, lerp } from './aramKit.js';

const TEAM = {
  blue: {
    stone: 0x5d559c, stoneLow: 0x2b2558, body: 0x4a4390, bodyTip: 0x8478d0, trim: 0xd9b464, trimLow: 0x7a5a2c,
    dark: 0x221d44, glow: 0x5fd0ff, glowHot: 0xd4f6ff, accent: 0x7f9cff,
  },
  red: {
    stone: 0x7a6a5c, stoneLow: 0x33272a, body: 0x5a3444, bodyTip: 0xa05a68, trim: 0xe0a87c, trimLow: 0x7a3f3a,
    dark: 0x241419, glow: 0xff6f9c, glowHot: 0xffe0ea, accent: 0xff9fb6,
  },
};

let unitMat = null;
const material = () => (unitMat ||= worldMaterial({ roughness: 0.62, metalness: 0.08 }, { rim: 0.22, rimColor: 0xbfd0ff }));

const box = new THREE.BoxGeometry(1, 1, 1);
const octa = new THREE.OctahedronGeometry(1, 0);
const ball = new THREE.SphereGeometry(1, 14, 10);
const cyl = (r0, r1, sides = 8) => new THREE.CylinderGeometry(r0, r1, 1, sides);

/** Bệ đá tròn nhiều bậc có viền kim loại và rune sáng. */
function plinth(g, R, T, rng, steps = 2) {
  let y = 0;
  for (let i = 0; i < steps; i++) {
    const r = R * (1.12 - i * 0.2);
    const h = 9 - i * 1.5;
    const n = 12 - i * 2;
    for (let k = 0; k < n; k++) {
      const a = ((k + 0.5) / n) * Math.PI * 2;
      const w = (2 * Math.PI * r) / n;
      const v = 0.85 + rng() * 0.3;
      g.add(box, { p: [Math.cos(a) * r * 0.82, y + h / 2, Math.sin(a) * r * 0.82], r: [0, -a, 0], s: [r * 0.36, h + rng() * 1.6, w * 0.93], color: new THREE.Color(T.stone).multiplyScalar(v), bottom: T.stoneLow });
      if (i === 0 && k % 2 === 0) g.add(box, { p: [Math.cos(a) * r * 1.005, y + h * 0.55, Math.sin(a) * r * 1.005], r: [0, -a, Math.PI / 4], s: [1.2, 4, 4], color: T.glow, glow: 1.1 });
    }
    g.add(cyl(r * 0.8, r * 0.82, 20), { p: [0, y + h / 2, 0], s: [1, h, 1], color: T.stone, bottom: T.stoneLow });
    y += h;
    g.add(new THREE.TorusGeometry(r * 0.72, 1.5, 5, 28), { p: [0, y + 0.8, 0], r: [Math.PI / 2, 0, 0], color: T.trim });
  }
  return y;
}

/** Trụ phe Xanh: linh xà cuộn quanh cột, dang vây, ngậm ánh ngọc. */
function turretBlue(g, R, rng) {
  const T = TEAM.blue;
  const y0 = plinth(g, R, T, rng);
  const pts = [];
  const H = 104;
  for (let i = 0; i <= 15; i++) {
    const t = i / 15;
    const a = t * Math.PI * 3.7 + 0.35;
    const r = lerp(R * 0.62, 7, Math.min(1, t * 1.15));
    pts.push([Math.cos(a) * r, y0 + 3 + t * (H - y0 - 24), Math.sin(a) * r]);
  }
  pts.push([4, H - 14, 0], [13, H - 5, 0]);
  g.sweep(pts, (t) => lerp(11.5, 7.4, t) * (t < 0.08 ? 0.35 + t * 8 : 1), { seg: 58, sides: 9, color: T.body, tip: T.bodyTip, ridge: 0.05 });
  g.add(cyl(5, 11, 7), { p: [0, y0 + 26, 0], s: [1, 54, 1], color: T.dark, flat: true });
  // Gai lưng chạy theo thân
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  for (let i = 4; i < 30; i++) {
    const t = i / 31;
    const p = curve.getPointAt(t);
    const out = new THREE.Vector3(p.x, 0, p.z).normalize();
    const r = lerp(11, 7, t);
    const m = new THREE.Matrix4().compose(
      p.clone().addScaledVector(out, r + 1.4).setY(p.y + 2.5),
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), out.clone().multiplyScalar(0.8).setY(0.62).normalize()),
      new THREE.Vector3(2.4, 9 - t * 3, 2.4)
    );
    g.add(octa, { matrix: m, color: i % 3 ? T.trim : T.glow, bottom: T.trimLow, glow: i % 3 ? 0 : 0.9, flat: true });
  }
  // Đầu rồng nhìn về phía địch
  const hy = H - 2;
  g.add(ball, { p: [17, hy, 0], s: [11, 8.4, 8.8], color: T.bodyTip, bottom: T.body });
  g.add(new THREE.ConeGeometry(1, 1, 6), { p: [29, hy - 2.4, 0], r: [0, 0, -Math.PI / 2 - 0.14], s: [6, 17, 7], color: T.trim, bottom: T.bodyTip, flat: true });
  g.add(new THREE.ConeGeometry(1, 1, 5), { p: [25, hy - 8.4, 0], r: [0, 0, -Math.PI / 2 - 0.42], s: [3.2, 15, 5], color: T.body, bottom: T.dark, flat: true });
  g.add(box, { p: [26, hy - 5.4, 0], r: [0, 0, -0.26], s: [11, 1.5, 6.4], color: T.glowHot, glow: 1.2 });
  for (const s of [-1, 1]) {
    g.add(octa, { p: [23.5, hy + 2.3, s * 6.2], r: [0, s * 0.4, 0.2], s: [3.8, 1.7, 1.5], color: T.glowHot, glow: 1.6, flat: true });
    g.sweep([[14, hy + 5, s * 5], [5, hy + 17, s * 11], [-9, hy + 25, s * 14], [-22, hy + 22, s * 12]], [3.4, 0.5], { seg: 9, sides: 6, color: T.trimLow, tip: T.trim });
    g.sweep([[15, hy - 1, s * 8], [8, hy + 3, s * 17], [-4, hy + 4, s * 22]], [2.2, 0.4], { seg: 6, sides: 5, color: T.trimLow, tip: T.trim });
    // Vây cánh
    for (let i = 0; i < 4; i++) {
      const a = 0.32 + i * 0.42;
      const L = 38 - i * 5;
      const base = [-4 - i * 1.5, 76 - i * 8, s * 7];
      const tip = [base[0] - 12 - i * 3, base[1] + Math.cos(a) * L, base[2] + s * Math.sin(a) * L];
      const mid = [(base[0] + tip[0]) / 2 + 7, (base[1] + tip[1]) / 2, (base[2] + tip[2]) / 2];
      const back = [(base[0] + tip[0]) / 2 - 8, (base[1] + tip[1]) / 2 - 7, (base[2] + tip[2]) / 2];
      const [c0, c1, c2] = [T.body, T.trim, T.accent].map((c) => new THREE.Color(c));
      for (const o of [1, -1]) {
        const q = o > 0 ? [base, mid, tip, back] : [back, tip, mid, base];
        const qc = o > 0 ? [c0, c2, c1, c0] : [c0, c1, c2, c0];
        g.quad(...q, ...qc, 0.12);
      }
    }
  }
  return { crystal: [-3, 122, 0], size: 9.5, top: 150 };
}

/** Trụ phe Đỏ: thần rừng trùm áo choàng, sừng cành nở hoa, tay nâng đèn hoa. */
function turretRed(g, R, rng) {
  const T = TEAM.red;
  const y0 = plinth(g, R, T, rng);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.283 + rng() * 0.3;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    g.sweep([[c * R * 0.95, y0 - 8, s * R * 0.95], [c * R * 0.66, y0 + 5, s * R * 0.66], [Math.cos(a + 0.5) * 13, y0 + 22, Math.sin(a + 0.5) * 13], [Math.cos(a + 1.1) * 9, y0 + 48, Math.sin(a + 1.1) * 9]],
      [5.4, 2.4], { seg: 10, sides: 6, color: 0x4a332c, tip: 0x7a5646, ridge: 0.12, twist: 2 });
  }
  // Áo choàng xếp nếp
  const prof = [[25, y0], [21, y0 + 12], [16, y0 + 34], [17.5, y0 + 50], [21, y0 + 58], [15, y0 + 65], [7, y0 + 68]];
  const n = 18;
  const at = (k, i) => {
    const a = (i / n) * 6.283;
    const fold = 1 + (i % 2 ? -0.10 : 0.07) * (1 - k / 7);
    return [Math.cos(a) * prof[k][0] * fold, prof[k][1], Math.sin(a) * prof[k][0] * fold];
  };
  const [lo, hi] = [new THREE.Color(T.dark), new THREE.Color(T.bodyTip)];
  for (let k = 0; k < prof.length - 1; k++) for (let i = 0; i < n; i++) {
    const v = i % 2 ? 0.75 : 1.05;
    const c0 = lo.clone().lerp(hi, k / 6).multiplyScalar(v);
    const c1 = lo.clone().lerp(hi, (k + 1) / 6).multiplyScalar(v);
    g.quad(at(k, i), at(k + 1, i), at(k + 1, (i + 1) % n), at(k, (i + 1) % n), c0, c1, c1, c0);
  }
  g.add(new THREE.TorusGeometry(19, 1.7, 5, 26), { p: [0, y0 + 58.5, 0], r: [Math.PI / 2, 0, 0], color: T.trim });
  // Mũ trùm và mặt tối, mắt sáng
  const hy = y0 + 77;
  g.add(ball, { p: [-1.5, hy, 0], s: [13.5, 15, 12.5], color: T.bodyTip, bottom: T.body });
  g.add(new THREE.ConeGeometry(1, 1, 7), { p: [-7, hy + 15, 0], r: [0, 0, 0.62], s: [8, 19, 8], color: T.bodyTip, bottom: T.body });
  g.add(ball, { p: [5.4, hy - 1.8, 0], s: [8.6, 10.4, 8.4], color: T.dark });
  g.add(new THREE.TorusGeometry(9.8, 1.5, 5, 18), { p: [7.6, hy - 1.2, 0], r: [0, Math.PI / 2, 0], s: [0.92, 1.1, 1], color: T.trim });
  for (const s of [-1, 1]) {
    g.add(octa, { p: [13.4, hy + 0.6, s * 3.6], r: [s * 0.3, 0, 0], s: [1.3, 1.5, 2.5], color: T.glowHot, glow: 1.7, flat: true });
    // Sừng cành cây
    const horn = [[-1, hy + 11, s * 6], [-3, hy + 22, s * 15], [-1, hy + 31, s * 19], [-6, hy + 41, s * 25]];
    g.sweep(horn, [3, 0.8], { seg: 9, sides: 6, color: 0x5a4034, tip: 0x9a745a });
    g.sweep([[-2.6, hy + 21, s * 14], [6, hy + 27, s * 18], [10, hy + 35, s * 17]], [1.9, 0.6], { seg: 5, sides: 5, color: 0x5a4034, tip: 0x9a745a });
    for (const [x, y, z, r] of [[-6, hy + 42, s * 25, 7], [10, hy + 36, s * 17, 5.6], [-2, hy + 31, s * 21, 5.2], [-12, hy + 34, s * 22, 5]]) {
      for (let i = 0; i < 5; i++) {
        const a = i * 1.257 + x;
        g.add(ball, { p: [x + Math.cos(a) * r * 0.55, y + (i % 2) * 2, z + Math.sin(a) * r * 0.55], s: [r * 0.62, r * 0.5, r * 0.62], color: 0xffa3ba, bottom: 0xc04a78, glow: 0.12 });
      }
    }
    // Tay áo nâng về phía trước
    g.sweep([[1, y0 + 56, s * 17], [12, y0 + 45, s * 17], [21, y0 + 45, s * 7]], [6.4, 4.4], { seg: 7, sides: 7, color: T.body, tip: T.bodyTip });
    g.add(ball, { p: [22.5, y0 + 45.5, s * 5], s: 3.4, color: T.trim });
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.283;
    g.add(octa, { p: [25 + Math.cos(a) * 6, y0 + 48, Math.sin(a) * 6], r: [Math.sin(a) * 0.8, 0, -Math.cos(a) * 0.8], s: [3.2, 7, 3.2], color: 0xffb0c6, bottom: 0xc24d7e, glow: 0.2, flat: true });
  }
  return { crystal: [25, y0 + 60, 0], size: 7.5, top: 150 };
}

function inhibitor(g, R, T, rng, red) {
  const y0 = plinth(g, R, T, rng, 3);
  // Đài sen cánh cong ôm tinh thể
  for (const [n, r, h, tilt, c, off] of [[8, R * 0.72, 25, 0.95, T.body, 0], [8, R * 0.46, 30, 0.52, T.accent, 0.39]]) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + off;
      const m = new THREE.Matrix4().makeRotationY(-a)
        .multiply(new THREE.Matrix4().makeTranslation(r * 0.62, y0 + 2, 0))
        .multiply(new THREE.Matrix4().makeRotationZ(-tilt))
        .multiply(new THREE.Matrix4().makeTranslation(0, h * 0.5, 0))
        .multiply(new THREE.Matrix4().makeScale(2.2, h * 0.62, 8.4));
      g.add(octa, { matrix: m, color: c, bottom: T.dark, glow: 0.1, flat: true });
    }
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * 6.283 + 0.785;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    g.sweep([[c * R * 0.95, 0, s * R * 0.95], [c * R * 1.02, y0 + 12, s * R * 1.02], [c * R * 0.86, y0 + 32, s * R * 0.86], [c * R * 0.52, y0 + 44, s * R * 0.52]], [6, 1], { seg: 9, sides: 6, color: red ? 0x4a332c : T.trimLow, tip: red ? 0xa07a5c : T.trim });
  }
  return { crystal: [0, y0 + 30, 0], size: 15, top: 98 };
}

function nexus(g, R, T, rng, red) {
  const y0 = plinth(g, R, T, rng, 3);
  g.add(cyl(R * 0.3, R * 0.5, 10), { p: [0, y0 + 8, 0], s: [1, 16, 1], color: T.body, bottom: T.dark, flat: true });
  // Sáu vuốt lớn ôm lấy quả cầu
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.283 + 0.52;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const big = i % 2 ? 1 : 1.18;
    g.sweep([[c * R * 0.98, 2, s * R * 0.98], [c * R * 1.12, y0 + 18, s * R * 1.12], [c * R * 1.02 * big, y0 + 46, s * R * 1.02 * big], [c * R * 0.62, y0 + 72 * big, s * R * 0.62], [c * R * 0.26, y0 + 86 * big, s * R * 0.26]],
      (t) => lerp(12, 1, t) * (1 + 0.25 * Math.sin(t * 9)), { seg: 16, sides: 7, color: red ? 0x42302c : T.body, tip: red ? 0xa27a5e : T.trim, twist: 1.5, ridge: 0.12 });
    for (let k = 0; k < 3; k++) {
      const t = 0.3 + k * 0.2;
      g.add(octa, { p: [c * R * (1.24 - k * 0.09), y0 + 14 + k * 18, s * R * (1.24 - k * 0.09)], r: [s * 1.1, 0, -c * 1.1], s: [2.6, 10 - k * 2, 2.6], color: t > 0.6 ? T.trim : T.glow, bottom: T.trimLow, glow: t > 0.6 ? 0 : 0.5, flat: true });
    }
    if (red) {
      for (let k = 0; k < 6; k++) {
        const b = k * 1.05 + a;
        g.add(ball, { p: [c * R * 0.5 + Math.cos(b) * 7, y0 + 79 * big + (k % 2) * 3, s * R * 0.5 + Math.sin(b) * 7], s: [6, 4.8, 6], color: 0xffa3ba, bottom: 0xb8447a, glow: 0.12 });
      }
    }
  }
  // Thú canh nằm trước bệ
  const f = R * 1.0;
  g.add(ball, { p: [f, y0 + 9, 0], s: [15, 12, 14], color: T.bodyTip, bottom: T.body });
  g.add(new THREE.ConeGeometry(1, 1, 6), { p: [f + 17, y0 + 5, 0], r: [0, 0, -1.75], s: [7, 16, 9], color: T.trim, bottom: T.bodyTip, flat: true });
  for (const s of [-1, 1]) {
    g.add(octa, { p: [f + 11, y0 + 12.5, s * 8], s: [4, 2.2, 1.8], color: T.glowHot, glow: 1.6, flat: true });
    g.sweep([[f + 2, y0 + 18, s * 8], [f - 8, y0 + 32, s * 17], [f - 4, y0 + 46, s * 22]], [4, 0.6], { seg: 8, sides: 6, color: T.trimLow, tip: T.trim });
    g.add(ball, { p: [f + 6, 6, s * 16], s: [12, 6, 6], color: T.body, bottom: T.dark });
  }
  return { crystal: [0, y0 + 46, 0], size: 25, top: 142, orb: true };
}

/** Đống đổ nát thấp còn lại sau khi công trình sập. */
function ruin(R, T, rng) {
  const g = new Geo();
  for (let i = 0; i < 16; i++) {
    const a = rng() * 6.283;
    const d = Math.sqrt(rng()) * R * 1.05;
    g.rock(Math.cos(a) * d, Math.sin(a) * d, 5 + rng() * 9, 2 + rng() * 9 * (1 - d / R / 1.3), -3, { sides: 5, color: T.stoneLow, cap: T.stone, rng, tilt: 0.7 });
  }
  return g;
}

/**
 * Dựng toàn bộ công trình. Trả về Map id -> group; group.userData có live (còn sống), ruin (đổ nát),
 * crystal, shards, top (độ cao đặt thanh máu).
 */
export function buildStructures(scene, config) {
  const out = new Map();
  const { bridgeStart: a, bridgeEnd: b } = config.map;
  const yaw = -Math.atan2(b.y - a.y, b.x - a.x);
  const glows = { blue: [], red: [] };
  for (const [idx, st] of config.structures.entries()) {
    const red = st.team === 'red';
    const T = TEAM[st.team];
    const rng = makeRng(100 + idx);
    const g = new Geo();
    let info;
    if (st.type === 'turret') info = (red ? turretRed : turretBlue)(g, st.radius, rng);
    else if (st.type === 'inhibitor') info = inhibitor(g, st.radius, T, rng, red);
    else info = nexus(g, st.radius, T, rng, red);

    const grp = new THREE.Group();
    grp.position.set(st.x, 0, st.y);
    const live = new THREE.Group();
    live.rotation.y = yaw + (red ? Math.PI : 0);
    live.add(g.mesh(material()));

    const cg = new Geo();
    if (info.orb) {
      cg.add(new THREE.IcosahedronGeometry(1, 2), { s: info.size, color: T.glow, bottom: T.accent, glow: 0.75, flat: true });
      for (let i = 0; i < 3; i++) cg.add(new THREE.TorusGeometry(1, 0.035, 5, 40), { r: [1.2 + i * 0.7, i * 1.1, 0], s: info.size * (1.2 + i * 0.1), color: T.glowHot, glow: 1 });
    } else {
      cg.add(octa, { s: [info.size * 0.72, info.size * 1.35, info.size * 0.72], color: T.glowHot, bottom: T.glow, glow: 0.9, flat: true });
    }
    const crystal = cg.mesh(material(), { cast: false, receive: false });
    crystal.position.set(...info.crystal);
    crystal.userData.baseY = info.crystal[1];
    const sg = new Geo();
    const n = info.orb ? 6 : 4;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * 6.283;
      const r = info.size * (info.orb ? 1.75 : 1.7);
      sg.add(octa, { p: [Math.cos(t) * r, 0, Math.sin(t) * r], s: [info.size * 0.13, info.size * 0.32, info.size * 0.13], color: T.glowHot, bottom: T.glow, glow: 0.9, flat: true });
    }
    const shards = sg.mesh(material(), { cast: false, receive: false });
    shards.position.copy(crystal.position);
    live.add(crystal, shards);
    const [gx, gy, gz] = info.crystal;
    const halo = glowPoints([[gx, gy, gz, info.size * (info.orb ? 5 : 7), T.glow, info.orb ? 0.2 : 0.45], [0, 10, 0, st.radius * 4.6, T.glow, 0.16]]);
    live.add(halo);

    if (st.type === 'turret') {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(st.range - 2.5, st.range, 72),
        new THREE.MeshBasicMaterial({ color: T.glow, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.8;
      live.add(ring);
    }
    const dead = ruin(st.radius, T, rng).mesh(material());
    dead.visible = false;
    grp.add(live, dead);
    grp.userData = { live, ruin: dead, crystal, shards, top: info.top };
    scene.add(grp);
    grp.traverse((o) => { o.updateMatrix(); if (o !== crystal && o !== shards) o.matrixAutoUpdate = false; });
    out.set(st.id, grp);
  }
  return out;
}

export function updateStructures(map, hpById, t) {
  for (const [id, grp] of map) {
    const alive = (hpById.get(id)?.hp ?? 0) > 0;
    const u = grp.userData;
    u.live.visible = alive;
    u.ruin.visible = !alive;
    if (!alive) continue;
    const ph = grp.position.x * 0.01;
    u.crystal.rotation.y = t * 0.9 + ph;
    u.crystal.position.y = u.crystal.userData.baseY + Math.sin(t * 2.1 + ph) * 2.2;
    u.shards.rotation.y = -t * 1.5;
    u.shards.position.y = u.crystal.position.y + Math.sin(t * 3.1 + ph) * 1.4;
  }
}

// ================================================================ LÍNH
// Cao khoảng 36 đơn vị. Các khớp: thân, 2 chân, tay cầm vũ khí.
const HIP = 11;
const SHOULDER = [0, 20, 8.2];

function minionParts(team, kind) {
  const T = TEAM[team];
  const red = team === 'red';
  const melee = kind === 'melee';
  const cloth = red ? 0xc2405e : 0x3f6fe0;
  const clothLow = red ? 0x5e1c34 : 0x1f2f7a;
  const skin = red ? 0x8a6450 : 0x6d78b4;
  const body = new Geo();
  const leg = new Geo();
  const arm = new Geo();
  // Thân áo
  body.add(cyl(6.6, 9.4, 9), { p: [0, 15, 0], s: [0.92, 12, 1], color: cloth, bottom: clothLow, flat: true });
  body.add(new THREE.TorusGeometry(8, 1.2, 5, 16), { p: [0, 12.6, 0], r: [Math.PI / 2, 0, 0], s: [0.95, 1.05, 1], color: T.trim });
  body.add(box, { p: [7.4, 10.4, 0], r: [0, 0, 0.12], s: [1.2, 7, 5], color: T.trim, bottom: T.trimLow });
  // Đầu to kiểu lính nhỏ, mũ trùm, mắt sáng
  const hy = 28;
  body.add(ball, { p: [0, hy, 0], s: [8.6, 8.4, 8.6], color: cloth, bottom: clothLow });
  body.add(ball, { p: [3.4, hy - 0.8, 0], s: [6.2, 6.4, 6.4], color: 0x17121f });
  for (const s of [-1, 1]) body.add(octa, { p: [9, hy + 0.2, s * 2.7], s: [1.2, 1.7, 1.5], color: 0xfff3b8, glow: 1.6, flat: true });
  if (melee) {
    // Mũ giáp, vai giáp, khiên tay trái
    body.add(new THREE.SphereGeometry(1, 12, 6, 0, 6.3, 0, 1.45), { p: [-0.4, hy + 1.6, 0], s: [9.6, 9.6, 9.6], color: red ? 0x9a4a50 : 0x8fa2e8, bottom: red ? 0x4a2028 : 0x37408c });
    if (red) for (const s of [-1, 1]) body.sweep([[0, hy + 7, s * 6], [-1, hy + 13, s * 11], [3, hy + 18, s * 12]], [2, 0.4], { seg: 5, sides: 5, color: 0x6a4a3a, tip: 0xd0a884 });
    else body.add(new THREE.ConeGeometry(1, 1, 4), { p: [-3, hy + 12, 0], r: [0, 0, 0.45], s: [5, 12, 1.4], color: T.glow, bottom: T.accent, glow: 0.35, flat: true });
    for (const s of [-1, 1]) body.add(ball, { p: [0, 20.5, s * 8.4], s: [4.6, 3.8, 4.2], color: T.trim, bottom: T.trimLow });
    body.add(cyl(1, 1, red ? 6 : 8), { p: [7, 16, -9.5], r: [0, 0.35, Math.PI / 2], s: [8.4, 2, 8.4], color: T.stone, bottom: T.stoneLow, flat: true });
    body.add(cyl(1, 1, red ? 6 : 8), { p: [7.9, 16, -9.8], r: [0, 0.35, Math.PI / 2], s: [6.2, 2, 6.2], color: cloth, flat: true });
    body.add(octa, { p: [9.6, 16, -10.4], r: [0, 0.35, 0], s: [1.4, 3.4, 2.6], color: T.glow, glow: 1, flat: true });
  } else {
    // Pháp sư: mũ nhọn dài, áo choàng rộng
    body.add(cyl(8, 13, 10), { p: [0, 7, 0], s: [0.95, 10, 1], color: cloth, bottom: clothLow, flat: true });
    body.sweep([[0, hy + 5, 0], [-2, hy + 13, 0], [-8, hy + 19, 0], [-14, hy + 17, 0]], [7.6, 0.8], { seg: 8, sides: 9, color: cloth, tip: T.glow });
    body.add(new THREE.TorusGeometry(8.6, 1.4, 5, 18), { p: [0, hy + 4.6, 0], r: [Math.PI / 2, -0.12, 0], color: T.trim });
    body.add(ball, { p: [4, 17, -8], s: 3, color: skin });
  }
  // Chân ngắn, khớp ở gốc toạ độ
  leg.add(cyl(2.6, 2.3, 7), { p: [0, -4, 0], s: [1, 8, 1], color: melee ? T.stoneLow : clothLow });
  leg.add(ball, { p: [1.4, -8.8, 0], s: [4.4, 2.4, 3], color: T.trimLow });
  // Tay và vũ khí, khớp vai ở gốc toạ độ
  arm.add(cyl(2.2, 2.5, 7), { p: [3.4, -2.6, 0], r: [0, 0, 0.95], s: [1, 9, 1], color: cloth, bottom: skin });
  arm.add(ball, { p: [7, -5, 0], s: 2.7, color: skin });
  if (melee) {
    if (red) {
      arm.add(cyl(1.1, 1.1, 6), { p: [8, 4, 0], r: [0, 0, -0.12], s: [1, 26, 1], color: 0x6a4a3a });
      for (const s of [-1, 1]) arm.add(octa, { p: [9 + s * 3.4, 14, 0], s: [5, 6.4, 1.5], color: 0xf2dcd4, bottom: 0x9a5464, flat: true });
      arm.add(octa, { p: [9, 14, 0], s: 2.3, color: T.glow, glow: 1.1, flat: true });
    } else {
      arm.add(cyl(1.1, 1.1, 6), { p: [7.2, -4, 0], s: [1, 7, 1], color: T.trimLow });
      arm.add(box, { p: [7.6, 0.4, 0], s: [1.8, 1.8, 8.6], color: T.trim });
      arm.add(octa, { p: [8.4, 11, 0], r: [0, 0, -0.08], s: [2.5, 12.5, 1.1], color: 0xeaf4ff, bottom: 0x6a90d8, glow: 0.2, flat: true });
    }
  } else {
    arm.sweep([[6, -17, 0], [7.4, -3, 0], [8, 9, 0], [11.5, 15.5, 0], [8, 19.5, 0], [4.6, 16, 0]], [1.3, 0.8], { seg: 16, sides: 5, color: red ? 0x6a4a3a : T.trimLow, tip: T.trim });
    arm.add(octa, { p: [8, 15, 0], s: [2.8, 3.8, 2.8], color: T.glowHot, bottom: T.glow, glow: 1.1, flat: true });
  }
  return { body: body.build(), leg: leg.build(), arm: arm.build(), glow: T.glow };
}

const MAX = 48; // số lính tối đa mỗi loại
const _m = new THREE.Matrix4();
const _root = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3(1, 1, 1);
const _e = new THREE.Euler();

/** Đội lính: tự suy hướng đi, nhịp bước, đòn đánh và cảnh ngã từ vị trí trong snapshot. */
export class MinionArmy {
  constructor(scene, config) {
    this.sets = new Map();
    this.units = new Map();
    this.dying = [];
    const { bridgeStart: a, bridgeEnd: b } = config.map;
    this.lane = Math.atan2(b.y - a.y, b.x - a.x);
    for (const team of ['blue', 'red']) for (const kind of ['melee', 'ranged']) {
      const parts = minionParts(team, kind);
      const make = (geo) => {
        const m = new THREE.InstancedMesh(geo, material(), MAX);
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        m.castShadow = true;
        m.receiveShadow = true;
        m.frustumCulled = false;
        m.count = 0;
        scene.add(m);
        return m;
      };
      this.sets.set(`${team}|${kind}`, { body: make(parts.body), legL: make(parts.leg), legR: make(parts.leg), arm: make(parts.arm) });
    }
    // Tia chớp ở đầu gậy khi pháp sư ra đòn, và vệt sáng dưới chân mỗi lính
    this.sparkGeo = new THREE.BufferGeometry();
    this.sparkPos = new THREE.BufferAttribute(new Float32Array(MAX * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.sparkCol = new THREE.BufferAttribute(new Float32Array(MAX * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.sparkGeo.setAttribute('position', this.sparkPos);
    this.sparkGeo.setAttribute('color', this.sparkCol);
    this.sparks = new THREE.Points(this.sparkGeo, new THREE.PointsMaterial({
      map: kitTextures().soft, size: 46, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    this.sparks.frustumCulled = false;
    scene.add(this.sparks);
  }

  setLite(lite) {
    for (const s of this.sets.values()) for (const m of Object.values(s)) setLiteMaterials(m, lite);
  }

  _targetNear(m, state, structures, range) {
    let best = range + 40;
    let hit = null;
    for (const o of state.minions) {
      if (o.team === m.team) continue;
      const d = Math.hypot(o.x - m.x, o.y - m.y);
      if (d < best) { best = d; hit = o; }
    }
    if (hit) return hit;
    for (const o of state.heroes) {
      if (o.team === m.team || !o.alive) continue;
      const d = Math.hypot(o.x - m.x, o.y - m.y);
      if (d < best) { best = d; hit = o; }
    }
    if (hit) return hit;
    for (const o of structures) {
      if (o.team === m.team || !(o.hp > 0)) continue;
      const d = Math.hypot(o.x - m.x, o.y - m.y) - o.radius;
      if (d < best) { best = d; hit = o; }
    }
    return hit;
  }

  update(state, structures, t, dt) {
    for (const s of this.sets.values()) for (const k of ['body', 'legL', 'legR', 'arm']) s[k].count = 0;
    this.sparkN = 0;
    const seen = new Set();
    for (const m of state.minions) {
      seen.add(m.id);
      let u = this.units.get(m.id);
      if (!u) {
        u = { x: m.x, y: m.y, yaw: this.lane + (m.team === 'red' ? Math.PI : 0), walk: Math.random() * 6, move: 0, atk: 0, seed: Math.random() * 6, hp: m.hp, flinch: 0, born: t };
        this.units.set(m.id, u);
      }
      const [dx, dy] = [m.x - u.x, m.y - u.y];
      const d = Math.hypot(dx, dy);
      const speed = dt > 0 ? d / dt : 0;
      const jump = d > 120;
      const moving = !jump && speed > 22;
      u.move += ((moving ? 1 : 0) - u.move) * Math.min(1, dt * 9);
      let want = u.yaw;
      if (moving) { want = Math.atan2(dy, dx); u.atk = 0; } else if (u.move < 0.4) {
        const foe = this._targetNear(m, state, structures, m.kind === 'ranged' ? 230 : 62);
        if (foe) { want = Math.atan2(foe.y - m.y, foe.x - m.x); u.atk += dt; } else u.atk = 0;
      }
      let turn = ((want - u.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      if (turn < -Math.PI) turn += Math.PI * 2;
      u.yaw += turn * Math.min(1, dt * 10);
      u.walk += Math.min(d, 20) * 0.13;
      if (m.hp < u.hp - 0.5) u.flinch = 1;
      u.hp = m.hp;
      u.flinch = Math.max(0, u.flinch - dt * 6);
      u.x = m.x; u.y = m.y; u.team = m.team; u.kind = m.kind;
      this._pose(u, t, 0);
    }
    for (const [id, u] of this.units) {
      if (seen.has(id)) continue;
      this.units.delete(id);
      if (u.hp !== undefined && u.team && this.dying.length < 40) { u.dead = 0; this.dying.push(u); }
    }
    this.dying = this.dying.filter((u) => {
      u.dead += dt / 0.75;
      if (u.dead >= 1) return false;
      this._pose(u, t, u.dead);
      return true;
    });
    for (const s of this.sets.values()) for (const k of ['body', 'legL', 'legR', 'arm']) {
      if (s[k].count) s[k].instanceMatrix.needsUpdate = true;
    }
    this.sparkGeo.setDrawRange(0, this.sparkN);
    this.sparkPos.needsUpdate = true;
    this.sparkCol.needsUpdate = true;
  }

  _put(mesh, x, y, z, rx, ry, rz) {
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(1, 1, 1)).premultiply(_root);
    mesh.setMatrixAt(mesh.count++, _m);
  }

  _pose(u, t, dead) {
    const set = this.sets.get(`${u.team}|${u.kind}`);
    if (!set || set.body.count >= MAX) return;
    const ranged = u.kind === 'ranged';
    const step = Math.sin(u.walk);
    const bob = Math.abs(Math.cos(u.walk)) * 2.6 * u.move + Math.sin(t * 2.4 + u.seed) * 0.5 * (1 - u.move);
    // Nhịp đòn 1 giây: lấy đà rồi bổ xuống
    const c = u.atk > 0 ? (u.atk + u.seed * 0.1) % 1 : 0;
    const wind = u.atk > 0 ? Math.sin(Math.min(1, c / 0.45) * Math.PI * 0.5) * (c < 0.45 ? 1 : 0) : 0;
    const hit = u.atk > 0 && c >= 0.45 ? Math.max(0, 1 - (c - 0.45) / 0.35) : 0;
    const grow = Math.min(1, (t - u.born) / 0.35);
    const size = 1.3 * (0.4 + 0.6 * Math.max(0, grow)) * (1 - Math.max(0, dead - 0.6) * 1.6);
    const fall = Math.min(1, dead * 2.2);
    _root.compose(
      _p.set(u.x, bob * (1 - fall) - Math.max(0, dead - 0.55) * 24, u.y),
      _q.setFromEuler(_e.set(0, -u.yaw, fall * 1.45, 'YXZ')),
      _s.set(size, size * (1 - u.flinch * 0.08), size)
    );
    const lean = -0.14 * u.move + wind * 0.16 - hit * 0.30 + u.flinch * 0.18;
    this._put(set.body, hit * 1.6, 0, 0, step * 0.05 * u.move, step * 0.10 * u.move + wind * 0.3 - hit * 0.35, lean);
    this._put(set.legL, 0, HIP, 3.6, 0, 0, step * 0.75 * u.move);
    this._put(set.legR, 0, HIP, -3.6, 0, 0, -step * 0.75 * u.move);
    const swing = ranged ? wind * 0.55 - hit * 0.55 : wind * 1.35 - hit * 1.15;
    this._put(set.arm, SHOULDER[0] + hit * 3, SHOULDER[1], SHOULDER[2], 0, 0, swing - step * 0.35 * u.move);
    if (ranged && hit > 0.05 && !dead) {
      _p.set(12 + hit * 6, 34, 8).applyMatrix4(_root);
      this.sparkPos.setXYZ(this.sparkN, _p.x, _p.y, _p.z);
      const k = hit * 0.9;
      if (u.team === 'blue') this.sparkCol.setXYZ(this.sparkN, 0.3 * k, 0.75 * k, k); else this.sparkCol.setXYZ(this.sparkN, k, 0.35 * k, 0.6 * k);
      this.sparkN++;
    }
  }
}

// ================================================================ CỤC HỒI MÁU: hoa sen phát sáng
export function buildRelic(r) {
  const grp = new THREE.Group();
  grp.position.set(r.x, 0, r.y);
  const rng = makeRng(Math.round(r.x));
  const base = new Geo();
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.283;
    base.rock(Math.cos(a) * 21, Math.sin(a) * 21, 5 + rng() * 3, 3 + rng() * 3, -4, { sides: 5, color: 0x6a665e, cap: 0x8a9a62, rng, tilt: 0.4 });
  }
  const lotus = new Geo();
  for (const [n, len, tilt, c, off] of [[8, 17, 1.15, 0x2fbf8a, 0], [7, 16, 0.75, 0x55e8a8, 0.4], [5, 13, 0.35, 0xb8ffd8, 0.1]]) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Matrix4().makeRotationY((i / n) * 6.283 + off)
        .multiply(new THREE.Matrix4().makeRotationZ(-tilt))
        .multiply(new THREE.Matrix4().makeTranslation(0, len * 0.56, 0))
        .multiply(new THREE.Matrix4().makeScale(1.4, len * 0.55, 4.6));
      lotus.add(octa, { matrix: m, color: c, bottom: 0x14735a, glow: 0.35, flat: true });
    }
  }
  lotus.add(ball, { p: [0, 7, 0], s: 3.6, color: 0xf4ffe0, glow: 1.4 });
  const flower = lotus.mesh(material());
  flower.position.y = 9;
  grp.add(base.mesh(material()), flower, glowPoints([[0, 18, 0, 120, 0x35e8a0, 0.5]]));
  grp.userData.cross = flower;
  return grp;
}
