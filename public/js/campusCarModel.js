// Dựng hình 4 loại xe đỗ của map trường (buýt, van, SUV, sedan) hoàn toàn bằng code.
// Mỗi loại dựng một lần trong hệ toạ độ riêng của xe rồi campusCars.js chép ra từng chỗ đỗ:
//   x = ngang xe, y = cao, z = dọc xe (mũi xe ở +z), gốc ở mặt đất giữa xe.
// Vỏ xe là các vòng khép kín quanh xe. Vị trí trên vỏ gọi bằng (d, y): d là quãng đường men theo vỏ
// tính từ giữa đầu xe (âm = bên trái), nên đèn, kính, khe cửa dán được sát mặt cong và ôm qua góc xe.
import * as THREE from 'three';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

/** Đường cong mượt qua các điểm [x, y] (x tăng dần), không vọt quá giữa hai điểm. */
function curve(pts) {
  const n = pts.length;
  const d = pts.slice(1).map((p, i) => (p[1] - pts[i][1]) / (p[0] - pts[i][0]));
  const m = pts.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  return (x) => {
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0;
    while (x > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0];
    const t = (x - pts[i][0]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * pts[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * pts[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}

// ------------------------------------------------------------------ Gom tam giác
const CREASE = Math.cos(0.6);
class Part {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.idx = []; }

  _push(p, n, c) {
    this.pos.push(...p); this.nor.push(...n); this.uv.push(0, 0); this.col.push(c[0], c[1], c[2]);
    return this.pos.length / 3 - 1;
  }

  /** Lưới điểm rows[i][j]. Pháp tuyến mượt, gãy ở cạnh gắt. out(p) = hướng nhìn ra ngoài; color(p) hoặc màu cố định. */
  grid(rows, out, color) {
    const key = (p) => `${Math.round(p[0] * 2000)},${Math.round(p[1] * 2000)},${Math.round(p[2] * 2000)}`;
    const faces = [];
    const near = new Map();
    const tri = (a, b, c) => {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const len = Math.hypot(...n);
      if (len < 1e-7) return;
      const o = out(a);
      const flip = n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0;
      const f = { v: flip ? [a, c, b] : [a, b, c], n: n.map((q) => (flip ? -q : q)), u: n.map((q) => (flip ? -q : q) / len) };
      faces.push(f);
      for (const p of f.v) { const k = key(p); if (!near.has(k)) near.set(k, []); near.get(k).push(f); }
    };
    for (let i = 0; i + 1 < rows.length; i++) {
      for (let j = 0; j + 1 < rows[i].length; j++) {
        const [a, b, c, d] = [rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]];
        tri(a, b, c); tri(a, c, d);
      }
    }
    const made = new Map();
    for (const f of faces) {
      for (const p of f.v) {
        const n = [0, 0, 0];
        for (const g of near.get(key(p))) if (g.u[0] * f.u[0] + g.u[1] * f.u[1] + g.u[2] * f.u[2] > CREASE) for (let q = 0; q < 3; q++) n[q] += g.n[q];
        const l = Math.hypot(...n) || 1;
        for (let q = 0; q < 3; q++) n[q] /= l;
        const k = `${key(p)}|${n.map((q) => Math.round(q * 60)).join()}`;
        if (!made.has(k)) made.set(k, this._push(p, n, typeof color === 'function' ? color(p) : color));
        this.idx.push(made.get(k));
      }
    }
  }

  /** Chèn hình có sẵn của three.js. */
  add(geometry, matrix, color) {
    const nm = new THREE.Matrix3().getNormalMatrix(matrix);
    const P = geometry.attributes.position;
    const N = geometry.attributes.normal;
    const base = this.pos.length / 3;
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i).applyMatrix4(matrix);
      n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      this._push([p.x, p.y, p.z], [n.x, n.y, n.z], color);
    }
    const flip = matrix.determinant() < 0;
    const I = geometry.index;
    const count = I ? I.count : P.count;
    const at = (i) => base + (I ? I.getX(i) : i);
    for (let i = 0; i < count; i += 3) this.idx.push(at(i), at(i + (flip ? 2 : 1)), at(i + (flip ? 1 : 2)));
  }

  box(w, h, l, x, y, z, color, rx = 0) {
    this.add(new THREE.BoxGeometry(w, h, l), new THREE.Matrix4().makeRotationX(rx).setPosition(x, y, z), color);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return g;
  }
}

const rgb = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const K = {
  tyre: rgb(0x1b1c1e), black: rgb(0x16181b), trim: rgb(0x26292d), gap: rgb(0x0b0c0e), under: rgb(0x08090a),
  alloy: rgb(0xc3c8ce), steel: rgb(0x8d949c), disc: rgb(0x5b6066), chrome: rgb(0xe4e8ec),
  lampBox: rgb(0x2b3036), lens: rgb(0xe9f0f5), drl: rgb(0xffffff), warm: rgb(0xfff0c8), amber: rgb(0xf08a1c),
  red: rgb(0xa8141a), redHot: rgb(0xe0262a), white: rgb(0xf2f3f4), mirror: rgb(0x9db4c6),
};

