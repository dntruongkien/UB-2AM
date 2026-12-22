// Cảnh vật quanh Trường THPT Uông Bí: bầu trời, núi, khu dân cư, kênh nước, cây xanh,
// xe chạy trên đường Lựng Xanh, chim bay, lá rụng. Chỉ để ngắm, không có va chạm.
import * as THREE from 'three';
import { makeRng, canvasTex, LOW_END } from './campusKit.js';

const C = (hex) => new THREE.Color(hex);

// ------------------------------------------------------------------ Bầu trời + dãy núi
export const HORIZON = 0xd3e3ee;
export const SUN_DIR = new THREE.Vector3(0.52, 0.80, 0.46).normalize();

export function buildSky(group, materials) {
  // Các lớp núi xanh mờ phía xa (Yên Tử, cánh cung Đông Triều)
  const hills = canvasTex(4096, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const rng = makeRng(77);
    const layers = [
      [0.42, 0.34, '#b3cbdb', 5], [0.56, 0.26, '#93b3c4', 7], [0.72, 0.18, '#7d9f9f', 11],
    ];
    for (const [base, amp, color, f] of layers) {
      const ph = Array.from({ length: 6 }, () => rng() * 6.28);
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w; x += 4) {
        const t = (x / w) * Math.PI * 2;
        let y = 0;
        for (let k = 0; k < 6; k++) y += Math.sin(t * Math.round(f * (1 + k * 1.7)) + ph[k]) / (1 + k * 1.5);
        // Núi cao phía Bắc, thấp dần về phía Nam
        const north = 0.62 + 0.38 * Math.cos(t - Math.PI * 0.5);
        g.lineTo(x, h * (1 - (1 - base) * north - amp * north * (y * 0.32 + 0.2)));
      }
      g.lineTo(w, h);
      g.fill();
    }
    const fade = g.createLinearGradient(0, h * 0.45, 0, h);
    fade.addColorStop(0, 'rgba(211,227,238,0)');
    fade.addColorStop(1, 'rgba(211,227,238,0.9)');
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = fade;
    g.fillRect(0, 0, w, h);
  });
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(200, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
      uniforms: {
        uTime: materials.uniforms.uTime,
        uNoise: materials.uniforms.uNoise,
        uSun: { value: SUN_DIR },
        uHorizon: { value: C(HORIZON) },
        uHills: { value: hills },
      },
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        varying vec3 vD; uniform float uTime; uniform sampler2D uNoise; uniform vec3 uSun; uniform vec3 uHorizon; uniform sampler2D uHills;
        void main() {
          vec3 d = normalize(vD);
          float h = max(d.y, 0.0);
          vec3 col = mix(uHorizon, vec3(0.30, 0.56, 0.86), pow(h, 0.55));
          col = mix(col, vec3(0.10, 0.30, 0.66), smoothstep(0.35, 1.0, h) * 0.7);
          float s = max(dot(d, uSun), 0.0);
          col += vec3(1.0, 0.86, 0.62) * (pow(s, 900.0) * 1.6 + pow(s, 24.0) * 0.16);
          vec2 p = d.xz / (h + 0.16);
          float n = texture2D(uNoise, p * 0.10 + uTime * 0.0012).r * 0.68
                  + texture2D(uNoise, p * 0.31 - uTime * 0.0009).r * 0.32;
          float cl = smoothstep(0.46, 0.64, n) * smoothstep(0.02, 0.20, h);
          float lit = texture2D(uNoise, (p + uSun.xz * 0.35) * 0.10 + uTime * 0.0012).r;
          vec3 cc = mix(vec3(0.98, 0.99, 1.0), vec3(0.72, 0.79, 0.87), smoothstep(0.46, 0.74, lit));
          col = mix(col, cc, cl * 0.88);
          // Núi: góc phương vị -> u, góc nâng -4..16 độ -> v
          float el = asin(clamp(d.y, -1.0, 1.0));
          vec2 hu = vec2(atan(d.z, d.x) / 6.2831853 + 0.5, (el + 0.07) / 0.35);
          vec4 hl = textureLod(uHills, vec2(hu.x, clamp(hu.y, 0.01, 0.99)), 0.0);
          col = mix(col, hl.rgb, hl.a * step(0.0, hu.y) * step(hu.y, 0.98));
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }`,
    })
  );
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  dome.raycast = () => {};

  group.add(dome);
  // Trời luôn đi theo người chơi để không bao giờ chạm tới
  return (cam) => dome.position.copy(cam.position);
}

// ------------------------------------------------------------------ Cây xanh
const UP = new THREE.Vector3(0, 1, 0);

export function leafCards(B, mat, center, radius, count, crownC, size, rng, tint, sway) {
  const s = B._set(mat);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const col = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const th = rng() * Math.PI * 2;
    const cz = rng() * 2 - 1;
    const r = radius * (0.55 + 0.45 * Math.sqrt(rng()));
    const sr = Math.sqrt(1 - cz * cz);
    p.set(center.x + Math.cos(th) * sr * r, center.y + cz * r * 0.62, center.z + Math.sin(th) * sr * r);
    n.copy(p).sub(crownC).normalize().addScaledVector(UP, 0.45).normalize();
    const w = size * (0.75 + rng() * 0.6);
    e.set(-Math.PI / 2 + (rng() - 0.5) * 1.7, (rng() - 0.5) * 1.5, rng() * 6.28, 'YXZ');
    q.setFromEuler(e);
    a.set(w / 2, 0, 0).applyQuaternion(q);
    b.set(0, w / 2, 0).applyQuaternion(q);
    // Lá trong tán tối hơn, lá ngoài rìa phía trên sáng hơn
    const shade = 0.62 + 0.38 * Math.min(1, Math.max(0, 0.5 + (p.y - crownC.y) / (radius * 3.2)));
    col.copy(tint).multiplyScalar(shade * (0.86 + rng() * 0.28));
    const base = s.pos.length / 3;
    const nn = [n.x, n.y, n.z];
    B._vert(s, [p.x - a.x - b.x, p.y - a.y - b.y, p.z - a.z - b.z], nn, 0, 0, col, sway);
    B._vert(s, [p.x + a.x - b.x, p.y + a.y - b.y, p.z + a.z - b.z], nn, 1, 0, col, sway);
    B._vert(s, [p.x + a.x + b.x, p.y + a.y + b.y, p.z + a.z + b.z], nn, 1, 1, col, sway);
    B._vert(s, [p.x - a.x + b.x, p.y - a.y + b.y, p.z - a.z + b.z], nn, 0, 1, col, sway);
    s.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

/**
 * Cây có thân, cành và tán lá. trunkR/trunkH khớp với khối va chạm trong khuôn.
 * canopy: các tầng tán [{ y, spread, r, n }] (cao độ, độ xoè, bán kính cụm lá, số cụm).
 */
export function growTree(B, mats, { x, y = 0, z, trunkR, trunkH, canopy, tint = 0xffffff, seed = 1, density = 1, white = true }) {
  const rng = makeRng(seed * 7919 + 13);
  const top = [x + (rng() - 0.5) * trunkR, y + trunkH, z + (rng() - 0.5) * trunkR];
  const foot = [x, y + 0.7, z];
  B.tube(mats.bark, [x, y, z], foot, trunkR * 1.45, trunkR * 1.08, 9);
  B.tube(mats.bark, foot, top, trunkR * 1.08, trunkR * 0.78, 9);
  // Gốc quét vôi trắng như cây trong sân trường
  if (white) B.tube(mats.lime, [x, y + 0.72, z], [x, y + 1.45, z], trunkR * 1.12, trunkR * 1.04, 9);
  const col = C(tint);
  const avgY = canopy.reduce((s, c) => s + c.y, 0) / canopy.length;
  const crownC = new THREE.Vector3(x, y + avgY - 0.6, z);
  for (const layer of canopy) {
    for (let i = 0; i < layer.n; i++) {
      const a = (i / layer.n) * Math.PI * 2 + rng() * 0.9 + layer.y;
      const sp = layer.n === 1 ? 0 : layer.spread * (0.72 + rng() * 0.4);
      const c = new THREE.Vector3(x + Math.cos(a) * sp, y + layer.y + (rng() - 0.5) * layer.r * 0.6, z + Math.sin(a) * sp);
      const mid = [
        top[0] + (c.x - top[0]) * 0.45,
        top[1] + (c.y - top[1]) * 0.62,
        top[2] + (c.z - top[2]) * 0.45,
      ];
      B.tube(mats.bark, [top[0], top[1] - 0.15, top[2]], mid, trunkR * 0.46, trunkR * 0.26, 6);
      B.tube(mats.bark, mid, [c.x, c.y, c.z], trunkR * 0.26, trunkR * 0.08, 5);
      const n = Math.round(layer.r * layer.r * 21 * density * (LOW_END ? 0.55 : 1));
      leafCards(B, mats.leaf, c, layer.r, n, crownC, 0.62 + layer.r * 0.26, rng, col, 1);
    }
  }
}

// Bụi cây / hàng rào cây cắt tỉa trong một hộp
export function growHedge(B, mats, x, y, z, w, h, d, seed = 1, tint = 0xd8ffc8) {
  const rng = makeRng(seed * 131 + 7);
  const n = Math.round((w * d + (w + d) * h) * 13);
  const col = C(tint);
  const c = new THREE.Vector3(x, y - h, z);
  for (let i = 0; i < n; i++) {
    const p = new THREE.Vector3(x + (rng() - 0.5) * w, y + (0.35 + rng() * 0.65) * h, z + (rng() - 0.5) * d);
    leafCards(B, mats.leaf, p, 0.05, 1, c, 0.42, rng, col, 0.25);
  }
}

// Cây tùng tháp: nón lá xếp tầng
export function growCypress(B, mats, x, y, z, h, r, seed = 1) {
  const rng = makeRng(seed * 977 + 3);
  const c = new THREE.Vector3(x, y, z);
  B.tube(mats.bark, [x, y, z], [x, y + 0.4, z], 0.07, 0.06, 5);
  const col = C(0x9fd08c);
  for (let i = 0; i < 300; i++) {
    const t = rng() * rng() * 0.45 + rng() * 0.55;
    const rr = r * (1 - t) * (0.75 + rng() * 0.3);
    const a = rng() * 6.283;
    leafCards(B, mats.leaf, new THREE.Vector3(x + Math.cos(a) * rr, y + 0.16 + t * h, z + Math.sin(a) * rr), 0.04, 1, c, 0.24, rng, col, 0.2);
  }
}

// Cau / cọ cảnh
export function growPalm(B, mats, x, y, z, h, seed = 1) {
  const rng = makeRng(seed * 331 + 5);
  B.tube(mats.bark, [x, y, z], [x, y + h, z], 0.13, 0.09, 7);
  const s = B._set(mats.palm);
  const col = C(0xffffff);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * 6.283 + rng() * 0.3;
    const lift = 0.25 + rng() * 0.9;
    const L = 1.5 + rng() * 0.5;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const base = s.pos.length / 3;
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      const px = x + dx * L * t;
      const pz = z + dz * L * t;
      const py = y + h + lift * Math.sin(t * 2.2) - t * t * 0.9;
      for (const side of [-1, 1]) B._vert(s, [px - dz * side * 0.34, py, pz + dx * side * 0.34], [0, 1, 0], side * 0.5 + 0.5, t, col, t);
    }
    for (let k = 0; k < 4; k++) {
      const b = base + k * 2;
      s.idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
    }
  }
}

// ------------------------------------------------------------------ Khu dân cư, kênh nước, đường phố
export function buildTown(B, mats) {
  const rng = makeRng(4242);
  const walls = [0xf3ead2, 0xe8eef0, 0xf7d9b8, 0xd7e6e2, 0xf4e3a4, 0xe3d3c8, 0xc9d8e6, 0xf0c9b4, 0xffffff].map(C);
  const roofs = [0xc4583a, 0xb8432f, 0x3f7f78, 0x9c4a44, 0x7f8c96, 0xd0683f].map(C);
  const house = (x, z, w, d, floors, faceX) => {
    const h = floors * 3.3;
    const wall = walls[(rng() * walls.length) | 0];
    const roof = roofs[(rng() * roofs.length) | 0];
    B.box(mats.house, w, h, d, x, h / 2, z, { color: wall, skip: 'tb' });
    const t = rng();
    if (t < 0.5) {
      // Mái dốc 2 bên
      const o = 0.5;
      const rh = Math.min(w, d) * 0.32;
      const run = (p) => (faceX ? [p[2], p[0]] : [p[0], p[2]]);
      const [a, b] = faceX ? [w / 2 + o, d / 2 + o] : [d / 2 + o, w / 2 + o];
      const P = (u, y, v) => (faceX ? [x + u, h + y, z + v] : [x + v, h + y, z + u]);
      const out = (s) => (faceX ? [s, 1, 0] : [0, 1, s]);
      for (const s of [-1, 1]) {
        B.poly(mats.townRoof, [P(s * a, -0.2, -b), P(s * a, -0.2, b), P(0, rh, b), P(0, rh, -b)], out(s), { color: roof, uvFn: run });
        B.poly(mats.house, [P(-a + o, 0, s * (b - o)), P(a - o, 0, s * (b - o)), P(0, rh - 0.2, s * (b - o))],
          faceX ? [0, 0, s] : [s, 0, 0], { color: wall, uvs: [[0.02, 0.97], [0.1, 0.97], [0.06, 0.99]] });
      }
    } else {
      // Mái bằng có lan can, bồn nước inox, mái tôn
      B.box(mats.plain, w + 0.3, 0.7, d + 0.3, x, h + 0.35, z, { color: wall, skip: 'b' });
      B.box(mats.plain, w - 0.3, 0.06, d - 0.3, x, h + 0.72, z, { color: C(0xa9a49a), skip: 'b' });
      if (t < 0.75) {
        B.box(mats.townRoof, w * 0.96, 0.14, d * 0.6, x, h + 3.0, z - d * 0.12, { color: roof });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box(mats.plain, 0.12, 2.3, 0.12, x + sx * w * 0.44, h + 1.8, z - d * 0.12 + sz * d * 0.27, { color: C(0x8b949c), skip: 'tb' });
      }
      B.tube(mats.plain, [x + w * 0.2 - 0.8, h + 1.5, z + d * 0.3], [x + w * 0.2 + 0.8, h + 1.5, z + d * 0.3], 0.55, 0.55, 8, C(0xdfe5ea));
    }
    // Ban công tầng 2 trên mặt tiền
    if (floors > 1 && rng() < 0.7) {
      const s = rng() < 0.5 ? 1 : -1;
      if (faceX) B.box(mats.plain, 0.9, 0.9, d * 0.9, x + s * (w / 2 + 0.45), 3.6, z, { color: wall });
      else B.box(mats.plain, w * 0.9, 0.9, 0.9, x, 3.6, z + s * (d / 2 + 0.45), { color: wall });
    }
  };
  B.chunk = 'world-east';
  // Dãy nhà ống mặt phố bên kia đường Lựng Xanh
  for (let z = -128; z < 130; ) {
    const w = 4.6 + rng() * 3;
    if (rng() < 0.93) house(90 + rng() * 1.6, z + w / 2, 13, w - 0.15, 1 + ((rng() * 3.4) | 0), true);
    z += w;
  }
  for (let r = 0; r < 4; r++) for (let z = -125; z < 128; z += 10.5) {
    if (rng() < 0.84) house(110 + r * 15 + rng() * 4, z + rng() * 4, 7 + rng() * 3, 7 + rng() * 2.5, 1 + ((rng() * 3) | 0), rng() < 0.5);
  }
  // Xóm nhà phía Bắc và phía Nam sát tường rào
  for (const [side, name] of [[-1, 'world-north'], [1, 'world-south']]) {
    B.chunk = name;
    for (let r = 0; r < 5; r++) for (let x = -62; x < 58; x += 10.8) {
      if (rng() < 0.88) house(x + rng() * 3, side * (62.5 + r * 14 + rng() * 3), 7 + rng() * 2.6, 7.5 + rng() * 3, 1 + ((rng() * 2.7) | 0), rng() < 0.4);
    }
  }
  B.chunk = 'world-west';
  for (let i = 0; i < 74; i++) {
    house(-128 - rng() * 60, -130 + rng() * 260, 7 + rng() * 3, 7 + rng() * 3, 1 + ((rng() * 2.6) | 0), rng() < 0.5);
  }
  // Kênh nước phía Tây (bờ kè đá)
  B.floor(mats.canal, -116, -98, -150, 150, 0.03);
  B.box(mats.stone, 0.7, 0.9, 300, -97.6, 0.4, 0);
  B.box(mats.stone, 0.7, 0.9, 300, -116.4, 0.4, 0);
  B.floor(mats.lane, -96.6, -91, -150, 150, 0.02);

  // Cây lẫn trong khu dân cư
  const spots = [];
  for (let i = 0; i < 34; i++) spots.push([-76 - rng() * 14, -70 + rng() * 140, 'world-west']);
  for (let i = 0; i < 18; i++) spots.push([-60 + rng() * 118, -57.5 - rng() * 1.5, 'world-north']);
  for (let i = 0; i < 14; i++) spots.push([-60 + rng() * 118, 57.5 + rng() * 1.5, 'world-south']);
  for (let i = 0; i < 26; i++) spots.push([104 + rng() * 60, -110 + rng() * 220, 'world-east']);
  spots.forEach(([x, z, ch], i) => {
    B.chunk = ch;
    const s = 0.75 + rng() * 0.7;
    growTree(B, mats, {
      x, z, trunkR: 0.2 * s, trunkH: 2.6 * s, seed: 300 + i, density: 0.42, white: false,
      tint: [0xffffff, 0xe0f0c0, 0xc8e8b8, 0xf4ffd0][i % 4],
      canopy: [{ y: 4.0 * s, spread: 1.7 * s, r: 1.6 * s, n: 5 }, { y: 5.6 * s, spread: 0.7 * s, r: 1.5 * s, n: 2 }],
    });
  });
}

// ------------------------------------------------------------------ Xe cộ
function bikeGeometry(B, mats, ox, oz, color, rider, dir = 1) {
  // Xe máy đơn giản hướng theo +Z (dir = 1) hoặc -Z
  const P = (x, y, z) => [ox + x, y, oz + z * dir];
  const dark = C(0x1b1d21);
  const body = C(color);
  for (const wz of [-0.62, 0.62]) {
    B.tube(mats.plain, P(-0.05, 0.3, wz), P(0.05, 0.3, wz), 0.3, 0.3, 12, dark);
    for (const s of [-1, 1]) {
      const pts = [];
      for (let i = 0; i < 10; i++) pts.push(P(s * 0.052, 0.3 + Math.sin(i * 0.628) * 0.3, wz + Math.cos(i * 0.628) * 0.3));
      B.poly(mats.plain, pts, [s, 0, 0], { color: i2(s) });
    }
  }
  function i2() { return C(0x4a4f57); }
  B.box(mats.plain, 0.26, 0.3, 0.75, ...P(0, 0.55, -0.32), { color: body });
  B.box(mats.plain, 0.28, 0.1, 0.72, ...P(0, 0.77, -0.3), { color: dark });
  B.box(mats.plain, 0.3, 0.5, 0.12, ...P(0, 0.62, 0.36), { color: body });
  B.box(mats.plain, 0.24, 0.1, 0.4, ...P(0, 0.38, 0.12), { color: body });
  B.tube(mats.plain, P(0, 0.35, 0.6), P(0, 1.0, 0.38), 0.045, 0.045, 5, dark);
  B.tube(mats.plain, P(-0.32, 1.0, 0.36), P(0.32, 1.0, 0.36), 0.03, 0.03, 5, dark);
  if (rider) {
    const shirt = C(rider);
    B.box(mats.plain, 0.38, 0.55, 0.24, ...P(0, 1.08, -0.2), { color: shirt });
    for (const s of [-1, 1]) {
      B.tube(mats.plain, P(s * 0.14, 0.86, -0.15), P(s * 0.17, 0.72, 0.22), 0.08, 0.07, 5, dark);
      B.tube(mats.plain, P(s * 0.17, 0.72, 0.22), P(s * 0.15, 0.4, 0.1), 0.06, 0.05, 5, dark);
      B.tube(mats.plain, P(s * 0.2, 1.28, -0.16), P(s * 0.26, 1.02, 0.34), 0.05, 0.04, 5, shirt);
    }
    const m = new THREE.Matrix4().makeTranslation(...P(0, 1.52, -0.16));
    B.geo(mats.plain, new THREE.SphereGeometry(0.17, 10, 8), m, { color: C([0xd8342c, 0xf4f4f4, 0x2c5fb8, 0x222222][Math.abs(color) % 4]) });
  }
}

function carGeometry(B, mats, ox, oz, color) {
  const body = C(color);
  const dark = C(0x15181c);
  B.box(mats.gloss, 1.78, 0.62, 4.3, ox, 0.66, oz, { color: body });
  const y0 = 0.97;
  const y1 = 1.5;
  const [a0, a1, b0, b1] = [-1.55, -1.05, 1.0, 0.35];
  const w0 = 0.84;
  const w1 = 0.7;
  const g = mats.gloss;
  B.poly(g, [[ox - w1, y1, oz + a1], [ox - w1, y1, oz + b1], [ox + w1, y1, oz + b1], [ox + w1, y1, oz + a1]], [0, 1, 0], { color: body });
  B.poly(g, [[ox - w0, y0, oz + b0], [ox + w0, y0, oz + b0], [ox + w1, y1, oz + b1], [ox - w1, y1, oz + b1]], [0, 0, 1], { color: dark });
  B.poly(g, [[ox - w0, y0, oz + a0], [ox + w0, y0, oz + a0], [ox + w1, y1, oz + a1], [ox - w1, y1, oz + a1]], [0, 0, -1], { color: dark });
  for (const s of [-1, 1]) {
    B.poly(g, [[ox + s * w0, y0, oz + a0], [ox + s * w0, y0, oz + b0], [ox + s * w1, y1, oz + b1], [ox + s * w1, y1, oz + a1]], [s, 0, 0], { color: dark });
    for (const wz of [-1.35, 1.35]) {
      B.tube(mats.plain, [ox + s * 0.72, 0.34, oz + wz], [ox + s * 0.91, 0.34, oz + wz], 0.34, 0.34, 12, dark);
      const pts = [];
      for (let i = 0; i < 10; i++) pts.push([ox + s * 0.915, 0.34 + Math.sin(i * 0.628) * 0.24, oz + wz + Math.cos(i * 0.628) * 0.24]);
      B.poly(mats.plain, pts, [s, 0, 0], { color: C(0xb7bec6) });
    }
    B.box(mats.plain, 0.4, 0.14, 0.05, ox + s * 0.62, 0.78, oz + 2.16, { color: C(0xfff6da) });
    B.box(mats.plain, 0.36, 0.14, 0.05, ox + s * 0.64, 0.8, oz - 2.16, { color: C(0xc02020) });
  }
}

export function parkVehicles(B, mats) {
  // Xe đỗ bên kia đường (ngoài vùng chơi)
  B.chunk = 'world-road';
  const rng = makeRng(99);
  const cols = [0xc62f2f, 0x22262c, 0xe7e9ec, 0x2b5da8, 0x8a8f96, 0x1f6f5c];
  carGeometry(B, mats, 80.9, -26, 0x20242a);
  carGeometry(B, mats, 80.9, 18, 0xe9ebee);
  carGeometry(B, mats, 80.9, 46, 0x9b2226);
  for (let i = 0; i < 16; i++) bikeGeometry(B, mats, 82.3, -14 + i * 0.95 + (i > 7 ? 6 : 0), cols[(rng() * cols.length) | 0], 0, 1);
}

// Xe chạy qua lại trên làn đường phía Đông (x > 74 là ngoài vùng chơi)
export function buildTraffic(group, mats, makeBatcher) {
  const items = [];
  const add = (fn, x, dir, speed, phase) => {
    const g = new THREE.Group();
    g.name = 'extra';
    const b = makeBatcher();
    b.chunk = 'world-traffic';
    fn(b);
    b.build(g);
    g.rotation.y = dir > 0 ? 0 : Math.PI;
    g.position.set(x, 0, 0);
    group.add(g);
    items.push({ g, x, dir, speed, phase });
  };
  const uniform = 0x6b3fa0; // áo khoác đồng phục tím của trường
  add((b) => bikeGeometry(b, mats, 0, 0, 0xc62f2f, uniform), 76.0, -1, 8.2, 0);
  add((b) => bikeGeometry(b, mats, 0, 0, 0x2b5da8, 0xf2f2f2), 76.4, -1, 9.4, 95);
  add((b) => bikeGeometry(b, mats, 0, 0, 0x23272d, 0x3c7a57), 78.6, 1, 8.8, 40);
  add((b) => bikeGeometry(b, mats, 0, 0, 0xe7e9ec, uniform), 78.3, 1, 7.6, 170);
  add((b) => carGeometry(b, mats, 0, 0, 0xd9dde2), 76.2, -1, 11, 190);
  if (!LOW_END) add((b) => carGeometry(b, mats, 0, 0, 0x7a1f24), 78.4, 1, 10, 260);
  const L = 300;
  return (t) => {
    for (const v of items) {
      const s = ((t * v.speed + v.phase) % L) - L / 2;
      v.g.position.z = v.dir * s;
      v.g.visible = Math.abs(s) < 140 && !v.g.userData.hide;
    }
  };
}

// ------------------------------------------------------------------ Chim bay & lá rụng
export function buildLife(group, materials, leafTex, treeSpots) {
  const rng = makeRng(555);
  const updates = [];

  // Đàn chim: mỗi con là 2 cánh tam giác, vỗ bằng cách đổi góc cánh
  const birdGeo = new THREE.BufferGeometry();
  birdGeo.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0.32, 0, 0, -0.26, 0.85, 0, -0.08,
    0, 0, 0.32, -0.85, 0, -0.08, 0, 0, -0.26,
  ], 3));
  birdGeo.setAttribute('wing', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 0], 1));
  const birdMat = new THREE.MeshBasicMaterial({ color: 0x3a4048, side: THREE.DoubleSide });
  birdMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = materials.uniforms.uTime;
    sh.vertexShader = `uniform float uTime; attribute float wing;\n${sh.vertexShader}`
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed.y += wing * sin(uTime * 9.0 + instanceMatrix[3][0] * 0.5) * 0.45;`);
  };
  const nb = LOW_END ? 8 : 16;
  const birds = new THREE.InstancedMesh(birdGeo, birdMat, nb);
  birds.frustumCulled = false;
  birds.name = 'extra'; // mức đồ họa thấp sẽ ẩn
  birds.raycast = () => {};
  const bs = Array.from({ length: nb }, (_, i) => ({ a: rng() * 0.8 + (i % 2) * Math.PI, r: 46 + rng() * 26, y: 34 + rng() * 11, s: 0.085 + rng() * 0.012 }));
  const M = new THREE.Matrix4();
  const Q = new THREE.Quaternion();
  const S = new THREE.Vector3(1, 1, 1);
  const Pv = new THREE.Vector3();
  const E = new THREE.Euler();
  group.add(birds);
  updates.push((t) => {
    bs.forEach((b, i) => {
      const a = b.a + t * b.s;
      Pv.set(Math.cos(a) * b.r, b.y + Math.sin(t * 0.5 + i) * 1.4, Math.sin(a) * b.r * 0.8);
      E.set(0, -a, -0.25);
      M.compose(Pv, Q.setFromEuler(E), S);
      birds.setMatrixAt(i, M);
    });
    birds.instanceMatrix.needsUpdate = true;
  });

  // Lá rơi lác đác quanh các gốc cây
  const nl = LOW_END ? 14 : 36;
  const oneLeaf = canvasTex(32, 32, (g) => {
    g.fillStyle = '#c9a33a';
    g.beginPath(); g.ellipse(16, 16, 15, 6.5, 0.5, 0, 7); g.fill();
  }, { repeat: false });
  const falling = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.15, 0.15),
    new THREE.MeshLambertMaterial({ map: oneLeaf, alphaTest: 0.5, side: THREE.DoubleSide }), nl
  );
  falling.frustumCulled = false;
  falling.name = 'extra';
  falling.raycast = () => {};
  const ls = Array.from({ length: nl }, () => {
    const s = treeSpots[(rng() * treeSpots.length) | 0];
    const a = rng() * 6.28;
    const r = 0.8 + rng() * 3.4;
    return { x: s[0] + Math.cos(a) * r, z: s[1] + Math.sin(a) * r, h: 4 + rng() * 2.5, v: 0.55 + rng() * 0.35, p: rng() * 20 };
  });
  group.add(falling);
  updates.push((t) => {
    ls.forEach((l, i) => {
      const y = l.h - ((t * l.v + l.p) % (l.h + 2.5)); // nằm dưới đất một lúc rồi rơi lại
      const air = Math.max(0, y);
      Pv.set(l.x + Math.sin(t * 1.3 + l.p) * 0.5 * Math.min(1, air), Math.max(0.02, y), l.z + Math.cos(t + l.p) * 0.4 * Math.min(1, air));
      if (y > 0.02) E.set(t * 1.7 + l.p, t * 1.1, l.p); else E.set(-Math.PI / 2, 0, l.p);
      M.compose(Pv, Q.setFromEuler(E), S);
      falling.setMatrixAt(i, M);
    });
    falling.instanceMatrix.needsUpdate = true;
  });
  return (t) => { for (const u of updates) u(t); };
}
