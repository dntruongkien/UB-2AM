// UB Tactical — chế độ bắn súng góc nhìn thứ nhất (bãi tập hình hộp).
// Chạy hoàn toàn ở trình duyệt: súng, lựu đạn/khói/chớp sáng và hình nộm mục tiêu.
// Đơn vị: mét, giây, độ (với độ nảy tâm / độ giật).
import * as THREE from 'three';
import {
  buildUongBiCampus,
  resolveCampusPhysics,
  drawCampusMinimap,
  CAMPUS_SPAWNS,
  CAMPUS_BOUNDS,
} from './mapUongBi.js';
import { minimapIntel } from './minimapIntel.js';
import { buildTheRange } from './mapTheRange.js';
import { gfx, onGfxChange, pixelRatio, setLiteMaterials, thinLeaves, setSunShadow, FramePacer, LEAF_KEEP } from './graphics.js';
import { updateHeroMesh } from './animator.js';
import { fitGunModel } from './gunModels.js';
import { buildHeroAvatar, Outline, HITBOX, HERO_H, CROUCH_DROP } from './fpsHero.js';
import { buildOniPhantom } from './oniPhantom.js';
import { buildBlastXPhantom } from './blastXPhantom.js';
import { buildGaiaVandal } from './gaiaVandal.js';
import { buildKuronamiVandal } from './kuronamiVandal.js';
import { buildKnife, buildNade, nadeGeometry, ViewAnimator } from './viewAnim.js';
import { BodyAnimator, DummyAnimator, limb } from './fpsBodyAnim.js';

let HERO_CFG_PROMISE = null;
function loadHeroConfig() {
  if (!HERO_CFG_PROMISE) {
    HERO_CFG_PROMISE = fetch('/shared/game_config.json', { cache: 'no-store' })
      .then((r) => r.json()).then((c) => c.heroes || {}).catch(() => ({}));
  }
  return HERO_CFG_PROMISE;
}

const DEG = Math.PI / 180;
const ARENA = { hx: 18, hz: 26, h: 7 };
const SPAWN = { x: 0, z: 23, yaw: 0 };
const EYE = 1.62;
const EYE_CROUCH = 1.15;
const RUN_SPEED = 5.0; // Giảm tốc độ di chuyển đầm, giống nhịp di chuyển chiến thuật Valorant
const WALK_MUL = 0.50;
const CROUCH_MUL = 0.38;
const GROUND_ACCEL = 52; // m/s² — dừng nhanh để counter-strafe nhưng không bị giật quá gắt
const AIR_ACCEL = 7;
const GRAVITY = 17;
const JUMP_V = 5.3;
const PLAYER_R = 0.35;
const BASE_FOV = 75;
const SENS_KEY = 'ub2am_fps_sens';
const CROSSHAIR_KEY = 'ub2am_fps_crosshair';
// Tâm ngắm chọn được trong cài đặt (ảnh 128×128, hình tâm nằm giữa). Mặc định: Florescent.
const CROSSHAIRS = {
  florescent: { name: 'Florescent', src: '/images/crosshair/florescent.png' },
  'small-dot': { name: 'Small Dot', src: '/images/crosshair/small-dot.png' },
  yay: { name: 'Yay', src: '/images/crosshair/yay.png' },
};

// ----------------------------------------------------------------------------
// Bảng súng. dmg: [[đến_mét, đầu, thân, chân], ...]
// spread (độ): base = phát đầu khi đứng yên; perShot/max = nở tâm khi xả;
//   recover = số "phát" hồi mỗi giây; run/walk/air = cộng thêm khi di chuyển.
// recoil (độ): up/upMax = giật dọc; side/sideAfter = lắc ngang sau N viên;
//   ease = mấy viên đầu giật nhẹ: tăng dần từ 35%, đủ mức sau N viên.
// ----------------------------------------------------------------------------
export const WEAPONS = {
  ranger: {
    name: 'Classic', cat: 'Súng lục', slot: 'secondary', auto: false, rate: 6.5, mag: 12, reserve: 36,
    reload: 1.75, equip: 0.5, move: 1.0, model: 'pistol', color: 0x3f4654,
    dmg: [[30, 78, 26, 22], [999, 66, 22, 18]],
    spread: { base: 0.4, perShot: 0.55, max: 2.6, recover: 7, run: 3.0, walk: 0.9, air: 8, crouch: 0.85 },
    recoil: { up: 0.55, upMax: 3, side: 0.3, sideAfter: 3, ease: 4 },
    sound: { f: 2600, d: 0.11, v: 0.55, thump: 0.5 },
  },
  magnum: {
    name: 'Sheriff', cat: 'Súng lục', slot: 'secondary', auto: false, rate: 2.4, mag: 6, reserve: 24,
    reload: 2.25, equip: 0.6, move: 1.0, model: 'revolver', color: 0x6b5b3e,
    dmg: [[30, 159, 55, 46], [999, 145, 50, 43]],
    spread: { base: 0.25, perShot: 2.0, max: 4, recover: 3, run: 4.5, walk: 1.6, air: 10, crouch: 0.85 },
    recoil: { up: 3.2, upMax: 6, side: 0.6, sideAfter: 1, ease: 3 },
    sound: { f: 1500, d: 0.22, v: 0.85, thump: 1 },
  },
  hornet: {
    name: 'Spectre', cat: 'Tiểu liên', slot: 'primary', auto: true, rate: 13.3, mag: 30, reserve: 90,
    reload: 2.25, equip: 0.75, move: 0.97, model: 'smg', color: 0x2f3b4a, silenced: true,
    dmg: [[20, 78, 26, 22], [999, 66, 22, 18]],
    spread: { base: 0.4, perShot: 0.17, max: 2.8, recover: 7, run: 1.6, walk: 0.45, air: 6, crouch: 0.85 },
    recoil: { up: 0.32, upMax: 3.2, side: 0.45, sideAfter: 6, ease: 5 },
    sound: { f: 1800, d: 0.07, v: 0.32, thump: 0 },
  },
  breaker: {
    name: 'Judge', cat: 'Shotgun', slot: 'primary', auto: true, rate: 3.5, mag: 7, reserve: 21,
    reload: 2.2, equip: 0.9, move: 0.95, model: 'shotgun', color: 0x4a3b2f, pellets: 12,
    dmg: [[10, 34, 17, 14], [15, 24, 12, 10], [999, 12, 6, 5]],
    spread: { base: 3.4, perShot: 0, max: 0, recover: 5, run: 0.6, walk: 0, air: 1.5, crouch: 1 },
    recoil: { up: 2.2, upMax: 4.5, side: 0.4, sideAfter: 1, ease: 3 },
    sound: { f: 1200, d: 0.25, v: 0.95, thump: 1.2 },
  },
  thunder: {
    name: 'Vandal', cat: 'Súng trường', slot: 'primary', auto: true, rate: 9.75, mag: 25, reserve: 75,
    reload: 2.5, equip: 1.0, move: 0.93, model: 'rifle', color: 0x3a2f45, ads: 1.25,
    dmg: [[999, 160, 40, 34]],
    spread: { base: 0.25, perShot: 0.32, max: 4, recover: 5.5, run: 6, walk: 1.7, air: 10, crouch: 0.85 },
    recoil: { up: 0.95, upMax: 7, side: 0.85, sideAfter: 6, ease: 5 },
    sound: { f: 1900, d: 0.14, v: 0.7, thump: 0.9 },
  },
  ghost: {
    name: 'Phantom', cat: 'Súng trường', slot: 'primary', auto: true, rate: 11, mag: 30, reserve: 90,
    reload: 2.5, equip: 1.0, move: 0.93, model: 'rifle_silenced', color: 0x2c3e3a, ads: 1.25, silenced: true,
    dmg: [[15, 156, 39, 33], [30, 140, 35, 29], [999, 124, 31, 26]],
    spread: { base: 0.2, perShot: 0.26, max: 3.6, recover: 6, run: 6, walk: 1.7, air: 10, crouch: 0.85 },
    recoil: { up: 0.8, upMax: 6, side: 0.7, sideAfter: 7, ease: 5 },
    sound: { f: 2200, d: 0.08, v: 0.38, thump: 0 },
  },
  longbow: {
    name: 'Operator', cat: 'Bắn tỉa', slot: 'primary', auto: false, rate: 0.75, mag: 5, reserve: 10,
    reload: 3.7, equip: 1.2, move: 0.85, model: 'sniper', color: 0x2e3a2a, scope: 2.5,
    dmg: [[999, 255, 150, 127]],
    spread: { base: 0, unscoped: 5, perShot: 0, max: 0, recover: 2, run: 6, walk: 3, air: 10, crouch: 1 },
    recoil: { up: 4, upMax: 6, side: 0, sideAfter: 9, ease: 2 },
    sound: { f: 900, d: 0.35, v: 1, thump: 1.6 },
  },
  knife: {
    name: 'Tactical Knife', cat: 'Cận chiến', slot: 'melee', melee: true, rate: 2.0, heavyRate: 1.0,
    range: 2.3, equip: 0.35, move: 1.07, model: 'knife', color: 0x8b95a5,
    dmgLight: 50, dmgHeavy: 75, dmgBack: 150,
  },
};

// Thời gian (giây) để tâm hồi hẳn về vị trí cũ sau khi ngừng bắn
const RECOIL_RESET = { ranger: 0.28, magnum: 0.2, hornet: 0.3, breaker: 0.4, thunder: 0.375, ghost: 0.35, longbow: 0.5 };

const UTILS = {
  frag: { name: 'Lựu đạn', key: '4', max: 1, color: 0x3d4a2c, use: 'Nổ gây sát thương quanh chỗ rơi.' },
  smoke: { name: 'Khói', key: '5', max: 2, color: 0x8a939c, use: 'Tạo màn khói che tầm nhìn.' },
  flash: { name: 'Chớp sáng', key: '6', max: 2, color: 0xe8e8e0, use: 'Làm loá mắt người nhìn vào.' },
};

// Bảng mua đồ: mỗi cột một hàng trên, một hàng dưới, mỗi ô là [tên nhóm, súng]
const BUY_COLUMNS = [
  [['Súng lục', 'ranger'], ['', 'magnum']],
  [['Tiểu liên', 'hornet'], ['Shotgun', 'breaker']],
  [['Súng trường', 'thunder'], ['', 'ghost']],
  [['Bắn tỉa', 'longbow']],
];

// ----------------------------------------------------------------------------
// Âm thanh tổng hợp bằng WebAudio (không cần file)
// ----------------------------------------------------------------------------
class FpsAudio {
  constructor() { this.ctx = null; }
  ensure() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.45;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return this.ctx;
  }
  _noise(t, f, dur, vol, type = 'lowpass', out = this.master) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const flt = this.ctx.createBiquadFilter();
    flt.type = type;
    flt.frequency.value = f;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(flt).connect(g).connect(out);
    src.start(t, Math.random() * 0.5, dur + 0.05);
  }
  _tone(t, f0, f1, dur, vol, type = 'sine', out = this.master) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  shot(s) {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime;
    this._noise(t, s.f * (0.9 + Math.random() * 0.2), s.d, s.v);
    if (s.thump) this._tone(t, 150, 45, 0.12, 0.5 * s.thump);
  }
  click() { if (this.ensure()) this._tone(this.ctx.currentTime, 2400, 1800, 0.03, 0.15, 'square'); }
  // tiếng cơ khí, ViewAnimator gọi đúng lúc tay chạm súng
  gunPart(kind) {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime;
    const [f, d, v, tone] = { magOut: [1700, 0.05, 0.22, 420], magIn: [1100, 0.07, 0.34, 260], boltBack: [2600, 0.06, 0.24, 700], boltFwd: [2000, 0.05, 0.32, 480], boltUp: [3000, 0.03, 0.14, 900], slap: [1500, 0.05, 0.24, 340], cylOpen: [2800, 0.05, 0.16, 800], cylClose: [1800, 0.05, 0.30, 520], dump: [4200, 0.16, 0.14, 1900], pin: [3800, 0.04, 0.16, 1500] }[kind] || [1500, 0.04, 0.2, 500];
    this._noise(t, f, d, v, 'bandpass');
    this._tone(t, tone, tone * 0.6, 0.035, v * 0.3, 'triangle');
  }
  hit(head) {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime;
    if (head) this._tone(t, 2100, 1900, 0.16, 0.28);
    else this._tone(t, 900, 700, 0.06, 0.18, 'triangle');
  }
  kill() { if (this.ensure()) { const t = this.ctx.currentTime; this._tone(t, 660, 990, 0.18, 0.22, 'triangle'); } }
  swing() { if (this.ensure()) this._noise(this.ctx.currentTime, 3200, 0.12, 0.25, 'bandpass'); }
  throwSound() { if (this.ensure()) this._noise(this.ctx.currentTime, 900, 0.15, 0.2, 'bandpass'); }
  bounce() { if (this.ensure()) this._tone(this.ctx.currentTime, 500, 300, 0.05, 0.12, 'triangle'); }
  explode(vol = 1) {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime;
    this._noise(t, 700, 0.9, 1.0 * vol);
    this._tone(t, 90, 30, 0.6, 0.9 * vol);
  }
  smoke() { if (this.ensure()) this._noise(this.ctx.currentTime, 2500, 1.6, 0.25, 'highpass'); }
  flashPop(ring) {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime;
    this._noise(t, 4000, 0.12, 0.6, 'highpass');
    if (ring > 0) this._tone(t, 3600, 3400, 0.4 + ring * 2.2, 0.08 * ring);
  }
  step() { if (this.ensure()) this._noise(this.ctx.currentTime, 400, 0.06, 0.08, 'bandpass'); }
  // Bước chân của người khác. dir = hướng tới người đó theo hệ trục camera (x phải, y lên, -z trước mặt),
  // vol 0..1 theo khoảng cách, muffled = có tường hoặc sàn chắn giữa, land = tiếng tiếp đất
  footstep(dir, vol, muffled, land) {
    if (vol <= 0.01 || !this.ensure()) return;
    const t = this.ctx.currentTime;
    const pan = this.ctx.createPanner();
    pan.panningModel = 'HRTF'; // phân biệt được cả trước và sau lưng
    pan.rolloffFactor = 0; // độ to đã tính sẵn trong vol
    pan.positionX.value = dir.x; pan.positionY.value = dir.y; pan.positionZ.value = dir.z;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.value = muffled ? 520 : 3200;
    flt.connect(pan).connect(this.master);
    const v = vol * (land ? 1.5 : 1), k = 0.9 + Math.random() * 0.2;
    this._noise(t, 620 * k, land ? 0.13 : 0.08, 0.9 * v, 'bandpass', flt);
    this._tone(t, 125 * k, 55, land ? 0.13 : 0.08, 0.45 * v, 'sine', flt);
    setTimeout(() => pan.disconnect(), 600);
  }
}

// ----------------------------------------------------------------------------
// Tiện ích dựng hình
// ----------------------------------------------------------------------------
function gridTexture(base, line, accent) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = line;
  g.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke();
  }
  g.strokeStyle = accent;
  g.lineWidth = 4;
  g.strokeRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function softCircleTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.5, 'rgba(255,255,255,0.6)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function textSprite(text, color = '#7dd3fc') {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 96;
  const g = c.getContext('2d');
  g.font = 'bold 64px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(text, 128, 48);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(2.4, 0.9, 1);
  return sp;
}

function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

function cyl(r, len, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), mat);
  m.rotation.x = Math.PI / 2;
  m.position.set(x, y, z);
  return m;
}

// Bảng màu & hiệu ứng cho 12 skin súng Valorant (quay từ Hòm Vandal / Hòm Phantom trong SHOP)
const WEAPON_SKIN_THEMES = {
  vandal_matte:      { body: 0x14171c, upper: 0x262c36, hand: 0x1b2028, accent: 0x64748b, grip: 0x0b0d11, glow: 0x94a3b8, fx: 0xffe2a8, dot: 0xff4655 },
  vandal_sand:       { body: 0x8f744f, upper: 0xb5986e, hand: 0x6e583b, accent: 0xd6b37c, grip: 0x2b241c, glow: 0xd6b37c, fx: 0xffe2a8, dot: 0xf59e0b },
  vandal_cobalt:     { body: 0x1d3557, upper: 0x2c4f7c, hand: 0x16263d, accent: 0x60a5fa, grip: 0x0f172a, glow: 0x60a5fa, fx: 0x93c5fd, dot: 0x38bdf8 },
  vandal_crimson:    { body: 0x1c191d, upper: 0x7f1d1d, hand: 0x292026, accent: 0xef4444, grip: 0x111114, glow: 0xf87171, fx: 0xfca5a5, dot: 0xef4444 },
  vandal_kuronami:   { body: 0x1e293b, upper: 0x334155, hand: 0x1b2434, accent: 0xcbd5e1, grip: 0x111827, glow: 0x9dbcff, fx: 0x9dbcff, dot: 0x9dbcff },
  vandal_gaia:       { body: 0xd6cfc2, upper: 0xe7e1d6, hand: 0xc8bfb0, accent: 0xb8ad9b, grip: 0xa89f91, glow: 0xf43f5e, fx: 0xf43f5e, dot: 0xf43f5e },
  phantom_urban:     { body: 0x374151, upper: 0x4b5563, hand: 0x29303b, accent: 0x9ca3af, grip: 0x181c22, glow: 0x9ca3af, fx: 0xffe2a8, dot: 0x38bdf8 },
  phantom_forest:    { body: 0x1e3a28, upper: 0x2d5239, hand: 0x162b1e, accent: 0x4ade80, grip: 0x111a14, glow: 0x4ade80, fx: 0xbbf7d0, dot: 0x4ade80 },
  phantom_hazard:    { body: 0x1e2024, upper: 0xca8a04, hand: 0x2a2d33, accent: 0xfacc15, grip: 0x111215, glow: 0xfacc15, fx: 0xfde047, dot: 0xfacc15 },
  phantom_arctic:    { body: 0xdbe2ea, upper: 0xf1f5f9, hand: 0x94a3b8, accent: 0x64748b, grip: 0x334155, glow: 0xe2e8f0, fx: 0xe0f2fe, dot: 0x38bdf8 },
  phantom_oni:       { body: 0x991b1b, upper: 0x3d3d42, hand: 0x7f1d1d, accent: 0xeab308, grip: 0x18181b, glow: 0xffb52e, fx: 0xff6a3a, dot: 0xffb52e },
  phantom_blastx:    { body: 0x3a9422, upper: 0xdedfe3, hand: 0x62248c, accent: 0xdd7a30, grip: 0x3a9422, glow: 0x7ddc4a, fx: 0xffa552, dot: 0xff7a2a },
};

