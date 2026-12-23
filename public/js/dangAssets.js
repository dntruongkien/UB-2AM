import * as THREE from 'three';

// Hiệu ứng riêng của Đăng: vệt găng, vết đấm, vòng khiêu khích, dấu tức giận, hơi nóng Sung Máu, bóng thoại.
// Tông đỏ sẫm, trộn màu thường (không chói), bám theo găng thật trên model.
// Geometry / texture tạo 1 lần, mesh lấy từ kho dùng lại nên không cấp phát lúc đang chơi.

const BLOOD = 0x7f1d1d;
const TRAIL_N = 12; // số mẫu vị trí găng giữ lại
const TRAIL_LIFE = 0.2;
const ORIGIN = new THREE.Vector3();
const HEAD_Y = 58;

function canvasTexture(size, draw) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  draw(cv.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Vết đấm: ngôi sao gai đỏ sẫm viền đen, lõi hồng nhạt
function impactTexture() {
  return canvasTexture(128, (ctx, s) => {
    const c = s / 2;
    const star = (outer, inner, fill) => {
      ctx.beginPath();
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * Math.PI * 2;
        const r = i % 2 ? inner : outer * (0.78 + 0.22 * Math.sin(i * 2.4));
        ctx.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    star(62, 30, 'rgba(20,4,6,0.9)');
    star(54, 26, '#991b1b');
    star(32, 15, '#fda4af');
  });
}

// Dấu gân giận (4 nét cong)
function angerTexture() {
  return canvasTexture(96, (ctx, s) => {
    const c = s / 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [w, col] of [[17, '#1c0507'], [10, '#dc2626']]) {
      ctx.lineWidth = w;
      ctx.strokeStyle = col;
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.translate(c, c);
        ctx.rotate((i * Math.PI) / 2);
        ctx.beginPath();
        ctx.moveTo(9, 34);
        ctx.quadraticCurveTo(11, 11, 34, 9);
        ctx.stroke();
        ctx.restore();
      }
    }
  });
}

const flat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });

// Một dải khói đỏ sẫm kéo theo găng
class GloveTrail {
  constructor(scene, material) {
    this.pts = [];
    const geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(TRAIL_N * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.BufferAttribute(new Float32Array(TRAIL_N * 2 * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.pos);
    geo.setAttribute('color', this.col);
    const idx = [];
    for (let i = 0; i < TRAIL_N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    geo.setIndex(idx);
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  update(now, glove, active, width) {
    while (this.pts.length && now - this.pts[0].t > TRAIL_LIFE) this.pts.shift();
    if (active && glove) {
      const p = this.pts.length >= TRAIL_N ? this.pts.shift() : { v: new THREE.Vector3(), t: 0 };
      glove.getWorldPosition(p.v);
      p.t = now;
      this.pts.push(p);
    }
    const n = this.pts.length;
    this.mesh.visible = n > 1;
    if (n < 2) return;
    for (let i = 0; i < n; i++) {
      const { v, t } = this.pts[i];
      const k = i / (n - 1); // 0 = đuôi, 1 = sát găng
      const w = width * (0.15 + 0.85 * k);
      const a = Math.min(0.85, 1.7 * k * Math.max(0, 1 - (now - t) / TRAIL_LIFE));
      this.pos.setXYZ(i * 2, v.x, v.y + w, v.z);
      this.pos.setXYZ(i * 2 + 1, v.x, v.y - w, v.z);
      this.col.setXYZW(i * 2, 0.52, 0.05, 0.08, a * 0.55);
      this.col.setXYZW(i * 2 + 1, 0.2, 0.01, 0.03, a);
    }
    this.mesh.geometry.setDrawRange(0, (n - 1) * 6);
    this.pos.needsUpdate = true;
    this.col.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
  }
}

export class DangFX {
  constructor(scene, fx) {
    this.scene = scene;
    this.fx = fx; // HeroFX: dùng chung hạt bụi và chữ nổi
    this.now = 0;
    this.seen = new Map();
    this.trails = new Map(); // id tướng -> [găng phải, găng trái]
    this.marks = new Map(); // id tướng bị khiêu khích -> sprite
    this.prev = new Map();
    this.impacts = [];
    this.rings = [];
    this.bubbles = [];
    this.trailMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.impactTex = impactTexture();
    this.angerTex = angerTexture();
    this.ringGeo = new THREE.RingGeometry(0.9, 1, 56);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.discGeo = new THREE.CircleGeometry(1, 48);
    this.discGeo.rotateX(-Math.PI / 2);
  }

  _take(list, make) {
    for (const it of list) if (it.t >= it.life) return it;
    const it = make();
    list.push(it);
    return it;
  }

  _impact(x, y, z, size, life) {
    const it = this._take(this.impacts, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.impactTex, transparent: true, depthWrite: false, depthTest: false }));
      s.renderOrder = 11;
      this.scene.add(s);
      return { s, t: 1, life: 0 };
    });
    it.t = 0; it.life = life; it.size = size;
    it.s.position.set(x, y, z);
    it.s.material.rotation = Math.random() * 6.28;
  }

