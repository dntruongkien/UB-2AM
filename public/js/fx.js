import * as THREE from 'three';
import { flashHero } from './heroPolish.js';

// Hệ thống hiệu ứng tướng hiệu năng cao.
// Toàn bộ hiệu ứng dùng 4 draw call cố định (hạt, vòng sóng, cột sáng, vệt chém),
// không tạo vật liệu/geometry mới trong lúc chơi, không thêm đèn (tránh biên dịch lại shader).
// Hiệu ứng được suy ra từ chênh lệch trạng thái giữa các khung hình nên không cần sửa server.

const FX_COLORS = {
  kien: 0xa855f7,
  bach: 0x7dd3fc,
  the_anh: 0xfb923c,
  dung: 0xfacc15,
  minh: 0x38bdf8,
  minh_anh: 0xf472b6,
  dat_trinh: 0xef4444,
  dang: 0xf472b6,
  vanh: 0xfb923c,
  kai: 0xf59e0b,
};
const TEAM_COLORS = { blue: 0x60a5fa, red: 0xf87171 };

// Chủ đề hiệu ứng theo vũ khí/đạn của từng tướng (khớp attackShape trong game_config.json)
//  kind: 'spark' tia lửa | 'bubble' bong bóng hóa chất | 'feather' lông cầu | 'chalk' bụi phấn bi-a | 'drop' giọt thuốc
const PROJ_THEME = {
  slash_arc: { color: 0x9333ea, color2: 0xef4444, kind: 'spark' },      // Kiên: kiếm Kusanagi + Amaterasu
  lab_flask: { color: 0xa3e635, color2: 0xd9f99d, kind: 'bubble' },     // Bách: bình hóa chất
  basketball: { color: 0xf97316, color2: 0xfed7aa, kind: 'spark' },     // The Anh: bóng rổ
  bullet: { color: 0xfacc15, color2: 0xffffff, kind: 'spark' },         // Dũng: súng lục
  syringe: { color: 0x38bdf8, color2: 0xe0f2fe, kind: 'drop' },         // Minh: kim tiêm
  giant_syringe: { color: 0x4ade80, color2: 0x7dd3fc, kind: 'drop' },
  shuttlecock: { color: 0xffffff, color2: 0x7dd3fc, kind: 'feather' },  // Minh Anh: cầu lông (trắng - xanh Argentina)
  billiard_ball: { color: 0xffffff, color2: 0x3b82f6, kind: 'chalk' },  // Đạt Trịnh: bi-a + phấn xanh
  boxing_glove: { color: 0xec4899, color2: 0xfce7f3, kind: 'spark' },   // Đăng: găng boxing hồng
  boxing_glove_v2: { color: 0xf472b6, color2: 0xfce7f3, kind: 'spark' }, // Đăng v2: đấm găng boxing hồng
  cat_claw_slash: { color: 0xfb923c, color2: 0xfffbeb, kind: 'spark' }, // Vanh: vết xước mèo cào
  casino_chip: { color: 0xf59e0b, color2: 0xdc2626, kind: 'spark' },    // Kai: xu bet casino
  kai_dice: { color: 0x7f1d1d, color2: 0xb45309, kind: 'spark' },       // Kai Q: xúc xắc
  handcuffs: { color: 0xe2e8f0, color2: 0x93c5fd, kind: 'spark' },      // Dũng R: còng tay
  eight_ball: { color: 0x4c1d95, color2: 0x1e1b4b, kind: 'spark' },
  void_eye: { color: 0x7e22ce, color2: 0x1e1b4b, kind: 'spark' },      // Bách Q: mắt hư không
  kunai: { color: 0xcbd5e1, color2: 0x475569, kind: 'spark' },         // Bách R: kunai khổng lồ     // Đạt Trịnh E: bi số 8 (tông tối)
};
const GOLD = 0xfde68a;
const HEAL = 0x4ade80;
const CHEST_Y = 28;

// Vòng sóng và cột sáng cộng thẳng vào nền nên màu nhạt (vàng, trắng, xanh trời) dễ cháy trắng.
// Hạ các màu đó về chung một mức sáng; màu vốn đã tối giữ nguyên.
const MAX_GLOW = 0.22; // độ sáng chung
const MAX_CHANNEL = 0.62; // kênh màu mạnh nhất (tím, cam ít sáng chung nhưng vẫn gắt)
function softGlow(hex) {
  const c = new THREE.Color(hex);
  const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return c.multiplyScalar(Math.min(1, MAX_GLOW / Math.max(lum, 1e-4), MAX_CHANNEL / Math.max(c.r, c.g, c.b, 1e-4)));
}

const _c = new THREE.Color();
const _c2 = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _e = new THREE.Euler();

function makeSoftTexture(drawFn, w, h) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  drawFn(cv.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------- Hạt (1 draw call) ----------------
class ParticlePool {
  constructor(scene, capacity) {
    this.cap = capacity;
    this.cursor = 0;
    this.alive = 0;
    this.pos = new Float32Array(capacity * 3);
    this.vel = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.size = new Float32Array(capacity);
    this.size0 = new Float32Array(capacity);
    this.alpha = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.grav = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.grow = new Float32Array(capacity);

    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('color', this.colAttr);
    geo.setAttribute('aSize', this.sizeAttr);
    geo.setAttribute('aAlpha', this.alphaAttr);
    geo.setDrawRange(0, 0);

    this.material = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 400 } },
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        attribute vec3 color;
        uniform float uScale;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = color;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aAlpha > 0.0 ? aSize * uScale / -mv.z : 0.0;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float r = dot(d, d) * 4.0;
          if (r > 1.0) discard;
          float a = (1.0 - r);
          a *= a;
          float core = smoothstep(0.35, 0.0, r);
          gl_FragColor = vec4(vColor + core * 0.6, a * vAlpha);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
    scene.add(this.points);
    this.highWater = 0;
  }

  spawn(x, y, z, vx, vy, vz, color, size, life, grav = 0, drag = 0, grow = 0) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.cap;
    if (this.life[i] <= 0) this.alive++;
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    _c.setHex(color);
    this.col[i3] = _c.r; this.col[i3 + 1] = _c.g; this.col[i3 + 2] = _c.b;
    this.size[i] = size;
    this.size0[i] = size;
    this.alpha[i] = 1;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.grav[i] = grav;
    this.drag[i] = drag;
    this.grow[i] = grow;
    if (i + 1 > this.highWater) this.highWater = i + 1;
  }

  update(dt) {
    if (this.alive <= 0) {
      this.points.geometry.setDrawRange(0, 0);
      return;
    }
    const n = this.highWater;
    let alive = 0;
    for (let i = 0; i < n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      alive++;
      const i3 = i * 3;
      const k = this.drag[i] > 0 ? Math.max(0, 1 - this.drag[i] * dt) : 1;
      this.vel[i3] *= k;
      this.vel[i3 + 1] = this.vel[i3 + 1] * k - this.grav[i] * dt;
      this.vel[i3 + 2] *= k;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      if (this.pos[i3 + 1] < 1) {
        this.pos[i3 + 1] = 1;
        this.vel[i3 + 1] *= -0.35;
      }
      const t = this.life[i] / this.maxLife[i];
      this.alpha[i] = t < 0.5 ? t * 2 : 1;
      this.size[i] = this.size0[i] * (1 + this.grow[i] * (1 - t));
    }
    this.alive = alive;
    if (alive === 0) this.highWater = 0;
    const g = this.points.geometry;
    g.setDrawRange(0, n);
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
  }
}

