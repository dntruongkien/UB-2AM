import * as THREE from '../vendor/three.module.min.js';
import { dress, applyLook } from './human.js';
import { sanitizeCustom, getShoeStyle, getRacketModel, contrastInk } from './custom.js';

// Vận động viên dựng bằng hình khối, tay chân tính bằng IK hai khớp để mặt vợt chạm đúng quả cầu.
// Hệ trục riêng của người: -z là hướng về lưới, +x là bên tay phải (tay cầm vợt).

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const UPPER = 0.31, FORE = 0.29, THIGH = 0.46, SHIN = 0.46, RACKET = 0.52;
const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

export function elbow(a, b, l1, l2, pole) {
  const d = b.clone().sub(a);
  let len = d.length();
  const max = l1 + l2 - 0.004;
  if (len > max) { b.copy(a).addScaledVector(d, max / len); len = max; }
  d.normalize();
  const c = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
  const h = Math.sqrt(Math.max(0, l1 * l1 - c * c));
  const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  return a.clone().addScaledVector(d, c).addScaledVector(side, h);
}

function limb(r1, r2, mat) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, 1, 12), mat);
  m.castShadow = true;
  return m;
}
export function place(mesh, a, b) {
  const d = b.clone().sub(a), l = d.length() || 0.001;
  mesh.position.copy(a).addScaledVector(d, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, d.divideScalar(l));
  mesh.scale.set(1, l, 1);
}
function ball(r, mat) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat);
  m.castShadow = true;
  return m;
}

// ---------- Vẽ áo đấu lên canvas (u=0/1024 là mặt trước, u=512 là lưng áo) ----------
function paintJersey(g, { shirt, trim, pattern, name, number }) {
  const W = 1024, H = 512;
  const ink = contrastInk(shirt);
  g.fillStyle = shirt;
  g.fillRect(0, 0, W, H);

  if (pattern === 'classic') {
    // Hai sườn áo cổ điển + viền cổ
    g.fillStyle = trim;
    for (const x of [0, 512]) {
      g.beginPath();
      g.moveTo(x + 205, H); g.lineTo(x + 307, H);
      g.lineTo(x + 268, 130); g.lineTo(x + 244, 130);
      g.closePath(); g.fill();
    }
    g.fillRect(0, 0, W, 38);
    // Vạch ngực nhẹ mặt trước
    g.globalAlpha = 0.25;
    g.fillRect(0, 140, 140, 18); g.fillRect(W - 140, 140, 140, 18);
    g.globalAlpha = 1;
  } else if (pattern === 'chevron') {
    // Chữ V năng động trước ngực và sau vai
    g.fillStyle = trim;
    g.fillRect(0, 0, W, 34);
    // Mặt trước (bọc quanh x=0 và x=1024)
    for (const cx of [0, W]) {
      g.beginPath();
      g.moveTo(cx - 260, 135); g.lineTo(cx, 275); g.lineTo(cx + 260, 135);
      g.lineTo(cx + 260, 200); g.lineTo(cx, 340); g.lineTo(cx - 260, 200);
      g.closePath(); g.fill();
      g.globalAlpha = 0.35;
      g.beginPath();
      g.moveTo(cx - 220, 235); g.lineTo(cx, 355); g.lineTo(cx + 220, 235);
      g.lineTo(cx + 220, 260); g.lineTo(cx, 380); g.lineTo(cx - 220, 260);
      g.closePath(); g.fill();
      g.globalAlpha = 1;
    }
    // Viền sườn nhỏ
    g.fillRect(240, 160, 32, H - 160);
    g.fillRect(752, 160, 32, H - 160);
  } else if (pattern === 'stripe') {
    // Sọc chéo thể thao mặt trước + viền vai
    g.fillStyle = trim;
    g.fillRect(0, 0, W, 34);
    for (const off of [-W, 0, W]) {
      g.beginPath();
      g.moveTo(off - 140, 70); g.lineTo(off - 55, 70);
      g.lineTo(off + 190, H); g.lineTo(off + 105, H);
      g.closePath(); g.fill();
      g.globalAlpha = 0.4;
      g.beginPath();
      g.moveTo(off - 30, 70); g.lineTo(off + 8, 70);
      g.lineTo(off + 253, H); g.lineTo(off + 215, H);
      g.closePath(); g.fill();
      g.globalAlpha = 1;
    }
    g.fillRect(0, H - 24, W, 24);
  } else if (pattern === 'gradient') {
    // Chuyển sắc pro từ vai xuống thân
    const grad = g.createLinearGradient(0, 50, 0, H);
    grad.addColorStop(0, shirt);
    grad.addColorStop(0.62, shirt);
    grad.addColorStop(1, trim);
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    g.fillStyle = trim;
    g.fillRect(0, 0, W, 42);
    // Họa tiết lưới chéo mờ ở gấu áo
    g.globalAlpha = 0.16;
    g.fillStyle = ink;
    for (let x = 0; x < W; x += 44) {
      g.fillRect(x, H - 110, 14, 110);
    }
    g.globalAlpha = 1;
  } else if (pattern === 'pro') {
    // Áo đấu trường: mảng vai + sọc hình học + viền sắc nét
    g.fillStyle = trim;
    g.fillRect(0, 0, W, 72);
    for (const cx of [0, W]) {
      g.beginPath();
      g.moveTo(cx - 210, 72); g.lineTo(cx + 210, 72);
      g.lineTo(cx + 150, 155); g.lineTo(cx - 150, 155);
      g.closePath(); g.fill();
    }
    // Hai vạch sườn đôi
    for (const sx of [232, 742]) {
      g.fillRect(sx, 110, 22, H - 110);
      g.fillRect(sx + 32, 160, 12, H - 160);
    }
    g.fillRect(0, H - 22, W, 22);
  }

  // Biểu tượng nhỏ mặt trước (ngực trái)
  g.fillStyle = ink;
  g.globalAlpha = 0.85;
  g.beginPath();
  g.moveTo(96, 178); g.lineTo(114, 156); g.lineTo(132, 178); g.lineTo(114, 200);
  g.closePath(); g.fill();
  g.globalAlpha = 1;

  // Tên và số áo sau lưng (x = 512)
  const label = (name || 'BẠN').toUpperCase();
  const num = String(number || '2');
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  // Viền nhẹ phía sau chữ để nổi bật kể cả trên nền chuyển sắc
  g.lineWidth = 10;
  g.strokeStyle = ink === '#13191e' ? 'rgba(244,241,234,0.45)' : 'rgba(12,16,20,0.45)';
  g.font = '74px Anton, sans-serif';
  g.strokeText(label, 512, 186, 380);
  g.fillStyle = ink;
  g.fillText(label, 512, 186, 380);

  g.lineWidth = 14;
  g.font = '188px Anton, sans-serif';
  g.strokeText(num, 512, 396);
  g.fillText(num, 512, 396);
}

