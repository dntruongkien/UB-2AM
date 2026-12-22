import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Mô hình skin "Oni Phantom": súng giảm thanh đỏ/kem viền vàng, mặt quỷ có sừng, mắt và khói xanh ngọc.
// Trả về { group, muzzle } theo hệ trục của buildViewModel trong tactical.js (-Z là nòng, mét).

// ---- Bộ dựng khối vát cạnh, mặt đa giác gãy (low-poly)
// u = hướng nòng, v = lên, x = bề dày; đơn vị cm.

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const area = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const [x, y] = p[i], [z, w] = p[(i + 1) % p.length]; a += x * w - z * y; } return a / 2; };
const ccw = (p) => (area(p) < 0 ? [...p].reverse() : p);
const nrm = (a, b) => { const x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1; return [-y / l, x / l]; };
function inset(pts, d) {
  const p = ccw(pts), n = p.length;
  return p.map((b, i) => {
    const n1 = nrm(p[(i + n - 1) % n], b), n2 = nrm(b, p[(i + 1) % n]);
    let mx = n1[0] + n2[0], my = n1[1] + n2[1]; const l = Math.hypot(mx, my) || 1; mx /= l; my /= l;
    const k = Math.min(d / Math.max(0.25, mx * n1[0] + my * n1[1]), d * 2.4);
    return [b[0] + mx * k, b[1] + my * k];
  });
}
function inside(p, x, y) { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; return r; }
function edgeDist(p, x, y) { let m = 1e9; for (let i = 0; i < p.length; i++) { const [a, b] = p[i], [c, d] = p[(i + 1) % p.length]; const L = (c - a) ** 2 + (d - b) ** 2 || 1; const t = Math.max(0, Math.min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / L)); m = Math.min(m, Math.hypot(x - a - t * (c - a), y - b - t * (d - b))); } return m; }
function delaunay(pts) {
  const big = 1e4, P = [...pts, [-big, -big], [big, -big], [0, big]], n = pts.length;
  let T = [[n, n + 1, n + 2]];
  const inC = (t, q) => { const [a, b, c] = t.map((i) => P[i]); const ax = a[0] - q[0], ay = a[1] - q[1], bx = b[0] - q[0], by = b[1] - q[1], cx = c[0] - q[0], cy = c[1] - q[1]; return (ax * ax + ay * ay) * (bx * cy - cx * by) - (bx * bx + by * by) * (ax * cy - cx * ay) + (cx * cx + cy * cy) * (ax * by - bx * ay) > 0; };
  for (let i = 0; i < n; i++) {
    const bad = T.filter((t) => inC(t, P[i])), E = new Map();
    for (const t of bad) for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3], r = b + '_' + a; if (E.has(r)) E.delete(r); else E.set(a + '_' + b, [a, b]); }
    T = T.filter((t) => !bad.includes(t)); for (const [a, b] of E.values()) T.push([a, b, i]);
  }
  return T.filter((t) => t.every((i) => i < n));
}