// Mô hình súng cầm tay chuẩn Valorant (viewmodel), trục -Z là nòng. Trả về { group, muzzle, fxColor }.
// arms: false -> chỉ có súng, không có tay cầm (dùng để trưng bày trong Kho đồ).
// Hai bàn tay do ViewAnimator (viewAnim.js) gắn vào. parts: các phần chuyển động (mag, slide, bolt, cyl).
export function buildViewModel(id, skinId = null) {
  const w = WEAPONS[id] || null;
  const util = UTILS[id] || null;
  const sk = skinId ? WEAPON_SKIN_THEMES[skinId] || null : null;
  const g = new THREE.Group();

  // Bảng vật liệu chuẩn Valorant Standard (tự đổi theo skin nếu có trang bị)
  const polymer = new THREE.MeshStandardMaterial({ color: sk ? sk.body : 0x1b1f26, roughness: sk ? 0.5 : 0.68, metalness: sk ? 0.42 : 0.28 });
  const gunmetal = new THREE.MeshStandardMaterial({ color: sk ? sk.hand : 0x2f3642, roughness: 0.42, metalness: 0.68 });
  const slate = new THREE.MeshStandardMaterial({ color: sk ? sk.upper : 0x454f5e, roughness: 0.36, metalness: 0.72 });
  const brushed = new THREE.MeshStandardMaterial({ color: sk ? sk.accent : 0x6b7687, roughness: 0.26, metalness: 0.88 });
  const silver = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.2, metalness: 0.92 });
  const gripMat = new THREE.MeshStandardMaterial({ color: sk ? sk.grip : 0x13161b, roughness: 0.85, metalness: 0.12 });
  const woodGrip = new THREE.MeshStandardMaterial({ color: 0x3b2d24, roughness: 0.72, metalness: 0.1 });
  const olive = new THREE.MeshStandardMaterial({ color: 0x36403a, roughness: 0.52, metalness: 0.38 });
  const skinGlow = sk ? new THREE.MeshStandardMaterial({ color: sk.glow, emissive: sk.glow, emissiveIntensity: 1.45, roughness: 0.18, metalness: 0.2 }) : null;
  const skinDot = sk ? new THREE.MeshBasicMaterial({ color: sk.dot }) : null;
  const accentCyan = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const accentGreen = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
  const accentOrange = new THREE.MeshBasicMaterial({ color: 0xf97316 });
  const accentRed = new THREE.MeshBasicMaterial({ color: 0xff4655 });
  const lensBlue = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.12, metalness: 0.9, emissive: 0x0369a1, emissiveIntensity: 0.55 });
  const opticGlass = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.18, side: THREE.DoubleSide });

  const add = (m) => { g.add(m); return m; };
  const addRot = (m, rx = 0, ry = 0, rz = 0) => { m.rotation.set(rx, ry, rz); g.add(m); return m; };
  const addRail = (zStart, zEnd, y, width = 0.024) => {
    const len = Math.abs(zEnd - zStart);
    const zMid = (zStart + zEnd) / 2;
    add(box(width, 0.007, len, polymer, 0, y, zMid));
    const count = Math.max(3, Math.floor(len / 0.022));
    for (let i = 0; i < count; i++) {
      const z = zStart + (zEnd - zStart) * ((i + 0.5) / count);
      add(box(width + 0.004, 0.006, 0.009, slate, 0, y + 0.004, z));
    }
  };
  const addHoloSight = (y, z, dotMat = accentRed) => {
    add(box(0.034, 0.012, 0.072, polymer, 0, y + 0.006, z));
    add(box(0.005, 0.028, 0.052, gunmetal, -0.015, y + 0.024, z));
    add(box(0.005, 0.028, 0.052, gunmetal, 0.015, y + 0.024, z));
    add(box(0.036, 0.005, 0.052, gunmetal, 0, y + 0.039, z));
    add(box(0.026, 0.024, 0.002, opticGlass, 0, y + 0.024, z - 0.008));
    add(box(0.0035, 0.0035, 0.003, dotMat, 0, y + 0.024, z - 0.007));
  };
  let rig = null;
  let parts = {};
  const part = (name, ...ms) => { if (!parts[name]) g.add(parts[name] = new THREE.Group()); parts[name].add(...ms); };
  let sup = null; // chỗ tay trái đỡ ốp tay: [y, z]
  const addSupportHand = (zPos, yPos = -0.025) => { sup = [yPos, zPos]; };

  let muzzleZ = -0.3;
  let muzzleY = 0.035;

  const model = w?.model || 'grenade';

  if (model === 'pistol') {
    // === VALORANT CLASSIC ===
    // Khối trượt (slide) góc cạnh xám đá + rãnh kéo trượt phía sau
    part('slide', box(0.036, 0.034, 0.215, slate, 0, 0.038, -0.078), box(0.030, 0.008, 0.205, brushed, 0, 0.056, -0.078));
    for (let i = 0; i < 4; i++) {
      part('slide', box(0.039, 0.022, 0.005, polymer, 0, 0.038, -0.002 - i * 0.011));
    }
    // Khung dưới polymer đen + ray Picatinny dưới nòng
    add(box(0.033, 0.022, 0.205, polymer, 0, 0.014, -0.074));
    add(box(0.024, 0.010, 0.078, gunmetal, 0, 0.001, -0.135));
    // Nòng bạc nhô nhẹ + lỗ thoát vỏ đạn
    add(cyl(0.0095, 0.035, silver, 0, 0.038, -0.182));
    part('slide', box(0.006, 0.016, 0.034, silver, 0.017, 0.043, -0.075));
    // Vòng bảo vệ cò + cò súng
    add(box(0.014, 0.006, 0.056, polymer, 0, -0.024, -0.062));
    add(box(0.014, 0.032, 0.007, polymer, 0, -0.008, -0.088));
    addRot(box(0.006, 0.020, 0.008, silver, 0, -0.008, -0.052), 0.35);
    // Báng cầm dốc + đế băng đạn
    addRot(box(0.032, 0.115, 0.050, gripMat, 0, -0.042, 0.002), -0.26);
    part('mag', addRot(box(0.036, 0.014, 0.054, gunmetal, 0, -0.098, 0.018), -0.26), addRot(box(0.024, 0.098, 0.036, slate, 0, -0.044, 0.003), -0.26));
    // Điểm ruồi tritium phát sáng 3 chấm (Classic)
    part('slide',
      box(0.006, 0.011, 0.008, polymer, -0.011, 0.063, 0.022),
      box(0.006, 0.011, 0.008, polymer, 0.011, 0.063, 0.022),
      box(0.004, 0.004, 0.004, accentGreen, -0.011, 0.064, 0.026),
      box(0.004, 0.004, 0.004, accentGreen, 0.011, 0.064, 0.026),
      box(0.006, 0.012, 0.010, polymer, 0, 0.063, -0.175),
      box(0.004, 0.004, 0.004, accentCyan, 0, 0.065, -0.171));
    muzzleZ = -0.205;
    muzzleY = 0.038;

  } else if (model === 'revolver') {
    // === VALORANT SHERIFF ===
    // Khung ổ quay xám thép nặng + búa đập sau
    add(box(0.036, 0.014, 0.115, gunmetal, 0, 0.057, -0.052));
    add(box(0.036, 0.016, 0.115, gunmetal, 0, -0.006, -0.052));
    add(box(0.036, 0.064, 0.036, gunmetal, 0, 0.024, -0.012));
    add(box(0.034, 0.060, 0.010, gunmetal, 0, 0.026, -0.105));
    addRot(box(0.012, 0.024, 0.018, brushed, 0, 0.056, 0.014), -0.55);
    // Ổ đạn xoay 6 viên có rãnh khía dọc đặc trưng Sheriff
    part('cyl', cyl(0.027, 0.066, slate, 0, 0.024, -0.066));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      part('cyl', cyl(0.007, 0.068, polymer, Math.cos(a) * 0.023, 0.024 + Math.sin(a) * 0.023, -0.066));
    }
    // Nòng dày góc cạnh có rãnh tản nhiệt trên & thanh đỡ dưới (underlug)
    add(box(0.030, 0.044, 0.195, slate, 0, 0.036, -0.198));
    add(box(0.020, 0.012, 0.190, gunmetal, 0, 0.062, -0.196));
    for (let i = 0; i < 4; i++) {
      add(box(0.024, 0.006, 0.018, polymer, 0, 0.058, -0.13 - i * 0.04));
    }
    add(cyl(0.011, 0.025, polymer, 0, 0.044, -0.296));
    // Điểm ruồi cam rực ở đầu nòng
    add(box(0.006, 0.014, 0.018, polymer, 0, 0.072, -0.284));
    add(box(0.005, 0.006, 0.006, accentOrange, 0, 0.074, -0.276));
    // Vòng cò + báng gỗ/nhám chiến thuật
    add(box(0.016, 0.007, 0.054, gunmetal, 0, -0.028, -0.056));
    add(box(0.016, 0.036, 0.008, gunmetal, 0, -0.010, -0.082));
    addRot(box(0.034, 0.118, 0.048, gripMat, 0, -0.048, 0.015), -0.34);
    addRot(box(0.038, 0.088, 0.036, woodGrip, 0, -0.050, 0.018), -0.34);
    muzzleZ = -0.31;
    muzzleY = 0.044;

  } else if (model === 'smg') {
    // === VALORANT SPECTRE ===
    // Thân súng gọn hiện đại + ốp tay trước đục rãnh
    add(box(0.046, 0.068, 0.27, gunmetal, 0, 0.026, -0.085));
    add(box(0.050, 0.030, 0.16, slate, 0, 0.046, -0.07));
    add(box(0.042, 0.054, 0.12, polymer, 0, 0.022, -0.255));
    for (let i = 0; i < 3; i++) {
      add(box(0.046, 0.009, 0.020, gripMat, 0, 0.028, -0.215 - i * 0.032));
    }
    // Nòng giảm thanh tích hợp dày đặc trưng của Spectre
    add(cyl(0.021, 0.195, polymer, 0, 0.030, -0.395));
    add(cyl(0.0225, 0.012, brushed, 0, 0.030, -0.312));
    add(cyl(0.022, 0.008, gunmetal, 0, 0.030, -0.482));
    // Băng đạn thẳng hơi nghiêng về trước
    part('mag', addRot(box(0.028, 0.175, 0.042, polymer, 0, -0.085, -0.155), -0.14), addRot(box(0.031, 0.018, 0.046, slate, 0, -0.168, -0.167), -0.14));
    // Tay cầm trước nhỏ + báng gập khung thép
    addRot(box(0.028, 0.055, 0.028, gripMat, 0, -0.024, -0.265), 0.25);
    add(box(0.014, 0.012, 0.15, gunmetal, -0.016, 0.040, 0.11));
    add(box(0.014, 0.012, 0.15, gunmetal, 0.016, 0.040, 0.11));
    add(box(0.040, 0.072, 0.024, gripMat, 0, 0.015, 0.185));
    addRot(box(0.034, 0.095, 0.044, gripMat, 0, -0.050, 0.002), -0.28);
    // Ray trên + ống ngắm Holo nhỏ chấm xanh
    addRail(-0.28, 0.02, 0.063, 0.022);
    addHoloSight(0.065, -0.065, accentCyan);
    addSupportHand(-0.245, -0.025);
    muzzleZ = -0.498;
    muzzleY = 0.030;

  } else if (model === 'shotgun') {
    // === VALORANT JUDGE ===
    // Thân shotgun vuông vức hầm hố
    add(box(0.056, 0.078, 0.34, gunmetal, 0, 0.026, -0.11));
    add(box(0.050, 0.058, 0.19, polymer, 0, 0.028, -0.35));
    // Khe tản nhiệt dọc ốp nòng + nòng đôi nặng & đầu hãm giật
    for (let i = 0; i < 4; i++) {
      add(box(0.054, 0.012, 0.022, gripMat, 0, 0.036, -0.285 - i * 0.036));
    }
    add(cyl(0.019, 0.16, slate, 0, 0.038, -0.49));
    add(box(0.044, 0.044, 0.055, polymer, 0, 0.038, -0.575));
    // Băng đạn trống tròn cực lớn (dấu ấn nhận diện số 1 của Judge)
    part('mag', cyl(0.068, 0.072, polymer, 0, -0.062, -0.185), cyl(0.056, 0.076, gunmetal, 0, -0.062, -0.185), cyl(0.024, 0.080, brushed, 0, -0.062, -0.185), box(0.030, 0.030, 0.050, polymer, 0, 0.004, -0.185));
    part('slide', box(0.022, 0.010, 0.016, brushed, 0.036, 0.046, -0.105)); // cần lên đạn
    // Báng đặc lớn + tay cầm cò
    add(box(0.048, 0.088, 0.19, polymer, 0, 0.005, 0.135));
    add(box(0.052, 0.095, 0.024, gripMat, 0, 0.002, 0.228));
    addRot(box(0.036, 0.098, 0.046, gripMat, 0, -0.052, 0.005), -0.28);
    // Ray trên + ngắm vòng Ghost-Ring
    addRail(-0.38, 0.03, 0.067, 0.026);
    add(box(0.024, 0.022, 0.016, gunmetal, 0, 0.082, 0.01));
    add(box(0.008, 0.022, 0.014, slate, 0, 0.082, -0.42));
    add(box(0.005, 0.005, 0.005, accentOrange, 0, 0.092, -0.418));
    addSupportHand(-0.33, -0.022);
    muzzleZ = -0.605;
    muzzleY = 0.038;

  } else if (skinId === 'vandal_kuronami') {
    // === KURONAMI VANDAL === mô hình riêng, thay hẳn thân Vandal gốc
    const kuronami = buildKuronamiVandal();
    kuronami.group.position.z = -0.07;
    add(kuronami.group);
    parts = kuronami.group.userData.parts;
    addSupportHand(-0.39, -0.03);
    muzzleZ = kuronami.muzzle.position.z - 0.07;
    muzzleY = kuronami.muzzle.position.y;

  } else if (skinId === 'vandal_gaia') {
    // === GAIA'S VENGEANCE VANDAL === mô hình riêng, thay hẳn thân Vandal gốc
    const gaia = buildGaiaVandal();
    gaia.group.position.z = -0.04;
    add(gaia.group);
    parts = gaia.group.userData.parts;
    addSupportHand(-0.31, -0.03);
    muzzleZ = gaia.muzzle.position.z - 0.04;
    muzzleY = gaia.muzzle.position.y;

  } else if (model === 'rifle') {
    // === VALORANT VANDAL ===
    // Thân súng phong cách AK tương lai: khung dưới đen lì + nắp hộp khóa nòng xám thép
    add(box(0.050, 0.066, 0.30, polymer, 0, 0.022, -0.095));
    add(box(0.044, 0.028, 0.24, slate, 0, 0.056, -0.075));
    // Cần lên đạn bên phải + khe thoát vỏ đạn
    part('slide', box(0.022, 0.010, 0.016, brushed, 0.034, 0.046, -0.105));
    // Ốp tay trước góc cạnh có rãnh tản nhiệt
    add(box(0.046, 0.052, 0.19, gunmetal, 0, 0.022, -0.325));
    for (let i = 0; i < 4; i++) {
      add(box(0.050, 0.009, 0.022, gripMat, 0, 0.028, -0.265 - i * 0.036));
    }
    // Ống dẫn khí trên nòng (gas tube) + nòng dài mảnh + đầu vát bù giật đặc trưng Vandal
    add(cyl(0.010, 0.14, slate, 0, 0.052, -0.39));
    add(cyl(0.0115, 0.24, brushed, 0, 0.030, -0.505));
    addRot(box(0.024, 0.026, 0.052, polymer, 0, 0.031, -0.635), 0.15);
    // Băng đạn cong hình quả chuối (2 đoạn gấp góc đặc trưng AK/Vandal)
    part('mag', addRot(box(0.032, 0.105, 0.054, polymer, 0, -0.058, -0.185), 0.20), addRot(box(0.031, 0.095, 0.052, gunmetal, 0, -0.140, -0.215), 0.48));
    // Báng súng hình thang kiểu AK hiện đại + đệm vai cao su
    add(box(0.042, 0.068, 0.18, polymer, 0, 0.012, 0.135));
    addRot(box(0.038, 0.024, 0.17, gunmetal, 0, -0.026, 0.135), 0.14);
    add(box(0.046, 0.092, 0.022, gripMat, 0, 0.002, 0.228));
    addRot(box(0.034, 0.098, 0.046, gripMat, 0, -0.052, 0.002), -0.30);
    // Ray trên + ống ngắm Holo hở chuẩn Vandal ADS
    addRail(-0.36, 0.02, 0.071, 0.022);
    addHoloSight(0.073, -0.085, skinDot || accentRed);
    // Đầu ruồi tam giác phía trước
    add(box(0.010, 0.030, 0.022, polymer, 0, 0.056, -0.545));


    addSupportHand(-0.31, -0.025);
    muzzleZ = -0.665;
    muzzleY = 0.031;

  } else if (skinId === 'phantom_oni') {
    // === ONI PHANTOM === mô hình riêng, thay hẳn thân Phantom gốc
    const oni = buildOniPhantom();
    oni.group.position.z = -0.04; // đẩy ra trước để báng không che ô số đạn
    add(oni.group);
    parts = oni.group.userData.parts;
    addSupportHand(-0.33, -0.032);
    muzzleZ = oni.muzzle.position.z - 0.04;
    muzzleY = oni.muzzle.position.y;

  } else if (skinId === 'phantom_blastx') {
    // === BLASTX PHANTOM === mô hình riêng, thay hẳn thân Phantom gốc
    const blastX = buildBlastXPhantom();
    blastX.group.position.z = -0.02;
    add(blastX.group);
    parts = blastX.group.userData.parts;
    addSupportHand(-0.33, -0.03);
    muzzleZ = blastX.muzzle.position.z - 0.02;
    muzzleY = blastX.muzzle.position.y;

  } else if (model === 'rifle_silenced') {
    // === VALORANT PHANTOM ===
    // Thân súng tối giản liền khối kiểu M4 tương lai (đen nhám + viền xám xanh)
    add(box(0.046, 0.066, 0.31, polymer, 0, 0.024, -0.10));
    add(box(0.050, 0.024, 0.25, gunmetal, 0, 0.046, -0.095));
    // Ốp nòng M-LOK thuôn gọn ôm nòng giảm thanh
    add(box(0.042, 0.050, 0.21, gunmetal, 0, 0.028, -0.345));
    for (let i = 0; i < 4; i++) {
      add(box(0.045, 0.008, 0.026, gripMat, 0, 0.032, -0.275 - i * 0.040));
    }
    // Nòng giảm thanh dài mượt, to bản đặc trưng của Phantom
    add(cyl(0.0215, 0.25, polymer, 0, 0.032, -0.565));
    add(cyl(0.023, 0.014, slate, 0, 0.032, -0.452));
    add(cyl(0.022, 0.010, brushed, 0, 0.032, -0.682));
    // Băng đạn STANAG thẳng 30 viên có gân chống trượt
    part('mag', addRot(box(0.030, 0.145, 0.054, polymer, 0, -0.078, -0.185), 0.12));
    for (let i = 0; i < 3; i++) {
      part('mag', addRot(box(0.033, 0.008, 0.050, slate, 0, -0.055 - i * 0.028, -0.188 - i * 0.004), 0.12));
    }
    // Tay cầm nghiêng dưới ốp nòng + báng trượt M4 gọn
    addRot(box(0.026, 0.032, 0.078, gripMat, 0, -0.012, -0.335), 0.32);
    add(cyl(0.018, 0.15, gunmetal, 0, 0.030, 0.115));
    add(box(0.042, 0.086, 0.085, polymer, 0, 0.012, 0.195));
    addRot(box(0.034, 0.096, 0.045, gripMat, 0, -0.050, 0.002), -0.28);
    // Ray dài liền mạch + ống ngắm Holo thấp chấm xanh ngọc
    addRail(-0.42, 0.03, 0.060, 0.022);
    addHoloSight(0.062, -0.095, skinDot || accentCyan);

    addSupportHand(-0.335, -0.022);
    muzzleZ = -0.695;
    muzzleY = 0.032;

  } else if (model === 'sniper') {
    // === VALORANT OPERATOR ===
    // Thân súng bắn tỉa hạng nặng đen-xám + mảng polymer xanh rêu tối
    add(box(0.054, 0.076, 0.39, polymer, 0, 0.022, -0.14));
    add(box(0.058, 0.036, 0.24, olive, 0, 0.028, -0.18));
    // Ốp nòng dài + 2 chân chống (bipod) gập dọc hai bên
    add(box(0.048, 0.054, 0.24, gunmetal, 0, 0.026, -0.44));
    add(cyl(0.008, 0.20, slate, -0.030, 0.006, -0.45));
    add(cyl(0.008, 0.20, slate, 0.030, 0.006, -0.45));
    // Nòng bắn tỉa rất dài + đầu hãm giật hình hộp vuông cực đại đặc trưng Operator
    add(cyl(0.015, 0.34, brushed, 0, 0.034, -0.71));
    add(box(0.046, 0.044, 0.098, polymer, 0, 0.034, -0.905));
    add(box(0.050, 0.020, 0.024, gripMat, 0, 0.034, -0.885));
    add(box(0.050, 0.020, 0.024, gripMat, 0, 0.034, -0.925));
    // Khóa nòng (bolt handle) nhô bên phải + băng đạn hộp thẳng 5 viên
    part('bolt', box(0.032, 0.010, 0.012, silver, 0.038, 0.042, -0.065), box(0.016, 0.016, 0.016, polymer, 0.054, 0.036, -0.065), cyl(0.010, 0.10, silver, 0.020, 0.040, -0.115));
    part('mag', box(0.034, 0.095, 0.072, gunmetal, 0, -0.060, -0.21));
    // Ống ngắm Sniper kích thước lớn gắn trên 2 ngàm kẹp
    addRail(-0.36, 0.02, 0.062, 0.024);
    add(box(0.028, 0.028, 0.018, slate, 0, 0.078, -0.10));
    add(box(0.028, 0.028, 0.018, slate, 0, 0.078, -0.24));
    add(cyl(0.020, 0.26, polymer, 0, 0.102, -0.18));
    add(cyl(0.030, 0.078, gunmetal, 0, 0.102, -0.32)); // Loa trước ống ngắm
    add(cyl(0.027, 0.008, lensBlue, 0, 0.102, -0.360)); // Thấu kính phủ xanh
    add(cyl(0.025, 0.052, gunmetal, 0, 0.102, -0.04)); // Thị kính sau
    add(box(0.016, 0.018, 0.016, brushed, 0, 0.125, -0.17)); // Núm chỉnh tầm
    // Báng súng bắn tỉa khung rỗng + đệm má cao
    add(box(0.046, 0.032, 0.21, polymer, 0, 0.042, 0.145));
    add(box(0.044, 0.022, 0.12, olive, 0, 0.062, 0.14));
    add(box(0.038, 0.024, 0.19, gunmetal, 0, -0.026, 0.145));
    add(box(0.048, 0.098, 0.026, gripMat, 0, 0.008, 0.248));
    addRot(box(0.034, 0.098, 0.046, gripMat, 0, -0.052, 0.002), -0.26);
    addSupportHand(-0.37, -0.025);
    muzzleZ = -0.96;
    muzzleY = 0.034;

  } else if (model === 'knife') {
    // === VALORANT TACTICAL KNIFE === dao và bàn tay dựng riêng trong viewAnim.js để có hoạt ảnh
    const knife = buildKnife();
    add(knife.group);
    rig = knife.rig;
    muzzleZ = -0.31;
    muzzleY = 0.006;

  } else {
    // Lựu đạn / Khói / Chớp sáng
    const nade = buildNade(id, util?.color ?? 0x4b5563);
    add(nade.group);
    parts = nade.parts;
    muzzleZ = -0.06;
    muzzleY = 0.0;
  }

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, muzzleY, muzzleZ);
  g.add(muzzle);
  return fitGunModel({ group: g, muzzle, fxColor: sk ? sk.fx : 0xffd27a, rig, parts, sup, model }, id, skinId);
}

// ----------------------------------------------------------------------------
// Hình nộm mục tiêu
// ----------------------------------------------------------------------------
let DUMMY_SEQ = 0;
class Dummy {
  constructor(scene, x, z, opts = {}) {
    this.id = ++DUMMY_SEQ;
    this.home = new THREE.Vector3(x, opts.y ?? 0, z);
    this.moving = !!opts.moving;
    this.range = opts.range ?? 3.5;
    this.speed = opts.speed ?? 3.2;
    this.dir = Math.random() < 0.5 ? -1 : 1;
    this.nextTurn = 0;
    this.maxHp = 150;
    this.hp = this.maxHp;
    this.alive = true;
    this.deadAt = 0;
    this.flashedUntil = 0;
    this.hitFlash = 0;
    this.group = new THREE.Group();
    this.group.position.copy(this.home);
    const skin = opts.moving ? 0xf97316 : 0xef4444;
    this.mats = {
      body: new THREE.MeshStandardMaterial({ color: skin, roughness: 0.6 }),
      head: new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.5 }),
      leg: new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.7 }),
    };
    this.parts = [];
    const add = (mesh, zone) => {
      mesh.userData = { dummy: this, zone };
      this.group.add(mesh);
      this.parts.push(mesh);
    };
    const legs = [-0.13, 0.13].map((lx) => limb(box(0.2, 0.82, 0.22, this.mats.leg, lx, 0.41, 0), 0.82));
    const torso = limb(box(0.56, 0.62, 0.3, this.mats.body, 0, 1.13, 0), 0.82);
    const armsLR = [-0.36, 0.36].map((ax) => limb(box(0.14, 0.58, 0.16, this.mats.body, ax, 1.12, 0), 1.39));
    for (const m of legs) add(m, 'leg');
    for (const m of [torso, ...armsLR]) add(m, 'body');
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), this.mats.head);
    head.position.set(0, 1.6, 0);
    add(head, 'head');
    this.anim = new DummyAnimator(this.group, { legs, arms: armsLR, torso, head });
    this.anim.home = this.home.y;
    // Thanh máu
    this.bar = new THREE.Group();
    this.bar.position.set(0, 2.0, 0);
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.09), new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.7, depthWrite: false }));
    this.fg = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.07), new THREE.MeshBasicMaterial({ color: 0x22c55e, depthWrite: false }));
    this.fg.position.z = 0.001;
    this.bar.add(bg, this.fg);
    this.group.add(this.bar);
    scene.add(this.group);
  }
  chest() { return new THREE.Vector3(this.group.position.x, 1.15, this.group.position.z); }
  damage(amount, now) {
    if (!this.alive) return { dealt: 0, killed: false };
    const dealt = Math.min(this.hp, amount);
    this.hp -= amount;
    this.hitFlash = now + 0.08;
    this.anim.hit();
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.deadAt = now;
      return { dealt, killed: true };
    }
    return { dealt, killed: false };
  }
  update(dt, now, camera) {
    const g = this.group;
    if (!this.alive) {
      if (now - this.deadAt > 2.5) {
        this.alive = true;
        this.hp = this.maxHp;
        g.position.copy(this.home);
      }
    } else if (this.moving && now >= this.flashedUntil) {
      if (now > this.nextTurn) {
        this.nextTurn = now + 0.5 + Math.random() * 1.6;
        if (Math.random() < 0.5) this.dir *= -1;
      }
      g.position.x += this.dir * this.speed * dt;
      if (g.position.x > this.home.x + this.range) { g.position.x = this.home.x + this.range; this.dir = -1; }
      if (g.position.x < this.home.x - this.range) { g.position.x = this.home.x - this.range; this.dir = 1; }
    }
    const red = now < this.hitFlash;
    const blind = now < this.flashedUntil;
    this.anim.update(dt, now, this.alive ? -1 : now - this.deadAt, blind);
    for (const k of ['body', 'head', 'leg']) {
      this.mats[k].emissive.setHex(red ? 0x991111 : blind ? 0x666666 : 0x000000);
    }
    this.fg.scale.x = Math.max(0.001, this.hp / this.maxHp);
    this.fg.position.x = -0.39 * (1 - this.fg.scale.x);
    this.fg.material.color.setHex(this.hp > 100 ? 0x22c55e : this.hp > 50 ? 0xeab308 : 0xef4444);
    this.bar.visible = this.alive;
    this.bar.quaternion.copy(g.quaternion).invert().multiply(camera.quaternion);
  }
}

// ----------------------------------------------------------------------------
// Chế độ chính
// ----------------------------------------------------------------------------
// Giá mua trong trận Đặt bom (phải khớp server/fps_match.py)
const PRICES = { ranger: 0, magnum: 800, hornet: 1600, breaker: 1800, thunder: 2900, ghost: 2900, longbow: 4700, frag: 300, smoke: 200, flash: 250, light: 400, heavy: 1000 };
// Giáp chịu thay 66% sát thương cho tới khi vỡ (phải khớp ARMORS, ARMOR_ABSORB trong server/fps_match.py)
const ARMORS = {
  light: { name: 'Giáp nhẹ', amount: 25 },
  heavy: { name: 'Giáp nặng', amount: 50 },
};
const ARMOR_ABSORB = 0.66;
// Nghe bước chân người khác: chạy thì nghe được trong STEP_RANGE mét, đi bộ / ngồi thì im lặng
const STEP_RANGE = 30;
const STEP_SPEED = 3.1; // m/s, trên mức đi bộ nhanh nhất (cầm dao 2,7)
const STEP_FRIEND = 0.45; // tiếng đồng đội nhỏ hơn để không lẫn với địch
const SPEC_DELAY = 1.5; // giây từ lúc chết tới lúc chuyển sang xem đồng đội
const SHIELD_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 4 5v6c0 5.2 3.4 9.2 8 11 4.6-1.8 8-5.8 8-11V5z"/></svg>';
const SIDE_NAME = { atk: 'CÔNG', def: 'THỦ' };
const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ----------------------------------------------------------------------------
// Người chơi khác trong trận online
// ----------------------------------------------------------------------------
class Avatar {
  constructor(scene, info, flashTex) {
    this.id = info.id;
    this.flashTex = flashTex;
    this.scene = scene;
    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.group.add(this.body);
    // Hộp trúng đạn: đúng các khối của bot trong The Range, mọi nhân vật như nhau (ẩn, chỉ để tính trúng)
    this.hitMat = new THREE.MeshBasicMaterial({ color: 0xff00ff, wireframe: true });
    this.parts = HITBOX.map((h) => {
      const m = new THREE.Mesh(h.radius ? new THREE.SphereGeometry(h.radius, 16, 12) : new THREE.BoxGeometry(...h.size), this.hitMat);
      m.position.set(...h.at);
      m.userData = { player: this.id, zone: h.zone };
      m.visible = !!window.__fpsShowHitbox; // window.__fpsShowHitbox = true để xem hộp khi thử
      this.body.add(m);
      return m;
    });
    this.backpack = box(0.36, 0.3, 0.16, new THREE.MeshStandardMaterial({ color: 0xb91c1c, emissive: 0x330000 }), 0, 1.13, 0.22);
    this.body.add(this.backpack);
    this.alive = true;
    this.squad = info.squad;
    this.side = null;
    this.name = null;
    this.heroId = null;
    this.model = null;
    scene.add(this.group);
  }
  setHero(heroId, cfg, side) {
    const key = `${heroId}|${side}`;
    if (!heroId || !cfg || key === this.heroId) return;
    this.heroId = key;
    if (this.model) this.group.remove(this.model);
    this.model = buildHeroAvatar(heroId, cfg, side);
    this.group.add(this.model);
    this.anim = new BodyAnimator(this.model, buildViewModel, this.flashTex); // hoạt ảnh cầm súng, xem fpsBodyAnim.js
    this.anim.update = (fake, t) => updateHeroMesh(this.model.userData.mesh, fake, t);
    this.anim.weapon(this.weaponId || 'ranger', this.skinId);
    this._buildOutline();
  }
  // Viền đỏ quanh đối thủ (cả súng), đồng đội thì không có
  _buildOutline() {
    this.outline?.dispose();
    this.outline = new Outline();
    const list = [];
    this.model.traverseVisible((o) => { if (o.isMesh && o.geometry.attributes.normal && !o.userData.detail) list.push(o); });
    for (const m of new Set([...list, this.anim.gun])) this.outline.add(m);
    this.outline.sync(false);
  }
  setInfo(info, mySquad) {
    this.squad = info.squad;
    this.side = info.side;
    const friend = this.friend = info.squad === mySquad;
    const key = `${info.name}|${friend}`;
    if (key !== this.name) {
      this.name = key;
      if (this.tag) { this.group.remove(this.tag); this.tag.material.map.dispose(); }
      this.tag = textSprite(info.name, friend ? '#4ade80' : '#f87171');
      this.tag.scale.set(1.6, 0.6, 1);
      this.tag.position.set(0, HERO_H + 0.32, 0);
      this.tag.material.depthTest = !friend; // đồng đội: thấy tên xuyên tường
      this.group.add(this.tag);
    }
    this.backpack.visible = !!info.bomb;
    this.alive = info.alive;
    this.weaponId = info.weapon;
    this.skinId = info.skin || null;
    this.anim?.weapon(info.weapon, this.skinId);
  }
  // s: ảnh chụp trạng thái người chơi (pitch, act, rl, hp...)
  place(x, y, z, yaw, crouch, timeSec = 0, dt = 0.016, s = {}) {
    this.group.position.set(x, y, z);
    this.group.rotation.y = yaw;
    if (this.model) {
      this.anim.place(x, y, z, { yaw, pitch: s.pitch, crouch, alive: this.alive, act: s.act, reload: s.rl, reloadTime: WEAPONS[this.weaponId]?.reload, hp: s.hp }, timeSec, dt);
    }
    if (this.alive) {
      this.body.rotation.x = 0;
      this.body.position.y = 0;
      // ngồi: chân co lại, thân và đầu hạ xuống nguyên cỡ, khớp với dáng ngồi nhìn thấy
      const drop = CROUCH_DROP * (this.anim ? this.anim.crouch : crouch);
      this.parts.forEach((m, i) => {
        const [, y] = HITBOX[i].at;
        if (HITBOX[i].zone === 'leg') { const k = 1 - drop / HITBOX[i].size[1]; m.scale.y = k; m.position.y = y * k; } else m.position.y = y - drop;
      });
      this.backpack.position.y = 1.13 - drop;
      if (this.tag) this.tag.position.y = HERO_H + 0.32 - drop;
    } else {
      this.body.rotation.x = -Math.PI / 2;
      this.body.position.y = 0.15;
    }
    this.outline?.sync(this.alive && !this.friend);
    if (this.tag) this.tag.visible = this.alive;
  }
  dispose() { this.outline?.dispose(); this.scene.remove(this.group); }
}