// ---------- Vẽ băng quấn cán vợt ----------
function gripTexture(hex) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = hex; g.fillRect(0, 0, 128, 128);
  const dark = contrastInk(hex) === '#13191e';
  g.strokeStyle = dark ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.14)';
  g.lineWidth = 4;
  for (let i = -128; i < 256; i += 22) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 128, 128); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 3);
  return t;
}

// Đường biên khung vợt: oval hoặc isometric (vuông nhẹ ở vai trên)
function headPoint(theta, iso) {
  const rx = 0.112, ry = 0.138;
  const c = Math.cos(theta), s = Math.sin(theta);
  if (!iso) return V(rx * c, RACKET + ry * s, 0);
  // Squircle mượt đặc trưng của vợt cầu lông Isometric
  const topBias = s > 0 ? 0.78 : 0.90;
  const x = Math.sign(c) * Math.pow(Math.abs(c), topBias) * rx;
  const y = Math.sign(s) * Math.pow(Math.abs(s), topBias) * ry;
  return V(x, RACKET + y, 0);
}

function buildHeadCurve(iso, a0 = 0, a1 = Math.PI * 2, steps = 40) {
  const pts = [];
  const closed = Math.abs(a1 - a0 - Math.PI * 2) < 1e-4;
  const count = closed ? steps : steps + 1;
  for (let i = 0; i < count; i++) {
    const a = a0 + (a1 - a0) * (i / steps);
    pts.push(headPoint(a, iso));
  }
  return new THREE.CatmullRomCurve3(pts, closed);
}

