// Bàn Baccarat 3D của 7xbet: Đăng làm dealer, bài và chip là vật thể thật trên bàn.
// File này chỉ lo phần nhìn; luật, chia bài và tiền do server/baccarat.py giữ, giao diện cược ở baccarat.js.
import * as THREE from 'three';
import { buildHeroAvatar } from './fpsHero.js';

const TOP = 0.92; // mặt bàn cao bao nhiêu mét
const CARD_W = 0.26, CARD_H = 0.36;
const DEALER_Z = -0.6;
const SHOE = new THREE.Vector3(1.2, TOP + 0.09, -0.12);
const DISCARD = new THREE.Vector3(-1.22, TOP + 0.04, -0.15);
// Vị trí 3 lá mỗi bên (lá thứ 3 nằm ngang ở phía ngoài)
const SPOTS = {
  player: [[-0.62, 0.17], [-0.32, 0.17], [-0.98, 0.19]],
  banker: [[0.32, 0.17], [0.62, 0.17], [0.98, 0.19]],
};
const CHIP_SPOTS = { ppair: -0.93, player: -0.51, tie: 0, banker: 0.51, bpair: 0.93 };
const CHIP_Z = 0.59;
const SUIT = { S: '♠', H: '♥', D: '♦', C: '♣' };
const CHIP_COLORS = [0x1e3a8a, 0x8f1622, 0x14613a, 0x581c87, 0x8a4410];

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (t) => t * t * (3 - 2 * t);
const easeOut = (t) => 1 - (1 - t) ** 3;

function canvasTexture(w, h, draw) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// ---------------------------------------------------------------- lá bài
function drawFace(card) {
  return (c, w, h) => {
    const rank = card[0] === 'T' ? '10' : card[0], suit = SUIT[card[1]];
    const color = card[1] === 'H' || card[1] === 'D' ? '#b3121d' : '#15171c';
    c.fillStyle = '#f7f2e6';
    c.fillRect(0, 0, w, h);
    c.fillStyle = color;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const corner = () => {
      c.font = `900 ${rank === '10' ? 82 : 96}px Georgia, serif`;
      c.fillText(rank, 52, 62);
      c.font = '70px "Segoe UI Symbol", "DejaVu Sans", serif';
      c.fillText(suit, 52, 138);
    };
    corner();
    c.save();
    c.translate(w, h);
    c.rotate(Math.PI);
    corner();
    c.restore();
    if ('JQK'.includes(rank)) {
      c.strokeStyle = '#b98a2f';
      c.lineWidth = 5;
      c.strokeRect(92, 52, w - 184, h - 104);
      c.globalAlpha = 0.12;
      c.fillRect(92, 52, w - 184, h - 104);
      c.globalAlpha = 1;
      c.font = '900 132px Georgia, serif';
      c.fillText(rank, w / 2, h / 2 - 22);
      c.font = '64px "Segoe UI Symbol", "DejaVu Sans", serif';
      c.fillText(suit, w / 2, h / 2 + 72);
    } else {
      c.font = `${rank === 'A' ? 190 : 150}px "Segoe UI Symbol", "DejaVu Sans", serif`;
      c.fillText(suit, w / 2, h / 2 + 6);
    }
  };
}

function drawBack(c, w, h) {
  c.fillStyle = '#f7f2e6';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#4c0b14';
  c.fillRect(16, 16, w - 32, h - 32);
  c.strokeStyle = 'rgba(217,160,74,0.55)';
  c.lineWidth = 2;
  c.save();
  c.beginPath();
  c.rect(26, 26, w - 52, h - 52);
  c.clip();
  for (let i = -h; i < w + h; i += 22) {
    c.beginPath(); c.moveTo(i, 0); c.lineTo(i + h, h); c.stroke();
    c.beginPath(); c.moveTo(i + h, 0); c.lineTo(i, h); c.stroke();
  }
  c.restore();
  c.strokeRect(26, 26, w - 52, h - 52);
  c.fillStyle = '#2a060b';
  c.beginPath(); c.arc(w / 2, h / 2, 56, 0, Math.PI * 2); c.fill(); c.stroke();
  c.fillStyle = '#e7bd6d';
  c.font = '900 62px Georgia, serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('7x', w / 2, h / 2 + 3);
}

function roundedCardGeometry() {
  const w = CARD_W, h = CARD_H, r = 0.022, s = new THREE.Shape();
  s.moveTo(-w / 2 + r, -h / 2);
  s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  const g = new THREE.ShapeGeometry(s, 6), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  return g;
}

