import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createHeroMesh, updateHeroMesh } from './animator.js';

// Nhân vật của chế độ VALORANT: dáng người thật, thon cao, đầu nhỏ, cùng cỡ với bot trong The Range.
// Mặt, tóc, kính và áo lấy từ mô hình tướng ARAM rồi nắn lại tỉ lệ; tay chân dựng mới có khớp.
// ARAM vẫn dùng mô hình gốc trong animator.js, không bị ảnh hưởng.
// Hệ trục thân: x = trước mặt, y = lên, z = bên phải; U đơn vị = 1 mét.

export const U = 32;
export const HERO_H = 1.8;

// Hộp trúng đạn: đúng các khối của bot (class Dummy trong tactical.js), giống nhau cho mọi nhân vật.
// CROUCH_DROP: thân và đầu hạ xuống bao nhiêu mét khi ngồi (chân co ngắn lại đúng bấy nhiêu).
export const CROUCH_DROP = 0.45;
export const HEAD_Y = 1.6;
export const ANKLE = 0.075; // cổ chân cao bao nhiêu mét
export const HITBOX = [
  { zone: 'leg', at: [-0.13, 0.41, 0], size: [0.2, 0.82, 0.22] },
  { zone: 'leg', at: [0.13, 0.41, 0], size: [0.2, 0.82, 0.22] },
  { zone: 'body', at: [0, 1.13, 0], size: [0.56, 0.62, 0.3] },
  { zone: 'body', at: [-0.36, 1.12, 0], size: [0.14, 0.58, 0.16] },
  { zone: 'body', at: [0.36, 1.12, 0], size: [0.14, 0.58, 0.16] },
  { zone: 'head', at: [0, HEAD_Y, 0], radius: 0.15 },
];

// Trang phục tay chân. sleeve: long | short | puff | none; legs: pants | shorts | bare
const LOOKS = {
  kien: { sleeve: 'short', top: 0xf8fafc, cuff: 0x111827, legs: 'pants', pants: 0x1e293b, shoe: 0xf1f5f9 },
  bach: { sleeve: 'short', top: 0xf8fafc, cuff: 0x7e22ce, legs: 'pants', pants: 0x1e293b, shoe: 0xf1f5f9 },
  the_anh: { sleeve: 'none', legs: 'shorts', pants: 0x0f172a, stripe: 0xf8fafc, shoe: 0xf1f5f9, sole: 0xef4444, watch: 0x1e293b, build: 1.12 },
  dung: { sleeve: 'short', top: 0x163529, legs: 'pants', pants: 0x0f241c, shoe: 0x0a0a0c, boot: true },
  minh: { sleeve: 'short', top: 0xf8fafc, cuff: 0xcbd5e1, legs: 'pants', pants: 0x1e293b, shoe: 0xf1f5f9 },
  minh_anh: { sleeve: 'short', top: 0xf8fafc, cuff: 0x172554, legs: 'pants', pants: 0x1e293b, shoe: 0xf1f5f9 },
  dat_trinh: { sleeve: 'short', top: 0xb51620, cuff: 0x172554, legs: 'pants', pants: 0x1e293b, shoe: 0xf1f5f9 },
  dang: { sleeve: 'puff', top: 0xf9a8d4, legs: 'bare', sock: 0xfdf2f8, shoe: 0xdb2777, sole: 0xf472b6 },
  vanh: { sleeve: 'none', legs: 'shorts', pants: 0x1e293b, stripe: 0xf8fafc, shoe: 0xf8fafc, sole: 0xfb923c },
  kai: { sleeve: 'long', top: 0x111827, cuff: 0xf8fafc, legs: 'pants', pants: 0x0f131a, shoe: 0x09090b },
};

// Kích thước khung (mét)
const HIP_Y = 0.86, HIP_Z = 0.098, KNEE = 0.48;
const SHO_Y = 1.36, SHO_Z = 0.285, UPPER = 0.29, FORE = 0.265;
const TORSO = { y0: 0.80, y1: 1.41, w0: 0.178, w1: 0.250, d0: 0.132, d1: 0.14 };
const HEAD = { chin: 1.445, sy: 0.0152, sxz: 0.0143 }; // mét trên mỗi đơn vị của mô hình gốc
const CHIN0 = 34.3;