function buildRacket(racketCfg) {
  const model = getRacketModel(racketCfg.model);
  const iso = model.headShape === 'iso';
  const g = new THREE.Group(); // gốc ở tay, đầu vợt theo +y

  const frameMat = new THREE.MeshStandardMaterial({
    color: racketCfg.frame,
    roughness: model.roughness,
    metalness: model.metallic,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: racketCfg.accent,
    roughness: model.rings === 'pulse' ? 0.25 : 0.3,
    metalness: model.rings === 'pulse' ? 0.35 : 0.65,
    emissive: model.rings === 'pulse' ? new THREE.Color(racketCfg.accent) : new THREE.Color(0x000000),
    emissiveIntensity: model.rings === 'pulse' ? 0.38 : 0,
  });
  const gripTex = gripTexture(racketCfg.grip);
  const gripMat = new THREE.MeshStandardMaterial({ map: gripTex, roughness: 0.82, metalness: 0.05 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 0.55, metalness: 0.25 });

  const cyl = (rTop, rBot, h, y, m) => {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, 12), m);
    o.position.y = y; o.castShadow = true; g.add(o);
    return o;
  };

  // Đuôi cán + tay cầm quấn băng + đai băng dính
  cyl(0.0175, 0.0185, 0.018, -0.088, darkMat);
  cyl(0.0155, 0.0165, 0.175, 0.008, gripMat);
  cyl(0.0162, 0.0162, 0.016, 0.101, accentMat);
  // Chụp cổ vợt (cone)
  cyl(0.0068, 0.0155, 0.052, 0.133, model.rings === 'clean' ? darkMat : frameMat);
  // Thân vợt (shaft)
  const shaftR = model.id === 'feather' ? 0.0048 : model.id === 'dragon' ? 0.006 : 0.0053;
  cyl(shaftR, shaftR, 0.23, 0.272, frameMat);

  // Vòng trang trí trên thân vợt theo từng mẫu
  if (model.rings === 'blade' || model.rings === 'power') {
    cyl(shaftR + 0.001, shaftR + 0.001, 0.038, 0.24, accentMat);
    cyl(shaftR + 0.0008, shaftR + 0.0008, 0.012, 0.275, accentMat);
  } else if (model.rings === 'pulse') {
    for (const y of [0.21, 0.255, 0.30]) cyl(shaftR + 0.0011, shaftR + 0.0011, 0.014, y, accentMat);
  } else if (model.rings === 'twin') {
    for (const y of [0.22, 0.31]) cyl(shaftR + 0.0009, shaftR + 0.0009, 0.01, y, accentMat);
  } else {
    cyl(shaftR + 0.0008, shaftR + 0.0008, 0.018, 0.255, accentMat);
  }

  // Khớp chữ T (T-Joint)
  const tJoint = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.0075, 0.026, 10), accentMat);
  tJoint.position.y = RACKET - 0.134;
  tJoint.scale.set(1.35, 1, 0.85);
  tJoint.castShadow = true;
  g.add(tJoint);

  // Khung mặt vợt chính
  const tubeR = model.id === 'dragon' ? 0.0082 : model.id === 'feather' ? 0.0068 : 0.0075;
  const headCurve = buildHeadCurve(iso, 0, Math.PI * 2, 44);
  const head = new THREE.Mesh(new THREE.TubeGeometry(headCurve, 44, tubeR, 8, true), frameMat);
  head.castShadow = true;
  g.add(head);

  // Các mảng viền điểm nhấn trên khung (3h, 9h và 12h tùy mẫu)
  const addArcAccent = (a0, a1) => {
    const c = buildHeadCurve(iso, a0, a1, 12);
    const m = new THREE.Mesh(new THREE.TubeGeometry(c, 12, tubeR + 0.0011, 8, false), accentMat);
    g.add(m);
  };
  if (model.rings === 'power') {
    addArcAccent(-0.32, 0.38);
    addArcAccent(Math.PI - 0.38, Math.PI + 0.32);
    addArcAccent(Math.PI / 2 - 0.36, Math.PI / 2 + 0.36);
  } else if (model.rings === 'pulse') {
    addArcAccent(0.1, 0.92);
    addArcAccent(Math.PI - 0.92, Math.PI - 0.1);
    addArcAccent(-Math.PI / 2 - 0.35, -Math.PI / 2 + 0.35);
  } else if (model.rings === 'blade') {
    addArcAccent(-0.22, 0.55);
    addArcAccent(Math.PI - 0.55, Math.PI + 0.22);
  } else if (model.rings === 'twin') {
    addArcAccent(Math.PI / 2 - 0.45, Math.PI / 2 + 0.45);
    addArcAccent(-Math.PI / 2 - 0.25, -Math.PI / 2 + 0.25);
  } else {
    addArcAccent(-0.18, 0.18);
    addArcAccent(Math.PI - 0.18, Math.PI + 0.18);
  }

  // Lưới cước bám đúng viền khung oval/isometric
  const poly = [];
  for (let i = 0; i < 64; i++) poly.push(headPoint((i / 64) * Math.PI * 2, iso));
  const spanAtX = (x) => {
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      if ((a.x <= x && b.x >= x) || (b.x <= x && a.x >= x)) {
        const dx = b.x - a.x;
        if (Math.abs(dx) < 1e-6) continue;
        const y = a.y + (b.y - a.y) * ((x - a.x) / dx);
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    return minY < maxY ? [minY, maxY] : null;
  };
  const spanAtY = (y) => {
    let minX = Infinity, maxX = -Infinity;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      if ((a.y <= y && b.y >= y) || (b.y <= y && a.y >= y)) {
        const dy = b.y - a.y;
        if (Math.abs(dy) < 1e-6) continue;
        const x = a.x + (b.x - a.x) * ((y - a.y) / dy);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }
    return minX < maxX ? [minX, maxX] : null;
  };

  const pts = [];
  for (let i = -5; i <= 5; i++) {
    const x = (i / 6) * 0.108;
    const ys = spanAtX(x);
    if (ys) pts.push(V(x, ys[0] + 0.004, 0), V(x, ys[1] - 0.004, 0));
  }
  for (let i = -6; i <= 6; i++) {
    const y = RACKET + (i / 7) * 0.132;
    const xs = spanAtY(y);
    if (xs) pts.push(V(xs[0] + 0.004, y, 0), V(xs[1] - 0.004, y, 0));
  }
  g.add(new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineBasicMaterial({ color: racketCfg.string, transparent: true, opacity: 0.78 }),
  ));

  // Logo chữ V nhỏ sơn giữa lưới cước
  const logoPts = [
    V(-0.032, RACKET + 0.028, 0.001), V(0, RACKET - 0.03, 0.001),
    V(0, RACKET - 0.03, 0.001), V(0.032, RACKET + 0.028, 0.001),
    V(-0.032, RACKET + 0.028, -0.001), V(0, RACKET - 0.03, -0.001),
    V(0, RACKET - 0.03, -0.001), V(0.032, RACKET + 0.028, -0.001),
  ];
  g.add(new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(logoPts),
    new THREE.LineBasicMaterial({ color: racketCfg.accent, transparent: true, opacity: 0.85 }),
  ));

  return g;
}

