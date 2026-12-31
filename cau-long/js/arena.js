import * as THREE from '../vendor/three.module.min.js';
import { COURT } from './sim.js';
import { fuse, boxPart, ballPart, rodPart, sitter, canvasTex } from './geo.js';

const std = (color, roughness = 0.8, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });

/** Số ngẫu nhiên cố định, để nhà thi đấu lần nào mở cũng giống nhau. */
function dice(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

function speckle(g, w, h, n, alpha, rnd) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = rnd() < 0.5 ? `rgba(0,0,0,${alpha})` : `rgba(255,255,255,${alpha})`;
    g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2);
  }
}

function buildFloor(scene) {
  const rnd = dice(7);
  // Sàn gỗ phong: ván dài, vân mảnh, lớp phủ hơi bóng
  const wood = canvasTex(1024, 1024, (g) => {
    for (let i = 0; i < 16; i++) {
      let y = -rnd() * 400;
      while (y < 1024) {
        const len = 300 + rnd() * 380, v = rnd() * 26 - 13;
        g.fillStyle = `rgb(${134 + v},${93 + v * 0.85},${56 + v * 0.6})`; g.fillRect(i * 64, y, 64, len);
        for (let k = 0; k < 9; k++) {
          g.strokeStyle = `rgba(60,32,14,${0.05 + rnd() * 0.1})`; g.lineWidth = 1 + rnd() * 1.5;
          const x = i * 64 + rnd() * 64; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + rnd() * 10 - 5, y + len * 0.3, x + rnd() * 10 - 5, y + len * 0.6, x, y + len); g.stroke();
        }
        g.fillStyle = 'rgba(30,14,6,.55)'; g.fillRect(i * 64, y, 64, 2);
        y += len;
      }
      g.fillStyle = 'rgba(30,14,6,.5)'; g.fillRect(i * 64, 0, 2, 1024);
    }
  }, [11, 11]);
  const flat = (w, d, x, z, y, mat) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; scene.add(m);
    return m;
  };
  const boards = flat(44, 44, 0, 0, 0, new THREE.MeshStandardMaterial({ map: wood.t, color: 0xb8aca4, roughness: 0.34, envMapIntensity: 0.8 }));
  // Vùng tối dần ra khán đài: đèn chỉ tập trung vào sân
  const pool = canvasTex(256, 256, (g) => {
    const r = g.createRadialGradient(128, 128, 34, 128, 128, 126);
    r.addColorStop(0, 'rgba(6,8,11,0)'); r.addColorStop(0.45, 'rgba(6,8,11,.42)'); r.addColorStop(1, 'rgba(6,8,11,.94)');
    g.fillStyle = r; g.fillRect(0, 0, 256, 256);
  });
  const dim = flat(44, 50, 0, 0, 0.003, new THREE.MeshBasicMaterial({ map: pool.t, transparent: true, depthWrite: false }));
  dim.receiveShadow = false;

  // Thảm thi đấu: hạt cao su mịn, vết giày mờ, chữ in ngoài biên
  const PX = 1024 / 9.2;
  const mat = canvasTex(1024, 1914, (g, w, h) => {
    const r2 = dice(21);
    g.fillStyle = '#17483c'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1f6d57'; g.fillRect((9.2 - 6.1) / 2 * PX, (17.2 - 13.4) / 2 * PX, 6.1 * PX, 13.4 * PX);
    speckle(g, w, h, 26000, 0.025, r2);
    g.lineCap = 'round';
    for (let i = 0; i < 60; i++) {                    // vết đế giày quanh chỗ hay đứng
      const x = w / 2 + (r2() + r2() - 1) * 330, y = h / 2 + (r2() < 0.5 ? -1 : 1) * (150 + r2() * 470), a = r2() * 6.3, l = 8 + r2() * 26;
      g.strokeStyle = `rgba(225,240,232,${0.012 + r2() * 0.022})`; g.lineWidth = 2 + r2() * 4;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    const glow = g.createRadialGradient(w / 2, h / 2, 100, w / 2, h / 2, h * 0.62);
    glow.addColorStop(0, 'rgba(255,255,255,.07)'); glow.addColorStop(0.5, 'rgba(0,0,0,0)'); glow.addColorStop(1, 'rgba(0,0,0,.34)');
    g.fillStyle = glow; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(236,232,218,.5)'; g.font = '74px Anton, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const s of [-1, 1]) for (const e of [-1, 1]) {
      g.save(); g.translate(w / 2 + s * 3.85 * PX, h / 2 + e * 4.1 * PX); g.rotate(-s * Math.PI / 2); g.fillText('UÔNG BÍ OPEN', 0, 0); g.restore();
    }
  });
  document.fonts?.load('74px Anton', 'UÔNG BÍ OPEN').then(mat.redraw);
  const rug = flat(9.2, 17.2, 0, 0, 0.006, new THREE.MeshStandardMaterial({ map: mat.t, roughness: 0.62, envMapIntensity: 0.7 }));

  // Vạch sân gộp một lưới
  const { halfL: L, halfWD: D, halfW: S, shortService: SS, doublesLong: DL } = COURT, W = 0.04, parts = [];
  const strip = (w, d, x, z) => parts.push({ g: new THREE.PlaneGeometry(w, d), p: [x, 0.014, z], r: [-Math.PI / 2, 0, 0], c: 0xf0eee4 });
  [-D + W / 2, D - W / 2, -S + W / 2, S - W / 2].forEach((x) => strip(W, 2 * L, x, 0));
  [-L + W / 2, L - W / 2, -SS - W / 2, SS + W / 2, -DL, DL].forEach((z) => strip(2 * D, W, 0, z));
  for (const s of [-1, 1]) strip(W, L - SS, 0, s * (L + SS) / 2);
  const lines = new THREE.Mesh(fuse(parts), std(0xffffff, 0.7, { vertexColors: true })); lines.receiveShadow = true; scene.add(lines);
  // Vật liệu nhẹ cho hai mặt sàn lớn, vì chúng phủ gần hết màn hình: gỗ ở mức Thấp và Vừa, thảm ở mức Thấp
  return [boards, rug].map((mesh) => ({ mesh, full: mesh.material, lite: new THREE.MeshLambertMaterial({ map: mesh.material.map, color: mesh.material.color }) }));
}

