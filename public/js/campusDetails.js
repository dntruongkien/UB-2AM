// Chi tiết chỉ để NHÌN của map THPT Uông Bí, dựng theo ảnh chụp trường và sa bàn phòng truyền thống:
// cầu thép, nhà đa năng (D), thang máy, sân thể thao, bồn cây. Va chạm nằm hết trong mapUongBi.js.
import * as THREE from 'three';
import { makeRng, canvasTex, textTex, LOW_END } from './campusKit.js';

const DIR = '/images/truong/';

/**
 * Texture chụp từ Blender. fallback: texture canvas dùng tạm trong lúc tải, và dùng luôn nếu tải lỗi.
 * noi = true: ảnh hướng mặt (*-noi.webp).
 */
export function photoTex(name, { fallback = null, noi = false, repeat = true } = {}) {
  const t = noi ? canvasTex(1, 1, (g) => { g.fillStyle = '#8080ff'; g.fillRect(0, 0, 1, 1); }, { srgb: false })
    : canvasTex(1, 1, (g) => { g.fillStyle = '#888'; g.fillRect(0, 0, 1, 1); });
  if (fallback) t.image = fallback.image;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = LOW_END ? 2 : 8;
  new THREE.ImageLoader().load(`${DIR}${name}${noi ? '-noi' : ''}.webp`, (img) => {
    t.dispose(); // ảnh mới khác cỡ nên phải tạo lại trên card đồ họa
    t.image = img;
    t.needsUpdate = true;
  }, undefined, () => console.warn('Map trường: không tải được ảnh', name));
  return t;
}

// ------------------------------------------------------------------ Cây
/** Bụi thấp trồng dày trong một dải: tấm lá dựng đứng, gốc sát đất. */
export function growShrubs(B, mat, x0, x1, z0, z1, y, h, seed, density = 5) {
  const rng = makeRng(seed * 53 + 11);
  const s = B._set(mat);
  const n = Math.ceil((x1 - x0) * (z1 - z0) * density) + 1;
  const col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const x = x0 + rng() * (x1 - x0);
    const z = z0 + rng() * (z1 - z0);
    const a = rng() * Math.PI;
    const hh = h * (0.75 + rng() * 0.35);
    const w = hh * (1.0 + rng() * 0.5);
    const dx = Math.cos(a) * w / 2;
    const dz = Math.sin(a) * w / 2;
    const lx = (rng() - 0.5) * hh * 0.5;
    const lz = (rng() - 0.5) * hh * 0.5;
    col.setScalar(0.85 + rng() * 0.35);
    const base = s.pos.length / 3;
    const up = [0, 1, 0];
    B._vert(s, [x - dx, y, z - dz], up, 0, 0, col, 0);
    B._vert(s, [x + dx, y, z + dz], up, 1, 0, col, 0);
    B._vert(s, [x + dx + lx, y + hh, z + dz + lz], up, 1, 0.97, col, 0.35);
    B._vert(s, [x - dx + lx, y + hh, z - dz + lz], up, 0, 0.97, col, 0.35);
    s.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

/** Vạn tuế: thân lùn, tàu lá cong toả tròn. */
export function growCycad(B, mats, x, y, z, size, seed) {
  const rng = makeRng(seed * 71 + 5);
  const trunk = 0.5 * size;
  B.tube(mats.bark, [x, y, z], [x, y + trunk, z], 0.2 * size, 0.16 * size, 8);
  const s = B._set(mats.tue);
  const col = new THREE.Color();
  for (let i = 0; i < 26; i++) {
    const a = i * 2.39996 + rng() * 0.2;
    const rise = 1.25 - (i / 26) * 1.35;
    const L = (1.15 + rng() * 0.25) * size;
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    col.setScalar(0.8 + 0.4 * (1 - i / 26));
    const base = s.pos.length / 3;
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      const out = L * (t * Math.cos(rise) + t * t * 0.25);
      const py = y + trunk + L * (Math.sin(rise) * t - 0.55 * t * t);
      for (const sd of [-1, 1]) B._vert(s, [x + dx * out - dz * sd * 0.24 * size, py, z + dz * out + dx * sd * 0.24 * size], [dx * 0.3, 0.95, dz * 0.3], sd * 0.5 + 0.5, t * 0.98, col, t * 0.4);
    }
    for (let k = 0; k < 4; k++) {
      const b = base + k * 2;
      s.idx.push(b, b + 2, b + 3, b, b + 3, b + 1);
    }
  }
}

