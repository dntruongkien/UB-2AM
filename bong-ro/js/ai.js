// Máy: tấn công có cầm bóng, chạy chỗ, screen rồi lao rổ, kèm người, bọc lót, tranh bóng bật bảng.
import { hoopDist, isTwo, COURT, TUNE, MOVES } from './sim.js';

const hyp = Math.hypot, rnd = Math.random;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.2832 * rnd());

/** react: giây phản xạ. aim: độ lệch nhịp ném. bite: tỉ lệ nhảy theo động tác ném giả. steal: số lần thò tay mỗi giây. */
export const LEVELS = [
  { name: 'Dễ', react: 0.36, aim: 0.1, bite: 0.8, steal: 0.12, jump: 0.45, gap: 1.75, move: 0.35, speed: 0.86, help: 0.35 },
  { name: 'Vừa', react: 0.26, aim: 0.066, bite: 0.6, steal: 0.24, jump: 0.68, gap: 1.4, move: 0.65, speed: 0.95, help: 0.7 },
  { name: 'Khó', react: 0.19, aim: 0.042, bite: 0.4, steal: 0.36, jump: 0.85, gap: 1.15, move: 1, speed: 1, help: 1 },
];
const SPOTS = [[0, 7.5], [-5.7, 4.6], [5.7, 4.6], [-6.95, 0.7], [6.95, 0.7]];

function go(p, x, z, L, { sprint = false, stop = 0.12, k = 1 } = {}) {
  const dx = x - p.x, dz = z - p.z, d = hyp(dx, dz), c = p.cmd;
  if (d < stop) { c.x = c.z = 0; c.sprint = false; return d; }
  const s = Math.min(1, d / 0.5) * k * L.speed; c.x = dx / d * s; c.z = dz / d * s; c.sprint = sprint && d > 0.8; return d;
}

export function think(m, p, dt) {
  // Đồng đội của người chơi luôn đánh ở mức Vừa trở lên, để không kéo người chơi xuống
  const ally = m.humans.some((h) => h.team === p.team), L = LEVELS[m.levels ? m.levels[p.team] : ally ? Math.max(1, m.level) : m.level], a = p.ai, c = p.cmd;
  c.guard = false; c.sprint = false; p.setScreen = false;
  a.wait = (a.wait || 0) - dt;
  if (m.state !== 'live') { c.x = c.z = 0; c.shoot = false; return; }
  const b = m.ball, h = m.holder();
  if (h === p) { withBall(m, p, L, dt); return; }
  a.goal = null; c.shoot = false;
  if (b.state === 'loose' || (b.state === 'shot' && b.t > 0.25)) { rebound(m, p, L); return; }
  if (b.state === 'pass' && b.to === p.i) { go(p, b.x + b.vx * (b.T - b.t), b.z + b.vz * (b.T - b.t), L, { stop: 0.3 }); return; }
  if (m.offense === p.team) offBall(m, p, L, dt); else defend(m, p, L, dt);
}

