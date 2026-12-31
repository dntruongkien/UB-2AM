// Luật và vật lý bóng rổ nửa sân. Không phụ thuộc hình ảnh, chạy được ở trang thử lẫn trên máy chủ phòng online.
// Trục: vành rổ ở gốc (x=0, z=0), sân trải về +z, x sang phải khi nhìn vào rổ. Đơn vị mét, giây.

export const HOOP = { y: 3.05, r: 0.2286 };
export const BALL_R = 0.12;
export const COURT = { halfW: 7.5, back: -1.2, front: 9.4, arc: 6.75, corner: 6.6 };
export const STEP = 1 / 60;
export const CLOCK = 12;                 // giây tấn công, theo luật 3x3 của FIBA

// ---- Số tự chọn, chỉnh nhịp chơi ở đây ----
export const TUNE = {
  run: 5.5, sprint: 7.1, ballRun: 5.2, ballSprint: 6.75, guard: 5.7, accel: 34, stop: 42,
  playerG: 13, gather: 0.16, shotVy: 3.9, ideal: 0.46, late: 0.24, fake: 0.15,
  jumpVy: 5.3, jumpWait: 0.06, green: 0.04, spread: 0.055,
  layup: 0.46, layupVy: 4.6, dunk: 0.6, dunkVy: 5.75,
  passSpeed: 13.5, ankle: 0.85,
};
const G = 9.81;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const hyp = Math.hypot;
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(6.2832 * Math.random());
export const faceTo = (dx, dz) => Math.atan2(-dx, -dz);
export const forward = (a) => [-Math.sin(a), -Math.cos(a)];
export const rightOf = (a) => [Math.cos(a), -Math.sin(a)];
export const isTwo = (x, z) => hyp(x, z) > COURT.arc || (Math.abs(x) > COURT.corner && z < 1.42);
export const hoopDist = (p) => hyp(p.x, p.z);

/** Bóng tự do: trọng lực, sàn, vành, bảng, lưới. hit(tên, lực) được gọi khi chạm. */
export function stepBall(b, dt, hit = () => {}) {
  b.x += b.vx * dt; b.y += b.vy * dt - G * dt * dt / 2; b.z += b.vz * dt;
  b.vy -= G * dt;
  if (b.y < BALL_R && b.vy < 0) {
    const v = -b.vy; b.y = BALL_R; b.vy = v > 0.7 ? v * 0.74 : 0; b.vx *= 0.86; b.vz *= 0.86;
    if (v > 0.9) hit('floor', v);
  }
  // Bảng rổ: hình hộp mỏng sau vành
  const cx = clamp(b.x, -0.9, 0.9), cy = clamp(b.y, 2.9, 3.95), cz = clamp(b.z, -0.425, -0.375);
  bounce(b, b.x - cx, b.y - cy, b.z - cz, BALL_R, 0.62, 'board', hit);
  const h = hyp(b.x, b.z);
  if (h > 1e-4) {
    const k = HOOP.r / h;
    bounce(b, b.x - b.x * k, b.y - HOOP.y, b.z - b.z * k, BALL_R + 0.009, 0.5, 'rim', hit);
  }
  if (h < 0.25 && b.y < 3.0 && b.y > 2.55 && b.vy < 0) {
    const k = Math.exp(-dt * 14); b.vx *= k; b.vz *= k; if (b.vy < -3.6) b.vy += (-3.6 - b.vy) * (1 - k);
  }
}
function bounce(b, dx, dy, dz, r, e, name, hit) {
  const d = hyp(dx, dy, dz);
  if (d >= r || d < 1e-6) return;
  dx /= d; dy /= d; dz /= d;
  b.x += dx * (r - d); b.y += dy * (r - d); b.z += dz * (r - d);
  const v = b.vx * dx + b.vy * dy + b.vz * dz;
  if (v >= 0) return;
  b.vx -= (1 + e) * v * dx; b.vy -= (1 + e) * v * dy; b.vz -= (1 + e) * v * dz;
  hit(name, -v);
}

/** Vận tốc để bóng từ a rơi đúng vào điểm (x, HOOP.y, z), vượt vành h mét. */
export function lob(a, x, z, h, y = HOOP.y) {
  const top = Math.max(y, a.y) + h, vy = Math.sqrt(2 * G * (top - a.y)), T = vy / G + Math.sqrt(2 * (top - y) / G);
  return { vx: (x - a.x) / T, vy, vz: (z - a.z) / T, T };
}

const BUSY = new Set(['shot', 'layup', 'dunk', 'oop', 'jump', 'steal', 'stun', 'fake', 'land']);
export const MOVES = { cross: 0.27, spin: 0.42, step: 0.36, hesi: 0.3 };
const noCmd = () => ({ x: 0, z: 0, sprint: false, guard: false, shoot: false, held: null, shootP: false, passP: false, moveP: false, screenP: false });

export class Match {
  /** size: 1 hoặc 3 người mỗi đội. humans: [{ team, slot }] , locked khi một đội có nhiều người thật. think(m, p, dt) là máy. */
  constructor({ size = 1, target = 11, names = [], think = null, level = 1, practice = false } = {}) {
    this.practice = practice;
    this.size = size; this.target = target; this.think = think; this.level = level;
    this.players = Array.from({ length: size * 2 }, (_, i) => ({
      i, team: i < size ? 0 : 1, name: names[i] || `Máy ${i + 1}`,
      x: 0, y: 0, z: 0, vx: 0, vz: 0, vy: 0, face: 0, act: '', t: 0, st: 100, hand: 1, dr: 0, side: 0,
      burst: 0, slow: 0, combo: 0, comboT: 0, safe: 0, streak: 0, human: -1, cmd: noCmd(), ai: {}, contest: 0, held: null,
      stat: { pts: 0, reb: 0, ast: 0, blk: 0, stl: 0, fgm: 0, fga: 0 },
    }));
    this.humans = [];
    this.ball = { x: 0, y: 1, z: 7, vx: 0, vy: 0, vz: 0, state: 'held', holder: 0, t: 0 };
    this.score = [0, 0]; this.events = []; this.time = 0; this.winner = -1; this.screen = [0, 0];
    this.first = Math.random() < 0.5 ? 0 : 1;
    this.setup(this.first);
  }