/** Tùng tháp: nón lá dày, nhìn kín như cây cắt tỉa. */
export function growCone(B, mats, x, y, z, h, r, seed) {
  const rng = makeRng(seed * 41 + 9);
  const s = B._set(mats.tung);
  const col = new THREE.Color();
  B.tube(mats.bark, [x, y, z], [x, y + h * 0.8, z], 0.06, 0.02, 5);
  const n = Math.round(70 + h * 46);
  for (let i = 0; i < n; i++) {
    const t = 1 - Math.sqrt(1 - (i + rng()) / n * 0.985);
    const a = i * 2.39996;
    const rr = r * (1 - t) * (0.82 + rng() * 0.2) + 0.02;
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const c = [x + dx * rr * 0.8, y + 0.1 + t * h, z + dz * rr * 0.8];
    const w = (0.2 + 0.34 * (1 - t)) * Math.min(1, h / 1.8);
    const tilt = 0.35;
    const o = [dx * tilt * w, 0.94 * w, dz * tilt * w];
    col.setScalar(0.7 + rng() * 0.45 + t * 0.15);
    const base = s.pos.length / 3;
    const nn = [dx * 0.8, 0.55, dz * 0.8];
    for (const [u, v] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
      B._vert(s, [c[0] - dz * u * w * 0.6 + o[0] * v, c[1] + o[1] * v, c[2] + dx * u * w * 0.6 + o[2] * v], nn, u * 0.5 + 0.5, v, col, t * 0.25);
    }
    s.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

// ------------------------------------------------------------------ Cầu thép nối Tòa 3 (E) và Tòa 4 (G)
/** Thép hình chữ I nằm ngang theo trục 'x' hoặc 'z', tâm (x,y,z). */
function iBeam(B, mat, axis, len, h, w, x, y, z, t = 0.03) {
  const bar = (hh, ww, yy) => B.box(mat, axis === 'x' ? len : ww, hh, axis === 'x' ? ww : len, x, yy, z);
  bar(t, w, y + h / 2 - t / 2);
  bar(t, w, y - h / 2 + t / 2);
  bar(h - t * 2, t * 0.8, y);
}

export function dressBridge({ B, M, mats, x, z, w, len, deckY, slabT, colX, colZ, postZs, arch }) {
  const { steel, rail, poly, black } = mats;
  const under = deckY - slabT;
  const bolt = (p, n) => B.tube(rail, p, [p[0] + n[0] * 0.022, p[1] + n[1] * 0.022, p[2] + n[2] * 0.022], 0.02, 0.02, 6);
  const gird = 0.42;
  // Dầm dọc chữ I hai bên và dầm ngang dày dưới sàn
  for (const s of [-1, 1]) iBeam(B, steel, 'z', len, gird, 0.24, x + s * colX, under - gird / 2, z);
  iBeam(B, steel, 'z', len, 0.24, 0.14, x, under - 0.12, z);
  for (let k = 0; k <= 8; k++) iBeam(B, steel, 'x', w - 0.5, 0.2, 0.12, x, under - 0.1, z - len / 2 + 0.25 + (k * (len - 0.5)) / 8, 0.022);
  // Mặt dưới sàn: nan tối, khe hở lọt sáng trời
  const slats = M.sign(canvasTex(256, 256, (g, ww, hh) => {
    g.fillStyle = '#23272d';
    g.fillRect(0, 0, ww, hh);
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? '#2d3239' : '#282c33';
      g.fillRect(0, i * 32 + 2, ww, 28);
      g.fillStyle = '#b9d2e6';
      for (const [a, b] of [[0.03, 0.44], [0.53, 0.95]]) g.fillRect(ww * a, i * 32, ww * (b - a), 2.4);
    }
  }), { glow: 0.55 });
  B.poly(slats, [[x - w / 2 + 0.1, under - 0.004, z - len / 2], [x + w / 2 - 0.1, under - 0.004, z - len / 2], [x + w / 2 - 0.1, under - 0.004, z + len / 2], [x - w / 2 + 0.1, under - 0.004, z + len / 2]], [0, -1, 0],
    { uvs: [[0, 0], [3, 0], [3, 5.5], [0, 5.5]] });
  // Dải thép bọc mép sàn, có gân
  for (const s of [-1, 1]) for (let k = 0; k <= 10; k++) B.box(steel, 0.05, slabT - 0.04, 0.05, x + s * (w / 2 + 0.02), deckY - slabT / 2, z - len / 2 + 0.1 + (k * (len - 0.2)) / 10);

  // Cột thép chữ H: hai cánh, bụng, bản mã nối giữa thân, đế có gân tăng cứng
  const top = under - gird;
  for (const sx of [-1, 1]) for (const cz of colZ) {
    const cx = x + sx * colX;
    for (const f of [-1, 1]) B.box(steel, 0.42, top - 0.04, 0.035, cx, top / 2 + 0.02, cz + f * 0.2);
    B.box(steel, 0.035, top - 0.04, 0.37, cx, top / 2 + 0.02, cz);
    B.box(steel, 0.68, 0.04, 0.68, cx, 0.03, cz);
    B.box(steel, 0.5, 0.035, 0.5, cx, top - 0.02, cz);
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      bolt([cx + a * 0.28, 0.05, cz + b * 0.28], [0, 1, 0]);
      B.poly(steel, [[cx + a * 0.2, 0.05, cz + b * 0.215], [cx + a * 0.2, 0.05, cz + b * 0.335], [cx + a * 0.2, 0.34, cz + b * 0.215]], [a, 0, 0]);
      B.poly(steel, [[cx + a * 0.2, 0.05, cz + b * 0.215], [cx + a * 0.2, 0.05, cz + b * 0.335], [cx + a * 0.2, 0.34, cz + b * 0.215]], [-a, 0, 0]);
    }
    for (const f of [-1, 1]) {
      B.box(steel, 0.36, 0.5, 0.02, cx, 2.5, cz + f * 0.227);
      for (const a of [-0.11, 0.11]) for (const y of [2.32, 2.44, 2.56, 2.68]) bolt([cx + a, y, cz + f * 0.237], [0, 0, f]);
    }
  }
  // Thanh giằng ngang giữa hai cột của mỗi khung
  for (const cz of colZ) {
    iBeam(B, steel, 'x', colX * 2 - 0.05, 0.24, 0.16, x, 3.06, cz);
    for (const s of [-1, 1]) B.box(steel, 0.02, 0.36, 0.26, x + s * (colX - 0.03), 3.06, cz);
  }

  // Mái vòm: trụ và nan ống, tấm nhựa xanh nhạt, nẹp nối
  const N = 14;
  const rib = (pz, r) => {
    for (const s of [-1, 1]) B.tube(rail, [x + s * (w / 2 - 0.12), deckY, pz], [x + s * w / 2, arch.y, pz], r, r, 7);
    for (let i = 0; i < N; i++) {
      const [ax, ay] = arch.at((i / N) * Math.PI);
      const [bx, by] = arch.at(((i + 1) / N) * Math.PI);
      B.tube(rail, [ax, ay, pz], [bx, by, pz], r, r, 6);
    }
  };
  postZs.forEach((dz, i) => {
    rib(z + dz, 0.062);
    if (i) rib(z + (dz + postZs[i - 1]) / 2, 0.03);
  });
  for (const t of [0, 0.17, 0.34, 0.5, 0.66, 0.83, 1]) {
    const [px, py] = arch.at(t * Math.PI);
    B.box(rail, 0.05, 0.05, len + 0.5, px, py, z);
  }
  for (let i = 0; i < 18; i++) {
    const [ax, ay] = arch.at((i / 18) * Math.PI, 1.03);
    const [bx, by] = arch.at(((i + 1) / 18) * Math.PI, 1.03);
    const hl = len / 2 + 0.25;
    B.poly(poly, [[ax, ay, z - hl], [ax, ay, z + hl], [bx, by, z + hl], [bx, by, z - hl]], [(ax + bx) / 2 - x, 1, 0]);
  }
  // Bậu chân trụ
  for (const dz of postZs) for (const s of [-1, 1]) B.box(black, 0.2, 0.03, 0.2, x + s * (w / 2 - 0.12), deckY + 0.015, z + dz);
}

