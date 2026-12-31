import { COURT, RUN_SPEED } from './sim.js';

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
    this.m = match; this.p = match.players[i]; this.o = match.players[1 - i];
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
    if (m.lastHitter === p.i) { this.plan = null; this.goto(this.base()); return; }
    if (this.seen !== m.trajId) {
      // Cầu đã đổi hướng nhưng phải hết thời gian phản xạ mới biết.
      if (m.time - m.hitTime < this.lv.react) { this.goto({ x: p.x, z: p.z }); return; }
      this.seen = m.trajId;
      this.plan = this.makePlan();
    }
    const plan = this.plan;
    if (!plan || plan.leave) return;
    this.goto(plan);
    const left = plan.at - m.time;
    if (plan.jump && left < 0.3 && left > 0.1) { p.input.jump = true; plan.jump = false; }
    if (!plan.done && (left <= plan.lead || p.inReach > 0.12)) {
      plan.done = true;
      if (Math.random() >= this.lv.miss) this.swing(plan);
    }
  }

  base() {
    // Vừa bỏ nhỏ sát lưới thì ở gần lưới hơn, còn lại về giữa sân.
    const near = this.m.lastShot === 'drop' && Math.abs(this.p.z) < 3.2;
    return { x: clamp(this.m.shuttle.x * 0.12, -0.4, 0.4), z: this.p.side * (near ? 2.7 : 3.6) };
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
    const over = Math.max(Math.abs(end.x) - COURT.halfW, Math.abs(end.z) - COURT.halfL) + rnd(-1, 1) * this.lv.judge;
    if (over > 0.18) return { leave: true };
    const v = RUN_SPEED * p.speedMul * (0.78 + 0.22 * p.stam) * 0.88;
    let best = null, score = -1e9;
    for (let k = 0; k < path.length; k += 4) {
      const c = path[k];
      if (c.z * p.side < 0.1 || c.y > 2.75 || c.y < 0.25) continue;
      const x = c.x, z = Math.max(0.5, c.z * p.side + (c.y > 1.8 ? 0.35 : 0.6)) * p.side;
      const need = Math.max(0, Math.hypot(x - p.x, z - p.z) - 0.75) / v + 0.12;
      const slack = c.t - need;
      const sc = slack >= 0 ? c.y * 1.1 - c.t * 0.5 : slack * 6 - 1;
      if (sc > score) { score = sc; best = { x, z, y: c.y, sx: c.x, sz: c.z, at: m.time + c.t, slack }; }
    }
    if (!best) return null;
    best.lead = 0.1 + rnd(0, 0.04);
    best.fast = Math.hypot(m.shuttle.vx, m.shuttle.vz) > 14;
    this.choose(best);
    return best;
  }

  choose(b) {
    const { p, o, lv, m } = this, d = Math.abs(b.sz), oDeep = Math.abs(o.z);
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
    if (m.practice) w = { clear: 1.5, drop: 0.35, drive: 0.15 };
    b.shot = pick(w);
    b.jump = b.shot === 'smash' && lv.aggr > 0.6 && b.slack > 0.35 && Math.random() < 0.6;
  }

  swing(b) {
    const { p, o, lv, m } = this;
    const away = o.x > 0.15 ? -1 : o.x < -0.15 ? 1 : (Math.random() < 0.5 ? -1 : 1);
    const ax = Math.random() < lv.smart ? away * rnd(0.6, 1) : rnd(-0.8, 0.8);
    m.press(p.i, b.shot, m.practice ? rnd(-0.6, 0.6) : ax, -p.side * rnd(-0.5, 1));
  }
}