function buildNet(scene) {
  const mesh = canvasTex(64, 64, (g) => {
    g.clearRect(0, 0, 64, 64); g.strokeStyle = '#2b1a14'; g.lineWidth = 7; g.strokeRect(0, 0, 64, 64);
    g.fillStyle = '#3c261d'; for (const x of [0, 64]) for (const y of [0, 64]) { g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); }
  }, [150, 18]);
  const net = new THREE.Mesh(new THREE.PlaneGeometry(6.1, 0.72, 40, 4),
    new THREE.MeshStandardMaterial({ map: mesh.t, transparent: true, side: THREE.DoubleSide, roughness: 1, depthWrite: false }));
  net.position.y = 1.125; scene.add(net);
  const tape = new THREE.Mesh(fuse([boxPart(6.1, 0.075, 0.02, 0, 0, 0, 0xf5f3ea), boxPart(6.1, 0.006, 0.022, 0, -0.03, 0, 0xb9b5a6),
    ...[-3.03, 3.03].map((x) => boxPart(0.045, 0.74, 0.012, x, -0.38, 0, 0xe4e1d6))]), std(0xffffff, 0.75, { vertexColors: true }));
  tape.position.y = 1.49; tape.castShadow = tape.receiveShadow = true; scene.add(tape);
  // Cột lưới có đế nặng, bánh xe và tay quay
  const p = [];
  for (const s of [-1, 1]) {
    const x = s * 3.07;
    p.push(rodPart([x, 0.05, 0], [x, 1.55, 0], 0.028, 0.024, 0x9aa3ab, 16), { g: new THREE.CylinderGeometry(0.03, 0.03, 0.03, 16), c: 0xc0392b, p: [x, 1.56, 0] });
    p.push(boxPart(0.38, 0.1, 0.56, s * 3.24, 0.07, 0, 0x23282e), boxPart(0.3, 0.05, 0.46, s * 3.24, 0.145, 0, 0xb3342c));
    for (const z of [-0.22, 0.22]) p.push({ g: new THREE.CylinderGeometry(0.045, 0.045, 0.04, 12), c: 0x0f1114, p: [s * 3.45, 0.045, z], r: [0, 0, Math.PI / 2] });
    p.push(boxPart(0.05, 0.1, 0.05, x + s * 0.03, 0.95, 0, 0x2c3238), rodPart([x + s * 0.05, 0.95, 0], [x + s * 0.12, 1.02, 0], 0.008, 0.008, 0xc7ccd0));
  }
  const posts = new THREE.Mesh(fuse(p), std(0xffffff, 0.35, { vertexColors: true, metalness: 0.35 })); posts.castShadow = posts.receiveShadow = true; scene.add(posts);
  return { net, tape };
}