class Kit {
  constructor(px, seed = 7) { this.px = px; this.r = rng(seed); this.by = new Map(); }
  put(geo, mat, tone = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo; g.deleteAttribute('uv'); g.computeVertexNormals();
    const n = g.attributes.normal, c = new Float32Array(n.count * 3), edge = mat.userData.edge ?? 1, fl = mat.userData.flat;
    const col = new THREE.Color();
    for (let i = 0; i < n.count; i += 3) {
      let nx = 0; for (let k = 0; k < 3; k++) nx += n.getX(i + k) / 3; nx = Math.abs(nx);
      const k = fl ? 1 : (nx > 0.12 && nx < 0.93 ? edge : 1) * (1 + (tone ? (this.r() - 0.5) * tone * 1.7 : 0));
      col.setRGB(k, k, k); for (let q = 0; q < 3; q++) { c[(i + q) * 3] = k; c[(i + q) * 3 + 1] = k; c[(i + q) * 3 + 2] = k; }
    }
    if (g.userData.keep) g.setAttribute('color', g.userData.keep); else g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    if (!this.by.has(mat)) this.by.set(mat, []);
    this.by.get(mat).push(g);
  }
  // khối vát: b = bề rộng mép vát, d = độ sâu vát; facet > 0 thì mặt bên gãy thành nhiều đa giác nhô cao ngẫu nhiên
  bev(P, w, mat, { b = 0.35, d = 0.35, x = 0, facet = 0, cell = 3.4, holes = [], tone = 0.12, raw = false } = {}) {
    const pts = ccw(raw ? P : P.map(this.px)), hs = holes.map((h) => (raw ? h : h.map(this.px)));
    d = Math.min(d, w * 0.45);
    const s = new THREE.Shape(pts.map((p) => new THREE.Vector2(...p))); for (const h of hs) s.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(...p))));
    const g = new THREE.ExtrudeGeometry(s, { depth: w - 2 * d, bevelEnabled: true, bevelThickness: d, bevelSize: b, bevelOffset: -b, bevelSegments: 1, curveSegments: 1 });
    g.translate(0, 0, -(w - 2 * d) / 2); g.rotateY(Math.PI / 2); g.translate(x, 0, 0); this.put(g, mat, tone * 0.6);
    if (facet) this.cap(inset(pts, b), hs.map((h) => inset(h, -b)), w / 2, facet, cell, mat, tone, x);
  }
  cap(poly, holes, X, h, cell, mat, tone, xo = 0) {
    const pts = [], H = [];
    const addRing = (r) => r.forEach((a, i) => { const c = r[(i + 1) % r.length], n = Math.max(1, Math.round(Math.hypot(c[0] - a[0], c[1] - a[1]) / (cell * 0.95))); for (let k = 0; k < n; k++) { pts.push([a[0] + ((c[0] - a[0]) * k) / n + (this.r() - 0.5) * 1e-4, a[1] + ((c[1] - a[1]) * k) / n + (this.r() - 0.5) * 1e-4]); H.push(0.012); } });
    addRing(poly); holes.forEach(addRing);
    const us = poly.map((p) => p[0]), vs = poly.map((p) => p[1]);
    for (let u = Math.min(...us); u < Math.max(...us); u += cell) for (let v = Math.min(...vs); v < Math.max(...vs); v += cell) {
      const a = u + this.r() * cell, b = v + this.r() * cell;
      if (inside(poly, a, b) && !holes.some((q) => inside(q, a, b)) && Math.min(edgeDist(poly, a, b), ...holes.map((q) => edgeDist(q, a, b))) > cell * 0.28) { pts.push([a, b]); H.push(h * (0.25 + 0.75 * this.r())); }
    }
    const T = delaunay(pts).filter((t) => { const a = (pts[t[0]][0] + pts[t[1]][0] + pts[t[2]][0]) / 3, b = (pts[t[0]][1] + pts[t[1]][1] + pts[t[2]][1]) / 3; return inside(poly, a, b) && !holes.some((q) => inside(q, a, b)); });
    this.tris(T, pts, H, X, mat, tone, xo);
  }
  // lưới tam giác (u,v,độ cao) ở cả hai bên thân
  tris(T, pts, H, X, mat, tone = 0.1, xo = 0, sides = [-1, 1]) {
    for (const s of sides) {
      const a = [];
      for (const t of T) {
        const q = t.map((i) => [xo + s * (X + H[i]), pts[i][1], -pts[i][0]]);
        const [A, B, C] = q, nx = (B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]);
        if (nx * s < 0) q.reverse(); a.push(...q.flat());
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(a), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(a.length), 3));
      this.put(g, mat, tone);
    }
  }
  // miếng nổi hai bên
  both(P, x, t, mat, o = {}) { for (const s of [-1, 1]) this.bev(P, t, mat, { b: 0.08, d: 0.08, ...o, x: s * x }); }
  // nét gấp khúc bề rộng wd (cm)
  stroke(P, wd, raw = false) {
    const p = raw ? P : P.map(this.px), L = [], R = [];
    p.forEach((q, i) => { const a = p[i - 1], c = p[i + 1]; const n1 = a ? nrm(a, q) : nrm(q, c), n2 = c ? nrm(q, c) : n1; let mx = n1[0] + n2[0], my = n1[1] + n2[1]; const l = Math.hypot(mx, my) || 1; mx /= l; my /= l; const k = wd / 2 / Math.max(0.45, mx * n1[0] + my * n1[1]); L.push([q[0] + mx * k, q[1] + my * k]); R.unshift([q[0] - mx * k, q[1] - my * k]); });
    return [...L, ...R];
  }
  line(P, wd, x, t, mat, o = {}) { this.both(this.stroke(P, wd), x, t, mat, { raw: true, ...o }); }
  // trụ đa giác dọc nòng giữa hai toạ độ ảnh
  tubeU(u0, u1, v, r, mat, { r2 = r, n = 8, tone = 0.15, seg = 1, jit = 0, open = false } = {}) {
    const g = new THREE.CylinderGeometry(r2, r, u1 - u0, n, seg, open); g.rotateY(Math.PI / n);
    if (jit) { const p = g.attributes.position; const m = new Map(); for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((e) => e.toFixed(2)).join(); if (Math.abs(Math.abs(p.getY(i)) - (u1 - u0) / 2) < 1e-3) continue; if (!m.has(k)) m.set(k, (this.r() - 0.5) * jit); p.setY(i, p.getY(i) + m.get(k)); } }
    g.rotateX(-Math.PI / 2); g.translate(0, v, -(u0 + u1) / 2); this.put(g, mat, tone);
  }
  // ống thuôn theo đường cong 3D: pts [u,v,x]
  taper(pts, r0, r1, mat, { n = 5, seg = 10, flat = 1, tone = 0.12, mid } = {}) {
    const c = new THREE.CatmullRomCurve3(pts.map(([u, v, x]) => new THREE.Vector3(x, v, -u))); const fr = c.computeFrenetFrames(seg), pos = [], idx = [];
    for (let i = 0; i <= seg; i++) { const t = i / seg, r = mid ? (t < 0.4 ? THREE.MathUtils.lerp(r0, mid, t / 0.4) : THREE.MathUtils.lerp(mid, r1, (t - 0.4) / 0.6)) : THREE.MathUtils.lerp(r0, r1, t), p = c.getPoint(t); for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; const v = p.clone().addScaledVector(fr.normals[i], Math.cos(a) * r).addScaledVector(fr.binormals[i], Math.sin(a) * r * flat); pos.push(v.x, v.y, v.z); } }
    for (let i = 0; i < seg; i++) for (let k = 0; k < n; k++) { const a = i * n + k, b = i * n + ((k + 1) % n), d = a + n, e = b + n; idx.push(a, d, b, b, d, e); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3)); g.setIndex(idx); this.put(g, mat, tone);
  }
  mesh(g, mat, tone = 0) { this.put(g, mat, tone); }
  bolt(P, x, r, mat, t = 0.5) { const [u, v] = this.px(P); for (const s of [-1, 1]) { const g = new THREE.CylinderGeometry(r * 0.8, r, t, 8); g.rotateZ((-s * Math.PI) / 2); g.translate(s * (x + t / 2), v, -u); this.put(g, mat); } }
  build(mu, mv) {
    const group = new THREE.Group();
    for (const [mat, l] of this.by) { const m = new THREE.Mesh(mergeGeometries(l), mat); m.scale.setScalar(0.01); group.add(m); }
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, mv / 100, -mu / 100); group.add(muzzle);
    return { group, muzzle };
  }
}
const M = (color, roughness, metalness, edge = 1, x = {}) => { const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, vertexColors: true, flatShading: true, ...x }); m.userData.edge = edge; return m; };
const G = (color, o = {}) => { const m = new THREE.MeshBasicMaterial({ color, vertexColors: true, toneMapped: false, ...o }); m.userData.flat = 1; m.userData.glow = 1; return m; };