// ------------------------------------------------------------------ Đường bao nhìn từ trên xuống
/** Chữ nhật bo góc từ z0 (đuôi) tới z1 (mũi), nửa rộng w. rf/rr: bo góc trước/sau, bf/br: độ cong mặt trước/sau. */
function outline({ z0, z1, w, rf, rr, bf, br }) {
  const pts = [];
  const end = (z, dir, r, bow) => {
    const list = [];
    const flat = w - r;
    for (const q of range(0, 1, 8)) list.push([q * flat, z - dir * bow * q * q]);
    for (const q of range(0, Math.PI / 2, 10).slice(1)) list.push([flat + Math.sin(q) * r, z - dir * (bow + (1 - Math.cos(q)) * r)]);
    return list;
  };
  const front = end(z1, 1, rf, bf);
  const rear = end(z0, -1, rr, br).reverse();
  const [zf, zr] = [front.at(-1)[1], rear[0][1]];
  pts.push(...front, ...range(zf, zr, 40).slice(1, -1).map((z) => [w, z]), ...rear);
  const D = [0];
  for (let i = 1; i < pts.length; i++) D.push(D[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = D.at(-1);
  const at = (d) => {
    let s = 1;
    let q = d;
    if (q < 0) { q = -q; s = -s; }
    if (q > total) { q = 2 * total - q; s = -s; }
    let i = 0;
    while (i < D.length - 2 && q > D[i + 1]) i++;
    const t = (q - D[i]) / (D[i + 1] - D[i]);
    return [s * lerp(pts[i][0], pts[i + 1][0], t), lerp(pts[i][1], pts[i + 1][1], t)];
  };
  const dz = (z) => { // d của điểm bên hông có toạ độ dọc z
    let i = 0;
    while (i < pts.length - 2 && z < pts[i + 1][1]) i++;
    return D[i] + ((pts[i][1] - z) / (pts[i][1] - pts[i + 1][1])) * (D[i + 1] - D[i]);
  };
  return { at, dz, total, zf, zr, corners: { front: D[8], frontEnd: D[18], rearStart: D[D.length - 19], rear: D[D.length - 9] } };
}

// ------------------------------------------------------------------ Thông số từng loại
// top: nắp máy, gờ dưới kính và cốp nhìn ngang [z, cao]. nose/tail: mũi và đuôi thụt vào theo độ cao [0..1, mét].
// side: độ phình hông theo độ cao [0..1, hệ số]. cab: khoang kính, [đuôi chân, đuôi mui, mũi mui, mũi chân].
// glass: kính hông [từ, tới] theo tỉ lệ dọc khoang (0 = đuôi). doors: khe cửa theo z.
export const SPECS = {
  sedan: {
    l: 4.4, w: 1.8, h: 1.47, sill: 0.24, r: 0.33, axles: [-1.32, 1.36], rf: 0.44, rr: 0.36, bf: 0.09, br: 0.05,
    top: [[-2.2, 0.9], [-2.0, 0.985], [-1.5, 1.0], [-0.6, 0.955], [0.6, 0.93], [1.05, 0.94], [1.6, 0.875], [2.0, 0.76], [2.2, 0.66]],
    nose: [[0, -0.07], [0.2, 0], [0.55, -0.005], [0.8, -0.04], [1, -0.13]],
    tail: [[0, -0.1], [0.25, 0], [0.7, -0.01], [0.9, -0.03], [1, -0.08]],
    side: [[0, 0.945], [0.2, 0.985], [0.5, 0.99], [0.68, 1], [0.8, 0.985], [0.92, 0.965], [1, 0.925]],
    cab: [-1.72, -0.98, 0.2, 1.1], cabW: [0.79, 0.6], cabR: [0.3, 0.22], glass: [[0.2, 0.46], [0.485, 0.8]], glassY: [0.1, 0.86], quarter: [0.075, 0.18],
    doors: [1.0, -0.06, -0.98], lamp: 'slim', wheel: 'sport', chrome: true, fin: true,
  },
  suv: {
    l: 4.7, w: 1.92, h: 1.82, sill: 0.31, r: 0.38, axles: [-1.4, 1.45], rf: 0.42, rr: 0.3, bf: 0.08, br: 0.05,
    top: [[-2.35, 1.03], [-2.1, 1.1], [-1.0, 1.1], [0.9, 1.07], [1.25, 1.08], [1.9, 1.02], [2.2, 0.94], [2.35, 0.86]],
    nose: [[0, -0.12], [0.22, 0], [0.6, 0], [0.85, -0.02], [1, -0.11]],
    tail: [[0, -0.1], [0.25, 0], [0.8, -0.02], [1, -0.05]],
    side: [[0, 0.955], [0.22, 0.99], [0.5, 0.985], [0.72, 1], [0.86, 0.985], [1, 0.94]],
    cab: [-2.27, -1.95, 0.26, 1.28], cabW: [0.86, 0.7], cabR: [0.26, 0.24], glass: [[0.255, 0.485], [0.505, 0.79]], glassY: [0.09, 0.84], quarter: [0.065, 0.235],
    doors: [1.12, 0.02, -0.98], lamp: 'bold', wheel: 'multi', chrome: true, fin: true, clad: true, rails: true,
  },
  van: {
    l: 5.6, w: 2.0, h: 2.35, sill: 0.3, r: 0.36, axles: [-1.7, 1.85], rf: 0.4, rr: 0.16, bf: 0.09, br: 0.03,
    top: [[-2.8, 1.14], [1.4, 1.14], [2.1, 1.17], [2.45, 1.1], [2.68, 0.98], [2.8, 0.88]],
    nose: [[0, -0.08], [0.2, 0], [0.55, 0], [0.85, -0.03], [1, -0.12]],
    tail: [[0, -0.05], [0.15, 0], [1, 0]],
    side: [[0, 0.965], [0.2, 0.995], [0.55, 0.985], [0.75, 1], [1, 0.985]],
    cab: [-2.8, -2.74, 1.3, 2.42], cabW: [0.985, 0.88], cabR: [0.34, 0.16], glass: [[0.035, 0.235], [0.25, 0.45], [0.465, 0.665], [0.69, 0.87]], glassY: [0.06, 0.72],
    doors: [2.0, 0.92, -0.35], lamp: 'tall', wheel: 'steel', slide: true, step: true,
  },
  bus: {
    l: 7.6, w: 2.2, h: 2.95, sill: 0.34, r: 0.44, axles: [-2.25, 2.55], rf: 0.3, rr: 0.2, bf: 0.09, br: 0.03,
    top: [[-3.8, 1.2], [3.8, 1.2]],
    nose: [[0, -0.07], [0.15, 0], [1, 0]],
    tail: [[0, -0.06], [0.15, 0], [1, 0]],
    side: [[0, 0.975], [0.15, 1], [1, 1]],
    cab: [-3.8, -3.74, 3.62, 3.8], cabW: [1.1, 1.05], cabR: [0.3, 0.2], glassY: [0.06, 0.74],
    glass: [[0.028, 0.168], [0.181, 0.321], [0.334, 0.474], [0.487, 0.627], [0.64, 0.78], [0.895, 0.965]],
    doors: [], lamp: 'round', wheel: 'steel', bus: true,
  },
};

const cache = {};
/** Trả về { body, gloss, trim, glass, chrome }: body tô theo màu từng xe, các phần kia có màu sẵn. */
export function carModel(type) {
  return cache[type] || (cache[type] = buildModel(SPECS[type]));
}

function buildModel(t) {
  const part = { body: new Part(), gloss: new Part(), trim: new Part(), glass: new Part(), chrome: new Part() };
  const L = t.l / 2;
  const half = t.w / 2;
  const topY = curve(t.top);
  const noseF = curve(t.nose);
  const tailF = curve(t.tail);
  const sideF = curve(t.side);
  const O = outline({ z0: -L, z1: L, w: half, rf: t.rf, rr: t.rr, bf: t.bf, br: t.br });
  const archR = t.r * 1.2;
  const archY = (z) => {
    for (const a of t.axles) if (Math.abs(z - a) < archR) return Math.max(t.sill, t.r + Math.sqrt(archR * archR - (z - a) ** 2));
    return t.sill;
  };
  // Hướng ra ngoài: từ trục dọc giữa xe
  const outward = (cy) => (p) => [p[0], p[1] - cy, p[2] - clamp(p[2], -L + half, L - half)];

  // ---- Vỏ dưới
  const lower = (d, y, off = 0) => {
    const [x0, z0] = O.at(d);
    const v = clamp((y - t.sill) / (topY(z0) - t.sill), 0, 1);
    const wf = smooth(L - 0.75, L - 0.05, z0);
    const wr = smooth(L - 0.6, L - 0.05, -z0);
    const x = x0 * sideF(v);
    const z = z0 + wf * noseF(v) - wr * tailF(v);
    if (!off) return [x, y, z];
    const e = 0.01;
    const a = lower(d + e, y);
    const b = lower(d - e, y);
    const c = lower(d, y + e);
    const g = lower(d, y - e);
    const u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const w = [c[0] - g[0], c[1] - g[1], c[2] - g[2]];
    let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const len = Math.hypot(...n) || 1;
    const o = outward(y)([x, y, z]);
    const sg = n[0] * o[0] + n[2] * o[2] < 0 ? -1 : 1;
    n = n.map((q) => (q / len) * sg);
    return [x + n[0] * off, y + n[1] * off, z + n[2] * off];
  };
  const ds = [...range(0, O.corners.front, 3), ...range(O.corners.front, O.corners.frontEnd, 5).slice(1)];
  const zs = new Set();
  for (const a of t.axles) {
    for (const q of range(0, Math.PI, 10)) zs.add(a + Math.cos(q) * archR);
    zs.add(a + archR + 0.002); zs.add(a - archR - 0.002);
  }
  for (const z of range(O.zf - 0.01, O.zr + 0.01, 9)) if (t.axles.every((a) => Math.abs(z - a) > archR + 0.06)) zs.add(z);
  const [zMax, zMin] = [L - t.bf - 0.06, -L + t.br + 0.06]; // vòm bánh có thể lấn sang góc cản
  ds.push(...[...zs].filter((z) => z < zMax && z > zMin).sort((a, b) => b - a).map((z) => O.dz(z)));
  ds.push(...range(O.corners.rearStart, O.corners.rear, 4), O.total);
  ds.sort((a, b) => a - b);
  const vs = t.bus ? [0, 0.08, 0.16, 0.6, 1] : [0, 0.1, 0.22, 0.45, 0.6, 0.7, 0.8, 0.9, 0.95, 1];
  const shade = (p) => { const q = 0.62 + 0.38 * smooth(t.sill - 0.05, t.sill + 0.42, p[1]); return [q, q, q * 0.995]; }; // chân xe tối và hơi bụi
  for (const sg of [-1, 1]) {
    part.body.grid(vs.map((v) => ds.map((d) => {
      const z0 = O.at(d)[1];
      return lower(sg * d, Math.max(lerp(t.sill, topY(z0), v), archY(z0)));
    })), outward(0.6), shade);
  }
  // Nắp máy, cốp: khép vòng trên cùng lại (bỏ phần nằm dưới khoang kính)
  const [cr, crTop, cfTop, cf] = t.cab;
  const hood = (z, k, x) => topY(z) + (1 - k * k) * 0.035 * clamp(x / 0.5, 0, 1) + (t.bus ? 0 : 0.012 * smooth(0.62, 0.54, Math.abs(k)) * smooth(cf - 0.1, cf + 0.25, z) * smooth(L - 0.12, L - 0.45, z));
  const ks = [-1, -0.64, -0.52, 0, 0.52, 0.64, 1];
  const capRows = (from, to) => ds.filter((d) => { const z = O.at(d)[1]; return z >= from && z <= to; }).map((d) => {
    const z0 = O.at(d)[1];
    const p = lower(d, topY(z0));
    return ks.map((k) => [p[0] * k, hood(z0, k, p[0]), p[2]]);
  });
  const up = () => [0, 1, 0];
  const cap = (a, b) => { const rows = capRows(a, b); if (rows.length > 1) part.body.grid(rows, up, [1, 1, 1]); };
  cap(cf - 0.45, L);
  cap(-L, cr + 0.5);

  // ---- Khoang kính và mui
  const H = t.h - (t.bus ? 0.1 : 0.03);
  const base = 0.03; // chìm xuống dưới gờ một chút cho kín
  const C = outline({ z0: cr, z1: cf, w: t.cabW[0], rf: t.cabR[0], rr: t.cabR[1], bf: t.bus ? 0.09 : 0.13, br: t.bus || !t.quarter ? 0.03 : 0.08 });
  const cab = (d, v, off = 0) => {
    const [x0, z0] = C.at(d);
    const q = (z0 - cr) / (cf - cr);
    const lean = clamp(v, 0, 1);
    const k = lerp(t.cabW[0], t.cabW[1], lean ** (t.quarter ? 1.25 : 1.6)) / t.cabW[0];
    const inset = v > 0.9 ? 0.16 * (1 - Math.sqrt(Math.max(0, 1 - ((v - 0.9) / 0.1) ** 2))) : 0; // bo tròn mép mui
    let z = z0 + lean * ((cfTop - cf) * (t.quarter ? q : q ** 3) + (crTop - cr) * (1 - q)); // xe van: chỉ cửa trước vát theo kính lái
    const mid = (cr + cf) / 2;
    z += inset * (z0 > mid ? -1 : 1) * smooth(0.25, 0.5, Math.abs(q - 0.5));
    let x = x0 * k;
    x -= Math.sign(x) * Math.min(inset, Math.abs(x)) * smooth(0.5, 0.98, Math.abs(x0) / t.cabW[0]);
    const y0 = topY(clamp(z0, cr + 0.1, cf - 0.1)) - base;
    const y = lerp(y0, H, v) - (v > 0.8 ? 0.02 * smooth(0.25, 0.5, Math.abs(q - 0.5)) : 0);
    if (!off) return [x, y, z];
    const e = 0.012;
    const [a, b, c, g] = [cab(d + e, v), cab(d - e, v), cab(d, v + e), cab(d, v - e)];
    const u = a.map((m, i) => m - b[i]);
    const w = c.map((m, i) => m - g[i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const len = Math.hypot(...n) || 1;
    const sg = n[1] < -0.02 * len || (Math.abs(n[1]) <= 0.02 * len && n[0] * x + n[2] * (z - clamp(z, -L + half, L - half)) < 0) ? -1 : 1;
    return [x + (n[0] / len) * sg * off, y + (n[1] / len) * sg * off, z + (n[2] / len) * sg * off];
  };
  const cd = [...range(0, C.corners.front, 3), ...range(C.corners.front, C.corners.frontEnd, 4).slice(1), ...range(C.corners.frontEnd, C.corners.rearStart, 5).slice(1), ...range(C.corners.rearStart, C.corners.rear, 4).slice(1), C.total];
  const cv = [0, 0.3, 0.6, 0.85, 0.9, 0.94, 0.97, 0.99, 1];
  const cabOut = outward(topY(0));
  for (const sg of [-1, 1]) part.body.grid(cv.map((v) => cd.map((d) => cab(sg * d, v))), cabOut, [1, 1, 1]);
  part.body.grid(cd.map((d) => { const p = cab(d, 1); return ks.map((k) => [p[0] * k, p[1] + (1 - k * k) * 0.03 * clamp(p[0] / 0.4, 0, 1), p[2]]); }), up, [1, 1, 1]);

  // ---- Miếng dán ôm theo vỏ: bo góc r, a0/a1 (dọc vỏ) và b0/b1 (cao) nhận số hoặc hàm
  const val = (f, x) => (typeof f === 'function' ? f(x) : f);
  const patch = (p, surf, a0, a1, b0, b1, off, color, { r = 0.03, nx = 6, ny: ny0 = 1, both = true } = {}) => {
    const tall = Math.abs(val(b1, 0.5) - val(b0, 0.5)) * (surf === cab ? H - topY(0) : 1);
    const ny = Math.max(ny0, Math.ceil(tall / (surf === cab ? 0.2 : t.bus ? 0.4 : 0.09))); // dán cao thì chia nhỏ để ôm mặt cong
    const f = Math.min(0.5, r / tall);
    const ease = r > 0.04 ? [0, 0.12, 0.42, 1] : [0, 0.25, 1];
    const bs = r > 0 ? [...ease.map((e) => e * f), ...range(f, 1 - f, ny).slice(1, -1), ...ease.map((e) => 1 - e * f).reverse()] : range(0, 1, ny);
    for (const sg of both ? [1, -1] : [1]) {
      const rows = bs.map((q) => {
        const e = r > 0 ? Math.min(q, 1 - q) / f : 1;
        const cut = e < 1 ? r * (1 - Math.sqrt(1 - (1 - e) ** 2)) : 0;
        return range(0, 1, nx).map((u) => {
          const lo = val(a0, q) + cut;
          const hi = val(a1, q) - cut;
          const d = lerp(lo, hi, u);
          const y = lerp(val(b0, u), val(b1, u), q);
          return surf(sg * d, y, off + 0.005); // nhô thêm chút để không lẫn vào vỏ cong
        });
      });
      const o = surf === cab ? cabOut : outward(0.6);
      p.grid(rows, o, color);
    }
  };
  // Nét mảnh men theo hông: danh sách điểm [z, y]
  const line = (p, surf, pts, w, off, color) => {
    for (const sg of [1, -1]) {
      for (let i = 0; i + 1 < pts.length; i++) {
        const [z0, y0] = pts[i];
        const [z1, y1] = pts[i + 1];
        const len = Math.hypot(z1 - z0, y1 - y0);
        const nz = (-(y1 - y0) / len) * w / 2;
        const ny = ((z1 - z0) / len) * w / 2;
        const n = Math.max(1, Math.ceil(len / 0.1));
        p.grid([-1, 1].map((k) => range(0, 1, n).map((u) => surf(sg * O.dz(lerp(z0, z1, u) + k * nz), lerp(y0, y1, u) + k * ny, off))), outward(0.6), color);
      }
    }
  };

  // ---- Kính: viền cao su đen rồi mặt kính, sáng dần lên trên như phản chiếu trời
  const [gy0, gy1] = t.glassY;
  const glassTone = (p) => { const q = smooth(topY(0), H, p[1]); return [lerp(0.022, 0.09, q), lerp(0.03, 0.125, q), lerp(0.038, 0.16, q)]; };
  const cz = (q) => C.dz(lerp(cr, cf, q));
  const pane = (a0, a1, b0, b1, opt = {}) => {
    const m = 0.018;
    const mv = m / (H - topY(0));
    const grow = (f, s) => (x) => val(f, x) + s;
    patch(part.trim, cab, grow(a0, -m), grow(a1, m), grow(b0, -mv), grow(b1, mv), 0.009, K.black, { ...opt, r: (opt.r ?? 0.05) + 0.01 });
    patch(part.glass, cab, a0, a1, b0, b1, 0.014, glassTone, { r: 0.05, ...opt });
  };
  t.glass.forEach(([q0, q1], i) => {
    const first = i === t.glass.length - 1 && !t.bus; // kính cửa trước vát theo cột A
    pane((b) => cz(q1) + (first ? 0.05 * b : 0), cz(q0), gy0, gy1, { nx: 4, r: t.bus ? 0.06 : 0.045 });
  });
  if (t.quarter) pane((b) => cz(t.quarter[1]), (b) => cz(lerp(t.quarter[0], t.quarter[0] + 0.03, b)), gy0 + 0.02, (u) => gy1 - 0.05 * u, { nx: 3, r: 0.05 });
  // Kính trước, kính sau
  const wf = C.corners.front + (C.corners.frontEnd - C.corners.front) * (t.bus ? 0.55 : 0.5);
  pane(-wf, wf, t.bus ? 0.03 : 0.1, t.bus ? 0.74 : 0.88, { nx: 14, ny: 4, r: 0.07, both: false });
  const rearC = C.total;
  const wr = C.corners.rear - (t.bus ? 0.02 : -0.02);
  pane(wr, 2 * rearC - wr, t.bus || t.slide ? 0.12 : 0.1, t.bus ? 0.7 : t.slide ? 0.72 : 0.86, { nx: 10, ny: 3, r: 0.07, both: false });
  if (t.quarter) { // cột giữa hai cửa và mép kính sơn đen
    const [a, b] = [t.glass[0][1], t.glass[1][0]];
    patch(part.trim, cab, cz(b) - 0.01, cz(a) + 0.01, gy0, gy1, 0.012, K.black, { r: 0, nx: 1, ny: 3 });
  }
  // Gạt nước
  for (const s of [-1, 1]) {
    const root = cab(s * 0.12 + (s > 0 ? 0.0 : -0.42), t.bus ? 0.02 : 0.075, 0.025);
    const tip = cab(s * 0.12 + (s > 0 ? 0.58 : 0.14), t.bus ? 0.1 : 0.16, 0.022);
    tube(part.trim, root, tip, 0.009, 5, K.black);
  }

  // ---- Khe cửa, tay nắm, đường gân
  const yb = t.sill + 0.12;
  const gapW = 0.011;
  for (const z of t.doors) line(part.trim, lower, [[z, topY(z) - 0.02], [z, z === t.doors.at(-1) && t.quarter ? t.r + 0.32 : yb]], gapW, 0.009, K.gap);
  if (t.quarter) {
    const [a, , c] = t.doors;
    line(part.trim, lower, [[a, yb], [c - 0.0, yb]], gapW, 0.009, K.gap);
  }
  const handleY = topY(0) - 0.13;
  for (const z of t.bus ? [] : t.slide ? [1.1, 0.72] : [t.doors[1] + 0.17, t.doors[2] + 0.17]) {
    const d = O.dz(z);
    patch(part.trim, lower, d - 0.075, d + 0.075, handleY - 0.035, handleY + 0.02, 0.008, K.gap, { r: 0.025, nx: 2, ny: 1 });
    for (const s of [-1, 1]) {
      const p = lower(s * d, handleY + 0.004, 0.026);
      (t.chrome ? part.chrome : part.trim).box(0.018, 0.022, 0.17, ...p, t.chrome ? K.chrome : K.black);
    }
  }
  if (t.chrome) { // nẹp sáng dưới chân kính
    patch(part.chrome, cab, cz(t.glass[1][1]) - 0.03, cz(t.quarter[0]) + 0.02, gy0 - 0.05, gy0 - 0.022, 0.013, K.chrome, { r: 0, nx: 8, ny: 1 });
  }

  // ---- Hốc bánh và gầm
  const seg = 11;
  for (const a of t.axles) {
    for (const s of [-1, 1]) {
      const x0 = s * (half - 0.34);
      const x1 = s * (half * 0.975);
      const arc = range(-0.12, Math.PI + 0.12, seg);
      part.trim.grid(arc.map((q) => [[x0, t.r + Math.sin(q) * archR, a + Math.cos(q) * archR], [x1, t.r + Math.sin(q) * archR, a + Math.cos(q) * archR]]), (p) => [0, t.r - p[1], a - p[2]], K.under);
      part.trim.grid(arc.map((q) => [[x0, t.r, a], [x0, t.r + Math.sin(q) * archR, a + Math.cos(q) * archR]]), () => [s, 0, 0], K.under);
      // Viền vòm bánh
      const lip = t.clad ? 0.075 : 0.022;
      const arch = [[1, -1], [1, -0.5], ...range(0, Math.PI, 10).map((q) => [Math.cos(q), Math.sin(q)]), [-1, -0.5], [-1, -1]]; // chia khớp với vỏ xe
      const rows = [archR - 0.006, archR + lip * 0.5, archR + lip].map((r) => arch.map(([c, h]) => lower(s * O.dz(a + c * r), h < 0 ? lerp(t.r, t.sill, -h) : t.r + h * r, t.clad ? 0.022 : 0.009)));
      if (t.clad) part.trim.grid(rows, outward(0.6), K.trim);
      else part.body.grid(rows, outward(0.6), [0.9, 0.9, 0.9]);
      wheel(part, t, s * (half - 0.012), a, s);
    }
  }
  // Gầm tối che kín: đứng sau xe không bị lộ chân
  const [ar, af] = t.axles;
  const gy = [0.02, t.sill + 0.06];
  const under = (z0, z1, w) => part.trim.box(w, gy[1] - gy[0], z1 - z0, 0, (gy[0] + gy[1]) / 2, (z0 + z1) / 2, K.under);
  under(ar + archR, af - archR, t.w - 0.8);
  under(ar - archR, ar + archR, t.w - 0.7);
  under(af - archR, af + archR, t.w - 0.7);
  under(af + archR, L - (t.bus ? 0.5 : 0.62), t.w - 0.6);
  under(-L + (t.bus ? 0.6 : 0.5), ar - archR, t.w - 0.6);
  // Ốp ngưỡng cửa
  const [s0, s1] = [O.dz(af - archR - (t.clad ? 0.05 : 0.01)), O.dz(ar + archR + (t.clad ? 0.05 : 0.01))];
  patch(part.trim, lower, s0, s1, t.sill, t.sill + (t.clad ? 0.15 : 0.07), t.clad ? 0.022 : 0.01, K.trim, { r: 0, nx: 6, ny: 1 });
  if (t.step) for (const s of [-1, 1]) part.trim.box(0.09, 0.05, 1.0, s * (half - 0.05), t.sill - 0.03, 0.4, K.trim);

  face(part, t, { O, L, half, lower, patch, topY, line });
  back(part, t, { O, L, half, lower, patch, topY, cab, C });
  if (t.bus) busExtras(part, t, { O, C, L, half, H, lower, cab, patch, line, cz });
  else mirrors(part, t, cab(C.dz(cf - 0.42), 0.1), half);

  if (t.fin) part.gloss.add(new THREE.ConeGeometry(0.05, 0.075, 8), new THREE.Matrix4().makeScale(0.45, 1, 1.5).setPosition(0, t.h + 0.015, crTop + 0.22), K.black);
  if (t.rails) {
    for (const s of [-1, 1]) {
      const pts = range(crTop + 0.3, cfTop - 0.1, 6).map((z, i) => [s * (t.cabW[1] - 0.09), t.h - 0.02 + (i === 0 || i === 6 ? 0 : 0.045), z]);
      for (let i = 0; i < 6; i++) tube(part.chrome, pts[i], pts[i + 1], 0.016, 6, K.alloy);
    }
  }
  return Object.fromEntries(Object.entries(part).map(([k, p]) => [k, p.build()]));
}

/** Đĩa phẳng quay mặt lên +y. */
function flatDisc(r, seg) {
  return new THREE.CircleGeometry(r, seg).rotateX(-Math.PI / 2);
}

function tube(p, a, b, r, seg, color, r1 = r) {
  const A = new THREE.Vector3(...a);
  const D = new THREE.Vector3(...b).sub(A);
  const len = D.length();
  const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), D.clone().divideScalar(len)));
  m.setPosition(A.addScaledVector(D, 0.5));
  p.add(new THREE.CylinderGeometry(r1, r, len, seg), m, color);
}

// ------------------------------------------------------------------ Bánh xe
const rims = {};
function wheelGeo(style, r) {
  const key = `${style}|${r}`;
  if (rims[key]) return rims[key];
  const R = r * (style === 'steel' ? 0.62 : 0.71);
  // Lốp: gờ vai bo tròn, có rãnh. Trục nằm dọc y, mặt ngoài ở y = 0
  const tyre = new THREE.LatheGeometry([[R, -0.2], [r * 0.93, -0.215], [r, -0.185], [r, -0.03], [r * 0.93, 0.002], [R * 1.06, 0.0], [R, -0.012]].map((q) => new THREE.Vector2(...q)), 26);
  const barrel = new THREE.LatheGeometry([[R, -0.012], [R * 0.93, -0.12]].map((q) => new THREE.Vector2(...q)), 18);
  const face = new THREE.Shape();
  face.absarc(0, 0, R * 0.97, 0, Math.PI * 2);
  const hole = (pts) => face.holes.push(new THREE.Path(pts.map(([q, k]) => new THREE.Vector2(Math.cos(q) * R * k, Math.sin(q) * R * k))));
  if (style === 'steel') {
    for (let i = 0; i < 10; i++) {
      const q = (i / 10) * Math.PI * 2;
      hole(range(0, Math.PI * 2, 6).slice(0, -1).map((u) => [q + Math.sin(u) * 0.11, 0.7 + Math.cos(u) * 0.09]));
    }
  } else {
    const n = style === 'sport' ? 5 : 10;
    for (let i = 0; i < n; i++) {
      const q = (i / n) * Math.PI * 2;
      const w = (Math.PI / n) * (style === 'sport' ? 0.72 : 0.7);
      hole([...range(-w, w, 2).map((u) => [q + u, 0.88]), [q + w * 0.62, 0.36], [q - w * 0.62, 0.36]]);
      if (style === 'sport') { // khe hẹp chẻ đôi mỗi nan
        const m = q + Math.PI / n;
        hole([[m - 0.055, 0.88], [m + 0.055, 0.88], [m + 0.03, 0.45], [m - 0.03, 0.45]]);
      }
    }
  }
  const rim = new THREE.ExtrudeGeometry(face, { depth: 0.022, bevelEnabled: false, curveSegments: 10 });
  rim.rotateX(-Math.PI / 2); // mặt ngoài quay về +y
  rim.translate(0, -0.05, 0);
  // Bỏ mặt sau và vành ngoài của mâm, không bao giờ nhìn thấy
  const N = rim.attributes.normal;
  const P = rim.attributes.position;
  const keep = [];
  for (let i = 0; i < P.count; i += 3) if (N.getY(i) > -0.5 && Math.hypot(P.getX(i), P.getZ(i)) + Math.abs(N.getY(i)) < R * 0.965 + (N.getY(i) > 0.5 ? 9 : 0)) keep.push(i, i + 1, i + 2);
  rim.setIndex(keep);
  return (rims[key] = { tyre, barrel, rim, R });
}

function wheel(part, t, x, z, s) {
  const { tyre, barrel, rim, R } = wheelGeo(t.wheel, t.r);
  const m = new THREE.Matrix4().makeRotationZ(-s * Math.PI / 2).setPosition(x, t.r, z);
  const put = (p, g, col, dy = 0) => p.add(g, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, dy, 0)), col);
  const steel = t.wheel === 'steel';
  put(part.trim, tyre, K.tyre);
  part.chrome.add(barrel, m, K.steel);
  put(part.chrome, rim, steel ? K.steel : K.alloy);
  put(part.trim, flatDisc(R * 0.94, 18), K.under, -0.12);
  if (!steel) {
    put(part.chrome, flatDisc(R * 0.66, 18), K.disc, -0.09); // đĩa phanh
    part.gloss.box(0.05, R * 0.62, R * 0.34, x - s * 0.075, t.r + R * 0.1, z - R * 0.56, K.red); // cùm phanh
  }
  put(steel ? part.trim : part.chrome, new THREE.CylinderGeometry(R * 0.17, R * 0.24, 0.026, 12), steel ? K.trim : K.alloy, -0.016);
  for (let i = 0; i < 5; i++) {
    const q = (i / 5) * Math.PI * 2 + 0.3;
    part.trim.add(flatDisc(0.012, 5), m.clone().multiply(new THREE.Matrix4().makeTranslation(Math.cos(q) * R * 0.32, -0.026, Math.sin(q) * R * 0.32)), K.disc);
  }
}