const all = (s) => [...s.cloth, ...s.skin, ...s.hair];
const shift = (parts, x, y, z, ry = 0) => {            // đặt cả cụm vào chỗ mới
  const g = fuse(parts); g.rotateY(ry); g.translate(x, y, z); return g;
};
/** Nối các lưới đã gộp mà vẫn giữ màu từng đỉnh. */
function join(geos) {
  const out = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'color']) {
    const a = new Float32Array(geos.reduce((n, g) => n + g.attributes[k].array.length, 0)); let i = 0;
    geos.forEach((g) => { a.set(g.attributes[k].array, i); i += g.attributes[k].array.length; });
    out.setAttribute(k, new THREE.BufferAttribute(a, 3));
  }
  return out;
}

function buildCourtside(scene, hall) {
  const steel = 0x6c757d, dark = 0x22272d, ump = [], side = [];
  // Ghế trọng tài
  for (const x of [-0.32, 0.32]) for (const z of [-0.3, 0.3]) ump.push(rodPart([x * 1.25, 0, z * 1.25], [x, 1.42, z], 0.022, 0.02, steel, 8));
  for (const y of [0.35, 0.7, 1.05]) ump.push(rodPart([0.37, y, -0.33], [0.37, y, 0.33], 0.014, 0.014, steel, 6));
  ump.push(boxPart(0.62, 0.06, 0.62, 0, 1.44, 0, dark), boxPart(0.06, 0.55, 0.56, -0.29, 1.75, 0, dark), boxPart(0.3, 0.03, 0.5, 0.42, 1.92, 0, 0xc9a24a));
  const umpire = shift(all(sitter({ cloth: 0x1d2a44, legs: 0x17191e, skin: 0xb98260, hair: 0x17120f, seg: 12 })), -0.05, 1.04, 0, Math.PI / 2);
  const chair = new THREE.Mesh(join([fuse(ump), umpire]), std(0xffffff, 0.6, { vertexColors: true })); chair.position.set(-4.35, 0, 0);
  chair.castShadow = chair.receiveShadow = true; scene.add(chair);
  // Trọng tài biên, túi vợt, chai nước ở phía đối diện camera
  for (const s of [-1, 1]) {
    const x = s * 3.3, z = -9.35, c = [];
    c.push(boxPart(0.42, 0.04, 0.42, 0, 0.4, 0, 0x2b3036), boxPart(0.42, 0.42, 0.04, 0, 0.66, -0.2, 0x2b3036));
    for (const a of [-0.18, 0.18]) for (const b of [-0.18, 0.18]) c.push(rodPart([a, 0, b], [a, 0.4, b], 0.012, 0.012, steel));
    side.push(shift([...c, ...all(sitter({ cloth: 0x7a2a26, legs: 0x17191e, skin: s > 0 ? 0xc08a66 : 0xa8734f, hair: 0x15110f, seg: 10 }))], x, 0, z, -s * 0.18));
    side.push(shift([{ g: new THREE.CapsuleGeometry(0.15, 0.55, 4, 10), c: s > 0 ? 0x1c2f52 : 0x6d211c, p: [0, 0.15, 0], r: [0, 0, Math.PI / 2], s: [1, 1, 0.8] },
      boxPart(0.7, 0.02, 0.05, 0, 0.3, 0, 0xd8d3c4), rodPart([0.62, 0, 0.1], [0.62, 0.2, 0.1], 0.035, 0.035, 0x9ec7d8, 10), rodPart([0.62, 0.2, 0.1], [0.62, 0.235, 0.1], 0.02, 0.02, 0x2458a8, 10)], s * 4.9, 0, -9.4, s * 0.3));
  }
  const crew = new THREE.Mesh(join(side), std(0xffffff, 0.75, { vertexColors: true })); crew.castShadow = crew.receiveShadow = true; hall.add(crew);
}

