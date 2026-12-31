import * as THREE from '../vendor/three.module.min.js';
import { fuse, ballPart, boxPart, rodPart, canvasTex } from './geo.js';

// Lớp hình dáng của vận động viên: thay các ống và quả cầu của Body bằng tay chân có cơ, bàn tay, khuôn mặt,
// tóc, giày, nếp vải. Không đụng tới động tác nên mặt vợt vẫn chạm cầu đúng như cũ.

const UP = new THREE.Vector3(0, 1, 0);

/** Đoạn chi cao 1 đơn vị, gốc ở dưới. rings: [y, bán kính]. Phải tròn đều vì place() xoay tự do quanh trục. */
function tube(rings, seg = 16) {
  const c = new THREE.CatmullRomCurve3(rings.map(([y, r]) => new THREE.Vector3(r, y, 0)), false, 'catmullrom', 0.5);
  const pts = c.getPoints(14), g = new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(Math.max(0.0005, p.x), p.y - 0.5)), seg);
  g.computeVertexNormals(); weld(g, pts.length, seg);
  return g;
}
/** Xóa đường nối ở mép LatheGeometry sau khi tính lại pháp tuyến. */
function weld(g, n, seg) {
  const a = g.attributes.normal;
  for (let j = 0; j < n; j++) {
    const i = j, k = seg * n + j, v = new THREE.Vector3(a.getX(i) + a.getX(k), a.getY(i) + a.getY(k), a.getZ(i) + a.getZ(k)).normalize();
    a.setXYZ(i, v.x, v.y, v.z); a.setXYZ(k, v.x, v.y, v.z);
  }
}
const ss = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

function shape(g, fn) {
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); fn(v); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  // SphereGeometry có đường nối: lấy trung bình pháp tuyến các đỉnh trùng chỗ
  const map = new Map(), n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
    (map.get(k) || map.set(k, []).get(k)).push(i);
  }
  for (const l of map.values()) if (l.length > 1) {
    v.set(0, 0, 0); l.forEach((i) => { v.x += n.getX(i); v.y += n.getY(i); v.z += n.getZ(i); }); v.normalize();
    l.forEach((i) => n.setXYZ(i, v.x, v.y, v.z));
  }
  return g;
}

