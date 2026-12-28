// Map Trường THPT Uông Bí cho chế độ bắn súng góc nhìn thứ nhất.
// Khuôn (va chạm, khối chặn đạn, cầu thang) và hình nhìn thấy cùng dựng ở đây;
// texture/vật liệu nằm trong campusKit.js, cảnh vật quanh trường trong campusWorld.js.
// Bố cục dựa theo ảnh vệ tinh & góc nhìn cổng đường Lựng Xanh:
//   - Tòa 1 (4 tầng), Tòa 2 (3 tầng), Tòa 3 (3 tầng), Tòa 4 (5 tầng), Tòa 5 (3 tầng): lên được tầng 1 & tầng 2.
//   - Tòa 6 (Phòng thể chất cầu lông): 1 tầng trần cao ngang 2 tầng, không vào được.
//   - Bể bơi (mái xanh) nằm ngay cạnh phía Tây Tòa 6.
//   - Site A: trước sảnh Tòa 2.
//   - Site B: giữa Tòa 3 & Tòa 4, có cây cầu tầng 2 nối thẳng Tòa 3 <-> Tòa 4.
//   - ATK Spawn: cổng chính (đường Lựng Xanh, phía Đông). DEF Spawn: sau Tòa 5 (phía Tây).
//   - Bãi xe ở cổng (campusCars.js) che tầm nhìn từ sân vào ATK Spawn.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadBakedLight } from './campusLight.js';
import { photoTex, growShrubs, growCycad, growCone, dressBridge, dressGym, dressElevator, paintCourts } from './campusDetails.js';
import { CampusMaterials, Batcher, buildSkyVisibility, canvasTex, textTex, makeRng, LOW_END } from './campusKit.js';
import {
  buildSky, buildTown, parkVehicles, buildTraffic, buildLife, growTree, HORIZON, SUN_DIR,
} from './campusWorld.js';
import { buildParkedCars } from './campusCars.js';

export const CAMPUS_BOUNDS = { minX: -68, maxX: 74, minZ: -54, maxZ: 54 };
export const CAMPUS_SPAWNS = {
  atk: { x: 69, y: 0, z: -4, yaw: Math.PI / 2 },   // Cổng chính nhìn vào sân trường (-X)
  def: { x: -60.6, y: 0, z: -16, yaw: Math.PI },   // Sau Tòa 5, nhìn dọc sân Tây (+Z)
};

const FLOOR_H = 3.6;
const BASE_H = 0.88; // Độ cao lớp móng/đế dưới cùng (ngang đúng mặt sân khấu Tòa 2 & Tòa 3)
const SLAB_T = 0.35;
const RAIL_H = 1.05;