function buildStands(hall) {
  // Bảng LED quanh sân
  const ad = canvasTex(2048, 128, (g, w, h) => {
    g.fillStyle = '#0c1118'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#8f231d'; g.fillRect(1024, 0, 512, h);
    g.fillStyle = '#14463a'; g.fillRect(0, 0, 512, h);
    g.font = '78px Anton, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center';
    ['CẦU LÔNG 2AM', 'UÔNG BÍ OPEN', 'ĐẬP LÀ PHẢI CHÁY', 'UB-2AM'].forEach((s, i) => { g.fillStyle = i % 2 ? '#d8ae4c' : '#efece1'; g.fillText(s, 256 + i * 512, h / 2 + 4, 440); });
    g.fillStyle = 'rgba(0,0,0,.2)'; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
  });
  document.fonts?.load('78px Anton', 'UÔNG BÍ ĐẬP PHẢI').then(ad.redraw);
  const adMat = new THREE.MeshStandardMaterial({ color: 0x222222, map: ad.t, emissiveMap: ad.t, emissive: 0xffffff, emissiveIntensity: 0.62, roughness: 0.3 });
  const dark = std(0x0d1015, 0.5);
  const board = (w, x, z, ry) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.75, 0.12), [dark, dark, dark, dark, adMat, dark]);
    b.position.set(x, 0.4, z); b.rotation.y = ry; b.castShadow = b.receiveShadow = true; hall.add(b);
  };
  board(12, 0, -10.4, 0); board(17, -6.6, -1.5, Math.PI / 2); board(17, 6.6, -1.5, -Math.PI / 2);

  // Bậc khán đài, lối đi, lan can, tường sau
  const rnd = dice(99), p = [], seats = [], rail = 0x7b858f, step = 0x20262e, edge = 0x39424d;
  const aisle = (v, list) => list.some((a) => Math.abs(v - a) < 0.55);
  for (let r = 0; r < 7; r++) {
    const y = 0.5 + r * 0.5, off = r * 0.85;
    p.push(boxPart(26, y, 0.85, 0, y / 2, -12.4 - off, step), boxPart(26, 0.03, 0.05, 0, y + 0.005, -12.0 - off, edge));
    for (const a of [-5.6, 5.6]) p.push(boxPart(0.9, 0.25, 0.42, a, y - 0.125 - 0.12, -11.9 - off, 0x4a525c));
    for (let x = -11.5; x <= 11.5; x += 0.6) if (!aisle(x, [-5.6, 5.6])) seats.push([x, y, -12.45 - off, 0, r]);
    for (const s of [-1, 1]) {
      p.push(boxPart(0.85, y, 24, s * (8.6 + off), y / 2, -1.5, step), boxPart(0.05, 0.03, 24, s * (8.2 + off), y + 0.005, -1.5, edge));
      for (const a of [-6, 3]) p.push(boxPart(0.42, 0.25, 0.9, s * (8.1 + off), y - 0.245, a, 0x4a525c));
      for (let z = -12; z <= 9; z += 0.6) if (!aisle(z, [-6, 3])) seats.push([s * (8.65 + off), y, z, -s * Math.PI / 2, r]);
    }
  }
  const fence = (a, b) => {
    const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2);
    for (const h of [1.0, 1.22]) p.push(rodPart([a[0], h, a[1]], [b[0], h, b[1]], 0.02, 0.02, rail));
    for (let i = 0; i <= n; i++) { const x = a[0] + (b[0] - a[0]) * i / n, z = a[1] + (b[1] - a[1]) * i / n; p.push(rodPart([x, 0, z], [x, 1.22, z], 0.018, 0.018, rail)); }
  };
  fence([-7.6, -11.6], [7.6, -11.6]); fence([-7.75, -11], [-7.75, 10]); fence([7.75, -11], [7.75, 10]);
  p.push(boxPart(36, 11, 0.3, 0, 5.5, -18.6, 0x141a22), boxPart(0.3, 11, 32, -14.9, 5.5, -3, 0x141a22), boxPart(0.3, 11, 32, 14.9, 5.5, -3, 0x141a22));
  p.push(boxPart(36, 0.5, 0.1, 0, 5.1, -18.4, 0x8f231d), boxPart(0.1, 0.5, 32, -14.7, 5.1, -3, 0x8f231d), boxPart(0.1, 0.5, 32, 14.7, 5.1, -3, 0x8f231d));
  // Giàn đèn
  const truss = 0x59626c;
  for (const x of [-5.2, 5.2]) {
    for (const [a, b] of [[-0.18, 0], [0.18, 0], [0, 0.3]]) p.push(rodPart([x + a, 9.5 + b, -15], [x + a, 9.5 + b, 11], 0.03, 0.03, truss, 5));
    for (let z = -14.5; z < 11; z += 1) p.push(rodPart([x - 0.18, 9.5, z], [x, 9.8, z + 0.5], 0.015, 0.015, truss, 4), rodPart([x + 0.18, 9.5, z + 0.5], [x, 9.8, z], 0.015, 0.015, truss, 4));
    for (let z = -12; z <= 8; z += 4) p.push(boxPart(0.95, 0.14, 1.75, x, 9.36, z, 0x15181c));
  }
  const shell = new THREE.Mesh(fuse(p), new THREE.MeshLambertMaterial({ vertexColors: true })); shell.receiveShadow = true; hall.add(shell);

  // Cờ và màn hình treo cuối nhà
  const flag = canvasTex(192, 128, (g) => {
    g.fillStyle = '#b3201c'; g.fillRect(0, 0, 192, 128); g.fillStyle = '#e8c23c'; g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 15 : 39; g.lineTo(96 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
    g.fill();
  });
  const cloth = new THREE.MeshStandardMaterial({ map: flag.t, roughness: 0.9, side: THREE.DoubleSide, emissiveMap: flag.t, emissive: 0xffffff, emissiveIntensity: 0.16 });
  for (const x of [-9, 9]) { const f = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 1.8), cloth); f.position.set(x, 7.1, -18.35); hall.add(f); }
  const scr = canvasTex(1024, 384, (g, w, h) => {
    const k = g.createLinearGradient(0, 0, w, h); k.addColorStop(0, '#0f3b31'); k.addColorStop(1, '#0a1a20'); g.fillStyle = k; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(240,238,228,.22)'; g.lineWidth = 5; g.strokeRect(60, 40, w - 120, h - 80); g.beginPath(); g.moveTo(w / 2, 40); g.lineTo(w / 2, h - 40); g.stroke();
    g.textAlign = 'center'; g.fillStyle = '#efece1'; g.font = '150px Anton, sans-serif'; g.fillText('CẦU LÔNG 2AM', w / 2, 205, 820);
    g.fillStyle = '#d8ae4c'; g.font = '70px Anton, sans-serif'; g.fillText('UÔNG BÍ OPEN', w / 2, 305);
  });
  document.fonts?.load('150px Anton', 'CẦU LÔNG UÔNG BÍ').then(scr.redraw);
  const screen = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.4, 0.2), [dark, dark, dark, dark, new THREE.MeshStandardMaterial({ color: 0x111111, emissiveMap: scr.t, emissive: 0xffffff, emissiveIntensity: 0.75, roughness: 0.3 }), dark]);
  screen.position.set(0, 7.2, -18.2); hall.add(screen);

  // Ghế và khán giả: mỗi phần một lệnh vẽ
  const m = new THREE.Matrix4(), rot = new THREE.Matrix4(), c = new THREE.Color();
  const seatGeo = fuse([boxPart(0.46, 0.05, 0.42, 0, 0.4, 0, 0xffffff), boxPart(0.46, 0.4, 0.05, 0, 0.62, -0.2, 0xffffff), boxPart(0.08, 0.38, 0.3, 0, 0.19, -0.02, 0x555555)]);
  const chairs = new THREE.InstancedMesh(seatGeo, new THREE.MeshLambertMaterial({ vertexColors: true }), seats.length);
  seats.forEach(([x, y, z, a, r], i) => { chairs.setMatrixAt(i, m.makeRotationY(a).setPosition(x, y, z)); chairs.setColorAt(i, c.set(r % 3 === 2 ? 0x5a4720 : 0x541a18)); });
  chairs.frustumCulled = false; hall.add(chairs);
  const taken = seats.filter(() => rnd() < 0.86), body = sitter({ legs: 0x5a6070, seg: 4 });
  const crowd = [body.cloth, body.skin, body.hair].map((q) => new THREE.InstancedMesh(fuse(q), new THREE.MeshLambertMaterial({ vertexColors: true }), taken.length));
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  taken.forEach((s) => {
    s[5] = rnd() * 6.3; s[6] = 0.93 + rnd() * 0.14; s[7] = s[3] + (rnd() - 0.5) * 0.5; s[8] = rnd() < 0.7 ? 1 : 0.35;
  });
  const paint = () => taken.forEach((s, i) => {
    const dim = 0.56 - s[4] * 0.048;                  // hàng trên cao xa đèn nên tối hơn
    crowd[0].setColorAt(i, c.set(pick([0x9a453c, 0x9a453c, 0x3a5480, 0xb5b0a3, 0x3f6b5d, 0xa5874a, 0x4b5563, 0x2b3542, 0x6d4f62, 0x7d8086])).multiplyScalar(dim));
    crowd[1].setColorAt(i, c.set(pick([0xc4906c, 0xb27c58, 0xd2a27e, 0x94664a])).multiplyScalar(dim));
    crowd[2].setColorAt(i, c.set(pick([0x15110f, 0x1f1713, 0x2c1c14, 0x3a3330])).multiplyScalar(dim));
  });
  paint();
  crowd.forEach((k) => { k.frustumCulled = false; hall.add(k); });
  let calm = false;
  const updateCrowd = (t, excite) => {
    if (excite < 0.01 && calm) return;                 // khán giả ngồi yên thì khỏi tính lại
    calm = excite < 0.01;
    taken.forEach(([x, y, z, , , ph, k, a, e], i) => {
      const hop = excite * e * Math.max(0, Math.sin(t * 8 + ph));
      m.makeScale(k, k, k).premultiply(rot.makeRotationY(a + Math.sin(t * 5 + ph) * hop * 0.3)).setPosition(x, y + hop * 0.24, z);
      for (const q of crowd) q.setMatrixAt(i, m);
    });
    crowd.forEach((q) => { q.instanceMatrix.needsUpdate = true; });
  };
  updateCrowd(0, 0);
  return updateCrowd;
}