// ---------- Đầu ---------- (mặt quay về -z)
function skullAt(v) {                                  // v là hướng đơn vị, trả về điểm trên mặt
  const { x, y, z } = v, jaw = ss(0.1, -0.95, y), front = ss(0.1, -0.7, z);
  const w = 0.094 * (1 - jaw * 0.25), d = 0.108 * (1 - jaw * 0.2 * (1 - front));
  return v.set(x * w, y * 0.128, z * d - jaw * front * 0.004 + (z > 0 ? 0.006 * z : 0));
}
function buildSkull() {
  const head = shape(new THREE.SphereGeometry(1, 30, 22), (v) => {
    const u = v.clone(); skullAt(v);
    if (u.z < 0) {
      v.z += 0.007 * Math.exp(-((Math.abs(u.x) - 0.38) ** 2) / 0.02 - ((u.y - 0.08) ** 2) / 0.012);   // hốc mắt
      v.z -= 0.004 * Math.exp(-(u.x ** 2) / 0.3 - ((u.y - 0.27) ** 2) / 0.008);                       // gờ mày
      v.z -= 0.007 * Math.exp(-(u.x ** 2) / 0.05 - ((u.y + 0.82) ** 2) / 0.02);                       // cằm
    }
  });
  const nose = shape(new THREE.ConeGeometry(0.0155, 0.046, 10, 3), (v) => { v.z = v.z * 1.1 - ss(0.02, -0.023, v.y) * 0.004; });
  const parts = [{ g: head }, { g: nose, p: [0, -0.012, -0.108], r: [0.2, 0, 0] }, ballPart(0.0095, 0, -0.03, -0.117, 0xffffff, [1.35, 0.8, 0.9], 10)];
  for (const s of [-1, 1]) parts.push({ g: new THREE.SphereGeometry(0.024, 10, 8), p: [s * 0.093, -0.008, 0.012], r: [0, s * 0.3, 0], s: [0.38, 1.15, 0.75] });
  return fuse(parts);
}
function buildFace() {
  const p = [];
  for (const s of [-1, 1]) {
    p.push(ballPart(0.0135, s * 0.0355, 0.009, -0.0915, 0xe9e4da, [1.15, 0.62, 0.62], 12));
    p.push(ballPart(0.0066, s * 0.0352, 0.0088, -0.0982, 0x20140e, [1, 1, 0.45], 10));
    p.push(boxPart(0.031, 0.0045, 0.006, s * 0.036, 0.0178, -0.0985, 0x1c1410, [0.2, s * 0.32, 0]));
    p.push(boxPart(0.036, 0.0078, 0.007, s * 0.037, 0.0335, -0.1005, 0x1a1310, [0.1, s * 0.34, -s * 0.1]));
  }
  p.push(boxPart(0.038, 0.0042, 0.006, 0, -0.0565, -0.1015, 0x5a2a22), ballPart(0.016, 0, -0.063, -0.0985, 0x9b5c4a, [1.05, 0.34, 0.4], 10));
  return fuse(p);
}
/** Lớp tóc ôm sọ. base: dày tối thiểu, top: dày thêm ở đỉnh, line: chân tóc trước trán, side/nape: chân tóc hai bên và gáy. */
function hairCap({ base = 0.007, top = 0.015, line = 0.4, side = 0.5, nape = 0.48, wave = 0.0024, sweep = 0, bump = 0 } = {}) {
  return shape(new THREE.SphereGeometry(1, 48, 32), (v) => {
    const u = v.clone(), a = Math.atan2(u.x, -u.z);     // 0 là trước mặt
    const edge = line - side * ss(0.7, 1.35, Math.abs(a)) - nape * ss(1.75, 2.5, Math.abs(a));
    skullAt(v);
    const up = ss(-0.1, 0.9, u.y), strand = Math.sin(a * 23 + u.y * 5) * 0.5 + Math.sin(a * 11 - u.y * 9) * 0.5;
    const curl = bump * Math.sin(u.x * 24) * Math.sin(u.y * 22 + 1) * Math.sin(u.z * 24);
    const thick = base + up * top + strand * wave * (0.4 + up) + 0.4 * top * ss(0.5, -0.4, Math.abs(a)) * up + curl;
    v.addScaledVector(u, -0.012 + (thick + 0.0135) * ss(edge - 0.07, edge + 0.09, u.y));   // ngoài chân tóc thì thụt vào trong đầu
    v.z += sweep * up;
  });
}
const HAIR = {
  crop: () => hairCap(),
  buzz: () => hairCap({ base: 0.0035, top: 0.002, wave: 0.0006 }),
  slick: () => hairCap({ base: 0.003, top: 0.046, line: 0.5, wave: 0.005, sweep: 0.026 }),
  curly: () => hairCap({ base: 0.016, top: 0.026, line: 0.34, bump: 0.011, wave: 0.001 }),
  afro: () => hairCap({ base: 0.05, top: 0.036, line: 0.36, side: 0.62, bump: 0.006, wave: 0.001 }),
  spiky() {
    const p = [{ g: hairCap({ base: 0.005, top: 0.01 }) }];
    for (let r = 0; r < 4; r++) for (let i = 0; i < 4 + r * 3; i++) {
      const lat = 0.12 + r * 0.3, a = i / (4 + r * 3) * Math.PI * 2 + r * 0.7;
      const u = new THREE.Vector3(Math.sin(lat) * Math.sin(a), Math.cos(lat), Math.sin(lat) * Math.cos(a));
      if (u.z < -0.72) continue;                        // chừa trán
      const at = skullAt(u.clone()), tip = at.clone().addScaledVector(u, 0.052 - r * 0.006).add(new THREE.Vector3(0, 0.012, -0.008));
      at.addScaledVector(u, -0.004);
      p.push(rodPart(at.toArray(), tip.toArray(), 0.021, 0.001, 0xffffff, 7));
    }
    return fuse(p);
  },
  bob() {
    const g = hairCap({ base: 0.013, top: 0.014, line: 0.36, side: 0.5, nape: 0.5 });
    const fall = shape(new THREE.CylinderGeometry(0.108, 0.112, 0.2, 40, 6, true, -Math.PI * 0.62, Math.PI * 1.24), (v) => {
      const t = 0.5 - v.y / 0.2, a = Math.atan2(v.x, v.z);      // 0 là sau gáy
      const k = 1 + 0.02 * Math.sin(a * 17) - 0.12 * ss(0.7, 1, t);
      v.x *= k * 1.02; v.z = v.z * k * 1.08 + 0.006; v.y -= 0.055 - 0.02 * ss(1.2, 1.9, Math.abs(a)) * t;
    });
    const inner = fall.clone(), ix = inner.index.array;          // mặt trong, để nhìn từ trước không bị thủng
    for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; }
    inner.scale(0.97, 1, 0.97); inner.computeVertexNormals();
    return fuse([{ g }, { g: fall }, { g: inner }]);
  },
  pony() {
    const p = [{ g: hairCap({ base: 0.005, top: 0.008, line: 0.44, wave: 0.0016 }) }];
    const c = new THREE.CatmullRomCurve3([[0.075, 0.1], [0.09, 0.145], [0.045, 0.182], [-0.04, 0.186], [-0.13, 0.165]].map(([y, z]) => new THREE.Vector3(0, y, z))), n = 14;
    const at = (i) => c.getPoint(i / n), r = (i) => 0.0015 + 0.033 * Math.sin(Math.PI * Math.min(1, 0.16 + i / n * 0.84)) ** 0.7;
    for (let i = 0; i < n; i++) p.push(rodPart(at(i).toArray(), at(i + 1).toArray(), r(i), r(i + 1), 0xffffff, 14), ballPart(r(i + 1), ...at(i + 1).toArray(), 0xffffff, null, 12));
    return fuse(p);
  },
  bun: () => fuse([{ g: hairCap({ base: 0.005, top: 0.008, line: 0.44, wave: 0.0016 }) }, ballPart(0.044, 0, 0.142, 0.05, 0xffffff, [1, 0.86, 1], 18), { g: new THREE.TorusGeometry(0.026, 0.011, 8, 20), p: [0, 0.121, 0.042], r: [Math.PI / 2 - 0.35, 0, 0] }]),
  bald: () => null,
};
const hairs = new Map();
const hairGeo = (id) => { if (!hairs.has(id)) hairs.set(id, (HAIR[id] || HAIR.crop)()); return hairs.get(id); };