// ------------------------------------------------------------------ Nhà đa năng (khối D)
const STEEL_BLUE = '#1b3f8f';

function doorTex() {
  // Cửa kính khung nhôm đen, sáu cánh, soi hắt ánh sân
  return canvasTex(1024, 640, (g, w, h) => {
    g.fillStyle = '#17181b';
    g.fillRect(0, 0, w, h);
    const n = 6;
    for (let i = 0; i < n; i++) {
      const x = (i * w) / n + 9;
      const cw = w / n - 18;
      for (const [y, ch] of [[14, 118], [150, h - 164]]) {
        const grd = g.createLinearGradient(x, y, x + cw * 0.4, y + ch);
        grd.addColorStop(0, '#6f8799');
        grd.addColorStop(0.35, '#3c4a55');
        grd.addColorStop(0.7, '#262e35');
        grd.addColorStop(1, '#4a4f50');
        g.fillStyle = grd;
        g.fillRect(x, y, cw, ch);
        g.fillStyle = 'rgba(255,255,255,0.09)';
        g.beginPath();
        g.moveTo(x + cw * 0.15, y + ch); g.lineTo(x + cw * 0.6, y); g.lineTo(x + cw * 0.85, y); g.lineTo(x + cw * 0.4, y + ch);
        g.fill();
      }
      g.fillStyle = '#c9ced3';
      g.fillRect(i % 2 ? x + 6 : x + cw - 12, 330, 6, 120);
    }
  }, { repeat: false });
}

