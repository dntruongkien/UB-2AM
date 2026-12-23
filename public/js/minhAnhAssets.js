import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Mô hình + hiệu ứng chiêu của Minh Anh (tượng Messi, cúp vàng, dung dịch trắng, gió vợt).
// Geometry/vật liệu tạo 1 lần rồi dùng lại (pool), không tạo mới trong lúc chơi để giữ FPS.

const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _col = new THREE.Color();

// Gộp nhiều khối (mỗi khối 1 màu) thành 1 geometry có màu theo đỉnh -> 1 draw call
function part(list, geo, color, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  _m4.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
  g.applyMatrix4(_m4);
  _col.setHex(color);
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = _col.r; c[i * 3 + 1] = _col.g; c[i * 3 + 2] = _col.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  list.push(g);
}

function finish(list) {
  for (const g of list) {
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  }
  const merged = mergeGeometries(list, false);
  merged.computeBoundingSphere();
  return merged;
}

// ---------------------------------------------------------------- Tượng Messi
// Áo Argentina sọc xanh nhạt/trắng số 10, quần trắng, tất trắng, tóc + râu nâu,
// hai tay dang rộng giơ lên như ảnh ăn mừng; đứng trên bệ đá. Cao ~120 (tướng ~45).
const SKY = 0x75bde8, WHITE = 0xf8fafc, SKIN = 0xd6a27f, HAIR = 0x4a2e1a, BLACK = 0x111827, STONE = 0x8b8f98;
let _statueGeo = null;
function statueGeometry() {
  if (_statueGeo) return _statueGeo;
  const L = [];
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 10);
  const sph = new THREE.SphereGeometry(1, 12, 10);
  // Bệ đá 2 tầng + viền vàng
  part(L, cyl, STONE, 0, 7, 0, 0, 0, 0, 30, 14, 30);
  part(L, cyl, 0x6b7079, 0, 16, 0, 0, 0, 0, 25, 4, 25);
  part(L, cyl, 0xd4a017, 0, 12.5, 0, 0, 0, 0, 30.6, 1.6, 30.6);
  const b = 18; // gốc chân
  // Giày + tất trắng + chân
  for (const sx of [-1, 1]) {
    part(L, box, 0xe5e7eb, sx * 5.5, b + 2, 2, 0, 0, 0, 6, 4, 11);
    part(L, cyl, WHITE, sx * 5.5, b + 11, 0, 0, 0, sx * 0.05, 3.2, 14, 3.2);
    part(L, cyl, SKY, sx * 5.5, b + 16.5, 0, 0, 0, 0, 3.3, 1.2, 3.3); // viền tất
    part(L, cyl, SKIN, sx * 5.6, b + 23, 0, 0, 0, sx * 0.04, 3.4, 12, 3.4);
  }
  // Quần trắng số 10
  part(L, box, WHITE, 0, b + 33, 0, 0, 0, 0, 18, 10, 11);
  part(L, box, BLACK, 5, b + 32, 5.6, 0, 0, 0, 0.8, 4, 0.4);
  part(L, box, BLACK, 7.4, b + 32, 5.6, 0, 0, 0, 2.2, 4, 0.4);
  // Thân áo sọc dọc (5 sọc xen kẽ)
  const tw = 20, th = 25, ty = b + 50.5;
  for (let i = 0; i < 5; i++) {
    part(L, box, i % 2 ? WHITE : SKY, -tw / 2 + tw / 10 + (i * tw) / 5, ty, 0, 0, 0, 0, tw / 5, th, 12);
  }
  // vai áo + số 10 trước ngực + logo
  part(L, box, SKY, 0, ty + th / 2 - 1, 0, 0, 0, 0, 21, 3, 12.4);
  part(L, box, BLACK, -4.4, ty + 6, 6.2, 0, 0, 0, 1, 5, 0.4);
  part(L, box, BLACK, -1.6, ty + 6, 6.2, 0, 0, 0, 3, 5, 0.4);
  part(L, box, SKY, -1.6, ty + 6, 6.3, 0, 0, 0, 1.2, 3.2, 0.4);
  part(L, box, 0x1e3a8a, 5, ty + 6.5, 6.2, 0, 0, 0, 2.6, 3, 0.4);
  // Cổ + đầu + tóc + râu
  part(L, cyl, SKIN, 0, ty + th / 2 + 2.5, 0, 0, 0, 0, 3.2, 5, 3.2);
  part(L, sph, SKIN, 0, ty + th / 2 + 9.5, 0, 0, 0, 0, 6.2, 7.2, 6.4);
  part(L, sph, HAIR, 0, ty + th / 2 + 12, -1, 0, 0, 0, 6.6, 5.6, 6.6);
  part(L, box, HAIR, 0, ty + th / 2 + 5.5, 2.8, 0.25, 0, 0, 9.5, 6, 4.4); // râu
  part(L, box, SKIN, 0, ty + th / 2 + 8.6, 5.6, 0, 0, 0, 2, 2.4, 1.2); // mũi
  // Hai tay dang rộng, giơ lên chếch ~25°
  for (const sx of [-1, 1]) {
    const lift = 0.45; // radian trên phương ngang
    const sxp = sx * (tw / 2 + 1), syp = ty + th / 2 - 3;
    const dx = Math.cos(lift) * sx, dy = Math.sin(lift);
    const rz = sx * (Math.PI / 2 - lift);
    // tay áo sọc
    part(L, cyl, SKY, sxp + dx * 3.5, syp + dy * 3.5, 0, 0, 0, -rz, 3.8, 8, 3.8);
    part(L, cyl, WHITE, sxp + dx * 7.2, syp + dy * 7.2, 0, 0, 0, -rz, 3.9, 1.2, 3.9);
    // cánh tay + cẳng tay
    part(L, cyl, SKIN, sxp + dx * 15, syp + dy * 15, 0, 0, 0, -rz, 2.8, 15, 2.8);
    part(L, cyl, SKIN, sxp + dx * 27, syp + dy * 27 + 1.5, 0, 0, 0, -rz * 0.8, 2.5, 11, 2.5);
    // bàn tay xòe
    part(L, box, SKIN, sxp + dx * 34.5, syp + dy * 34.5 + 3, 0, 0, 0, -rz * 0.6, 7, 5.5, 2);
    part(L, box, SKIN, sxp + dx * 33, syp + dy * 33 + 7, 0, 0, 0, -rz * 0.2, 2, 4, 2);
  }
  _statueGeo = finish(L);
  return _statueGeo;
}