/** Kiểu tóc, áo có tay hay ba lỗ, quần ngắn hay dài. Gọi lại được khi đổi đồ. */
export function applyLook(body, o) {
  if (body.hairStyle !== o.hairStyle) {
    const g = hairGeo(o.hairStyle);
    body.hairStyle = o.hairStyle; body.hairMesh.visible = !!g;
    if (g) { body.hairMesh.geometry.dispose(); body.hairMesh.geometry = g.clone(); }
  }
  const tank = o.cut === 'tank';
  body.arms.forEach((A) => { A.sleeve.visible = A.cuff.visible = !tank; A.sh.material = tank ? body.mats.skin : body.mats.shirt; A.sh.scale.setScalar(tank ? 0.9 : 1); });
  body.hem = o.legs === 'long' ? 0.88 : 0.62;
}

// ---------- Bàn tay ----------
function gripHand() {                                  // ôm cán vợt nằm dọc trục y, lòng bàn tay ở phía +z
  const p = [{ g: new THREE.SphereGeometry(1, 14, 10), p: [0.004, 0, 0.026], s: [0.024, 0.043, 0.018] }];
  for (let i = 0; i < 4; i++) {
    const g = new THREE.TorusGeometry(0.0245, 0.0095 - i * 0.0006, 7, 14, Math.PI * 1.35);
    p.push({ g, p: [0, 0.03 - i * 0.0195, 0], r: [Math.PI / 2, 0.12, -Math.PI * 1.15] });
  }
  p.push(rodPart([-0.018, 0.012, 0.03], [-0.024, 0.052, -0.004], 0.0115, 0.0085, 0xffffff, 8), ballPart(0.0088, -0.024, 0.053, -0.005, 0xffffff, null, 8));
  return fuse(p);
}
function openHand() {                                  // y đi từ cổ tay ra đầu ngón
  const p = [{ g: new THREE.SphereGeometry(1, 14, 10), p: [0, 0.022, 0], s: [0.034, 0.044, 0.017] }, { g: new THREE.SphereGeometry(1, 12, 8), s: [0.026, 0.024, 0.022] }];
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.0162, l = 0.034 - Math.abs(i - 1.4) * 0.004;
    p.push(rodPart([x, 0.052, 0], [x * 1.12, 0.052 + l, -0.008], 0.0088, 0.008, 0xffffff, 7), rodPart([x * 1.12, 0.052 + l, -0.008], [x * 1.1, 0.066 + l * 1.45, -0.025], 0.008, 0.0066, 0xffffff, 7));
    p.push(ballPart(0.0082, x * 1.12, 0.052 + l, -0.008, 0xffffff, null, 7), ballPart(0.0067, x * 1.1, 0.066 + l * 1.45, -0.025, 0xffffff, null, 7));
  }
  p.push(rodPart([0.026, 0.012, 0], [0.05, 0.046, -0.012], 0.0112, 0.0085, 0xffffff, 8), ballPart(0.0086, 0.05, 0.046, -0.012, 0xffffff, null, 8));
  return fuse(p);
}

