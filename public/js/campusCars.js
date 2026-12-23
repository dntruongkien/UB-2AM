// Bãi xe trước cổng và trong cổng THPT Uông Bí: che tầm nhìn dọc từ sân vào chỗ xuất phát của bên công.
// Khối chặn đạn và va chạm (addBox) bằng đúng thân xe; phần còn lại chỉ để nhìn.
import * as THREE from 'three';
import { canvasTex, textTex } from './campusKit.js';
import { carModel, carMounts } from './campusCarModel.js';

// Kích thước khối chặn đạn (mét). l: dài, w: rộng, h: cao. cabin: [rộng, đầu sau, đầu trước, cao chân] của khoang trên.
// Hình nhìn thấy nằm trong SPECS của campusCarModel.js, phải vừa khít các số này.
const TYPES = {
  bus: { l: 7.6, w: 2.2, h: 2.95 },
  van: { l: 5.6, w: 2.0, h: 2.35, cabin: [2.0, -2.8, 1.9, 1.12] },
  suv: { l: 4.7, w: 1.92, h: 1.82, cabin: [1.82, -2.22, 0.88, 1.05] },
  sedan: { l: 4.4, w: 1.8, h: 1.47, cabin: [1.6, -1.3, 0.65, 0.94] },
};

// dir: hướng mũi xe, 1 = +Z, -1 = -Z
const PARKED = [
  // Ngoài cổng, hai bên chỗ xuất phát bên công (chủ dự án bảo bỏ 2 xe van trắng ngay trước cổng)
  { type: 'suv', x: 62.65, z: 13.6, dir: 1, color: 0x7a1f24 },
  { type: 'sedan', x: 62.6, z: -20.6, dir: 1, color: 0x2b4f7a },
  // Trong cổng: các xe so le, che đường ngắm từ sân nhưng vẫn chừa lối chạy
  { type: 'bus', x: 48.7, z: -4.0, dir: -1, color: 0xf0b429, text: 'THPT UÔNG BÍ' },
  { type: 'van', x: 44.6, z: 1.7, dir: -1, color: 0xe9ebee },
  { type: 'van', x: 44.6, z: -9.7, dir: 1, color: 0x9aa3ad },
  { type: 'suv', x: 48.8, z: -14.3, dir: 1, color: 0x23272d },
  { type: 'suv', x: 48.8, z: 5.6, dir: -1, color: 0x31546b },
  { type: 'suv', x: 44.4, z: 9.0, dir: 1, color: 0xd9dde2 },
  // Dọc hàng rào hai bên cổng: xe cao, vì hàng rào song sắt nhìn xuyên được
  { type: 'van', x: 54.6, z: -16.6, dir: 1, color: 0x5d6a75 },
  { type: 'van', x: 54.6, z: -22.35, dir: -1, color: 0xa32a2c },
  { type: 'van', x: 54.6, z: -28.1, dir: 1, color: 0xe9ebee },
  { type: 'sedan', x: 48.8, z: -20.0, dir: -1, color: 0xb8262b },
  { type: 'van', x: 54.6, z: 9.4, dir: -1, color: 0xe4e6e9 },
  { type: 'van', x: 54.6, z: 15.1, dir: 1, color: 0x2f4d6b },
  { type: 'sedan', x: 54.6, z: 21.2, dir: -1, color: 0x8a8f96 },
];

// Biển số riêng từng xe, gom chung một ảnh để chỉ tốn một lệnh vẽ
const PLATE_W = 256;
const PLATE_H = 60;
const plateAtlas = () => canvasTex(PLATE_W, PLATE_H * PARKED.length, (g) => {
  PARKED.forEach((c, i) => {
    const y = i * PLATE_H;
    g.fillStyle = '#f3f4f1';
    g.fillRect(0, y, PLATE_W, PLATE_H);
    g.strokeStyle = '#1d1f22';
    g.lineWidth = 3;
    g.strokeRect(5, y + 5, PLATE_W - 10, PLATE_H - 10);
    g.fillStyle = '#17191c';
    g.font = '700 38px "Arial Narrow", "Roboto Condensed", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const n = String(10000 + ((i * 7919 + 2417) % 89999));
    g.fillText(`14A-${n.slice(0, 3)}.${n.slice(3)}`, PLATE_W / 2, y + PLATE_H / 2 + 2, PLATE_W - 28);
  });
}, { repeat: false });

