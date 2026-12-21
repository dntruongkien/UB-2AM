// Mô hình 3D tạm thời (Blockout) Map Trường THPT Uông Bí cho chế độ UB Tactical (FPS).
// Bố cục dựa theo ảnh vệ tinh & góc nhìn cổng đường Lựng Xanh:
//   - Tòa 1 (4 tầng), Tòa 2 (3 tầng), Tòa 3 (3 tầng), Tòa 4 (5 tầng), Tòa 5 (3 tầng): lên được tầng 1 & tầng 2.
//   - Tòa 6 (Phòng thể chất cầu lông): 1 tầng trần cao ngang 2 tầng, không vào được.
//   - Bể bơi (mái xanh) nằm ngay cạnh phía Tây Tòa 6.
//   - Site A: trước sảnh Tòa 2.
//   - Site B: giữa Tòa 3 & Tòa 4, có cây cầu tầng 2 nối thẳng Tòa 3 <-> Tòa 4.
//   - ATK Spawn: cổng chính (đường Lựng Xanh, phía Đông). DEF Spawn: sân phía Tây.

import * as THREE from 'three';

export const CAMPUS_BOUNDS = { minX: -68, maxX: 74, minZ: -54, maxZ: 54 };
export const CAMPUS_SPAWNS = {
  atk: { x: 65, y: 0, z: -4, yaw: Math.PI / 2 },   // Cổng chính nhìn vào sân trường (-X)
  def: { x: -53, y: 0, z: 5, yaw: -Math.PI / 2 },  // Sân Tây nhìn ra giữa sân (+X)
};

const FLOOR_H = 3.6;
const BASE_H = 0.88; // Độ cao lớp móng/đế dưới cùng (ngang đúng mặt sân khấu Tòa 2 & Tòa 3)
const SLAB_T = 0.35;
const RAIL_H = 1.05;