// ---------------------------------------------------------------- mặt bàn
function tableShape(grow = 0) {
  // Chữ D: cạnh thẳng phía dealer, cạnh cong phía người chơi
  const w = 1.5 + grow, back = -0.32 - grow, front = 0.86 + grow, r = 0.16, s = new THREE.Shape();
  s.moveTo(-w + r, -back);
  s.lineTo(w - r, -back);
  s.quadraticCurveTo(w, -back, w, -back - r);
  s.bezierCurveTo(w, -0.74 - grow, 1.05, -front, 0, -front);
  s.bezierCurveTo(-1.05, -front, -w, -0.74 - grow, -w, -back - r);
  s.quadraticCurveTo(-w, -back, -w + r, -back);
  return s;
}

const FELT = { w: 3.0, h: 1.2, x0: -1.5, z0: -0.33 };
function drawFelt(c, w, h) {
  const X = (x) => ((x - FELT.x0) / FELT.w) * w, Z = (z) => ((z - FELT.z0) / FELT.h) * h, S = w / FELT.w;
  const g = c.createRadialGradient(w / 2, h * 0.42, 40, w / 2, h * 0.42, w * 0.55);
  g.addColorStop(0, '#14533f');
  g.addColorStop(1, '#08291f');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  // sợi nỉ
  c.globalAlpha = 0.05;
  for (let i = 0; i < 9000; i++) {
    c.fillStyle = i % 2 ? '#fff' : '#000';
    c.fillRect((i * 7919) % w, (i * 104729) % h, 3, 1);
  }
  c.globalAlpha = 1;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const gold = '#c99a4b';
  const box = (x0, x1, z0, z1, color, label, size) => {
    c.strokeStyle = color;
    c.lineWidth = 5;
    c.beginPath();
    c.roundRect(X(x0), Z(z0), (x1 - x0) * S, (z1 - z0) * S, 22);
    c.stroke();
    if (label) {
      c.fillStyle = color;
      c.font = `800 ${size}px Georgia, serif`;
      c.fillText(label, X((x0 + x1) / 2), Z(z1) - size * 0.66);
    }
  };
  box(-1.2, -0.14, -0.05, 0.47, '#6d9bd8');
  box(0.14, 1.2, -0.05, 0.47, '#d8736d');
  const spot = (x, label, color, half) => box(x - half, x + half, 0.5, 0.73, color, label, 26);
  spot(CHIP_SPOTS.player, 'CON', '#6d9bd8', 0.23);
  spot(CHIP_SPOTS.banker, 'CÁI', '#d8736d', 0.23);
  spot(CHIP_SPOTS.tie, 'HÒA', '#7fc79a', 0.24);
  spot(CHIP_SPOTS.ppair, 'ĐÔI CON', gold, 0.16);
  spot(CHIP_SPOTS.bpair, 'ĐÔI CÁI', gold, 0.16);
  c.fillStyle = gold;
  c.font = '700 40px Georgia, serif';
  c.fillText('7xbet  •  BACCARAT', w / 2, Z(-0.16));
}

function drawWall(c, w, h) {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#120b0c');
  g.addColorStop(0.7, '#2b1417');
  g.addColorStop(1, '#170b0c');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  // ô ốp tường viền vàng tối
  for (let i = 0; i < 8; i++) {
    const x = (i + 0.08) * (w / 8), pw = (w / 8) * 0.84;
    c.strokeStyle = 'rgba(201,154,75,0.34)';
    c.lineWidth = 3;
    c.strokeRect(x, h * 0.12, pw, h * 0.76);
    c.strokeStyle = 'rgba(201,154,75,0.15)';
    c.strokeRect(x + 12, h * 0.12 + 12, pw - 24, h * 0.76 - 24);
  }
  // quầng đèn tường
  for (const x of [0.25, 0.75]) {
    const l = c.createRadialGradient(w * x, h * 0.34, 4, w * x, h * 0.34, h * 0.42);
    l.addColorStop(0, 'rgba(255,196,120,0.5)');
    l.addColorStop(1, 'rgba(255,160,80,0)');
    c.fillStyle = l;
    c.fillRect(0, 0, w, h);
  }
}

// ---------------------------------------------------------------- đồ dealer cho Đăng
const U = 32; // đơn vị mô hình trên mỗi mét, giống fpsHero.js

