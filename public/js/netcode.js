// Netcode phía client: buffer snapshot + nội suy theo thời gian server,
// client-side prediction cho chuyển động của chính mình, và đo ping.
//
// - Các tướng/lính/đạn khác được vẽ trễ một khoảng nhỏ so với server (tự điều
//   chỉnh theo độ dao động mạng), nội suy giữa 2 snapshot bao quanh thời điểm đó.
// - Tướng của mình được dự đoán ngay khi bấm phím (không chờ 1 vòng ping),
//   rồi đối chiếu lại với vị trí server (reconcile) theo số thứ tự input.

const MIN_DELAY = 0.03; // giây
const MAX_DELAY = 0.2;
const INPUT_DT = 1 / 60; // server áp dụng mỗi input trong 1 tick 60Hz
const SNAP_RESET_DIST = 160; // lệch lớn hơn mức này (flash, hồi sinh) thì nhảy luôn
const CORR_TAU = 0.1; // giây, thời gian làm mờ sai số dự đoán
const BUFFER_SECONDS = 1.0;

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export class NetClient {
  constructor(config) {
    this.config = config;
    const m = config.map;
    const bs = m.bridgeStart;
    const be = m.bridgeEnd;
    this.bs = bs;
    this.bridgeLen = Math.hypot(be.x - bs.x, be.y - bs.y);
    this.ux = (be.x - bs.x) / this.bridgeLen;
    this.uy = (be.y - bs.y) / this.bridgeLen;
    this.nx = -this.uy;
    this.ny = this.ux;
    this.bridgeHalfW = Number(m.bridgeHalfWidth ?? 225);
    this.structCfg = new Map((config.structures || []).map((s) => [s.id, s]));
    this.reset();
  }

  reset() {
    this.buffer = []; // [{t, snap}]
    this.latest = null;
    this.clockOffset = null; // thời gian server - thời gian local (giây)
    this.jitter = 0.01; // độ dao động thời điểm nhận snapshot (giây)
    this.snapInterval = 1 / 60; // khoảng cách giữa 2 snapshot (giây)
    this.delay = 0.08; // độ trễ nội suy hiện tại (giây)
    this.seq = 0;
    this.pending = []; // [{seq, dx, dy, sentAt}]
    this.pred = null; // {x, y, dx, dy, spd, r, at}
    this.corr = { x: 0, y: 0 };
    this.lastMode = null;
    this.lastDisplay = null;
    this.lastFrame = 0;
    this.aimAngle = null;
    this.ping = null;
  }

  // ---------- Nhận snapshot ----------
  onState(msg, myId) {
    const snap = msg.state;
    const nowS = performance.now() / 1000;
    const last = this.buffer[this.buffer.length - 1];
    if (last && snap.t < last.t - 0.5) {
      // Trận mới (đồng hồ server quay về 0)
      this.reset();
    }

    const off = snap.t - nowS;
    if (this.clockOffset !== null) {
      this.jitter += (Math.abs(off - this.clockOffset) - this.jitter) * 0.05;
    }
    if (last && snap.t > last.t) {
      this.snapInterval += (Math.min(0.1, snap.t - last.t) - this.snapInterval) * 0.05;
    }
    // Trễ vừa đủ để luôn có snapshot phía sau thời điểm vẽ: 1 khoảng snapshot + 2.5 lần jitter
    const target = clamp(this.snapInterval + this.jitter * 2.5 + 0.005, MIN_DELAY, MAX_DELAY);
    this.delay += (target - this.delay) * 0.05;
    if (this.clockOffset === null || Math.abs(off - this.clockOffset) > 1) {
      this.clockOffset = off;
    } else if (off > this.clockOffset) {
      this.clockOffset += (off - this.clockOffset) * 0.2;
    } else {
      this.clockOffset += (off - this.clockOffset) * 0.02;
    }

    if (!last || snap.t > last.t) this.buffer.push({ t: snap.t, snap });
    const cutoff = snap.t - BUFFER_SECONDS;
    while (this.buffer.length > 2 && this.buffer[0].t < cutoff) this.buffer.shift();
    this.latest = snap;

    this._reconcile(msg.ack || 0, snap, myId);
  }

  _reconcile(ack, snap, myId) {
    const now = performance.now();
    let acked = null;
    while (this.pending.length && this.pending[0].seq <= ack) acked = this.pending.shift();
    if (acked) {
      const rtt = now - acked.sentAt;
      this.ping = this.ping === null ? rtt : this.ping + (rtt - this.ping) * 0.1;
    }

    const me = snap.heroes.find((h) => h.id === myId);
    if (!me || !me.alive || !me.free || typeof me.spd !== 'number') {
      this.pred = null;
      return;
    }
    const r = this.config.heroes?.[me.heroId]?.radius ?? 24;
    let x = me.x;
    let y = me.y;
    for (const p of this.pending) {
      [x, y] = this._move(x, y, p.dx, p.dy, me.spd, INPUT_DT, r, me, snap);
    }
    if (this.pred) {
      this.corr.x += this.pred.x - x;
      this.corr.y += this.pred.y - y;
      if (Math.hypot(this.corr.x, this.corr.y) > SNAP_RESET_DIST) this.corr = { x: 0, y: 0 };
    }
    this.pred = {
      x,
      y,
      dx: this.pred?.dx ?? 0,
      dy: this.pred?.dy ?? 0,
      spd: me.spd,
      r,
      at: this.pred?.at ?? now,
    };
  }

  // ---------- Gửi input ----------
  // Gắn số thứ tự vào gói input và dự đoán ngay chuyển động của mình.
  stampInput(pkt) {
    this.seq += 1;
    pkt.seq = this.seq;
    let dx = (pkt.right ? 1 : 0) - (pkt.left ? 1 : 0);
    let dy = (pkt.down ? 1 : 0) - (pkt.up ? 1 : 0);
    const mag = Math.hypot(dx, dy);
    if (mag > 0) {
      dx /= mag;
      dy /= mag;
    }
    const now = performance.now();
    this.pending.push({ seq: this.seq, dx, dy, sentAt: now });
    if (this.pending.length > 240) this.pending.shift();
    this.aimAngle = pkt.aimAngle;

    if (this.pred && this.latest) {
      const me = this.latest.heroes.find((h) => h.id === this._myId);
      [this.pred.x, this.pred.y] = this._move(
        this.pred.x, this.pred.y, dx, dy, this.pred.spd, INPUT_DT, this.pred.r, me, this.latest
      );
      this.pred.dx = dx;
      this.pred.dy = dy;
      this.pred.at = now;
    }
    return pkt;
  }

  // Mô phỏng lại đúng luật di chuyển + va chạm biên của server (game_engine._clamp_to_map)
  _move(x, y, dx, dy, spd, dt, r, me, snap) {
    if (dx === 0 && dy === 0) return [x, y];
    x += dx * spd * dt;
    y += dy * spd * dt;
    const prison = me?.prisonId ? snap.prisons?.find((p) => p.id === me.prisonId) : null;
    if (prison) {
      const hs = prison.halfSize - r;
      return [clamp(x, prison.cx - hs, prison.cx + hs), clamp(y, prison.cy - hs, prison.cy + hs)];
    }
    const bx = x - this.bs.x;
    const by = y - this.bs.y;
    const along = clamp(bx * this.ux + by * this.uy, r, this.bridgeLen - r);
    const across = clamp(bx * this.nx + by * this.ny, -this.bridgeHalfW + r, this.bridgeHalfW - r);
    x = this.bs.x + this.ux * along + this.nx * across;
    y = this.bs.y + this.uy * along + this.ny * across;
    for (const st of snap.structures || []) {
      if (st.hp <= 0) continue;
      const cfg = this.structCfg.get(st.id);
      if (!cfg) continue;
      const ex = x - cfg.x;
      const ey = y - cfg.y;
      const d = Math.hypot(ex, ey);
      const minD = r + cfg.radius;
      if (d > 0 && d < minD) {
        x += (ex / d) * (minD - d);
        y += (ey / d) * (minD - d);
      }
    }
    return [x, y];
  }

  // ---------- Dựng khung hình ----------
  // Trả về snapshot để vẽ: các thực thể được nội suy trễ INTERP_DELAY,
  // tướng của mình dùng vị trí dự đoán.
  buildFrame(myId, nowMs) {
    this._myId = myId;
    if (!this.buffer.length) return null;
    const nowS = nowMs / 1000;
    const renderT = nowS + this.clockOffset - this.delay;

    let a = this.buffer[0];
    let b = this.buffer[0];
    for (let i = this.buffer.length - 1; i >= 0; i--) {
      if (this.buffer[i].t <= renderT) {
        a = this.buffer[i];
        b = this.buffer[i + 1] || this.buffer[i];
        break;
      }
    }
    const span = b.t - a.t;
    const alpha = span > 0 ? clamp((renderT - a.t) / span, 0, 1) : 1;
    const A = a.snap;
    const B = b.snap;

    const lerpEnt = (list, prevList, extra) => {
      const prevById = new Map(prevList.map((e) => [e.id, e]));
      return list.map((e) => {
        const p = prevById.get(e.id);
        if (!p || Math.hypot(e.x - p.x, e.y - p.y) > 250) return e;
        const out = { ...e, x: lerp(p.x, e.x, alpha), y: lerp(p.y, e.y, alpha) };
        if (extra) extra(out, p, e);
        return out;
      });
    };

    const frame = {
      ...B,
      heroes: lerpEnt(B.heroes, A.heroes, (o, p, e) => {
        o.aimAngle = lerpAngle(p.aimAngle, e.aimAngle, alpha);
        o.airborneHeight = lerp(p.airborneHeight || 0, e.airborneHeight || 0, alpha);
      }),
      minions: lerpEnt(B.minions, A.minions),
      projectiles: B.projectiles?.[0]?.id !== undefined ? lerpEnt(B.projectiles, A.projectiles || []) : B.projectiles,
    };

    // Tướng của mình
    const frameDt = this.lastFrame ? Math.min(0.1, (nowMs - this.lastFrame) / 1000) : 0;
    this.lastFrame = nowMs;
    const idx = frame.heroes.findIndex((h) => h.id === myId);
    const latestMe = this.latest?.heroes.find((h) => h.id === myId);
    if (idx >= 0 || latestMe) {
      let base;
      let mode;
      if (this.pred) {
        const ext = Math.min(INPUT_DT, (performance.now() - this.pred.at) / 1000);
        base = {
          x: this.pred.x + this.pred.dx * this.pred.spd * ext,
          y: this.pred.y + this.pred.dy * this.pred.spd * ext,
        };
        mode = 'pred';
      } else {
        const h = idx >= 0 ? frame.heroes[idx] : latestMe;
        base = { x: h.x, y: h.y };
        mode = 'interp';
      }
      if (this.lastMode && this.lastMode !== mode && this.lastDisplay) {
        // Đổi chế độ (bị choáng, lướt...) -> chuyển mượt, không giật
        this.corr.x = this.lastDisplay.x - base.x;
        this.corr.y = this.lastDisplay.y - base.y;
        if (Math.hypot(this.corr.x, this.corr.y) > SNAP_RESET_DIST) this.corr = { x: 0, y: 0 };
      }
      this.lastMode = mode;
      const k = Math.exp(-frameDt / CORR_TAU);
      this.corr.x *= k;
      this.corr.y *= k;
      const disp = { x: base.x + this.corr.x, y: base.y + this.corr.y };
      this.lastDisplay = disp;

      const src = idx >= 0 ? frame.heroes[idx] : latestMe;
      const mine = { ...src, x: disp.x, y: disp.y };
      if (mode === 'pred' && this.aimAngle !== null) mine.aimAngle = this.aimAngle;
      if (idx >= 0) frame.heroes[idx] = mine;
      else frame.heroes.push(mine);
    }
    return frame;
  }

  // Vị trí đang hiển thị của mình (dùng để tính hướng ngắm)
  myDisplayPos() {
    return this.lastDisplay;
  }
}
