// Map The Range: nhà kho cũ dùng làm bãi tập bắn.
//   - Người chơi đứng ở bệ lát đá phía Nam (z = 23), nhìn về phía Bắc (-Z) qua vòm đá.
//   - Hình nộm ở 10/20/30/40 m; khoảng |x| < 13.5, z > -19 luôn để trống làm đường bắn.
//   - Mái gỗ sập một mảng lớn, nắng rọi xuống sàn. Bên phải là gác tôn có cầu thang lên được.
// Hình nhìn thấy gom trong Batcher; đạn, lựu đạn và người chơi va vào các khối hộp ẩn.
import * as THREE from 'three';
import { CampusMaterials, Batcher, buildSkyVisibility, canvasTex, blotch, speckle, makeRng, LOW_END } from './campusKit.js';
import { buildSky, leafCards } from './campusWorld.js';

export const RANGE_SIZE = { hx: 18, hz: 26 };

const EAVE_Y = 7.6;   // chân mái ở 2 tường bên
const RIDGE_Y = 11.4; // nóc mái
const roofY = (x) => RIDGE_Y - (Math.abs(x) / RANGE_SIZE.hx) * (RIDGE_Y - EAVE_Y);

// Các mảng mái bị sập: tâm (x, z), bán trục (rx, rz)
const HOLES = [
  { x: 5.6, z: -1.5, rx: 5.6, rz: 7.6 },
  { x: -8.4, z: -15.5, rx: 2.4, rz: 2.8 },
];
const inHole = (x, z, grow = 0) => HOLES.some((h) => ((x - h.x) / (h.rx + grow)) ** 2 + ((z - h.z) / (h.rz + grow)) ** 2 < 1);

const SUN = new THREE.Vector3(0.40, 0.80, 0.36).normalize();

function makeRangeTextures() {
  const rng = makeRng(31);
  return {
    // Vữa cũ bong từng mảng lộ gạch (12 m x 6 m)
    wall: canvasTex(1536, 768, (g, w, h) => {
      const bricks = document.createElement('canvas');
      bricks.width = w; bricks.height = h;
      const b = bricks.getContext('2d');
      b.fillStyle = '#a08a6e';
      b.fillRect(0, 0, w, h);
      const bh = 12;
      const bw = 32;
      for (let y = 0; y < h / bh; y++) for (let x = -1; x < w / bw; x++) {
        const v = rng() * 34 - 17;
        b.fillStyle = `rgb(${156 + v},${112 + v * 0.9},${78 + v * 0.7})`;
        b.fillRect(x * bw + (y % 2) * bw / 2 + 1, y * bh + 1, bw - 2.5, bh - 2.5);
      }
      const src = b.getImageData(0, 0, w, h);
      const lat = [6, 12, 24, 48, 96].map((n) => ({ n, v: Float32Array.from({ length: n * n }, () => rng()) }));
      const noise = (x, y) => {
        let s = 0;
        let a = 0.5;
        for (const { n, v } of lat) {
          const fx = (x / w) * n;
          const fy = (y / h) * n;
          const [ix, iy] = [fx | 0, fy | 0];
          const tx = (fx - ix) ** 2 * (3 - 2 * (fx - ix));
          const ty = (fy - iy) ** 2 * (3 - 2 * (fy - iy));
          const [jx, jy] = [(ix + 1) % n, (iy + 1) % n];
          s += a * ((v[iy * n + ix] * (1 - tx) + v[iy * n + jx] * tx) * (1 - ty) + (v[jy * n + ix] * (1 - tx) + v[jy * n + jx] * tx) * ty);
          a *= 0.5;
        }
        return s;
      };
      const d = src.data;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const n = noise(x, y);
        const i = (y * w + x) * 4;
        const cover = (n - 0.355) / 0.012; // <0: lộ gạch, 0..1: mép vữa vỡ
        if (cover > 0) {
          const edge = Math.min(1, cover / 2);
          const tone = 0.86 + (n - 0.45) * 0.55;
          const grain = 1 + (rng() - 0.5) * 0.035;
          const k = tone * grain * (0.72 + 0.28 * edge);
          d[i] = 230 * k; d[i + 1] = 207 * k; d[i + 2] = 172 * k;
        }
      }
      g.putImageData(src, 0, 0);
      blotch(g, w, h, 26, rng, [[110, 84, 56, 0.20], [255, 238, 205, 0.18]], 70, 220);
      // Vệt nước chảy và ố chân tường
      for (let i = 0; i < 26; i++) {
        const x = rng() * w;
        const grd = g.createLinearGradient(0, 0, 0, h * (0.3 + rng() * 0.5));
        grd.addColorStop(0, 'rgba(86,64,44,0.22)');
        grd.addColorStop(1, 'rgba(86,64,44,0)');
        g.fillStyle = grd;
        g.fillRect(x, 0, 4 + rng() * 22, h);
      }
      const low = g.createLinearGradient(0, h * 0.78, 0, h);
      low.addColorStop(0, 'rgba(70,56,42,0)');
      low.addColorStop(1, 'rgba(62,54,40,0.55)');
      g.fillStyle = low;
      g.fillRect(0, h * 0.78, w, h * 0.22);
    }),
    beam: canvasTex(256, 512, (g, w, h) => {
      g.fillStyle = '#a57d55';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 420; i++) {
        g.fillStyle = i % 3 ? `rgba(70,38,14,${0.05 + rng() * 0.17})` : `rgba(226,186,138,${0.05 + rng() * 0.13})`;
        const x = rng() * w;
        const y = rng() * h;
        const l = 60 + rng() * 300;
        g.fillRect(x, y, 1 + rng() * 2.4, l);
        g.fillRect(x, y - h, 1 + rng() * 2.4, l);
      }
      for (let i = 0; i < 9; i++) {
        g.fillStyle = 'rgba(48,26,10,0.5)';
        g.fillRect(rng() * w, rng() * h * 0.7, 2, 60 + rng() * 130);
      }
      for (let i = 0; i < 6; i++) {
        const [x, y] = [20 + rng() * (w - 40), 30 + rng() * (h - 60)];
        for (let r = 11; r > 2; r -= 3) { g.fillStyle = r % 2 ? 'rgba(66,36,14,0.45)' : 'rgba(140,86,44,0.5)'; g.beginPath(); g.ellipse(x, y, r * 0.7, r * 1.3, 0, 0, 7); g.fill(); }
      }
    }),
    tile: canvasTex(1024, 1024, (g, w, h) => {
      const n = 4;
      const s = w / n;
      g.fillStyle = '#56504f';
      g.fillRect(0, 0, w, h);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const v = rng() * 16 - 8;
        g.fillStyle = `rgb(${164 + v},${150 + v},${142 + v})`;
        g.fillRect(x * s + 3, y * s + 3, s - 6, s - 6);
        g.strokeStyle = 'rgba(255,255,255,0.16)';
        g.lineWidth = 3;
        g.beginPath(); g.moveTo(x * s + 5, y * s + s - 6); g.lineTo(x * s + 5, y * s + 5); g.lineTo(x * s + s - 6, y * s + 5); g.stroke();
      }
      blotch(g, w, h, 34, rng, [[70, 58, 56, 0.24], [215, 205, 200, 0.16]], 60, 220);
      speckle(g, w, h, 3200, rng, ['rgba(60,52,50,0.16)', 'rgba(255,255,255,0.10)'], 0.5, 1.8);
      g.strokeStyle = 'rgba(50,42,40,0.6)';
      g.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        let [x, y] = [rng() * w, rng() * h];
        g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 6; k++) { x += rng() * 50 - 18; y += rng() * 50 - 18; g.lineTo(x, y); }
        g.stroke();
      }
    }),
    ground: canvasTex(1024, 1024, (g, w, h) => {
      g.fillStyle = '#b49c7f';
      g.fillRect(0, 0, w, h);
      blotch(g, w, h, 60, rng, [[112, 86, 62, 0.24], [226, 206, 172, 0.24], [92, 76, 62, 0.18]], 60, 260);
      speckle(g, w, h, 5000, rng, ['rgba(80,60,42,0.10)', 'rgba(250,232,200,0.10)'], 0.4, 1.2);
      g.strokeStyle = 'rgba(66,48,34,0.55)';
      for (let i = 0; i < 9; i++) {
        let [x, y] = [rng() * w, rng() * h];
        let a = rng() * 6.28;
        g.lineWidth = 1 + rng() * 2;
        g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 16; k++) { a += rng() * 1.2 - 0.6; x += Math.cos(a) * 20; y += Math.sin(a) * 20; g.lineTo(x, y); }
        g.stroke();
      }
    }),
    // Một bao: nền vải, đáy sẫm dần (v = 0 là đáy bao), đường chỉ khâu ở lưng chừng
    burlap: canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#c2a582';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < w; i += 4) {
        g.fillStyle = `rgba(84,58,36,${0.05 + rng() * 0.07})`;
        g.fillRect(i, 0, 1.5, h);
        g.fillRect(0, i, w, 1.5);
      }
      blotch(g, w, h, 12, rng, [[100, 70, 44, 0.22], [238, 212, 172, 0.22]], 30, 90);
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, 'rgba(255,240,214,0.14)');
      grd.addColorStop(0.42, 'rgba(60,38,22,0.05)');
      grd.addColorStop(0.62, 'rgba(56,36,22,0.5)');
      grd.addColorStop(1, 'rgba(44,28,16,0.75)');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(70,46,28,0.6)';
      g.fillRect(0, h * 0.5, w, 2);
    }),
    crate: canvasTex(256, 256, (g, w, h) => {
      const board = (x, y, bw, bh, v, along) => {
        g.fillStyle = `rgb(${176 + v},${158 + v},${130 + v})`;
        g.fillRect(x, y, bw, bh);
        for (let i = 0; i < 16; i++) {
          g.fillStyle = `rgba(80,58,36,${0.05 + rng() * 0.12})`;
          if (along) g.fillRect(x + rng() * bw, y, 1, bh); else g.fillRect(x, y + rng() * bh, bw, 1);
        }
        g.strokeStyle = 'rgba(50,36,24,0.6)';
        g.lineWidth = 2;
        g.strokeRect(x, y, bw, bh);
      };
      for (let i = 0; i < 6; i++) board(i * w / 6, 0, w / 6, h, rng() * 18 - 26, true);
      g.save();
      g.translate(w / 2, h / 2);
      g.rotate(-Math.PI / 4);
      board(-w * 0.62, -17, w * 1.24, 34, 6, false);
      g.restore();
      const f = 34;
      board(0, 0, w, f, 10, false); board(0, h - f, w, f, 4, false);
      board(0, f, f, h - 2 * f, 8, true); board(w - f, f, f, h - 2 * f, 0, true);
      g.fillStyle = '#4a4038';
      for (const x of [16, w - 16]) for (const y of [16, h - 16]) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
      blotch(g, w, h, 8, rng, [[90, 70, 50, 0.2]], 30, 90);
    }, { repeat: false }),
    panel: canvasTex(512, 512, (g, w, h) => {
      for (let i = 0; i < 16; i++) {
        const x = (i * w) / 16;
        const grd = g.createLinearGradient(x, 0, x + w / 16, 0);
        grd.addColorStop(0, '#8e8876'); grd.addColorStop(0.2, '#e2dcc6'); grd.addColorStop(0.7, '#cfc8b1'); grd.addColorStop(1, '#8e8876');
        g.fillStyle = grd;
        g.fillRect(x, 0, w / 16 + 1, h);
      }
      blotch(g, w, h, 18, rng, [[120, 84, 50, 0.24], [255, 250, 230, 0.14]], 40, 130);
      for (let i = 0; i < 26; i++) {
        g.fillStyle = `rgba(120,70,36,${0.10 + rng() * 0.2})`;
        g.fillRect(rng() * w, rng() * h, 2 + rng() * 5, 30 + rng() * 140);
      }
    }),
    block: canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#716a63';
      g.fillRect(0, 0, w, h);
      for (let y = 0; y < 8; y++) for (let x = -1; x < 4; x++) {
        const v = rng() * 18 - 9;
        g.fillStyle = `rgb(${148 + v},${138 + v},${126 + v})`;
        g.fillRect(x * 128 + (y % 2) * 64 + 2, y * 64 + 2, 124, 60);
      }
      blotch(g, w, h, 20, rng, [[60, 50, 44, 0.24]], 40, 120);
      speckle(g, w, h, 2600, rng, ['rgba(50,44,40,0.2)'], 0.5, 1.6);
    }),
  };
}

