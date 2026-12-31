// Luật chơi và vật lý. Không đụng tới Three.js hay DOM nên chạy thử riêng được.
// Trục: x ngang sân, y lên trên, z dọc sân. Lưới ở z = 0. Người 1 ở z > 0.

export const COURT = {
  halfL: 6.7, halfW: 2.59, halfWD: 3.05, netY: 1.524, netPostY: 1.55,
  shortService: 1.98, doublesLong: 5.94,
};
export const G = 9.81;
export const VT = 6.8;            // vận tốc rơi giới hạn của quả cầu, m/s
export const DT = 1 / 240;
export const REACH = 1.5;         // tầm với tính từ vai, gồm cả vợt
const SHOULDER = 1.45;
const SWING_TIME = 0.3;           // vung sớm nhất 0,3 giây trước khi chạm cầu
const WINDUP = 0.06;
export const RUN_SPEED = 5.8;
const POINT_TIME = 1.1;           // nghỉ sau mỗi điểm, giây trong trận
export const TEMPO = 1;           // tốc độ trận giữa hai người; đấu máy thì theo LEVELS trong ai.js

export const RULES = {
  nhanh: { target: 7, cap: 11, games: 1, label: 'Nhanh: 1 ván 7 điểm' },
  bwf15: { target: 15, cap: 21, games: 3, label: 'Luật BWF từ 4/1/2027: 3 ván 15 điểm' },
  bwf21: { target: 21, cap: 30, games: 3, label: 'Luật 21 điểm: 3 ván' },
};

/** Đội của người số i: 0 và 2 một đội, 1 và 3 một đội. Đánh đơn chỉ có người 0 và 1. */
export const teamOf = (i) => i % 2;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 0.75; // khoảng -2..2

/** Một bước bay: trọng lực và lực cản tỉ lệ bình phương vận tốc. */
export function stepShuttle(s, dt = DT) {
  const k = G * Math.hypot(s.vx, s.vy, s.vz) / (VT * VT) * dt;
  s.vx -= s.vx * k;
  s.vy -= s.vy * k + G * dt;
  s.vz -= s.vz * k;
  s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
}

/** Bay trong mặt phẳng đứng: quãng đường tới đất và độ cao khi qua lưới. */
function flight(speed, angle, y0, dNet) {
  const s = { x: 0, y: y0, z: 0, vx: speed * Math.cos(angle), vy: speed * Math.sin(angle), vz: 0 };
  let yNet = -1, t = 0;
  while (s.y > 0 && t < 6) {
    const px = s.x, py = s.y;
    stepShuttle(s); t += DT;
    if (yNet < 0 && px < dNet && s.x >= dNet) yNet = py + (s.y - py) * (dNet - px) / (s.x - px);
  }
  return { d: s.x, yNet, t };
}