// ---- Bảng màu
const COLORS = { red: 0xa81d20, cream: 0xd8cdb8, gold: 0xd9a544, black: 0x47484e, mask: 0xc63c2b, tan: 0x9c8570, glow: 0x25f0ae };
// Toạ độ vẽ (điểm ảnh của ảnh thiết kế) -> cm: u dọc nòng, v lên trên
const px = ([x, y]) => [(935 - x) / 12.9, 3.2 + (355 - 0.077 * (x - 115) - y) / 12.9];

export function buildOniPhantom() {
  const c = COLORS;
  const k = new Kit(px, 23);
  const red = M(c.red, 0.5, 0.12, 1.35), cream = M(c.cream, 0.6, 0.03, 1.12), gold = M(c.gold, 0.36, 0.4, 1.2), black = M(c.black, 0.55, 0.3, 1.55), mask = M(c.mask, 0.5, 0.06, 1), dark = M(0x0b0b0d, 0.8, 0.1), wrap = M(c.black, 0.9, 0, 1.4), tan = M(c.tan, 0.8, 0), ivory = M(0xd9b878, 0.45, 0.25);
  const glow = G(c.glow), U = (x) => px([x, 0])[0];

  // ---- nòng giảm thanh bát giác
  const v = 3.2;
  k.tubeU(U(368), U(146), v, 2.55, black, { seg: 3, jit: 5, tone: 0.35 });
  k.tubeU(U(148), U(140), v, 2.72, gold); k.tubeU(U(141), U(137), v, 2.6, dark); k.tubeU(U(138), U(112), v, 2.9, gold, { r2: 2.85 }); k.tubeU(U(112), U(104), v, 2.85, gold, { r2: 2.3 });
  k.tubeU(U(105), U(103.4), v, 1.75, dark); { const g = new THREE.TorusGeometry(1.75, 0.22, 5, 8); g.rotateZ(Math.PI / 8); g.translate(0, v, -U(103.5)); k.mesh(g, red); }
  // vương miện vàng
  k.tubeU(U(430), U(386), v, 2.85, gold, { n: 12 }); k.tubeU(U(432), U(420), v, 3.08, gold, { n: 12 }); k.tubeU(U(393), U(388), v, 3.08, gold, { n: 12 }); k.tubeU(U(382), U(377), v, 2.98, gold, { n: 12 });
  { const n = 24, a = [], r = 2.78, R = 2.95, P = (i, u, q) => { const t = (i / n) * Math.PI * 2; return [Math.cos(t) * q, v + Math.sin(t) * q, -u]; };
    for (let i = 0; i < n; i++) { const f = (j) => (j % 2 ? U(374) : U(358)); const A = P(i, U(388), R), B = P(i + 1, U(388), R), C = P(i, f(i), r), D = P(i + 1, f(i + 1), r); a.push(...A, ...B, ...C, ...B, ...D, ...C, ...A, ...C, ...B, ...B, ...C, ...D); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(a.length), 3)); k.mesh(g, gold, 0.2); }
  for (let i = 0; i < 12; i++) { const g = new THREE.BoxGeometry(0.95, 0.22, 1.25); const t = ((i + 0.5) / 12) * Math.PI * 2; g.translate(0, 2.82, 0); g.rotateZ(t); g.translate(0, v, -U(406)); k.mesh(g, M_dark(gold)); }
  k.tubeU(U(470), U(430), v, 1.55, black); { const [u0, v0] = px([440, 272]); k.tubeU(U(462), u0 + 1.1, v0, 1.3, gold); k.tubeU(u0 + 1.05, u0 + 1.16, v0, 0.85, dark); }

  // ---- thân đỏ
  k.bev([[438, 278], [446, 254], [470, 249], [1000, 224], [1020, 238], [1022, 305], [985, 322], [962, 350], [850, 364], [838, 372], [838, 412], [712, 396], [715, 352], [560, 346], [505, 350], [482, 385], [456, 388], [438, 362]], 5.4, red, { b: 0.55, d: 0.75, facet: 0.55, cell: 4.2, tone: 0.24 });
  // nắp trên màu kem
  k.bev([[453, 254], [470, 248], [980, 205], [1008, 222], [1001, 239], [842, 250], [780, 262], [600, 279], [461, 292]], 6.0, cream, { b: 0.45, d: 1.2, facet: 0.22, cell: 5, tone: 0.12 });
  k.both([[480, 261], [527, 258], [539, 272], [490, 279]], 2.98, 0.3, M_dark(cream)); k.both([[486, 264], [523, 261], [530, 270], [494, 275]], 3.08, 0.2, dark);
  k.both([[586, 250], [709, 235], [711, 256], [598, 269]], 2.98, 0.3, M_dark(cream)); k.both([[590, 253], [704, 239], [706, 253], [600, 265]], 3.08, 0.2, dark); k.both([[684, 239], [706, 236], [707, 245], [685, 248]], 3.12, 0.3, gold);
  k.both([[551, 260], [570, 256], [595, 255], [597, 268], [586, 273], [552, 271]], 3.7, 1.7, gold, { b: 0.3, d: 0.35 });
  k.line([[727, 263], [742, 248], [798, 242], [806, 230]], 0.14, 3.18, 0.12, M_dark(cream));

  // ---- ray trên + thước ngắm
  k.bev([[455, 250], [470, 236], [960, 199], [962, 214], [470, 252]], 2.6, black, { b: 0.15, d: 0.2 });
  for (let x = 508; x < 915; x += 19) { const y = 231 - (x - 508) * 0.077; k.bev([[x, y + 5], [x + 13, y + 4], [x + 12, y - 5], [x + 2, y - 4]], 3.3, black, { b: 0.12, d: 0.2, tone: 0.3 }); }
  k.bev([[444, 252], [458, 233], [508, 228], [510, 246], [470, 252]], 3.8, black, { b: 0.3, d: 0.5 });
  k.both([[455, 233], [465, 216], [496, 214], [503, 229]], 1.0, 0.7, gold, { b: 0.18, d: 0.2 }); k.bolt([484, 239], 1.9, 0.5, gold);
  k.both([[902, 213], [908, 197], [940, 181], [952, 188], [958, 210]], 1.3, 0.8, black, { b: 0.2, d: 0.2 }); k.bev([[902, 213], [906, 203], [956, 201], [958, 210]], 3.4, black, { b: 0.15, d: 0.3 }); k.bolt([937, 191], 1.7, 0.42, gold);
  // kính điểm đỏ: khung rỗng nhìn xuyên được
  k.bev([[720, 208], [722, 198], [868, 187], [852, 200], [838, 202], [838, 217], [766, 224], [760, 214]], 4.6, black, { b: 0.25, d: 0.4 });
  k.both([[719, 200], [718, 168], [727, 146], [745, 140], [772, 144], [787, 186], [792, 195]], 1.95, 0.6, black, { b: 0.22, d: 0.24, tone: 0.3 });
  k.bev([[726, 148], [745, 140], [772, 144], [774, 150], [745, 146], [728, 153]], 3.9, black, { b: 0.1, d: 0.3 });
  { const [u, y] = px([738, 171]); const g = new THREE.BoxGeometry(3.4, 3.1, 0.12); g.translate(0, y, -u); k.mesh(g, G(c.glow, { transparent: true, opacity: 0.08, depthWrite: false })); const h = new THREE.IcosahedronGeometry(0.13, 1); h.translate(0, y, -u + 0.1); k.mesh(h, G(0xff3b30)); }
  k.both([[796, 193], [815, 172], [850, 167], [866, 176], [866, 189], [850, 195]], 1.75, 0.95, black, { b: 0.22, d: 0.3, tone: 0.3 });
  k.bolt([824, 191], 2.2, 0.48, gold); k.bolt([773, 214], 2.25, 0.5, black); k.bolt([828, 210], 2.25, 0.5, black);

  // ---- ray hông
  k.bev([[500, 312], [512, 306], [655, 294], [661, 299], [661, 320], [642, 326], [512, 342], [500, 334]], 6.6, black, { b: 0.3, d: 0.4 });
  k.bev([[499, 312], [512, 305], [537, 303], [537, 340], [512, 343], [499, 335]], 7.2, black, { b: 0.35, d: 0.45 }); k.bev([[628, 297], [655, 293], [662, 299], [662, 320], [644, 326], [630, 327]], 7.2, black, { b: 0.35, d: 0.45 });
  for (let i = 0; i < 5; i++) { const x = 546 + i * 17, y = 303 - i * 1.4; k.bev([[x, y], [x + 9, y - 1], [x + 9, y + 34], [x, y + 35]], 7.2, black, { b: 0.15, d: 0.3 }); }
  k.bolt([519, 325], 3.55, 0.6, gold, 0.3); k.bolt([646, 311], 3.55, 0.6, gold, 0.3);
  k.bev([[490, 354], [672, 340], [668, 353], [498, 368]], 2.8, black, { b: 0.2, d: 0.3 }); for (let x = 515; x < 660; x += 20) k.bev([[x, 363 - (x - 515) * 0.07], [x + 12, 362 - (x - 515) * 0.07], [x + 11, 369 - (x - 515) * 0.07], [x + 1, 370 - (x - 515) * 0.07]], 3.2, black, { b: 0.1, d: 0.2 });

  // ---- tấm hông kem viền vàng
  const pan = [[698, 278], [816, 266], [842, 232], [908, 225], [908, 306], [835, 313], [725, 326]];
  k.bev(pan, 6.25, gold, { b: 0.18, d: 0.22 }); k.bev([[709, 283], [820, 272], [846, 239], [908, 233], [908, 299], [832, 306], [729, 318]], 6.45, cream, { b: 0.12, d: 0.12, facet: 0.1, cell: 4 });
  k.both([[840, 252], [850, 239], [880, 236], [880, 250], [836, 256]], 3.24, 0.12, red);
  k.both([[748, 275], [757, 273], [791, 303], [768, 294]], 3.32, 0.3, gold, { b: 0.12, d: 0.12 }); k.both([[731, 293], [747, 301], [772, 291], [766, 299], [747, 309]], 3.32, 0.3, gold, { b: 0.12, d: 0.12 });
  k.line([[925, 298], [986, 290], [1003, 270]], 0.42, 2.85, 0.4, gold, { b: 0.12, d: 0.14 }); k.line([[958, 296], [973, 310], [1016, 303]], 0.42, 2.85, 0.4, gold, { b: 0.12, d: 0.14 }); k.line([[925, 222], [936, 224], [958, 252]], 0.42, 3.05, 0.4, gold, { b: 0.12, d: 0.14 });
  k.bolt([1000, 266], 2.75, 0.55, gold); k.bolt([937, 328], 2.75, 0.8, gold); k.line([[937, 328], [962, 332]], 0.55, 3.1, 0.4, gold, { b: 0.15, d: 0.14 });
  // ---- chi tiết hốc đạn, chốt, viền vàng
  k.both([[748, 328], [796, 323], [799, 407], [760, 393]], 2.95, 0.3, red, { b: 0.35, d: 0.16 });
  k.both([[798, 347], [806, 342], [853, 340], [856, 355], [806, 363], [798, 358]], 3.0, 0.4, red, { b: 0.2, d: 0.14 }); k.both([[802, 350], [852, 343], [854, 352], [804, 359]], 3.2, 0.3, black, { b: 0.12, d: 0.1 });
  k.both([[838, 296], [853, 293], [853, 335], [843, 337], [838, 322]], 3.4, 0.5, black, { b: 0.15, d: 0.15 }); k.bolt([732, 340], 2.75, 0.55, gold);
  k.bev([[704, 389], [730, 397], [800, 405], [840, 411], [841, 425], [795, 419], [728, 412], [704, 402]], 6.4, gold, { b: 0.28, d: 0.4 });
  k.bev([[1008, 226], [1020, 226], [1031, 250], [1025, 306], [1008, 330], [1012, 252]], 6.1, gold, { b: 0.3, d: 0.6 }); k.bev([[1022, 230], [1034, 247], [1033, 274], [1022, 290]], 5.4, gold, { b: 0.15, d: 0.6 }); for (const y of [254, 261, 268]) k.line([[1024, y], [1033, y - 1]], 0.3, 2.72, 0.15, dark);

  // ---- băng đạn
  k.bev([[720, 408], [818, 418], [813, 465], [796, 525], [783, 564], [700, 537], [690, 530], [720, 465]], 4.2, black, { b: 0.35, d: 0.5, facet: 0.25, cell: 3.6, tone: 0.3 });
  k.bev([[712, 406], [728, 408], [725, 466], [698, 536], [682, 530], [711, 467]], 4.4, red, { b: 0.3, d: 0.5 });
  k.line([[735, 418], [733, 468], [712, 532]], 0.35, 2.12, 0.2, dark); k.line([[747, 419], [745, 472], [726, 530]], 0.35, 2.12, 0.2, dark);
  k.line([[810, 419], [806, 454], [765, 484], [752, 532]], 0.62, 2.22, 0.35, gold, { b: 0.18, d: 0.14 }); k.both([[803, 420], [818, 421], [815, 450], [802, 458]], 2.2, 0.35, gold, { b: 0.12, d: 0.12 });
  k.bev([[684, 521], [702, 527], [725, 539], [750, 525], [764, 556], [784, 565], [780, 576], [676, 541]], 4.8, gold, { b: 0.3, d: 0.4 }); k.bev([[673, 537], [760, 566], [782, 574], [777, 587], [762, 583], [675, 549]], 5.0, black, { b: 0.25, d: 0.4 }); k.bev([[762, 565], [784, 572], [778, 588], [760, 582]], 5.2, gold, { b: 0.2, d: 0.3 });
  k.bev([[822, 420], [836, 421], [842, 443], [834, 441]], 1.8, gold, { b: 0.15, d: 0.3 });

  // ---- cò, tay cầm quấn dây
  k.bev([[834, 364], [837, 406], [845, 421], [886, 422], [917, 398], [922, 358], [906, 358], [904, 388], [882, 409], [852, 410], [847, 396], [847, 364]], 2.4, red, { b: 0.25, d: 0.5 });
  k.bev([[870, 362], [889, 362], [886, 386], [877, 404], [869, 403], [876, 384]], 1.1, gold, { b: 0.2, d: 0.3 });
  k.bev([[914, 398], [921, 356], [966, 346], [970, 376], [925, 408]], 4.4, red, { b: 0.5, d: 0.8, facet: 0.4, cell: 2.4, tone: 0.3 });
  k.bev([[908, 412], [970, 373], [988, 410], [1010, 465], [1008, 478], [975, 501], [935, 501], [922, 460]], 4.0, wrap, { b: 0.7, d: 0.9 });
  for (let i = 0; i < 11; i++) { const x = 910 + i * 2.7, y = 410 + i * 8.8, e = 971 + i * 3.6; k.bev(k.stroke([[x, y], [x + 26, y + 1], [e, y - 20 + i * 0.6]], 0.98), 4.5 + (i % 2) * 0.14, wrap, { raw: true, b: 0.3, d: 0.26, tone: 0.3 }); }
  for (let i = 0; i < 5; i++) { const x = 955 + i * 8, y = 405 + i * 18.5; k.both([[x - 13, y + 8], [x + 1, y - 9], [x + 12, y - 9], [x - 1, y + 7]], 2.36, 0.16, tan, { b: 0.05, d: 0.05 }); k.line([[x - 17, y + 13], [x + 16, y + 6]], 0.3, 2.42, 0.2, wrap); }
  k.bev([[932, 497], [975, 498], [1003, 484], [1008, 466], [1014, 478], [1005, 491], [972, 508], [950, 514], [933, 509]], 5.0, red, { b: 0.3, d: 0.7 }); k.line([[975, 502], [1002, 486]], 0.32, 2.5, 0.3, gold);

  // ---- báng
  k.bev([[1026, 234], [1095, 224], [1095, 300], [1040, 306], [1024, 292]], 4.4, black, { b: 0.6, d: 1.0, tone: 0.3 });
  k.bev([[1068, 262], [1180, 220], [1190, 212], [1212, 212], [1214, 285], [1124, 298], [1120, 315], [1082, 321], [1074, 300]], 5.2, red, { b: 0.5, d: 0.7, facet: 0.4, cell: 3.8, tone: 0.24 });
  k.bev([[1020, 225], [1030, 220], [1155, 210], [1177, 215], [1182, 232], [1165, 261], [1070, 273], [1057, 250], [1044, 231]], 5.7, gold, { b: 0.2, d: 0.3 }); k.bev([[1036, 217], [1154, 207], [1170, 211], [1175, 232], [1161, 254], [1074, 265], [1064, 247], [1050, 229]], 6.0, cream, { b: 0.35, d: 0.9, facet: 0.3, cell: 3.6, tone: 0.14 });
  for (const [x, y] of [[1088, 256], [1142, 251]]) { k.both([[x, y], [x + 9, y - 2], [x + 11, y + 21], [x + 2, y + 25]], 3.0, 0.7, gold, { b: 0.18, d: 0.2 }); k.both([[x + 4, y + 11], [x + 8, y + 10], [x + 8, y + 18], [x + 4, y + 19]], 3.36, 0.1, dark); }
  k.bolt([1194, 259], 2.6, 0.82, gold, 0.4); k.bolt([1194, 259], 2.9, 0.45, dark, 0.15);
  k.bev([[1108, 312], [1121, 314], [1131, 296], [1202, 286], [1198, 372], [1196, 386], [1148, 394]], 3.8, cream, { b: 0.45, d: 0.7, tone: 0.2, holes: [[[1138, 313], [1144, 302], [1184, 297], [1190, 308], [1187, 352], [1180, 364], [1160, 366]]] });
  k.bev([[1100, 318], [1118, 314], [1153, 379], [1145, 395], [1127, 386], [1114, 365]], 4.0, red, { b: 0.35, d: 0.6 }); k.line([[1132, 356], [1128, 368], [1143, 389]], 0.35, 2.05, 0.3, gold);
  k.bev([[1200, 211], [1219, 209], [1233, 232], [1229, 275], [1223, 300], [1220, 370], [1209, 388], [1193, 391], [1206, 370], [1211, 295], [1217, 270], [1218, 232]], 5.2, black, { b: 0.4, d: 0.9, tone: 0.3 });
  k.bev(k.stroke([[1187, 211], [1206, 213], [1214, 232], [1211, 278], [1205, 300], [1201, 370], [1191, 390]], 0.6), 5.6, gold, { raw: true, b: 0.18, d: 0.5 });

  buildMask(k, { mask, gold, ivory, dark, black, glow, c });
  return k.build(64.6, 3.2);
}
function M_dark(m) { if (!m.userData.dk) { const n = m.clone(); n.color.multiplyScalar(0.45); n.userData = { edge: 1.2 }; m.userData.dk = n; } return m.userData.dk; }