export function buildUongBiCampus(scene, { renderer = null } = {}) {
  const group = new THREE.Group();
  // Khối khuôn (ẩn): chặn đạn, chặn chớp sáng. Hình nhìn thấy được gom riêng trong Batcher.
  const frame = new THREE.Group();
  frame.visible = false;
  group.add(frame);
  const solids = [];     // Mesh cho raycast đạn & decal
  const colliders = [];  // AABB { minX, maxX, minY, maxY, minZ, maxZ }
  const ramps = [];      // Cầu thang dốc { minX, maxX, minZ, maxZ, axis, fromCoord, toCoord, y0, y1 }
  const minimapItems = [];

  const M = new CampusMaterials();
  const T = M.tex;
  const B = new Batcher();
  const plasterBump = photoTex('vua', { noi: true });
  plasterBump.repeat.set(2.5, 2.5);
  const plaster = (color, rough = 0.86) => M.std({ color, map: T.plaster, normalMap: plasterBump, meters: 4, rough });

  // ---------------- Bảng vật liệu theo ảnh thật: tường vàng kem, chỉ vàng nghệ, mái tôn đỏ hồng ----------------
  const matWall = plaster(0xffeebc);
  const matWallTrim = plaster(0xfff8e2);
  const matGold = plaster(0xf2b526, 0.7);
  const matCeiling = plaster(0xfdf8ea, 0.95);
  const matBlueBase = plaster(0x3f79b5);
  const matTile = M.std({ map: T.tile, meters: 3.2, rough: 0.34, env: 0.35 });
  const matSlab = { top: matTile, bottom: matCeiling, side: matWall };
  const matConcrete = M.std({ map: T.concrete, meters: 5, rough: 0.95 });
  const matGranite = M.std({ color: 0xa9a6a3, map: T.granite, meters: 1.4, rough: 0.5, env: 0.25 });
  const matGraniteDark = M.std({ color: 0x5a5f68, map: T.granite, meters: 1.2, rough: 0.35, env: 0.4 });
  const matGraniteBrown = M.std({ color: 0x9a7358, map: T.granite, meters: 1.2, rough: 0.4, env: 0.35 });
  const matStair = M.std({ color: 0xd2cdc6, map: T.granite, meters: 1.6, rough: 0.55, env: 0.15 });
  // Bề mặt dựng bằng Blender (docs/ban-giao/cong-cu/blender/be-mat-truong.py)
  const roofPhoto = { map: photoTex('ton', { fallback: T.metalRoof }), normalMap: photoTex('ton', { noi: true }), meters: 1.2 };
  const matRoof = M.std({ color: 0xb23a40, ...roofPhoto, rough: 0.55, metal: 0.05, env: 0.25 });
  const matRoofGym = M.std({ color: 0x6fa096, ...roofPhoto, rough: 0.5, metal: 0.1, env: 0.35, side: THREE.DoubleSide });
  const matRoofTeal = M.std({ color: 0x2f8784, map: T.metalRoof, meters: 1.2, rough: 0.45, metal: 0.15, env: 0.35, side: THREE.DoubleSide });
  const matRoofBlue = M.std({ color: 0x3f7fd6, map: T.metalRoof, meters: 1.2, rough: 0.45, metal: 0.15, env: 0.35 });
  const matGlass = M.std({ color: 0x34454f, rough: 0.07, metal: 0.4, env: 1.25 });
  const matFrameWhite = M.std({ color: 0xf5f5f0, rough: 0.5 });
  // Kính cửa sổ: 8 kiểu trong một ảnh (rèm kéo hé, trong lớp tối, đèn trong phòng), hàng dưới cho cửa lớn, hàng trên cho ô thoáng
  const matPane = M.std({
    rough: 0.09, metal: 0.25, env: 1.0,
    map: canvasTex(1024, 384, (g) => {
      const rng = makeRng(505);
      for (let i = 0; i < 8; i++) {
        const x = i * 128;
        for (const [y, h] of [[0, 256], [256, 128]]) {
          const grd = g.createLinearGradient(0, y, 0, y + h);
          grd.addColorStop(0, ['#51616b', '#6b7a82', '#475660', '#5c6d78'][i % 4]);
          grd.addColorStop(1, ['#2a343b', '#3a464e', '#262f36', '#343f47'][i % 4]);
          g.fillStyle = grd;
          g.fillRect(x, y, 128, h);
          const cover = [0.42, 0, 0.7, 0.25, 0, 1, 0.5, 0][i];
          if (cover) {
            // Rèm vải kem xếp nếp
            for (let c = 0; c < 128 * cover; c += 9) {
              const v = 150 + ((rng() * 42) | 0);
              g.fillStyle = `rgba(${v + 8},${v},${v - 22},0.82)`;
              g.fillRect(i % 2 ? x + 128 - c - 9 : x + c, y, 9, h);
            }
          }
          g.fillStyle = 'rgba(210,230,245,0.13)';
          g.beginPath(); g.moveTo(x + 20, y + h); g.lineTo(x + 74, y); g.lineTo(x + 104, y); g.lineTo(x + 50, y + h); g.fill();
        }
      }
    }, { repeat: false }),
  });
  const paneUv = (seed, tall) => {
    const i = Math.abs(Math.round(seed * 13.7)) % 8;
    const [u0, u1] = [(i + 0.03) / 8, (i + 0.97) / 8];
    const [v0, v1] = tall ? [0.345, 0.99] : [0.01, 0.325];
    return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  };
  const matFrameDark = M.std({ color: 0x3a342f, rough: 0.5, metal: 0.2 });
  const matDoorDark = M.std({ color: 0x4a4038, rough: 0.6 });
  const matSteel = M.std({ color: 0x33485c, rough: 0.5, metal: 0.35, env: 0.4 });
  const matBridgeSteel = M.std({ color: 0x4d5a68, rough: 0.45, metal: 0.35, env: 0.5 });
  const matRail = M.std({ color: 0x8d98a4, rough: 0.4, metal: 0.4, env: 0.6 });
  const matChrome = M.std({ color: 0xe8edf2, rough: 0.16, metal: 0.9, env: 1.3 });
  const matFence = M.std({ color: 0x1f6652, rough: 0.5, metal: 0.25, env: 0.3 });
  const matPoly = M.std({ color: 0xc4e2e8, transparent: true, opacity: 0.4, rough: 0.2, env: 0.5, side: THREE.DoubleSide, depthWrite: false });
  matPoly.userData.noShadow = true;
  const matLamp = M.std({ color: 0xffffff, emissive: 0xfff3d0, emissiveIntensity: 0.9, rough: 0.4 });
  const matCrate = M.std({ map: T.crate, rough: 0.85 });
  const matAsphalt = M.std({ color: 0xe4e4e6, map: photoTex('nhua', { fallback: T.asphalt }), normalMap: photoTex('nhua', { noi: true }), meters: 2.4, rough: 0.92 });
  matAsphalt.color.multiplyScalar(1.7); // nhựa đường cũ bạc màu
  const matPaver = M.std({ map: photoTex('gach', { fallback: T.paver }), normalMap: photoTex('gach', { noi: true }), meters: 6, rough: 0.82 });
  const matSidewalk = M.std({ map: T.sidewalk, meters: 3.2, rough: 0.85 });
  const matSoil = M.std({ color: 0x6d5642, map: T.concrete, meters: 1.2, rough: 1 });
  const matGrass = M.std({ color: 0xc4c8b0, map: T.grass, meters: 5, rough: 1 });
  const matLine = (color) => {
    const m = M.std({ color, rough: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    m.userData.noShadow = true;
    return m;
  };
  const matWhiteLine = matLine(0xeeeeea);
  const matYellowLine = matLine(0xf3bb1c);
  const matRed = M.std({ color: 0xc4202a, rough: 0.8 });
  const matCarpet = M.std({ color: 0xb81f28, map: T.plaster, meters: 1.1, rough: 0.98 });
  const matSlot = M.std({ color: 0x9c8858, rough: 0.95 });
  const matBlack = M.std({ color: 0x1b1c20, rough: 0.65 });
  const matGoldMetal = M.std({ color: 0xf6c343, rough: 0.35, metal: 0.5, env: 0.7 });
  const matBoard = M.std({ color: 0x1f5a46, rough: 0.75 });
  const matWood = M.std({ color: 0x9a6a3c, rough: 0.7 });
  const cloth = (tex) => {
    const m = M.std({ map: tex, rough: 0.75, side: THREE.DoubleSide, fx: 'cloth' });
    m.userData.sway = true;
    m.userData.noShadow = true;
    return m;
  };
  const starPath = (g, cx, cy, r) => {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 ? r * 0.382 : r;
      g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    g.closePath();
    g.fill();
  };
  const matFlag = cloth(canvasTex(384, 256, (g, w, h) => {
    g.fillStyle = '#da251d';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffe300';
    starPath(g, w / 2, h / 2, h * 0.3);
  }, { repeat: false }));
  const matPennant = cloth(canvasTex(16, 16, (g) => { g.fillStyle = '#d8231f'; g.fillRect(0, 0, 16, 16); }));

  // Vật liệu cây cối
  const foliage = (map) => {
    const m = M.std({ map, rough: 0.8, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, alphaToCoverage: true, fx: 'leaf' });
    m.userData.sway = true;
    return m;
  };
  const barkPhoto = { map: photoTex('vo', { fallback: T.bark }), normalMap: photoTex('vo', { noi: true }) };
  const plants = {
    leaf: foliage(photoTex('la', { fallback: T.leaf, repeat: false })),
    palm: foliage(T.palm),
    bark: M.std({ ...barkPhoto, meters: 1.6, rough: 0.95 }),
    bui: foliage(photoTex('bui', { fallback: T.leaf, repeat: false })),
    tue: foliage(photoTex('tue', { fallback: T.palm, repeat: false })),
    tung: foliage(photoTex('tung', { fallback: T.leaf, repeat: false })),
    lime: M.std({ color: 0xd8d4c8, normalMap: barkPhoto.normalMap, meters: 1.6, rough: 0.95 }),
  };
  const town = {
    ...plants,
    house: M.std({ map: T.house, meters: 6.4, rough: 0.9, vertexColors: true }),
    townRoof: M.std({ map: T.metalRoof, meters: 1.6, rough: 0.75, vertexColors: true, side: THREE.DoubleSide }),
    plain: M.std({ rough: 0.8, vertexColors: true }),
    gloss: M.std({ rough: 0.25, metal: 0.2, env: 0.8, vertexColors: true }),
    canal: M.std({ color: 0x7f9488, rough: 0.1, env: 0.9, fx: 'water' }),
    stone: M.std({ color: 0xb5a78f, map: T.concrete, meters: 3, rough: 0.95 }),
    lane: M.std({ color: 0xd8d4ca, map: T.concrete, meters: 5, rough: 0.95 }),
  };

  // ---------------- Hàm dựng khối khuôn + hình ----------------
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const proxyMat = new THREE.MeshBasicMaterial();
  let liftY = 0; // Độ cao cộng thêm khi dựng các tòa nhà trên lớp đế
  const proxy = (geometry, setup, solid = true) => {
    const m = new THREE.Mesh(geometry, proxyMat);
    setup(m);
    frame.add(m);
    if (solid) solids.push(m);
    return m;
  };
  /**
   * collide: chặn người chơi; raycast: chặn đạn. mat = null -> chỉ có khối khuôn, hình vẽ riêng.
   * Đây là nguồn DUY NHẤT của khuôn map: sửa kích thước ở đây thì hình và va chạm đổi cùng nhau.
   */
  const addBox = (w, h, d, mat, x, y0, z, collide = true, raycast = true, opt = undefined) => {
    const y = y0 + liftY;
    if (mat) B.box(mat, w, h, d, x, y, z, opt);
    if (raycast) proxy(unitBox, (m) => { m.scale.set(w, h, d); m.position.set(x, y, z); m.userData.mat = mat; }); // mat: cho công cụ nướng ánh sáng
    if (collide) {
      colliders.push({
        minX: x - w / 2, maxX: x + w / 2,
        minY: y - h / 2, maxY: y + h / 2,
        minZ: z - d / 2, maxZ: z + d / 2,
      });
    }
  };
  // Chi tiết chỉ để nhìn
  const deco = (w, h, d, mat, x, y, z, opt) => B.box(mat, w, h, d, x, y, z, opt);
  // Màn che chỉ chặn chớp sáng (tán cây), không chặn đạn
  const addVeil = (r, x, y, z) => proxy(new THREE.DodecahedronGeometry(r, 1), (m) => m.position.set(x, y, z), false);

  const signCache = new Map();
  const signMat = (key, make, opt) => {
    if (!signCache.has(key)) signCache.set(key, M.sign(make(), opt));
    return signCache.get(key);
  };
  const addSign = (text, style, w, h, x, y, z, yaw) => {
    const ch = style.h || 160;
    const mat = signMat(`${text}|${style.bg}|${w}`, () => textTex(text, { ...style, h: ch, w: Math.min(4096, Math.round((ch * w) / h)) }), style.mat);
    B.plane(mat, w, h, x, y, z, yaw);
  };
  const SLOGAN_BLUE = { bg: '#1673bd', fg: '#ffffff', border: '#bfe6ff', borderW: 0.05, size: 0.58, h: 160 };
  const SLOGAN_BLUE_YELLOW = { ...SLOGAN_BLUE, fg: '#ffe95c' };
  const SLOGAN_RED = { bg: '#c01f26', fg: '#ffe34d', size: 0.6, h: 112 };

  // ---------------- Nền đất, sân trường & đường Lựng Xanh ----------------
  const flat = (w, d) => (m) => { m.geometry = new THREE.PlaneGeometry(w, d); m.rotation.x = -Math.PI / 2; };
  proxy(unitBox, (m) => { flat(240, 200)(m); m.position.set(0, -0.05, 0); });
  proxy(unitBox, (m) => { flat(126, 106)(m); m.position.set(-5, 0, 0); });
  proxy(unitBox, (m) => { flat(20, 140)(m); m.position.set(70, 0.01, 0); });

  const gateX = 57;
  const gateZ = -4;
  B.chunk = 'ground';
  // Sân chia thành các mảng không chồng nhau (tránh nhấp nháy)
  B.floor(matConcrete, -68, gateX, -54, -31.3);
  B.floor(matConcrete, -68, -35, -31.3, 54);
  B.floor(matPaver, -35, 40, -31.3, 11.8);
  B.floor(matAsphalt, 40, gateX, -31.3, 11.8);
  B.floor(matAsphalt, -35, gateX, 11.8, 54);
  B.floor(matAsphalt, gateX, 84, -160, 160, 0.01);
  B.floor(matGrass, -200, -68, -160, 160, -0.02);
  B.floor(matGrass, -68, gateX, -160, -54, -0.02);
  B.floor(matGrass, -68, gateX, 54, 160, -0.02);
  B.floor(town.lane, 84, 220, -160, 160, 0);
  // Bó vỉa giữa sân gạch và đường nhựa trong trường
  for (const [z0, z1] of [[-31.3, -13], [5, 11.8]]) deco(0.22, 0.09, z1 - z0, matGranite, 40, 0.045, (z0 + z1) / 2);

  // Vỉa hè lát gạch trắng chạy dọc mặt tiền phía Đông (chừa lối lái xe vào cổng chính)
  addBox(4.2, 0.14, 41, matSidewalk, gateX + 2.4, 0.07, -31.5, false, true);
  addBox(4.2, 0.14, 49, matSidewalk, gateX + 2.4, 0.07, 27.5, false, true);
  deco(0.2, 0.17, 41, matGranite, gateX + 4.45, 0.085, -31.5);
  deco(0.2, 0.17, 49, matGranite, gateX + 4.45, 0.085, 27.5);
  deco(2.6, 0.16, 300, matSidewalk, 82.8, 0.08, 0);
  deco(0.2, 0.19, 300, matGranite, 81.5, 0.095, 0);

  // Vạch kẻ đường
  const line = (mat, x0, x1, z0, z1, y = 0.012) => B.floor(mat, x0, x1, z0, z1, y);
  for (let z = -148; z <= 148; z += 8) line(matWhiteLine, 68.9, 69.1, z - 1.9, z + 1.9);
  line(matWhiteLine, 74.7, 74.85, -150, 150);
  for (const cz of [gateZ - 11.5, gateZ + 11.5]) {
    for (let i = -3; i <= 3; i++) line(matWhiteLine, 61.8, 74.2, cz + i * 0.95 - 0.27, cz + i * 0.95 + 0.27);
  }
  for (let i = 0; i < 7; i++) line(matYellowLine, 61.8, 67.4, 35.8 + i * 1.15, 36.25 + i * 1.15);
  // Ô đỗ xe, mũi tên và vạch vàng trên đường nhựa trong cổng (theo ảnh chụp từ trên cao)
  for (const z of [6.4, 9.0, 11.4]) line(matYellowLine, 41, 55.2, z - 0.06, z + 0.06);
  for (const px of [44, 48, 52]) for (const z of [6.4, 9.0]) line(matYellowLine, px - 0.06, px + 0.06, z - 0.5, z + 0.5);
  for (let i = 0; i < 7; i++) line(matYellowLine, 40.6, 42.6, -11.6 + i * 1.25, -11.2 + i * 1.25);
  const arrow = (ax, az, s) => {
    line(matWhiteLine, Math.min(ax, ax + s * 2.2), Math.max(ax, ax + s * 2.2), az - 0.09, az + 0.09);
    B.poly(matWhiteLine, [[ax + s * 2.2, 0.012, az - 0.34], [ax + s * 2.2, 0.012, az + 0.34], [ax + s * 3.3, 0.012, az]], [0, 1, 0]);
  };
  arrow(52, -6.2, -1);
  arrow(47, -1.8, 1);
  for (const [cz, s] of [[29, -1], [49.2, 1]]) arrow(38, cz, s);

  // ---------------- Cổng Trường THPT Uông Bí (vòm cổ điển, 4 cột tròn, bệ đá nâu, 2 nhà bảo vệ 2 bên) ----------------
  B.chunk = 'gate';
  // Bệ đá hoa cương nâu bậc tam cấp hai bên trụ cổng
  addBox(3.4, 1.35, 3.6, matGraniteBrown, gateX, 0.675, gateZ - 5.4);
  addBox(3.4, 1.35, 3.6, matGraniteBrown, gateX, 0.675, gateZ + 5.4);
  // Khối trụ cổng chính + cặp cột tròn đôi cổ điển mỗi bên
  addBox(2.4, 5.2, 2.8, matWallTrim, gateX, 3.95, gateZ - 5.4);
  addBox(2.4, 5.2, 2.8, matWallTrim, gateX, 3.95, gateZ + 5.4);
  for (const side of [-1, 1]) {
    const cz = gateZ + side * 5.4;
    for (let i = 0; i < 3; i++) deco(3.4 + 0.24 * (3 - i), 0.2, 3.6 + 0.24 * (3 - i), matGraniteBrown, gateX, 0.1 + i * 0.2, cz);
    deco(3.52, 0.12, 3.72, matGraniteBrown, gateX, 1.36, cz);
    for (const fx of [-1, 1]) for (const dz of [-0.95, 0.95]) {
      const cx = gateX + fx * 1.25;
      B.tube(matWallTrim, [cx, 1.6, cz + dz], [cx, 6.05, cz + dz], 0.47, 0.42, 18);
      deco(1.04, 0.2, 1.04, matWallTrim, cx, 1.5, cz + dz);
      B.tube(matWallTrim, [cx, 1.6, cz + dz], [cx, 1.72, cz + dz], 0.54, 0.54, 18);
      B.tube(matWallTrim, [cx, 5.95, cz + dz], [cx, 6.1, cz + dz], 0.5, 0.55, 18);
      deco(1.12, 0.16, 1.12, matWallTrim, cx, 6.17, cz + dz);
    }
    // Nhà bảo vệ nhỏ 2 bên cổng có cửa vòm kính tối màu
    const gz = gateZ + side * 8.1;
    addBox(2.6, 1.1, 2.4, matGraniteBrown, gateX, 0.55, gz);
    addBox(2.5, 2.7, 2.3, matWallTrim, gateX, 2.45, gz);
    addBox(2.8, 0.32, 2.6, matWallTrim, gateX, 3.95, gz, false);
    deco(3.0, 0.1, 2.8, matGold, gateX, 3.8, gz);
    deco(2.5, 0.5, 2.3, matWallTrim, gateX, 4.3, gz);
    for (const fx of [-1, 1]) {
      const wx = gateX + fx * 1.26;
      deco(0.08, 1.5, 1.14, matWallTrim, wx, 2.05, gz);
      deco(0.12, 1.42, 1.0, matGlass, wx, 2.05, gz);
      deco(0.16, 1.42, 0.05, matFrameDark, wx, 2.05, gz);
      deco(0.16, 0.05, 1.0, matFrameDark, wx, 2.3, gz);
      for (const [r, off, mt] of [[0.6, 0.045, matWallTrim], [0.5, 0.065, matGlass]]) {
        const pts = [];
        for (let i = 0; i <= 14; i++) pts.push([wx + fx * off, 2.76 + Math.sin((i / 14) * Math.PI) * r, gz + Math.cos((i / 14) * Math.PI) * r]);
        B.poly(mt, pts, [fx, 0, 0]);
      }
    }
  }
  // Trán cổng trên + phào chỉ
  addBox(3.0, 2.0, 15.2, matWallTrim, gateX, 7.25, gateZ);
  addBox(3.5, 0.45, 16.0, matWallTrim, gateX, 8.45, gateZ, false);
  deco(3.24, 0.16, 15.6, matWallTrim, gateX, 8.15, gateZ);
  deco(3.3, 0.14, 15.7, matWallTrim, gateX, 6.32, gateZ);
  for (const fx of [-1, 1]) deco(0.24, 0.4, 16.2, matWallTrim, gateX + fx * 1.72, 8.86, gateZ);
  for (const fz of [-1, 1]) deco(3.68, 0.4, 0.24, matWallTrim, gateX, 8.86, gateZ + fz * 7.98);
  // Vòm cong thật của lối vào (khối khuôn 2 góc vòm giữ nguyên)
  for (const side of [-1, 1]) {
    addBox(2.4, 1.2, 1.9, null, gateX, 5.9, gateZ + side * 3.4, false);
    addBox(2.4, 0.65, 2.8, null, gateX, 6.25, gateZ + side * 2.2, false);
  }
  {
    const n = 28;
    const arch = (r) => Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n) * Math.PI;
      return [gateZ - Math.cos(a) * r, 4.45 + Math.sin(a) * 1.72 * (r / 4)];
    });
    const inner = arch(4.0);
    const outer = arch(4.36);
    for (let i = 0; i < n; i++) {
      const [z0, y0] = inner[i];
      const [z1, y1] = inner[i + 1];
      B.poly(matWallTrim, [[gateX - 1.2, y0, z0], [gateX + 1.2, y0, z0], [gateX + 1.2, y1, z1], [gateX - 1.2, y1, z1]], [0, -1, (gateZ - z0 - z1 + gateZ) * 0.3]);
      for (const fx of [-1, 1]) {
        const x1 = gateX + fx * 1.2;
        const x2 = gateX + fx * 1.27;
        B.poly(matWallTrim, [[x1, y0, z0], [x1, y1, z1], [x1, 6.4, z1], [x1, 6.4, z0]], [fx, 0, 0]);
        // Gờ nổi viền vòm
        B.poly(matWallTrim, [[x2, y0, z0], [x2, y1, z1], [x2, outer[i + 1][1], outer[i + 1][0]], [x2, outer[i][1], outer[i][0]]], [fx, 0, 0]);
      }
    }
  }
  // Cổng xếp inox-đỏ mở gọn sang bên phải lối vào
  addBox(0.35, 1.9, 2.2, M.std({
    rough: 0.45, metal: 0.3, env: 0.5,
    map: canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#5b2025';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 9; i++) {
        g.fillStyle = i % 2 ? '#c62a30' : '#d9dde2';
        g.fillRect((i * w) / 9 + 6, 6, w / 9 - 12, h - 12);
      }
      g.strokeStyle = '#e3b63d';
      g.lineWidth = 6;
      for (let y = 30; y < h; y += 62) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    }, { repeat: false }),
  }), gateX - 0.6, 0.95, gateZ - 2.9, true, true, { uv01: true });
  // Chữ nổi màu đỏ "TRƯỜNG TRUNG HỌC PHỔ THÔNG UÔNG BÍ"
  const gateSign = { fg: '#c4161c', size: 0.66, h: 220, weight: 900, mat: { transparent: true, glow: 0.05 } };
  for (const fx of [-1, 1]) addSign('TRƯỜNG TRUNG HỌC PHỔ THÔNG UÔNG BÍ', gateSign, 12.6, 1.05, gateX + fx * 1.52, 7.25, gateZ, fx * Math.PI / 2);

  // ---------------- Hàng rào bao quanh cả trường (chân xanh + tường vàng + trụ đèn + song sắt xanh + hoa mai) ----------------
  const matGlobe = M.std({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.25, rough: 0.2, env: 0.5 });
  const globeGeo = new THREE.SphereGeometry(0.17, 12, 8);
  const mat4 = new THREE.Matrix4();
  const addFencePillar = (px, pz, front = false) => {
    addBox(0.62, 2.9, 0.62, matWall, px, 1.45, pz, false, true);
    deco(0.7, 2.86, 0.12, matGold, px, 1.43, pz);
    deco(0.12, 2.86, 0.7, matGold, px, 1.43, pz);
    deco(0.8, 0.12, 0.8, matGold, px, 2.94, pz);
    deco(0.68, 0.1, 0.68, matWallTrim, px, 3.04, pz);
    if (!front) return;
    // Đèn cầu trong lồng sắt xanh trên đầu trụ
    B.geo(matGlobe, globeGeo, mat4.makeTranslation(px, 3.34, pz));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) deco(0.035, 0.42, 0.035, matFence, px + sx * 0.21, 3.3, pz + sz * 0.21);
    for (const y of [3.12, 3.5]) {
      for (const s of [-1, 1]) {
        deco(0.45, 0.035, 0.035, matFence, px, y, pz + s * 0.21);
        deco(0.035, 0.035, 0.45, matFence, px + s * 0.21, y, pz);
      }
    }
  };
  // Hoa mai vàng 5 cánh gắn trên song rào mặt tiền
  const addBlossom = (x, y, z) => {
    for (const fx of [-1, 1]) {
      const px = x + fx * 0.05;
      for (let i = 0; i < 5; i++) {
        const a = Math.PI / 2 + (i * Math.PI * 2) / 5;
        const cy = y + Math.sin(a) * 0.2;
        const cz = z + Math.cos(a) * 0.2;
        const pts = Array.from({ length: 10 }, (_, k) => [px, cy + Math.sin(k * 0.6283) * 0.165, cz + Math.cos(k * 0.6283) * 0.165]);
        B.poly(matGold, pts, [fx, 0, 0]);
      }
      B.poly(matRed, Array.from({ length: 8 }, (_, k) => [px + fx * 0.012, y + Math.sin(k * 0.785) * 0.07, z + Math.cos(k * 0.785) * 0.07]), [fx, 0, 0]);
    }
  };
  const addCampusFence = (axis, fixedCoord, cStart, cEnd, front = false) => {
    const lo = Math.min(cStart, cEnd);
    const hi = Math.max(cStart, cEnd);
    const totalLen = hi - lo;
    const mid = (lo + hi) / 2;
    const isZ = axis === 'z';
    const px = isZ ? fixedCoord : mid;
    const pz = isZ ? mid : fixedCoord;
    const sx = (w, d) => (isZ ? w : d);
    const sz = (w, d) => (isZ ? d : w);

    // Khối va chạm liền mạch (chặn người chơi nhảy/đi qua hàng rào)
    if (isZ) {
      colliders.push({ minX: fixedCoord - 0.35, maxX: fixedCoord + 0.35, minY: 0, maxY: 2.9, minZ: lo, maxZ: hi });
    } else {
      colliders.push({ minX: lo, maxX: hi, minY: 0, maxY: 2.9, minZ: fixedCoord - 0.35, maxZ: fixedCoord + 0.35 });
    }

    // Chân tường sơn xanh + phần tường vàng kem + viền chỉ vàng đậm
    addBox(sx(0.45, totalLen), 0.68, sz(0.45, totalLen), front ? matBlueBase : matWallTrim, px, 0.34, pz, false, true);
    addBox(sx(0.42, totalLen), 0.62, sz(0.42, totalLen), matWall, px, 0.99, pz, false, true);
    deco(sx(0.48, totalLen), 0.1, sz(0.48, totalLen), matGold, px, 0.72, pz);
    deco(sx(0.5, totalLen), 0.1, sz(0.5, totalLen), matGold, px, 1.32, pz);
    // Song sắt: 2 thanh ngang + song dọc đầu nhọn nhìn xuyên qua được
    for (const y of [2.56, 1.52]) deco(sx(0.06, totalLen), 0.06, sz(0.06, totalLen), matFence, px, y, pz);
    for (let c = lo; c <= hi; c += 0.24) {
      const bx = isZ ? fixedCoord : c;
      const bz = isZ ? c : fixedCoord;
      deco(0.034, 1.36, 0.034, matFence, bx, 2.02, bz, { skip: 'tb' });
      B.tube(matFence, [bx, 2.7, bz], [bx, 2.86, bz], 0.04, 0.002, 4);
    }
    for (let c = lo; c <= hi; c += 4.8) {
      addFencePillar(isZ ? fixedCoord : c, isZ ? c : fixedCoord, front);
      if (front && c + 2.4 < hi) addBlossom(fixedCoord, 2.05, c + 2.4);
      if (front) {
        // Cờ đỏ cắm nghiêng ngoài hàng rào
        B.tube(matChrome, [fixedCoord + 0.36, 2.2, c], [fixedCoord + 0.95, 4.1, c], 0.018, 0.014, 5);
        B.flag(matPennant, fixedCoord + 0.95, 4.1, c, 0.3, -0.954, 0.8, 0.55, 6);
      }
    }
  };
  // Mặt Đông (cổng chính)
  addCampusFence('z', gateX, -52, gateZ - 9.4, true);
  addCampusFence('z', gateX, gateZ + 9.4, 52, true);

  // Hàng cây tùng tháp nhỏ trồng đều dọc vỉa hè trắng ngoài cổng (ATK Spawn)
  let n = 0;
  for (let z = -46; z <= 48; z += 7.2) {
    if (z > gateZ - 11 && z < gateZ + 11) continue;
    deco(1.0, 0.06, 1.0, matGranite, gateX + 3.6, 0.16, z);
    growCone(B, plants, gateX + 3.6, 0.16, z, 1.85, 0.6, ++n);
  }

  // Hàng 4 ghế đá đặt sát tường rào ngay phía Nam cổng chính (giống ảnh 5)
  for (let i = 0; i < 4; i++) {
    const bz = gateZ + 10.6 + i * 2.1;
    addBox(0.65, 0.5, 1.6, null, gateX + 1.05, 0.38, bz, true, true);
    deco(0.66, 0.1, 1.64, matGranite, gateX + 1.05, 0.58, bz);
    for (const s of [-1, 1]) deco(0.5, 0.4, 0.2, matGraniteDark, gateX + 1.05, 0.34, bz + s * 0.52);
    deco(0.5, 0.38, 0.86, matGraniteDark, gateX + 0.98, 0.33, bz);
    deco(0.1, 0.45, 1.6, matGranite, gateX + 0.76, 0.85, bz);
  }

  // Tủ điện RMU-01 và trạm biến áp xám trên vỉa hè phía Bắc (trước Tòa 1 — làm cover đẹp cho ATK Spawn)
  const boxTex = canvasTex(512, 384, (g, w, h) => {
    g.fillStyle = '#b9b9ac';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(60,60,52,0.75)';
    g.lineWidth = 5;
    g.strokeRect(14, 14, w / 2 - 20, h - 28);
    g.strokeRect(w / 2 + 6, 14, w / 2 - 20, h - 28);
    g.fillStyle = 'rgba(60,60,52,0.7)';
    for (let k = 0; k < 7; k++) { g.fillRect(50, h - 120 + k * 12, 150, 5); g.fillRect(w / 2 + 50, h - 120 + k * 12, 150, 5); }
    g.fillStyle = '#ffd21f';
    g.beginPath(); g.moveTo(128, 60); g.lineTo(176, 140); g.lineTo(80, 140); g.fill();
    g.fillStyle = '#1b1b1b';
    g.beginPath(); g.moveTo(132, 78); g.lineTo(116, 108); g.lineTo(128, 108); g.lineTo(122, 132); g.lineTo(142, 100); g.lineTo(130, 100); g.fill();
    g.fillStyle = '#f4f4f4';
    g.fillRect(w / 2 + 60, 60, 140, 60);
    g.fillStyle = '#c0151b';
    g.font = '800 34px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText('RMU-01', w / 2 + 130, 102);
  }, { repeat: false });
  const matElectric = { side: M.std({ map: boxTex, rough: 0.7, metal: 0.1 }), top: matConcrete, bottom: matConcrete };
  addBox(1.5, 1.75, 2.6, matElectric, gateX + 2.3, 0.95, -35.5, true, true, { uv01: true });
  addBox(1.25, 3.8, 1.35, matConcrete, gateX + 2.3, 1.98, -41.5, true, true);
  addBox(1.85, 0.9, 1.85, matElectric, gateX + 2.3, 4.15, -41.5, false, true, { uv01: true });

  // Hàng rào Bắc, Nam, Tây đồng bộ giống mặt trước + 4 trụ góc
  B.chunk = 'fenceN';
  addCampusFence('x', -52, -66, gateX);
  B.chunk = 'fenceS';
  addCampusFence('x', 52, -66, gateX);
  B.chunk = 'fenceW';
  addCampusFence('z', -66, -52, 52);
  addFencePillar(-66, -52);
  addFencePillar(-66, 52);
  addFencePillar(gateX, -52);
  addFencePillar(gateX, 52);

  // ---------------- Hàm dựng cầu thang (lên tầng 2 mượt mà) ----------------
  const addStaircase = (x, z, width, length, axis, dirSign, openSide) => {
    // axis: 'x' hoặc 'z'; dirSign: +1 đi lên theo +axis, -1 đi lên theo -axis; openSide: phía có tay vịn
    const steps = 12;
    const stepH = FLOOR_H / steps;
    const stepRun = length / steps;
    const at = (o, y, s) => (axis === 'x' ? [x + o * dirSign, y + liftY, z + s] : [x + s, y + liftY, z + o * dirSign]);
    for (let i = 0; i < steps; i++) {
      const h = (i + 1) * stepH;
      const offset = -length / 2 + (i + 0.5) * stepRun;
      const sx = axis === 'x' ? x + offset * dirSign : x;
      const sz = axis === 'z' ? z + offset * dirSign : z;
      const sw = axis === 'x' ? stepRun + 0.05 : width;
      const sd = axis === 'z' ? stepRun + 0.05 : width;
      // Chỉ vẽ hình & raycast đạn, còn va chạm di chuyển dùng ramp mượt bên dưới
      addBox(sw, h, sd, { top: matStair, side: matCeiling }, sx, h / 2, sz, false, true);
      // Mũi bậc sẫm màu
      const nose = at(offset - stepRun / 2 - 0.01, h - 0.03, 0);
      deco(axis === 'x' ? 0.04 : width, 0.06, axis === 'z' ? 0.04 : width, matGraniteDark, ...nose);
      const post = at(offset, h, openSide * (width / 2 - 0.06));
      B.tube(matChrome, post, [post[0], post[1] + 0.86, post[2]], 0.018, 0.018, 5);
    }
    const s = openSide * (width / 2 - 0.06);
    B.tube(matWood, at(-length / 2 + 0.2, 1.1, s), at(length / 2 - 0.1, FLOOR_H + 0.92, s), 0.045, 0.045, 8);
    const minX = x - (axis === 'x' ? length / 2 : width / 2);
    const maxX = x + (axis === 'x' ? length / 2 : width / 2);
    const minZ = z - (axis === 'z' ? length / 2 : width / 2);
    const maxZ = z + (axis === 'z' ? length / 2 : width / 2);
    ramps.push({
      minX, maxX, minZ, maxZ,
      axis,
      fromCoord: axis === 'x' ? (dirSign > 0 ? minX : maxX) : (dirSign > 0 ? minZ : maxZ),
      toCoord: axis === 'x' ? (dirSign > 0 ? maxX : minX) : (dirSign > 0 ? maxZ : minZ),
      y0: liftY,
      y1: FLOOR_H + liftY,
    });
  };

  // Bảng tên lớp gom chung 1 texture
  const PLATE_COLS = 8;
  const PLATE_ROWS = 24;
  const plateCodes = [];
  const plateCanvas = document.createElement('canvas');
  plateCanvas.width = PLATE_COLS * 128;
  plateCanvas.height = PLATE_ROWS * 64;
  const plateG = plateCanvas.getContext('2d');
  const plateTex = new THREE.CanvasTexture(plateCanvas);
  plateTex.colorSpace = THREE.SRGBColorSpace;
  plateTex.anisotropy = 8;
  const matPlate = M.sign(plateTex, { glow: 0.18 });
  const plateRect = (code) => {
    let i = plateCodes.indexOf(code);
    if (i < 0) {
      i = plateCodes.push(code) - 1;
      const px = (i % PLATE_COLS) * 128;
      const py = Math.floor(i / PLATE_COLS) * 64;
      plateG.fillStyle = '#c1272d';
      plateG.fillRect(px, py, 128, 64);
      plateG.fillStyle = '#17233f';
      plateG.fillRect(px + 5, py + 5, 118, 54);
      plateG.fillStyle = '#ffffff';
      plateG.font = '800 36px "Segoe UI", system-ui, sans-serif';
      plateG.textAlign = 'center';
      plateG.textBaseline = 'middle';
      plateG.fillText(code, px + 64, py + 34);
    }
    const c = i % PLATE_COLS;
    const r = Math.floor(i / PLATE_COLS);
    return [c / PLATE_COLS, 1 - (r + 1) / PLATE_ROWS, (c + 1) / PLATE_COLS, 1 - r / PLATE_ROWS];
  };

  // Bảng tin hành lang (3 mẫu)
  const boardMats = [0, 1, 2].map((k) => M.sign(canvasTex(384, 256, (g, w, h) => {
    const rng = makeRng(60 + k);
    g.fillStyle = '#8a5a32';
    g.fillRect(0, 0, w, h);
    g.fillStyle = ['#2f6f56', '#2c5c8f', '#a8743f'][k];
    g.fillRect(9, 9, w - 18, h - 18);
    g.fillStyle = '#ffe95c';
    g.font = '800 26px "Segoe UI", system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(['BẢNG TIN', 'GÓC HỌC TẬP', 'ĐOÀN THANH NIÊN'][k], w / 2, 42);
    for (let i = 0; i < 8; i++) {
      const x = 24 + (i % 4) * 88 + rng() * 6;
      const y = 60 + Math.floor(i / 4) * 92 + rng() * 6;
      g.fillStyle = ['#ffffff', '#fff7d8', '#ffe3e3', '#e4f1ff'][(rng() * 4) | 0];
      g.fillRect(x, y, 70, 80);
      g.fillStyle = 'rgba(40,50,70,0.6)';
      for (let l = 0; l < 6; l++) g.fillRect(x + 8, y + 12 + l * 11, 30 + rng() * 24, 3);
      g.fillStyle = '#d02020';
      g.beginPath(); g.arc(x + 35, y + 3, 3.5, 0, 7); g.fill();
    }
  }, { repeat: false })));
  const chalkMat = M.sign(canvasTex(1024, 384, (g, w, h) => {
    g.fillStyle = '#9b6b3d';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#1d5442';
    g.fillRect(14, 14, w - 28, h - 28);
    g.fillStyle = 'rgba(255,255,255,0.05)';
    for (let i = 0; i < 12; i++) g.fillRect(60 + i * 74, 40 + (i % 4) * 60, 150, 46);
    g.fillStyle = 'rgba(245,250,240,0.9)';
    g.font = '600 40px "Segoe Script", "Comic Sans MS", cursive';
    g.textAlign = 'center';
    g.fillText('Thứ Ba, ngày 22 tháng 12', w / 2, 70);
    g.textAlign = 'left';
    g.fillText('x² − 5x + 6 = 0', 70, 160);
    g.fillText('Δ = b² − 4ac = 1', 70, 225);
    g.fillText('x₁ = 2 ; x₂ = 3', 70, 290);
    g.strokeStyle = 'rgba(245,250,240,0.85)';
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(620, 310); g.lineTo(930, 310); g.moveTo(690, 340); g.lineTo(690, 110); g.stroke();
    g.beginPath();
    for (let x = -80; x <= 130; x += 5) g.lineTo(770 + x, 290 - ((x + 80) * (x - 130)) / -75);
    g.stroke();
  }, { repeat: false }), { glow: 0.08 });

  const fanSpots = [];

  // Biển chữ khối nhà: vạch đỏ + nền xanh tím than + chữ trắng, viền trắng (giống ảnh)
  const blockSign = (code) => signMat(`block-${code}`, () => canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#d3242c';
    g.fillRect(10, 10, 34, h - 20);
    g.fillStyle = '#1b3f8f';
    g.fillRect(52, 10, w - 62, h - 20);
    g.fillStyle = '#ffffff';
    g.font = '900 190px "Segoe UI", system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(code, 52 + (w - 62) / 2, h / 2 + 10);
  }, { repeat: false }), { glow: 0.15 });

  // Huy hiệu trường trên trán mái Tòa 1
  const crestMat = signMat('crest', () => canvasTex(256, 256, (g, w) => {
    const c = w / 2;
    g.fillStyle = '#23508f'; g.beginPath(); g.arc(c, c, 124, 0, 7); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(c, c, 112, 0, 7); g.fill();
    g.fillStyle = '#23508f'; g.beginPath(); g.arc(c, c, 100, 0, 7); g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath(); g.moveTo(c - 60, 88); g.quadraticCurveTo(c - 26, 74, c, 96); g.quadraticCurveTo(c + 26, 74, c + 60, 88); g.lineTo(c + 60, 140); g.quadraticCurveTo(c + 26, 128, c, 150); g.quadraticCurveTo(c - 26, 128, c - 60, 140); g.fill();
    g.strokeStyle = '#ffffff';
    g.lineWidth = 9;
    for (const y of [168, 188]) {
      g.beginPath();
      for (let x = -56; x <= 56; x += 4) g.lineTo(c + x, y + Math.sin(x * 0.11) * 6);
      g.stroke();
    }
  }, { repeat: false }), { transparent: true, glow: 0.1 });

  // ---------------- "Mặc áo" cho tòa nhà: mọi chi tiết nhìn thấy, không ảnh hưởng va chạm ----------------
  // Hệ toạ độ riêng: u dọc theo tòa nhà, v hướng từ lưng nhà ra hành lang, y tính từ sàn tầng 1.
  const dressBuilding = ({
    id, x, z, L, D, floors, horiz, sign, corrW, midV, segCount, segLen, doorW, sideW, pillarCount, colW,
    gradePrefix, roofMat, gableRoof, goldColumns, blockCode, frontCode, backGap, frontGap, bridgeU, hasFireEscape, stairCut,
  }) => {
    const P = (u, y, v) => (horiz ? [x + u, BASE_H + y, z + sign * v] : [x + sign * v, BASE_H + y, z + u]);
    const O = (u, y, v) => (horiz ? [u, y, sign * v] : [sign * v, y, u]);
    const lb = (mat, du, h, dv, u, y, v, opt) => B.box(mat, horiz ? du : dv, h, horiz ? dv : du, ...P(u, y, v), opt);
    const lp = (mat, pts, out, opt) => B.poly(mat, pts.map((p) => P(...p)), O(...out), opt);
    const lt = (mat, a, b, r0, r1, seg) => B.tube(mat, P(...a), P(...b), r0, r1, seg);
    const yawF = horiz ? (sign > 0 ? 0 : Math.PI) : sign * Math.PI / 2;
    const lsign = (mat, w, h, u, y, v, back = false, opt) => B.plane(mat, w, h, ...P(u, y, v), yawF + (back ? Math.PI : 0), opt);
    const H = FLOOR_H;
    const F = D / 2;              // mặt ngoài phía hành lang
    const frontV = F - 0.2;
    const topY = floors * H;
    const colU = (i) => -L / 2 + 0.5 + (i * (L - 1)) / pillarCount;
    const nearBridge = (u, r) => Math.abs(u - bridgeU) < r;

    // Cửa sổ khung trắng nhiều cánh, ô thoáng phía trên, thanh chia ngang. face = +1 nhìn ra v+, -1 nhìn ra v-
    const win = (u, y, v, face, w, h, frameMat, bars = false, leaves = 2) => {
      lb(frameMat, w, h, 0.07, u, y, v);
      const pw = (w - 0.1) / leaves;
      for (let i = 0; i < leaves; i++) {
        const c = u - (w - 0.1) / 2 + (i + 0.5) * pw;
        const [gw, y0, y1] = [pw - 0.1, y - h * 0.45, y + h * 0.19];
        for (const [g0, g1] of [[y0, y1], [y + h * 0.25, y + h * 0.45]]) {
          const vv = v + face * 0.045;
          lp(matPane, [[c - gw / 2, g0, vv], [c + gw / 2, g0, vv], [c + gw / 2, g1, vv], [c - gw / 2, g1, vv]], [0, 0, face], { uvs: paneUv(u + c * 3 + y, g1 < y + h * 0.2) });
        }
        for (const k of [1, 2]) lb(frameMat, gw, 0.03, 0.1, c, y0 + ((y1 - y0) * k) / 3, v, { skip: 'tb' });
      }
      lb(matGranite, w + 0.2, 0.07, 0.2, u, y - h / 2 - 0.04, v + face * 0.05);
      if (bars) for (let k = 1; k < 8; k++) lb(matFrameWhite, 0.022, h * 0.9, 0.022, u - w / 2 + (k * w) / 8, y, v + face * 0.1, { skip: 'tb' });
    };
    // Cục nóng điều hoà trên giá sắt
    const airCon = (put, y) => {
      put(matFrameWhite, 0.84, 0.56, 0.3, 0, y, 0.22);
      put(matBlack, 0.4, 0.4, 0.02, -0.14, y, 0.375);
      put(matFrameWhite, 0.44, 0.03, 0.03, -0.14, y, 0.385);
      put(matFrameWhite, 0.03, 0.44, 0.03, -0.14, y, 0.385);
      for (const s of [-1, 1]) put(matSteel, 0.04, 0.04, 0.4, s * 0.3, y - 0.31, 0.2);
    };
    const ledge = { top: matGold, side: matGold, bottom: matWallTrim };
    const plain = id === 'b4'; // Tòa 4: cột thẳng trơn chạy suốt chiều cao, không vai vát (ảnh chụp 28/12)

    for (let f = 0; f < floors; f++) {
      const y = f * H;
      const playable = f < 2;
      const isTop = f === floors - 1;

      // --- Cột: chỉ vàng, đầu cột, vai vát góc như ảnh hành lang ---
      for (let i = 0; i <= pillarCount; i++) {
        const u = colU(i);
        if (plain) {
          if (i < pillarCount) {
            // Dầm thẳng dưới trần, mép dưới có phào
            const m = (u + colU(i + 1)) / 2;
            const w = colU(i + 1) - u - colW;
            lb(matWall, w, 0.34, 0.4, m, y + H - 0.5, frontV);
          }
        } else if (!goldColumns) lb(matGold, colW + 0.1, 0.16, colW + 0.1, u, y + H - 1.12, frontV);
        else lb(matWallTrim, colW + 0.12, 0.12, colW + 0.12, u, y + H - 1.12, frontV);
        if (!plain) lb(goldColumns ? matWallTrim : matGold, colW + 0.05, 0.05, colW + 0.05, u, y + 1.85, frontV);
        if (i === pillarCount) break;
        const a = u + colW / 2;
        const b = colU(i + 1) - colW / 2;
        const yb = y + H - 0.62; // đáy dầm
        const ys = y + H - 1.05; // chân vai vát
        const hw = Math.min(1.05, (b - a) * 0.24);
        if (!plain) lb(matWall, b - a, 0.3, 0.44, (a + b) / 2, yb + 0.15, frontV);
        for (const [e, s] of plain ? [] : [[a, 1], [b, -1]]) {
          for (const side of [-1, 1]) lp(matWall, [[e, ys, frontV + side * 0.22], [e + s * hw, yb, frontV + side * 0.22], [e, yb, frontV + side * 0.22]], [0, 0, side]);
          lp(matWall, [[e, ys, frontV - 0.22], [e, ys, frontV + 0.22], [e + s * hw, yb, frontV + 0.22], [e + s * hw, yb, frontV - 0.22]], [s, -1, 0]);
        }
        // Viền vàng chạy theo vòm vát (tầng trên cùng, đúng nét đặc trưng của trường)
        if (isTop && !plain) {
          const v = frontV + 0.235;
          const t = 0.1;
          lp(matGold, [[a, ys, v], [a + hw, yb, v], [a + hw, yb + t, v], [a, ys + t * 1.4, v]], [0, 0, 1]);
          lp(matGold, [[a + hw, yb, v], [b - hw, yb, v], [b - hw, yb + t, v], [a + hw, yb + t, v]], [0, 0, 1]);
          lp(matGold, [[b - hw, yb, v], [b, ys, v], [b, ys + t * 1.4, v], [b - hw, yb + t, v]], [0, 0, 1]);
        }
        // Lan can: khe thoáng trang trí + tay vịn inox
        if (f > 0) {
          const spans = f === 1 && frontGap ? [[a, Math.min(b, bridgeU - 2.85)], [Math.max(a, bridgeU + 2.85), b]] : [[a, b]];
          for (const [s0, s1] of spans) {
            if (s1 - s0 < 0.5) continue;
            const c = (s0 + s1) / 2;
            const w = s1 - s0;
            for (const k of w > 3 ? [-0.25, 0.25] : [0]) lb(matSlot, w * 0.22, 0.07, 0.275, c + k * w, y + 0.56, frontV);
            lt(matChrome, [s0, y + 1.08, frontV], [s1, y + 1.08, frontV], 0.04, 0.04, 8);
            const np = Math.max(1, Math.round(w / 1.6));
            for (let k = 0; k <= np; k++) {
              const pu = s0 + 0.12 + (k * (w - 0.24)) / np;
              lt(matChrome, [pu, y + 0.88, frontV], [pu, y + 1.08, frontV], 0.022, 0.022, 5);
            }
          }
        }
      }
      // Chỉ vàng quanh mép sàn mỗi tầng
      if (f > 0) {
        for (const s of [-1, 1]) lb(ledge, 0.26, 0.15, D + 0.4, s * (L / 2 + 0.1), y - 0.06, 0);
        const parts = f === 1 && frontGap ? [[-L / 2, bridgeU - 2.7], [bridgeU + 2.7, L / 2]] : [[-L / 2, L / 2]];
        for (const [u0, u1] of parts) {
          lb(matGold, u1 - u0, 0.09, 0.08, (u0 + u1) / 2, y - 0.1, F + 0.01);
          // Gờ vàng nhô ra dưới chân lan can
          if (plain) lb({ top: matGold, side: matGold, bottom: matWallTrim }, u1 - u0, 0.12, 0.3, (u0 + u1) / 2, y + 0.02, F + 0.12);
        }
        const bparts = f === 1 && backGap ? [[-L / 2, bridgeU - 3.8], [bridgeU + 3.8, L / 2]] : [[-L / 2, L / 2]];
        for (const [u0, u1] of bparts) lb(ledge, u1 - u0, 0.15, 0.26, (u0 + u1) / 2, y - 0.06, -F - 0.1);
      }

      // --- Dãy phòng học dọc hành lang ---
      const wallF = midV + 0.2; // mặt tường nhìn ra hành lang
      for (let i = 0; i < segCount; i++) {
        const su = -L / 2 + (i + 0.5) * segLen;
        const solidWall = horiz || !playable; // Tòa 5 tầng 1-2 có vách riêng
        if (solidWall) {
          // Khung cửa trắng
          for (const s of [-1, 1]) lb(matFrameWhite, 0.12, 2.76, 0.5, su + s * (doorW / 2 - 0.06), y + 1.38, midV);
          lb(matFrameWhite, doorW, 0.12, 0.5, su, y + 2.72, midV);
          for (const s of [-1, 1]) {
            // Tầng chơi được: cánh cửa mở áp sát tường trong lớp; tầng trên: cửa đóng
            const lu = playable ? su + s * (doorW / 2 + 0.64) : su + s * (doorW / 4 - 0.02);
            const lv = playable ? midV - 0.25 : wallF + 0.01;
            lb(matFrameWhite, doorW / 2 - 0.12, 2.6, 0.06, lu, y + 1.32, lv);
            for (const k of [-1, 1]) {
              lb(matGlass, 0.4, 1.35, 0.08, lu + k * 0.26, y + 1.78, lv);
              lb(matFrameWhite, 0.42, 0.72, 0.085, lu + k * 0.26, y + 0.5, lv);
            }
          }
          if (sideW > 2.4) {
            const wu = su + doorW / 2 + sideW / 2 + 0.35;
            win(wu, y + 1.75, wallF + 0.02, 1, 1.9, 1.55, matFrameWhite, true);
            if (playable) win(wu, y + 1.75, midV - 0.22, -1, 1.9, 1.55, matFrameWhite);
            const lu = su - doorW / 2 - sideW / 2 - 0.35;
            if ((i + f) % 2) {
              win(lu, y + 1.75, wallF + 0.02, 1, 1.9, 1.55, matFrameWhite, true);
              if (playable) win(lu, y + 1.75, midV - 0.22, -1, 1.9, 1.55, matFrameWhite);
            } else {
              lb(matWood, 1.98, 1.3, 0.05, lu, y + 1.75, wallF + 0.03);
              lsign(boardMats[(i + f * 2) % 3], 1.9, 1.22, lu, y + 1.75, wallF + 0.065);
            }
          }
          // Biển tên lớp nhô vuông góc ra hành lang
          const code = `${gradePrefix}${i + 1 + f * segCount}`;
          const pu = su - doorW / 2 - 0.2;
          const rect = plateRect(code);
          lb(matRed, 0.05, 0.38, 0.76, pu, y + 2.58, midV + 0.62);
          const pp = P(pu, y + 2.58, midV + 0.62);
          for (const s of [-1, 1]) {
            if (horiz) B.plane(matPlate, 0.72, 0.34, pp[0] + s * 0.03, pp[1], pp[2], s * Math.PI / 2, { uvRect: rect });
            else B.plane(matPlate, 0.72, 0.34, pp[0], pp[1], pp[2] + s * 0.03, s > 0 ? 0 : Math.PI, { uvRect: rect });
          }
        }
        // Chân tường ốp gạch sẫm + đèn ốp trần hành lang
        const lamp = P(su, y + H - SLAB_T - 0.03, F - corrW / 2);
        B.tube(matLamp, lamp, [lamp[0], lamp[1] - 0.09, lamp[2]], 0.24, 0.2, 14);
        B.poly(matLamp, Array.from({ length: 12 }, (_, k) => [lamp[0] + Math.cos(k * 0.5236) * 0.2, lamp[1] - 0.09, lamp[2] + Math.sin(k * 0.5236) * 0.2]), [0, -1, 0]);

        // Bên trong lớp học tầng 1-2: quạt trần, đèn tuýp, bảng đen, khẩu hiệu
        if (playable && horiz) {
          const roomV = (midV - 0.2 - F + 0.4) / 2 + 0.5;
          const ceil = y + H - SLAB_T;
          for (const k of [-0.27, 0.27]) {
            fanSpots.push(P(su + k * segLen, ceil - 0.42, roomV));
            lt(matFrameWhite, [su + k * segLen, ceil, roomV], [su + k * segLen, ceil - 0.42, roomV], 0.02, 0.02, 5);
            lb(matLamp, 1.25, 0.05, 0.09, su + k * segLen * 0.55, ceil - 0.05, midV - 1.0);
          }
          const clear = Math.abs(su) < L / 2 - stairCut - 1.9;
          if (clear && !(backGap && nearBridge(su, 6.4))) {
            const bv = -F + 0.4;
            lsign(chalkMat, 3.5, 1.3, su, y + 1.7, bv + 0.05);
            lb(matWood, 3.5, 0.06, 0.14, su, y + 1.02, bv + 0.07);
            const [sx, sy, sz] = P(su, y + 2.72, bv + 0.04);
            addSign(['THI ĐUA DẠY TỐT - HỌC TỐT', 'TIÊN HỌC LỄ - HẬU HỌC VĂN'][i % 2], SLOGAN_RED, 4.2, 0.34, sx, sy, sz, yawF);
          }
        }
      }
      // Len chân tường hành lang
      if (horiz || !playable) {
        for (let i = 0; i < segCount; i++) {
          const su = -L / 2 + (i + 0.5) * segLen;
          for (const s of [-1, 1]) lb(matGraniteDark, sideW - 0.02, 0.14, 0.44, su + s * (doorW / 2 + sideW / 2), y + 0.07, midV);
        }
      }

      // --- Mặt lưng tòa nhà: mỗi gian một cửa sổ lớn ba cánh, một cửa sổ hẹp, vài cục nóng điều hoà ---
      for (let k = 0; k < pillarCount; k++) {
        const u = (colU(k) + colU(k + 1)) / 2; // giữa 2 trụ nổi
        if (f < 2 && backGap && nearBridge(u, 5.4)) continue;
        const room = colU(1) - colU(0) - 0.6;
        const wide = Math.min(2.5, room * 0.56);
        win(u - room * 0.19, y + 1.9, -F - 0.02, -1, wide, 1.65, matFrameWhite, false, 3);
        win(u + room * 0.31, y + 1.9, -F - 0.02, -1, Math.min(1.1, room * 0.26), 1.65, matFrameWhite, false, 1);
        if (f > 0 && (k * 3 + f) % 4 < 2) airCon((m, du, h, dv, ou, oy, ov) => lb(m, du, h, dv, u + room * 0.31 + ou, oy, -F - ov), y + 0.58);
      }

      // --- Hai đầu hồi: cụm cửa sổ lớp học, dãy cửa lật nhỏ, điều hoà ---
      for (const s of horiz ? [-1, 1] : []) {
        const e = s * (L / 2 + 0.02);
        const pane = (v0, w, h, yy) => {
          lb(matFrameWhite, 0.07, h, w, e, yy, v0);
          const g = e + s * 0.045;
          const n = w > 1 ? 2 : 1;
          for (let q = 0; q < n; q++) {
            const c = v0 + (n === 1 ? 0 : (q - 0.5) * (w / 2 - 0.02));
            const hw = w / n / 2 - 0.06;
            lp(matPane, [[g, yy - h / 2 + 0.07, c - hw], [g, yy - h / 2 + 0.07, c + hw], [g, yy + h / 2 - 0.07, c + hw], [g, yy + h / 2 - 0.07, c - hw]], [s, 0, 0], { uvs: paneUv(c * 5 + yy + s, h > 1) });
            if (h > 1) for (const t of [-0.2, 0.08, 0.28]) lb(matFrameWhite, 0.1, 0.03, hw * 2, e, yy + h * t, c, { skip: 'tb' });
          }
          lb(matGranite, 0.18, 0.06, w + 0.14, e + s * 0.05, yy - h / 2 - 0.03, v0);
        };
        const c0 = (midV - F) / 2 - 0.9;
        pane(c0 - 1.45, 0.75, 1.6, y + 1.95);
        pane(c0, 1.35, 1.6, y + 1.95);
        pane(c0 + 1.45, 0.75, 1.6, y + 1.95);
        for (let q = 0; q < 4; q++) pane(midV - 1.35 + q * 0.58, 0.44, 0.5, y + 2.45);
        if (f > 0) airCon((m, du, h, dv, ou, oy, ov) => lb(m, dv, h, du, s * (L / 2 + ov), oy, c0 + ou), y + 0.62);
        // Trụ nổi chia hai phần tường đầu hồi
        lb(matWallTrim, 0.1, H, 0.34, s * (L / 2 + 0.04), y + H / 2, midV - 2.1);
      }
    }

    // Ống thoát nước mái dọc trụ nổi
    for (let i = 0; i <= pillarCount; i += 2) {
      if (backGap && nearBridge(colU(i), 4.4)) continue;
      lt(matFrameWhite, [colU(i) + 0.34, 0.05, -F - 0.3], [colU(i) + 0.34, topY - 0.02, -F - 0.3], 0.05, 0.05, 6);
    }
    // Cột thẳng nhô khỏi lan can, chạy suốt năm tầng
    if (plain) {
      for (let i = 0; i <= pillarCount; i++) {
        lb(matWallTrim, 0.5, topY, 0.34, colU(i), topY / 2, F + 0.13);
        lb(matWallTrim, 0.16, topY, 0.46, colU(i) - 0.12, topY / 2, F + 0.16);
      }
    }

    // Trụ nổi mặt lưng và 2 đầu hồi
    for (let i = 0; i <= pillarCount; i++) {
      const u = colU(i);
      const y0 = backGap && nearBridge(u, 4.4) ? H * 2 : 0;
      lb(matWallTrim, 0.5, topY - y0, 0.1, u, (topY + y0) / 2, -F - 0.04);
    }
    for (const s of [-1, 1]) for (const e of [-1, 1]) lb(goldColumns ? matGold : matWallTrim, 0.1, topY, 0.55, s * (L / 2 + 0.03), topY / 2, e * (F - 0.28));

    // --- Mái ---
    const eave = topY + 0.45;
    lb(matGold, L + 1.46, 0.09, D + 1.46, 0, topY + 0.065, 0);
    lb(matGold, L + 1.48, 0.06, D + 1.48, 0, topY + 0.42, 0);
    if (gableRoof) {
      // Mái tôn đỏ hai dốc, hai đầu hồi xây kín (theo sa bàn của trường)
      const [hu, hv, rh] = [L / 2 + 0.5, F + 0.75, 2.5];
      const ey = topY + 0.6;
      for (const s of [-1, 1]) {
        lp(roofMat, [[-hu, ey, s * hv], [hu, ey, s * hv], [hu, ey + rh, 0], [-hu, ey + rh, 0]], [0, 1, s], { uvFn: horiz ? (p) => [p[0], p[2]] : (p) => [p[2], p[0]] });
        lp(matWall, [[s * (hu - 0.25), ey, -F], [s * (hu - 0.25), ey, F], [s * (hu - 0.25), ey + rh * (F / hv) + 0.02, 0]], [s, 0, 0]);
        for (const t of [-1, 1]) lt(matGold, [s * hu, ey, t * hv], [s * hu, ey + rh, 0], 0.1, 0.1, 6);
      }
      lt(roofMat, [-hu, ey + rh, 0], [hu, ey + rh, 0], 0.15, 0.15, 6);
      lt(matRail, [7, ey + rh, 0], [7, ey + rh + 3, 0], 0.04, 0.015, 5);
    } else {
      const hu = L / 2 + 0.75;
      const hv = F + 0.75;
      const rh = 2.75;
      const ru = hu - hv * 1.05; // nửa chiều dài sống mái
      const uvU = (p) => (horiz ? [p[0], p[2]] : [p[2], p[0]]);
      const uvV = (p) => (horiz ? [p[2], p[0]] : [p[0], p[2]]);
      for (const s of [-1, 1]) {
        lp(roofMat, [[-hu, eave, s * hv], [hu, eave, s * hv], [ru, eave + rh, 0], [-ru, eave + rh, 0]], [0, 1, s], { uvFn: uvU });
        lp(roofMat, [[s * hu, eave, -hv], [s * hu, eave, hv], [s * ru, eave + rh, 0]], [s, 1, 0], { uvFn: uvV });
        for (const t of [-1, 1]) lt(roofMat, [s * hu, eave + 0.02, t * hv], [s * ru, eave + rh, 0], 0.13, 0.13, 6);
      }
      lt(roofMat, [-ru, eave + rh, 0], [ru, eave + rh, 0], 0.16, 0.16, 6);
      // Mái nhỏ hình tam giác nhô lên từ mái chính
      const dormer = (u, s, w, h) => {
        const vf = s * hv * 0.62;
        const slopeY = (v) => eave + rh * (1 - Math.abs(v) / hv);
        const yb = slopeY(vf) - 0.05;
        const peak = yb + h;
        const vb = s * Math.max(0, hv * (1 - (peak - eave) / rh));
        lp(matDoorDark, [[u - w, yb, vf], [u + w, yb, vf], [u, peak, vf]], [0, 0, s]);
        for (const k of [-1, 1]) lp(roofMat, [[u + k * (w + 0.18), yb - 0.1, vf + s * 0.2], [u, peak + 0.06, vf + s * 0.2], [u, peak + 0.06, vb]], [k, 1, 0], { uvFn: uvV });
      };
      const dormers = { b1: [], b2: [-14, 0, 14], b3: [0], b4: [-20, 20] }[id] || [];
      for (const u of dormers) { dormer(u, 1, 1.5, 1.05); dormer(u, -1, 1.5, 1.05); }
      // Trán tường (pediment) viền vàng trước mái
      const pediment = (u, w, h) => {
        const v0 = F + 0.5;
        const v1 = F + 0.86;
        const pts = [[-w, 0], [w, 0], [w, h * 0.42], [w * 0.62, h * 0.5], [0, h], [-w * 0.62, h * 0.5], [-w, h * 0.42]].map(([a, b]) => [u + a, topY + 0.1 + b]);
        for (const [v, s] of [[v1, 1], [v0, -1]]) lp(matWall, pts.map(([a, b]) => [a, b, v]), [0, 0, s]);
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % pts.length];
          if (i === pts.length - 1) continue;
          lp(matWall, [[a[0], a[1], v0], [b[0], b[1], v0], [b[0], b[1], v1], [a[0], a[1], v1]], [(a[0] + b[0]) / 2 - u, 3, 0]);
          lt(matGold, [a[0], a[1], v1 + 0.02], [b[0], b[1], v1 + 0.02], 0.075, 0.075, 5);
        }
        lb(matWall, 0.3, h * 0.42, 0.36, u - w + 0.02, topY + 0.1 + h * 0.21, F + 0.68);
        lb(matWall, 0.3, h * 0.42, 0.36, u + w - 0.02, topY + 0.1 + h * 0.21, F + 0.68);
      };
      if (id === 'b1') {
        pediment(-1.5, 3.4, 2.1);
        lsign(crestMat, 1.25, 1.25, -1.5, topY + 1.05, F + 0.9);
      } else if (id === 'b2') { pediment(-19, 2.6, 1.6); pediment(19, 2.6, 1.6); } else if (id === 'b4') { pediment(-22, 2.8, 1.7); pediment(22, 2.8, 1.7); }
    }

    // --- Biển chữ khối nhà ---
    if (blockCode) {
      const bY = floors >= 5 ? H * 2.5 : H * 1.9;
      const p = P(L / 2 + 0.09, bY, F - corrW / 2);
      deco(0.06, 1.5, 1.5, matFrameWhite, p[0] - 0.02, p[1], p[2]);
      B.plane(blockSign(blockCode), 1.45, 1.45, p[0] + 0.02, p[1], p[2], Math.PI / 2);
    }
    if (frontCode) {
      const [u, fl] = frontCode.at;
      lb(matFrameWhite, 1.0, 1.0, 0.08, u, fl * H + 0.42, F + 0.06);
      lsign(blockSign(frontCode.code), 0.96, 0.96, u, fl * H + 0.42, F + 0.115);
    }

    // --- Cầu thang thoát hiểm sắt zíc-zắc bên hông Đông (đặc trưng Tòa 1 nhìn từ đường Lựng Xanh) ---
    if (hasFireEscape) {
      const fx = x + L / 2 + 1.5;
      for (const ox of [-1.2, 1.2]) for (const oz of [-3.3, 3.3]) deco(0.18, topY + 1.0, 0.18, matSteel, fx + ox, (topY + 1.0) / 2 + BASE_H * 0.5, z + oz);
      const rail = (a, b) => {
        for (const h of [0.5, 0.98]) B.tube(matSteel, [a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], 0.028, 0.028, 5);
        for (let i = 0; i <= 4; i++) {
          const t = i / 4;
          const q = a.map((v, k) => v + (b[k] - v) * t);
          B.tube(matSteel, q, [q[0], q[1] + 0.98, q[2]], 0.022, 0.022, 4);
        }
      };
      const flight = (ox, y0, y1, z0, z1) => {
        const N = 9;
        for (const e of [-0.52, 0.52]) {
          const s = 0.13;
          for (const k of [-1, 1]) B.poly(matSteel, [[fx + ox + e, y0 - s, z0], [fx + ox + e, y0 + s, z0], [fx + ox + e, y1 + s, z1], [fx + ox + e, y1 - s, z1]], [k, 0, 0]);
          rail([fx + ox + e, y0, z0], [fx + ox + e, y1, z1]);
        }
        for (let i = 0; i < N; i++) deco(1.02, 0.045, 0.3, matSteel, fx + ox, y0 + ((i + 0.5) / N) * (y1 - y0), z0 + ((i + 0.5) / N) * (z1 - z0));
      };
      for (let f = 0; f < floors - 1; f++) {
        const y0 = BASE_H + f * H;
        const ym = y0 + H / 2;
        const y1 = y0 + H;
        deco(2.5, 0.09, 1.3, matSteel, fx, ym, z + 2.65);
        deco(2.5, 0.09, 1.3, matSteel, fx, y1, z - 2.65);
        rail([fx - 1.2, ym, z + 3.25], [fx + 1.2, ym, z + 3.25]);
        rail([fx - 1.2, y1, z - 3.25], [fx + 1.2, y1, z - 3.25]);
        rail([fx + 1.2, y1, z - 3.25], [fx + 1.2, y1, z - 2.0]);
        rail([fx + 1.2, ym, z + 2.0], [fx + 1.2, ym, z + 3.25]);
        flight(-0.58, y0, ym, z - 2.0, z + 2.0);
        flight(0.58, ym, y1, z + 2.0, z - 2.0);
      }
    }
  };

  // ---------------- Hàm dựng Tòa nhà 1–5 (Lên được tầng 1 & 2, tầng trên trưng bày) ----------------
  const addSchoolBuilding = ({
    id, label, x, z, w, d, floors,
    corridorSide = 'south', // 'south' (+Z), 'north' (-Z), 'east' (+X)
    roofMat = matRoof,
    openSouthMid = false,   // Tòa 3 mở cửa phía Nam ra Site B + nối cầu tầng 2
    openNorthMid = false,   // Tòa 4 mở cửa phía Bắc ra Site B + nối cầu tầng 2
    bridgeX = -5,
    hasFireEscape = false,
    blockCode = '',
    frontCode = null,       // { code, at: [u, tầng] } biển chữ gắn trên lan can mặt trước
    goldColumns = false,    // Tòa 1: cột sơn vàng nghệ suốt chiều cao
    baseMat = matGold,
  }) => {
    B.chunk = id;
    const corrW = 3.2; // Chiều rộng hành lang
    const wallT = 0.4;
    const horiz = corridorSide === 'south' || corridorSide === 'north';
    const matCol = goldColumns ? matGold : matWall;
    // Độn toàn bộ tòa nhà (tầng 1 trở lên, cầu thang bộ, va chạm, dốc) lên cao bằng sân khấu (BASE_H = 0.88m)
    liftY = BASE_H;

    minimapItems.push({ kind: 'building', label, x, z, w, d, floors });

    if (horiz) {
      const sign = corridorSide === 'south' ? 1 : -1; // phía hành lang
      const backZ = z - sign * (d / 2 - wallT / 2);
      const frontZ = z + sign * (d / 2 - wallT / 2);
      const midWallZ = z + sign * (d / 2 - corrW);

      // Sàn tầng 2: hành lang ngoài liền mạch suốt chiều dài, khoét lỗ thông tầng trong phòng tại 2 cầu thang sát tường hậu
      const stairLen = 7.2;
      const stairW = 2.6;
      const stairOffset = 1.6;
      const stairCut = stairOffset + stairLen;
      const stairCutZ = wallT + stairW + 0.3;
      const classD = d - corrW;
      const frontClassD = Math.max(0.5, classD - stairCutZ);
      const corrCenterZ = z + sign * (d / 2 - corrW / 2);
      const frontClassCenterZ = z + sign * (d / 2 - corrW - frontClassD / 2);
      const backStripCenterZ = z - sign * (d / 2 - stairCutZ / 2);
      const backStripMidW = Math.max(0.5, w - stairCut * 2);
      addBox(w, SLAB_T, corrW, matSlab, x, FLOOR_H - SLAB_T / 2, corrCenterZ, true, true);
      addBox(w, SLAB_T, frontClassD, matSlab, x, FLOOR_H - SLAB_T / 2, frontClassCenterZ, true, true);
      addBox(backStripMidW, SLAB_T, stairCutZ, matSlab, x, FLOOR_H - SLAB_T / 2, backStripCenterZ, true, true);
      // Trần tầng 2 / Sàn tầng 3 (y = FLOOR_H * 2)
      addBox(w, SLAB_T, d, matSlab, x, FLOOR_H * 2 - SLAB_T / 2, z, true, true);

      // Tường 2 đầu Đông/Tây (Tầng 1 + Tầng 2)
      addBox(wallT, FLOOR_H * 2, d, matWall, x - w / 2 + wallT / 2, FLOOR_H, z);
      addBox(wallT, FLOOR_H * 2, d, matWall, x + w / 2 - wallT / 2, FLOOR_H, z);

      // Tường hậu (mặt lưng tòa nhà) - nếu có mở lối ra Site B thì chừa cửa rộng 7m ở bridgeX
      const hasBackGap = (corridorSide === 'north' && openSouthMid) || (corridorSide === 'south' && openNorthMid);
      if (hasBackGap) {
        const gapHalf = 3.8;
        const leftW = (bridgeX - gapHalf) - (x - w / 2);
        const rightW = (x + w / 2) - (bridgeX + gapHalf);
        if (leftW > 0.5) addBox(leftW, FLOOR_H * 2, wallT, matWall, x - w / 2 + leftW / 2, FLOOR_H, backZ);
        if (rightW > 0.5) addBox(rightW, FLOOR_H * 2, wallT, matWall, x + w / 2 - rightW / 2, FLOOR_H, backZ);
      } else {
        addBox(w, FLOOR_H * 2, wallT, matWall, x, FLOOR_H, backZ);
      }

      // Tường ngăn lớp học ở giữa, chừa cửa đi vào phòng
      const segCount = Math.max(3, Math.floor(w / 11.5));
      const segLen = w / segCount;
      const doorW = 2.6;
      const sideW = Math.max(0.8, (segLen - doorW) / 2);
      const gradePrefix = id === 'b2' ? '11A' : id === 'b3' ? '10A' : id === 'b4' ? '12A' : '11B';
      for (let i = 0; i < segCount; i++) {
        const sx = x - w / 2 + (i + 0.5) * segLen;
        addBox(sideW, FLOOR_H, wallT, matWall, sx - doorW / 2 - sideW / 2, FLOOR_H / 2, midWallZ);
        addBox(sideW, FLOOR_H, wallT, matWall, sx + doorW / 2 + sideW / 2, FLOOR_H / 2, midWallZ);
        addBox(sideW, FLOOR_H, wallT, matWall, sx - doorW / 2 - sideW / 2, FLOOR_H * 1.5, midWallZ);
        addBox(sideW, FLOOR_H, wallT, matWall, sx + doorW / 2 + sideW / 2, FLOOR_H * 1.5, midWallZ);
        // Lanh tô phía trên cửa
        addBox(doorW, 0.85, wallT, matWall, sx, FLOOR_H - 0.425, midWallZ, false);
        addBox(doorW, 0.85, wallT, matWall, sx, FLOOR_H * 2 - 0.425, midWallZ, false);
        // Bàn học sinh gỗ đặt dọc tường hành lang tầng 2 (làm chi tiết thật & cover thấp)
        if (i % 2 === 0 && sideW > 2.2) {
          const deskX = sx + doorW / 2 + sideW * 0.45;
          const deskZ = midWallZ + sign * 0.65;
          const fy = BASE_H + FLOOR_H;
          addBox(1.2, 0.08, 0.55, matWood, deskX, FLOOR_H + 0.74, deskZ, false, true);
          deco(1.1, 0.16, 0.42, matWood, deskX, fy + 0.6, deskZ);
          for (const ox of [-0.52, 0.52]) for (const oz of [-0.2, 0.2]) deco(0.045, 0.72, 0.045, matBridgeSteel, deskX + ox, fy + 0.36, deskZ + oz);
        }
      }

      // Mặt trước hành lang: cột vuông
      const pillarCount = Math.max(4, Math.floor(w / 5.4));
      for (let i = 0; i <= pillarCount; i++) {
        const px = x - w / 2 + 0.5 + (i * (w - 1)) / pillarCount;
        addBox(0.62, FLOOR_H * 2, 0.62, matCol, px, FLOOR_H, frontZ);
      }
      // Lan can tầng 2: tường thấp vàng kem + mặt đá xám đen
      const addCorridorRailing = (rx, rw) => {
        if (rw <= 0.4) return;
        const parapetH = 0.82;
        addBox(rw, parapetH, 0.26, matWall, rx, FLOOR_H + parapetH / 2, frontZ, true, true);
        addBox(rw + 0.04, 0.08, 0.34, matGraniteDark, rx, FLOOR_H + parapetH + 0.04, frontZ, false, true);
      };
      const hasFrontBridgeGap = (corridorSide === 'north' && openNorthMid) || (corridorSide === 'south' && openSouthMid);
      if (hasFrontBridgeGap) {
        const gapHalf = 2.85;
        const leftW = (bridgeX - gapHalf) - (x - w / 2);
        const rightW = (x + w / 2) - (bridgeX + gapHalf);
        addCorridorRailing(x - w / 2 + leftW / 2, leftW);
        addCorridorRailing(x + w / 2 - rightW / 2, rightW);
      } else {
        addCorridorRailing(x, w);
      }

      // Hai cầu thang bộ ở 2 đầu đặt HẲN VÀO TRONG PHÒNG (sát tường hậu), hành lang bên ngoài thông thoáng
      const stairZ = z - sign * (d / 2 - wallT - stairW / 2 - 0.15);
      addStaircase(x - w / 2 + stairOffset + stairLen / 2, stairZ, stairW, stairLen, 'x', 1, sign);
      addStaircase(x + w / 2 - stairOffset - stairLen / 2, stairZ, stairW, stairLen, 'x', -1, sign);

      // Các tầng trên (tầng 3 trở lên): khối phòng học không vào được + ban công, cột
      const upperFloors = Math.max(0, floors - 2);
      if (upperFloors > 0) {
        const upperClassD = d - corrW;
        const upperClassZ = z - sign * (corrW / 2);
        const upperClassH = upperFloors * FLOOR_H;
        const upperBaseY = FLOOR_H * 2;
        addBox(w, upperClassH, upperClassD, matWall, x, upperBaseY + upperClassH / 2, upperClassZ, true, true);
        // Hai tường hồi đầu Đông/Tây khép kín hành lang tầng trên
        addBox(wallT, upperClassH, corrW, matWall, x - w / 2 + wallT / 2, upperBaseY + upperClassH / 2, z + sign * (d / 2 - corrW / 2), false, true);
        addBox(wallT, upperClassH, corrW, matWall, x + w / 2 - wallT / 2, upperBaseY + upperClassH / 2, z + sign * (d / 2 - corrW / 2), false, true);
        for (let f = 0; f < upperFloors; f++) {
          const fy = upperBaseY + f * FLOOR_H;
          if (f > 0) addBox(w, SLAB_T, corrW, matSlab, x, fy - SLAB_T / 2, z + sign * (d / 2 - corrW / 2), false, true);
          const parapetH = 0.82;
          addBox(w, parapetH, 0.26, matWall, x, fy + parapetH / 2, frontZ, false, true);
          deco(w + 0.04, 0.08, 0.34, matGraniteDark, x, BASE_H + fy + parapetH + 0.04, frontZ);
          for (let i = 0; i <= pillarCount; i++) {
            const px = x - w / 2 + 0.5 + (i * (w - 1)) / pillarCount;
            addBox(0.62, FLOOR_H, 0.62, matCol, px, fy + FLOOR_H / 2, frontZ, false, true);
          }
        }
      }

      // Sê-nô chân mái
      const topY = floors * FLOOR_H;
      addBox(w + 1.4, 0.45, d + 1.4, matWallTrim, x, topY + 0.22, z, false, true);

      dressBuilding({
        id, x, z, L: w, D: d, floors, horiz, sign, corrW, midV: d / 2 - corrW, segCount, segLen, doorW, sideW, pillarCount, colW: 0.62,
        gradePrefix, roofMat, gableRoof: false, goldColumns, blockCode, frontCode,
        backGap: hasBackGap, frontGap: hasFrontBridgeGap, bridgeU: bridgeX - x, hasFireEscape, stairCut,
      });
    } else {
      // Tòa nhà dọc Bắc-Nam (Tòa 5, hành lang hướng Đông +X)
      const sign = corridorSide === 'east' ? 1 : -1;
      const backX = x - sign * (w / 2 - wallT / 2);
      const frontX = x + sign * (w / 2 - wallT / 2);
      const midWallX = x + sign * (w / 2 - corrW);

      // Sàn tầng 2: hành lang ngoài liền mạch suốt chiều dài, khoét lỗ thông tầng trong phòng tại 2 cầu thang sát tường hậu
      const stairLenV = 6.8;
      const stairWV = 2.6;
      const stairOffsetV = 1.4;
      const stairCutV = stairOffsetV + stairLenV;
      const stairCutX = wallT + stairWV + 0.3;
      const classW = w - corrW;
      const frontClassW = Math.max(0.5, classW - stairCutX);
      const corrCenterX = x + sign * (w / 2 - corrW / 2);
      const frontClassCenterX = x + sign * (w / 2 - corrW - frontClassW / 2);
      const backStripCenterX = x - sign * (w / 2 - stairCutX / 2);
      const backStripMidD = Math.max(0.5, d - stairCutV * 2);
      addBox(corrW, SLAB_T, d, matSlab, corrCenterX, FLOOR_H - SLAB_T / 2, z, true, true);
      addBox(frontClassW, SLAB_T, d, matSlab, frontClassCenterX, FLOOR_H - SLAB_T / 2, z, true, true);
      addBox(stairCutX, SLAB_T, backStripMidD, matSlab, backStripCenterX, FLOOR_H - SLAB_T / 2, z, true, true);
      addBox(w, SLAB_T, d, matSlab, x, FLOOR_H * 2 - SLAB_T / 2, z, true, true);
      addBox(w, FLOOR_H * 2, wallT, matWall, x, FLOOR_H, z - d / 2 + wallT / 2);
      addBox(w, FLOOR_H * 2, wallT, matWall, x, FLOOR_H, z + d / 2 - wallT / 2);
      addBox(wallT, FLOOR_H * 2, d, matWall, backX, FLOOR_H, z);

      // Tường ngăn lớp học có 2 cửa ra vào
      for (const dz of [-6, 6]) {
        addBox(wallT, FLOOR_H, 4.5, matWall, midWallX, FLOOR_H / 2, z + dz - 4.0);
        addBox(wallT, FLOOR_H, 4.5, matWall, midWallX, FLOOR_H * 1.5, z + dz - 4.0);
        // Bảng tin và len chân tường trên vách
        for (const fy of [BASE_H, BASE_H + FLOOR_H]) {
          deco(0.05, 1.3, 1.98, matWood, midWallX + sign * 0.23, fy + 1.75, z + dz - 4.0);
          B.plane(boardMats[dz > 0 ? 0 : 2], 1.9, 1.22, midWallX + sign * 0.265, fy + 1.75, z + dz - 4.0, sign * Math.PI / 2);
          deco(0.44, 0.14, 4.52, matGraniteDark, midWallX, fy + 0.07, z + dz - 4.0);
        }
      }
      addBox(wallT, FLOOR_H * 2, 4.2, matWall, midWallX, FLOOR_H, z + d / 2 - 2.2);

      // Cột hành lang + Lan can tầng 2
      const pillarCount = Math.max(4, Math.floor(d / 5.5));
      for (let i = 0; i <= pillarCount; i++) {
        const pz = z - d / 2 + 0.5 + (i * (d - 1)) / pillarCount;
        addBox(0.55, FLOOR_H * 2, 0.55, matWall, frontX, FLOOR_H, pz);
      }
      addBox(0.25, RAIL_H, d, null, frontX, FLOOR_H + RAIL_H / 2, z);
      deco(0.25, 0.82, d, matWall, frontX, BASE_H + FLOOR_H + 0.41, z);
      deco(0.34, 0.08, d, matGraniteDark, frontX, BASE_H + FLOOR_H + 0.86, z);

      // Cầu thang ở 2 đầu Bắc/Nam đặt HẲN VÀO TRONG PHÒNG (sát tường hậu phía Tây), hành lang bên ngoài thông thoáng
      const stairX = x - sign * (w / 2 - wallT - stairWV / 2 - 0.15);
      addStaircase(stairX, z - d / 2 + stairOffsetV + stairLenV / 2, stairWV, stairLenV, 'z', 1, sign);
      addStaircase(stairX, z + d / 2 - stairOffsetV - stairLenV / 2, stairWV, stairLenV, 'z', -1, sign);

      // Các tầng trên của Tòa 5 (tầng 3 trở lên)
      const upperFloors = Math.max(0, floors - 2);
      if (upperFloors > 0) {
        const upperClassW = w - corrW;
        const upperClassX = x - sign * (corrW / 2);
        const upperClassH = upperFloors * FLOOR_H;
        const upperBaseY = FLOOR_H * 2;
        addBox(upperClassW, upperClassH, d, matWall, upperClassX, upperBaseY + upperClassH / 2, z, true, true);
        addBox(corrW, upperClassH, wallT, matWall, x + sign * (w / 2 - corrW / 2), upperBaseY + upperClassH / 2, z - d / 2 + wallT / 2, false, true);
        addBox(corrW, upperClassH, wallT, matWall, x + sign * (w / 2 - corrW / 2), upperBaseY + upperClassH / 2, z + d / 2 - wallT / 2, false, true);
        for (let f = 0; f < upperFloors; f++) {
          const fy = upperBaseY + f * FLOOR_H;
          if (f > 0) addBox(corrW, SLAB_T, d, matSlab, x + sign * (w / 2 - corrW / 2), fy - SLAB_T / 2, z, false, true);
          const parapetH = 0.82;
          addBox(0.26, parapetH, d, matWall, frontX, fy + parapetH / 2, z, false, true);
          deco(0.34, 0.08, d + 0.04, matGraniteDark, frontX, BASE_H + fy + parapetH + 0.04, z);
          for (let i = 0; i <= pillarCount; i++) {
            const pz = z - d / 2 + 0.5 + (i * (d - 1)) / pillarCount;
            addBox(0.58, FLOOR_H, 0.58, matWall, frontX, fy + FLOOR_H / 2, pz, false, true);
          }
        }
      }
      const topY = floors * FLOOR_H;
      addBox(w + 1.0, 0.6, d + 1.0, matWallTrim, x, topY + 0.3, z, false, true);

      const segCount = Math.max(2, Math.floor(d / 10));
      const segLen = d / segCount;
      dressBuilding({
        id, x, z, L: d, D: w, floors, horiz, sign, corrW, midV: w / 2 - corrW, segCount, segLen, doorW: 2.4, sideW: (segLen - 2.4) / 2, pillarCount, colW: 0.58,
        gradePrefix: '10B', roofMat, gableRoof: true, goldColumns, blockCode: '', frontCode,
        backGap: false, frontGap: false, bridgeU: 0, hasFireEscape: false, stairCut: stairCutV,
      });
    }
    liftY = 0;

    // Lớp móng / đế đá vững chắc dưới cùng của tòa nhà (y = 0..BASE_H)
    addBox(w + 0.4, BASE_H, d + 0.4, { top: matTile, side: baseMat }, x, BASE_H / 2, z, true, true);
    deco(w + 0.56, 0.16, d + 0.56, matGraniteDark, x, 0.08, z, { skip: 'b' });
    // Hạ viền đá xám xuống thấp hơn mặt sàn 0.03m để không bị trùng mặt (z-fighting) gây nhấp nháy
    deco(w + 0.48, 0.1, d + 0.48, matGranite, x, BASE_H - 0.08, z);

    // Các cụm bậc tam cấp + dốc mượt ở mặt hành lang để đi từ sân trường (y=0) lên tầng 1 (y=BASE_H)
    const addBaseSteps = (sx, sz, stepWidth, axis, outDir) => {
      const nSteps = 4;
      const run = 0.42;
      const totalRun = nSteps * run;
      for (let i = 0; i < nSteps; i++) {
        const sh = BASE_H * ((nSteps - i) / nSteps);
        const offset = (i + 0.5) * run * outDir;
        const bx = axis === 'z' ? sx : sx + offset;
        const bz = axis === 'z' ? sz + offset : sz;
        addBox(
          axis === 'z' ? stepWidth : run + 0.04,
          sh,
          axis === 'z' ? run + 0.04 : stepWidth,
          matStair, bx, sh / 2, bz, false, true
        );
        // Viền mũi bậc sẫm
        const edge = offset + outDir * (run / 2 + 0.012);
        deco(axis === 'z' ? stepWidth : 0.03, 0.05, axis === 'z' ? 0.03 : stepWidth, matGraniteDark,
          axis === 'z' ? sx : sx + edge, sh - 0.025, axis === 'z' ? sz + edge : sz);
      }
      if (axis === 'z') {
        const minZ = Math.min(sz, sz + outDir * totalRun);
        const maxZ = Math.max(sz, sz + outDir * totalRun);
        ramps.push({
          minX: sx - stepWidth / 2, maxX: sx + stepWidth / 2,
          minZ, maxZ, axis: 'z',
          fromCoord: outDir > 0 ? maxZ : minZ,
          toCoord: outDir > 0 ? minZ : maxZ,
          y0: 0, y1: BASE_H,
        });
      } else {
        const minX = Math.min(sx, sx + outDir * totalRun);
        const maxX = Math.max(sx, sx + outDir * totalRun);
        ramps.push({
          minX, maxX,
          minZ: sz - stepWidth / 2, maxZ: sz + stepWidth / 2,
          axis: 'x',
          fromCoord: outDir > 0 ? maxX : minX,
          toCoord: outDir > 0 ? minX : maxX,
          y0: 0, y1: BASE_H,
        });
      }
    };

    if (horiz) {
      const outDir = corridorSide === 'south' ? 1 : -1;
      const edgeZ = z + outDir * (d / 2 + 0.2);
      // Bậc lên hành lang ở 2 đầu + giữa (các tòa có sân khấu thì bậc sân khấu đã nối thẳng ở giữa)
      const offsets = w >= 45 ? [-w / 2 + 6, w / 2 - 6] : [-w / 2 + 5.5, 0, w / 2 - 5.5];
      for (const ox of offsets) addBaseSteps(x + ox, edgeZ, 4.6, 'z', outDir);
      // Thêm 2 lối bậc hai bên hông sân khấu (Tòa 2 & Tòa 3) hoặc lối sau ra Site B
      if (openSouthMid) addBaseSteps(bridgeX, z + d / 2 + 0.2, 6.2, 'z', 1);
      if (openNorthMid) addBaseSteps(bridgeX, z - d / 2 - 0.2, 6.2, 'z', -1);
      if (id === 'b4') addBaseSteps(x + 12, edgeZ, 5.2, 'z', outDir);
    } else {
      const outDir = corridorSide === 'east' ? 1 : -1;
      const edgeX = x + outDir * (w / 2 + 0.2);
      addBaseSteps(edgeX, z - d / 2 + 5.2, 4.4, 'x', outDir);
      addBaseSteps(edgeX, z, 4.8, 'x', outDir);
      addBaseSteps(edgeX, z + d / 2 - 5.2, 4.4, 'x', outDir);
    }
  };

  // ---------------- Dựng 5 Tòa nhà chính theo ảnh vệ tinh & ảnh mặt tiền ----------------
  // Tòa 1 (Khối A): 4 tầng (Đông Bắc, ngay bên phải khi vào cổng, có cầu thang thoát hiểm sắt zíc-zắc)
  addSchoolBuilding({
    id: 'b1', label: 'TÒA 1', x: 34, z: -38, w: 32, d: 13, floors: 4,
    corridorSide: 'south', hasFireEscape: true, blockCode: 'A', goldColumns: true, baseMat: matBlueBase,
  });
  // Tòa 2 (Khối B): 3 tầng (Bắc - giữa/trái, trước mặt là Site A)
  addSchoolBuilding({
    id: 'b2', label: 'TÒA 2', x: -13, z: -39, w: 54, d: 13, floors: 3,
    corridorSide: 'south', baseMat: matBlueBase, frontCode: { code: 'B', at: [6, 2] },
  });
  // Tòa 5: 3 tầng (Tây Bắc, chạy dọc)
  addSchoolBuilding({
    id: 'b5', label: 'TÒA 5', x: -42, z: -15, w: 12, d: 26, floors: 3,
    corridorSide: 'east', frontCode: { code: 'C', at: [0, 2] },
  });
  // Tòa 3 (Khối E): 3 tầng (Nam - giữa, hành lang Bắc nhìn ra sân, phía Nam mở nối cầu tầng 2 sang Site B)
  addSchoolBuilding({
    id: 'b3', label: 'TÒA 3', x: 9, z: 18, w: 64, d: 12, floors: 3,
    corridorSide: 'north', openSouthMid: true, bridgeX: -6, blockCode: 'E', frontCode: { code: 'E', at: [0, 2] },
  });
  // Tòa 4 (Khối G): 5 tầng (cực Nam - cao nhất trường, phía Bắc mở nối cầu tầng 2 với Tòa 3 ở Site B)
  addSchoolBuilding({
    id: 'b4', label: 'TÒA 4', x: 8, z: 40, w: 66, d: 12, floors: 5,
    corridorSide: 'north', openNorthMid: true, bridgeX: -6, blockCode: 'G', frontCode: { code: 'G', at: [2.5, 2] },
  });

  // Thang máy ốp đá sẫm trên vách hành lang Tòa 4, cạnh lối ra cầu
  B.chunk = 'b4';
  for (const fy of [BASE_H, BASE_H + FLOOR_H]) {
    dressElevator({ B, M, mats: { granite: matGraniteDark, dark: matBlack, chrome: matChrome, lamp: matLamp }, x: 1.4, y: fy, z: 37.0, yaw: Math.PI });
  }

  // Nhà để xe mái tôn xanh dọc tường rào Bắc cạnh Tòa 1 (chỉ mái phía trên đầu, cột nằm sát hàng rào)
  B.chunk = 'fenceN';
  {
    const [x0, x1] = [20, 54];
    B.poly(matRoofTeal, [[x0, 2.95, -51.6], [x1, 2.95, -51.6], [x1, 3.5, -47.4], [x0, 3.5, -47.4]], [0, 1, 0]);
    for (let px = x0 + 1; px <= x1; px += 5.3) {
      B.tube(matSteel, [px, 0, -51.55], [px, 2.95, -51.55], 0.07, 0.07, 6);
      B.tube(matSteel, [px, 2.4, -51.55], [px, 3.4, -47.6], 0.05, 0.04, 6);
    }
    deco(x1 - x0, 0.08, 0.08, matSteel, (x0 + x1) / 2, 3.45, -47.4);
  }

  // ---------------- Tòa nhà 6: Phòng thể chất (cầu lông) - 1 tầng cao ngang 2 tầng, KHÔNG vào được ----------------
  B.chunk = 'gym';
  const gymX = -41, gymZ = 32, gymW = 14, gymD = 26, gymH = FLOOR_H * 2; // 7.2m
  addBox(gymW, gymH, gymD, matWall, gymX, gymH / 2, gymZ, true, true);
  {
    // Mái vòm tôn xanh cong chạy dọc nhà thi đấu
    const n = 18;
    const hw = gymW / 2 + 0.6;
    const rise = 3.1;
    const hl = gymD / 2 + 0.5;
    const at = (i) => {
      const a = (i / n) * Math.PI;
      return [gymX - Math.cos(a) * hw, gymH + 0.1 + Math.sin(a) * rise];
    };
    const verts = [];
    let arc = 0;
    for (let i = 0; i < n; i++) {
      const [xa, ya] = at(i);
      const [xb, yb] = at(i + 1);
      const len = Math.hypot(xb - xa, yb - ya);
      const [a0, a1] = [arc, arc + len];
      arc = a1;
      B.poly(matRoofGym, [[xa, ya, gymZ - hl], [xa, ya, gymZ + hl], [xb, yb, gymZ + hl], [xb, yb, gymZ - hl]],
        [(xa + xb) / 2 - gymX, 2, 0], { uvs: [[gymZ - hl, a0], [gymZ + hl, a0], [gymZ + hl, a1], [gymZ - hl, a1]].map(([u, v]) => [u / 1.2, v / 1.2]) });
      for (const s of [-1, 1]) {
        B.poly(matWall, [[xa, gymH, gymZ + s * gymD / 2], [xb, gymH, gymZ + s * gymD / 2], [xb, yb - 0.08, gymZ + s * gymD / 2], [xa, ya - 0.08, gymZ + s * gymD / 2]], [0, 0, s]);
        B.tube(matGold, [xa, ya, gymZ + s * hl], [xb, yb, gymZ + s * hl], 0.09, 0.09, 5);
      }
      const [p0, p1, p2, p3] = [[xa, ya, gymZ - hl], [xa, ya, gymZ + hl], [xb, yb, gymZ + hl], [xb, yb, gymZ - hl]];
      verts.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
    }
    const roofGeo = new THREE.BufferGeometry();
    roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    roofGeo.computeVertexNormals();
    proxy(roofGeo, () => {}).material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    deco(gymW + 0.3, 0.24, gymD + 0.3, matGold, gymX, gymH - 0.05, gymZ);
    deco(gymW + 0.24, 0.4, gymD + 0.24, matGraniteDark, gymX, 0.2, gymZ);
    dressGym({
      B, M, x: gymX, z: gymZ, w: gymW, d: gymD, h: gymH, blockSign,
      mats: { wall: matWall, trim: matWallTrim, gold: matGold, white: matFrameWhite, glass: matGlass, stair: matStair, dark: matBlack },
    });
  }
  minimapItems.push({ kind: 'gym', label: '6', x: gymX, z: gymZ, w: gymW, d: gymD });

  // ---------------- Bể bơi (vùng mái xanh ngay bên cạnh Tòa 6) ----------------
  const poolX = -56, poolZ = 32, poolW = 11.5, poolD = 24;
  // Thành bể bơi bao quanh (chặn đi xuống nước)
  const matPoolTile = M.std({
    rough: 0.25, env: 0.4, meters: 1.6,
    map: canvasTex(256, 256, (g, w) => {
      g.fillStyle = '#e8f4fa';
      g.fillRect(0, 0, w, w);
      for (let i = 0; i < 64; i++) {
        g.fillStyle = ['#6fc1e4', '#8ed0ec', '#5db3dc', '#a5dcf1'][(i * 7 + (i >> 3) * 3) % 4];
        g.fillRect((i % 8) * 32 + 1.5, (i >> 3) * 32 + 1.5, 29, 29);
      }
    }),
  });
  addBox(poolW, 1.0, poolD, { top: matSidewalk, side: matPoolTile }, poolX, 0.5, poolZ, true, true);
  // Mặt nước xanh ngọc có vân sáng + dây phao chia làn
  const matWater = M.std({ color: 0x2fa9d8, rough: 0.06, env: 0.55, fx: 'water' });
  B.floor(matWater, poolX - poolW / 2 + 0.6, poolX + poolW / 2 - 0.6, poolZ - poolD / 2 + 0.6, poolZ + poolD / 2 - 0.6, 1.025);
  for (let i = 1; i < 5; i++) {
    const lx = poolX - poolW / 2 + 0.6 + (i * (poolW - 1.2)) / 5;
    for (let k = 0; k < 24; k++) {
      const z0 = poolZ - poolD / 2 + 0.7 + k * 0.945;
      B.tube(k % 2 ? matRed : matFrameWhite, [lx, 1.05, z0], [lx, 1.05, z0 + 0.93], 0.045, 0.045, 5);
    }
  }
  // Cột đỡ & mái che tôn xanh dương (nhìn từ trên xuống đúng vùng xanh cạnh Tòa 6)
  for (const pz of [poolZ - 10, poolZ, poolZ + 10]) {
    for (const px of [poolX - poolW / 2 + 0.5, poolX + poolW / 2 - 0.5]) deco(0.24, 4.8, 0.24, matBridgeSteel, px, 2.4, pz);
    deco(poolW, 0.12, 0.12, matBridgeSteel, poolX, 4.25, pz);
    for (let k = 0; k < 8; k++) {
      const a = poolX - poolW / 2 + 0.5 + (k * (poolW - 1)) / 8;
      B.tube(matBridgeSteel, [a, k % 2 ? 4.8 : 4.25, pz], [a + (poolW - 1) / 8, k % 2 ? 4.25 : 4.8, pz], 0.035, 0.035, 4);
    }
  }
  addBox(poolW + 1.0, 0.4, poolD + 0.8, { side: matRoofBlue, top: matRoofBlue, bottom: matFrameWhite }, poolX, 5.0, poolZ, false, true);
  minimapItems.push({ kind: 'pool', label: 'Bể bơi', x: poolX, z: poolZ, w: poolW, d: poolD });

  // ---------------- SITE B + Cây cầu tầng 2 nối Tòa 3 <-> Tòa 4 (theo ảnh thật) ----------------
  B.chunk = 'bridge';
  const bridgeX = -6;
  const bridgeW = 5.4;
  const bridgeZ = 29; // Giữa Tòa 3 (z=24) và Tòa 4 (z=34)
  const bridgeLen = 10.6;
  const bridgeY = BASE_H + FLOOR_H;
  // Sàn cầu gỗ nhựa nâu kẻ sọc ngang (ngang sàn tầng 2 của Tòa 3 & Tòa 4 sau khi độn đế)
  const matDeck = M.std({ map: T.deck, meters: 2.2, rough: 0.62, env: 0.15 });
  addBox(bridgeW, SLAB_T, bridgeLen, { top: matDeck, bottom: matBridgeSteel, side: matBridgeSteel }, bridgeX, bridgeY - SLAB_T / 2, bridgeZ, true, true);

  // Cột đỡ tầng 1 bên dưới cầu (từ sân y=0 lên tận sàn cầu tầng 2)
  for (const bx of [bridgeX - bridgeW / 2 + 0.3, bridgeX + bridgeW / 2 - 0.3]) {
    for (const bz of [bridgeZ - 3.8, bridgeZ + 3.8]) {
      addBox(0.45, bridgeY, 0.45, null, bx, bridgeY / 2, bz);
    }
  }

  // Lan can thanh sắt dọc màu xám bạc hai bên cầu (nhìn xuyên qua được, vẫn chặn va chạm)
  const railH = 1.12;
  for (const side of [-1, 1]) {
    const rx = bridgeX + side * (bridgeW / 2 - 0.12);
    // Hộp va chạm vô hình giữ người chơi không rơi khỏi cầu
    colliders.push({
      minX: rx - 0.18, maxX: rx + 0.18,
      minY: bridgeY, maxY: bridgeY + railH,
      minZ: bridgeZ - bridgeLen / 2, maxZ: bridgeZ + bridgeLen / 2,
    });
    // Thanh khung ngang trên & dưới
    addBox(0.1, 0.12, bridgeLen, matRail, rx, bridgeY + railH - 0.06, bridgeZ, false, true);
    addBox(0.1, 0.12, bridgeLen, matRail, rx, bridgeY + 0.08, bridgeZ, false, true);
    // Hàng thanh sắt dọc dày sát nhau giống ảnh
    const picketStep = 0.16;
    for (let pz = bridgeZ - bridgeLen / 2 + 0.12; pz <= bridgeZ + bridgeLen / 2 - 0.1; pz += picketStep) {
      deco(0.034, railH - 0.14, 0.034, matRail, rx, bridgeY + railH / 2, pz, { skip: 'tb' });
    }
  }

  // Khung thép xám đỡ mái vòm + các thanh vòm cong + mái nhựa polycarbonate trắng trong mờ
  const archSpringY = bridgeY + 2.35;
  const archR = bridgeW / 2;
  const archPt = (a, k = 1) => [bridgeX + Math.cos(a) * archR * k, archSpringY + Math.sin(a) * archR * 0.46 * k];
  const postZs = [-4.6, -2.76, -0.92, 0.92, 2.76, 4.6];
  for (const dz of postZs) for (const side of [-1, 1]) addBox(0.16, 2.4, 0.16, null, bridgeX + side * (bridgeW / 2 - 0.12), bridgeY + 1.2, bridgeZ + dz, false, true);
  dressBridge({
    B, M, mats: { steel: matBridgeSteel, rail: matRail, poly: matPoly, black: matBlack },
    x: bridgeX, z: bridgeZ, w: bridgeW, len: bridgeLen, deckY: bridgeY, slabT: SLAB_T,
    colX: bridgeW / 2 - 0.3, colZ: [bridgeZ - 3.8, bridgeZ + 3.8], postZs, arch: { y: archSpringY, at: archPt },
  });

  // Vật che chiến thuật nhẹ trên cầu và dưới sân Site B
  const crate = { uv01: true };
  addBox(1.3, 1.25, 1.3, matCrate, bridgeX + 1.1, bridgeY + 0.625, bridgeZ - 1.1, true, true, crate);
  addBox(1.8, 1.5, 1.8, matCrate, bridgeX - 2.0, 0.75, bridgeZ + 1.2, true, true, crate);
  addBox(1.4, 1.2, 2.2, matCrate, bridgeX + 3.2, 0.6, bridgeZ - 0.8, true, true, crate);
  minimapItems.push({ kind: 'bridge', label: 'Cầu B', x: bridgeX, z: bridgeZ, w: bridgeW, d: bridgeLen });

  // ---------------- SÂN KHẤU NHÔ RA TRƯỚC TÒA 2 (Site A - không LED) & TÒA 3 (có LED/TV + cánh cầu vồng + loa) ----------------
  const wingMat = M.sign(canvasTex(512, 512, (g, w, h) => {
    // Cánh xoè nhiều dải màu như phông sân khấu thật
    g.clearRect(0, 0, w, h);
    const colors = ['#d7262d', '#ee6a22', '#f7c31d', '#7dbb3c', '#1b9d6b', '#1f9fd0', '#2a62b8', '#5a3f9e'];
    colors.forEach((c, i) => {
      const a0 = (i / colors.length) * (Math.PI / 2) * 0.96;
      const a1 = ((i + 0.93) / colors.length) * (Math.PI / 2) * 0.96;
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(0, h);
      g.lineTo(Math.cos(a0) * w * 1.35, h - Math.sin(a0) * h * 1.35);
      g.lineTo(Math.cos(a1) * w * 1.35, h - Math.sin(a1) * h * 1.35);
      g.fill();
    });
  }, { repeat: false }), { transparent: true, glow: 0.2 });

  const ledTex = canvasTex(1536, 640, (g, w, h) => {
    const grad = g.createRadialGradient(w / 2, h * 0.45, 40, w / 2, h / 2, w * 0.62);
    grad.addColorStop(0, '#2f8df0');
    grad.addColorStop(0.55, '#1450b4');
    grad.addColorStop(1, '#0b2a70');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(150,215,255,0.18)';
    g.lineWidth = 2;
    for (let k = 0; k < 26; k++) {
      g.beginPath();
      for (let x = 0; x <= w; x += 24) g.lineTo(x, h * 0.62 + k * 9 + Math.sin(x * 0.006 + k * 0.22) * 46);
      g.stroke();
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const f = '"Segoe UI", Roboto, system-ui, sans-serif';
    g.fillStyle = '#eaf6ff';
    g.font = `700 40px ${f}`;
    g.fillText('ĐOÀN TNCS HỒ CHÍ MINH TRƯỜNG THPT UÔNG BÍ', w / 2, 84);
    g.shadowColor = 'rgba(0,20,60,0.6)';
    g.shadowBlur = 14;
    g.fillStyle = '#ffe54a';
    g.font = `900 122px ${f}`;
    g.fillText('CHÀO MỪNG', w / 2, 226);
    g.fillStyle = '#ffffff';
    g.font = `900 86px ${f}`;
    g.fillText('TRƯỜNG THPT UÔNG BÍ', w / 2, 356);
    g.shadowBlur = 0;
    g.fillStyle = '#bfe4ff';
    g.font = `600 44px ${f}`;
    g.fillText('UONG BI HIGH SCHOOL', w / 2, 448);
  }, { repeat: false });
  // Màn LED tự phát sáng, có vệt sáng quét ngang
  const matLed = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: ledTex }, uTime: M.uniforms.uTime },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform sampler2D uMap; uniform float uTime;
      void main() {
        vec3 c = texture2D(uMap, vUv).rgb;
        float sweep = fract(uTime * 0.09) * 3.0 - 0.8;
        c += vec3(0.22, 0.34, 0.48) * smoothstep(0.16, 0.0, abs(vUv.x + vUv.y * 0.35 - sweep));
        c *= 1.02 + 0.05 * sin(uTime * 1.7 + vUv.y * 5.0);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  matLed.userData.noShadow = true;

  const matBannerPole = matChrome;
  const addFrontStage = ({ cx, frontZ, faceDir, hasLed = false, hasTopMotto = false, redCarpet = hasLed }) => {
    // faceDir: +1 hướng ra +Z (Tòa 2 nhìn xuống sân), -1 hướng ra -Z (Tòa 3 nhìn lên sân)
    const yaw = faceDir > 0 ? 0 : Math.PI;
    const stageW = 14.8;
    const stageD = 6.2;
    const stageH = BASE_H;
    const stepCount = 4;
    const stepDepth = 0.48;
    const totalStepD = stepCount * stepDepth;
    const stageMidZ = frontZ + faceDir * (stageD / 2);
    const outerEdgeZ = frontZ + faceDir * stageD;
    const stageMat = redCarpet ? matCarpet : { top: matTile, side: matGranite };
    const stepMat = redCarpet ? matCarpet : matStair;

    // Bục sân khấu (Tòa 3 phủ thảm đỏ, Tòa 2 cùng màu nền tòa nhà)
    addBox(stageW, stageH, stageD, stageMat, cx, stageH / 2, stageMidZ, true, true);
    // 4 bậc tam cấp phía trước + viền bậc sáng + ramp mượt đi lên sân khấu
    for (let i = 0; i < stepCount; i++) {
      const sh = stageH * ((stepCount - i) / stepCount);
      const sz = outerEdgeZ + faceDir * ((i + 0.5) * stepDepth);
      addBox(stageW + i * 0.25, sh, stepDepth + 0.04, stepMat, cx, sh / 2, sz, false, true);
      deco(stageW + i * 0.25, 0.05, 0.05, redCarpet ? matFrameWhite : matGraniteDark, cx, sh - 0.015, sz + faceDir * (stepDepth / 2 + 0.005));
    }
    const rMinZ = Math.min(outerEdgeZ, outerEdgeZ + faceDir * totalStepD);
    const rMaxZ = Math.max(outerEdgeZ, outerEdgeZ + faceDir * totalStepD);
    ramps.push({
      minX: cx - stageW / 2, maxX: cx + stageW / 2,
      minZ: rMinZ, maxZ: rMaxZ,
      axis: 'z',
      fromCoord: faceDir > 0 ? rMaxZ : rMinZ,
      toCoord: faceDir > 0 ? rMinZ : rMaxZ,
      y0: 0,
      y1: stageH,
    });

    // Mái che sảnh sân khấu lớn nhô ra trước (ngang sàn tầng 2 của tòa nhà)
    const canopyY = BASE_H + FLOOR_H;
    const canopyD = stageD + 1.0;
    const canopyW = stageW + 1.2;
    const canopyMidZ = frontZ + faceDir * (canopyD / 2);
    const canopyFrontZ = frontZ + faceDir * canopyD;
    addBox(canopyW, 0.55, canopyD, { top: matConcrete, side: matWall, bottom: matCeiling }, cx, canopyY, canopyMidZ, true, true);
    addBox(canopyW + 0.16, 0.12, canopyD + 0.16, { top: matConcrete, side: matGold }, cx, canopyY + 0.31, canopyMidZ, true, false);
    // Đèn âm trần dưới mái sảnh
    for (const lx of [-4.8, -1.6, 1.6, 4.8]) for (const lz of [2, 4.6]) deco(0.5, 0.04, 0.5, matLamp, cx + lx, canopyY - 0.29, frontZ + faceDir * lz);

    // Biển khẩu hiệu xanh dương chạy ngang mặt trước mái che
    const signW = canopyW - 0.2;
    deco(signW + 0.12, 0.98, 0.1, matFrameWhite, cx, canopyY + 0.06, canopyFrontZ + faceDir * 0.1);
    addSign('THI ĐUA XÂY DỰNG MÔI TRƯỜNG GIÁO DỤC AN TOÀN, LÀNH MẠNH, THÂN THIỆN', SLOGAN_BLUE, signW, 0.88, cx, canopyY + 0.06, canopyFrontZ + faceDir * 0.16, yaw);

    // Hai trụ vuông lớn phía trước sân khấu kèm băng rôn đỏ chữ vàng & đế hoa sen vàng
    const pillarZ = outerEdgeZ - faceDir * 0.55;
    for (const side of [-1, 1]) {
      const px = cx + side * (stageW / 2 - 1.15);
      addBox(1.28, canopyY - stageH, 1.28, matWall, px, stageH + (canopyY - stageH) / 2, pillarZ, true, true);
      deco(1.42, 0.2, 1.42, matWallTrim, px, stageH + 0.1, pillarZ);
      deco(1.38, 0.14, 1.38, matGold, px, canopyY - 0.55, pillarZ);
      const bText = side < 0
        ? 'TRƯỜNG THPT\nUÔNG BÍ\nPHẤN ĐẤU\nTRỞ THÀNH\nTRƯỜNG HỌC\nXÃ HỘI\nCHỦ NGHĨA'
        : 'UONG BI\nHIGH SCHOOL\nSTRIVES TO\nBECOME A\nSOCIALIST\nSCHOOL';
      const banner = signMat(`banner${side}`, () => textTex(bText, {
        w: 512, h: 1100, bg: '#c81d24', fg: '#ffe34d', border: '#ffd23a', borderW: 0.025, size: 0.62,
      }));
      B.plane(banner, 1.1, 2.4, px, stageH + 1.62, pillarZ + faceDir * 0.66, yaw);
      // Đài sen vàng dưới chân băng rôn
      for (let k = -2; k <= 2; k++) {
        const c = px + k * 0.17;
        const zf = pillarZ + faceDir * (0.7 - Math.abs(k) * 0.012);
        B.poly(matGoldMetal, [[c - 0.13, stageH + 0.22, zf], [c + 0.13, stageH + 0.22, zf], [c + 0.15 + k * 0.04, stageH + 0.42, zf], [c + k * 0.07, stageH + 0.64 - Math.abs(k) * 0.05, zf], [c - 0.15 + k * 0.04, stageH + 0.42, zf]], [0, 0, faceDir]);
      }
    }

    // Khẩu hiệu đỏ phía sau sân khấu + 2 cờ đỏ sao vàng treo dọc
    const backBannerZ = frontZ + faceDir * 0.35;
    addSign('NƯỚC CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM MUÔN NĂM', SLOGAN_RED, 10.2, 0.52, cx, BASE_H + 3.05, backBannerZ, yaw);
    deco(10.3, 0.6, 0.05, matRed, cx, BASE_H + 3.05, backBannerZ - faceDir * 0.035);
    const dropFlag = signMat('dropflag', () => canvasTex(256, 512, (g, w, h) => {
      g.fillStyle = '#d8231f';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffe300';
      starPath(g, w / 2, h * 0.42, 70);
      for (let x = 8; x < w; x += 16) { g.beginPath(); g.arc(x, h - 6, 8, 0, 7); g.fill(); }
    }, { repeat: false }));
    for (const side of [-1, 1]) {
      B.plane(dropFlag, 1.0, 1.95, cx + side * 5.75, BASE_H + 1.95, backBannerZ, yaw);
      deco(1.06, 2.0, 0.03, matRed, cx + side * 5.75, BASE_H + 1.95, backBannerZ - faceDir * 0.025);
    }

    // Hàng cờ đỏ trên mép mái che + cột cờ cao chính giữa
    const fz = canopyFrontZ - faceDir * 0.25;
    for (let i = -4; i <= 4; i++) {
      if (i === 0) continue;
      const fx = cx + i * 1.65;
      B.tube(matBannerPole, [fx, canopyY + 0.35, fz], [fx, canopyY + 2.0, fz], 0.025, 0.02, 6);
      B.flag(matPennant, fx, canopyY + 1.96, fz, 1, 0, 0.62, 1.0, 6);
    }
    B.tube(matBannerPole, [cx, canopyY + 0.3, fz], [cx, canopyY + 6.6, fz], 0.06, 0.035, 8);
    B.flag(matFlag, cx, canopyY + 6.5, fz, 1, 0, 1.95, 1.3, 12);

    // Khẩu hiệu xanh dương trên đỉnh tầng 3 ("HIỀN TÀI LÀ NGUYÊN KHÍ CỦA QUỐC GIA")
    if (hasTopMotto) {
      const my = BASE_H + FLOOR_H * 3 + 1.02;
      const mz = frontZ + faceDir * 0.95;
      deco(11.6, 1.14, 0.16, matFrameWhite, cx, my, mz - faceDir * 0.1);
      addSign('HIỀN TÀI LÀ NGUYÊN KHÍ CỦA QUỐC GIA', SLOGAN_BLUE_YELLOW, 11.4, 1.0, cx, my, mz, yaw);
    }

    // Màn hình LED/TV cỡ lớn + 2 cánh cầu vồng + cặp loa sân khấu (CHỈ Tòa 3 có)
    if (hasLed) {
      const screenZ = frontZ + faceDir * 1.15;
      // Bệ đỏ dưới màn LED
      addBox(6.4, 0.36, 0.55, matCarpet, cx, stageH + 0.18, screenZ, true, true);
      // Khung viền màn LED + mặt hiển thị sáng
      addBox(6.4, 2.75, 0.22, matBlack, cx, stageH + 1.72, screenZ - faceDir * 0.08, true, true);
      B.plane(matLed, 6.15, 2.55, cx, stageH + 1.72, screenZ + faceDir * 0.06, yaw);
      B.plane(matLed, 6.15, 2.55, cx, stageH + 1.72, screenZ - faceDir * 0.22, yaw + Math.PI);

      // Hai cánh trang trí cầu vồng xòe sang 2 bên màn LED
      for (const side of [-1, 1]) {
        const mir = side * faceDir > 0 ? [0, 0, 1, 1] : [1, 0, 0, 1];
        const wz = screenZ + faceDir * 0.12;
        B.plane(wingMat, 2.2, 2.6, cx + side * 4.3, stageH + 1.4, wz, yaw, { uvRect: mir });
        B.plane(wingMat, 2.2, 2.6, cx + side * 4.3, stageH + 1.4, wz - faceDir * 0.01, yaw + Math.PI, { uvRect: [mir[2], 0, mir[0], 1] });
      }

      // Cặp loa sân khấu màu đen ở 2 góc trước bục sân khấu
      const matSpeaker = M.std({
        rough: 0.6,
        map: canvasTex(128, 128, (g, w) => {
          g.fillStyle = '#26272b';
          g.fillRect(0, 0, w, w);
          for (const [r, c] of [[52, '#0c0c0e'], [46, '#1f2024'], [34, '#101013'], [15, '#34363c']]) { g.fillStyle = c; g.beginPath(); g.arc(w / 2, w / 2, r, 0, 7); g.fill(); }
        }, { repeat: false }),
      });
      for (const side of [-1, 1]) {
        const sx = cx + side * 5.65;
        const sz = outerEdgeZ - faceDir * 1.45;
        addBox(0.95, 1.1, 0.85, { side: matSpeaker, top: matBlack }, sx, stageH + 0.55, sz, true, true, crate);
        addBox(0.75, 0.72, 0.68, { side: matSpeaker, top: matBlack }, sx, stageH + 1.46, sz, true, true, crate);
      }
    }
  };

  // ---------------- SITE A (Trước sảnh Tòa 2 — sân khấu nhô ra, KHÔNG có màn LED) ----------------
  const siteAX = -7, siteAZ = -22.2;
  B.chunk = 'stageA';
  addFrontStage({ cx: siteAX, frontZ: -32.5, faceDir: 1, hasLed: false, hasTopMotto: false });
  // Thùng che chắn chiến thuật ở Site A
  addBox(2.2, 1.6, 2.2, matCrate, siteAX - 2.4, 0.8, siteAZ + 1.8, true, true, crate);
  addBox(1.6, 1.3, 2.6, matCrate, siteAX + 2.8, 0.65, siteAZ - 1.2, true, true, crate);
  addBox(1.4, 2.1, 1.4, matCrate, siteAX + 0.4, 1.05, siteAZ + 3.4, true, true, crate);
  // Sân khấu chính Tòa 3 (CÓ màn hình LED/TV + cánh cầu vồng + loa + khẩu hiệu đỉnh mái)
  B.chunk = 'stageE';
  addFrontStage({ cx: 9, frontZ: 12.0, faceDir: -1, hasLed: true, hasTopMotto: true });

  // Dấu sơn trên mặt đất: Site A, Site B (tầng 1 & trên cầu), ATK Spawn, DEF Spawn
  B.chunk = 'marks';
  const addGroundMark = (x, y, z, radius, color, letter) => {
    const mat = signMat(`mark-${letter}-${color}`, () => canvasTex(1024, 1024, (g, w) => {
      const c = w / 2;
      g.strokeStyle = color;
      g.lineWidth = 16;
      g.beginPath(); g.arc(c, c, c - 14, 0, 7); g.stroke();
      if (!letter) return;
      g.globalAlpha = 0.14;
      g.fillStyle = color;
      g.beginPath(); g.arc(c, c, c - 14, 0, 7); g.fill();
      g.globalAlpha = 0.9;
      g.font = '900 420px "Segoe UI", system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#ffffff';
      g.fillText(letter, c, c + 24);
      // Sơn cũ bị mòn
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'destination-out';
      const rng = makeRng(letter.charCodeAt(0));
      for (let i = 0; i < 900; i++) {
        g.fillStyle = `rgba(0,0,0,${0.15 + rng() * 0.5})`;
        g.beginPath(); g.arc(rng() * w, rng() * w, 1 + rng() * 5, 0, 7); g.fill();
      }
    }, { repeat: false }), { transparent: true, glow: 0.1, rough: 0.9 });
    B.poly(mat, [[x - radius, y, z + radius], [x + radius, y, z + radius], [x + radius, y, z - radius], [x - radius, y, z - radius]], [0, 1, 0], { uvs: [[0, 0], [1, 0], [1, 1], [0, 1]] });
  };
  addGroundMark(siteAX, 0.02, siteAZ, 5.5, '#e23b36', 'A');
  addGroundMark(bridgeX, 0.02, bridgeZ, 4.6, '#e23b36', 'B');
  addGroundMark(bridgeX, bridgeY + 0.015, bridgeZ, 2.5, '#ffb02e', 'B');
  addGroundMark(CAMPUS_SPAWNS.atk.x, 0.025, CAMPUS_SPAWNS.atk.z, 5.0, '#f0a020', '');
  addGroundMark(CAMPUS_SPAWNS.def.x, 0.02, CAMPUS_SPAWNS.def.z, 5.0, '#38a8e8', '');

  minimapItems.push({ kind: 'site', label: 'A', x: siteAX, z: siteAZ, r: 5.5 });
  minimapItems.push({ kind: 'site', label: 'B', x: bridgeX, z: bridgeZ, r: 4.8 });
  minimapItems.push({ kind: 'spawn_atk', label: 'ATK', x: CAMPUS_SPAWNS.atk.x, z: CAMPUS_SPAWNS.atk.z, r: 4.8 });
  minimapItems.push({ kind: 'spawn_def', label: 'DEF', x: CAMPUS_SPAWNS.def.x, z: CAMPUS_SPAWNS.def.z, r: 4.8 });

  // ---------------- Sân giữa (Mid): Cột cờ, cây xanh & vật cản chiến thuật ----------------
  B.chunk = 'yard';
  // Bục cột cờ giữa sân
  addBox(3.4, 0.55, 3.4, { top: matTile, side: matGraniteBrown }, 6, 0.275, -9);
  deco(3.56, 0.1, 3.56, matGranite, 6, 0.51, -9);
  deco(0.9, 0.35, 0.9, matGraniteBrown, 6, 0.72, -9);
  B.tube(matChrome, [6, 0.55, -9], [6, 11.7, -9], 0.1, 0.05, 12);
  B.geo(matGoldMetal, globeGeo, mat4.makeTranslation(6, 11.8, -9));
  B.flag(matFlag, 6.05, 11.5, -9, 0.94, 0.34, 2.7, 1.8, 14);

  // Cây xanh trong sân (vị trí mô phỏng theo ảnh vệ tinh)
  const treeSpots = [];
  const addTree = (tx, tz, scale = 1.0, big = false) => {
    const trunkH = 3.2 * scale;
    proxy(new THREE.CylinderGeometry(0.32 * scale, 0.45 * scale, trunkH, 8), (m) => m.position.set(tx, trunkH / 2, tz));
    addVeil(2.6 * scale, tx, trunkH + 1.8 * scale, tz);
    addVeil(1.9 * scale, tx + 0.9 * scale, trunkH + 2.4 * scale, tz - 0.6 * scale);
    treeSpots.push([tx, tz]);
    // Bồn cây vuông bao gốc (làm cover bắn nhau ngoài sân Mid)
    const pw = 2.2 * scale;
    addBox(pw, 0.75, pw, { top: matGrass, side: matGranite }, tx, 0.375, tz, true, true);
    for (const s of [-1, 1]) {
      deco(pw + 0.1, 0.1, 0.26, matSidewalk, tx, 0.74, tz + s * (pw / 2 - 0.08));
      deco(0.26, 0.1, pw + 0.1, matSidewalk, tx + s * (pw / 2 - 0.08), 0.74, tz);
    }
    const seed = Math.round(tx * 7 + tz * 3 + 500);
    growShrubs(B, plants.bui, tx - pw / 2 + 0.3, tx + pw / 2 - 0.3, tz - pw / 2 + 0.3, tz + pw / 2 - 0.3, 0.72, 0.42, seed, 16);
    colliders.push({
      minX: tx - 0.5 * scale, maxX: tx + 0.5 * scale,
      minY: 0, maxY: trunkH,
      minZ: tz - 0.5 * scale, maxZ: tz + 0.5 * scale,
    });
    const s = scale;
    // Tán chính nằm trong vùng tán của khuôn; cây cổ thụ có thêm tán cao xoè rộng trên tầm bắn tầng 2
    const canopy = [
      { y: trunkH + 0.9 * s, spread: 1.7 * s, r: 1.25 * s, n: 5 },
      { y: trunkH + 2.4 * s, spread: 1.55 * s, r: 1.35 * s, n: 5 },
      { y: trunkH + 3.7 * s, spread: 0.5 * s, r: 1.3 * s, n: 2 },
    ];
    if (big) canopy.push({ y: 11.2, spread: 4.6, r: 2.3, n: 8 }, { y: 13.4, spread: 2.4, r: 2.4, n: 5 }, { y: 15.2, spread: 0.6, r: 2.0, n: 2 });
    growTree(B, plants, { x: tx, y: 0.72, z: tz, trunkR: 0.34 * s, trunkH: trunkH - 0.72, canopy: canopy.map((c) => ({ ...c, y: c.y - 0.72 })), seed, tint: [0xf2ffd8, 0xffffff, 0xe2f6c4][seed % 3] });
  };

  // Cụm cây lớn phía Đông Nam (ngay gần cổng & đầu Tòa 3 giống ảnh vệ tinh)
  addTree(28, 3, 1.55, true);
  addTree(22, 1, 1.35);
  addTree(34, 4, 1.25);
  // Cây rải rác giữa sân Mid
  addTree(14, -14, 1.0);
  addTree(0, -13, 1.05);
  addTree(-14, -13, 1.0);
  addTree(-23, -4, 1.05);
  addTree(-10, -2, 0.95);
  addTree(4, 2, 0.95);
  // Cụm cây lớn gần DEF Spawn & giữa Tòa 5 - Tòa 6
  addTree(-44, 6, 1.45, true);
  addTree(-36, 4, 1.2);

  // Một số ghế đá & thùng cover nhẹ ngoài sân Mid để tránh bị bắn trống trải
  addBox(2.8, 1.2, 1.2, matCrate, 18, 0.6, -6, true, true, crate);
  addBox(1.4, 1.4, 2.8, matCrate, -16, 0.7, 4, true, true, crate);
  for (const [bx, bz] of [[-2, -18], [16, -24]]) {
    // Bồn cây thấp bằng đá, bụi cây cắt tỉa lấp đầy đúng khối chắn
    addBox(2.4, 0.9, 0.8, null, bx, 0.45, bz);
    deco(2.4, 0.62, 0.8, matGranite, bx, 0.31, bz);
    deco(2.5, 0.08, 0.9, matSidewalk, bx, 0.63, bz);
    growShrubs(B, plants.bui, bx - 1.0, bx + 1.0, bz - 0.24, bz + 0.24, 0.6, 0.38, bx + 40, 26);
  }

  // Xe đỗ là lớp riêng: có trong trận đấu, cất đi khi khám phá map
  const lists = [solids, colliders, minimapItems];
  const before = lists.map((l) => l.length);
  buildParkedCars({ B, M, addBox, signMat, minimapItems });
  const parked = lists.map((l, i) => l.slice(before[i]));
  let parkedOn = true;
  B.chunk = 'yard';

  // Lá khô rơi trên sân quanh gốc cây
  {
    const rng = makeRng(808);
    const fallen = M.std({
      rough: 1, vertexColors: true, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      map: canvasTex(32, 32, (g) => { g.fillStyle = '#fff'; g.beginPath(); g.ellipse(16, 16, 15, 7, 0.4, 0, 7); g.fill(); }, { repeat: false }),
    });
    fallen.userData.noShadow = true;
    const cols = [0xb98a2f, 0x8f6a2c, 0xa3a045, 0xc26f2a].map((c) => new THREE.Color(c));
    for (const [tx, tz] of treeSpots) {
      for (let i = 0; i < 46; i++) {
        const a = rng() * 6.283;
        const r = 1.8 + rng() * rng() * 7;
        const x = tx + Math.cos(a) * r;
        const z = tz + Math.sin(a) * r;
        if (z > 5 && x > -26) continue; // không rải lên bậc sân khấu và Tòa 3
        const b = rng() * 6.283;
        const s = 0.07 + rng() * 0.06;
        const [c, d] = [Math.cos(b) * s, Math.sin(b) * s];
        B.poly(fallen, [[x - c + d, 0.014, z - d - c], [x - c - d, 0.014, z - d + c], [x + c - d, 0.014, z + d + c], [x + c + d, 0.014, z + d - c]], [0, 1, 0], { uvs: [[0, 0], [0, 1], [1, 1], [1, 0]], color: cols[(rng() * 4) | 0] });
      }
    }
  }

  // Sân bóng rổ, cầu lông, đường chạy sơn trên mặt sân phía Tây (theo sa bàn)
  B.chunk = 'marks';
  paintCourts({ B, M });

  // Dải cây thấp sát chân tường (dưới 40 cm, không che được người)
  B.chunk = 'plants';
  const bed = (x0, x1, z0, z1, h, seed, kerb) => {
    deco(x1 - x0, 0.05, z1 - z0, matSoil, (x0 + x1) / 2, 0.025, (z0 + z1) / 2, { skip: 'b' });
    if (kerb) deco(x1 - x0 + 0.1, 0.12, 0.12, matGranite, (x0 + x1) / 2, 0.06, kerb > 0 ? z1 : z0);
    growShrubs(B, plants.bui, x0 + 0.1, x1 - 0.1, z0 + 0.12, z1 - 0.12, 0.04, h, seed, 11);
  };
  // Lưng Tòa 3 nhìn ra đường giữa hai dãy nhà, chừa chỗ quanh bãi B
  bed(-22.8, -13, 24.42, 25.25, 0.36, 1, 1);
  bed(1.5, 40.8, 24.42, 25.25, 0.36, 2, 1);
  // Chân tường rào Bắc, Nam, Tây
  bed(-65, 18, -51.65, -51.1, 0.36, 3, 1);
  bed(-65, 56, 51.1, 51.65, 0.36, 4, -1);
  deco(0.55, 0.05, 101, matSoil, -65.42, 0.025, 0, { skip: 'b' });
  deco(0.1, 0.12, 101, matGranite, -65.12, 0.06, 0);
  growShrubs(B, plants.bui, -65.62, -65.2, -50.4, 50.4, 0.04, 0.36, 5, 11);
  // Vạn tuế và tùng tháp ngay sau tường rào, ngọn nhô lên khỏi tường (người chơi không ra được chỗ này)
  {
    let k = 0;
    for (let x = -62; x < 54; x += 5.8) for (const sd of [-1, 1]) {
      if (++k % 3) growCone(B, plants, x + (k % 5) * 0.3, 0, sd * 53.4, 3.0 + (k % 4) * 0.35, 0.75, k);
      else growCycad(B, plants, x, 0.9, sd * 53.5, 1.5, k);
    }
    for (let z = -48; z < 50; z += 5.8) {
      if (++k % 3) growCone(B, plants, -67.3, 0, z, 3.0 + (k % 4) * 0.35, 0.75, k);
      else growCycad(B, plants, -67.4, 0.9, z, 1.5, k);
    }
  }

  // Cây và đèn đường trên vỉa hè, cây sát tường rào phía Tây (ngoài vùng đi lại)
  B.chunk = 'street';
  [-24, -16.5, 9.5, 17, 24.5, 40].forEach((z, i) => {
    growTree(B, plants, {
      x: gateX - 0.02, y: 0, z, trunkR: 0.11, trunkH: 3.4, seed: 60 + i, white: false, tint: 0xf4ffd8, density: 0.8,
      canopy: [{ y: 4.6, spread: 0.9, r: 0.95, n: 4 }, { y: 5.6, spread: 0.3, r: 0.95, n: 2 }],
    });
  });
  for (const z of [-46, -28, 13, 31, 47]) {
    const px = 82.2;
    B.tube(matBridgeSteel, [px, 0, z], [px, 8.2, z], 0.1, 0.06, 8);
    B.tube(matBridgeSteel, [px, 8.2, z], [px - 1.8, 8.7, z], 0.05, 0.04, 6);
    deco(0.8, 0.1, 0.26, matFrameWhite, px - 2.1, 8.72, z);
  }

  // ---------------- Cảnh vật xung quanh trường ----------------
  buildTown(B, town);
  parkVehicles(B, town);
  // Dây điện dọc phố
  B.chunk = 'world-road';
  for (let z = -130; z <= 130; z += 26) {
    B.tube(town.stone, [83.6, 0, z], [83.6, 9, z], 0.17, 0.12, 6);
    B.box(town.plain, 1.7, 0.12, 0.12, 83.6, 8.4, z, { color: new THREE.Color(0x777777) });
    if (z + 26 > 130) continue;
    for (const ox of [-0.7, 0, 0.7]) {
      for (let k = 0; k < 8; k++) {
        const sag = (t) => 8.45 - 4 * 0.7 * t * (1 - t);
        B.tube(town.plain, [83.6 + ox, sag(k / 8), z + (k / 8) * 26], [83.6 + ox, sag((k + 1) / 8), z + ((k + 1) / 8) * 26], 0.018, 0.018, 3, new THREE.Color(0x1b1b1b));
      }
    }
  }

  const triangles = B.build(group);

  // ---------------- Vật chuyển động ----------------
  const followSky = buildSky(group, M);
  const updateTraffic = buildTraffic(group, town, () => new Batcher());
  const updateLife = buildLife(group, M, T.leaf, treeSpots);

  // Quạt trần trong lớp học
  const blades = [];
  for (let k = 0; k < 3; k++) {
    const g = new THREE.BoxGeometry(0.62, 0.012, 0.13);
    g.translate(0.42, 0, 0);
    g.rotateY((k * Math.PI * 2) / 3);
    blades.push(g);
  }
  const hub = new THREE.CylinderGeometry(0.11, 0.13, 0.12, 10);
  const fanGeo = mergeGeometries([...blades, hub]);
  const fans = new THREE.InstancedMesh(fanGeo, M.std({ color: 0xf4f4f0, rough: 0.4 }), fanSpots.length);
  fans.frustumCulled = false;
  fans.raycast = () => {};
  group.add(fans);
  const fanM = new THREE.Matrix4();
  const updateFans = (t) => {
    fanSpots.forEach((p, i) => {
      fanM.makeRotationY(t * (7 + (i % 3)) + i);
      fanM.setPosition(p[0], p[1], p[2]);
      fans.setMatrixAt(i, fanM);
    });
    fans.instanceMatrix.needsUpdate = true;
  };

  // ---------------- Ánh sáng ----------------
  const hemi = new THREE.HemisphereLight(0xe9f1ff, 0xe6dccb, 2.6);
  const sun = new THREE.DirectionalLight(0xffedcc, 2.55);
  const target = new THREE.Object3D();
  target.position.set(2, 0, 0);
  sun.target = target;
  sun.position.copy(SUN_DIR).multiplyScalar(130).add(target.position);
  group.add(hemi, sun, target);
  if (renderer) {
    // Map đứng yên nên bóng nắng chỉ vẽ MỘT lần, sau đó mỗi khung hình dùng lại
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    sun.castShadow = true;
    const size = Math.min(LOW_END ? 2048 : 4096, renderer.capabilities.maxTextureSize);
    sun.shadow.mapSize.set(size, size);
    const view = new THREE.Matrix4().lookAt(sun.position, target.position, new THREE.Vector3(0, 1, 0)).setPosition(sun.position).invert();
    const box = new THREE.Box3();
    const p = new THREE.Vector3();
    for (const x of [-69, 66]) for (const y of [0, 22]) for (const z of [-54, 54]) box.expandByPoint(p.set(x, y, z).applyMatrix4(view));
    const c = sun.shadow.camera;
    c.left = box.min.x; c.right = box.max.x; c.bottom = box.min.y; c.top = box.max.y;
    c.near = Math.max(1, -box.max.z - 5); c.far = -box.min.z + 5;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.05;
    sun.shadow.autoUpdate = false;
    sun.shadow.needsUpdate = true;
  }

  // Độ thoáng trời: tính từ chính các khối khuôn
  const shade = frame.children.filter((m) => m.geometry === unitBox && !parked[0].includes(m)).map((m) => ({
    minX: m.position.x - m.scale.x / 2, maxX: m.position.x + m.scale.x / 2,
    minY: m.position.y - m.scale.y / 2, maxY: m.position.y + m.scale.y / 2,
    minZ: m.position.z - m.scale.z / 2, maxZ: m.position.z + m.scale.z / 2,
  }));
  // Bình thường dùng ánh sáng nướng sẵn; không nạp được thì tự tính độ thoáng trời tại chỗ
  let disposeLight = null;
  let gone = false;
  const ready = loadBakedLight(M, '/images/truong/anh-sang.bin').then((d) => { disposeLight = d; }, (err) => {
    console.warn('Map trường: không nạp được ánh sáng nướng sẵn', err);
    const vis = buildSkyVisibility(M, shade, CAMPUS_BOUNDS);
    disposeLight = () => vis.dispose();
  }).then(() => { if (gone) disposeLight(); });

  scene.add(group);
  // Khối khuôn đứng yên: chốt ma trận một lần rồi bỏ qua ở mọi khung hình sau
  frame.updateMatrixWorld(true);
  frame.traverse((o) => { o.matrixAutoUpdate = false; });
  frame.matrixWorldAutoUpdate = false;

  // Vị trí gợi ý đặt hình nộm tập bắn tại các góc chiến thuật
  const floor2 = BASE_H + FLOOR_H;
  const dummySpots = [
    { x: siteAX, y: 0, z: siteAZ, moving: false },
    { x: bridgeX, y: floor2, z: bridgeZ, moving: true, range: 2.2, speed: 2.4 },
    { x: bridgeX + 2, y: 0, z: bridgeZ + 1, moving: false },
    { x: 10, y: 0, z: -8, moving: true, range: 4.5, speed: 3.0 },
    { x: -13, y: floor2, z: -33.2, moving: false }, // Hành lang tầng 2 Tòa 2
    { x: 12, y: floor2, z: 12.8, moving: false },   // Hành lang tầng 2 Tòa 3
    { x: -36.8, y: floor2, z: -15, moving: false }, // Hành lang tầng 2 Tòa 5
  ];

  return {
    group, sun, solids, colliders, ramps, minimapItems, dummySpots, triangles,
    // Bật hoặc cất xe đỗ: cả hình, khối chặn đạn, va chạm và ký hiệu trên bản đồ nhỏ
    setParkedCars(on) {
      if (on === parkedOn) return;
      parkedOn = on;
      lists.forEach((list, i) => {
        if (on) list.push(...parked[i]);
        else for (const it of parked[i]) list.splice(list.indexOf(it), 1);
      });
      for (const m of parked[0]) m.visible = on;
      for (const m of group.children) if (m.name === 'campus:parking') m.visible = on;
    },
    // Màu trời và sương của map (gọi khi vào map)
    applyEnvironment(s) {
      s.background = new THREE.Color(HORIZON);
      s.fog = new THREE.Fog(HORIZON, 95, 330);
    },
    // Gọi mỗi khung hình: cờ bay, lá đung đưa, xe chạy, chim, quạt trần, mây trôi
    update(t, camera) {
      M.uniforms.uTime.value = t % 3600;
      followSky(camera);
      updateTraffic(t);
      updateLife(t);
      updateFans(t);
    },
    ready, // xong khi ánh sáng đã nạp
    dispose() { gone = true; disposeLight?.(); },
  };
}