function disposeGroup(group) {
  if (!group) return;
  group.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      for (const m of [].concat(obj.material)) {
        if (m.map) m.map.dispose();
        m.dispose();
      }
    }
  });
}

const pose = (hand, dir) => ({ h: V(...hand), d: V(...dir).normalize() });
const READY = pose([0.27, 1.06, -0.4], [-0.2, 0.75, -0.6]);
const HERO = pose([0.38, 1.05, -0.22], [0.28, 0.85, -0.44]);
const INSPECT_RACKET = pose([0.37, 1.15, -0.34], [0.16, 0.94, -0.28]);
const WIND = {
  over: pose([0.3, 1.66, 0.14], [0.05, -0.45, 0.85]),
  fore: pose([0.5, 1.0, 0.12], [0.5, -0.35, 0.6]),
  back: pose([-0.2, 1.15, -0.26], [-0.75, 0.35, 0.35]),
};
const FOLLOW = {
  over: pose([-0.08, 0.98, -0.44], [-0.5, -0.7, -0.35]),
  fore: pose([-0.06, 1.5, -0.42], [-0.45, 0.75, -0.2]),
  back: pose([0.46, 1.4, -0.36], [0.65, 0.6, -0.25]),
};
const PREP = pose([0.36, 1.5, 0.06], [0.1, 0.9, 0.25]);
const mix = (a, b, t) => ({ h: a.h.clone().lerp(b.h, t), d: a.d.clone().lerp(b.d, t).normalize() });