// ------------------------------------------------------------------ Đầu xe
function face(part, t, { O, L, half, lower, patch, topY }) {
  const y1 = topY(L - 0.12);
  const c = O.corners;
  const wrap = (q) => lerp(c.front, c.frontEnd, q);
  const at = (d, y, off) => lower(d, y, off);
  const disc = (p, d, y, r, off, col, seg = 14) => { // vòng tròn dẹt áp vào đầu xe
    for (const s of [-1, 1]) {
      const a = new THREE.Vector3(...at(s * d, y, off));
      const n = new THREE.Vector3(...at(s * d, y, off + 0.02)).sub(a).normalize();
      const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n)).setPosition(a);
      p.add(flatDisc(r, seg), m, col);
    }
  };
  if (t.lamp === 'round') { // buýt: cụm đèn tròn đôi
    patch(part.trim, lower, 0.62, wrap(0.45), 0.7, 0.98, 0.006, K.black, { r: 0.09, nx: 6 });
    for (const [d, r] of [[0.75, 0.085], [0.94, 0.085]]) {
      disc(part.chrome, d, 0.84, r + 0.018, 0.016, K.chrome, 18);
      disc(part.gloss, d, 0.84, r, 0.022, K.warm, 18);
      disc(part.gloss, d, 0.84, r * 0.45, 0.027, K.drl, 12);
    }
    patch(part.gloss, lower, wrap(0.5), wrap(0.8), 0.76, 0.92, 0.008, K.amber, { r: 0.03, nx: 4 });
    patch(part.trim, lower, -0.52, 0.52, 0.7, 0.98, 0.006, K.black, { r: 0.05, nx: 6, both: false });
    for (const y of [0.76, 0.84, 0.92]) patch(part.chrome, lower, -0.47, 0.47, y - 0.012, y + 0.012, 0.014, K.chrome, { r: 0, nx: 6, ny: 1, both: false });
    bumper(part.trim, lower, wrap(1) + 0.12, 0.36, 0.6, K.trim);
    return;
  }
  const slim = t.lamp === 'slim';
  const tall = t.lamp === 'tall';
  const ly = y1 - (tall ? 0.19 : slim ? 0.13 : 0.15);
  const [d0, d1] = tall ? [0.5, wrap(0.86)] : slim ? [0.42, wrap(0.9)] : [0.5, wrap(0.82)];
  const lh = tall ? 0.24 : slim ? 0.12 : 0.17;
  // Cụm đèn: hộp tối, chóa sáng, dải LED mí trên, xi nhan ở góc
  const lo = (u) => ly - lh / 2 + (slim ? 0.025 * u : 0.01 * u);
  const hi = (u) => ly + lh / 2 * (slim ? 0.75 : 0.9) + (slim ? 0.045 : tall ? 0.03 : 0.02) * u;
  patch(part.gloss, lower, d0, d1, lo, hi, 0.006, K.lampBox, { r: 0.03, nx: 8 });
  patch(part.gloss, lower, d0 + 0.02, d1 - 0.03, (u) => hi(u) - 0.03, (u) => hi(u) - 0.01, 0.012, K.drl, { r: 0, nx: 8, ny: 1 });
  const lensR = tall ? 0.062 : slim ? 0.036 : 0.05;
  for (const q of tall ? [0.32] : [0.24, 0.52]) {
    const d = lerp(d0, d1, q);
    disc(part.chrome, d, ly - 0.012, lensR + 0.012, 0.014, K.chrome, 16);
    disc(part.gloss, d, ly - 0.012, lensR, 0.019, K.lens, 16);
    disc(part.gloss, d, ly - 0.012, lensR * 0.5, 0.023, K.drl, 10);
  }
  patch(part.gloss, lower, lerp(d0, d1, 0.72), d1 - 0.035, (u) => ly - lh * 0.3 + 0.02 * u, (u) => ly + lh * 0.12 + 0.02 * u, 0.011, K.amber, { r: 0.015, nx: 4 });
  // Lưới tản nhiệt
  const gw = d0 - 0.035;
  const [g0, g1] = slim ? [ly - 0.17, ly + 0.055] : tall ? [ly - 0.13, ly + 0.07] : [ly - 0.2, ly + 0.085];
  patch(part.chrome, lower, -gw, gw, g0 - 0.014, g1 + 0.012, 0.005, t.chrome ? K.chrome : K.trim, { r: 0.05, nx: 8, both: false });
  patch(part.trim, lower, -gw + 0.016, gw - 0.016, g0, g1, 0.009, K.gap, { r: 0.045, nx: 8, both: false });
  const bars = slim ? 4 : tall ? 3 : 4;
  for (let i = 0; i < bars; i++) {
    const y = lerp(g0, g1, (i + 0.6) / (bars + 0.2));
    patch(t.chrome ? part.chrome : part.trim, lower, -gw + 0.05, gw - 0.05, y - 0.007, y + 0.007, 0.015, t.chrome ? K.steel : K.trim, { r: 0, nx: 8, ny: 1, both: false });
  }
  const badge = new THREE.Vector3(...lower(0, (g0 + g1) / 2 + 0.02, 0.026));
  part.chrome.add(new THREE.CylinderGeometry(0.048, 0.048, 0.014, 18), new THREE.Matrix4().makeRotationX(Math.PI / 2).multiply(new THREE.Matrix4().makeScale(1.3, 1, 0.9)).setPosition(badge), K.chrome);
  // Cản trước: khe gió dưới, hốc đèn sương mù, viền cản
  const b0 = t.sill + 0.05;
  const b1 = Math.min(g0 - 0.09, t.sill + (slim ? 0.15 : 0.18));
  patch(part.trim, lower, -0.5, 0.5, b0, b1, 0.006, K.gap, { r: 0.03, nx: 8, both: false });
  patch(part.trim, lower, -0.46, 0.46, (b0 + b1) / 2 - 0.006, (b0 + b1) / 2 + 0.006, 0.012, K.trim, { r: 0, nx: 6, ny: 1, both: false });
  patch(part.trim, lower, 0.57, wrap(0.62), b0 + 0.01, (u) => b1 + 0.05 * u, 0.006, K.trim, { r: 0.03, nx: 5 });
  disc(part.gloss, 0.68, b1 - 0.012, 0.03, 0.016, K.lens, 12);
  patch(part.trim, lower, -wrap(1), wrap(1), t.sill, t.sill + (t.clad ? 0.05 : 0.03), 0.012, K.trim, { r: 0, nx: 22, ny: 1, both: false });
  if (t.clad) patch(part.chrome, lower, -0.42, 0.42, t.sill + 0.005, t.sill + 0.045, 0.02, K.steel, { r: 0, nx: 6, ny: 1, both: false });
  // Khe nắp máy
  const seam = (x, z0, z1) => {
    for (const s of [-1, 1]) {
      const pts = range(z0, z1, 6).map((z) => { const k = x(z); return [s * k, topY(z) + (1 - (k / half) ** 2) * 0.035 + 0.006, z]; });
      part.trim.grid([-0.005, 0.005].map((w) => pts.map((p) => [p[0] + w, p[1], p[2]])), () => [0, 1, 0], K.gap);
    }
  };
  if (!tall) seam((z) => half * lerp(0.8, 0.74, smooth(1.2, L, z)), t.cab[3] - 0.02, L - 0.32);
}

