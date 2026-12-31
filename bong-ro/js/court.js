import { THREE } from '../../the-thao/js/chung.js';
import { fuse, boxPart, ballPart, rodPart, sitter, canvasTex } from '../../cau-long/js/geo.js';
import { COURT, HOOP } from './sim.js';

// Sân bóng rổ ngoài trời lúc chập tối: sàn sơn, rào lưới, đèn cao áp, khu tập thể và dãy núi phía sau.
// Gần như mọi thứ gộp thành vài lưới để card đồ họa yếu vẫn chạy được.

const std = (color, roughness = 0.8, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
const dice = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const PAINT = { floor: '#33525d', inner: '#8d5238', key: '#223a47', line: '#e9e4d6', edge: '#1d333d' };

function floorTex() {
  const W = 18, D = 13.6, S = 113, x0 = 9, z0 = 2.6;                      // mét, điểm ảnh mỗi mét, gốc rổ trong ảnh
  const t = canvasTex(W * S | 0, D * S | 0, (g, w, h) => {
    const r = dice(5), X = (x) => (x + x0) * S, Z = (z) => (z + z0) * S;
    g.fillStyle = PAINT.edge; g.fillRect(0, 0, w, h);
    const base = -1.575, front = COURT.front, hw = COURT.halfW;
    g.fillStyle = PAINT.floor; g.fillRect(X(-hw), Z(base), hw * 2 * S, (front - base) * S);
    const arc = () => { const a = Math.asin(COURT.corner / COURT.arc); g.beginPath(); g.moveTo(X(-COURT.corner), Z(base)); g.lineTo(X(-COURT.corner), Z(Math.cos(a) * COURT.arc)); g.arc(X(0), Z(0), COURT.arc * S, Math.PI / 2 + a, Math.PI / 2 - a, true); g.lineTo(X(COURT.corner), Z(base)); };
    arc(); g.closePath(); g.fillStyle = PAINT.inner; g.fill();
    g.fillStyle = PAINT.key; g.fillRect(X(-2.45), Z(base), 4.9 * S, 5.8 * S);
    g.beginPath(); g.arc(X(0), Z(base + 5.8), 1.8 * S, 0, Math.PI); g.fill();
    g.save(); g.globalAlpha = 0.17; g.fillStyle = '#f0e6d2'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${1.5 * S}px Anton, sans-serif`; g.fillText('UÔNG BÍ', X(0), Z(5.95)); g.restore();
    g.strokeStyle = PAINT.line; g.lineWidth = 0.055 * S;
    g.strokeRect(X(-hw), Z(base), hw * 2 * S, (front - base) * S); arc(); g.stroke();
    g.strokeRect(X(-2.45), Z(base), 4.9 * S, 5.8 * S);
    g.beginPath(); g.arc(X(0), Z(base + 5.8), 1.8 * S, 0, Math.PI); g.stroke();
    g.setLineDash([0.32 * S, 0.3 * S]); g.beginPath(); g.arc(X(0), Z(base + 5.8), 1.8 * S, Math.PI, 0); g.stroke(); g.setLineDash([]);
    g.beginPath(); g.arc(X(0), Z(0), 1.25 * S, 0, Math.PI); g.stroke();
    for (const s of [-1, 1]) for (const z of [1.75, 2.6, 3.45]) { g.fillStyle = PAINT.line; g.fillRect(X(s * 2.53) - 0.05 * S, Z(z), 0.1 * S, 0.055 * S); }
    // Sơn mòn, vết đế giày, vết nứt
    for (let i = 0; i < 26000; i++) { g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,.05)' : 'rgba(255,240,220,.035)'; g.fillRect(r() * w, r() * h, 1 + r() * 2.5, 1 + r() * 2.5); }
    g.lineCap = 'round';
    for (let i = 0; i < 130; i++) { const a = r() * 6.3, x = X((r() + r() - 1) * 6), z = Z(r() * 8), l = 6 + r() * 34; g.strokeStyle = `rgba(12,14,16,${0.04 + r() * 0.08})`; g.lineWidth = 2 + r() * 5; g.beginPath(); g.moveTo(x, z); g.lineTo(x + Math.cos(a) * l, z + Math.sin(a) * l); g.stroke(); }
    g.strokeStyle = 'rgba(10,12,14,.3)'; g.lineWidth = 1.6;
    for (let i = 0; i < 7; i++) { let x = r() * w, z = r() * h; g.beginPath(); g.moveTo(x, z); for (let k = 0; k < 12; k++) { x += (r() - 0.4) * 50; z += (r() - 0.5) * 44; g.lineTo(x, z); } g.stroke(); }
  });
  document.fonts?.load(`100px Anton`, 'UÔNG BÍ').then(t.redraw);
  return { t: t.t, W, D, cz: D / 2 - z0 };
}

function hoop(scene) {
  const p = [], steel = 0x2b333b;
  p.push(rodPart([0, 0, -2.75], [0, 3.35, -2.6], 0.1, 0.085, steel, 14), rodPart([0, 3.3, -2.6], [0, 3.42, -0.55], 0.07, 0.06, steel, 10), rodPart([0, 2.3, -2.64], [0, 3.25, -0.6], 0.045, 0.045, steel, 8));
  p.push(boxPart(1.1, 0.24, 0.9, 0, 0.12, -2.75, 0x3a434b), boxPart(1.0, 0.7, 0.06, 0, 3.38, -0.5, steel));
  p.push(boxPart(0.42, 1.7, 0.3, 0, 1.0, -2.68, 0x7c2f22));                                       // đệm cột
  p.push(boxPart(0.16, 0.13, 0.17, 0, HOOP.y - 0.05, -0.31, 0xb4471f));
  const rim = new THREE.TorusGeometry(HOOP.r + 0.008, 0.0125, 8, 36); p.push({ g: rim, p: [0, HOOP.y, 0], r: [Math.PI / 2, 0, 0], c: 0xd8501f });
  const m = new THREE.Mesh(fuse(p), std(0xffffff, 0.5, { vertexColors: true, metalness: 0.2 })); m.castShadow = true; scene.add(m);
  const face = canvasTex(512, 300, (g) => {
    g.fillStyle = '#dfe5e6'; g.fillRect(0, 0, 512, 300); g.strokeStyle = '#a63b1f'; g.lineWidth = 13; g.strokeRect(8, 8, 496, 284); g.strokeRect(170, 128, 172, 130);
    g.fillStyle = 'rgba(40,50,56,.07)'; const r = dice(9); for (let i = 0; i < 60; i++) { g.beginPath(); g.arc(120 + r() * 270, 60 + r() * 200, 8 + r() * 18, 0, 7); g.fill(); }
  });
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.05, 0.05), [0, 0, 0, 0, 1, 0].map((f) => (f ? std(0xffffff, 0.35, { map: face.t }) : std(0xb9c0c2, 0.5))));
  board.position.set(0, 3.425, -0.4); board.castShadow = true; scene.add(board);
  // Lưới rổ: các đoạn chéo đan nhau, lắc khi bóng đi qua
  const N = 12, R = 6, pos = [], P = (i, j) => { const k = j / R, r = HOOP.r * (1 - 0.42 * Math.sin(k * 1.5)), a = (i + (j % 2) * 0.5) / N * Math.PI * 2; return [Math.cos(a) * r, -k * 0.44, Math.sin(a) * r]; };
  for (let j = 0; j < R; j++) for (let i = 0; i < N; i++) pos.push(...P(i, j), ...P(i, j + 1), ...P(i + (j % 2 ? 1 : -1), j), ...P(i + (j % 2 ? 1 : 0) - (j % 2 ? 0 : 0), j + 1));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const net = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xe8e6dc, transparent: true, opacity: 0.85 })); net.position.y = HOOP.y - 0.01; scene.add(net);
  return { net, board };
}

function fence(scene) {
  const wire = canvasTex(64, 64, (g) => { g.clearRect(0, 0, 64, 64); g.strokeStyle = '#8b979b'; g.lineWidth = 3.4; g.beginPath(); g.moveTo(0, 0); g.lineTo(64, 64); g.moveTo(64, 0); g.lineTo(0, 64); g.stroke(); }, [1, 1]);
  const mat = (w) => { const t = wire.t.clone(); t.needsUpdate = true; t.repeat.set(w * 5, 18); return new THREE.MeshBasicMaterial({ map: t, color: 0x5d6b70, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }); };
  const parts = [], wall = (w, x, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 3.6), mat(w)); m.position.set(x, 1.9, z); m.rotation.y = ry; scene.add(m); };
  wall(24, 0, -4.6, 0); wall(20, -12, 5.4, Math.PI / 2); wall(20, 12, 5.4, Math.PI / 2);
  const post = (x, z) => parts.push(rodPart([x, 0, z], [x, 3.8, z], 0.045, 0.045, 0x3c474c, 6));
  for (let x = -12; x <= 12; x += 3) post(x, -4.6); for (let z = -1.6; z <= 15; z += 3.3) { post(-12, z); post(12, z); }
  for (const y of [0.12, 3.72]) { parts.push(boxPart(24, 0.06, 0.06, 0, y, -4.6, 0x3c474c)); for (const s of [-1, 1]) parts.push(boxPart(0.06, 0.06, 20, s * 12, y, 5.4, 0x3c474c)); }
  // Đèn cao áp
  for (const [x, z] of [[-11, -5.4], [11, -5.4], [-12.8, 10], [12.8, 10]]) { parts.push(rodPart([x, 0, z], [x, 9, z], 0.12, 0.07, 0x39444a, 8), rodPart([x, 8.9, z], [x * 0.86, 9.2, z * 0.86 + 0.6], 0.05, 0.05, 0x39444a, 6), boxPart(1.1, 0.16, 0.5, x * 0.85, 9.15, z * 0.85 + 0.65, 0x2c353a)); }
  const m = new THREE.Mesh(fuse(parts), std(0xffffff, 0.6, { vertexColors: true, metalness: 0.3 })); scene.add(m);
  const lamps = new THREE.Mesh(fuse([[-11, -5.4], [11, -5.4], [-12.8, 10], [12.8, 10]].map(([x, z]) => boxPart(0.95, 0.03, 0.4, x * 0.85, 9.06, z * 0.85 + 0.65, 0xffffff))), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.05, 1.5) })); scene.add(lamps);
}

function backdrop(scene) {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 v; float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5); }
      void main(){ float y = max(v.y, 0.); vec3 c = mix(vec3(.36,.17,.09), vec3(.085,.09,.17), smoothstep(0., .2, y)); c = mix(c, vec3(.012,.018,.045), smoothstep(.14, .62, y));
      vec2 q = floor(vec2(atan(v.x, v.z) * 90., v.y * 110.)); c += step(.9975, h(q)) * smoothstep(.2, .5, y) * .5; gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` }));
  scene.add(sky);
  const hills = (z, h, c, s) => { const r = dice(s), sh = new THREE.Shape(); sh.moveTo(-130, -2); let y = h * 0.5; for (let x = -130; x <= 130; x += 6) { y += (r() - 0.5) * h * 0.4; y = Math.max(h * 0.3, Math.min(h, y)); sh.lineTo(x, y); } sh.lineTo(130, -2); const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), new THREE.MeshBasicMaterial({ color: c, fog: false })); m.position.z = z; scene.add(m); };
  hills(-120, 24, 0x1a1a29, 3); hills(-95, 14, 0x12141f, 8);
  // Khu tập thể: cửa sổ sáng đèn vẽ sẵn
  const win = canvasTex(256, 256, (g) => { const r = dice(17); g.fillStyle = '#1b2027'; g.fillRect(0, 0, 256, 256); for (let y = 0; y < 8; y++) { g.fillStyle = '#242b33'; g.fillRect(0, y * 32 + 26, 256, 5); for (let x = 0; x < 8; x++) { const k = r(); g.fillStyle = k < 0.3 ? '#b98a4b' : k < 0.4 ? '#6f8c99' : k < 0.5 ? '#7d5a36' : '#11151a'; g.fillRect(x * 32 + 8, y * 32 + 7, 15, 15); } } });
  const r = dice(23);
  for (const [x, z, w, h, d] of [[-30, -34, 20, 15, 8], [-6, -44, 17, 19, 8], [19, -36, 22, 13, 8], [42, -30, 14, 17, 9], [-48, -14, 9, 13, 20], [46, 0, 9, 12, 22]]) {
    const t = win.t.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(Math.round(Math.max(w, d) / 8), Math.round(h / 9 * 1.2)); t.offset.x = r();
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ map: t, color: 0xb4b4be })); m.position.set(x, h / 2, z); scene.add(m);
  }
  const p = []; for (let i = 0; i < 26; i++) { const a = i < 16, x = a ? -36 + i * 4.8 + r() * 2 : (i % 2 ? -1 : 1) * (15 + r() * 6), z = a ? -9 - r() * 9 : -2 + (i - 16) * 2.4, h = 2.6 + r() * 2.2; if (a && Math.abs(x) < 2) continue; p.push(rodPart([x, 0, z], [x, h, z], 0.16, 0.1, 0x1d1712, 5)); for (let k = 0; k < 4; k++) p.push(ballPart(1 + r() * 0.8, x + (r() - 0.5) * 1.7, h + r() * 1.5, z + (r() - 0.5) * 1.6, [0x14241c, 0x182b20, 0x10201a][k % 3], null, 7)); }
  scene.add(new THREE.Mesh(fuse(p), std(0xffffff, 1, { vertexColors: true, flatShading: true })));
}