function makeSignTexture(text, bg, fg, w = 512, h = 128, fontSize = 36) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.fillStyle = fg;
  g.font = `800 ${fontSize}px system-ui, "Segoe UI", sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeSpriteLabel(text, color = '#ffffff', bg = 'rgba(15,23,42,0.78)', scaleX = 5.5, scaleY = 1.6) {
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 112;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.beginPath();
  g.roundRect(8, 8, 368, 96, 18);
  g.fill();
  g.strokeStyle = color;
  g.lineWidth = 4;
  g.stroke();
  g.fillStyle = color;
  g.font = '800 42px system-ui, "Segoe UI", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 192, 56);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  s.scale.set(scaleX, scaleY, 1);
  return s;
}

function makeGroundTileTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#c8c3b8';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#b4aea2';
  g.lineWidth = 3;
  for (let i = 0; i <= 256; i += 64) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeWoodDeckTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#7c583c';
  g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) {
    g.fillStyle = y % 32 === 0 ? '#876042' : '#735036';
    g.fillRect(0, y, 256, 13);
    g.fillStyle = '#47301e';
    g.fillRect(0, y + 13, 256, 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildUongBiCampus(scene) {
  const group = new THREE.Group();
  const solids = [];     // Mesh cho raycast đạn & decal
  const colliders = [];  // AABB { minX, maxX, minY, maxY, minZ, maxZ }
  const ramps = [];      // Cầu thang dốc { minX, maxX, minZ, maxZ, axis, fromCoord, toCoord, y0, y1 }
  const minimapItems = [];

  // Vật liệu dùng chung (tông màu vàng kem + mái đỏ ngói giống ảnh Trường THPT Uông Bí)
  const matWall = new THREE.MeshStandardMaterial({ color: 0xf0dfaa, roughness: 0.85 });
  const matWallTrim = new THREE.MeshStandardMaterial({ color: 0xe3cb86, roughness: 0.8 });
  const matWallDark = new THREE.MeshStandardMaterial({ color: 0xdcc78e, roughness: 0.88 });
  const matFloor = new THREE.MeshStandardMaterial({ color: 0xd1cdc4, roughness: 0.9 });
  const matRoofRed = new THREE.MeshStandardMaterial({ color: 0x9c3d3d, roughness: 0.82 });
  const matRoofLight = new THREE.MeshStandardMaterial({ color: 0xd9cbb8, roughness: 0.86 });
  const matGymRoof = new THREE.MeshStandardMaterial({ color: 0x264653, roughness: 0.65, metalness: 0.15 });
  const matGymWall = new THREE.MeshStandardMaterial({ color: 0xdce3e8, roughness: 0.82 });
  const matPoolRoof = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.55, metalness: 0.1 });
  const matPoolWater = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.2, metalness: 0.1 });
  const matGlass = new THREE.MeshStandardMaterial({ color: 0x263849, roughness: 0.25, metalness: 0.5 });
  const matMetal = new THREE.MeshStandardMaterial({ color: 0x2b3440, roughness: 0.55, metalness: 0.6 });
  const matFenceGreen = new THREE.MeshStandardMaterial({ color: 0x2f5d50, roughness: 0.55, metalness: 0.4 });
  const matStair = new THREE.MeshStandardMaterial({ color: 0xb8b3a8, roughness: 0.9 });
  const matBridge = new THREE.MeshStandardMaterial({ color: 0xe6d6a8, roughness: 0.8 });
  const matBridgeSteel = new THREE.MeshStandardMaterial({ color: 0x5c6875, roughness: 0.45, metalness: 0.55 });
  const matBridgeRail = new THREE.MeshStandardMaterial({ color: 0x9aa4b2, roughness: 0.45, metalness: 0.5 });
  const matPolyCanopy = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.56, roughness: 0.25, side: THREE.DoubleSide });
  const matChrome = new THREE.MeshStandardMaterial({ color: 0xdce3ec, roughness: 0.2, metalness: 0.85 });
  const matGraniteLedge = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.42, metalness: 0.1 });
  const matColumnAccent = new THREE.MeshStandardMaterial({ color: 0xdca93a, roughness: 0.68 });
  const matWhiteFrame = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.52 });
  const matCeilingLamp = new THREE.MeshStandardMaterial({ color: 0xfffbeb, emissive: 0xfef3c7, emissiveIntensity: 0.65, roughness: 0.3 });
  const matCrate = new THREE.MeshStandardMaterial({ color: 0x8b6b4a, roughness: 0.88 });
  const matBench = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.85 });
  const matAsphalt = new THREE.MeshStandardMaterial({ color: 0x47505c, roughness: 0.94 });
  const matGrass = new THREE.MeshStandardMaterial({ color: 0x4d7c4f, roughness: 0.95 });
  const matTrunk = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.95 });
  const matLeaf1 = new THREE.MeshStandardMaterial({ color: 0x2d6a4f, roughness: 0.9 });
  const matLeaf2 = new THREE.MeshStandardMaterial({ color: 0x40916c, roughness: 0.88 });

  const addBox = (w, h, d, mat, x, y, z, collide = true, raycast = true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    group.add(m);
    if (raycast) solids.push(m);
    if (collide) {
      colliders.push({
        minX: x - w / 2, maxX: x + w / 2,
        minY: y - h / 2, maxY: y + h / 2,
        minZ: z - d / 2, maxZ: z + d / 2,
      });
    }
    return m;
  };

  // ---------------- Nền đất, sân trường & đường Lựng Xanh ----------------
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(240, 200), matGrass);
  grass.rotation.x = -Math.PI / 2;
  grass.position.set(0, -0.05, 0);
  group.add(grass);
  solids.push(grass);

  const yardTex = makeGroundTileTexture();
  yardTex.repeat.set(36, 28);
  const yardMat = new THREE.MeshStandardMaterial({ map: yardTex, roughness: 0.92 });
  const yard = new THREE.Mesh(new THREE.PlaneGeometry(126, 106), yardMat);
  yard.rotation.x = -Math.PI / 2;
  yard.position.set(-5, 0, 0);
  group.add(yard);
  solids.push(yard);

  // Đường Lựng Xanh (phía Đông, nơi ATK Spawn) & vỉa hè lát gạch trắng dọc tường rào
  const road = new THREE.Mesh(new THREE.PlaneGeometry(20, 140), matAsphalt);
  road.rotation.x = -Math.PI / 2;
  road.position.set(70, 0.01, 0);
  group.add(road);
  solids.push(road);

  const matSidewalk = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.88 });
  const matGraniteBase = new THREE.MeshStandardMaterial({ color: 0x785c4b, roughness: 0.72 });
  const matYellowRoad = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  const matElectricBox = new THREE.MeshStandardMaterial({ color: 0xb8b5a6, roughness: 0.75, metalness: 0.15 });
  const matRedGate = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.5, metalness: 0.45 });

  // Vỉa hè lát gạch trắng chạy dọc mặt tiền phía Đông (chừa lối lái xe vào cổng chính)
  const gateX = 57;
  const gateZ = -4;
  addBox(4.2, 0.14, 41, matSidewalk, gateX + 2.4, 0.07, -31.5, false, true);
  addBox(4.2, 0.14, 49, matSidewalk, gateX + 2.4, 0.07, 27.5, false, true);

  // Vạch kẻ đường trắng, vạch qua đường 2 bên cổng & vạch giảm tốc vàng phía Nam (gần Tòa 4 / G)
  const whiteMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });
  for (let z = -60; z <= 60; z += 8) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 3.8), whiteMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(69, 0.025, z);
    group.add(dash);
  }
  // Vạch qua đường trắng 2 bên cổng chính
  for (const cz of [gateZ - 11.5, gateZ + 11.5]) {
    for (let i = -2; i <= 2; i++) {
      const zebra = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 0.62), whiteMat);
      zebra.rotation.x = -Math.PI / 2;
      zebra.position.set(63.5, 0.026, cz + i * 1.25);
      group.add(zebra);
    }
  }
  // Vạch giảm tốc màu vàng ở đầu Nam đường Lựng Xanh (gần Tòa 4 giống ảnh 1)
  for (let i = 0; i < 6; i++) {
    const yStrip = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 0.45), matYellowRoad);
    yStrip.rotation.x = -Math.PI / 2;
    yStrip.position.set(64.5, 0.026, 36 + i * 1.15);
    group.add(yStrip);
  }

  // ---------------- Cổng Trường THPT Uông Bí (Vòm cổ điển, 4 cột tròn, bệ đá nâu, 2 nhà bảo vệ 2 bên) ----------------
  // Bệ đá hoa cương nâu bậc tam cấp hai bên trụ cổng
  addBox(3.4, 1.35, 3.6, matGraniteBase, gateX, 0.675, gateZ - 5.4);
  addBox(3.4, 1.35, 3.6, matGraniteBase, gateX, 0.675, gateZ + 5.4);
  // Khối trụ cổng chính + cặp cột tròn đôi cổ điển mỗi bên
  addBox(2.4, 5.2, 2.8, matWall, gateX, 3.95, gateZ - 5.4);
  addBox(2.4, 5.2, 2.8, matWall, gateX, 3.95, gateZ + 5.4);
  for (const side of [-1, 1]) {
    const cz = gateZ + side * 5.4;
    for (const dz of [-0.95, 0.95]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 5.2, 12), matWall);
      col.position.set(gateX + 1.25, 3.95, cz + dz);
      group.add(col);
    }
    // Nhà bảo vệ nhỏ 2 bên cổng có cửa vòm kính tối màu
    const gz = gateZ + side * 8.1;
    addBox(2.6, 1.1, 2.4, matGraniteBase, gateX, 0.55, gz);
    addBox(2.5, 2.7, 2.3, matWall, gateX, 2.45, gz);
    addBox(2.8, 0.32, 2.6, matWallTrim, gateX, 3.95, gz, false);
    addBox(0.14, 1.9, 1.05, matGlass, gateX + 1.26, 2.15, gz, false, false);
  }
  // Trán cổng trên + phào chỉ + vòm cong mềm phía dưới lối vào
  addBox(3.0, 2.0, 15.2, matWall, gateX, 7.25, gateZ);
  addBox(3.5, 0.45, 16.0, matWallTrim, gateX, 8.45, gateZ, false);
  // Hai mảnh vát tạo đường cong vòm cổng ở 2 góc trên lối đi
  for (const side of [-1, 1]) {
    addBox(2.4, 1.2, 1.9, matWall, gateX, 5.9, gateZ + side * 3.4, false);
    addBox(2.4, 0.65, 2.8, matWall, gateX, 6.25, gateZ + side * 2.2, false);
  }
  // Cổng xếp inox-đỏ mở gọn sang bên phải lối vào
  addBox(0.35, 1.9, 2.2, matRedGate, gateX - 0.6, 0.95, gateZ - 2.9, true, true);
  // Bảng chữ nổi màu đỏ "TRƯỜNG TRUNG HỌC PHỔ THÔNG UÔNG BÍ"
  const signTex = makeSignTexture('TRƯỜNG TRUNG HỌC PHỔ THÔNG UÔNG BÍ', '#f0dfaa', '#b91c1c', 768, 128, 34);
  const signMat = new THREE.MeshBasicMaterial({ map: signTex });
  const signOut = new THREE.Mesh(new THREE.PlaneGeometry(12.2, 1.45), signMat);
  signOut.rotation.y = Math.PI / 2;
  signOut.position.set(gateX + 1.52, 7.25, gateZ);
  const signIn = new THREE.Mesh(new THREE.PlaneGeometry(12.2, 1.45), signMat);
  signIn.rotation.y = -Math.PI / 2;
  signIn.position.set(gateX - 1.52, 7.25, gateZ);
  group.add(signOut, signIn);

  // ---------------- Hàng rào bao quanh cả trường (chân trắng + tường vàng + trụ cột vàng + song sắt xanh) ----------------
  const addFencePillar = (px, pz) => {
    addBox(0.62, 2.9, 0.62, matWall, px, 1.45, pz, false, true);
    addBox(0.68, 2.8, 0.14, matColumnAccent, px, 1.45, pz, false, false);
    addBox(0.14, 2.8, 0.68, matColumnAccent, px, 1.45, pz, false, false);
    addBox(0.76, 0.16, 0.76, matColumnAccent, px, 2.95, pz, false, false);
  };
  const addCampusFence = (axis, fixedCoord, cStart, cEnd) => {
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

    // Chân tường sơn trắng + phần tường vàng kem + viền chỉ vàng đậm
    addBox(sx(0.45, totalLen), 0.68, sz(0.45, totalLen), matSidewalk, px, 0.34, pz, false, true);
    addBox(sx(0.42, totalLen), 0.62, sz(0.42, totalLen), matWall, px, 0.99, pz, false, true);
    addBox(sx(0.48, totalLen), 0.1, sz(0.48, totalLen), matColumnAccent, px, 0.72, pz, false, false);
    addBox(sx(0.48, totalLen), 0.1, sz(0.48, totalLen), matColumnAccent, px, 1.32, pz, false, false);
    // Thanh sắt ngang trên & dưới của song rào xanh
    addBox(sx(0.1, totalLen), 0.08, sz(0.1, totalLen), matFenceGreen, px, 2.7, pz, false, false);
    addBox(sx(0.1, totalLen), 0.08, sz(0.1, totalLen), matFenceGreen, px, 1.5, pz, false, false);
    // Song sắt dọc thoáng nhìn xuyên qua + trụ cột vàng mỗi 4.8m
    for (let c = lo; c <= hi; c += 0.5) {
      addBox(0.05, 1.38, 0.05, matFenceGreen, isZ ? fixedCoord : c, 2.08, isZ ? c : fixedCoord, false, false);
    }
    for (let c = lo; c <= hi; c += 4.8) {
      addFencePillar(isZ ? fixedCoord : c, isZ ? c : fixedCoord);
    }
  };
  // Mặt Đông (cổng chính)
  addCampusFence('z', gateX, -52, gateZ - 9.4);
  addCampusFence('z', gateX, gateZ + 9.4, 52);

  // Hàng cây tùng tháp nhỏ trồng đều dọc vỉa hè trắng ngoài cổng (ATK Spawn)
  const addCypressBush = (bx, bz) => {
    addBox(0.9, 0.08, 0.9, matTrunk, bx, 0.14, bz, false, false);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.85, 8), matLeaf1);
    cone.position.set(bx, 1.05, bz);
    group.add(cone);
  };
  for (let z = -46; z <= 48; z += 7.2) {
    if (z > gateZ - 11 && z < gateZ + 11) continue;
    addCypressBush(gateX + 3.6, z);
  }

  // Hàng 4 ghế đá đặt sát tường rào ngay phía Nam cổng chính (giống ảnh 5)
  for (let i = 0; i < 4; i++) {
    const bz = gateZ + 10.6 + i * 2.1;
    addBox(0.65, 0.5, 1.6, matBench, gateX + 1.05, 0.38, bz, true, true);
    addBox(0.14, 0.45, 1.6, matBench, gateX + 0.78, 0.78, bz, false, false);
  }

  // Tủ điện RMU-01 và trạm biến áp xám trên vỉa hè phía Bắc (trước Tòa 1 — làm cover đẹp cho ATK Spawn)
  addBox(1.5, 1.75, 2.6, matElectricBox, gateX + 2.3, 0.95, -35.5, true, true);
  addBox(1.25, 3.8, 1.35, matElectricBox, gateX + 2.3, 1.98, -41.5, true, true);
  addBox(1.85, 0.9, 1.85, matElectricBox, gateX + 2.3, 4.15, -41.5, false, true);

  // Hàng rào Bắc, Nam, Tây đồng bộ giống mặt trước + 4 trụ góc
  addCampusFence('x', -52, -66, gateX);
  addCampusFence('x', 52, -66, gateX);
  addCampusFence('z', -66, -52, 52);
  addFencePillar(-66, -52);
  addFencePillar(-66, 52);
  addFencePillar(gateX, -52);
  addFencePillar(gateX, 52);

  // ---------------- Hàm dựng cầu thang (lên tầng 2 mượt mà) ----------------
  const addStaircase = (x, z, width, length, axis, dirSign) => {
    // axis: 'x' hoặc 'z'; dirSign: +1 đi lên theo +axis, -1 đi lên theo -axis
    const steps = 12;
    const stepH = FLOOR_H / steps;
    const stepRun = length / steps;
    for (let i = 0; i < steps; i++) {
      const h = (i + 1) * stepH;
      const offset = -length / 2 + (i + 0.5) * stepRun;
      const sx = axis === 'x' ? x + offset * dirSign : x;
      const sz = axis === 'z' ? z + offset * dirSign : z;
      const sw = axis === 'x' ? stepRun + 0.05 : width;
      const sd = axis === 'z' ? stepRun + 0.05 : width;
      // Chỉ vẽ hình & raycast đạn, còn va chạm di chuyển dùng ramp mượt bên dưới
      addBox(sw, h, sd, matStair, sx, h / 2, sz, false, true);
    }
    const minX = x - (axis === 'x' ? length / 2 : width / 2);
    const maxX = x + (axis === 'x' ? length / 2 : width / 2);
    const minZ = z - (axis === 'z' ? length / 2 : width / 2);
    const maxZ = z + (axis === 'z' ? length / 2 : width / 2);
    ramps.push({
      minX, maxX, minZ, maxZ,
      axis,
      fromCoord: axis === 'x' ? (dirSign > 0 ? minX : maxX) : (dirSign > 0 ? minZ : maxZ),
      toCoord: axis === 'x' ? (dirSign > 0 ? maxX : minX) : (dirSign > 0 ? maxZ : minZ),
      y0: 0,
      y1: FLOOR_H,
    });
  };

  // ---------------- Hàm dựng Tòa nhà 1–5 (Lên được tầng 1 & 2, tầng trên trưng bày) ----------------
  const addSchoolBuilding = ({
    id, label, x, z, w, d, floors,
    corridorSide = 'south', // 'south' (+Z), 'north' (-Z), 'east' (+X)
    roofMat = matRoofRed,
    openSouthMid = false,   // Tòa 3 mở cửa phía Nam ra Site B + nối cầu tầng 2
    openNorthMid = false,   // Tòa 4 mở cửa phía Bắc ra Site B + nối cầu tầng 2
    bridgeX = -5,
    hasFireEscape = false,
    blockCode = '',
  }) => {
    const corrW = 3.2; // Chiều rộng hành lang
    const wallT = 0.4;
    const horiz = corridorSide === 'south' || corridorSide === 'north';
    const _childStart = group.children.length;
    const _colStart = colliders.length;
    const _rampStart = ramps.length;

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
      addBox(w, SLAB_T, corrW, matFloor, x, FLOOR_H - SLAB_T / 2, corrCenterZ, true, true);
      addBox(w, SLAB_T, frontClassD, matFloor, x, FLOOR_H - SLAB_T / 2, frontClassCenterZ, true, true);
      addBox(backStripMidW, SLAB_T, stairCutZ, matFloor, x, FLOOR_H - SLAB_T / 2, backStripCenterZ, true, true);
      // Trần tầng 2 / Sàn tầng 3 (y = FLOOR_H * 2)
      addBox(w, SLAB_T, d, matFloor, x, FLOOR_H * 2 - SLAB_T / 2, z, true, true);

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

      // Tường ngăn lớp học ở giữa + khung cửa trắng kính + biển tên lớp xanh treo ngang hành lang + bàn học (theo ảnh hành lang Tòa 2,3,4)
      const segCount = Math.max(3, Math.floor(w / 11.5));
      const segLen = w / segCount;
      const gradePrefix = id === 'b2' ? '11A' : id === 'b3' ? '10A' : id === 'b4' ? '12A' : '11B';
      for (let i = 0; i < segCount; i++) {
        const sx = x - w / 2 + (i + 0.5) * segLen;
        const doorW = 2.6;
        const sideW = Math.max(0.8, (segLen - doorW) / 2);
        // Hai mảnh tường 2 bên cửa (chừa cửa đi vào phòng học)
        addBox(sideW, FLOOR_H, wallT, matWall, sx - doorW / 2 - sideW / 2, FLOOR_H / 2, midWallZ);
        addBox(sideW, FLOOR_H, wallT, matWall, sx + doorW / 2 + sideW / 2, FLOOR_H / 2, midWallZ);
        addBox(sideW, FLOOR_H, wallT, matWall, sx - doorW / 2 - sideW / 2, FLOOR_H * 1.5, midWallZ);
        addBox(sideW, FLOOR_H, wallT, matWall, sx + doorW / 2 + sideW / 2, FLOOR_H * 1.5, midWallZ);
        // Lanh tô phía trên cửa + khung cửa trắng
        addBox(doorW, 0.85, wallT, matWall, sx, FLOOR_H - 0.425, midWallZ, false);
        addBox(doorW, 0.85, wallT, matWall, sx, FLOOR_H * 2 - 0.425, midWallZ, false);
        for (const fy of [0, FLOOR_H]) {
          // Khung cửa ra vào sơn trắng
          addBox(0.14, 2.75, wallT + 0.08, matWhiteFrame, sx - doorW / 2 + 0.07, fy + 1.375, midWallZ, false, false);
          addBox(0.14, 2.75, wallT + 0.08, matWhiteFrame, sx + doorW / 2 - 0.07, fy + 1.375, midWallZ, false, false);
          addBox(doorW, 0.14, wallT + 0.08, matWhiteFrame, sx, fy + 2.72, midWallZ, false, false);
          // Cửa sổ kính khung trắng 2 bên hành lang
          if (sideW > 2.4) {
            const winX = sx + doorW / 2 + sideW / 2;
            addBox(1.9, 1.55, 0.12, matWhiteFrame, winX, fy + 1.75, midWallZ + sign * 0.2, false, false);
            addBox(1.65, 1.3, 0.16, matGlass, winX, fy + 1.75, midWallZ + sign * 0.21, false, false);
          }
          // Biển tên lớp màu xanh tím than viền đỏ nhô vuông góc ra hành lang (VD: 11A3, 11A2...)
          const roomCode = `${gradePrefix}${i + 1 + (fy > 0 ? segCount : 0)}`;
          const plateTex = makeSignTexture(roomCode, '#1e293b', '#f8fafc', 160, 64, 34);
          const plateMat = new THREE.MeshBasicMaterial({ map: plateTex });
          const plateMesh = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.72), [
            plateMat, plateMat, matRoofRed, matRoofRed, matRoofRed, matRoofRed,
          ]);
          plateMesh.position.set(sx - doorW / 2 - 0.2, fy + 2.58, midWallZ + sign * 0.56);
          group.add(plateMesh);
          // Đèn ốp trần tròn giữa hành lang
          const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.08, 12), matCeilingLamp);
          lamp.position.set(sx, fy + FLOOR_H - SLAB_T - 0.04, z + sign * (d / 2 - corrW / 2));
          group.add(lamp);
        }
        // Bàn ghế học sinh gỗ đặt dọc tường hành lang (làm chi tiết thật & cover thấp)
        if (i % 2 === 0 && sideW > 2.2) {
          const deskX = sx + doorW / 2 + sideW * 0.45;
          const deskZ = midWallZ + sign * 0.65;
          addBox(1.2, 0.08, 0.55, matCrate, deskX, FLOOR_H + 0.74, deskZ, false, true);
          addBox(0.08, 0.72, 0.5, matMetal, deskX - 0.5, FLOOR_H + 0.36, deskZ, false, false);
          addBox(0.08, 0.72, 0.5, matMetal, deskX + 0.5, FLOOR_H + 0.36, deskZ, false, false);
        }
      }

      // Mặt trước hành lang: Cột vuông vàng kem có chỉ vàng + đầu cột vát góc & lan can ốp đá xám + tay vịn inox sáng
      const pillarCount = Math.max(4, Math.floor(w / 5.4));
      for (let i = 0; i <= pillarCount; i++) {
        const px = x - w / 2 + 0.5 + (i * (w - 1)) / pillarCount;
        addBox(0.62, FLOOR_H * 2, 0.62, matWall, px, FLOOR_H, frontZ);
        // Gờ vàng đậm đầu cột + chỉ vàng ngang thân cột giống ảnh hành lang
        for (const fy of [0, FLOOR_H]) {
          addBox(0.74, 0.22, 0.74, matColumnAccent, px, fy + FLOOR_H - 0.82, frontZ, false, false);
          addBox(0.66, 0.08, 0.66, matColumnAccent, px, fy + 1.85, frontZ, false, false);
          // Dầm vát góc trần hành lang phía trên đầu cột
          if (i < pillarCount) {
            const nextPx = x - w / 2 + 0.5 + ((i + 1) * (w - 1)) / pillarCount;
            const midBayX = (px + nextPx) / 2;
            const baySpan = nextPx - px;
            addBox(baySpan, 0.48, 0.52, matWall, midBayX, fy + FLOOR_H - 0.55, frontZ, false, false);
          }
        }
      }
      // Lan can tầng 2: tường thấp vàng kem + mặt đá xám đen + thanh vịn inox tròn sáng bóng
      const addCorridorRailing = (rx, rw) => {
        if (rw <= 0.4) return;
        const parapetH = 0.82;
        addBox(rw, parapetH, 0.26, matWall, rx, FLOOR_H + parapetH / 2, frontZ, true, true);
        addBox(rw + 0.04, 0.08, 0.34, matGraniteLedge, rx, FLOOR_H + parapetH + 0.04, frontZ, false, true);
        // Ống tay vịn inox chạy ngang phía trên mặt đá
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, rw, 10), matChrome);
        pipe.rotation.z = Math.PI / 2;
        pipe.position.set(rx, FLOOR_H + parapetH + 0.26, frontZ);
        group.add(pipe);
        // Trụ inox nhỏ đỡ tay vịn
        const postCount = Math.max(2, Math.floor(rw / 1.8));
        for (let k = 0; k <= postCount; k++) {
          const postX = rx - rw / 2 + 0.2 + (k * Math.max(0.1, rw - 0.4)) / postCount;
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.22, 8), matChrome);
          post.position.set(postX, FLOOR_H + parapetH + 0.15, frontZ);
          group.add(post);
        }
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
      addStaircase(x - w / 2 + stairOffset + stairLen / 2, stairZ, stairW, stairLen, 'x', 1);
      addStaircase(x + w / 2 - stairOffset - stairLen / 2, stairZ, stairW, stairLen, 'x', -1);

      // Các tầng trên (tầng 3 trở lên): thiết kế đầy đủ ban công, hành lang, cột, tay vịn & mặt tiền lớp học giống tầng 1–2
      const upperFloors = Math.max(0, floors - 2);
      if (upperFloors > 0) {
        const doorInteriorMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 });
        const upperClassD = d - corrW;
        const upperClassZ = z - sign * (corrW / 2);
        const upperClassH = upperFloors * FLOOR_H;
        const upperBaseY = FLOOR_H * 2;
        // Khối phòng học phía trong (không vào được) để tiết kiệm hiệu năng
        addBox(w, upperClassH, upperClassD, matWall, x, upperBaseY + upperClassH / 2, upperClassZ, true, true);
        // Hai tường hồi đầu Đông/Tây khép kín hành lang tầng trên
        addBox(wallT, upperClassH, corrW, matWall, x - w / 2 + wallT / 2, upperBaseY + upperClassH / 2, z + sign * (d / 2 - corrW / 2), false, true);
        addBox(wallT, upperClassH, corrW, matWall, x + w / 2 - wallT / 2, upperBaseY + upperClassH / 2, z + sign * (d / 2 - corrW / 2), false, true);

        for (let f = 0; f < upperFloors; f++) {
          const floorNum = 2 + f;
          const fy = upperBaseY + f * FLOOR_H;
          // Gờ sàn chỉ nổi + trần hành lang
          addBox(w + 0.36, 0.24, d + 0.36, matWallTrim, x, fy + 0.12, z, false, false);
          if (f > 0) {
            addBox(w, SLAB_T, corrW, matFloor, x, fy - SLAB_T / 2, z + sign * (d / 2 - corrW / 2), false, true);
          }

          // Ban công phía trước: tường lan can + mặt đá xám đen + tay vịn inox
          const parapetH = 0.82;
          addBox(w, parapetH, 0.26, matWall, x, fy + parapetH / 2, frontZ, false, true);
          addBox(w + 0.04, 0.08, 0.34, matGraniteLedge, x, fy + parapetH + 0.04, frontZ, false, false);
          const uPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, w, 10), matChrome);
          uPipe.rotation.z = Math.PI / 2;
          uPipe.position.set(x, fy + parapetH + 0.26, frontZ);
          group.add(uPipe);
          const uPostCount = Math.max(4, Math.floor(w / 2.2));
          for (let k = 0; k <= uPostCount; k++) {
            const postX = x - w / 2 + 0.4 + (k * Math.max(0.1, w - 0.8)) / uPostCount;
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.22, 6), matChrome);
            post.position.set(postX, fy + parapetH + 0.15, frontZ);
            group.add(post);
          }

          // Hàng cột dọc ban công + gờ vàng đậm đầu cột + dầm ngang
          for (let i = 0; i <= pillarCount; i++) {
            const px = x - w / 2 + 0.5 + (i * (w - 1)) / pillarCount;
            addBox(0.62, FLOOR_H, 0.62, matWall, px, fy + FLOOR_H / 2, frontZ, false, true);
            addBox(0.74, 0.22, 0.74, matColumnAccent, px, fy + FLOOR_H - 0.82, frontZ, false, false);
            addBox(0.66, 0.08, 0.66, matColumnAccent, px, fy + 1.85, frontZ, false, false);
            if (i < pillarCount) {
              const nextPx = x - w / 2 + 0.5 + ((i + 1) * (w - 1)) / pillarCount;
              addBox(nextPx - px, 0.48, 0.52, matWall, (px + nextPx) / 2, fy + FLOOR_H - 0.55, frontZ, false, false);
            }
          }

          // Mặt tiền các lớp học dọc hành lang tầng trên (cửa ra vào, cửa sổ kính khung trắng, biển lớp, đèn trần)
          for (let i = 0; i < segCount; i++) {
            const sx = x - w / 2 + (i + 0.5) * segLen;
            const doorW = 2.6;
            const sideW = Math.max(0.8, (segLen - doorW) / 2);
            // Ô cửa lớp tối phía trong + khung trắng
            addBox(doorW - 0.16, 2.68, 0.14, doorInteriorMat, sx, fy + 1.34, midWallZ + sign * 0.05, false, false);
            addBox(0.14, 2.75, 0.22, matWhiteFrame, sx - doorW / 2 + 0.07, fy + 1.375, midWallZ + sign * 0.08, false, false);
            addBox(0.14, 2.75, 0.22, matWhiteFrame, sx + doorW / 2 - 0.07, fy + 1.375, midWallZ + sign * 0.08, false, false);
            addBox(doorW, 0.14, 0.22, matWhiteFrame, sx, fy + 2.72, midWallZ + sign * 0.08, false, false);
            // Cửa sổ kính khung trắng bên cạnh cửa lớp
            if (sideW > 2.4) {
              const winX = sx + doorW / 2 + sideW / 2;
              addBox(1.9, 1.55, 0.12, matWhiteFrame, winX, fy + 1.75, midWallZ + sign * 0.06, false, false);
              addBox(1.65, 1.3, 0.16, matGlass, winX, fy + 1.75, midWallZ + sign * 0.07, false, false);
            }
            // Biển tên lớp treo vuông góc hành lang
            const roomCode = `${gradePrefix}${i + 1 + floorNum * segCount}`;
            const plateTex = makeSignTexture(roomCode, '#1e293b', '#f8fafc', 160, 64, 34);
            const plateMat = new THREE.MeshBasicMaterial({ map: plateTex });
            const plateMesh = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.34, 0.72), [
              plateMat, plateMat, matRoofRed, matRoofRed, matRoofRed, matRoofRed,
            ]);
            plateMesh.position.set(sx - doorW / 2 - 0.2, fy + 2.58, midWallZ + sign * 0.52);
            group.add(plateMesh);
            // Đèn ốp trần tròn hành lang
            const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.08, 10), matCeilingLamp);
            lamp.position.set(sx, fy + FLOOR_H - SLAB_T - 0.04, z + sign * (d / 2 - corrW / 2));
            group.add(lamp);
          }

          // Cửa sổ kính khung trắng mặt hậu tòa nhà
          const backWinZ = z - sign * (d / 2 + 0.05);
          const winCount = Math.max(4, Math.floor(w / 4.2));
          for (let wi = 0; wi < winCount; wi++) {
            const wx = x - w / 2 + 2.4 + (wi * (w - 4.8)) / Math.max(1, winCount - 1);
            addBox(2.2, 1.7, 0.1, matWhiteFrame, wx, fy + 1.9, backWinZ, false, false);
            addBox(1.95, 1.45, 0.14, matGlass, wx, fy + 1.9, backWinZ - sign * 0.02, false, false);
          }
        }
      }

      // Mái ngói đỏ dốc (hoặc mái bằng) trên đỉnh tòa nhà
      const topY = floors * FLOOR_H;
      addBox(w + 1.4, 0.45, d + 1.4, matWallTrim, x, topY + 0.22, z, false, true);
      const roofH = 2.4;
      addBox(w + 0.6, roofH * 0.55, d * 0.85, roofMat, x, topY + 0.45 + roofH * 0.275, z, false, false);
      addBox(w - 0.6, roofH * 0.45, d * 0.48, roofMat, x, topY + 0.45 + roofH * 0.75, z, false, false);

      // Biển chữ khối nhà nền xanh dương chữ trắng ở đầu hồi phía Đông (G trên Tòa 4, E trên Tòa 3, A trên Tòa 1)
      if (blockCode) {
        const bTex = makeSignTexture(blockCode, '#1d4ed8', '#ffffff', 128, 128, 86);
        const bMat = new THREE.MeshBasicMaterial({ map: bTex });
        const bSign = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 1.45), bMat);
        bSign.rotation.y = Math.PI / 2;
        const bY = floors >= 5 ? FLOOR_H * 2.5 : FLOOR_H * 1.9;
        const bZ = z + sign * (d / 2 - corrW / 2);
        bSign.position.set(x + w / 2 + 0.08, bY, bZ);
        group.add(bSign);
      }

      // Cầu thang thoát hiểm sắt đen zíc-zắc bên hông Đông (đặc trưng Tòa 1 nhìn từ đường Lựng Xanh)
      if (hasFireEscape) {
        const fx = x + w / 2 + 1.5;
        const totalH = floors * FLOOR_H;
        // 4 cột thép đứng
        for (const ox of [-1.2, 1.2]) {
          for (const oz of [-3.3, 3.3]) {
            addBox(0.2, totalH, 0.2, matMetal, fx + ox, totalH / 2, z + oz, false, false);
          }
        }
        // Chiếu nghỉ + lan can + nhịp thang chéo zíc-zắc từng tầng
        for (let f = 0; f < floors - 1; f++) {
          const y0 = f * FLOOR_H;
          const y1 = (f + 1) * FLOOR_H;
          addBox(2.6, 0.2, 6.8, matMetal, fx, y1, z, false, false);
          addBox(2.6, 0.95, 0.08, matMetal, fx, y1 + 0.48, z - 3.35, false, false);
          addBox(2.6, 0.95, 0.08, matMetal, fx, y1 + 0.48, z + 3.35, false, false);
          // Nhịp thang chéo đi lên
          const flight = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 6.4), matMetal);
          flight.position.set(fx + (f % 2 === 0 ? 0.55 : -0.55), (y0 + y1) / 2, z);
          flight.rotation.x = (f % 2 === 0 ? 1 : -1) * Math.atan2(FLOOR_H, 5.2);
          group.add(flight);
        }
      }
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
      addBox(corrW, SLAB_T, d, matFloor, corrCenterX, FLOOR_H - SLAB_T / 2, z, true, true);
      addBox(frontClassW, SLAB_T, d, matFloor, frontClassCenterX, FLOOR_H - SLAB_T / 2, z, true, true);
      addBox(stairCutX, SLAB_T, backStripMidD, matFloor, backStripCenterX, FLOOR_H - SLAB_T / 2, z, true, true);
      addBox(w, SLAB_T, d, matFloor, x, FLOOR_H * 2 - SLAB_T / 2, z, true, true);
      addBox(w, FLOOR_H * 2, wallT, matWall, x, FLOOR_H, z - d / 2 + wallT / 2);
      addBox(w, FLOOR_H * 2, wallT, matWall, x, FLOOR_H, z + d / 2 - wallT / 2);
      addBox(wallT, FLOOR_H * 2, d, matWall, backX, FLOOR_H, z);

      // Tường ngăn lớp học có 2 cửa ra vào
      for (const dz of [-6, 6]) {
        addBox(wallT, FLOOR_H, 4.5, matWallDark, midWallX, FLOOR_H / 2, z + dz - 4.0);
        addBox(wallT, FLOOR_H, 4.5, matWallDark, midWallX, FLOOR_H * 1.5, z + dz - 4.0);
      }
      addBox(wallT, FLOOR_H * 2, 4.2, matWallDark, midWallX, FLOOR_H, z + d / 2 - 2.2);

      // Cột hành lang + Lan can tầng 2
      const pillarCount = Math.max(4, Math.floor(d / 5.5));
      for (let i = 0; i <= pillarCount; i++) {
        const pz = z - d / 2 + 0.5 + (i * (d - 1)) / pillarCount;
        addBox(0.55, FLOOR_H * 2, 0.55, matWallTrim, frontX, FLOOR_H, pz);
      }
      addBox(0.25, RAIL_H, d, matWall, frontX, FLOOR_H + RAIL_H / 2, z);

      // Cầu thang ở 2 đầu Bắc/Nam đặt HẲN VÀO TRONG PHÒNG (sát tường hậu phía Tây), hành lang bên ngoài thông thoáng
      const stairX = x - sign * (w / 2 - wallT - stairWV / 2 - 0.15);
      addStaircase(stairX, z - d / 2 + stairOffsetV + stairLenV / 2, stairWV, stairLenV, 'z', 1);
      addStaircase(stairX, z + d / 2 - stairOffsetV - stairLenV / 2, stairWV, stairLenV, 'z', -1);

      // Các tầng trên của Tòa 5 (tầng 3 trở lên): đầy đủ ban công, hành lang, cột, tay vịn & mặt tiền lớp học
      const upperFloors = Math.max(0, floors - 2);
      if (upperFloors > 0) {
        const doorInteriorMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 });
        const upperClassW = w - corrW;
        const upperClassX = x - sign * (corrW / 2);
        const upperClassH = upperFloors * FLOOR_H;
        const upperBaseY = FLOOR_H * 2;
        addBox(upperClassW, upperClassH, d, matWall, upperClassX, upperBaseY + upperClassH / 2, z, true, true);
        addBox(corrW, upperClassH, wallT, matWall, x + sign * (w / 2 - corrW / 2), upperBaseY + upperClassH / 2, z - d / 2 + wallT / 2, false, true);
        addBox(corrW, upperClassH, wallT, matWall, x + sign * (w / 2 - corrW / 2), upperBaseY + upperClassH / 2, z + d / 2 - wallT / 2, false, true);

        const segCountV = Math.max(2, Math.floor(d / 10));
        const segLenV = d / segCountV;
        for (let f = 0; f < upperFloors; f++) {
          const fy = upperBaseY + f * FLOOR_H;
          addBox(w + 0.36, 0.24, d + 0.36, matWallTrim, x, fy + 0.12, z, false, false);
          if (f > 0) {
            addBox(corrW, SLAB_T, d, matFloor, x + sign * (w / 2 - corrW / 2), fy - SLAB_T / 2, z, false, true);
          }

          // Ban công tầng trên: tường lan can + mặt đá xám + tay vịn inox
          const parapetH = 0.82;
          addBox(0.26, parapetH, d, matWall, frontX, fy + parapetH / 2, z, false, true);
          addBox(0.34, 0.08, d + 0.04, matGraniteLedge, frontX, fy + parapetH + 0.04, z, false, false);
          const uPipeV = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, d, 10), matChrome);
          uPipeV.rotation.x = Math.PI / 2;
          uPipeV.position.set(frontX, fy + parapetH + 0.26, z);
          group.add(uPipeV);
          const uPostCountV = Math.max(4, Math.floor(d / 2.4));
          for (let k = 0; k <= uPostCountV; k++) {
            const postZ = z - d / 2 + 0.4 + (k * Math.max(0.1, d - 0.8)) / uPostCountV;
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.22, 6), matChrome);
            post.position.set(frontX, fy + parapetH + 0.15, postZ);
            group.add(post);
          }

          // Cột dọc ban công + gờ vàng đậm + dầm ngang
          for (let i = 0; i <= pillarCount; i++) {
            const pz = z - d / 2 + 0.5 + (i * (d - 1)) / pillarCount;
            addBox(0.58, FLOOR_H, 0.58, matWall, frontX, fy + FLOOR_H / 2, pz, false, true);
            addBox(0.7, 0.22, 0.7, matColumnAccent, frontX, fy + FLOOR_H - 0.82, pz, false, false);
            addBox(0.62, 0.08, 0.62, matColumnAccent, frontX, fy + 1.85, pz, false, false);
            if (i < pillarCount) {
              const nextPz = z - d / 2 + 0.5 + ((i + 1) * (d - 1)) / pillarCount;
              addBox(0.5, 0.48, nextPz - pz, matWall, frontX, fy + FLOOR_H - 0.55, (pz + nextPz) / 2, false, false);
            }
          }

          // Cửa lớp, khung trắng, cửa sổ kính & đèn hành lang
          for (let i = 0; i < segCountV; i++) {
            const sz = z - d / 2 + (i + 0.5) * segLenV;
            const doorW = 2.4;
            addBox(0.14, 2.68, doorW - 0.16, doorInteriorMat, midWallX + sign * 0.05, fy + 1.34, sz, false, false);
            addBox(0.22, 2.75, 0.14, matWhiteFrame, midWallX + sign * 0.08, fy + 1.375, sz - doorW / 2 + 0.07, false, false);
            addBox(0.22, 2.75, 0.14, matWhiteFrame, midWallX + sign * 0.08, fy + 1.375, sz + doorW / 2 - 0.07, false, false);
            addBox(0.22, 0.14, doorW, matWhiteFrame, midWallX + sign * 0.08, fy + 2.72, sz, false, false);
            addBox(0.12, 1.55, 1.9, matWhiteFrame, midWallX + sign * 0.06, fy + 1.75, sz + 2.6, false, false);
            addBox(0.16, 1.3, 1.65, matGlass, midWallX + sign * 0.07, fy + 1.75, sz + 2.6, false, false);
            const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.08, 10), matCeilingLamp);
            lamp.position.set(x + sign * (w / 2 - corrW / 2), fy + FLOOR_H - SLAB_T - 0.04, sz);
            group.add(lamp);
          }

          // Cửa sổ kính mặt hậu phía Tây
          const backWinX = x - sign * (w / 2 + 0.05);
          for (let wi = -2; wi <= 2; wi++) {
            addBox(0.1, 1.7, 2.2, matWhiteFrame, backWinX, fy + 1.9, z + wi * 4.5, false, false);
            addBox(0.14, 1.45, 1.95, matGlass, backWinX - sign * 0.02, fy + 1.9, z + wi * 4.5, false, false);
          }
        }
      }
      const topY = floors * FLOOR_H;
      addBox(w + 1.0, 0.6, d + 1.0, roofMat, x, topY + 0.3, z, false, true);
    }

    // Biển tên nổi phía trên tòa nhà giúp dễ định vị khi đi thử map
    const tag = makeSpriteLabel(`${label} (${floors}T)`, '#fef08a', 'rgba(15,23,42,0.75)', 6.2, 1.7);
    tag.position.set(x, floors * FLOOR_H + 4.5, z);
    group.add(tag);

    // Độn toàn bộ tòa nhà (tầng 1 trở lên, cầu thang bộ, va chạm, dốc) lên cao bằng sân khấu (BASE_H = 0.88m)
    for (let i = _childStart; i < group.children.length; i++) group.children[i].position.y += BASE_H;
    for (let i = _colStart; i < colliders.length; i++) {
      colliders[i].minY += BASE_H;
      colliders[i].maxY += BASE_H;
    }
    for (let i = _rampStart; i < ramps.length; i++) {
      ramps[i].y0 += BASE_H;
      ramps[i].y1 += BASE_H;
    }

    // Lớp móng / đế đá vững chắc dưới cùng của tòa nhà (y = 0..BASE_H)
    addBox(w + 0.4, BASE_H, d + 0.4, matFloor, x, BASE_H / 2, z, true, true);
    addBox(w + 0.56, 0.16, d + 0.56, matGraniteLedge, x, 0.08, z, false, false);
    // Hạ viền đá xám xuống thấp hơn mặt sàn 0.03m để không bị trùng mặt (z-fighting) gây nhấp nháy
    addBox(w + 0.48, 0.1, d + 0.48, matGraniteLedge, x, BASE_H - 0.08, z, false, false);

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
    corridorSide: 'south', roofMat: matRoofRed, hasFireEscape: true, blockCode: 'A',
  });
  // Tòa 2: 3 tầng (Bắc - giữa/trái, trước mặt là Site A)
  addSchoolBuilding({
    id: 'b2', label: 'TÒA 2', x: -13, z: -39, w: 54, d: 13, floors: 3,
    corridorSide: 'south', roofMat: matRoofRed,
  });
  // Tòa 5: 3 tầng (Tây Bắc, chạy dọc)
  addSchoolBuilding({
    id: 'b5', label: 'TÒA 5', x: -42, z: -15, w: 12, d: 26, floors: 3,
    corridorSide: 'east', roofMat: matRoofLight,
  });
  // Tòa 3 (Khối E): 3 tầng (Nam - giữa, hành lang Bắc nhìn ra sân, phía Nam mở nối cầu tầng 2 sang Site B)
  addSchoolBuilding({
    id: 'b3', label: 'TÒA 3', x: 9, z: 18, w: 64, d: 12, floors: 3,
    corridorSide: 'north', roofMat: matRoofRed, openSouthMid: true, bridgeX: -6, blockCode: 'E',
  });
  // Tòa 4 (Khối G): 5 tầng (cực Nam - cao nhất trường, phía Bắc mở nối cầu tầng 2 với Tòa 3 ở Site B)
  addSchoolBuilding({
    id: 'b4', label: 'TÒA 4', x: 8, z: 40, w: 66, d: 12, floors: 5,
    corridorSide: 'north', roofMat: matRoofRed, openNorthMid: true, bridgeX: -6, blockCode: 'G',
  });

  // ---------------- Tòa nhà 6: Phòng thể chất (cầu lông) - 1 tầng cao ngang 2 tầng, KHÔNG vào được ----------------
  const gymX = -41, gymZ = 32, gymW = 14, gymD = 26, gymH = FLOOR_H * 2; // 7.2m
  addBox(gymW, gymH, gymD, matGymWall, gymX, gymH / 2, gymZ, true, true);
  // Mái vòm cong màu xanh đậm đặc trưng nhà thi đấu cầu lông
  const archRoof = new THREE.Mesh(
    new THREE.CylinderGeometry(gymW * 0.52, gymW * 0.52, gymD + 0.8, 16, 1, false, 0, Math.PI),
    matGymRoof
  );
  archRoof.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  archRoof.position.set(gymX, gymH, gymZ);
  group.add(archRoof);
  solids.push(archRoof);
  // Cửa sổ cao phía trên (chỉ trang trí, không mở)
  for (let gz = -9; gz <= 9; gz += 4.5) {
    addBox(0.15, 1.4, 2.8, matGlass, gymX + gymW / 2 + 0.05, gymH - 1.5, gymZ + gz, false, false);
    addBox(0.15, 1.4, 2.8, matGlass, gymX - gymW / 2 - 0.05, gymH - 1.5, gymZ + gz, false, false);
  }
  const gymTag = makeSpriteLabel('TÒA 6 • THỂ CHẤT (KHÓA)', '#bae6fd', 'rgba(15,23,42,0.8)', 7.4, 1.7);
  gymTag.position.set(gymX, gymH + 6.0, gymZ);
  group.add(gymTag);
  minimapItems.push({ kind: 'gym', label: '6', x: gymX, z: gymZ, w: gymW, d: gymD });

  // ---------------- Bể bơi (vùng mái xanh ngay bên cạnh Tòa 6) ----------------
  const poolX = -56, poolZ = 32, poolW = 11.5, poolD = 24;
  // Thành bể bơi bao quanh (chặn đi xuống nước)
  addBox(poolW, 1.0, poolD, matWallTrim, poolX, 0.5, poolZ, true, true);
  // Mặt nước xanh ngọc
  const water = new THREE.Mesh(new THREE.PlaneGeometry(poolW - 1.2, poolD - 1.2), matPoolWater);
  water.rotation.x = -Math.PI / 2;
  water.position.set(poolX, 1.02, poolZ);
  group.add(water);
  // Cột đỡ & mái che màu xanh dương đậm (nhìn từ trên xuống đúng vùng xanh cạnh Tòa 6)
  for (const px of [poolX - poolW / 2 + 0.5, poolX + poolW / 2 - 0.5]) {
    for (const pz of [poolZ - 10, poolZ, poolZ + 10]) {
      addBox(0.4, 4.8, 0.4, matMetal, px, 2.4, pz, false, false);
    }
  }
  addBox(poolW + 1.0, 0.4, poolD + 0.8, matPoolRoof, poolX, 5.0, poolZ, false, true);
  const poolTag = makeSpriteLabel('BỂ BƠI', '#7dd3fc', 'rgba(15,23,42,0.78)', 4.8, 1.5);
  poolTag.position.set(poolX, 7.2, poolZ);
  group.add(poolTag);
  minimapItems.push({ kind: 'pool', label: 'Bể bơi', x: poolX, z: poolZ, w: poolW, d: poolD });

  // ---------------- SITE B + Cây cầu tầng 2 nối Tòa 3 <-> Tòa 4 (theo ảnh thật) ----------------
  const bridgeX = -6;
  const bridgeW = 5.4;
  const bridgeZ = 29; // Giữa Tòa 3 (z=24) và Tòa 4 (z=34)
  const bridgeLen = 10.6;
  const bridgeY = BASE_H + FLOOR_H;
  // Sàn cầu gỗ nhựa nâu kẻ sọc ngang (ngang sàn tầng 2 của Tòa 3 & Tòa 4 sau khi độn đế)
  const woodTex = makeWoodDeckTexture();
  woodTex.repeat.set(2.2, 6.5);
  const matWoodDeck = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.72 });
  addBox(bridgeW, SLAB_T, bridgeLen, matWoodDeck, bridgeX, bridgeY - SLAB_T / 2, bridgeZ, true, true);

  // Cột đỡ tầng 1 bên dưới cầu (từ sân y=0 lên tận sàn cầu tầng 2)
  for (const bx of [bridgeX - bridgeW / 2 + 0.3, bridgeX + bridgeW / 2 - 0.3]) {
    for (const bz of [bridgeZ - 3.8, bridgeZ + 3.8]) {
      addBox(0.45, bridgeY, 0.45, matWallTrim, bx, bridgeY / 2, bz);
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
    addBox(0.1, 0.12, bridgeLen, matBridgeRail, rx, bridgeY + railH - 0.06, bridgeZ, false, true);
    addBox(0.1, 0.12, bridgeLen, matBridgeRail, rx, bridgeY + 0.08, bridgeZ, false, true);
    // Hàng thanh sắt dọc dày sát nhau giống ảnh
    const picketStep = 0.24;
    for (let pz = bridgeZ - bridgeLen / 2 + 0.18; pz <= bridgeZ + bridgeLen / 2 - 0.18; pz += picketStep) {
      addBox(0.045, railH - 0.14, 0.045, matBridgeRail, rx, bridgeY + railH / 2, pz, false, false);
    }
  }

  // Khung thép xám đỡ mái vòm + 6 thanh vòm cong + mái nhựa polycarbonate trắng trong mờ
  const archSpringY = bridgeY + 2.35;
  const archR = bridgeW / 2;
  const postZs = [-4.6, -2.76, -0.92, 0.92, 2.76, 4.6];
  for (const dz of postZs) {
    const pz = bridgeZ + dz;
    // Hai trụ thép hộp vuông màu xám hai bên cầu
    addBox(0.16, 2.4, 0.16, matBridgeSteel, bridgeX - bridgeW / 2 + 0.12, bridgeY + 1.2, pz, false, true);
    addBox(0.16, 2.4, 0.16, matBridgeSteel, bridgeX + bridgeW / 2 - 0.12, bridgeY + 1.2, pz, false, true);
    // Khung vòm thép cong nối 2 bên
    const rib = new THREE.Mesh(
      new THREE.TorusGeometry(archR, 0.075, 8, 22, Math.PI),
      matBridgeSteel
    );
    rib.scale.set(1, 0.56, 1);
    rib.position.set(bridgeX, archSpringY, pz);
    group.add(rib);
  }
  // Xà gồ dọc chạy suốt chiều dài mái vòm
  for (const ang of [0.22, 0.5, 0.78]) {
    const rad = ang * Math.PI;
    const px = bridgeX + Math.cos(rad) * archR;
    const py = archSpringY + Math.sin(rad) * archR * 0.56;
    addBox(0.09, 0.09, bridgeLen + 0.4, matBridgeSteel, px, py, bridgeZ, false, false);
  }

  // Vật che chiến thuật nhẹ trên cầu và dưới sân Site B
  addBox(1.3, 1.25, 1.3, matCrate, bridgeX + 1.1, bridgeY + 0.625, bridgeZ - 1.1);
  addBox(1.8, 1.5, 1.8, matCrate, bridgeX - 2.0, 0.75, bridgeZ + 1.2);
  addBox(1.4, 1.2, 2.2, matCrate, bridgeX + 3.2, 0.6, bridgeZ - 0.8);
  minimapItems.push({ kind: 'bridge', label: 'Cầu B', x: bridgeX, z: bridgeZ, w: bridgeW, d: bridgeLen });

  // ---------------- SÂN KHẤU NHÔ RA TRƯỚC TÒA 2 (Site A - không LED) & TÒA 3 (có LED/TV + cánh cầu vồng + loa) ----------------
  const matCarpetRed = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.82 });
  const matStepStrip = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.5 });
  const matFlagRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6, side: THREE.DoubleSide });
  const matGoldTrim = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.45 });
  const matSpeaker = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.65, metalness: 0.2 });

  const makeRainbowWingTex = () => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 256, 0, 0);
    grad.addColorStop(0.0, '#b91c1c');
    grad.addColorStop(0.18, '#f97316');
    grad.addColorStop(0.36, '#facc15');
    grad.addColorStop(0.54, '#22c55e');
    grad.addColorStop(0.72, '#0ea5e9');
    grad.addColorStop(0.88, '#3b82f6');
    grad.addColorStop(1.0, '#4f46e5');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(255,255,255,0.65)';
    g.lineWidth = 4;
    for (let y = 20; y < 256; y += 28) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(256, y - 16); g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  const makeLedScreenTex = () => {
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 512;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#0f3f9e');
    grad.addColorStop(0.5, '#1d6ce0');
    grad.addColorStop(1, '#1e3a8a');
    g.fillStyle = grad;
    g.fillRect(0, 0, 1024, 512);
    // Dải sóng ánh sáng ngang kiểu màn LED sân trường
    g.fillStyle = 'rgba(125,211,252,0.16)';
    for (let y = 40; y < 480; y += 36) g.fillRect(0, y, 1024, 8);
    g.fillStyle = '#f8fafc';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '800 32px system-ui, sans-serif';
    g.fillText('ĐOÀN TNCS HỒ CHÍ MINH TRƯỜNG THPT UÔNG BÍ', 512, 74);
    g.fillStyle = '#fde047';
    g.font = '900 72px system-ui, sans-serif';
    g.fillText('TRƯỜNG THPT UÔNG BÍ', 512, 232);
    g.fillStyle = '#e0f2fe';
    g.font = '700 42px system-ui, sans-serif';
    g.fillText('UONG BI HIGH SCHOOL', 512, 318);
    g.font = '600 28px system-ui, sans-serif';
    g.fillText('Sân khấu chính • Tòa nhà 3', 512, 392);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  const makeBannerPlane = (text, bg, fg, pw, ph, cw, ch, fontSize, borderColor = null) => {
    const c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    const g = c.getContext('2d');
    g.fillStyle = bg;
    g.fillRect(0, 0, cw, ch);
    if (borderColor) {
      g.strokeStyle = borderColor;
      g.lineWidth = Math.max(4, Math.floor(Math.min(cw, ch) * 0.08));
      g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, cw - g.lineWidth, ch - g.lineWidth);
    }
    g.fillStyle = fg;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 ${fontSize}px system-ui, "Segoe UI", sans-serif`;
    const lines = text.split('\n');
    const lh = fontSize * 1.18;
    const startY = ch / 2 - ((lines.length - 1) * lh) / 2;
    lines.forEach((line, idx) => g.fillText(line, cw / 2, startY + idx * lh));
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return new THREE.Mesh(
      new THREE.PlaneGeometry(pw, ph),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
    );
  };

  const rainbowTex = makeRainbowWingTex();
  const ledTex = makeLedScreenTex();

  const addFrontStage = ({ cx, frontZ, faceDir, hasLed = false, hasTopMotto = false, redCarpet = hasLed }) => {
    // faceDir: +1 hướng ra +Z (Tòa 2 nhìn xuống sân), -1 hướng ra -Z (Tòa 3 nhìn lên sân)
    const stageW = 14.8;
    const stageD = 6.2;
    const stageH = BASE_H;
    const stepCount = 4;
    const stepDepth = 0.48;
    const totalStepD = stepCount * stepDepth;
    const stageMidZ = frontZ + faceDir * (stageD / 2);
    const outerEdgeZ = frontZ + faceDir * stageD;
    const stageMat = redCarpet ? matCarpetRed : matFloor;
    const stepMat = redCarpet ? matCarpetRed : matStair;

    // Bục sân khấu (Tòa 3 phủ thảm đỏ, Tòa 2 cùng màu nền tòa nhà)
    addBox(stageW, stageH, stageD, stageMat, cx, stageH / 2, stageMidZ, true, true);
    // 4 bậc tam cấp phía trước + viền bậc sáng + ramp mượt đi lên sân khấu
    for (let i = 0; i < stepCount; i++) {
      const sh = stageH * ((stepCount - i) / stepCount);
      const sz = outerEdgeZ + faceDir * ((i + 0.5) * stepDepth);
      addBox(stageW + i * 0.25, sh, stepDepth + 0.04, stepMat, cx, sh / 2, sz, false, true);
      if (redCarpet) {
        addBox(stageW + i * 0.25, 0.04, 0.06, matStepStrip, cx, sh + 0.01, sz + faceDir * (stepDepth / 2 - 0.02), false, false);
      }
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
    addBox(canopyW, 0.55, canopyD, matWall, cx, canopyY, canopyMidZ, true, true);
    addBox(canopyW + 0.16, 0.12, canopyD + 0.16, matWallTrim, cx, canopyY + 0.31, canopyMidZ, true, false);

    // Biển khẩu hiệu xanh dương viền vàng chạy ngang mặt trước mái che
    const canopySign = makeBannerPlane(
      'THI ĐUA XÂY DỰNG MÔI TRƯỜNG GIÁO DỤC AN TOÀN, LÀNH MẠNH, THÂN THIỆN',
      '#0284c7', '#fde047', canopyW - 0.2, 0.78, 1280, 96, 33, '#facc15'
    );
    canopySign.position.set(cx, canopyY + 0.02, canopyFrontZ + faceDir * 0.08);
    if (faceDir < 0) canopySign.rotation.y = Math.PI;
    group.add(canopySign);

    // Hai trụ vuông lớn phía trước sân khấu kèm băng rôn đỏ chữ vàng & đế hoa sen vàng
    const pillarZ = outerEdgeZ - faceDir * 0.55;
    for (const side of [-1, 1]) {
      const px = cx + side * (stageW / 2 - 1.15);
      addBox(1.28, canopyY - stageH, 1.28, matWall, px, stageH + (canopyY - stageH) / 2, pillarZ, true, true);
      addBox(1.42, 0.2, 1.42, matWallTrim, px, stageH + 0.1, pillarZ, false, false);
      const bText = side < 0
        ? 'TRƯỜNG THPT\nUÔNG BÍ\nPHẤN ĐẤU\nTRỞ THÀNH\nTRƯỜNG HỌC\nXÃ HỘI\nCHỦ NGHĨA'
        : 'UONG BI\nHIGH SCHOOL\nSTRIVES TO\nBECOME A\nSOCIALIST\nSCHOOL';
      const pillarBanner = makeBannerPlane(bText, '#b91c1c', '#fde047', 1.02, 2.25, 256, 512, 28, '#facc15');
      pillarBanner.position.set(px, stageH + 1.85, pillarZ + faceDir * 0.66);
      if (faceDir < 0) pillarBanner.rotation.y = Math.PI;
      group.add(pillarBanner);
      addBox(0.9, 0.28, 0.2, matGoldTrim, px, stageH + 0.42, pillarZ + faceDir * 0.66, false, false);
    }

    // Khẩu hiệu đỏ phía sau sân khấu + 2 cờ đỏ sao vàng treo dọc
    const backBannerZ = frontZ + faceDir * 0.35;
    const backSlogan = makeBannerPlane(
      'NƯỚC CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM MUÔN NĂM',
      '#991b1b', '#fde047', 10.2, 0.52, 1024, 72, 30
    );
    backSlogan.position.set(cx, BASE_H + 3.05, backBannerZ);
    if (faceDir < 0) backSlogan.rotation.y = Math.PI;
    group.add(backSlogan);
    for (const side of [-1, 1]) {
      const fDrop = makeBannerPlane('★', '#dc2626', '#facc15', 0.85, 1.85, 128, 256, 72);
      fDrop.position.set(cx + side * 5.65, BASE_H + 1.95, backBannerZ);
      if (faceDir < 0) fDrop.rotation.y = Math.PI;
      group.add(fDrop);
    }

    // Hàng cờ đỏ trên mép mái che + cột cờ cao chính giữa
    for (let i = -4; i <= 4; i++) {
      const fx = cx + i * 1.65;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.55, 6), matChrome);
      pole.position.set(fx, canopyY + 1.05, canopyFrontZ - faceDir * 0.25);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 0.95), matFlagRed);
      flag.position.set(fx + 0.32, canopyY + 1.38, canopyFrontZ - faceDir * 0.25);
      group.add(pole, flag);
    }
    const bigPole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.08, 10.2, 8), matChrome);
    bigPole.position.set(cx, canopyY + 5.3, canopyFrontZ - faceDir * 0.4);
    const bigFlag = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.15), matFlagRed);
    bigFlag.position.set(cx + 0.88, canopyY + 9.4, canopyFrontZ - faceDir * 0.4);
    group.add(bigPole, bigFlag);

    // Khẩu hiệu xanh dương trên đỉnh tầng 3 ("HIỀN TÀI LÀ NGUYÊN KHÍ CỦA QUỐC GIA")
    if (hasTopMotto) {
      const topSign = makeBannerPlane(
        'HIỀN TÀI LÀ NGUYÊN KHÍ CỦA QUỐC GIA',
        '#0284c7', '#fde047', 11.4, 0.95, 1024, 112, 42, '#facc15'
      );
      topSign.position.set(cx, BASE_H + FLOOR_H * 3 + 1.02, frontZ + faceDir * 0.28);
      if (faceDir < 0) topSign.rotation.y = Math.PI;
      group.add(topSign);
    }

    // Màn hình LED/TV cỡ lớn + 2 cánh cầu vồng + cặp loa sân khấu (CHỈ Tòa 3 có)
    if (hasLed) {
      const screenZ = frontZ + faceDir * 1.15;
      // Bệ đỏ dưới màn LED
      addBox(6.4, 0.36, 0.55, matCarpetRed, cx, stageH + 0.18, screenZ, true, true);
      // Khung viền màn LED + mặt hiển thị sáng
      addBox(6.4, 2.75, 0.22, matSpeaker, cx, stageH + 1.72, screenZ - faceDir * 0.08, true, true);
      const ledFace = new THREE.Mesh(
        new THREE.PlaneGeometry(6.15, 2.55),
        new THREE.MeshBasicMaterial({ map: ledTex, side: THREE.DoubleSide })
      );
      ledFace.position.set(cx, stageH + 1.72, screenZ + faceDir * 0.05);
      if (faceDir < 0) ledFace.rotation.y = Math.PI;
      group.add(ledFace);

      // Hai cánh trang trí cầu vồng xòe sang 2 bên màn LED
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(
          new THREE.PlaneGeometry(2.35, 2.65),
          new THREE.MeshBasicMaterial({ map: rainbowTex, side: THREE.DoubleSide })
        );
        wing.position.set(cx + side * 4.25, stageH + 1.5, screenZ + faceDir * 0.28);
        wing.rotation.y = (faceDir < 0 ? Math.PI : 0) - side * faceDir * 0.22;
        group.add(wing);
      }

      // Cặp loa sân khấu màu đen ở 2 góc trước bục sân khấu
      for (const side of [-1, 1]) {
        const sx = cx + side * 5.65;
        const sz = outerEdgeZ - faceDir * 1.45;
        addBox(0.95, 1.1, 0.85, matSpeaker, sx, stageH + 0.55, sz, true, true);
        addBox(0.75, 0.72, 0.68, matSpeaker, sx, stageH + 1.46, sz, true, true);
      }
    }
  };

  // ---------------- SITE A (Trước sảnh Tòa 2 — sân khấu nhô ra, KHÔNG có màn LED) ----------------
  const siteAX = -7, siteAZ = -22.2;
  addFrontStage({ cx: siteAX, frontZ: -32.5, faceDir: 1, hasLed: false, hasTopMotto: false });
  // Sân khấu chính Tòa 3 (CÓ màn hình LED/TV + cánh cầu vồng + loa + khẩu hiệu đỉnh mái)
  addFrontStage({ cx: 9, frontZ: 12.0, faceDir: -1, hasLed: true, hasTopMotto: true });
  // Thùng che chắn chiến thuật ở Site A
  addBox(2.2, 1.6, 2.2, matCrate, siteAX - 2.4, 0.8, siteAZ + 1.8);
  addBox(1.6, 1.3, 2.6, matCrate, siteAX + 2.8, 0.65, siteAZ - 1.2);
  addBox(1.4, 2.1, 1.4, matCrate, siteAX + 0.4, 1.05, siteAZ + 3.4);

  // Vòng đánh dấu Site A, Site B (tầng 1 & tầng 2), ATK Spawn, DEF Spawn
  const addZoneMarker = (x, y, z, radius, color, title) => {
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 40),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.2, depthWrite: false })
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(x, y + 0.03, z);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.14, radius, 48),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, y + 0.04, z);
    const lbl = makeSpriteLabel(title, '#ffffff', 'rgba(15,23,42,0.82)', 5.2, 1.5);
    lbl.position.set(x, y + 3.4, z);
    group.add(disc, ring, lbl);
  };
  addZoneMarker(siteAX, 0, siteAZ, 5.5, 0xef4444, 'SITE A');
  addZoneMarker(bridgeX, 0, bridgeZ, 4.6, 0xef4444, 'SITE B (T1)');
  addZoneMarker(bridgeX, BASE_H + FLOOR_H, bridgeZ, 3.4, 0xf97316, 'SITE B • CẦU T2');
  addZoneMarker(CAMPUS_SPAWNS.atk.x, 0, CAMPUS_SPAWNS.atk.z, 5.0, 0xf59e0b, 'ATK SPAWN');
  addZoneMarker(CAMPUS_SPAWNS.def.x, 0, CAMPUS_SPAWNS.def.z, 5.0, 0x38bdf8, 'DEF SPAWN');

  minimapItems.push({ kind: 'site', label: 'A', x: siteAX, z: siteAZ, r: 5.5 });
  minimapItems.push({ kind: 'site', label: 'B', x: bridgeX, z: bridgeZ, r: 4.8 });
  minimapItems.push({ kind: 'spawn_atk', label: 'ATK', x: CAMPUS_SPAWNS.atk.x, z: CAMPUS_SPAWNS.atk.z, r: 4.8 });
  minimapItems.push({ kind: 'spawn_def', label: 'DEF', x: CAMPUS_SPAWNS.def.x, z: CAMPUS_SPAWNS.def.z, r: 4.8 });

  // ---------------- Sân giữa (Mid): Cột cờ, cây xanh & vật cản chiến thuật ----------------
  // Bục cột cờ giữa sân
  addBox(3.4, 0.55, 3.4, matWallTrim, 6, 0.275, -9);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 11.5, 10), matMetal);
  pole.position.set(6, 6.0, -9);
  const flag = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 1.5, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.7 })
  );
  flag.position.set(7.2, 10.6, -9);
  group.add(pole, flag);

  // Cây xanh trong sân (vị trí mô phỏng theo ảnh vệ tinh)
  const addTree = (tx, tz, scale = 1.0) => {
    const trunkH = 3.2 * scale;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * scale, 0.45 * scale, trunkH, 8), matTrunk);
    trunk.position.set(tx, trunkH / 2, tz);
    const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(2.6 * scale, 1), matLeaf1);
    crown1.position.set(tx, trunkH + 1.8 * scale, tz);
    const crown2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.9 * scale, 1), matLeaf2);
    crown2.position.set(tx + 0.9 * scale, trunkH + 2.4 * scale, tz - 0.6 * scale);
    group.add(trunk, crown1, crown2);
    solids.push(trunk);
    // Bồn cây vuông bao gốc (làm cover bắn nhau ngoài sân Mid)
    addBox(2.2 * scale, 0.75, 2.2 * scale, matBench, tx, 0.375, tz, true, true);
    colliders.push({
      minX: tx - 0.5 * scale, maxX: tx + 0.5 * scale,
      minY: 0, maxY: trunkH,
      minZ: tz - 0.5 * scale, maxZ: tz + 0.5 * scale,
    });
  };

  // Cụm cây lớn phía Đông Nam (ngay gần cổng & đầu Tòa 3 giống ảnh vệ tinh)
  addTree(28, 3, 1.55);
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
  addTree(-44, 6, 1.45);
  addTree(-36, 4, 1.2);

  // Một số ghế đá & thùng cover nhẹ ngoài sân Mid để tránh bị bắn trống trải
  addBox(2.8, 1.2, 1.2, matCrate, 18, 0.6, -6);
  addBox(1.4, 1.4, 2.8, matCrate, -16, 0.7, 4);
  addBox(2.4, 0.9, 0.8, matBench, -2, 0.45, -18);
  addBox(2.4, 0.9, 0.8, matBench, 16, 0.45, -24);

  scene.add(group);

  // Vị trí gợi ý đặt hình nộm tập bắn tại các góc chiến thuật
  const dummySpots = [
    { x: siteAX, y: 0, z: siteAZ, moving: false },
    { x: bridgeX, y: FLOOR_H, z: bridgeZ, moving: true, range: 2.2, speed: 2.4 },
    { x: bridgeX + 2, y: 0, z: bridgeZ + 1, moving: false },
    { x: 10, y: 0, z: -8, moving: true, range: 4.5, speed: 3.0 },
    { x: -13, y: FLOOR_H, z: -33.2, moving: false }, // Hành lang tầng 2 Tòa 2
    { x: 12, y: FLOOR_H, z: 12.8, moving: false },   // Hành lang tầng 2 Tòa 3
    { x: -36.8, y: FLOOR_H, z: -15, moving: false }, // Hành lang tầng 2 Tòa 5
  ];

  return { group, solids, colliders, ramps, minimapItems, dummySpots };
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

