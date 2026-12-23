import * as THREE from 'three';

// Mô hình dùng chung cho chiêu của Bách. Geometry/vật liệu tạo 1 lần rồi dùng lại
// (không tạo mới trong lúc chơi để tránh giật).

let _eyeMat = null;
function eyeMaterial() {
  if (_eyeMat) return _eyeMat;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const ctx = cv.getContext('2d');
  const c = 64;
  // quầng tím mờ
  const glow = ctx.createRadialGradient(c, c, 10, c, c, 62);
  glow.addColorStop(0, 'rgba(147,51,234,0.55)');
  glow.addColorStop(1, 'rgba(147,51,234,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 128, 128);
  // xúc tu đen xoắn quanh mắt
  ctx.strokeStyle = '#0b0614';
  ctx.lineCap = 'round';
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + 0.3;
    const r0 = 30;
    const r1 = 50 + (i % 3) * 6;
    const bend = (i % 2 ? 1 : -1) * 0.5;
    ctx.lineWidth = 5 - (i % 3);
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
    ctx.quadraticCurveTo(
      c + Math.cos(a + bend) * (r0 + r1) / 2, c + Math.sin(a + bend) * (r0 + r1) / 2,
      c + Math.cos(a + bend * 0.4) * r1, c + Math.sin(a + bend * 0.4) * r1,
    );
    ctx.stroke();
  }
  // tròng mắt tím
  const iris = ctx.createRadialGradient(c - 4, c - 6, 4, c, c, 36);
  iris.addColorStop(0, '#f5d0fe');
  iris.addColorStop(0.45, '#d946ef');
  iris.addColorStop(0.8, '#7e22ce');
  iris.addColorStop(1, '#3b0764');
  ctx.fillStyle = iris;
  ctx.beginPath();
  ctx.ellipse(c, c, 30, 36, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#2e1065';
  ctx.stroke();
  // con ngươi dọc
  ctx.fillStyle = '#050208';
  ctx.beginPath();
  ctx.ellipse(c, c + 2, 7, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  // ánh sáng phản chiếu
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(c - 11, c - 20, 4.5, 0, Math.PI * 2);
  ctx.fill();
  // vệt tím phía trên
  ctx.strokeStyle = '#a855f7';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(c + 4, c + 8, 46, -2.5, -0.9);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  _eyeMat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  return _eyeMat;
}

// Con mắt hư không (Q): sprite luôn quay về camera
export function createVoidEye(size = 50) {
  const s = new THREE.Sprite(eyeMaterial());
  s.scale.set(size, size, 1);
  return s;
}

let _kunaiParts = null;
function kunaiParts() {
  if (_kunaiParts) return _kunaiParts;
  const silver = new THREE.MeshStandardMaterial({ color: 0xc7ccd4, metalness: 0.75, roughness: 0.35 });
  const black = new THREE.MeshStandardMaterial({ color: 0x15151a, metalness: 0.5, roughness: 0.45 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x4a2c1a, roughness: 0.9 });
  const leatherDark = new THREE.MeshStandardMaterial({ color: 0x2b1a10, roughness: 0.95 });

  // Lưỡi hình lá (độ dài chuẩn hóa 0..1 theo +X, nằm ngang mặt đất)
  const blade = new THREE.Shape();
  blade.moveTo(0.40, -0.10);
  blade.quadraticCurveTo(0.64, -0.17, 1.0, 0);
  blade.quadraticCurveTo(0.64, 0.17, 0.40, 0.10);
  blade.lineTo(0.40, -0.10);
  const bladeGeo = new THREE.ExtrudeGeometry(blade, { depth: 0.03, bevelEnabled: false });
  bladeGeo.translate(0, 0, -0.015);
  bladeGeo.rotateX(-Math.PI / 2);
  // Mảng đen hình mũi tên giữa lưỡi
  const inner = new THREE.Shape();
  inner.moveTo(0.40, -0.075);
  inner.lineTo(0.78, 0);
  inner.lineTo(0.40, 0.075);
  inner.lineTo(0.47, 0);
  inner.lineTo(0.40, -0.075);
  const innerGeo = new THREE.ExtrudeGeometry(inner, { depth: 0.042, bevelEnabled: false });
  innerGeo.translate(0, 0, -0.021);
  innerGeo.rotateX(-Math.PI / 2);
  // Vòng tròn chuôi
  const ringGeo = new THREE.TorusGeometry(0.075, 0.03, 8, 20);
  ringGeo.rotateX(Math.PI / 2);
  ringGeo.translate(0.32, 0, 0);
  const ringInGeo = new THREE.TorusGeometry(0.048, 0.012, 6, 16);
  ringInGeo.rotateX(Math.PI / 2);
  ringInGeo.translate(0.32, 0.012, 0);
  // Cán quấn da
  const handleGeo = new THREE.CylinderGeometry(0.045, 0.05, 0.25, 10);
  handleGeo.rotateZ(Math.PI / 2);
  handleGeo.translate(0.125, 0, 0);
  const wrapGeo = new THREE.TorusGeometry(0.052, 0.012, 5, 12);
  wrapGeo.rotateY(Math.PI / 2);
  _kunaiParts = { silver, black, leather, leatherDark, bladeGeo, innerGeo, ringGeo, ringInGeo, handleGeo, wrapGeo };
  return _kunaiParts;
}

// Kunai: dài `length` theo trục +X, tâm ở giữa (để khớp vùng va chạm của đạn)
export function createKunai(length = 64, centered = true) {
  const k = kunaiParts();
  const g = new THREE.Group();
  const inner = new THREE.Group();
  inner.add(
    new THREE.Mesh(k.bladeGeo, k.silver),
    new THREE.Mesh(k.innerGeo, k.black),
    new THREE.Mesh(k.ringGeo, k.silver),
    new THREE.Mesh(k.ringInGeo, k.black),
    new THREE.Mesh(k.handleGeo, k.leather),
  );
  for (let i = 0; i < 4; i++) {
    const w = new THREE.Mesh(k.wrapGeo, k.leatherDark);
    w.position.x = 0.04 + i * 0.058;
    w.rotation.x = 0.5;
    inner.add(w);
  }
  if (centered) inner.position.x = -0.5;
  g.add(inner);
  g.scale.setScalar(length);
  return g;
}

let _blindParts = null;
function blindParts() {
  if (_blindParts) return _blindParts;
  // Dải khói tím sẫm, nối liền hai mép trái/phải để quấn tròn quanh đầu
  const W = 256;
  const H = 64;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  const wave = (x, k, ph) => Math.sin((x / W) * Math.PI * 2 * k + ph);
  for (let x = 0; x < W; x++) {
    const mid = H / 2 + wave(x, 2, 0.4) * 5;
    const half = 17 + wave(x, 3, 1.1) * 5 + wave(x, 7, 2.3) * 3;
    const dens = 0.72 + wave(x, 2, 2.0) * 0.18 + wave(x, 5, 0.7) * 0.1;
    const g = ctx.createLinearGradient(0, mid - half, 0, mid + half);
    g.addColorStop(0, 'rgba(168,85,247,0)');
    g.addColorStop(0.22, `rgba(196,120,255,${dens})`);
    g.addColorStop(0.5, `rgba(59,7,100,${dens})`);
    g.addColorStop(0.78, `rgba(176,86,250,${dens})`);
    g.addColorStop(1, 'rgba(147,51,234,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 1, H);
  }
  const bandTex = new THREE.CanvasTexture(cv);
  bandTex.colorSpace = THREE.SRGBColorSpace;
  bandTex.wrapS = THREE.RepeatWrapping;

  const gc = document.createElement('canvas');
  gc.width = gc.height = 64;
  const gx = gc.getContext('2d');
  const glow = gx.createRadialGradient(32, 32, 6, 32, 32, 32);
  glow.addColorStop(0, 'rgba(147,51,234,0.85)');
  glow.addColorStop(0.55, 'rgba(107,33,168,0.45)');
  glow.addColorStop(1, 'rgba(88,28,135,0)');
  gx.fillStyle = glow;
  gx.fillRect(0, 0, 64, 64);
  const glowTex = new THREE.CanvasTexture(gc);
  glowTex.colorSpace = THREE.SRGBColorSpace;

  _blindParts = { bandTex, glowTex, bandGeo: new THREE.CylinderGeometry(1, 1, 1, 32, 1, true) };
  return _blindParts;
}

// Khói mù quấn quanh đầu tướng dính Q (gốc tọa độ = tâm đầu)
export function createBlindHalo() {
  const b = blindParts();
  const g = new THREE.Group();
  const bandMat = new THREE.MeshBasicMaterial({ map: b.bandTex, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const inner = new THREE.Mesh(b.bandGeo, bandMat);
  inner.scale.set(15.5, 15, 15.5);
  const outer = new THREE.Mesh(b.bandGeo, bandMat);
  outer.scale.set(19, 11, 19);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: b.glowTex, transparent: true, opacity: 0, depthWrite: false }));
  glow.scale.set(58, 58, 1);
  glow.renderOrder = 8;
  inner.renderOrder = outer.renderOrder = 9;
  g.add(glow, inner, outer);
  g.userData = { inner, outer, bandMat, glowMat: glow.material, k: 0 };
  return g;
}

export function updateBlindHalo(g, remain, timeSec, dt) {
  const u = g.userData;
  // hiện nhanh khi dính, tan dần trong 0.25 giây cuối
  const target = Math.min(1, remain / 0.25);
  u.k = target > u.k ? Math.min(target, u.k + dt * 10) : target;
  g.visible = u.k > 0;
  if (!g.visible) return;
  u.inner.rotation.set(0.12, timeSec * 3.2, 0);
  u.outer.rotation.set(-0.16, -timeSec * 2.1, 0.1);
  u.bandMat.opacity = u.k;
  u.glowMat.opacity = u.k * (0.8 + 0.2 * Math.sin(timeSec * 9));
}