// ---------------------------------------------------------------- Cúp vàng World Cup
// Đế vàng 2 viền xanh malachite, thân xoắn thắt eo rồi loe ra ôm quả địa cầu. Cao ~34.
let _cupGeo = null;
function cupGeometry() {
  if (_cupGeo) return _cupGeo;
  const L = [];
  const GOLD = 0xf4c430, DARKGOLD = 0xc8961e, GREEN = 0x0f7a4a;
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 14);
  part(L, cyl, DARKGOLD, 0, 1, 0, 0, 0, 0, 7.4, 2, 7.4);
  part(L, cyl, GREEN, 0, 2.6, 0, 0, 0, 0, 7.6, 1.2, 7.6);
  part(L, cyl, GOLD, 0, 4.2, 0, 0, 0, 0, 7, 2, 7);
  part(L, cyl, GREEN, 0, 5.8, 0, 0, 0, 0, 7.2, 1.2, 7.2);
  const prof = [];
  const pts = [[6.4, 0], [5.2, 2], [4.1, 5], [3.4, 9], [3.6, 13], [4.8, 16.5], [6.4, 19], [7.0, 20.5], [0.1, 20.6]];
  for (const [r, y] of pts) prof.push(new THREE.Vector2(r, y));
  part(L, new THREE.LatheGeometry(prof, 14), GOLD, 0, 6.4, 0);
  // 2 dải xoắn (2 hình người ôm cầu)
  const tor = new THREE.TorusGeometry(4.4, 0.9, 6, 14, Math.PI * 1.2);
  part(L, tor, DARKGOLD, 0, 16, 0, Math.PI / 2 - 0.5, 0, 0.3);
  part(L, tor, DARKGOLD, 0, 20, 0, Math.PI / 2 + 0.5, 0, Math.PI + 0.3);
  // quả địa cầu
  part(L, new THREE.SphereGeometry(1, 14, 10), GOLD, 0, 31.5, 0, 0, 0, 0, 7.6, 7.6, 7.6);
  part(L, new THREE.TorusGeometry(7.7, 0.45, 5, 18), DARKGOLD, 0, 31.5, 0, 0.4, 0.3, 0);
  part(L, new THREE.TorusGeometry(7.7, 0.45, 5, 18), DARKGOLD, 0, 31.5, 0, Math.PI / 2, 0.9, 0);
  _cupGeo = finish(L);
  return _cupGeo;
}