// ---------- Giày ---------- (mũi giày hướng -z, gốc ở gót dưới)
function footprint(grow, z0 = 0.078, z1 = -0.19) {
  const s = new THREE.Shape(), n = 26;
  for (let i = 0; i <= n; i++) {
    const a = i / n * Math.PI * 2, t = (1 - Math.cos(a)) / 2, side = Math.sin(a);    // t 0 gót, 1 mũi
    const w = (0.034 + 0.013 * ss(0.35, 0.78, t) - 0.004 * Math.sin(t * Math.PI)) * Math.pow(Math.abs(side), 0.55) * Math.sign(side) + grow * side;
    s[i ? 'lineTo' : 'moveTo'](w, -(z0 + (z1 - z0) * t) + (t > 0.5 ? grow : -grow));
  }
  return s;
}
const slab = (grow, h, y) => { const g = new THREE.ExtrudeGeometry(footprint(grow), { depth: h, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, y, 0); return g; };
function buildShoe() {
  return shape(new THREE.SphereGeometry(1, 26, 16), (v) => {
    const t = (1 - v.z) / 2, w = 0.036 + 0.012 * ss(0.35, 0.78, t), low = v.y < 0;
    const h = 0.082 - 0.044 * ss(0.32, 0.86, t);
    v.x = Math.sign(v.x) * Math.pow(Math.abs(v.x), 0.8) * w;
    v.y = low ? 0.024 + v.y * 0.004 : 0.024 + Math.pow(v.y, 0.75) * h;
    v.z = 0.074 - 0.258 * t;
  });
}
function shoeTrim() {
  const p = [];
  for (let i = 0; i < 4; i++) p.push(boxPart(0.042 - i * 0.002, 0.005, 0.007, 0, 0.092 - i * 0.0105, -0.052 - i * 0.021, 0xf3f0e8, [0.45, 0, i % 2 ? 0.12 : -0.12]));
  return fuse(p);
}

let kit = null;
function shared() {                                    // hai người dùng chung hình khối
  if (kit) return kit;
  const cloth = canvasTex(512, 512, (g) => {           // nếp vải mềm
    let s = 11; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    g.fillStyle = '#808080'; g.fillRect(0, 0, 512, 512); g.filter = 'blur(7px)'; g.lineCap = 'round';
    for (let i = 0; i < 70; i++) {
      const x = rnd() * 512, y = rnd() * 512, l = 50 + rnd() * 120, b = rnd() < 0.5;
      g.strokeStyle = b ? 'rgba(0,0,0,.34)' : 'rgba(255,255,255,.34)'; g.lineWidth = 7 + rnd() * 12;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l * 0.3, y + 10 - rnd() * 40, x + l * (rnd() - 0.3), y + l * 0.8); g.stroke();
    }
    g.filter = 'none';
  }, [1, 1], false).t;
  kit = {
    cloth, skull: buildSkull(), face: buildFace(), grip: gripHand(), open: openHand(), shoe: buildShoe(), laces: shoeTrim(),
    sole: fuse([{ g: slab(0.004, 0.012, 0), c: 0xffffff }, { g: slab(0.0015, 0.016, 0.012), c: 0xffffff }]),
    upper: tube([[0, 0.05], [0.2, 0.053], [0.45, 0.05], [0.75, 0.042], [0.93, 0.037], [1, 0.032]]),
    fore: tube([[0, 0.031], [0.07, 0.038], [0.2, 0.043], [0.45, 0.038], [0.8, 0.027], [1, 0.0245]]),
    sleeve: tube([[0, 0.056], [0.12, 0.063], [0.35, 0.067], [0.7, 0.066], [0.97, 0.068], [1, 0.062]]),
    thigh: tube([[0, 0.084], [0.3, 0.083], [0.65, 0.07], [0.9, 0.055], [1, 0.045]]),
    shin: tube([[0, 0.044], [0.12, 0.052], [0.32, 0.057], [0.6, 0.044], [0.86, 0.033], [1, 0.03]]),
    shorts: tube([[0, 0.104], [0.3, 0.103], [0.7, 0.107], [0.97, 0.113], [1, 0.106]], 20),
    sock: tube([[0, 0.043], [0.35, 0.041], [0.88, 0.0475], [0.95, 0.05], [1, 0.036]]),
    neck: tube([[0, 0.062], [0.3, 0.05], [0.7, 0.047], [1, 0.05]]),
    shoulder: new THREE.SphereGeometry(0.0625, 26, 18), elbow: new THREE.SphereGeometry(0.0385, 16, 12), knee: new THREE.SphereGeometry(0.0545, 18, 14),
    collar: new THREE.TorusGeometry(0.071, 0.008, 8, 28),
  };
  return kit;
}