  ev(k, d = {}) { this.events.push({ k, ...d }); }
  addHuman(team, slot = 0) {
    const h = { team, p: -1, in: { x: 0, z: 0, sprint: false, guard: false, shoot: false, held: null, shootN: 0, passN: 0, moveN: 0, screenN: 0, swapN: 0 }, last: {}, locked: false };
    h.last = { ...h.in }; this.humans.push(h);
    const mine = this.humans.filter((o) => o.team === team);
    mine.forEach((o) => { o.locked = mine.length > 1; });
    this.give(h, team * this.size + slot);
    return h;
  }
  give(h, i) {
    if (h.off || h.p === i || this.players[i].human >= 0) return;
    if (h.p >= 0) { const o = this.players[h.p]; o.human = -1; o.cmd = noCmd(); o.ai = {}; }
    h.p = i; this.players[i].human = this.humans.indexOf(h); this.players[i].cmd = noCmd();
  }
  /** Người thật rớt mạng thì máy đánh thay, vào lại thì trả. */
  afk(h, off) {
    if (off === !!h.off) return; h.off = off; const p = this.players[h.p];
    p.human = off ? -1 : this.humans.indexOf(h); p.cmd = noCmd(); p.ai = {};
  }
  mates(p) { return this.players.filter((o) => o.team === p.team && o !== p); }
  foes(p) { return this.practice ? [] : this.players.filter((o) => o.team !== p.team); }
  holder() { return this.ball.state === 'held' ? this.players[this.ball.holder] : null; }
  nearestFoe(p) { let b = null, d = 1e9; if (!this.practice) for (const o of this.players) if (o.team !== p.team) { const k = hyp(o.x - p.x, o.z - p.z); if (k < d) { d = k; b = o; } } return [b, d]; }

  // ---------- Xếp lại đội hình ----------
  setup(team) {
    if (this.practice) team = 0;
    this.state = 'check'; this.stateT = 0; this.offense = team; this.cleared = true; this.clock = CLOCK; this.screen = [0, 0]; this.pred = null;
    const spots = [[0, 7.7], [-5.6, 4.6], [5.6, 4.6]];
    for (const p of this.players) {
      const k = p.i % this.size, off = p.team === team, [sx, sz] = spots[k];
      const f = off ? 1 : k ? 0.76 : 0.8;
      Object.assign(p, { x: sx * f, z: sz * f, y: 0, vx: 0, vy: 0, vz: 0, act: '', t: 0, burst: 0, slow: 0, combo: 0, ai: {}, safe: 0, held: null });
      p.st = Math.min(100, p.st + 35);
      p.face = off ? faceTo(-p.x, -p.z) : faceTo(sx - p.x, sz - p.z);
    }
    const h = this.players[team * this.size];
    Object.assign(this.ball, { state: 'held', holder: h.i, vx: 0, vy: 0, vz: 0, shooter: -1, from: -1, passer: -1, passAt: -9, by: h.i });
    if (this.practice) Object.assign(this.players[1], { x: 0, z: -40 });
    this.autoControl(true);
    this.ev('check', { team });
  }

  autoControl(force) {
    for (const h of this.humans) {
      if (h.locked || h.off) continue;
      const b = this.ball;
      let want = -1;
      if (b.state === 'held' && this.players[b.holder].team === h.team) want = b.holder;
      else if (b.state === 'pass' && this.players[b.to].team === h.team) want = b.to;
      else if (force) want = this.nearestTo(h.team, b.x * 0.8, b.z * 0.8);
      if (want >= 0) this.give(h, want);
    }
  }
  nearestTo(team, x, z, skip = -1) {
    let b = -1, d = 1e9;
    for (const p of this.players) if (p.team === team && p.i !== skip) { const k = hyp(p.x - x, p.z - z) + (p.act === 'stun' ? 3 : 0); if (k < d) { d = k; b = p.i; } }
    return b;
  }

  // ---------- Bóng đổi chủ ----------
  take(p, how) {
    const b = this.ball, turn = p.team !== this.offense;
    b.state = 'held'; b.holder = p.i; b.vx = b.vy = b.vz = 0; b.by = p.i; this.pred = null;
    if (turn) { this.offense = p.team; this.cleared = isTwo(p.x, p.z); this.clock = CLOCK; this.screen = [0, 0]; b.passer = -1; }
    if (how === 'reb') { p.stat.reb++; this.clock = CLOCK; this.ev('reb', { i: p.i, off: !turn }); }
    if (how === 'steal') { p.stat.stl++; this.ev('steal', { i: p.i }); }
    if (how === 'loose') this.ev('grab', { i: p.i });
    if (p.act === 'jump' || p.act === 'steal' || p.act === 'land') { p.act = p.y > 0 ? 'jump' : ''; }
    p.dr = 0;
    this.autoControl(turn);
    if (turn) for (const h of this.humans) if (!h.locked && h.team !== p.team) this.give(h, this.nearestTo(h.team, p.x, p.z));
  }
  loose(vx, vy, vz) {
    const b = this.ball; Object.assign(b, { state: 'loose', vx, vy, vz, holder: -1, t: 0, live: true }); this.pred = null;
  }

  /** Mức bị che (0..1) khi p ném ngay bây giờ. */
  contestOn(p) {
    const d = hoopDist(p) || 1, hx = -p.x / d, hz = -p.z / d;
    let best = 0, sum = 0;
    for (const o of this.foes(p)) {
      if (o.act === 'stun') continue;
      const dx = o.x - p.x, dz = o.z - p.z, k = hyp(dx, dz) || 0.01;
      const near = clamp((2.05 - k) / 1.35, 0, 1), front = clamp(0.45 + (dx * hx + dz * hz) / k * 0.8, 0.12, 1);
      const c = near * front * (o.y > 0.12 ? 1 : o.act === 'land' ? 0.25 : 0.5);
      sum += c; best = Math.max(best, c);
    }
    return clamp(best + (sum - best) * 0.35, 0, 1);
  }
  greenWindow(p, c = this.contestOn(p)) {
    const d = hoopDist(p), far = d < 5 ? 1.3 : d < 7.4 ? 1 : clamp(1 - (d - 7.4) * 0.35, 0.3, 1);
    return TUNE.green * far * (1.12 - 0.55 * c) * (p.streak >= 2 ? 1.35 : 1) * (0.7 + 0.3 * Math.min(1, p.st / 40));
  }

