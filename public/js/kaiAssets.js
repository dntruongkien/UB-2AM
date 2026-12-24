import * as THREE from 'three';

// Hiệu ứng riêng của Kai: xúc xắc (Q), ba xu chờ ném (E), ván cược (R).
// Tông đỏ rượu và vàng đồng, trộn màu thường (không chói). Geometry / texture tạo 1 lần rồi dùng lại.

const WINE = 0x7f1d1d;
const BRASS = 0xb45309;
const DICE = 26;

// Vị trí chấm trên lưới 3x3 của từng mặt
const PIPS = {
  1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 3, 6, 2, 5, 8],
};
// Thứ tự mặt của BoxGeometry: +x -x +y -y +z -z (hai mặt đối nhau cộng lại bằng 7)
const FACES = [2, 5, 1, 6, 3, 4];
// Góc xoay để đưa mặt n lên trên
const UP = {
  1: [0, 0], 6: [Math.PI, 0], 3: [-Math.PI / 2, 0], 4: [Math.PI / 2, 0], 2: [0, Math.PI / 2], 5: [0, -Math.PI / 2],
};

let _diceGeo = null;
let _diceMats = null;
export function createDice() {
  if (!_diceGeo) {
    _diceGeo = new THREE.BoxGeometry(DICE, DICE, DICE);
    _diceMats = FACES.map((n) => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 64;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#3f0d12';
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = '#991b1b';
      ctx.beginPath();
      ctx.roundRect(3, 3, 58, 58, 10);
      ctx.fill();
      ctx.fillStyle = '#fef3c7';
      for (const p of PIPS[n]) {
        ctx.beginPath();
        ctx.arc(16 + (p % 3) * 16, 16 + Math.floor(p / 3) * 16, n === 1 ? 9 : 6, 0, Math.PI * 2);
        ctx.fill();
      }
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      return new THREE.MeshLambertMaterial({ map: tex });
    });
  }
  const m = new THREE.Mesh(_diceGeo, _diceMats);
  m.castShadow = true;
  return m;
}

const flat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });

export class KaiFX {
  constructor(scene, fx) {
    this.scene = scene;
    this.fx = fx;
    this.now = 0;
    this.seen = new Map();
    this.dice = [];
    this.rings = [];
    this.chips = new Map(); // id Kai -> ba xu lơ lửng chờ ném
    this.ringGeo = new THREE.RingGeometry(0.95, 1, 56);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.discGeo = new THREE.CircleGeometry(1, 48);
    this.discGeo.rotateX(-Math.PI / 2);
    this.chipGeo = new THREE.CylinderGeometry(4.6, 4.6, 1.3, 16);
    this.chipMats = [0x991b1b, BRASS, 0x1f2937].map((c) => new THREE.MeshLambertMaterial({ color: c }));
  }

  _take(list, make) {
    for (const it of list) if (it.t >= it.life) return it;
    const it = make();
    list.push(it);
    return it;
  }

  // grow = true: sóng lan ra khi nổ; false: vùng báo trước, đứng yên
  _ring(x, z, r, life, color, grow) {
    const it = this._take(this.rings, () => {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(this.ringGeo, flat(color, 0));
      const disc = new THREE.Mesh(this.discGeo, flat(color, 0));
      g.add(disc, ring);
      g.renderOrder = 3;
      this.scene.add(g);
      return { g, ring, disc, t: 1, life: 0 };
    });
    Object.assign(it, { t: 0, life, r, grow });
    it.ring.material.color.setHex(color);
    it.disc.material.color.setHex(color);
    it.g.position.set(x, 1.7, z);
  }

  _spawn(e) {
    switch (e.type) {
      case 'kai_dice_land': {
        this._ring(e.x, e.y, e.radius, e.maxTtl, WINE, false);
        const it = this._take(this.dice, () => {
          const m = createDice();
          this.scene.add(m);
          return { m, t: 1, life: 0 };
        });
        Object.assign(it, { t: 0, life: e.maxTtl + 0.12, face: e.n || 1, x: e.x, z: e.y });
        break;
      }
      case 'kai_dice_burst': {
        const six = e.n === 6;
        this._ring(e.x, e.y, e.radius, 0.4, six ? BRASS : WINE, true);
        this.fx.burst(e.x, 10, e.y, six ? BRASS : WINE, six ? 18 : 10, e.radius * 2.2, 8, 0.5, { up: 0.8, grav: 300 });
        this.fx.number(e.x, e.y, six ? 'SÁU!' : `Ra ${e.n}`, six ? '#fbbf24' : (e.n >= 4 ? '#93c5fd' : '#e2e8f0'), six);
        break;
      }
      case 'kai_dash':
        this.fx.burst(e.x, 6, e.y, 0x78716c, 3, 90, 6, 0.4, { up: 0.2, grav: 40, grow: 1.2 });
        this.fx.burst(e.x, 24, e.y, BRASS, 6, 110, 5, 0.45, { up: 0.6, grav: 300 });
        break;
      case 'kai_bet':
        this._ring(e.x, e.y, e.radius, 0.45, BRASS, true);
        break;
      case 'kai_win':
        this._ring(e.x, e.y, e.radius, 0.5, BRASS, true);
        this.fx.burst(e.x, 30, e.y, BRASS, 16, 190, 7, 0.7, { up: 1.2, grav: 360 });
        this.fx.number(e.x, e.y, 'THẮNG CƯỢC!', '#fbbf24', true);
        break;
      case 'kai_lose':
        this.fx.number(e.x, e.y, 'THUA CƯỢC', '#94a3b8', false);
        break;
      default:
    }
  }