function swap(mesh, geo) { if (!mesh) return; mesh.geometry.dispose(); mesh.geometry = geo.clone(); mesh.castShadow = true; mesh.receiveShadow = true; }

/** Dáng thân áo mượt hơn nhưng giữ nguyên tọa độ hoa văn, tên và số in trên áo. */
function smoothTorso(mesh) {
  const { points, phiStart } = mesh.geometry.parameters;
  const pts = [];
  for (let i = 0; i < points.length - 1; i++) for (let k = 0; k < 4; k++) {
    const P = (j) => points[Math.max(0, Math.min(points.length - 1, j))], t = k / 4;
    const cr = (a, b, c, d) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    pts.push(new THREE.Vector2(Math.max(0.001, cr(P(i - 1).x, P(i).x, P(i + 1).x, P(i + 2).x)), cr(P(i - 1).y, P(i).y, P(i + 1).y, P(i + 2).y)));
  }
  pts.push(points[points.length - 1].clone());
  const g = new THREE.LatheGeometry(pts, 40, phiStart), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), chest = Math.exp(-((y - 0.38) ** 2) / 0.012), back = z > 0;
    if (y < 0.14) { const h = ss(0.14, 0, y); p.setX(i, x * (1 + 0.05 * h)); p.setY(i, y - 0.045 * h); p.setZ(i, z * (1 + 0.24 * h)); continue; }   // gấu áo phủ ngoài cạp quần
    p.setZ(i, z + (back ? 0.012 : -0.016 * (1 - Math.min(1, Math.abs(Math.abs(x) - 0.07) / 0.09))) * chest);
  }
  g.computeVertexNormals(); weld(g, pts.length, 40);
  mesh.geometry.dispose(); mesh.geometry = g; mesh.receiveShadow = true;
}