  // ---------- Hành động ----------
  begin(p, act) { p.act = act; p.t = 0; p.done = false; }
  jump(p, vy) { p.vy = vy; p.y = 0.001; }

  startShot(p) {
    const d = hoopDist(p), toward = d > 0.01 ? -(p.vx * p.x + p.vz * p.z) / d : 0;
    if (!this.cleared) { this.ev('clear', { i: p.i }); return; }
    const ang = Math.atan2(p.x, Math.max(0.05, p.z)), behind = p.z < -0.35;
    if (!behind && d < (toward > 4.8 ? 4.4 : 3.5) && toward > 3.6 && !this.walled(p, d) && p.cmd.sprint && p.st > 18 && d > 0.9) {
      this.begin(p, 'dunk'); p.st -= 14; this.aim(p, ang, 0.5, TUNE.dunk, 8.2);
    } else if ((d < 3.6 && toward > 1.6) || (d < 4.8 && toward > 4) || d < 1.7) {
      this.begin(p, 'layup'); p.st -= 5; this.aim(p, ang, behind ? 1.15 : 1.05, TUNE.layup, 7.6);
    } else {
      this.begin(p, 'shot'); p.st -= 4; p.held = null; p.moving = clamp(hyp(p.vx, p.vz) / 7, 0, 1) * (p.burst > 0 && p.lastMove === 'step' ? 0.2 : 1);
      p.vx *= 0.35; p.vz *= 0.35;
    }
    p.face = faceTo(-p.x, -p.z);
    this.ev('gather', { i: p.i, a: p.act });
  }
  /** Có hậu vệ đứng chắn ngay trước mặt thì không úp được, phải qua người đã. */
  walled(p, d) {
    const hx = -p.x / d, hz = -p.z / d;
    return this.foes(p).some((o) => { if (o.act === 'stun') return false; const dx = o.x - p.x, dz = o.z - p.z, f = dx * hx + dz * hz; return f > 0.25 && f < 1.7 && Math.abs(dx * -hz + dz * hx) < 0.5; });
  }
  /** Đặt vận tốc để tới sát vành đúng lúc ra tay. */
  aim(p, ang, r, T, max) {
    const a = clamp(ang, -1.35, 1.35), x = Math.sin(a) * r, z = Math.cos(a) * r;
    let vx = (x - p.x) / T, vz = (z - p.z) / T; const v = hyp(vx, vz);
    if (v > max) { vx *= max / v; vz *= max / v; }
    p.vx = vx; p.vz = vz; p.spot = [x, z, T, max];
  }
  /** Trên đường bay tới rổ thì nắn dần về đúng chỗ, vì có thể bị va lệch. */
  glide(p) {
    const [x, z, T, max] = p.spot, left = T - p.t; if (left < 0.04) return;
    let vx = (x - p.x) / left, vz = (z - p.z) / left; const v = hyp(vx, vz); if (v > max) { vx *= max / v; vz *= max / v; }
    p.vx += (vx - p.vx) * 0.25; p.vz += (vz - p.vz) * 0.25;
  }

  release(p, err) {
    const b = this.ball, d = hoopDist(p), c = p.contest = this.contestOn(p), lay = p.act === 'layup';
    const two = isTwo(p.x, p.z), at = this.handAt(p);
    let along = 0, sd, grade;
    if (lay) { sd = 0.05 + 0.2 * c; grade = c < 0.3 ? 'open' : 'contested'; }
    else {
      const g = this.greenWindow(p, c), miss = clamp((Math.abs(err) - g) / 0.15, 0, 1), ok = Math.abs(err) <= g;
      along = ok ? 0 : (err < 0 ? -0.8 : 1.12) * (0.08 + 0.42 * miss);
      sd = (TUNE.spread + 0.13 * c + 0.04 * p.moving + 0.016 * Math.max(0, d - 7)) * (ok ? 1 : 1.25);
      grade = ok ? 'perfect' : Math.abs(err) < g + 0.045 ? (err < 0 ? 'early1' : 'late1') : err < 0 ? 'early' : 'late';
    }
    const ux = d > 0.01 ? -p.x / d : 0, uz = d > 0.01 ? -p.z / d : -1;
    const L = along + gauss() * sd, S = gauss() * sd * 0.6;
    const v = lob(at, ux * L - uz * S, uz * L + ux * S, lay ? 0.48 : 0.62 + 0.18 * Math.min(d, 9));
    Object.assign(b, at, { vx: v.vx, vy: v.vy, vz: v.vz, state: 'shot', holder: -1, shooter: p.i, two, t: 0, T: v.T, touched: false, missed: false, by: p.i, live: true });
    p.stat.fga++; p.done = true; p.face = faceTo(-p.x, -p.z);
    this.ev('shoot', { i: p.i, grade, c, two, lay, err });
    this.pred = null;
  }