function dealerOutfit() {
  const g = new THREE.Group();
  const cloth = new THREE.MeshStandardMaterial({ color: 0x17131b, roughness: 0.55, side: THREE.DoubleSide });
  const satin = new THREE.MeshStandardMaterial({ color: 0x0b090d, roughness: 0.3, side: THREE.DoubleSide });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd9a04a, metalness: 0.75, roughness: 0.35 });
  // Áo gi-lê ôm thân, xẻ chữ V phía trước để lộ váy hồng
  const Y0 = 0.86, Y1 = 1.355, ROWS = 12, COLS = 40;
  const radius = (y) => { const t = (y - 0.8) / 0.61; return [0.132 + 0.008 * t + 0.014, 0.178 + 0.072 * t + 0.006]; };
  const gap = (y) => (y < 1.05 ? 0.03 : 0.03 + ((y - 1.05) / (Y1 - 1.05)) ** 0.85 * 0.72);
  const pos = [], idx = [];
  for (let r = 0; r <= ROWS; r++) {
    const y = Y0 + ((Y1 - Y0) * r) / ROWS, [d, w] = radius(y), a0 = gap(y);
    for (let k = 0; k <= COLS; k++) {
      const a = a0 + ((Math.PI * 2 - a0 * 2) * k) / COLS;
      pos.push(Math.cos(a) * d * U, y * U, Math.sin(a) * w * U);
      if (r < ROWS && k < COLS) {
        const i = r * (COLS + 1) + k;
        idx.push(i, i + COLS + 1, i + 1, i + 1, i + COLS + 1, i + COLS + 2);
      }
    }
  }
  const vest = new THREE.BufferGeometry();
  vest.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  vest.setIndex(idx);
  vest.computeVertexNormals();
  g.add(new THREE.Mesh(vest, cloth));
  // ve áo theo mép chữ V
  for (const s of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const y = 1.03 + (Y1 - 1.03) * (i / 10), [d, w] = radius(y), a = gap(y) * s;
      pts.push(new THREE.Vector3(Math.cos(a) * d * U, y * U, Math.sin(a) * w * U));
    }
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.013 * U, 6), satin));
  }
  for (let i = 0; i < 3; i++) {
    const y = 0.9 + i * 0.055, b = new THREE.Mesh(new THREE.SphereGeometry(0.011 * U, 10, 8), gold);
    b.position.set((radius(y)[0] + 0.004) * U, y * U, 0.022 * U);
    g.add(b);
  }
  // nơ cổ
  const bow = new THREE.Group();
  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.ConeGeometry(0.036 * U, 0.075 * U, 4), satin);
    wing.rotation.x = -s * Math.PI / 2;
    wing.position.z = s * 0.04 * U;
    wing.scale.x = 0.5;
    bow.add(wing);
  }
  bow.add(new THREE.Mesh(new THREE.BoxGeometry(0.024 * U, 0.03 * U, 0.026 * U), gold));
  bow.position.set(0.148 * U, 1.372 * U, 0);
  g.add(bow);
  // bảng tên
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.15 * U, 0.055 * U), new THREE.MeshStandardMaterial({
    roughness: 0.4, map: canvasTexture(256, 94, (c, w, h) => {
      c.fillStyle = '#d9a04a'; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#5b3a10'; c.lineWidth = 6; c.strokeRect(5, 5, w - 10, h - 10);
      c.fillStyle = '#23140a'; c.font = '900 62px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('ĐĂNG', w / 2, h / 2 + 4);
    }),
  }));
  const a = 0.95, [d, w] = radius(1.2);
  tag.position.set(Math.cos(a) * (d + 0.012) * U, 1.2 * U, Math.sin(a) * (w + 0.012) * U);
  tag.rotation.y = Math.PI / 2 - a * 0.62;
  g.add(tag);
  return g;
}

// ---------------------------------------------------------------- dealer
const DOWN = new THREE.Vector3(0, -1, 0);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
const q1 = new THREE.Quaternion();

class Dealer {
  constructor(cfg) {
    this.root = buildHeroAvatar('dang', cfg, 'def');
    this.root.position.set(0, 0, DEALER_Z);
    this.root.rotation.y = Math.PI; // quay mặt về người chơi
    const ud = this.root.userData.mesh.userData;
    this.body = ud.bodyGroup;
    this.body.add(dealerOutfit());
    this.head = ud.slim.head;
    this.arms = { right: ud.slim.arms[0], left: ud.slim.arms[1] }; // tay của dealer; tay phải ở bên trái màn hình
    this.root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    this.rest = {
      right: new THREE.Vector3(-0.2, TOP + 0.07, -0.2),
      left: new THREE.Vector3(0.2, TOP + 0.07, -0.2),
    };
    this.hand = { right: this.rest.right.clone(), left: this.rest.left.clone() };
    this.goal = { right: null, left: null }; // Vector3 thế giới khi tay đang làm việc
    this.look = new THREE.Vector3(0, 1.45, 2.4);
    this.lookGoal = this.look.clone();
    this.lean = 0;
    this.nodUntil = 0;
  }