/**
 * Xử lý va chạm 3D nhiều tầng + leo cầu thang mượt cho Map Trường THPT Uông Bí.
 */
export function resolveCampusPhysics(pos, vel, radius, colliders, ramps, onStepSound) {
  const playerH = 1.72;
  const stepHeight = 0.72;

  // 1. Tìm cao độ mặt sàn cao nhất đang đỡ dưới chân (từ mặt đất y=0, ramp cầu thang, hoặc đỉnh hộp)
  let supportY = 0;
  for (const r of ramps) {
    if (pos.x >= r.minX - radius * 0.5 && pos.x <= r.maxX + radius * 0.5 &&
        pos.z >= r.minZ - radius * 0.5 && pos.z <= r.maxZ + radius * 0.5) {
      const coord = r.axis === 'x' ? pos.x : pos.z;
      const t = Math.max(0, Math.min(1, (coord - r.fromCoord) / (r.toCoord - r.fromCoord)));
      const ry = r.y0 + t * (r.y1 - r.y0);
      if (ry <= pos.y + stepHeight + 0.25 && ry > supportY) supportY = ry;
    }
  }
  for (const b of colliders) {
    if (pos.x + radius * 0.7 > b.minX && pos.x - radius * 0.7 < b.maxX &&
        pos.z + radius * 0.7 > b.minZ && pos.z - radius * 0.7 < b.maxZ) {
      if (b.maxY <= pos.y + stepHeight && b.maxY > supportY) {
        supportY = b.maxY;
      }
    }
  }

  let onGround = false;
  if (pos.y <= supportY + 0.04 && vel.y <= 0.1) {
    if (vel.y < -3.2 && onStepSound) onStepSound();
    pos.y = supportY;
    vel.y = 0;
    onGround = true;
  }

  // 2. Va chạm ngang (Circle vs AABB) với các vật thể cắt ngang thân người chơi
  for (let pass = 0; pass < 2; pass++) {
    for (const b of colliders) {
      if (b.maxY <= pos.y + stepHeight || b.minY >= pos.y + playerH - 0.08) continue;
      const cx = Math.max(b.minX, Math.min(pos.x, b.maxX));
      const cz = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          pos.x += (dx / dist) * push;
          pos.z += (dz / dist) * push;
        } else {
          // Đang lọt vào trong hộp: đẩy ra cạnh gần nhất
          const dLeft = Math.abs(pos.x - b.minX);
          const dRight = Math.abs(b.maxX - pos.x);
          const dBack = Math.abs(pos.z - b.minZ);
          const dFront = Math.abs(b.maxZ - pos.z);
          const m = Math.min(dLeft, dRight, dBack, dFront);
          if (m === dLeft) pos.x = b.minX - radius;
          else if (m === dRight) pos.x = b.maxX + radius;
          else if (m === dBack) pos.z = b.minZ - radius;
          else pos.z = b.maxZ + radius;
        }
      }
    }
  }

  // 3. Chạm trần khi nhảy dưới sàn tầng 2 / cầu tầng 2
  if (vel.y > 0) {
    for (const b of colliders) {
      if (pos.x + radius * 0.6 > b.minX && pos.x - radius * 0.6 < b.maxX &&
          pos.z + radius * 0.6 > b.minZ && pos.z - radius * 0.6 < b.maxZ) {
        if (b.minY > pos.y + 0.9 && b.minY < pos.y + playerH) {
          pos.y = b.minY - playerH;
          vel.y = 0;
        }
      }
    }
  }

  // 4. Giới hạn ngoài khuôn viên bản đồ
  pos.x = Math.max(CAMPUS_BOUNDS.minX + radius, Math.min(CAMPUS_BOUNDS.maxX - radius, pos.x));
  pos.z = Math.max(CAMPUS_BOUNDS.minZ + radius, Math.min(CAMPUS_BOUNDS.maxZ - radius, pos.z));

  return onGround;
}