function speedFor(angle, y0, dist, dNet) {
  let lo = 1, hi = 130;
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2;
    if (flight(mid, angle, y0, dNet).d < dist) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Tìm vận tốc đầu để cầu từ `from` rơi đúng `target` mà vẫn qua lưới. */
export function solveShot(from, target, { angle, speed = null, margin = 0.1 }) {
  const dx = target.x - from.x, dz = target.z - from.z;
  const dist = Math.hypot(dx, dz) || 0.01;
  const dNet = Math.abs(from.z) * dist / (Math.abs(dz) || 0.01);
  const need = COURT.netPostY + margin;
  const rad = Math.PI / 180;
  let v, a;
  if (speed === null) {
    for (let deg = angle; ; deg += 3) {
      a = deg * rad;
      v = speedFor(a, from.y, dist, dNet);
      if (deg >= 80 || flight(v, a, from.y, dNet).yNet >= need) break;
    }
  } else {
    // Đập: giữ tốc độ, tìm góc. Đập quá dài thì giảm lực.
    for (v = speed; ; v *= 0.92) {
      let lo = -60 * rad, hi = 25 * rad;
      for (let i = 0; i < 20; i++) {
        const mid = (lo + hi) / 2;
        if (flight(v, mid, from.y, dNet).d < dist) lo = mid; else hi = mid;
      }
      a = (lo + hi) / 2;
      let f = flight(v, a, from.y, dNet);
      while (f.yNet < need && a < 40 * rad) { a += 0.5 * rad; f = flight(v, a, from.y, dNet); }
      const landZ = Math.abs(from.z + dz / dist * f.d);
      if (landZ < COURT.halfL - 0.3 || v < 14) break;
    }
  }
  const h = v * Math.cos(a);
  return { vx: h * dx / dist, vy: v * Math.sin(a), vz: h * dz / dist };
}

function makePlayer(i) {
  return {
    i, side: teamOf(i) === 0 ? 1 : -1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
    stam: 1, swing: null, recover: 0, inReach: 0,
    input: { mx: 0, mz: 0, jump: false },
    speedMul: 1, smashMul: 1, quality: null,   // máy tự đặt ba số này
    stats: { winners: 0, errors: 0, topSmash: 0, smashes: 0 },
  };
}

export class Match {
  /**
   * doubles: đánh đôi, 4 người. me: số của người ngồi máy này khi chơi online (-1: không online).
   * owners[i]: máy của ai quyết phần của người i. Máy của chủ phòng quyết cả những chỗ do máy đánh.
   * Tỉ số, số ván, winner, lastWinner tính theo đội; server và lastHitter là số của người.
   */
  constructor({ rules = 'bwf15', practice = false, doubles = false, me = -1, owners = [0, 1, 2, 3], first = -1 } = {}) {
    this.online = me >= 0; this.me = me; this.owners = owners;
    this.lag = () => 0;             // trễ khứ hồi tới máy của ai đó, giây trong trận
    this.flyRate = 1; this.flyAcc = 0; this.waiting = false;
    this.rules = RULES[rules];
    this.practice = practice;
    this.doubles = doubles;
    this.halfW = doubles ? COURT.halfWD : COURT.halfW;
    this.players = (doubles ? [0, 1, 2, 3] : [0, 1]).map(makePlayer);
    this.court = [[0, 2], [1, 3]];  // mỗi đội: ai đứng ô phải, ai đứng ô trái
    this.taker = [0, 1];            // mỗi đội: ai đỡ quả đang bay tới
    this.score = [0, 0];
    this.games = [0, 0];
    this.history = [];
    this.server = practice ? 1 : first >= 0 ? first : (Math.random() < 0.5 ? 0 : 1);
    this.shuttle = { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0 };
    this.time = 0;
    this.stateT = 0;
    this.rally = 0;
    this.longest = 0;
    this.trajId = 0;
    this.lastHitter = -1;
    this.netTouched = false;
    this.winner = -1;
    this.events = [];
    this.players.forEach((p) => { const s = this.spot(p.i); p.x = s.x; p.z = s.z; });
    this.setState('walk');
  }

  /** Máy này có quyết phần của người i không. */
  mine(i) { return !this.online || this.owners[i] === this.me; }
  team(t) { return this.players.filter((p) => teamOf(p.i) === t); }
  canHit(i) {
    return this.lastHitter >= 0 && teamOf(this.lastHitter) !== teamOf(i) && (this.rally !== 1 || i === this.receiver());
  }

  setState(s) { this.state = s; this.stateT = 0; }
  emit(type, data = {}) { this.events.push({ type, ...data }); }

  even() { return this.score[teamOf(this.server)] % 2 === 0; }
  /** Người đỡ giao cầu: đứng ô chéo với người giao. */
  receiver() {
    const t = 1 - teamOf(this.server);
    return this.doubles ? this.court[t][this.even() ? 0 : 1] : t;
  }

  /** Chỗ đứng lúc giao cầu: điểm chẵn đứng ô phải, điểm lẻ đứng ô trái. */
  spot(i) {
    const sv = this.players[this.server], sx = sv.side * (this.even() ? 1 : -1), D = this.doubles;
    if (i === this.server) return { x: sx * 0.65, z: sv.side * 2.35 };
    if (teamOf(i) === teamOf(this.server)) return { x: -sx * 0.5, z: sv.side * 4.5 };
    if (i === this.receiver()) return { x: -sx * 1.1, z: -sv.side * (D ? 3.1 : 3.7) };
    return { x: sx * 1.1, z: -sv.side * 4.6 };
  }

  holdPos() {
    const p = this.players[this.server];
    return { x: p.x - p.side * 0.2, y: 1.08, z: p.z - p.side * 0.5 };
  }

  /** Người chơi bấm phím đánh. ax, az: hướng ngắm trên màn hình, -1..1. */
  press(i, shot, ax = 0, az = 0) {
    const p = this.players[i];
    if (this.state === 'serve') {
      if (i === this.server && this.stateT > 0.2) this.serve(p, shot, ax, az);
      return;
    }
    if (this.state !== 'rally' || p.swing || p.recover > 0 || !this.canHit(i)) return;
    p.swing = { shot, ax, az, age: 0 };
    this.emit('swing', { i, shot });
  }

  serve(p, shot, ax, az) {
    const tx = -p.side * (this.even() ? 1 : -1);      // ô chéo
    const wide = clamp(1.3 + ax * tx * 0.85, 0.35, this.halfW - 0.4);
    const q = p.quality ? p.quality() : 0.95;
    const spread = 0.08 + (1 - q) * 0.45;
    let depth, angle, margin;
    if (shot === 'clear') { depth = 6.2; angle = 50; margin = 0.5; }
    else if (shot === 'smash' || shot === 'drive') { depth = 5.9; angle = 38; margin = 0.4; }
    else { depth = 2.4; angle = 18; margin = 0.1; }
    if (this.doubles) depth = Math.min(depth, 5.45);  // giao đôi không được quá vạch dài trong
    Object.assign(this.shuttle, this.holdPos());
    const target = { x: tx * wide + gauss() * spread, z: -p.side * (depth + gauss() * spread) };
    Object.assign(this.shuttle, solveShot(this.shuttle, target, { angle, margin }));
    this.rally = 1;
    this.serveSign = tx;
    this.afterHit(p, 'serve', q, null);
    this.setState('rally');
  }

  shoulder(p) { return SHOULDER + p.y; }

  /** Cầu có nằm trong tầm vợt của p không. Người chơi khuỵu xuống được nửa mét. */
  canReach(p, s) {
    if (s.z * p.side < -0.05 || s.y < 0.12) return false;
    const top = this.shoulder(p), cy = clamp(s.y, top - 0.6, top);
    return Math.hypot(s.x - p.x, s.y - cy, s.z - p.z) <= REACH;
  }

  /** Lúc cầu vào tầm với nếu p đứng yên. Dùng cho vòng canh nhịp và tư thế vung. */
  estimate(p, horizon = 1.3, minT = 0) {
    const s = { ...this.shuttle };
    for (let t = 0; t < horizon; t += DT) {
      if (t >= minT && this.canReach(p, s)) return { t, x: s.x, y: s.y, z: s.z };
      stepShuttle(s);
      if (s.y <= 0) return null;
    }
    return null;
  }

  /** Đường bay còn lại tới khi chạm đất. */
  path() {
    const s = { ...this.shuttle }, out = [];
    for (let t = 0; t < 6 && s.y > 0; t += DT) {
      const pz = s.z;
      out.push({ t, x: s.x, y: s.y, z: s.z, vy: s.vy });
      stepShuttle(s);
      if (pz * s.z < 0 && s.y < COURT.netY) break;    // vướng lưới
    }
    return out;
  }

  doHit(p) {
    const s = this.shuttle, sw = p.swing;
    const depthNow = Math.abs(s.z);
    let q, timing = 'Hoàn hảo';
    if (p.quality) q = p.quality();
    else {
      const early = clamp((sw.age - 0.18) / 0.16, 0, 1);
      const late = clamp((p.inReach - 0.165) / 0.25, 0, 1);
      q = 1 - 0.6 * Math.max(early, late);
      if (q < 0.93) timing = early > late ? 'Hơi sớm' : 'Hơi muộn';
      if (q < 0.65) timing = early > late ? 'Quá sớm' : 'Quá muộn';
    }
    q *= 0.86 + 0.14 * p.stam;

    let shot = sw.shot;
    if (shot === 'smash' && s.y < 1.95) shot = s.y > 1.15 ? 'drive' : 'clear';
    const deep = clamp(sw.az * -p.side, -1, 1);       // +1: đánh sâu về phía đối thủ
    let tx = sw.ax * (this.halfW - 0.44), depth, opt;
    if (shot === 'clear') {
      depth = 6.05 + (deep > 0 ? deep * 0.25 : deep * 1.1);
      opt = { angle: s.y > 1.9 ? 34 : 47, margin: 0.4 };
    } else if (shot === 'drive') {
      depth = 5.0 + deep * 0.8;
      opt = { angle: 2, margin: 0.12 };
    } else if (shot === 'smash') {
      depth = 4.5 + deep * 1.1;
      const power = (43 + clamp(s.y - 2, 0, 1) * 13 + (p.y > 0.12 ? 6 : 0)) * (0.72 + 0.28 * q)
        * (0.8 + 0.2 * p.stam) * p.smashMul;
      opt = { angle: 0, speed: power, margin: 0.06 };
      p.stam = Math.max(0, p.stam - (p.y > 0.12 ? 0.13 : 0.09));
      p.stats.smashes++;
    } else if (depthNow < 3) {
      depth = 0.8 + (deep > 0 ? deep * 0.8 : 0); opt = { angle: 32, margin: 0.07 };
    } else {
      depth = 1.5 + (deep > 0 ? deep * 0.8 : deep * 0.4); opt = { angle: 2, margin: 0.08 };
    }
    const spread = 0.1 + (1 - q) * 1.15;
    tx += gauss() * spread * 0.7;
    depth = Math.max(0.35, depth + gauss() * spread * 0.7);
    const v = solveShot(s, { x: tx, z: -p.side * depth }, opt);
    // Đánh lệch nhịp thì góc vợt sai: cầu có thể rúc lưới hoặc bổng lên.
    const tilt = gauss() * Math.max(0, 0.9 - q) * 0.11;
    const h = Math.hypot(v.vx, v.vz), sp = Math.hypot(h, v.vy), a = Math.atan2(v.vy, h) + tilt;
    const nh = sp * Math.cos(a);
    s.vx = v.vx / h * nh; s.vz = v.vz / h * nh; s.vy = sp * Math.sin(a);
    this.rally++;
    this.afterHit(p, shot, q, p.quality ? null : timing);
  }

  afterHit(p, shot, q, timing, own = true) {
    const s = this.shuttle;
    const kmh = Math.round(Math.hypot(s.vx, s.vy, s.vz) * 3.6);
    if (shot === 'smash') p.stats.topSmash = Math.max(p.stats.topSmash, kmh);
    const prev = this.lastHitter < 0 ? null : this.lastHitter;
    this.lastHitter = p.i;
    this.lastShot = shot;
    this.netTouched = false;
    this.trajId++;
    this.hitTime = this.time;
    p.swing = null;
    p.recover = shot === 'smash' ? 0.3 : 0.2;
    this.players.forEach((o) => { o.inReach = 0; });
    this.waiting = false; this.flyRate = 1; this.flyAcc = 0;
    this.assign();
    this.flyRate = this.outgoingRate();
    this.emit('hit', { i: p.i, own, prev, n: this.rally, vx: s.vx, vy: s.vy, vz: s.vz, shot, q, timing, kmh, x: s.x, y: s.y, z: s.z, jump: p.y > 0.12 });
  }

  /** Chấm từng điểm trên đường cầu xem p đón ở đâu là tốt nhất. slack: giây còn dư khi chạy tới đó. */
  intercept(p, path = this.path()) {
    const v = RUN_SPEED * p.speedMul * (0.78 + 0.22 * p.stam) * 0.88;
    let best = null, score = -1e9;
    for (let k = 0; k < path.length; k += 4) {
      const c = path[k];
      if (c.z * p.side < 0.1 || c.y > 2.75 || c.y < 0.25) continue;
      const x = c.x, z = Math.max(0.5, c.z * p.side + (c.y > 1.8 ? 0.35 : 0.6)) * p.side;
      const need = Math.max(0, Math.hypot(x - p.x, z - p.z) - 0.75) / v + 0.12;
      const slack = c.t - need;
      const sc = slack >= 0 ? c.y * 1.1 - c.t * 0.5 : slack * 6 - 1;
      if (sc > score) { score = sc; best = { x, z, y: c.y, sx: c.x, sz: c.z, t: c.t, slack }; }
    }
    return best && { ...best, score };
  }

  /** Đánh đôi: chọn ai trong đội đón quả này, một lần cho mỗi đường bay để hai người không tranh nhau. */
  assign() {
    if (this.lastHitter < 0) return;
    const t = 1 - teamOf(this.lastHitter), pair = this.team(t);
    if (this.rally === 1 || pair.length < 2) { this.taker[t] = this.rally === 1 ? this.receiver() : pair[0].i; return; }
    const path = this.path(), [a, b] = pair.map((p) => this.intercept(p, path));
    const far = (p) => Math.hypot(p.x - this.shuttle.x, p.z - this.shuttle.z);
    const first = a && b ? (Math.abs(a.score - b.score) < 0.05 ? far(pair[0]) <= far(pair[1]) : a.score > b.score) : !b;
    this.taker[t] = pair[first ? 0 : 1].i;
  }

  movePlayer(p, dt) {
    let { mx, mz, jump } = p.input;
    let top = RUN_SPEED * p.speedMul * (0.78 + 0.22 * p.stam);
    if (this.state === 'walk' || this.state === 'serve') {
      const t = this.spot(p.i);
      mx = clamp((t.x - p.x) * 4, -1, 1); mz = clamp((t.z - p.z) * 4, -1, 1);
      top = 6; jump = false;
    } else if (this.state !== 'rally') { mx = mz = 0; jump = false; }
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    if (p.y > 0) {
      p.vy -= G * dt; p.y += p.vy * dt;
      if (p.y <= 0) { p.y = 0; p.vy = 0; this.emit('step', { i: p.i, hard: true }); }
    } else {
      if (p.swing) top *= 0.65;
      const f = 1 - Math.exp(-dt * (len > 0.05 ? 11 : 15));
      p.vx += (mx * top - p.vx) * f; p.vz += (mz * top - p.vz) * f;
      if (jump) { p.vy = 3.3; p.y = 0.001; p.stam = Math.max(0, p.stam - 0.03); }
    }
    const mate = this.doubles && this.players[(p.i + 2) % 4];
    if (mate && p.y === 0) {                          // hai người cùng đội không đứng chồng lên nhau
      const dx = p.x - mate.x, dz = p.z - mate.z, d = Math.hypot(dx, dz);
      if (d < 0.7) { const f = (0.7 - d) * 5 * dt / (d || 1); p.x += (dx || (p.i < 2 ? 0.1 : -0.1)) * f; p.z += dz * f; }
    }
    p.x = clamp(p.x + p.vx * dt, -3.9, 3.9);
    const z = clamp((p.z + p.vz * dt) * p.side, 0.45, 8.2);
    p.z = z * p.side;
    const run = Math.hypot(p.vx, p.vz) / RUN_SPEED;
    p.stam = clamp(p.stam + dt * (this.state === 'rally' ? 0.045 - 0.075 * run * run : 0.16), 0, 1);
  }

  step(dt = DT) {
    this.time += dt; this.stateT += dt;
    for (const p of this.players) {
      if (this.mine(p.i)) this.movePlayer(p, dt); else this.moveRemote(p, dt);
      p.recover = Math.max(0, p.recover - dt);
    }
    if (this.state === 'rally') this.stepRally(dt);
    else if (this.state === 'walk') {
      const ready = this.players.every((p) => { const t = this.spot(p.i); return Math.hypot(p.x - t.x, p.z - t.z) < 0.12; });
      if ((ready && this.stateT > 0.25) || this.stateT > 4) {
        this.rally = 0; this.lastHitter = -1;
        this.setState('serve'); this.emit('serveReady', { i: this.server });
      }
    } else if (this.state === 'point') {
      this.fall(dt);
      if (this.stateT > POINT_TIME) this.nextPoint();
    }
    if (this.state === 'walk' || this.state === 'serve') {
      Object.assign(this.shuttle, this.holdPos(), { vx: 0, vy: 0, vz: 0 });
    }
  }

  fall(dt) {
    const s = this.shuttle;
    if (s.y > 0.04) { stepShuttle(s, dt); s.y = Math.max(0.03, s.y); } else { s.vx = s.vy = s.vz = 0; }
  }

  /** Người ở máy kia: chạy tiếp theo vận tốc vừa nhận và kéo dần về đúng chỗ. */
  moveRemote(p, dt) {
    if (p.swing && (p.swing.age += dt) > SWING_TIME + 0.05) p.swing = null;
    const n = p.net;
    if (!n) return;
    n.age += dt;
    if (n.age < 0.25) { n.x += n.vx * dt; n.z += n.vz * dt; }
    if (n.y > 0) { n.vy -= G * dt; n.y = Math.max(0, n.y + n.vy * dt); }
    const f = 1 - Math.exp(-dt * 16);
    p.x += (n.x - p.x) * f; p.z += (n.z - p.z) * f;
    p.vx += (n.vx - p.vx) * f; p.vz += (n.vz - p.vz) * f;
    p.y = n.y;
  }

  /** Một bước bay kèm chạm lưới. Hai máy chạy cùng bước này nên đường cầu giống hệt nhau. */
  fly(dt) {
    const s = this.shuttle, pz = s.z, py = s.y, px = s.x;
    let bent = false;
    stepShuttle(s, dt);
    if (pz * s.z < 0 || (pz !== 0 && s.z === 0)) {
      const f = pz / (pz - s.z), y = py + (s.y - py) * f, x = px + (s.x - px) * f;
      if (Math.abs(x) < COURT.halfWD && y < COURT.netY + 0.02 && y > 0.75) {
        const from = Math.sign(pz);
        this.netTouched = true;
        this.trajId++; bent = true;
        if (y > COURT.netY - 0.035) {             // chạm mép băng trắng rồi lăn qua
          s.vz *= 0.22; s.vx *= 0.3; s.vy = 0.7; s.y = COURT.netY + 0.03;
          this.emit('net', { soft: true, x, y });
        } else {
          s.z = from * 0.05; s.x = x; s.y = y;
          s.vz = from * Math.min(1.2, Math.abs(s.vz) * 0.05); s.vx *= 0.1; s.vy = -0.4;
          this.emit('net', { soft: false, x, y });
        }
      }
    }
    if (bent) this.assign();
  }

  stepRally(dt) {
    const s = this.shuttle;
    let rate = this.flyRate;
    // Online: cầu sang sân bên kia, sắp chạm đất mà chưa nghe tin người ta đỡ thì rơi chậm lại, thay vì nằm sàn
    // rồi bật ngược lên khi tin tới. Chỉ ảnh hưởng màn hình máy này; máy bên sân cầu rơi vẫn phán điểm.
    const land = s.z >= 0 ? 0 : 1, to = this.taker[land];
    if (this.online && this.lastHitter >= 0 && teamOf(this.lastHitter) !== land && !this.judge(land) && s.vy < 0 && s.y < 1.4) {
      const k = clamp(this.lag(to) / 0.15, 0, 1);
      rate *= 1 - k * (1 - clamp(0.3 + s.y / 2, 0.3, 1));
    }
    this.flyAcc += rate;
    while (this.flyAcc >= 1) { this.flyAcc--; if (!this.waiting) this.fly(dt); }
    for (const p of this.players) {
      if (!this.mine(p.i)) continue;
      if (!this.canHit(p.i)) { p.swing = null; continue; }
      const inR = this.canReach(p, s);
      p.inReach = inR ? p.inReach + dt : 0;
      if (!p.swing) continue;
      p.swing.age += dt;
      if (inR && p.swing.age >= WINDUP) { this.doHit(p); break; }
      if (p.swing.age > SWING_TIME + 0.02) {
        p.swing = null; p.recover = 0.22; this.emit('whiff', { i: p.i });
      }
    }
    if (s.y <= 0.03 && !this.waiting) {
      // Online: cầu rơi bên sân nào thì máy bên đó phán, vì chỉ máy đó biết chắc có đỡ được không.
      // Đánh đôi mà hai người bên đó ngồi hai máy thì cả hai cùng báo "không đỡ được", server mới chốt điểm.
      const land = s.z >= 0 ? 0 : 1;
      if (this.judge(land) && this.judges(land).length < 2) this.landed();
      else {
        const { x, z } = s;
        if (this.judge(land)) this.emit('claim', this.verdict());
        this.waiting = true; s.x = x; s.z = z; s.y = 0.03; s.vx = s.vy = s.vz = 0;
      }
    }
  }

  judges(t) { return this.online ? [...new Set(this.team(t).map((p) => this.owners[p.i]))] : [-1]; }
  judge(t) { return !this.online || this.judges(t).includes(this.me); }

  landed() {
    const s = this.shuttle, v = this.verdict();
    s.vy = Math.abs(s.vy) * 0.18; s.vx *= 0.18; s.vz *= 0.18; s.y = 0.05;
    this.award(v);
  }

  /** Cầu vừa chạm đất: ai được điểm, vì sao. */
  verdict() {
    const s = this.shuttle, h = this.lastHitter, t = teamOf(h), hp = this.players[h];
    const r = 0.03;                                 // chạm vạch là trong sân
    let good = s.z * hp.side < 0 && Math.abs(s.x) <= this.halfW + r && Math.abs(s.z) <= COURT.halfL + r;
    let why = this.netTouched && s.z * hp.side > 0 ? 'Cầu không qua lưới' : 'Cầu ra ngoài';
    if (this.rally === 1 && good) {
      if (Math.abs(s.z) < COURT.shortService - r || s.x * this.serveSign < -r) { good = false; why = 'Giao cầu sai ô'; }
      else if (this.doubles && Math.abs(s.z) > COURT.doublesLong + r) { good = false; why = 'Giao cầu quá dài'; }
    }
    if (good) why = this.rally === 1 ? 'Giao cầu ăn điểm' : 'Cầu trong sân';
    return { w: good ? t : 1 - t, h, good, why, rally: this.rally, x: s.x, z: s.z };
  }

  award({ w, h, good, why, x, z }) {
    const { stats } = this.players[h];
    if (good) stats.winners++; else stats.errors++;
    this.waiting = false;
    this.longest = Math.max(this.longest, this.rally);
    this.lastWinner = w;
    this.players.forEach((p) => { p.swing = null; });
    if (!this.practice) this.score[w]++;
    this.emit('point', { w, h, why, good, rally: this.rally, x, z });
    this.setState('point');
  }

  /**
   * Online: cầu mình đánh đi bay chậm lại một chút trên máy mình, vừa đủ bù trễ mạng, để lúc cầu tới nơi
   * thì tin người kia đỡ cầu cũng vừa về. Người đỡ luôn thấy cầu bay đúng tốc độ thật.
   */
  outgoingRate() {
    const o = this.players[this.taker[1 - teamOf(this.lastHitter)]];
    if (this.mine(o.i)) return 1;
    // Người ngoài cuộc nghe tin cú đánh trước cũng đã trễ rồi, nên chỉ cần bù một nửa.
    const wait = this.lag(o.i) * (this.mine(this.lastHitter) ? 1 : 0.5), path = this.path();
    let t = path.length ? path[path.length - 1].t : 0.5;
    for (const c of path) if (c.z * o.side >= Math.abs(o.z) - 0.8 && c.y < 2.8) { t = c.t; break; }
    return clamp(t / (t + wait), 0.4, 1);
  }

  /**
   * Tin đã được server chốt: người h.i chạm cầu. Nếu máy này lỡ cho người của mình đánh cùng quả đó
   * (hai người cùng đội với tới một lúc) thì tin của server thắng.
   */
  remoteHit(h) {
    const p = this.players[h.i];
    if (!p || this.state === 'over') return;
    if (h.n === 1) {
      if (this.state === 'point') this.nextPoint();
      if (this.state === 'over' || this.server !== h.i || this.state === 'rally') return;
      this.serveSign = -p.side * (this.even() ? 1 : -1);
      this.setState('rally');
    } else {
      const clash = h.n === this.rally && this.lastHitter !== h.i && teamOf(this.lastHitter) === teamOf(h.i);
      if (this.state !== 'rally' || (!clash && h.n !== this.rally + 1)) return;
    }
    for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz']) this.shuttle[k] = h[k];
    if (h.shot === 'smash') p.stats.smashes++;
    this.rally = h.n;
    this.afterHit(p, h.shot, h.q, null, false);
  }

  /** Tin đã được server chốt: cầu chạm đất, kết quả thế này. */
  remotePoint(d) {
    if (this.state !== 'rally' || d.rally !== this.rally) return;
    Object.assign(this.shuttle, { x: d.x, y: 0.03, z: d.z, vx: 0, vy: 0, vz: 0 });
    this.award(d);
  }

  /** Trạng thái đủ để chơi tiếp sau khi rớt mạng; pha cầu dở dang thì đánh lại. */
  save() {
    if (this.state === 'point') this.nextPoint();
    const { server, court, score, games, history, longest, winner } = this;
    return { server, court, score, games, history, longest, winner, stats: this.players.map((p) => p.stats) };
  }

  load(d) {
    const { server, court, score, games, history, longest, winner } = d;
    Object.assign(this, { server, court: court.map((c) => [...c]), score: [...score], games: [...games], history: [...history], longest, winner });
    this.players.forEach((p, i) => { Object.assign(p.stats, d.stats[i] || {}); p.swing = null; p.recover = 0; });
    this.replay();
  }

  replay() {
    this.waiting = false; this.rally = 0; this.lastHitter = -1; this.trajId++;
    this.players.forEach((p) => { p.swing = null; });
    if (this.winner >= 0) { this.setState('over'); this.emit('over', { w: this.winner }); } else this.setState('walk');
  }

  gameWon(i) {
    const a = this.score[i], b = this.score[1 - i], { target, cap } = this.rules;
    return a >= cap || (a >= target && a - b >= 2);
  }

  nextPoint() {
    const w = this.lastWinner;
    if (this.practice) { this.server = 1; this.setState('walk'); return; }
    if (this.doubles && teamOf(this.server) === w) this.court[w].reverse();   // đang giao mà ăn điểm thì hai người đổi ô
    if (!this.doubles) this.server = w;
    else this.server = this.court[w][this.score[w] % 2 === 0 ? 0 : 1];
    if (this.gameWon(w)) {
      this.games[w]++;
      this.history.push([...this.score]);
      if (this.games[w] > this.rules.games / 2) {
        this.winner = w; this.setState('over'); this.emit('over', { w }); return;
      }
      this.emit('game', { w, score: [...this.score] });
      this.score = [0, 0];
      this.server = this.court[w][0];
      this.players.forEach((p) => { p.stam = 1; });
    }
    this.setState('walk');
  }
}