  _aimArm(arm, world) {
    // IK hai khớp trong hệ toạ độ của thân; khuỷu tay chĩa ra ngoài và ra sau
    const S = arm.home, T = this.body.worldToLocal(v1.copy(world));
    const dir = v2.copy(T).sub(S), max = arm.l1 + arm.l2 - 0.2;
    const len = Math.min(max, Math.max(Math.abs(arm.l1 - arm.l2) + 0.5, dir.length()));
    dir.normalize();
    const a = (arm.l1 ** 2 - arm.l2 ** 2 + len ** 2) / (2 * len), h = Math.sqrt(Math.max(0, arm.l1 ** 2 - a * a));
    const pole = v3.set(-0.55, -0.5, arm.side * 0.85);
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const elbow = pole.multiplyScalar(h).addScaledVector(dir, a);
    arm.upper.quaternion.setFromUnitVectors(DOWN, v4.copy(elbow).normalize());
    const fore = dir.multiplyScalar(len).sub(elbow).normalize();
    q1.copy(arm.upper.quaternion).invert();
    arm.fore.quaternion.setFromUnitVectors(DOWN, fore.applyQuaternion(q1));
  }

  update(dt, now) {
    const k = 1 - Math.exp(-dt * 16), kl = 1 - Math.exp(-dt * 7);
    let reach = 0;
    for (const side of ['right', 'left']) {
      const g = this.goal[side];
      v1.copy(g || this.rest[side]);
      if (!g) v1.y += Math.sin(now * 1.7 + (side === 'left' ? 0.6 : 0)) * 0.004;
      this.hand[side].lerp(v1, g ? k : 1 - Math.exp(-dt * 9));
      if (g) reach = Math.max(reach, clamp01((g.z + 0.2) / 0.5));
    }
    this.lean += (reach * 0.14 - this.lean) * kl;
    const breath = Math.sin(now * 1.7) * 0.006;
    this.body.rotation.z = -this.lean - 0.02 - breath;
    this.body.updateWorldMatrix(true, false);
    this._aimArm(this.arms.right, this.hand.right);
    this._aimArm(this.arms.left, this.hand.left);
    this.look.lerp(this.lookGoal, kl);
    const dx = this.look.x, dz = this.look.z - DEALER_Z, dy = this.look.y - 1.62;
    const nod = now < this.nodUntil ? Math.sin((this.nodUntil - now) * 9) * 0.1 : 0;
    this.head.rotation.set(Math.sin(now * 0.8) * 0.015, Math.max(-0.5, Math.min(0.5, Math.atan2(dx, dz))),
      Math.max(-0.26, Math.min(0.15, Math.atan2(dy, Math.hypot(dx, dz)))) + this.lean * 0.6 + nod);
  }
}