// Nhà, xe, bãi bom đứng yên nên chỉ vẽ một lần rồi dán lại mỗi khung hình
let minimapBase = null;
function minimapBackground(w, h, items) {
  const b = minimapBase;
  if (b && b.w === w && b.h === h && b.items === items && b.count === items.length) return b.canvas;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  paintMinimapBase(canvas.getContext('2d'), w, h, items);
  minimapBase = { w, h, items, count: items.length, canvas }; // count đổi khi bật hoặc cất xe đỗ
  return canvas;
}

function minimapScale(w, h) {
  const scX = (w - 16) / (CAMPUS_BOUNDS.maxX - CAMPUS_BOUNDS.minX);
  const scZ = (h - 16) / (CAMPUS_BOUNDS.maxZ - CAMPUS_BOUNDS.minZ);
  return { scX, scZ, mapX: (x) => (x - CAMPUS_BOUNDS.minX) * scX + 8, mapZ: (z) => (z - CAMPUS_BOUNDS.minZ) * scZ + 8 };
}

function paintMinimapBase(ctx, w, h, minimapItems) {
  ctx.fillStyle = 'rgba(11, 18, 32, 0.86)';
  ctx.fillRect(0, 0, w, h);

  const { scX, scZ, mapX, mapZ } = minimapScale(w, h);

  // Sân trường & đường Lựng Xanh
  ctx.fillStyle = '#334155';
  ctx.fillRect(mapX(-66), mapZ(-52), 123 * scX, 104 * scZ);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(mapX(58), mapZ(-52), 16 * scX, 104 * scZ);

  for (const it of minimapItems) {
    if (it.kind === 'car') {
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(mapX(it.x - it.w / 2), mapZ(it.z - it.d / 2), it.w * scX, it.d * scZ);
    } else if (it.kind === 'building' || it.kind === 'gym' || it.kind === 'pool' || it.kind === 'bridge') {
      const rx = mapX(it.x - it.w / 2);
      const ry = mapZ(it.z - it.d / 2);
      const rw = it.w * scX;
      const rh = it.d * scZ;
      ctx.fillStyle = it.kind === 'building' ? '#b45309'
        : it.kind === 'gym' ? '#0f766e'
        : it.kind === 'pool' ? '#2563eb'
        : '#f59e0b';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 9px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (it.kind === 'bridge') continue; // chữ B của bãi bom nằm ngay trên cầu
      ctx.fillText(it.label.replace('TÒA ', ''), rx + rw / 2, ry + rh / 2);
    } else if (it.kind === 'site' || it.kind === 'spawn_atk' || it.kind === 'spawn_def') {
      const cx = mapX(it.x), cy = mapZ(it.z);
      ctx.beginPath();
      ctx.arc(cx, cy, it.r * scX, 0, Math.PI * 2);
      ctx.fillStyle = it.kind === 'site' ? 'rgba(239,68,68,0.35)'
        : it.kind === 'spawn_atk' ? 'rgba(245,158,11,0.35)'
        : 'rgba(56,189,248,0.35)';
      ctx.fill();
      ctx.strokeStyle = it.kind === 'site' ? '#f87171' : it.kind === 'spawn_atk' ? '#fbbf24' : '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 9px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(it.label, cx, cy);
    }
  }
}

