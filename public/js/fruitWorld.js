import * as THREE from 'three';
import { buildUongBiCampus, resolveCampusPhysics, drawCampusMinimap, CAMPUS_BOUNDS } from './mapUongBi.js';
import { gfx, onGfxChange, pixelRatio, applyMapGraphics, FramePacer } from './graphics.js';
import { FruitBody } from './fruitBody.js';
import { MobPack, Bars, Blobs, buildNpc, buildFruit } from './fruitMobs.js';
import { FruitFx } from './fruitFx.js';
import { FruitAudio } from './fruitAudio.js';
import { FruitHud } from './fruitHud.js';

// Chế độ Trái Lạ: góc nhìn thứ ba trên map THPT Uông Bí, một thế giới chung cho mọi người.
// Luật, sát thương, quái và tiến trình nằm ở server/fruit_world.py; số liệu chung ở shared/fruit_config.json.
// Client chỉ tự tính bước đi của mình rồi báo vị trí. `fix` tăng mỗi lần server dời mình đi (lướt, hồi sinh):
// phải gửi lại đúng số đó thì server mới nhận vị trí tiếp.

const R = 0.35, EYE = 1.55, DELAY = 0.11, SEND_GAP = 0.05;
const GROUND_ACC = 70, AIR_ACC = 22, STEP_H = 0.72;
const SENS_KEY = 'ub2am_fps_sens'; // dùng chung độ nhạy chuột với VALORANT
const KEYS = { KeyZ: 'Z', KeyX: 'X', KeyC: 'C', KeyV: 'V', Digit1: 'Z', Digit2: 'X', Digit3: 'C', Digit4: 'V' };
const lerp = THREE.MathUtils.lerp;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

let DATA = null;
const loadData = () => (DATA ||= Promise.all(['/shared/fruit_config.json', '/shared/game_config.json'].map((u) => fetch(u, { cache: 'no-cache' }).then((r) => r.json())))
  .then(([cfg, game]) => ({ cfg, heroes: game.heroes })).catch((e) => { DATA = null; throw e; }));

function nameTexture(text, sub, color) {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 512; c.height = 112;
  g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = 8; g.strokeStyle = 'rgba(4,6,12,.85)';
  g.font = '700 40px system-ui, sans-serif'; g.strokeText(text, 256, 44, 500); g.fillStyle = color; g.fillText(text, 256, 44, 500);
  if (sub) { g.font = '600 32px system-ui, sans-serif'; g.strokeText(sub, 256, 92, 500); g.fillStyle = '#d6dde8'; g.fillText(sub, 256, 92, 500); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function nameSprite(text, sub, color) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: nameTexture(text, sub, color), transparent: true, depthWrite: false }));
  s.scale.set(2.5, 0.547, 1); s.renderOrder = 6; return s;
}

export class FruitWorld {
  constructor({ root, send, onExit, getHeroPortrait, openSettings, chat }) {
    Object.assign(this, { root, send, onExit, getHeroPortrait, openSettings, chat });
    this.active = false; this.audio = new FruitAudio(); this.pacer = new FramePacer(() => this._resize());
    this.zoom = 5.4; this.keys = {};
    onGfxChange(() => this._graphics());
    const on = (t, e, f, o) => ({ t, e, f, o });
    this.binds = [
      on(window, 'keydown', (e) => this._key(e, true), true), on(window, 'keyup', (e) => this._key(e, false), true),
      on(document, 'mousemove', (e) => this._mouse(e)), on(document, 'mousedown', (e) => this._down(e)), on(window, 'mouseup', () => { this.mouse = false; }),
      on(window, 'wheel', (e) => { if (this.locked) { e.preventDefault(); this.zoom = Math.max(2.6, Math.min(9, this.zoom + Math.sign(e.deltaY) * 0.6)); } }, { passive: false }),
      on(document, 'pointerlockchange', () => this._lockChange()), on(window, 'resize', () => this._resize()),
      on(window, 'blur', () => { this.keys = {}; this.mouse = false; }), on(window, 'contextmenu', (e) => e.preventDefault()),
    ];
    window.__fruit = this; // tiện thử từ console
  }

  // ------------------------------------------------------------ mở, đóng
  async open() {
    if (this.active) return;
    this.active = true; const turn = this.turn = (this.turn || 0) + 1;
    this.hud = new FruitHud(this.root, this);
    for (const b of this.binds) b.t.addEventListener(b.e, b.f, b.o);
    this.hud.overlay('loading');
    try {
      const { cfg, heroes } = await loadData();
      if (this.turn !== turn || !this.active) return;
      this.cfg = cfg; this.heroes = heroes; this.hud.setConfig(cfg, heroes);
      await new Promise((r) => { requestAnimationFrame(() => setTimeout(r, 30)); }); // cho chữ "Đang dựng map" kịp hiện
      if (this.turn !== turn || !this.active) return;
      this._build();
    } catch (err) { console.error(err); if (this.turn === turn) this.hud.overlay('error', 'Không tải được chế độ này. Kiểm tra mạng rồi vào lại.'); return; }
    this.send({ type: 'fr_join' });
    this.hud.overlay('start');
    this.last = performance.now(); this.pacer.reset();
    const loop = (t) => {
      if (!this.active || this.turn !== turn) return;
      this.raf = requestAnimationFrame(loop);
      if (!this.pacer.ready(t)) return;
      const dt = Math.min(0.05, Math.max(0.001, (t - this.last) / 1000)); this.last = t;
      this.step(dt); this.renderer.render(this.scene, this.camera);
    };
    this.raf = requestAnimationFrame(loop);
  }