function crowd(scene) {
  const r = dice(31), g = [], steps = [];
  const cloth = [0x7a3a2a, 0x2d4a63, 0x3b5a45, 0x8a7448, 0x4a3a5e, 0x9a9488, 0x26303a], skin = [0xc08a63, 0xa8744f, 0xd3a27c], hair = [0x15110f, 0x2a1b13];
  const add = (x, y, z, ry) => { const s = sitter({ cloth: cloth[r() * 7 | 0], legs: [0x20262d, 0x2f3a48, 0x3b3129][r() * 3 | 0], skin: skin[r() * 3 | 0], hair: hair[r() * 2 | 0] }); const m = fuse([...s.cloth, ...s.skin, ...s.hair]); m.rotateY(ry); m.translate(x, y, z); g.push(m); };
  for (const s of [-1, 1]) for (let row = 0; row < 2; row++) { const x = s * (9.7 + row * 0.8), y = row * 0.42; steps.push(boxPart(0.42, 0.08, 9, x, y + 0.42, 4, 0x4a3826), boxPart(0.7, 0.06, 9, x - s * 0.36, y + 0.02, 4, 0x2a3238)); for (let i = 0; i < 11; i++) if (r() < 0.72) add(x, y + 0.03, -0.1 + i * 0.82, s > 0 ? -Math.PI / 2 : Math.PI / 2); }
  const n = g.reduce((a, o) => a + o.attributes.position.count, 0), out = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'color']) { const a = new Float32Array(n * 3); let i = 0; g.forEach((o) => { a.set(o.attributes[k].array, i); i += o.attributes[k].array.length; }); out.setAttribute(k, new THREE.BufferAttribute(a, 3)); }
  const people = new THREE.Mesh(out, std(0xffffff, 0.9, { vertexColors: true })); scene.add(people);
  scene.add(new THREE.Mesh(fuse(steps), std(0xffffff, 0.9, { vertexColors: true })));
  return people;
}