function lotus(g, cx, cy, r, color) {
  g.fillStyle = color;
  for (const [a, k] of [[0, 1], [-0.5, 0.95], [0.5, 0.95], [-1.02, 0.86], [1.02, 0.86]]) {
    g.save();
    g.translate(cx, cy);
    g.rotate(a);
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(-r * 0.36, -r * 0.55 * k, 0, -r * k);
    g.quadraticCurveTo(r * 0.36, -r * 0.55 * k, 0, 0);
    g.fill();
    g.strokeStyle = '#ffffff';
    g.lineWidth = r * 0.05;
    g.stroke();
    g.restore();
  }
}

function mottoTex() {
  return canvasTex(384, 1152, (g, w, h) => {
    g.fillStyle = '#f7f4ea';
    g.fillRect(0, 0, w, h);
    // Cờ đỏ sao vàng cách điệu trên vòng tròn thể thao
    g.fillStyle = '#d6202a';
    g.beginPath(); g.moveTo(90, 60); g.quadraticCurveTo(190, 20, 300, 66); g.lineTo(272, 168); g.quadraticCurveTo(180, 128, 104, 176); g.fill();
    g.fillStyle = '#ffe300';
    g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const r = i % 2 ? 14 : 34; g.lineTo(192 + Math.cos(a) * r, 104 + Math.sin(a) * r); }
    g.fill();
    g.lineWidth = 7;
    ['#0b6fb8', '#e8a916', '#1b1b1b', '#1f9a4c', '#d6202a'].forEach((c, i) => { g.strokeStyle = c; g.beginPath(); g.arc(112 + i * 40, 212 + (i % 2) * 20, 23, 0, 7); g.stroke(); });
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    ['ĐOÀN KẾT', 'TRUNG THỰC', 'CAO THƯỢNG'].forEach((t, i) => {
      const y = 380 + i * 205;
      g.fillStyle = 'rgba(90,60,30,0.35)';
      g.fillRect(40, y - 100, w - 80, 3);
      g.fillStyle = '#b3201f';
      g.font = '900 52px "Segoe UI", system-ui, sans-serif';
      g.fillText(t, w / 2, y);
    });
    lotus(g, w / 2, 1120, 120, '#d6202a');
  }, { repeat: false });
}