// ---------------- Pool hình học dạng instanced (1 draw call mỗi loại) ----------------
// Additive blending: làm mờ bằng cách nhân màu instance về đen -> không cần shader riêng.
class InstancedPool {
  constructor(scene, geometry, material, capacity, withAlpha = false) {
    this.cap = capacity;
    if (withAlpha) {
      this.alphaAttr = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
      this.alphaAttr.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('aAlpha', this.alphaAttr);
    }
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    this.mesh.count = 0;
    this.items = [];
    _c.setRGB(0, 0, 0);
    for (let i = 0; i < capacity; i++) this.mesh.setColorAt(i, _c);
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
  }

  add(item) {
    if (this.items.length >= this.cap) this.items.shift();
    item.t = 0;
    item.color = new THREE.Color(item.color);
    this.items.push(item);
  }

  update(dt, writer) {
    const items = this.items;
    let w = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      it.t += dt;
      if (it.t >= it.life) continue;
      items[w] = it;
      writer(it, it.t / it.life, w, this.mesh);
      w++;
    }
    items.length = w;
    this.mesh.count = w;
    if (w > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.mesh.instanceColor.needsUpdate = true;
      if (this.alphaAttr) this.alphaAttr.needsUpdate = true;
    }
    this.mesh.visible = w > 0;
  }
}

// Vật liệu trộn thường (không cộng sáng) với độ mờ riêng từng instance -> hiệu ứng tông tối
function alphaInstancedMaterial(params) {
  const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, ...params });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aAlpha;\nvarying float vAlpha;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlpha = aAlpha;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vAlpha;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse, opacity * vAlpha );');
  };
  mat.customProgramCacheKey = () => 'fxAlphaInst1';
  return mat;
}

// Cây gậy bi-a dài 1 đơn vị theo trục +X (gốc ở 0, đầu gậy ở 1), tô màu theo đoạn
function cueGeometry() {
  const g = new THREE.CylinderGeometry(0.015, 0.036, 1, 7, 24, false);
  g.rotateZ(-Math.PI / 2);
  g.translate(0.5, 0, 0);
  const pos = g.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    if (x > 0.975) c.setHex(0x1d4ed8);       // đầu phấn xanh
    else if (x > 0.93) c.setHex(0xd6d3d1);   // khâu ngà
    else if (x > 0.32) c.setHex(0x9a6b3c);   // thân gỗ phong
    else if (x > 0.27) c.setHex(0xd6d3d1);   // vòng nối
    else c.setHex(0x2a1810);                 // chuôi gỗ mun
    c.toArray(cols, i * 3);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  return g;
}

// Vùng tứ giác "mặt bàn bi-a" (dài 1 theo +X, rộng gần 60/330, xa 180/330)
function feltGeometry() {
  const n0 = 60 / 330;
  const n1 = 180 / 330;
  const pos = [0, 0, -n0, 1, 0, -n1, 1, 0, n1, 0, 0, n0];
  const uv = [0, 0.5 - n0 / (2 * n1), 1, 0, 1, 1, 0, 0.5 + n0 / (2 * n1)];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  return g;
}