export function buildCourt(scene) {
  scene.fog = new THREE.Fog(0x15161f, 45, 140);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(130, 110), new THREE.MeshLambertMaterial({ color: 0x343c40 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.012; scene.add(ground);
  const f = floorTex(), floor = new THREE.Mesh(new THREE.PlaneGeometry(f.W, f.D), std(0xffffff, 0.68, { map: f.t, envMapIntensity: 0.35 }));
  floor.rotation.x = -Math.PI / 2; floor.position.z = f.cz; floor.receiveShadow = true; scene.add(floor);
  const lite = new THREE.MeshLambertMaterial({ map: f.t }), full = floor.material;
  const h = hoop(scene); fence(scene); backdrop(scene); const people = crowd(scene);
  scene.add(new THREE.HemisphereLight(0x9aaad0, 0x6a5544, 1.55));
  const key = new THREE.DirectionalLight(0xffe2b4, 2.5); key.position.set(-7, 14, 9); key.target.position.set(0, 0, 3.5); scene.add(key, key.target);
  Object.assign(key.shadow.camera, { left: -10, right: 10, top: 9, bottom: -9, near: 2, far: 32 }); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03;
  const fill = new THREE.DirectionalLight(0xffc48a, 0.85); fill.position.set(9, 9, -6); scene.add(fill);
  let swish = 0, hype = 0;
  return {
    key, swish(v) { swish = v; }, cheer(v) { hype = Math.max(hype, v); },
    setQuality(q) { floor.material = q === 'cao' ? full : lite; },
    update(dt, t) {
      swish = Math.max(0, swish - dt * 2.2); hype = Math.max(0, hype - dt * 0.55);
      h.net.scale.set(1 - Math.sin(swish * 9) * 0.16 * swish, 1 + Math.sin(swish * 14) * 0.3 * swish, 1 + Math.cos(swish * 11) * 0.12 * swish); h.net.rotation.x = Math.sin(swish * 12) * 0.2 * swish;
      people.position.y = hype > 0.02 ? Math.abs(Math.sin(t * 9)) * 0.13 * hype : 0;
    },
  };
}
