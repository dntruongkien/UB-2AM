import * as THREE from 'three';

// Hệ thống hoạt ảnh tướng (di chuyển, đánh thường, dùng chiêu).
//
// Cách làm việc mỗi khung hình:
//  1) Đo vận tốc thật của tướng -> nhịp bước chân đi theo QUÃNG ĐƯỜNG (chân không trượt), chân xoay
//     theo hướng chạy (tiến / lùi / sang ngang) còn thân trên vẫn hướng về phía ngắm.
//  2) Ghép tư thế đích = dáng đứng của tướng + chuyển động chạy + động tác (đòn đánh / chiêu).
//  3) Khi đổi động tác, phần chênh lệch với tư thế cũ được làm mờ dần (inertialization)
//     nên không bao giờ giật, mà đòn đánh vẫn ra đúng nhịp server.
//  4) Hai bàn chân được đặt xuống đất bằng IK 2 khúc (đùi + cẳng chân có đầu gối).
//
// Hệ trục thân: x = phía trước, y = lên, z = bên phải tướng. Góc tính bằng radian.
// Kênh tư thế (P):
//  bx by bz        dời hông tới trước / lên / sang phải
//  twist lean roll vặn thân sang trái / cúi tới trước / nghiêng sang phải
//  ax ay az        tay cầm vũ khí: xoay quanh trục trước / sang trái / nâng lên;  px py pz: vươn vai
//  ox oy oz oe     tay còn lại: dang ngang / đưa ra trái / nâng tới trước / gập khuỷu;  qx qy qz: vươn vai
//  wx wy wz        hướng vũ khí THEO THÂN: lăn / chỉ sang trái / chỉ lên;  wp: đẩy vũ khí dọc theo trục
//  lx ly rx ry     bàn chân trái / phải: tới trước, nhấc lên;  fw: dạng chân;  lf: 1 = chân theo thân (đang bay, ngồi)
const CH = [
  'bx', 'by', 'bz', 'twist', 'lean', 'roll',
  'ax', 'ay', 'az', 'px', 'py', 'pz',
  'ox', 'oy', 'oz', 'oe', 'qx', 'qy', 'qz',
  'wx', 'wy', 'wz', 'wp',
  'lx', 'ly', 'rx', 'ry', 'fw', 'lf',
];
const N = CH.length;
const I = Object.fromEntries(CH.map((k, i) => [k, i]));
// Các kênh thân người của động tác được CỘNG vào nhịp chạy; các kênh khác thay thế hẳn.
const ADDITIVE = new Set(['bx', 'by', 'bz', 'twist', 'lean', 'roll', 'px', 'py', 'pz', 'qx', 'qy', 'qz', 'wp'].map((k) => I[k]));

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth01 = (v) => { const t = clamp01(v); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const wrapPi = (a) => { let d = a % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const EASE = {
  io: (t) => t * t * (3 - 2 * t),
  out: (t) => 1 - (1 - t) * (1 - t),
  out3: (t) => 1 - (1 - t) ** 3,
  in: (t) => t * t,
  lin: (t) => t,
};

// ---------------------------------------------------------------------------
// Dựng khớp: thêm đầu gối cho 2 chân, vai + khuỷu cho tay trái (vốn là khối tĩnh gắn cứng vào thân)
// ---------------------------------------------------------------------------
export function rigHeroLimbs(bodyGroup, leftLeg, rightLeg, cueIdleArm) {
  const splitLeg = (leg) => {
    const hipY = leg.position.y;
    const kneeY = -hipY * 0.48;
    const shin = new THREE.Group();
    shin.position.set(0, kneeY, 0);
    const prm = leg.geometry.parameters || {};
    if (prm.height > 4) {
      // Ống quần liền khối: cắt thành đùi + cẳng chân, chồng lên nhau ở gối cho kín khớp
      const over = 1.6;
      const th = -kneeY + over;
      const sh = prm.height + kneeY + over;
      const thigh = new THREE.BoxGeometry(prm.width, th, prm.depth);
      thigh.translate(0, -th / 2, 0);
      leg.geometry = thigh;
      const calf = new THREE.Mesh(new THREE.BoxGeometry(prm.width * 0.94, sh, prm.depth * 0.94), leg.material);
      calf.position.y = over - sh / 2;
      calf.castShadow = true;
      shin.add(calf);
    }
    for (const c of [...leg.children]) {
      const g = c.geometry;
      const cp = (g && g.parameters) || {};
      if (g && g.type === 'CylinderGeometry' && cp.height > 12) {
        const top = c.position.y + cp.height / 2;
        const rAt = (y) => mix(cp.radiusTop, cp.radiusBottom, (top - y) / cp.height);
        const make = (y0, y1) => {
          const m = new THREE.Mesh(new THREE.CylinderGeometry(rAt(y0), rAt(y1), y0 - y1, cp.radialSegments), c.material);
          m.position.y = (y0 + y1) / 2;
          m.castShadow = c.castShadow;
          return m;
        };
        const lower = make(kneeY + 1.4, top - cp.height);
        lower.position.y -= kneeY;
        leg.add(make(top, kneeY - 1.4));
        shin.add(lower);
        leg.remove(c);
      } else if (c.position.y < kneeY - 0.8) {
        c.position.y -= kneeY;
        shin.add(c);
      }
    }
    leg.add(shin);
    return shin;
  };
  const leftShin = splitLeg(leftLeg);
  const rightShin = splitLeg(rightLeg);

  // Tay trái: gom các khối nằm hẳn bên trái, ở tầm vai - tay
  const src = cueIdleArm || bodyGroup;
  const box = new THREE.Box3();
  const c = new THREE.Vector3();
  const parts = [];
  for (const m of src.children) {
    if (!m.isMesh || m === leftLeg || m === rightLeg) continue;
    m.updateMatrix();
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    box.copy(m.geometry.boundingBox).applyMatrix4(m.matrix).getCenter(c);
    if (c.z < -10.5 && box.max.z < 0 && c.y > 8 && c.y < 38.5) parts.push({ m, y: c.y, z: c.z });
  }
  let offArm = cueIdleArm || null;
  let offFore = null;
  if (parts.length >= 2) {
    const z = parts.reduce((s, p) => s + p.z, 0) / parts.length;
    const shoulder = new THREE.Vector3(-0.5, 35.5, z);
    const elbow = new THREE.Vector3(-1, 25.5, z);
    if (!offArm) {
      offArm = new THREE.Group();
      bodyGroup.add(offArm);
    }
    offArm.position.copy(shoulder);
    offFore = new THREE.Group();
    offFore.position.copy(elbow).sub(shoulder);
    for (const p of parts) {
      if (p.y < 26) {
        p.m.position.sub(elbow);
        offFore.add(p.m);
      } else {
        p.m.position.sub(shoulder);
        offArm.add(p.m);
      }
    }
    offArm.add(offFore);
  }
  return { leftShin, rightShin, offArm, offFore };
}

// ---------------------------------------------------------------------------
// Dáng đứng + cách chạy riêng từng tướng
//  shoulder: tâm vai thật trong nhóm tay cầm vũ khí (nhóm gốc xoay quanh cẳng tay nên phải bù)
//  grip: điểm nắm (trong hệ tay) của vũ khí;  swing/off: biên độ vung tay khi chạy;  runLean: độ chúi người
// ---------------------------------------------------------------------------
const HEROES = {
  // Kiên: kiếm hạ thấp bên hông, chạy kéo kiếm ra sau
  kien: {
    held: 'heldSword', grip: [5, -1, 0], shoulder: [-4.2, 5.5, -1], swing: 0.22, off: 0.95, runLean: 0.3,
    idle: { az: -0.95, ay: -0.2, wy: -2.0, wz: -0.62, wx: 0, oz: -0.08, oe: 0.25, lx: 1.5, rx: -2, twist: -0.12 },
    run: { az: -1.35, ay: -0.35, wy: -2.75, wz: -0.2, oe: 1.0 },
    combat: { az: -0.5, ay: -0.1, wy: -1.1, wz: -0.25, lx: 3.5, rx: -4.5, by: -1.4, lean: 0.1 },
  },
  // Bách: súng ôm trước ngực, tay trái đỡ ốp
  bach: {
    held: 'heldVandal', level: 1, grip: [8.2, -0.4, 0.4], shoulder: [-4.2, 5.5, -1], swing: 0.05, off: 0.1, runLean: 0.2,
    idle: { az: -0.18, ay: 0.1, wy: 0.3, wz: -0.2, twist: -0.3, oz: 1.0, oy: -0.75, oe: 0.55, ox: -0.1, lx: 2.5, rx: -2.5 },
    run: { az: -0.05, ay: 0.3, wy: 0.75, wz: -0.12, twist: -0.18 },
    combat: { az: 0.05, ay: 0.1, wy: 0.3, wz: 0, oz: 1.15, lx: 4, rx: -4, by: -1, lean: 0.06 },
  },
  the_anh: {
    shoulder: [0, 0, 0], swing: 0, off: 0.8, runLean: 0.2, ball: true,
    idle: { az: 0.1, oz: 0.12, oe: 0.35, ox: 0.16, lean: 0.1, by: -1.4, lx: 2.5, rx: -2.5, fw: 1 },
    run: { oe: 1.1 },
    combat: { by: -2.2, lean: 0.14 },
  },
  dung: {
    held: 'heldPistol', level: 1, grip: [7.4, -0.2, 0], shoulder: [-4.2, 5.5, -1.2], swing: 0.3, off: 0.9, runLean: 0.22,
    idle: { az: -0.7, wz: -0.7, wy: 0, oz: 0.05, oe: 0.25, lx: 1.2, rx: -1.2, fw: 0.8 },
    run: { az: -0.55, wz: -0.45, oe: 1.05 },
    combat: { az: 0.28, ay: 0.32, wz: 0, wy: 0, oz: 1.2, oy: -0.6, oe: 0.35, lx: 3.5, rx: -3.5, by: -1.2, lean: 0.08 },
  },
  minh: {
    held: 'heldSyringe', grip: [9.7, -1, 0], shoulder: [-2, 5.5, 0], swing: 0.3, off: 0.85, runLean: 0.18,
    idle: { az: -0.35, wz: -0.3, wy: 0.1, oz: 0.02, oe: 0.4, lx: 0.8, rx: -0.8 },
    run: { az: -0.4, wz: -0.2, oe: 0.95 },
    combat: { az: 0, wz: 0.15, lx: 3, rx: -3 },
  },
  minh_anh: {
    held: 'heldRacket', grip: [6.5, -9.3, 0], shoulder: [-2, 7, 0], swing: 0.25, off: 0.9, runLean: 0.22,
    idle: { az: 0, ay: -0.1, wz: 0.75, wy: -0.35, wx: 0.5, oz: 0.12, oe: 0.45, lx: 1.8, rx: -1.8, by: -0.5 },
    run: { az: -0.1, wz: 0.45, wy: -0.5, oe: 1.05 },
    combat: { az: 0.45, wz: 1.05, wy: -0.4, oz: 0.75, oe: 0.7, lx: 4, rx: -4, by: -1.8, lean: 0.12 },
  },
  dat_trinh: {
    held: 'heldCue', level: 1, grip: [6.5, -9.2, 0], shoulder: [-2, 7, 0], swing: 0.12, off: 0.85, runLean: 0.2,
    idle: { az: 0.05, ay: -0.25, wz: 1.12, wy: -0.35, oz: 0, oe: 0.2, lx: 1.2, rx: -1.6, roll: 0.03 },
    run: { az: -0.35, ay: -0.2, wz: 0.35, wy: -0.25, oe: 1.0 },
    combat: { az: -0.35, ay: 0, wz: 0.12, wy: 0.05, lx: 4, rx: -4, by: -1.4, lean: 0.12 },
  },
  // Đăng: thế thủ boxing, găng che cằm
  dang: {
    shoulder: [0, 0, 0], swing: 0.12, off: 0.12, runLean: 0.16, offRigid: true,
    idle: { az: 0.42, ay: 0.32, oz: 0.42, oy: -0.32, twist: -0.12, lx: 3, rx: -3, by: -0.8, lean: 0.06 },
    run: { az: 0.3, oz: 0.3 },
    combat: { az: 0.5, oz: 0.5, by: -1.6, lean: 0.14, lx: 4, rx: -4 },
  },
  vanh: {
    shoulder: [0, 0, 0], swing: 0.55, off: 0.18, runLean: 0.22, offRigid: true, cat: true,
    idle: { az: -0.35, ay: -0.08, oz: -0.05, oy: 0.1, lx: 1, rx: -1 },
    run: { az: -0.2, oz: -0.1 },
    combat: { az: 0.3, ay: 0.15, by: -1.8, lean: 0.18, lx: 4, rx: -4 },
  },
  kai: {
    shoulder: [0, 0, 0], swing: 0.4, off: 0.4, runLean: 0.14, offRigid: true,
    idle: { az: -0.05, ay: 0.18, oz: -0.45, oy: 0.1, lx: 1, rx: -0.6, twist: 0.05 },
    run: { az: -0.2, oz: -0.2 },
    combat: { az: 0.15, ay: 0.25, lx: 2.5, rx: -2.5 },
  },
};
const FALLBACK = { shoulder: [0, 0, 0], swing: 0.3, off: 0.8, runLean: 0.2, idle: {}, run: {}, combat: {} };

// ---------------------------------------------------------------------------
// Động tác dạng khung chìa khoá. t tính bằng giây từ lúc server ra đòn: phần lấy đà rất ngắn (~0.04s) để
// cú đánh khớp với đạn, sau đó là đà theo + thu về êm. Kênh không ghi = giữ dáng hiện tại.
// wrap: số vòng vũ khí / thân đã quay khi kết thúc (để không quay ngược về).
// ---------------------------------------------------------------------------
const CLIPS = {
  // ===== Kiên: kiếm Kusanagi =====
  kien_a: { // chém ngang phải -> trái, thu kiếm vòng ra sau lưng
    dur: 0.52, wrap: { wy: 1 }, keys: [
      [0.035, { twist: -0.55, az: 0.0, ay: -0.9, wy: -2.1, wz: 0.25, lean: 0.04, by: -1, lx: 3, rx: -5, oz: 0.7, oe: 0.8 }, 'out'],
      [0.1, { twist: 0.3, az: 0.42, ay: 0.1, wy: 0.0, wz: -0.02, lean: 0.24, bx: 4, by: -2.6, lx: 8, rx: -7, oz: -0.2, oe: 0.7 }, 'lin'],
      [0.17, { twist: 0.75, az: 0.3, ay: 0.85, wy: 1.75, wz: -0.12, lean: 0.24, bx: 5, by: -2.6, lx: 9, rx: -8, oz: -0.7, oe: 0.6 }, 'out'],
      [0.27, { twist: 0.72, az: 0.12, ay: 0.95, wy: 2.2, wz: -0.2, lean: 0.18, bx: 4.5, by: -2.2, lx: 9, rx: -8, oz: -0.75, oe: 0.5 }, 'out'],
    ],
  },
  kien_b: { // vung ngược trái -> phải, hất chếch lên
    dur: 0.5, keys: [
      [0.035, { twist: 0.55, az: -0.1, ay: 0.95, wy: 2.1, wz: -0.35, lean: 0.14, by: -2.2, lx: -3, rx: 5, oz: -0.5, oe: 0.5 }, 'out'],
      [0.1, { twist: -0.1, az: 0.4, ay: 0.15, wy: 0.1, wz: 0.05, lean: 0.2, bx: 4, by: -2, lx: -6, rx: 8, oz: 0.3, oe: 0.7 }, 'lin'],
      [0.17, { twist: -0.62, az: 0.65, ay: -0.95, wy: -1.5, wz: 0.42, lean: 0.08, bx: 4.5, by: -0.6, lx: -7, rx: 9, oz: 0.9, oe: 0.7 }, 'out'],
      [0.27, { twist: -0.6, az: 0.5, ay: -1.0, wy: -1.85, wz: 0.3, lean: 0.06, bx: 4, by: -0.8, lx: -7, rx: 9, oz: 0.85, oe: 0.6 }, 'out'],
    ],
  },
  kien_q: { // Q: dựng kiếm trước mặt kết ấn phản đòn
    dur: 0.6, keys: [
      [0.09, { az: 0.35, ay: 0.55, wy: 0.4, wz: 1.45, oz: 1.45, oy: -0.65, oe: 1.0, lean: 0.12, by: -4, lx: 6, rx: -7, twist: -0.1 }, 'out3'],
      [0.32, { az: 0.38, ay: 0.55, wy: 0.4, wz: 1.52, oz: 1.45, oy: -0.65, oe: 1.05, lean: 0.12, by: -4.4, lx: 6, rx: -7, twist: -0.1 }, 'io'],
    ],
  },
  kien_q2: { // Q lần 2: hiện ra sau lưng, bổ kiếm từ trên xuống
    dur: 0.62, keys: [
      [0.04, { az: 1.5, ay: 0.2, wy: 0.2, wz: 2.1, twist: -0.35, lean: -0.12, by: 3, bx: -2, oz: 1.9, oe: 0.5, lx: 2, rx: -4, ly: 2 }, 'out'],
      [0.12, { az: -0.15, ay: 0.25, wy: 0.05, wz: -0.62, twist: 0.35, lean: 0.52, by: -5.5, bx: 6, oz: -0.7, oe: 0.4, lx: 11, rx: -10 }, 'out'],
      [0.3, { az: -0.2, ay: 0.28, wy: 0.05, wz: -0.7, twist: 0.38, lean: 0.55, by: -6, bx: 6.5, oz: -0.8, oe: 0.4, lx: 11, rx: -10 }, 'io'],
    ],
  },
  kien_dash_end: {
    dur: 0.45, keys: [
      [0.12, { az: 0.5, ay: 0.1, wy: -2.9, wz: -0.1, lean: 0.5, by: -5, bx: 5, oz: -1.1, oe: 0.2, lx: 11, rx: -11, twist: 0.35 }, 'out'],
    ],
  },
  kien_r: { // R: gọi Susanoo, gồng người rồi bung hai tay
    dur: 0.8, keys: [
      [0.09, { az: -0.2, ay: 0.7, wy: -1.6, wz: -0.5, oz: 0.8, oy: -0.9, oe: 1.3, lean: 0.4, by: -5.5, lx: 4, rx: -4, fw: 2 }, 'out'],
      [0.24, { az: 0.55, ay: -1.15, wy: -1.7, wz: 0.75, oz: 1.35, oy: 1.15, oe: 0.15, lean: -0.24, by: 1.5, lx: 3, rx: -4, fw: 4 }, 'out3'],
      [0.5, { az: 0.6, ay: -1.2, wy: -1.7, wz: 0.82, oz: 1.4, oy: 1.2, oe: 0.15, lean: -0.26, by: 1, lx: 3, rx: -4, fw: 4 }, 'io'],
    ],
  },
  kien_r2: { // R lần 2: giương cung Susanoo bắn tên
    dur: 0.85, keys: [
      [0.14, { twist: -0.85, oz: 1.6, oy: 0.75, oe: 0, az: 0.35, ay: 0.95, wy: -2.2, wz: -0.5, lean: -0.08, by: -2.5, lx: 8, rx: -8 }, 'out3'],
      [0.38, { twist: -1.0, oz: 1.68, oy: 0.9, oe: 0, az: 0.45, ay: 0.15, px: -4, wy: -2.4, wz: -0.4, lean: -0.14, by: -3, lx: 8, rx: -8 }, 'io'],
      [0.46, { twist: -0.8, oz: 1.6, oy: 0.75, oe: 0, az: 0.3, ay: -0.9, wy: -2.6, wz: -0.3, lean: 0.04, by: -2, lx: 8, rx: -8 }, 'out'],
      [0.58, { twist: -0.8, oz: 1.5, oy: 0.75, oe: 0.1, az: 0.2, ay: -0.95, wy: -2.6, wz: -0.3, lean: 0.04, by: -2, lx: 8, rx: -8 }, 'io'],
    ],
  },
  // ===== Bách: súng trường =====
  bach_a: { // giật súng dứt khoát rồi ghìm lại
    dur: 0.34, blend: 0.03, keys: [
      [0.03, { az: 0.16, ay: 0.1, wz: 0.13, wy: 0.3, px: -3.4, wp: -1, lean: -0.07, bx: -1.2, twist: -0.06, oz: 1.15, oe: 0.6 }, 'out'],
      [0.1, { az: 0.08, ay: 0.1, wz: 0.04, wy: 0.3, px: -1.2, lean: 0.0, bx: -0.6, oz: 1.15, oe: 0.55 }, 'io'],
      [0.18, { az: 0.05, ay: 0.1, wz: -0.02, wy: 0.3, px: 0.3, lean: 0.03, oz: 1.15, oe: 0.55 }, 'io'],
    ],
  },
  bach_q: { // Q: tay trái ném con mắt hư không
    dur: 0.56, keys: [
      [0.05, { oz: -0.9, oy: 0.2, oe: 1.2, ox: 0.5, twist: 0.45, az: -0.1, wz: -0.4, wy: 0.1, lean: -0.06, lx: -2, rx: 3 }, 'out'],
      [0.13, { oz: 1.75, oy: -0.1, oe: 0.05, ox: 0, twist: -0.6, az: -0.25, ay: -0.2, wz: -0.35, wy: 0.35, lean: 0.24, bx: 4, by: -1.5, lx: 8, rx: -7 }, 'out'],
      [0.26, { oz: 1.5, oy: -0.25, oe: 0.05, ox: 0, twist: -0.62, az: -0.25, ay: -0.2, wz: -0.38, wy: 0.35, lean: 0.24, bx: 4, by: -1.8, lx: 8, rx: -7 }, 'io'],
    ],
  },
  bach_k: { // ném kunai bằng tay trái, vẩy nhanh
    dur: 0.44, keys: [
      [0.03, { oz: 2.6, oy: 0, oe: 1.4, twist: 0.4, lean: -0.05, wz: -0.35, az: -0.2 }, 'out'],
      [0.09, { oz: 1.5, oy: -0.1, oe: 0, twist: -0.55, lean: 0.24, bx: 3.5, by: -1.5, wz: -0.4, wy: 0.4, az: -0.25, lx: 7, rx: -6 }, 'out'],
      [0.18, { oz: 1.0, oy: -0.35, oe: 0.1, twist: -0.6, lean: 0.26, bx: 3.5, by: -1.8, wz: -0.42, wy: 0.4, az: -0.25, lx: 7, rx: -6 }, 'out'],
    ],
  },
  bach_dash: {
    dur: 0.42, keys: [
      [0.05, { lean: 0.72, by: -4.5, bx: 4, oz: -1.3, oy: 0.2, oe: 0.2, az: -0.5, ay: -0.4, wy: -0.5, wz: -0.45, lx: 13, rx: -13, ry: 5, twist: -0.1 }, 'out'],
      [0.24, { lean: 0.66, by: -4.5, bx: 4, oz: -1.35, oy: 0.2, oe: 0.2, az: -0.5, ay: -0.4, wy: -0.5, wz: -0.4, lx: 12, rx: -13, ry: 4, twist: -0.1 }, 'io'],
    ],
  },
  bach_r: { // R: vung tay trái lên trời gọi vòng kunai
    dur: 0.72, keys: [
      [0.07, { oz: 0.3, oy: -0.5, oe: 1.5, lean: 0.26, by: -4, twist: 0.2, wz: -0.5, az: -0.3, lx: 4, rx: -4 }, 'out'],
      [0.2, { oz: 2.75, oy: 0, oe: 0.05, ox: 0.35, lean: -0.2, by: 1.6, twist: -0.25, wz: -0.55, az: -0.45, ay: -0.3, lx: 4, rx: -5, fw: 1.5 }, 'out3'],
      [0.42, { oz: 2.8, oy: 0, oe: 0.05, ox: 0.4, lean: -0.22, by: 1.2, twist: -0.28, wz: -0.55, az: -0.45, ay: -0.3, lx: 4, rx: -5, fw: 1.5 }, 'io'],
    ],
  },
  // ===== The Anh: bóng rổ =====
  the_anh_a: { // bật nhảy ném bóng, cổ tay gập theo bóng
    dur: 0.6, keys: [
      [0.035, { az: 2.0, ay: 0.1, oz: 2.0, oy: -0.3, oe: 0.7, by: -1.5, lean: -0.08, lx: 3, rx: -3 }, 'out'],
      [0.1, { az: 1.35, ay: 0.12, px: 2, py: 2, oz: 1.5, oy: -0.1, oe: 0.4, by: 6.5, bx: 2, lean: 0.12, twist: 0.35, lx: 2, ly: 4.5, rx: -5, ry: 4 }, 'out'],
      [0.22, { az: 0.95, ay: 0.16, px: 2, py: 1, oz: 0.8, oy: 0.1, oe: 0.4, by: 3.5, bx: 3, lean: 0.18, twist: 0.4, lx: 3, ly: 1.5, rx: -5, ry: 1.5 }, 'io'],
      [0.34, { az: 0.5, ay: 0.1, oz: 0.3, oe: 0.4, by: -2.6, bx: 2, lean: 0.2, twist: 0.2, lx: 4, rx: -5 }, 'io'],
    ],
  },
  the_anh_throw: { // R: nhấc bổng rồi quật ném cả nhóm địch
    dur: 0.75, keys: [
      [0.06, { az: 0.9, ay: 0.6, oz: 1.6, oy: -0.75, oe: 0.3, lean: 0.55, by: -6, bx: 3, lx: 6, rx: -6, fw: 3 }, 'out'],
      [0.18, { az: 2.35, ay: 0.1, oz: 2.75, oy: 0, oe: 0.1, lean: -0.42, by: 2, bx: -2, lx: 5, rx: -7, fw: 3 }, 'out3'],
      [0.36, { az: 1.5, ay: 0, oz: 1.9, oy: 0, oe: 0.1, lean: 0.3, by: -2, bx: 3, lx: 7, rx: -8, fw: 3 }, 'io'],
    ],
  },
  the_anh_flex: { // xong bài đẩy ngực: gồng khoe cơ
    dur: 0.95, keys: [
      [0.16, { az: 1.0, ay: -1.3, ax: -0.4, oz: 1.55, oy: 1.45, oe: 1.7, lean: -0.14, by: 1, lx: 2, rx: -2, fw: 3 }, 'out3'],
      [0.4, { az: 1.05, ay: -1.35, ax: -0.4, oz: 1.6, oy: 1.5, oe: 1.95, lean: -0.18, by: 1.4, lx: 2, rx: -2, fw: 3 }, 'io'],
      [0.6, { az: 1.0, ay: -1.25, ax: -0.4, oz: 1.55, oy: 1.4, oe: 1.8, lean: -0.1, by: 0, lx: 2, rx: -2, fw: 3 }, 'io'],
    ],
  },
  the_anh_spin: {
    dur: 0.62, wrap: { twist: 1 }, keys: [
      [0.1, { twist: 0.9, by: 13, lean: -0.12, az: 0.9, ay: -0.9, oz: 1.5, oy: 1.0, oe: 0.2, lx: 4, ly: 8, rx: -4, ry: 11, lf: 0.5 }, 'out'],
      [0.32, { twist: 5.2, by: 10, lean: -0.1, az: 0.9, ay: -1.0, oz: 1.5, oy: 1.1, oe: 0.2, lx: 5, ly: 7, rx: -5, ry: 9, lf: 0.5 }, 'lin'],
      [0.45, { twist: 6.45, by: -5.5, lean: 0.3, az: 0.2, ay: -0.8, oz: 0.9, oy: 1.0, oe: 0.2, lx: 7, rx: -7, fw: 3 }, 'in'],
    ],
  },
  // ===== Dũng: súng lục, gậy công an, xích, còng =====
  dung_a: {
    dur: 0.36, blend: 0.035, keys: [
      [0.03, { az: 0.62, ay: 0.3, wz: 0.5, wy: 0, px: -2.8, lean: -0.06, bx: -1, oz: 1.45, oy: -0.6, oe: 0.45 }, 'out'],
      [0.11, { az: 0.42, ay: 0.32, wz: 0.12, wy: 0, px: -1, lean: 0.02, oz: 1.3, oy: -0.6, oe: 0.4 }, 'io'],
      [0.2, { az: 0.28, ay: 0.32, wz: -0.02, wy: 0, lean: 0.05, oz: 1.2, oy: -0.6, oe: 0.35 }, 'io'],
    ],
  },
  dung_ba: { // gậy: quật chéo phải -> trái
    dur: 0.46, keys: [
      [0.035, { twist: -0.6, az: 1.25, ay: -0.9, wy: -1.3, wz: 1.5, lean: -0.06, by: 0.5, oz: 0.8, oe: 0.7, lx: 3, rx: -4 }, 'out'],
      [0.1, { twist: 0.25, az: 0.55, ay: 0, wy: -0.1, wz: 0.2, lean: 0.26, bx: 4, by: -2.5, oz: -0.2, oe: 0.6, lx: 8, rx: -7 }, 'lin'],
      [0.17, { twist: 0.75, az: -0.1, ay: 0.8, wy: 1.4, wz: -0.45, lean: 0.32, bx: 5, by: -3.4, oz: -0.8, oe: 0.4, lx: 9, rx: -8 }, 'out'],
      [0.25, { twist: 0.72, az: -0.15, ay: 0.85, wy: 1.6, wz: -0.5, lean: 0.28, bx: 4.5, by: -3, oz: -0.8, oe: 0.4, lx: 9, rx: -8 }, 'out'],
    ],
  },
  dung_bb: { // gậy: quật ngược trái -> phải
    dur: 0.46, keys: [
      [0.035, { twist: 0.6, az: 0.35, ay: 1.05, wy: 1.9, wz: 0.35, lean: 0.12, by: -1.5, oz: -0.5, oe: 0.5, lx: -4, rx: 5 }, 'out'],
      [0.1, { twist: -0.1, az: 0.45, ay: 0.2, wy: 0.1, wz: 0.1, lean: 0.24, bx: 4, by: -2, oz: 0.3, oe: 0.7, lx: -6, rx: 8 }, 'lin'],
      [0.17, { twist: -0.65, az: 0.35, ay: -0.95, wy: -1.5, wz: 0.1, lean: 0.14, bx: 4.5, by: -1.6, oz: 0.9, oe: 0.7, lx: -7, rx: 9 }, 'out'],
      [0.25, { twist: -0.62, az: 0.25, ay: -1.0, wy: -1.7, wz: 0.05, lean: 0.12, bx: 4, by: -1.6, oz: 0.85, oe: 0.6, lx: -7, rx: 9 }, 'out'],
    ],
  },
  dung_q: { // Q: rút gậy, vẩy ra chỉ thẳng
    dur: 0.6, keys: [
      [0.09, { az: -0.75, ay: 1.0, wy: 2.2, wz: -0.5, twist: 0.5, lean: 0.16, by: -2.5, oz: 0.5, oe: 1.3, lx: 3, rx: -3 }, 'out'],
      [0.2, { az: 0.85, ay: -0.2, wy: 0, wz: 0.9, twist: -0.2, lean: -0.04, by: 0.5, oz: -0.3, oe: 0.4, lx: 5, rx: -5 }, 'out3'],
      [0.36, { az: 0.6, ay: 0, wy: 0, wz: 0.35, twist: 0.05, lean: 0.08, by: -1, oz: -0.35, oe: 0.4, lx: 5, rx: -5 }, 'io'],
    ],
  },
  dung_chain: { // E: phóng xích móc rồi giật về
    dur: 0.72, keys: [
      [0.07, { twist: 0.6, az: 0.75, ay: 0.15, wz: 0.1, wy: 0.2, lean: 0.38, bx: 6, by: -3, oz: -0.9, oe: 0.4, lx: 11, rx: -9 }, 'out'],
      [0.28, { twist: 0.55, az: 0.8, ay: 0.1, wz: 0.1, wy: 0.2, lean: 0.36, bx: 6, by: -3.4, oz: -0.9, oe: 0.4, lx: 11, rx: -9 }, 'io'],
      [0.4, { twist: -0.65, az: 0.1, ay: -0.5, wz: 0.3, wy: 0, px: -4, lean: -0.26, bx: -3, by: -3.4, oz: 0.9, oe: 1.2, lx: 9, rx: -7 }, 'out3'],
    ],
  },
  dung_r: { // R: vung tay ném còng số 8
    dur: 0.58, keys: [
      [0.04, { twist: -0.6, az: 1.2, ay: -0.9, wz: 1.3, wy: -0.4, lean: -0.1, by: 0.5, oz: 1.3, oe: 0.3, lx: 3, rx: -5 }, 'out'],
      [0.12, { twist: 0.6, az: 0.75, ay: 0.2, wz: -0.1, wy: 0.1, lean: 0.34, bx: 5, by: -2.6, oz: -0.6, oe: 0.6, lx: 10, rx: -8 }, 'out'],
      [0.28, { twist: 0.62, az: 0.5, ay: 0.35, wz: -0.3, wy: 0.2, lean: 0.34, bx: 5, by: -3, oz: -0.7, oe: 0.6, lx: 10, rx: -8 }, 'io'],
    ],
  },
  // ===== Minh: ống tiêm =====
  minh_a: { // phóng tiêm như ném phi tiêu
    dur: 0.48, keys: [
      [0.035, { twist: -0.4, az: 1.35, ay: -0.3, wz: 0.6, wy: 0, lean: -0.06, by: 0.5, oz: 1.0, oe: 0.3, lx: 3, rx: -4 }, 'out'],
      [0.1, { twist: 0.42, az: 0.62, ay: 0.2, wz: -0.1, wy: 0, lean: 0.2, bx: 3.5, by: -1.4, oz: -0.2, oe: 0.6, lx: 7, rx: -6 }, 'out'],
      [0.2, { twist: 0.48, az: 0.2, ay: 0.38, wz: -0.5, wy: 0.2, lean: 0.22, bx: 3.5, by: -1.8, oz: -0.45, oe: 0.6, lx: 7, rx: -6 }, 'out'],
    ],
  },
  minh_q: { // Q: ôm ống tiêm lớn đẩy tới trước cho đồng đội
    dur: 0.62, keys: [
      [0.06, { twist: -0.5, az: -0.85, ay: -0.3, px: -3, wz: 0, wy: 0, lean: 0.1, by: -3, oz: 0.7, oy: -0.7, oe: 1.0, lx: 4, rx: -5 }, 'out'],
      [0.14, { twist: 0.4, az: 0.6, ay: 0.15, px: 3, wz: 0.2, wy: 0, lean: 0.26, bx: 5, by: -1.5, oz: 1.6, oy: -0.3, oe: 0.1, lx: 9, rx: -8 }, 'out'],
      [0.32, { twist: 0.38, az: 0.68, ay: 0.12, px: 3, wz: 0.25, wy: 0, lean: 0.22, bx: 5, by: -1.8, oz: 1.65, oy: -0.25, oe: 0.1, lx: 9, rx: -8 }, 'io'],
    ],
  },
  minh_r: { // R: giơ hai tay toả vùng hồi máu
    dur: 0.9, keys: [
      [0.1, { az: -0.5, ay: 0.7, wz: 1.1, wy: 0, oz: 0.7, oy: -0.9, oe: 1.4, lean: 0.3, by: -4, lx: 2, rx: -2 }, 'out'],
      [0.26, { az: 1.9, ay: -0.45, wz: 1.5, wy: 0, oz: 2.35, oy: 0.4, oe: 0.1, lean: -0.18, by: 2, lx: 2, rx: -2, fw: 2 }, 'out3'],
      [0.56, { az: 1.95, ay: -0.55, wz: 1.55, wy: 0, oz: 2.4, oy: 0.5, oe: 0.1, lean: -0.2, by: 1.4, lx: 2, rx: -2, fw: 2 }, 'io'],
    ],
  },
  // ===== Minh Anh: vợt cầu lông =====
  minh_anh_a: { // bật nhảy đập cầu
    dur: 0.52, keys: [
      [0.035, { twist: -0.5, az: 1.75, ay: -0.35, wx: HALF, wy: -0.2, wz: 2.3, lean: -0.14, by: 3, oz: 1.9, oe: 0.2, lx: 2, ly: 2, rx: -4, ry: 2 }, 'out'],
      [0.1, { twist: 0.3, az: 1.5, ay: 0.05, wx: HALF, wy: 0, wz: 0.5, lean: 0.16, bx: 3, by: 5.5, oz: 0.4, oe: 0.7, lx: 4, ly: 4, rx: -6, ry: 5 }, 'lin'],
      [0.17, { twist: 0.55, az: 0.6, ay: 0.35, wx: HALF, wy: 0.2, wz: -0.75, lean: 0.32, bx: 4, by: 1.5, oz: -0.5, oe: 0.6, lx: 6, rx: -7, ry: 2 }, 'out'],
      [0.27, { twist: 0.55, az: 0.2, ay: 0.5, wx: HALF, wy: 0.4, wz: -0.95, lean: 0.3, bx: 4, by: -2.4, oz: -0.5, oe: 0.6, lx: 7, rx: -7 }, 'io'],
    ],
  },
  minh_anh_b: { // vụt ngang thuận tay
    dur: 0.5, keys: [
      [0.035, { twist: -0.6, az: 0.6, ay: -1.0, wx: 0.2, wy: -2.0, wz: 0.45, lean: 0.02, by: -1, oz: 1.2, oe: 0.3, lx: 3, rx: -4 }, 'out'],
      [0.1, { twist: 0.25, az: 0.85, ay: 0, wx: 0.1, wy: -0.1, wz: 0.15, lean: 0.18, bx: 3.5, by: -1.6, oz: 0, oe: 0.7, lx: 7, rx: -6 }, 'lin'],
      [0.17, { twist: 0.7, az: 1.0, ay: 0.8, wx: 0, wy: 1.5, wz: 0.55, lean: 0.12, bx: 4, by: -1.2, oz: -0.6, oe: 0.7, lx: 7, rx: -7 }, 'out'],
      [0.26, { twist: 0.68, az: 1.05, ay: 0.9, wx: 0, wy: 1.8, wz: 0.7, lean: 0.1, bx: 4, by: -1.2, oz: -0.6, oe: 0.7, lx: 7, rx: -7 }, 'out'],
    ],
  },
  minh_anh_q: { // Q: hất chai dung dịch bằng tay trái
    dur: 0.6, keys: [
      [0.05, { oz: -1.0, oe: 0.9, ox: 0.3, twist: 0.5, lean: 0.08, by: -2, az: 0.2, wz: 0.9, lx: -2, rx: 4 }, 'out'],
      [0.15, { oz: 2.15, oy: -0.1, oe: 0.1, ox: 0, twist: -0.6, lean: 0.1, bx: 4, by: 1.2, az: -0.3, ay: -0.4, wz: 0.2, wy: -0.8, lx: 8, rx: -7 }, 'out'],
      [0.3, { oz: 1.9, oy: -0.1, oe: 0.1, ox: 0, twist: -0.6, lean: 0.16, bx: 4, by: -1, az: -0.3, ay: -0.45, wz: 0.15, wy: -0.8, lx: 8, rx: -7 }, 'io'],
    ],
  },
  minh_anh_e: { // E: vợt khổng lồ vụt ngang trái -> phải (khớp vệt gió 0.3s)
    dur: 0.66, keys: [
      [0.0, { twist: 1.2, az: 0.32, ay: 0.15, wx: 0, wy: 0.15, wz: 0.32, lean: 0.1, by: -2, lx: 2, rx: -3 }, 'lin'],
      [0.1, { twist: -0.49, az: 0.32, ay: 0.15, wx: 0, wy: 0.15, wz: 0.32, lean: 0.24, bx: 4, by: -3.4, oz: -0.4, oe: 0.4, lx: -5, rx: 8 }, 'out'],
      [0.3, { twist: -1.2, az: 0.32, ay: 0.1, wx: 0, wy: 0.1, wz: 0.3, lean: 0.18, bx: 4, by: -3, oz: 0.7, oe: 0.4, lx: -7, rx: 10 }, 'out'],
      [0.4, { twist: -1.15, az: 0.2, ay: -0.1, wx: 0, wy: -0.1, wz: 0.3, lean: 0.14, bx: 3, by: -2.4, oz: 0.7, oe: 0.4, lx: -7, rx: 9 }, 'io'],
    ],
  },
  // ===== Đạt Trịnh: gậy bi-a =====
  dat_trinh_a: { // cúi người thọc cơ, tay trái làm cầu
    dur: 0.52, keys: [
      [0.04, { twist: -0.55, az: -0.45, ay: 0.3, px: -5, pz: -2, wz: 0.03, wy: 0.55, wp: -6, lean: 0.36, by: -3.6, bx: -1, lx: 9, rx: -8 }, 'out'],
      [0.1, { twist: -0.3, az: 0.0, ay: 0.3, px: 3, pz: -3, wz: 0.03, wy: 0.3, wp: 5, lean: 0.42, by: -4, bx: 4, lx: 10, rx: -9 }, 'out'],
      [0.24, { twist: -0.3, az: 0.0, ay: 0.3, px: 2.5, pz: -3, wz: 0.04, wy: 0.3, wp: 4, lean: 0.4, by: -3.8, bx: 4, lx: 10, rx: -9 }, 'io'],
    ],
  },
  dat_trinh_thrust: { // R thức 2/3: chọc mạnh, nhoài hẳn người
    dur: 0.62, keys: [
      [0.04, { twist: -0.45, az: -0.3, ay: 0.1, px: -6, wz: 0, wy: 0.4, wp: -6, lean: 0.3, by: -4, bx: -2, lx: 8, rx: -8 }, 'out'],
      [0.13, { twist: 0.4, az: 0.15, ay: 0.1, px: 8, wz: 0.04, wy: -0.38, wp: 9, lean: 0.55, by: -5.5, bx: 7, lx: 14, rx: -13, oz: -1.1, oe: 0.2 }, 'out3'],
      [0.32, { twist: 0.4, az: 0.12, ay: 0.1, px: 7, wz: 0.04, wy: -0.38, wp: 8, lean: 0.55, by: -5.5, bx: 7, lx: 14, rx: -13, oz: -1.1, oe: 0.2 }, 'io'],
    ],
  },
  dat_trinh_spin: { // Q: xoay trọn 1 vòng, gậy quét ngang hông (ease-out bậc 2 trong 0.36s, khớp vệt tối)
    dur: 0.62, blend: 0.04, wrap: { twist: 1 }, fn: (t, out) => {
      const e = EASE.out(clamp01(t / 0.36));
      out.twist = e * TAU;
      out.lean = 0.16; out.by = -3.4;
      out.az = 0.3; out.ay = 0.2; out.wz = 0.02; out.wy = 0.2; out.wx = 0;
      out.oz = 0.5; out.oy = 0.9; out.oe = 0.3;
      out.lx = 4; out.rx = -4; out.fw = 2.5;
    }, hold: 0.4,
  },
  dat_trinh_giant: { // R thức 1: vụt gậy khổng lồ trái -> phải (ease-out bậc 3 trong 0.3s)
    dur: 0.66, blend: 0.04, fn: (t, out) => {
      const e = EASE.out3(clamp01(t / 0.3));
      out.twist = 1.15 - e * 2.3;
      out.lean = 0.16 + 0.1 * Math.sin(e * Math.PI); out.by = -3.6; out.bx = 3 * e;
      out.az = 0.3; out.ay = 0.15; out.wz = 0.02; out.wy = 0.15; out.wx = 0;
      out.oz = mix(-0.5, 0.8, e); out.oy = 0.3; out.oe = 0.4;
      out.lx = mix(4, -7, e); out.rx = mix(-4, 9, e); out.fw = 1.5;
    }, hold: 0.4,
  },
  dat_trinh_e: { // E: tay trái lăn bi số 8
    dur: 0.56, keys: [
      [0.05, { oz: -1.1, oe: 0.5, twist: 0.4, lean: 0.2, by: -3, lx: -3, rx: 5 }, 'out'],
      [0.14, { oz: 1.35, oe: 0, twist: -0.55, lean: 0.46, bx: 5, by: -5, az: -0.5, ay: -0.5, wz: 0.3, wy: -0.7, lx: 11, rx: -10 }, 'out'],
      [0.28, { oz: 1.6, oe: 0, twist: -0.55, lean: 0.4, bx: 5, by: -5, az: -0.5, ay: -0.5, wz: 0.3, wy: -0.7, lx: 11, rx: -10 }, 'io'],
    ],
  },
  dat_trinh_e2: { // E lần 2: hiện ra tại viên bi, dậm chân bung người
    dur: 0.56, keys: [
      [0.05, { lean: 0.5, by: -7, az: -0.4, wz: 0.4, oz: 0.8, oy: -0.8, oe: 1.2, lx: 5, rx: -5, fw: 2 }, 'out'],
      [0.16, { lean: -0.1, by: 1, az: 0.5, ay: -1.0, wz: 0.7, wy: -1.4, oz: 1.3, oy: 1.1, oe: 0.1, lx: 4, rx: -4, fw: 4 }, 'out3'],
      [0.3, { lean: -0.06, by: -0.6, az: 0.45, ay: -1.0, wz: 0.65, wy: -1.4, oz: 1.25, oy: 1.1, oe: 0.1, lx: 4, rx: -4, fw: 4 }, 'io'],
    ],
  },
  // ===== Đăng: đấm bốc =====
  dang_a: { // đấm thẳng tay phải, xoay hông
    dur: 0.42, keys: [
      [0.03, { twist: -0.35, px: -4, az: 0.3, ay: 0.2, lean: 0.04, by: -1.5, lx: 4, rx: -5 }, 'out'],
      [0.085, { twist: 0.75, px: 8, py: 1.5, pz: -4, az: 0.34, ay: -0.5, oz: 0.62, oy: -0.55, lean: 0.26, bx: 6, by: -2.4, lx: 9, rx: -8, ry: 1 }, 'out'],
      [0.16, { twist: 0.72, px: 7.5, py: 1.5, pz: -4, az: 0.34, ay: -0.5, oz: 0.62, oy: -0.55, lean: 0.25, bx: 5.5, by: -2.4, lx: 9, rx: -8, ry: 1 }, 'io'],
    ],
  },
  dang_b: { // móc tay trái
    dur: 0.42, keys: [
      [0.03, { twist: 0.4, qx: -4, oz: 0.3, oy: 0.4, lean: 0.06, by: -1.8, lx: 4, rx: -5 }, 'out'],
      [0.085, { twist: -0.75, qx: 8, qy: 2, qz: 3, oz: 0.38, oy: 0.35, az: 0.62, ay: 0.5, lean: 0.2, bx: 5, by: -1.6, lx: 9, rx: -7 }, 'out'],
      [0.16, { twist: -0.8, qx: 7, qy: 2, qz: 4, oz: 0.4, oy: 0.2, az: 0.62, ay: 0.5, lean: 0.18, bx: 5, by: -1.6, lx: 9, rx: -7 }, 'io'],
    ],
  },
  dang_q: { // Lên Sàn: đập ngực hai cái rồi chỉ thẳng mặt đối thủ
    dur: 0.95, keys: [
      [0.08, { az: 0.05, ay: 1.45, px: -2, oz: 0.1, oy: 0.5, lean: -0.1, twist: 0.25, by: 0.6, lx: 4, rx: -4, fw: 2 }, 'out'],
      [0.15, { az: 0.25, ay: 0.7, px: 1, oz: 0.1, oy: 0.6, lean: -0.04, twist: 0.1, by: 0, lx: 4, rx: -4, fw: 2 }, 'io'],
      [0.23, { az: 0.05, ay: 1.45, px: -2, oz: 0.1, oy: 0.6, lean: -0.14, twist: 0.3, by: 1, lx: 4, rx: -4, fw: 2 }, 'out'],
      [0.38, { az: 0.2, ay: -0.1, px: 8, py: 2, oz: -0.5, oy: 0.9, lean: 0.24, twist: 0.4, bx: 4, by: -1.5, lx: 8, rx: -6, fw: 2 }, 'out3'],
      [0.72, { az: 0.26, ay: -0.1, px: 8, py: 2, oz: -0.5, oy: 0.9, lean: 0.26, twist: 0.4, bx: 4, by: -1.5, lx: 8, rx: -6, fw: 2 }, 'io'],
    ],
  },
  dang_e: { // Cú Đấm Dằn Mặt: dồn cả người vào tay phải
    dur: 0.46, blend: 0.04, keys: [
      [0.05, { twist: 0.95, px: 12, py: 1, pz: -5, az: 0.22, ay: -0.6, oz: 0.5, oy: 0.5, lean: 0.42, bx: 9, by: -4, lx: 13, rx: -12, ry: 2 }, 'out'],
      [0.2, { twist: 1.0, px: 11, py: 1, pz: -5, az: 0.2, ay: -0.62, oz: 0.5, oy: 0.55, lean: 0.4, bx: 9, by: -4, lx: 13, rx: -12, ry: 2 }, 'io'],
    ],
  },
  dang_miss: { // đấm vào không khí: chúi người, loạng choạng
    dur: 0.5, blend: 0.05, keys: [
      [0.08, { twist: 1.1, px: 9, az: -0.2, ay: -0.3, oz: -0.4, oy: 0.8, lean: 0.62, bx: 8, by: -5, lx: 13, rx: -10, ry: 4, roll: 0.12 }, 'out'],
      [0.3, { twist: 0.7, px: 3, az: -0.5, ay: 0, oz: -0.5, oy: 0.7, lean: 0.5, bx: 5, by: -5, lx: 9, rx: -7, roll: -0.12 }, 'io'],
    ],
  },
  dang_upper: { // cú móc cuối của R: hạ gối lấy đà rồi bật móc từ dưới lên
    dur: 0.62, blend: 0.05, keys: [
      [0.07, { twist: 0.7, px: 7, py: 7, pz: -4, az: 1.15, ay: -0.35, oz: 0.2, oy: 0.5, lean: -0.05, bx: 6, by: 5, lx: 6, ly: 3, rx: -8, ry: 6 }, 'out3'],
      [0.24, { twist: 0.95, px: 5, py: 9, pz: -4, az: 1.5, ay: -0.3, oz: 0, oy: 0.7, lean: -0.2, bx: 5, by: 8, lx: 5, ly: 6, rx: -7, ry: 9 }, 'out'],
      [0.42, { twist: 0.4, px: 2, py: 2, az: 0.9, ay: 0, oz: 0.3, oy: 0.2, lean: 0.15, bx: 3, by: -3, lx: 6, rx: -6 }, 'in'],
    ],
  },
  // ===== Vanh: cào =====
  vanh_a: {
    dur: 0.42, keys: [
      [0.03, { twist: -0.6, az: 1.35, ay: -0.8, lean: -0.05, by: 0.5, oz: 0.3, lx: 3, rx: -4 }, 'out'],
      [0.09, { twist: 0.35, az: 0.55, ay: 0.1, px: 6, lean: 0.32, bx: 6, by: -3.4, oz: -0.4, lx: 9, rx: -8 }, 'lin'],
      [0.15, { twist: 0.78, az: -0.3, ay: 0.7, px: 5, lean: 0.4, bx: 7, by: -4.4, oz: -0.5, lx: 10, rx: -9 }, 'out'],
      [0.22, { twist: 0.75, az: -0.35, ay: 0.75, px: 4, lean: 0.36, bx: 6, by: -4, oz: -0.5, lx: 10, rx: -9 }, 'io'],
    ],
  },
  vanh_b: {
    dur: 0.42, keys: [
      [0.03, { twist: 0.6, az: -0.1, ay: 1.1, lean: 0.2, by: -2.5, oz: -0.3, lx: -3, rx: 5 }, 'out'],
      [0.09, { twist: -0.15, az: 0.35, ay: 0.2, px: 6, lean: 0.26, bx: 6, by: -2.4, oz: 0.2, lx: -6, rx: 9 }, 'lin'],
      [0.15, { twist: -0.6, az: 0.95, ay: -0.8, px: 5, lean: 0.12, bx: 7, by: 0, oz: 0.4, lx: -7, rx: 10 }, 'out'],
      [0.22, { twist: -0.58, az: 0.9, ay: -0.85, px: 4, lean: 0.1, bx: 6, by: -0.5, oz: 0.4, lx: -7, rx: 10 }, 'io'],
    ],
  },
  // Q: ba nhát, chạm ở 0,08 / 0,23 / 0,38 giây (windup + interval trong game_config.json)
  vanh_q: {
    dur: 0.66, keys: [
      [0.05, { twist: -0.6, az: 1.3, ay: -0.8, lean: 0.05, by: -1, oz: 0.3, lx: 3, rx: -4 }, 'out'],
      [0.13, { twist: 0.75, az: -0.2, ay: 0.7, px: 5, lean: 0.36, bx: 6, by: -4, oz: -0.5, lx: 10, rx: -9 }, 'out'],
      [0.19, { twist: 0.75, az: -0.2, ay: 0.7, px: 5, lean: 0.36, bx: 6, by: -4, oz: -0.5, lx: 10, rx: -9 }, 'io'],
      [0.28, { twist: -0.6, az: 0.95, ay: -0.8, px: 5, lean: 0.16, bx: 7, by: -1, oz: 0.4, lx: 9, rx: -8 }, 'out'],
      [0.34, { twist: -0.6, az: 0.95, ay: -0.8, px: 5, lean: 0.16, bx: 7, by: -1, oz: 0.4, lx: 9, rx: -8 }, 'io'],
      [0.43, { twist: 0.85, az: -0.35, ay: 0.8, px: 7, lean: 0.46, bx: 9, by: -5, oz: -0.6, lx: 12, rx: -11 }, 'out'],
      [0.52, { twist: 0.85, az: -0.35, ay: 0.8, px: 7, lean: 0.46, bx: 9, by: -5, oz: -0.6, lx: 12, rx: -11 }, 'io'],
    ],
  },
  vanh_e: {
    dur: 0.42, keys: [
      [0.05, { lean: 0.75, by: -5, bx: 5, az: 0.6, ay: -0.5, px: 5, oz: -1.0, lx: 13, rx: -13, ry: 5, twist: -0.3 }, 'out'],
      [0.17, { lean: 0.62, by: -5, bx: 7, az: -0.2, ay: 0.7, px: 5, oz: -0.9, lx: 13, rx: -12, twist: 0.6 }, 'out'],
      [0.26, { lean: 0.45, by: -4, bx: 5, az: -0.3, ay: 0.75, oz: -0.6, lx: 10, rx: -9, twist: 0.6 }, 'io'],
    ],
  },
  vanh_r: {
    dur: 0.7, keys: [
      [0.08, { az: 0.1, ay: 0.9, oz: 0.2, oy: -0.6, lean: 0.42, by: -5.5, lx: 4, rx: -4, fw: 2 }, 'out'],
      [0.22, { az: 0.9, ay: -1.0, oz: 0.9, oy: 1.0, lean: -0.26, by: 1.6, lx: 4, rx: -5, fw: 4 }, 'out3'],
      [0.44, { az: 0.95, ay: -1.05, oz: 0.95, oy: 1.05, lean: -0.24, by: 1, lx: 4, rx: -5, fw: 4 }, 'io'],
    ],
  },
  // ===== Kai: búng xu casino =====
  kai_a: { // vẩy xu từ trong ra
    dur: 0.42, keys: [
      [0.035, { twist: 0.38, az: 0.35, ay: 1.05, px: -1, lean: 0.02, by: -0.5, oz: -0.5, lx: 2, rx: -2 }, 'out'],
      [0.09, { twist: -0.28, az: 0.42, ay: -0.15, px: 6, lean: 0.12, bx: 3, oz: -0.7, lx: -4, rx: 6 }, 'out'],
      [0.18, { twist: -0.4, az: 0.5, ay: -0.55, px: 5, lean: 0.08, bx: 3, oz: -0.7, lx: -4, rx: 6 }, 'out'],
    ],
  },
  kai_b: { // tung xu qua vai
    dur: 0.42, keys: [
      [0.035, { twist: -0.4, az: 1.5, ay: -0.3, lean: -0.08, by: 0.5, oz: 0.2, lx: 2, rx: -3 }, 'out'],
      [0.09, { twist: 0.4, az: 0.6, ay: 0.1, px: 6, lean: 0.18, bx: 4, by: -1, oz: -0.7, lx: 6, rx: -5 }, 'out'],
      [0.18, { twist: 0.45, az: 0.1, ay: 0.3, px: 4, lean: 0.18, bx: 4, by: -1.4, oz: -0.7, lx: 6, rx: -5 }, 'out'],
    ],
  },
  kai_q: {
    dur: 0.55, keys: [
      [0.05, { twist: -0.5, az: 1.6, ay: -0.4, lean: -0.12, by: 1, oz: 0.3, lx: 2, rx: -4 }, 'out'],
      [0.12, { twist: 0.5, az: 0.35, ay: 0.15, px: 7, lean: 0.3, bx: 5, by: -2.5, oz: -0.7, lx: 8, rx: -7 }, 'out'],
      [0.28, { twist: 0.55, az: 0.0, ay: 0.3, px: 5, lean: 0.3, bx: 5, by: -2.8, oz: -0.7, lx: 8, rx: -7 }, 'io'],
    ],
  },
  kai_e: {
    dur: 0.42, keys: [
      [0.05, { lean: 0.55, by: -4, bx: 4, az: -0.4, ay: 0.5, oz: -1.0, oy: 0.2, lx: 12, rx: -12, ry: 4, twist: 0.15 }, 'out'],
      [0.2, { lean: 0.5, by: -4, bx: 4, az: -0.4, ay: 0.5, oz: -1.0, oy: 0.2, lx: 12, rx: -12, ry: 3, twist: 0.15 }, 'io'],
    ],
  },
  kai_r: {
    dur: 0.8, keys: [
      [0.08, { twist: -0.45, az: 1.5, ay: -0.2, lean: -0.1, by: 1, oz: 0.2, lx: 3, rx: -4 }, 'out'],
      [0.18, { twist: 0.35, az: 0.25, ay: 0.0, px: 8, lean: 0.34, bx: 4, by: -3.5, oz: 0.25, lx: 8, rx: -6, fw: 1 }, 'out3'],
      [0.5, { twist: 0.38, az: 0.28, ay: 0.0, px: 8, lean: 0.34, bx: 4, by: -3.5, oz: 0.25, lx: 8, rx: -6, fw: 1 }, 'io'],
    ],
  },
  generic_a: {
    dur: 0.46, keys: [
      [0.035, { twist: -0.5, az: 1.0, ay: -0.6, lean: -0.05 }, 'out'],
      [0.12, { twist: 0.55, az: -0.2, ay: 0.6, lean: 0.28, bx: 4, by: -2.5, lx: 7, rx: -7 }, 'out'],
      [0.22, { twist: 0.5, az: -0.3, ay: 0.7, lean: 0.24, bx: 4, by: -2, lx: 7, rx: -7 }, 'io'],
    ],
  },
};

// ---------------------------------------------------------------------------
// Tư thế giữ (đang tụ lực, cưỡi xe, bị choáng...): hàm theo thời gian, chạy tới khi trạng thái tắt
//  full = 1: khoá luôn cả hai chân (không trộn bước chạy)
// ---------------------------------------------------------------------------
const HOLDS = {
  bench: (t, h, now, o, st) => { // nằm ngửa trên ghế, đẩy tạ (nhịp tạ khớp barbellGroup)
    const rep = 0.5 - 0.5 * Math.cos(now * 12.6);
    o.lean = -HALF; o.bx = 6; o.by = 22 - st.hipY;
    o.az = 1.02; o.ay = -0.05; o.px = mix(-9, 2, rep); o.oz = HALF; o.oy = 0.05; o.oe = mix(0.7, 0, rep); o.qx = mix(-6, 2, rep);
    o.lx = 19; o.ly = 4 + rep; o.rx = 19; o.ry = 4 + rep; o.fw = 6;
    return 1;
  },
  ride: (t, h, now, o, st) => { // lái SH: người đổ theo cua, tay giữ ghi đông
    const v = st.move;
    o.by = 26 + mix(Math.sin(now * 6) * 0.35, Math.sin(now * 23) * 0.55, v);
    o.lean = 0.08 + v * 0.16; o.roll = Math.max(-0.35, Math.min(0.35, st.yawRate * 0.09));
    o.az = 0.65; o.ay = 0.12; o.oz = 1.15; o.oy = -0.1; o.oe = 0.25;
    o.lx = 8.5; o.ly = 2.5; o.rx = 8.5; o.ry = 2.5; o.fw = 3; o.lf = 1;
    return 1;
  },
  bearhug: (t, h, now, o) => { // R The Anh: dang rộng tay gồng dần
    const r = 1 - clamp01((h.rCharge || 0) / (h.rChargeMax || 1));
    const sh = Math.sin(now * 38) * 0.03 * (0.3 + r);
    o.az = 0.75 + r * 0.25 + sh; o.ay = -0.85 - r * 0.45; o.oz = 1.45 + r * 0.2 + sh; o.oy = 0.85 + r * 0.45; o.oe = 0.25;
    o.lean = 0.12 + r * 0.16; o.by = -3 - r * 3; o.lx = 6; o.rx = -6; o.fw = 3.5; o.roll = sh;
    return 1;
  },
  chidori: (t, h, now, o) => { // tụ Chidori: khom thấp, tay ghì sấm sét xuống đất, tay trái giữ cổ tay
    const k = smooth01(t / 0.45);
    const j = Math.sin(now * 47) * 0.05 * (0.4 + k);
    o.lean = 0.3 + k * 0.16; o.by = -4 - k * 2.5; o.twist = -0.3 - k * 0.2;
    o.az = -0.55 + j; o.ay = -0.35; o.oz = 0.95 + j; o.oy = -0.7; o.oe = 0.5;
    o.wy = -2.7; o.wz = 0.1; o.lx = 8; o.rx = -9; o.fw = 1.5;
    return 1;
  },
  chidoriDash: (t, h, now, o) => {
    o.lean = 0.72; o.by = -4.5; o.bx = 5; o.twist = 0.45;
    o.az = 0.42 + Math.sin(now * 50) * 0.03; o.ay = -0.3; o.px = 3; o.oz = -1.35; o.oy = 0.2; o.oe = 0.15;
    o.wy = -2.9; o.wz = -0.1; o.lx = 13; o.rx = -14; o.ry = 5;
    return 1;
  },
  minhJump: (t, h, now, o, st) => { // E Minh: phóng người qua đầu rồi co chân tiếp đất
    const up = clamp01((h.airborneHeight || 0) / 72);
    const fall = st.fallen;
    o.lean = mix(0.5, 0.05, fall); o.az = mix(1.3, 0.5, fall); o.ay = mix(0, -0.7, fall); o.wz = 0.2; o.wy = 0;
    o.oz = mix(-1.0, 1.0, fall); o.oy = 0.6; o.oe = 0.2;
    o.lx = mix(9, 3, fall); o.ly = mix(4, 5, fall) * up; o.rx = mix(-10, -2, fall); o.ry = 5 * up; o.fw = 1;
    return 1;
  },
  goat: (t, h, now, o) => { // R Minh Anh: cưỡi dê, giơ vợt gọi mưa cúp
    const w = Math.sin(now * 7);
    o.by = 30 + w * 0.6; o.lean = -0.06; o.az = 2.1 + w * 0.1; o.ay = -0.15; o.wx = 0; o.wy = w * 0.25; o.wz = 1.5;
    o.oz = 0.95; o.oy = 0; o.oe = 0.35; o.lx = 5; o.ly = 1; o.rx = 5; o.ry = 1; o.fw = 10; o.lf = 1;
    return 1;
  },
  cueAim: (t, h, now, o) => { // ngắm cơ, kéo lùi dần
    const k = smooth01(t / 0.28);
    o.twist = -0.5; o.az = -0.4; o.ay = 0.3; o.px = -2 - 3 * k; o.pz = -2; o.wz = 0.03; o.wy = 0.5; o.wp = -2 - 5 * k;
    o.lean = 0.38; o.by = -4.4; o.lx = 9; o.rx = -8;
    return 1;
  },
  chain: (t, h, now, o) => { // E Dũng: quay xích lấy đà trên đầu
    const a = now * 26;
    o.twist = -0.55; o.az = 1.9 + Math.sin(a) * 0.22; o.ay = -0.45 + Math.cos(a) * 0.3; o.wz = 1.4; o.wy = 0;
    o.oz = 1.2; o.oy = 0.2; o.oe = 0.2; o.lean = -0.06; o.by = -2.5; o.lx = 6; o.rx = -7;
    return 0;
  },
  windPrep: (t, h, now, o) => { // E Bách: hạ người tụ gió
    const j = Math.sin(now * 30) * 0.02;
    o.lean = 0.3; o.by = -3.6; o.az = -0.3; o.ay = -0.2; o.wz = -0.45; o.wy = 0.1; o.oz = -0.7 + j; o.oy = 0.5; o.oe = 0.6;
    o.lx = 7; o.rx = -8;
    return 0;
  },
  dangDash: (t, h, now, o) => { // E Đăng: lao tới, tay phải kéo hết ra sau
    const k = smooth01(t / 0.08);
    o.lean = 0.5 * k; o.by = -4.5 * k; o.bx = 4 * k; o.twist = -0.75 * k; o.px = -8 * k; o.az = 0.15; o.ay = 0.15;
    o.oz = 0.45; o.oy = -0.5; o.qx = 3 * k; o.lx = 13; o.rx = -14; o.ry = 5;
    return 1;
  },
  dangWind: (t, h, now, o) => { // R Đăng: đập hai nắm đấm vào nhau trước ngực
    const hit = Math.abs(Math.cos(clamp01(t / 0.25) * Math.PI * 1.5)); // mở, chạm, mở, chạm
    o.az = 0.12; o.ay = mix(1.0, -0.1, hit); o.oz = 0.12; o.oy = mix(-1.0, 0.1, hit);
    o.lean = 0.2; o.by = -3; o.lx = 6; o.rx = -6; o.fw = 2;
    return 1;
  },
  stun: (t, h, now, o) => { // choáng: lảo đảo, tay buông thõng
    const k = smooth01(t / 0.12);
    o.lean = 0.16 + Math.sin(now * 5.2) * 0.1 * k; o.roll = Math.cos(now * 5.2) * 0.14 * k; o.by = -2.6;
    o.bz = Math.cos(now * 5.2) * 1.4; o.az = -1.0; o.oz = 0.25 + Math.sin(now * 5.2) * 0.15; o.oe = 0.15;
    o.wz = -1.0; o.lx = 2; o.rx = -2; o.fw = 2;
    return 0;
  },
  air: (t, h, now, o) => { // bị hất tung: ngã ngửa, chân tay chới với (độ ngửa theo độ cao nên tiếp đất là đứng dậy)
    const w = Math.sin(now * 17);
    o.az = 0.9 + w * 0.45; o.ay = -0.9; o.oz = 1.3 - w * 0.45; o.oy = 0.9; o.oe = 0.4;
    o.wz = 0.6 + w * 0.3; o.lx = 6 + w * 3.5; o.ly = 3; o.rx = 4 - w * 3.5; o.ry = 3; o.fw = 2; o.lf = 1;
    return 1;
  },
};

const partial = {}; // bộ đệm dùng lại cho mọi động tác, tránh cấp phát mỗi khung hình
const clearPartial = () => { for (const k of CH) partial[k] = undefined; };

function newState(root) {
  const ud = root.userData;
  const st = {
    init: false, last: 0, x: 0, y: 0, vx: 0, vy: 0, face: 0, yawRate: 0, move: 0, step: 0, phase: 0, legYaw: 0, backward: false,
    leanV: 0, leanS: 0, rollV: 0, rollS: 0, combat: 0, land: 0, airH: 0, fallen: 0, tumble: 0, flinch: 0, hp: null, support: 0, ball: 1, syringe: 1,
    base: new Float64Array(N), target: new Float64Array(N), pose: new Float64Array(N), off: new Float64Array(N),
    blendT: 0, blendDur: 0, key: '', act: null, actT: 0, hold: null, holdT: 0, prev: {}, slash: 9, slashDir: 1,
  };
  const { leftLeg, rightLeg, leftShin, weaponArm, offArm, offFore } = ud;
  const def = HEROES[ud.animHero] || FALLBACK;
  st.def = def;
  st.hipY = leftLeg.position.y;
  st.hipZ = Math.abs(leftLeg.position.z);
  st.l1 = -leftShin.position.y;
  st.l2 = st.hipY - st.l1;
  st.foreRest = offFore ? offFore.position.clone() : null;
  st.off3 = ud.offArm || ud.offhandArmV2 || ud.vanhLeftArm || ud.kaiLeftArm || ud.offhandArm || null;
  st.offRest = st.off3 ? st.off3.position.clone() : null;
  const s = def.shoulder;
  st.sLocal = new THREE.Vector3(s[0], s[1], s[2]);
  st.sBody = st.sLocal.clone().add(weaponArm.position);
  st.held = def.held ? ud[def.held] : null;
  if (def.held) st.grip = new THREE.Vector3(...def.grip);
  // vợt / gậy bi-a dựng lệch gốc nhóm nên điểm nắm nằm ngay trong hệ của vũ khí
  st.gripInHeld = def.held === 'heldRacket' || def.held === 'heldCue';
  rightLeg.rotation.order = 'YXZ';
  leftLeg.rotation.order = 'YXZ';
  if (ud.heldBall) st.ballR = 6.2;
  if (ud.heldSyringe) st.syringeScale = ud.heldSyringe.scale.x;
  return st;
}

// Bắt đầu 1 động tác mới: giữ phần chênh lệch hiện tại rồi làm mờ dần trong `dur` giây
function startBlend(st, now, dur) {
  st.blendT = now;
  st.blendDur = dur;
  st.rebase = true;
}

function play(st, name, now) {
  if (!CLIPS[name]) return;
  st.act = name;
  st.actT = now;
  st.hold = null;
  st.combat = 1.6;
  startBlend(st, now, CLIPS[name].blend || 0.075);
}

function chooseHold(h, st) {
  if (h.benchPress) return 'bench';
  if (h.shRide) return 'ride';
  if (h.rCharge > 0) return 'bearhug';
  if (h.chidoriCharge) return 'chidori';
  if (h.chidoriDash) return 'chidoriDash';
  if (h.minhJump) return 'minhJump';
  if (h.goatRide && st.act !== 'minh_anh_e') return 'goat';
  if (h.cueAim && !h.cueThrust) return 'cueAim';
  if (h.chainCharge) return 'chain';
  if (h.dangDash) return 'dangDash';
  if (h.dangWind) return 'dangWind';
  if (st.airH > 3) return 'air';
  if (h.stunned) return 'stun';
  if (h.windState === 1 && !st.act) return 'windPrep';
  return null;
}

const punchingDang = (h) => (h.dangPunch || 0) > 0 || h.dangStagger;

// Suy ra động tác cần diễn từ thay đổi trạng thái giữa 2 khung hình
function detectActions(h, st, now) {
  const p = st.prev;
  const id = h.heroId;
  const rise = (k) => Boolean(h[k]) && !p[k];
  const fall = (k) => !h[k] && Boolean(p[k]);
  const combo = h.combo || 0;
  const attack = h.anim === 'attack' && (p.anim !== 'attack' || p.combo !== combo);
  const skill = h.anim === 'skill' && (p.anim !== 'skill' || p.combo !== combo);
  const cdUp = (k) => (h[k] || 0) > (p[k] || 0) + 0.6;

  if (attack) {
    st.slash = 0;
    st.slashDir = combo % 2 === 0 ? 1 : -1;
    // chẵn: vệt chém đi phải -> trái, lẻ: ngược lại (khớp fx.swipe)
    const v = combo % 2 === 0 ? 'a' : 'b';
    if (id === 'dung') play(st, h.baton ? `dung_b${v}` : 'dung_a', now);
    else if (id === 'bach') play(st, (h.kunai || p.kunai) ? 'bach_k' : 'bach_a', now);
    else play(st, CLIPS[`${id}_${v}`] ? `${id}_${v}` : (CLIPS[`${id}_a`] ? `${id}_a` : 'generic_a'), now);
    return;
  }
  if (id === 'dang') {
    const punch = h.dangPunch || 0;
    if (punch && punch !== p.dangPunch) return play(st, punch >= 5 ? 'dang_upper' : (punch % 2 ? 'dang_a' : 'dang_b'), now);
    if (fall('dangDash') && !h.stunned) return play(st, h.dangStagger ? 'dang_miss' : 'dang_e', now);
  }
  if (rise('shSpin')) return play(st, 'the_anh_spin', now);
  if (rise('cueSpin')) return play(st, 'dat_trinh_spin', now);
  if (rise('cueGiant')) return play(st, 'dat_trinh_giant', now);
  if (rise('cueThrust')) return play(st, 'dat_trinh_thrust', now);
  if (rise('racketSmash')) return play(st, 'minh_anh_e', now);
  if (rise('susanooShoot')) return play(st, 'kien_r2', now);
  if (!h.stunned) {
    if (!(h.rCharge > 0) && p.rCharge > 0) return play(st, 'the_anh_throw', now);
    if (fall('benchPress')) return play(st, 'the_anh_flex', now);
    if (fall('chainCharge')) return play(st, 'dung_chain', now);
    if (fall('chidoriDash')) return play(st, 'kien_dash_end', now);
  }
  if (id === 'bach' && !h.windState && p.windState && h.anim === 'skill') return play(st, 'bach_dash', now);
  if (id === 'dat_trinh' && p.recastE > 0 && !(h.recastE > 0) && h.anim === 'skill') return play(st, 'dat_trinh_e2', now);
  if (!skill) return;
  st.slash = 0;
  switch (id) {
    case 'kien':
      if (rise('susanoo')) play(st, 'kien_r', now);
      else if (p.recastQ > 0 && !(h.recastQ > 0)) play(st, 'kien_q2', now);
      else if (h.dodgeQ > 0 && !(p.dodgeQ > 0)) play(st, 'kien_q', now);
      break;
    case 'bach':
      if ((h.kunai || 0) > (p.kunai || 0)) play(st, 'bach_r', now);
      else if (!h.windState) play(st, 'bach_q', now);
      break;
    case 'dung':
      if (rise('baton')) play(st, 'dung_q', now);
      else if (!h.chainCharge && st.act !== 'dung_chain') play(st, 'dung_r', now);
      break;
    case 'minh':
      if (!h.minhJump) play(st, cdUp('cdR') ? 'minh_r' : 'minh_q', now);
      break;
    case 'minh_anh':
      if (!h.goatRide) play(st, 'minh_anh_q', now);
      break;
    case 'dang':
      if (!h.dangDash && !h.dangWind && !punchingDang(h)) play(st, 'dang_q', now);
      break;
    case 'dat_trinh':
      if (!h.cueAim) play(st, h.recastE > 0 && !(p.recastE > 0) ? 'dat_trinh_e' : 'dat_trinh_e2', now);
      break;
    case 'vanh':
      if (rise('frenzy')) play(st, 'vanh_r', now);
      else play(st, Boolean(h.cat) !== Boolean(p.cat) ? 'vanh_e' : 'vanh_q', now); // E lao đi và lao về dùng chung động tác
      break;
    case 'kai':
      play(st, rise('triple') ? 'kai_e' : (cdUp('cdR') ? 'kai_r' : 'kai_q'), now);
      break;
    default:
  }
}

const PREV_KEYS = ['anim', 'baton', 'shSpin', 'cueSpin', 'cueGiant', 'cueThrust', 'racketSmash', 'susanooShoot', 'rCharge', 'benchPress',
  'chainCharge', 'chidoriDash', 'windState', 'kunai', 'susanoo', 'recastQ', 'dodgeQ', 'recastE', 'cdR', 'dangPunch', 'dangDash',
  'cat', 'frenzy', 'triple'];

// Trộn khung chìa khoá của clip vào tư thế đích (đang chứa dáng nền)
const keyA = new Float64Array(N);
const keyB = new Float64Array(N);
function applyKey(out, base, key) {
  for (let i = 0; i < N; i++) {
    const v = key ? key[CH[i]] : undefined;
    out[i] = v === undefined ? base[i] : (ADDITIVE.has(i) ? base[i] + v : v);
  }
}
function applyClip(st, name, t) {
  const clip = CLIPS[name];
  const base = st.target;
  if (clip.fn) {
    clearPartial();
    clip.fn(t, partial);
    applyKey(keyA, base, partial);
    const w = 1 - smooth01((t - clip.hold) / (clip.dur - clip.hold));
    for (let i = 0; i < N; i++) {
      const home = base[i] + ((clip.wrap && clip.wrap[CH[i]]) || 0) * TAU;
      base[i] = mix(home, keyA[i], w);
    }
    return;
  }
  const keys = clip.keys;
  let k = 0;
  while (k < keys.length && t >= keys[k][0]) k++;
  const t0 = k > 0 ? keys[k - 1][0] : 0;
  const t1 = k < keys.length ? keys[k][0] : clip.dur;
  applyKey(keyA, base, k > 0 ? keys[k - 1][1] : null);
  applyKey(keyB, base, k < keys.length ? keys[k][1] : null);
  if (k >= keys.length && clip.wrap) for (const c of Object.keys(clip.wrap)) keyB[I[c]] += clip.wrap[c] * TAU;
  const u = t1 > t0 ? clamp01((t - t0) / (t1 - t0)) : 1;
  const e = EASE[k < keys.length ? (keys[k][2] || 'io') : 'io'](u);
  for (let i = 0; i < N; i++) base[i] = mix(keyA[i], keyB[i], e);
}

function addPose(out, pose, w) {
  if (!pose || w <= 0) return;
  for (const c of Object.keys(pose)) out[I[c]] = mix(out[I[c]], pose[c], w);
}

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const qBody = new THREE.Quaternion();
const qBodyInv = new THREE.Quaternion();
const qLeg = new THREE.Quaternion();
const pBody = new THREE.Vector3();
const eul = new THREE.Euler();
const Y_AXIS = new THREE.Vector3(0, 1, 0);

// Đổi vị trí/hướng tính theo "khung mặt đất trước mặt tướng" sang hệ bodyGroup
function toBodyLocal(v, scale) {
  return v.sub(pBody).applyQuaternion(qBodyInv).divideScalar(scale);
}

// IK 2 khúc: đặt bàn chân tại (fx, fy, fz), gối gập về hướng `yaw`
function solveLeg(leg, shin, st, hx, hy, hz, fx, fy, fz, yaw, scale) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const dx0 = fx - hx;
  const dz0 = fz - hz;
  // đưa về hệ đã xoay theo hướng chân (rotation.y = yaw)
  const dx = dx0 * c - dz0 * s;
  const dz = dx0 * s + dz0 * c;
  const dy = Math.min(-2, fy - hy);
  const l1 = st.l1 * scale;
  const l2 = st.l2 * scale;
  const down = Math.hypot(dy, dz);
  const dist = Math.min(l1 + l2 - 0.02, Math.max(Math.abs(l1 - l2) + 3, Math.hypot(dx, down)));
  const knee = Math.acos(Math.max(-1, Math.min(1, (dist * dist - l1 * l1 - l2 * l2) / (2 * l1 * l2))));
  const thigh = Math.atan2(dx, down) + Math.atan2(l2 * Math.sin(knee), l1 + l2 * Math.cos(knee));
  const splay = -Math.atan2(dz, -dy);
  qLeg.setFromEuler(eul.set(splay, yaw, thigh, 'YXZ'));
  leg.quaternion.copy(qBodyInv).multiply(qLeg);
  leg.position.copy(toBodyLocal(v1.set(hx, hy, hz), scale));
  shin.rotation.set(0, 0, -knee);
}

// ---------------------------------------------------------------------------
// Điểm vào: gọi mỗi khung hình từ updateHeroMesh (trước phần hiệu ứng)
// ---------------------------------------------------------------------------
export function animateHeroPose(root, hero, timeSec) {
  const ud = root.userData;
  let st = ud.animState;
  if (!st) {
    ud.animHero = hero.heroId;
    st = newState(root);
    ud.animState = st;
  }
  const now = timeSec;
  const first = !st.init || now < st.last - 0.001 || now - st.last > 0.5;
  const dt = first ? 0 : Math.min(0.1, now - st.last);
  st.last = now;
  const aim = hero.aimAngle || 0;
  const def = st.def;

  if (first) {
    st.init = true;
    st.x = hero.x; st.y = hero.y; st.vx = 0; st.vy = 0;
    st.face = aim; st.yawRate = 0; st.move = 0; st.act = null; st.hold = null; st.airH = 0;
    st.hp = hero.hp ?? null;
    for (const k of PREV_KEYS) st.prev[k] = hero[k];
    st.prev.combo = hero.combo || 0;
  }

  // --- vận tốc thật ---
  if (dt > 0) {
    let vx = (hero.x - st.x) / dt;
    let vy = (hero.y - st.y) / dt;
    const jump = Math.hypot(hero.x - st.x, hero.y - st.y);
    if (jump > 70) { vx = st.vx; vy = st.vy; } // tốc biến / hồi sinh: không tính là chạy
    if (jump < 1e-4 && hero.anim === 'walk' && st.still > 0.12) {
      // Nơi gọi giữ nguyên toạ độ (chế độ bắn súng, xem trước): coi như chạy thẳng tới trước
      vx = Math.cos(aim) * 150; vy = Math.sin(aim) * 150;
    }
    st.still = jump < 1e-4 ? (st.still || 0) + dt : 0;
    const k = damp(20, dt);
    st.vx += (vx - st.vx) * k;
    st.vy += (vy - st.vy) * k;
  }
  st.x = hero.x; st.y = hero.y;

  // --- hướng mặt: quay mượt, ra đòn thì quay nhanh để khớp hướng đạn ---
  const prevFace = st.face;
  const turn = wrapPi(aim - st.face);
  st.face += turn * (first ? 1 : damp(st.act ? 45 : 20, dt));
  const yr = dt > 0 ? (st.face - prevFace) / dt : 0;
  st.yawRate += (yr - st.yawRate) * damp(12, dt);

  // --- độ cao khi bị hất / nhảy, nhún khi tiếp đất ---
  const airH = hero.airborneHeight || 0;
  if (dt > 0) {
    if (st.airH > 6 && airH <= 6) st.land = 1;
    const falling = airH < st.airH - 0.01 ? 1 : 0;
    st.fallen += (falling - st.fallen) * damp(12, dt);
    if (airH < 1) st.fallen = 0;
    st.land = Math.max(0, st.land - dt * 3.6);
    st.combat = Math.max(0, st.combat - dt);
    st.slash += dt;
    st.flinch = Math.max(0, st.flinch - dt * 5.5);
    if (hero.hp !== undefined && st.hp !== null && hero.maxHp && st.hp - hero.hp > hero.maxHp * 0.025) {
      st.flinch = Math.min(1, st.flinch + 0.35 + (st.hp - hero.hp) / hero.maxHp * 3);
    }
  }
  st.airH = airH;
  if (hero.hp !== undefined) st.hp = hero.hp;

  // --- động tác ---
  if (!first) {
    detectActions(hero, st, now);
    for (const k of PREV_KEYS) st.prev[k] = hero[k];
    st.prev.combo = hero.combo || 0;
  }
  if (st.act && now - st.actT >= CLIPS[st.act].dur) st.act = null;
  const hold = chooseHold(hero, st);
  if (hold !== st.hold) {
    if (hold) { st.act = null; st.holdT = now; }
    st.hold = hold;
    startBlend(st, now, hold === 'chidoriDash' ? 0.07 : hold ? 0.13 : 0.2);
  }

  // --- nhịp chạy ---
  const speed = Math.hypot(st.vx, st.vy);
  const dashing = speed > 420;
  const grounded = airH < 3;
  const moveT = grounded && !dashing ? smooth01((speed - 12) / 60) : 0;
  st.move += (moveT - st.move) * (first ? 1 : damp(moveT > st.move ? 16 : 11, dt));
  if (st.move < 0.002) st.move = 0;
  const cf = Math.cos(st.face);
  const sf = Math.sin(st.face);
  const vF = st.vx * cf + st.vy * sf; // tới trước
  const vS = -st.vx * sf + st.vy * cf; // sang phải
  let theta = speed > 12 ? Math.atan2(vS, vF) : 0;
  if (Math.abs(theta) > (st.backward ? 1.45 : 1.95)) {
    st.backward = true;
    theta = wrapPi(theta - Math.PI);
  } else st.backward = false;
  if (speed > 12) st.legYaw += wrapPi(theta - st.legYaw) * (first ? 1 : damp(14, dt));
  else st.legYaw *= 1 - damp(9, dt);
  const cycle = 42 + Math.min(260, speed) * 0.24; // quãng đường 1 vòng bước (2 bước)
  const duty = mix(0.52, 0.38, clamp01(speed / 150));
  const pivot = grounded && !st.act && !st.hold ? clamp01((Math.abs(st.yawRate) - 1.2) / 5) * (1 - st.move) : 0; // xoay tại chỗ: nhấc chân đổi trụ
  st.step += (pivot - st.step) * damp(14, dt);
  if (!first) st.phase = (st.phase + (speed * dt * st.move) / cycle + Math.abs(st.yawRate) * dt * 0.28 * st.step) % 1;
  const ph = st.phase * TAU;
  const mv = st.move;

  // --- dáng nền ---
  const T = st.target;
  T.fill(0);
  addPose(T, def.idle, 1);
  if (hero.heroId === 'dung' && hero.baton) { // cầm gậy: vác hờ trên vai
    T[I.az] = 0.05; T[I.ay] = -0.1; T[I.wz] = 1.15; T[I.wy] = -0.45;
  }
  const combatW = smooth01(st.combat / 0.5) * (1 - mv * 0.75);
  if (!(hero.heroId === 'dung' && hero.baton)) addPose(T, def.combat, combatW);
  addPose(T, def.run, mv * (1 - combatW * 0.4));
  // thở + dồn trọng tâm khi đứng yên
  const seed = ((hero.id || '').charCodeAt(0) || 0) * 0.7;
  const br = Math.sin(now * 2.3 + seed);
  const sway = Math.sin(now * 0.9 + seed);
  const still = 1 - mv;
  T[I.by] += (br * 0.45 - 0.35) * still;
  T[I.bz] += sway * 0.7 * still;
  T[I.roll] += -sway * 0.018 * still;
  T[I.lean] += br * 0.012 * still;
  T[I.az] += br * 0.035 * still;
  T[I.oz] += br * 0.03 * still;
  if (def === HEROES.dang) { // nhún nhảy kiểu võ sĩ
    const hop = Math.abs(Math.sin(now * 5.2));
    T[I.by] += hop * 1.6 * still;
    T[I.bz] += Math.sin(now * 5.2) * 1.0 * still;
    T[I.az] += Math.sin(now * 5.2) * 0.07 * still;
    T[I.oz] -= Math.sin(now * 5.2) * 0.07 * still;
  }
  // chạy: nảy người 2 nhịp mỗi vòng, vai xoay ngược hông, tay đánh ngược chân
  const amp = mv * mix(0.55, 1, clamp01(speed / 150));
  const dirSign = st.backward ? -1 : 1;
  T[I.by] += amp * (-1.5 - 1.5 * Math.cos(2 * (ph - duty * Math.PI)));
  T[I.bz] += amp * Math.sin(ph) * -0.8;
  T[I.twist] += amp * Math.cos(ph) * -0.17 * dirSign - st.legYaw * 0.13 * mv;
  T[I.roll] += amp * Math.sin(ph) * 0.035;
  if (st.held) T[I.wy] -= amp * Math.cos(ph) * -0.17 * dirSign - st.legYaw * 0.13 * mv; // người vặn nhưng vũ khí vẫn chỉ đúng hướng
  const swing = Math.cos(ph) * amp * dirSign;
  // chân trái đưa tới trước lúc ph = 0 -> tay phải (vũ khí) tới trước cùng lúc
  T[I.az] += swing * def.swing;
  T[I.oz] -= swing * def.off;
  if (st.held && def.swing > 0.1) T[I.wz] += Math.sin(ph) * amp * 0.09;
  if (st.held) T[I.wz] += Math.cos(2 * ph + 0.6) * amp * 0.05;

  // chúi người theo gia tốc + tốc độ (lò xo hơi nảy nên dừng / đổi hướng có đà)
  const leanT = mv * (vF / 150) * def.runLean;
  const rollT = mv * (vS / 150) * 0.13;
  if (first) { st.leanS = leanT; st.rollS = rollT; st.leanV = 0; st.rollV = 0; }
  for (let n = 0, h2 = dt / 2; n < 2 && dt > 0; n++) {
    st.leanV += ((leanT - st.leanS) * 150 - st.leanV * 15) * h2; st.leanS += st.leanV * h2;
    st.rollV += ((rollT - st.rollS) * 150 - st.rollV * 15) * h2; st.rollS += st.rollV * h2;
  }
  T[I.lean] += Math.max(-0.3, Math.min(0.45, st.leanS));
  T[I.roll] += Math.max(-0.25, Math.min(0.25, st.rollS));

  idleFlourish(st, hero, now, seed, still * (1 - combatW));

  // --- động tác đè lên dáng nền ---
  let legLock = 0;
  if (st.hold) {
    clearPartial();
    legLock = HOLDS[st.hold](now - st.holdT, hero, now, partial, st);
    for (let i = 0; i < N; i++) {
      const v = partial[CH[i]];
      if (v !== undefined) T[i] = legLock || !ADDITIVE.has(i) ? v : T[i] + v;
      else if (legLock && i <= I.roll) T[i] = 0;
    }
  } else if (st.act) {
    applyClip(st, st.act, now - st.actT);
    if (st.act === 'the_anh_spin' || st.act === 'bach_dash' || st.act === 'kien_dash_end' || st.act === 'vanh_e' || st.act === 'kai_e') legLock = 1 - smooth01((now - st.actT) / CLIPS[st.act].dur * 1.6 - 0.6);
  }
  T[I.by] -= 5 * Math.sin(st.land * st.land * Math.PI) * (st.hold ? 0 : 1);
  T[I.lean] += 0.16 * Math.sin(st.land * st.land * Math.PI) * (st.hold ? 0 : 1);
  if (!st.act && !legLock) T[I.lean] -= 0.13 * st.flinch * st.flinch;
  st.legLock = first ? legLock : (st.legLock || 0) + (legLock - (st.legLock || 0)) * damp(22, dt);

  // --- khử giật khi đổi động tác ---
  const P = st.pose;
  if (first) {
    st.off.fill(0);
    st.rebase = false;
  } else if (st.rebase) {
    st.rebase = false;
    for (let i = 0; i < N; i++) {
      let d = P[i] - T[i];
      if (i === I.twist || (i >= I.wx && i <= I.wz)) d = wrapPi(d);
      // lên xe / lên dê / nằm ghế: đặt người đúng chỗ ngay, không trồi lên xuyên qua yên
      if (i === I.by && (st.hold === 'ride' || st.hold === 'goat' || st.hold === 'bench')) d = 0;
      st.off[i] = d;
    }
  }
  const bt = st.blendDur > 0 ? clamp01((now - st.blendT) / st.blendDur) : 1;
  const bw = first ? 0 : 1 - smooth01(bt);
  for (let i = 0; i < N; i++) P[i] = T[i] + st.off[i] * bw;

  applyPose(root, hero, st, now, dt, { duty, cycle, amp });
  animateProps(root, hero, st, now, dt);
  return st;
}

// Động tác "chờ" thỉnh thoảng diễn khi đứng yên lâu
function idleFlourish(st, hero, now, seed, w) {
  if (w < 0.6 || st.act || st.hold) { st.idleT = 0; return; }
  if (!st.idleT) st.idleT = now;
  const T = st.target;
  const span = (period, from, len) => {
    const p = (now - st.idleT) % period;
    return p > from && p < from + len ? (p - from) / len : -1;
  };
  switch (hero.heroId) {
    case 'kien': { // xoay kiếm 1 vòng trên tay
      const u = span(11, 6.5, 1.1);
      if (u >= 0) {
        const e = EASE.io(u);
        const b = Math.sin(u * Math.PI);
        T[I.wz] -= e * TAU; T[I.az] += b * 0.75; T[I.wy] += b * 0.5; T[I.twist] -= b * 0.15;
      }
      break;
    }
    case 'dat_trinh': { // tung nhẹ gậy đổi thế
      const u = span(10, 6, 0.9);
      if (u >= 0) { const b = Math.sin(u * Math.PI); T[I.wz] += b * 0.35; T[I.az] += b * 0.5; T[I.wy] += EASE.io(u) * TAU; }
      break;
    }
    case 'minh_anh': { // xoay cán vợt
      const u = span(8.5, 5, 0.9);
      if (u >= 0) { const b = Math.sin(u * Math.PI); T[I.wx] += EASE.io(u) * TAU; T[I.az] += b * 0.45; T[I.wz] += b * 0.3; }
      break;
    }
    case 'bach': { // hạ súng nhìn quanh
      const u = span(9, 5.5, 1.8);
      if (u >= 0) { const b = Math.sin(u * Math.PI); T[I.wz] += b * 0.55; T[I.wx] += b * 0.5; T[I.twist] += Math.sin(u * TAU) * 0.18; }
      break;
    }
    case 'minh': { // búng ống tiêm
      const u = span(9.5, 5.5, 1.2);
      if (u >= 0) { const b = Math.sin(u * Math.PI); T[I.az] += b * 0.7; T[I.wz] += b * 1.7; T[I.oz] += b * 1.35; T[I.oy] -= b * 0.6; T[I.oe] += b * 0.6; }
      break;
    }
    case 'dung': { // chỉnh súng
      const u = span(10, 6.2, 1.2);
      if (u >= 0) { const b = Math.sin(u * Math.PI); T[I.az] += b * 0.8; T[I.wz] += b * 1.6; T[I.oz] += b * 1.1; T[I.oy] -= b * 0.6; T[I.oe] += b * 0.5; }
      break;
    }
    case 'kai': { // chỉnh tay áo
      const u = span(9, 5, 1.3);
      if (u >= 0) { const b = Math.sin(u * Math.PI); T[I.az] += b * 0.55; T[I.ay] += b * 0.7; T[I.oz] += b * 1.0; T[I.oy] -= b * 0.5; }
      break;
    }
    default:
  }
}

function applyPose(root, hero, st, now, dt, loco) {
  const ud = root.userData;
  const { bodyGroup, leftLeg, rightLeg, leftShin, rightShin, weaponArm, offFore } = ud;
  const P = st.pose;
  const def = st.def;
  const scale = bodyGroup.scale.x || 1;
  const hipY = st.hipY * scale;

  // Thân: xoay quanh HÔNG (không phải quanh mặt đất) trong khung "trước mặt tướng"
  qBody.setFromEuler(eul.set(P[I.roll], P[I.twist], -P[I.lean], 'YZX'));
  qBodyInv.copy(qBody).invert();
  const hx = P[I.bx];
  const hy = hipY + P[I.by];
  const hz = P[I.bz];
  pBody.set(0, -hipY, 0).applyQuaternion(qBody);
  pBody.x += hx; pBody.y += hy; pBody.z += hz;

  // Chân: bàn chân bám đất, gối theo hướng chạy
  const { duty, cycle, amp } = loco;
  const lock = st.legLock;
  const mv = st.move * (1 - lock);
  const step = st.step * (1 - lock) * (1 - st.move);
  const legYaw = -st.legYaw * mv; // rotation.y dương = quay trái
  const reach = Math.min(15, (cycle * duty) / 2) * scale;
  const dirX = Math.cos(st.legYaw) * (st.backward ? -1 : 1);
  const dirZ = Math.sin(st.legYaw) * (st.backward ? -1 : 1);
  const cy = Math.cos(legYaw * 0.75);
  const sy = Math.sin(legYaw * 0.75);
  const follow = P[I.lf];
  const foot = (side, phase, sx, syUp) => {
    // tư thế đứng / tư thế chiêu
    let x = sx;
    let y = syUp + P[I.by] * follow;
    let z = side * (st.hipZ * scale + P[I.fw]);
    const p = ((phase % 1) + 1) % 1;
    if (mv > 0.001) {
      let along;
      let lift;
      if (p < duty) { // chống: bàn chân lùi đều đúng bằng tốc độ mặt đất
        along = reach * (1 - (2 * p) / duty);
        lift = 0;
      } else { // vung: nhấc gối đưa chân tới trước
        const u = (p - duty) / (1 - duty);
        along = -reach * Math.cos(u * Math.PI);
        lift = Math.sin(Math.min(1, u * 1.08) * Math.PI) * mix(3, 7, amp) * scale * (u < 0.5 ? 1.12 : 1);
        lift = Math.max(0, lift);
      }
      x = mix(x, along * dirX, mv);
      z = mix(z, side * st.hipZ * scale * 0.82 + along * dirZ, mv);
      y = mix(y, lift, mv);
    }
    if (step > 0.001) y += Math.max(0, Math.sin(p * TAU)) * 3.2 * step * scale;
    // khớp hông xoay một phần theo hướng chạy
    const oz = side * st.hipZ * scale;
    const hipX = oz * sy;
    const hipZ = oz * cy;
    const leg = side < 0 ? leftLeg : rightLeg;
    const shin = side < 0 ? leftShin : rightShin;
    solveLeg(leg, shin, st, hx + hipX, hy, hz + hipZ, hx * (1 - mv) * follow + x, y, z, legYaw, scale);
  };
  foot(-1, st.phase, P[I.lx] * scale, P[I.ly] * scale);
  foot(1, st.phase + 0.5, P[I.rx] * scale, P[I.ry] * scale);

  // Tay cầm vũ khí: xoay quanh vai thật
  weaponArm.quaternion.setFromEuler(eul.set(P[I.ax], P[I.ay], P[I.az], 'XYZ'));
  weaponArm.position.copy(st.sBody).sub(v1.copy(st.sLocal).applyQuaternion(weaponArm.quaternion));
  weaponArm.position.x += P[I.px]; weaponArm.position.y += P[I.py]; weaponArm.position.z += P[I.pz];

  // Tay còn lại
  if (st.off3) {
    st.off3.quaternion.setFromEuler(eul.set(P[I.ox], P[I.oy], P[I.oz], 'XYZ'));
    st.off3.position.set(st.offRest.x + P[I.qx], st.offRest.y + P[I.qy], st.offRest.z + P[I.qz]);
    if (offFore) offFore.rotation.z = Math.max(0, P[I.oe]);
  }

  // Vũ khí: hướng đặt theo THÂN, luôn nằm trong lòng bàn tay
  if (st.held) {
    const held = hero.heroId === 'dung' && hero.baton && ud.heldBaton ? ud.heldBaton : st.held;
    // súng / gậy bi-a giữ thăng bằng khi người cúi (gậy công an, kiếm, vợt thì đi theo người)
    const level = held === ud.heldBaton ? 0 : (def.level || 0) * P[I.lean];
    q1.setFromEuler(eul.set(P[I.wx], P[I.wy], P[I.wz] + level, 'YZX'));
    q2.copy(weaponArm.quaternion).invert().multiply(q1);
    held.quaternion.copy(q2);
    v1.copy(st.grip);
    if (held === ud.heldBaton) v1.set(6.5, -0.4, 0);
    if (st.gripInHeld) {
      v2.set(st.grip.x, st.grip.y * held.scale.y, 0);
      v2.x -= P[I.wp];
    } else v2.set(-P[I.wp], 0, 0);
    held.position.copy(v1).sub(v2.applyQuaternion(q2));
  }

  // Toàn thân: ngã ngửa khi bị hất tung, rồi xoay theo hướng mặt
  const tumbleT = st.hold === 'air' ? Math.min(1, st.airH / 55) * 1.35 : 0;
  st.tumble += (tumbleT - st.tumble) * (dt > 0 ? damp(16, dt) : 1);
  q1.setFromAxisAngle(Y_AXIS, -st.face);
  if (st.tumble > 0.002) {
    q2.setFromEuler(eul.set(0, 0, st.tumble, 'XYZ'));
    v1.set(0, 26, 0);
    pBody.sub(v1).applyQuaternion(q2).add(v1);
    qBody.premultiply(q2);
  }
  bodyGroup.position.copy(pBody).applyQuaternion(q1);
  bodyGroup.quaternion.copy(q1).multiply(qBody);
}

const placeArmSegment = (mesh, start, end) => {
  v3.copy(end).sub(start);
  const len = v3.length();
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(Y_AXIS, v3.divideScalar(len || 1));
  mesh.scale.y = Math.max(0.1, len);
};
const shoulder = new THREE.Vector3();
const elbow = new THREE.Vector3();
const hand = new THREE.Vector3();
const wrist = new THREE.Vector3();

// Đạo cụ riêng: bóng, ống tiêm, chớp nòng súng, tay đỡ cơ, mèo...
function animateProps(root, hero, st, now, dt) {
  const ud = root.userData;
  const { weaponArm, bodyGroup, heldBall, heldSyringe, heldVandal, heldPistol, heldBaton, heldCue, heldRacket, heldFlask, vanhCat, vanhClawGlint } = ud;
  const actT = st.act ? now - st.actT : 9;

  if (heldPistol && heldBaton) {
    heldPistol.visible = !hero.baton;
    heldBaton.visible = Boolean(hero.baton);
  }
  if (heldFlask) heldFlask.visible = true;

  if (heldVandal && heldVandal.userData.muzzleFlash) {
    const mf = heldVandal.userData.muzzleFlash;
    mf.visible = st.act === 'bach_a' && actT < 0.055;
    if (mf.visible) mf.scale.set(3.0 - actT * 20, 1.2, 1.2 - actT * 6);
  }

  if (heldSyringe) {
    const thrown = (st.act === 'minh_a' && actT > 0.075) || (st.act === 'minh_q' && actT > 0.12);
    const back = st.act === 'minh_a' ? 0.3 : 0.42;
    if (thrown && actT < back) st.syringe = 0;
    else st.syringe += (1 - st.syringe) * (dt > 0 ? damp(16, dt) : 1);
    heldSyringe.visible = st.syringe > 0.05;
    heldSyringe.scale.setScalar(st.syringeScale * Math.max(0.05, st.syringe));
  }

  if (heldBall) animateBall(st, hero, now, dt, actT, heldBall, weaponArm);

  if (heldRacket) {
    // E Minh Anh: vợt hoá khổng lồ (tâm phóng to là bàn tay, applyPose tự bù vị trí)
    const goal = hero.racketSmash ? 4.6 : 1;
    const sc = heldRacket.scale.x + (goal - heldRacket.scale.x) * (dt > 0 ? damp(hero.racketSmash ? 48 : 20, dt) : 1);
    heldRacket.scale.setScalar(Math.abs(sc - goal) < 0.01 ? goal : sc);
  }

  if (heldCue) {
    // Q và R thức 1: gậy dài + to ra để đầu gậy quét đúng mép vùng sát thương
    const big = hero.cueSpin ? CUE_SPIN : hero.cueGiant ? CUE_GIANT : CUE_NORMAL;
    const k = dt > 0 ? damp(big === CUE_NORMAL ? 24 : 55, dt) : 1;
    const nx = heldCue.scale.x + (big[0] - heldCue.scale.x) * k;
    const ny = heldCue.scale.y + (big[1] - heldCue.scale.y) * k;
    const near = Math.abs(nx - big[0]) < 0.01;
    heldCue.scale.set(near ? big[0] : nx, near ? big[1] : ny, near ? big[1] : ny);
    // Tay trái đặt lên thân cơ khi ngắm / thọc: tay vươn dần từ tư thế thả lỏng, không nhảy hình
    const bracing = st.hold === 'cueAim' || (st.act === 'dat_trinh_a' && actT < 0.3);
    st.support += ((bracing ? 1 : 0) - st.support) * (dt > 0 ? damp(bracing ? 45 : 20, dt) : 1);
    const { cueSupportArm, cueSupportParts, offArm, offFore } = ud;
    if (cueSupportArm && cueSupportParts && offArm && offFore) {
      const show = st.support > 0.04;
      cueSupportArm.visible = show;
      offArm.visible = !show;
      if (show) {
        offArm.updateMatrix(); offFore.updateMatrix(); weaponArm.updateMatrix(); heldCue.updateMatrix();
        shoulder.set(0, -2.5, 0).applyMatrix4(offArm.matrix);
        v1.copy(offFore.position).applyMatrix4(offArm.matrix); // khuỷu lúc thả lỏng
        v2.set(-0.4, -12.8, 0).applyMatrix4(offFore.matrix).applyMatrix4(offArm.matrix); // bàn tay lúc thả lỏng
        hand.set(17, -9.2, 0).applyMatrix4(heldCue.matrix).applyMatrix4(weaponArm.matrix);
        v3.copy(hand).sub(shoulder);
        if (v3.length() > 31) hand.copy(shoulder).add(v3.setLength(31)); // tay không dài quá mức
        elbow.copy(shoulder).lerp(hand, 0.5);
        elbow.x -= 1.8; elbow.y -= 2.4; elbow.z -= 2.6;
        elbow.lerp(v1, 1 - st.support);
        hand.lerp(v2, 1 - st.support);
        placeArmSegment(cueSupportParts.upperArm, shoulder, elbow);
        placeArmSegment(cueSupportParts.lowerArm, elbow, hand);
        wrist.copy(hand).lerp(elbow, 0.16);
        placeArmSegment(cueSupportParts.wristCuff, wrist, hand);
        cueSupportParts.supportHand.position.copy(hand);
        cueSupportParts.thumb.position.copy(hand);
        cueSupportParts.thumb.position.y += 1.2 * st.support;
        cueSupportParts.thumb.position.z += 2.2 * st.support;
        cueSupportParts.thumb.rotation.set(0, 0, -0.65);
      }
    }
  }

  if (vanhClawGlint) vanhClawGlint.visible = ((st.act === 'vanh_a' || st.act === 'vanh_b' || st.act === 'vanh_e') && actT < 0.24) || (st.act === 'vanh_q' && actT < 0.5);
  if (vanhCat) animateCat(st, hero, now, dt, actT, vanhCat, bodyGroup, root);
}
const CUE_NORMAL = [1, 1];
const CUE_SPIN = [3.7, 2.2];
const CUE_GIANT = [5.0, 2.6];

// Bóng rổ: đập theo quỹ đạo rơi tự do, tay ấn theo bóng; ném thì bóng rời tay rồi nảy trở lại
function animateBall(st, hero, now, dt, actT, ball, arm) {
  const throwing = st.act === 'the_anh_a' && actT < 0.4;
  const busy = Boolean(st.hold) || (st.act && st.act !== 'the_anh_a');
  if (throwing && actT < 0.085) { // bóng nằm trên tay
    v1.set(11, -19.5, 0.8).applyQuaternion(arm.quaternion).add(arm.position);
    ball.position.lerp(v1, actT < 0.02 ? 0.6 : 1);
    ball.visible = true;
    ball.scale.setScalar(1);
    return;
  }
  if (throwing || busy) { ball.visible = false; st.ball = 0; return; }
  st.ball += (1 - st.ball) * (dt > 0 ? damp(12, dt) : 1);
  ball.visible = st.ball > 0.05;
  ball.scale.setScalar(Math.max(0.05, st.ball));
  const mv = st.move;
  st.dribble = ((st.dribble || 0) + dt * mix(1.15, 1.75, mv)) % 1;
  const u = st.dribble; // 0 = chạm đất, 0.5 = trong tay
  const h = 1 - (2 * u - 1) ** 2;
  const top = 12.5;
  ball.position.set(14.5 + mv * 3.5, st.ballR + h * top - st.pose[I.by] * 0.8, 16.5);
  ball.rotation.z = -now * mix(3, 7, mv);
  ball.rotation.x = now * 0.5;
  // tay theo bóng: nâng khi bóng lên, ấn xuống nửa sau
  const palm = smooth01((h - 0.35) / 0.65);
  const push = u > 0.5 ? smooth01((u - 0.5) / 0.22) * (1 - smooth01((u - 0.72) / 0.28)) : 0;
  const az = 0.02 + palm * 0.42 - push * 0.3 + mv * 0.08;
  if (!st.act) {
    arm.quaternion.setFromEuler(eul.set(0, 0, st.pose[I.az] + az - 0.1, 'XYZ'));
    arm.position.copy(st.sBody).sub(v1.copy(st.sLocal).applyQuaternion(arm.quaternion));
  }
}

// Mèo của Vanh đi trên MẶT ĐẤT (không nghiêng theo người), lon ton theo nhịp chạy, chồm vồ khi chủ cào
// E: mèo ngồi lại đúng chỗ hero.cat (toạ độ thế giới), hết chiêu thì chạy về bên chủ
function animateCat(st, hero, now, dt, actT, cat, bodyGroup, root) {
  const away = Boolean(hero.cat);
  if (away) { st.catAway = 1; st.catWx = hero.cat[0]; st.catWz = hero.cat[1]; st.catYaw ??= st.face; }
  else if (st.catAway > 0) st.catAway = Math.max(0, st.catAway - dt / 0.3);
  if (!st.catAway) st.catYaw = undefined;
  const mv = away ? 0 : Math.max(st.move, st.catAway || 0);
  const trotPh = st.phase * TAU * 1.5;
  st.catPh = ((st.catPh || 0) + dt * (4 + mv * 13)) % TAU;
  const trot = Math.sin(st.catPh) * mv;
  // nhào theo từng nhát cào của chủ (Q: ba lần)
  const pounce = st.act === 'vanh_a' || st.act === 'vanh_b' ? Math.sin(clamp01(actT / 0.34) * Math.PI)
    : (st.act === 'vanh_q' && actT < 0.5 ? Math.abs(Math.sin((actT / 0.15) * Math.PI)) * 0.7 : 0);
  st.catLag = (st.catLag || 0) + (mv - (st.catLag || 0)) * damp(5, dt);
  v1.set(2.5 - st.catLag * 4 + pounce * 15, Math.abs(trot) * 1.6 + pounce * 6, -21.5 + pounce * 3);
  // khung mặt đất -> hệ bodyGroup (qBody/pBody đã gồm cả xoay hướng mặt nên lấy từ bodyGroup)
  q1.setFromAxisAngle(Y_AXIS, -st.face);
  v1.applyQuaternion(q1);
  if (st.catAway) v1.lerp(v2.set(st.catWx - root.position.x, Math.abs(trot) * 1.6 + pounce * 6, st.catWz - root.position.z), smooth01(st.catAway));
  if (away) q1.setFromAxisAngle(Y_AXIS, -st.catYaw);
  cat.leash.visible = !st.catAway;
  q2.copy(bodyGroup.quaternion).invert();
  const sc = bodyGroup.scale.x || 1;
  cat.group.position.copy(v1).sub(bodyGroup.position).applyQuaternion(q2).divideScalar(sc);
  eul.set(0, -st.legYaw * mv * 0.6, trot * 0.06 + pounce * 0.32, 'YXZ');
  cat.group.quaternion.copy(q2).multiply(q1).multiply(qLeg.setFromEuler(eul));
  cat.head.rotation.y = Math.sin(now * 1.7) * 0.22 * (1 - mv);
  cat.head.rotation.z = Math.sin(trotPh) * 0.05 * mv;
  cat.tail.rotation.x = Math.sin(now * mix(3.2, 9, mv)) * mix(0.42, 0.25, mv);
  cat.tail.rotation.z = pounce * 0.4;
  const [fl, fr, bl, br] = cat.legs;
  fl.rotation.z = br.rotation.z = trot * 0.75 + pounce * 0.9;
  fr.rotation.z = bl.rotation.z = -trot * 0.75 + pounce * 0.4;
}

// Tiến độ nhát chém 0..1 (dùng cho Susanoo chém theo chủ)
export function slashProgress(st) {
  return st ? clamp01(st.slash / 0.5) : 1;
}