  /** Vị trí bóng trên tay theo động tác. Phần hình dùng lại đúng điểm này để đặt bàn tay. */
  handAt(p) {
    const [fx, fz] = forward(p.face), [rx, rz] = rightOf(p.face);
    let f = 0.32, r = 0.3 * p.hand, y = 1;
    if (p.act === 'shot') {
      const k = clamp(p.t / 0.3, 0, 1); f = 0.34 - 0.06 * k; r = 0.12 * k; y = 1.05 + 1.12 * k * k * (3 - 2 * k) + p.y;
    } else if (p.act === 'fake') {
      const k = Math.sin(clamp(p.t / 0.3, 0, 1) * Math.PI); f = 0.34; r = 0.08; y = 1.1 + 0.75 * k;
    } else if (p.act === 'layup') {
      const k = clamp((p.t - 0.1) / 0.32, 0, 1); f = 0.36; r = 0.22 * p.hand; y = 1 + 1.15 * k + p.y;
    } else if (p.act === 'dunk' || p.act === 'oop') {
      const k = clamp((p.t - 0.1) / 0.3, 0, 1); f = 0.18 + 0.3 * clamp((p.t - 0.45) / 0.15, 0, 1); r = 0.16 * p.hand; y = 1 + 1.25 * k + p.y;
    } else if (this.state === 'check' || p.act === 'jump' || p.act === 'land') { f = 0.36; r = 0; y = 1.2 + p.y; }
    else {
      const u = p.dr % 1, down = u < 0.5 ? u * 2 : 2 - u * 2, drop = down * (2 - down) * 0.3 + down * 0.7;  // nhịp đập bóng
      y = 0.98 - (0.98 - BALL_R) * drop; f = 0.36;
      if (p.act === 'cross') { const k = clamp(p.t / 0.2, 0, 1); r = 0.36 * p.side * (2 * k - 1); y = 0.6 - 0.46 * Math.sin(k * Math.PI); }
      else if (p.act === 'spin') { f = -0.1; r = 0.34 * p.side; y = 0.75; }
      else if (p.act === 'hesi') y = 0.95 - 0.12 * down;
      else r = 0.36 * p.hand;
    }
    return { x: p.x + fx * f + rx * r, y, z: p.z + fz * f + rz * r };
  }

  startMove(p) {
    if (p.st < 6) { this.ev('tired', { i: p.i }); return; }
    const d = hoopDist(p) || 1, hx = -p.x / d, hz = -p.z / d, c = p.cmd, m = hyp(c.x, c.z);
    const f = m > 0.2 ? (c.x * hx + c.z * hz) / m : 0, s = m > 0.2 ? (c.x * -hz + c.z * hx) / m : 0;   // s > 0: sang phải khi nhìn vào rổ
    let act = 'hesi';
    if (m > 0.2) act = f < -0.6 ? 'step' : Math.abs(s) > 0.5 ? 'cross' : 'spin';
    this.begin(p, act); p.lastMove = act; p.st -= 7; p.dr = 0;
    p.combo = p.comboT > 0 ? p.combo + 1 : 1; p.comboT = 0.75;
    if (act === 'cross') { p.side = s > 0 ? 1 : -1; const k = 6.6; p.vx = -hz * p.side * k + hx * Math.max(0, f) * 3; p.vz = hx * p.side * k + hz * Math.max(0, f) * 3; }
    if (act === 'step') { p.vx = -hx * 7; p.vz = -hz * 7; }
    if (act === 'spin') {
      const [o] = this.nearestFoe(p), k = o ? (o.x - p.x) * -hz + (o.z - p.z) * hx : 0;
      p.side = Math.abs(s) > 0.15 ? Math.sign(s) : k > 0 ? -1 : 1;
      p.vx = hx * 4.6 - hz * p.side * 4.2; p.vz = hz * 4.6 + hx * p.side * 4.2;
    }
    if (act === 'hesi') { p.vx *= 0.25; p.vz *= 0.25; }
    this.ev('move', { i: p.i, a: act });
    // Hậu vệ đang lao sai hướng thì trượt chân
    for (const o of this.foes(p)) {
      const dx = o.x - p.x, dz = o.z - p.z, k = hyp(dx, dz);
      if (k > 2.2 || o.y > 0 || o.act === 'stun' || (dx * hx + dz * hz) / (k || 1) < 0.1) continue;
      const lat = (o.vx * -hz + o.vz * hx), near = -(o.vx * dx + o.vz * dz) / (k || 1);
      let chance = 0;
      if (act === 'cross') chance = clamp((-lat * p.side - 1.2) / 5, 0, 0.6);
      if (act === 'step') chance = clamp((near - 2.2) / 7, 0, 0.45);
      if (act === 'spin' || act === 'hesi') chance = clamp((near - 3) / 9, 0, 0.3);
      if (o.act === 'steal') chance += 0.35;
      if (chance > 0) chance += 0.12 * (p.combo - 1);
      if (o.safe <= 0 && Math.random() < chance) { this.begin(o, 'stun'); o.vx *= 0.4; o.vz *= 0.4; o.safe = 5; this.ev('ankle', { i: o.i, by: p.i }); }
      else o.slow = Math.max(o.slow, act === 'hesi' ? 0.22 : 0.16);
    }
  }

  passTarget(p) {
    const c = p.cmd, m = hyp(c.x, c.z); let best = null, sc = -1e9;
    for (const o of this.mates(p)) {
      if (o.act === 'stun') continue;
      const dx = o.x - p.x, dz = o.z - p.z, d = hyp(dx, dz) || 1, [, open] = this.nearestFoe(o);
      const s = m > 0.2 ? (dx * c.x + dz * c.z) / d / m * 4 + Math.min(open, 2) * 0.3 : Math.min(open, 4) - this.laneRisk(p, o) * 2;
      if (s > sc) { sc = s; best = o; }
    }
    return best;
  }
  laneRisk(p, o) {
    const dx = o.x - p.x, dz = o.z - p.z, L = dx * dx + dz * dz || 1; let r = 0;
    for (const e of this.foes(p)) { const u = clamp(((e.x - p.x) * dx + (e.z - p.z) * dz) / L, 0, 1); if (u > 0.06) r = Math.max(r, clamp(1.3 - hyp(p.x + dx * u - e.x, p.z + dz * u - e.z), 0, 1)); }
    return r;
  }
  startPass(p, to = this.passTarget(p)) {
    if (!to) return;
    const b = this.ball, at = this.handAt(p); at.y = Math.max(at.y, 1.35);
    const d0 = hyp(to.x - p.x, to.z - p.z), rd = hoopDist(to), run = rd > 0.1 ? -(to.vx * to.x + to.vz * to.z) / rd : 0;
    const oop = rd < 4.4 && rd > 1 && run > 2.6 && to.z > 0 && d0 > 2.4 && to.y === 0 && !BUSY.has(to.act) && this.cleared && to.st > 12;
    let T, tx, tz, ty;
    if (oop) {
      const a = clamp(Math.atan2(to.x, Math.max(0.1, to.z)), -1.2, 1.2);
      T = clamp(rd / 6.4 + 0.28, 0.66, 0.95); tx = Math.sin(a) * 0.55; tz = Math.cos(a) * 0.55; ty = 3.3;
      this.begin(to, 'oop'); to.T = T; to.vx = (tx - to.x) / T; to.vz = (tz - to.z) / T; to.st -= 12;
    } else {
      T = clamp(d0 / TUNE.passSpeed, 0.14, 0.8); tx = to.x + to.vx * T * 0.9; tz = to.z + to.vz * T * 0.9; ty = 1.25;
      tx = clamp(tx, -COURT.halfW + 0.3, COURT.halfW - 0.3); tz = clamp(tz, COURT.back, COURT.front);
    }
    Object.assign(b, at, { vx: (tx - at.x) / T, vz: (tz - at.z) / T, vy: (ty - at.y + 0.5 * G * T * T) / T, state: 'pass', t: 0, T, to: to.i, passer: p.i, passAt: this.time, holder: -1, oop, tried: [], by: p.i });
    p.throwT = 0.28; p.face = faceTo(to.x - p.x, to.z - p.z);
    this.ev('pass', { i: p.i, to: to.i, oop });
    this.autoControl(false);
  }