// ---------- Cầm bóng ----------
function withBall(m, p, L, dt) {
  const c = p.cmd, a = p.ai, d = hoopDist(p), [foe, fd] = m.nearestFoe(p), two = isTwo(p.x, p.z);
  if (p.act === 'shot') { if (!p.done && p.t >= a.rel) { c.shoot = false; c.held = p.t; } else c.shoot = true; return; }
  if (p.act === 'fake') { c.shoot = false; a.wait = 0.02; a.drive = 0.8; return; }
  if (['layup', 'dunk', 'jump', 'land', 'stun'].includes(p.act)) return;
  const hx = -p.x / d, hz = -p.z / d;
  if (a.goal && a.drive > 0) { a.drive -= dt; steer(m, p, L, hx, hz, foe, fd); }
  if (MOVES[p.act] || a.wait > 0) return;
  a.wait = 0.09 + rnd() * 0.1;

  if (!m.cleared) {                                     // đưa bóng ra ngoài vạch
    const out = m.size > 1 && m.mates(p).find((o) => isTwo(o.x, o.z) && m.laneRisk(p, o) < 0.3 && m.nearestFoe(o)[1] > 1.3);
    if (out && fd < 1.8) { pass(m, p, out); return; }
    let ux = p.x, uz = Math.max(p.z, 0.6); const k = hyp(ux, uz) || 1; ux /= k; uz /= k;
    if (foe) { const s = (foe.x - p.x) * -uz + (foe.z - p.z) * ux; ux += -uz * (s > 0 ? -0.6 : 0.6); uz += ux * (s > 0 ? -0.6 : 0.6); }
    c.x = ux; c.z = Math.max(uz, 0.25); const n = hyp(c.x, c.z); c.x /= n; c.z /= n; c.sprint = p.st > 25; a.goal = null; a.probe = 0; return;
  }
  const con = m.contestOn(p), late = m.clock < 2.6;
  const make = (dd, cc, t2) => clamp((t2 ? 0.52 : 0.62) - L.aim * 1.6 - cc * 0.42 - Math.max(0, dd - 7.4) * 0.16, 0.03, 0.9);
  const evShot = make(d, con, two) * (two ? 2 : 1), near = d < 3.2;
  const lane = laneOpen(m, p, hx, hz);

  // Đồng đội đang trống hơn hẳn thì chuyền
  if (m.size > 1) {
    let best = null, bv = 0;
    for (const o of m.mates(p)) {
      if (o.act === 'stun') continue;
      const od = hoopDist(o), oc = clamp((2 - m.nearestFoe(o)[1]) / 1.4, 0, 1), rk = m.laneRisk(p, o), toward = -(o.vx * o.x + o.vz * o.z) / (od || 1);
      let v = (od < 3 ? 0.85 * (1 - oc * 0.55) : make(od, oc, isTwo(o.x, o.z)) * (isTwo(o.x, o.z) ? 2 : 1)) * (1 - rk * 0.75);
      if (od < 4.4 && toward > 2.6 && oc < 0.75) v += 0.35;
      if (o.wantBall > m.time) v += 0.5;
      if (v > bv) { bv = v; best = o; }
    }
    const mine = Math.max(evShot, lane > 0.6 ? 0.75 : near ? 0.7 * (1 - con * 0.5) : 0.25);
    if (best && (bv > mine + 0.12 || (late && con > 0.6 && bv > 0.3)) && rnd() < 0.65) { pass(m, p, best); return; }
  }
  if (late && (d < 8.5)) { shoot(p, L, two); return; }
  if (near) {
    if (con < 0.5 || rnd() < 0.3) { finish(p, hx, hz, L, d); return; }
    if (foe && fd < 1.5 && foe.y === 0 && rnd() < 0.4 * L.move) { c.shootP = true; c.shoot = true; a.rel = 0.08; p.ai.rel = 0.08; return; }
    finish(p, hx, hz, L, d); return;
  }
  if (con < 0.16 && d < 7.7 && rnd() < (two ? 0.3 : 0.2) + (m.clock < 6 ? 0.25 : 0)) { shoot(p, L, two); return; }
  if (evShot > 0.62 && rnd() < 0.2) { shoot(p, L, two); return; }
  if (a.drive > 0) return;

  // Rê dò: đảo người, gọi screen, rồi đột phá
  if (m.size > 1 && m.clock > 5 && m.screen[p.team] < m.time && rnd() < 0.05) m.screen[p.team] = m.time + 4.5;
  a.probe = (a.probe || 0) + 1;
  const sc = m.mates(p).find((o) => o.setScreen && hyp(o.x - p.x, o.z - p.z) < 2);
  if (sc || lane > 0.7 || a.probe > 2 + rnd() * 7 || (foe && foe.act === 'stun')) {
    const side = sc ? Math.sign((sc.x - p.x) * -hz + (sc.z - p.z) * hx) || 1 : bestSide(m, p, hx, hz);
    a.goal = 'drive'; a.side = side; a.drive = 1 + rnd() * 0.5; a.probe = 0; a.moved = false;
    steer(m, p, L, hx, hz, foe, fd);
  } else {
    const s = a.side || (rnd() < 0.5 ? 1 : -1); if (rnd() < 0.25) a.side = -s;
    const bk = d > 8.3 ? 0.6 : d < 6.8 ? -0.3 : 0.1;
    c.x = (-hz * s * 0.55 + hx * bk) * L.speed; c.z = (hx * s * 0.55 + hz * bk) * L.speed;
    if (fd < 1.9 && p.st > 35 && rnd() < 0.3 * L.move) c.moveP = true;
  }
}
function laneOpen(m, p, hx, hz) {
  const d = hoopDist(p); let w = 1;
  for (const o of m.foes(p)) { if (o.act === 'stun') continue; const u = (o.x - p.x) * hx + (o.z - p.z) * hz; if (u < 0 || u > d) continue; const s = Math.abs((o.x - p.x) * -hz + (o.z - p.z) * hx); w = Math.min(w, clamp(s / 1.3, 0, 1)); }
  return w;
}
function bestSide(m, p, hx, hz) { let l = 0, r = 0; for (const o of m.foes(p)) { const s = (o.x - p.x) * -hz + (o.z - p.z) * hx, w = 1 / (0.5 + hyp(o.x - p.x, o.z - p.z)); if (s > 0) r += w; else l += w; } return r < l || (r === l && rnd() < 0.5) ? 1 : -1; }
function steer(m, p, L, hx, hz, foe, fd) {
  const c = p.cmd, a = p.ai, ahead = foe ? ((foe.x - p.x) * hx + (foe.z - p.z) * hz) / (fd || 1) : -1;
  let k = foe && ahead > 0.1 && fd < 2.4 && foe.act !== 'stun' ? 1 : 0.12;
  c.x = hx - hz * a.side * k; c.z = hz + hx * a.side * k; const n = hyp(c.x, c.z); c.x *= L.speed / n; c.z *= L.speed / n; c.sprint = p.st > 12;
  if (!a.moved && foe && ahead > 0.3 && fd < 1.55 && !MOVES[p.act] && p.st > 20 && rnd() < 0.09 * L.move) {
    a.moved = rnd() < 0.6; const r = rnd();
    if (r < 0.55) { a.side = -a.side; c.x = -hz * a.side + hx * 0.2; c.z = hx * a.side + hz * 0.2; } else if (r < 0.8) { c.x = hx; c.z = hz; } else { c.x = -hx; c.z = -hz; a.wait = 0.36; a.drive = 0; }
    c.moveP = true;
  }
  if (hoopDist(p) < 2.9) a.wait = 0;
}
function shoot(p, L) { const c = p.cmd; c.x = c.z = 0; c.sprint = false; c.shoot = true; c.shootP = true; p.ai.rel = clamp(TUNE.ideal + gauss() * L.aim, 0.24, 0.68); p.ai.goal = null; p.ai.drive = 0; }
function finish(p, hx, hz, L, d) { const c = p.cmd; c.x = hx; c.z = hz; c.sprint = d > 1.4 && p.st > 20 && rnd() < 0.75; c.shootP = true; c.shoot = true; p.ai.rel = clamp(TUNE.ideal + gauss() * L.aim, 0.24, 0.68); }
function pass(m, p, to) { p.cmd.shoot = false; m.startPass(p, to); }

