import { COURT, teamOf } from './sim.js';

// Mọi con số độ khó ở đây là tự chọn, chỉnh thoải mái.
// react: giây phản xạ. q: độ chính xác. miss: tỉ lệ đánh hụt. aggr: ham đập. smart: tỉ lệ đánh vào chỗ trống.
// tempo: tốc độ thời gian của trận.
export const LEVELS = {
  tap:  { label: 'Luyện tập', react: 0.22, speed: 0.95, q: [0.9, 1], miss: 0, aggr: 0.0, smash: 0.7, smart: 0, judge: 0.1, tempo: 0.88 },
  de:   { label: 'Dễ', react: 0.42, speed: 0.72, q: [0.35, 0.88], miss: 0.07, aggr: 0.2, smash: 0.72, smart: 0.25, judge: 0.5, tempo: 0.92 },
  vua:  { label: 'Vừa', react: 0.3, speed: 0.86, q: [0.58, 0.95], miss: 0.03, aggr: 0.5, smash: 0.88, smart: 0.55, judge: 0.25, tempo: 1.02 },
  kho:  { label: 'Khó', react: 0.2, speed: 1.0, q: [0.78, 1], miss: 0.01, aggr: 0.75, smash: 1.0, smart: 0.85, judge: 0.1, tempo: 1.12 },
};

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = (weights) => {
  const list = Object.entries(weights).filter(([, w]) => w > 0);
  let r = Math.random() * list.reduce((n, [, w]) => n + w, 0);
  for (const [k, w] of list) { r -= w; if (r <= 0) return k; }
  return list[0][0];
};

export class Bot {
  constructor(match, i, level) {
    this.m = match; this.p = match.players[i];
    this.foes = match.team(1 - teamOf(i)); this.mate = match.players[(i + 2) % 4] || null;
    this.lv = LEVELS[level];
    this.p.speedMul = this.lv.speed;
    this.p.smashMul = this.lv.smash;
    this.p.quality = () => rnd(...this.lv.q);
    this.seen = -1; this.plan = null; this.wait = rnd(0.45, 0.8);
  }

  update() {
    const { m, p } = this;
    p.input.mx = p.input.mz = 0; p.input.jump = false;
    if (m.state === 'serve' && m.server === p.i) {
      if (m.stateT > this.wait) {
        this.wait = rnd(0.45, 0.9);
        const shot = m.practice ? 'clear' : pick({ drop: 0.55, clear: 0.35, drive: 0.1 });
        m.press(p.i, shot, m.practice ? 0 : rnd(-1, 1), 0);
      }
      return;
    }
    if (m.state !== 'rally') { this.plan = null; return; }
    if (teamOf(m.lastHitter) === teamOf(p.i)) { this.plan = null; this.goto(this.base()); return; }
    if (this.seen !== m.trajId) {
      // Cầu đã đổi hướng nhưng phải hết thời gian phản xạ mới biết.
      if (m.time - m.hitTime < this.lv.react) { this.goto({ x: p.x, z: p.z }); return; }
      this.seen = m.trajId;
      this.plan = this.makePlan();
    }
    const plan = this.plan;
    if (!plan || plan.leave) { if (this.mate) this.goto(this.base()); return; }
    this.goto(plan);
    const left = plan.at - m.time;
    if (plan.jump && left < 0.3 && left > 0.1) { p.input.jump = true; plan.jump = false; }
    if (!plan.done && (left <= plan.lead || p.inReach > 0.12)) {
      plan.done = true;
      if (Math.random() >= this.lv.miss) this.swing(plan);
    }
  }

  base() {
    if (this.mate) return this.pairBase();
    // Vừa bỏ nhỏ sát lưới thì ở gần lưới hơn, còn lại về giữa sân.
    const near = this.m.lastShot === 'drop' && Math.abs(this.p.z) < 3.2;
    return { x: clamp(this.m.shuttle.x * 0.12, -0.4, 0.4), z: this.p.side * (near ? 2.7 : 3.6) };
  }