export class TacticalRange {
  constructor({ root, onExit, send, getHeroPortrait, getEquippedSkins, openSettings, chat }) {
    this.root = root;
    this.chat = chat;
    this.onExit = onExit;
    this.send = send || (() => false);
    this.getHeroPortrait = getHeroPortrait || (() => '');
    this.getEquippedSkins = getEquippedSkins || (() => ({}));
    this.openSettings = openSettings || (() => {});
    this.pacer = new FramePacer(() => this._resize());
    onGfxChange(() => this._applyGraphics());
    this.activeFxColor = 0xffd27a;
    this.mode = null; // 'practice' | 'online'
    this.active = false;
    this.audio = new FpsAudio();
    this.sens = Number(localStorage.getItem(SENS_KEY)) || 1.0;
    let xh = null;
    try { xh = localStorage.getItem(CROSSHAIR_KEY); } catch (_) {}
    this.crosshair = CROSSHAIRS[xh] ? xh : 'florescent';
    this._bound = {
      key: (e) => this._onKey(e, true),
      keyUp: (e) => this._onKey(e, false),
      mouseMove: (e) => this._onMouseMove(e),
      mouseDown: (e) => this._onMouseDown(e),
      mouseUp: (e) => this._onMouseUp(e),
      wheel: (e) => this._onWheel(e),
      lock: () => this._onLockChange(),
      resize: () => this._resize(),
      ctx: (e) => { if (this.active) e.preventDefault(); },
    };
    this.debug = window.__fps = this; // tiện thử nghiệm từ console
  }

  // -------------------------------------------------------------- vòng đời
  open() {
    if (this.active) return;
    this.active = true;
    this._buildDom();
    this._buildScene();
    this._resetPlayer();
    this._bindInput(true);
    this._showOverlay('start');
    this._resize();
    this.lastT = performance.now();
    this.pacer.reset();
    const loop = (t) => {
      if (!this.active) return;
      this.raf = requestAnimationFrame(loop);
      if (!this.pacer.ready(t)) return;
      const dt = Math.min(0.05, (t - this.lastT) / 1000);
      this.lastT = t;
      this.step(dt, t / 1000);
      this.render();
    };
    this.raf = requestAnimationFrame(loop);
  }

  close() {
    if (!this.active) return;
    this._stopSpectate();
    this._unsure();
    clearTimeout(this._lockRetry);
    this._leaving = false;
    this.active = false;
    cancelAnimationFrame(this.raf);
    this._bindInput(false);
    if (this.room) this.send({ type: 'fps_room_leave' });
    this.room = null;
    this._disposePreview?.();
    clearInterval(this._roomListTimer);
    this.mode = null;
    this.campus = null;
    this.net = null;
    this.bombMesh = this.spawnRing = null; // thuộc cảnh 3D cũ, lần sau phải dựng lại
    this._roomsBound = false; // bảng phòng được dựng lại, phải gắn lại nút bấm
    this.buyOpen = false;
    this.roomsOpen = false;
    if (document.pointerLockElement) document.exitPointerLock();
    this.renderer?.dispose();
    this.renderer?.forceContextLoss?.();
    this.renderer = null;
    this.root.innerHTML = '';
    if (this.onExit) this.onExit();
  }

  // -------------------------------------------------------------- DOM / HUD
  _buildDom() {
    const utilSlots = Object.entries(UTILS).map(([k, u]) =>
      `<div class="fps-slot" data-slot="${k}"><b>${u.key}</b><span>${u.name}</span><i data-count="${k}">0</i></div>`).join('');
    this.root.innerHTML = `
      <canvas class="fps-canvas"></canvas>
      <div class="fps-smoke-veil"></div>
      <div class="fps-scope"><div class="fps-scope-ring"></div></div>
      <div class="fps-crosshair"><img class="fps-xhair-img" alt="" draggable="false" src="${CROSSHAIRS[this.crosshair].src}"></div>
      <div class="fps-hitmarker"><i></i><i></i><i></i><i></i></div>
      <div class="fps-dmgnums"></div>
      <div class="fps-hurt"></div>
      <div class="fps-rate hidden"></div>
      <div class="fps-flash"></div>
      <div class="fps-top">
        <div class="fps-title">VALORANT <small>• The Range</small></div>
        <div class="fps-stats"></div>
      </div>
      <canvas class="fps-minimap hidden" width="196" height="156" style="position:fixed;top:58px;left:18px;z-index:8;border-radius:12px;border:1.5px solid rgba(148,163,184,0.45);box-shadow:0 8px 24px rgba(0,0,0,0.45);pointer-events:none;"></canvas>
      <div class="fps-feed"></div>
      <div class="fps-bottom-left">
        <div class="fps-vitals">
          <div class="fps-armor hidden">${SHIELD_ICON}<span class="fps-armor-num">0</span><small>GIÁP</small></div>
          <div class="fps-hp"><span class="fps-hp-num">100</span><small>MÁU</small></div>
        </div>
        <div class="fps-speed">0.0 m/s</div>
      </div>
      <div class="fps-bottom-right">
        <div class="fps-ammo"><span class="fps-ammo-mag">25</span><span class="fps-ammo-res">/ 75</span></div>
        <div class="fps-wname">Vandal</div>
        <div class="fps-reload">Đang nạp đạn…</div>
      </div>
      <div class="fps-slots">
        <div class="fps-slot" data-slot="primary"><b>1</b><span data-name="primary">—</span></div>
        <div class="fps-slot" data-slot="secondary"><b>2</b><span data-name="secondary">—</span></div>
        <div class="fps-slot" data-slot="melee"><b>3</b><span>Knife</span></div>
        ${utilSlots}
      </div>
      <div class="fps-toast"></div>
      <div class="fps-round hidden">
        <div class="fps-sq" data-sq="1"><b>0</b><small>ĐỘI 1</small></div>
        <div class="fps-clock"><b>0:00</b><small>KHỞI ĐỘNG</small></div>
        <div class="fps-sq" data-sq="2"><b>0</b><small>ĐỘI 2</small></div>
      </div>
      <div class="fps-alive hidden"></div>
      <div class="fps-banner"></div>
      <div class="fps-hint"></div>
      <div class="fps-actbar"><span></span><i></i></div>
      <div class="fps-credits hidden">$ 0</div>
      <div class="fps-deadmsg"></div>
      <div class="fps-spec hidden"></div>
      <div class="fps-board hidden"></div>
      <div class="fps-rooms hidden"><div class="fps-panel fps-rooms-panel"></div></div>
      <div class="fps-overlay">
        <div class="fps-panel fps-mode-panel">
          <div class="fps-ui-head on-pause">
            <div>
              <div class="fps-panel-tag fps-pause-tag">TẠM DỪNG</div>
              <h2 class="fps-pause-title">The Range</h2>
            </div>
            <button type="button" class="fps-close" data-act="resume" title="Đóng bảng, chơi tiếp" aria-label="Đóng bảng, chơi tiếp">✕</button>
          </div>
          <button type="button" class="btn primary glow-btn fps-resume on-pause" data-act="resume">▶ Tiếp tục</button>
          <div class="fps-ui-head on-start">
            <div>
              <div class="fps-panel-tag">VALORANT • FPS CHIẾN THUẬT</div>
              <h2>Chọn chế độ chơi</h2>
            </div>
            <button type="button" class="btn secondary fps-back-btn" data-act="exit">← Thoát về sảnh</button>
          </div>
          <div class="fps-mode-grid on-start">
            <button type="button" class="fps-mode-card featured" data-act="rooms">
              <span class="fps-mode-badge">5V5 • ĐẶT / GỠ BOM</span>
              <strong>PLAY</strong>
              <span>Đấu 2 đội Công / Thủ trên map <b>THPT Uông Bí</b>. Tạo hoặc vào phòng bằng mã, thắng 8 hiệp trước.</span>
              <span class="fps-mode-cta">PLAY →</span>
            </button>
            <button type="button" class="fps-mode-card" data-act="campus">
              <span class="fps-mode-badge">KHÁM PHÁ 3D</span>
              <strong>THPT Uông Bí</strong>
              <span>Chạy thử toàn bộ sân trường, hành lang 2 tầng, sân khấu Tòa 2–3 và cầu Site B.</span>
              <span class="fps-mode-cta">VÀO MAP →</span>
            </button>
            <button type="button" class="fps-mode-card" data-act="play">
              <span class="fps-mode-badge">PHÒNG TẬP BẮN</span>
              <strong>The Range</strong>
              <span>Luyện aim với hình nộm tĩnh &amp; di động ở cự ly 10 / 20 / 30 / 40m và thử toàn bộ súng.</span>
              <span class="fps-mode-cta">LUYỆN TẬP →</span>
            </button>
          </div>
          <div class="fps-settings-bar">
            <div class="fps-xhair-pick"><span>Tâm ngắm</span>${Object.entries(CROSSHAIRS).map(([id, c]) => `<button type="button" class="fps-xhair-opt${id === this.crosshair ? ' active' : ''}" data-xhair="${id}" title="${c.name}"><span class="fps-xhair-prev" style="background-image:url('${c.src}')"></span><small>${c.name}</small></button>`).join('')}</div>
            <div class="fps-settings-right">
              <label class="fps-sens">Độ nhạy <input type="range" min="0.2" max="3" step="0.05" value="${this.sens}"><output>${this.sens.toFixed(2)}</output></label>
              <button type="button" class="btn secondary fps-back-btn on-pause" data-act="buy">🛒 Kho súng (B)</button>
              <button type="button" class="btn secondary fps-back-btn" data-act="settings">⚙ Đồ họa</button>
            </div>
          </div>
          <div class="fps-keys-compact">
            <span><b>WASD</b> Di chuyển</span><span><b>Shift</b> Đi bộ</span><span><b>C/Ctrl</b> Ngồi</span>
            <span><b>Space</b> Nhảy</span><span><b>Chuột trái</b> Bắn</span><span><b>Chuột phải</b> Ngắm</span>
            <span><b>R</b> Nạp</span><span><b>F</b> Xem súng/dao</span><span><b>1-3</b> Súng/Dao</span><span><b>4-6</b> Lựu/Khói/Chớp</span>
            <span><b>Q</b> Đổi lại</span><span><b>B</b> Mua súng</span><span><b>Esc</b> Menu</span>
          </div>
          <div class="fps-leave on-pause">
            <button type="button" class="btn secondary fps-back-btn" data-act="modes"></button>
            <button type="button" class="fps-exit-link" data-act="leave"></button>
          </div>
          <div class="fps-touch-note">Chế độ này cần chuột và bàn phím.</div>
        </div>
      </div>
      <div class="fps-buy hidden">
        <div class="fps-panel fps-shop">
          <header class="fps-shop-head">
            <h2>Mua đồ</h2>
            <div class="fps-shop-stat money"><small></small><b></b></div>
            <div class="fps-shop-stat time"><small></small><b></b></div>
            <button type="button" class="btn primary" data-act="buy-close">Xong <kbd>B</kbd></button>
          </header>
          <div class="fps-buy-grid"></div>
          <p class="fps-shop-tip"></p>
        </div>
      </div>`;
    const q = (s) => this.root.querySelector(s);
    this.el = {
      round: q('.fps-round'), banner: q('.fps-banner'), hint: q('.fps-hint'), actbar: q('.fps-actbar'),
      credits: q('.fps-credits'), deadmsg: q('.fps-deadmsg'), board: q('.fps-board'), alive: q('.fps-alive'),
      canvas: q('.fps-canvas'), cross: q('.fps-crosshair'), hit: q('.fps-hitmarker'), dmg: q('.fps-dmgnums'),
      flash: q('.fps-flash'), hurt: q('.fps-hurt'), smoke: q('.fps-smoke-veil'), scope: q('.fps-scope'),
      stats: q('.fps-stats'), feed: q('.fps-feed'), hp: q('.fps-hp-num'), armor: q('.fps-armor'), armorNum: q('.fps-armor-num'), speed: q('.fps-speed'),
      mag: q('.fps-ammo-mag'), res: q('.fps-ammo-res'), wname: q('.fps-wname'), reload: q('.fps-reload'),
      slots: q('.fps-slots'), toast: q('.fps-toast'), overlay: q('.fps-overlay'), buy: q('.fps-buy'),
      buyGrid: q('.fps-buy-grid'), shopMoney: q('.fps-shop-stat.money'), shopTime: q('.fps-shop-stat.time'), shopTip: q('.fps-shop-tip'), rate: q('.fps-rate'), sens: q('.fps-sens input'), sensOut: q('.fps-sens output'),
      minimap: q('.fps-minimap'), spec: q('.fps-spec'),
    };
    this.el.buyGrid.innerHTML = this._shopHtml();
    this.el.shopInfo = q('.fps-shop-info');
    if (!this._rootBound) this._rootBound = true;
    else return this._afterDom();
    this.root.addEventListener('click', (e) => {
      const xh = e.target.closest('[data-xhair]')?.dataset.xhair;
      if (xh) { this._setCrosshair(xh); return; }
      const act = e.target.closest('[data-act]')?.dataset.act;
      const buy = e.target.closest('[data-buy]')?.dataset.buy;
      const back = e.target.closest('[data-refund]')?.dataset.refund;
      if (back) { this._refundItem(back); return; }
      if (buy) {
        if (this.mode === 'online') this.send({ type: 'fps_buy', item: buy });
        else if (ARMORS[buy]) { this.p.armor = this.p.armorMax = ARMORS[buy].amount; this._renderHud(); this._renderBuy(); }
        else { this._giveWeapon(buy); this._renderBuy(); }
        return;
      }
      if (act === 'play') { if (!this.mode || this.mode === 'rooms') this._startPractice(); else this._lock(); }
      else if (act === 'campus') this._startCampus();
      else if (act === 'rooms') this._openRooms();
      else if (act === 'online') this._startOnline();
      else if (act === 'buy') this._openBuy();
      else if (act === 'buy-close') { this._closeBuy(); this._lock(); }
      else if (act === 'refill') { this._refillUtils(); this._toast('Đã nạp đầy lựu đạn, khói và chớp sáng'); }
      else if (act === 'settings') this.openSettings();
      else if (act === 'resume') this._lock();
      else if (act === 'modes') { if (this.mode !== 'online' || this._sure(e.target.closest('[data-act]'))) this._backToModes(); }
      else if (act === 'leave') { if (this._sure(e.target.closest('[data-act]'))) this.close(); }
      else if (act === 'exit') this.close();
    });
    this.root.addEventListener('contextmenu', (e) => {
      const item = e.target.closest('.fps-item')?.dataset.item;
      if (!item) return;
      e.preventDefault();
      this._refundItem(item);
    });
    // Không để nút vừa bấm giữ tiêu điểm: bấm Space / Enter sau đó sẽ mua thêm lần nữa
    this.root.addEventListener('mousedown', (e) => { if (e.target.closest('.fps-item')) e.preventDefault(); });
    this.root.addEventListener('mouseover', (e) => {
      const item = e.target.closest('.fps-item')?.dataset.item;
      if (item && item !== this.shopHover) { this.shopHover = item; this._renderShopInfo(); }
    });
    this._afterDom();
  }

  _afterDom() {
    this.el.sens.addEventListener('input', () => {
      this.sens = Number(this.el.sens.value) || 1;
      this.el.sensOut.textContent = this.sens.toFixed(2);
      try { localStorage.setItem(SENS_KEY, String(this.sens)); } catch (_) {}
    });
    const touchOnly = window.matchMedia?.('(pointer: coarse)').matches && !window.matchMedia?.('(pointer: fine)').matches;
    this.root.querySelector('.fps-touch-note').style.display = touchOnly ? 'block' : 'none';
    this.dmgPool = [];
  }

  _setCrosshair(id) {
    if (!CROSSHAIRS[id]) return;
    this.crosshair = id;
    try { localStorage.setItem(CROSSHAIR_KEY, id); } catch (_) {}
    const img = this.root.querySelector('.fps-xhair-img');
    if (img) img.src = CROSSHAIRS[id].src;
    this.root.querySelectorAll('[data-xhair]').forEach((b) => b.classList.toggle('active', b.dataset.xhair === id));
  }

  _showOverlay(kind) {
    this.el.overlay.classList.toggle('hidden', !kind);
    if (kind) {
      clearTimeout(this._lockRetry);
      // Chưa vào chế độ nào thì luôn là bảng chọn chế độ, không phải bảng tạm dừng
      const paused = kind === 'pause' && !!this.mode, online = this.mode === 'online';
      const q = (s) => this.el.overlay.querySelector(s);
      this.el.overlay.classList.toggle('paused', paused);
      q('.fps-pause-tag').textContent = online ? 'TRẬN VẪN ĐANG CHẠY' : 'TẠM DỪNG';
      q('.fps-pause-title').textContent = online ? 'Đang trong trận' : this.mode === 'campus' ? 'Map THPT Uông Bí' : 'The Range';
      this._unsure();
      q('[data-act="modes"]').textContent = online ? '☰ Rời trận, chọn chế độ khác' : '☰ Chọn chế độ khác';
      q('[data-act="leave"]').textContent = online ? 'Rời trận, về sảnh chính' : 'Thoát về sảnh chính';
      this.pausedAt = performance.now();
    }
  }

  // Nút dễ gây tiếc khi bấm nhầm: lần đầu chỉ hỏi lại, bấm lần nữa trong 3 giây mới làm
  _sure(btn) {
    if (this._asking?.btn === btn) { this._unsure(); return true; }
    this._unsure();
    this._asking = { btn, text: btn.textContent, timer: setTimeout(() => this._unsure(), 3000) };
    btn.textContent = 'Bấm lần nữa để thoát';
    btn.classList.add('asking');
    return false;
  }

  _unsure() {
    const a = this._asking;
    if (!a) return;
    clearTimeout(a.timer);
    a.btn.textContent = a.text;
    a.btn.classList.remove('asking');
    this._asking = null;
  }

  // Rời The Range / map trường / trận đấu, về bảng chọn chế độ của VALORANT
  _backToModes() {
    if (this.mode === 'online') {
      this._leaving = !!this.send({ type: 'fps_room_leave' }); // bỏ qua tin phòng cũ còn trên đường tới
      this.room = null;
      this._endRoomMatch();
    }
    for (const list of [this.throwables, this.smokes]) for (const t of list) this.scene.remove(t.mesh || t.group);
    for (const d of this.decals) this.scene.remove(d);
    this.throwables = [];
    this.smokes = [];
    this.decals = [];
    if (this.campus) this.campus.group.visible = false;
    this._showRange();
    this._spawnRangeDummies();
    this._resetPlayer();
    this.el.minimap?.classList.add('hidden');
    this.el.stats.style.display = '';
    this.mode = null;
    this.root.querySelector('.fps-title small').textContent = '• The Range';
    this._renderHud(true);
    this._showOverlay('start');
  }

  _toast(text) {
    this.el.toast.textContent = text;
    this.el.toast.classList.remove('show');
    void this.el.toast.offsetWidth;
    this.el.toast.classList.add('show');
  }