  _ring(x, z, r, life) {
    const it = this._take(this.rings, () => {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(this.ringGeo, flat(BLOOD, 0));
      const disc = new THREE.Mesh(this.discGeo, flat(0x450a0a, 0));
      g.add(disc, ring);
      g.renderOrder = 3;
      this.scene.add(g);
      return { g, ring, disc, t: 1, life: 0 };
    });
    it.t = 0; it.life = life; it.r = r;
    it.g.position.set(x, 1.6, z);
  }

  _say(state, e, text, life) {
    let who = null;
    let best = 80 * 80;
    for (const h of state.heroes) {
      const d = (h.x - e.x) ** 2 + (h.y - e.y) ** 2;
      if (h.heroId === 'dang' && h.alive && d < best) { best = d; who = h.id; }
    }
    if (who === null) return;
    this.bubbles = this.bubbles.filter((b) => b.id !== who);
    this.bubbles.push({ id: who, text, t: 0, life });
  }

  _spawn(e, state) {
    const a = e.angle || 0;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    switch (e.type) {
      case 'dang_taunt':
        this._ring(e.x, e.y, e.radius, 0.5);
        this._say(state, e, 'Mày vừa nói gì? Lên đây!', 1.7);
        break;
      case 'dang_hit': // cú đấm dằn mặt; to hơn nếu trúng kẻ đang bị khiêu khích
        this._impact(e.x - ca * 14, 34, e.y - sa * 14, e.radius, 0.24);
        this.fx.burst(e.x, 26, e.y, 0x7f1d1d, 8, e.radius * 4, 6, 0.35, { up: 0.4, grav: 220 });
        break;
      case 'dang_miss':
        this.fx.burst(e.x, 4, e.y, 0x64748b, 8, 90, 7, 0.45, { up: 0.2, grav: 30, grow: 1.2 });
        break;
      case 'dang_clap':
        this._impact(e.x + ca * 24, 34, e.y + sa * 24, 28, 0.18);
        this._say(state, e, 'Không phục!', 1.2);
        break;
      case 'dang_jab':
        this._impact(e.x - ca * 14 - sa * (Math.random() - 0.5) * 14, 30 + Math.random() * 14, e.y - sa * 14 + ca * (Math.random() - 0.5) * 14, 34, 0.16);
        break;
      case 'dang_upper':
        this._impact(e.x - ca * 10, 46, e.y - sa * 10, 68, 0.28);
        this._ring(e.x, e.y, e.radius, 0.35);
        this.fx.burst(e.x, 10, e.y, 0x7f1d1d, 10, 200, 7, 0.45, { up: 1.2, grav: 300 });
        break;
      case 'dang_blood':
        this._ring(e.x, e.y, e.radius, 0.5);
        this.fx.number(e.x, e.y, 'SUNG MÁU!', '#f87171', true);
        break;
      default:
    }
  }

