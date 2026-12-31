// Online: máy của chủ phòng chạy trận, các máy khác gửi phím và nhận hình thế trận 30 lần mỗi giây.
// Máy khách tự chạy trước nhân vật của mình để phím không bị trễ, rồi nắn dần về vị trí chủ phòng báo.
import { TUNE, MOVES } from './sim.js';
const SAVE = 'bong-ro-phong';
const ACTS = ['', 'shot', 'layup', 'dunk', 'oop', 'jump', 'steal', 'stun', 'fake', 'land', 'cross', 'spin', 'step', 'hesi'], BALLS = ['held', 'pass', 'shot', 'loose'], STATES = ['check', 'live', 'score', 'over'];
const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;

export class Net {
  constructor(on) { this.on = on; this.ws = null; this.rtt = 60; this.closed = true; }
  static saved() { try { return JSON.parse(sessionStorage.getItem(SAVE)); } catch { return null; } }
  open(first) { this.closed = false; this.first = first; this.seat = null; this.tries = 0; this.connect(); clearInterval(this.beat); this.beat = setInterval(() => { if (this.ws?.readyState === 1) this.send({ t: 'ping', at: performance.now() }); }, 1000); }
  connect() {
    const ws = this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/bong-ro`); let ok = false;
    ws.onopen = () => { ok = true; this.tries = 0; ws.send(JSON.stringify(this.seat ? { t: 'resume', ...this.seat } : this.first)); };
    ws.onmessage = (e) => {
      if (ws !== this.ws) return; const d = JSON.parse(e.data);
      if (d.t === 'pong') { const r = performance.now() - d.at; this.rtt += (r - this.rtt) * 0.3; return; }
      if (d.t === 'room') { this.me = d.me; this.host = d.host; this.seat = { code: d.code, token: d.token || this.seat?.token }; try { sessionStorage.setItem(SAVE, JSON.stringify(this.seat)); } catch { /* chế độ ẩn danh */ } }
      if (d.t === 'gone' || d.t === 'error') this.stop();
      this.on(d);
    };
    ws.onclose = () => {
      if (ws !== this.ws || this.closed) return;
      if (!this.seat && !ok) { this.stop(); this.on({ t: 'error', text: 'Không kết nối được phòng online. Người mở phòng cần chạy the-thao/choi-online.bat.' }); return; }
      this.on({ t: 'lost' }); if (this.tries++ > 14) { this.stop(); this.on({ t: 'gone', text: 'Mất kết nối với phòng.' }); return; }
      setTimeout(() => { if (!this.closed && ws === this.ws) this.connect(); }, Math.min(3000, 400 * this.tries));
    };
  }
  send(d) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(d)); }
  leave() { this.send({ t: 'leave' }); this.stop(); }
  stop() { this.closed = true; clearInterval(this.beat); const w = this.ws; this.ws = null; this.seat = null; w?.close(); try { sessionStorage.removeItem(SAVE); } catch { /* chế độ ẩn danh */ } }
}

export function pack(m, events, full) {
  const b = m.ball;
  return {
    T: r3(m.time), s: STATES.indexOf(m.state), S: m.score, c: r2(m.clock), o: m.offense, k: m.cleared ? 1 : 0, w: m.winner, z: m.scorer ?? -1, h: m.humans.map((h) => h.p), e: events,
    b: [BALLS.indexOf(b.state), r3(b.x), r3(b.y), r3(b.z), r2(b.vx), r2(b.vy), r2(b.vz), b.holder ?? -1, b.to ?? -1, r2(b.t), r2(b.T || 0), b.touched ? 1 : 0, b.shooter ?? -1],
    p: m.players.map((p) => [r3(p.x), r3(p.y), r3(p.z), r2(p.vx), r2(p.vz), r2(p.face), ACTS.indexOf(p.act), r3(p.t), Math.round(p.st), p.hand, p.side, r2(p.throwT || 0), (p.done ? 1 : 0) | (p.setScreen ? 2 : 0) | (p.cmd.guard ? 4 : 0) | (p.wantBall > m.time ? 8 : 0), p.streak]),
    q: full ? m.players.map((p) => p.stat) : undefined,
  };
}

/** Máy khách: đệm các gói tin và dựng lại trận để vẽ. */
export class Mirror {
  constructor(m, seat) { this.m = m; this.seat = seat; this.buf = []; this.off = null; this.own = null; this.fired = -1; }
  push(d) { const o = d.T - performance.now() / 1000; this.off = this.off === null || o > this.off ? o : this.off + (o - this.off) * 0.02; this.buf.push(d); if (this.buf.length > 40) this.buf.shift(); }
  update(dt, inp, rtt, fire) {
    const B = this.buf, m = this.m; if (!B.length) return;
    const rt = performance.now() / 1000 + this.off - 0.075; let i = B.length - 1; while (i > 0 && B[i - 1].T >= rt) i--;
    const s = B[i], q = B[Math.max(0, i - 1)], k = s.T > q.T ? Math.max(0, Math.min(1.5, (rt - q.T) / (s.T - q.T))) : 1, L = (a, b) => a + (b - a) * k;
    m.time = s.T; m.state = STATES[s.s]; m.clock = s.c; m.offense = s.o; m.cleared = !!s.k; m.winner = s.w; m.scorer = s.z; m.pred = null; m.score = s.S;
    const b = m.ball, sb = s.b, qb = q.b, same = sb[0] === qb[0] && sb[7] === qb[7];
    Object.assign(b, { state: BALLS[sb[0]], x: same ? L(qb[1], sb[1]) : sb[1], y: same ? L(qb[2], sb[2]) : sb[2], z: same ? L(qb[3], sb[3]) : sb[3], vx: sb[4], vy: sb[5], vz: sb[6], holder: sb[7], to: sb[8], t: sb[9], T: sb[10], touched: !!sb[11], shooter: sb[12], live: true });
    m.players.forEach((p, j) => {
      const a = q.p[j], c = s.p[j]; let df = c[5] - a[5]; df -= Math.round(df / 6.2832) * 6.2832;
      Object.assign(p, { x: L(a[0], c[0]), y: Math.max(0, L(a[1], c[1])), z: L(a[2], c[2]), vx: c[3], vz: c[4], face: a[5] + df * Math.min(1, k), act: ACTS[c[6]], t: a[6] === c[6] && c[7] > a[7] ? L(a[7], c[7]) : c[7], st: c[8], hand: c[9], side: c[10], throwT: c[11], done: !!(c[12] & 1), setScreen: !!(c[12] & 2), wantBall: c[12] & 8 ? m.time + 1 : 0, streak: c[13] });
      p.cmd.guard = !!(c[12] & 4); if (s.q) p.stat = s.q[j];
    });
    this.me = s.h[this.seat] ?? -1; this.predict(dt, inp, rtt);
    for (const d of B) if (d.T > this.fired && d.T <= s.T) { this.fired = d.T; for (const e of d.e || []) fire(e); }
  }
  predict(dt, inp, rtt) {
    const m = this.m, p = m.players[this.me]; if (!p) return; Object.assign(p.cmd, inp);
    const free = m.state === 'live' && (p.act === '' || p.act === 'land') && p.y === 0; let o = this.own;
    if (!o || o.i !== p.i || !free || Math.hypot(o.x - p.x, o.z - p.z) > 2.2) { if (o && o.i === p.i && Math.hypot(o.x - p.x, o.z - p.z) < 2.2) { const k = Math.exp(-dt * 9); o.x = p.x + (o.x - p.x) * k; o.z = p.z + (o.z - p.z) * k; o.vx = p.vx; o.vz = p.vz; } else o = this.own = { i: p.i, x: p.x, z: p.z, vx: p.vx, vz: p.vz }; } else {
      const has = m.holder() === p, sp = inp.sprint && p.st > 4, v = has ? (sp ? TUNE.ballSprint : TUNE.ballRun) : sp ? TUNE.sprint : TUNE.run, dx = inp.x * v - o.vx, dz = inp.z * v - o.vz, d = Math.hypot(dx, dz), a = Math.min(1, TUNE.accel * dt / (d || 1));
      o.vx += dx * a; o.vz += dz * a; o.x += o.vx * dt; o.z += o.vz * dt;
      const lead = Math.min(0.25, rtt / 1000 + 0.09), k = 1 - Math.exp(-dt * 5); o.x += (p.x + p.vx * lead - o.x) * k; o.z += (p.z + p.vz * lead - o.z) * k;
    }
    if (m.holder() === p) { m.ball.x += o.x - p.x; m.ball.z += o.z - p.z; }
    p.x = o.x; p.z = o.z; p.vx = o.vx; p.vz = o.vz;
  }
}
