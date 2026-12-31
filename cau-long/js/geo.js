import * as THREE from '../vendor/three.module.min.js';

const col = new THREE.Color(), mtx = new THREE.Matrix4(), quat = new THREE.Quaternion(), eul = new THREE.Euler();
const v3 = (a, d) => new THREE.Vector3(...(a || [d, d, d]));

/** Gộp nhiều khối nhỏ thành một lưới có màu theo đỉnh, để mỗi cụm chỉ tốn một lệnh vẽ.
 *  parts: [{ g: geometry, c: màu, p: vị trí, r: góc xoay, s: tỉ lệ }] */
export function fuse(parts) {
  const geos = parts.map(({ g, c = 0xffffff, p, r, s }) => {
    const o = g.index ? g.toNonIndexed() : g.clone();
    o.applyMatrix4(mtx.compose(v3(p, 0), quat.setFromEuler(eul.set(...(r || [0, 0, 0]))), v3(s, 1)));
    return { o, c };
  });
  const n = geos.reduce((a, { o }) => a + o.attributes.position.count, 0);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), rgb = new Float32Array(n * 3);
  let k = 0;
  for (const { o, c } of geos) {
    pos.set(o.attributes.position.array, k * 3); nor.set(o.attributes.normal.array, k * 3);
    col.set(c);
    for (let i = 0; i < o.attributes.position.count; i++) rgb.set([col.r, col.g, col.b], (k + i) * 3);
    k += o.attributes.position.count;
    o.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  return out;
}

export const boxPart = (w, h, d, x, y, z, c, r) => ({ g: new THREE.BoxGeometry(w, h, d), c, p: [x, y, z], r });
export const ballPart = (r, x, y, z, c, s, seg = 8) => ({ g: new THREE.SphereGeometry(r, seg, Math.max(5, seg * 0.7 | 0)), c, p: [x, y, z], s });
/** Ống nối hai điểm, bán kính r1 ở a và r2 ở b. */
export function rodPart(a, b, r1, r2, c, seg = 6) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), l = d.length();
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().divideScalar(l)));
  return { g: new THREE.CylinderGeometry(r2, r1, l, seg, 1, seg < 5), c, p: A.addScaledVector(d, 0.5).toArray(), r: [e.x, e.y, e.z] };
}

/** Người ngồi, mặt quay về +z, gốc ở mặt bậc dưới chân. Tách ba phần để tô màu riêng. */
export function sitter({ cloth = 0xffffff, legs = cloth, skin = 0xffffff, hair = 0xffffff, seg = 6 } = {}) {
  const out = { cloth: [], skin: [], hair: [] };
  out.cloth.push({ g: new THREE.CylinderGeometry(0.175, 0.13, 0.42, seg + 2, 1, true), c: cloth, p: [0, 0.66, 0], s: [1, 1, 0.66] });
  out.cloth.push(ballPart(0.175, 0, 0.87, 0, cloth, [1, 0.42, 0.66], seg + 2));
  for (const s of [-1, 1]) {
    out.cloth.push(rodPart([s * 0.085, 0.46, 0], [s * 0.1, 0.46, 0.36], 0.08, 0.062, legs, seg));
    out.cloth.push(rodPart([s * 0.1, 0.47, 0.36], [s * 0.1, 0.04, 0.33], 0.058, 0.045, legs, seg));
    out.cloth.push(rodPart([s * 0.18, 0.86, 0], [s * 0.22, 0.6, 0.06], 0.055, 0.045, cloth, seg));
    out.skin.push(rodPart([s * 0.22, 0.61, 0.06], [s * 0.1, 0.55, 0.28], 0.04, 0.034, skin, seg));
  }
  out.skin.push(rodPart([0, 0.9, 0], [0, 1.0, 0.01], 0.045, 0.045, skin, seg));
  out.skin.push(ballPart(0.1, 0, 1.08, 0.02, skin, [0.86, 1.12, 0.96], seg + 2));
  out.hair.push(ballPart(0.105, 0, 1.115, 0.0, hair, [0.92, 1.0, 1.0], seg + 2));
  return out;
}

export function canvasTex(w, h, draw, repeat, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return { t, redraw: () => { draw(g, w, h); t.needsUpdate = true; } };
}
