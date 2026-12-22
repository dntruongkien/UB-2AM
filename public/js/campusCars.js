// Bãi xe trước cổng và trong cổng THPT Uông Bí: che tầm nhìn dọc từ sân vào chỗ xuất phát của bên công.
// Khối chặn đạn và va chạm (addBox) bằng đúng thân xe; phần còn lại chỉ để nhìn.
import * as THREE from 'three';
import { textTex } from './campusKit.js';

// l: dài, w: rộng, h: cao (mét). cabin: [rộng, đầu sau, đầu trước, cao chân] của khoang trên. body/glass: đường viền nhìn ngang, [dọc xe, cao], mũi xe ở phía +
const TYPES = {
  bus: {
    l: 7.6, w: 2.2, h: 2.95, wheel: 0.44, axles: [-2.25, 2.55], belt: 1.2, top: 2.5,
    body: [[-3.8, 0.34], [-3.8, 2.7], [-3.6, 2.95], [3.35, 2.95], [3.66, 2.7], [3.8, 1.25], [3.8, 0.34]],
    windows: [[-3.55, -2.35], [-2.25, -1.05], [-0.95, 0.25], [0.35, 1.55], [1.65, 2.65], [2.78, 3.5]],
    front: [1.2, 2.5], rear: [1.45, 2.5],
  },
  van: {
    l: 5.6, w: 2.0, h: 2.35, cabin: [2.0, -2.8, 1.9, 1.12], wheel: 0.36, axles: [-1.7, 1.85], belt: 1.12, top: 1.98,
    body: [[-2.8, 0.3], [-2.8, 2.15], [-2.62, 2.35], [1.15, 2.35], [1.5, 2.22], [2.3, 1.22], [2.72, 1.02], [2.8, 0.3]],
    windows: [[-2.6, -1.55], [-1.45, -0.4], [-0.3, 0.7], [0.82, 1.68]],
    slant: [[1.5, 2.22], [2.3, 1.22]], rear: [1.2, 2.0],
  },
  suv: {
    l: 4.7, w: 1.92, h: 1.82, cabin: [1.82, -2.22, 0.88, 1.05], wheel: 0.38, axles: [-1.4, 1.45], belt: 1.08, top: 1.66,
    body: [[-2.35, 0.32], [-2.35, 1.05], [-2.12, 1.72], [-1.95, 1.82], [0.35, 1.82], [0.55, 1.76], [1.18, 1.12], [2.15, 0.98], [2.35, 0.8], [2.35, 0.32]],
    windows: [[-1.95, -1.05], [-0.95, 0.0], [0.1, 0.78]],
    slant: [[0.55, 1.76], [1.18, 1.12]], rear: [1.12, 1.66],
  },
  sedan: {
    l: 4.4, w: 1.8, h: 1.47, cabin: [1.6, -1.3, 0.65, 0.94], wheel: 0.33, axles: [-1.32, 1.36], belt: 0.95, top: 1.34,
    body: [[-2.2, 0.28], [-2.2, 0.88], [-1.62, 0.99], [-1.02, 1.42], [-0.85, 1.47], [0.12, 1.47], [0.3, 1.42], [1.02, 0.97], [2.0, 0.84], [2.2, 0.66], [2.2, 0.28]],
    windows: [[-1.12, -0.42], [-0.32, 0.62]],
    slant: [[0.3, 1.42], [1.02, 0.97]], slantBack: [[-1.02, 1.42], [-1.62, 0.99]],
  },
};

// dir: hướng mũi xe, 1 = +Z, -1 = -Z
const PARKED = [
  // Hàng xe đưa đón ngay trước mặt chỗ xuất phát bên công (ngoài cổng)
  { type: 'van', x: 61.7, z: -7.95, dir: 1, color: 0xe9ebee, text: 'XE ĐƯA ĐÓN HỌC SINH' },
  { type: 'van', x: 61.7, z: -0.05, dir: 1, color: 0xc9ced4 },
  { type: 'suv', x: 62.65, z: 13.6, dir: 1, color: 0x7a1f24 },
  { type: 'sedan', x: 62.6, z: -20.6, dir: 1, color: 0x2b4f7a },
  // Trong cổng: các xe so le, che đường ngắm từ sân nhưng vẫn chừa lối chạy
  { type: 'bus', x: 48.7, z: -4.0, dir: -1, color: 0xf0b429, text: 'THPT UÔNG BÍ' },
  { type: 'van', x: 44.6, z: 1.7, dir: -1, color: 0xe9ebee },
  { type: 'van', x: 44.6, z: -9.7, dir: 1, color: 0x9aa3ad },
  { type: 'suv', x: 48.8, z: -14.3, dir: 1, color: 0x23272d },
  { type: 'suv', x: 48.8, z: 5.6, dir: -1, color: 0x31546b },
  { type: 'suv', x: 44.4, z: 9.0, dir: 1, color: 0xd9dde2 },
  // Dọc hàng rào hai bên cổng: xe cao, vì hàng rào song sắt nhìn xuyên được
  { type: 'van', x: 54.6, z: -16.6, dir: 1, color: 0x5d6a75 },
  { type: 'van', x: 54.6, z: -22.35, dir: -1, color: 0xa32a2c },
  { type: 'van', x: 54.6, z: -28.1, dir: 1, color: 0xe9ebee },
  { type: 'sedan', x: 48.8, z: -20.0, dir: -1, color: 0xb8262b },
  { type: 'van', x: 54.6, z: 9.4, dir: -1, color: 0xe4e6e9 },
  { type: 'van', x: 54.6, z: 15.1, dir: 1, color: 0x2f4d6b },
  { type: 'sedan', x: 54.6, z: 21.2, dir: -1, color: 0x8a8f96 },
];

