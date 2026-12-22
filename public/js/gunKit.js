import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Bộ dựng hình khối vát cạnh, mặt đa giác gãy (low-poly) cho skin súng.
// u = hướng nòng, v = lên, x = bề dày; đơn vị cm.

export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const area = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const [x, y] = p[i], [z, w] = p[(i + 1) % p.length]; a += x * w - z * y; } return a / 2; };
export const ccw = (p) => (area(p) < 0 ? [...p].reverse() : p);
const nrm = (a, b) => { const x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1; return [-y / l, x / l]; };
export function inset(pts, d) {
  const p = ccw(pts), n = p.length;
  return p.map((b, i) => {
    const n1 = nrm(p[(i + n - 1) % n], b), n2 = nrm(b, p[(i + 1) % n]);
    let mx = n1[0] + n2[0], my = n1[1] + n2[1]; const l = Math.hypot(mx, my) || 1; mx /= l; my /= l;
    const k = Math.min(d / Math.max(0.25, mx * n1[0] + my * n1[1]), d * 2.4);
    return [b[0] + mx * k, b[1] + my * k];
  });
}
export function inside(p, x, y) { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; return r; }
function edgeDist(p, x, y) { let m = 1e9; for (let i = 0; i < p.length; i++) { const [a, b] = p[i], [c, d] = p[(i + 1) % p.length]; const L = (c - a) ** 2 + (d - b) ** 2 || 1; const t = Math.max(0, Math.min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / L)); m = Math.min(m, Math.hypot(x - a - t * (c - a), y - b - t * (d - b))); } return m; }
export function delaunay(pts) {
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

export class Kit {
  constructor(px, seed = 7) { this.px = px; this.r = rng(seed); this.by = new Map(); this.parts = { '': this.by }; }
  // các khối dựng sau lệnh này thuộc phần `name` (vd 'mag'), được tách thành nhóm riêng để hoạt ảnh tháo rời; gọi part() để quay về thân súng
  part(name = '') { this.by = this.parts[name] ||= new Map(); }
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
    for (let i = 0; i < seg; i++) for (let k = 0; k < n; k++) { const a = i * n + k, b = i * n + ((k + 1) % n), d = a + n, e = b + n; idx.push(a, b, d, b, e, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3)); g.setIndex(idx); this.put(g, mat, tone);
  }
  mesh(g, mat, tone = 0) { this.put(g, mat, tone); }
  bolt(P, x, r, mat, t = 0.5) { const [u, v] = this.px(P); for (const s of [-1, 1]) { const g = new THREE.CylinderGeometry(r * 0.8, r, t, 8); g.rotateZ((-s * Math.PI) / 2); g.translate(s * (x + t / 2), v, -u); this.put(g, mat); } }
  build(mu, mv) {
    const group = new THREE.Group();
    group.userData.parts = {};
    for (const [name, by] of Object.entries(this.parts)) {
      const to = name ? (group.userData.parts[name] = new THREE.Group()) : group; if (name) group.add(to);
      for (const [mat, l] of by) { const m = new THREE.Mesh(mergeGeometries(l), mat); m.scale.setScalar(0.01); to.add(m); }
    }
    const muzzle = new THREE.Object3D(); muzzle.position.set(0, mv / 100, -mu / 100); group.add(muzzle);
    return { group, muzzle };
  }
}
export const M = (color, roughness, metalness, edge = 1, x = {}) => { const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, vertexColors: true, flatShading: true, ...x }); m.userData.edge = edge; return m; };
export const G = (color, o = {}) => { const m = new THREE.MeshBasicMaterial({ color, vertexColors: true, toneMapped: false, ...o }); m.userData.flat = 1; m.userData.glow = 1; return m; };
