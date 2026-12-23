import * as THREE from 'three';

// Hiệu ứng riêng của Vanh: vệt ba vuốt (Q), vệt lao (E), chỗ mèo đang đợi, Lên Cơn (R).
// Tông cam cháy, trộn màu thường (không chói). Geometry tạo 1 lần, mesh lấy từ kho dùng lại.

const EMBER = 0x9a3412;
const CREAM = 0xfdba74;
const FAN = (100 * Math.PI) / 180; // khớp "angle" của Q trong game_config.json
const SEG = 26;

const flat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });

// Ba vệt vuốt song song trong hình quạt (bán kính 1), nhọn hai đầu. Tam giác xếp theo góc để hiện dần bằng drawRange.
function clawGeometry(widthScale) {
  const pos = [];
  const idx = [];
  const radii = [0.5, 0.68, 0.86];
  for (let i = 0; i <= SEG; i++) {
    const u = i / SEG;
    const a = (u - 0.5) * FAN;
    for (const r of radii) {
      const w = 0.019 * widthScale * Math.sin(Math.PI * u) ** 0.6;
      const mid = r + 0.03 * Math.sin(u * Math.PI);
      pos.push(Math.cos(a) * (mid - w), 0, Math.sin(a) * (mid - w), Math.cos(a) * (mid + w), 0, Math.sin(a) * (mid + w));
    }
  }
  for (let i = 0; i < SEG; i++) {
    for (let k = 0; k < 3; k++) {
      const p = (i * 3 + k) * 2;
      const q = p + 6;
      idx.push(p, p + 1, q, p + 1, q + 1, q);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

// Ba đường thẳng thuôn đuôi dọc trục x (dài 1): vệt vuốt để lại khi lao
function streakGeometry() {
  const pos = [];
  const idx = [];
  [-1, 0, 1].forEach((k, i) => {
    pos.push(k === 0 ? 0 : 0.12, 0, k * 13, 1, 0, k * 13 - 2.6, 1, 0, k * 13 + 2.6);
    idx.push(i * 3, i * 3 + 1, i * 3 + 2);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export class VanhFX {
  constructor(scene, fx) {
    this.scene = scene;
    this.fx = fx; // HeroFX: dùng chung hạt bụi và chữ nổi
    this.now = 0;
    this.seen = new Map();
    this.claws = [];
    this.streaks = [];
    this.spots = new Map(); // id Vanh -> vòng đánh dấu chỗ mèo
    this.edgeGeo = clawGeometry(1.7);
    this.coreGeo = clawGeometry(0.7);
    this.streakGeo = streakGeometry();
    this.spotGeo = new THREE.RingGeometry(0.86, 1, 40);
    this.spotGeo.rotateX(-Math.PI / 2);
  }

  _take(list, make) {
    for (const it of list) if (it.t >= it.life) return it;
    const it = make();
    list.push(it);
    return it;
  }

  // dir = 1: cào từ phải sang trái, -1: ngược lại (khớp tay trong heroAnim.js)
  _claw(x, z, angle, radius, dir, y) {
    const it = this._take(this.claws, () => {
      const g = new THREE.Group();
      // mỗi mesh cần drawRange riêng nên nhân bản geometry (dùng chung dữ liệu đỉnh)
      const share = (src) => {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', src.getAttribute('position'));
        geo.setIndex(src.index);
        return geo;
      };
      const edge = new THREE.Mesh(share(this.edgeGeo), flat(EMBER, 0));
      const core = new THREE.Mesh(share(this.coreGeo), flat(CREAM, 0));
      core.position.y = 0.4;
      core.renderOrder = 7;
      edge.renderOrder = 6;
      edge.frustumCulled = core.frustumCulled = false;
      g.add(edge, core);
      this.scene.add(g);
      return { g, edge, core, t: 1, life: 0 };
    });
    it.t = 0;
    it.life = 0.28;
    it.g.position.set(x, y, z);
    it.g.rotation.y = -angle;
    it.g.scale.set(radius, 1, -dir * radius);
  }

  _spawn(e) {
    switch (e.type) {
      case 'vanh_claw':
        this._claw(e.x, e.y, e.angle || 0, e.radius, (e.n || 0) % 2 ? -1 : 1, 20);
        break;
      case 'vanh_cat_claw': // mèo cào: ba nhát xoay dần quanh nó
        this._claw(e.x, e.y, ((e.n || 0) * Math.PI * 2) / 3, e.radius, 1, 9);
        this.fx.burst(e.x, 4, e.y, 0x78716c, 2, 80, 6, 0.35, { up: 0.3, grav: 60, grow: 1 });
        break;
      case 'vanh_dash': {
        const it = this._take(this.streaks, () => {
          const m = new THREE.Mesh(this.streakGeo, flat(EMBER, 0));
          m.renderOrder = 4;
          this.scene.add(m);
          return { m, t: 1, life: 0 };
        });
        it.t = 0;
        it.life = 0.35;
        it.m.position.set(e.x, 5, e.y);
        it.m.rotation.y = -(e.angle || 0);
        it.m.scale.set(Math.max(1, e.radius), 1, 1);
        this.fx.burst(e.x, 4, e.y, 0x78716c, 3, 90, 6, 0.4, { up: 0.2, grav: 40, grow: 1.2 });
        break;
      }
      case 'vanh_frenzy':
        this.fx.number(e.x, e.y, 'LÊN CƠN!', '#fb923c', true);
        this.fx.burst(e.x, 24, e.y, EMBER, 12, 170, 7, 0.45, { up: 0.6, grav: 200 });
        break;
      default:
    }
  }

  update(state, dt) {
    this.now += dt;
    const now = this.now;
    if (dt > 0) {
      for (const e of state.effects) {
        if (!e.type || !e.type.startsWith('vanh_')) continue;
        const maxTtl = e.maxTtl || e.ttl;
        const key = `${e.type}|${Math.round(e.x)}|${Math.round(e.y)}|${e.n ?? ''}|${maxTtl}`;
        if (this.seen.has(key)) continue;
        this.seen.set(key, now + maxTtl + 0.1);
        this._spawn(e);
      }
      for (const [k, exp] of this.seen) if (exp < now) this.seen.delete(k);
    }

    for (const s of this.spots.values()) s.visible = false;
    for (const h of state.heroes) {
      if (h.heroId !== 'vanh' || !h.alive) continue;
      if (h.cat) {
        let s = this.spots.get(h.id);
        if (!s) {
          s = new THREE.Mesh(this.spotGeo, flat(EMBER, 0.6));
          s.renderOrder = 3;
          this.scene.add(s);
          this.spots.set(h.id, s);
        }
        const left = h.recastEMax ? h.recastE / h.recastEMax : 1;
        s.visible = true;
        s.position.set(h.cat[0], 1.8, h.cat[1]);
        s.scale.setScalar(16 + 16 * left); // vòng thu nhỏ dần khi sắp hết giờ quay về
        s.material.opacity = left < 0.25 ? 0.35 + 0.35 * Math.abs(Math.sin(now * 12)) : 0.6;
      }
      if (h.frenzy > 0 && !h.stealth && dt > 0 && Math.random() < dt * 22 * this.fx.mult) {
        const a = Math.random() * Math.PI * 2;
        this.fx.particles.spawn(h.x + Math.cos(a) * 12, 12 + Math.random() * 30, h.y + Math.sin(a) * 12,
          0, 34 + Math.random() * 20, 0, EMBER, 6, 0.5, -10, 1.2, 0.5);
      }
    }
    if (this.spots.size > 12) this.spots.forEach((s, id) => { if (!s.visible) { s.removeFromParent(); s.material.dispose(); this.spots.delete(id); } });

    for (const it of this.claws) {
      it.t += dt;
      const k = Math.min(1, it.t / it.life);
      it.g.visible = k < 1;
      const shown = Math.ceil(SEG * Math.min(1, k / 0.35)) * 18;
      it.edge.geometry.setDrawRange(0, shown);
      it.core.geometry.setDrawRange(0, shown);
      const fade = k < 0.4 ? 1 : 1 - (k - 0.4) / 0.6;
      it.edge.material.opacity = 0.75 * fade;
      it.core.material.opacity = 0.5 * fade;
    }
    for (const it of this.streaks) {
      it.t += dt;
      const k = Math.min(1, it.t / it.life);
      it.m.visible = k < 1;
      it.m.material.opacity = 0.7 * (1 - k);
    }
  }
}