  // Gọi sau khi model tướng đã đặt tư thế của khung hình này
  update(state, heroMeshes, dt) {
    this.now += dt;
    const now = this.now;
    if (dt > 0) {
      for (const e of state.effects) {
        if (!e.type || !e.type.startsWith('dang_')) continue;
        const maxTtl = e.maxTtl || e.ttl;
        const key = `${e.type}|${Math.round(e.x)}|${Math.round(e.y)}|${maxTtl}`;
        if (this.seen.has(key)) continue;
        this.seen.set(key, now + maxTtl + 0.1);
        this._spawn(e, state);
      }
      for (const [k, exp] of this.seen) if (exp < now) this.seen.delete(k);
    }

    const alive = new Set();
    for (const h of state.heroes) {
      if (!h.alive) continue;
      const mesh = heroMeshes.get(h.id);
      const p = this.prev.get(h.id) || {};
      if (h.taunted > 0) {
        alive.add(h.id);
        let m = this.marks.get(h.id);
        if (!m) {
          m = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.angerTex, transparent: true, depthWrite: false, depthTest: false }));
          m.center.set(-0.45, 0.6); // lệch sang phải đầu trên màn hình
          m.renderOrder = 12;
          this.scene.add(m);
          this.marks.set(h.id, m);
        }
        if (!(p.taunted > 0)) this.fx.number(h.x, h.y, 'BỊ KHIÊU KHÍCH!', '#fca5a5', false);
        const s = 21 + Math.sin(now * 16) * 2.5;
        m.visible = true;
        m.scale.set(s, s, 1);
        m.position.set(h.x, HEAD_Y + (h.airborneHeight || 0), h.y);
        m.material.opacity = Math.min(1, h.taunted / 0.2);
      }
      if (h.heroId === 'dang' && mesh) {
        alive.add(h.id);
        let tr = this.trails.get(h.id);
        if (!tr) {
          tr = [new GloveTrail(this.scene, this.trailMat), new GloveTrail(this.scene, this.trailMat)];
          this.trails.set(h.id, tr);
        }
        const ud = mesh.userData;
        const punch = h.dangPunch || 0;
        const right = h.dangDash || (punch > 0 && punch % 2 === 1);
        const swing = h.blood > 0 && h.anim === 'attack';
        const w = h.dangDash || punch === 5 ? 8 : 6;
        tr[0].update(now, ud.heldBoxingGloveV2, right || (swing && (h.combo || 0) % 2 === 0), w);
        tr[1].update(now, ud.offhandBoxingGloveV2, (punch > 0 && punch % 2 === 0) || (swing && (h.combo || 0) % 2 === 1), w);
        // Sung Máu: hơi nóng bốc từ hai găng và đỉnh đầu
        if (h.blood > 0 && !h.stealth && dt > 0 && Math.random() < dt * 34 * this.fx.mult) {
          const src = [ud.heldBoxingGloveV2, ud.offhandBoxingGloveV2, null][Math.floor(Math.random() * 3)];
          if (src) src.getWorldPosition(ORIGIN);
          else ORIGIN.set(h.x, HEAD_Y, h.y);
          this.fx.particles.spawn(ORIGIN.x + (Math.random() - 0.5) * 9, ORIGIN.y + 3, ORIGIN.z + (Math.random() - 0.5) * 9,
            0, 34 + Math.random() * 22, 0, 0x991b1b, 7, 0.55, -10, 1.2, 0.9);
        }
      }
      this.prev.set(h.id, { taunted: h.taunted });
    }
    for (const [id, m] of this.marks) if (!alive.has(id) || !(state.heroes.find((h) => h.id === id)?.taunted > 0)) m.visible = false;
    for (const [id, tr] of this.trails) {
      if (alive.has(id)) continue;
      for (const t of tr) t.dispose();
      this.trails.delete(id);
    }

    for (const it of this.impacts) {
      it.t += dt;
      const k = Math.min(1, it.t / it.life);
      it.s.visible = k < 1;
      const s = it.size * (0.55 + 0.45 * (1 - (1 - k) ** 3));
      it.s.scale.set(s, s, 1);
      it.s.material.opacity = 1 - k * k;
    }
    for (const it of this.rings) {
      it.t += dt;
      const k = Math.min(1, it.t / it.life);
      it.g.visible = k < 1;
      const r = it.r * (0.15 + 0.85 * (1 - (1 - k) ** 3));
      it.g.scale.set(r, 1, r);
      it.ring.material.opacity = 0.85 * (1 - k);
      it.disc.material.opacity = 0.3 * (1 - k);
    }
    for (const b of this.bubbles) b.t += dt;
    this.bubbles = this.bubbles.filter((b) => b.t < b.life);
  }

  // Bóng thoại trên đầu (vẽ lên canvas HUD 2D)
  drawHud(ctx, worldToScreen, state) {
    for (const b of this.bubbles) {
      const h = state.heroes.find((q) => q.id === b.id);
      if (!h || !h.alive) continue;
      const sp = worldToScreen(h.x, 72, h.y);
      if (!sp) continue;
      const pop = Math.min(1, b.t / 0.1);
      ctx.save();
      ctx.globalAlpha = Math.min(1, (b.life - b.t) / 0.25);
      ctx.translate(sp.x, sp.y - 22);
      ctx.scale(0.7 + 0.3 * pop, 0.7 + 0.3 * pop);
      ctx.font = '800 13px system-ui, sans-serif';
      const w = ctx.measureText(b.text).width + 20;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -26, w, 24, 9);
      ctx.moveTo(-6, -3);
      ctx.lineTo(0, 6);
      ctx.lineTo(7, -3);
      ctx.fillStyle = '#fff1f2';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#7f1d1d';
      ctx.stroke();
      ctx.fillStyle = '#fff1f2'; // che nét viền chỗ đuôi bóng thoại nối vào
      ctx.fillRect(-5, -6, 11, 4);
      ctx.fillStyle = '#7f1d1d';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.text, 0, -13.5);
      ctx.restore();
    }
  }
}