/** Mặt đèn và luồng sáng mờ rọi xuống sân. */
function buildLamps(hall) {
  const lamps = [], beams = [];
  const cone = new THREE.CylinderGeometry(0.55, 2.3, 7.4, 20, 1, true);
  const a = new Float32Array(cone.attributes.position.count * 3);
  for (let i = 0; i < cone.attributes.position.count; i++) a.fill(cone.attributes.position.getY(i) > 0 ? 1 : 0, i * 3, i * 3 + 3);
  cone.setAttribute('color', new THREE.BufferAttribute(a, 3));
  const mat = new THREE.MeshBasicMaterial({ color: 0xfff0d2, vertexColors: true, transparent: true, opacity: 0.026, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const group = new THREE.Group(); hall.add(group);
  for (const x of [-5.2, 5.2]) for (let z = -12; z <= 8; z += 4) {
    lamps.push({ g: new THREE.BoxGeometry(0.8, 0.04, 1.6), p: [x, 9.28, z] });
    if (z > -10 && z < 6) { const b = new THREE.Mesh(cone, mat); b.position.set(x * 0.86, 5.6, z); b.rotation.z = x > 0 ? -0.2 : 0.2; group.add(b); beams.push(b); }
  }
  hall.add(new THREE.Mesh(fuse(lamps), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.9, 2.4), fog: false })));
  return group;
}

