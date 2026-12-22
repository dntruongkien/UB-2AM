// Map ARAM "Cầu Hoa Linh": cầu đá bắc qua vực, nửa tím lam phe Xanh, nửa đồng cỏ anh đào phe Đỏ.
//
// Khung toạ độ cục bộ: x chạy dọc cầu (âm = nhà Xanh, dương = nhà Đỏ), z chạy ngang cầu, y = 0 là mặt đi được.
// Server giới hạn người chơi trong |z| <= hw và |x| <= halfLen, nên mọi vật cao đều phải nằm ngoài vùng đó và
// đủ xa mép: camera nhìn xuống ~53 độ, vật cao H che mất khoảng 0.75 * H phía sau (tính cho cả 2 phe).
import * as THREE from 'three';
import {
  Geo, worldMaterial, canvasTex, kitTextures, glowPoints, makeRng, makeNoise, shared, lerp, clamp01, smooth,
} from './aramKit.js';

const C = (v) => new THREE.Color(v);
const mix = (a, b, t) => C(a).lerp(C(b), clamp01(t));
/** Nội suy màu theo các mốc [vị trí, màu]. */
const ramp = (stops, x) => {
  if (x <= stops[0][0]) return C(stops[0][1]);
  for (let i = 1; i < stops.length; i++) {
    if (x <= stops[i][0]) return mix(stops[i - 1][1], stops[i][1], (x - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]));
  }
  return C(stops[stops.length - 1][1]);
};

const GROUND = [[-1950, 0x5a68a4], [-1500, 0x73669f], [-800, 0x86709c], [-330, 0x8a7488], [-60, 0x9a8264], [260, 0x9a8a5a], [620, 0x84904c], [1100, 0x76924a], [1950, 0x74904a]];
const ROCK = [[-1900, 0x4c4776], [-700, 0x4e4668], [-150, 0x544b58], [250, 0x55504a], [900, 0x4f4f47], [1900, 0x4b4f48]];
const CAP = [[-1900, 0x5f5890], [-700, 0x675a84], [-150, 0x75675f], [250, 0x70694c], [700, 0x62703f], [1900, 0x5c703e]];