function swipeGeometry(arc = 2.4, segs = 20) {
  // Dải hình quạt với uv.x chạy theo góc (để tô gradient đuôi vệt chém)
  const pos = [];
  const uv = [];
  const idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const a = -arc / 2 + t * arc;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    pos.push(ca * 0.45, 0, sa * 0.45, ca * 1.0, 0, sa * 1.0);
    uv.push(t, 0, t, 1);
    if (i < segs) {
      const b = i * 2;
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

export class HeroFX {
  constructor(scene, config) {
    this.scene = scene;
    this.config = config;
    this.quality = 'high';
    this.particles = new ParticlePool(scene, 1600);

    // Vòng sóng nổ dưới đất
    const ringTex = makeSoftTexture((ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0.0, 'rgba(255,255,255,0)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.05)');
      g.addColorStop(0.82, 'rgba(255,255,255,0.9)');
      g.addColorStop(0.9, 'rgba(255,255,255,1)');
      g.addColorStop(1.0, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }, 128, 128);
    const ringGeo = new THREE.PlaneGeometry(2, 2);
    ringGeo.rotateX(-Math.PI / 2);
    this.rings = new InstancedPool(scene, ringGeo, new THREE.MeshBasicMaterial({
      map: ringTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }), 64);

    // Cột sáng (lên cấp, hồi sinh, tung chiêu)
    const beamTex = makeSoftTexture((ctx, w, h) => {
      const g = ctx.createLinearGradient(0, h, 0, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.04, 'rgba(255,255,255,1)');
      g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // sọc dọc mảnh cho cảm giác năng lượng
      ctx.globalCompositeOperation = 'destination-out';
      for (let x = 0; x < w; x += 8) {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(x, 0, 3, h);
      }
    }, 64, 64);
    beamTex.wrapS = THREE.RepeatWrapping;
    beamTex.repeat.set(3, 1);
    const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true);
    beamGeo.translate(0, 0.5, 0);
    this.beams = new InstancedPool(scene, beamGeo, new THREE.MeshBasicMaterial({
      map: beamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }), 24);

    // Vệt chém đánh thường cận chiến
    const swipeTex = makeSoftTexture((ctx, w, h) => {
      const gx = ctx.createLinearGradient(0, 0, w, 0);
      gx.addColorStop(0, 'rgba(255,255,255,0)');
      gx.addColorStop(0.7, 'rgba(255,255,255,0.55)');
      gx.addColorStop(0.95, 'rgba(255,255,255,1)');
      gx.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gx;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'destination-in';
      const gy = ctx.createLinearGradient(0, 0, 0, h);
      gy.addColorStop(0, 'rgba(0,0,0,0)');
      gy.addColorStop(0.75, 'rgba(0,0,0,1)');
      gy.addColorStop(1, 'rgba(0,0,0,0.2)');
      ctx.fillStyle = gy;
      ctx.fillRect(0, 0, w, h);
    }, 128, 32);
    this.swipes = new InstancedPool(scene, swipeGeometry(), new THREE.MeshBasicMaterial({
      map: swipeTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }), 24);

    // Đạt Trịnh: bóng mờ cây gậy bi-a (trộn thường, tông tối) - 1 draw call
    this.cueGhosts = new InstancedPool(scene, cueGeometry(), alphaInstancedMaterial({ vertexColors: true }), 48, true);
    // Vệt quét tối (khói bụi theo đường gậy) - 1 draw call
    this.darkSwipes = new InstancedPool(scene, swipeGeometry(), alphaInstancedMaterial({ map: swipeTex, side: THREE.DoubleSide }), 12, true);
    // Mặt bàn bi-a xanh cho R thức 3 - 1 draw call
    const feltTex = makeSoftTexture((ctx, w, h) => {
      ctx.fillStyle = '#083d23';
      ctx.fillRect(0, 0, w, h);
      const g = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w * 0.7);
      g.addColorStop(0, '#13804a');
      g.addColorStop(1, '#0a4d2c');
      ctx.fillStyle = g;
      ctx.fillRect(3, 3, w - 6, h - 6);
      for (let i = 0; i < 260; i++) {
        ctx.fillStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.07})`;
        ctx.fillRect(6 + Math.random() * (w - 12), 6 + Math.random() * (h - 12), 2, 2);
      }
      ctx.fillStyle = '#050505';
      for (const [px, py] of [[w - 8, 8], [w - 8, h - 8]]) {
        ctx.beginPath();
        ctx.arc(px, py, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    }, 128, 128);
    this.felts = new InstancedPool(scene, feltGeometry(), alphaInstancedMaterial({ map: feltTex, side: THREE.DoubleSide }), 4, true);
    this.felts.mesh.renderOrder = 8;

    this.prevHeroes = new Map();
    this.prevMinionHp = new Map();
    this.prevProj = new Map();
    this.seenEffects = new Map();
    this.dustTimer = new Map();
    this.numbers = [];
    this.lastAttack = new Map();
    this._vanished = [];
    this.now = 0;
  }

  setQuality(q) {
    this.quality = q;
  }

  get mult() {
    return this.quality === 'low' ? 0.4 : (this.quality === 'medium' ? 0.7 : 1);
  }

  _n(count) {
    return Math.max(1, Math.round(count * this.mult));
  }

  // ---------- Thư viện hiệu ứng ----------
  burst(x, y, z, color, count, speed, size, life, opts = {}) {
    const n = this._n(count);
    const up = opts.up ?? 0.6;
    const grav = opts.grav ?? 220;
    const color2 = opts.color2 ?? color;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.45 + Math.random() * 0.55);
      const vy = (Math.random() * 0.8 + 0.2) * speed * up;
      this.particles.spawn(
        x + (Math.random() - 0.5) * 4, y + (Math.random() - 0.5) * 4, z + (Math.random() - 0.5) * 4,
        Math.cos(a) * s, vy, Math.sin(a) * s,
        i % 3 === 0 ? color2 : color,
        size * (0.6 + Math.random() * 0.7), life * (0.6 + Math.random() * 0.6),
        grav, opts.drag ?? 2.5, opts.grow ?? 0,
      );
    }
  }

  rise(x, z, radius, color, count, height, size, life) {
    const n = this._n(count);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = radius * Math.sqrt(Math.random());
      this.particles.spawn(
        x + Math.cos(a) * r, 2 + Math.random() * 10, z + Math.sin(a) * r,
        0, height * (0.5 + Math.random() * 0.8), 0,
        color, size * (0.7 + Math.random() * 0.6), life * (0.6 + Math.random() * 0.6), -10, 1.2, 0,
      );
    }
  }

  ring(x, z, color, r0, r1, life, y = 2) {
    this.rings.add({ x, z, y, color: softGlow(color), r0, r1, life });
  }

  beam(x, z, color, radius, height, life) {
    this.beams.add({ x, z, color: softGlow(color), radius, height, life });
  }

  swipe(x, z, angle, color, radius, dir = 1, life = 0.2, y = CHEST_Y) {
    this.swipes.add({ x, z, y, angle, color, radius, dir, life });
  }

  // Bóng gậy bi-a: hiện sau `delay` giây rồi mờ dần, đặt theo góc mặt đất (giống server)
  cueGhost(x, z, angle, len, delay, life, alpha = 0.55, y = 18, off = 0) {
    this.cueGhosts.add({ x, z, y, angle, len, delay, life: delay + life, alpha, off, color: 0xffffff });
  }

  darkSwipe(x, z, angle, radius, dir = 1, life = 0.4, y = 14, alpha = 0.5, color = 0x1c1410) {
    this.darkSwipes.add({ x, z, y, angle, radius, dir, life, alpha, color });
  }

  // Vệt quét bám theo đầu gậy: góc gậy đi từ a0 tới a1 trong dur giây (ease-out bậc pow)
  cueTrail(x, z, a0, a1, radius, dur, pow = 2, y = 14) {
    const dir = a1 >= a0 ? 1 : -1;
    this.darkSwipes.add({ x, z, y, angle: a0, radius, dir, life: dur + 0.14, alpha: 1.0, color: 0x64748b, follow: true, a0, a1, dur, pow });
  }

  // Quét gậy theo cung: n bóng gậy từ góc a0 tới a1, thời gian dur, easing kiểu ease-out
  cueSweep(x, z, a0, a1, len, dur, n, pow = 2, y = 18) {
    for (let k = 0; k < n; k++) {
      const e = k / (n - 1);
      const tk = 1 - Math.pow(1 - e * 0.999, 1 / pow);
      this.cueGhost(x, z, a0 + (a1 - a0) * e, len, dur * tk, 0.2 + (k === n - 1 ? 0.12 : 0), k === n - 1 ? 0.9 : 0.42, y);
    }
  }

  // Chọc gậy thẳng: bóng gậy trượt tới trước
  cueThrust(x, z, a, len, travel, dur, n = 5, y = 20) {
    for (let k = 0; k < n; k++) {
      const e = k / (n - 1);
      this.cueGhost(x, z, a, len, dur * e, 0.18 + (k === n - 1 ? 0.12 : 0), k === n - 1 ? 0.9 : 0.35, y, travel * e);
    }
  }

  // Bụi phấn xanh tối (ít hạt, không chói)
  chalk(x, z, n, speed, y = 18, color = 0x1e3a8a) {
    const m = this._n(n);
    for (let i = 0; i < m; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.6);
      this.particles.spawn(x, y, z, Math.cos(a) * v, 40 + Math.random() * 60, Math.sin(a) * v, color, 5, 0.45, 160, 2.5, 0.8);
    }
  }

  number(x, z, text, color, big = false) {
    if (this.numbers.length > 40) this.numbers.shift();
    this.numbers.push({ x: x + (Math.random() - 0.5) * 22, z, y: 92, text, color, big, t: 0, life: big ? 1.0 : 0.8 });
  }

  // Nổ hạt theo chủ đề vũ khí (dùng cho đánh thường, đạn trúng, đạn bay)
  themed(theme, x, y, z, count, speed, dirAngle = null) {
    const n = this._n(count);
    for (let i = 0; i < n; i++) {
      const a = dirAngle === null ? Math.random() * Math.PI * 2 : dirAngle + (Math.random() - 0.5) * 1.3;
      const sp = speed * (0.4 + Math.random() * 0.6);
      const col = i % 3 === 0 ? theme.color2 : theme.color;
      const vx = Math.cos(a) * sp;
      const vz = Math.sin(a) * sp;
      switch (theme.kind) {
        case 'bubble': // bong bóng chậm, nở to, bay lên
          this.particles.spawn(x, y, z, vx * 0.35, 40 + Math.random() * 50, vz * 0.35, col, 4 + Math.random() * 3, 0.7 + Math.random() * 0.4, -20, 1.5, 1.2);
          break;
        case 'feather': // lông cầu rơi lả tả
          this.particles.spawn(x, y, z, vx * 0.6, 50 + Math.random() * 40, vz * 0.6, col, 4.5, 0.9 + Math.random() * 0.4, 90, 3.5, 0);
          break;
        case 'chalk': // bụi phấn xanh loang rộng
          this.particles.spawn(x, y, z, vx * 0.5, 15 + Math.random() * 20, vz * 0.5, col, 6 + Math.random() * 4, 0.6 + Math.random() * 0.3, 0, 3.0, 1.8);
          break;
        case 'drop': // giọt thuốc rơi nhanh
          this.particles.spawn(x, y, z, vx, 70 + Math.random() * 60, vz, col, 3.5 + Math.random() * 2, 0.45, 420, 1.0, 0);
          break;
        default: // tia lửa
          this.particles.spawn(x, y, z, vx, 40 + Math.random() * 90, vz, col, 3.5 + Math.random() * 3, 0.3 + Math.random() * 0.2, 380, 2.5, 0);
      }
    }
  }

  _heroTheme(h) {
    const cfg = this.config.heroes[h.heroId];
    return PROJ_THEME[cfg && cfg.attackShape] || { color: this._heroColor(h), color2: 0xffffff, kind: 'spark' };
  }

  // Hiệu ứng liên tục khi tướng đang ở trạng thái kỹ năng (đọc cờ trạng thái server gửi)
  // Bách E: gió cuộn xoáy quanh người (mạnh hơn khi đã sẵn sàng lướt)
  _windEmitter(h, dt) {
    const key = h.id + '|wind';
    let acc = (this.dustTimer.get(key) || 0) + dt * (h.windState === 2 ? 70 : 40) * this.mult;
    const y0 = h.airborneHeight || 0;
    while (acc >= 1) {
      acc -= 1;
      const a = this.now * 9 + Math.random() * Math.PI * 2;
      const r = 24 + Math.random() * 8;
      const tang = h.windState === 2 ? 150 : 110;
      this.particles.spawn(
        h.x + Math.cos(a) * r, y0 + 4 + Math.random() * 30, h.y + Math.sin(a) * r,
        -Math.sin(a) * tang + Math.cos(a) * 10, 30 + Math.random() * 30, Math.cos(a) * tang + Math.sin(a) * 10,
        h.windState === 2 ? 0xcbd5e1 : 0x94a3b8, 4.5, 0.4, 0, 1.5, 0.6,
      );
    }
    this.dustTimer.set(key, acc);
  }

  _skillEmitters(h, p, dt) {
    const rnd = Math.random;
    const hand = { x: h.x + Math.cos(h.aimAngle) * 16, z: h.y + Math.sin(h.aimAngle) * 16 };
    const y0 = h.airborneHeight || 0;
    const rate = this.mult;
    // Kiên E - Chidori: tia sét xanh trắng lách tách quanh tay
    if (h.chidoriCharge || h.chidoriDash) {
      const n = Math.ceil((h.chidoriDash ? 4 : 3) * rate);
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2;
        const sp = 120 + rnd() * 160;
        this.particles.spawn(hand.x, 26 + y0, hand.z, Math.cos(a) * sp, (rnd() - 0.3) * sp, Math.sin(a) * sp,
          rnd() < 0.5 ? 0xbfdbfe : 0xffffff, 3 + rnd() * 2.5, 0.09 + rnd() * 0.08, 0, 6, 0);
      }
      if (h.chidoriDash) {
        this.particles.spawn(h.x, 22, h.y, 0, 0, 0, 0x60a5fa, 12, 0.22, 0, 0, -0.5);
      }
    }
    if (!p.chidoriDash && h.chidoriDash) {
      this.ring(h.x, h.y, 0x93c5fd, 10, 60, 0.3);
    }
    // Kiên R - Susanoo: lửa tím bốc lên quanh thân
    if (h.susanoo && rnd() < 0.9 * rate) {
      const a = rnd() * Math.PI * 2;
      const r = 26 + rnd() * 18;
      this.particles.spawn(h.x + Math.cos(a) * r, 6 + rnd() * 30, h.y + Math.sin(a) * r, 0, 70 + rnd() * 60, 0,
        rnd() < 0.7 ? 0x9333ea : 0x60a5fa, 7 + rnd() * 5, 0.6 + rnd() * 0.3, -30, 1.0, -0.4);
    }
    // (lúc bật: vòng và cột tím do hiệu ứng 'indra' server gửi, không vẽ thêm lần nữa ở đây)
    // Amaterasu: lửa đen đỏ cháy trên người bị dính
    if (h.amaterasu && rnd() < 0.8 * rate) {
      const a = rnd() * Math.PI * 2;
      this.particles.spawn(h.x + Math.cos(a) * 12, 10 + rnd() * 26, h.y + Math.sin(a) * 12, 0, 50 + rnd() * 40, 0,
        rnd() < 0.6 ? 0xdc2626 : 0x7f1d1d, 6 + rnd() * 4, 0.45, -20, 1.5, -0.3);
    }
    // Kiên Q - Thuấn Di: ẩn thân để lại làn khói
    if (!p.stealth && h.stealth) {
      this.burst(p.x, 20, p.y, 0x94a3b8, 22, 90, 10, 0.6, { up: 0.6, grav: -30, drag: 3, grow: 1.4 });
    }
    // The Anh E - SH 2022: khói pô phía sau + vệt tốc độ
    if (h.shRide && h.anim === 'walk' && rnd() < 0.7 * rate) {
      const back = h.aimAngle + Math.PI;
      this.particles.spawn(h.x + Math.cos(back) * 34, 10, h.y + Math.sin(back) * 34,
        Math.cos(back) * 40, 20, Math.sin(back) * 40, 0x94a3b8, 7, 0.5, -15, 2.5, 1.6);
    }
    if (!p.shRide && h.shRide) {
      this.ring(h.x, h.y, 0xb91c1c, 10, 70, 0.35);
    }
    if (p.shSpin && !h.shSpin) {
      // Xoay đáp đất: sóng bụi + choáng
      this.ring(h.x, h.y, 0xfb923c, 15, 110, 0.45);
      this.burst(h.x, 6, h.y, 0xd6d3d1, 24, 200, 8, 0.5, { up: 0.3, grav: 120, grow: 1.2 });
    }
    // The Anh R - Ôm Ném: năng lượng cam hút vào tâm
    if (h.rCharge > 0) {
      const rad = h.rChargeRadius || 135;
      const n = Math.ceil(2 * rate);
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2;
        const life = 0.35;
        this.particles.spawn(h.x + Math.cos(a) * rad, 6, h.y + Math.sin(a) * rad,
          -Math.cos(a) * rad / life, 20, -Math.sin(a) * rad / life, 0xfb923c, 6, life, 0, 0, -0.5);
      }
    }
    if (p.rCharge > 0 && !(h.rCharge > 0)) {
      this.ring(h.x, h.y, 0xf97316, 20, (h.rChargeRadius || 135) * 1.1, 0.4);
      this.burst(h.x, 20, h.y, 0xfdba74, 26, 260, 8, 0.5, { up: 0.9 });
    }
    // Dũng Q - Gậy Công An: chớp đèn xanh đỏ
    if (!p.baton && h.baton) {
      this.burst(h.x, 50, h.y, 0xef4444, 10, 120, 8, 0.45, { up: 0.2, grav: 0, color2: 0x3b82f6 });
      this.burst(h.x, 50, h.y, 0x3b82f6, 10, 120, 8, 0.45, { up: 0.2, grav: 0 });
    }
    // Dũng E - tụ lực ném xích: tia lửa thép
    if (h.chainCharge && rnd() < rate) {
      this.themed(PROJ_THEME.handcuffs, hand.x, 26, hand.z, 2, 120);
    }
    // Minh E - Bước Nhảy Cấp Cứu: vệt xanh y tế trên không
    if (h.minhJump) {
      this.particles.spawn(h.x, 20 + y0, h.y, 0, -10, 0, rnd() < 0.5 ? 0x7dd3fc : 0x4ade80, 8, 0.4, 0, 0, -0.4);
    }
    // Bị choáng: sao vàng xoay trên đầu
    if (h.stunned && rnd() < 0.6 * rate) {
      const a = this.now * 9 + rnd() * 0.4;
      this.particles.spawn(h.x + Math.cos(a) * 14, 66 + y0, h.y + Math.sin(a) * 14, -Math.sin(a) * 60, 0, Math.cos(a) * 60,
        0xfde047, 5, 0.3, 0, 0, 0);
    }
  }

  // ---------- Theo dõi trạng thái ----------
  _heroColor(h) {
    return FX_COLORS[h.heroId] ?? TEAM_COLORS[h.team] ?? 0xffffff;
  }

  _isMelee(h) {
    const cfg = this.config.heroes[h.heroId];
    return cfg ? (cfg.attackRange || 0) <= 180 : false;
  }

  _trackHeroes(state, myId, heroMeshes, dt) {
    const prev = this.prevHeroes;
    const seen = new Set();
    for (const h of state.heroes) {
      seen.add(h.id);
      const p = prev.get(h.id);
      const mesh = heroMeshes.get(h.id);
      if (p) {
        const teamCol = TEAM_COLORS[h.team] || 0xffffff;
        const heroCol = this._heroColor(h);
        if (p.alive && !h.alive) {
          // Gục ngã: bùng nổ hạt + sóng
          this.burst(p.x, CHEST_Y, p.y, teamCol, 46, 260, 9, 0.9, { color2: 0xffffff, up: 1.1 });
          this.ring(p.x, p.y, teamCol, 10, 120, 0.6);
          this.ring(p.x, p.y, 0xffffff, 6, 70, 0.35);
        } else if (!p.alive && h.alive) {
          // Hồi sinh tại bệ
          this.beam(h.x, h.y, teamCol, 34, 260, 0.9);
          this.ring(h.x, h.y, teamCol, 70, 10, 0.55);
          this.rise(h.x, h.y, 34, teamCol, 26, 160, 7, 0.9);
        }
        if (h.alive && p.alive) {
          const dmg = p.hp - h.hp;
          if (dmg >= 1) {
            const big = dmg >= h.maxHp * 0.12;
            const theme = this._hitTheme(h, state);
            if (theme) this.themed(theme, h.x, CHEST_Y, h.y, Math.min(16, 6 + dmg / 20), big ? 220 : 160);
            else this.burst(h.x, CHEST_Y, h.y, big ? 0xfff7ed : 0xfdba74, Math.min(16, 5 + dmg / 20), big ? 230 : 160, big ? 8 : 6, 0.45, { color2: 0xffffff, up: 0.8, grav: 380 });
            if (mesh) flashHero(mesh, big ? 1 : 0.7, h.id === myId ? 0xff6b6b : 0xffffff);
            this.number(h.x, h.y, String(Math.round(dmg)), h.id === myId ? '#f87171' : (big ? '#fde047' : '#ffffff'), big);
          } else if (dmg <= -25) {
            this.rise(h.x, h.y, 22, HEAL, 8, 90, 6, 0.8);
            this.number(h.x, h.y, '+' + Math.round(-dmg), '#4ade80', false);
          }
          if (h.level > p.level) {
            // cột sáng và hạt do hiệu ứng 'levelup' server gửi
            this.ring(h.x, h.y, GOLD, 8, 100, 0.7);
            if (mesh) flashHero(mesh, 0.9, GOLD);
            this.number(h.x, h.y, 'LEVEL UP!', '#fde68a', true);
          }
          const attacking = h.anim === 'attack';
          const startedAttack = attacking && (p.anim !== 'attack' || p.combo !== h.combo);
          if (startedAttack) {
            this.lastAttack.set(h.id, this.now);
            this._attackFx(h, heroCol);
          }
          // Đạt Trịnh, Minh Anh, Đăng, Vanh, Kai có hiệu ứng riêng cho từng chiêu -> bỏ vầng sáng chung khi tung chiêu
          // Lúc bật Susanoo cũng bỏ, vì chiêu đã có vòng và cột tím riêng
          if (h.anim === 'skill' && p.anim !== 'skill' && !(h.susanoo && !p.susanoo) && h.heroId !== 'dat_trinh' && h.heroId !== 'minh_anh' && h.heroId !== 'dang' && h.heroId !== 'vanh' && h.heroId !== 'kai') {
            this.ring(h.x, h.y, heroCol, 12, 75, 0.45);
            this.rise(h.x, h.y, 26, heroCol, 16, 170, 6, 0.6);
            this.beam(h.x, h.y, heroCol, 24, 110, 0.35);
            if (mesh) flashHero(mesh, 0.45, heroCol);
          }
          this._skillEmitters(h, p, dt);
          if (h.windState) this._windEmitter(h, dt);
          // Bụi chân khi chạy
          if (h.anim === 'walk' && this.quality !== 'low' && !h.stealth && !h.inBush && (h.airborneHeight || 0) < 2) {
            const t = (this.dustTimer.get(h.id) || 0) - dt;
            if (t <= 0) {
              const back = h.aimAngle + Math.PI;
              this.particles.spawn(
                h.x + Math.cos(back) * 8 + (Math.random() - 0.5) * 8, 3, h.y + Math.sin(back) * 8 + (Math.random() - 0.5) * 8,
                Math.cos(back) * 18, 14, Math.sin(back) * 18,
                0x64748b, 7, 0.45, 0, 2.0, 1.6,
              );
              this.dustTimer.set(h.id, 0.16);
            } else {
              this.dustTimer.set(h.id, t);
            }
          }
        }
      }
      prev.set(h.id, {
        x: h.x, y: h.y, hp: h.hp, level: h.level, alive: h.alive, anim: h.anim, combo: h.combo,
        chidoriDash: h.chidoriDash, susanoo: h.susanoo, stealth: h.stealth, shRide: h.shRide, shSpin: h.shSpin,
        rCharge: h.rCharge, baton: h.baton,
      });
    }
    for (const id of prev.keys()) if (!seen.has(id)) prev.delete(id);
  }

  // Đánh thường: mỗi tướng một kiểu theo vũ khí thật của mình
  _attackFx(h, heroCol) {
    const ca = Math.cos(h.aimAngle);
    const sa = Math.sin(h.aimAngle);
    const fx = h.x + ca * 28;
    const fz = h.y + sa * 28;
    const theme = this._heroTheme(h);
    const dir = (h.combo || 0) % 2 ? -1 : 1;
    switch (h.heroId) {
      case 'kien': // vệt kiếm tím, Susanoo thì to hơn và có lửa Amaterasu
        this.swipe(h.x, h.y, h.aimAngle, 0x9333ea, h.susanoo ? 92 : 66, dir, 0.22);
        if (h.susanoo) this.themed(PROJ_THEME.slash_arc, fx, CHEST_Y, fz, 6, 140, h.aimAngle);
        break;
      case 'dung':
        if (h.baton) { // gậy công an vung hình quạt
          this.swipe(h.x, h.y, h.aimAngle, 0xe2e8f0, 70, dir, 0.2);
        } else { // chớp đầu nòng + vỏ đạn văng ngang
          this.particles.spawn(h.x + ca * 34, 30, h.y + sa * 34, ca * 40, 0, sa * 40, 0xfff7c2, 16, 0.08, 0, 0, 0);
          this.themed(theme, h.x + ca * 34, 30, h.y + sa * 34, 4, 160, h.aimAngle);
          this.particles.spawn(h.x - sa * 8, 32, h.y + ca * 8, -sa * 90, 90, ca * 90, 0xeab308, 3, 0.5, 520, 0.5, 0);
        }
        break;
      case 'the_anh': // bật nhảy ném bóng: bụi chân + tia cam
        this.burst(h.x, 4, h.y, 0xd6d3d1, 6, 60, 6, 0.35, { up: 0.2, grav: 30, grow: 1 });
        this.themed(theme, fx, CHEST_Y + 6, fz, 4, 90, h.aimAngle);
        break;
      case 'dat_trinh': // thọc cơ: phấn xanh bay ở đầu cơ
        this.themed(theme, h.x + ca * 40, 24, h.y + sa * 40, 7, 70, h.aimAngle);
        break;
      default:
        if (this._isMelee(h)) this.swipe(h.x, h.y, h.aimAngle, heroCol, 62, dir, 0.22);
        this.themed(theme, fx, CHEST_Y + 2, fz, 6, 100, h.aimAngle);
    }
  }

  // Đoán nguồn sát thương để tô màu tia trúng đòn đúng vũ khí gây ra nó
  _hitTheme(h, state) {
    let best = null;
    let bestD = 70 * 70;
    for (const v of this._vanished) {
      const d = (v.x - h.x) ** 2 + (v.y - h.y) ** 2;
      if (d < bestD) { bestD = d; best = v.theme; }
    }
    if (best) return best;
    for (const o of state.heroes) {
      if (o.team === h.team || !o.alive) continue;
      const t = this.lastAttack.get(o.id);
      if (t === undefined || this.now - t > 0.5) continue;
      const cfg = this.config.heroes[o.heroId];
      const range = (cfg && cfg.attackRange) || 150;
      if ((o.x - h.x) ** 2 + (o.y - h.y) ** 2 <= (range + 60) ** 2) return this._heroTheme(o);
    }
    return null;
  }

  _trackMinions(state) {
    const prev = this.prevMinionHp;
    const seen = new Set();
    let budget = 6;
    for (const m of state.minions) {
      seen.add(m.id);
      const old = prev.get(m.id);
      if (old !== undefined && old - m.hp >= 1 && budget > 0) {
        budget--;
        this.burst(m.x, 14, m.y, 0xfed7aa, 4, 110, 4.5, 0.3, { up: 0.7, grav: 320 });
      }
      prev.set(m.id, m.hp);
    }
    for (const [id] of prev) {
      if (!seen.has(id)) prev.delete(id);
    }
  }

  _trackProjectiles(state) {
    const prev = this.prevProj;
    const seen = new Set();
    for (const p of state.projectiles) {
      if (p.id === undefined || p.shape === 'chain') continue;
      seen.add(p.id);
      const old = prev.get(p.id);
      let col = 0xffffff;
      if (p.color && p.color[0] === '#') {
        col = parseInt(p.color.slice(1, 7), 16);
        // Màu quá tối (vd. đen) không thấy được với additive -> nâng sáng
        _c2.setHex(col);
        if (_c2.r + _c2.g + _c2.b < 0.6) col = 0xc084fc;
      }
      const theme = PROJ_THEME[p.shape] || { color: col, color2: 0xffffff, kind: 'spark' };
      if (theme.kind === 'bubble' || theme.kind === 'feather') col = theme.color;
      if (old && (theme.kind === 'bubble' || theme.kind === 'feather') && Math.random() < 0.35) {
        // bình hóa chất sủi bọt / cầu lông rụng lông trên đường bay
        this.themed(theme, p.x, 26, p.y, 1, 30);
      }
      if (old) {
        const dx = p.x - old.x;
        const dz = p.y - old.y;
        const d = Math.hypot(dx, dz);
        const steps = this.quality === 'low' ? 0 : Math.min(3, Math.max(1, Math.floor(d / 14)));
        for (let s = 0; s < steps; s++) {
          const t = s / steps;
          this.particles.spawn(
            old.x + dx * t + (Math.random() - 0.5) * 3, 26 + (Math.random() - 0.5) * 3, old.y + dz * t + (Math.random() - 0.5) * 3,
            0, 6, 0, col, Math.min(9, 3 + (p.r || 6) * 0.35), 0.26, 0, 3, -0.4,
          );
        }
      }
      prev.set(p.id, { x: p.x, y: p.y, color: col, theme });
    }
    for (const [id, old] of prev) {
      if (!seen.has(id)) {
        // Đạn biến mất (trúng mục tiêu/hết tầm) -> nổ theo chủ đề vũ khí
        this.themed(old.theme, old.x, 26, old.y, 6, 130);
        this._vanished.push(old);
        prev.delete(id);
      }
    }
  }

  _trackEffects(state) {
    const now = this.now;
    for (const e of state.effects) {
      const maxTtl = e.maxTtl || e.ttl;
      if (e.ttl < maxTtl - 0.15) continue; // chỉ hiệu ứng mới sinh
      const key = `${e.type}|${Math.round(e.x)}|${Math.round(e.y)}|${maxTtl}`;
      // Gia hạn khi còn thấy hiệu ứng; hết hạn thì lần sau cùng chỗ (vd. nhịp hồi máu mỗi giây) vẫn được vẽ
      const known = this.seenEffects.get(key) > now;
      this.seenEffects.set(key, now + 0.25);
      if (known) continue;
      this._spawnServerEffect(e);
    }
    if (this.seenEffects.size > 64) {
      for (const [k, exp] of this.seenEffects) if (exp < now) this.seenEffects.delete(k);
    }
  }

  _spawnServerEffect(e) {
    // chiêu Minh Anh, Đăng, Vanh, Kai do minhAnhAssets.js, dangAssets.js, vanhAssets.js, kaiAssets.js vẽ
    if (e.type && /^(ma|dang|vanh|kai)_/.test(e.type)) return;
    let col = 0xffffff;
    if (e.color && e.color[0] === '#') col = parseInt(e.color.slice(1, 7), 16);
    _c2.setHex(col);
    if (_c2.r + _c2.g + _c2.b < 0.6) col = 0x9333ea;
    const r = e.radius || 30;
    switch (e.type) {
      case 'explosion':
        this.ring(e.x, e.y, col, r * 0.2, r * 1.15, 0.45);
        this.burst(e.x, 12, e.y, col, 10 + Math.min(26, r / 5), r * 2.4, 8, 0.6, { color2: 0xfff7ed, up: 0.9, grav: 300 });
        break;
      case 'flash':
        this.ring(e.x, e.y, col, 4, r * 1.6, 0.3);
        this.burst(e.x, CHEST_Y, e.y, col, 12, 140, 6, 0.4, { color2: 0xffffff, up: 0.5, grav: 0 });
        break;
      case 'freeze':
        this.ring(e.x, e.y, 0x7dd3fc, r * 0.75, r * 1.35, 0.28, CHEST_Y * 0.35);
        this.burst(e.x, CHEST_Y * 0.35, e.y, 0xbae6fd, 10, 95, 5, 0.24, { color2: 0xffffff, up: 0.25, grav: 0 });
        break;
      case 'heal_pulse':
        this.ring(e.x, e.y, HEAL, r * 0.4, r * 1.3, 0.5);
        this.rise(e.x, e.y, r * 0.8, col, 12, 110, 6, 0.8);
        break;
      case 'shield':
        this.ring(e.x, e.y, col, r * 1.3, r * 0.6, 0.4, CHEST_Y * 0.4);
        this.rise(e.x, e.y, r, col, 12, 120, 6, 0.6);
        break;
      case 'slash':
        this.swipe(e.x, e.y, e.angle || 0, col, r * 0.9, 1, 0.26, 20);
        this.burst(e.x, 20, e.y, col, 10, 180, 6, 0.4, { up: 0.5 });
        break;
      case 'levelup':
        this.beam(e.x, e.y, col, r * 0.7, 200, 0.8);
        this.rise(e.x, e.y, r * 0.7, col, 20, 160, 7, 0.9);
        break;
      case 'baton_fan': {
        const n = this._n(14);
        for (let i = 0; i < n; i++) {
          const a = (e.angle || 0) + (Math.random() - 0.5) * 2.4;
          const s = r * (1.6 + Math.random() * 1.4);
          this.particles.spawn(e.x, 20, e.y, Math.cos(a) * s, 30, Math.sin(a) * s, col, 6, 0.35, 0, 3, 0);
        }
        break;
      }
      // ----- Đạt Trịnh -----
      case 'cue_spin': {
        // Q: gậy quét trọn 1 vòng (theo nhịp xoay người 0.36s), vệt khói tối + bụi phấn
        // Chỉ 1 vệt tối bám theo đầu gậy, cùng nhịp xoay người (0.36s, ease-out bậc 2)
        const a0 = e.angle || 0;
        this.cueTrail(e.x, e.y, a0, a0 - Math.PI * 2, r, 0.36, 2, 40);
        break;
      }
      case 'cue_fan': {
        // R thức 1: gậy khổng lồ vụt ngang từ trái sang phải qua vùng quạt
        // Vệt tối bám theo cây gậy hóa to, cùng nhịp vụt người (0.3s, ease-out bậc 3)
        const a = e.angle || 0;
        this.cueTrail(e.x, e.y, a - 1.15, a + 1.15, r, 0.3, 3, 38);
        break;
      }
      case 'cue_thrust': {
        // R thức 2 (dài) / E (ngắn): cây gậy chọc thẳng tới trước
        const a = e.angle || 0;
        const len = r > 120 ? 130 : 90;
        const travel = r > 120 ? r - len : 22;
        this.cueThrust(e.x, e.y, a, len, travel, r > 120 ? 0.22 : 0.12, r > 120 ? 7 : 4);
        if (r > 120) this.chalk(e.x + Math.cos(a) * r, e.y + Math.sin(a) * r, 8, 110, 20);
        break;
      }
      case 'cue_felt':
        // R thức 3: trải mặt bàn bi-a xanh hình tứ giác về phía trước
        this.felts.add({ x: e.x, z: e.y, angle: e.angle || 0, len: r, life: e.maxTtl || 1.05, color: 0xffffff });
        break;
      case 'cue_shot': {
        // R thức 3: cú chọc ra 5 viên bi
        const a = e.angle || 0;
        this.cueThrust(e.x, e.y, a, r, 26, 0.1, 4, 14);
        this.chalk(e.x + Math.cos(a) * (r + 20), e.y + Math.sin(a) * (r + 20), 6, 90, 12, 0x334155);
        break;
      }
      case 'cue_hit':
        this.chalk(e.x, e.y, 6, 90, 20, 0x334155);
        break;
      // ----- Bách -----
      case 'bach_eye_burst': {
        // Q: con mắt nổ tung, sóng hư không tím tối lan ra vùng làm mù
        this.ring(e.x, e.y, 0x7e22ce, r * 0.15, r * 1.05, 0.5);
        this.ring(e.x, e.y, 0x3b0764, r * 0.5, r * 0.95, 0.6);
        this.darkSwipe(e.x, e.y, Math.random() * 6.28, r * 0.9, 1, 0.5, 8, 0.45, 0x1e0b33);
        this.darkSwipe(e.x, e.y, Math.random() * 6.28, r * 0.9, -1, 0.5, 8, 0.45, 0x1e0b33);
        const n = this._n(26);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + Math.random() * 0.2;
          const v = r * (1.6 + Math.random() * 0.8);
          this.particles.spawn(e.x, 24, e.y, Math.cos(a) * v, 40 + Math.random() * 60, Math.sin(a) * v,
            i % 4 ? 0x581c87 : 0xd946ef, i % 4 ? 8 : 5, 0.5, 60, 2.2, 0.8);
        }
        break;
      }
      case 'bach_dash': {
        // E lần 2: vệt gió theo đường lướt
        const a = e.angle || 0;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const n = this._n(18);
        for (let i = 0; i < n; i++) {
          const d = (i / n) * r;
          const side = (Math.random() - 0.5) * 26;
          this.particles.spawn(e.x + ca * d - sa * side, 8 + Math.random() * 26, e.y + sa * d + ca * side,
            -ca * 120, 10, -sa * 120, i % 3 ? 0x94a3b8 : 0xe2e8f0, 5, 0.35, 0, 3, 1.2);
        }
        this.ring(e.x, e.y, 0x64748b, 8, 40, 0.3);
        break;
      }
      case 'bach_kunai_hit':
        this.burst(e.x, 26, e.y, 0xcbd5e1, 6, 140, 4, 0.25, { up: 0.3, grav: 200, color2: 0x64748b });
        break;
      case 'bach_kunai_ready':
        this.ring(e.x, e.y, 0x334155, 10, 55, 0.35);
        break;
      case 'eight_tp':
        this.burst(e.x, 24, e.y, 0x3b0764, 8, 90, 6, 0.35, { up: 0.5, grav: 0 });
        break;
      case 'eight_burst':
        // E lần 2: chỉ 1 vòng tròn vùng sát thương quanh Đạt Trịnh
        this.ring(e.x, e.y, 0x6d28d9, r * 0.25, r * 1.05, 0.35);
        this.burst(e.x, 10, e.y, 0x4c1d95, 6, r * 2, 4, 0.3, { up: 0.3, grav: 200 });
        break;
      case 'indra_warn':
        this.ring(e.x, e.y, col, r * 0.1, r, 0.5);
        break;
      case 'healing_aura':
        // The persistent zone is drawn by the renderer; skip the extra bright expanding ring.
        break;
      case 'minh_landing':
        this.ring(e.x, e.y, col, r * 0.2, r * 1.1, 0.5);
        this.burst(e.x, 8, e.y, 0xe0f2fe, 18, r * 2.2, 7, 0.5, { up: 0.35, grav: 200 });
        break;
      default:
        // indra / chidori / clone / amaterasu...
        this.ring(e.x, e.y, col, r * 0.15, r * 1.2, 0.5);
        this.burst(e.x, 18, e.y, col, 18, r * 2.6, 7, 0.55, { color2: 0xffffff, up: 0.8, grav: 160 });
        if (r >= 100) this.beam(e.x, e.y, col, r * 0.35, 240, 0.5);
        break;
    }
  }

  update(state, myId, heroMeshes, dt, camera, renderer) {
    this.now += dt;
    if (dt > 0) {
      this._vanished.length = 0;
      this._trackProjectiles(state);
      this._trackHeroes(state, myId, heroMeshes, dt);
      this._trackMinions(state);
      this._trackEffects(state);
    }

    const fovRad = (camera.fov * Math.PI) / 180;
    this.particles.material.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(fovRad / 2));
    this.particles.update(dt);

    this.rings.update(dt, (it, t, i, mesh) => {
      const e = 1 - Math.pow(1 - t, 3);
      const r = it.r0 + (it.r1 - it.r0) * e;
      _p.set(it.x, it.y, it.z);
      _s.set(r, 1, r);
      _m.compose(_p, _q.identity(), _s);
      mesh.setMatrixAt(i, _m);
      _c.copy(it.color).multiplyScalar((1 - t) * 0.9);
      mesh.setColorAt(i, _c);
    });
    this.beams.update(dt, (it, t, i, mesh) => {
      const grow = Math.min(1, t * 6);
      const r = it.radius * (1 - t * 0.55);
      _p.set(it.x, 0, it.z);
      _e.set(0, this.now * 2.5, 0);
      _q.setFromEuler(_e);
      _s.set(r, it.height * grow, r);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);
      _c.copy(it.color).multiplyScalar(t < 0.2 ? 0.75 : 0.75 * (1 - (t - 0.2) / 0.8));
      mesh.setColorAt(i, _c);
    });
    this.swipes.update(dt, (it, t, i, mesh) => {
      const e = 1 - Math.pow(1 - t, 2);
      _p.set(it.x, it.y, it.z);
      // xoay vệt chém theo hướng ngắm, quét qua 0.9 rad trong suốt thời gian sống
      _e.set(0.18 * it.dir, -(it.angle + it.dir * (0.45 - e * 0.9)), 0, 'YXZ');
      _q.setFromEuler(_e);
      const r = it.radius * (0.85 + e * 0.25);
      _s.set(r, r, r * it.dir);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);
      _c.copy(it.color).multiplyScalar(1.3 * (1 - t * t));
      mesh.setColorAt(i, _c);
    });

    const ga = this.cueGhosts.alphaAttr.array;
    this.cueGhosts.update(dt, (it, t, i, mesh) => {
      const lt = it.t - it.delay;
      const show = lt >= 0;
      const k = show ? lt / Math.max(0.01, it.life - it.delay) : 0;
      const L = show ? it.len : 0.0001;
      _p.set(it.x + Math.cos(it.angle) * it.off, it.y, it.z + Math.sin(it.angle) * it.off);
      _e.set(0, -it.angle, 0, 'YXZ');
      _q.setFromEuler(_e);
      _s.set(L, L, L);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);
      mesh.setColorAt(i, it.color);
      ga[i] = show ? it.alpha * (1 - k) * (1 - k * 0.5) : 0;
    });
    const da = this.darkSwipes.alphaAttr.array;
    this.darkSwipes.update(dt, (it, t, i, mesh) => {
      if (it.follow) {
        // đầu vệt (mép sáng của texture, lệch 1.2 rad so với tâm cung) trùng góc cây gậy hiện tại
        const k = Math.min(1, it.t / it.dur);
        const c = it.a0 + (it.a1 - it.a0) * (1 - Math.pow(1 - k, it.pow));
        _p.set(it.x, it.y, it.z);
        _e.set(0, -(c - it.dir * 1.2), 0, 'YXZ');
        _q.setFromEuler(_e);
        _s.set(it.radius, it.radius, it.radius * it.dir);
        _m.compose(_p, _q, _s);
        mesh.setMatrixAt(i, _m);
        mesh.setColorAt(i, it.color);
        da[i] = it.alpha * Math.min(1, it.t * 25) * Math.min(1, (it.life - it.t) / 0.14);
        return;
      }
      const e = 1 - Math.pow(1 - t, 2);
      _p.set(it.x, it.y, it.z);
      _e.set(0, -(it.angle + it.dir * (e * 0.35 - 0.2)), 0, 'YXZ');
      _q.setFromEuler(_e);
      const r = it.radius * (0.9 + e * 0.15);
      _s.set(r, r, r * it.dir);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);
      mesh.setColorAt(i, it.color);
      da[i] = it.alpha * Math.min(1, t * 8) * (1 - t);
    });
    const fa = this.felts.alphaAttr.array;
    this.felts.update(dt, (it, t, i, mesh) => {
      const fadeIn = Math.min(1, it.t / 0.08);
      const fadeOut = Math.min(1, (it.life - it.t) / 0.25);
      _p.set(it.x, 1.2, it.z);
      _e.set(0, -it.angle, 0, 'YXZ');
      _q.setFromEuler(_e);
      _s.set(it.len, 1, it.len);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);
      mesh.setColorAt(i, it.color);
      fa[i] = 0.82 * fadeIn * fadeOut;
    });

    // Số sát thương
    const nums = this.numbers;
    let w = 0;
    for (let i = 0; i < nums.length; i++) {
      const n = nums[i];
      n.t += dt;
      if (n.t < n.life) nums[w++] = n;
    }
    nums.length = w;
  }

  // Vẽ số sát thương lên canvas HUD 2D (đã có sẵn, không thêm draw call WebGL)
  drawHud(ctx, worldToScreen) {
    if (!this.numbers.length) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(2,6,23,0.85)';
    for (const n of this.numbers) {
      const t = n.t / n.life;
      const sp = worldToScreen(n.x, n.y + t * 40, n.z);
      if (!sp) continue;
      const pop = t < 0.15 ? 1 + (0.15 - t) * 4 : 1;
      const size = (n.big ? 20 : 15) * pop;
      ctx.globalAlpha = t > 0.6 ? (1 - t) / 0.4 : 1;
      ctx.font = `900 ${size.toFixed(0)}px system-ui, sans-serif`;
      ctx.strokeText(n.text, sp.x, sp.y);
      ctx.fillStyle = n.color;
      ctx.fillText(n.text, sp.x, sp.y);
    }
    ctx.restore();
  }
}
