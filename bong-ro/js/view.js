import { THREE, Character, Gfx, DEFAULT_CUSTOM, sanitizeCustom } from '../../the-thao/js/chung.js';
import { canvasTex } from '../../cau-long/js/geo.js';
import { buildCourt } from './court.js';
import { Anim, SCALE } from './anim.js';
import { BALL_R, TUNE, HOOP, hoopDist } from './sim.js';

const AWAY = [
  { shirt: '#225096', trim: '#f2efe6', shorts: '#172845' }, { shirt: '#ece8dc', trim: '#d93d35', shorts: '#181b21' },
  { shirt: '#b3342c', trim: '#181b21', shorts: '#181b21' },
];
const LOOKS = [['#ad734d', '#171311', '7'], ['#dfb08c', '#2f1e15', '11'], ['#7c4d32', '#171311', '23'], ['#c98f68', '#2f1e15', '8'], ['#ad734d', '#5b3722', '15']];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const far = (a, b) => { const x = rgb(a), y = rgb(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };

/** Áo theo đội: đội nhà lấy màu áo của người chơi, đội khách chọn màu khác hẳn. Người thật giữ tóc, da, số áo của mình. */
export function teamLooks(size, looks, mine) {
  const lead = [0, 1].map((t) => looks.slice(t * size, t * size + size).find(Boolean));
  const home = sanitizeCustom(lead[0] || mine || DEFAULT_CUSTOM).outfit, h = { shirt: home.shirt, trim: home.trim, shorts: home.shorts, pattern: home.pattern };
  const want = lead[1] && sanitizeCustom(lead[1]).outfit;
  const away = want && far(want.shirt, h.shirt) > 120 ? { shirt: want.shirt, trim: want.trim, shorts: want.shorts, pattern: want.pattern } : { ...AWAY.reduce((a, b) => (far(b.shirt, h.shirt) > far(a.shirt, h.shirt) ? b : a)), pattern: 'classic' };
  const styles = ['crop', 'spiky', 'buzz', 'curly', 'slick'];
  return Array.from({ length: size * 2 }, (_, i) => {
    const kit = i < size ? h : away, own = looks[i], [skin, hair, number] = LOOKS[i % LOOKS.length];
    const base = own ? sanitizeCustom(own) : sanitizeCustom({ number, outfit: { ...DEFAULT_CUSTOM.outfit, skin, hair, hairStyle: styles[i % 5], shoes: ['shadow', 'arctic', 'classic', 'blaze'][i % 4], headband: i % 3 === 1, wristband: i % 2 === 0 } });
    return sanitizeCustom({ ...base, outfit: { ...base.outfit, ...kit, cut: 'tank' } });
  });
}

function makeBall() {
  const t = canvasTex(512, 256, (g) => {
    g.fillStyle = '#c25a22'; g.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 5200; i++) { g.fillStyle = i % 2 ? 'rgba(60,20,4,.16)' : 'rgba(255,190,130,.1)'; g.fillRect(Math.random() * 512, Math.random() * 256, 2, 2); }
    g.strokeStyle = '#1c0f08'; g.lineWidth = 6; g.beginPath(); g.moveTo(0, 128); g.lineTo(512, 128); for (const x of [0, 128, 256, 384, 512]) { g.moveTo(x, 0); g.lineTo(x, 256); } g.stroke();
    for (const x of [64, 320]) { g.beginPath(); g.ellipse(x, 128, 38, 84, 0, 0, 7); g.stroke(); }
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(BALL_R * 1.08, 26, 18), new THREE.MeshStandardMaterial({ map: t.t, roughness: 0.62 })); m.castShadow = true; return m;
}
const flat = (geo, color, opacity) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = 0.012; return m; };