function sportTex() {
  return canvasTex(384, 1152, (g, w, h) => {
    g.fillStyle = '#f7f4ea';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#17181b';
    g.fillStyle = '#17181b';
    g.lineCap = 'round';
    g.lineJoin = 'round';
    // Hình người chơi thể thao: đầu + các đường chi, toạ độ -1..1
    const men = [
      [[0.1, -0.8], [[0, -0.5, -0.1, 0.1], [0, -0.5, 0.45, -0.75], [0, -0.45, -0.5, -0.3], [-0.1, 0.1, 0.35, 0.35, 0.3, 0.85], [-0.1, 0.1, -0.35, 0.5, -0.7, 0.75]], [0.62, -0.95]],
      [[0.2, -0.75], [[0.1, -0.45, -0.1, 0.1], [0.1, -0.42, 0.5, -0.15], [0.1, -0.42, -0.35, -0.55, -0.6, -0.25], [-0.1, 0.1, 0.35, 0.2, 0.6, 0.6], [-0.1, 0.1, -0.35, 0.5, -0.8, 0.45]], null],
      [[-0.1, -0.8], [[-0.1, -0.5, -0.05, 0.1], [-0.1, -0.45, 0.4, -0.55], [-0.1, -0.45, -0.5, -0.1], [-0.05, 0.1, 0.4, 0.3, 0.75, 0.1], [-0.05, 0.1, -0.2, 0.5, -0.3, 0.9]], [0.85, 0.3]],
      [[0, -0.8], [[0, -0.5, 0, 0.1], [0, -0.45, 0.35, -0.8], [0, -0.45, -0.35, -0.8], [0, 0.1, 0.3, 0.45, 0.2, 0.9], [0, 0.1, -0.3, 0.45, -0.5, 0.8]], null],
    ];
    men.forEach(([head, limbs, ball], i) => {
      const cx = w / 2;
      const cy = 145 + i * 240;
      const k = 92;
      g.lineWidth = 21;
      for (const l of limbs) { g.beginPath(); for (let j = 0; j < l.length; j += 2) g.lineTo(cx + l[j] * k, cy + l[j + 1] * k); g.stroke(); }
      g.beginPath(); g.arc(cx + head[0] * k, cy + head[1] * k, 17, 0, 7); g.fill();
      if (ball) { g.fillStyle = '#d6202a'; g.beginPath(); g.arc(cx + ball[0] * k, cy + ball[1] * k, 15, 0, 7); g.fill(); g.fillStyle = '#17181b'; }
      g.fillRect(56, cy + 112, w - 112, 3);
    });
    lotus(g, w / 2, 1130, 90, '#d6202a');
  }, { repeat: false });
}

/** Hình khoác ngoài khối nhà đa năng. Mặt chính quay về -Z (sân thể thao), mặt +X nhìn ra đường giữa hai dãy nhà. */
export function dressGym({ B, M, mats, x, z, w, d, h, blockSign }) {
  const { wall, trim, gold, white, glass, stair, dark } = mats;
  const fz = z - d / 2;
  const sign = (text, bg, fg) => M.sign(textTex(text, { bg, fg, w: 1024, h: 150, size: 0.62, weight: 900 }), { glow: 0.1 });
  const doors = M.sign(doorTex(), { glow: 0.06, rough: 0.15 });

  // --- Mặt chính ---
  // Khung giữa nhô nhẹ, cao vượt chân mái như sa bàn
  B.box(trim, 5.6, h + 0.9, 0.22, x, (h + 0.9) / 2, fz - 0.08);
  B.box(gold, 5.9, 0.16, 0.34, x, h + 0.98, fz - 0.08);
  for (const s of [-1, 1]) B.box(gold, 0.14, h + 0.9, 0.26, x + s * 2.86, (h + 0.9) / 2, fz - 0.08);
  B.plane(doors, 4.6, 2.9, x, 1.5, fz - 0.2, Math.PI);
  for (const s of [-1, 1]) B.box(dark, 0.1, 3.0, 0.1, x + s * 2.34, 1.5, fz - 0.2);
  B.box(dark, 4.78, 0.1, 0.1, x, 3.0, fz - 0.2);
  // Mái đón mỏng trên cửa
  B.box({ top: trim, side: gold, bottom: trim }, 5.6, 0.2, 1.3, x, 3.32, fz - 0.72);
  B.plane(blockSign('D'), 1.35, 1.35, x, 4.42, fz - 0.21, Math.PI);
  B.plane(sign('NHÀ ĐA NĂNG', STEEL_BLUE, '#ffffff'), 4.5, 0.66, x, 5.72, fz - 0.21, Math.PI);
  B.plane(sign('TRƯỜNG THPT UÔNG BÍ', '#f7f4ea', '#c01f26'), 4.5, 0.62, x, 6.72, fz - 0.21, Math.PI);
  // Hai băng dọc hai bên
  const side = [M.sign(mottoTex(), { glow: 0.08 }), M.sign(sportTex(), { glow: 0.08 })];
  for (const s of [-1, 1]) {
    const bx = x + s * 4.75;
    B.box(trim, 2.35, h - 0.5, 0.16, bx, h / 2 - 0.05, fz - 0.06);
    B.plane(side[s > 0 ? 0 : 1], 1.95, 5.85, bx, 3.75, fz - 0.15, Math.PI);
  }
  B.box({ top: stair, side: stair }, 5.8, 0.1, 0.5, x, 0.05, fz - 0.3);

  // --- Mặt bên ---
  const bays = 5;
  const bay = (d - 0.7) / bays;
  for (const s of [-1, 1]) {
    const fx = x + s * (w / 2 + 0.02);
    const yaw = (s * Math.PI) / 2;
    // Gờ vàng chia tầng và mái hắt chạy suốt
    B.box({ top: trim, side: gold, bottom: trim }, 0.6, 0.16, d, fx + s * 0.26, 4.12, z);
    B.box(gold, 0.12, 0.1, d, fx + s * 0.03, h - 0.5, z);
    for (let k = 0; k < bays; k++) {
      const wz = z - d / 2 + 0.35 + (k + 0.5) * bay;
      // Dãy cửa sổ hẹp sát mái, từng cụm bốn ô
      for (let q = 0; q < 4; q++) {
        const zz = wz + (q - 1.5) * 0.82;
        B.box(white, 0.08, 1.34, 0.56, fx, 5.62, zz);
        B.box(glass, 0.11, 1.2, 0.42, fx, 5.62, zz);
        B.box(white, 0.14, 0.035, 0.42, fx, 5.62, zz);
      }
      const door = s > 0 && k === 2;
      if (door) {
        // Cửa hông kính đen nhìn ra đường
        B.plane(doors, 3.5, 2.8, fx + s * 0.07, 1.55, wz, yaw);
        B.box(dark, 0.14, 0.1, 3.7, fx, 3.0, wz);
        B.box({ top: stair, side: stair }, 0.4, 0.14, 4.0, fx + s * 0.2, 0.07, wz);
        for (const e of [-1, 1]) B.box(dark, 0.14, 3.0, 0.1, fx, 1.5, wz + e * 1.8);
      } else {
        B.box(white, 0.1, 1.94, 3.3, fx, 2.35, wz);
        for (let q = 0; q < 4; q++) {
          B.box(glass, 0.13, 1.28, 0.72, fx, 2.12, wz + (q - 1.5) * 0.8);
          B.box(glass, 0.13, 0.4, 0.72, fx, 3.05, wz + (q - 1.5) * 0.8);
        }
        B.box(trim, 0.3, 0.09, 3.5, fx + s * 0.08, 1.34, wz);
      }
      // Ống thoát nước mái
      if (k) B.tube(white, [fx + s * 0.32, 0.1, wz - bay / 2 + 0.45], [fx + s * 0.1, h - 0.1, wz - bay / 2 + 0.45], 0.05, 0.05, 6);
    }
    for (let k = 0; k <= bays; k++) B.box(wall, 0.24, h - 0.2, 0.5, fx + s * 0.04, h / 2, z - d / 2 + 0.35 + k * bay);
  }
}