// mặt quỷ: nửa mặt [ngang, cao, nhô] rồi lấy đối xứng
function buildMask(k, { mask, gold, ivory, dark, black, glow, c }) {
  const [uc, vc] = k.px([903, 290]), S = 1.14, X = 3.05, HS = 0.8;
  const half = [[0, 5.3, 0.9], [1.4, 5.1, 0.8], [2.6, 4.1, 0.4], [3.3, 2.8, 0.2], [0, 4, 1.9], [1.3, 3.7, 1.7], [0, 2.7, 2.1], [0.6, 2.2, 2.3], [1.9, 2.7, 2.0], [3, 3, 1.1], [3.5, 1.5, 0.3], [0.65, 1.3, 1.4], [1.6, 1.15, 1.15], [2.6, 1.7, 1.1], [1.7, 0.6, 1.6], [0, 1.4, 2.5], [3.4, 0, 0.4], [2.6, 0.35, 2.0], [1.5, -0.25, 2.1], [0.45, 0.2, 2.7], [0, -0.55, 3.7], [0.85, -0.65, 2.7], [0, -1.15, 2.7], [0, -1.55, 2.3], [1.2, -1.35, 2.4], [2.5, -1.35, 1.9], [3.1, -1.7, 0.5], [0, -2.3, 0.7], [1.2, -2.2, 0.7], [2.1, -2.2, 0.8], [0, -3.3, 2.0], [1.1, -3.25, 1.9], [2.1, -2.9, 1.5], [2.7, -3, 0.5], [1.9, -4.2, 0.8], [0.9, -5, 1.2], [0, -5.2, 1.4], [0, -4.1, 1.9], [1, -4, 1.7]];
  const pts = [], H = [], mouth = new Set();
  for (const s of [1, -1]) for (const [a, b, h] of half) { if (s < 0 && a === 0) continue; if (h < 0.85 && b < -2 && b > -2.5) mouth.add(pts.length); pts.push([uc + s * a * S + 1e-5 * b, vc + b * S]); H.push(h * HS * S); }
  const T = delaunay(pts);
  k.tris(T.filter((t) => !t.some((i) => mouth.has(i))), pts, H, X, mask, 0.3); k.tris(T.filter((t) => t.some((i) => mouth.has(i))), pts, H, X, dark, 0.2);
  const L = (a, b) => [uc + a * S, vc + b * S];
  // mũ đen phía sau
  k.both([[-3.6, 0.5], [-3.9, 3.2], [-2.6, 5.2], [-1, 6.2], [1, 6.2], [2.6, 5.2], [3.9, 3.2], [3.6, 0.5], [3, -2.4], [1.6, -4.8], [-1.6, -4.8], [-3, -2.4]].map((p) => L(...p)), X, 0.7, black, { raw: true, b: 0.35, d: 0.3 });
  for (const sd of [-1, 1]) {
    const P = (a, b, h) => [...L(a, b), sd * (X + h * HS * S)];
    for (const s of [-1, 1]) {
      const Q = (a, b, h) => P(s * a, b, h), tp = (pp, r0, r1, m, o) => k.taper(pp.map((p) => Q(...p)), r0, r1, m, o);
      tp([[2.0, 3.7, 1.4], [2.9, 4.7, 2.1], [3.3, 6.2, 2.1], [2.9, 8.1, 1.4]], 0.95, 0.03, ivory, { n: 6, seg: 7, tone: 0.3 });               // sừng
      tp([[1.4, 3.3, 1.9], [2.0, 3.0, 2.2], [2.7, 3.4, 1.8]], 0.28, 0.22, gold, { n: 5, seg: 5 });
      tp([[3.2, 0.4, 0.4], [4.1, 1.4, 0.2], [4.9, 2.8, -0.3]], 0.75, 0.03, mask, { n: 4, seg: 4, flat: 0.5 });                                   // tai
      tp([[0.35, 1.85, 2.75], [1.2, 1.95, 2.55], [2.3, 2.45, 2.1], [3.2, 3.0, 1.2]], 0.42, 0.08, gold, { n: 5, seg: 7, mid: 0.5 });              // lông mày
      tp([[0.3, 2.3, 2.6], [0.75, 3.1, 2.4], [0.45, 3.8, 2.3], [0.95, 4.4, 1.9]], 0.2, 0.1, gold, { n: 5, seg: 8 });                              // hoa văn trán
      tp([[0.6, 1.15, 1.9], [1.5, 1.05, 1.95], [2.55, 1.6, 1.6]], 0.12, 0.05, glow, { n: 6, seg: 7, mid: 0.4, flat: 0.8 });                        // mắt
      tp([[0, -1.6, 2.65], [1.2, -1.45, 2.7], [2.3, -1.65, 2.1], [2.7, -2.4, 1.4], [2.1, -3.1, 1.75], [1.1, -3.4, 2.15], [0, -3.45, 2.25]], 0.22, 0.22, gold, { n: 5, seg: 14 }); // môi vàng
      tp([[1.75, -3.0, 1.9], [2.5, -2.4, 2.7], [2.75, -1.5, 2.8], [2.45, -0.5, 2.5]], 0.42, 0.03, ivory, { n: 5, seg: 6 });                       // nanh dưới
      for (const [a, l] of [[0.35, 0.55], [0.95, 0.6], [1.55, 0.95]]) tp([[a, -1.6, 2.4], [a, -1.6 - l, 2.3]], 0.27, 0.06, ivory, { n: 4, seg: 1 });
      for (const [a, l] of [[0.3, 0.45], [0.85, 0.55], [1.35, 0.5]]) tp([[a, -3.3, 2.0], [a, -3.3 + l, 2.05]], 0.25, 0.07, ivory, { n: 4, seg: 1 });
      tp([[0, 1.6, 2.4], [0, 0.6, 3.1], [0, -0.45, 3.75]], 0.4, 0.82, mask, { n: 5, seg: 4, tone: 0.35 });
      tp([[0.5, -0.75, 2.9], [0.95, -0.55, 2.7], [1.05, -0.2, 2.5]], 0.32, 0.1, mask, { n: 5, seg: 3 });
      tp([[0.35, -4.35, 2.0], [1.2, -4.4, 1.7], [2.1, -3.7, 1.1]], 0.16, 0.05, mask, { n: 5, seg: 4 });
    }
    // khói phát sáng bay về phía sau từ mắt, và quanh nòng
    const smoke = k.smoke || (k.smoke = G(c.glow, { transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    const wisp = k.wisp || (k.wisp = G(c.glow, { transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false }));
    const R = (x, y, h) => { const [u, v] = k.px([x, y]); return [u, v, sd * h]; };
    k.taper([R(930, 284, 4.8), R(950, 270, 5), R(968, 262, 4.6), R(978, 240, 4), R(996, 216, 3.2), R(990, 188, 2.6), R(983, 172, 2), R(989, 142, 1.5)], 0.15, 0.02, smoke, { n: 6, seg: 40, mid: 1.0, flat: 0.35 });
    k.taper([R(932, 288, 4.8), R(955, 280, 5), R(975, 258, 4.4), R(985, 232, 3.6), R(1000, 208, 2.8), R(990, 180, 2)], 0.08, 0.02, wisp, { n: 5, seg: 34, mid: 0.34, flat: 0.4 });
    k.taper([R(870, 286, 4.4), R(850, 292, 4.6), R(836, 280, 4.4), R(818, 270, 4.2), R(812, 250, 4)], 0.15, 0.02, smoke, { n: 6, seg: 24, mid: 0.85, flat: 0.35 });
    k.taper([R(412, 300, 1.8), R(400, 280, 2.2), R(385, 262, 1.6), R(398, 240, 1.2), R(393, 220, 0.8)], 0.2, 0.02, smoke, { n: 6, seg: 24, mid: 0.7, flat: 0.35 });
    for (const [x, y, r] of [[811, 249, 0.16], [825, 297, 0.16], [986, 247, 0.2], [984, 261, 0.16], [380, 213, 0.18], [402, 236, 0.12], [358, 282, 0.14], [411, 374, 0.18], [1013, 188, 0.14], [798, 288, 0.1]]) { const g = new THREE.IcosahedronGeometry(r, 1), q = R(x, y, 3.6); g.translate(q[2], q[1], -q[0]); k.mesh(g, glow); }
  }
}