  /** Đánh đôi: đội vừa đánh xuống thì đứng trước sau để tấn công, vừa đẩy cầu lên cao thì đứng ngang để thủ. */
  pairBase() {
    const { m, p, mate } = this, ours = teamOf(m.lastHitter) === teamOf(p.i);
    const up = m.lastShot === 'clear' ? ours : m.lastShot === 'smash' ? !ours : m.lastShot === 'serve' ? false : !ours && this.wide;
    this.wide = up;
    if (up) {
      const right = p.x === mate.x ? p.i < 2 : p.x > mate.x;
      return { x: (right ? 1.45 : -1.45) + clamp(m.shuttle.x * 0.1, -0.3, 0.3), z: p.side * 3.9 };
    }
    const front = Math.abs(p.z) === Math.abs(mate.z) ? p.i < 2 : Math.abs(p.z) < Math.abs(mate.z);
    return { x: clamp(m.shuttle.x * (front ? 0.3 : 0.2), -0.9, 0.9), z: p.side * (front ? 2.3 : 5) };
  }

  goto(t) {
    const { p } = this;
    p.input.mx = clamp((t.x - p.x) * 5, -1, 1);
    p.input.mz = clamp((t.z - p.z) * 5, -1, 1);
  }

  makePlan() {
    const { m, p } = this, path = m.path();
    if (!path.length) return null;
    const end = path[path.length - 1];
    if (end.z * p.side < 0) return null;             // không sang tới sân mình
    if (m.taker[teamOf(p.i)] !== p.i) return null;   // quả của đồng đội
    const over = Math.max(Math.abs(end.x) - m.halfW, Math.abs(end.z) - (m.doubles && m.rally === 1 ? COURT.doublesLong : COURT.halfL)) + rnd(-1, 1) * this.lv.judge;
    if (over > 0.18) return { leave: true };
    const best = m.intercept(p, path);
    if (!best) return null;
    best.at = m.time + best.t;
    best.lead = 0.1 + rnd(0, 0.04);
    best.fast = Math.hypot(m.shuttle.vx, m.shuttle.vz) > 14;
    this.choose(best);
    return best;
  }

  choose(b) {
    const { p, lv, m } = this, d = Math.abs(b.sz), oDeep = Math.min(...this.foes.map((o) => Math.abs(o.z)));
    let w;
    if (b.y > 2.15) {
      w = { smash: lv.aggr * (d < 5.3 ? 2 : 0.8) * p.stam, clear: oDeep < 3.4 ? 1.1 : 0.6, drop: oDeep > 3.4 ? 0.9 : 0.4 };
    } else if (d < 2.9) {
      w = { drop: oDeep > 3 ? 1.3 : 0.6, clear: oDeep < 3 ? 1.5 : 0.7, drive: b.y > 1.35 ? 0.8 : 0 };
    } else if (b.fast) {
      w = { drop: 0.9, clear: 0.9, drive: 0.4 };
    } else {
      w = { clear: 1.2, drive: b.y > 1.1 ? 0.7 : 0.1, drop: 0.4 };
    }
    if (this.mate) {                                  // đánh đôi ưu tiên đánh xuống và tạt, bớt đẩy cầu bổng
      w.clear *= 0.6;
      if (w.smash) w.smash *= 1.5;
      if (w.drive) w.drive *= 1.6;
    }
    if (m.practice) w = { clear: 1.5, drop: 0.35, drive: 0.15 };
    b.shot = pick(w);
    b.jump = b.shot === 'smash' && lv.aggr > 0.6 && b.slack > 0.35 && Math.random() < 0.6;
  }

  swing(b) {
    const { p, lv, m } = this;
    const ax = Math.random() < lv.smart ? this.gap() : rnd(-0.8, 0.8);
    m.press(p.i, b.shot, m.practice ? rnd(-0.6, 0.6) : ax, -p.side * rnd(-0.5, 1));
  }

  /** Hướng ngang có chỗ trống. */
  gap() {
    const [o] = this.foes;
    if (this.foes.length < 2) return (o.x > 0.15 ? -1 : o.x < -0.15 ? 1 : (Math.random() < 0.5 ? -1 : 1)) * rnd(0.6, 1);
    let best = 0, room = -1;
    for (const ax of [-0.95, -0.5, 0, 0.5, 0.95]) {
      const free = Math.min(...this.foes.map((q) => Math.abs(ax * this.m.halfW - q.x))) + rnd(0, 0.5);
      if (free > room) { room = free; best = ax; }
    }
    return best;
  }
}