// ---------- Không bóng ----------
function offBall(m, p, L, dt) {
  const a = p.ai, h = m.holder() || m.players[m.ball.to] || p, c = p.cmd, mates = m.mates(p).filter((o) => o !== h);
  if (!m.cleared) { const s = SPOTS[1 + (p.i % 2)]; go(p, s[0], s[1], L, { sprint: true }); return; }
  // Screen: người gần nhất tới đứng chắn cạnh hậu vệ, xong lao vào rổ
  if (m.screen[p.team] > m.time && a.screen !== 'roll' && h !== p) {
    const far = (o) => hyp(o.x - h.x, o.z - h.z) + o.i * 0.01, near = mates.every((o) => o === p || o.human >= 0 || far(o) > far(p));
    const [g] = m.nearestFoe(h);
    if (near && g) {
      const d = hoopDist(h) || 1, hx = -h.x / d, hz = -h.z / d, side = a.sSide || (a.sSide = Math.sign((p.x - g.x) * -hz + (p.z - g.z) * hx) || 1);
      const x = g.x - hz * side * 0.85, z = g.z + hx * side * 0.85;
      const k = a.set > 0 ? 0 : go(p, x, z, L, { sprint: true, stop: 0.3 });
      if (k < 0.45) { a.set = (a.set || 0) + dt; c.x = c.z = 0; p.setScreen = true; }
      if (a.set > 0.9 || (a.set > 0.2 && hoopDist(h) < d - 1.2) || (a.set > 0.15 && hoopDist(h) + 0.9 < hoopDist(g))) { a.screen = 'roll'; a.rollT = 1.6; a.set = 0; m.screen[p.team] = 0; }
      return;
    }
  }
  if (a.screen === 'roll' || a.cut > 0) {
    a.rollT = (a.rollT || 0) - dt; a.cut = (a.cut || 0) - dt;
    const k = go(p, p.x * 0.12, 0.9, L, { sprint: true, stop: 0.9 });
    if ((a.rollT <= 0 && a.cut <= 0) || k < 0.95) { a.screen = ''; a.sSide = 0; a.cut = 0; a.spot = null; a.idle = 0; }
    return;
  }
  a.idle = (a.idle || 0) + dt;
  if (!a.spot || a.idle > 2.6 + (p.i % 3)) {
    a.idle = 0; let best = null, bs = -1e9;
    for (const s of SPOTS) {
      let v = Math.min(hyp(s[0] - h.x, s[1] - h.z), 5) * 0.8 - hyp(s[0] - p.x, s[1] - p.z) * 0.22 + rnd();
      for (const o of mates) { const t = o.ai.spot || [o.x, o.z]; v -= clamp(4 - hyp(s[0] - t[0], s[1] - t[1]), 0, 4) * 1.4; }
      if (v > bs) { bs = v; best = s; }
    }
    a.spot = best;
  }
  const [g, gd] = m.nearestFoe(p);
  // Cắt vào rổ khi người kèm áp sát quá hoặc đang nhìn bóng
  const over = g && gd < 2.4 && hoopDist(g) > hoopDist(p) - 0.35, crowd = mates.some((o) => hoopDist(o) < 3) || hoopDist(h) < 3.5;
  if (!crowd && p.st > 30 && rnd() < dt * (over ? 1.1 : 0.16)) { a.cut = 1.5; return; }
  go(p, a.spot[0], a.spot[1], L, { sprint: hyp(a.spot[0] - p.x, a.spot[1] - p.z) > 2.5, stop: 0.25 });
}