// ------------------------------------------------------------------ Thang máy ở sảnh Tòa 4
export function dressElevator({ B, M, mats, x, y, z, yaw }) {
  const f = Math.cos(yaw);
  const door = M.sign(canvasTex(256, 512, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, w, 0);
    ['#8f979e', '#dfe4e8', '#aab2b9', '#7d858c', '#a5adb4', '#e6eaed', '#969ea5'].forEach((c, i, a) => grd.addColorStop(i / (a.length - 1), c));
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#23272b';
    g.fillRect(w / 2 - 2, 0, 4, h);
  }, { repeat: false }), { glow: 0.05, rough: 0.25 });
  const num = M.sign(textTex('01', { bg: '#101113', fg: '#ffb21e', w: 128, h: 96, size: 0.78 }), { glow: 0.9 });
  B.box(mats.granite, 2.5, 3.0, 0.08, x, y + 1.5, z + f * 0.03);
  B.box(mats.dark, 1.36, 2.3, 0.1, x, y + 1.15, z + f * 0.05);
  B.plane(door, 1.2, 2.18, x, y + 1.1, z + f * 0.115, yaw);
  B.box(mats.dark, 0.5, 0.3, 0.05, x, y + 2.58, z + f * 0.09);
  B.plane(num, 0.42, 0.24, x, y + 2.58, z + f * 0.125, yaw);
  B.box(mats.chrome, 0.16, 0.34, 0.03, x + 0.95, y + 1.25, z + f * 0.09);
  for (const dy of [-0.07, 0.07]) B.tube(mats.lamp, [x + 0.95, y + 1.25 + dy, z + f * 0.1], [x + 0.95, y + 1.25 + dy, z + f * 0.115], 0.035, 0.035, 8);
}

