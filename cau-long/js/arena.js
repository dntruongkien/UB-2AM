import * as THREE from '../vendor/three.module.min.js';
import { COURT } from './sim.js';

const std = (color, roughness = 0.8, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });

function box(parent, w, h, d, x, y, z, mat, shadow = false) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; parent.add(m);
  return m;
}

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return { t, redraw: () => { draw(g, w, h); t.needsUpdate = true; } };
}

export function buildArena(scene) {
  // Sàn gỗ quanh thảm
  const wood = canvasTex(512, 512, (g) => {
    for (let i = 0; i < 8; i++) {
      for (let j = -1; j < 3; j++) {
        const v = 40 + ((i * 7 + j * 13) % 5) * 3;
        g.fillStyle = `rgb(${v + 22},${v + 4},${v - 10})`;
        g.fillRect(i * 64, j * 256 + (i % 2) * 128, 63, 255);
      }
    }
  }, [9, 9]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(44, 44), new THREE.MeshStandardMaterial({ map: wood.t, roughness: 0.55 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  const flat = (w, d, x, z, y, mat) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; scene.add(m);
  };
  flat(9.2, 17.2, 0, 0, 0.006, std(0x1d5a4a, 0.88));
  flat(6.1, 13.4, 0, 0, 0.01, std(0x23705a, 0.85));
  const line = std(0xf0eee4, 0.8), W = 0.04;
  const { halfL: L, halfWD: D, halfW: S, shortService: SS, doublesLong: DL } = COURT;
  const along = (x) => flat(W, 2 * L, x, 0, 0.014, line);
  const across = (z) => flat(2 * D, W, 0, z, 0.014, line);
  [-D + W / 2, D - W / 2, -S + W / 2, S - W / 2].forEach(along);
  [-L + W / 2, L - W / 2, -SS - W / 2, SS + W / 2, -DL, DL].forEach(across);
  for (const s of [-1, 1]) flat(W, L - SS, 0, s * (L + SS) / 2, 0.014, line);

  // Lưới
  const mesh = canvasTex(32, 32, (g) => { g.clearRect(0, 0, 32, 32); g.strokeStyle = '#2b201b'; g.lineWidth = 5; g.strokeRect(0, 0, 32, 32); }, [150, 18]);
  const net = new THREE.Mesh(new THREE.PlaneGeometry(6.1, 0.72, 40, 4),
    new THREE.MeshStandardMaterial({ map: mesh.t, transparent: true, side: THREE.DoubleSide, roughness: 1, depthWrite: false }));
  net.position.y = 1.125; scene.add(net);
  const tape = box(scene, 6.1, 0.075, 0.02, 0, 1.49, 0, std(0xf5f3ea, 0.7), true);
  const post = std(0x2f3338, 0.4, { metalness: 0.6 });
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.55, 14), post);
    p.position.set(s * 3.07, 0.775, 0); p.castShadow = true; scene.add(p);
    box(scene, 0.35, 0.09, 0.6, s * 3.2, 0.045, 0, post, true);
  }

  // Ghế trọng tài
  const chair = new THREE.Group(); chair.position.set(-4.35, 0, 0); scene.add(chair);
  for (const x of [-0.3, 0.3]) for (const z of [-0.3, 0.3]) box(chair, 0.05, 1.5, 0.05, x, 0.75, z, post, true);
  box(chair, 0.7, 0.06, 0.7, 0, 1.5, 0, post, true); box(chair, 0.06, 0.6, 0.7, -0.33, 1.8, 0, post, true);
  const cloth = std(0x1b2230), skin = std(0xb98260, 0.6);
  box(chair, 0.24, 0.5, 0.38, -0.1, 1.8, 0, cloth, true); box(chair, 0.42, 0.14, 0.32, 0.1, 1.6, 0, std(0x15171c), true);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), skin); head.position.set(-0.08, 2.2, 0); chair.add(head);

  // Khán đài chỉ có ba phía, phía còn lại để camera; cả cụm xoay theo người đang chơi.
  const hall = new THREE.Group(); scene.add(hall);
  // Bảng quảng cáo quanh sân
  const ad = canvasTex(2048, 128, (g, w, h) => {
    g.fillStyle = '#10151c'; g.fillRect(0, 0, w, h);
    g.font = '78px Anton, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center';
    ['CẦU LÔNG 2AM', 'UÔNG BÍ OPEN', 'ĐẬP LÀ PHẢI CHÁY', 'UB-2AM'].forEach((s, i) => {
      g.fillStyle = i % 2 ? '#c9a24a' : '#d9d6cb'; g.fillText(s, 256 + i * 512, h / 2 + 4, 470);
    });
  });
  document.fonts?.load('78px Anton', 'UÔNG BÍ ĐẬP PHẢI').then(ad.redraw);
  const adMat = new THREE.MeshStandardMaterial({ map: ad.t, emissiveMap: ad.t, emissive: 0xffffff, emissiveIntensity: 0.45, roughness: 0.6 });
  const dark = std(0x0d1015);
  const board = (w, x, z, ry) => { const b = box(hall, w, 0.75, 0.12, x, 0.375, z, [dark, dark, dark, dark, adMat, dark], true); b.rotation.y = ry; };
  board(12, 0, -10.4, 0); board(17, -6.6, -1.5, Math.PI / 2); board(17, 6.6, -1.5, -Math.PI / 2);

  // Khán đài và khán giả
  const tier = std(0x171b22, 0.95), seats = [];
  for (let r = 0; r < 7; r++) {
    const y = 0.5 + r * 0.5, off = r * 0.85;
    box(hall, 26, y, 0.85, 0, y / 2, -12.4 - off, tier);
    for (let x = -11.5; x <= 11.5; x += 0.62) seats.push([x, y, -12.4 - off, 0]);
    for (const s of [-1, 1]) {
      box(hall, 0.85, y, 24, s * (8.6 + off), y / 2, -1.5, tier);
      for (let z = -12; z <= 9; z += 0.62) seats.push([s * (8.6 + off), y, z, -s * Math.PI / 2]);
    }
  }
  const taken = seats.filter(() => Math.random() < 0.82);
  const crowd = [
    new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.17, 0.28, 2, 6), std(0xffffff, 0.95), taken.length),
    new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 7, 5), std(0xffffff, 0.8), taken.length),
  ];
  const cloths = [0x3a4457, 0x59413c, 0x2f4a45, 0x6b6250, 0x44384f, 0x7a3b35, 0x8b8776].map((c) => new THREE.Color(c));
  const skins = [0xa87a5b, 0xba8a68, 0x8f6549].map((c) => new THREE.Color(c));
  taken.forEach((s, i) => { s[4] = Math.random() * 6.3; crowd[0].setColorAt(i, cloths[i * 3 % cloths.length]); crowd[1].setColorAt(i, skins[i % 3]); });
  crowd.forEach((c) => { c.frustumCulled = false; hall.add(c); });
  const mtx = new THREE.Matrix4();
  let wasExcited = -1;
  const updateCrowd = (t, excite) => {
    if (excite < 0.01 && wasExcited === 0) return;       // khán giả ngồi yên thì khỏi tính lại
    wasExcited = excite < 0.01 ? 0 : 1;
    taken.forEach(([x, y, z, , ph], i) => {
      const hop = excite * Math.max(0, Math.sin(t * 8 + ph)) * 0.22;
      crowd[0].setMatrixAt(i, mtx.makeTranslation(x, y + 0.32 + hop, z));
      crowd[1].setMatrixAt(i, mtx.makeTranslation(x, y + 0.76 + hop, z));
    });
    crowd.forEach((c) => { c.instanceMatrix.needsUpdate = true; });
  };
  updateCrowd(0, 0);

  // Trần và dàn đèn
  const lamp = new THREE.MeshBasicMaterial({ color: 0xfff4dc });
  const truss = std(0x20242b, 0.6);
  for (const x of [-5.2, 5.2]) {
    box(hall, 0.18, 0.18, 26, x, 9.4, -2, truss);
    for (let z = -12; z <= 8; z += 4) box(hall, 0.9, 0.06, 1.7, x, 9.25, z, lamp);
  }
  scene.background = new THREE.Color(0x080a0e);
  scene.fog = new THREE.Fog(0x080a0e, 22, 46);
  scene.add(new THREE.HemisphereLight(0xdfe8f2, 0x2b3a34, 1.15));
  const key = new THREE.DirectionalLight(0xfff1d8, 2.1);
  key.position.set(4.5, 12, 5); key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 9.5, bottom: -9.5, near: 2, far: 24 });
  key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xc4d6ea, 0.7); fill.position.set(-6, 8, -5); scene.add(fill);

  let shake = 0;
  return {
    key, updateCrowd, hall,
    hitNet() { shake = 1; },
    update(dt, t) {
      shake = Math.max(0, shake - dt * 2);
      net.rotation.x = Math.sin(t * 38) * shake * 0.05;
      tape.position.z = Math.sin(t * 38) * shake * 0.02;
    },
  };
}