  // ---------- Một nhịp mô phỏng ----------
  step(dt = STEP) {
    this.time += dt; this.stateT += dt;
    if (this.state === 'over') { this.physics(dt); this.motion(dt, true); return; }
    this.readHumans();
    if (this.state === 'check') {
      this.motion(dt, true); Object.assign(this.ball, this.handAt(this.players[this.ball.holder]));
      if (this.stateT > 0.95) { this.state = 'live'; this.ev('live'); }
      return;
    }
    if (this.think && !this.practice) for (const p of this.players) if (p.human < 0) this.think(this, p, dt);
    const live = this.state === 'live';
    if (live) for (const p of this.players) this.act(p);
    this.motion(dt, false);
    this.physics(dt);
    if (live) this.rules(dt);
    else if (this.stateT > 1.55) this.setup(this.next);
    for (const p of this.players) { const c = p.cmd; c.shootP = c.passP = c.moveP = c.screenP = false; }
  }

  readHumans() {
    for (const h of this.humans) {
      if (h.off) continue;
      const n = h.in, l = h.last;
      if (n.swapN !== l.swapN && !h.locked && this.offense !== h.team && this.size > 1) {
        const b = this.ball; let to = this.nearestTo(h.team, b.x * 0.9, b.z * 0.9, h.p); this.give(h, to); this.ev('swap', { i: to });
      }
      const c = this.players[h.p].cmd;
      c.x = n.x; c.z = n.z; const m = hyp(c.x, c.z); if (m > 1) { c.x /= m; c.z /= m; }
      c.sprint = n.sprint; c.guard = n.guard; c.shoot = n.shoot; c.held = n.held;
      c.shootP = n.shootN !== l.shootN; c.passP = n.passN !== l.passN; c.moveP = n.moveN !== l.moveN; c.screenP = n.screenN !== l.screenN;
      Object.assign(l, n);
    }
  }

  act(p) {
    const c = p.cmd, b = this.ball, has = b.state === 'held' && b.holder === p.i, T = TUNE;
    if (c.screenP && p.team === this.offense) { this.screen[p.team] = this.time + 5; this.ev('screen', { i: p.i }); }
    if (has) {
      if (p.act === 'shot') {
        const t = p.t;
        // held là thời gian giữ phím do chính máy người chơi đo, nên trễ mạng không làm lệch nhịp ném
        const up = !c.shoot && !c.shootP, hold = up ? (c.held ?? t) : null;
        if (up && p.held === null) { p.held = hold; if (hold < T.fake) { if (p.y <= 0) { this.begin(p, 'fake'); this.ev('fake', { i: p.i }); } else { this.release(p, -0.2); } return; } }
        if (p.held !== null && t >= Math.max(T.gather + 0.05, p.held - 0.02)) this.release(p, p.held - T.ideal);
        else if (t > T.ideal + T.late) this.release(p, T.late);
        return;
      }
      if (p.act === 'layup' && !p.done && p.t >= T.layup) { this.release(p, 0); return; }
      if (p.act === 'dunk' && !p.done && p.t >= T.dunk) { if (hoopDist(p) > 0.95) { p.act = 'layup'; this.release(p, 0); } else this.slam(p); return; }
      if (BUSY.has(p.act) && p.act !== 'fake') return;
      if (c.shootP && !(p.act === 'spin' && p.t < 0.18)) { this.startShot(p); return; }
      if (p.act === 'fake') { if (p.t < 0.16) return; }
      if (c.passP && this.size > 1) { p.act = ''; this.startPass(p); return; }
      if (c.moveP && (!MOVES[p.act] || p.t > MOVES[p.act] * 0.7)) this.startMove(p);
      return;
    }
    if (BUSY.has(p.act) || MOVES[p.act]) return;
    if (c.shootP) { this.begin(p, 'jump'); p.st -= 5; return; }
    if (c.passP) {
      if (p.team === this.offense && b.state === 'held') { p.wantBall = this.time + 1.2; this.ev('call', { i: p.i }); }
      else if (p.team !== this.offense) { this.begin(p, 'steal'); p.st -= 5; }
    }
  }

  slam(p) {
    const b = this.ball, c = p.contest = this.contestOn(p);
    p.done = true; p.stat.fga++;
    const block = c > 0.55 && Math.random() < (c - 0.45) * 0.7;
    Object.assign(b, { state: 'shot', shooter: p.i, holder: -1, two: false, t: 0, T: 0.05, by: p.i, live: true, touched: false, missed: false, x: 0, z: 0, y: HOOP.y + 0.14, vx: 0, vz: 0, vy: -6.5 });
    if (block) { const a = Math.random() * 6.28; Object.assign(b, { x: 0.3 * Math.sin(p.face), z: 0.36, y: 3.3, vx: Math.cos(a) * 2, vz: 1.5 + Math.random() * 2, vy: 3.2, touched: true, state: 'loose' }); this.ev('rim', { v: 6 }); p.streak = 0; }
    this.ev('dunk', { i: p.i, in: !block, c, oop: !!p.oop });
    p.oop = false;
  }