  // -------------------------------------------------------------- cảnh 3D
  _buildScene() {
    const canvas = this.el.canvas;
    const r = new THREE.WebGLRenderer({ canvas, antialias: gfx.aa, stencil: true, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.autoClear = false;
    this.renderer = r;

    const scene = new THREE.Scene();
    this.scene = scene;
    this.camera = new THREE.PerspectiveCamera(BASE_FOV, 16 / 9, 0.05, 300);
    this.camera.rotation.order = 'YXZ';

    // Bãi tập bắn The Range: có đèn, nắng, trời và sương riêng, ẩn đi khi chuyển sang Map THPT Uông Bí
    this.range = buildTheRange(scene, { renderer: r });
    this._showRange();
    this.dummies = [];
    this._spawnRangeDummies();

    // Hiệu ứng dùng chung
    this.softTex = softCircleTexture();
    this.decals = [];
    this.decalMat = new THREE.MeshBasicMaterial({ color: 0x05070a, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    this.decalGeo = new THREE.CircleGeometry(0.035, 8);
    this.tracers = [];
    this.effects = [];
    this.throwables = [];
    this.smokes = [];
    this.muzzleLight = new THREE.PointLight(0xffc477, 0, 6, 2);
    scene.add(this.muzzleLight);

    // Viewmodel vẽ riêng để súng không xuyên tường
    this.vmScene = new THREE.Scene();
    this.vmCamera = new THREE.PerspectiveCamera(60, 16 / 9, 0.01, 10);
    this.vmScene.add(new THREE.HemisphereLight(0xdfe8ff, 0x302838, 1.35));
    const vmSun = new THREE.DirectionalLight(0xffffff, 1.5);
    vmSun.position.set(1, 2, 1);
    this.vmScene.add(vmSun);
    const vmFill = new THREE.DirectionalLight(0xcbd5e1, 0.75);
    vmFill.position.set(-1.6, 0.9, 1.2);
    this.vmScene.add(vmFill);
    this.vmRoot = new THREE.Group();
    this.vmRoot.position.set(0.2, -0.19, -0.42);
    this.vmScene.add(this.vmRoot);
    this.vmFlash = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.softTex, color: 0xffd27a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.vmFlash.scale.set(0.16, 0.16, 1);
    this.vmFlash.visible = false;
    this.vmModels = {};
    this.viewAnim = new ViewAnimator(this.vmScene, this.vmRoot);
    this.viewAnim.onSound = (k) => this.audio.gunPart(k);
    this.raycaster = new THREE.Raycaster();
    this._applyGraphics();
  }

  /** Áp cài đặt đồ họa đang chọn (graphics.js) lên bãi tập, map trường và đèn hiệu ứng. */
  _applyGraphics() {
    if (!this.renderer) return;
    const lite = gfx.detail === 0;
    for (const map of [this.range, this.campus]) {
      if (!map) continue;
      setLiteMaterials(map.group, lite);
      map.group.traverse((o) => {
        if (o.isMesh && o.material.userData?.fx === 'leaf') thinLeaves(o, LEAF_KEEP[gfx.detail]);
        if (o.name === 'extra') { o.visible = !lite; o.userData.hide = lite; }
        if (o.name === 'fill') { o.userData.full ??= o.intensity; o.intensity = o.userData.full * (lite ? 1.5 : 1); }
      });
      if (map.group.visible) setSunShadow(this.renderer, map.sun, map === this.campus ? [2048, 4096] : [1024, 2048], true);
    }
    this.muzzleLight.visible = gfx.fx > 0;
    if (this.bombLight) this.bombLight.visible = gfx.fx > 0;
    this._resize();
  }

  // Đèn chớp của vụ nổ. Hiệu ứng thấp thì không thêm vào cảnh, vì mỗi lần thêm đèn GPU phải dựng lại mọi vật liệu
  _burstLight(color, power, dist) {
    const light = new THREE.PointLight(color, power, dist, 2);
    if (gfx.fx > 0) this.scene.add(light);
    return light;
  }

  _spawnRangeDummies() {
    const scene = this.scene;
    for (const d of this.dummies) scene.remove(d.group);
    this.dummies = [];
    const rows = [
      { d: 10, xs: [-5, 0, 5] },
      { d: 20, xs: [-7, 0, 7] },
      { d: 30, xs: [-4, 4] },
      { d: 40, xs: [0] },
    ];
    for (const row of rows) for (const x of row.xs) this.dummies.push(new Dummy(scene, x, SPAWN.z - row.d));
    this.dummies.push(new Dummy(scene, -9, SPAWN.z - 15, { moving: true, range: 4 }));
    this.dummies.push(new Dummy(scene, 9, SPAWN.z - 25, { moving: true, range: 4, speed: 3.6 }));
    this.dummies.push(new Dummy(scene, 0, SPAWN.z - 35, { moving: true, range: 6, speed: 3.0 }));
  }

  _skinFor(id) {
    const eq = this.getEquippedSkins?.() || {};
    if (id === 'thunder') return eq.vandalSkin || null;
    if (id === 'ghost') return eq.phantomSkin || null;
    return null;
  }

  _vmFor(id, skinId = this._skinFor(id)) {
    const key = `${id}:${skinId || 'default'}`;
    if (!this.vmModels[key]) this.vmModels[key] = buildViewModel(id, skinId);
    return this.vmModels[key];
  }

  _resize() {
    if (!this.renderer) return;
    const c = this.el.canvas;
    const w = c.clientWidth || window.innerWidth;
    const h = c.clientHeight || window.innerHeight;
    this.renderer.setPixelRatio(pixelRatio(1.5) * this.pacer.scale);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.vmCamera.aspect = w / h;
    this.vmCamera.updateProjectionMatrix();
    this.viewH = h;
    this.viewW = w;
  }

  // -------------------------------------------------------------- người chơi
  _resetPlayer() {
    this.p = {
      pos: new THREE.Vector3(SPAWN.x, 0, SPAWN.z),
      vel: new THREE.Vector3(),
      yaw: SPAWN.yaw, pitch: 0,
      onGround: true, crouch: 0, hp: 100, armor: 0, armorMax: 0, deadUntil: 0,
      stepAcc: 0,
    };
    this.keys = {};
    this.mouseDown = false;
    this.rightDown = false;
    this.inv = {
      primary: { id: 'thunder', ammo: WEAPONS.thunder.mag, reserve: WEAPONS.thunder.reserve },
      secondary: { id: 'ranger', ammo: WEAPONS.ranger.mag, reserve: WEAPONS.ranger.reserve },
      melee: { id: 'knife' },
      frag: UTILS.frag.max, smoke: UTILS.smoke.max, flash: UTILS.flash.max,
    };
    this.stats = { shots: 0, hits: 0, heads: 0, kills: 0, dmg: 0 };
    this.spray = 0;
    this.lastShot = -10;
    this.nextFire = 0;
    this.reloadEnd = 0;
    this.equipEnd = 0;
    this.slot = null;
    this.prevSlot = 'secondary';
    this.scoped = false;
    this.wantShot = false;
    this.shake = 0;
    this.blindUntil = 0;
    this.blindFade = 1;
    this.hurtUntil = 0;
    this._equip('primary', true);
  }

  _cur() {
    const s = this.slot;
    if (s === 'primary' || s === 'secondary') return { slot: s, state: this.inv[s], w: WEAPONS[this.inv[s].id] };
    if (s === 'melee') return { slot: s, state: this.inv.melee, w: WEAPONS.knife };
    return { slot: s, util: UTILS[s] };
  }

  _equip(slot, instant = false) {
    if (slot === this.slot) return;
    if (UTILS[slot] && this.inv[slot] <= 0) { this._toast(`Hết ${UTILS[slot].name} — bấm B để nạp lại`); return; }
    if ((slot === 'primary' || slot === 'secondary') && !this.inv[slot]) return;
    if (this.slot) this.prevSlot = this.slot;
    this.slot = slot;
    this.reloadEnd = 0;
    this.scoped = false;
    this.spray = 0;
    const c = this._cur();
    const eq = c.w ? c.w.equip : 0.45;
    this.equipStart = performance.now() / 1000;
    this.equipEnd = instant ? 0 : this.equipStart + eq;
    const id = c.w ? c.state.id : slot;
    this._holdModel(id, this._skinFor(id), instant, eq);
    this._renderHud(true);
  }

  // Đưa mô hình vũ khí lên tay (của mình, hoặc của đồng đội đang xem)
  _holdModel(id, skinId, instant, dur) {
    const vm = this._vmFor(id, skinId);
    this.vmMuzzle = vm.muzzle;
    this.viewAnim.equip(vm, -vm.muzzle.position.z, instant, skinId, dur);
    this.activeFxColor = vm.fxColor || 0xffd27a;
    this.vmFlash.material.color.setHex(this.activeFxColor);
    vm.muzzle.add(this.vmFlash);
    return vm;
  }

  _giveWeapon(id) {
    const w = WEAPONS[id];
    this.inv[w.slot] = { id, ammo: w.mag, reserve: w.reserve };
    this.slot = null;
    this._equip(w.slot, true);
    this._toast(`Đã lấy ${w.name}`);
  }

  // Tập một mình (đồ miễn phí): chuột phải trên bảng mua là bỏ món đang mang
  _dropItem(id) {
    const slot = WEAPONS[id]?.slot;
    if (ARMORS[id]) {
      if (this.p.armorMax !== ARMORS[id].amount) return;
      this.p.armor = this.p.armorMax = 0;
      this._renderHud();
    } else if (slot && this.inv[slot]?.id === id && id !== 'ranger') {
      const w = WEAPONS.ranger;
      this.inv[slot] = slot === 'primary' ? null : { id: 'ranger', ammo: w.mag, reserve: w.reserve };
      this.slot = null;
      this._equip('secondary', true);
    } else return;
    this._toast(`Đã bỏ ${(WEAPONS[id] || ARMORS[id]).name}`);
  }

  _refillUtils() {
    for (const k of Object.keys(UTILS)) this.inv[k] = UTILS[k].max;
    for (const s of ['primary', 'secondary']) {
      const st = this.inv[s];
      if (st) { st.ammo = WEAPONS[st.id].mag; st.reserve = WEAPONS[st.id].reserve; }
    }
    this._renderHud(true);
  }

  // -------------------------------------------------------------- input
  _bindInput(on) {
    const f = on ? 'addEventListener' : 'removeEventListener';
    window[f]('keydown', this._bound.key, true);
    window[f]('keyup', this._bound.keyUp, true);
    document[f]('mousemove', this._bound.mouseMove);
    document[f]('mousedown', this._bound.mouseDown);
    window[f]('mouseup', this._bound.mouseUp);
    window[f]('wheel', this._bound.wheel, { passive: false });
    document[f]('pointerlockchange', this._bound.lock);
    window[f]('resize', this._bound.resize);
    window[f]('contextmenu', this._bound.ctx);
  }

  get locked() { return document.pointerLockElement === this.el?.canvas; }

  _lock() {
    this.audio.ensure();
    this.audio.ctx?.resume?.();
    this._showOverlay(null);
    this.playing = true;
    // Vừa bấm Esc xong thì trình duyệt từ chối khoá chuột trong khoảng một giây: thử lại vài lần để không phải bấm lại
    const c = this.el.canvas;
    let left = 6;
    const ask = async () => {
      try { await c.requestPointerLock?.({ unadjustedMovement: true }); } catch (_) {
        try { await c.requestPointerLock(); } catch (__) {
          if (left-- > 0) this._lockRetry = setTimeout(() => { if (this._canLock()) ask(); }, 300);
        }
      }
    };
    clearTimeout(this._lockRetry);
    ask();
  }

  // Đang ở trong màn chơi, không có bảng nào che
  _canLock() {
    return this.active && !!this.mode && !this.locked && !this.buyOpen && !this.roomsOpen && this.el.overlay.classList.contains('hidden');
  }

  _onLockChange() {
    if (!this.active) return;
    if (!this.locked) {
      this.mouseDown = false;
      this.rightDown = false;
      this.keys = {};
      if (this.net?.acting) this._actionKey(false);
      if (!this.buyOpen && !this.roomsOpen) this._showOverlay('pause');
    }
  }

  _openBuy() {
    this.buyOpen = true;
    if (document.pointerLockElement) document.exitPointerLock();
    this.el.overlay.classList.add('hidden');
    this.el.buy.classList.remove('hidden');
    this.shopHover = null;
    this._renderBuy();
    this._loadShopArt();
  }

  _closeBuy() {
    this.buyOpen = false;
    this.el.buy.classList.add('hidden');
  }

  _shopHtml() {
    const card = (id, cls, body) => `<div class="fps-item ${cls}" data-item="${id}">
        <button type="button" class="fps-buy-card" data-buy="${id}">${body}<span class="fps-buy-line"><em class="fps-price"></em><span class="fps-have"></span></span></button>
        <button type="button" class="fps-refund hidden" data-refund="${id}"></button>
      </div>`;
    const group = (name) => `<h3>${name || '&nbsp;'}</h3>`;
    const gun = ([name, id]) => group(name) + card(id, 'gun', `<img class="fps-buy-art" alt="" hidden><strong>${WEAPONS[id].name}</strong>`);
    const small = (id, name, note, icon = '') => card(id, 'small', `<strong>${icon}${name}<small>${note}</small></strong>`);
    const cols = BUY_COLUMNS.map((c) => `<section>${c.map(gun).join('')}${c.length < 2 ? `${group('Thông số')}<div class="fps-shop-info"></div>` : ''}</section>`);
    return `${cols.join('')}<section class="gear">
        ${group('Giáp')}${Object.entries(ARMORS).map(([id, a]) => small(id, a.name, `+${a.amount}`, SHIELD_ICON)).join('')}
        ${group('Đồ hỗ trợ')}${Object.entries(UTILS).map(([id, u]) => small(id, u.name, '')).join('')}
        <button type="button" class="btn secondary fps-refill" data-act="refill">Nạp đầy đạn, lựu đạn, khói, chớp</button>
      </section>`;
  }

  // Ảnh súng (đúng skin đang trang bị) do Kho đồ chụp; chụp một lần rồi dùng lại
  async _loadShopArt() {
    const { gunThumb } = await import('./gunShowcase.js');
    await Promise.all(BUY_COLUMNS.flat().map(async ([, id]) => {
      const skin = this._skinFor(id);
      const url = await gunThumb(id, skin);
      const img = this.el.buyGrid.querySelector(`[data-buy="${id}"] .fps-buy-art`);
      if (!url || !img || skin !== this._skinFor(id)) return;
      if (img.getAttribute('src') !== url) img.src = url;
      img.hidden = false;
    }));
  }

  _refundItem(item) {
    if (this.mode === 'online') this.send({ type: 'fps_refund', item });
    else { this._dropItem(item); this._renderBuy(); }
  }

  // Trạng thái một món trên bảng mua: cls để tô màu, note là dòng chữ cạnh giá, count là số đang mang
  _shopState(id, credits, free) {
    const w = WEAPONS[id];
    const ar = ARMORS[id];
    const lack = free ? 0 : PRICES[id] - credits;
    const poor = lack > 0 ? { cls: 'poor', note: `Thiếu $${lack}` } : null;
    if (w) return this.inv[w.slot]?.id === id ? { cls: 'owned', note: 'Đang mang' } : poor || { cls: '', note: '' };
    if (ar) {
      const worn = this.p.armor > 0 && this.p.armorMax === ar.amount;
      if (worn && this.p.armor >= ar.amount) return { cls: 'owned', note: 'Đang mặc' };
      if (this.mode === 'online' && this.p.armor >= ar.amount) return { cls: 'full', note: 'Đã có giáp tốt hơn' };
      return poor || { cls: '', note: worn ? `Còn ${this.p.armor}/${ar.amount}` : '' };
    }
    const n = this.inv[id], max = UTILS[id].max;
    if (n >= max) return { cls: 'owned', note: 'Đủ rồi', count: `${n}/${max}` };
    return { ...(poor || { cls: '', note: '' }), count: `${n}/${max}` };
  }

  _renderBuy() {
    const online = this.mode === 'online';
    const me = this.net?.me;
    const credits = me?.credits ?? 0;
    const free = !online || this.net?.state?.phase === 'warmup';
    const open = !online || this._phaseCanBuy();
    const text = (el, t) => { if (el.textContent !== t) el.textContent = t; }; // bảng vẽ lại theo từng gói tin của server
    this.el.buyGrid.querySelectorAll('.fps-item').forEach((b) => {
      const id = b.dataset.item;
      const { cls, note, count } = this._shopState(id, credits, free);
      for (const c of ['owned', 'poor', 'full']) b.classList.toggle(c, cls === c);
      text(b.querySelector('.fps-price'), !online ? '' : free ? 'Miễn phí' : `$${PRICES[id]}`);
      text(b.querySelector('.fps-have'), note);
      if (count) text(b.querySelector('strong small'), count);
      const paid = online ? me?.refund?.[id] : cls === 'owned' && id !== 'ranger' ? 0 : undefined;
      const back = b.querySelector('.fps-refund');
      back.classList.toggle('hidden', paid === undefined);
      text(back, paid ? 'Hoàn' : 'Bỏ');
    });
    const [label, sum] = this.el.shopMoney.children;
    text(label, online && !free ? 'Tiền' : online ? 'Khởi động' : 'Tập luyện');
    text(sum, free ? 'Miễn phí' : `$${credits}`);
    text(this.el.shopTip, !open ? 'Đã hết giờ mua. Đợi đầu hiệp sau để mua hoặc hoàn đồ.'
      : online ? 'Bấm vào món đồ để mua. Mua nhầm thì bấm nút Hoàn hoặc chuột phải để lấy lại tiền.'
        : 'Bấm vào món đồ để lấy. Bấm nút Bỏ hoặc chuột phải để trả lại.');
    this.el.buy.classList.toggle('online', online);
    this.el.buy.classList.toggle('closed', !open);
    this._renderShopTime();
    this._renderShopInfo();
  }

  _renderShopTime() {
    const st = this.net?.state;
    const show = this.mode === 'online' && !!st && st.phase !== 'warmup';
    this.el.shopTime.classList.toggle('hidden', !show);
    if (!show) return;
    const left = st.phase === 'buy' ? Math.ceil(Math.max(0, st.left - (performance.now() / 1000 - this.net.stateAt))) : 0;
    const [label, num] = this.el.shopTime.children;
    label.textContent = left ? 'Còn lại' : '';
    num.textContent = left ? `${left} giây` : 'Hết giờ';
    this.el.shopTime.classList.toggle('low', left <= 5);
  }

  // Ô thông số: món đang trỏ chuột, chưa trỏ gì thì là súng đang mang
  _renderShopInfo() {
    const id = this.shopHover || this.inv.primary?.id || this.inv.secondary?.id;
    if (!id || this.el.shopInfo.dataset.id === id) return;
    this.el.shopInfo.dataset.id = id;
    const w = WEAPONS[id];
    if (!w) {
      const ar = ARMORS[id], u = UTILS[id];
      this.el.shopInfo.innerHTML = `<b>${(ar || u).name}</b><p>${ar
        ? `Chịu thay ${Math.round(ARMOR_ABSORB * 100)}% sát thương cho tới khi mất hết ${ar.amount} điểm giáp.`
        : `${u.use} Bấm phím ${u.key} để cầm, mang tối đa ${u.max}.`}</p>`;
      return;
    }
    const num = (n) => String(n).replace('.', ',');
    const range = (i) => (w.dmg.length === 1 ? 'Mọi tầm' : w.dmg[i][0] === 999 ? `Trên ${w.dmg[i - 1][0]} m` : `Tới ${w.dmg[i][0]} m`);
    this.el.shopInfo.innerHTML = `<b>${w.name}</b><p>${w.auto ? 'Liên thanh' : 'Bắn từng viên'}, ${w.mag} viên, ${num(w.rate)} phát/giây</p>
      <table><tr><th>${w.pellets ? `Mỗi tia (${w.pellets} tia)` : 'Sát thương'}</th><th>Đầu</th><th>Thân</th><th>Chân</th></tr>
      ${w.dmg.map((d, i) => `<tr><td>${range(i)}</td><td>${d[1]}</td><td>${d[2]}</td><td>${d[3]}</td></tr>`).join('')}</table>`;
  }

  _phaseCanBuy() {
    const ph = this.net?.state?.phase;
    return ph === 'buy' || ph === 'warmup';
  }

  _onKey(e, down) {
    if (!this.active) return;
    if (this.roomsOpen) return; // đang ở màn phòng: để ô nhập mã nhận phím bình thường
    const code = e.code;
    if (this.chat?.typing) { // đang gõ chat: chỉ nhận nhả phím, để không kẹt phím đang đi
      if (!down) this.keys[code] = false;
      return;
    }
    if (this.buyOpen) {
      if (down && (code === 'KeyB' || code === 'Escape')) {
        e.preventDefault();
        e.stopPropagation();
        this._closeBuy();
        if (code === 'KeyB') this._lock(); else this._showOverlay('pause');
      }
      return;
    }
    if (!this.locked) {
      // Esc bật / tắt bảng tạm dừng (bảng cài đặt đang mở đè lên thì phím này đã được nó dùng)
      if (down && code === 'Escape' && !e.repeat && this.mode && !e.defaultPrevented) {
        e.preventDefault();
        e.stopPropagation();
        if (this._canLock()) this._showOverlay('pause');
        else if (performance.now() - this.pausedAt > 250) { // không phải chính lần Esc vừa mở bảng
          this._showOverlay(null);
          this._toast('Bấm chuột vào màn hình để chơi tiếp'); // trình duyệt không cho khoá chuột bằng phím Esc
        }
        return;
      }
      if (down && code === 'KeyB' && this.mode) { e.preventDefault(); e.stopPropagation(); this._openBuy(); }
      return;
    }
    // Đang chơi: chặn mọi phím để các phần khác của game không xử lý
    e.stopPropagation();
    if (code !== 'Escape' && code !== 'F11' && code !== 'F12') e.preventDefault();
    this.keys[code] = down;
    if (!down) {
      if (code === 'KeyF' && this.mode === 'online') this._actionKey(false);
      if (code === 'Tab') this.el.board.classList.add('hidden');
      return;
    }
    if (e.repeat) return;
    if (code === 'Enter' && this.mode === 'online') { this.chat?.open(e.shiftKey); return; } // đã chết vẫn chat được
    if (this._isDead() && code !== 'Tab' && code !== 'KeyB') return; // đã chết: chỉ còn bảng điểm và đổi người xem
    switch (code) {
      case 'Digit1': this._equip('primary'); break;
      case 'Digit2': this._equip('secondary'); break;
      case 'Digit3': this._equip('melee'); break;
      case 'Digit4': this._equip('frag'); break;
      case 'Digit5': this._equip('smoke'); break;
      case 'Digit6': this._equip('flash'); break;
      case 'KeyQ': {
        const prev = this.prevSlot && this.inv[this.prevSlot] && this.prevSlot !== this.slot ? this.prevSlot : null;
        this._equip(prev || (this.inv.primary && this.slot !== 'primary' ? 'primary' : 'secondary'));
        break;
      }
      case 'KeyR': this._startReload(); break;
      case 'KeyB': this._openBuy(); break;
      case 'KeyT': if (this.mode === 'campus') this._toggleCampusSpawn(); break;
      case 'KeyF': // đặt/gỡ bom nếu đang ở đúng chỗ, còn lại là xem vũ khí
        if (this.mode === 'online' && this._possibleAction()) { this.viewAnim.cancel(); this._actionKey(true); } else this._inspect();
        break;
      case 'Tab': this.el.board.classList.remove('hidden'); this._renderBoard(); break;
      case 'Space': this._jump(); break;
      default: break;
    }
  }

  _onMouseMove(e) {
    if (!this.locked) return;
    const scopeMul = this.scoped ? (1 / (this._cur().w?.scope || this._cur().w?.ads || 1)) * 0.9 : 1;
    const k = 0.0022 * this.sens * scopeMul;
    this.p.yaw -= e.movementX * k;
    this.p.pitch -= e.movementY * k;
    this.p.pitch = Math.max(-89 * DEG, Math.min(89 * DEG, this.p.pitch));
  }

  _onMouseDown(e) {
    if (!this.locked) {
      // Chưa điều khiển được (trình duyệt chưa khoá chuột): bấm vào màn hình là vào chơi tiếp
      if (this.mode && !this.buyOpen && !this.roomsOpen && this.el.overlay.classList.contains('hidden') && this.root.contains(e.target)) this._lock();
      return;
    }
    if (e.target !== this.el.canvas) return;
    e.preventDefault();
    if (this._isDead()) {
      if (e.button === 0) this._specNext(1);
      else if (e.button === 2) this._specNext(-1);
      return;
    }
    if (e.button === 0) {
      this.mouseDown = true;
      this.wantShot = true;
      const c = this._cur();
      if (c.util) this._throw(true);
    } else if (e.button === 2) {
      this.rightDown = true;
      const c = this._cur();
      if (c.util) this._throw(false);
      else if (c.w?.melee) this._knife(true);
      else if (c.w?.scope || c.w?.ads) this.scoped = !this.scoped;
    }
  }

  _onMouseUp(e) {
    if (e.button === 0) { this.mouseDown = false; this.wantShot = false; }
    if (e.button === 2) this.rightDown = false;
  }

  _onWheel(e) {
    if (!this.locked) return;
    e.preventDefault();
    if (this._isDead()) return;
    const order = ['primary', 'secondary', 'melee', 'frag', 'smoke', 'flash'].filter((s) => (UTILS[s] ? this.inv[s] > 0 : !!this.inv[s]));
    let i = order.indexOf(this.slot);
    i = (i + (e.deltaY > 0 ? 1 : -1) + order.length) % order.length;
    this._equip(order[i]);
  }

  // -------------------------------------------------------------- di chuyển
  _jump() {
    if (this.p.onGround && this.p.deadUntil === 0 && !(this.mode === 'online' && this._frozen())) {
      this.p.vel.y = JUMP_V;
      this.p.onGround = false;
    }
  }

  _land() {
    this.audio.step();
    this.landings = ((this.landings || 0) + 1) % 1000; // gửi kèm vị trí để người khác nghe tiếng tiếp đất
  }

  _move(dt, now) {
    const p = this.p;
    const k = this.mode === 'online' && this._frozen() ? {} : this.keys;
    if (p.deadUntil) {
      if (now >= p.deadUntil) {
        p.deadUntil = 0;
        p.hp = 100;
        const sp = this.mode === 'campus' ? CAMPUS_SPAWNS[this._campusSide || 'atk'] : SPAWN;
        p.pos.set(sp.x, 0, sp.z);
        p.vel.set(0, 0, 0);
        p.yaw = sp.yaw; p.pitch = 0;
        this._renderHud(true);
      }
      return;
    }
    const crouching = !!(k.KeyC || k.ControlLeft || k.ControlRight);
    p.crouch += ((crouching ? 1 : 0) - p.crouch) * Math.min(1, dt * 12);
    const walking = !!(k.ShiftLeft || k.ShiftRight);
    let fx = 0, fz = 0;
    if (k.KeyW) fz -= 1;
    if (k.KeyS) fz += 1;
    if (k.KeyA) fx -= 1;
    if (k.KeyD) fx += 1;
    const len = Math.hypot(fx, fz) || 1;
    fx /= len; fz /= len;
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    const wx = fx * cos + fz * sin;
    const wz = -fx * sin + fz * cos;
    const c = this._cur();
    let speed = RUN_SPEED * (c.w?.move ?? 1);
    if (this.scoped) speed *= 0.6;
    if (crouching) speed *= CROUCH_MUL;
    else if (walking) speed *= WALK_MUL;
    const tx = wx * speed, tz = wz * speed;
    const accel = p.onGround ? GROUND_ACCEL : AIR_ACCEL;
    const dvx = tx - p.vel.x, dvz = tz - p.vel.z;
    const dv = Math.hypot(dvx, dvz);
    const maxDv = accel * dt;
    if (dv > 0) {
      const s = Math.min(1, maxDv / dv);
      if (p.onGround || fx || fz) { p.vel.x += dvx * s; p.vel.z += dvz * s; }
    }
    p.vel.y -= GRAVITY * dt;
    p.pos.addScaledVector(p.vel, dt);
    if (this._onCampus()) {
      p.onGround = resolveCampusPhysics(p.pos, p.vel, PLAYER_R, this.campus.colliders, this.campus.ramps, () => this._land());
    } else {
      p.onGround = resolveCampusPhysics(p.pos, p.vel, PLAYER_R, this.range.colliders, this.range.ramps, () => this._land());
      const lim = (v, m) => Math.max(-m, Math.min(m, v));
      p.pos.x = lim(p.pos.x, ARENA.hx - PLAYER_R);
      p.pos.z = lim(p.pos.z, ARENA.hz - PLAYER_R);
    }
    if (this.mode === 'online') this._keepInSpawn(p);
    // Tiếng bước chân khi chạy (đi bộ / ngồi thì im lặng)
    const hs = Math.hypot(p.vel.x, p.vel.z);
    if (p.onGround && hs > RUN_SPEED * 0.7) {
      p.stepAcc += hs * dt;
      if (p.stepAcc > 2.4) { p.stepAcc = 0; this.audio.step(); }
    }
  }

  // Người đang được nhìn qua mắt: mình, hoặc đồng đội đang xem sau khi chết
  _viewer() { return this.spec?.p || this.p; }

  // Lúc mua đồ: đi lại tự do trong vòng xuất phát, chạm vành thì trượt theo vành (server cũng giữ như vậy)
  _keepInSpawn(p) {
    const zone = this.net?.state?.phase === 'buy' && this.net.me?.zone;
    if (!zone) return;
    const dx = p.pos.x - zone[0], dz = p.pos.z - zone[1], d = Math.hypot(dx, dz);
    if (d <= zone[2]) return;
    const nx = dx / d, nz = dz / d, out = p.vel.x * nx + p.vel.z * nz;
    p.pos.x = zone[0] + nx * zone[2];
    p.pos.z = zone[1] + nz * zone[2];
    if (out > 0) { p.vel.x -= nx * out; p.vel.z -= nz * out; }
  }

  // Vành sáng mờ quanh vòng xuất phát của đội mình, chỉ hiện lúc mua đồ
  _updateSpawnRing(now) {
    const me = this.net?.me, zone = this.net?.state?.phase === 'buy' && me?.zone;
    if (!zone) { if (this.spawnRing) this.spawnRing.visible = false; return; }
    if (!this.spawnRing) {
      const geo = new THREE.CylinderGeometry(1, 1, 1, 64, 1, true);
      const rgba = new Float32Array(geo.attributes.position.count * 4);
      for (let i = 0; i < rgba.length; i += 4) rgba.set([1, 1, 1, geo.attributes.position.getY(i / 4) < 0 ? 1 : 0], i); // chân đậm, lên cao tan dần
      geo.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
      this.spawnRing = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      this.spawnRing.scale.set(5, 1.1, 5);
      this.scene.add(this.spawnRing);
    }
    this.spawnRing.visible = true;
    this.spawnRing.position.set(zone[0], 0.58, zone[1]);
    this.spawnRing.material.color.setHex(me.side === 'atk' ? 0xf0a020 : 0x38a8e8);
    this.spawnRing.material.opacity = 0.3 + Math.sin(now * 2.2) * 0.05;
  }

  _eye() {
    const p = this._viewer();
    return new THREE.Vector3(p.pos.x, p.pos.y + EYE - (EYE - EYE_CROUCH) * p.crouch, p.pos.z);
  }

  _hSpeed() { return Math.hypot(this.p.vel.x, this.p.vel.z); }

  // -------------------------------------------------------------- bắn súng
  _currentSpread(w) {
    const s = w.spread;
    let base = s.base;
    if (w.scope && !this.scoped) base = s.unscoped;
    if (this.scoped && w.ads) base *= 0.75;
    base *= 1 - (1 - (s.crouch ?? 1)) * this.p.crouch;
    const bloom = Math.min(s.max, Math.max(0, this.spray - 1) * s.perShot);
    let move = 0;
    if (!this.p.onGround) move = s.air;
    else {
      const frac = this._hSpeed() / RUN_SPEED;
      if (frac > 0.6) move = s.run * frac;
      else if (frac > 0.27) move = s.walk;
    }
    return base + bloom + move;
  }

  _recoilOffset(w, n) {
    const r = w.recoil;
    const ease = Math.min(1, 0.35 + (0.65 * n) / r.ease);
    const up = Math.min(r.upMax, n * r.up) * ease;
    let side = 0;
    if (n > r.sideAfter) {
      const k = n - r.sideAfter;
      side = Math.min(3.5, k * r.side) * Math.sin(k * 0.55 + 0.6) * ease;
    }
    return { up, side };
  }

  _dirFromAngles(yaw, pitch) {
    return new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  }

  _spreadDir(base, spreadDeg) {
    if (spreadDeg <= 0) return base.clone();
    const a = spreadDeg * DEG * Math.sqrt(Math.random());
    const th = Math.random() * Math.PI * 2;
    const right = new THREE.Vector3().crossVectors(base, new THREE.Vector3(0, 1, 0)).normalize();
    if (right.lengthSq() < 0.5) right.set(1, 0, 0);
    const up = new THREE.Vector3().crossVectors(right, base).normalize();
    return base.clone().multiplyScalar(Math.cos(a))
      .addScaledVector(right, Math.cos(th) * Math.sin(a))
      .addScaledVector(up, Math.sin(th) * Math.sin(a))
      .normalize();
  }

  // Trận online: chỉ gây sát thương / ném đồ được khi hiệp đang diễn ra
  _canFight() {
    if (this.mode !== 'online') return true;
    return ['warmup', 'live', 'planted'].includes(this.net?.state?.phase);
  }

  // Đang mua đồ hoặc đang đặt / gỡ bom thì không bắn được
  _holdFire() {
    return this.mode === 'online' && (this._frozen() || ['buy', 'gameover'].includes(this.net?.state?.phase));
  }

  _tryFire(now) {
    const c = this._cur();
    if (!c.w || this.p.deadUntil || this._holdFire()) return;
    if (now < this.equipEnd) return;
    const w = c.w;
    if (w.melee) {
      if (this.mouseDown && now >= this.nextFire) this._knife(false);
      return;
    }
    if (!this.mouseDown) return;
    if (!w.auto && !this.wantShot) return;
    if (this.reloadEnd) return;
    if (now < this.nextFire) return;
    const st = c.state;
    if (st.ammo <= 0) {
      this.wantShot = false;
      if (st.reserve > 0) this._startReload();
      else { this.audio.click(); this.nextFire = now + 0.25; }
      return;
    }
    this._fire(w, st, now);
    if (!w.auto) this.wantShot = false;
  }

  _fire(w, st, now) {
    // Hồi độ giật nếu đã ngừng bắn đủ lâu
    st.ammo--;
    const adsMul = this.scoped && w.ads ? 0.9 : 1;
    this.nextFire = now + 1 / (w.rate * adsMul);
    this.lastShot = now;
    this.stats.shots++;
    const n = this.spray;
    const off = this._recoilOffset(w, n);
    this.spray += 1;
    this.sprayPeak = this.spray;
    const spread = this._currentSpread(w);
    const eye = this._eye();
    const aim = this._dirFromAngles(this.p.yaw + off.side * DEG, this.p.pitch + off.up * DEG);
    const pellets = w.pellets || 1;
    let anyHit = false, anyHead = false, killedAny = false;
    const perDummy = new Map();
    const netHits = [];
    const ends = [];
    const perPlayer = new Map();
    for (let i = 0; i < pellets; i++) {
      const dir = this._spreadDir(aim, spread);
      const res = this._traceBullet(eye, dir, w, now);
      if (i < 3) { const e = res ? res.point : eye.clone().addScaledVector(dir, 80); ends.push([e.x, e.y, e.z]); }
      if (res?.player) {
        anyHit = true;
        if (res.zone === 'head') anyHead = true;
        netHits.push({ target: res.player, zone: res.zone, dist: Math.round(res.dist * 100) / 100 });
        const agg = perPlayer.get(res.player) || { dmg: 0, head: false, point: res.point };
        agg.dmg += res.dmg;
        agg.head = agg.head || res.zone === 'head';
        perPlayer.set(res.player, agg);
      }
      if (res?.dummy) {
        anyHit = true;
        if (res.zone === 'head') anyHead = true;
        const agg = perDummy.get(res.dummy) || { dmg: 0, head: false, point: res.point };
        agg.dmg += res.dmg;
        agg.head = agg.head || res.zone === 'head';
        perDummy.set(res.dummy, agg);
      }
      if (i < 3) this._tracer(dir, res ? res.point : eye.clone().addScaledVector(dir, 80));
    }
    if (this.mode === 'online') {
      this.send({ type: 'fps_shot', weapon: st.id, hits: netHits, ends });
      for (const agg of perPlayer.values()) { this._dmgNumber(agg.point, agg.dmg, agg.head); this.stats.dmg += agg.dmg; }
    }
    for (const [d, agg] of perDummy) {
      const r = d.damage(agg.dmg, now);
      this.stats.dmg += r.dealt;
      this._dmgNumber(agg.point, agg.dmg, agg.head);
      if (r.killed) {
        killedAny = true;
        this.stats.kills++;
        this._feed(`${w.name} ➜ Mục tiêu #${d.id}${agg.head ? ' <b>HEADSHOT</b>' : ''}`);
      }
    }
    if (anyHit) {
      this.stats.hits++;
      if (anyHead) this.stats.heads++;
      this._hitmarker(killedAny, anyHead);
      if (killedAny) this.audio.kill(); else this.audio.hit(anyHead);
    }
    // Hiệu ứng bắn
    this.viewAnim.fire(w);
    this.muzzleUntil = now + 0.045;
    this.vmFlash.scale.setScalar(0.13 + Math.random() * 0.08);
    this.vmFlash.material.rotation = Math.random() * Math.PI;
    this.audio.shot(w.sound);
    if (w.scope && this.scoped) {
      this.scoped = false; // bắn tỉa tự bỏ ống ngắm sau mỗi phát
      this.rescopeAt = now + 1 / w.rate;
    }
    if (st.ammo === 0 && st.reserve > 0) setTimeout(() => { if (this.active && this._cur().state === st) this._startReload(); }, 250);
    this._renderHud();
  }

  _damageAt(w, dist, zone) {
    const row = w.dmg.find((r) => dist <= r[0]) || w.dmg[w.dmg.length - 1];
    return zone === 'head' ? row[1] : zone === 'leg' ? row[3] : row[2];
  }

  _enemyParts() {
    const out = [];
    if (!this._canFight()) return out;
    for (const d of this.dummies) if (d.alive) out.push(...d.parts);
    if (this.net) {
      const mySq = this.net.me?.squad;
      for (const a of this.net.avatars.values()) if (a.alive && a.squad !== mySq) out.push(...a.parts);
    }
    return out;
  }

  _traceBullet(origin, dir, w, now) {
    this.raycaster.set(origin, dir);
    this.raycaster.far = 200;
    const targets = this.solids.concat(this._enemyParts());
    const hits = this.raycaster.intersectObjects(targets, false);
    if (!hits.length) return null;
    const h = hits[0];
    const ud = h.object.userData;
    if (ud?.player) {
      return { player: ud.player, zone: ud.zone, point: h.point.clone(), dmg: this._damageAt(w, h.distance, ud.zone), dist: h.distance };
    }
    if (ud?.dummy) {
      const dist = h.distance;
      return { dummy: ud.dummy, zone: ud.zone, point: h.point.clone(), dmg: this._damageAt(w, dist, ud.zone), dist };
    }
    const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
    this._decal(h.point, n);
    this._spark(h.point, n, now);
    return { point: h.point.clone() };
  }

  // phím F: ngắm nghía súng / dao đang cầm
  _inspect() {
    const now = performance.now() / 1000;
    if (this.p.deadUntil || this.reloadEnd || now < this.equipEnd) return;
    this.scoped = false;
    this.viewAnim.inspect();
  }

  _knife(heavy) {
    const now = performance.now() / 1000;
    if (now < this.nextFire || now < this.equipEnd || this.p.deadUntil || this._holdFire()) return;
    const w = WEAPONS.knife;
    this.nextFire = now + 1 / (heavy ? w.heavyRate : w.rate);
    this.viewAnim.swing(heavy);
    this.audio.swing();
    const eye = this._eye();
    const dir = this._dirFromAngles(this.p.yaw, this.p.pitch);
    this.raycaster.set(eye, dir);
    this.raycaster.far = w.range;
    const hit = this.raycaster.intersectObjects(this.solids.concat(this._enemyParts()), false)[0];
    if (!hit?.object.userData.player && !hit?.object.userData.dummy) return; // trượt hoặc trúng tường
    if (hit.object.userData.player) {
      this.send({ type: 'fps_shot', weapon: 'knife', heavy, hits: [{ target: hit.object.userData.player, zone: 'body', dist: hit.distance }] });
      this._dmgNumber(hit.point, heavy ? w.dmgHeavy : w.dmgLight, false);
      this._hitmarker(false, false);
      this.audio.hit(false);
      return;
    }
    const d = hit.object.userData.dummy;
    const dmg = heavy ? w.dmgHeavy : w.dmgLight;
    const r = d.damage(dmg, now);
    this.stats.dmg += r.dealt;
    this._dmgNumber(hit.point, dmg, false);
    this._hitmarker(r.killed, false);
    if (r.killed) { this.stats.kills++; this.audio.kill(); this._feed(`Dao ➜ Mục tiêu #${d.id}`); } else this.audio.hit(false);
  }

  _startReload() {
    const c = this._cur();
    if (!c.w || c.w.melee || this.reloadEnd) return;
    const st = c.state;
    if (st.ammo >= c.w.mag || st.reserve <= 0) return;
    const now = performance.now() / 1000;
    this.reloadStart = now;
    this.reloadEnd = now + c.w.reload;
    this.scoped = false;
    this.viewAnim.reload(c.w.reload);
    this._renderHud();
  }

  _finishReload() {
    const c = this._cur();
    if (!c.w || c.w.melee) { this.reloadEnd = 0; return; }
    const st = c.state;
    const need = c.w.mag - st.ammo;
    const take = Math.min(need, st.reserve);
    st.ammo += take;
    st.reserve -= take;
    this.reloadEnd = 0;
    this.spray = 0;
    this._renderHud();
  }

  // -------------------------------------------------------------- lựu đạn / khói / chớp
  _throw(strong) {
    const now = performance.now() / 1000;
    const type = this.slot;
    if (!UTILS[type] || this.inv[type] <= 0 || now < this.equipEnd || this.p.deadUntil) return;
    if (!this._canFight() || this.net?.acting) return;
    this.inv[type]--;
    const eye = this._eye();
    const dir = this._dirFromAngles(this.p.yaw, this.p.pitch);
    const right = new THREE.Vector3(Math.cos(this.p.yaw), 0, -Math.sin(this.p.yaw));
    const pos = eye.clone().addScaledVector(dir, 0.5).addScaledVector(right, 0.15).add(new THREE.Vector3(0, -0.1, 0));
    // Đứng sát tường: không để lựu đạn xuất hiện ở phía bên kia tường
    const reach = pos.clone().sub(eye);
    const reachLen = reach.length();
    this.raycaster.set(eye, reach.divideScalar(reachLen));
    this.raycaster.far = reachLen + 0.1;
    const wall = this.raycaster.intersectObjects(this.solids, false)[0];
    if (wall) pos.copy(eye).addScaledVector(reach, Math.max(0, wall.distance - 0.1));
    const speed = strong ? 17 : 7;
    const vel = dir.clone().multiplyScalar(speed).add(new THREE.Vector3(0, strong ? 2.2 : 1.5, 0));
    vel.x += this.p.vel.x * 0.6;
    vel.z += this.p.vel.z * 0.6;
    vel.y += Math.max(0, this.p.vel.y) * 0.6;
    if (this.mode === 'online') {
      this.send({ type: 'fps_throw', kind: type, pos: [pos.x, pos.y, pos.z], vel: [vel.x, vel.y, vel.z] });
    } else this._addThrowable(type, pos, vel, now, null);
    this.audio.throwSound();
    this.viewAnim.throwing(strong);
    this.mouseDown = false; // ném xong không bắn luôn khẩu súng vừa rút ra
    this.wantShot = false;
    const gun = this.prevSlot && !UTILS[this.prevSlot] && this.inv[this.prevSlot] ? this.prevSlot : this.inv.primary ? 'primary' : 'secondary';
    const back = this.inv[type] > 0 ? null : gun;
    this.slot = null;
    this._equip(back || type, false);
    this._renderHud(true);
  }

  _addThrowable(type, pos, vel, now, netId, owner = null) {
    const mesh = new THREE.Mesh(nadeGeometry(type, UTILS[type].color), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.5, metalness: 0.2, emissive: type === 'flash' ? 0x333333 : 0x000000 }));
    mesh.scale.setScalar(1.5);
    mesh.position.copy(pos);
    this.scene.add(mesh);
    this.throwables.push({ type, mesh, pos, vel, born: now, still: 0, netId, owner });
  }

  // Chạm mặt sàn: nảy lên nếu rơi mạnh, không thì lăn chậm dần rồi dừng
  _throwableFloor(t, h) {
    const hard = t.vel.y < -1.2;
    if (t.vel.y < -1.6) {
      t.vel.y *= -0.38;
      t.vel.x *= 0.72; t.vel.z *= 0.72;
    } else {
      const roll = Math.exp(-18 * h);
      t.vel.y = 0;
      t.vel.x *= roll; t.vel.z *= roll;
      t.grounded = true;
    }
    return hard;
  }

  // Một bước bay ngắn (h giây). Trả về true nếu va mạnh (để phát tiếng)
  _stepThrowable(t, h) {
    const R = 0.07;
    t.grounded = false;
    t.vel.y -= 14 * h;
    t.pos.addScaledVector(t.vel, h);
    let bounced = false;
    if (t.pos.y < R) {
      t.pos.y = R;
      bounced = this._throwableFloor(t, h);
    }
    if (this._onCampus()) {
      if (this._throwableHitsMap(t, h, this.campus)) bounced = true;
      if (t.pos.x < CAMPUS_BOUNDS.minX + R) { t.pos.x = CAMPUS_BOUNDS.minX + R; t.vel.x *= -0.5; bounced = true; }
      if (t.pos.x > CAMPUS_BOUNDS.maxX - R) { t.pos.x = CAMPUS_BOUNDS.maxX - R; t.vel.x *= -0.5; bounced = true; }
      if (t.pos.z < CAMPUS_BOUNDS.minZ + R) { t.pos.z = CAMPUS_BOUNDS.minZ + R; t.vel.z *= -0.5; bounced = true; }
      if (t.pos.z > CAMPUS_BOUNDS.maxZ - R) { t.pos.z = CAMPUS_BOUNDS.maxZ - R; t.vel.z *= -0.5; bounced = true; }
    } else {
      // Trận online trên bãi tập: server tự tính đường bay (chỉ có sàn và 4 tường), máy mình phải tính giống hệt
      if (t.netId == null && this._throwableHitsMap(t, h, this.range)) bounced = true;
      if (Math.abs(t.pos.x) > ARENA.hx - R) { t.pos.x = Math.sign(t.pos.x) * (ARENA.hx - R); t.vel.x *= -0.5; bounced = true; }
      if (Math.abs(t.pos.z) > ARENA.hz - R) { t.pos.z = Math.sign(t.pos.z) * (ARENA.hz - R); t.vel.z *= -0.5; bounced = true; }
    }
    return bounced;
  }

  // Xoay theo hướng bay; chạm đất thì nằm ngang và lăn theo quãng đường
  _spinThrowable(t, dt) {
    const hs = Math.hypot(t.vel.x, t.vel.z);
    if (hs > 0.05) (t.axis ||= new THREE.Vector3()).set(t.vel.z / hs, 0, -t.vel.x / hs);
    if (!t.axis) return;
    const q = this._spinQ ||= new THREE.Quaternion();
    if (t.grounded) {
      const lie = new THREE.Vector3(0, 1, 0).applyQuaternion(t.mesh.quaternion); // trục quả ném, kéo dần về song song mặt đất
      const flat = new THREE.Vector3(lie.x, 0, lie.z);
      if (flat.lengthSq() > 1e-4) t.mesh.quaternion.premultiply(q.identity().slerp(new THREE.Quaternion().setFromUnitVectors(lie, flat.normalize()), 1 - Math.exp(-14 * dt)));
      t.mesh.quaternion.premultiply(q.setFromAxisAngle(t.axis, (hs / 0.05) * dt));
    } else t.mesh.quaternion.premultiply(q.setFromAxisAngle(t.axis, (5 + hs * 0.7) * dt));
  }

  _updateThrowables(dt, now) {
    for (let i = this.throwables.length - 1; i >= 0; i--) {
      const t = this.throwables[i];
      // Chia bước nhỏ để ném nhanh không xuyên qua tường mỏng, và bay giống nhau ở mọi mức FPS
      const steps = Math.max(1, Math.ceil(dt * 240));
      let bounced = false;
      for (let k = 0; k < steps; k++) if (this._stepThrowable(t, dt / steps)) bounced = true;
      if (bounced) this.audio.bounce();
      t.mesh.position.copy(t.pos);
      this._spinThrowable(t, dt);
      const age = now - t.born;
      const slow = age > 0.3 && t.grounded && t.vel.length() < 0.8; // đã nằm yên trên sàn
      let pop = false;
      if (t.type === 'frag') pop = age >= 2.0;
      else if (t.type === 'flash') pop = age >= 0.9;
      else if (t.type === 'smoke') pop = slow || age >= 2.6;
      if (t.netId != null) {
        // Trận trên map nhiều nhà: máy người ném báo vị trí nổ cho server
        if (pop && now - (t.reportedAt ?? -10) > 0.5 && t.owner === this.net?.myId && this._onCampus()) {
          t.reportedAt = now; // server chưa cho nổ thì nửa giây sau báo lại
          const los = [];
          if (t.type === 'frag') {
            for (const [id, a] of this.net.avatars) {
              if (a.alive && !this._lineBlockedByWall(t.pos, a.group.position.clone().add(new THREE.Vector3(0, 1.1, 0)))) los.push(id);
            }
            if (!this._lineBlockedByWall(t.pos, this.p.pos.clone().add(new THREE.Vector3(0, 1.1, 0)))) los.push(t.owner);
          }
          this.send({ type: 'fps_detonate', id: t.netId, pos: [t.pos.x, t.pos.y, t.pos.z], los });
        }
        continue; // trận online: server báo khi nổ
      }
      if (!pop) continue;
      this.scene.remove(t.mesh);
      t.mesh.geometry.dispose();
      this.throwables.splice(i, 1);
      if (t.type === 'frag') this._explode(t.pos.clone(), now);
      else if (t.type === 'flash') this._flashPop(t.pos.clone(), now);
      else this._spawnSmoke(t.pos.clone(), now);
    }
  }

  _explode(pos, now, scale = 1) {
    const radius = 6;
    for (const d of this.dummies) {
      if (!d.alive) continue;
      const dist = d.chest().distanceTo(pos);
      if (dist > radius || this._lineBlockedByWall(pos, d.chest())) continue;
      const dmg = Math.round(150 * (1 - Math.max(0, dist - 1) / (radius - 1)));
      if (dmg <= 0) continue;
      const r = d.damage(dmg, now);
      this.stats.dmg += r.dealt;
      this._dmgNumber(d.chest().add(new THREE.Vector3(0, 0.6, 0)), dmg, false);
      if (r.killed) { this.stats.kills++; this._feed(`Lựu đạn ➜ Mục tiêu #${d.id}`); }
    }
    // Tự gây sát thương cho bản thân
    const me = this._eye().add(new THREE.Vector3(0, -0.5, 0));
    const myDist = me.distanceTo(pos);
    if (myDist < radius && !this.p.deadUntil && this.mode !== 'online' && !this._lineBlockedByWall(pos, me)) {
      const dmg = Math.round(110 * (1 - Math.max(0, myDist - 1) / (radius - 1)));
      this._hurt(dmg, now, 'Lựu đạn của chính bạn');
    }
    this.shake = Math.max(this.shake, Math.max(0, 1 - myDist / 18));
    this.audio.explode(Math.max(0.35, 1 - myDist / 40));
    // Hình ảnh: quả cầu lửa + ánh sáng + vết cháy
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
    ball.position.copy(pos);
    this.scene.add(ball);
    const light = this._burstLight(0xff9a3c, 40, 18);
    light.position.copy(pos).add(new THREE.Vector3(0, 0.5, 0));
    const floorY = this._floorBelow(pos);
    const scorch = new THREE.Mesh(new THREE.CircleGeometry(1.4, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false }));
    scorch.rotation.x = -Math.PI / 2;
    scorch.position.set(pos.x, floorY + 0.015, pos.z);
    scorch.visible = pos.y - floorY < 2;
    this.scene.add(scorch);
    this.effects.push({ until: now + 0.6, born: now, update: (t) => {
      const k = Math.min(1, t / 0.3);
      ball.scale.setScalar((0.3 + k * 3) * scale);
      ball.material.opacity = 0.9 * (1 - t / 0.6);
      light.intensity = 40 * Math.max(0, 1 - t / 0.5);
    }, dispose: () => { this.scene.remove(ball, light); ball.geometry.dispose(); } });
    this.effects.push({ until: now + 12, born: now, update: (t) => { scorch.material.opacity = 0.55 * Math.min(1, (12 - t) / 3); }, dispose: () => this.scene.remove(scorch) });
  }

  // Cao độ mặt sàn ngay dưới một điểm (sân, sàn tầng 2, mái...)
  _floorBelow(pos) {
    this.raycaster.set(new THREE.Vector3(pos.x, pos.y + 0.1, pos.z), new THREE.Vector3(0, -1, 0));
    this.raycaster.far = 40;
    const hit = this.raycaster.intersectObjects(this.solids, false)[0];
    return hit ? Math.max(0, hit.point.y) : 0;
  }

  _lineBlockedBySmoke(a, b) {
    const ab = b.clone().sub(a);
    const len = ab.length();
    ab.divideScalar(len);
    for (const s of this.smokes) {
      if (s.radius < 1) continue;
      const ac = s.pos.clone().sub(a);
      const t = Math.max(0, Math.min(len, ac.dot(ab)));
      const closest = a.clone().addScaledVector(ab, t);
      if (closest.distanceTo(s.pos) < s.radius * 0.85) return true;
    }
    return false;
  }

  // Có tường / vật cản nào nằm giữa a và b không (dùng cho chớp sáng)
  _lineBlockedByWall(a, b) {
    const dir = b.clone().sub(a);
    const len = dir.length();
    if (len < 0.2) return false;
    dir.divideScalar(len);
    this.raycaster.set(a, dir);
    this.raycaster.near = 0.15;
    this.raycaster.far = len - 0.15;
    const hit = this.raycaster.intersectObjects(this._flashBlockers(), false).length > 0;
    this.raycaster.near = 0;
    return hit;
  }

  // Mọi khối 3D của bản đồ đều che được chớp sáng: tường, nhà, cây, kính, hàng rào...
  _flashBlockers() {
    const group = this.campus?.group;
    if (!group?.visible) return this.solids;
    if (this._blockersFor !== group) {
      const list = [];
      group.traverse((o) => { if ((o.isMesh || o.isInstancedMesh) && o.visible) list.push(o); });
      this._blockersList = list;
      this._blockersFor = group;
    }
    return this._blockersList;
  }

  _flashVisible(from, to) {
    return !this._lineBlockedBySmoke(from, to) && !this._lineBlockedByWall(from, to);
  }

  _flashPop(pos, now) {
    // Ánh sáng chói
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.softTex, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sp.position.copy(pos);
    sp.scale.setScalar(6);
    this.scene.add(sp);
    const light = this._burstLight(0xffffff, 80, 30);
    light.position.copy(pos);
    this.effects.push({ until: now + 0.35, born: now, update: (t) => {
      sp.material.opacity = 1 - t / 0.35;
      light.intensity = 80 * (1 - t / 0.35);
    }, dispose: () => this.scene.remove(sp, light) });
    // Người chơi bị chói?
    const eye = this._eye();
    const toFlash = pos.clone().sub(eye);
    const dist = toFlash.length();
    let strength = 0;
    const viewer = this._viewer();
    if ((this.spec || !this.p.deadUntil) && dist < 40 && this._flashVisible(pos, eye)) {
      const view = this._dirFromAngles(viewer.yaw, viewer.pitch);
      const dot = view.dot(toFlash.normalize());
      strength = dot > 0.55 ? 1 : dot > 0.1 ? 0.65 : dot > -0.3 ? 0.25 : 0;
      strength *= dist < 25 ? 1 : 1 - (dist - 25) / 15;
    }
    if (strength > 0) {
      const full = 0.3 + 1.7 * strength;
      this.blindUntil = Math.max(this.blindUntil, now + full);
      this.blindFade = 0.6 + strength * 0.8;
      this.blindStrength = strength;
    }
    this.audio.flashPop(strength);
    // Hình nộm bị chói thì đứng im
    for (const d of this.dummies) {
      if (!d.alive) continue;
      const dd = d.chest().distanceTo(pos);
      if (dd < 30 && this._flashVisible(pos, d.chest().add(new THREE.Vector3(0, 0.45, 0)))) d.flashedUntil = now + 2.5;
    }
  }

  _spawnSmoke(pos, now) {
    const center = new THREE.Vector3(pos.x, this._floorBelow(pos) + 1.6, pos.z);
    const group = new THREE.Group();
    group.position.copy(center);
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(1, 28, 20),
      new THREE.MeshLambertMaterial({ color: 0x9aa4b2, transparent: true, opacity: 0.96, side: THREE.DoubleSide, emissive: 0x2a2f38 }),
    );
    group.add(core);
    const puffs = [];
    for (let i = 0; i < 26; i++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.softTex, color: 0xb7c0cc, transparent: true, opacity: 0.75, depthWrite: false }));
      const v = new THREE.Vector3(Math.random() - 0.5, (Math.random() - 0.35) * 0.8, Math.random() - 0.5).normalize();
      m.userData.dir = v;
      m.userData.size = 1.4 + Math.random() * 1.4;
      group.add(m);
      puffs.push(m);
    }
    this.scene.add(group);
    const smoke = { pos: center, radius: 0, group, core, puffs, born: now, dur: 15 };
    this.smokes.push(smoke);
    this.audio.smoke();
  }

  _updateSmokes(now) {
    const eye = this._eye();
    let inside = 0;
    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const s = this.smokes[i];
      const age = now - s.born;
      const grow = Math.min(1, age / 0.7);
      const fade = age > s.dur - 1.5 ? Math.max(0, (s.dur - age) / 1.5) : 1;
      s.radius = 4.2 * (0.25 + 0.75 * grow) * (fade < 1 ? 0.7 + 0.3 * fade : 1);
      s.core.scale.setScalar(s.radius * 0.92);
      s.core.material.opacity = 0.96 * fade;
      for (const p of s.puffs) {
        p.position.copy(p.userData.dir).multiplyScalar(s.radius * 0.8);
        p.scale.setScalar(p.userData.size * (0.5 + grow * 0.6));
        p.material.opacity = 0.75 * fade;
      }
      const d = eye.distanceTo(s.pos);
      if (d < s.radius) inside = Math.max(inside, fade * Math.min(1, (s.radius - d) / 1.2 + 0.4));
      if (age >= s.dur) {
        this.scene.remove(s.group);
        this.smokes.splice(i, 1);
      }
    }
    this.el.smoke.style.opacity = inside.toFixed(2);
  }

  // -------------------------------------------------------------- hiệu ứng nhỏ
  _decal(point, normal) {
    const m = new THREE.Mesh(this.decalGeo, this.decalMat);
    m.position.copy(point).addScaledVector(normal, 0.005);
    m.lookAt(point.clone().add(normal));
    this.scene.add(m);
    this.decals.push(m);
    if (this.decals.length > 80) this.scene.remove(this.decals.shift());
  }

  _spark(point, normal, now) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.softTex, color: 0xffd08a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sp.position.copy(point).addScaledVector(normal, 0.05);
    sp.scale.setScalar(0.25);
    this.scene.add(sp);
    this.effects.push({ until: now + 0.12, born: now, update: (t) => { sp.material.opacity = 1 - t / 0.12; }, dispose: () => this.scene.remove(sp) });
  }

  _tracer(dir, end) {
    const now = performance.now() / 1000;
    // Điểm đầu: lệch phải-dưới so với mắt, gần nòng súng
    const eye = this._eye();
    const right = new THREE.Vector3(Math.cos(this.p.yaw), 0, -Math.sin(this.p.yaw));
    const start = eye.clone().addScaledVector(dir, 0.6).addScaledVector(right, 0.12).add(new THREE.Vector3(0, -0.1, 0));
    const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: this.activeFxColor || 0xffe2a8, transparent: true, opacity: 0.62 }));
    this.scene.add(line);
    this.effects.push({ until: now + 0.06, born: now, update: (t) => { line.material.opacity = 0.55 * (1 - t / 0.06); }, dispose: () => { this.scene.remove(line); geo.dispose(); } });
  }

  _dmgNumber(point, amount, head) {
    const el = document.createElement('span');
    el.className = `fps-dmg${head ? ' head' : ''}`;
    el.textContent = String(amount);
    this.el.dmg.appendChild(el);
    this.dmgPool.push({ el, point: point.clone(), born: performance.now() / 1000, dx: (Math.random() - 0.5) * 30 });
  }

  _hitmarker(kill, head) {
    const h = this.el.hit;
    h.classList.remove('show', 'kill', 'head');
    void h.offsetWidth;
    h.classList.add('show');
    if (kill) h.classList.add('kill');
    else if (head) h.classList.add('head');
  }

  _feed(html) {
    const row = document.createElement('div');
    row.className = 'fps-feed-row';
    row.innerHTML = html;
    this.el.feed.prepend(row);
    while (this.el.feed.children.length > 5) this.el.feed.lastChild.remove();
    setTimeout(() => row.remove(), 5000);
  }

  _hurt(dmg, now, cause) {
    const p = this.p;
    const soaked = Math.min(p.armor, Math.round(dmg * ARMOR_ABSORB));
    p.armor -= soaked;
    p.hp = Math.max(0, p.hp - dmg + soaked);
    this.hurtUntil = now + 0.5;
    if (p.hp <= 0) {
      p.armor = p.armorMax = 0;
      p.deadUntil = now + 2.5;
      this._feed(`☠ Bạn bị hạ bởi ${cause}`);
      this._toast('Hồi sinh sau 2.5 giây…');
    }
    this._renderHud(true);
  }

  // -------------------------------------------------------------- vòng lặp
  step(dt, now) {
    if (!this.renderer) return;
    if (this.locked) this._move(dt, now);
    else { this.p.vel.x = 0; this.p.vel.z = 0; }
    if (this.reloadEnd && now >= this.reloadEnd) this._finishReload();
    if (this.locked) this._tryFire(now);
    // Hồi độ giật khi ngừng bắn
    const w = this._cur().w;
    // Hồi tâm nhanh như Valorant: thả chuột là tâm về chỗ cũ trong ~0.3-0.5 giây, dù xả dài hay ngắn
    if (w && !w.melee && now - this.lastShot > 1 / w.rate + 0.02) {
      const reset = RECOIL_RESET[this._cur().state?.id] ?? 0.35;
      const rate = Math.max(w.spread.recover, (this.sprayPeak || this.spray) / reset);
      this.spray = Math.max(0, this.spray - rate * dt);
    }
    this.shake = Math.max(0, this.shake - dt * 2.5);
    for (const d of this.dummies) d.update(dt, now, this.camera);
    if (this.mode === 'online') this._netFrame(dt, now);
    this._updateThrowables(dt, now);
    this._updateSmokes(now);
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const fx = this.effects[i];
      if (now >= fx.until) { fx.dispose?.(); this.effects.splice(i, 1); } else fx.update(now - fx.born);
    }
    this._updateCamera(now, dt);
    this._updateHudFrame(now);
  }

  _updateCamera(now, dt) {
    const spec = this.spec;
    const p = this._viewer();
    const eye = this._eye();
    const c = spec ? { w: WEAPONS[spec.weapon] } : this._cur();
    const scoped = spec ? spec.scoped : this.scoped;
    let punch = 0, punchSide = 0;
    if (!spec && c.w && !c.w.melee) {
      const off = this._recoilOffset(c.w, this.spray);
      punch = off.up * 0.5;
      punchSide = off.side * 0.35;
    }
    const sh = this.shake * 0.04;
    this.camera.position.set(eye.x + (Math.random() - 0.5) * sh, eye.y + (Math.random() - 0.5) * sh, eye.z);
    this.camera.rotation.set(p.pitch + punch * DEG, p.yaw + punchSide * DEG, 0);
    // FOV khi ngắm
    let fov = BASE_FOV;
    if (scoped && c.w?.scope) fov = BASE_FOV / c.w.scope;
    else if (scoped && c.w?.ads) fov = BASE_FOV / c.w.ads;
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov += (fov - this.camera.fov) * (c.w?.scope ? 1 : 1 - Math.exp(-24 * dt));
      this.camera.updateProjectionMatrix();
    }
    // Súng và tay: mọi chuyển động nằm trong viewAnim.js
    const act = this._actProgress(now);
    this.viewAnim.update(now, { p, hs: Math.hypot(p.vel.x, p.vel.z), runSpeed: RUN_SPEED, scoped, w: c.w, reloading: spec ? spec.reloading : !!this.reloadEnd,
      acting: act?.act || null, actK: act?.k || 0 });
    this.vmRoot.visible = !(scoped && c.w?.scope) && (spec ? !spec.lostAt : !p.deadUntil);
    this.vmFlash.visible = now < (this.muzzleUntil || 0) && !c.w?.melee && !c.w?.silenced;
    if (now < (this.muzzleUntil || 0) && !c.w?.silenced) {
      this.muzzleLight.position.copy(eye).add(this._dirFromAngles(p.yaw, p.pitch).multiplyScalar(0.8));
      this.muzzleLight.intensity = 6;
    } else this.muzzleLight.intensity = 0;
    if (this.rescopeAt && now >= this.rescopeAt) {
      this.rescopeAt = 0;
      if (this.rightDown && c.w?.scope) this.scoped = true;
    }
  }

  render() {
    const r = this.renderer;
    if (!r) return;
    if (this.campus?.group.visible) this.campus.update(performance.now() / 1000, this.camera);
    else this.range.update(performance.now() / 1000, this.camera, this.stats);
    r.clear();
    r.render(this.scene, this.camera);
    r.clearDepth();
    r.render(this.vmScene, this.vmCamera);
  }

  // -------------------------------------------------------------- HUD
  _renderHud(full = false) {
    const c = this._cur();
    if (c.w && !c.w.melee) {
      this.el.mag.textContent = c.state.ammo;
      this.el.res.textContent = `/ ${c.state.reserve}`;
      this.el.mag.classList.toggle('low', c.state.ammo <= Math.ceil(c.w.mag * 0.2));
    } else if (c.util) {
      this.el.mag.textContent = this.inv[this.slot];
      this.el.res.textContent = '';
      this.el.mag.classList.remove('low');
    } else {
      this.el.mag.textContent = '—';
      this.el.res.textContent = '';
    }
    this.el.wname.textContent = c.w ? c.w.name : c.util?.name || '';
    const hp = this._viewer().hp;
    this.el.hp.textContent = Math.round(hp);
    this.el.hp.parentElement.classList.toggle('low', hp <= 30);
    this.el.armorNum.textContent = this.p.armor;
    this.el.armor.classList.toggle('hidden', !(this.p.armor > 0));
    if (full) {
      this.el.slots.querySelectorAll('.fps-slot').forEach((s) => s.classList.toggle('active', s.dataset.slot === this.slot));
      for (const k of ['primary', 'secondary']) {
        const n = this.el.slots.querySelector(`[data-name="${k}"]`);
        if (n) n.textContent = this.inv[k] ? WEAPONS[this.inv[k].id].name : '—';
      }
      for (const k of Object.keys(UTILS)) {
        const n = this.el.slots.querySelector(`[data-count="${k}"]`);
        if (n) n.textContent = `×${this.inv[k]}`;
        n?.parentElement.classList.toggle('empty', this.inv[k] <= 0);
      }
    }
    const s = this.stats;
    const acc = s.shots ? Math.round((s.hits / s.shots) * 100) : 0;
    const hs = s.hits ? Math.round((s.heads / s.hits) * 100) : 0;
    this.el.stats.innerHTML = `<span>Hạ <b>${s.kills}</b></span><span>Chính xác <b>${acc}%</b></span><span>Headshot <b>${hs}%</b></span><span>Sát thương <b>${s.dmg}</b></span>`;
  }

  _updateHudFrame(now) {
    const spec = this.spec;
    const c = spec ? { w: WEAPONS[spec.weapon], util: UTILS[spec.weapon] } : this._cur();
    const scoped = spec ? spec.scoped : this.scoped;
    // Tâm ngắm động
    let gap = 4;
    if (!spec && c.w && !c.w.melee) {
      const spread = this._currentSpread(c.w);
      const focal = (this.viewH / 2) / Math.tan((this.camera.fov * DEG) / 2);
      gap = 4 + Math.min(80, Math.tan(spread * DEG) * focal);
    }
    this.el.cross.style.setProperty('--gap', `${gap.toFixed(1)}px`);
    const scopedSniper = scoped && c.w?.scope;
    this.el.cross.classList.toggle('hidden', !!scopedSniper || !!c.util || !!(c.w?.scope && !scoped));
    this.el.scope.classList.toggle('show', !!scopedSniper);
    this.el.reload.classList.toggle('show', !!this.reloadEnd);
    // Tốc độ (giúp luyện counter-strafe: dưới ~1.7 m/s là bắn chuẩn)
    const hs = this._hSpeed();
    this.el.speed.textContent = `${hs.toFixed(1)} m/s`;
    this.el.speed.classList.toggle('ok', hs / RUN_SPEED <= 0.27 && this.p.onGround);
    // Chói / bị thương
    let blind = 0;
    if (now < this.blindUntil) blind = 1;
    else if (this.blindUntil) blind = Math.max(0, 1 - (now - this.blindUntil) / this.blindFade);
    this.el.flash.style.opacity = blind.toFixed(3);
    this.el.hurt.style.opacity = now < this.hurtUntil ? String((this.hurtUntil - now) / 0.5) : this.p.deadUntil && !spec ? '0.6' : '0';
    // Số sát thương bay lên
    const v = new THREE.Vector3();
    for (let i = this.dmgPool.length - 1; i >= 0; i--) {
      const d = this.dmgPool[i];
      const t = now - d.born;
      if (t > 0.9) { d.el.remove(); this.dmgPool.splice(i, 1); continue; }
      v.copy(d.point).project(this.camera);
      if (v.z > 1) { d.el.style.opacity = '0'; continue; }
      const x = (v.x * 0.5 + 0.5) * this.viewW + d.dx * t;
      const y = (-v.y * 0.5 + 0.5) * this.viewH - t * 60;
      d.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
      d.el.style.opacity = String(Math.min(1, (0.9 - t) / 0.3));
    }
    if (this.mode === 'online') this._updateOnlineHud(now);
    else this.el.deadmsg.textContent = '';
    if (this._onCampus() && this.el.minimap) {
      const ctx = this.el.minimap.getContext('2d');
      const intel = this.mode === 'online' && this.net?.state
        ? minimapIntel(this.net.state, this.net.myId, this.spec?.id || this.net.myId, (id) => this._interpPlayer(id, now - 0.1)) : null;
      if (ctx) drawCampusMinimap(ctx, this.el.minimap.width, this.el.minimap.height, this.campus.minimapItems, this._viewer().pos, this._viewer().yaw, intel, now);
    }
    if (!this._hudTick || now - this._hudTick > 0.25) {
      this._hudTick = now;
      this._renderHud();
      this.el.rate.classList.toggle('hidden', !gfx.showFps);
      if (gfx.showFps) this.el.rate.textContent = `${this.pacer.fps || '…'} FPS`;
    }
  }

  // ================================================================ THE RANGE
  _startPractice() {
    // Vừa đấu phòng xong: trả lại bãi tập, súng và lựu đạn
    if (this.mode === 'rooms' || this.campus) {
      if (this.campus) this.campus.group.visible = false;
      this._showRange();
      this._spawnRangeDummies();
      this._resetPlayer();
      this.el.minimap?.classList.add('hidden');
    }
    this.mode = 'practice';
    this.el.stats.style.display = '';
    this.root.querySelector('.fps-title small').textContent = '• The Range';
    this._renderHud(true);
    this._lock();
  }

  // ================================================================ MAP THPT UÔNG BÍ
  _startCampus() {
    if (this.mode === 'rooms') this._resetPlayer();
    this.mode = 'campus';
    this.el.stats.style.display = '';
    for (const d of this.dummies) this.scene.remove(d.group);
    this.dummies = [];
    this._showCampus();
    for (const sp of this.campus.dummySpots) {
      this.dummies.push(new Dummy(this.scene, sp.x, sp.z, { y: sp.y, moving: sp.moving, range: sp.range, speed: sp.speed }));
    }
    this._campusSide = 'atk';
    const sp = CAMPUS_SPAWNS.atk;
    this.p.pos.set(sp.x, sp.y, sp.z);
    this.p.vel.set(0, 0, 0);
    this.p.yaw = sp.yaw;
    this.p.pitch = 0;
    this.p.onGround = true;
    this.root.querySelector('.fps-title small').textContent = '• Map THPT Uông Bí';
    if (this.el.minimap) this.el.minimap.classList.remove('hidden');
    this._toast('Map THPT Uông Bí • Nhấn T để đổi nhanh giữa ATK Spawn và DEF Spawn');
    this._lock();
  }

  _toggleCampusSpawn() {
    if (this.mode !== 'campus') return;
    this._campusSide = this._campusSide === 'atk' ? 'def' : 'atk';
    const sp = CAMPUS_SPAWNS[this._campusSide];
    this.p.pos.set(sp.x, sp.y, sp.z);
    this.p.vel.set(0, 0, 0);
    this.p.yaw = sp.yaw;
    this.p.pitch = 0;
    this._toast(this._campusSide === 'atk' ? 'Đã chuyển về ATK Spawn (Cổng chính)' : 'Đã chuyển về DEF Spawn (sau Tòa 5)');
  }

  // ================================================================ TRẬN ONLINE
  _startOnline() {
    this.mode = 'online';
    for (const d of this.dummies) this.scene.remove(d.group);
    this.dummies = [];
    this.net = { myId: null, me: null, state: null, buf: [], avatars: new Map(), spawnSeq: -1, lastSend: 0, stateAt: 0, acting: null };
    this._buildSites();
    this.el.round.classList.remove('hidden');
    this.el.credits.classList.remove('hidden');
    this.el.alive.classList.remove('hidden');
    this.root.querySelector('.fps-title small').textContent = '• Đặt bom / Gỡ bom';
    this.el.stats.style.display = 'none';
    if (!this.send({ type: 'fps_join' })) this._toast('Chưa kết nối được server, đang thử lại…');
    this._lock();
  }

  /** Mất kết nối: ngừng gửi vị trí cho tới khi biết server đang để ta đứng ở đâu. */
  onDisconnect() {
    if (this.net) { this.net.resync = true; this.net.acting = null; }
  }

  /** Gọi khi WebSocket kết nối lại. kept = server vẫn giữ chỗ trong phòng. */
  onReconnect(kept) {
    this._leaving = false;
    if (this.active && kept && !this.room) { this._leaving = !!this.send({ type: 'fps_room_leave' }); return; } // đã rời trận lúc mất mạng
    if (this.active && this.room && !kept) {
      // Quá thời gian giữ chỗ (hoặc server khởi động lại): đã bị xoá khỏi phòng
      this._roomToast('Mất kết nối tới server — bạn đã rời phòng.');
      if (this.mode === 'online') this._endRoomMatch();
      this.room = null;
      this._openRooms();
    }
  }

  _buildSites() {
    const ringMat = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.22, depthWrite: false });
    const sites = { A: [-10, -12, 3.5], B: [10, -12, 3.5] };
    for (const [name, [x, z, r]] of Object.entries(sites)) {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 48), ringMat(0xef4444));
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(x, 0.013, z);
      const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.08, r, 64), new THREE.MeshBasicMaterial({ color: 0xf87171 }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.015, z);
      const label = textSprite(name, '#fca5a5');
      label.scale.set(3.2, 1.2, 1);
      label.position.set(x, 3.2, z);
      this.scene.add(disc, ring, label);
    }
    // Khu xuất phát hai phe
    for (const [z, c] of [[23, 0xf97316], [-23, 0x38bdf8]]) {
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(12, 4), ringMat(c));
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(0, 0.012, z);
      this.scene.add(pad);
    }
    this._buildBombMesh();
  }

  _buildBombMesh() {
    // Quả bom (ẩn tới khi bị rơi hoặc được đặt)
    const bomb = new THREE.Group();
    bomb.add(box(0.34, 0.16, 0.24, new THREE.MeshStandardMaterial({ color: 0x27272a, roughness: 0.6, metalness: 0.4 }), 0, 0.08, 0));
    this.bombLed = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff2222 }));
    this.bombLed.position.set(0, 0.18, 0);
    bomb.add(this.bombLed);
    this.bombLight = new THREE.PointLight(0xff2222, 0, 4, 2);
    this.bombLight.position.set(0, 0.4, 0);
    this.bombLight.visible = gfx.fx > 0;
    bomb.add(this.bombLight);
    bomb.visible = false;
    this.scene.add(bomb);
    this.bombMesh = bomb;
  }

  onServerMessage(msg) {
    if (!this.active) return;
    if (msg.type === 'fps_joined') { this.myId = msg.id; if (this.net) this.net.myId = msg.id; return; }
    if (msg.type === 'fps_room') { this._onRoom(msg.room); return; }
    if (msg.type === 'fps_room_list') { this._renderRoomList(msg.rooms || []); return; }
    if (msg.type === 'fps_error' && (!this.net || this.mode !== 'online')) { this._roomToast(msg.message || 'Lỗi'); return; }
    if (this.mode !== 'online' || !this.net) return;
    if (msg.type === 'fps_joined') this.net.myId = msg.id;
    else if (msg.type === 'fps_error') this._toast(msg.message || 'Lỗi');
    else if (msg.type === 'fps_state') this._applyState(msg);
    else if (msg.type === 'fps_events') for (const e of msg.events || []) this._onEvent(e);
  }

  _applyState(st) {
    const net = this.net;
    const now = performance.now() / 1000;
    net.state = st;
    net.stateAt = now;
    net.buf.push({ t: now, players: st.players });
    if (net.buf.length > 40) net.buf.shift();
    const me = st.you;
    if (!me) return;
    net.myId = me.id;
    net.me = me;
    const p = this.p;
    // Đạn theo server: hiệp mới và súng mới thì đầy, tải lại trang giữa hiệp thì còn bao nhiêu dùng bấy nhiêu
    const gun = (s) => (me[s] ? { id: me[s], ammo: me.ammo?.[s]?.[0] ?? WEAPONS[me[s]].mag, reserve: me.ammo?.[s]?.[1] ?? WEAPONS[me[s]].reserve } : null);
    // Hồi sinh / hiệp mới: dịch chuyển về điểm xuất phát, nạp đầy đạn
    if (me.spawnSeq !== net.spawnSeq) {
      net.spawnSeq = me.spawnSeq;
      p.pos.set(me.x, 0, me.z);
      p.vel.set(0, 0, 0);
      p.yaw = me.yaw; p.pitch = 0;
      p.deadUntil = 0;
      this._stopSpectate();
      this.inv.primary = gun('primary');
      this.inv.secondary = gun('secondary');
      this.slot = null;
      this._equip(this.inv.primary ? 'primary' : 'secondary', true);
    }
    // Vừa vào trận hoặc kết nối lại: đứng đúng chỗ server đang giữ
    if (net.resync) {
      net.resync = false;
      net.buf = [{ t: now, players: st.players }];
      p.pos.set(me.x, me.y, me.z);
      p.vel.set(0, 0, 0);
    }
    // Vị trí mình gửi lên lệch quá xa (thường do mạng đứng lâu): server kéo về chỗ đúng gần nhất
    if (me.fix !== net.fix) {
      if (net.fix !== undefined) {
        p.pos.set(me.x, me.y, me.z);
        p.vel.set(0, 0, 0);
        this._toast('Mạng chập chờn, bạn được đưa về vị trí trước đó');
      }
      net.fix = me.fix;
    }
    // Mua súng: đồng bộ súng chính / phụ
    for (const s of ['primary', 'secondary']) {
      const id = me[s];
      if ((this.inv[s]?.id || null) !== (id || null)) {
        this.inv[s] = gun(s);
        if (id) { this.slot = null; this._equip(s, true); }
        else if (this.slot === s) { this.slot = null; this._equip('secondary', true); }
      }
    }
    for (const k of Object.keys(UTILS)) this.inv[k] = me.utils?.[k] ?? 0;
    if (UTILS[this.slot] && this.inv[this.slot] <= 0) { const s = this.inv.primary ? 'primary' : 'secondary'; this.slot = null; this._equip(s, true); }
    // Server đã huỷ đặt / gỡ bom (do còn di chuyển...) thì thanh tiến độ cũng phải dừng
    const mine = st.players.find((x) => x.id === me.id);
    if (net.acting && now - net.actStart > 0.7 && mine?.act !== net.acting && this._possibleAction() === net.acting) {
      this._toast(net.acting === 'plant' ? 'Đặt bom bị gián đoạn, giữ F lại' : 'Gỡ bom bị gián đoạn, giữ F lại');
      net.acting = null;
    }
    const wasAlive = !p.deadUntil;
    if (!me.alive && wasAlive) this._die(now);
    p.hp = me.hp;
    p.armor = me.armor ?? 0;
    p.armorMax = me.armorMax ?? 0;
    // Người chơi khác
    const seen = new Set();
    for (const info of st.players) {
      if (info.id === me.id) continue;
      seen.add(info.id);
      let a = net.avatars.get(info.id);
      if (!a) { a = new Avatar(this.scene, info, this.softTex); net.avatars.set(info.id, a); }
      a.setInfo(info, me.squad);
      if (info.hero && this.heroCfg) a.setHero(info.hero, this.heroCfg[info.hero], info.side);
    }
    for (const [id, a] of net.avatars) if (!seen.has(id)) { a.dispose(); net.avatars.delete(id); }
    this._renderHud(true);
    if (this.buyOpen) this._renderBuy();
  }

  _interpPlayer(id, rt) {
    const buf = this.net.buf;
    let a = null, b = null;
    for (let i = buf.length - 1; i >= 0; i--) {
      if (buf[i].t <= rt) { a = buf[i]; b = buf[i + 1] || null; break; }
    }
    const find = (snap) => snap?.players.find((x) => x.id === id);
    const pa = find(a) || find(buf[buf.length - 1]);
    const pb = find(b);
    if (!pa) return null;
    if (!pb || !b) return pa;
    const k = Math.max(0, Math.min(1, (rt - a.t) / (b.t - a.t || 1)));
    let dy = pb.yaw - pa.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    return { ...pb, x: pa.x + (pb.x - pa.x) * k, y: pa.y + (pb.y - pa.y) * k, z: pa.z + (pb.z - pa.z) * k, yaw: pa.yaw + dy * k, pitch: pa.pitch + (pb.pitch - pa.pitch) * k, crouch: pa.crouch + (pb.crouch - pa.crouch) * k };
  }

  _frozen() {
    return !!this.net?.acting;
  }

  _actionKey(down) {
    const net = this.net;
    if (!net?.state) return;
    if (!down) {
      if (net.acting) this.send({ type: 'fps_action', act: net.acting, on: false });
      net.acting = null;
      return;
    }
    const act = this._possibleAction();
    if (!act || !this.p.onGround) return;
    net.acting = act;
    net.actStart = performance.now() / 1000;
    // Bom đã gỡ được một nửa thì gỡ tiếp từ đó
    net.actBase = act === 'defuse' && net.state.bomb?.half ? net.state.defuseTime / 2 : 0;
    this.send({ type: 'fps_action', act, on: true });
  }

  _possibleAction() {
    const st = this.net?.state;
    const me = this.net?.me;
    if (!st || !me || !me.alive) return null;
    const mine = st.players.find((x) => x.id === me.id);
    const p = this.p.pos;
    if (st.phase === 'live' && me.side === 'atk' && mine?.bomb) {
      for (const [x, z, r] of Object.values(st.sites)) if (Math.hypot(p.x - x, p.z - z) <= r) return 'plant';
    }
    if (st.phase === 'planted' && me.side === 'def' && st.bomb && Math.hypot(p.x - st.bomb.x, p.z - st.bomb.z) <= 1.8
      && Math.abs(p.y - (st.bomb.y || 0)) <= 2) return 'defuse';
    return null;
  }

  _onEvent(e) {
    const now = performance.now() / 1000;
    const myId = this.net?.myId;
    switch (e.type) {
      case 'shot': {
        if (e.pid === myId) break;
        const a = this.net.avatars.get(e.pid);
        const w = WEAPONS[e.weapon];
        if (w && this.spec?.id === e.pid) { this.viewAnim.fire(w); this.muzzleUntil = now + 0.045; }
        if (a && w) {
          a.anim?.shot(w.silenced, w.melee);
          const from = a.anim && !w.melee ? a.anim.muzzleWorld(new THREE.Vector3()) : a.group.position.clone().add(new THREE.Vector3(0, 1.3, 0));
          for (const end of e.ends || []) this._tracerFrom(from, new THREE.Vector3(end[0], end[1], end[2]), a.anim?.skin ? a.anim.fx : undefined);
          const d = from.distanceTo(this.camera.position);
          this.audio.shot({ ...w.sound, v: w.sound.v * Math.max(0.12, 1 - d / 45) });
        }
        break;
      }
      case 'hit':
        if (e.target === myId) { this.hurtUntil = now + 0.4; this.p.hp = e.hp; this.p.armor = e.armor ?? 0; this._renderHud(); }
        break;
      case 'kill': {
        const wName = e.weapon === 'frag' ? 'Lựu đạn' : WEAPONS[e.weapon]?.name || e.weapon;
        const mine = e.killer === myId;
        const fallen = this.net.avatars.get(e.victim);
        if (fallen?.anim) fallen.anim.die(fallen.group.position, mine ? this.p.pos : this.net.avatars.get(e.killer)?.group.position);
        this._feed(`<span class="${mine ? 'me' : ''}">${escHtml(e.killerName)}</span> [${escHtml(wName)}${e.head ? ' • <b>HEADSHOT</b>' : ''}] <span class="${e.victim === myId ? 'me' : ''}">${escHtml(e.victimName)}</span>`);
        if (mine && e.victim !== myId) { this.stats.kills++; this.audio.kill(); this._hitmarker(true, e.head); }
        if (e.victim === myId) { this._die(now); this.killedBy = e.killerName; }
        break;
      }
      case 'throw':
        this._addThrowable(e.kind, new THREE.Vector3(...e.pos), new THREE.Vector3(...e.vel), now, e.id, e.owner);
        break;
      case 'detonate': {
        const i = this.throwables.findIndex((t) => t.netId === e.id);
        if (i >= 0) { this.scene.remove(this.throwables[i].mesh); this.throwables.splice(i, 1); }
        const pos = new THREE.Vector3(...e.pos);
        if (e.kind === 'frag') this._explode(pos, now);
        else if (e.kind === 'flash') this._flashPop(pos, now);
        else this._spawnSmoke(pos, now);
        break;
      }
      case 'round_start':
        for (const t of this.throwables) this.scene.remove(t.mesh);
        this.throwables = [];
        for (const s of this.smokes) this.scene.remove(s.group);
        this.smokes = [];
        for (const d of this.decals) this.scene.remove(d);
        this.decals = [];
        this.blindUntil = 0;
        this.killedBy = null;
        this._banner(`HIỆP ${e.round}`, 'Mua đồ (B) — 15 giây');
        break;
      case 'live':
        this._banner('BẮT ĐẦU!', '');
        if (this.buyOpen) { this._closeBuy(); this._lock(); } // hết giờ mua: đóng bảng mua để không bị bắn khi đang mở
        break;
      case 'planted': this._banner('BOM ĐÃ ĐƯỢC ĐẶT', `Điểm ${e.site} • 40 giây`); this.audio.flashPop(0); break;
      case 'defuse_half':
        // Chỉ bên gỡ bom được báo
        if (this.net?.me?.side === 'def') { this._toast(e.by === myId ? 'Đã gỡ được một nửa — thả ra vẫn giữ tiến độ' : 'Đồng đội đã gỡ được một nửa quả bom'); this.audio.click(); }
        break;
      case 'defused': this._banner('BOM ĐÃ ĐƯỢC GỠ', escHtml(e.text)); break;
      case 'exploded': this._explode(new THREE.Vector3(...e.pos), now, 3); break;
      case 'round_end': {
        const win = e.squad === this.net?.me?.squad;
        this._banner(win ? 'THẮNG HIỆP' : 'THUA HIỆP', escHtml(e.text), win ? 'win' : 'lose');
        break;
      }
      case 'game_over': this._banner('KẾT THÚC TRẬN', escHtml(e.text), e.squad === this.net?.me?.squad ? 'win' : 'lose'); break;
      case 'feed': this._feed(escHtml(e.text)); break;
      default: break;
    }
  }

  _banner(title, sub, cls = '') {
    const b = this.el.banner;
    b.className = `fps-banner ${cls}`;
    b.innerHTML = `<strong>${escHtml(title)}</strong>${sub ? `<small>${sub}</small>` : ''}`;
    void b.offsetWidth;
    b.classList.add('show');
  }

  _tracerFrom(start, end, color = 0xffe2a8) {
    const now = performance.now() / 1000;
    const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.6 }));
    this.scene.add(line);
    this.effects.push({ until: now + 0.08, born: now, update: (t) => { line.material.opacity = 0.6 * (1 - t / 0.08); }, dispose: () => { this.scene.remove(line); geo.dispose(); } });
  }

  _netFrame(dt, now) {
    const net = this.net;
    if (!net) return;
    // Gửi vị trí 20 lần/giây
    if (!net.resync && now - net.lastSend >= 0.05) {
      net.lastSend = now;
      const p = this.p;
      const c = this._cur();
      this.send({ type: 'fps_input', x: +p.pos.x.toFixed(3), y: +p.pos.y.toFixed(3), z: +p.pos.z.toFixed(3),
        yaw: +p.yaw.toFixed(4), pitch: +p.pitch.toFixed(4), crouch: +p.crouch.toFixed(2), weapon: c.w ? c.state.id : this.slot, skin: c.w ? this._skinFor(c.state.id) : null, rl: this.reloadEnd ? 1 : 0, sc: this.scoped ? 1 : 0, ln: this.landings || 0, seq: net.spawnSeq, fix: net.fix });
    }
    // Người chơi khác: nội suy lùi 100ms
    const rt = now - 0.1;
    for (const [id, a] of net.avatars) {
      const s = this._interpPlayer(id, rt);
      if (!s) continue;
      a.place(s.x, s.y, s.z, s.yaw, s.crouch || 0, now, dt, s);
      this._trackMove(a, s, dt);
    }
    this._updateSpectate(now, rt);
    this._updateSpawnRing(now);
    // Bom
    const st = net.state;
    const bomb = st?.bomb;
    const showBomb = bomb && (bomb.state === 'dropped' || bomb.state === 'planted' || bomb.state === 'defused');
    this.bombMesh.visible = !!showBomb;
    if (showBomb) {
      this.bombMesh.position.set(bomb.x, bomb.y || 0, bomb.z);
      const left = bomb.state === 'planted' ? Math.max(0, bomb.left - (now - net.stateAt)) : 99;
      const period = left < 5 ? 0.15 : left < 10 ? 0.3 : 0.8;
      const on = bomb.state === 'planted' && (now % period) < period * 0.4;
      this.bombLed.material.color.setHex(bomb.state === 'defused' ? 0x22c55e : on ? 0xff3333 : 0x550000);
      this.bombLight.intensity = on ? 2.5 : 0;
      if (on && bomb.state === 'planted' && (this._lastBeep || 0) < now - period * 0.9) {
        this._lastBeep = now;
        const d = this.camera.position.distanceTo(this.bombMesh.position);
        if (this.audio.ensure()) this.audio._tone(this.audio.ctx.currentTime, 1800, 1800, 0.06, 0.12 * Math.max(0.15, 1 - d / 40), 'square');
      }
    }
    // Đang đặt / gỡ bom: huỷ nếu không còn hợp lệ
    if (net.acting && this._possibleAction() !== net.acting) this._actionKey(false);
  }

  // Đo vận tốc người khác từ vị trí đã nội suy; chạy thì phát tiếng bước chân, tiếp đất thì phát tiếng nặng hơn
  _trackMove(a, s, dt) {
    const m = a.move ||= { pos: new THREE.Vector3(s.x, s.y, s.z), vel: new THREE.Vector3(), stepAcc: 0, ln: s.ln };
    if (dt <= 0) return;
    const dx = s.x - m.pos.x, dy = s.y - m.pos.y, dz = s.z - m.pos.z;
    m.pos.set(s.x, s.y, s.z);
    const landed = s.ln !== m.ln;
    m.ln = s.ln;
    if (!s.alive || Math.hypot(dx, dz) > 1.5 || Math.abs(dy) > 1.5) { m.vel.set(0, 0, 0); m.stepAcc = 0; return; } // chết hoặc vừa về điểm xuất phát
    const k = 1 - Math.exp(-12 * dt), kv = 1 - Math.exp(-30 * dt);
    m.vel.x += (dx / dt - m.vel.x) * k;
    m.vel.z += (dz / dt - m.vel.z) * k;
    m.vel.y += (dy / dt - m.vel.y) * kv;
    const hs = Math.hypot(m.vel.x, m.vel.z);
    m.onGround = Math.abs(m.vel.y) < 3.4; // dốc và cầu thang không vượt mức này
    if (landed) { m.stepAcc = 0; this._playStep(a, true); }
    if (m.onGround && hs > STEP_SPEED) {
      m.stepAcc += hs * dt;
      if (m.stepAcc > 2.4) { m.stepAcc = 0; this._playStep(a, false); } // mỗi bước 2,4 m như bước của mình
    }
  }

  _playStep(a, land) {
    const foot = a.group.position.clone();
    foot.y += 0.2;
    const eye = this._eye();
    const dist = eye.distanceTo(foot);
    if (dist >= STEP_RANGE) return;
    const vol = Math.pow(1 - dist / STEP_RANGE, 1.6) * (a.friend ? STEP_FRIEND : 1);
    const v = this._viewer();
    const dir = foot.sub(eye).applyEuler(new THREE.Euler(0, -v.yaw, 0));
    if (dir.lengthSq() > 1) dir.normalize();
    this.audio.footstep(dir, vol, this._soundBlocked(eye, a.group.position), land);
  }

  // Có tường hoặc sàn chắn tiếng không: dò với khối va chạm (hộp) nên rất nhẹ
  _soundBlocked(from, to) {
    const o = [from.x, from.y, from.z], d = [to.x - from.x, to.y + 1.2 - from.y, to.z - from.z];
    const list = (this._onCampus() ? this.campus : this.range).colliders;
    return list.some((b) => {
      const lo = [b.minX, b.minY, b.minZ], hi = [b.maxX, b.maxY, b.maxZ];
      let t0 = 0, t1 = 1;
      for (let i = 0; i < 3; i++) {
        if (Math.abs(d[i]) < 1e-6) { if (o[i] < lo[i] || o[i] > hi[i]) return false; continue; }
        const a = (lo[i] - o[i]) / d[i], c = (hi[i] - o[i]) / d[i];
        t0 = Math.max(t0, Math.min(a, c));
        t1 = Math.min(t1, Math.max(a, c));
        if (t0 >= t1) return false;
      }
      return true;
    });
  }

  // -------------------------------------------------------------- xem đồng đội sau khi chết
  _isDead() { return this.mode === 'online' && !!this.p.deadUntil; }

  _die(now) {
    if (!this.p.deadUntil) this.diedAt = now;
    this.p.deadUntil = Infinity;
    this.scoped = false;
    this.reloadEnd = 0;
    this.mouseDown = this.wantShot = false;
  }

  _specTargets() {
    const { state, me } = this.net;
    return state.players.filter((x) => x.id !== me.id && x.squad === me.squad && x.alive);
  }

  // Chuyển sang đồng đội kế tiếp (1) hoặc trước đó (-1) còn sống
  _specNext(step) {
    if (!this.spec) return;
    const all = this.net.state.players.map((x) => x.id);
    const ok = new Set(this._specTargets().map((x) => x.id));
    const n = all.length, i = all.indexOf(this.spec.id);
    for (let k = 1; k <= n; k++) {
      const id = all[(((i + step * k) % n) + n) % n];
      if (ok.has(id)) { if (id !== this.spec.id) this._specOn(id); return; }
    }
  }

  _specOn(id) {
    this.spec = { id, weapon: null, scoped: false, reloading: false, lostAt: 0,
      p: { pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, crouch: 0, onGround: true, stepAcc: 0, hp: 100 } };
    this.blindUntil = 0;
    this.muzzleUntil = 0;
    this.root.classList.add('fps-spectating');
  }

  _stopSpectate() {
    if (!this.spec) return;
    this.spec = null;
    this.slot = null; // súng của đồng đội còn trên tay: lần cầm vũ khí tới phải dựng lại súng của mình
    this.blindUntil = 0;
    this.root.classList.remove('fps-spectating');
    this.el.spec.classList.add('hidden');
  }

  _updateSpectate(now, rt) {
    const { state: st, me, avatars } = this.net;
    if (!st || !me) return;
    const watching = this.p.deadUntil && !me.alive && st.phase !== 'warmup' && st.phase !== 'buy';
    if (watching && !this.spec && now - this.diedAt >= SPEC_DELAY) {
      const first = this._specTargets()[0];
      if (first) this._specOn(first.id);
    }
    const spec = this.spec;
    if (spec) {
      const info = st.players.find((x) => x.id === spec.id);
      const s = this._interpPlayer(spec.id, rt), a = avatars.get(spec.id);
      if (info?.alive && s?.alive && a) {
        const p = spec.p, m = a.move;
        p.pos.set(s.x, s.y, s.z);
        p.yaw = s.yaw; p.pitch = s.pitch; p.crouch = s.crouch || 0; p.hp = info.hp;
        p.vel.copy(m.vel); p.onGround = m.onGround !== false; p.stepAcc = m.stepAcc;
        spec.scoped = !!s.sc;
        if (s.weapon !== spec.weapon) {
          this._holdModel(s.weapon, s.skin || null, !spec.weapon, WEAPONS[s.weapon]?.equip ?? 0.45);
          spec.weapon = s.weapon;
          spec.reloading = false;
        }
        if (s.rl && !spec.reloading) this.viewAnim.reload(WEAPONS[s.weapon]?.reload || 2.3);
        spec.reloading = !!s.rl;
      } else if (!info || !info.alive) { // người đang xem vừa chết: dừng lại một nhịp rồi sang người khác
        spec.lostAt ||= now;
        spec.scoped = false;
        spec.p.vel.set(0, 0, 0);
        spec.p.hp = 0;
        if (now - spec.lostAt >= SPEC_DELAY) this._specNext(1);
      }
    }
    // Đang nhìn qua mắt ai thì ẩn thân người đó
    for (const [id, a] of avatars) a.group.visible = !(this.spec && this.spec.id === id && !this.spec.lostAt);
  }

  // Tiến độ đặt / gỡ bom đang thấy trên màn hình (của mình hoặc của đồng đội đang xem)
  _actProgress(now) {
    const net = this.net, st = net?.state;
    if (!st) return null;
    let act = net.acting, t = 0;
    if (this.spec) {
      const info = this.spec.lostAt ? null : st.players.find((x) => x.id === this.spec.id);
      act = info?.act;
      t = (info?.actT || 0) + now - net.stateAt;
    } else if (act) t = now - net.actStart + (net.actBase || 0);
    return act ? { act, k: Math.min(1, t / (act === 'plant' ? st.plantTime : st.defuseTime)) } : null;
  }

  _updateOnlineHud(now) {
    const net = this.net;
    const st = net?.state;
    if (!st) { this.el.deadmsg.textContent = 'Đang vào trận…'; return; }
    const me = net.me;
    const left = Math.max(0, st.left - (now - net.stateAt));
    const mm = Math.floor(left / 60), ss = Math.floor(left % 60);
    const phaseText = { warmup: 'KHỞI ĐỘNG — chờ đủ 2 phe', buy: 'MUA ĐỒ', live: 'ĐANG ĐẤU', planted: 'BOM ĐÃ ĐẶT', end: 'HẾT HIỆP', gameover: 'HẾT TRẬN' }[st.phase] || st.phase;
    const clock = this.el.round.querySelector('.fps-clock');
    clock.querySelector('b').textContent = st.phase === 'warmup' ? '—' : `${mm}:${String(ss).padStart(2, '0')}`;
    clock.querySelector('small').textContent = st.round ? `HIỆP ${st.round} • ${phaseText}` : phaseText;
    clock.classList.toggle('planted', st.phase === 'planted');
    if (this.buyOpen) this._renderShopTime();
    for (const sq of [1, 2]) {
      const el = this.el.round.querySelector(`[data-sq="${sq}"]`);
      const side = st.atkSquad === sq ? 'atk' : 'def';
      el.querySelector('b').textContent = st.score[String(sq)];
      el.querySelector('small').textContent = `ĐỘI ${sq} • ${SIDE_NAME[side]}${me?.squad === sq ? ' (BẠN)' : ''}`;
      el.className = `fps-sq ${side}${me?.squad === sq ? ' mine' : ''}`;
    }
    const aliveCount = (side) => st.players.filter((x) => x.side === side && x.alive).length;
    const total = (side) => st.players.filter((x) => x.side === side).length;
    this.el.alive.innerHTML = `<span class="atk">CÔNG ${aliveCount('atk')}/${total('atk')}</span><span class="def">THỦ ${aliveCount('def')}/${total('def')}</span>`;
    this.el.credits.textContent = `$ ${me?.credits ?? 0}`;
    // Chết / chờ
    let dead = '';
    if (me && !me.alive) {
      dead = st.phase === 'warmup' ? `Bạn đã bị hạ — hồi sinh sau ${Math.max(0, me.respawnIn).toFixed(0)}s`
        : `Bạn đã bị hạ${this.killedBy ? ` bởi ${this.killedBy}` : ''} — chờ hiệp sau`;
    } else if (st.phase === 'buy') dead = 'Đang mua đồ — bấm B để mua súng, đi lại được trong vòng xuất phát';
    this.el.deadmsg.textContent = this.spec ? '' : dead;
    const seen = this.spec && st.players.find((x) => x.id === this.spec.id);
    this.el.spec.classList.toggle('hidden', !seen);
    if (seen) {
      const more = this._specTargets().some((x) => x.id !== seen.id);
      const html = `<small>${seen.alive ? 'ĐANG XEM ĐỒNG ĐỘI' : 'ĐỒNG ĐỘI ĐÃ BỊ HẠ'}</small><strong>${escHtml(seen.name)}</strong>`
        + `<span>${this.killedBy ? `Bạn bị hạ bởi ${escHtml(this.killedBy)} • ` : ''}${more ? 'Chuột trái / phải: đổi người' : 'Chờ hiệp sau'}</span>`;
      if (html !== this._specHtml || !this.el.spec.innerHTML) this.el.spec.innerHTML = this._specHtml = html;
    }
    // Gợi ý đặt / gỡ bom
    let hint = '';
    const mine = st.players.find((x) => x.id === me?.id);
    const act = this._possibleAction();
    if (act === 'plant' && !net.acting) hint = 'Giữ <b>F</b> để đặt bom';
    else if (act === 'defuse' && !net.acting) hint = st.bomb?.half ? 'Giữ <b>F</b> để gỡ tiếp — đã xong một nửa' : 'Giữ <b>F</b> để gỡ bom';
    else if (mine?.bomb && st.phase === 'live' && !net.acting) hint = 'Bạn đang cầm bom — mang tới điểm <b>A</b> hoặc <b>B</b>';
    this.el.hint.innerHTML = hint;
    // Thanh tiến độ đặt / gỡ bom
    const doing = this._actProgress(now);
    if (doing) {
      this.el.actbar.classList.add('show');
      this.el.actbar.classList.toggle('defuse', doing.act === 'defuse'); // có vạch mốc một nửa
      this.el.actbar.querySelector('span').textContent = doing.act === 'plant' ? 'ĐANG ĐẶT BOM' : 'ĐANG GỠ BOM';
      this.el.actbar.querySelector('i').style.width = `${(doing.k * 100).toFixed(1)}%`;
    } else this.el.actbar.classList.remove('show');
  }

  _renderBoard() {
    const st = this.net?.state;
    if (!st) { this.el.board.innerHTML = '<p>Bãi tập: chưa có bảng điểm.</p>'; return; }
    // 💣 chỉ hiện cho cùng đội: bên thủ không được biết ai cầm bom
    const rows = (sq) => st.players.filter((x) => x.squad === sq).sort((a, b) => b.kills - a.kills || b.dmg - a.dmg)
      .map((x) => `<tr class="${x.alive ? '' : 'dead'} ${x.id === this.net.me?.id ? 'me' : ''}"><td>${escHtml(x.name)}${x.bomb && sq === this.net.me?.squad ? ' 💣' : ''}</td><td>${x.kills}</td><td>${x.deaths}</td><td>${x.assists}</td><td>${x.dmg}</td></tr>`).join('');
    const block = (sq) => `<div><h4>ĐỘI ${sq} • ${SIDE_NAME[st.atkSquad === sq ? 'atk' : 'def']} — ${st.score[String(sq)]}</h4><table><tr><th>Tên</th><th>Hạ</th><th>Chết</th><th>Hỗ trợ</th><th>Sát thương</th></tr>${rows(sq)}</table></div>`;
    this.el.board.innerHTML = block(1) + block(2);
  }

  // ================================================================ PHÒNG ĐẤU 2 ĐỘI
  _onCampus() {
    return !!this.campus && (this.mode === 'campus' || (this.mode === 'online' && this.matchMap === 'campus'));
  }

  // Lựu đạn va vào nhà / sàn tầng / vật cản của map (hộp AABB)
  _throwableHitsMap(t, h, map) {
    const R = 0.07;
    let hit = false;
    for (const r of map.ramps) {
      if (t.pos.x < r.minX || t.pos.x > r.maxX || t.pos.z < r.minZ || t.pos.z > r.maxZ) continue;
      const k = ((r.axis === 'x' ? t.pos.x : t.pos.z) - r.fromCoord) / (r.toCoord - r.fromCoord);
      const y = r.y0 + k * (r.y1 - r.y0) + R;
      if (t.pos.y < y && t.pos.y > y - 0.6) {
        t.pos.y = y;
        if (this._throwableFloor(t, h)) hit = true;
      }
    }
    for (const c of map.colliders) {
      if (t.pos.x < c.minX - R || t.pos.x > c.maxX + R || t.pos.y < c.minY - R || t.pos.y > c.maxY + R
        || t.pos.z < c.minZ - R || t.pos.z > c.maxZ + R) continue;
      const pen = [
        [t.pos.x - (c.minX - R), 'x', -1], [(c.maxX + R) - t.pos.x, 'x', 1],
        [t.pos.y - (c.minY - R), 'y', -1], [(c.maxY + R) - t.pos.y, 'y', 1],
        [t.pos.z - (c.minZ - R), 'z', -1], [(c.maxZ + R) - t.pos.z, 'z', 1],
      ].sort((a, b) => a[0] - b[0])[0];
      const [d, axis, dir] = pen;
      t.pos[axis] += dir * d;
      if (axis === 'y' && dir > 0) {
        // Rơi xuống mặt sàn / mái
        if (this._throwableFloor(t, h)) hit = true;
      } else {
        if (Math.abs(t.vel[axis]) > 1.2) hit = true;
        t.vel[axis] = -t.vel[axis] * 0.45;
      }
    }
    return hit;
  }

  _ensureCampus() {
    for (const d of this.dummies) this.scene.remove(d.group);
    this.dummies = [];
    this._showCampus();
  }

  // Dựng (một lần) và bật map trường cùng trời, sương, nắng của nó
  _showCampus() {
    if (!this.campus) this.campus = buildUongBiCampus(this.scene, { renderer: this.renderer });
    this.range.group.visible = false;
    this.campus.group.visible = true;
    this.campus.setParkedCars(this.mode === 'online'); // xe che chỉ có trong trận, ở mọi mức đồ họa
    this._blockersFor = null; // khối che chớp sáng đổi theo xe
    this._applyGraphics();
    this.solids = this.campus.solids;
    this.campus.applyEnvironment(this.scene);
  }

  _showRange() {
    this.range.group.visible = true;
    this.solids = this.range.solids;
    this.range.applyEnvironment(this.scene);
    if (this.raycaster) this._applyGraphics();
  }

  _roomToast(text) {
    this._toast(text);
    const n = this.root.querySelector('.fps-rooms-msg');
    if (n) { n.textContent = text; n.classList.add('show'); clearTimeout(this._roomMsgT); this._roomMsgT = setTimeout(() => n.classList.remove('show'), 3500); }
  }

  _openRooms() {
    loadHeroConfig().then((c) => { this.heroCfg = c; if (this.room) this._renderRoom(); });
    this.el.overlay.classList.add('hidden');
    this.root.querySelector('.fps-rooms').classList.remove('hidden');
    if (document.pointerLockElement) document.exitPointerLock();
    this.roomsOpen = true;
    if (!this._roomsBound) {
      this._roomsBound = true;
      this.root.querySelector('.fps-rooms').addEventListener('click', (e) => this._onRoomsClick(e));
      this.root.querySelector('.fps-rooms').addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target.matches('.fps-code-input')) this._onRoomsClick({ target: this.root.querySelector('[data-r="join"]') });
      });
    }
    if (this.room) this._renderRoom();
    else this._renderBrowse();
  }

  _closeRooms() {
    this.roomsOpen = false;
    const roomsWrap = this.root.querySelector('.fps-rooms');
    roomsWrap?.classList.remove('in-select');
    roomsWrap?.classList.add('hidden');
    this.root.querySelector('.fps-rooms-panel')?.classList.remove('in-select');
    clearInterval(this._roomListTimer);
    this._disposePreview();
  }

  _renderBrowse() {
    this.root.querySelector('.fps-rooms')?.classList.remove('in-select');
    const panel = this.root.querySelector('.fps-rooms-panel');
    panel?.classList.remove('in-select');
    panel.innerHTML = `
      <div class="fps-ui-head">
        <div>
          <div class="fps-panel-tag">VALORANT • PLAY</div>
          <h2>Phòng đấu 2 đội</h2>
          <p class="fps-panel-sub">Map <b>THPT Uông Bí</b> • Công / Thủ đặt &amp; gỡ bom • Đội nào thắng <b>8 hiệp</b> trước sẽ thắng trận.</p>
        </div>
        <button type="button" class="btn secondary fps-back-btn" data-r="back">← Quay lại</button>
      </div>
      <div class="fps-room-hub">
        <div class="fps-room-card create">
          <div class="fps-rc-label">CHỦ PHÒNG</div>
          <h3>Tạo phòng mới</h3>
          <p>Mở sảnh chờ 5v5 riêng và chia sẻ mã phòng cho bạn bè.</p>
          <button type="button" class="btn primary fps-val-btn" data-r="create">＋ TẠO PHÒNG</button>
        </div>
        <div class="fps-room-card join">
          <div class="fps-rc-label">THAM GIA</div>
          <h3>Vào bằng mã phòng</h3>
          <p>Nhập mã phòng 5 ký tự để vào sảnh chờ ngay lập tức.</p>
          <div class="fps-join-inline">
            <input class="fps-code-input" maxlength="5" placeholder="A1B2C" autocomplete="off" spellcheck="false">
            <button type="button" class="btn primary fps-val-btn-alt" data-r="join">VÀO PHÒNG</button>
          </div>
        </div>
      </div>
      <div class="fps-rooms-msg"></div>
      <div class="fps-room-list-wrap">
        <div class="fps-room-list-head">
          <h4>Phòng đang mở</h4>
          <span class="fps-live-dot">● Tự động cập nhật</span>
        </div>
        <div class="fps-room-cols"><span>MÃ</span><span>CHỦ PHÒNG</span><span>SĨ SỐ</span><span>TRẠNG THÁI</span><span></span></div>
        <div class="fps-room-list"><p class="fps-panel-sub">Đang tải…</p></div>
      </div>`;
    this.send({ type: 'fps_room_list' });
    clearInterval(this._roomListTimer);
    this._roomListTimer = setInterval(() => { if (this.roomsOpen && !this.room) this.send({ type: 'fps_room_list' }); }, 3000);
  }

  _renderRoomList(rooms) {
    const box = this.root.querySelector('.fps-room-list');
    if (!box || this.room) return;
    if (!rooms.length) {
      box.innerHTML = '<div class="fps-room-empty">Chưa có phòng nào đang mở. Nhấn <b>TẠO PHÒNG</b> để bắt đầu trận đấu!</div>';
      return;
    }
    const st = { lobby: 'Đang chờ', select: 'Chọn tướng', playing: 'Đang đấu' };
    box.innerHTML = rooms.map((r) => `<div class="fps-room-row">
        <b>${escHtml(r.code)}</b>
        <span class="fps-host">${escHtml(r.host)}</span>
        <span class="fps-cap">${r.players}/10</span>
        <span class="st ${r.state}">${st[r.state] || r.state}${r.score ? ` · ${r.score['1']}-${r.score['2']}` : ''}</span>
        ${r.state === 'lobby' ? `<button type="button" class="btn primary fps-row-join" data-r="join" data-code="${escHtml(r.code)}">VÀO</button>` : '<span></span>'}
      </div>`).join('');
  }

  _onRoomsClick(e) {
    const btn = e.target.closest?.('[data-r]');
    if (!btn) return;
    const r = btn.dataset.r;
    if (r === 'create') this.send({ type: 'fps_room_create' }) || this._roomToast('Chưa kết nối được server.');
    else if (r === 'join') {
      const code = btn.dataset.code || this.root.querySelector('.fps-code-input')?.value || '';
      if (!code.trim()) { this._roomToast('Hãy nhập mã phòng.'); return; }
      this.send({ type: 'fps_room_join', code: code.trim().toUpperCase() });
    } else if (r === 'back') { this._closeRooms(); this._showOverlay('start'); }
    else if (r === 'leave') { this.send({ type: 'fps_room_leave' }); this.room = null; this._renderBrowse(); }
    else if (r === 'team') this.send({ type: 'fps_room_team', squad: Number(btn.dataset.squad) });
    else if (r === 'start') this.send({ type: 'fps_room_start' });
    else if (r === 'copy') { navigator.clipboard?.writeText(this.room?.code || '').then(() => this._roomToast('Đã chép mã phòng.')).catch(() => {}); }
    else if (r === 'pick') { this.send({ type: 'fps_room_pick', hero: btn.dataset.hero }); this._previewHero(btn.dataset.hero); }
    else if (r === 'lock') this.send({ type: 'fps_room_lock' });
  }

  _onRoom(room) {
    if (this._leaving) { if (!room) this._leaving = false; return; }
    const prev = this.room;
    this.room = room;
    if (!room) {
      if (this.mode === 'online') this._endRoomMatch();
      if (this.roomsOpen) this._renderBrowse();
      return;
    }
    if (!this.myId) this.myId = this.net?.myId;
    if (room.state === 'playing') {
      if (this.mode !== 'online') this._startRoomMatch(room);
      return;
    }
    if (this.mode === 'online') this._endRoomMatch();
    if (!this.roomsOpen) this._openRooms();
    else this._renderRoom(prev?.state !== room.state);
  }

  _meIn(room) {
    // Xác định mình trong phòng: server gửi id qua fps_joined; dự phòng theo tên
    return room.members.find((m) => m.id === this.myId) || null;
  }

  _renderRoom(full = true) {
    const room = this.room;
    if (!room) return;
    const roomsWrap = this.root.querySelector('.fps-rooms');
    const panel = this.root.querySelector('.fps-rooms-panel');
    const isSelect = room.state === 'select';
    roomsWrap?.classList.toggle('in-select', isSelect);
    panel?.classList.toggle('in-select', isSelect);
    const me = this._meIn(room);
    const isHost = room.host === this.myId;
    const heroName = (id) => this.heroCfg?.[id]?.name || id || '—';
    const heroRole = (id) => this.heroCfg?.[id]?.role || '';
    const heroColor = (id) => {
      const c = this.heroCfg?.[id]?.color;
      if (typeof c === 'string' && c.startsWith('#')) return c;
      const palette = ['#38bdf8', '#f59e0b', '#a855f7', '#22c55e', '#f43f5e', '#14b8a6', '#eab308', '#6366f1', '#ec4899', '#0ea5e9'];
      let h = 0;
      const s = String(id || '');
      for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
      return palette[h % palette.length];
    };
    if (room.state === 'lobby') {
      this._disposePreview();
      const col = (sq) => {
        const list = room.members.filter((m) => m.squad === sq);
        return `<div class="fps-team t${sq}"><h4>ĐỘI ${sq} <small>${sq === 1 ? 'Công trước' : 'Thủ trước'} • ${list.length}/5</small></h4>
          ${list.map((m) => `<div class="fps-mem ${m.id === this.myId ? 'me' : ''}">${m.id === room.host ? '👑 ' : ''}${escHtml(m.name)}${m.id === this.myId ? ' (bạn)' : ''}${m.online === false ? ' (mất kết nối)' : ''}</div>`).join('') || '<div class="fps-mem empty">Trống</div>'}
          ${me && me.squad !== sq ? `<button type="button" class="btn secondary" data-r="team" data-squad="${sq}">Sang đội ${sq}</button>` : ''}
        </div>`;
      };
      const res = room.lastResult;
      const can = room.members.some((m) => m.squad === 1) && room.members.some((m) => m.squad === 2);
      panel.innerHTML = `
        <div class="fps-panel-tag">PHÒNG ĐẤU • MAP THPT UÔNG BÍ</div>
        <div class="fps-room-head"><h2>Mã phòng: <span class="fps-code">${escHtml(room.code)}</span></h2>
          <button type="button" class="btn secondary" data-r="copy">Chép mã</button></div>
        <p class="fps-panel-sub">Gửi mã cho bạn bè để vào cùng phòng. Đội nào thắng <b>${room.winRounds} hiệp</b> trước sẽ thắng, đổi phe sau hiệp 7.</p>
        ${res ? `<div class="fps-result ${res.squad === me?.squad ? 'win' : 'lose'}"><b>${res.squad === me?.squad ? 'ĐỘI BẠN THẮNG' : 'ĐỘI BẠN THUA'}</b> — Đội ${res.squad} thắng ${res.score?.[res.squad] ?? ''} - ${res.score?.[3 - res.squad] ?? ''}${res.why ? ` (${escHtml(res.why)})` : ''}</div>` : ''}
        <div class="fps-teams">${col(1)}${col(2)}</div>
        <div class="fps-rooms-msg"></div>
        <div class="fps-actions">
          ${isHost ? `<button type="button" class="btn primary glow-btn" data-r="start" ${can ? '' : 'disabled'}>▶ Bắt đầu chọn nhân vật</button>` : '<span class="fps-panel-sub">Chờ chủ phòng bắt đầu…</span>'}
          <button type="button" class="btn secondary" data-r="leave">Rời phòng</button>
        </div>`;
      return;
    }
    if (room.state === 'select') {
      const mySq = me?.squad;
      const team = room.members.filter((m) => m.squad === mySq);
      const takenByMates = new Set(team.filter((m) => m.id !== this.myId && m.hero).map((m) => m.hero));
      const left = Math.max(0, Math.ceil(room.selectLeft || 0));
      if (!full && panel.querySelector('.fps-vs-select')) {
        const timerEl = panel.querySelector('.fps-timer');
        if (timerEl) timerEl.textContent = `${left}`;
        const matesEl = panel.querySelector('.fps-mates');
        if (matesEl) matesEl.innerHTML = this._matesHtml(team, heroName, heroColor);
        panel.querySelectorAll('[data-hero]').forEach((b) => {
          b.classList.toggle('taken', takenByMates.has(b.dataset.hero));
          b.classList.toggle('active', me?.hero === b.dataset.hero);
          b.disabled = !!me?.locked;
        });
        const lockBtn = panel.querySelector('[data-r="lock"]');
        if (lockBtn) {
          lockBtn.disabled = !me?.hero || me?.locked;
          lockBtn.classList.toggle('is-locked', !!me?.locked);
          lockBtn.textContent = me?.locked ? '✓ ĐÃ KHÓA' : 'KHÓA TƯỚNG';
        }
        const roleEl = panel.querySelector('.fps-vs-role');
        if (roleEl) roleEl.textContent = heroRole(me?.hero) || 'NHÂN VẬT';
        const nameEl = panel.querySelector('.fps-preview-name');
        if (nameEl) nameEl.textContent = me?.hero ? heroName(me.hero) : 'CHỌN TƯỚNG';
        return;
      }
      const heroes = room.heroes || [];
      const curName = me?.hero ? heroName(me.hero) : 'CHỌN TƯỚNG';
      const curRole = heroRole(me?.hero) || 'NHÂN VẬT';
      panel.innerHTML = `
        <div class="fps-vs-select">
          <div class="fps-vs-bg" aria-hidden="true"></div>
          <div class="fps-vs-top">
            <div class="fps-vs-top-left">ĐỘI ${mySq} • <b>${escHtml(room.code)}</b></div>
            <button type="button" class="fps-vs-leave" data-r="leave">Rời phòng</button>
          </div>
          <div class="fps-vs-stage">
            <div class="fps-vs-left">
              <div class="fps-hero-grid">${heroes.map((h) => {
                const nm = heroName(h);
                const col = heroColor(h);
                const taken = takenByMates.has(h);
                const active = me?.hero === h;
                const portrait = this.heroCfg?.[h] ? this.getHeroPortrait(this.heroCfg[h]) : '';
                return `<button type="button" class="fps-hero ${active ? 'active' : ''} ${taken ? 'taken' : ''}" data-r="pick" data-hero="${escHtml(h)}" ${me?.locked ? 'disabled' : ''} style="--hc:${col}" title="${escHtml(nm)}">
                  ${portrait
                    ? `<img class="fps-hero-portrait" src="${portrait}" alt="${escHtml(nm)}" />`
                    : `<span class="fps-hero-art">${escHtml(nm.charAt(0).toUpperCase())}</span>`}
                  <span class="fps-hero-nm">${escHtml(nm)}</span>
                  ${taken ? '<i class="fps-hero-lockdot" title="Đã có đồng đội chọn"></i>' : ''}
                </button>`;
              }).join('')}</div>
            </div>
            <div class="fps-vs-center">
              <div class="fps-vs-glow" aria-hidden="true"></div>
              <canvas class="fps-preview-canvas" width="520" height="560"></canvas>
            </div>
            <div class="fps-vs-right">
              <div class="fps-vs-role">${escHtml(curRole)}</div>
              <div class="fps-preview-name">${escHtml(curName)}</div>
              <div class="fps-vs-divider"></div>
              <p class="fps-vs-desc">Chọn ngoại hình nhân vật 3D trước trận. Trong chế độ Valorant chỉ dùng súng &amp; bom, không có kỹ năng Q/E/R.</p>
              <button type="button" class="fps-vs-lock ${me?.locked ? 'is-locked' : ''}" data-r="lock" ${!me?.hero || me?.locked ? 'disabled' : ''}>${me?.locked ? '✓ ĐÃ KHÓA' : 'KHÓA TƯỚNG'}</button>
              <div class="fps-rooms-msg"></div>
            </div>
          </div>
          <div class="fps-vs-bottom">
            <div class="fps-vs-diamond"><span class="fps-timer">${left}</span></div>
            <div class="fps-mates">${this._matesHtml(team, heroName, heroColor)}</div>
          </div>
        </div>`;
      if (me?.hero) this._previewHero(me.hero);
    }
  }

  _matesHtml(team, heroName, heroColor) {
    const colorOf = heroColor || (() => '#38bdf8');
    const slots = [];
    for (let i = 0; i < 5; i += 1) {
      const m = team[i];
      if (!m) {
        slots.push(`<div class="fps-mate empty-slot"><div class="fps-mate-art"></div><div class="fps-mate-meta"><span class="fps-mate-player">—</span><b>Chờ người chơi</b></div></div>`);
        continue;
      }
      const isMe = m.id === this.myId;
      const hName = m.hero ? heroName(m.hero) : 'Đang chọn…';
      const hc = m.hero ? colorOf(m.hero) : '#334155';
      const initial = m.hero ? hName.charAt(0).toUpperCase() : '?';
      const portrait = m.hero && this.heroCfg?.[m.hero] ? this.getHeroPortrait(this.heroCfg[m.hero]) : '';
      slots.push(`<div class="fps-mate ${m.locked ? 'locked' : ''} ${isMe ? 'me' : ''}" style="--hc:${hc}">
        <div class="fps-mate-art">${portrait ? `<img class="fps-mate-portrait" src="${portrait}" alt="${escHtml(hName)}" />` : `<span>${escHtml(initial)}</span>`}${m.locked ? '<i class="fps-mate-lock">✓</i>' : ''}</div>
        <div class="fps-mate-meta">
          <span class="fps-mate-player">${escHtml(m.name)}${isMe ? ' (bạn)' : ''}</span>
          <b>${escHtml(hName)}</b>
        </div>
      </div>`);
    }
    return slots.join('');
  }

  // Xem trước nhân vật 3D trong màn chọn
  _previewHero(heroId) {
    const canvas = this.root.querySelector('.fps-preview-canvas');
    const cfg = this.heroCfg?.[heroId];
    if (!canvas || !cfg) return;
    const nameEl = this.root.querySelector('.fps-preview-name');
    if (nameEl) nameEl.textContent = cfg.name || heroId;
    const roleEl = this.root.querySelector('.fps-vs-role');
    if (roleEl) roleEl.textContent = cfg.role || 'NHÂN VẬT';
    if (!this.preview || this.preview.canvas !== canvas) {
      this._disposePreview();
      const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      r.setSize(520, 560, false);
      r.outputColorSpace = THREE.SRGBColorSpace;
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xf0f9ff, 0x1e293b, 1.9));
      const sun = new THREE.DirectionalLight(0xfffbeb, 1.9);
      sun.position.set(2.5, 4.5, 3.5);
      scene.add(sun);
      const rim = new THREE.DirectionalLight(0x7dd3fc, 0.9);
      rim.position.set(-2.5, 2.5, -2);
      scene.add(rim);
      const cam = new THREE.PerspectiveCamera(32, 520 / 560, 0.1, 50);
      cam.position.set(0, 1.15, 3.7);
      cam.lookAt(0, 0.95, 0);
      this.preview = { canvas, r, scene, cam, model: null, id: null };
      const loop = (t) => {
        if (!this.preview || this.preview.r !== r) return;
        this.preview.raf = requestAnimationFrame(loop);
        const pv = this.preview;
        if (pv.model) {
          pv.model.rotation.y = Math.PI - 0.25 + Math.sin(t / 2200) * 0.45;
          pv.anim.place(0, 0, 0, { yaw: Math.PI, pitch: -0.12, alive: true }, t / 1000, Math.min(0.05, (t - (pv.t || t)) / 1000));
          pv.t = t;
        }
        r.render(scene, cam);
      };
      this.preview.raf = requestAnimationFrame(loop);
    }
    const pv = this.preview;
    if (pv.id === heroId) return;
    if (pv.model) pv.scene.remove(pv.model);
    const hero = buildHeroAvatar(heroId, cfg, 'def');
    pv.anim = new BodyAnimator(hero, buildViewModel, null); // đứng cầm súng như trong trận
    pv.anim.update = (fake, t) => updateHeroMesh(hero.userData.mesh, fake, t);
    pv.anim.weapon('thunder');
    pv.model = new THREE.Group().add(hero);
    pv.scene.add(pv.model);
    pv.id = heroId;
  }

  _disposePreview() {
    if (!this.preview) return;
    cancelAnimationFrame(this.preview.raf);
    this.preview.r.dispose();
    this.preview = null;
  }

  _startRoomMatch(room) {
    if (!this.heroCfg) loadHeroConfig().then((c) => { this.heroCfg = c; });
    this._closeRooms();
    this.mode = 'online';
    this.matchMap = room.map || 'campus';
    this._ensureCampus();
    this.net = { myId: this.myId, me: null, state: null, buf: [], avatars: new Map(), spawnSeq: -1, lastSend: 0, stateAt: 0, acting: null, resync: true };
    if (!this.bombMesh) this._buildBombMesh();
    this.el.round.classList.remove('hidden');
    this.el.credits.classList.remove('hidden');
    this.el.alive.classList.remove('hidden');
    this.el.stats.style.display = 'none';
    if (this.el.minimap) this.el.minimap.classList.remove('hidden');
    this.root.querySelector('.fps-title small').textContent = `• Đấu 2 đội • Phòng ${room.code}`;
    for (const t of this.throwables) this.scene.remove(t.mesh);
    this.throwables = [];
    this._banner('VÀO TRẬN', `Map THPT Uông Bí • Chạm ${room.winRounds} hiệp để thắng — bấm vào màn hình để điều khiển`);
    this._showOverlay(null);
    this._lock();
  }

  _endRoomMatch() {
    this._stopSpectate();
    if (this.net) for (const a of this.net.avatars.values()) a.dispose();
    this.net = null;
    if (this.bombMesh) this.bombMesh.visible = false;
    if (this.spawnRing) this.spawnRing.visible = false;
    for (const s of this.smokes) this.scene.remove(s.group);
    this.smokes = [];
    for (const t of this.throwables) this.scene.remove(t.mesh);
    this.throwables = [];
    this.el.round.classList.add('hidden');
    this.el.credits.classList.add('hidden');
    this.el.alive.classList.add('hidden');
    this.el.actbar.classList.remove('show');
    this.el.hint.innerHTML = '';
    this.el.deadmsg.textContent = '';
    this.blindUntil = 0;
    this.mode = 'rooms';
    if (document.pointerLockElement) document.exitPointerLock();
    this.p.deadUntil = 0;
    this.p.hp = 100;
    this.p.armor = this.p.armorMax = 0;
  }
}