let textures = null; // giữ lại để mở lại chế độ bắn súng không phải vẽ lần nữa

export function buildTheRange(scene, { renderer = null } = {}) {
  const group = new THREE.Group();
  const frame = new THREE.Group(); // khối ẩn để đạn / chớp sáng va vào
  frame.visible = false;
  group.add(frame);
  const solids = [];
  const colliders = [];
  const ramps = [];
  const shade = []; // khối che trời để tính độ sáng trong nhà
  const { hx, hz } = RANGE_SIZE;

  const M = new CampusMaterials({ shade: [0.33, 0.32, 0.34] });
  textures = textures || makeRangeTextures();
  const T = textures;
  const B = new Batcher();
  const rng = makeRng(2077);
  const bump = (map, k) => (LOW_END ? {} : { bumpMap: map, bumpScale: k });

  // ---------------- Vật liệu ----------------
  const mWall = M.std({ map: T.wall, rough: 0.95, ...bump(T.wall, 2.2) }); // UV tự tính (12 x 6 m)
  const mStone = M.std({ color: 0xf2e6d2, map: M.tex.concrete, meters: 3.4, rough: 0.85, ...bump(M.tex.concrete, 1.5) });
  const mTile = M.std({ color: 0xc4b3aa, map: T.tile, meters: 3.0, rough: 0.7, env: 0.08, ...bump(T.tile, 1.6) });
  const mBand = M.std({ color: 0x6b5a54, map: M.tex.concrete, meters: 2.4, rough: 0.7, env: 0.15 });
  const mGround = M.std({ map: T.ground, meters: 9, rough: 0.94, ...bump(T.ground, 1.5) });
  const mBeam = M.std({ map: T.beam, rough: 0.86, vertexColors: true, ...bump(T.beam, 2.4) });
  const mSack = M.std({ map: T.burlap, rough: 0.96, vertexColors: true });
  const mPanel = M.std({ map: T.panel, meters: 3, rough: 0.6, metal: 0.15, env: 0.2, ...bump(T.panel, 2) });
  const mBlock = M.std({ map: T.block, meters: 3.2, rough: 0.95, ...bump(T.block, 2) });
  const mCrate = M.std({ map: T.crate, rough: 0.9, vertexColors: true, ...bump(T.crate, 2) });
  const mPlain = M.std({ rough: 0.75, vertexColors: true });
  const mSteel = M.std({ color: 0x8d949b, rough: 0.5, metal: 0.45, env: 0.5 });
  const mSteelDark = M.std({ color: 0x454c56, rough: 0.5, metal: 0.45, env: 0.45 });
  const mBlack = M.std({ color: 0x23262b, rough: 0.55, metal: 0.2, env: 0.3 });
  const mCable = M.std({ color: 0x2c2b2b, rough: 0.8 });
  const mGlow = M.std({ color: 0xffffff, emissive: 0xdff6ff, emissiveIntensity: 1.6, rough: 0.4 });
  const mDay = new THREE.MeshBasicMaterial({ color: 0xe9f3fb });
  mGlow.userData.noShadow = true;
  mDay.userData.noShadow = true;
  const mLeaf = M.std({ map: M.tex.leaf, rough: 0.8, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, alphaToCoverage: true, fx: 'leaf' });
  mLeaf.userData.sway = true;

  const tint = (v, spread = 0.12) => new THREE.Color(v).multiplyScalar(1 - spread / 2 + rng() * spread);

  // ---------------- Hàm dựng ----------------
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const proxyMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const proxy = (geometry, setup) => {
    const m = new THREE.Mesh(geometry, proxyMat);
    setup(m);
    frame.add(m);
    solids.push(m);
  };
  /** Khối vô hình: chặn đạn, và chặn người chơi + lựu đạn nếu collide. */
  const block = (w, h, d, x, y, z, collide = true) => {
    proxy(unitBox, (m) => { m.scale.set(w, h, d); m.position.set(x, y, z); });
    if (collide) colliders.push({ minX: x - w / 2, maxX: x + w / 2, minY: y - h / 2, maxY: y + h / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  };
  const deco = (mat, w, h, d, x, y, z, opt) => B.box(mat, w, h, d, x, y, z, opt);
  const solidBox = (mat, w, h, d, x, y, z, opt) => { deco(mat, w, h, d, x, y, z, opt); block(w, h, d, x, y, z); };

  // Khúc gỗ vuông nối 2 điểm, thớ gỗ chạy dọc thân. broken: đầu q bị gãy nham nhở
  const beam = (p, q, w, h = w, { color = 0xffffff, broken = false } = {}) => {
    const a = new THREE.Vector3(...p);
    const dir = new THREE.Vector3(...q).sub(a);
    const len = dir.length();
    dir.divideScalar(len);
    const up = Math.abs(dir.y) > 0.95 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
    const s = new THREE.Vector3().crossVectors(up, dir).normalize();
    const t = new THREE.Vector3().crossVectors(dir, s);
    const at = (l, u, v) => [0, 1, 2].map((i) => a.getComponent(i) + dir.getComponent(i) * l + s.getComponent(i) * u * w / 2 + t.getComponent(i) * v * h / 2);
    const c = tint(color, 0.2);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const ends = corners.map(() => (broken ? len - rng() * 0.9 : len));
    const shift = rng();
    corners.forEach(([u0, v0], i) => {
      const j = (i + 1) % 4;
      const [u1, v1] = corners[j];
      const n = s.clone().multiplyScalar(u0 + u1).addScaledVector(t, v0 + v1);
      const k = (i % 2 ? h : w) / 1.1;
      const e0 = ends[i] / 2.4;
      const e1 = ends[j] / 2.4;
      B.poly(mBeam, [at(0, u0, v0), at(0, u1, v1), at(ends[j], u1, v1), at(ends[i], u0, v0)], [n.x, n.y, n.z],
        { color: c, uvs: [[shift, shift], [shift + k, shift], [shift + k, shift + e1], [shift, shift + e0]] });
    });
    const cap = c.clone().multiplyScalar(broken ? 1.25 : 0.8);
    for (const [l, sg] of [[0, -1], [null, 1]]) {
      B.poly(mBeam, corners.map(([u, v], i) => at(l ?? ends[i], u, v)), [dir.x * sg, dir.y * sg, dir.z * sg], { color: cap, uvs: [[0, 0], [0.2, 0], [0.2, 0.08], [0, 0.08]] });
    }
  };
  const cable = (p, q, sag, r = 0.028, mat = mCable) => {
    const n = 12;
    let last = p;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const c = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t - sag * 4 * t * (1 - t), p[2] + (q[2] - p[2]) * t];
      B.tube(mat, last, c, r, r, 5);
      last = c;
    }
  };
  // Mảng tường phẳng, UV theo mét của texture tường. axis 'x': tường chạy theo X, quay mặt theo out
  const wallPoly = (axis, fixed, pts, out) => {
    const p3 = pts.map(([u, y]) => (axis === 'x' ? [u, y, fixed] : [fixed, y, u]));
    B.poly(mWall, p3, axis === 'x' ? [0, 0, out] : [out, 0, 0], { uvs: pts.map(([u, y]) => [u / 12 + (axis === 'x' ? 0 : 0.37), y / 7.6]) });
  };
  const crate = (w, h, d, x, y, z, color = 0xe6dcc8) => solidBox(mCrate, w, h, d, x, y + h / 2, z, { uv01: true, color: tint(color, 0.16) });

  // ---------------- Vỏ nhà kho ----------------
  B.chunk = 'shell';
  proxy(new THREE.PlaneGeometry(hx * 2, hz * 2), (m) => { m.rotation.x = -Math.PI / 2; });
  B.floor(mGround, -hx, hx, -hz, 15.2);
  for (const s of [-1, 1]) {
    wallPoly('z', s * hx, [[-hz, 0], [hz, 0], [hz, EAVE_Y + 0.14], [-hz, EAVE_Y + 0.14]], -s);
    wallPoly('x', s * hz, [[-hx, 0], [hx, 0], [hx, EAVE_Y + 0.14], [0, RIDGE_Y + 0.14], [-hx, EAVE_Y + 0.14]], -s);
    block(0.4, 12, hz * 2, s * (hx + 0.2), 6, 0, false);
    block(hx * 2, 12, 0.4, 0, 6, s * (hz + 0.2), false);
    // Chân tường xây gờ đá
    deco(mStone, 0.16, 0.42, hz * 2, s * (hx - 0.08), 0.21, 0);
    deco(mStone, hx * 2, 0.42, 0.16, 0, 0.21, s * (hz - 0.08));
  }

  // ---------------- Mái gỗ: từng tấm ván, chỗ sập gãy nham nhở ----------------
  B.chunk = 'roof';
  const plankW = 0.5;
  const woodDark = 0x8c7a6c;
  for (let z = -hz; z < hz; z += plankW) {
    const zc = z + plankW / 2;
    for (const s of [-1, 1]) {
      // Tìm khoảng mái còn lại trên dải ván này
      const runs = [];
      let start = 0;
      const jag = rng() * 0.9 - 0.45;
      const N = 72;
      for (let i = 0; i <= N; i++) {
        const u = (i / N) * hx;
        const open = i < N && inHole(s * u, zc, jag);
        if (open && start !== null) { if (u - start > 0.2) runs.push([start, u, true]); start = null; }
        if (!open && start === null) start = u;
      }
      if (start !== null) runs.push([start, hx, false]);
      for (const [u0, u1] of runs) {
        const c = tint(woodDark, 0.3);
        const lift = rng() * 0.05;
        // Lớp dưới so le từng tấm, lớp trên phẳng và chờm nhau để không lọt sáng
        const P = (u, dz, dy) => [s * u, roofY(u) + (dy || lift), zc + dz * (plankW / 2 + (dy ? 0.06 : 0.02))];
        const e0 = u0 > 0 ? [rng() * 0.7, rng() * 0.7] : [0, 0];
        const e1 = u1 < hx ? [rng() * 0.8, rng() * 0.8] : [0, 0];
        const L = u1 - u0;
        const uv = [[0, 0], [0.4, 0], [0.4, L / 2.4], [0, L / 2.4]];
        const sh = rng();
        const uvs = uv.map(([a, b]) => [a + sh, b + sh]);
        const quad = (dy, out) => B.poly(mBeam, [P(u0 + e0[0], -1, dy), P(u0 + e0[1], 1, dy), P(u1 - e1[1], 1, dy), P(u1 - e1[0], -1, dy)], out, { color: c, uvs });
        quad(0, [0, -1, 0]);
        quad(0.07, [0, -1, 0]);
        quad(0.09, [0, 1, 0]);
      }
    }
  }
  // Khối chặn đạn và khối che trời của mái (ô 2 x 2 m)
  for (let x = -hx + 1; x < hx; x += 2) for (let z = -hz + 1; z < hz; z += 2) {
    if (inHole(x, z)) continue;
    const y = roofY(x);
    proxy(unitBox, (m) => { m.scale.set(2.05, 0.1, 2); m.position.set(x, y + 0.08, z); m.rotation.z = -Math.sign(x) * Math.atan2(RIDGE_Y - EAVE_Y, hx); });
  }
  for (let x = -hx + 0.5; x < hx; x += 1) for (let z = -hz + 0.5; z < hz; z += 1) {
    if (inHole(x, z)) continue;
    const y = roofY(x);
    shade.push({ minX: x - 0.5, maxX: x + 0.5, minY: y, maxY: y + 1.44, minZ: z - 0.5, maxZ: z + 0.5 });
  }
  for (const s of [-1, 1]) {
    shade.push({ minX: s > 0 ? hx : -hx - 1.5, maxX: s > 0 ? hx + 1.5 : -hx, minY: 0, maxY: 13, minZ: -hz, maxZ: hz });
    shade.push({ minX: -hx, maxX: hx, minY: 0, maxY: 13, minZ: s > 0 ? hz : -hz - 1.5, maxZ: s > 0 ? hz + 1.5 : -hz });
  }

  // Xà gồ dọc nhà, xà nóc; đoạn qua lỗ thủng bị gãy cụt
  const longBeam = (x, y, w) => {
    let z0 = -hz;
    for (let z = -hz; z <= hz; z += 0.5) {
      const open = inHole(x, z, -0.7);
      if (open && z0 !== null) { if (z - z0 > 0.5) beam([x, y, z0], [x, y, z + 0.5 + rng()], w, w, { broken: true }); z0 = null; }
      if (!open && z0 === null) {
        z0 = z;
        let e = z;
        while (e < hz && !inHole(x, e, -0.7)) e += 0.5;
        beam([x, y, Math.min(hz, e)], [x, y, z - 0.6 - rng()], w, w, { broken: true });
        z = e;
        z0 = e < hz ? e : null;
        if (z0 === null) return;
      }
    }
    if (z0 !== null) beam([x, y, z0], [x, y, hz], w);
  };
  longBeam(0, RIDGE_Y - 0.42, 0.62);
  for (const x of [4.5, 9, 13.5]) for (const s of [-1, 1]) longBeam(s * x, roofY(x) - 0.2, 0.3);

  // Vì kèo: kèo nghiêng, cột sát tường, thanh chống chéo, đế đá, bản mã thép
  const plate = (x, y, z, w = 0.34, h = 0.7, d = 0.8) => {
    deco(mSteelDark, w, h, d, x, y, z);
    for (const oy of [-0.2, 0.2]) for (const s of [-1, 1]) B.tube(mSteel, [x + s * (w / 2), y + oy, z], [x + s * (w / 2 + 0.05), y + oy, z], 0.07, 0.07, 6);
  };
  const trussZ = [-25.4, -17.5, -9.5, -1.5, 6.5, 14.2, 25.4];
  for (const z of trussZ) {
    for (const s of [-1, 1]) {
      const px = s * (hx - 0.5);
      beam([px, 0.9, z], [px, EAVE_Y + 0.1, z], 0.62);
      deco(mStone, 0.9, 0.95, 0.9, px, 0.475, z);
      block(0.7, EAVE_Y, 0.7, px, EAVE_Y / 2, z);
      plate(s * (hx - 0.5), 5.1, z, 0.68, 0.5, 0.3);
      // Kèo nghiêng theo mái (gãy khi vướng lỗ thủng)
      let end = 0;
      for (let u = hx - 0.5; u > 0; u -= 0.4) if (inHole(s * u, z, -0.5)) { end = u; break; }
      beam([px, roofY(hx - 0.5) - 0.5, z], [s * end, roofY(end) - 0.55, z], 0.46, 0.5, { broken: end > 0 });
      if (end > 0) {
        let far = 0;
        for (let u = 0; u < hx; u += 0.4) if (inHole(s * u, z, -0.5)) { far = u; break; }
        if (far > 1) beam([0, roofY(0) - 0.55, z], [s * far, roofY(far) - 0.55, z], 0.46, 0.5, { broken: true });
      }
      beam([px, 5.2, z], [s * (hx - 3.6), roofY(hx - 3.6) - 0.7, z], 0.34, 0.36);
    }
    // Quá giang ngang (bỏ ở chỗ mái sập)
    if (Math.abs(z) > 20 || z > 10 || z === -17.5) beam([-hx + 0.5, EAVE_Y - 0.15, z], [hx - 0.5, EAVE_Y - 0.15, z], 0.5, 0.55);
  }
  // Quá giang gãy treo lủng lẳng bên dưới lỗ thủng
  beam([-hx + 0.5, EAVE_Y - 0.1, -1.5], [1.0, EAVE_Y - 0.1, -1.5], 0.52, 0.56, { broken: true });
  beam([hx - 0.5, EAVE_Y - 0.1, -1.5], [11.4, EAVE_Y - 0.3, -1.5], 0.52, 0.56, { broken: true });
  beam([0, RIDGE_Y - 0.6, 3.2], [0.25, 7.3, 2.6], 0.42, 0.42, { broken: true });
  beam([10.6, roofY(10.6) - 0.1, 3.0], [8.2, 7.5, 0.6], 0.24, 0.3, { broken: true });
  beam([2.6, 10.6, 2.0], [7.6, 9.9, 0.4], 0.55, 0.07, { broken: true });
  beam([4.2, 10.2, -6.8], [8.2, 9.3, -5.6], 0.5, 0.07, { broken: true });

  // ---------------- Tường hậu: cột gỗ, cửa sổ vòm đôi, ván bít ----------------
  B.chunk = 'north';
  const zN = -hz;
  for (const x of [-12.6, -6.4, 0, 6.4, 12.6]) {
    beam([x, 0.95, zN + 0.42], [x, roofY(x) - 0.5, zN + 0.42], 0.62);
    deco(mStone, 0.92, 1.0, 0.86, x, 0.5, zN + 0.43);
    block(0.8, 8, 0.8, x, 4, zN + 0.42);
    plate(x, 5.0, zN + 0.42, 0.68, 0.45, 0.68);
    for (const s of [-1, 1]) if (Math.abs(x) < 12) beam([x, 5.4, zN + 0.42], [x + s * 1.9, 7.3, zN + 0.42], 0.3, 0.32);
  }
  beam([-hx, 7.35, zN + 0.42], [hx, 7.35, zN + 0.42], 0.5, 0.5);

  // Cửa sổ vòm đôi. face(u, y, d) đổi toạ độ phẳng của tường sang 3D (d: nhô ra khỏi tường)
  const twinWindow = (face, out, cy, light, shutters) => {
    const HW = 0.5;
    const hBody = 1.9;
    for (const s of [-1, 1]) {
      const cu = s * 0.66;
      const arc = (r, d) => Array.from({ length: 13 }, (_, i) => face(cu + Math.cos((i / 12) * Math.PI) * r, cy + hBody / 2 + Math.sin((i / 12) * Math.PI) * r, d));
      const pane = light ? mDay : mBlack;
      B.poly(pane, [face(cu - HW, cy - hBody / 2, 0.02), face(cu + HW, cy - hBody / 2, 0.02), face(cu + HW, cy + hBody / 2, 0.02), face(cu - HW, cy + hBody / 2, 0.02)], out);
      B.poly(pane, arc(HW, 0.02), out);
      // Khung đá viền vòm
      const o = arc(HW + 0.17, 0.12);
      const n = arc(HW, 0.12);
      for (let i = 0; i < 12; i++) B.poly(mStone, [n[i], n[i + 1], o[i + 1], o[i]], out);
      for (const e of [-1, 1]) B.tube(mStone, face(cu + e * (HW + 0.08), cy - hBody / 2, 0.06), face(cu + e * (HW + 0.08), cy + hBody / 2, 0.06), 0.1, 0.1, 6);
      // Song sắt hoặc cánh chớp gỗ
      for (const k of [-0.25, 0, 0.25]) B.tube(mCable, face(cu + k, cy - hBody / 2, 0.08), face(cu + k, cy + hBody / 2 + 0.42 - Math.abs(k) * 0.5, 0.08), 0.022, 0.022, 5);
      for (const y of [-0.5, 0.1, 0.7]) B.tube(mCable, face(cu - HW, cy + y, 0.08), face(cu + HW, cy + y, 0.08), 0.022, 0.022, 5);
      if (shutters) for (const e of [-1, 1]) beam(face(cu + e * 0.24, cy - hBody / 2, 0.05), face(cu + e * 0.24, cy + hBody / 2 + 0.2, 0.05), 0.42, 0.05, { color: 0x8a7464 });
    }
    B.tube(mStone, face(-1.4, cy - hBody / 2 - 0.08, 0.12), face(1.4, cy - hBody / 2 - 0.08, 0.12), 0.12, 0.12, 6);
  };
  const north = (cx) => (u, y, d) => [cx + u, y, zN + d];
  const westW = (cz) => (u, y, d) => [-hx + d, y, cz - u];
  twinWindow(north(-9.5), [0, 0, 1], 2.7, true, false);
  for (const [cx, tilt] of [[-3.2, 0.03], [3.3, -0.05]]) {
    twinWindow(north(cx), [0, 0, 1], 2.7, false, false);
    // Ván ép và nẹp gỗ đóng bít
    const board = (x, y, w, h, a, color) => beam([cx + x - Math.cos(a) * w / 2, y - Math.sin(a) * w / 2, zN + 0.2], [cx + x + Math.cos(a) * w / 2, y + Math.sin(a) * w / 2, zN + 0.2], 0.05, h, { color });
    board(0, 2.75, 2.7, 1.25, tilt, 0xf6ead6);
    board(0.1, 3.75, 2.6, 0.24, -tilt * 2, 0xdcc8ac);
    board(-0.05, 1.75, 2.5, 0.2, tilt * 2.2, 0xd8c4a8);
    if (cx < 0) board(0.5, 1.55, 2.1, 0.95, -0.05, 0xeadcc4);
    else board(0, 1.45, 2.4, 0.16, 0.06, 0xdcc8ac);
  }
  for (const cz of [-20.5, -13.4, -5.4, 2.5, 10.4]) twinWindow(westW(cz), [1, 0, 0], 2.9, cz === 2.5, cz !== 2.5);

  // Máy thông gió, ống dẫn, tủ điện trên tường hậu bên phải
  deco(mSteelDark, 3.6, 2.1, 0.3, 4.5, 6.0, zN + 0.18);
  deco(mSteel, 1.7, 1.1, 0.42, 4.9, 6.2, zN + 0.3);
  for (let i = 0; i < 5; i++) deco(mSteelDark, 1.4, 0.07, 0.1, 4.9, 5.85 + i * 0.17, zN + 0.55);
  deco(mSteel, 0.5, 1.6, 0.4, 3.3, 6.0, zN + 0.3);
  deco(mGlow, 0.08, 0.05, 0.05, 3.3, 6.3, zN + 0.52);
  B.tube(mSteel, [5.7, 5.2, zN + 0.16], [5.7, 0.5, zN + 0.16], 0.06, 0.06, 8);
  B.tube(mSteel, [5.7, 0.5, zN + 0.16], [9.4, 0.5, zN + 0.16], 0.06, 0.06, 8);
  deco(mSteel, 0.42, 0.75, 0.22, 5.7, 2.1, zN + 0.2);
  B.tube(mSteelDark, [5.7, 2.15, zN + 0.3], [5.7, 2.15, zN + 0.36], 0.13, 0.13, 12);
  // Ván dựng tựa vào tường
  for (const [x, h, w, a, c] of [[-6.0, 3.1, 0.22, 0.10, 0xd8c4a8], [-5.6, 2.4, 0.2, 0.06, 0xe6d6bc], [-4.7, 2.3, 0.95, 0.12, 0xf0e4d0], [-11.4, 1.7, 1.7, 0.16, 0xa89284], [8.2, 1.5, 1.1, 0.2, 0xe2d2ba]]) {
    beam([x, 0.02, zN + 0.75 + a], [x, h, zN + 0.22], w, 0.05, { color: c });
  }
  // Rêu và cỏ dại mọc chân tường
  const weeds = (x0, x1, z, n, y1 = 0.35, out = [0, 1, 0.6]) => {
    for (let i = 0; i < n; i++) {
      const p = new THREE.Vector3(x0 + rng() * (x1 - x0), 0.05 + rng() * rng() * y1, z + rng() * 0.35);
      leafCards(B, mLeaf, p, 0.05, 1, new THREE.Vector3(p.x - out[0], p.y - out[1], p.z - out[2]), 0.3, rng, new THREE.Color(0xb9d08a), 0.15);
    }
  };
  weeds(-5.8, 6, zN + 0.12, 60);
  weeds(-17, -13, zN + 0.12, 16);

  // ---------------- Bảng điểm treo dưới giàn thép ----------------
  B.chunk = 'truss';
  const bz = -8;
  const boardY = 5.3;
  for (const dz of [-0.45, 0.45]) {
    deco(mSteel, 13, 0.26, 0.16, 0, 8.0, bz + dz);
    deco(mSteel, 9.6, 0.2, 0.14, 0, 6.75, bz + dz);
    const pts = [-6.4, -4.8, -3.2, -1.6, 0, 1.6, 3.2, 4.8, 6.4];
    for (let i = 0; i < pts.length - 1; i++) {
      B.tube(mSteel, [pts[i], i % 2 ? 6.75 : 8.0, bz + dz], [pts[i + 1], i % 2 ? 8.0 : 6.75, bz + dz], 0.065, 0.065, 6);
    }
  }
  for (const s of [-1, 1]) {
    beam([s * 6.4, 8.0, bz], [s * 6.4, roofY(6.4) - 0.2, bz], 0.24);
    B.tube(mSteel, [s * 6.4, 8.0, bz], [s * 7.6, 6.4, bz], 0.14, 0.14, 8);
    for (const k of [2.4, 3.3]) B.tube(mSteelDark, [s * k, 6.75, bz], [s * k, boardY + 1.1, bz], 0.08, 0.08, 6);
    // Đèn pha gắn 2 đầu giàn
    deco(mBlack, 0.6, 0.42, 0.5, s * 5.6, 8.35, bz + 0.6);
    deco(mGlow, 0.46, 0.3, 0.04, s * 5.6, 8.35, bz + 0.87);
  }
  deco(mBlack, 7.5, 2.3, 0.36, 0, boardY, bz);
  block(7.5, 2.3, 0.4, 0, boardY, bz);
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      deco(mSteelDark, 0.55, 0.55, 0.46, sx * 3.62, boardY + sy * 1.0, bz);
      B.tube(mSteel, [sx * 3.62, boardY + sy * 1.0, bz + 0.22], [sx * 3.62, boardY + sy * 1.0, bz + 0.29], 0.16, 0.16, 6);
    }
    deco(mGlow, 0.07, 1.1, 0.05, sx * 3.62, boardY, bz + 0.22);
  }

  // Màn hình vẽ bằng canvas: bảng treo hiện kết quả luyện tập thật
  const screen = (w, h, draw) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const redraw = (data) => {
      const g = c.getContext('2d');
      const grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, '#34405a'); grd.addColorStop(1, '#262f44');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(130,190,215,0.07)';
      for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 2);
      g.strokeStyle = '#5fe3e6';
      g.lineWidth = 4;
      g.strokeRect(10, 10, w - 20, h - 20);
      draw(g, w, h, data);
      tex.needsUpdate = true;
    };
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0xc6d0d8 });
    mat.userData.noShadow = true;
    return { mat, redraw };
  };
  const FONT = '"Segoe UI", Roboto, system-ui, sans-serif';
  const board = screen(1024, 304, (g, w, h, s) => {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const cells = [['HẠ GỤC', String(s.kills).padStart(2, '0')], ['CHÍNH XÁC', `${s.acc}%`], ['TRÚNG ĐẦU', String(s.heads).padStart(2, '0')]];
    cells.forEach(([label, value], i) => {
      const x = (w * (i + 0.5)) / 3;
      g.fillStyle = '#8fd3de';
      g.font = `700 34px ${FONT}`;
      g.fillText(label, x, 58);
      g.fillStyle = '#f2fbff';
      g.font = `800 142px ${FONT}`;
      g.fillText(value, x, 182);
      if (i) { g.fillStyle = 'rgba(95,227,230,0.45)'; g.fillRect((w * i) / 3 - 1, 40, 3, h - 80); }
    });
  });
  B.plane(board.mat, 6.9, 2.05, 0, boardY, bz + 0.2, 0);

  // Ray trượt thép có kẹp treo dọc nhà, cáp điện võng
  for (const [x, y, z0, z1] of [[-8.6, 6.3, -24, 13], [9.4, 6.5, -5, 13]]) {
    deco(mSteel, 0.34, 0.07, z1 - z0, x, y + 0.24, (z0 + z1) / 2);
    deco(mSteel, 0.1, 0.4, z1 - z0, x, y + 0.04, (z0 + z1) / 2);
    deco(mSteel, 0.34, 0.07, z1 - z0, x, y - 0.18, (z0 + z1) / 2);
    for (let z = z0 + 2; z < z1; z += 4.2) {
      B.tube(mSteelDark, [x, y + 0.25, z], [x, roofY(x) - 0.1, z], 0.05, 0.05, 6);
      for (const k of [-0.22, 0.22]) deco(mBlack, 0.44, 0.62, 0.14, x, y - 0.02, z + 1.3 + k);
    }
  }
  cable([-hx + 0.6, 6.8, 6.5], [-3.4, 8.4, 5], 0.9);
  cable([-3.4, 8.4, 5], [9.4, 6.9, 3], 1.1);
  cable([-4, 8.8, -1.5], [6.4, 7.9, bz], 1.5);
  cable([3.6, boardY - 1.1, bz], [10.5, 5.2, -18], 1.6, 0.04);
  cable([-2.2, boardY - 1.15, bz], [-0.6, boardY - 1.15, bz], 1.5, 0.045);
  deco(mSteelDark, 0.6, 0.65, 0.4, -3.4, 8.5, 5);

  // ---------------- Bên trái: bàn gỗ, chồng thùng, giường sắt ----------------
  B.chunk = 'left';
  beam([-hx + 1.1, 0.78, -24.4], [-hx + 1.1, 0.78, -12.4], 1.7, 0.14, { color: 0xd8c4a8 });
  block(1.7, 0.86, 12, -hx + 1.1, 0.43, -18.4);
  for (let z = -24; z <= -12.6; z += 2.8) for (const x of [-hx + 0.45, -hx + 1.8]) beam([x, 0, z], [x, 0.72, z], 0.16);
  crate(1.5, 1.4, 1.6, -hx + 1.05, 0.86, -22.4);
  crate(1.4, 1.3, 1.5, -hx + 1.05, 0.86, -20.7);
  crate(1.2, 1.05, 1.3, -hx + 1.0, 2.26, -21.7);
  crate(0.95, 0.85, 1.0, -hx + 1.0, 0.86, -18.4);
  crate(1.7, 1.45, 1.7, -14.9, 0, -23.6);
  crate(1.1, 0.95, 1.1, -14.8, 1.45, -23.7);
  crate(1.5, 1.2, 1.5, -10.6, 0, -24.3);
  crate(1.0, 0.8, 1.0, -9.2, 0, -24.6);
  crate(1.2, 1.0, 1.2, -hx + 1.3, 0, -10.4);
  crate(1.6, 1.4, 1.6, -hx + 1.4, 0, 9.0);
  crate(1.1, 0.95, 1.1, -hx + 1.3, 1.4, 9.1);
  crate(1.2, 1.0, 1.2, -hx + 1.2, 0, 11.0);
  // Khung giường sắt: 1 cái đứng, 1 cái đổ nghiêng
  const bed = (x, y, z, tilt) => {
    const at = (l, h, s) => [x + Math.cos(tilt) * l - Math.sin(tilt) * h, y + Math.sin(tilt) * l + Math.cos(tilt) * h, z + s];
    for (const s of [-0.5, 0.5]) B.tube(mSteel, at(-1, 0.45, s), at(1, 0.45, s), 0.035, 0.035, 6);
    for (let k = -4; k <= 4; k++) B.tube(mSteel, at(k * 0.22, 0.45, -0.5), at(k * 0.22, 0.45, 0.5), 0.014, 0.014, 4);
    for (const e of [-1, 1]) {
      for (const s of [-0.5, 0.5]) B.tube(mSteel, at(e, 0, s), at(e, e < 0 ? 1.05 : 0.8, s), 0.032, 0.032, 6);
      for (const h of [0.6, e < 0 ? 1.05 : 0.8]) B.tube(mSteel, at(e, h, -0.5), at(e, h, 0.5), 0.028, 0.028, 6);
      for (const s of [-0.25, 0, 0.25]) B.tube(mSteel, at(e, 0.6, s), at(e, e < 0 ? 1.05 : 0.8, s), 0.016, 0.016, 4);
    }
  };
  bed(-12.6, 1.05, -24.4, 0);
  crate(1.9, 1.05, 1.2, -12.7, 0, -24.4);
  bed(-12.0, 0.35, -22.6, -0.5);

  // ---------------- Bên phải: gác tôn trên dầm thép, cầu thang gỗ lên được ----------------
  B.chunk = 'mezz';
  const mx = 13.2; // mép trong của gác
  const mz0 = -hz;
  const mz1 = 0.5;
  const my = 3.5;  // mặt sàn gác
  const ml = mz1 - mz0;
  const mzc = (mz0 + mz1) / 2;
  deco(mBlock, 0.12, my - 0.3, ml, hx - 0.07, (my - 0.3) / 2, mzc);
  deco(mPlain, hx - mx, 0.12, ml, (hx + mx) / 2, my - 0.06, mzc, { color: new THREE.Color(0x8a6a4a) });
  block(hx - mx, 0.3, ml, (hx + mx) / 2, my - 0.15, mzc);
  for (const [x, w] of [[mx + 0.1, 0.24], [hx - 0.4, 0.2]]) {
    deco(mSteel, w, 0.44, ml, x, my - 0.36, mzc);
    deco(mSteel, w + 0.16, 0.06, ml, x, my - 0.14, mzc);
    deco(mSteel, w + 0.16, 0.06, ml, x, my - 0.58, mzc);
  }
  for (let z = mz1 - 0.4; z > mz0; z -= 2.4) deco(mSteelDark, hx - mx, 0.24, 0.12, (hx + mx) / 2, my - 0.26, z);
  for (const z of [0, -6.4, -12.4, -18.4]) {
    B.tube(mSteel, [mx + 0.1, 0, z], [mx + 0.1, my - 0.5, z], 0.14, 0.14, 12);
    deco(mSteelDark, 0.5, 0.08, 0.5, mx + 0.1, 0.04, z);
    deco(mSteelDark, 0.44, 0.08, 0.44, mx + 0.1, my - 0.62, z);
    block(0.3, my, 0.3, mx + 0.1, my / 2, z);
  }
  // Vách tôn có cửa sổ ô vuông; chừa lối vào từ chiếu nghỉ ở đầu xa
  const topAt = (x) => roofY(x) - 0.3;
  const doorZ = -22.4;
  const wins = [[-2.6, 2.7], [-8.6, 1.8], [-14.2, 1.8], [-19.4, 1.8]]; // [tâm z, rộng]
  const winY = [my + 1.35, my + 2.45];
  const wallTop = topAt(mx);
  const panelZ = (z0, z1, y0, y1) => deco(mPanel, 0.14, y1 - y0, z1 - z0, mx, (y0 + y1) / 2, (z0 + z1) / 2);
  panelZ(doorZ, mz1, my, winY[0]);
  panelZ(doorZ, mz1, winY[1], wallTop);
  let edge = mz1;
  for (const [wz, ww] of wins) {
    panelZ(wz + ww / 2, edge, winY[0], winY[1]);
    edge = wz - ww / 2;
    const nCol = Math.round(ww / 0.45);
    for (let i = 0; i <= nCol; i++) deco(mStone, 0.1, winY[1] - winY[0], 0.055, mx, (winY[0] + winY[1]) / 2, wz - ww / 2 + (i * ww) / nCol);
    for (let j = 0; j <= 3; j++) deco(mStone, 0.1, 0.055, ww, mx, winY[0] + (j * (winY[1] - winY[0])) / 3, wz);
    for (let i = 0; i < nCol; i++) for (let j = 0; j < 3; j++) {
      if (rng() < 0.35) continue; // ô kính đã vỡ
      deco(mBlack, 0.03, 0.3, ww / nCol - 0.07, mx, winY[0] + ((j + 0.5) * (winY[1] - winY[0])) / 3, wz - ww / 2 + ((i + 0.5) * ww) / nCol);
    }
  }
  panelZ(doorZ, edge, winY[0], winY[1]);
  block(0.16, wallTop - my, mz1 - doorZ, mx, (my + wallTop) / 2, (doorZ + mz1) / 2);
  deco(mSteel, 0.24, 0.2, mz1 - doorZ, mx, my + 0.1, (doorZ + mz1) / 2);
  deco(mPanel, hx - mx, topAt(hx) - my, 0.14, (hx + mx) / 2, (my + topAt(hx)) / 2, mz1);
  B.poly(mPanel, [[mx, topAt(hx), mz1 + 0.07], [hx, topAt(hx), mz1 + 0.07], [mx, wallTop, mz1 + 0.07]], [0, 0, 1]);
  block(hx - mx, wallTop - my, 0.16, (hx + mx) / 2, (my + wallTop) / 2, mz1);
  shade.push({ minX: mx, maxX: hx, minY: my - 0.5, maxY: my, minZ: mz0, maxZ: mz1 });

  // Cầu thang gỗ + chiếu nghỉ
  const sx0 = 10.9;
  const sx1 = 12.5;
  const [sz0, sz1] = [-17.0, -22.4];
  const nStep = 14;
  deco(mPlain, mx - sx0 + 0.2, 0.12, sz1 - mz0, (sx0 + mx) / 2, my - 0.06, (sz1 + mz0) / 2, { color: new THREE.Color(0xa87a4e) });
  block(mx - sx0, 0.26, sz1 - mz0, (sx0 + mx) / 2, my - 0.13, (sz1 + mz0) / 2);
  for (const z of [mz0 + 0.6, sz1 - 0.2]) beam([sx0 + 0.15, 0, z], [sx0 + 0.15, my - 0.1, z], 0.24);
  for (let i = 0; i < nStep; i++) {
    const t = (i + 0.5) / nStep;
    deco(mPlain, sx1 - sx0, 0.07, 0.42, (sx0 + sx1) / 2, ((i + 1) / nStep) * my - 0.035, sz0 + (sz1 - sz0) * t, { color: tint(0xb98656, 0.2) });
  }
  for (const x of [sx0, sx1]) {
    beam([x, 0.02, sz0 + 0.1], [x, my - 0.12, sz1], 0.1, 0.34, { color: 0xd8b48a });
    beam([x, 1.0, sz0], [x, my + 0.95, sz1], 0.09, 0.12);
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      const z = sz0 + (sz1 - sz0) * t;
      beam([x, my * t, z], [x, my * t + 1.0, z], 0.09);
    }
  }
  for (const h of [0.5, 0.98]) {
    beam([sx0, my + h, sz1], [sx0, my + h, mz0 + 0.9], 0.08, 0.11);
  }
  for (const z of [sz1 - 1.3, mz0 + 0.95]) beam([sx0, my, z], [sx0, my + 1.0, z], 0.1);
  colliders.push({ minX: sx0 - 0.1, maxX: sx0 + 0.1, minY: my, maxY: my + 1.0, minZ: mz0, maxZ: sz1 });
  ramps.push({ minX: sx0 + 0.05, maxX: sx1 - 0.05, minZ: sz1, maxZ: sz0, axis: 'z', fromCoord: sz0, toCoord: sz1, y0: 0, y1: my });
  proxy(unitBox, (m) => {
    m.scale.set(sx1 - sx0, 0.12, Math.hypot(my, sz0 - sz1));
    m.position.set((sx0 + sx1) / 2, my / 2 - 0.1, (sz0 + sz1) / 2);
    m.rotation.x = Math.atan2(my, sz0 - sz1);
  });

  // Đồ đạc dưới gầm gác
  crate(1.5, 1.35, 1.5, 16.9, 0, -23.6);
  crate(1.3, 1.1, 1.3, 15.3, 0, -24.5);
  crate(1.4, 1.2, 1.4, 16.9, 0, -14.8);
  crate(1.0, 0.85, 1.0, 16.9, 1.2, -14.8);
  crate(1.6, 1.3, 1.6, 16.8, 0, 3.8);
  crate(1.2, 1.0, 1.2, 16.9, 1.3, 3.9);
  crate(1.3, 1.1, 1.3, 16.9, 0, 5.6);
  const barrel = (x, z, color, y = 0) => {
    const c = tint(color);
    B.tube(mPlain, [x, y, z], [x, y + 0.92, z], 0.32, 0.32, 16, c);
    for (const h of [0.03, 0.31, 0.61, 0.89]) B.tube(mPlain, [x, y + h - 0.025, z], [x, y + h + 0.025, z], 0.345, 0.345, 16, c.clone().multiplyScalar(0.72));
    B.poly(mPlain, Array.from({ length: 16 }, (_, i) => [x + Math.cos(i * 0.3927) * 0.32, y + 0.9, z + Math.sin(i * 0.3927) * 0.32]), [0, 1, 0], { color: c.clone().multiplyScalar(0.85) });
    block(0.58, 0.92, 0.58, x, y + 0.46, z);
  };
  barrel(14.3, -21.4, 0xb8483a);
  barrel(15.1, -19.4, 0xa07a50);
  barrel(15.8, -19.6, 0xa88257);
  barrel(15.4, -18.8, 0x967048);
  barrel(15.4, -19.3, 0xa07a50, 0.92);
  barrel(-hx + 1.0, -7.8, 0x4e6f86);
  barrel(-hx + 1.1, -0.6, 0xb8483a);
  barrel(-hx + 1.8, -0.2, 0x8a7a50);
  barrel(17.0, 8.4, 0x4e6f86);
  // Bàn phủ bạt
  solidBox(mPlain, 1.5, 0.95, 3.4, 16.9, 0.475, -9.6, { color: new THREE.Color(0x7c705e) });
  deco(mPlain, 1.56, 0.06, 3.46, 16.9, 0.95, -9.6, { color: new THREE.Color(0x93856f) });

  // ---------------- Hàng vòm đá ngăn bệ bắn với bãi tập ----------------
  B.chunk = 'arch';
  const az = 17.0; // tâm tường vòm
  const at2 = 0.55; // nửa bề dày
  const spring = 3.6;
  const arches = [{ x: 0, hw: 6.9, rise: 4.5 }, { x: -12.75, hw: 4.05, rise: 2.7 }, { x: 12.75, hw: 4.05, rise: 2.7 }];
  for (const { x, hw, rise } of arches) {
    const n = 26;
    const P = (r, i) => {
      const a = (i / n) * Math.PI;
      return [x - Math.cos(a) * (hw + r), spring + Math.sin(a) * (rise + r)];
    };
    for (let i = 0; i < n; i++) {
      const [x0, y0] = P(0, i);
      const [x1, y1] = P(0, i + 1);
      const [o0, q0] = P(0.42, i);
      const [o1, q1] = P(0.42, i + 1);
      B.poly(mStone, [[x0, y0, az - at2 - 0.1], [x1, y1, az - at2 - 0.1], [x1, y1, az + at2 + 0.1], [x0, y0, az + at2 + 0.1]], [x - (x0 + x1) / 2, -1, 0]);
      for (const s of [-1, 1]) {
        const zf = az + s * (at2 + 0.1);
        B.poly(mStone, [[x0, y0, zf], [x1, y1, zf], [o1, q1, zf], [o0, q0, zf]], [0, 0, s]);
        wallPoly('x', az + s * at2, [[x0, y0], [x1, y1], [x1, Math.max(y1, roofY(x1))], [x0, Math.max(y0, roofY(x0))]], s);
      }
      // Khối chặn đạn phía trên vòm
      const yb = Math.max(y0, y1);
      block(x1 - x0, roofY((x0 + x1) / 2) - yb, at2 * 2, (x0 + x1) / 2, (yb + roofY((x0 + x1) / 2)) / 2, az);
    }
  }
  for (const s of [-1, 1]) {
    for (const [px, pw] of [[s * 7.8, 1.8], [s * 17.4, 1.2]]) {
      const [x0, x1] = [px - pw / 2, px + pw / 2];
      for (const f of [-1, 1]) wallPoly('x', az + f * at2, [[x0, spring], [x1, spring], [x1, roofY(x1)], [x0, roofY(x0)]], f);
      const w = pw - 0.3;
      deco(mStone, w, spring, 1.3, px, spring / 2, az);
      deco(mStone, w + 0.36, 0.9, 1.66, px, 0.45, az);
      deco(mStone, w + 0.24, 0.12, 1.54, px, 0.96, az);
      deco(mStone, w + 0.24, 0.14, 1.54, px, spring - 0.72, az);
      deco(mStone, w + 0.44, 0.56, 1.74, px, spring - 0.28, az);
      block(w + 0.1, spring, 1.4, px, spring / 2, az);
      block(pw, roofY(px) - spring, at2 * 2, px, (spring + roofY(px)) / 2, az);
      shade.push({ minX: x0, maxX: x1, minY: 0, maxY: roofY(px), minZ: az - 0.6, maxZ: az + 0.6 });
    }
  }

  // ---------------- Bệ đứng bắn lát đá ----------------
  B.chunk = 'booth';
  B.floor(mTile, -hx, hx, 15.2, hz);
  const mBandFlat = mBand;
  mBandFlat.polygonOffset = true;
  mBandFlat.polygonOffsetFactor = -2;
  mBandFlat.polygonOffsetUnits = -4;
  // Dải đá sẫm viền lối đi, uốn cong về phía bàn điều khiển
  for (const s of [-1, 1]) {
    const path = [];
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * (Math.PI / 2);
      path.push([s * (2.9 + Math.sin(a) * 1.5), 18.9 + (1 - Math.cos(a)) * 1.7]);
    }
    path.push([s * 4.4, hz]);
    for (let i = 0; i < path.length - 1; i++) {
      const [ax, a1] = path[i];
      const [bx, b1] = path[i + 1];
      const l = Math.hypot(bx - ax, b1 - a1);
      const [nx, nz] = [((b1 - a1) / l) * 0.19, (-(bx - ax) / l) * 0.19];
      B.poly(mBandFlat, [[ax - nx, 0.012, a1 - nz], [ax + nx, 0.012, a1 + nz], [bx + nx, 0.012, b1 + nz], [bx - nx, 0.012, b1 - nz]], [0, 1, 0]);
    }
    B.floor(mBandFlat, s > 0 ? 4.6 : -hx, s > 0 ? hx : -4.6, 20.5, 20.88, 0.012);
  }
  B.floor(mBandFlat, -hx, hx, 15.1, 15.5, 0.012);

  // Bàn điều khiển phát sáng ở giữa
  const cz = 18.3;
  deco(mSteelDark, 5.2, 0.1, 0.75, 0, 0.74, cz);
  deco(mSteelDark, 5.2, 0.12, 0.9, 0, 0.06, cz);
  deco(mBlack, 5.2, 0.64, 0.08, 0, 0.4, cz - 0.3);
  block(5.6, 0.8, 0.8, 0, 0.4, cz);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) deco(mSteel, 0.85, 0.05, 0.5, s * 1.95, 0.2 + i * 0.135, cz - 0.02);
  for (const s of [-1, 1]) {
    B.poly(mSteel, [[s * 2.6, 0, cz + 0.62], [s * 2.6, 0, cz - 0.5], [s * 2.6, 0.92, cz - 0.42], [s * 2.6, 0.92, cz + 0.1]], [-s, 0, 0]);
    B.poly(mSteel, [[s * 2.8, 0, cz + 0.62], [s * 2.8, 0, cz - 0.5], [s * 2.8, 0.92, cz - 0.42], [s * 2.8, 0.92, cz + 0.1]], [s, 0, 0]);
    B.poly(mSteel, [[s * 2.6, 0, cz + 0.62], [s * 2.8, 0, cz + 0.62], [s * 2.8, 0.92, cz + 0.1], [s * 2.6, 0.92, cz + 0.1]], [0, 0.4, 1]);
    B.poly(mSteel, [[s * 2.6, 0.92, cz + 0.1], [s * 2.8, 0.92, cz + 0.1], [s * 2.8, 0.92, cz - 0.42], [s * 2.6, 0.92, cz - 0.42]], [0, 1, 0]);
    B.poly(mSteel, [[s * 2.6, 0, cz - 0.5], [s * 2.8, 0, cz - 0.5], [s * 2.8, 0.92, cz - 0.42], [s * 2.6, 0.92, cz - 0.42]], [0, 0, -1]);
    deco(mGlow, 0.07, 0.6, 0.07, s * 2.5, 0.41, cz + 0.22);
  }
  const consoleScreen = screen(768, 320, (g, w, h) => {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#c4e6ee';
    g.font = `800 62px ${FONT}`;
    g.fillText('THE RANGE', w / 2, 116);
    g.fillStyle = '#8fd3de';
    g.font = `600 34px ${FONT}`;
    g.fillText('BÃI TẬP BẮN   10 · 20 · 30 · 40 m', w / 2, 206);
    g.fillStyle = 'rgba(95,227,230,0.8)';
    for (let i = 0; i < 12; i++) g.fillRect(w / 2 - 170 + i * 29, 252, 20, 8);
  });
  consoleScreen.redraw();
  B.poly(consoleScreen.mat, [[-1.45, 0.06, cz + 0.72], [1.45, 0.06, cz + 0.72], [1.4, 0.80, cz + 0.42], [-1.4, 0.80, cz + 0.42]], [0, 0.3, 1], { uvs: [[0, 0], [1, 0], [1, 1], [0, 1]] });
  B.poly(mBlack, [[-1.5, 0.03, cz + 0.69], [1.5, 0.03, cz + 0.69], [1.45, 0.83, cz + 0.39], [-1.45, 0.83, cz + 0.39]], [0, 0.3, 1]);
  B.poly(mSteelDark, [[-1.45, 0.83, cz + 0.39], [1.45, 0.83, cz + 0.39], [1.45, 0.77, cz + 0.2], [-1.45, 0.77, cz + 0.2]], [0, 1, 0]);

  // Bao cát: khối phồng, mép nhăn, xếp so le
  const sackGeo = new THREE.SphereGeometry(1, 14, 9);
  {
    const P = sackGeo.attributes.position;
    const pw = (v, e) => Math.sign(v) * Math.abs(v) ** e;
    for (let i = 0; i < P.count; i++) {
      const [x, y, z] = [P.getX(i), P.getY(i), P.getZ(i)];
      const rim = Math.max(Math.abs(x), Math.abs(z));
      P.setXYZ(i, pw(x, 0.5) * 0.5, y * 0.5 * (1 - 0.35 * rim ** 4), pw(z, 0.5) * 0.5);
    }
    sackGeo.computeVertexNormals();
  }
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const eul = new THREE.Euler();
  const sack = (x, y, z, yaw, s = 1) => {
    eul.set((rng() - 0.5) * 0.26, yaw, (rng() - 0.5) * 0.24);
    mat4.compose(new THREE.Vector3(x, y, z), quat.setFromEuler(eul), new THREE.Vector3((1 + rng() * 0.16) * s, 0.36 * s, 0.64 * s));
    B.geo(mSack, sackGeo, mat4, { color: tint(0xf0dabc, 0.3), uvMul: [2, 1] });
  };
  // Tường bao cát từ a tới b, cao rows hàng, thoai thoải ở đầu b
  const sackWall = (ax, a1, bx, b1, rows, endRows) => {
    const len = Math.hypot(bx - ax, b1 - a1);
    const yaw = -Math.atan2(b1 - a1, bx - ax);
    const n = Math.round(len / 0.9);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const high = Math.round(rows + (endRows - rows) * t);
      for (let r = 0; r < high; r++) {
        for (const lane of r < high - 1 ? [-0.24, 0.24] : [0]) {
          const k = Math.min(1, Math.max(0, t + ((r % 2) * 0.38) / len + (rng() - 0.5) * 0.02));
          sack(ax + (bx - ax) * k + Math.sin(yaw) * lane, 0.14 + r * 0.235, a1 + (b1 - a1) * k + Math.cos(yaw) * lane, yaw + (rng() - 0.5) * 0.7);
        }
      }
    }
    // Khối va chạm chia đoạn theo độ cao
    const seg = Math.max(1, Math.round(len / 0.9));
    for (let i = 0; i < seg; i++) {
      const t = (i + 0.5) / seg;
      const h = (rows + (endRows - rows) * t) * 0.235 + 0.06;
      const ux = Math.abs((bx - ax) / seg) + 0.55 * Math.abs(Math.sin(yaw)) + 0.1;
      const uz = Math.abs((b1 - a1) / seg) + 0.7 * Math.abs(Math.cos(yaw)) + 0.1;
      block(ux, h, uz, ax + (bx - ax) * t, h / 2, a1 + (b1 - a1) * t);
    }
  };
  for (const s of [-1, 1]) {
    sackWall(s * 7.0, 17.9, s * 4.5, 17.3, 4, 3);       // từ trụ vòm vào giữa
    sackWall(s * 7.5, 18.4, s * 6.7, 20.3, 5, 2);        // đống cao dựa trụ
    sackWall(s * 9.2, 17.0, s * 16.2, 17.0, 4, 3);       // chắn 2 vòm bên
    for (let i = 0; i < 6; i++) sack(s * (5.3 + rng() * 1.5), 0.13, 18.8 + rng() * 2.4, rng() * 3);
  }

  // Hộp đạn xanh ô liu và vali súng quanh bàn điều khiển
  const olive = new THREE.Color(0x66704e);
  const ammo = (x, y, z, w = 0.42, h = 0.3, d = 0.24, c = olive) => {
    deco(mPlain, w, h, d, x, y + h / 2, z, { color: c });
    deco(mPlain, w + 0.03, h * 0.22, d + 0.03, x, y + h * 0.92, z, { color: c.clone().multiplyScalar(0.8) });
    deco(mSteel, w * 0.4, 0.03, 0.05, x, y + h * 1.08, z);
    deco(mPlain, w * 0.5, h * 0.2, 0.01, x, y + h * 0.45, z + d / 2 + 0.006, { color: new THREE.Color(0xd9c37a) });
  };
  ammo(-3.15, 0, 18.9); ammo(-3.65, 0, 18.75, 0.5, 0.34, 0.3); ammo(-3.4, 0, 19.3, 0.4, 0.26, 0.24); ammo(-3.18, 0.32, 18.9, 0.36, 0.24, 0.22);
  const gunCase = (x, z, w, open) => {
    deco(mBlack, w, 0.16, 0.5, x, 0.08, z);
    deco(mSteelDark, w + 0.03, 0.03, 0.53, x, 0.16, z);
    if (open) {
      B.poly(mBlack, [[x - w / 2, 0.17, z - 0.25], [x + w / 2, 0.17, z - 0.25], [x + w / 2, 0.66, z - 0.4], [x - w / 2, 0.66, z - 0.4]], [0, 0.2, 1]);
      B.poly(mSteelDark, [[x - w / 2, 0.17, z - 0.28], [x + w / 2, 0.17, z - 0.28], [x + w / 2, 0.66, z - 0.43], [x - w / 2, 0.66, z - 0.43]], [0, 0, -1]);
      deco(mSteel, w * 0.7, 0.05, 0.1, x, 0.2, z);
    }
    for (const s of [-1, 1]) deco(mSteel, 0.08, 0.09, 0.02, x + s * w * 0.3, 0.1, z + 0.26);
  };
  gunCase(3.75, 19.2, 1.35, true);
  gunCase(-5.0, 20.1, 0.9, false);
  // Rương thép lớn 2 bên phía sau
  const chest = (x, z, w, h, d, c) => {
    solidBox(mPlain, w, h, d, x, h / 2, z, { color: new THREE.Color(c) });
    deco(mSteelDark, w + 0.05, 0.06, d + 0.05, x, h * 0.66, z);
    for (const s of [-1, 1]) {
      deco(mSteelDark, 0.12, h + 0.03, d + 0.06, x + s * w * 0.36, h / 2, z);
      deco(mSteel, 0.16, 0.2, 0.06, x + s * w * 0.2, h * 0.62, z + d / 2 + 0.02);
    }
  };
  chest(8.6, 19.0, 1.2, 1.35, 0.9, 0x34383e);
  chest(9.4, 24.9, 2.2, 1.0, 1.0, 0x746a50);
  chest(-9.6, 24.9, 2.2, 1.0, 1.0, 0x5d664c);
  crate(1.5, 1.3, 1.5, -13.2, 0, 24.7);
  crate(1.1, 0.95, 1.1, -13.1, 1.3, 24.8);
  crate(1.4, 1.2, 1.4, 14.4, 0, 24.7);
  // Dây điện bò trên sàn tới bàn điều khiển
  const floorCable = (pts) => {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0.03, z)));
    const p = curve.getPoints(28);
    for (let i = 0; i < p.length - 1; i++) B.tube(mCable, p[i].toArray(), p[i + 1].toArray(), 0.03, 0.03, 5);
  };
  floorCable([[-2.6, 18.6], [-3.9, 19.8], [-4.8, 20.9], [-7.5, 21.6], [-10.5, 21.2], [-17.6, 22.4]]);
  floorCable([[2.7, 18.6], [4.3, 19.9], [6.0, 20.5], [9.2, 20.2], [17.6, 21.4]]);

  // Giá súng và cửa cuốn ở tường sau lưng người chơi
  deco(mPanel, 6.2, 4.4, 0.12, 0, 2.2, hz - 0.08);
  for (const s of [-1, 1]) deco(mSteel, 0.24, 4.6, 0.26, s * 3.2, 2.3, hz - 0.13);
  deco(mSteel, 6.8, 0.5, 0.4, 0, 4.6, hz - 0.2);

  // ---------------- Dấu cự ly, nẹp gỗ trên sàn, mảnh vỡ ----------------
  B.chunk = 'field';
  const mStrip = M.std({ map: T.beam, meters: 2, rough: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  mStrip.userData.noShadow = true;
  for (const a of [-0.5, 0, 0.5]) {
    const [dx, dz] = [Math.sin(a), -Math.cos(a)];
    const L = a ? 30 : 40;
    const [ox, oz] = [a * 4, 15];
    const [nx, nz] = [-dz * 0.07, dx * 0.07];
    B.poly(mStrip, [[ox - nx, 0.012, oz - nz], [ox + nx, 0.012, oz + nz], [ox + dx * L + nx, 0.012, oz + dz * L + nz], [ox + dx * L - nx, 0.012, oz + dz * L - nz]], [0, 1, 0]);
  }
  for (const dist of [10, 20, 30, 40]) {
    const z = 23 - dist;
    const tex = canvasTex(256, 128, (g, w, h) => {
      g.fillStyle = '#d9b98c';
      g.fillRect(0, 0, w, h);
      speckle(g, w, h, 300, rng, ['rgba(80,50,26,0.25)'], 0.6, 2.4);
      g.fillStyle = '#b5322a';
      g.fillRect(0, 0, w, 12);
      g.fillRect(0, h - 12, w, 12);
      g.fillStyle = '#2a211a';
      g.font = `900 88px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(`${dist}m`, w / 2, h / 2 + 6);
    }, { repeat: false });
    const mat = M.std({ map: tex, rough: 0.9, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.12 });
    for (const x of [-14.6, dist > 25 ? 12.9 : 14.6]) {
      const y = 0.95;
      for (const s of [-0.38, 0.38]) beam([x + s, 0, z - 0.04], [x + s, y, z - 0.04], 0.08);
      deco(mPlain, 1.24, 0.64, 0.05, x, y + 0.1, z, { color: new THREE.Color(0xa87a4e) });
      B.plane(mat, 1.16, 0.58, x, y + 0.1, z + 0.032, 0);
    }
    B.floor(mStrip, -13.6, -12.6, z - 0.05, z + 0.05, 0.012);
    B.floor(mStrip, 11.8, 12.6, z - 0.05, z + 0.05, 0.012);
  }
  // Gỗ vụn và gạch vỡ rơi dưới lỗ thủng (dẹt, không cản đường)
  for (let i = 0; i < 46; i++) {
    const h = HOLES[i % 5 ? 0 : 1];
    const a = rng() * 6.283;
    const r = Math.sqrt(rng());
    const x = h.x - 3.4 + Math.cos(a) * r * h.rx;
    const z = h.z - 3.6 + Math.sin(a) * r * h.rz;
    if (i % 3) {
      const yaw = rng() * 6.283;
      const l = 0.4 + rng() * 1.5;
      beam([x, 0.04, z], [x + Math.cos(yaw) * l, 0.05 + rng() * 0.07, z + Math.sin(yaw) * l], 0.1 + rng() * 0.16, 0.04, { broken: true, color: 0xd6c2a6 });
    } else deco(mPlain, 0.16 + rng() * 0.12, 0.08, 0.1, x, 0.04, z, { color: tint(0xb07a58, 0.3) });
  }

  // Dây leo rủ xuống mép mái sập
  B.chunk = 'ivy';
  const ivy = new THREE.Color(0xc4e08a);
  for (let i = 0; i < 26; i++) {
    const h = HOLES[i % 6 ? 0 : 1];
    const a = i % 6 ? -2.4 + rng() * 3.4 : rng() * 6.283; // dồn về mép xa và mép phải cho dễ thấy
    const x = h.x + Math.cos(a) * h.rx * 1.02;
    const z = h.z + Math.sin(a) * h.rz * 1.02;
    const top = roofY(x) + 0.05;
    const L = 0.6 + rng() * rng() * 3.4;
    const n = Math.round(6 + L * 9);
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const w = (1 - t) * 0.55 + 0.08;
      const p = new THREE.Vector3(x + (rng() - 0.5) * w * 2, top - t * L, z + (rng() - 0.5) * w * 2);
      leafCards(B, mLeaf, p, 0.05, 1, new THREE.Vector3(x, p.y - 0.5, z - 0.8), 0.36, rng, ivy, 0.3 + t);
    }
    B.tube(mCable, [x, top, z], [x + 0.05, top - L, z], 0.014, 0.008, 4);
  }

  B.build(group);

  // ---------------- Ánh sáng ----------------
  const followSky = buildSky(group, M);
  const hemi = new THREE.HemisphereLight(0xeef0ff, 0xb9a48c, 2.5);
  const sun = new THREE.DirectionalLight(0xffe2b8, 4.6);
  const target = new THREE.Object3D();
  target.position.set(0, 0, -4);
  sun.target = target;
  sun.position.copy(SUN).multiplyScalar(60).add(target.position);
  // Nắng hắt lên tường hậu, và đèn lạnh của bàn điều khiển
  const bounce = new THREE.PointLight(0xffd3a0, 100, 28, 1.5);
  bounce.position.set(0.5, 4.6, -16.5);
  const bounce2 = new THREE.PointLight(0xffdcb4, 46, 22, 1.6);
  bounce2.position.set(0, 3.2, -3);
  const cool = new THREE.PointLight(0xc4ecff, 9, 8, 1.8);
  cool.position.set(0, 1.3, 19.9);
  // Đèn phụ tốn nhiều khi vẽ: mức thấp tắt đi và bù bằng ánh sáng chung
  for (const l of [bounce, bounce2, cool]) l.name = 'extra';
  hemi.name = 'fill';
  group.add(hemi, sun, target, bounce, bounce2, cool);
  if (renderer) {
    // Nhà kho đứng yên nên bóng nắng chỉ vẽ một lần
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    sun.castShadow = true;
    const size = LOW_END ? 1024 : 2048;
    sun.shadow.mapSize.set(size, size);
    const view = new THREE.Matrix4().lookAt(sun.position, target.position, new THREE.Vector3(0, 1, 0)).setPosition(sun.position).invert();
    const box = new THREE.Box3();
    const p = new THREE.Vector3();
    for (const x of [-hx, hx]) for (const y of [0, 12]) for (const z of [-hz, hz]) box.expandByPoint(p.set(x, y, z).applyMatrix4(view));
    const c = sun.shadow.camera;
    c.left = box.min.x; c.right = box.max.x; c.bottom = box.min.y; c.top = box.max.y;
    c.near = Math.max(1, -box.max.z - 5); c.far = -box.min.z + 5;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.04;
    sun.shadow.radius = 2.5;
    sun.shadow.autoUpdate = false;
    sun.shadow.needsUpdate = true;
  }
  buildSkyVisibility(M, shade, { minX: -hx, maxX: hx, minZ: -hz, maxZ: hz });

  // Tia nắng xuyên lỗ mái: các dải sáng chồng nhau, nhạt dần về 2 mép
  const shaftMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uTime: M.uniforms.uTime, uNoise: M.uniforms.uNoise },
    vertexShader: 'attribute float seed; varying vec2 vUv; varying float vS; void main(){ vUv = uv; vS = seed; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; varying float vS; uniform float uTime; uniform sampler2D uNoise;
      void main() {
        float side = smoothstep(0.0, 0.4, vUv.x) * smoothstep(1.0, 0.6, vUv.x);
        float along = smoothstep(0.0, 0.35, vUv.y) * (0.45 + 0.55 * vUv.y) * smoothstep(1.0, 0.94, vUv.y);
        float n = texture2D(uNoise, vec2(vUv.x * 0.5 + vS + uTime * 0.004, vUv.y * 0.12 - uTime * 0.006)).r;
        gl_FragColor = vec4(vec3(1.0, 0.86, 0.62) * side * along * smoothstep(0.25, 0.75, n) * 0.19, 1.0);
      }`,
  });
  {
    const pos = [];
    const uv = [];
    const seed = [];
    const idx = [];
    const add = (cx, czz, w, yaw) => {
      const y1 = roofY(cx) + 0.2;
      const k = y1 / SUN.y;
      const [bx, bzz] = [cx - SUN.x * k, czz - SUN.z * k];
      const [ox, oz] = [Math.cos(yaw) * w / 2, Math.sin(yaw) * w / 2];
      const b = pos.length / 3;
      pos.push(bx - ox, 0, bzz - oz, bx + ox, 0, bzz + oz, cx + ox, y1, czz + oz, cx - ox, y1, czz - oz);
      uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      const s = rng();
      seed.push(s, s, s, s);
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    };
    for (let i = 0; i < 9; i++) add(5.6 + (rng() - 0.5) * 6.4, -1.5 + (rng() - 0.5) * 9, 2 + rng() * 2.4, (rng() - 0.5) * 0.7);
    for (let i = 0; i < 4; i++) add(-8.4 + (rng() - 0.5) * 2, -15.5 + (rng() - 0.5) * 2, 1.4 + rng() * 1.4, (rng() - 0.5) * 0.7);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 1));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, shaftMat);
    m.name = 'extra'; // mức đồ họa thấp sẽ ẩn
    m.raycast = () => {};
    m.renderOrder = 3;
    group.add(m);
  }

  // Bụi lơ lửng trong nắng
  {
    const n = LOW_END ? 90 : 260;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const h = HOLES[i % 5 ? 0 : 1];
      const y = rng() * 8;
      const k = (roofY(h.x) - y) / SUN.y;
      pos[i * 3] = h.x - SUN.x * k + (rng() - 0.5) * h.rx * 1.7;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = h.z - SUN.z * k + (rng() - 0.5) * h.rz * 1.7;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dust = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      uniforms: { uTime: M.uniforms.uTime },
      vertexShader: `uniform float uTime; varying float vA;
        void main() {
          vec3 p = position;
          float s = position.x * 12.9 + position.z * 7.3;
          p += vec3(sin(uTime * 0.21 + s), sin(uTime * 0.17 + s * 1.7), cos(uTime * 0.19 + s * 0.6)) * 0.55;
          vA = 0.35 + 0.65 * abs(sin(uTime * 0.5 + s * 3.0));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(26.0 / -mv.z, 1.0, 5.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying float vA;
        void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(1.0, 0.88, 0.66) * smoothstep(0.5, 0.1, d) * vA * 0.5, 1.0); }`,
    }));
    dust.frustumCulled = false;
    dust.name = 'extra';
    dust.raycast = () => {};
    group.add(dust);
  }

  scene.add(group);
  frame.updateMatrixWorld(true);
  frame.traverse((o) => { o.matrixAutoUpdate = false; });
  frame.matrixWorldAutoUpdate = false;

  let shown = '';
  return {
    group, sun, solids, colliders, ramps,
    applyEnvironment(s) {
      s.background = new THREE.Color(0xbfd9ec);
      s.fog = new THREE.Fog(0xcdb496, 34, 150);
    },
    // stats: { shots, hits, heads, kills } của lượt luyện tập, hiện lên bảng treo
    update(t, camera, stats) {
      M.uniforms.uTime.value = t % 3600;
      followSky(camera);
      const s = {
        kills: Math.min(999, stats?.kills || 0),
        heads: Math.min(999, stats?.heads || 0),
        acc: stats?.shots ? Math.min(100, Math.round((stats.hits / stats.shots) * 100)) : 0,
      };
      const key = `${s.kills}|${s.heads}|${s.acc}`;
      if (key !== shown) { shown = key; board.redraw(s); }
    },
  };
}