  motion(dt, frozen) {
    const T = TUNE, b = this.ball;
    for (const p of this.players) {
      if (this.practice && p.team) continue;
      p.t += dt; p.burst -= dt; p.slow -= dt; p.safe -= dt; p.comboT -= dt; if (p.throwT > 0) p.throwT -= dt;
      const c = p.cmd, has = b.state === 'held' && b.holder === p.i;
      let max = has ? T.ballRun : T.run, tx = c.x, tz = c.z, acc = T.accel, free = !BUSY.has(p.act) && !MOVES[p.act];
      if (p.act === 'fake' || p.act === 'steal') { free = true; max *= 0.35; }
      if (MOVES[p.act] && p.t > MOVES[p.act]) { p.burst = 0.5; p.act = ''; p.hand = p.lastMove === 'cross' ? p.side : p.hand; free = true; }
      if (p.act === 'fake' && p.t > 0.3) p.act = '';
      if (p.act === 'steal' && p.t > 0.42) p.act = '';
      if (p.act === 'stun' && p.t > T.ankle) p.act = '';
      if (p.act === 'land' && p.t > 0.13) p.act = '';
      const moving = hyp(tx, tz) > 0.1, sprint = c.sprint && moving && p.st > 4 && free;
      if (sprint) { max = has ? T.ballSprint : T.sprint; p.st -= 13 * dt; } else p.st = Math.min(100, p.st + (moving ? 9 : 16) * dt);
      p.st = Math.max(0, p.st);
      const foe = p.team !== this.offense;
      if (c.guard && foe && !sprint) max = T.guard;
      if (p.burst > 0 && has) max *= 1.16;
      if (p.slow > 0) max *= 0.45;
      if (frozen) { free = true; tx = tz = 0; }
      if (free) {
        let wx = tx * max, wz = tz * max;
        if (foe && c.guard && p.human >= 0 && this.offense !== p.team) [wx, wz] = this.stick(p, wx, wz, max);
        const dx = wx - p.vx, dz = wz - p.vz, d = hyp(dx, dz), lim = (moving ? acc : T.stop) * dt;
        const k = d > lim ? lim / d : 1; p.vx += dx * k; p.vz += dz * k;
      } else if (p.act === 'stun') { p.vx *= 1 - 5 * dt; p.vz *= 1 - 5 * dt; }
      else if (p.act === 'step' && p.t > 0.2) { p.vx *= 1 - 14 * dt; p.vz *= 1 - 14 * dt; }
      else if (p.act === 'shot' && p.y <= 0) { p.vx *= 1 - 7 * dt; p.vz *= 1 - 7 * dt; }

      if ((p.act === 'dunk' || p.act === 'layup') && !p.done && p.spot && has) this.glide(p);
      // Bật nhảy
      const takeoff = { shot: T.gather, layup: 0.14, dunk: 0.14, jump: T.jumpWait, oop: (p.T || 1) - 0.46 }[p.act];
      if (takeoff !== undefined && !p.up && p.t >= takeoff) { p.up = true; this.jump(p, { shot: T.shotVy, layup: T.layupVy, jump: T.jumpVy }[p.act] || T.dunkVy); if (p.act === 'jump') { p.vx *= 0.75; p.vz *= 0.75; } }
      if (p.y > 0) {
        if (p.act === 'dunk' && p.done && p.t < T.dunk + 0.28) { p.vy = 0; p.vx *= 0.8; p.vz *= 0.8; }   // đu vành
        else { p.vy -= T.playerG * dt; p.y += p.vy * dt; }
        if (p.y <= 0) { p.y = 0; p.vy = 0; p.up = false; if (p.act !== 'stun') { const keep = has && !p.done && (p.act === 'shot' || p.act === 'layup' || p.act === 'dunk'); if (!keep) this.begin(p, 'land'); } p.vx *= 0.5; p.vz *= 0.5; this.ev('step', { i: p.i, v: 1 }); }
      } else if (takeoff === undefined) p.up = false;

      p.x += p.vx * dt; p.z += p.vz * dt;
      const lx = COURT.halfW - 0.25, x = clamp(p.x, -lx, lx), z = clamp(p.z, COURT.back, COURT.front - 0.25);
      if (x !== p.x) { p.x = x; p.vx = 0; } if (z !== p.z) { p.z = z; p.vz = 0; }

      // Hướng mặt
      const sp = hyp(p.vx, p.vz); let want = p.face;
      const h = this.players[this.offense === p.team ? p.i : b.holder >= 0 ? b.holder : p.i];
      if (has && (p.act === 'shot' || p.act === 'layup' || p.act === 'dunk')) want = faceTo(-p.x, -p.z);
      else if (p.act === 'spin') { p.face += p.side * -dt * 6.2832 / MOVES.spin; continue; }
      else if (p.act === 'cross' || p.act === 'step' || p.act === 'hesi') want = faceTo(-p.x, -p.z);
      else if (foe && h !== p && hyp(h.x - p.x, h.z - p.z) < 4 && !sprint) want = faceTo(h.x - p.x, h.z - p.z);
      else if (sp > 1.2) want = faceTo(p.vx, p.vz);
      else if (has) want = faceTo(-p.x, -p.z);
      else want = faceTo(b.x - p.x, b.z - p.z);
      let da = (want - p.face) % 6.2832; if (da > 3.1416) da -= 6.2832; if (da < -3.1416) da += 6.2832;
      p.face += da * (1 - Math.exp(-dt * 13));
      const before = p.dr;
      p.dr += dt * (1.75 + sp * 0.16);
      if (has && !frozen && !BUSY.has(p.act) && Math.floor(before + 0.5) !== Math.floor(p.dr + 0.5)) this.ev('dribble', { i: p.i });
      if (has && free && Math.abs(c.x) + Math.abs(c.z) > 0.2 && p.act === '') {      // che bóng: tự chuyển tay ra phía xa người kèm
        const [o, k] = this.nearestFoe(p); if (k < 1.7) { const [rx, rz] = rightOf(p.face), s = (o.x - p.x) * rx + (o.z - p.z) * rz; if (Math.abs(s) > 0.45 && Math.sign(s) === p.hand && p.dr % 1 < 0.1) p.hand = -p.hand; }
      }
    }
    // Va chạm thân người: chắn đường và screen hoạt động nhờ đây
    for (let a = 0; a < this.players.length; a++) for (let c = a + 1; c < this.players.length; c++) {
      const p = this.players[a], q = this.players[c], dx = q.x - p.x, dz = q.z - p.z, d = hyp(dx, dz) || 0.001;
      if (Math.abs(p.y - q.y) > 0.5 || p.act === 'dunk' && p.y > 0.15 || q.act === 'dunk' && q.y > 0.15) continue;
      const wide = (o) => (o.cmd.guard && o.team !== this.offense ? 0.43 : o.setScreen ? 0.46 : 0.37) * (o.act === 'spin' || o.act === 'stun' ? 0.7 : 1), r = wide(p) + wide(q);
      if (d >= r) continue;
      const mass = (o) => (o.setScreen ? 30 : o.act === 'stun' ? 0.6 : o.team !== this.offense && hyp(o.vx, o.vz) < 2 ? 2.2 : 1), mp = mass(p), mq = mass(q);
      const nx = dx / d, nz = dz / d, push = r - d, kp = mq / (mp + mq), kq = 1 - kp;
      p.x -= nx * push * kp; p.z -= nz * push * kp; q.x += nx * push * kq; q.z += nz * push * kq;
      const rel = (q.vx - p.vx) * nx + (q.vz - p.vz) * nz;
      if (rel < 0) { p.vx += nx * rel * kp; p.vz += nz * rel * kp; q.vx -= nx * rel * kq; q.vz -= nz * rel * kq; if (rel < -4.5) this.ev('bump', { i: p.i }); }
    }
  }