// ---------- Phòng thủ ----------
function marks(m, team) {                               // chia người kèm, tính lại khi bóng đổi chủ hoặc sau screen
  const key = team ? 'mk1' : 'mk0', old = m[key];
  if (old && old.off === m.offense && m.time < old.until) return old.map;
  const D = m.players.filter((p) => p.team === team), O = m.players.filter((p) => p.team !== team), perms = D.length === 1 ? [[0]] : [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  let best = null, bc = 1e9;
  for (const q of perms) { let c = 0; q.forEach((o, i) => { const e = hyp(D[i].x - O[o].x, D[i].z - O[o].z); c += e * e + (old && old.map[D[i].i] !== O[o].i ? 2 : 0); }); if (c < bc) { bc = c; best = q; } }
  const map = {}; best.forEach((o, i) => { map[D[i].i] = O[o].i; });
  m[key] = { off: m.offense, until: m.time + 0.7, map }; return map;
}
function defend(m, p, L, dt) {
  const a = p.ai, c = p.cmd, b = m.ball, h = m.holder(), man = m.players[marks(m, p.team)[p.i]], on = h === man;
  // Nhìn trễ theo phản xạ: nhờ vậy đảo người và ném giả mới có tác dụng
  a.log = a.log || []; a.log.push([man.x, man.z, man.vx, man.vz]); const back = Math.round(L.react * 60 * 0.62); if (a.log.length > 40) a.log.shift();
  const s = a.log[Math.max(0, a.log.length - 1 - back)], sx = s[0] + s[2] * 0.1, sz = s[1] + s[3] * 0.1, sd = hyp(sx, sz) || 1;
  if (on) {
    const gap = !m.cleared && isTwo(man.x, man.z) === false && sd < 5.5 ? 0.95 : sd > 7.9 ? L.gap + 0.5 : sd < 3.5 ? 0.8 : L.gap;
    const gx = sx - sx / sd * gap, gz = sz - sz / sd * gap; c.guard = true;
    if (!m.cleared) { const k = 1; go(p, sx + (man.x > 0 ? 0.2 : -0.2) * k, sz + 1.0, L, { sprint: false }); }
    else { const beat = hoopDist(p) > hoopDist(man) + 0.15; go(p, beat ? gx * 0.7 : gx, beat ? gz * 0.7 : gz, L, { sprint: beat && p.st > 10, stop: 0.05 }); if (beat) c.guard = false; }
    const d = hyp(b.x - p.x, b.z - p.z);
    if (['shot', 'layup', 'dunk', 'fake'].includes(h.act)) {
      const id = `${h.i}-${h.stat.fga}-${Math.round((m.time - h.t) * 20)}`;
      if (a.saw !== id) { a.saw = id; a.seen = 0; a.commit = h.act === 'shot' || h.act === 'fake' ? rnd() < L.jump : rnd() < L.jump * 0.9; a.bite = rnd() < L.bite; a.lag = L.react * (0.75 + rnd() * 0.4) - (h.act === 'shot' ? 0 : 0.04); }
      a.seen += dt;
      if (h.act !== 'fake') go(p, h.x - h.x / hoopDist(h) * 0.55, h.z - h.z / hoopDist(h) * 0.55, L, { stop: 0.05 });
      if (a.seen > a.lag && a.commit && d < 1.75 && p.act === '' && (h.act !== 'fake' || a.bite)) { c.shootP = true; a.commit = false; }
    } else if (d < 1.12 && b.y < 0.62 && p.st > 15 && p.act === '' && rnd() < L.steal * dt * 5) c.passP = true;
    return;
  }
  // Kèm người không bóng: đứng giữa người và rổ, lệch về phía bóng; vào bọc khi đồng đội bị qua mặt
  const bx = h ? h.x : b.x, bz = h ? h.z : b.z, far = hyp(sx - bx, sz - bz), hd = h ? hoopDist(h) : 9;
  let k = 0.2 + clamp((far - 3) * 0.05, 0, 0.2), x = sx * (1 - k), z = sz * (1 - k); x += (bx - x) * 0.13; z += (bz - z) * 0.13;
  if (h && h.team !== p.team && hd < 5.4) {
    const beaten = m.mates(p).every((o) => { const hx = -h.x / hd, hz = -h.z / hd; return o.act === 'stun' || (o.x - h.x) * hx + (o.z - h.z) * hz < 0.2 || hyp(o.x - h.x, o.z - h.z) > 2; });
    const first = m.mates(p).every((o) => hyp(o.x, o.z - 0.8) >= hyp(p.x, p.z - 0.8) - 0.01 || o.human >= 0 || o.act === 'stun');
    if (beaten && first) { if (a.help === undefined) a.help = rnd() < L.help; if (a.help) { x = h.x * 0.55; z = Math.max(0.5, h.z * 0.55); const d = hyp(b.x - p.x, b.z - p.z);
      if (['layup', 'dunk', 'shot'].includes(h.act) && d < 1.6 && p.act === '' && h.t > L.react * 0.6 && rnd() < L.jump * 0.25) c.shootP = true; } } else a.help = undefined;
  } else a.help = undefined;
  if (b.state === 'pass' && b.to === man.i) { x = man.x * 0.86; z = man.z * 0.86; }
  if (man.act === 'oop' && p.act === '' && man.t > man.T - 0.42 && hyp(man.x - p.x, man.z - p.z) < 1.6 && rnd() < L.jump * 0.2) c.shootP = true;
  go(p, x, z, L, { sprint: hyp(x - p.x, z - p.z) > 1.6 && p.st > 15, stop: 0.18 });
}

// ---------- Tranh bóng ----------
function rebound(m, p, L) {
  const b = m.ball, c = p.cmd, a = p.ai; let t = b.state === 'loose' || b.touched ? m.landing() : null;
  if (!t) {                                             // bóng còn bay: chiếm chỗ, chặn người
    const s = m.players[b.shooter] || p, ang = Math.atan2(-s.x, Math.max(1, s.z)) * 0.7 + (p.i % 3 - 1) * 0.5, off = p.team === m.offense;
    if (off && hoopDist(p) > 5.5 && p.i % 2) { c.x = c.z = 0; return; }
    go(p, Math.sin(ang) * (off ? 2.1 : 1.6), Math.max(0.5, Math.cos(ang) * (off ? 2.1 : 1.6)), L, { sprint: true, stop: 0.3 }); return;
  }
  const rank = m.players.filter((o) => o.team === p.team && hyp(o.x - t.x, o.z - t.z) < hyp(p.x - t.x, p.z - t.z)).length;
  if (rank > 1) { offSpot(m, p, L); return; }
  const lx = rank ? t.x * 0.8 : t.x, lz = rank ? t.z * 0.8 + 0.3 : t.z, d = go(p, b.y < 1.9 ? b.x + b.vx * 0.15 : lx, b.y < 1.9 ? b.z + b.vz * 0.15 : lz, L, { sprint: true, stop: 0.08 });
  const left = t.at - m.time; if (a.reb !== t) { a.reb = t; a.when = 0.24 + gauss() * L.react * 0.35; }
  if (d < 1.05 && left < a.when && left > -0.15 && b.y > 2.0 && b.vy < 0.5 && p.act === '' && rnd() < 0.5) c.shootP = true;
}
function offSpot(m, p, L) { const s = SPOTS[1 + (p.i % 2)]; go(p, s[0] * 0.8, s[1], L); }