export class View {
  constructor(canvas) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    Object.assign(this.r, { toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.12 });
    this.r.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(42, 1, 0.1, 260);
    this.gfx = new Gfx(this.r, this.scene); this.court = buildCourt(this.scene);
    this.ball = makeBall(); this.scene.add(this.ball);
    this.look = new THREE.Vector3(0, 1.4, 1); this.cam.position.set(0, 5.4, 14); this.focus = new THREE.Vector3(0, 0, 5);
    const c = document.createElement('canvas'); c.width = c.height = 64; const k = c.getContext('2d'), q = k.createRadialGradient(32, 32, 2, 32, 32, 32);
    q.addColorStop(0, 'rgba(0,0,0,.7)'); q.addColorStop(0.55, 'rgba(0,0,0,.25)'); q.addColorStop(1, 'rgba(0,0,0,0)'); k.fillStyle = q; k.fillRect(0, 0, 64, 64);
    this.soft = new THREE.CanvasTexture(c);
    this.ballShade = flat(new THREE.PlaneGeometry(0.5, 0.5), 0xffffff, 0.9); this.ballShade.material.map = this.soft; this.scene.add(this.ballShade);
    this.ring = flat(new THREE.RingGeometry(0.44, 0.52, 40), 0xf0c84b, 0.95); this.scene.add(this.ring);
    this.mark = flat(new THREE.RingGeometry(0.34, 0.42, 36), 0xf4f1e8, 0.8); this.scene.add(this.mark);
    this.to = flat(new THREE.RingGeometry(0.42, 0.47, 3), 0x9fd3e6, 0.85); this.scene.add(this.to);
    // Vệt bóng: một dải mảnh, chỉ hiện khi ném
    this.N = 22; this.trail = []; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.N * 6), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.N * 8), 4));
    const ix = []; for (let i = 0; i < this.N - 1; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); g.setIndex(ix);
    this.ribbon = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })); this.ribbon.frustumCulled = false; this.scene.add(this.ribbon);
    // Bụi, tia khi chắn bóng và úp rổ
    this.dust = Array.from({ length: 40 }, () => ({ l: 0 })); this.di = 0; const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(120), 3)); dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(160), 4));
    this.dots = new THREE.Points(dg, new THREE.PointsMaterial({ size: 0.13, map: this.dot(), vertexColors: true, transparent: true, depthWrite: false })); this.dots.frustumCulled = false; this.scene.add(this.dots);
    this.men = []; this.shake = 0; this.orbit = true; this.v = new THREE.Vector3(); this.zoom = 0;
    this.setQuality('vua'); addEventListener('resize', () => this.resize());
  }
  dot() { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 1, 16, 16, 16); r.addColorStop(0, '#fff'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); }

  setQuality(q) {
    this.q = q; this.gfx.setQuality(q); this.court.setQuality(q);
    this.r.shadowMap.enabled = q !== 'thap'; const s = this.court.key; s.castShadow = q !== 'thap'; s.shadow.mapSize.setScalar(q === 'cao' ? 2048 : 1024); s.shadow.map?.dispose(); s.shadow.map = null;
    this.scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); }); this.resize();
  }
  resize() {
    const w = innerWidth || 1280, h = innerHeight || 720;
    this.r.setPixelRatio(Math.min(devicePixelRatio, this.q === 'cao' ? 2 : this.q === 'vua' ? 1.25 : 0.85) * this.gfx.scale); this.r.setSize(w, h, false); this.gfx.free();
    this.cam.aspect = w / h; this.cam.fov = w / h < 1.3 ? 56 : 42; this.cam.updateProjectionMatrix();
  }

  setPlayers(m, looks, mine) {
    this.men.forEach((a) => { this.scene.remove(a.c.root, a.disc, a.shade); a.c.dispose(); });
    const kits = this.kits = teamLooks(m.size, looks, mine);
    this.men = m.players.map((p, i) => {
      const c = new Character({ name: p.name, custom: kits[i] }); c.root.scale.setScalar(SCALE);
      const big = new Set([c.torso, c.hips, ...c.legs.flatMap((l) => [l.thigh, l.shin, l.shorts]), ...c.arms.flatMap((a) => [a.upper, a.fore])]);
      c.root.traverse((o) => { if (o.isMesh) { o.castShadow = big.has(o) || o.parent === c.head; o.receiveShadow = false; } });
      const disc = flat(new THREE.RingGeometry(0.36, 0.42, 32), kits[i].outfit.shirt, 0.75), shade = flat(new THREE.PlaneGeometry(1, 1), 0xffffff, 0.8); shade.material.map = this.soft; shade.position.y = 0.008;
      if (this.q !== 'cao') this.light(c);
      this.scene.add(c.root, disc, shade); return { c, disc, shade, anim: new Anim() };
    });
  }

  /** Mức Thấp và Vừa: vật liệu nhẹ cho người, vì sáu người chiếm phần lớn lệnh vẽ. */
  light(c) {
    const seen = new Map();
    c.root.traverse((o) => { const m = o.material; if (!m || !m.isMeshStandardMaterial) return; if (!seen.has(m)) seen.set(m, new THREE.MeshLambertMaterial({ color: m.color, map: m.map, vertexColors: m.vertexColors, side: m.side })); o.material = seen.get(m); });
  }

  spark(x, y, z, n, col, v = 2, g = 3) { for (let i = 0; i < n; i++) { const d = this.dust[this.di = (this.di + 1) % 40]; Object.assign(d, { l: 0.5, x, y, z, vx: (Math.random() - 0.5) * v * 2, vy: Math.random() * v * 0.8, vz: (Math.random() - 0.5) * v * 2, g, col }); } }
  event(e, m) {
    const p = m.players[e.i], b = m.ball;
    if (e.k === 'score') { this.court.swish(1); this.court.cheer(0.5 + (e.pts > 1 ? 0.4 : 0)); }
    if (e.k === 'dunk' && e.in) { this.shake = 0.13; this.court.swish(1.2); this.court.cheer(1); this.zoom = 1; this.spark(0, HOOP.y, 0.1, 14, [1, 0.72, 0.4], 2.4); }
    if (e.k === 'block') { this.shake = 0.07; this.court.cheer(0.7); this.spark(b.x, b.y, b.z, 10, [1, 0.95, 0.85], 2.2); }
    if (e.k === 'ankle') { this.court.cheer(0.6); this.spark(p.x, 0.1, p.z, 8, [0.6, 0.62, 0.6], 1.2, 0.5); }
    if (e.k === 'move') this.spark(p.x, 0.06, p.z, 4, [0.5, 0.5, 0.5], 0.8, 0.3);
  }

  /** a: phần nội suy giữa hai nhịp mô phỏng. me: chỉ số người đang điều khiển, -1 là chỉ xem. */
  render(dt, m, a, me, t) {
    this.gfx.tune(() => this.resize());
    const b = m.ball, L = (o, k) => (o[`p${k}`] === undefined ? o[k] : o[`p${k}`] + (o[k] - o[`p${k}`]) * a), B = { x: L(b, 'x'), y: L(b, 'y'), z: L(b, 'z') };
    this.ease(dt, b, B);
    const h = m.holder(), ended = m.state === 'over', scored = m.state === 'score' && m.scorer >= 0;
    m.players.forEach((p, i) => {
      const M = this.men[i]; if (!M) return;
      const hide = m.practice && p.team === 1; M.c.root.visible = M.disc.visible = M.shade.visible = !hide; if (hide) return;
      const x = L(p, 'x'), y = L(p, 'y'), z = L(p, 'z'), foe = p.team !== m.offense, hd = h ? Math.hypot(h.x - p.x, h.z - p.z) : 99;
      const has = h === p && !(p.act === 'dunk' && p.done);
      const turn = Math.atan2(Math.sin(p.face - (M.face ?? p.face)), Math.cos(p.face - (M.face ?? p.face))); M.face = p.face - turn * Math.exp(-dt * 20);
      const pose = M.anim.pose({ ...p, y, face: M.face, setScreen: p.setScreen || p.scr }, dt, has ? { x: B.x - x + p.x, y: B.y, z: B.z - z + p.z } : null, {
        live: m.state === 'live', time: m.time, guard: foe && m.state !== 'score' && (hd < 3 || p.cmd.guard) && Math.hypot(p.vx, p.vz) < 5.9, contest: foe && h && hd < 1.9 && (h.act === 'shot' || h.act === 'layup'),
        win: ended ? m.winner === p.team : scored && m.players[m.scorer].team === p.team, hero: ended || m.scorer === i, lose: ended && m.winner !== p.team, catching: b.state === 'pass' && b.to === i && b.t > b.T - 0.3, two: i % 2,
      });
      M.c.root.position.set(x, y, z); M.c.root.rotation.y = M.face; M.c.pose(pose);
      M.disc.position.x = M.shade.position.x = x; M.disc.position.z = M.shade.position.z = z; M.disc.visible = i !== me; M.shade.scale.setScalar(1.1 + y * 0.5); M.shade.material.opacity = Math.max(0.2, 0.8 - y * 0.6);
    });
    // Bóng
    this.ball.position.set(B.x, B.y, B.z); this.ballShade.position.x = B.x; this.ballShade.position.z = B.z; this.ballShade.material.opacity = Math.max(0.15, 0.85 - B.y * 0.17); this.ballShade.scale.setScalar(1 + B.y * 0.22);
    const spd = Math.hypot(b.vx, b.vz); if (b.state === 'held') this.ball.rotation.x -= dt * 5; else this.ball.rotateX(b.state === 'shot' && !b.touched ? dt * 13 : -dt * spd * 2);
    this.drawTrail(b, B, m);
    // Vòng đánh dấu
    const p = m.players[me]; this.ring.visible = !!p && !ended;
    if (p) { this.ring.position.x = L(p, 'x'); this.ring.position.z = L(p, 'z'); this.ring.material.color.set(p.streak >= 2 ? 0xf0702e : 0xf0c84b); }
    const land = m.state === 'live' && (b.state === 'loose' || (b.state === 'shot' && b.touched)) && B.y > 0.6 ? m.landing() : null; this.mark.visible = !!land;
    if (land) { this.mark.position.x = land.x; this.mark.position.z = land.z; this.mark.scale.setScalar(1 + Math.max(0, land.at - m.time) * 1.1); }
    const tgt = p && h === p && m.size > 1 && m.state === 'live' ? m.passTarget(p) : null; this.to.visible = !!tgt;
    if (tgt) { this.to.position.x = L(tgt, 'x'); this.to.position.z = L(tgt, 'z'); this.to.rotation.z = t * 1.5; }
    this.court.update(dt, t); this.sparks(dt); this.camera(dt, m, B, p, t); this.gfx.render(this.scene, this.cam);
  }

  /** Bóng đổi tay, bắt hay cướp thì trượt nhanh sang chỗ mới chứ không nhảy cóc. Chỉ là phần nhìn, luật vẫn dùng vị trí thật. */
  ease(dt, b, B) {
    const o = this.off ||= { x: 0, y: 0, z: 0 }, q = this.raw, held = b.state === 'held';
    if (q && (held || q.held)) {
      const dx = q.x - B.x, dy = q.y - B.y, dz = q.z - B.z, d = Math.hypot(dx, dy, dz);
      if (d > 3) o.x = o.y = o.z = 0; else if (d > 0.08 + dt * 14) { o.x += dx; o.y += dy; o.z += dz; }
    }
    this.raw = { x: B.x, y: B.y, z: B.z, held };
    const k = Math.exp(-dt * 13); o.x *= k; o.y *= k; o.z *= k;
    B.x += o.x; B.y = Math.max(0.12, B.y + o.y); B.z += o.z;
  }

  drawTrail(b, B, m) {
    const on = b.state === 'shot' && !b.touched && m.state === 'live'; if (on) { this.trail.unshift([B.x, B.y, B.z]); if (this.trail.length > this.N) this.trail.pop(); } else this.trail.splice(-2, 2);
    this.ribbon.visible = this.trail.length > 2; if (!this.ribbon.visible) return;
    const { position: P, color: C } = this.ribbon.geometry.attributes, hot = b.shooter >= 0 && m.players[b.shooter].streak >= 2, s = new THREE.Vector3(), d = new THREE.Vector3(), e = new THREE.Vector3();
    for (let i = 0; i < this.N; i++) {
      const q = this.trail[Math.min(i, this.trail.length - 1)], n = this.trail[Math.min(i + 1, this.trail.length - 1)], o = this.trail[Math.max(0, Math.min(i, this.trail.length - 1) - 1)], k = Math.max(0, 1 - i / (this.trail.length - 1));
      d.set(o[0] - n[0], o[1] - n[1], o[2] - n[2]); e.set(this.cam.position.x - q[0], this.cam.position.y - q[1], this.cam.position.z - q[2]); s.crossVectors(d, e).normalize().multiplyScalar(0.075 * k);
      P.setXYZ(i * 2, q[0] + s.x, q[1] + s.y, q[2] + s.z); P.setXYZ(i * 2 + 1, q[0] - s.x, q[1] - s.y, q[2] - s.z);
      for (const j of [0, 1]) C.setXYZW(i * 2 + j, hot ? 1 : 0.95, hot ? 0.38 : 0.82, hot ? 0.1 : 0.62, k * (hot ? 0.6 : 0.34));
    }
    P.needsUpdate = C.needsUpdate = true;
  }
  sparks(dt) {
    const { position: P, color: C } = this.dots.geometry.attributes; let any = false;
    this.dust.forEach((d, i) => { if (d.l > 0) { any = true; d.l -= dt; d.vy -= d.g * dt; d.x += d.vx * dt; d.y = Math.max(0.03, d.y + d.vy * dt); d.z += d.vz * dt; P.setXYZ(i, d.x, d.y, d.z); C.setXYZW(i, ...d.col, Math.max(0, d.l * 1.3)); } else C.setXYZW(i, 0, 0, 0, 0); });
    this.dots.visible = any; P.needsUpdate = C.needsUpdate = true;
  }

  camera(dt, m, B, p, t) {
    const want = this.v, wide = this.cam.aspect < 1.3 ? 2.2 : 0; this.zoom = Math.max(0, this.zoom - dt * 0.8);
    if (this.orbit) { const a = Math.sin(t * 0.07) * 0.55; want.set(Math.sin(a) * 12.5, 4.1, 3 + Math.cos(a) * 9.5); this.cam.position.lerp(want, 1 - Math.exp(-dt * 1.6)); this.look.lerp(want.set(-2.2, 1.7, 1.5), 1 - Math.exp(-dt * 2)); this.cam.lookAt(this.look); return; }
    const fx = p ? B.x * 0.55 + p.x * 0.45 : B.x, fz = p ? Math.max(0, B.z) * 0.5 + p.z * 0.5 : B.z, k = 1 - Math.exp(-dt * 4.5);
    this.focus.x += (fx - this.focus.x) * k; this.focus.z += (fz - this.focus.z) * k;
    const near = this.zoom * 1.6;
    want.set(this.focus.x * 0.5, 6.5 - near, this.focus.z * 0.68 + 9.9 + wide - near); this.cam.position.lerp(want, k);
    this.look.lerp(want.set(this.focus.x * 0.42, 1.0 + this.zoom * 0.7, this.focus.z * 0.56 - 0.3), k); this.shake = Math.max(0, this.shake - dt * 0.3);
    this.cam.lookAt(this.look.x + Math.sin(t * 70) * this.shake * 0.6, this.look.y + Math.cos(t * 83) * this.shake * 0.6, this.look.z);
  }
  /** Tọa độ trên màn hình của một điểm trên người p. */
  screen(x, y, z) { this.v.set(x, y, z).project(this.cam); return [(this.v.x + 1) / 2 * innerWidth, (1 - this.v.y) / 2 * innerHeight]; }
}