  /** Giữ phím kèm: kéo nhẹ hậu vệ về chỗ đứng giữa người cầm bóng và rổ. */
  stick(p, wx, wz, max) {
    const h = this.holder(); if (!h || h.team === p.team) return [wx, wz];
    if (hyp(h.x - p.x, h.z - p.z) > 3.2) return [wx, wz];
    const d = hoopDist(h) || 1, gx = h.x - h.x / d * 1.05, gz = h.z - h.z / d * 1.05;
    let ax = (gx - p.x) * 7 + h.vx * 0.8, az = (gz - p.z) * 7 + h.vz * 0.8; const a = hyp(ax, az); if (a > max) { ax *= max / a; az *= max / a; }
    const k = hyp(wx, wz) > 0.5 ? 0.5 : 0.8;
    return [wx * (1 - k) + ax * k, wz * (1 - k) + az * k];
  }

  physics(dt) {
    const b = this.ball; b.t += dt;
    if (b.state === 'held') { Object.assign(b, this.handAt(this.players[b.holder])); if (this.state === 'live') this.defend(); return; }
    if (b.state === 'pass') { b.vy -= G * dt; b.x += b.vx * dt; b.y = Math.max(BALL_R, b.y + b.vy * dt); b.z += b.vz * dt; this.passing(); return; }
    const n = 4;
    for (let i = 0; i < n; i++) {
      const y0 = b.y;
      stepBall(b, dt / n, (k, v) => {
        if (k === 'floor') { this.ev('bounce', { v }); if (b.state === 'shot') this.miss(); b.floor = true; return; }
        this.ev(k, { v }); this.pred = null;
        if (b.state === 'shot') { if (!b.touched) b.touched = true; }
      });
      if (b.live && y0 >= HOOP.y && b.y < HOOP.y && b.shooter >= 0 && hyp(b.x, b.z) < HOOP.r) this.basket();
    }
    if (this.state !== 'live') return;
    this.blocking();
    if (b.state === 'shot' && b.touched && b.y < 2.75) this.miss();
    if (b.state === 'loose' || (b.state === 'shot' && b.touched)) this.scramble();
  }
  miss() {
    const b = this.ball; b.state = 'loose'; const s = this.players[b.shooter]; if (s && !b.missed) { b.missed = true; s.streak = 0; }
  }

  basket() {
    const b = this.ball, p = this.players[b.shooter], pts = b.two ? 2 : 1;
    b.live = false; if (this.state !== 'live') return;
    this.score[p.team] += pts; p.stat.pts += pts; p.stat.fgm++; p.streak++;
    const a = b.passer >= 0 && b.passer !== p.i && this.players[b.passer].team === p.team && this.time - b.passAt < 4 ? b.passer : -1;
    if (a >= 0) this.players[a].stat.ast++;
    this.ev('score', { i: p.i, team: p.team, pts, ast: a, clean: !b.touched, hot: p.streak >= 2 });
    this.stateT = 0; this.next = 1 - p.team; this.scorer = p.i;
    if (this.score[p.team] >= this.target && !this.practice) { this.state = 'over'; this.winner = p.team; this.ev('over', { team: p.team }); } else this.state = 'score';
  }