/** Dựng toàn bộ xe đỗ. ctx: đồ nghề của buildUongBiCampus. */
export function buildParkedCars({ B, M, mats, addBox, signMat, minimapItems }) {
  B.chunk = 'parking';
  const C = (c) => new THREE.Color(c);
  const glass = M.std({ color: 0x18222c, rough: 0.12, metal: 0.1, env: 0.9 });
  const dark = C(0x15181c);
  const plate = signMat('car-plate', () => textTex('14A • UB', { bg: '#f4f4f0', fg: '#1b1b1b', border: '#1b1b1b', borderW: 0.05, size: 0.6, h: 64, w: 256 }), { glow: 0.05 });
  const shells = {};
  const shell = (type) => {
    if (!shells[type]) {
      const t = TYPES[type];
      const bevel = 0.07;
      const s = new THREE.Shape(t.body.map(([a, y]) => new THREE.Vector2(a, y)));
      const g = new THREE.ExtrudeGeometry(s, { depth: t.w - bevel * 2, bevelEnabled: true, bevelSize: 0.0, bevelOffset: -0.05, bevelThickness: bevel, bevelSegments: 2, curveSegments: 1 });
      g.translate(0, 0, -(t.w - bevel * 2) / 2);
      shells[type] = g; // dọc xe theo X, ngang theo Z
    }
    return shells[type];
  };

  for (const c of PARKED) {
    const t = TYPES[c.type];
    const half = t.w / 2;
    // Hệ toạ độ xe: a dọc theo mũi xe, y cao, s ngang
    const P = (a, y, s) => [c.x + s * c.dir, y, c.z + a * c.dir];
    const box = (mat, la, h, ws, a, y, s, color) => B.box(mat, ws, h, la, ...P(a, y, s), { color: C(color) });
    const quad = (mat, pts, n, opt) => B.poly(mat, pts.map((q) => P(...q)), [n[2] * c.dir, n[1], n[0] * c.dir], opt);

    // Khối chắn đạn theo dáng xe: phần thân dưới dài hết xe, phần khoang trên ngắn hơn (bắn qua được trên nắp máy)
    const solid = (w, a0, a1, y0, y1) => addBox(w, y1 - y0, a1 - a0, null, c.x, (y0 + y1) / 2, c.z + ((a0 + a1) / 2) * c.dir, false, true);
    if (t.cabin) {
      const [w, a0, a1, y] = t.cabin;
      solid(t.w, -t.l / 2, t.l / 2, 0, y);
      solid(w, a0, a1, y, t.h);
    } else solid(t.w, -t.l / 2, t.l / 2, 0, t.h);
    // Khối chặn người cao hơn nóc: không trèo lên xe để nhìn qua cả bãi được
    addBox(t.w, 4.2, t.l, null, c.x, 2.1, c.z, true, false);

    const m = new THREE.Matrix4().makeRotationY(c.dir > 0 ? -Math.PI / 2 : Math.PI / 2).setPosition(c.x, 0, c.z);
    B.geo(mats.gloss, shell(c.type), m, { color: C(c.color) });
    box(mats.plain, t.l - 0.3, 0.34, t.w - 0.24, 0, 0.19, 0, 0x101215); // gầm tối, không nhìn thấy chân người đứng sau xe
    for (const e of [-1, 1]) box(mats.plain, 0.16, 0.24, t.w - 0.1, e * (t.l / 2 - 0.04), 0.46, 0, 0x2a2e33); // cản trước, cản sau
    // Kính hông
    for (const s of [-1, 1]) {
      for (const [a0, a1] of t.windows) {
        const y0 = t.belt;
        const y1 = t.top;
        const cut = (a) => { // kính cuối vát theo mui
          const lim = t.slant ? t.slant[0][0] - 0.05 : 99;
          return Math.min(a, lim);
        };
        const lean = t.slantBack && a0 === t.windows[0][0] ? 0.34 : 0;
        quad(glass, [[a0 - lean * 0.6, y0, s * (half + 0.012)], [a1, y0, s * (half + 0.012)], [cut(a1), y1, s * (half + 0.012)], [a0 + lean, y1, s * (half + 0.012)]], [0, 0, s]);
      }
      // Gờ cửa, tay nắm, gương
      box(mats.plain, t.l * 0.78, 0.05, 0.03, -0.1, t.belt - 0.32, s * half, 0x3a3f45);
      box(mats.plain, 0.16, 0.2, 0.12, t.windows.at(-1)[1] + 0.02, t.belt + 0.1, s * (half + 0.12), 0x1b1d21);
      for (const a of t.windows.slice(-2)) box(mats.plain, 0.18, 0.04, 0.03, a[0] + 0.14, t.belt - 0.12, s * (half + 0.01), 0xc4c9ce);
      // Bánh xe
      for (const a of t.axles) {
        const r = t.wheel;
        B.tube(mats.plain, P(a, r, s * (half - 0.2)), P(a, r, s * (half + 0.02)), r, r, 18, dark);
        const disc = (rad, off, col, n) => {
          const pts = [];
          for (let i = 0; i < n; i++) pts.push([a + Math.cos((i / n) * 6.2832) * rad, r + Math.sin((i / n) * 6.2832) * rad, s * (half + off)]);
          quad(mats.plain, pts, [0, 0, s], { color: C(col) });
        };
        disc(r, 0.022, 0x15181c, 18);
        disc(r * 0.64, 0.028, 0xb7bec6, 12);
        disc(r * 0.2, 0.034, 0x4a4f57, 8);
      }
      // Đèn trước, đèn sau
      const [fy, ry] = c.type === 'bus' ? [0.82, 0.95] : [t.belt - 0.28, t.belt - 0.2];
      box(mats.plain, 0.05, 0.16, 0.42, t.l / 2 + 0.005, fy, s * (half - 0.32), 0xfff6da);
      box(mats.plain, 0.05, c.type === 'sedan' ? 0.14 : 0.34, 0.24, -t.l / 2 - 0.005, ry, s * (half - 0.2), 0xb81c1c);
    }
    // Kính trước, kính sau
    const glassAcross = (a0, y0, a1, y1, n) => quad(glass, [[a0, y0, -half + 0.16], [a0, y0, half - 0.16], [a1, y1, half - 0.24], [a1, y1, -half + 0.24]], n);
    const along = ([a1, y1], [a0, y0], e) => {
      const L = Math.hypot(a1 - a0, y1 - y0);
      const n = [(e * (y1 - y0)) / L, Math.abs(a1 - a0) / L, 0];
      const k = 0.015;
      glassAcross(a0 + (a1 - a0) * 0.06 + n[0] * k, y0 + (y1 - y0) * 0.06 + n[1] * k, a1 - (a1 - a0) * 0.06 + n[0] * k, y1 - (y1 - y0) * 0.06 + n[1] * k, n);
    };
    if (t.slant) along(...t.slant, 1);
    if (t.slantBack) along(...t.slantBack, -1);
    if (t.front) along([3.66 + 0.02, 2.62], [3.8, 1.3], 1);
    if (t.rear) glassAcross(-t.l / 2 - 0.012, t.rear[0], -t.l / 2 - 0.012 + (c.type === 'suv' ? 0.2 : 0), t.rear[1], [-1, 0, 0]);
    // Lưới tản nhiệt và biển số
    box(mats.plain, 0.04, 0.16, t.w * 0.42, t.l / 2 + 0.005, c.type === 'bus' ? 0.82 : t.belt - 0.3, 0, 0x22262b);
    const yaw = c.dir > 0 ? 0 : Math.PI;
    B.plane(plate, 0.46, 0.13, ...P(t.l / 2 + 0.06, 0.5, 0), yaw);
    B.plane(plate, 0.46, 0.13, ...P(-t.l / 2 - 0.06, 0.62, 0), yaw + Math.PI);
    if (c.text) {
      const tex = signMat(`car-${c.text}`, () => textTex(c.text, { bg: `#${C(c.color).getHexString()}`, fg: '#14315f', size: 0.62, h: 96, w: 1024 }), { glow: 0.04 });
      for (const s of [-1, 1]) B.plane(tex, Math.min(t.l * 0.62, 4), 0.34, c.x + s * (half + 0.016), t.belt - 0.2 - (c.type === 'bus' ? 0.12 : 0.02), c.z, s * Math.PI / 2);
    }
    minimapItems.push({ kind: 'car', x: c.x, z: c.z, w: t.w, d: t.l });
  }
}