// Bóng mềm dưới gầm: xe không bị "nổi" khi tắt bóng đổ
const softShadow = () => canvasTex(64, 128, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.filter = 'blur(6px)';
  g.fillStyle = '#000';
  g.fillRect(13, 13, w - 26, h - 26);
}, { repeat: false });

/** Dựng toàn bộ xe đỗ. ctx: đồ nghề của buildUongBiCampus. */
export function buildParkedCars({ B, M, addBox, signMat, minimapItems }) {
  B.chunk = 'parking';
  const both = { vertexColors: true, shadowSide: THREE.DoubleSide }; // vỏ xe hở đáy: đổ bóng cả hai mặt cho bóng kín
  const paint = M.std({ rough: 0.24, metal: 0.12, env: 0.75, ...both });
  const mats = {
    body: paint,
    gloss: paint,
    trim: M.std({ rough: 0.72, env: 0.12, ...both }),
    glass: M.std({ rough: 0.06, metal: 0.25, env: 0.95, ...both }),
    chrome: M.std({ rough: 0.24, metal: 0.75, env: 1.15, ...both }),
  };
  const plate = signMat('car-plates', plateAtlas, { glow: 0.05 });
  const shadow = new THREE.MeshBasicMaterial({ map: softShadow(), transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  shadow.userData.noShadow = true;

  PARKED.forEach((c, i) => {
    const t = TYPES[c.type];
    // Khối chắn đạn theo dáng xe: phần thân dưới dài hết xe, phần khoang trên ngắn hơn (bắn qua được trên nắp máy)
    const solid = (w, a0, a1, y0, y1) => addBox(w, y1 - y0, a1 - a0, null, c.x, (y0 + y1) / 2, c.z + ((a0 + a1) / 2) * c.dir, false, true);
    if (t.cabin) {
      const [w, a0, a1, y] = t.cabin;
      solid(t.w, -t.l / 2, t.l / 2, 0, y);
      solid(w, a0, a1, y, t.h);
    } else solid(t.w, -t.l / 2, t.l / 2, 0, t.h);
    // Khối chặn người cao hơn nóc: không trèo lên xe để nhìn qua cả bãi được
    addBox(t.w, 4.2, t.l, null, c.x, 2.1, c.z, true, false);

    const m = new THREE.Matrix4().makeRotationY(c.dir > 0 ? 0 : Math.PI).setPosition(c.x, 0, c.z);
    const model = carModel(c.type);
    for (const [k, g] of Object.entries(model)) B.geo(mats[k], g, m, { color: k === 'body' ? new THREE.Color(c.color) : null });

    const yaw = c.dir > 0 ? 0 : Math.PI;
    const { plateF, plateR } = carMounts(c.type);
    const uvRect = [0, 1 - (i + 1) / PARKED.length, 1, 1 - i / PARKED.length];
    B.plane(plate, 0.5, 0.117, c.x, plateF[0], c.z + plateF[1] * c.dir, yaw, { uvRect });
    B.plane(plate, 0.5, 0.117, c.x, plateR[0], c.z + plateR[1] * c.dir, yaw + Math.PI, { uvRect });
    const [sw, sl] = [t.w / 2 + 0.34, t.l / 2 + 0.36];
    B.poly(shadow, [[c.x - sw, 0.012, c.z - sl], [c.x - sw, 0.012, c.z + sl], [c.x + sw, 0.012, c.z + sl], [c.x + sw, 0.012, c.z - sl]], [0, 1, 0], { uvs: [[0, 0], [0, 1], [1, 1], [1, 0]] });
    if (c.text) {
      const side = signMat(`car-${c.text}`, () => textTex(c.text, { fg: '#14315f', size: 0.72, h: 96, w: 1024 }), { transparent: true, glow: 0.04 });
      for (const s of [-1, 1]) B.plane(side, 3.0, 0.3, c.x + s * (t.w / 2 + 0.012), 0.86, c.z - 0.3 * c.dir, s * Math.PI / 2);
      const front = signMat(`car-led-${c.text}`, () => textTex(c.text, { fg: '#ffb52e', size: 0.7, h: 96, w: 900 }), { transparent: true, glow: 0.7 });
      B.plane(front, 1.2, 0.14, c.x, 2.565, c.z + (t.l / 2 - 0.09) * c.dir, yaw);
    }
    minimapItems.push({ kind: 'car', x: c.x, z: c.z, w: t.w, d: t.l });
  });
}