// Quả bom: ô vàng cam lõi đỏ, viền tối để nổi trên nền nào cũng thấy
function paintBombMark(ctx, x, y, s, color = '#fbbf24') {
  ctx.fillStyle = '#111827';
  ctx.fillRect(x - s - 1, y - s - 1, s * 2 + 2, s * 2 + 2);
  ctx.fillStyle = color;
  ctx.fillRect(x - s, y - s, s * 2, s * 2);
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(x - s * 0.4, y - s * 0.4, s * 0.8, s * 0.8);
}

const onFloor2 = (y) => y >= 3.0;

/**
 * Vẽ Minimap 2D góc nhìn từ trên xuống (khớp ảnh vệ tinh) lên canvas nhỏ ở góc HUD.
 * intel: kết quả của minimapIntel() (đồng đội, bom), đã lọc theo đội. Không có thì chỉ vẽ map và chính mình.
 * now: giây, để nhấp nháy bom đã đặt.
 */
export function drawCampusMinimap(ctx, w, h, minimapItems, playerPos, playerYaw, intel = null, now = 0) {
  const { scX, mapX, mapZ } = minimapScale(w, h);
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(minimapBackground(w, h, minimapItems), 0, 0);

  const blink = now % 0.8 < 0.45;
  if (intel?.site && blink) { // điểm đang có bom: cả hai đội đều đã được báo
    const it = minimapItems.find((q) => q.kind === 'site' && q.label === intel.site);
    if (it) {
      ctx.beginPath();
      ctx.arc(mapX(it.x), mapZ(it.z), it.r * scX + 3, 0, Math.PI * 2);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }

  // Đồng đội đã chết: dấu x mờ, vẽ dưới cùng
  ctx.lineCap = 'round';
  for (const m of intel?.mates || []) {
    if (m.alive) continue;
    const [x, y] = [mapX(m.x), mapZ(m.z)];
    for (const [color, width] of [['rgba(2, 6, 23, 0.8)', 3.6], ['#94a3b8', 1.6]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x - 2.6, y - 2.6); ctx.lineTo(x + 2.6, y + 2.6);
      ctx.moveTo(x + 2.6, y - 2.6); ctx.lineTo(x - 2.6, y + 2.6);
      ctx.stroke();
    }
  }
  ctx.lineCap = 'butt';

  if (intel?.bomb) {
    const { x, z, state } = intel.bomb;
    paintBombMark(ctx, mapX(x), mapZ(z), 3.6, state === 'defused' ? '#22c55e' : state === 'planted' && blink ? '#ef4444' : '#fbbf24');
  }

  // Đồng đội: mũi tên theo hướng nhìn; khác tầng với mình thì chỉ có viền
  for (const m of intel?.mates || []) {
    if (!m.alive) continue;
    const [x, y] = [mapX(m.x), mapZ(m.z)];
    const [dx, dz] = [-Math.sin(m.yaw), -Math.cos(m.yaw)];
    ctx.beginPath();
    ctx.moveTo(x + dx * 6, y + dz * 6);
    ctx.lineTo(x - dx * 3.6 - dz * 4, y - dz * 3.6 + dx * 4);
    ctx.lineTo(x - dx * 1.6, y - dz * 1.6);
    ctx.lineTo(x - dx * 3.6 + dz * 4, y - dz * 3.6 - dx * 4);
    ctx.closePath();
    const same = onFloor2(m.y) === onFloor2(playerPos.y);
    ctx.strokeStyle = same ? '#0b1220' : '#67e8f9';
    ctx.lineWidth = same ? 1.8 : 1.6;
    ctx.fillStyle = same ? '#67e8f9' : 'rgba(11, 18, 32, 0.85)';
    if (same) ctx.stroke();
    ctx.fill();
    if (!same) ctx.stroke();
    if (m.bomb) paintBombMark(ctx, x + 6.5, y - 6.5, 2.4);
  }

  // Vị trí & hướng nhìn người chơi
  const px = mapX(playerPos.x);
  const py = mapZ(playerPos.z);
  const dirX = -Math.sin(playerYaw);
  const dirZ = -Math.cos(playerYaw);
  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(px + dirX * 10, py + dirZ * 10);
  ctx.stroke();

  ctx.fillStyle = '#22c55e';
  ctx.beginPath();
  ctx.arc(px, py, 3.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  if (intel?.carrying) paintBombMark(ctx, px + 6.5, py - 6.5, 2.4);

  // Ghi tầng hiện tại
  const floorLabel = onFloor2(playerPos.y) ? 'Tầng 2' : 'Tầng 1';
  ctx.fillStyle = 'rgba(15,23,42,0.85)';
  ctx.fillRect(4, h - 18, 52, 14);
  ctx.fillStyle = '#fef08a';
  ctx.font = 'bold 9px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(floorLabel, 8, h - 11);
}