  close() {
    if (!this.active) return;
    this.active = false; cancelAnimationFrame(this.raf); clearTimeout(this.lockTry);
    for (const b of this.binds) b.t.removeEventListener(b.e, b.f, b.o);
    this.send({ type: 'fr_leave' });
    if (document.pointerLockElement) document.exitPointerLock();
    this.fx?.clear(); this.mobs?.dispose(); this.campus?.dispose();
    this.renderer?.dispose(); this.renderer?.forceContextLoss?.();
    this.renderer = this.scene = this.campus = this.fx = this.mobs = this.me = null;
    this.audio.close(); this.keys = {}; this.mouse = false;
    this.hud.dispose(); this.onExit();
  }

  _build() {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas: this.hud.canvas, antialias: gfx.aa, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.SRGBColorSpace;
    this.hud.setIcons(this._icons(r));
    const s = this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.1, 340); this.camera.rotation.order = 'YXZ';
    this.campus = buildUongBiCampus(s, { renderer: r });
    this.campus.setParkedCars(false); this.campus.applyEnvironment(s);
    this.mapItems = this.campus.minimapItems.filter((i) => ['building', 'gym', 'pool', 'bridge'].includes(i.kind));
    this.fx = new FruitFx(s, this.cfg, (x, y, z) => this.floor(x, y, z));
    this.mobs = new MobPack(s, this.cfg.mobs); this.mobIds = Object.keys(this.cfg.mobs);
    this.bars = new Bars(s); this.blobs = new Blobs(s);
    this.tags = this.mobIds.map((id) => { const m = this.cfg.mobs[id]; return { tex: nameTexture(m.name, `Cấp ${m.lv}`, m.boss ? '#f2a35e' : '#f0d9a8'), pool: [], used: 0 }; });
    for (const n of this.cfg.npcs) {
      const g = buildNpc(n.id); g.position.set(n.x, 0, n.z); g.rotation.y = n.yaw; s.add(g);
      const t = nameSprite(n.name, n.title, '#a7e3b4'); t.position.set(n.x, 2.45 + (n.id === 'fruit' ? 0.35 : 0), n.z); s.add(t);
    }
    this.fruits = new Map(); this.players = new Map(); this.snaps = []; this.off = null;
    this.p = { pos: V(this.cfg.spawn.x, 0, this.cfg.spawn.z), vel: V(), yaw: this.cfg.spawn.yaw, pitch: -0.12, face: this.cfg.spawn.yaw, ground: true, jumps: 0, step: 0, aimT: 0 };
    this.you = { hp: 1, cd: {}, slow: 0, stun: 0, dead: 0 }; this.fix = 0; this.sendT = 0; this.now = 0; this.punchAt = 0; this.dashAt = 0; this.queue = null;
    this._graphics();
  }

  // Ảnh nhỏ của 6 trái cho các bảng, vẽ nhờ chính khung hình này lúc chưa vào chơi
  _icons(r) {
    const s = new THREE.Scene(), c = new THREE.PerspectiveCamera(24, 1, 0.1, 5), sun = new THREE.DirectionalLight(0xfff1dc, 2.6), out = {};
    c.position.set(0, 0.25, 1.35); c.lookAt(0, 0.03, 0); sun.position.set(-1, 2, 2); s.add(sun, new THREE.HemisphereLight(0xdfe9ff, 0x4a4238, 1.5));
    r.setPixelRatio(1); r.setSize(112, 112, false); r.setClearColor(0, 0);
    for (const [id, f] of Object.entries(this.cfg.fruits)) { const g = buildFruit(id, f.color); g.rotation.y = 0.6; s.add(g); r.render(s, c); out[id] = this.hud.canvas.toDataURL(); s.remove(g); g.geometry.dispose(); }
    return out;
  }

  _graphics() { if (!this.renderer) return; applyMapGraphics(this.renderer, this.campus, [2048, 4096]); this._resize(); }
  _resize() {
    if (!this.renderer) return;
    const c = this.hud.canvas, w = c.clientWidth || innerWidth, h = c.clientHeight || innerHeight;
    this.renderer.setPixelRatio(pixelRatio(1.5) * this.pacer.scale); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.w = w; this.h = h;
  }

  // Mặt sàn ngay dưới độ cao y
  floor(x, y, z) {
    let top = 0;
    for (const b of this.campus.colliders) if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && b.maxY <= y + 0.8 && b.maxY > top) top = b.maxY;
    for (const r of this.campus.ramps) if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) { const t = Math.max(0, Math.min(1, ((r.axis === 'x' ? x : z) - r.fromCoord) / (r.toCoord - r.fromCoord))), q = r.y0 + t * (r.y1 - r.y0); if (q <= y + 0.8 && q > top) top = q; }
    return top;
  }

  // Tia chạm khối đầu tiên cách bao xa (tối đa max)
  ray(o, d, max) {
    let best = d.y < -1e-6 ? Math.min(max, -o.y / d.y) : max;
    for (const b of this.campus.colliders) {
      let t0 = 0, t1 = best;
      for (const [a, lo, hi] of [['x', b.minX, b.maxX], ['y', b.minY, b.maxY], ['z', b.minZ, b.maxZ]]) {
        if (Math.abs(d[a]) < 1e-7) { if (o[a] < lo || o[a] > hi) { t0 = 1e9; break; } continue; }
        let p = (lo - o[a]) / d[a], q = (hi - o[a]) / d[a]; if (p > q) [p, q] = [q, p];
        if (p > t0) t0 = p; if (q < t1) t1 = q; if (t0 > t1) break;
      }
      if (t0 <= t1 && t0 < best) best = t0;
    }
    return best;
  }

  // ------------------------------------------------------------ phím, chuột
  get locked() { return document.pointerLockElement === this.hud?.canvas; }
  lock() {
    this.audio.resume(); this.hud.overlay(null); this.hud.panel(null); this.playing = true;
    let left = 6; clearTimeout(this.lockTry);
    const ask = async () => { try { await this.hud.canvas.requestPointerLock(); } catch (_) { if (left-- > 0) this.lockTry = setTimeout(() => { if (this.active && !this.locked && !this.hud.blocked) ask(); }, 300); } };
    ask();
  }
  _lockChange() { if (!this.locked) { this.keys = {}; this.mouse = false; if (!this.hud.blocked && !this.chat?.typing) this.hud.overlay('pause'); } }

  openPanel(name) { this.hud.overlay(null); this.hud.panel(name); if (document.pointerLockElement) document.exitPointerLock(); }

  _key(e, down) {
    const c = e.code;
    if (this.chat?.typing || !this.me) { if (!down) this.keys[c] = false; return; }
    if (e.target?.tagName === 'INPUT') return;
    if (!this.locked) {
      if (!down || e.repeat) return;
      if (this.hud.openPanel && (c === 'Escape' || c === 'KeyB' || c === 'KeyE')) { e.preventDefault(); e.stopPropagation(); if (c === 'Escape') { this.hud.panel(null); this.hud.overlay('pause'); } else this.lock(); }
      return;
    }
    e.stopPropagation();
    if (c !== 'Escape' && c !== 'F11' && c !== 'F12' && c !== 'F5') e.preventDefault();
    this.keys[c] = down;
    if (c === 'Tab') return this.hud.board(down);
    if (!down || e.repeat) return;
    if (c === 'Enter') return this.chat?.open(true);
    if (this.you.dead) return;
    if (KEYS[c]) this._skill(KEYS[c]);
    else if (c === 'Space') this._jump();
    else if (c === 'KeyQ') this._dash();
    else if (c === 'KeyE') this._use();
    else if (c === 'KeyB') this.openPanel('bag');
  }
  _mouse(e) {
    if (!this.locked) return;
    const k = 0.0022 * (Number(localStorage.getItem(SENS_KEY)) || 1);
    this.p.yaw = wrap(this.p.yaw - e.movementX * k); this.p.pitch = Math.max(-1.15, Math.min(1.0, this.p.pitch - e.movementY * k));
  }
  _down(e) {
    if (this.locked) { if (e.button === 0) this.mouse = true; return; }
    if (this.me && e.target === this.hud?.canvas && !this.hud.blocked) this.lock();
  }

  // ------------------------------------------------------------ hành động
  _jump() {
    const p = this.p; if (this.slide || this.you.stun || p.jumps >= 2) return;
    p.vel.y = this.cfg.move.jump * (p.jumps ? 0.92 : 1); p.jumps++; p.ground = false;
    if (p.jumps === 2) this.fx.dash(p.pos.x, p.pos.y, p.pos.z);
    this.audio.play('dash', 0, 0.4);
  }
  _dash() {
    const p = this.p; if (this.slide || this.you.stun || this.now < this.dashAt) return;
    this.dashAt = this.now + this.cfg.move.dashCd; const d = this._wish(); if (!d.x && !d.z) d.set(-Math.sin(p.yaw), 0, -Math.cos(p.yaw));
    this.burst = { d, t: 0.2, v: this.cfg.move.dash / 0.2 }; p.vel.y = Math.max(p.vel.y, 0.5); p.face = Math.atan2(-d.x, -d.z); p.aimT = 0;
    this.send({ type: 'fr_dash' }); this.fx.dash(p.pos.x, p.pos.y, p.pos.z); this.audio.play('dash');
  }
  _skill(k) {
    const f = this.me.fruit;
    if (!f) return this.hud.toast('Chưa có trái lạ. Gặp Cô Ba Trái Cây ở cổng, lượt quay đầu miễn phí.');
    const sk = this.cfg.fruits[f].skills[k];
    if (this.me.lv < sk.lv) return this.hud.toast(`${sk.name} mở ở cấp ${sk.lv}`);
    const left = (this.you.cd[k] || 0) - (this.now - this.cdAt);
    if (left > 0.25) return this.hud.nope(k);
    if (left > 0.02) { this.queue = { k, at: this.now + left }; return; } // bấm sớm một chút vẫn ra chiêu
    const a = this._aim(sk.range || sk.len || 30); this._send(true);
    this.send({ type: 'fr_skill', k, x: +a.x.toFixed(2), y: +a.y.toFixed(2), z: +a.z.toFixed(2) });
  }
  _punch() {
    if (this.now < this.punchAt || this.slide || this.you.stun) return;
    this.punchAt = this.now + this.cfg.punch.cd;
    const p = this.p; let yaw = p.yaw, best = 0.95; // tự xoay về quái ngay trước mặt
    for (const m of this.view.mobs) { const dx = m.x - p.pos.x, dz = m.z - p.pos.z, d = Math.hypot(dx, dz), c = this.cfg.mobs[this.mobIds[m.type]], a = Math.atan2(-dx, -dz), o = Math.abs(wrap(a - p.yaw)); if (d < c.r + 3.4 && o < best) { best = o; yaw = a; } }
    p.face = yaw; p.aimT = 0.6; this._send(true); this.send({ type: 'fr_hit', yaw: +yaw.toFixed(3) });
  }
  _use() {
    const n = this.near; if (!n) return;
    if (n.fruit) this.send({ type: 'fr_pick' }); else this.openPanel(n.id);
    this.audio.play('ui');
  }

  _wish() { // hướng muốn đi theo camera
    const k = this.keys, f = (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0), r = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0), s = Math.sin(this.p.yaw), c = Math.cos(this.p.yaw);
    const d = V(-s * f + c * r, 0, -c * f - s * r); return d.lengthSq() ? d.normalize() : d;
  }
  // Tâm màn hình đang chỉ vào đâu: quái, người, tường hay mặt sân
  _aim(reach) {
    const o = this.camera.position, d = V(0, 0, -1).applyQuaternion(this.camera.quaternion), min = o.distanceTo(V(this.p.pos.x, this.p.pos.y + 1.2, this.p.pos.z)) * 0.8;
    let best = this.ray(o, d, 70);
    const probe = (x, y, z, r, h) => { // trụ đứng, nới rộng một chút cho dễ ngắm
      const a = d.x * d.x + d.z * d.z; if (a < 1e-6) return; const t = ((x - o.x) * d.x + (z - o.z) * d.z) / a; if (t < min || t > best + r) return;
      const py = o.y + d.y * t; if (Math.hypot(o.x + d.x * t - x, o.z + d.z * t - z) < r + 0.25 && py > y - 0.2 && py < y + h + 0.3) best = Math.min(best, t);
    };
    for (const m of this.view.mobs) { const c = this.cfg.mobs[this.mobIds[m.type]]; probe(m.x, 0, m.z, c.r, c.h); }
    for (const q of this.players.values()) if (q.id !== this.id && q.shown && !q.dead) probe(q.x, q.y, q.z, 0.4, 1.8);
    return o.clone().addScaledVector(d, best);
  }

  // ------------------------------------------------------------ tin từ server
  onMessage(m) {
    if (!this.active) return;
    if (m.type === 'fr_error') { this.me = null; this.hud.overlay('error', m.message); if (document.pointerLockElement) document.exitPointerLock(); return; }
    if (!this.scene) return;
    if (m.type === 'fr_joined') {
      this.id = m.id; this.fix = m.fix; this.p.pos.set(m.x, m.y, m.z); this.p.vel.set(0, 0, 0); this.p.yaw = this.p.face = m.yaw; this.slide = this.burst = null;
      this.snaps = []; this.off = null; this.fx.clear(); this._me(m.me, true); this._roster(m.roster); this.hud.ready(true);
      this.chat?.setMatch({ type: 'fr_chat', mates: false });
    } else if (m.type === 'fr_state') this._state(m);
    else if (m.type === 'fr_ev') for (const e of m.l) this[`e_${e.e}`]?.(e);
    else if (m.type === 'fr_chat') this.chat?.add({ name: m.name, text: m.text, color: '#a7e3b4' });
  }
  onDisconnect() { if (this.active) this.hud?.ready(false); }
  onReconnect() { if (this.active && this.scene) this.send({ type: 'fr_join' }); }

  _state(m) {
    const at = performance.now() / 1000, off = m.s.t - at;
    this.off = this.off === null || Math.abs(off - this.off) > 1 ? off : Math.max(off, this.off - 0.0008); // bám tin đến sớm nhất
    this.snaps.push({ t: m.s.t, p: new Map(m.s.p.map((q) => [q[0], q])), m: new Map(m.s.m.map((q) => [q[0], q])) });
    if (this.snaps.length > 40) this.snaps.shift();
    this.boss = m.s.b; const was = this.you; this.you = m.you; this.cdAt = this.now;
    if (was.dead && !m.you.dead) this.hud.death(null);
  }
  _me(me, first) { const old = this.me; this.me = me; this.hud.setMe(me, first ? null : old); }
  _roster(list) {
    const seen = new Set();
    for (const c of list) {
      seen.add(c.id); let q = this.players.get(c.id);
      if (!q) this.players.set(c.id, q = { id: c.id, body: new FruitBody(this.scene), x: 0, y: 0, z: 0 });
      q.body.setHero(c.hero, this.heroes[c.hero]);
      const key = `${c.name}|${c.lv}|${c.bounty}|${c.pvp}`;
      if (c.id !== this.id && key !== q.key) { q.key = key; this._dropTag(q); q.tag = nameSprite(c.name, `Cấp ${c.lv}${c.bounty ? ` · Truy nã ${c.bounty}` : ''}`, c.pvp ? '#f0a08c' : '#a9d3ee'); this.scene.add(q.tag); }
      q.card = c;
    }
    for (const [id, q] of this.players) if (!seen.has(id)) { q.body.dispose(); this._dropTag(q); this.players.delete(id); }
    this.hud.setRoster([...this.players.values()].map((q) => q.card), this.id);
  }
  _dropTag(q) { if (q.tag) { this.scene.remove(q.tag); q.tag.material.map.dispose(); q.tag.material.dispose(); q.tag = null; } }
  dist(x, z) { return Math.hypot(x - this.p.pos.x, z - this.p.pos.z); }

  e_roster(e) { this._roster(e.list); }
  e_me(e) { this._me(e.me); }
  e_msg(e) { this.hud.toast(e.text); }
  e_news(e) { this.hud.news(e.text); }
  e_gain(e) { this.hud.gain(e); if (e.why === 'quest') this.audio.play('coin'); }
  e_level(e) { const q = this.players.get(e.p); if (q) this.fx.level(q.x, q.y, q.z); if (e.p === this.id) { this.audio.play('level'); this.hud.level(e.lv); } }
  e_fruit(e) { this.hud.gotFruit(e); this.audio.play('fruit'); }
  e_ate(e) { const q = this.players.get(e.p); if (q) this.fx.puff(q.x, q.y + 1, q.z, 18, { r: 0.4, speed: 2, up: 2, color: [new THREE.Color(this.cfg.fruits[e.f].color).getHex()], size: 0.9, a: 0.5 }); if (e.p === this.id) this.audio.play('fruit'); }
  e_punch(e) { const q = this.players.get(e.p); if (!q) return; q.body.anim?.hit(e.i); this.audio.play('swing', this.dist(q.x, q.z)); }
  e_dash(e) { const q = this.players.get(e.p); if (q && e.p !== this.id) { this.fx.dash(q.x, q.y, q.z); this.audio.play('dash', this.dist(q.x, q.z)); } }
  e_skill(e) {
    const q = this.players.get(e.p), mine = e.p === this.id, sk = this.cfg.fruits[e.f].skills[e.k];
    q?.body.anim?.skill(e.k); this.fx.skill(e, q);
    this.audio.play(e.f + (e.k === 'V' || e.k === 'X' ? '2' : ''), this.dist(e.x, e.z)); if (e.f === 'chandong' && (e.k === 'V' || e.k === 'C')) this.audio.play('quake', this.dist(e.x, e.z));
    if (mine) { this.p.face = e.yaw; this.p.aimT = 0.5; if (e.fix) { this.fix = e.fix; this.slide = { x: this.p.pos.x, z: this.p.pos.z, tx: e.tx, tz: e.tz, t: 0, dur: e.dur }; this.burst = null; this.p.vel.set(0, 0, 0); } }
    else if (sk.type === 'blink' && q) q.jump = this.now + 0.3;
  }
  e_boom(e) { const s = this.fx.shots.get(e.id); this.fx.boom(e.id, e.x, e.y, e.z); if (s) this.audio.play(s.kind === 'lua' ? 'lua2' : 'hit', this.dist(e.x, e.z), s.boom > 4 ? 1 : 0.6); }
  e_dmg(e) {
    let near = false;
    for (const [id, x, y, z, n] of e.l) { this.hud.number(x, y, z, n, e.k === 'burn' ? 'burn' : e.k === 'M' ? '' : 'skill'); if (typeof id === 'number') this.mobs.hurt(id); else { const q = this.players.get(id); if (q) q.body.flash = 1; } if (e.k === 'M') { this.fx.punch(x, y - 0.8, z, n > this.me.punch * 1.4); near = n > this.me.punch * 1.4 ? 2 : 1; } }
    if (near) this.audio.play(near > 1 ? 'heavy' : 'hit');
  }
  e_ouch(e) { this.hud.hurt(e.n / this.me.mhp); const q = this.players.get(this.id); if (q) q.body.flash = 0.45; this.audio.play('ouch'); this.fx.shake = Math.min(0.6, this.fx.shake + 0.15); }
  e_push(e) { this.p.vel.x = e.vx; this.p.vel.z = e.vz; this.pushed = 0.25; }
  e_tp(e) { this.fix = e.fix; this.p.pos.set(e.x, e.y, e.z); this.p.vel.set(0, 0, 0); this.slide = this.burst = null; if (e.yaw !== null) this.p.yaw = this.p.face = e.yaw; }
  e_died(e) {
    const q = this.players.get(e.p); this.hud.kill(e, q?.card?.name || '');
    if (e.p === this.id) { this.hud.death(e); this.audio.play('die'); this.slide = this.burst = null; this.mouse = false; }
    else if (q) this.audio.play('die', this.dist(q.x, q.z), 0.5);
  }
  e_mobdie(e) { const m = this.view.mobs.find((q) => q.id === e.id), c = m && this.cfg.mobs[this.mobIds[m.type]]; this.mobs.die(e.id); this.fx.after(0.95, () => this.fx.poof(e.x, e.z, c?.scale || 1)); (this.goneIds ||= new Set()).add(e.id); }
  e_fruits(e) {
    const seen = new Set(e.l.map((f) => f.id));
    for (const [id, g] of this.fruits) if (!seen.has(id)) { this.scene.remove(g); g.geometry.dispose(); this.fruits.delete(id); }
    for (const f of e.l) if (!this.fruits.has(f.id)) { const g = buildFruit(f.f, this.cfg.fruits[f.f].color); g.userData = f; g.position.set(f.x, f.y + 0.7, f.z); g.scale.setScalar(1.5); this.scene.add(g); this.fruits.set(f.id, g); }
  }
  e_warn(e) { this.fx.warn(e.x, e.y, e.z, e.r, e.t); this.audio.play('warn', this.dist(e.x, e.z)); }
  e_slam(e) { this.fx.slam(e.x, e.z, e.r); this.audio.play('quake', this.dist(e.x, e.z)); }
  e_rocks(e) { this.fx.rocks(e.o, e.l, e.r, e.t); const [x, , z] = e.l[0]; this.audio.play('warn', this.dist(x, z)); this.fx.after(e.t, () => this.scene && this.audio.play('quake', this.dist(x, z))); }
  e_coal(e) { this.fx.shot(e.id, 'coal', e.o, e.v, 0.4, [0x241c1a, 0x8a3a10, 0xd0702a]); }

  // ------------------------------------------------------------ mỗi khung hình
  step(dt) {
    this.now += dt; if (!this.me) { this._camera(dt, V(this.cfg.spawn.x, 0, this.cfg.spawn.z)); this.campus.update(performance.now() / 1000, this.camera); return; }
    if (this.queue && this.now >= this.queue.at) { const k = this.queue.k; this.queue = null; if (!this.you.dead) this._skill(k); }
    this._sample();
    if (!this.you.dead) { this._move(dt); if (this.mouse && this.locked) this._punch(); }
    this._send(false);
    this._drawPlayers(dt); this._drawMobs(dt); this._nearby(dt);
    this._camera(dt, this.p.pos);
    this.fx.update(dt, this.p.pos); this.campus.update(performance.now() / 1000, this.camera);
    this.hud.frame(dt);
  }

  // Nội suy ảnh chụp server ở thời điểm trễ DELAY giây
  _sample() {
    const out = { mobs: [], players: new Map() }, s = this.snaps; this.view = out; if (!s.length) return;
    const t = performance.now() / 1000 + this.off - DELAY; let i = s.length - 1; while (i > 0 && s[i].t > t) i--;
    const a = s[i], b = s[i + 1] || a, k = b === a ? 0 : Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))), latest = s[s.length - 1];
    for (const [id, q] of b.m) { if (this.goneIds?.has(id)) continue; const o = a.m.get(id) || q, l = latest.m.get(id) || q; out.mobs.push({ id, type: q[1], x: lerp(o[2], q[2], k), z: lerp(o[3], q[3], k), yaw: o[4] + wrap(q[4] - o[4]) * k, hp: l[5], st: q[6], fl: l[7] }); }
    if (this.goneIds?.size) for (const id of this.goneIds) if (!s.some((q) => q.m.has(id))) this.goneIds.delete(id);
    for (const [id, q] of b.p) { const o = a.p.get(id) || q, far = Math.hypot(q[1] - o[1], q[3] - o[3]) > 6, e = far ? 1 : k, l = latest.p.get(id) || q; out.players.set(id, { x: lerp(o[1], q[1], e), y: lerp(o[2], q[2], e), z: lerp(o[3], q[3], e), yaw: o[4] + wrap(q[4] - o[4]) * e, hp: l[5], mhp: l[6], fl: l[7] }); }
  }

  _move(dt) {
    const p = this.p, m = this.cfg.move;
    if (this.slide) {
      const s = this.slide; s.t += dt; const k = Math.min(1, s.t / s.dur); p.pos.x = lerp(s.x, s.tx, k); p.pos.z = lerp(s.z, s.tz, k);
      if (k >= 1) { this.slide = null; p.vel.set(0, 0, 0); } return;
    }
    const stun = this.you.stun > 0, d = stun || !this.locked ? V() : this._wish(), sp = m.speed * (1 - (this.you.slow || 0));
    this.pushed = Math.max(0, (this.pushed || 0) - dt);
    if (this.burst) { const b = this.burst; b.t -= dt; p.vel.x = b.d.x * b.v; p.vel.z = b.d.z * b.v; if (b.t <= 0) { this.burst = null; p.vel.x = d.x * sp; p.vel.z = d.z * sp; } }
    else if (!this.pushed) {
      const dx = d.x * sp - p.vel.x, dz = d.z * sp - p.vel.z, n = Math.hypot(dx, dz), a = Math.min(1, ((p.ground ? GROUND_ACC : AIR_ACC) * dt) / (n || 1)); p.vel.x += dx * a; p.vel.z += dz * a;
    }
    p.vel.y -= m.gravity * dt;
    // Lướt nhanh thì chia bước nhỏ để không xuyên tường mỏng
    const n = Math.max(1, Math.ceil((Math.hypot(p.vel.x, p.vel.z) * dt) / 0.25)); let ground = false;
    for (let i = 0; i < n; i++) { p.pos.addScaledVector(p.vel, dt / n); ground = resolveCampusPhysics(p.pos, p.vel, R, this.campus.colliders, this.campus.ramps, () => this.audio.play('step', 0, 2)) || ground; }
    p.ground = ground; if (ground) p.jumps = 0; else if (!p.jumps) p.jumps = 1;
    const v = Math.hypot(p.vel.x, p.vel.z); if (ground && v > 3 && (p.step += v * dt) > 2.7) { p.step = 0; this.audio.play('step'); }
    p.aimT = Math.max(0, p.aimT - dt); if (!p.aimT && d.lengthSq()) p.face += wrap(Math.atan2(-d.x, -d.z) - p.face) * Math.min(1, dt * 14);
  }

  _send(force) {
    if (!force && this.now - this.sendT < SEND_GAP) return; this.sendT = this.now; const { pos, face, ground } = this.p;
    this.send({ type: 'fr_in', x: +pos.x.toFixed(3), y: +pos.y.toFixed(3), z: +pos.z.toFixed(3), yaw: +face.toFixed(3), air: ground ? 0 : 1, fix: this.fix });
  }

  _drawPlayers(dt) {
    this.bars.begin(); this.blobs.begin(); const t = performance.now() / 1000;
    for (const [id, q] of this.players) {
      const s = this.view.players.get(id); q.shown = !!s; q.body.group.visible = !!s; if (q.tag) q.tag.visible = !!s; if (!s) continue;
      const me = id === this.id, dead = !!(s.fl & 1), at = me && !dead ? this.p.pos : s; q.x = at.x; q.y = at.y; q.z = at.z; q.dead = dead;
      q.body.place(at.x, at.y, at.z, { yaw: me ? this.p.face : s.yaw, pitch: me ? this.p.pitch * 0.5 : 0, alive: !dead, hp: s.hp, stun: s.fl & 2, burn: s.fl & 8 }, t, dt);
      if (s.fl & 8 && Math.random() < dt * 16) this.fx.burning(at.x, at.y, at.z);
      if (me) q.body.group.visible = this.camDist > 1.1;
      this.blobs.add(at.x, this.floor(at.x, at.y, at.z), at.z, 0.5);
      if (q.tag) { q.tag.position.set(at.x, at.y + 2.42, at.z); q.tag.visible = !dead && this.dist(at.x, at.z) < 45; }
      if (!me && !dead) this.bars.add(at.x, at.y + 2.08, at.z, 1.1, s.hp / s.mhp, q.card?.pvp ? 0xc2453a : 0x3f8fc4);
    }
  }
  _drawMobs(dt) {
    this.mobs.update(this.view.mobs, this.now, dt); for (const t of this.tags) t.used = 0;
    const eye = this.camera.position, near = this.view.mobs.map((m) => this.dist(m.x, m.z)).sort((a, b) => a - b)[2] ?? 99; // chỉ 3 con gần nhất hiện tên, đỡ rối
    for (const m of this.view.mobs) {
      const c = this.cfg.mobs[this.mobIds[m.type]], d = this.dist(m.x, m.z); this.blobs.add(m.x, 0, m.z, c.r * 1.5);
      if (m.fl & 8 && Math.random() < dt * 16) this.fx.burning(m.x, 0.2, m.z);
      const off = Math.hypot(m.x - eye.x, m.z - eye.z); if (d > (c.boss ? 48 : 20) || off < (c.boss ? 11 : 3.2)) continue; const y = c.h + (c.boss ? 0.55 : 0.32), w = c.boss ? 3 : 1.15;
      if (m.hp < 100 || c.boss) this.bars.add(m.x, y, m.z, w, m.hp / 100, m.fl & 32 ? 0x7c8794 : c.boss ? 0xcf6a24 : 0xc2453a);
      if (!c.boss && d > near) continue;
      const t = this.tags[m.type]; let s = t.pool[t.used]; if (!s) { t.pool.push(s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t.tex, transparent: true, depthWrite: false }))); s.renderOrder = 6; this.scene.add(s); }
      t.used++; s.visible = true; s.position.set(m.x, y + (c.boss ? 0.75 : 0.36), m.z); const k = (c.boss ? 2 : 0.92) * Math.min(1, off / 8); s.scale.set(2.5 * k, 0.547 * k, 1);
    }
    for (const t of this.tags) for (let i = t.used; i < t.pool.length; i++) t.pool[i].visible = false;
    this.bars.end(); this.blobs.end();
  }
  _nearby(dt) {
    let best = null, d = 3.4;
    for (const n of this.cfg.npcs) { const q = this.dist(n.x, n.z); if (q < d) { d = q; best = { id: n.id, text: n.id === 'quest' ? `Nói chuyện với ${n.name}` : `Quay trái ở ${n.name}` }; } }
    for (const g of this.fruits.values()) { const f = g.userData; g.rotation.y += dt * 1.2; g.position.y = f.y + 0.7 + Math.sin(this.now * 2 + f.id) * 0.08; if (this.dist(f.x, f.z) < Math.min(d, 2.4) && Math.abs(f.y - this.p.pos.y) < 2.4) { d = this.dist(f.x, f.z); best = { fruit: f, text: `Nhặt ${this.cfg.fruits[f.f].name}` }; } if (Math.random() < dt * 5) this.fx.parts.add({ x: f.x + Math.random() * 0.6 - 0.3, y: f.y + 0.4, z: f.z + Math.random() * 0.6 - 0.3, vy: 0.8, life: 1.1, size: 0.22, color: this.cfg.fruits[f.f].color, a: 0.6, add: 0.3 }); }
    this.near = this.you.dead ? null : best;
  }

  _camera(dt, pos) {
    const c = this.camera, p = this.p; c.rotation.set(p.pitch, p.yaw, 0); c.updateMatrixWorld();
    const back = V(0, 0, 1).applyQuaternion(c.quaternion), side = V(1, 0, 0).applyQuaternion(c.quaternion);
    this.eyeY = this.eyeY === undefined || Math.abs(this.eyeY - pos.y) > 3 ? pos.y : lerp(this.eyeY, pos.y, 1 - Math.exp(-dt * 18)); // leo bậc không giật
    const o = V(pos.x, this.eyeY + EYE, pos.z), wide = this.ray(o, side, 0.85) - 0.3; o.addScaledVector(side, Math.max(0, Math.min(0.55, wide)));
    const far = Math.max(0.3, this.ray(o, back, this.zoom + 0.3) - 0.3); this.camDist = this.camDist === undefined || far < this.camDist ? far : lerp(this.camDist, far, 1 - Math.exp(-dt * 7));
    for (const m of this.view?.mobs || []) { // boss to quá, đứng sau lưng thì kéo máy lại trước nó
      const q = this.cfg.mobs[this.mobIds[m.type]]; if (!q.boss) continue;
      const w = q.r + 0.9, x = m.x - o.x, z = m.z - o.z, a = back.x * back.x + back.z * back.z, t = (x * back.x + z * back.z) / a, h = Math.sqrt(Math.max(0, w * w - (x - back.x * t) ** 2 - (z - back.z * t) ** 2));
      if (h && t - h / Math.sqrt(a) < this.camDist && t > 0 && o.y + back.y * t < q.h) this.camDist = Math.max(0.6, t - h / Math.sqrt(a));
    }
    c.position.copy(o).addScaledVector(back, this.camDist); c.position.y = Math.max(0.25, c.position.y);
    const s = (this.fx?.shake || 0) ** 2 * 0.22; if (s) { c.position.x += (Math.random() - 0.5) * s; c.position.y += (Math.random() - 0.5) * s; }
    c.updateMatrixWorld();
  }

  drawMap(ctx, w, h) {
    drawCampusMinimap(ctx, w, h, this.mapItems, this.p.pos, this.p.yaw);
    const B = CAMPUS_BOUNDS, X = (x) => (x - B.minX) * ((w - 16) / (B.maxX - B.minX)) + 8, Z = (z) => (z - B.minZ) * ((h - 16) / (B.maxZ - B.minZ)) + 8;
    const dot = (x, z, r, c) => { ctx.beginPath(); ctx.arc(X(x), Z(z), r, 0, 7); ctx.fillStyle = c; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = '#0b1220'; ctx.stroke(); };
    const quest = this.me.quest && this.cfg.quests.find((q) => q.id === this.me.quest.id)?.mob;
    ctx.font = '700 9px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const z of this.cfg.zones) { const [a, b, c, d] = z.rect, on = z.mob === quest; ctx.strokeStyle = on ? '#fde68a' : 'rgba(240,160,140,.55)'; ctx.setLineDash([3, 2]); ctx.lineWidth = on ? 1.8 : 1; ctx.strokeRect(X(a), Z(b), X(c) - X(a), Z(d) - Z(b)); ctx.setLineDash([]); ctx.fillStyle = on ? '#fde68a' : '#f0b3a4'; ctx.fillText(`${z.lv[0]}+`, X((a + c) / 2), Z((b + d) / 2)); }
    for (const [i, left] of this.boss || []) { const m = this.cfg.mobs[this.mobIds[i]]; dot(m.at[0], m.at[1], left ? 3 : 4.5, left ? '#57534e' : m.name && this.mobIds[i] === quest ? '#fde047' : '#ea7a2c'); }
    for (const n of this.cfg.npcs) dot(n.x, n.z, 3, '#86efac');
    for (const [id, q] of this.players) if (id !== this.id && q.shown && !q.dead) dot(q.x, q.z, 2.8, q.card?.pvp ? '#f87171' : '#7dd3fc');
  }
}
