import { drawAnimatedHero } from './animator.js';

export class GameRenderer {
  constructor(canvas, config) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.config = config;
    this.cameraX = 0;
    this.cameraY = 0;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(window.innerWidth * dpr);
    this.canvas.height = Math.floor(window.innerHeight * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  render(state, myId, timeSec) {
    const ctx = this.ctx;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const map = this.config.map;

    const myHero = state.heroes.find((h) => h.id === myId) || state.heroes[0];
    if (myHero) {
      const targetCamX = Math.max(0, Math.min(map.width - vw, myHero.x - vw / 2));
      const targetCamY = Math.max(0, Math.min(map.height - vh, myHero.y - vh / 2));
      this.cameraX += (targetCamX - this.cameraX) * 0.18;
      this.cameraY += (targetCamY - this.cameraY) * 0.18;
    }

    // Nền ngoài bản đồ
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, vw, vh);

    ctx.save();
    ctx.translate(-this.cameraX, -this.cameraY);

    // Mặt đường 1 lane lớn
    const laneTop = map.laneY - map.laneHalfHeight;
    const laneH = map.laneHalfHeight * 2;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, laneTop, map.width, laneH);

    // Lưới gạch tối giản trên đường
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= map.width; x += 100) {
      ctx.beginPath();
      ctx.moveTo(x, laneTop);
      ctx.lineTo(x, laneTop + laneH);
      ctx.stroke();
    }
    // Viền hành lang
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 6;
    ctx.strokeRect(0, laneTop, map.width, laneH);

    // Vạch giữa bản đồ
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.setLineDash([12, 12]);
    ctx.beginPath();
    ctx.moveTo(map.width / 2, laneTop);
    ctx.lineTo(map.width / 2, laneTop + laneH);
    ctx.stroke();
    ctx.setLineDash([]);

    // Tế đàn Xanh & Đỏ
    for (const team of ['blue', 'red']) {
      const f = this.config.fountains[team];
      ctx.fillStyle = team === 'blue' ? 'rgba(59,130,246,0.18)' : 'rgba(239,68,68,0.18)';
      ctx.strokeStyle = team === 'blue' ? '#3b82f6' : '#ef4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Công trình (Trụ & Nhà chính)
    const stHpMap = new Map(state.structures.map((s) => [s.id, s]));
    for (const stCfg of this.config.structures) {
      const cur = stHpMap.get(stCfg.id);
      if (!cur || cur.hp <= 0) continue;

      // Vòng tầm bắn của Trụ
      if (stCfg.type === 'turret') {
        ctx.strokeStyle = stCfg.team === 'blue' ? 'rgba(59,130,246,0.18)' : 'rgba(239,68,68,0.18)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(stCfg.x, stCfg.y, stCfg.range, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = stCfg.team === 'blue' ? '#2563eb' : '#dc2626';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      if (stCfg.type === 'nexus') {
        // Hình bát giác / kim cương cho Nhà chính
        ctx.moveTo(stCfg.x, stCfg.y - stCfg.radius);
        ctx.lineTo(stCfg.x + stCfg.radius, stCfg.y);
        ctx.lineTo(stCfg.x, stCfg.y + stCfg.radius);
        ctx.lineTo(stCfg.x - stCfg.radius, stCfg.y);
        ctx.closePath();
      } else {
        ctx.arc(stCfg.x, stCfg.y, stCfg.radius, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.stroke();

      // Thanh máu công trình
      const bw = stCfg.radius * 2.2;
      const pct = cur.hp / cur.maxHp;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(stCfg.x - bw / 2, stCfg.y - stCfg.radius - 16, bw, 8);
      ctx.fillStyle = stCfg.team === 'blue' ? '#60a5fa' : '#f87171';
      ctx.fillRect(stCfg.x - bw / 2 + 1, stCfg.y - stCfg.radius - 15, (bw - 2) * pct, 6);
    }

    // Lính (Minions)
    for (const m of state.minions) {
      const r = m.kind === 'ranged' ? 12 : 14;
      ctx.fillStyle = m.team === 'blue' ? '#60a5fa' : '#fb7185';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (m.kind === 'ranged') {
        ctx.rect(m.x - r, m.y - r, r * 2, r * 2);
      } else {
        ctx.arc(m.x, m.y, r, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.stroke();

      const pct = Math.max(0, m.hp / m.maxHp);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(m.x - 14, m.y - r - 8, 28, 4);
      ctx.fillStyle = m.team === 'blue' ? '#38bdf8' : '#f43f5e';
      ctx.fillRect(m.x - 14, m.y - r - 8, 28 * pct, 4);
    }

    // Tướng (Vẽ hoạt hình có chuyển động)
    for (const h of state.heroes) {
      if (!h.alive) continue;
      const heroCfg = this.config.heroes[h.heroId] || this.config.heroes.kai;
      drawAnimatedHero(ctx, h, heroCfg, timeSec, h.id === myId);
    }

    // Bụi cỏ (vẽ sau tướng để tạo cảm giác ẩn trong bụi)
    for (const b of this.config.bushes) {
      const isInside = myHero && myHero.alive &&
        myHero.x >= b.x && myHero.x <= b.x + b.w && myHero.y >= b.y && myHero.y <= b.y + b.h;
      ctx.fillStyle = isInside ? 'rgba(21, 128, 61, 0.42)' : 'rgba(21, 128, 61, 0.78)';
      ctx.strokeStyle = '#14532d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, 18);
      ctx.fill();
      ctx.stroke();
    }

    // Đạn
    for (const p of state.projectiles) {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hiệu ứng kỹ năng
    for (const e of state.effects) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, e.ttl * 2.2);
      ctx.strokeStyle = e.color;
      ctx.fillStyle = e.color;
      if (e.type === 'slash') {
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius, e.angle - 0.9, e.angle + 0.9);
        ctx.stroke();
      } else {
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha *= 0.25;
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.restore();

    // Vẽ Minimap góc dưới phải
    this._drawMinimap(ctx, state, myId, vw, vh);
  }

  _drawMinimap(ctx, state, myId, vw, vh) {
    const mw = 230;
    const mh = 64;
    const mx = vw - mw - 14;
    const my = vh - mh - 14;
    const sx = mw / this.config.map.width;
    const sy = mh / this.config.map.height;

    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.fillRect(mx, my, mw, mh);
    ctx.strokeRect(mx, my, mw, mh);

    const stHpMap = new Map(state.structures.map((s) => [s.id, s]));
    for (const st of this.config.structures) {
      const cur = stHpMap.get(st.id);
      if (!cur || cur.hp <= 0) continue;
      ctx.fillStyle = st.team === 'blue' ? '#3b82f6' : '#ef4444';
      ctx.fillRect(mx + st.x * sx - 3, my + st.y * sy - 3, 6, 6);
    }

    for (const m of state.minions) {
      ctx.fillStyle = m.team === 'blue' ? '#93c5fd' : '#fda4af';
      ctx.fillRect(mx + m.x * sx - 1, my + m.y * sy - 1, 2, 2);
    }

    for (const h of state.heroes) {
      if (!h.alive) continue;
      ctx.fillStyle = h.id === myId ? '#4ade80' : (h.team === 'blue' ? '#38bdf8' : '#f87171');
      ctx.beginPath();
      ctx.arc(mx + h.x * sx, my + h.y * sy, h.id === myId ? 4 : 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