/** Ảnh dealer Đăng nền trong suốt cho thẻ Baccarat ở sảnh 7xbet; trả về '' nếu máy không có WebGL. */
export function renderDealerPortrait(cfg, size = 380) {
  try {
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(size, size, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene(), dealer = new Dealer(cfg), camera = new THREE.PerspectiveCamera(20, 1, 0.1, 10);
    const key = new THREE.DirectionalLight(0xfff1e0, 2.4);
    key.position.set(-1.5, 3, 3);
    scene.add(dealer.root, key, new THREE.HemisphereLight(0xffe8d0, 0x3a2a28, 1.5));
    for (let i = 0; i < 40; i++) dealer.update(0.05, 0);
    camera.position.set(0, 1.62, 2);
    camera.lookAt(0, 1.38, DEALER_Z);
    renderer.render(scene, camera);
    const url = renderer.domElement.toDataURL('image/png');
    renderer.dispose();
    renderer.forceContextLoss();
    return url;
  } catch (err) {
    console.warn('[baccarat] Không vẽ được ảnh dealer:', err);
    return '';
  }
}

// ---------------------------------------------------------------- cảnh
export class BaccaratTable3D {
  constructor(canvas, cfg) {
    this.canvas = canvas;
    this.now = 0;
    this.anims = [];
    this.cards = { player: [], banker: [] };
    this.trash = []; // bài đang được dọn
    this.chips = new Map(); // cửa -> nhóm chip
    this.faceTex = new Map();
    this.zoom = 0;
    this.zoomGoal = 0;
    this.handJobs = { right: 0, left: 0 };

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x120b0c);
    this.camera = new THREE.PerspectiveCamera(30, 2, 0.1, 30);
    this._buildRoom();
    this._buildTable();
    this.dealer = new Dealer(cfg);
    this.scene.add(this.dealer.root);
    this.cardGeo = roundedCardGeometry();
    this.backMat = new THREE.MeshStandardMaterial({ map: canvasTexture(300, 416, drawBack), roughness: 0.55 });
    this.blankMat = new THREE.MeshStandardMaterial({ color: 0xf7f2e6, roughness: 0.6 });
  }

  _buildRoom() {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(11, 4.4), new THREE.MeshBasicMaterial({ map: canvasTexture(1536, 580, drawWall) }));
    wall.position.set(0, 1.35, -2.2);
    this.scene.add(wall);
    this.scene.add(new THREE.HemisphereLight(0xffe8d0, 0x2a1512, 0.9));
    const lamp = new THREE.SpotLight(0xffe2b8, 17, 7, 0.75, 0.6, 1.6);
    lamp.position.set(0.3, 3.3, 1.1);
    lamp.target.position.set(0, TOP, 0.05);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(1024, 1024);
    lamp.shadow.bias = -0.0004;
    lamp.shadow.normalBias = 0.01;
    this.scene.add(lamp, lamp.target);
    const face = new THREE.DirectionalLight(0xfff1e0, 0.9);
    face.position.set(-1.2, 2.4, 4);
    this.scene.add(face);
    const rim = new THREE.DirectionalLight(0xff9f6b, 0.9);
    rim.position.set(2, 2.6, -2);
    this.scene.add(rim);
  }

  _buildTable() {
    const table = new THREE.Group();
    const flat = (shape, depth, bevel) => {
      const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 40 });
      return g.rotateX(-Math.PI / 2);
    };
    const leather = new THREE.MeshStandardMaterial({ color: 0x2b1512, roughness: 0.45 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x1c0f0b, roughness: 0.6 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xc08a3a, metalness: 0.8, roughness: 0.35 });
    const rim = new THREE.Mesh(flat(tableShape(0.07), 0.05, 0.03), leather);
    rim.position.y = TOP - 0.085;
    const trim = new THREE.Mesh(flat(tableShape(0.105), 0.012, 0), gold);
    trim.position.y = TOP - 0.105;
    const base = new THREE.Mesh(flat(tableShape(0.02), 0.5, 0), wood);
    base.position.y = TOP - 0.62;
    const geo = new THREE.ShapeGeometry(tableShape(0), 40).rotateX(-Math.PI / 2), p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - FELT.x0) / FELT.w, 1 - (p.getZ(i) - FELT.z0) / FELT.h);
    const felt = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: canvasTexture(2048, 819, drawFelt), roughness: 0.95 }));
    felt.position.y = TOP;
    for (const m of [rim, felt, base]) m.receiveShadow = true;
    table.add(base, trim, rim, felt);

    // hộp bài
    const shoe = new THREE.Group(), black = new THREE.MeshStandardMaterial({ color: 0x141116, roughness: 0.35 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.17, 0.44), black);
    box.position.set(0, 0.085, -0.02);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.02, 0.03), gold);
    lip.position.set(0, 0.165, 0.2);
    this.shoeCard = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.12), new THREE.MeshStandardMaterial({ color: 0x4c0b14, roughness: 0.6 }));
    this.shoeCard.position.set(0, 0.085, 0.203);
    shoe.add(box, lip, this.shoeCard);
    shoe.position.set(SHOE.x, TOP, SHOE.z);
    shoe.rotation.y = -0.45;
    // khay bài đã dùng
    const tray = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.03, 0.38), black);
    tray.position.set(DISCARD.x, TOP + 0.015, DISCARD.z);
    tray.rotation.y = 0.4;
    for (const o of [box, tray]) { o.castShadow = true; o.receiveShadow = true; }
    table.add(shoe, tray);
    this.scene.add(table);
  }

  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (this.w === w && this.h === h && this.dpr === dpr) return;
    this.w = w; this.h = h; this.dpr = dpr;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ---------- hoạt ảnh ----------
  _anim(delay, dur, update, done) {
    this.anims.push({ at: this.now + delay, dur, update, done });
  }

  /** Cho một tay làm việc trong khoảng thời gian; path(t) trả về vị trí bàn tay. */
  _hand(side, delay, dur, path) {
    this._anim(delay, dur, (t) => {
      if (t === 0) this.handJobs[side]++;
      this.dealer.goal[side] = path(t);
    }, () => {
      if (--this.handJobs[side] <= 0) { this.handJobs[side] = 0; this.dealer.goal[side] = null; }
    });
  }

  _makeCard() {
    const g = new THREE.Group();
    const back = new THREE.Mesh(this.cardGeo, this.backMat), front = new THREE.Mesh(this.cardGeo, this.blankMat);
    back.rotation.x = -Math.PI / 2;
    back.position.y = 0.0015;
    // úp xuống dưới; khi lật quanh trục dọc (z) thì chữ xuôi về phía người chơi
    front.rotation.set(-Math.PI / 2, Math.PI, 0);
    front.position.y = -0.0015;
    back.castShadow = front.castShadow = true;
    back.receiveShadow = front.receiveShadow = true;
    g.add(back, front);
    g.userData.front = front;
    this.scene.add(g);
    return g;
  }

  _setFace(card, id) {
    if (!this.faceTex.has(id)) this.faceTex.set(id, new THREE.MeshStandardMaterial({ map: canvasTexture(300, 416, drawFace(id)), roughness: 0.55 }));
    card.userData.front.material = this.faceTex.get(id);
    card.userData.face = id;
  }

  _spot(side, i) {
    const [x, z] = SPOTS[side][i];
    return { pos: new THREE.Vector3(x, TOP + 0.006, z), yaw: i === 2 ? Math.PI / 2 : 0 };
  }

  /** So bài trên bàn với trạng thái server; animate = false khi mới vào giữa ván. */
  sync(state, animate) {
    if (state.player.length < this.cards.player.length || state.banker.length < this.cards.banker.length) this._clearCards(animate);
    for (const side of ['player', 'banker']) {
      let flips = 0;
      state[side].forEach((face, i) => {
        let card = this.cards[side][i];
        const { pos, yaw } = this._spot(side, i);
        if (!card) {
          card = this.cards[side][i] = this._makeCard();
          if (animate) {
            this._deal(card, pos, yaw);
            if (face) this._flip(card, face, side, 0.78);
          } else {
            card.position.copy(pos);
            card.rotation.y = yaw;
          }
        }
        if (face && card.userData.face !== face && !card.userData.flipping) {
          if (animate) this._flip(card, face, side, flips++ * 0.42);
          else { this._setFace(card, face); card.rotation.z = Math.PI; }
        }
      });
    }
  }

  _deal(card, to, yaw) {
    const from = new THREE.Vector3(SHOE.x - 0.12, TOP + 0.09, SHOE.z + 0.24);
    const mid = new THREE.Vector3(0.42, TOP + 0.05, -0.02);
    card.visible = false;
    card.position.copy(from);
    // tay trái của dealer rút lá từ hộp bài rồi đẩy đi
    this._hand('left', 0, 0.6, (t) => (t < 0.35 ? v1.copy(from) : v1.lerpVectors(from, mid, smooth((t - 0.35) / 0.65))).clone().setY(TOP + 0.09));
    this.dealer.lookGoal.set(0.7, TOP, 0.1);
    this._anim(0.2, 0.62, (t) => {
      if (t === 0) this.onSound?.('deal');
      card.visible = true;
      if (t < 0.5) card.position.lerpVectors(from, mid, smooth(t / 0.5));
      else card.position.lerpVectors(mid, to, easeOut((t - 0.5) / 0.5));
      card.rotation.y = -0.45 * (1 - t) + yaw * smooth(t);
      if (t > 0.5) this.dealer.lookGoal.set(to.x, TOP, to.z);
    });
  }

  _flip(card, face, side, delay) {
    card.userData.flipping = true;
    this._setFace(card, face);
    const hand = side === 'player' ? 'right' : 'left', s = side === 'player' ? -1 : 1;
    const base = () => v2.set(card.position.x, TOP + 0.04, card.position.z - CARD_H * 0.42);
    this._hand(hand, delay, 0.55, (t) => base().clone().setX(card.position.x + s * 0.1 * (0.5 - t)).setY(TOP + 0.05 + Math.sin(t * Math.PI) * 0.09));
    this._anim(delay + 0.12, 0.38, (t) => {
      if (t === 0) this.onSound?.('flip');
      const k = smooth(t);
      card.rotation.z = Math.PI * k;
      card.position.y = TOP + 0.006 + Math.sin(k * Math.PI) * CARD_W * 0.55;
      this.dealer.lookGoal.set(card.position.x, TOP, card.position.z);
    }, () => { card.userData.flipping = false; });
  }

  _clearCards(animate) {
    const all = [...this.cards.player, ...this.cards.banker];
    this.cards = { player: [], banker: [] };
    if (!animate) { all.forEach((c) => this.scene.remove(c)); this.anims = []; this.dealer.goal.right = this.dealer.goal.left = null; this.handJobs = { right: 0, left: 0 }; return; }
    const end = new THREE.Vector3(DISCARD.x + 0.1, TOP + 0.09, DISCARD.z + 0.1);
    this._hand('right', 0, 0.8, (t) => v1.lerpVectors(v2.set(-0.1, TOP + 0.08, 0.02), end, smooth(t)).clone());
    this.dealer.lookGoal.set(-0.8, TOP, 0);
    this._anim(0.8, 0.1, () => this.lookAtPlayers());
    all.forEach((c, i) => {
      const p0 = c.position.clone(), r0 = c.rotation.y;
      this._anim(i * 0.03, 0.65, (t) => {
        const k = smooth(t);
        c.position.set(p0.x + (DISCARD.x - p0.x) * k, p0.y + 0.03 * k + i * 0.002, p0.z + (DISCARD.z - p0.z) * k);
        c.rotation.y = r0 + (0.4 - r0) * k;
      }, () => this.scene.remove(c));
    });
  }

  // ---------- chip ----------
  /** pots: tổng tiền mỗi cửa; chồng chip cao dần theo số tiền. */
  setPots(pots) {
    for (const [side, x] of Object.entries(CHIP_SPOTS)) {
      const amount = pots[side] || 0;
      const n = amount > 0 ? Math.min(22, 2 + Math.floor(Math.log10(amount / 1000 + 1) * 4)) : 0;
      let g = this.chips.get(side);
      if (!g && !n) continue;
      if (!g) {
        g = new THREE.Group();
        g.position.set(x, TOP, CHIP_Z - 0.03);
        g.userData.n = 0;
        this.scene.add(g);
        this.chips.set(side, g);
      }
      while (g.children.length > n) g.remove(g.children[g.children.length - 1]);
      while (g.children.length < n) {
        const i = g.children.length, chip = this._chip(i), col = Math.floor(i / 8), y = 0.008 + (i % 8) * 0.0155;
        chip.position.set((col === 0 ? 0 : col === 1 ? 0.085 : -0.085) + ((i * 37) % 7 - 3) * 0.0011, y, ((i * 53) % 7 - 3) * 0.0011);
        chip.rotation.y = i * 1.3;
        g.add(chip);
        this._anim(0, 0.22, (t) => { chip.position.y = y + (1 - easeOut(t)) * 0.16; });
      }
    }
  }

  _chip(i) {
    if (!this.chipGeo) {
      this.chipGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.0145, 28);
      this.chipMats = CHIP_COLORS.map((color) => {
        const hex = `#${color.toString(16).padStart(6, '0')}`;
        const side = canvasTexture(256, 16, (c, w, h) => { c.fillStyle = hex; c.fillRect(0, 0, w, h); c.fillStyle = '#f5ead2'; for (let k = 0; k < 8; k++) c.fillRect(k * 32 + 9, 0, 14, h); });
        const top = canvasTexture(128, 128, (c, w) => {
          c.fillStyle = hex; c.fillRect(0, 0, w, w);
          c.strokeStyle = '#f5ead2'; c.lineWidth = 12; c.setLineDash([20, 28]); c.beginPath(); c.arc(64, 64, 56, 0, 7); c.stroke();
          c.setLineDash([]); c.lineWidth = 3; c.beginPath(); c.arc(64, 64, 38, 0, 7); c.stroke();
          c.fillStyle = '#f5ead2'; c.font = '900 34px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('7x', 64, 66);
        });
        const mk = (map) => new THREE.MeshStandardMaterial({ map, roughness: 0.5 });
        return [mk(side), mk(top), mk(top)];
      });
    }
    const m = new THREE.Mesh(this.chipGeo, this.chipMats[Math.floor(i / 2) % this.chipMats.length]);
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  /** Kết ván: cửa thua dealer gom về, cửa thắng (và cửa được hoàn) đẩy về phía người chơi. */
  payChips(returned) {
    for (const [side, g] of this.chips) {
      this.chips.delete(side);
      const p0 = g.position.clone(), back = returned.includes(side);
      const to = back ? new THREE.Vector3(p0.x * 0.9, TOP + 0.01, 1.25) : new THREE.Vector3(0, TOP + 0.02, -0.34);
      if (!back) this._hand('right', 0.5, 0.9, (t) => v1.lerpVectors(p0, to, smooth(t)).clone().setY(TOP + 0.09));
      this._anim(back ? 2.2 : 0.7, 0.75, (t) => {
        g.position.lerpVectors(p0, to, smooth(t));
        g.scale.setScalar(1 - 0.6 * clamp01((t - 0.7) / 0.3));
      }, () => this.scene.remove(g));
    }
  }

  clearChips() {
    for (const g of this.chips.values()) this.scene.remove(g);
    this.chips.clear();
  }

  // ---------- cử chỉ của dealer ----------
  gesture(kind) {
    const d = this.dealer;
    if (kind === 'invite') { // xoè hai tay mời cược
      d.lookGoal.set(0, 1.5, 2.4);
      this._hand('right', 0.1, 1.5, (t) => new THREE.Vector3(-0.2 - 0.36 * Math.sin(t * Math.PI), TOP + 0.09 + 0.12 * Math.sin(t * Math.PI), -0.14 + 0.18 * Math.sin(t * Math.PI)));
      this._hand('left', 0.1, 1.5, (t) => new THREE.Vector3(0.2 + 0.36 * Math.sin(t * Math.PI), TOP + 0.09 + 0.12 * Math.sin(t * Math.PI), -0.14 + 0.18 * Math.sin(t * Math.PI)));
    } else if (kind === 'close') { // gạt tay: hết giờ cược
      d.lookGoal.set(0, 1.4, 2.4);
      this._hand('right', 0, 0.75, (t) => new THREE.Vector3(-0.35 + 0.6 * smooth(t), TOP + 0.13, 0.02));
    } else { // chỉ vào bên thắng rồi gật đầu
      const x = kind === 'player' ? -0.45 : kind === 'banker' ? 0.45 : 0;
      d.lookGoal.set(x * 0.5, 1.3, 2.4);
      d.nodUntil = this.now + 0.8;
      const hand = x > 0 ? 'left' : 'right';
      this._hand(hand, 0, 1.1, (t) => new THREE.Vector3(x, TOP + 0.1 + 0.05 * Math.sin(t * Math.PI), -0.05));
    }
  }

  lookAtPlayers() { this.dealer.lookGoal.set(0, 1.5, 2.4); }

  /** Vị trí trên màn hình (px trong khung canvas) của đầu dealer, để đặt bóng thoại. */
  headScreen() {
    v1.set(0.17, 1.72, DEALER_Z).project(this.camera);
    return { x: (v1.x * 0.5 + 0.5) * this.w, y: (0.5 - v1.y * 0.5) * this.h };
  }

  render(dt) {
    this.now += dt;
    this.resize();
    if (!this.w) return;
    const live = this.anims; // hoạt ảnh có thể tạo thêm hoạt ảnh mới trong lúc chạy
    this.anims = [];
    for (const a of live) {
      if (this.now < a.at) { this.anims.push(a); continue; }
      if (!a.started) { a.started = true; a.update(0); }
      const t = clamp01((this.now - a.at) / a.dur);
      if (t > 0) a.update(t);
      if (t >= 1) a.done?.();
      else this.anims.push(a);
    }
    this.dealer.update(dt, this.now);
    // Lúc chia bài máy quay nhích lại gần bàn cho dễ đọc bài
    this.zoom += (this.zoomGoal - this.zoom) * (1 - Math.exp(-dt * 2.2));
    const z = this.zoom, narrow = Math.max(0, 2.5 / this.camera.aspect - 1); // khung hẹp thì lùi ra cho đủ bề ngang bàn
    this.camera.position.set(Math.sin(this.now * 0.12) * 0.03, 2.25 + 0.1 * z + narrow * 0.7, 3.35 - 0.45 * z + narrow * 2.2);
    this.camera.lookAt(0, 1.22 - 0.1 * z, -0.05);
    this.renderer.render(this.scene, this.camera);
  }
}