// Cản liền khối ôm quanh đầu (hoặc đuôi) xe
function bumper(p, lower, d, y0, y1, color, from = -1) {
  const prof = [[y0, 0.0], [y0, 0.05], [y0 + 0.03, 0.065], [y1 - 0.03, 0.065], [y1, 0.045], [y1, 0.0]];
  const xs = from === -1 ? range(-d, d, 26) : range(d, 2 * from - d, 22);
  p.grid(prof.map(([y, o]) => xs.map((q) => lower(q, y, o || 0.001))), (v) => [v[0] * 0.4, (v[1] - (y0 + y1) / 2) * 6, v[2]], color);
}

// ------------------------------------------------------------------ Đuôi xe
function back(part, t, { O, L, lower, patch, topY, cab, C }) {
  const c = O.corners;
  const T = O.total;
  const wrap = (q) => lerp(c.rear, c.rearStart, q);
  const yt = topY(-L + 0.1);
  const mid = (p, w, y0, y1, off, col, r = 0.03, nx = 8) => patch(p, lower, T - w, T + w, y0, y1, off, col, { r, nx, both: false });
  if (t.bus || t.slide) { // đèn dọc, cửa hậu hai cánh
    const [y0, y1] = t.bus ? [0.72, 1.12] : [0.62, 1.06];
    const d0 = wrap(t.bus ? 0.5 : 0.8);
    patch(part.trim, lower, d0, T - (t.bus ? 0.76 : 0.78), y0 - 0.015, y1 + 0.015, 0.005, K.black, { r: 0.035, nx: 5 });
    const row = (a, b, col) => patch(part.gloss, lower, d0 + 0.02, T - (t.bus ? 0.78 : 0.8), lerp(y0, y1, a), lerp(y0, y1, b), 0.011, col, { r: 0.02, nx: 5 });
    row(0.0, 0.42, K.red); row(0.45, 0.68, K.amber); row(0.71, 1, K.redHot);
    if (t.slide) {
      const seam = (d, w = 0.006) => patch(part.trim, lower, d - w, d + w, t.sill + 0.2, yt - 0.01, 0.004, K.gap, { r: 0, nx: 1, ny: 2 });
      patch(part.trim, lower, T - 0.006, T + 0.006, t.sill + 0.2, yt - 0.01, 0.004, K.gap, { r: 0, nx: 1, ny: 2, both: false });
      patch(part.trim, cab, C.total - 0.02, C.total + 0.02, 0.02, 0.86, 0.01, K.black, { r: 0, nx: 1, ny: 2, both: false });
      seam(T - 0.75);
      patch(part.trim, lower, T - 0.1, T - 0.04, yt - 0.2, yt - 0.05, 0.02, K.black, { r: 0.015, nx: 1 });
    } else {
      mid(part.trim, 0.62, 0.68, 1.12, 0.004, K.gap, 0.04);
      for (const y of [0.78, 0.86, 0.94, 1.02]) mid(part.trim, 0.56, y - 0.02, y + 0.018, 0.012, K.trim, 0, 6); // nắp máy sau
    }
    bumper(part.trim, lower, wrap(1) - 0.1, t.bus ? 0.36 : 0.33, t.bus ? 0.6 : 0.5, K.trim, T);
    return;
  }
  const suv = !!t.clad;
  const [y0, y1] = suv ? [yt - 0.27, yt - 0.06] : [yt - 0.2, yt - 0.055];
  const din = T - (suv ? 0.5 : 0.42);
  const d0 = wrap(0.92);
  const lo = (u) => y0 + 0.035 * (1 - u);
  patch(part.gloss, lower, d0, din, lo, y1, 0.006, K.red, { r: 0.035, nx: 9 });
  patch(part.gloss, lower, d0 + 0.05, din - 0.03, y1 - 0.045, y1 - 0.02, 0.012, K.redHot, { r: 0, nx: 8, ny: 1 });
  patch(part.gloss, lower, lerp(d0, din, 0.45), din - 0.03, y0 + 0.03, y0 + 0.065, 0.012, K.white, { r: 0, nx: 5, ny: 1 });
  mid(suv ? part.chrome : part.gloss, T - din, y1 - 0.055, y1 - 0.03, 0.008, suv ? K.chrome : K.red, 0, 8);
  // Khe cốp, hốc biển số, cản sau, ống xả
  patch(part.trim, lower, din - 0.03 + 0.02, din + 0.02, t.sill + 0.33, y0, 0.004, K.gap, { r: 0, nx: 1, ny: 2 });
  mid(part.trim, T - din - 0.02, t.sill + 0.325, t.sill + 0.336, 0.004, K.gap, 0, 6);
  mid(part.trim, 0.34, suv ? 0.72 : 0.6, suv ? 0.89 : 0.75, 0.004, K.trim, 0.03);
  mid(part.trim, 0.56, t.sill, t.sill + (suv ? 0.2 : 0.11), 0.01, K.trim, 0.04);
  patch(part.trim, lower, wrap(1) - 0.05, T - 0.5, t.sill, t.sill + (suv ? 0.15 : 0.04), 0.01, K.trim, { r: 0, nx: 8, ny: 1 });
  patch(part.gloss, lower, T - 0.72, T - 0.58, t.sill + 0.2, t.sill + 0.235, 0.01, K.redHot, { r: 0.01, nx: 3, ny: 1 });
  for (const s of [-1, 1]) {
    const p = lower(T - s * 0.5, t.sill + 0.05, 0);
    tube(part.chrome, [p[0], p[1], p[2] + 0.12], [p[0], p[1], p[2] - 0.035], 0.036, 12, K.chrome);
    tube(part.trim, [p[0], p[1], p[2] + 0.02], [p[0], p[1], p[2] - 0.037], 0.028, 10, K.gap);
  }
  // Đèn phanh trên cao dưới mép mui
  patch(part.gloss, cab, C.total - 0.16, C.total + 0.16, 0.885, 0.905, 0.012, K.redHot, { r: 0, nx: 4, ny: 1, both: false });
}