export function buildArena(scene) {
  const ground = buildFloor(scene);
  const { net, tape } = buildNet(scene);
  const hall = new THREE.Group(); scene.add(hall);     // khán đài ba phía, cả cụm xoay theo người đang chơi
  buildCourtside(scene, hall);
  const updateCrowd = buildStands(hall);
  const beams = buildLamps(hall);

  scene.background = new THREE.Color(0x07090d);
  scene.fog = new THREE.Fog(0x07090d, 24, 62);
  scene.add(new THREE.HemisphereLight(0xdfe8f2, 0x4d5048, 0.6));
  const key = new THREE.DirectionalLight(0xfff0d6, 2.5);
  key.position.set(4.5, 12, 5); key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 9.5, bottom: -9.5, near: 2, far: 24 });
  key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02; key.shadow.radius = 3;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xb9d2f2, 1.3); rim.position.set(-6, 8, -6); scene.add(rim);

  let shake = 0;
  return {
    key, updateCrowd, hall,
    setQuality(q) {
      beams.visible = q === 'cao';                     // luồng sáng phủ rộng nên chỉ để ở mức Cao
      ground.forEach(({ mesh, full, lite }, i) => { mesh.material = q === 'cao' || (i && q === 'vua') ? full : lite; });
    },
    hitNet() { shake = 1; },
    update(dt, t) {
      shake = Math.max(0, shake - dt * 2);
      net.rotation.x = Math.sin(t * 38) * shake * 0.05;
      tape.position.z = Math.sin(t * 38) * shake * 0.02;
    },
  };
}