/**
 * Vẽ Minimap 2D góc nhìn từ trên xuống (khớp ảnh vệ tinh) lên canvas nhỏ ở góc HUD.
 */
export function drawCampusMinimap(ctx, w, h, minimapItems, playerPos, playerYaw) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(11, 18, 32, 0.86)';
  ctx.fillRect(0, 0, w, h);

  const mapX = (x) => ((x - CAMPUS_BOUNDS.minX) / (CAMPUS_BOUNDS.maxX - CAMPUS_BOUNDS.minX)) * (w - 16) + 8;
  const mapZ = (z) => ((z - CAMPUS_BOUNDS.minZ) / (CAMPUS_BOUNDS.maxZ - CAMPUS_BOUNDS.minZ)) * (h - 16) + 8;
  const scX = (w - 16) / (CAMPUS_BOUNDS.maxX - CAMPUS_BOUNDS.minX);
  const scZ = (h - 16) / (CAMPUS_BOUNDS.maxZ - CAMPUS_BOUNDS.minZ);

  // Sân trường & đường Lựng Xanh
  ctx.fillStyle = '#334155';
  ctx.fillRect(mapX(-66), mapZ(-52), 123 * scX, 104 * scZ);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(mapX(58), mapZ(-52), 16 * scX, 104 * scZ);

  for (const it of minimapItems) {
    if (it.kind === 'building' || it.kind === 'gym' || it.kind === 'pool' || it.kind === 'bridge') {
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

  // Ghi tầng hiện tại
  const floorLabel = playerPos.y >= 3.0 ? 'Tầng 2' : 'Tầng 1';
  ctx.fillStyle = 'rgba(15,23,42,0.85)';
  ctx.fillRect(4, h - 18, 52, 14);
  ctx.fillStyle = '#fef08a';
  ctx.font = 'bold 9px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(floorLabel, 8, h - 11);
}