// ------------------------------------------------------------------ Gương
function mirrors(part, t, p, half) {
  const big = !!t.slide;
  const [w, h, l] = big ? [0.1, 0.15, 0.08] : [0.115, 0.075, 0.075];
  for (const s of [-1, 1]) {
    const x = s * (half + (big ? 0.07 : 0.05));
    const y = p[1] + (big ? 0.16 : 0.07);
    const z = p[2];
    tube(part.trim, [s * Math.abs(p[0]) * 0.97, y - 0.05, z], [x - s * 0.04, y - 0.025, z], 0.02, 6, K.black);
    const g = new THREE.SphereGeometry(1, 12, 8);
    const P = g.attributes.position; // phồng phía trước, phẳng phía sau
    for (let i = 0; i < P.count; i++) {
      const q = [P.getX(i), P.getY(i), P.getZ(i)].map((v) => Math.sign(v) * Math.abs(v) ** 0.7);
      P.setXYZ(i, q[0], q[1], Math.max(q[2], -0.45));
    }
    g.computeVertexNormals();
    (big ? part.trim : part.body).add(g, new THREE.Matrix4().makeScale(w, h, l).setPosition(x, y, z), big ? K.black : [1, 1, 1]);
    part.glass.box(w * 1.55, h * 1.5, 0.006, x, y, z - l * 0.47, K.mirror);
    if (!big) part.gloss.box(w * 0.9, 0.014, 0.012, x + s * 0.012, y - 0.005, z + l * 0.96, K.amber);
  }
}