export function buildAramWorld(scene, config) {
  const { bridgeStart: bs, bridgeEnd: be, bridgeHalfWidth: hw } = config.map;
  const dx = be.x - bs.x;
  const dz = be.y - bs.y;
  const len = Math.hypot(dx, dz);
  const half = len / 2;
  const ang = Math.atan2(dz, dx);
  const [ux, uz] = [dx / len, dz / len];
  const [mx, mz] = [(bs.x + be.x) / 2, (bs.y + be.y) / 2];
  const toLocal = (wx, wz) => [(wx - mx) * ux + (wz - mz) * uz, -(wx - mx) * uz + (wz - mz) * ux];

  const group = new THREE.Group();
  group.position.set(mx, 0, mz);
  group.rotation.y = -ang;
  scene.add(group);

  const rng = makeRng(20);
  const noise = makeNoise(5);
  const tex = kitTextures();
  const rand = (a, b) => a + rng() * (b - a);
  const pink = (x) => x > -90;

  // Mép nền đất: luôn rộng hơn vùng đi được, lồi lõm tự nhiên, bo tròn ở 2 đầu
  const cap = 190;
  const rim = (x, s) => {
    const base = hw + 16 + noise(x / 90 + 40, s * 7 + 20, 2) * 46 + smooth(1150, 1500, Math.abs(x)) * 36;
    const over = Math.max(0, Math.abs(x) - half) / cap;
    return over ? base * Math.sqrt(Math.max(0, 1 - over * over)) : base;
  };

  // ------------------------------------------------------------ Mặt đất
  const TW = 4200; // kích thước vùng texture phủ
  const TH = 1120;
  const structures = config.structures.map((s) => ({ ...s, l: toLocal(s.x, s.y) }));
  const relics = (config.relics || []).map((r) => toLocal(r.x, r.y));
  const wave = (x, k) => Math.sin(x / 330 + k * 2.1) * 120 + Math.sin(x / 140 + k * 1.3) * 34;

  // Dây rune chảy dọc cầu, uốn qua giữa các công trình
  const flows = [];
  for (const k of [0, 1, 2]) {
    const pts = [];
    for (let x = -half + 40; x <= half - 40; x += 40) pts.push([x, wave(x, k) * (1 - Math.exp(-((x / 210) ** 2)) * 0.2) + (k - 1) * 105]);
    flows.push(pts);
  }
  const nodes = [[-1110, 0], [-560, 1], [-250, 2], [250, 0], [560, 2], [1010, 1]].map(([x, k]) => [x, wave(x, k) + (k - 1) * 105]);

  const px = (x) => ((x + TW / 2) / TW) * 4096;
  const pz = (z) => ((z + TH / 2) / TH) * 1092;
  const line = (g, pts, width, style, dy = 0) => {
    g.strokeStyle = style;
    g.lineWidth = width;
    g.beginPath();
    pts.forEach(([x, z], i) => (i ? g.lineTo(px(x), pz(z) + dy) : g.moveTo(px(x), pz(z) + dy)));
    g.stroke();
  };
  const spiral = (cx, cz, r0, r1, turns, phase = 0) => Array.from({ length: 90 }, (_, i) => {
    const t = i / 89;
    const a = phase + t * turns * Math.PI * 2;
    const r = lerp(r0, r1, t);
    return [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
  });
  const arcs = [];
  for (const st of structures) {
    const [x, z] = st.l;
    const R = st.radius;
    arcs.push(spiral(x, z, R + 16, R + 17, 1), spiral(x, z, R + 24, R + 60, 0.7, rng() * 6), spiral(x, z, R + 24, R + 64, 0.6, 3 + rng() * 3));
  }

  const groundMap = canvasTex(4096, 1092, (g, w, h) => {
    // Nền loang màu ở độ phân giải thấp rồi phóng lên cho mềm như vẽ tay
    const lw = 1024;
    const lh = 273;
    const low = document.createElement('canvas');
    low.width = lw;
    low.height = lh;
    const lg = low.getContext('2d');
    const img = lg.createImageData(lw, lh);
    const table = Array.from({ length: 512 }, (_, i) => ramp(GROUND, (i / 511 - 0.5) * TW).convertLinearToSRGB());
    const dirtC = C(0xa58a55).convertLinearToSRGB();
    const deepC = C(0x3c6a2c).convertLinearToSRGB();
    for (let j = 0; j < lh; j++) for (let i = 0; i < lw; i++) {
      const x = (i / lw - 0.5) * TW;
      const z = (j / lh - 0.5) * TH;
      const n = noise(x / 210 + 9, z / 210 + 3, 4);
      const c = table[Math.max(0, Math.min(511, Math.round(((x + (n - 0.5) * 420) / TW + 0.5) * 511)))].clone();
      const n2 = noise(x / 74 + 90, z / 74 + 41, 3);
      if (x > -150) {
        const lane = Math.exp(-(((z - Math.sin(x / 260) * 70) / 170) ** 2));
        const dirt = smooth(0.5, 0.72, n2 * 0.6 + lane * 0.55 - smooth(500, 1500, x) * 0.12) * smooth(-150, 250, x);
        c.lerp(dirtC, dirt * 0.62);
        c.lerp(deepC, smooth(0.52, 0.74, noise(x / 120 + 7, z / 120 + 77, 3)) * smooth(150, 650, x) * 0.5);
      }
      const edge = smooth(rim(x, Math.sign(z) || 1) - 90, rim(x, Math.sign(z) || 1), Math.abs(z));
      const k = (0.80 + n2 * 0.42) * (1 - edge * 0.3);
      const o = (j * lw + i) * 4;
      img.data[o] = c.r * 255 * k;
      img.data[o + 1] = c.g * 255 * k;
      img.data[o + 2] = c.b * 255 * k;
      img.data[o + 3] = 255;
    }
    lg.putImageData(img, 0, 0);
    g.imageSmoothingQuality = 'high';
    g.drawImage(low, 0, 0, w, h);
    g.lineCap = 'round';
    g.lineJoin = 'round';

    // Nét khắc uốn lượn: một nét tối, một nét sáng lệch xuống
    const carve = (pts, width, a = 1) => {
      line(g, pts, width, `rgba(34,22,48,${0.30 * a})`);
      line(g, pts, width * 0.5, `rgba(255,236,214,${0.20 * a})`, width * 0.45);
    };
    for (let i = 0; i < 46; i++) {
      const x0 = rand(-half, half - 300);
      const L = rand(240, 760);
      const amp = rand(20, 90);
      const z0 = rand(-hw + 50, hw - 50);
      const ph = rng() * 6;
      const pts = [];
      for (let t = 0; t <= 1.001; t += 0.03) pts.push([x0 + L * t, z0 + Math.sin(ph + t * rand(3.6, 3.7)) * amp * (0.4 + t)]);
      carve(pts, rand(3, 6));
    }
    for (let i = 0; i < 24; i++) carve(spiral(rand(-half + 60, half - 60), rand(-hw + 70, hw - 70), 4, rand(34, 84), rand(1.2, 2.2), rng() * 6), rand(3, 5), 0.8);
    for (const a of arcs) carve(a, 7, 1.2);
    for (const f of flows) carve(f, 15, 0.9);

    // Vết nứt phía phe Xanh
    for (let i = 0; i < 60; i++) {
      let [x, z] = [rand(-half - 60, -80), rand(-hw, hw)];
      let a = rng() * 6.28;
      const pts = [[x, z]];
      for (let k = 0; k < 9; k++) { a += rand(-0.7, 0.7); x += Math.cos(a) * rand(8, 26); z += Math.sin(a) * rand(8, 26); pts.push([x, z]); }
      line(g, pts, rand(1.5, 3), 'rgba(30,20,60,0.42)');
    }
    // Khóm cỏ, hoa dại phía phe Đỏ
    for (let i = 0; i < 5200; i++) {
      const x = rand(120, half + 150);
      const z = rand(-hw - 40, hw + 40);
      if (rng() > smooth(120, 760, x) * smooth(0.36, 0.6, noise(x / 74 + 90, z / 74 + 41, 3) < 0.55 ? 0.6 : 0.4)) continue;
      // Nhiều lá mảnh toả mọi hướng, nhìn từ trên xuống như thảm cỏ
      g.strokeStyle = rng() < 0.5 ? 'rgba(48,84,34,0.30)' : 'rgba(170,192,100,0.24)';
      g.lineWidth = rand(1, 2);
      g.beginPath();
      for (let k = 0; k < 4; k++) {
        const [a, l, ox, oz] = [rng() * 6.283, rand(4, 10), rand(-9, 9), rand(-9, 9)];
        g.moveTo(px(x) + ox, pz(z) + oz);
        g.quadraticCurveTo(px(x) + ox + Math.cos(a) * l * 0.6, pz(z) + oz + Math.sin(a) * l * 0.6, px(x) + ox + Math.cos(a + 0.5) * l, pz(z) + oz + Math.sin(a + 0.5) * l);
      }
      g.stroke();
    }
    for (let i = 0; i < 520; i++) {
      const x = rand(-half, half + 120);
      const z = rand(-hw - 30, hw + 30);
      if (rng() < 0.55 && Math.abs(z) < hw * 0.6) continue;
      g.fillStyle = pink(x) ? `rgba(255,${170 + rng() * 50},${190 + rng() * 40},${rand(0.4, 0.85)})` : `rgba(${140 + rng() * 40},${170 + rng() * 50},255,${rand(0.35, 0.75)})`;
      g.beginPath();
      g.ellipse(px(x), pz(z), rand(2, 4.4), rand(1.4, 2.6), rng() * 3, 0, 7);
      g.fill();
    }

    // Phù điêu xoắn ốc giữa cầu: vòng đá lát
    g.save();
    g.translate(px(0), pz(0));
    g.fillStyle = 'rgba(58,42,34,0.45)';
    g.beginPath(); g.arc(0, 0, 122, 0, 7); g.fill();
    for (const [r0, r1, n] of [[92, 118, 20], [66, 90, 15]]) {
      for (let i = 0; i < n; i++) {
        const [a0, a1] = [(i / n) * 6.283 + 0.025, ((i + 1) / n) * 6.283 - 0.025];
        const v = rand(-14, 14);
        g.fillStyle = `rgb(${172 + v},${147 + v},${112 + v})`;
        g.beginPath(); g.arc(0, 0, r1, a0, a1); g.arc(0, 0, r0, a1, a0, true); g.closePath(); g.fill();
        g.strokeStyle = 'rgba(255,240,214,0.35)';
        g.lineWidth = 2;
        g.beginPath(); g.arc(0, 0, r1 - 2, a0, a1); g.stroke();
      }
    }
    g.fillStyle = '#a98d68';
    g.beginPath(); g.arc(0, 0, 64, 0, 7); g.fill();
    g.restore();
    for (let k = 0; k < 3; k++) carve(spiral(0, 0, 4, 61, 1.5, (k * 6.283) / 3), 7, 1.3);

    // Sân bệ đá cổ
    for (const team of ['blue', 'red']) {
      const f = config.fountains[team];
      const [fx, fz] = toLocal(f.x, f.y);
      const tone = team === 'blue' ? [92, 96, 178] : [150, 128, 96];
      for (const [r0, r1, n] of [[f.radius * 0.72, f.radius, 22], [f.radius * 0.42, f.radius * 0.7, 14], [0, f.radius * 0.4, 1]]) {
        for (let i = 0; i < n; i++) {
          const gap = n > 1 ? 0.02 : 0;
          const [a0, a1] = [(i / n) * 6.283 + gap, ((i + 1) / n) * 6.283 - gap];
          const v = rand(-12, 12);
          g.fillStyle = `rgba(${tone[0] + v},${tone[1] + v},${tone[2] + v},0.9)`;
          g.beginPath(); g.arc(px(fx), pz(fz), r1 * 0.975, a0, a1); g.arc(px(fx), pz(fz), r0, a1, a0, true); g.closePath(); g.fill();
        }
      }
    }
  });

  // Lớp phát sáng: dây rune + nút tinh thể
  const glowMap = canvasTex(2048, 546, (g, w, h) => {
    g.scale(0.5, 0.5);
    g.fillStyle = '#000';
    g.fillRect(0, 0, w * 2, h * 2);
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    const col = (a) => {
      const grd = g.createLinearGradient(0, 0, 4096, 0);
      grd.addColorStop(0, `rgba(70,96,255,${a})`);
      grd.addColorStop(0.44, `rgba(78,120,255,${a})`);
      grd.addColorStop(0.56, `rgba(60,205,215,${a})`);
      grd.addColorStop(1, `rgba(70,220,190,${a})`);
      return grd;
    };
    for (const f of flows) { line(g, f, 30, col(0.08)); line(g, f, 13, col(0.20)); line(g, f, 5, col(0.34)); }
    for (const a of arcs) { line(g, a, 14, col(0.10)); line(g, a, 4, col(0.5)); }
    line(g, spiral(0, 0, 124, 125, 1), 5, col(0.6));
    for (const [x, z] of nodes) {
      const grd = g.createRadialGradient(px(x), pz(z), 0, px(x), pz(z), 60);
      grd.addColorStop(0, 'rgba(180,255,255,1)');
      grd.addColorStop(0.15, 'rgba(70,215,240,0.75)');
      grd.addColorStop(1, 'rgba(40,120,220,0)');
      g.fillStyle = grd;
      g.fillRect(px(x) - 60, pz(z) - 60, 120, 120);
    }
  });

  // Chi tiết gần: thớ đá và lá cỏ, lát lặp
  const detail = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = 'rgb(128,128,128)';
    g.fillRect(0, 0, w, h);
    const wrap = (fn) => { for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { g.save(); g.translate(ox, oy); fn(); g.restore(); } };
    for (let i = 0; i < 90; i++) {
      const [x, y, r] = [rng() * w, rng() * h, rand(20, 70)];
      const v = rng() < 0.5 ? 60 : 200;
      wrap(() => {
        if (x + r < 0 || x - r > w || y + r < 0 || y - r > h) return;
        const grd = g.createRadialGradient(x, y, 0, x, y, r);
        grd.addColorStop(0, `rgba(${v},${v},${v},0.16)`);
        grd.addColorStop(1, `rgba(${v},${v},${v},0)`);
        g.fillStyle = grd;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      });
    }
    for (let i = 0; i < 1500; i++) {
      const [x, y, a, l] = [rng() * w, rng() * h, rng() * 6.28, rand(3, 12)];
      g.strokeStyle = rng() < 0.5 ? 'rgba(40,40,40,0.26)' : 'rgba(225,225,225,0.22)';
      g.lineWidth = rand(1, 2.4);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
  }, { repeat: true, srgb: false });

  {
    const pos = [];
    const uv = [];
    const idx = [];
    const nx = 220;
    const nz = 8;
    for (let i = 0; i <= nx; i++) {
      const x = lerp(-half - cap, half + cap, i / nx);
      const [a, b] = [-rim(x, -1), rim(x, 1)];
      for (let j = 0; j <= nz; j++) {
        const z = lerp(a, b, j / nz);
        pos.push(x, 0, z);
        uv.push(x / TW + 0.5, 0.5 - z / TH);
        if (i < nx && j < nz) { const k = i * (nz + 1) + j; idx.push(k, k + 1, k + nz + 1, k + 1, k + nz + 2, k + nz + 1); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ map: groundMap, roughness: 0.92 });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uTime: shared.uTime, uGlow: { value: glowMap }, uDetail: { value: detail } });
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uGlow, uDetail;\nuniform float uTime;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec2 gp = vMapUv * vec2(${TW}.0, ${TH}.0);
          float dt = texture2D(uDetail, gp / 230.0).r * 0.6 + texture2D(uDetail, gp.yx / 610.0).r * 0.4;
          diffuseColor.rgb *= 0.42 + dt * 1.16;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          vec3 gl = texture2D(uGlow, vMapUv).rgb;
          float run = 0.55 + 0.45 * sin(abs(gp.x - ${TW / 2}.0) * 0.012 - uTime * 1.5 + sin(gp.y * 0.011) * 1.4);
          totalEmissiveRadiance += gl * (0.20 + 0.62 * run * run);`);
    };
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    group.add(m);
  }

  // Cỏ thấp mọc thật trên nửa đồng cỏ (cao dưới mắt cá nhân vật nên không che ai)
  {
    const blades = new Geo();
    for (let i = 0; i < 2600; i++) {
      const x = rand(230, half + 130);
      const edge = Math.sqrt(rng());
      const z = (rng() < 0.5 ? -1 : 1) * edge * (rim(x, 1) - 6);
      if (rng() > smooth(230, 800, x) * smooth(0.42, 0.62, noise(x / 60 + 7, z / 60 + 3) + edge * 0.12)) continue;
      const c = C(0x6f8f3c).lerp(C(0xb4c468), rng() * 0.6);
      const low = C(0x4c6a2c);
      for (let k = 0; k < 4; k++) {
        const [a, h, bx, bz] = [rng() * 6.283, rand(6, 12), x + rand(-6, 6), z + rand(-6, 6)];
        const [dx, dz] = [Math.cos(a), Math.sin(a)];
        const p0 = [bx - dz * 1.3, 0, bz + dx * 1.3];
        const p1 = [bx + dz * 1.3, 0, bz - dx * 1.3];
        const tip = [bx + dx * h * 0.6, h, bz + dz * h * 0.6];
        blades.tri(p0, p1, tip, low, low, c);
        blades.tri(p1, p0, tip, low, low, c);
      }
    }
    const m = blades.mesh(worldMaterial({ roughness: 0.9 }, {}), { cast: false });
    const n = m.geometry.attributes.normal;
    for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); // sáng đều như mặt đất
    m.name = 'extra'; // mức đồ họa thấp sẽ ẩn
    group.add(m);
  }

  // ------------------------------------------------------------ Vách đá
  const rockMat = worldMaterial({ roughness: 0.9 }, { abyss: true });
  const chunks = new Map();
  const rocksAt = (x) => {
    const k = Math.floor(x / 640);
    if (!chunks.has(k)) chunks.set(k, new Geo());
    return chunks.get(k);
  };
  const ledges = []; // mặt đá trống để trồng cây: { x, y, z, r, d } (d: cách mép cầu)
  const column = (x, z, r, top, bottom, d, opt = {}) => {
    const v = 0.86 + rng() * 0.26;
    const capC = ramp(CAP, x).multiplyScalar(v);
    const side = ramp(ROCK, x).multiplyScalar(v);
    if (x > 150) capC.lerp(C(0x68625a), smooth(0.35, 0.75, noise(x / 42 + 11, z / 42 + 5)) * 0.85);
    else capC.lerp(C(0x4a4468), smooth(0.4, 0.8, noise(x / 50, z / 50)) * 0.6);
    rocksAt(x).rock(x, z, r, top, bottom, { sides: 5 + Math.floor(rng() * 3), color: side, cap: capC, rng, ...opt });
    ledges.push({ x, y: top, z, r, d });
  };
  const depth = (x, s) => -330 - noise(x / 260 + s * 3 + 50, s + 8, 2) * 720;
  // Suối và thác chảy qua các khe này nên không đặt đá chắn
  const streams = [
    { x: 1395, s: 1, w: 74, tint: 0x9fe4ff },
    { x: -1500, s: 1, w: 58, tint: 0x8fb4ff },
    { x: 520, s: -1, w: 52, tint: 0xa8dcff },
  ];
  const inStream = (x, s, pad = 0) => streams.some((q) => q.s === s && Math.abs(x - q.x) < q.w + pad);
  for (const s of [-1, 1]) {
    for (let x = -half - 120; x < half + 120; x += 50) {
      const R = rim(x, s);
      if (R < 60) continue;
      const jx = x + rand(-12, 12);
      if (!inStream(x, s, 20)) column(jx, s * (R + 2), rand(36, 48), -7 - rng() * 8, -260, 0, { tilt: 0.05 });
      column(jx + rand(-14, 14), s * (R + 58 + rng() * 16), rand(44, 60), inStream(x, s, 30) ? -92 : rand(-78, -30), depth(x, s) * 0.8, 58);
      if (rng() < 0.92) column(jx + rand(-20, 20), s * (R + 128 + rng() * 34), rand(48, 70), rand(-210, -110) - (inStream(x, s, 40) ? 90 : 0), depth(x, s), 130);
      if (rng() < 0.6) column(jx, s * (R + 206 + rng() * 60), rand(50, 80), rand(-430, -240), depth(x, s) - 120, 215);
      // Đá kê sát mép báo ranh giới đường đi
      if (rng() < 0.62 && !inStream(x, s, 12)) column(jx + 24, s * (Math.max(hw + 16, R - 12) + rng() * 10), rand(11, 21), rand(5, 17), -20, 0, { tilt: 0.3 });
    }
  }
  // Bịt lòng cầu để không nhìn xuyên
  const core = new Geo();
  for (let x = -half; x < half; x += 160) core.rock(x + 80, 0, hw * 0.86, -70, -420 - rng() * 260, { sides: 8, tilt: 0, color: ramp(ROCK, x).multiplyScalar(0.6), cap: 0x222233, rng });

  // Khối núi hai bên nhà chính, thấp dần ra xa
  const massif = (x0, x1, s, d0, d1, top, density = 0.9) => {
    for (let x = x0; x < x1; x += 96) for (let d = d0; d < d1; d += 92) {
      if (rng() > density || inStream(x, s, 60)) continue;
      const t = (d - d0) / (d1 - d0);
      const edgeX = Math.min(1, Math.min(x - x0, x1 - x) / 260 + 0.25);
      const y = top(t, x) * edgeX - (1 - edgeX) * 330 + rand(-34, 34);
      column(x + rand(-24, 24), s * (hw + 60 + d + rand(-20, 20)), rand(66, 98), y, -900, d + 60);
    }
  };
  massif(760, 2100, 1, 190, 1050, (t) => lerp(-150, -330, t));
  massif(560, 2150, -1, 200, 860, (t) => lerp(-120, 90, t));
  massif(-2150, -900, -1, 210, 840, (t) => lerp(-110, 120, t));
  massif(-2150, -1080, 1, 200, 760, (t) => lerp(-160, -360, t));
  // Hốc đá có đền nhỏ ở mép giữa cầu, như trong tranh
  massif(-60, 330, -1, 150, 330, () => -60, 1);
  // Vòng đá sau bệ đá cổ
  for (const s of [-1, 1]) for (let a = -1.45; a <= 1.45; a += 0.17) for (const k of [0, 1, 2]) {
    const R = 455 + k * 105 + rng() * 26;
    column(s * (half - 210 + Math.cos(a) * R), Math.sin(a) * R * 1.0, rand(56, 84), [-24, 16, 74][k] + rand(-18, 22) - (Math.abs(a) > 1.1 ? 60 : 0), -800, 90 + k * 100);
  }
  for (const g of [...chunks.values(), core]) group.add(g.mesh(rockMat));

  // ------------------------------------------------------------ Cây hoa
  const bark = worldMaterial({ roughness: 0.9 }, { abyss: true });
  const leafMat = worldMaterial({ map: tex.leaf, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 }, { abyss: true, wind: 2.6 });
  // Mặt sau của tấm lá vẫn nhận sáng theo tán cây, không bị tối đen
  const leafCompile = leafMat.onBeforeCompile;
  leafMat.onBeforeCompile = (sh) => {
    leafCompile(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
  };
  const depthLeaf = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex.leaf, alphaTest: 0.45 });
  const wood = new Geo();
  const leaves = new Map();
  const leafGeo = (x) => {
    const k = Math.floor(x / 900);
    if (!leaves.has(k)) leaves.set(k, new Geo());
    return leaves.get(k);
  };
  const LEAF = {
    pink: { top: [0xffb8bc, 0xffa0aa, 0xfb8f9e], low: [0xc65a72, 0xb84c6a, 0xaa4664] },
    blue: { top: [0x9ab8ff, 0x86a4ff, 0xaab0ff], low: [0x4a5cc4, 0x4252b4, 0x5a54bc] },
    green: { top: [0x86b04a, 0x72a040, 0x9bbd58], low: [0x2f5a26, 0x2a5024, 0x3a6328] },
    teal: { top: [0x5f7fd0, 0x4d8fc0, 0x7a6fd0], low: [0x24306e, 0x1f3a68, 0x33286e] },
  };
  const puff = (g, cx, cy, cz, r, pal, count, y0, y1, cardSize) => {
    for (let i = 0; i < count; i++) {
      const u = 1 - (2 * (i + 0.5)) / count;
      const a = i * 2.39996 + rng();
      const q = Math.sqrt(1 - u * u);
      const n = [Math.cos(a) * q, u, Math.sin(a) * q];
      if (n[1] < -0.55) continue;
      const k = r * rand(0.78, 1.02);
      const p = [cx + n[0] * k, cy + n[1] * k * 0.74, cz + n[2] * k];
      const t = clamp01((p[1] - y0) / (y1 - y0));
      const c = mix(pick(pal.low), pick(pal.top), t * 0.9 + rng() * 0.2);
      const dark = mix(pick(pal.low), pick(pal.top), t * 0.75);
      const nn = [n[0] * 0.75, n[1] * 0.8 + 0.45, n[2] * 0.75];
      const l = Math.hypot(...nn);
      g.card(p, [n[0] + rand(-0.4, 0.4), n[1] + 0.5 + rand(-0.3, 0.3), n[2] + rand(-0.4, 0.4)], cardSize * rand(0.8, 1.25), rng() * 6.28, c, nn.map((v) => v / l), dark);
    }
  };
  function pick(a) { return a[Math.floor(rng() * a.length)]; }
  const treeSpots = [];
  const tree = (x, y, z, H, pal, spread = 1) => {
    const dark = pal === LEAF.pink ? 0x3f2a2c : 0x35294e;
    const light = pal === LEAF.pink ? 0x7a5748 : 0x6a5490;
    const lean = rng() * 6.28;
    const bend = H * rand(0.12, 0.26);
    const top = [x + Math.cos(lean) * bend, y + H * 0.6, z + Math.sin(lean) * bend];
    const r0 = H * 0.085;
    wood.sweep([[x, y - 12, z], [x - Math.cos(lean) * bend * 0.45, y + H * 0.22, z - Math.sin(lean) * bend * 0.45], [x + Math.cos(lean) * bend * 0.3, y + H * 0.42, z + Math.sin(lean) * bend * 0.3], top],
      (t) => r0 * (1.25 - t * 0.85 + Math.max(0, 0.14 - t) * 5), { seg: 8, sides: 6, color: dark, tip: light, twist: 1.6, ridge: 0.12 });
    for (let i = 0; i < 4; i++) {
      const a = lean + 0.6 + i * 1.57 + rand(-0.4, 0.4);
      const L = H * rand(0.16, 0.26);
      wood.sweep([[x, y + H * 0.05, z], [x + Math.cos(a) * L * 0.5, y + H * 0.045, z + Math.sin(a) * L * 0.5], [x + Math.cos(a) * L, y - 9, z + Math.sin(a) * L]], [r0 * 0.62, r0 * 0.16], { seg: 4, sides: 5, color: dark, tip: dark });
    }
    const g = leafGeo(x);
    const n = 5 + Math.floor(rng() * 3);
    const [y0, y1] = [y + H * 0.42, y + H * 1.02];
    for (let i = 0; i < n; i++) {
      const a = lean + (i / n) * 6.283 + rand(-0.3, 0.3);
      const d = (i ? H * rand(0.24, 0.36) : 0) * spread;
      const r = H * (i ? rand(0.18, 0.25) : 0.27);
      const c = [top[0] + Math.cos(a) * d, y + H * (i ? rand(0.58, 0.76) : 0.8), top[2] + Math.sin(a) * d];
      if (i) wood.sweep([[top[0], top[1] - H * 0.12, top[2]], [(top[0] + c[0]) / 2, c[1] - H * 0.09, (top[2] + c[2]) / 2], c], [r0 * 0.4, r0 * 0.14], { seg: 3, sides: 5, color: light, tip: light });
      puff(g, c[0], c[1], c[2], r, pal, Math.round(20 + r * 0.4), y0, y1, H * 0.1 + 6);
    }
    treeSpots.push([x, y, z, H]);
  };
  const shrub = (x, y, z, r, pal) => puff(leafGeo(x), x, y + r * 0.2, z, r, pal, 9 + Math.round(r * 0.35), y - r * 0.4, y + r, 8 + r * 0.3);

  const treeAt = (l) => treeSpots.some(([x, , z, H]) => Math.hypot(l.x - x, l.z - z) < H * 0.62);
  const flowers = [];
  for (const l of ledges) {
    if (l.r < 30) { if (rng() < 0.5) shrub(l.x + rand(-14, 14), l.y - 4, l.z + Math.sign(l.z) * 12, rand(9, 17), pink(l.x) ? LEAF.green : LEAF.teal); continue; }
    const s = Math.sign(l.z);
    const far = l.d >= 58;
    if (inStream(l.x, s, 46) && l.d < 200) continue;
    // Chiều cao tối đa để tán không che đường đi
    const room = ((l.d - 14) / 0.75 - l.y) * 0.96;
    const chance = l.d > 180 ? 0.24 : (pink(l.x) ? 0.42 : 0.25);
    if (far && l.y > -470 && rng() < chance && room > 85 && !treeAt(l)) {
      tree(l.x, l.y, l.z, Math.min(room, rand(105, 185)), pink(l.x) ? LEAF.pink : LEAF.blue, rand(0.95, 1.25));
    }
    const n = l.y < -480 ? 0 : Math.floor(rng() * 3.4);
    for (let i = 0; i < n; i++) {
      const a = rng() * 6.28;
      shrub(l.x + Math.cos(a) * l.r * 0.7, l.y, l.z + Math.sin(a) * l.r * 0.7, rand(10, l.d ? 24 : 13), pink(l.x) ? LEAF.green : LEAF.teal);
    }
    if (l.d < 140 && rng() < 0.4) flowers.push([l.x + rand(-20, 20), l.y + 9, l.z + rand(-16, 16)]);
  }

  // ------------------------------------------------------------ Cổng rễ và ao sau hai nhà chính
  const bigTree = (s, x, z, H, pal) => {
    const dark = s > 0 ? 0x3a2826 : 0x2e2450;
    const light = s > 0 ? 0x86614a : 0x7a66a8;
    tree(x, 10, z, H, pal, 1.35);
    for (let i = 0; i < 6; i++) {
      const a = (s > 0 ? Math.PI : 0) + (i - 2.5) * 0.5;
      const L = rand(120, 190);
      wood.sweep([[x, 42, z], [x + Math.cos(a) * L * 0.35, 44 + rng() * 20, z + Math.sin(a) * L * 0.35], [x + Math.cos(a) * L * 0.75, 14, z + Math.sin(a) * L * 0.75], [x + Math.cos(a) * L, -16, z + Math.sin(a) * L]],
        [17, 5], { seg: 9, sides: 6, color: light, tip: dark, twist: 2, ridge: 0.14 });
    }
  };
  bigTree(-1, -half - 330, -170, 250, LEAF.blue);
  bigTree(-1, -half - 330, 190, 220, LEAF.blue);
  bigTree(1, half + 330, 170, 255, LEAF.pink);
  bigTree(1, half + 330, -190, 225, LEAF.pink);

  const swirl = (r, a, b) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uNoise: { value: tex.cloud }, a: { value: C(a) }, b: { value: C(b) } },
      vertexShader: 'varying vec2 vP; void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vP; uniform float uTime; uniform sampler2D uNoise; uniform vec3 a, b;
        void main() {
          float r = length(vP);
          float t = atan(vP.y, vP.x) / 6.2832;
          float n = texture2D(uNoise, vP * 0.4 + vec2(sin(uTime * 0.07), uTime * 0.03)).r;
          float s = 0.5 + 0.5 * sin((t * 3.0 + r * 2.6 + n * 0.9 - uTime * 0.12) * 6.2832);
          gl_FragColor = vec4(mix(a, b, s * 0.7 + n * 0.4) * (0.75 + 0.5 * smoothstep(0.85, 1.0, r)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    m.rotation.x = -Math.PI / 2;
    return m;
  };
  const poolB = swirl(128, 0x3a0f6a, 0xd046f0);
  poolB.position.set(-half - 238, 3, 0);
  const poolR = swirl(104, 0x0d5a78, 0x8ff0f0);
  poolR.position.set(half + 238, 3, 0);
  group.add(poolB, poolR);
  const poolRim = new Geo();
  for (const [cx, R] of [[-half - 238, 134], [half + 238, 110]]) {
    for (let i = 0; i < 17; i++) {
      const a = (i / 17) * 6.283;
      poolRim.rock(cx + Math.cos(a) * R, Math.sin(a) * R, rand(17, 27), rand(6, 17), -60, { sides: 6, color: ramp(ROCK, cx).multiplyScalar(1.15), cap: ramp(CAP, cx).multiplyScalar(1.1), rng, tilt: 0.3 });
    }
  }
  // Mái cánh chuồn sau nhà Đỏ, tinh thể sau nhà Xanh
  for (const [a, L] of [[-0.95, 210], [-0.35, 250], [0.35, 250], [0.95, 210]]) {
    const bx = half + 415;
    const W = 62;
    const at = (t, u) => [bx - 40 + Math.sin(t * 2.2) * 34, 60 + t * L * 0.62, Math.sin(a) * t * L + u * W * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.1)) * Math.cos(a)];
    for (let i = 0; i < 9; i++) for (const u of [-1, 0]) {
      const [t0, t1] = [i / 9, (i + 1) / 9];
      const c0 = mix(0x274a9a, 0x7fb8ff, t0 + (i % 2) * 0.14);
      const c1 = mix(0x274a9a, 0x9fd0ff, t1);
      poolRim.quad(at(t0, u), at(t0, u + 1), at(t1, u + 1), at(t1, u), c0, c0, c1, c1, 0.12);
      poolRim.quad(at(t0, u + 1), at(t0, u), at(t1, u), at(t1, u + 1), c0, c0, c1, c1, 0.12);
    }
    wood.sweep([at(0, 0), at(0.5, 0), at(1, 0)], [7, 1.5], { seg: 8, sides: 5, color: 0x6b4a34, tip: 0xc9a05c });
  }
  const crystal = (x, y, z, h, r, c, lean) => poolRim.add(new THREE.OctahedronGeometry(1, 0), {
    p: [x, y + h * 0.32, z], r: [lean * rand(-1, 1), rng() * 6, lean * rand(-1, 1)], s: [r, h * 0.62, r], color: c, bottom: 0x2a1a5a, glow: 0.35, flat: true,
  });
  for (let i = 0; i < 26; i++) {
    const a = rand(-1.3, 1.3);
    const R = rand(455, 640);
    crystal(-(half - 210 + Math.cos(a) * R), rand(0, 40), Math.sin(a) * R, rand(50, 120), rand(11, 24), pick([0x9a5cff, 0x6f7dff, 0xc65cff]), 0.45);
  }
  for (const l of ledges) if (l.x < -500 && l.d > 50 && l.d < 260 && rng() < 0.12) crystal(l.x, l.y, l.z, rand(24, 52), rand(6, 12), pick([0x7f6cff, 0x58a0ff]), 0.5);
  // Đền nhỏ có tinh thể xanh ở hốc đá giữa cầu
  const altarX = 120;
  const altarZ = -(rim(altarX, -1) + 40);
  poolRim.rock(altarX, altarZ, 34, 6, -40, { sides: 8, color: 0x6a5a58, cap: 0x9a8a78, rng, tilt: 0.02 });
  for (let i = 0; i < 5; i++) crystal(altarX + rand(-14, 14), 5, altarZ + rand(-10, 10), rand(20, 38), rand(4, 8), 0x7fa8ff, 0.4);

  // Đèn lồng nấm phát sáng ven mép
  const glows = [];
  for (const s of [-1, 1]) for (let x = -half + 60; x < half; x += rand(130, 210)) {
    if (inStream(x, s, 30)) continue;
    const z = s * (rim(x, s) + 6);
    const red = pink(x);
    for (let i = 0; i < 3; i++) {
      const [qx, qz, h] = [x + rand(-12, 12), z + rand(-8, 8), rand(7, 15)];
      poolRim.add(new THREE.CylinderGeometry(1.1, 1.7, h, 5), { p: [qx, h / 2 - 5, qz], color: red ? 0xf2dcc0 : 0xb0b4f0 });
      poolRim.add(new THREE.SphereGeometry(1, 8, 5, 0, 6.3, 0, 1.7), { p: [qx, h - 6, qz], s: [h * 0.44, h * 0.36, h * 0.44], color: red ? 0xffa57a : 0x7ff0ff, bottom: red ? 0xffd9a0 : 0xd0ffff, glow: 0.8 });
    }
    glows.push([x, 8, z, 74, red ? 0xff9a6a : 0x4fc8ff, 0.42]);
  }
  for (const [x, y, z] of flowers) glows.push([x, y, z, rand(14, 24), pink(x) ? 0xffc2a0 : 0x8fc0ff, 0.75]);
  for (const [x, z] of nodes) {
    glows.push([x, 7, z, 110, 0x46d8ff, 0.4], [x, 7, z, 34, 0xbff4ff, 0.6]);
    poolRim.add(new THREE.OctahedronGeometry(1, 0), { p: [x, 4, z], r: [0, 0.5, 0], s: [5, 4, 5], color: 0x9ff6ff, glow: 1.2, flat: true });
  }
  glows.push([altarX, 24, altarZ, 170, 0x6f9cff, 0.75], [-half - 238, 20, 0, 460, 0xb03cff, 0.4], [half + 238, 20, 0, 380, 0x4fdcff, 0.35]);
  group.add(poolRim.mesh(worldMaterial({ roughness: 0.6 }, { abyss: true })), wood.mesh(bark), glowPoints(glows));
  for (const g of leaves.values()) {
    const m = g.mesh(leafMat);
    m.name = 'leaves';
    m.customDepthMaterial = depthLeaf;
    group.add(m);
  }

  // ------------------------------------------------------------ Nước: suối, thác nhiều tầng, sương toé
  const waterMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { ...shared, uNoise: { value: tex.cloud } },
    vertexShader: `attribute vec3 color; attribute float fall; varying vec2 vUv; varying vec3 vC; varying float vF; varying float vY;
      void main() { vUv = uv; vC = color; vF = fall; vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec2 vUv; varying vec3 vC; varying float vF; varying float vY; uniform float uTime; uniform sampler2D uNoise; uniform vec3 uAbyssA, uAbyssB;
      void main() {
        float v = vUv.y - uTime * mix(0.10, 0.42, vF);
        float a = texture2D(uNoise, vec2(vUv.x * mix(0.9, 1.7, vF) + sin(v * 3.0) * 0.03, v * mix(0.5, 0.20, vF))).r;
        float b = texture2D(uNoise, vec2(vUv.x * mix(2.0, 4.6, vF) + 0.3, v * mix(0.9, 0.34, vF) + 0.4)).r;
        float streak = smoothstep(0.35, 0.95, a * 0.6 + b * 0.55);
        float side = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
        float foam = streak * mix(0.55, 1.0, vF) + (1.0 - side) * 0.35;
        vec3 deep = vC * mix(vec3(0.30, 0.46, 0.62), vec3(0.48, 0.66, 0.85), vF);
        vec3 col = mix(deep, vec3(0.94, 0.99, 1.0), clamp(foam, 0.0, 1.0));
        float k = smoothstep(-250.0, -880.0, vY);
        gl_FragColor = vec4(mix(col, vec3(0.45, 0.60, 0.85), k * 0.6), side * mix(0.9, 0.86, vF) * (1.0 - k * 0.55));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const water = { pos: [], uv: [], col: [], fall: [], idx: [] };
  const ribbon = (knots, tint) => { // knots: [x, y, z, rộng, độ dốc 0..1]
    const c = C(tint);
    const path = [];
    const at = (i) => knots[Math.max(0, Math.min(knots.length - 1, i))];
    for (let i = 0; i < knots.length - 1; i++) for (let k = 0; k < 5; k++) {
      const t = k / 5;
      path.push(at(i).map((_, d) => {
        const [p0, p1, p2, p3] = [at(i - 1)[d], at(i)[d], at(i + 1)[d], at(i + 2)[d]];
        if (d === 1 || d === 4) return lerp(p1, p2, t * t * (3 - 2 * t));
        return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
      }));
    }
    path.push(knots[knots.length - 1]);
    let L = 0;
    path.forEach((p, i) => {
      const q = path[Math.min(path.length - 1, i + 1)];
      const o = path[Math.max(0, i - 1)];
      let [tx, tz] = [q[0] - o[0], q[2] - o[2]];
      const tl = Math.hypot(tx, tz) || 1;
      [tx, tz] = [tx / tl, tz / tl];
      if (i) L += Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]);
      const b = water.pos.length / 3;
      for (let j = 0; j <= 4; j++) {
        const u = j / 4 - 0.5;
        const bulge = p[4] ? (0.25 - u * u) * 40 : 0;
        water.pos.push(p[0] - tz * u * p[3] + tx * bulge, p[1], p[2] + tx * u * p[3] + tz * bulge);
        water.uv.push(j / 4, L / 190);
        water.col.push(c.r, c.g, c.b);
        water.fall.push(p[4]);
        if (i && j < 4) water.idx.push(b + j - 5, b + j, b + j + 1, b + j - 5, b + j + 1, b + j - 4);
      }
    });
  };
  const mists = [];
  for (const q of streams) {
    const s = q.s;
    const R = rim(q.x, s);
    const W = q.w * 1.7;
    const Z = (d) => s * (R + d);
    ribbon([
      [q.x + 250, 2, Z(-6), W * 0.4, 0], [q.x + 150, 2, Z(14), W * 0.6, 0], [q.x + 60, 1, Z(12), W * 0.85, 0], [q.x + 8, 0, Z(22), W, 0.2],
      [q.x, -14, Z(48), W, 1], [q.x, -82, Z(66), W * 1.04, 1], [q.x - 4, -88, Z(92), W * 1.1, 0.2], [q.x - 8, -96, Z(122), W * 1.1, 0.5],
      [q.x - 10, -200, Z(146), W * 1.15, 1], [q.x - 12, -330, Z(166), W * 1.25, 1], [q.x - 14, -338, Z(205), W * 1.35, 0.3],
      [q.x - 16, -420, Z(240), W * 1.4, 1], [q.x - 20, -700, Z(285), W * 1.7, 1], [q.x - 22, -905, Z(310), W * 2.1, 1],
    ], q.tint);
    if (s > 0) ribbon([[q.x - 20, -90, Z(96), W * 0.3, 0.2], [q.x - 90, -96, Z(116), W * 0.4, 0.3], [q.x - 118, -110, Z(140), W * 0.42, 1], [q.x - 128, -320, Z(178), W * 0.55, 1], [q.x - 138, -900, Z(252), W * 0.9, 1]], q.tint);
    mists.push([q.x, -78, Z(84), 150, 0.4], [q.x - 10, -325, Z(190), 240, 0.5], [q.x - 20, -870, Z(310), 560, 0.7], [q.x - 120, -310, Z(190), 150, 0.35]);
  }
  // Thác xa dưới vực
  for (const [x, z, w] of [[250, -1250, 190], [-900, -1500, 150], [1750, 1500, 220]]) {
    ribbon([[x, -240, z, w, 1], [x, -560, z + 20, w * 1.15, 1], [x, -900, z + 60, w * 1.5, 1]], 0x8fb8f0);
    mists.push([x, -860, z + 80, 620, 0.55]);
  }
  {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(water.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(water.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(water.col, 3));
    g.setAttribute('fall', new THREE.Float32BufferAttribute(water.fall, 1));
    g.setIndex(water.idx);
    const m = new THREE.Mesh(g, waterMat);
    m.renderOrder = 2;
    group.add(m);
    const mg = glowPoints(mists.map(([x, y, z, s, k]) => [x, y, z, s, 0x9fc4ea, k * 0.6]), { pulse: 0.16 });
    mg.renderOrder = 3;
    mg.name = 'extra';
    group.add(mg);
  }

  // ------------------------------------------------------------ Vực sâu: phế tích, sông sương
  const abyssMap = canvasTex(1536, 1536, (g, w, h) => {
    const img = g.createImageData(w / 4, h / 4);
    const W4 = w / 4;
    const wide = 16000 / 8600; // texture phủ rộng hơn vùng có phế tích để không lộ mép
    for (let y = 0; y < h / 4; y++) for (let x = 0; x < W4; x++) {
      const [u, v] = [(x / W4 - 0.5) * wide, (y / W4 - 0.5) * wide];
      const n = noise(x / 17, y / 17, 4);
      // u + là hướng nhà Đỏ
      const c = ramp([[-0.5, 0x3a2272], [-0.2, 0x26347c], [0.05, 0x1c3a78], [0.3, 0x17404c], [0.5, 0x153a36]], u + (n - 0.5) * 0.3).convertLinearToSRGB();
      const river = Math.exp(-(((v - Math.sin(u * 9) * 0.05 + 0.13 - n * 0.12) / 0.035) ** 2)) + 0.8 * Math.exp(-(((v + Math.sin(u * 7 + 1) * 0.06 - 0.2 - n * 0.1) / 0.03) ** 2));
      const k = 0.62 + n * 0.75;
      const i = (y * W4 + x) * 4;
      img.data[i] = Math.min(255, c.r * 255 * k + river * 80);
      img.data[i + 1] = Math.min(255, c.g * 255 * k + river * 118);
      img.data[i + 2] = Math.min(255, c.b * 255 * k + river * 150);
      img.data[i + 3] = 255;
    }
    const t = document.createElement('canvas');
    t.width = W4; t.height = h / 4;
    t.getContext('2d').putImageData(img, 0, 0);
    g.imageSmoothingQuality = 'high';
    g.drawImage(t, 0, 0, w, h);
  });
  const abyss = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000), new THREE.MeshBasicMaterial({ map: abyssMap, fog: false }));
  abyss.rotation.x = -Math.PI / 2;
  abyss.position.y = -905;
  group.add(abyss);

  const ruins = new Geo();
  const rc = (x, k = 1) => ramp([[-1800, 0x5a4a9c], [0, 0x3f5fa0], [1800, 0x3a6a66]], x).multiplyScalar(k);
  const slabs = (cx, cz, R, y) => {
    for (const [k, r] of [[0, R], [1, R * 0.72]]) ruins.rock(cx, cz, r, y + k * 26, -920, { sides: 14, color: rc(cx, 0.8), cap: rc(cx, 1.15), rng, tilt: 0.01, taper: 1.05 });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 6.283 + rng() * 0.2;
      if (rng() < 0.75) ruins.rock(cx + Math.cos(a) * R * 1.24, cz + Math.sin(a) * R * 1.24, rand(24, 44), y + rand(-60, 40), -920, { sides: 6, color: rc(cx, 0.8), cap: rc(cx, 1.2), rng });
    }
  };
  for (const [x, z, R, y] of [[-700, -1130, 230, -640], [-60, -1560, 190, -700], [-1330, -1320, 180, -690], [-420, 1180, 210, -680], [380, 1330, 170, -720], [-1250, 1420, 230, -700], [1250, -1500, 210, -660]]) slabs(x, z, R, y);
  for (let i = 0; i < 150; i++) {
    const s = rng() < 0.5 ? -1 : 1;
    const x = rand(-2300, 2300);
    ruins.rock(x, s * rand(760, 1900), rand(30, 110), rand(-840, -590), -930, { sides: 6, color: rc(x, 0.75), cap: rc(x, rand(0.9, 1.25)), rng });
  }
  // Cầu gãy dưới vực
  for (let i = 0; i < 11; i++) if (i !== 5 && i !== 6) ruins.add(new THREE.BoxGeometry(92, 24, 130), { p: [-1000 + i * 100, -690 - (i === 4 ? 30 : 0), -860 - i * 16], r: [0, 0.16, i === 4 ? 0.3 : 0], color: rc(-400, 1.15), bottom: 0x24305f });
  const ruinMat = worldMaterial({ roughness: 1 }, { abyss: true });
  group.add(ruins.mesh(ruinMat, { cast: false, receive: false }));

  // Các lớp sương trôi
  for (const [y, k, sc, sp] of [[-620, 0.5, 2.6, 0.006], [-400, 0.3, 3.4, -0.009]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(7600, 7600), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { ...shared, uNoise: { value: tex.cloud } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vUv; uniform float uTime; uniform sampler2D uNoise;
        void main() {
          float n = texture2D(uNoise, vUv * ${sc.toFixed(1)} + vec2(uTime * ${sp.toFixed(4)}, 0.0)).r * texture2D(uNoise, vUv * ${(sc * 2.3).toFixed(1)} - vec2(0.0, uTime * ${(sp * 1.4).toFixed(4)})).r;
          vec3 c = mix(vec3(0.24, 0.20, 0.55), mix(vec3(0.20, 0.36, 0.72), vec3(0.20, 0.44, 0.50), smoothstep(0.5, 0.75, vUv.x)), smoothstep(0.2, 0.5, vUv.x));
          float e = smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x) * smoothstep(0.0, 0.2, vUv.y) * smoothstep(1.0, 0.8, vUv.y);
          gl_FragColor = vec4(c, smoothstep(0.12, 0.7, n) * ${k.toFixed(2)} * e);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    m.renderOrder = 1;
    m.name = 'extra';
    group.add(m);
  }

  // ------------------------------------------------------------ Vòng phép ở bệ đá cổ
  const rings = [];
  for (const team of ['blue', 'red']) {
    const f = config.fountains[team];
    const [x, z] = toLocal(f.x, f.y);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(f.radius * 2.1, f.radius * 2.1), new THREE.MeshBasicMaterial({
      map: tex.ring, color: team === 'blue' ? 0x58b4ff : 0xff8fb4, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 1.4, z);
    group.add(m);
    rings.push(m);
  }

  // ------------------------------------------------------------ Cánh hoa rơi, đom đóm bay quanh camera
  const N = 240;
  const seed = new Float32Array(N * 4).map(() => rng());
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(N * 3), 3));
  pg.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 4));
  const camU = { value: new THREE.Vector3() };
  const petals = new THREE.Points(pg, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { ...shared, uCam: camU, uMid: { value: new THREE.Vector4(mx, mz, ux, uz) } },
    vertexShader: `attribute vec4 seed; uniform float uTime; uniform vec3 uCam; uniform vec4 uMid; varying vec4 vC; varying float vR; varying float vKind;
      void main() {
        vec3 box = vec3(1900.0, 420.0, 1500.0);
        float fire = step(0.7, seed.w);
        vec3 vel = mix(vec3(34.0, -30.0, 16.0), vec3(6.0, 7.0, 5.0), fire);
        vec3 p = seed.xyz * box + vel * uTime * (0.7 + seed.w * 0.6);
        p.xz += vec2(sin(uTime * 0.9 + seed.x * 40.0), cos(uTime * 0.8 + seed.z * 40.0)) * 22.0;
        p.xz = mod(p.xz - uCam.xz, box.xz) + uCam.xz - box.xz * 0.5;
        p.y = mod(p.y, box.y) - 40.0;
        float along = dot(p.xz - uMid.xy, uMid.zw);
        float red = smoothstep(-260.0, 160.0, along + (seed.y - 0.5) * 300.0);
        vec3 petal = mix(vec3(0.42, 0.52, 1.0), vec3(1.0, 0.56, 0.68), red);
        vec3 bug = mix(vec3(0.35, 0.9, 1.0), vec3(1.0, 0.85, 0.42), red);
        vC = vec4(mix(petal, bug, fire), smoothstep(-40.0, 0.0, p.y) * smoothstep(380.0, 300.0, p.y) * mix(0.9, 0.5 + 0.5 * sin(uTime * 2.4 + seed.x * 60.0), fire));
        vR = uTime * (1.0 + seed.x * 2.0) + seed.y * 6.0;
        vKind = fire;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_PointSize = mix(5.0 + seed.y * 4.0, 9.0, fire) * 1200.0 / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying vec4 vC; varying float vR; varying float vKind;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float c = cos(vR), s = sin(vR);
        vec2 q = vec2(p.x * c - p.y * s, (p.x * s + p.y * c) * (1.6 + sin(vR * 1.7)));
        float leaf = smoothstep(0.95, 0.7, length(q));
        float bug = exp(-dot(p, p) * 5.0);
        gl_FragColor = vec4(vC.rgb, mix(leaf, bug, vKind) * vC.a);
        #include <colorspace_fragment>
      }`,
  }));
  petals.frustumCulled = false;
  petals.renderOrder = 4;
  scene.add(petals);

  // Bướm linh hồn chập chờn quanh cây
  const bf = [];
  for (let i = 0; i < 26; i++) {
    const s = rng() < 0.5 ? -1 : 1;
    const x = rand(-half, half);
    bf.push([x, rand(20, 70), s * (rim(x, s) + rand(0, 90)), rng() * 6.28, pink(x) ? 0xffb0d0 : 0x7fd8ff]);
  }
  {
    const g = new Geo();
    const seeds = [];
    for (const [x, y, z, ph, c] of bf) {
      for (const s of [-1, 1]) {
        const col = C(c);
        g.tri([0, 0, -3], [0, 0, 4], [s * 9, 0, 6], col, col, C(0xffffff));
        g.tri([0, 0, -3], [s * 9, 0, 6], [s * 8, 0, -6], col, C(0xffffff), col);
        for (let k = 0; k < 6; k++) seeds.push(x, y, z, ph);
      }
    }
    const geo = g.build();
    geo.setAttribute('home', new THREE.Float32BufferAttribute(seeds, 4));
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: shared, fog: false,
      vertexShader: `attribute vec3 color; attribute vec4 home; varying vec3 vC; uniform float uTime;
        void main() {
          vC = color;
          float t = uTime * 0.45 + home.w;
          vec3 p = position;
          p.y += abs(p.x) * sin(uTime * 13.0 + home.w * 5.0) * 0.95;
          float a = t * 1.7;
          p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz;
          p += home.xyz + vec3(sin(t) * 60.0 + sin(t * 2.7) * 16.0, sin(t * 1.9) * 14.0 + sin(uTime * 6.0 + home.w) * 2.0, cos(t * 1.3) * 34.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: 'varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0);\n#include <colorspace_fragment>\n}',
    }));
    m.frustumCulled = false;
    m.name = 'extra';
    group.add(m);
  }

  group.updateMatrixWorld(true);
  group.traverse((o) => { if (!rings.includes(o)) o.matrixAutoUpdate = false; });

  return {
    group, petals, toLocal,
    update(t, camTarget) {
      shared.uTime.value = t % 7200;
      camU.value.copy(camTarget);
      rings[0].rotation.z = t * 0.12;
      rings[1].rotation.z = -t * 0.12;
    },
  };
}