// ------------------------------------------------------------------ Sân thể thao sơn trên mặt sân (không có vật nổi)
export function paintCourts({ B, M, y = 0.012 }) {
  const paint = (cw, ch, draw) => {
    const m = M.std({ map: canvasTex(cw, ch, draw, { repeat: false }), rough: 0.88, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    m.userData.noShadow = true;
    return m;
  };
  const lay = (mat, x0, x1, z0, z1) => B.poly(mat, [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [0, 1, 0], { uvs: [[0, 0], [1, 0], [1, 1], [0, 1]] });
  const wear = (g, w, h, seed) => {
    // Sơn mòn, bụi sân
    const rng = makeRng(seed);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${rng() < 0.5 ? '70,62,50' : '235,228,212'},${0.03 + rng() * 0.07})`;
      g.beginPath(); g.ellipse(rng() * w, rng() * h, 3 + rng() * 26, 2 + rng() * 9, rng() * 3, 0, 7); g.fill();
    }
  };
  // Bóng rổ: nền vàng đất, khu dưới rổ màu cam
  lay(paint(768, 1408, (g, w, h) => {
    g.fillStyle = '#b99a5b';
    g.fillRect(0, 0, w, h);
    g.lineWidth = 9;
    g.strokeStyle = '#f6f2e6';
    const m = 36;
    const half = (flip) => {
      g.save();
      if (flip) { g.translate(w, h); g.rotate(Math.PI); }
      g.fillStyle = '#d8743a';
      g.fillRect(w / 2 - 118, m, 236, 270);
      g.strokeRect(w / 2 - 118, m, 236, 270);
      g.beginPath(); g.arc(w / 2, m + 270, 84, 0, Math.PI); g.stroke();
      g.beginPath(); g.moveTo(m + 44, m); g.lineTo(m + 44, m + 150); g.arc(w / 2, m + 74, 313, Math.PI - 0.245, 0.245, true); g.lineTo(w - m - 44, m); g.stroke();
      g.beginPath(); g.arc(w / 2, m + 60, 40, 0, Math.PI); g.stroke();
      g.restore();
    };
    half(false);
    half(true);
    g.strokeRect(m, m, w - m * 2, h - m * 2);
    g.beginPath(); g.moveTo(m, h / 2); g.lineTo(w - m, h / 2); g.stroke();
    g.fillStyle = '#d8743a';
    g.beginPath(); g.arc(w / 2, h / 2, 84, 0, 7); g.fill(); g.stroke();
    wear(g, w, h, 51);
  }), -60, -49.4, -4.6, 14.8);
  // Cầu lông: nền xanh lá
  lay(paint(512, 1024, (g, w, h) => {
    g.fillStyle = '#2f7d50';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#f2f5ee';
    g.lineWidth = 7;
    const [a, b, t, u] = [54, w - 54, 54, h - 54];
    g.strokeRect(a, t, b - a, u - t);
    for (const sx of [a + 32, b - 32]) { g.beginPath(); g.moveTo(sx, t); g.lineTo(sx, u); g.stroke(); }
    for (const yy of [t + 52, u - 52, h / 2 - 136, h / 2, h / 2 + 136]) { g.beginPath(); g.moveTo(a, yy); g.lineTo(b, yy); g.stroke(); }
    for (const [p, q] of [[t, h / 2 - 136], [h / 2 + 136, u]]) { g.beginPath(); g.moveTo(w / 2, p); g.lineTo(w / 2, q); g.stroke(); }
    wear(g, w, h, 52);
  }), -58.6, -51.2, -40.5, -26);
  // Đường chạy bốn làn sát tường rào phía Tây
  lay(paint(256, 2048, (g, w, h) => {
    g.fillStyle = '#7d6f6a';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#f1ede2';
    for (let i = 0; i <= 4; i++) g.fillRect(4 + (i * (w - 14)) / 4, 0, 6, h);
    for (const yy of [60, h - 66]) g.fillRect(0, yy, w, 6);
    g.font = '900 40px "Segoe UI", system-ui, sans-serif';
    g.textAlign = 'center';
    for (let i = 0; i < 4; i++) { g.fillText(String(i + 1), 4 + ((i + 0.5) * (w - 14)) / 4, 118); }
    wear(g, w, h, 53);
  }), -64.9, -61.0, -50.5, 18.5);
}