// ---------------------------------------------------------------- Con dê Minh Anh cưỡi (R)
// Dê trắng kem, sừng cong nâu, chòm râu, khoác yên sọc Argentina. Thân dọc trục +X (hướng mặt tướng).
let _goatGeo = null;
function goatGeometry() {
  if (_goatGeo) return _goatGeo;
  const L = [];
  const FUR = 0xf3efe6, FUR2 = 0xe2d9c8, HORN = 0x8b6b4a, HOOF = 0x2b2b2b;
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 8);
  const sph = new THREE.SphereGeometry(1, 12, 9);
  part(L, sph, FUR, 0, 21, 0, 0, 0, 0, 19, 9.5, 10);
  part(L, sph, FUR2, -2, 17, 0, 0, 0, 0, 15, 6, 8.5);
  for (const [x, z] of [[11, 5.5], [11, -5.5], [-11, 5.5], [-11, -5.5]]) {
    part(L, cyl, FUR2, x, 8.5, z, 0, 0, 0, 2.1, 13, 2.1);
    part(L, cyl, HOOF, x, 1.3, z, 0, 0, 0, 2.3, 2.6, 2.3);
  }
  part(L, cyl, FUR, 16.5, 27, 0, 0, 0, -0.75, 4.2, 12, 4.2);
  part(L, sph, FUR, 22.5, 32.5, 0, 0, 0, -0.25, 6.6, 5, 4.6);
  part(L, box, FUR2, 27.6, 31, 0, 0, 0, -0.3, 5, 4, 4.2);
  part(L, box, HOOF, 30, 30.6, 0, 0, 0, -0.3, 0.8, 1.6, 2.4);
  for (const sz of [-1, 1]) {
    part(L, sph, HOOF, 25, 34.2, sz * 3.4, 0, 0, 0, 0.9, 0.9, 0.9);
    part(L, box, FUR2, 19.5, 34, sz * 5.6, sz * 0.5, 0, -0.2, 4.5, 1.3, 2.4);
    part(L, new THREE.TorusGeometry(4.2, 1.1, 6, 10, Math.PI * 1.15), HORN, 19.5, 36, sz * 2.4, 0, sz * 0.25, 0.1);
  }
  part(L, new THREE.ConeGeometry(1.7, 6, 6), FUR2, 26.5, 27, 0, 0, 0, Math.PI - 0.2);
  part(L, new THREE.ConeGeometry(1.8, 6, 6), FUR, -19.5, 26, 0, 0, 0, 0.9);
  // yên khoác sọc xanh trắng
  part(L, box, SKY, 0, 30, 0, 0, 0, 0, 13, 1.6, 21);
  part(L, box, WHITE, 0, 30.2, 0, 0, 0, 0, 4.4, 1.7, 21.4);
  _goatGeo = finish(L);
  return _goatGeo;
}

export function createGoat() {
  const m = new THREE.Mesh(goatGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  m.castShadow = true;
  return m;
}

export function createMessiStatue() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.05 });
  const m = new THREE.Mesh(statueGeometry(), mat);
  m.castShadow = true;
  return m;
}