/** Khoác lớp hình dáng mới lên một Body đã dựng xong. */
export function dress(body) {
  const K = shared(), kids = body.head.children, band = kids.find((m) => m.geometry.type === 'TorusGeometry');
  const [skull, cap] = kids, skin = skull.material, hair = cap.material;
  body.head.clear();
  const put = (g, m) => { const o = new THREE.Mesh(g.clone(), m); o.castShadow = o.receiveShadow = true; body.head.add(o); return o; };
  put(K.skull, skin); body.hairMesh = put(hairGeo('crop'), hair); body.hairStyle = 'crop';
  put(K.face, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38 }));
  skin.roughness = 0.52; hair.roughness = 0.62; skin.envMapIntensity = 0.8;
  if (band) {
    band.geometry.dispose();
    const g = new THREE.CylinderGeometry(1, 1, 0.026, 36, 1, true), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * 0.1035, p.getY(i), p.getZ(i) * 0.1165 + 0.003);
    band.geometry = g; band.material.side = THREE.DoubleSide;
    band.scale.set(1, 1, 1); band.rotation.set(-0.1, 0, 0); band.position.set(0, 0.052, 0); body.head.add(band);
  }
  swap(body.neck, K.neck);
  smoothTorso(body.torso);
  body.torso.material.bumpMap = K.cloth; body.torso.material.bumpScale = 3.2; body.torso.material.roughness = 0.82;
  const trim = band ? band.material : body.hips.material;
  const collar = new THREE.Mesh(K.collar.clone(), trim); collar.rotation.x = Math.PI / 2; collar.position.y = 0.572; collar.scale.set(1, 1.25, 1); body.torso.add(collar);

  body.arms.forEach((A, i) => {
    swap(A.upper, K.upper); swap(A.fore, K.fore); swap(A.sleeve, K.sleeve); swap(A.el, K.elbow); swap(A.sh, K.shoulder); swap(A.hand, i ? K.open : K.grip);
    A.sleeve.material.bumpMap = K.cloth; A.sleeve.material.bumpScale = 3;
  });
  body.legs.forEach((L) => {
    swap(L.thigh, K.thigh); swap(L.shin, K.shin); swap(L.shorts, K.shorts); swap(L.sock, K.sock); swap(L.knee, K.knee);
    L.shorts.material.bumpMap = K.cloth; L.shorts.material.bumpScale = 4;
    const [top, sole] = L.foot.children;
    swap(top, K.shoe); top.position.set(0, 0, 0); top.rotation.set(0, 0, 0);
    swap(sole, K.sole); sole.position.set(0, 0, 0);
    const lace = new THREE.Mesh(K.laces.clone(), body.head.children[2].material); L.foot.add(lace);
  });

  // Bàn tay xoay theo cán vợt (tay phải) và theo cẳng tay (tay trái)
  const arm = body.arm.bind(body), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4();
  body.arm = (A, sh, hand, pole) => {
    arm(A, sh, hand, pole);
    if (A !== body.arms[0]) { A.hand.quaternion.copy(A.fore.quaternion); return; }
    Y.copy(body.cur.d); Z.subVectors(A.el.position, hand);
    Z.addScaledVector(Y, -Z.dot(Y));
    if (Z.lengthSq() < 1e-5) { A.hand.quaternion.setFromUnitVectors(UP, Y); return; }
    Z.normalize(); X.crossVectors(Y, Z);
    A.hand.quaternion.setFromRotationMatrix(M.makeBasis(X, Y, Z));
  };
}