const lerp = THREE.MathUtils.lerp;
const DARK = 0x1e293b;

// ---------------------------------------------------------------- gom khối
const KEEP = ['position', 'normal', 'uv'];
function plain(geo, matrix) {
  const src = geo.index ? geo : null;
  const g = new THREE.BufferGeometry();
  for (const k of KEEP) if (geo.attributes[k]) g.setAttribute(k, geo.attributes[k].clone());
  const n = g.attributes.position.count;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  g.setIndex(src ? [...src.index.array] : [...Array(n).keys()]);
  if (matrix) {
    g.applyMatrix4(matrix);
    if (matrix.determinant() < 0) {
      const ia = g.index.array;
      for (let i = 0; i < ia.length; i += 3) { const t = ia[i + 1]; ia[i + 1] = ia[i + 2]; ia[i + 2] = t; }
    }
  }
  return g;
}

function tint(g, color, emissive = null) {
  const n = g.attributes.position.count, c = new THREE.Color(color), a = new Float32Array(n * 3);
  if (emissive) c.add(emissive);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

// Pháp tuyến trung bình tại mỗi vị trí: viền không bị hở ở các cạnh gãy
function smoothNormals(g) {
  const p = g.attributes.position, n = g.attributes.normal, sum = new Map(), keys = [];
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 50)},${Math.round(p.getY(i) * 50)},${Math.round(p.getZ(i) * 50)}`;
    keys.push(k);
    let s = sum.get(k);
    if (!s) sum.set(k, s = [0, 0, 0]);
    s[0] += n.getX(i); s[1] += n.getY(i); s[2] += n.getZ(i);
  }
  const a = new Float32Array(p.count * 3);
  keys.forEach((k, i) => { const s = sum.get(k), l = Math.hypot(...s) || 1; a[i * 3] = s[0] / l; a[i * 3 + 1] = s[1] / l; a[i * 3 + 2] = s[2] / l; });
  g.setAttribute('aSmooth', new THREE.BufferAttribute(a, 3));
}

// Gom nhiều khối cùng màu đỉnh vào một lưới (đơn vị mét -> đơn vị mô hình)
class Part {
  constructor(mat) { this.mat = mat; this.list = []; this.m = new THREE.Matrix4(); }
  add(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    this.m.makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
    this.list.push(tint(plain(geo, this.m), color));
    return this;
  }
  mesh() {
    const g = mergeGeometries(this.list, false);
    g.scale(U, U, U);
    return new THREE.Mesh(g, this.mat);
  }
}

const tube = (r0, r1, len, seg = 12) => new THREE.CylinderGeometry(r0, r1, len, seg, 1);
const ball = (r) => new THREE.SphereGeometry(r, 12, 9);
function shoeGeo(w, h, d) { // mũi giày thuôn: ép mặt trước thấp xuống
  const g = new THREE.BoxGeometry(d, h, w, 3, 2, 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = Math.max(0, p.getX(i) / d); // 0..0.5
    if (p.getY(i) > -h * 0.2) p.setY(i, p.getY(i) - t * h * 0.9);
    p.setZ(i, p.getZ(i) * (1 - Math.max(0, t - 0.2) * 0.9));
  }
  g.computeVertexNormals();
  return g;
}

function buildLeg(side, look, skin, mat) {
  const b = look.build || 1, l1 = HIP_Y * KNEE, l2 = HIP_Y - l1, bare = look.legs !== 'pants';
  const c = bare ? skin : look.pants, thigh = new Part(mat), shin = new Part(mat), foot = new Part(mat);
  const top = look.legs === 'bare' ? 0.064 : 0.078 * b; // mặc váy: đùi gọn để không lòi ra ngoài
  thigh.add(ball(top * 0.97), look.pants ?? c, 0, -0.01, 0);
  thigh.add(tube(top, 0.059 * b, l1), c, 0, -l1 / 2, 0);
  if (look.legs === 'shorts') {
    thigh.add(tube(0.092 * b, 0.098 * b, 0.27), look.pants, 0, -0.125, 0);
    if (look.stripe) thigh.add(new THREE.BoxGeometry(0.03, 0.26, 0.012), look.stripe, 0, -0.125, side * 0.095 * b);
  }
  shin.add(ball(0.060 * b), c, 0, 0, 0);
  shin.add(tube(0.060 * b, bare ? 0.040 : 0.050, l2 - 0.07), c, 0, -(l2 - 0.07) / 2, 0);
  if (bare) shin.add(ball(0.052 * b), c, -0.014, -0.11, 0); // bắp chân
  if (look.sock || look.legs === 'shorts') shin.add(tube(0.046, 0.044, 0.07), look.sock || 0xf8fafc, 0, -l2 + 0.115, 0);
  if (look.boot) shin.add(tube(0.058, 0.054, 0.17), look.shoe, 0, -l2 + 0.13, 0);
  foot.add(ball(0.046), look.boot || !bare ? look.shoe : look.sock || 0xf8fafc, 0, 0, 0);
  foot.add(shoeGeo(0.096, 0.085, 0.25), look.shoe, 0.045, -ANKLE + 0.0555, 0);
  foot.add(new THREE.BoxGeometry(0.245, 0.018, 0.098), look.sole || 0x0b0f17, 0.045, -ANKLE + 0.009, 0);
  return { thigh: thigh.mesh(), shin: shin.mesh(), foot: foot.mesh() };
}

function buildArm(look, skin, mat, left) {
  const b = look.build || 1, s = look.sleeve, up = new Part(mat), fo = new Part(mat), top = look.top;
  const long = s === 'long';
  up.add(ball(0.066 * b), s === 'none' ? skin : top, 0, 0, 0);
  up.add(tube(0.058 * b, 0.045 * b, UPPER), long ? top : skin, 0, -UPPER / 2, 0);
  if (s === 'none' && b > 1) up.add(ball(0.060 * b), skin, 0.012, -0.12, 0); // bắp tay
  if (s === 'short') {
    up.add(tube(0.069, 0.066, 0.18), top, 0, -0.075, 0);
    if (look.cuff) up.add(tube(0.0675, 0.0675, 0.022), look.cuff, 0, -0.158, 0);
  }
  if (s === 'puff') up.add(ball(0.095), top, 0, -0.02, 0);
  fo.add(ball(0.046 * b), long ? top : skin, 0, 0, 0);
  fo.add(tube(0.045 * b, 0.032 * b, FORE), long ? top : skin, 0, -FORE / 2, 0);
  if (long) fo.add(tube(0.037, 0.037, 0.02), look.cuff, 0, -FORE + 0.012, 0);
  if (look.watch && left) fo.add(tube(0.040, 0.040, 0.03), look.watch, 0, -FORE + 0.03, 0);
  fo.add(new THREE.BoxGeometry(0.052, 0.085, 0.060, 1, 1, 1), skin, 0.004, -FORE - 0.035, 0); // bàn tay nắm
  fo.add(new THREE.BoxGeometry(0.030, 0.045, 0.026), skin, 0.034, -FORE - 0.022, left ? 0.018 : -0.018);
  return { upper: up.mesh(), fore: fo.mesh() };
}

// ---------------------------------------------------------------- nắn đầu và thân của mô hình gốc
function warpHead(p, n) {
  p.set(p.x * HEAD.sxz * U, (HEAD.chin + (p.y - CHIN0) * HEAD.sy) * U, p.z * HEAD.sxz * U);
  n.y *= HEAD.sxz / HEAD.sy;
}
function torsoWarper(box) {
  const { min, max } = box, H = max.y - min.y, rz = Math.max(max.z, -min.z), rx = Math.max(max.x, -min.x);
  return (p, n) => {
    const t = (p.y - min.y) / H, k = Math.min(1, Math.max(0, t));
    const round = 1 - 0.22 * Math.max(0, (k - 0.82) / 0.18) ** 2, flare = 1 + Math.max(0, -t) * 1.6; // vai bo tròn, gấu váy xoè
    const w = lerp(TORSO.w0, TORSO.w1, k) / rz * U * round, d = lerp(TORSO.d0, TORSO.d1, k) / rx * U * round * flare;
    // cổ áo, mũ trùm phía trên vai: thu dần theo cổ
    const neck = t > 1 ? 1 / (1 + (t - 1) * 1.6) : 1;
    p.set(p.x * d * neck, (TORSO.y0 + t * (TORSO.y1 - TORSO.y0)) * U, p.z * w * neck);
    n.set(n.x / d, n.y / ((TORSO.y1 - TORSO.y0) * U / H), n.z / w);
  };
}
function warp(g, fn) {
  const pos = g.attributes.position, nor = g.attributes.normal, p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i); n.fromBufferAttribute(nor, i);
    fn(p, n); n.normalize();
    pos.setXYZ(i, p.x, p.y, p.z); nor.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}

// ---------------------------------------------------------------- dựng nhân vật
export function buildHeroAvatar(heroId, cfg, side) {
  const fake = { id: `fps_${heroId}`, heroId, team: side === 'atk' ? 'red' : 'blue', x: 0, y: 0, aimAngle: -Math.PI / 2, anim: 'idle' };
  const mesh = createHeroMesh(fake, cfg, false);
  const ud = mesh.userData, B = ud.bodyGroup;
  const ring = mesh.children.find((c) => c.isMesh && c.geometry?.type === 'RingGeometry');
  if (ring) mesh.remove(ring); // vòng đội dưới chân của ARAM
  const look = LOOKS[heroId] || { sleeve: 'short', top: cfg.visualRig?.bodyColor || 0x64748b, legs: 'pants', pants: DARK, shoe: 0xf1f5f9 };
  const skin = new THREE.Color(cfg.visualRig?.skinColor || '#e6bea0');

  // 1) Phần mặt, tóc, áo: các khối nằm trực tiếp trong thân; bỏ tay chân, vũ khí, thú nuôi
  const skip = new Set();
  for (const [k, v] of Object.entries(ud)) if (v?.isObject3D && v !== B) skip.add(v);
  if (ud.vanhCat) skip.add(ud.vanhCat.group);
  B.scale.setScalar(1);
  B.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(B.matrixWorld).invert(), pieces = [];
  const visit = (o) => {
    for (const c of o.children) {
      if (skip.has(c)) continue;
      if (c.isMesh && !(o === B && !c.visible)) {
        const m = new THREE.Matrix4().multiplyMatrices(inv, c.matrixWorld);
        if (!c.geometry.boundingBox) c.geometry.computeBoundingBox();
        const box = c.geometry.boundingBox.clone().applyMatrix4(m), s = box.getSize(new THREE.Vector3());
        const cy = (box.min.y + box.max.y) / 2, cz = (box.min.z + box.max.z) / 2;
        // khối dính một bên ở tầm tay (tay cũ, cặp mèo): bỏ
        if (!(Math.abs(cz) > 14.5 && cy < 40)) pieces.push({ mesh: c, m, box, cy, vol: s.x * s.y * s.z });
      }
      if (c.visible) visit(c);
    }
  };
  visit(B);
  // khối thân chính = khối to nhất ở tầm ngực
  const main = pieces.filter((q) => q.cy > 22 && q.cy < 34).sort((a, b) => b.vol - a.vol)[0];
  const toTorso = torsoWarper(main.box), headPieces = [], torsoPieces = [];
  for (const q of pieces) (q.cy > 41.2 || (q.cy > 40 && q.box.min.y > 39.5) ? headPieces : torsoPieces).push(q);

  // 2) Một vật liệu màu đỉnh cho cả người, khối có ảnh hoặc trong suốt giữ vật liệu riêng
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.05, side: THREE.DoubleSide });
  const head = new THREE.Group(), pivot = new THREE.Vector3(0, (HEAD.chin - 0.03) * U, 0);
  head.position.copy(pivot);
  const solidOf = (list, fn, parent, off) => {
    const solid = [];
    for (const q of list) {
      const src = q.mesh.material, own = src.map || src.transparent || src.opacity < 1;
      let g = q.mesh.geometry;
      const pr = g.parameters || {};
      if (q === main && g.type === 'CylinderGeometry') g = new THREE.CylinderGeometry(pr.radiusTop, pr.radiusBottom, pr.height, 24, 6, pr.openEnded);
      g = warp(plain(g, q.m), fn);
      if (q === main) g.scale(0.965, 1, 0.965); // chừa chỗ cho cúc, logo, khoá kéo nổi trên áo
      if (off) g.translate(-off.x, -off.y, -off.z);
      if (own) { const m = new THREE.Mesh(g, src); m.userData.detail = true; m.renderOrder = src.transparent ? 1 : 0; parent.add(m); }
      else solid.push(tint(g, src.color, src.emissive && src.emissiveIntensity ? src.emissive.clone().multiplyScalar(src.emissiveIntensity) : null));
    }
    return solid;
  };
  const headSolid = solidOf(headPieces, warpHead, head, pivot);
  const torsoGroup = new THREE.Group(), torsoSolid = solidOf(torsoPieces, toTorso, torsoGroup, null);
  const topColor = look.sleeve === 'none' && look.build ? skin : main.mesh.material.color;
  // cổ, vai tròn và hông nối thân với chân
  const extra = (geo, color, x, y, z, sx = 1, sy = 1, sz = 1) => { const g = plain(geo, new THREE.Matrix4().makeScale(sx, sy, sz).setPosition(x, y, z)); g.scale(U, U, U); torsoSolid.push(tint(g, color)); };
  extra(tube(0.050, 0.060, 0.15, 14), skin, -0.005, 1.435, 0);
  extra(ball(1), topColor, 0, TORSO.y1 - 0.002, 0, TORSO.d1 * 0.755, 0.034, TORSO.w1 * 0.755);
  extra(ball(1), look.pants ?? topColor, 0, TORSO.y0 + 0.015, 0, 0.106, 0.090, 0.160);
  if (look.sleeve !== 'none' || look.build) for (const s of [-1, 1]) extra(ball(1), look.top ?? topColor, -0.005, SHO_Y - 0.004, s * 0.215, 0.080, 0.066, 0.095); // cầu vai nối thân với tay
  else for (const s of [-1, 1]) extra(ball(1), skin, -0.005, SHO_Y - 0.004, s * 0.225, 0.070, 0.062, 0.085);
  const mk = (list, parent) => { const g = mergeGeometries(list, false); const m = new THREE.Mesh(g, mat); parent.add(m); return m; };
  mk(headSolid, head); mk(torsoSolid, torsoGroup);

  // 3) Thay toàn bộ thân cũ, giữ các nút mà heroAnim.js điều khiển (để trống)
  for (const c of [...B.children]) if (!skip.has(c) || c === ud.vanhCat?.group) B.remove(c);
  for (const k of ['weaponArm', 'offArm', 'offFore', 'vanhLeftArm', 'kaiLeftArm', 'offhandArm', 'offhandArmV2', 'cueIdleArm', 'cueSupportArm']) if (ud[k]) { ud[k].clear(); if (ud[k].parent === null) B.add(ud[k]); }
  // offArm phải còn nút con offFore cho hoạt ảnh
  if (ud.offFore && ud.offArm) ud.offArm.add(ud.offFore);
  B.add(torsoGroup, head);
  const legs = [[ud.leftLeg, ud.leftShin, -1], [ud.rightLeg, ud.rightShin, 1]];
  const feet = [];
  for (const [leg, shin, s] of legs) {
    leg.clear(); shin.clear();
    leg.geometry = new THREE.BufferGeometry(); leg.visible = true;
    leg.position.set(0, HIP_Y * U, s * HIP_Z * U); shin.position.set(0, -HIP_Y * KNEE * U, 0);
    const p = buildLeg(s, look, skin, mat);
    p.foot.position.y = -(HIP_Y * (1 - KNEE) - ANKLE) * U;
    leg.add(p.thigh, shin); shin.add(p.shin, p.foot); feet.push(p.foot);
  }
  const arms = [1, -1].map((s) => {
    const { upper, fore } = buildArm(look, skin, mat, s < 0), a = new THREE.Group(), f = new THREE.Group();
    a.position.set(-0.01 * U, SHO_Y * U, s * SHO_Z * U); f.position.set(0, -UPPER * U, 0);
    a.add(upper, f); f.add(fore); B.add(a);
    return { upper: a, fore: f, home: a.position.clone(), l1: UPPER * U, l2: (FORE + 0.035) * U, side: s };
  });
  ud.slim = { head, arms, feet, mat };

  updateHeroMesh(mesh, fake, 0);
  for (const [k, v] of Object.entries(ud)) if (/^held|BoxingGlove/.test(k) && v?.isObject3D) v.visible = false; // đồ nghề của ARAM
  for (const a of arms) { a.upper.rotation.set(-a.side * 0.10, 0, 0.06); a.fore.rotation.z = 0.30; } // tay buông tự nhiên
  const wrapper = new THREE.Group();
  wrapper.add(mesh);
  wrapper.scale.setScalar(1 / U);
  wrapper.userData.fake = fake;
  wrapper.userData.mesh = mesh;
  return wrapper;
}

// ---------------------------------------------------------------- viền đỏ quanh đối thủ
// Người vẽ trước và đánh dấu vào stencil; bản phồng ra vài điểm ảnh vẽ sau, chỉ ở ngoài vùng đã đánh dấu
// nên chỉ thấy đường viền ngoài cùng. Vẫn xét độ sâu nên tường và khói che được, không nhìn xuyên.
const OUTLINE_VERT = `
attribute vec3 aSmooth;
uniform vec2 uRes;
void main() {
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vec3 n = normalize(normalMatrix * aSmooth);
  vec2 d = vec2(projectionMatrix[0][0] * n.x * uRes.x, projectionMatrix[1][1] * n.y * uRes.y);
  float l = length(d);
  float px = clamp(0.013 * projectionMatrix[1][1] / max(p.w, 0.01) * uRes.y * 0.5, uRes.y / 420.0, uRes.y / 160.0);
  if (l > 0.0001) p.xy += d / l * px * 2.0 / uRes * p.w;
  gl_Position = p;
}`;
const OUTLINE_FRAG = 'uniform vec3 uColor; void main() { gl_FragColor = vec4(uColor, 1.0);\n#include <colorspace_fragment>\n}';
let REF = 0;
const RES = new THREE.Vector2();

export class Outline {
  constructor(color = 0xff1f2d) {
    this.ref = (REF = (REF % 250) + 1);
    this.shells = [];
    this.mat = new THREE.ShaderMaterial({
      vertexShader: OUTLINE_VERT, fragmentShader: OUTLINE_FRAG, side: THREE.DoubleSide, depthWrite: false,
      uniforms: { uRes: { value: new THREE.Vector2(1920, 1080) }, uColor: { value: new THREE.Color(color) } },
      stencilWrite: true, stencilRef: this.ref, stencilFunc: THREE.NotEqualStencilFunc,
      stencilFail: THREE.KeepStencilOp, stencilZFail: THREE.KeepStencilOp, stencilZPass: THREE.KeepStencilOp,
    });
  }
  mark(m) { m.stencilWrite = true; m.stencilRef = this.ref; m.stencilFunc = THREE.AlwaysStencilFunc; m.stencilZPass = THREE.ReplaceStencilOp; }
  add(mesh) {
    this.mark(mesh.material);
    const s = new THREE.Mesh(mesh.geometry, this.mat), res = this.mat.uniforms.uRes.value;
    s.renderOrder = 5; s.raycast = () => {}; s.userData.source = mesh;
    s.onBeforeRender = (r) => { r.getDrawingBufferSize(RES); res.copy(RES); };
    mesh.add(s); this.shells.push(s); this._prep(s);
  }
  _prep(s) { const g = s.userData.source.geometry; if (s.geometry !== g) s.geometry = g; if (g.attributes.position && !g.attributes.aSmooth) smoothNormals(g); }
  sync(on) { for (const s of this.shells) { s.visible = on; if (on) this._prep(s); } }
  dispose() { this.mat.dispose(); }
}