  update(state, dt) {
    this.now += dt;
    const now = this.now;
    if (dt > 0) {
      for (const e of state.effects) {
        if (!e.type || !e.type.startsWith('kai_')) continue;
        const maxTtl = e.maxTtl || e.ttl;
        const key = `${e.type}|${Math.round(e.x)}|${Math.round(e.y)}|${maxTtl}`;
        if (this.seen.has(key)) continue;
        this.seen.set(key, now + maxTtl + 0.1);
        this._spawn(e);
      }
      for (const [k, exp] of this.seen) if (exp < now) this.seen.delete(k);
    }

    for (const g of this.chips.values()) g.visible = false;
    for (const h of state.heroes) {
      // Bị Tất Tay: tàn đỏ sẫm rơi xuống quanh người để thấy đang suy yếu
      if (h.bet > 0 && h.alive && !h.stealth && dt > 0 && Math.random() < dt * 14 * this.fx.mult) {
        const a = Math.random() * Math.PI * 2;
        this.fx.particles.spawn(h.x + Math.cos(a) * 17, 48 + Math.random() * 10, h.y + Math.sin(a) * 17,
          0, -45 - Math.random() * 20, 0, WINE, 6, 0.6, 0, 1, 0);
      }
      if (h.heroId !== 'kai' || !h.alive || h.stealth) continue;
      if (h.triple) {
        let g = this.chips.get(h.id);
        if (!g) {
          g = new THREE.Group();
          this.chipMats.forEach((mat, i) => {
            const c = new THREE.Mesh(this.chipGeo, mat);
            const a = (i / 3) * Math.PI * 2;
            c.position.set(Math.cos(a) * 25, 0, Math.sin(a) * 25);
            c.rotation.set(Math.PI / 2, 0, a);
            g.add(c);
          });
          this.scene.add(g);
          this.chips.set(h.id, g);
        }
        g.visible = true;
        g.position.set(h.x, 32 + Math.sin(now * 5) * 2, h.y);
        g.rotation.y = now * 4.5;
      }
      if (h.betWin > 0 && dt > 0 && Math.random() < dt * 20 * this.fx.mult) {
        const a = Math.random() * Math.PI * 2;
        this.fx.particles.spawn(h.x + Math.cos(a) * 13, 14 + Math.random() * 26, h.y + Math.sin(a) * 13,
          0, 40 + Math.random() * 20, 0, BRASS, 5, 0.5, 0, 1, 0);
      }
    }

    for (const it of this.dice) {
      it.t += dt;
      const k = Math.min(1, it.t / it.life);
      it.m.visible = k < 1;
      if (k >= 1) continue;
      // nảy một cái rồi nằm yên, mặt trên là kết quả
      const roll = Math.max(0, 1 - it.t / 0.12);
      const [rx, rz] = UP[it.face];
      it.m.rotation.set(rx + roll * 2.4, 0, rz + roll * 1.8);
      it.m.position.set(it.x, DICE / 2 + Math.sin(roll * Math.PI) * 14, it.z);
      it.m.scale.setScalar(k > 0.8 ? 1 - (k - 0.8) * 4 : 1);
    }
    for (const it of this.rings) {
      it.t += dt;
      const k = Math.min(1, it.t / it.life);
      it.g.visible = k < 1;
      const r = it.r * (it.grow ? 0.25 + 0.75 * (1 - (1 - k) ** 3) : 1);
      it.g.scale.set(r, 1, r);
      it.ring.material.opacity = it.grow ? 0.85 * (1 - k) : 0.85;
      it.disc.material.opacity = it.grow ? 0.32 * (1 - k) : 0.14 + 0.14 * k;
    }
  }

  // Đồng xu đếm giây trên đầu người bị Tất Tay (vẽ lên canvas HUD 2D)
  drawHud(ctx, worldToScreen, state) {
    for (const h of state.heroes) {
      if (!(h.bet > 0) || !h.alive) continue;
      const sp = worldToScreen(h.x, 72, h.y);
      if (!sp) continue;
      const y = sp.y - 31;
      ctx.save();
      ctx.beginPath();
      ctx.arc(sp.x, y, 11, 0, Math.PI * 2);
      ctx.fillStyle = '#450a0a';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#d97706';
      ctx.beginPath();
      ctx.arc(sp.x, y, 11, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, h.bet / 6));
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.font = '800 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(Math.ceil(h.bet)), sp.x, y + 0.5);
      ctx.font = '700 10px system-ui, sans-serif';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.strokeText('SUY YẾU', sp.x, y - 19);
      ctx.fillStyle = '#fca5a5';
      ctx.fillText('SUY YẾU', sp.x, y - 19);
      ctx.restore();
    }
  }
}