// ------------------------------------------------------------------ Riêng xe buýt
function busExtras(part, t, { O, C, L, half, H, lower, cab, patch, cz }) {
  // Cửa lên xuống hai cánh bên phải, ngay sau bánh trước... và cửa kính cao
  const one = { both: false };
  const right = -1;
  const dz = (z) => right * O.dz(z);
  const [d0, d1] = [1.15, 2.0];
  // Khung cửa phần dưới và phần trên
  for (const [a, b] of [[d0, (d0 + d1) / 2 - 0.012], [(d0 + d1) / 2 + 0.012, d1]]) {
    patch(part.trim, lower, dz(a), dz(b), 0.4, 1.2, 0.006, K.trim, { r: 0, nx: 1, ny: 2, ...one });
    patch(part.glass, lower, dz(a + 0.05), dz(b - 0.05), 0.55, 1.2, 0.011, [0.03, 0.042, 0.052], { r: 0, nx: 1, ny: 2, ...one });
    const q = (z) => right * C.dz(z);
    patch(part.trim, cab, q(a), q(b), 0, 0.8, 0.006, K.trim, { r: 0, nx: 1, ny: 2, ...one });
    patch(part.glass, cab, q(a + 0.05), q(b - 0.05), 0.0, 0.75, 0.011, [0.05, 0.07, 0.09], { r: 0, nx: 1, ny: 2, ...one });
  }
  for (const s of [-1, 1]) tube(part.chrome, [right * (half + 0.03), 0.95, (d0 + d1) / 2 + s * 0.07], [right * (half + 0.03), 1.6, (d0 + d1) / 2 + s * 0.07], 0.011, 6, K.chrome);
  // Kính bên trái ở chỗ cửa để không trống
  const qa = C.dz(d1 + 0.02);
  const qb = C.dz(d0 - 0.08);
  patch(part.trim, cab, qa - 0.018, qb + 0.018, 0.05, 0.75, 0.004, K.black, { r: 0.06, nx: 3, ...one });
  patch(part.glass, cab, qa, qb, 0.06, 0.74, 0.008, [0.045, 0.062, 0.08], { r: 0.05, nx: 3, ...one });
  // Thanh ngang kính lùa
  for (const [a, b] of t.glass.slice(0, 5)) {
    patch(part.trim, cab, cz(b), cz(a), 0.5, 0.515, 0.012, K.black, { r: 0, nx: 3, ny: 1 });
    const m = (cz(a) + cz(b)) / 2;
    patch(part.trim, cab, m - 0.009, m + 0.009, 0.51, 0.74, 0.012, K.black, { r: 0, nx: 1, ny: 1 });
  }
  // Hai sọc đen dọc hông, khoang hành lý
  const rail = (y, h, z0, z1) => patch(part.trim, lower, O.dz(z1), O.dz(z0), y - h / 2, y + h / 2, 0.008, K.black, { r: 0, nx: 8, ny: 1 });
  for (const [a, b] of [[-3.45, 1.1]]) { rail(1.12, 0.035, a, b); rail(0.62, 0.03, -1.65, b); }
  for (const z of [-1.55, -0.65, 0.25]) patch(part.trim, lower, O.dz(z) - 0.006, O.dz(z) + 0.006, 0.4, 0.6, 0.005, K.gap, { r: 0, nx: 1, ny: 1 });
  // Bảng tuyến phía trên kính trước, hộp điều hoà và đèn cảnh báo trên nóc
  const w = C.corners.front + 0.02;
  patch(part.trim, cab, -w, w, 0.775, 0.885, 0.008, K.black, { r: 0.02, nx: 10, ...one });
  const ac = [[0.62, 0], [0.6, 0.08], [0.5, 0.115], [0, 0.12]];
  const rows = [];
  for (const [z, k] of [[-2.3, 0], [-2.3, 1], [-0.5, 1], [-0.35, 0.75], [-0.3, 0]]) rows.push([...ac.map(([x, y]) => [x, H - 0.03 + y * k, z]), ...ac.slice(0, -1).reverse().map(([x, y]) => [-x, H - 0.03 + y * k, z])]);
  part.gloss.grid(rows, (p) => [p[0], p[1] - H + 0.1, (p[2] + 1.3) * 0.3], K.white);
  for (const z of [-1.8, -1.0]) part.trim.add(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 18), new THREE.Matrix4().makeTranslation(0, H + 0.085, z), K.trim);
  for (const s of [-1, 1]) {
    for (const [z, v] of [[L, 0], [-L, 0]]) {
      const p = cab(z > 0 ? s * 0.72 : s * (C.total - 0.72), 0.86, 0.02);
      part.gloss.add(new THREE.SphereGeometry(0.05, 10, 6), new THREE.Matrix4().makeScale(1.3, 0.8, 0.6).setPosition(p[0], p[1], p[2]), v ? K.red : K.amber);
    }
    // Gương tay dài
    const a = cab(s * (C.corners.frontEnd - 0.05), 0.72, 0.0);
    const b = [s * (half + 0.12), 2.1, L + 0.04];
    tube(part.trim, a, b, 0.018, 6, K.black);
    part.trim.box(0.19, 0.36, 0.07, b[0], 1.93, b[2], K.black);
    part.glass.box(0.16, 0.32, 0.006, b[0], 1.93, b[2] - 0.038, K.mirror);
  }
}

/** Điểm gắn biển số và chữ của từng loại (toạ độ riêng của xe). */
export function carMounts(type) {
  const t = SPECS[type];
  const L = t.l / 2;
  return {
    plateF: [t.bus ? 0.48 : t.sill + (t.clad ? 0.25 : t.slide ? 0.26 : 0.21), L + (t.bus ? 0.075 : 0.028)],
    plateR: [t.bus ? 0.48 : t.slide ? 0.415 : t.clad ? 0.805 : 0.675, -L - (t.bus || t.slide ? 0.075 : 0.026)],
  };
}