export class Body {
  constructor(opts = {}) {
    const side = opts.side ?? 1;
    const name = opts.name || 'Bạn';
    const custom = sanitizeCustom(opts.custom || {
      number: opts.number,
      outfit: {
        shirt: opts.color,
        trim: opts.trim,
        shorts: opts.trim,
        skin: typeof opts.skin === 'number' ? `#${opts.skin.toString(16).padStart(6, '0')}` : opts.skin,
        hair: typeof opts.hair === 'number' ? `#${opts.hair.toString(16).padStart(6, '0')}` : opts.hair,
      },
      racket: { frame: opts.trim },
    });

    this.root = new THREE.Group();
    this.root.rotation.y = side > 0 ? 0 : Math.PI;
    this.side = side;
    this.name = name;
    this.custom = custom;

    const std = (c, r = 0.75) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
    const shoeStyle = getShoeStyle(custom.outfit.shoes);
    this.mats = {
      skin: std(custom.outfit.skin, 0.6),
      hair: std(custom.outfit.hair, 0.95),
      shirt: std(custom.outfit.shirt, 0.75),
      trim: std(custom.outfit.trim, 0.72),
      shorts: std(custom.outfit.shorts, 0.78),
      shoe: std(shoeStyle.upper, 0.48),
      sock: std(shoeStyle.sock, 0.8),
      sole: std(shoeStyle.sole, 0.58),
    };

    // Canvas riêng cho áo để cập nhật tức thời không rò bộ nhớ
    this.jerseyCanvas = document.createElement('canvas');
    this.jerseyCanvas.width = 1024;
    this.jerseyCanvas.height = 512;
    this.jerseyCtx = this.jerseyCanvas.getContext('2d');
    this.jerseyTex = new THREE.CanvasTexture(this.jerseyCanvas);
    this.jerseyTex.colorSpace = THREE.SRGBColorSpace;
    this.jerseyTex.anisotropy = 4;
    this.redrawJersey();
    document.fonts?.load('74px Anton', `${name.toUpperCase()}A2`).then(() => this.redrawJersey());

    const add = (m) => { this.root.add(m); return m; };

    const prof = [[0.001, -0.02], [0.155, 0], [0.16, 0.1], [0.15, 0.2], [0.172, 0.34], [0.19, 0.45], [0.165, 0.53], [0.07, 0.575], [0.001, 0.58]]
      .map(([x, y]) => new THREE.Vector2(x, y));
    this.torso = add(new THREE.Mesh(
      new THREE.LatheGeometry(prof, 28, Math.PI),
      new THREE.MeshStandardMaterial({ map: this.jerseyTex, roughness: 0.74 }),
    ));
    this.torso.scale.set(1.08, 1, 0.7); this.torso.castShadow = true;

    this.hips = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.125, 0.09, 6, 16), this.mats.shorts));
    this.hips.scale.set(1.3, 0.9, 0.95); this.hips.castShadow = true;

    this.head = add(new THREE.Group());
    const skull = ball(0.112, this.mats.skin); skull.scale.set(0.88, 1.12, 0.98); this.head.add(skull);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.12, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), this.mats.hair);
    cap.scale.set(0.93, 1.12, 1.04); cap.position.set(0, 0.014, 0.014); cap.rotation.x = 0.36; cap.castShadow = true; this.head.add(cap);
    this.headband = new THREE.Mesh(new THREE.TorusGeometry(0.108, 0.012, 8, 28), this.mats.trim);
    this.headband.scale.set(0.93, 1.02, 1.3); this.headband.rotation.x = Math.PI / 2 + 0.12; this.headband.position.y = 0.045;
    this.headband.visible = custom.outfit.headband;
    this.head.add(this.headband);
    const eye = std(0x15110f, 0.3);
    for (const x of [-0.038, 0.038]) { const e = ball(0.011, eye); e.position.set(x, 0.008, -0.106); this.head.add(e); }
    const nose = ball(0.015, this.mats.skin); nose.position.set(0, -0.018, -0.115); this.head.add(nose);
    this.neck = add(limb(0.05, 0.047, this.mats.skin));

    this.arms = [1, -1].map(() => {
      const band = limb(0.037, 0.034, this.mats.trim);
      band.visible = custom.outfit.wristband;
      return {
        sleeve: add(limb(0.072, 0.062, this.mats.shirt)),
        cuff: add(limb(0.064, 0.062, this.mats.trim)),
        upper: add(limb(0.045, 0.038, this.mats.skin)),
        fore: add(limb(0.038, 0.027, this.mats.skin)),
        wristband: add(band),
        sh: add(ball(0.072, this.mats.shirt)),
        el: add(ball(0.039, this.mats.skin)),
        hand: add(ball(0.043, this.mats.skin)),
      };
    });

    this.legs = [1, -1].map(() => {
      const foot = new THREE.Group();
      const top = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.15, 6, 12), this.mats.shoe);
      top.rotation.x = Math.PI / 2; top.position.set(0, 0.052, -0.055); top.castShadow = true; foot.add(top);
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.022, 0.26), this.mats.sole); s.position.set(0, 0.011, -0.055); foot.add(s);
      add(foot);
      return {
        shorts: add(limb(0.098, 0.105, this.mats.shorts)),
        shortsHem: add(limb(0.101, 0.099, this.mats.trim)),
        thigh: add(limb(0.078, 0.056, this.mats.skin)),
        shin: add(limb(0.056, 0.036, this.mats.skin)),
        knee: add(ball(0.056, this.mats.skin)),
        sock: add(limb(0.045, 0.043, this.mats.sock)),
        foot,
      };
    });

    this.racket = null;
    this.setRacket(custom.racket);

    this.phase = 0; this.lx = 0; this.lz = 0; this.crouch = 0; this.lunge = V(); this.prep = 0;
    this.follow = null; this.cur = READY; this.cheer = 0;
    dress(this);
    applyLook(this, custom.outfit);
  }

  redrawJersey() {
    paintJersey(this.jerseyCtx, {
      shirt: this.custom.outfit.shirt,
      trim: this.custom.outfit.trim,
      pattern: this.custom.outfit.pattern,
      name: this.name,
      number: this.custom.number,
    });
    this.jerseyTex.needsUpdate = true;
  }

  setOutfit(name, custom) {
    const clean = sanitizeCustom(custom);
    this.name = name || 'Bạn';
    this.custom = { ...this.custom, number: clean.number, outfit: clean.outfit };
    const o = clean.outfit;
    const shoeStyle = getShoeStyle(o.shoes);
    this.mats.skin.color.set(o.skin);
    this.mats.hair.color.set(o.hair);
    this.mats.shirt.color.set(o.shirt);
    this.mats.trim.color.set(o.trim);
    this.mats.shorts.color.set(o.shorts);
    this.mats.shoe.color.set(shoeStyle.upper);
    this.mats.sole.color.set(shoeStyle.sole);
    this.mats.sock.color.set(shoeStyle.sock);
    this.headband.visible = o.headband;
    applyLook(this, o);
    this.arms.forEach((A) => { A.wristband.visible = o.wristband; });
    this.redrawJersey();
  }

  setRacket(racketCfg) {
    const clean = sanitizeCustom({ racket: racketCfg }).racket;
    this.custom = { ...this.custom, racket: clean };
    if (this.racket) {
      this.root.remove(this.racket);
      disposeGroup(this.racket);
    }
    this.racket = buildRacket(clean);
    this.root.add(this.racket);
  }

  setAppearance(name, custom) {
    const clean = sanitizeCustom(custom);
    this.setOutfit(name, clean);
    this.setRacket(clean.racket);
  }

  dispose() {
    if (this.racket) disposeGroup(this.racket);
    this.jerseyTex.dispose();
    this.root.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) for (const m of [].concat(obj.material)) m.dispose();
    });
  }

  local(p) { return V((p.x - this.root.position.x) * this.side, p.y, (p.z - this.root.position.z) * this.side); }

  hit(point) {
    const l = this.local(point);
    this.follow = { t: 0, from: this.reach(l), kind: this.kind(l) };
  }

  kind(l) { return l.y > 1.75 ? 'over' : l.x < -0.12 ? 'back' : 'fore'; }

  /** Tư thế để tâm mặt vợt nằm đúng điểm l. */
  reach(l) {
    const sh = V(0.2, this.shoulderY || 1.42, 0), d = l.clone().sub(sh), len = d.length();
    d.divideScalar(len || 1);
    const out = Math.min(UPPER + FORE - 0.01, Math.max(0.2, len - RACKET * 0.96));
    const bend = Math.max(0, UPPER + FORE - out) * 0.6;
    const h = sh.addScaledVector(d, out).add(V(0.1 * bend, -bend * 0.4, 0));
    return { h, d: l.clone().sub(h).normalize() };
  }

  /** Tư thế trưng bày ở sảnh chính và phòng tùy chỉnh (quay 360°, cận vợt, vung thử). */
  updateShowcase(dt, { mode = 'idle', t = 0, yaw = 0, swing = 0 } = {}) {
    this.root.position.set(0, 0, 2.25);
    this.root.rotation.y = yaw;
    const breath = Math.sin(t * 2.1) * 0.009;
    const sway = Math.sin(t * 1.15) * 0.018;
    const pel = V(sway, 0.91 + breath, 0);
    const lean = V(sway * 0.4, 1, -0.04).normalize();

    let goal = mode === 'racket' ? INSPECT_RACKET : HERO;
    let twist = mode === 'racket' ? 0.14 : -0.12;
    let lh = mode === 'racket'
      ? V(-0.24, 1.04 + breath, -0.12)
      : V(-0.30, 1.02 + breath, -0.10);

    // Khi xem cận vợt: đưa vợt ra bên cạnh vai và nghiêng nhẹ để thấy rõ khung & dây cước
    if (mode === 'racket' && swing <= 0) {
      const tiltX = Math.sin(t * 1.5) * 0.12;
      const tiltZ = Math.cos(t * 1.1) * 0.1;
      goal = {
        h: V(0.37 + Math.sin(t * 1.2) * 0.015, 1.15 + breath, -0.34),
        d: V(0.16 + tiltX, 0.94, -0.28 + tiltZ).normalize(),
      };
    } else if (swing <= 0) {
      // Sảnh chính: cầm vợt nhịp thở tự nhiên, không che mặt
      goal = {
        h: V(0.38 + sway, 1.05 + breath, -0.22),
        d: V(0.28 + Math.sin(t * 1.4) * 0.05, 0.85, -0.44).normalize(),
      };
    }

    // Hoạt ảnh vung thử vợt
    if (swing > 0) {
      const p = 1 - swing; // 0 -> 1
      if (p < 0.34) {
        const u = smooth(p / 0.34);
        goal = mix(HERO, WIND.over, u);
        twist = -0.62 * u;
        lh = V(-0.30, 1.02, -0.10).lerp(V(-0.26, 1.84, -0.34), u);
      } else if (p < 0.58) {
        const u = smooth((p - 0.34) / 0.24);
        const smashPeak = pose([0.28, 1.72, -0.36], [-0.08, 0.72, -0.68]);
        goal = mix(WIND.over, smashPeak, u);
        twist = -0.62 + 0.82 * u;
        lh = V(-0.26, 1.84, -0.34).lerp(V(-0.42, 1.08, 0.0), u);
      } else if (p < 0.78) {
        const u = smooth((p - 0.58) / 0.20);
        const smashPeak = pose([0.28, 1.72, -0.36], [-0.08, 0.72, -0.68]);
        goal = mix(smashPeak, FOLLOW.over, u);
        twist = 0.20 + 0.32 * u;
        lh = V(-0.42, 1.08, 0.0);
      } else {
        const u = smooth((p - 0.78) / 0.22);
        goal = mix(FOLLOW.over, mode === 'racket' ? INSPECT_RACKET : HERO, u);
        twist = 0.52 * (1 - u);
        lh = V(-0.42, 1.08, 0.0).lerp(V(-0.30, 1.02, -0.10), u);
      }
    }

    this.cur = mix(this.cur, goal, 1 - Math.exp(-dt * 14));

    const chest = pel.clone().addScaledVector(lean, 0.5);
    this.torso.position.copy(pel).addScaledVector(lean, -0.01);
    const tilt = new THREE.Quaternion().setFromUnitVectors(UP, lean);
    this.torso.quaternion.copy(tilt).multiply(new THREE.Quaternion().setFromAxisAngle(UP, twist));
    this.hips.position.copy(pel).y -= 0.03;
    this.hips.quaternion.setFromAxisAngle(UP, twist * 0.35);
    const headPos = chest.clone().addScaledVector(lean, 0.27);
    place(this.neck, chest.clone().addScaledVector(lean, 0.05), headPos);
    this.head.position.copy(headPos);
    this.head.rotation.set(0.02, twist * 0.22 + Math.sin(t * 0.7) * 0.06, 0, 'YXZ');

    const shOff = (s) => V(s * 0.205, 0, 0).applyAxisAngle(UP, twist).applyQuaternion(tilt).add(chest);
    this.arm(this.arms[0], shOff(1), this.cur.h, V(0.6, -0.7, 0.35));
    this.racket.position.copy(this.cur.h);
    this.racket.quaternion.setFromUnitVectors(UP, this.cur.d);
    if (mode === 'racket' && swing <= 0) {
      // Xoay nhẹ quanh trục thân vợt để thấy cả hai mặt vợt dưới ánh đèn
      this.racket.rotateY(Math.sin(t * 1.45) * 0.55 + 0.35);
    }
    this.arm(this.arms[1], shOff(-1), lh, V(-0.6, -0.7, 0.4));

    // Đứng vững tự nhiên (chân trái bước nhẹ về trước)
    this.legs.forEach((L, i) => {
      const s = i ? -1 : 1;
      const f = V(s * 0.19, 0.0, i ? -0.08 : 0.08);
      const hip = pel.clone().add(V(s * 0.09, -0.06, 0));
      const ank = f.clone().add(V(0, 0.085, 0));
      const kn = elbow(hip, ank, THIGH, SHIN, V(s * 0.22, 0, -1));
      place(L.thigh, hip, kn); place(L.shin, kn, ank); L.knee.position.copy(kn);
      const shortsEnd = hip.clone().lerp(kn, this.hem);
      place(L.shorts, hip.clone().add(V(0, 0.03, 0)), shortsEnd);
      place(L.shortsHem, hip.clone().lerp(kn, this.hem - 0.05), shortsEnd);
      place(L.sock, ank.clone().add(V(0, -0.02, 0)), ank.clone().lerp(kn, 0.3));
      L.foot.position.copy(ank).y -= 0.085;
      L.foot.rotation.set(0, -s * 0.2, 0);
    });
  }

  /** p: người chơi trong mô phỏng. est: điểm sẽ chạm cầu {t,x,y,z}. incoming: cầu bổng đang tới. */
  update(dt, p, est, incoming, mood) {
    this.root.position.set(p.x, 0, p.z);
    this.root.rotation.y = this.side > 0 ? 0 : Math.PI;
    const k = 1 - Math.exp(-dt * 12), t = performance.now() / 1000;
    const vx = p.vx * this.side, vz = p.vz * this.side;
    this.lx += (vx - this.lx) * k; this.lz += (vz - this.lz) * k;
    const sp = Math.hypot(this.lx, this.lz), run = Math.min(1, sp / 3);
    this.phase += sp * dt * 2.9;

    const target = p.swing && est ? this.local(est) : this.follow ? null : null;
    // Khuỵu gối, bước dài khi cầu thấp hoặc xa.
    const want = V();
    if (target) want.set(target.x - 0.2, 0, target.z).multiplyScalar(target.y < 1.5 ? 0.42 : 0.12);
    this.lunge.lerp(want, 1 - Math.exp(-dt * (target ? 16 : 6)));
    const low = target ? Math.max(0, 1.15 - target.y) * 0.34 : 0;
    this.crouch += ((mood ? 0 : 0.07) + low - this.crouch) * (1 - Math.exp(-dt * 14));

    const air = p.y;
    const pel = V(this.lunge.x * 0.6, 0.93 - this.crouch - run * 0.03 + Math.abs(Math.sin(this.phase)) * run * 0.035 + air, this.lunge.z * 0.6);
    if (sp < 0.2 && !mood) pel.y += Math.sin(t * 5 + this.side) * 0.008;
    if (mood === 'win') pel.y += Math.abs(Math.sin(t * 7)) * 0.06;
    const lean = V(this.lx * 0.022 + this.lunge.x * 0.3, 1, this.lz * 0.022 - 0.12 + this.lunge.z * 0.35);
    if (mood === 'lose') lean.z = -0.32;
    lean.normalize();

    // Tay cầm vợt
    let goal = READY, twist = 0;
    this.prep += ((incoming ? 1 : 0) - this.prep) * (1 - Math.exp(-dt * 8));
    if (this.prep > 0.01) { goal = mix(goal, PREP, this.prep); twist = -0.55 * this.prep; }
    this.shoulderY = pel.y + 0.5;
    if (p.swing) {
      this.follow = null;
      const l = target || V(0.35, 1.9, -0.6), kind = this.kind(l);
      const left = target ? est.t : Math.max(0.02, 0.3 - p.swing.age);
      const u = p.swing.age / (p.swing.age + left + 1e-4), con = this.reach(l);
      const s1 = kind === 'back' ? 0.6 : -0.6;
      if (u < 0.5) { goal = mix(this.start || goal, WIND[kind], smooth(u / 0.5)); twist = s1 * smooth(u / 0.5); }
      else { const e = (u - 0.5) / 0.5; goal = mix(WIND[kind], con, e * e * 0.6 + e * 0.4); twist = s1 * (1 - e); }
      this.cur = goal;
    } else if (this.follow) {
      const f = this.follow; f.t += dt;
      const s1 = f.kind === 'back' ? -0.45 : 0.5;
      if (f.t < 0.2) { const e = smooth(f.t / 0.2); goal = mix(f.from, FOLLOW[f.kind], Math.sqrt(e)); twist = s1 * e; }
      else { const e = smooth((f.t - 0.2) / 0.28); goal = mix(FOLLOW[f.kind], goal, e); twist = s1 * (1 - e) + twist * e; }
      if (f.t > 0.48) this.follow = null;
      this.cur = goal; this.start = goal;
    } else {
      if (mood === 'win') goal = pose([0.34, 1.95, -0.05], [0.1, 1, -0.1]);
      if (mood === 'lose') goal = pose([0.32, 0.78, -0.1], [0.1, -0.8, -0.5]);
      this.cur = mix(this.cur, goal, 1 - Math.exp(-dt * 14)); this.start = this.cur;
    }

    // Thân
    const chest = pel.clone().addScaledVector(lean, 0.5);
    this.torso.position.copy(pel).addScaledVector(lean, -0.01);
    const tilt = new THREE.Quaternion().setFromUnitVectors(UP, lean);
    this.torso.quaternion.copy(tilt).multiply(new THREE.Quaternion().setFromAxisAngle(UP, twist));
    this.hips.position.copy(pel).y -= 0.03;
    this.hips.quaternion.setFromAxisAngle(UP, twist * 0.35);
    const headPos = chest.clone().addScaledVector(lean, 0.27);
    place(this.neck, chest.clone().addScaledVector(lean, 0.05), headPos);
    this.head.position.copy(headPos);
    this.head.rotation.set(mood === 'lose' ? 0.5 : this.look || 0, twist * 0.25, 0, 'YXZ');

    const shOff = (s) => V(s * 0.205, 0, 0).applyAxisAngle(UP, twist).applyQuaternion(tilt).add(chest);
    // Tay phải
    const hand = this.cur.h.clone();
    if (!p.swing && !(this.follow && this.follow.t < 0.05)) { hand.y += pel.y - 0.93; hand.x += this.lunge.x * 0.5; hand.z += this.lunge.z * 0.5; }
    this.arm(this.arms[0], shOff(1), hand, V(0.6, -0.7, 0.35));
    this.racket.position.copy(hand);
    this.racket.quaternion.setFromUnitVectors(UP, this.cur.d);
    // Tay trái: giơ lên ngắm cầu khi chờ đánh trên đầu, còn lại giữ thăng bằng
    const l0 = V(-0.34, 1.12 + pel.y - 0.93, -0.3 + Math.sin(this.phase) * 0.12 * run);
    const l1 = V(-0.26, 1.93 + pel.y - 0.93, -0.4);
    const lh = l0.lerp(l1, this.prep);
    if (this.follow || p.swing) lh.lerp(V(-0.42, 1.08 + pel.y - 0.93, -0.02), 0.6);
    if (mood === 'win') lh.set(-0.36, 1.9, -0.1);
    if (mood === 'lose') lh.set(-0.27, 0.8, -0.12);
    this.arm(this.arms[1], shOff(-1), lh, V(-0.6, -0.7, 0.4));

    // Chân
    this.legs.forEach((L, i) => {
      const s = i ? -1 : 1, ph = this.phase + (i ? Math.PI : 0);
      const wide = 0.17 + 0.07 * (1 - run);
      const f = V(s * wide, 0.0, s * 0.06 * (1 - run));
      if (sp > 0.15) {
        const st = 0.34 * run;
        f.x += this.lx / sp * Math.sin(ph) * st; f.z += this.lz / sp * Math.sin(ph) * st;
        f.y += Math.max(0, Math.cos(ph)) * 0.17 * run;
      }
      const lead = this.lunge.x * s >= 0 ? 1.5 : -0.35;        // chân phía cầu bước dài
      f.x += this.lunge.x * lead; f.z += this.lunge.z * lead;
      if (air > 0) { f.y += air + 0.08 + (i ? 0.02 : 0.14) * Math.min(1, air * 4); f.z += i ? 0 : 0.14; }
      const hip = pel.clone().add(V(s * 0.09, -0.06, 0));
      const ank = f.clone().add(V(0, 0.085, 0));
      const kn = elbow(hip, ank, THIGH, SHIN, V(s * 0.25, 0, -1));
      place(L.thigh, hip, kn); place(L.shin, kn, ank); L.knee.position.copy(kn);
      const shortsEnd = hip.clone().lerp(kn, this.hem);
      place(L.shorts, hip.clone().add(V(0, 0.03, 0)), shortsEnd);
      place(L.shortsHem, hip.clone().lerp(kn, this.hem - 0.05), shortsEnd);
      place(L.sock, ank.clone().add(V(0, -0.02, 0)), ank.clone().lerp(kn, 0.3));
      L.foot.position.copy(ank).y -= 0.085;
      L.foot.rotation.set(air > 0 ? 0.5 : Math.max(0, Math.cos(ph)) * 0.35 * run, -s * 0.18, 0);
    });
  }

  arm(A, sh, hand, pole) {
    const el = elbow(sh, hand, UPPER, FORE, pole);
    place(A.upper, sh, el); place(A.fore, el, hand);
    const sleeveEnd = sh.clone().lerp(el, 0.6);
    place(A.sleeve, sh, sleeveEnd);
    place(A.cuff, sh.clone().lerp(el, 0.54), sleeveEnd);
    place(A.wristband, el.clone().lerp(hand, 0.72), el.clone().lerp(hand, 0.90));
    A.sh.position.copy(sh); A.el.position.copy(el); A.hand.position.copy(hand);
  }
}