export function createTrophy() {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.3, metalness: 0.55, emissive: 0x5a3c00, emissiveIntensity: 0.55,
  });
  return new THREE.Mesh(cupGeometry(), mat);
}

// ---------------------------------------------------------------- Hiệu ứng
function flatMat(color, opacity) {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
}

// Vũng dung dịch: hình tròn méo mép lượn sóng
function blobGeometry(seed) {
  const shape = new THREE.Shape();
  const N = 28;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    const r = 1 + 0.12 * Math.sin(a * 5 + seed) + 0.07 * Math.sin(a * 9 + seed * 2.3);
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  const g = new THREE.ShapeGeometry(shape);
  g.rotateX(-Math.PI / 2);
  return g;
}

const MAX_CUPS = 40;
const MAX_DROPS = 80;
const CUP_HEIGHT = 230;

export class MinhAnhFX {
  constructor(scene, fx) {
    this.scene = scene;
    this.fx = fx; // HeroFX dùng chung hạt bụi/tia
    this.now = 0;
    this.seen = new Map();
    this.root = new THREE.Group();
    scene.add(this.root);

    // Vùng cảnh báo Q (vòng trắng + đĩa lấp dần theo thời gian chờ nổ)
    this.ringGeo = new THREE.RingGeometry(0.9, 1, 48);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.discGeo = new THREE.CircleGeometry(1, 40);
    this.discGeo.rotateX(-Math.PI / 2);
    this.warns = [];
    // Vũng dung dịch trắng
    this.blobGeos = [blobGeometry(0.7), blobGeometry(2.1), blobGeometry(4.4)];
    this.splashes = [];
    // Giọt bắn (instanced cầu trắng bóng)
    this.drops = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.15, metalness: 0.0, emissive: 0x9ca3af, emissiveIntensity: 0.35 }),
      MAX_DROPS,
    );
    this.drops.frustumCulled = false;
    this.drops.count = 0;
    this.root.add(this.drops);
    this.dropList = [];
    // Dung dịch bám chân tướng bị khóa
    this.goo = new Map();
    this.gooTorus = new THREE.TorusGeometry(13, 4.2, 8, 20);
    this.gooTorus.rotateX(Math.PI / 2);
    this.gooDrip = new THREE.CylinderGeometry(1.6, 2.6, 1, 6);
    this.gooMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.18, emissive: 0x94a3b8, emissiveIntensity: 0.3, transparent: true, opacity: 0.95 });

    // Gió vụt của vợt (E)
    this.arcGeo = new THREE.RingGeometry(0.86, 1, 32, 1, -0.7, 1.4);
    this.arcGeo.rotateX(-Math.PI / 2);
    this.winds = [];
    this.quadGeo = null;

    // Vùng R: vòng tròn + tượng + cúp
    this.zones = new Map();
    this.cupMesh = new THREE.InstancedMesh(cupGeometry(), createTrophy().material, MAX_CUPS);
    this.cupMesh.frustumCulled = false;
    this.cupMesh.count = 0;
    this.root.add(this.cupMesh);
    this.cupShadow = new THREE.InstancedMesh(this.discGeo, flatMat(0x0b1220, 0.35), MAX_CUPS);
    this.cupShadow.frustumCulled = false;
    this.cupShadow.count = 0;
    this.root.add(this.cupShadow);
    this.cups = [];
  }

  _pool(list, make) {
    for (const it of list) if (!it.active) return it;
    const it = make();
    list.push(it);
    return it;
  }

  // ---------------- Q
  _warn(e) {
    const it = this._pool(this.warns, () => {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(this.ringGeo, flatMat(0xf8fafc, 0.9));
      const fill = new THREE.Mesh(this.discGeo, flatMat(0xe2e8f0, 0.28));
      const base = new THREE.Mesh(this.discGeo, flatMat(0xffffff, 0.08));
      g.add(base, fill, ring);
      g.renderOrder = 3;
      this.root.add(g);
      return { g, ring, fill, active: false };
    });
    it.active = true;
    it.x = e.x; it.z = e.y; it.r = e.radius; it.t = 0; it.dur = e.maxTtl || e.ttl;
    it.g.position.set(e.x, 2.5, e.y);
    it.g.scale.setScalar(e.radius);
    it.g.visible = true;
  }

  _splash(e) {
    const it = this._pool(this.splashes, () => {
      const m = new THREE.Mesh(this.blobGeos[this.splashes.length % 3], new THREE.MeshStandardMaterial({
        color: 0xe8edf3, roughness: 0.25, emissive: 0x334155, emissiveIntensity: 0.25, transparent: true, opacity: 0.85, depthWrite: false,
      }));
      m.renderOrder = 4;
      this.root.add(m);
      return { m, active: false };
    });
    it.active = true; it.t = 0; it.dur = 0.9; it.r = e.radius;
    it.m.position.set(e.x, 2.8, e.y);
    it.m.rotation.y = Math.random() * 6.28;
    it.m.visible = true;
    // giọt dung dịch bắn tung lên rồi rơi
    const n = 26;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 170;
      this._drop(e.x + Math.cos(a) * 10, 6, e.y + Math.sin(a) * 10,
        Math.cos(a) * sp, 140 + Math.random() * 220, Math.sin(a) * sp, 2 + Math.random() * 3.2);
    }
    this.fx.ring(e.x, e.y, 0x64748b, e.radius * 0.3, e.radius, 0.3);
  }

  _drop(x, y, z, vx, vy, vz, size) {
    if (this.dropList.length >= MAX_DROPS) this.dropList.shift();
    this.dropList.push({ x, y, z, vx, vy, vz, size, life: 0.9 });
  }

  _updateGoo(state, dt) {
    const alive = new Set();
    for (const h of state.heroes) {
      if (!(h.rooted > 0) || !h.alive) continue;
      alive.add(h.id);
      let g = this.goo.get(h.id);
      if (!g) {
        g = new THREE.Group();
        const torus = new THREE.Mesh(this.gooTorus, this.gooMat);
        torus.position.y = 4;
        g.add(torus);
        const puddle = new THREE.Mesh(this.blobGeos[1], this.gooMat);
        puddle.scale.setScalar(24);
        puddle.position.y = 1.2;
        g.add(puddle);
        for (let i = 0; i < 6; i++) {
          const d = new THREE.Mesh(this.gooDrip, this.gooMat);
          const a = (i / 6) * Math.PI * 2;
          d.position.set(Math.cos(a) * 11, 0, Math.sin(a) * 11);
          d.userData.a = a;
          g.add(d);
        }
        this.root.add(g);
        this.goo.set(h.id, g);
      }
      g.visible = true;
      g.position.set(h.x, 0, h.y);
      const fade = Math.min(1, h.rooted / 0.25);
      g.scale.set(fade, 1, fade);
      for (let i = 2; i < g.children.length; i++) {
        const d = g.children[i];
        const hgt = (14 + 5 * Math.sin(this.now * 5 + i)) * fade;
        d.scale.set(1, hgt, 1);
        d.position.y = hgt / 2 + 2;
      }
      if (Math.random() < dt * 12) {
        const a = Math.random() * Math.PI * 2;
        this._drop(h.x + Math.cos(a) * 12, 22, h.y + Math.sin(a) * 12, 0, -20, 0, 1.6);
      }
    }
    for (const [id, g] of this.goo) if (!alive.has(id)) g.visible = false;
  }

  // ---------------- E
  _racket(e) {
    const len = e.radius || 240;
    const a = e.angle || 0;
    for (let k = 0; k < 3; k++) {
      const it = this._pool(this.winds, () => {
        const m = new THREE.Mesh(this.arcGeo, flatMat(0xe0f2fe, 0.6));
        m.renderOrder = 4;
        this.root.add(m);
        return { m, active: false };
      });
      it.active = true; it.t = -k * 0.05; it.dur = 0.32;
      it.x = e.x; it.z = e.y; it.a = a; it.len = len * (0.5 + k * 0.25);
      it.m.visible = false;
    }
    // vệt gió dọc vùng tứ giác
    const ca = Math.cos(a), sa = Math.sin(a);
    for (let i = 0; i < 22; i++) {
      const u = Math.random() * len;
      const w = (45 + (75 * u) / len) * (Math.random() * 2 - 1);
      const sp = 380 + Math.random() * 260;
      this.fx.particles.spawn(e.x + ca * u - sa * w, 8 + Math.random() * 26, e.y + sa * u + ca * w,
        ca * sp, 10, sa * sp, 0xcbd5e1, 3.5, 0.32, 0, 2.5, 0.4);
    }
  }

  // ---------------- R
  _zone(id, e) {
    let z = this.zones.get(id);
    if (!z) {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(this.ringGeo, flatMat(0x75bde8, 0.85));
      const ring2 = new THREE.Mesh(new THREE.RingGeometry(0.96, 1, 48).rotateX(-Math.PI / 2), flatMat(0xffffff, 0.9));
      ring2.scale.setScalar(0.88);
      const fill = new THREE.Mesh(this.discGeo, flatMat(0x75bde8, 0.12));
      ring.renderOrder = ring2.renderOrder = fill.renderOrder = 3;
      const statue = createMessiStatue();
      g.add(fill, ring, ring2);
      this.root.add(g);
      this.root.add(statue);
      z = { g, ring, fill, statue };
      this.zones.set(id, z);
    }
    return z;
  }

  _cup(e) {
    if (this.cups.length >= MAX_CUPS) this.cups.shift();
    this.cups.push({ x: e.x, z: e.y, t: 0, dur: e.maxTtl || e.ttl || 0.5, spin: Math.random() * 6.28, tilt: (Math.random() - 0.5) * 0.5 });
  }

  _cupHit(e) {
    this.fx.burst(e.x, 8, e.y, 0xd4a017, 5, 120, 3.5, 0.35, { color2: 0xfde68a, up: 0.8, grav: 380 });
  }

  update(state, dt) {
    this.now += dt;
    const now = this.now;
    // hiệu ứng mới sinh từ server
    const zoneIds = new Set();
    for (const e of state.effects) {
      if (!e.type || !e.type.startsWith('ma_')) continue;
      const maxTtl = e.maxTtl || e.ttl;
      if (e.type === 'ma_zone') {
        const id = `${Math.round(e.x)}|${Math.round(e.y)}`;
        zoneIds.add(id);
        const z = this._zone(id, e);
        const el = maxTtl - e.ttl;
        const rise = Math.min(1, el / 0.3), sink = Math.min(1, e.ttl / 0.3);
        const k = Math.min(rise, sink);
        z.g.visible = z.statue.visible = true;
        z.g.position.set(e.x, 2.2, e.y);
        z.g.scale.setScalar(e.radius * (0.6 + 0.4 * rise));
        z.ring.material.opacity = 0.85 * k;
        z.fill.material.opacity = 0.12 * k;
        z.statue.position.set(e.x, -120 * (1 - k), e.y);
        z.statue.scale.setScalar(1.15);
        if (el < dt * 1.5 + 0.02) this.fx.ring(e.x, e.y, 0x75bde8, 10, e.radius, 0.5);
        // nhịp sát thương mỗi 0.5s: sóng xanh mờ lan từ tâm
        const tick = Math.floor((el - 0.25) / 0.5);
        if (el >= 0.25 && tick !== z.tick) { z.tick = tick; this.fx.ring(e.x, e.y, 0x1d4e75, e.radius * 0.2, e.radius, 0.35); }
        continue;
      }
      if (e.ttl < maxTtl - 0.15) continue;
      const key = `${e.type}|${Math.round(e.x)}|${Math.round(e.y)}|${maxTtl}`;
      // Gia hạn khi còn thấy hiệu ứng; hết hạn thì lần sau cùng chỗ vẫn được vẽ
      const known = this.seen.get(key) > now;
      this.seen.set(key, now + 0.25);
      if (known) continue;
      if (e.type === 'ma_warn') this._warn(e);
      else if (e.type === 'ma_splash') this._splash(e);
      else if (e.type === 'ma_racket') this._racket(e);
      else if (e.type === 'ma_cup') this._cup(e);
      else if (e.type === 'ma_cup_hit') this._cupHit(e);
    }
    if (this.seen.size > 96) for (const [k, exp] of this.seen) if (exp < now) this.seen.delete(k);
    for (const [id, z] of this.zones) if (!zoneIds.has(id)) { z.g.visible = z.statue.visible = false; z.tick = undefined; }

    for (const it of this.warns) {
      if (!it.active) continue;
      it.t += dt;
      const t = it.t / it.dur;
      if (t >= 1) { it.active = false; it.g.visible = false; continue; }
      it.fill.scale.setScalar(Math.max(0.02, t));
      it.ring.material.opacity = 0.6 + 0.35 * Math.abs(Math.sin(now * 14));
    }
    for (const it of this.splashes) {
      if (!it.active) continue;
      it.t += dt;
      const t = it.t / it.dur;
      if (t >= 1) { it.active = false; it.m.visible = false; continue; }
      const grow = 1 - Math.pow(1 - Math.min(1, it.t / 0.18), 3);
      it.m.scale.setScalar(it.r * (0.35 + 0.65 * grow));
      it.m.material.opacity = 0.85 * (t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45);
    }
    this._updateGoo(state, dt);

    // giọt
    let n = 0;
    for (let i = this.dropList.length - 1; i >= 0; i--) {
      const d = this.dropList[i];
      d.life -= dt;
      d.vy -= 700 * dt;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (d.y < 1.5) { d.y = 1.5; d.vx *= 0.3; d.vz *= 0.3; d.vy = 0; }
      if (d.life <= 0) { this.dropList.splice(i, 1); continue; }
      const s = d.size * Math.min(1, d.life / 0.25);
      _m4.compose(_p.set(d.x, d.y, d.z), _q.identity(), _s.set(s, s * (d.vy < 0 ? 1.4 : 1), s));
      this.drops.setMatrixAt(n++, _m4);
    }
    this.drops.count = n;
    this.drops.instanceMatrix.needsUpdate = true;

    // gió vợt
    for (const it of this.winds) {
      if (!it.active) continue;
      it.t += dt;
      if (it.t < 0) continue;
      const t = it.t / it.dur;
      if (t >= 1) { it.active = false; it.m.visible = false; continue; }
      it.m.visible = true;
      const r = it.len * (0.55 + 0.45 * t);
      it.m.position.set(it.x, 12 + 10 * t, it.z);
      it.m.rotation.y = -it.a;
      it.m.scale.set(r, 1, r * (0.9 + 0.3 * t));
      it.m.material.opacity = 0.6 * (1 - t);
    }

    // cúp rơi (xoay nhẹ) + bóng đổ lớn dần
    n = 0;
    for (let i = this.cups.length - 1; i >= 0; i--) {
      const c = this.cups[i];
      c.t += dt;
      const t = c.t / c.dur;
      if (t >= 1) { this._cupHit({ x: c.x, y: c.z }); this.cups.splice(i, 1); continue; }
      const y = CUP_HEIGHT * (1 - t * t);
      _e.set(c.tilt, c.spin + now * 4, c.tilt * 0.5);
      _q.setFromEuler(_e);
      _m4.compose(_p.set(c.x, y, c.z), _q, _s.set(1.25, 1.25, 1.25));
      this.cupMesh.setMatrixAt(n, _m4);
      const sr = 8 + 18 * t;
      _m4.compose(_p.set(c.x, 1.8, c.z), _q.identity(), _s.set(sr, 1, sr));
      this.cupShadow.setMatrixAt(n, _m4);
      n++;
    }
    this.cupMesh.count = this.cupShadow.count = n;
    this.cupMesh.instanceMatrix.needsUpdate = true;
    this.cupShadow.instanceMatrix.needsUpdate = true;
  }
}