  /** Chắn bóng trên không và cướp bóng khi người kia đang giữ. */
  defend() {
    const b = this.ball, h = this.players[b.holder];
    for (const o of this.foes(h)) {
      const dx = b.x - o.x, dz = b.z - o.z, d = hyp(dx, dz);
      if (o.y > 0.25 && h.y > 0.05 && (h.act === 'shot' || h.act === 'layup' || h.act === 'dunk') && h.t > 0.2) { if (this.tryBlock(o, h, d)) return; }
      if (o.act === 'steal' && !o.done && o.t > 0.09) {
        o.done = true;
        if (d > 1.08 || h.act === 'spin' || h.y > 0) { o.slow = 0.3; continue; }
        // Bóng đang rời tay (gần sàn) hoặc đang đổi tay thì dễ bị cướp
        const open = clamp((1 - b.y) / 0.75, 0, 1), k = (0.07 + 0.4 * open + (h.act === 'cross' ? 0.18 : 0) + (h.act === 'fake' || h.act === 'hesi' ? 0.08 : 0)) * clamp(1.35 - d * 0.7, 0.35, 1);
        if (Math.random() < k) {
          if (Math.random() < 0.5) this.take(o, 'steal');
          else { this.ev('poke', { i: o.i }); o.stat.stl++; this.loose(dx * 2 - h.vx * 0.2 + gauss(), 1.6, dz * 2 + 1.6 + gauss()); b.by = o.i; b.shooter = -1; }
          return;
        }
        o.slow = 0.34;
      }
    }
  }
  tryBlock(o, s, d) {
    const b = this.ball, reach = o.y + 2.08;
    if (d > 0.6 || b.y > reach || o.blocked === s.stat.fga + s.i * 1000) return false;
    o.blocked = s.stat.fga + s.i * 1000;
    const p = clamp(1.12 - d * 1.25, 0.12, 0.8) * (s.act === 'dunk' ? 0.55 : 1);
    if (Math.random() > p) return false;
    o.stat.blk++; if (b.state === 'held') { s.stat.fga++; s.done = true; }
    const [fx, fz] = forward(o.face), v = 1.6 + Math.random() * 2.4;
    const keep = b.passer, at = b.passAt; this.loose(fx * v + gauss() * 0.8, 1.2 + Math.random() * 1.6, fz * v + gauss() * 0.8); b.passer = keep; b.passAt = at;
    b.by = o.i; b.shooter = -1; s.streak = 0;
    this.ev('block', { i: o.i, on: s.i });
    return true;
  }
  blocking() {
    const b = this.ball; if (b.state !== 'shot' || b.touched || b.t > 0.16 || b.shooter < 0) return;
    const s = this.players[b.shooter]; for (const o of this.foes(s)) if (o.y > 0.25 && this.tryBlock(o, s, hyp(b.x - o.x, b.z - o.z))) return;
  }

  passing() {
    const b = this.ball, to = this.players[b.to];
    for (const o of this.foes(to)) {
      if (b.t < 0.07 || b.tried.includes(o.i) || o.act === 'stun') continue;
      const d = hyp(b.x - o.x, b.z - o.z); if (d > 0.62 || b.y > o.y + (o.y > 0 ? 2.35 : 2.0)) continue;
      b.tried.push(o.i);
      if (Math.random() < (o.act === 'steal' ? 0.95 : o.y > 0 ? 0.8 : b.oop ? 0.3 : 0.42)) {
        if (to.act === 'oop') to.act = to.y > 0 ? 'jump' : '';
        if (Math.random() < 0.55) { this.take(o, 'steal'); return; }
        this.ev('poke', { i: o.i }); o.stat.stl++; this.loose(b.vx * 0.25 + gauss() * 1.5, 2, b.vz * 0.25 + gauss() * 1.5); b.by = o.i; b.shooter = -1; return;
      }
    }
    if (b.t < b.T) return;
    if (hyp(to.x - b.x, to.z - b.z) < 1.3 && to.act !== 'stun') {
      const oop = b.oop && to.act === 'oop'; this.take(to, 'pass');
      if (oop) { to.act = 'dunk'; to.spot = null; to.t = TUNE.dunk - 0.07; to.done = false; to.oop = true; to.up = true; to.face = faceTo(-to.x, -to.z); this.ev('oopcatch', { i: to.i }); }
      else { to.dr = 0; this.ev('catch', { i: to.i }); }
    } else { if (to.act === 'oop') to.act = to.y > 0 ? 'jump' : ''; b.shooter = -1; this.loose(b.vx * 0.6, Math.min(0, b.vy), b.vz * 0.6); }
  }

  scramble() {
    const b = this.ball; if (b.y > 2.6 && hyp(b.x, b.z) < 0.4 && b.live && b.shooter >= 0) return;   // còn có thể vào rổ
    if (b.t < 0.1) return;
    let best = null, bd = 1e9;
    for (const p of this.players) {
      if (p.act === 'stun' || p.act === 'shot' || p.act === 'layup' || (p.act === 'dunk' && p.y > 0.4)) continue;
      const d = hyp(p.x - b.x, p.z - b.z), air = p.y > 0.05, top = p.y + (air ? 2.36 : 1.95);
      if (b.y > top || d > (air ? 0.78 : 0.62)) continue;
      const s = d - p.y * 0.35 + Math.random() * 0.12; if (s < bd) { bd = s; best = p; }
    }
    if (!best) return;
    this.take(best, b.missed || b.touched ? 'reb' : 'loose'); b.missed = false; b.shooter = -1;
  }

  /** Chỗ bóng bật ra sẽ rơi xuống tầm với, để đánh dấu trên sàn và cho máy đi tranh. */
  landing() {
    const b = this.ball; if (b.state !== 'loose' && b.state !== 'shot') return null;
    if (this.pred) return this.pred;
    const c = { ...b }; let t = 0;
    for (; t < 3; t += 1 / 120) { stepBall(c, 1 / 120); if (c.vy < 0 && c.y < 2.3 && (hyp(c.x, c.z) > 0.3 || c.y < 2)) break; }
    return (this.pred = { x: c.x, z: c.z, at: this.time + t });
  }

  rules(dt) {
    if (this.state !== 'live') return;
    const b = this.ball;
    if (this.practice) { this.clock = CLOCK; this.cleared = true; }
    if (b.state === 'held' && !this.cleared) { const h = this.players[b.holder]; if (isTwo(h.x, h.z)) { this.cleared = true; this.ev('cleared', { i: h.i }); } }
    if (b.state !== 'shot') this.clock -= dt;
    if (b.state === 'loose' && (Math.abs(b.x) > COURT.halfW + 0.3 || b.z > COURT.front + 0.4 || b.z < -1.9)) { this.dead(1 - this.players[b.by].team, 'out'); return; }
    if (this.clock <= 0 && (b.state === 'held' || b.state === 'pass')) {
      const h = b.state === 'held' ? this.players[b.holder] : null;
      if (h && (h.act === 'shot' || h.act === 'layup' || h.act === 'dunk')) { this.clock = 0.001; return; }
      this.dead(1 - this.offense, 'clock');
    }
    if (this.clock < -4) this.dead(1 - this.offense, 'clock');
  }
  dead(team, why) { this.next = team; this.state = 'score'; this.stateT = 0.3; this.scorer = -1; if (this.ball.state !== 'loose') this.loose(0, 0, 0); this.ball.live = false; this.ev('dead', { why, team }); }
}
