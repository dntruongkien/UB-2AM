import { THREE, Character, Gfx } from './chung.js';
import { canvasTex } from '../../cau-long/js/geo.js';

// Sân khấu 3D của sảnh: nhân vật đứng giữa nhà thi đấu đa năng, cầm vợt hoặc bóng theo môn đang rê chuột.

const std = (color, roughness = 0.7, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });

function floor() {
  const S = 1024, m = S / 16;                          // 16 m mỗi cạnh
  return canvasTex(S, S, (g) => {
    let s = 5; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 64; i++) for (let y = -rnd() * 200; y < S;) {
      const len = 90 + rnd() * 150, v = rnd() * 20 - 10;
      g.fillStyle = `rgb(${128 + v},${88 + v * 0.8},${52 + v * 0.6})`; g.fillRect(i * 16, y, 16, len);
      g.fillStyle = 'rgba(30,14,6,.4)'; g.fillRect(i * 16, y, 16, 1); g.fillRect(i * 16, y, 1, len); y += len;
    }
    const X = (x) => (x + 8) * m, line = (c, w, f) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); f(); g.stroke(); };
    g.fillStyle = 'rgba(126,38,32,.9)'; g.fillRect(X(-2.45), 0, 4.9 * m, 5.8 * m);              // khu dưới rổ
    line('#ece6d8', 4, () => { g.rect(X(-2.45), 0, 4.9 * m, 5.8 * m); g.moveTo(X(1.8), 5.8 * m); g.arc(X(0), 5.8 * m, 1.8 * m, 0, 7); });
    line('#ece6d8', 4, () => { g.moveTo(X(-6.75), 0); g.lineTo(X(-6.75), 1.6 * m); g.arc(X(0), 1.6 * m, 6.75 * m, Math.PI, 0, true); g.lineTo(X(6.75), 0); });
    line('rgba(122,196,170,.75)', 3, () => { g.rect(X(-3.05), 3.4 * m, 6.1 * m, 14 * m); g.moveTo(X(-2.59), 3.4 * m); g.lineTo(X(-2.59), S); g.moveTo(X(2.59), 3.4 * m); g.lineTo(X(2.59), S); });
  }).t;
}

function hoop() {
  const g = new THREE.Group(), steel = std(0x2a3036, 0.45, { metalness: 0.5 });
  const add = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  add(new THREE.BoxGeometry(0.2, 3.5, 0.24), steel, 0, 1.75, -1.5);
  add(new THREE.BoxGeometry(0.14, 0.14, 1.4), steel, 0, 3.25, -0.8);
  const board = canvasTex(512, 300, (c) => {
    c.fillStyle = '#dfe4e2'; c.fillRect(0, 0, 512, 300); c.strokeStyle = '#a9342b'; c.lineWidth = 14; c.strokeRect(7, 7, 498, 286);
    c.lineWidth = 10; c.strokeRect(172, 120, 168, 128);
  }).t;
  add(new THREE.BoxGeometry(1.8, 1.05, 0.05), std(0xffffff, 0.35, { map: board }), 0, 3.42, -0.05);
  const rim = add(new THREE.TorusGeometry(0.225, 0.011, 8, 32), std(0xd9541e, 0.4, { metalness: 0.4 }), 0, 3.05, 0.36); rim.rotation.x = Math.PI / 2;
  const pts = [], at = (i, k) => { const a = (i + k / 2) / 12 * Math.PI * 2, r = 0.225 - 0.028 * k; return new THREE.Vector3(Math.cos(a) * r, 3.05 - k * 0.1, 0.36 + Math.sin(a) * r); };
  for (let k = 0; k < 4; k++) for (let i = 0; i < 12; i++) pts.push(at(i, k), at(i, k + 1), at(i + 1, k), at(i, k + 1));
  g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xe8e6de })));
  return g;
}

function ball() {
  const t = canvasTex(512, 256, (c) => {
    c.fillStyle = '#c4581b'; c.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 5000; i++) { c.fillStyle = i % 2 ? 'rgba(60,18,4,.16)' : 'rgba(255,190,130,.1)'; c.fillRect((i * 97) % 512, (i * 61 + (i >> 5) * 13) % 256, 2, 2); }
    c.strokeStyle = '#1d0f08'; c.lineWidth = 5;
    c.beginPath(); c.moveTo(0, 128); c.lineTo(512, 128); for (const x of [0, 256, 512]) { c.moveTo(x, 0); c.lineTo(x, 256); }
    for (const x of [128, 384]) { c.moveTo(x + 62, 128); c.ellipse(x, 128, 62, 88, 0, 0, 7); } c.stroke();
  }).t;
  const o = new THREE.Mesh(new THREE.SphereGeometry(0.12, 32, 20), std(0xffffff, 0.75, { map: t })); o.castShadow = true;
  return o;
}

const VIEWS = {                                        // camera, điểm nhìn khi màn hình ngang
  home: [[-0.72, 1.42, 3.9], [-0.72, 1.08, 0]],
  outfit: [[-0.6, 1.25, 3.6], [-0.6, 0.98, 0]],
  hair: [[-0.24, 1.66, 1.4], [-0.24, 1.6, 0]],
  racket: [[-0.44, 1.5, 2.3], [-0.44, 1.38, 0]],
};
const FRONT = Math.PI - 0.22;

export class Stage {
  constructor(canvas, { name, custom, quality }) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.toneMappingExposure = 1.05;
    this.r.shadowMap.type = THREE.PCFSoftShadowMap;
    const s = this.scene = new THREE.Scene(); s.background = new THREE.Color(0x0a1012); s.fog = new THREE.Fog(0x0a1012, 7, 17);
    this.cam = new THREE.PerspectiveCamera(36, 1, 0.1, 40); this.look = new THREE.Vector3();
    this.gfx = new Gfx(this.r, s); s.environmentIntensity = 0.45;

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.MeshStandardMaterial({ map: floor(), roughness: 0.36, envMapIntensity: 0.7 }));
    ground.rotation.x = -Math.PI / 2; ground.position.z = 0.6; ground.receiveShadow = true; s.add(ground);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(30, 8), std(0x1b3a33, 0.9)); wall.position.set(0, 4, -8.6); s.add(wall);
    const band = new THREE.Mesh(new THREE.PlaneGeometry(30, 0.16), std(0xf0c84b, 0.8)); band.position.set(0, 2.1, -8.58); s.add(band);
    const h = hoop(); h.position.set(-1.75, 0, -7.4); h.rotation.y = 0.24; s.add(h);

    this.key = new THREE.SpotLight(0xfff0d8, 95, 16, 0.5, 0.6, 1.7); this.key.position.set(2.4, 5.4, 4.4); this.key.target.position.set(0, 0.9, 0);
    this.key.castShadow = true; this.key.shadow.bias = -0.0004; this.key.shadow.normalBias = 0.02;
    const rim = new THREE.SpotLight(0x9fd6ff, 60, 14, 0.6, 0.7, 1.7); rim.position.set(-2.8, 4.4, -3.6); rim.target.position.set(0, 1.1, 0);
    const back = new THREE.SpotLight(0xffe2b8, 90, 16, 0.7, 0.9, 1.5); back.position.set(-1, 6.5, -3); back.target = h;
    s.add(this.key, this.key.target, rim, rim.target, back, new THREE.HemisphereLight(0xcfe3e8, 0x3a2a1c, 0.5));

    this.hero = new Character({ name, custom }); s.add(this.hero.root);
    this.ball = ball(); s.add(this.ball);
    this.yaw = this.toYaw = FRONT; this.view = 'home'; this.prop = 'ball'; this.mix = 1; this.fresh = true;
    this.setQuality(quality); addEventListener('resize', () => this.resize());
  }

  setQuality(q) {
    this.q = q; this.gfx.setQuality(q);
    this.r.shadowMap.enabled = this.key.castShadow = q !== 'thap';
    this.key.shadow.mapSize.setScalar(q === 'cao' ? 2048 : 1024); this.key.shadow.map?.dispose(); this.key.shadow.map = null;
    this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
    this.resize();
  }

  resize() {
    const w = innerWidth || 1280, h = innerHeight || 720;
    this.r.setPixelRatio(Math.min(devicePixelRatio, this.q === 'cao' ? 2 : this.q === 'vua' ? 1.25 : 0.85) * this.gfx.scale);
    this.r.setSize(w, h, false); this.gfx.free();
    this.cam.aspect = w / h; this.cam.fov = w < h ? 50 : 36; this.cam.updateProjectionMatrix();
  }

  setView(v) { this.view = v; this.face('front'); }
  setProp(p) { if (p !== this.prop) { this.prop = p; this.mix = 0; } }
  face(side) { this.toYaw = side === 'back' ? -0.12 : FRONT; }
  spin(d) { this.toYaw += d; }

  render(dt, t) {
    this.gfx.tune(() => this.resize());
    const k = this.fresh ? 1 : 1 - Math.exp(-dt * 7), H = this.hero;
    this.yaw += (this.toYaw - this.yaw) * k;
    H.setRacketShown(this.prop === 'racket');
    if (this.prop === 'racket') {
      H.updateShowcase(Math.max(dt, 0.004), { mode: this.view === 'racket' ? 'racket' : 'idle', t, yaw: this.yaw });
      H.root.position.set(0, 0, 0); this.ball.visible = false;
    } else this.idle(dt, t);
    H.root.rotation.y = this.yaw;
    this.scene.updateMatrixWorld();
    if (this.prop === 'ball') { this.ball.visible = true; this.ball.position.copy(H.root.localToWorld(this.ballAt.clone())); this.ball.rotation.set(0.5, this.yaw + 0.6, 0.35); } else if (this.prop === 'none') this.ball.visible = false;

    const wide = this.cam.aspect > 1.05, [p, l] = VIEWS[this.view];
    this.cam.position.lerp(new THREE.Vector3(wide ? p[0] : 0, p[1] - (wide ? 0 : 0.35), p[2] * (wide ? 1 : 1.25)), k);
    this.look.lerp(new THREE.Vector3(wide ? l[0] : 0, l[1] - (wide ? 0 : 0.35), l[2]), k);
    this.cam.lookAt(this.look); this.fresh = false;
    this.gfx.render(this.scene, this.cam);
  }

  /** Đứng thở: kẹp bóng bên hông, hoặc buông hai tay. */
  idle(dt, t) {
    const b = Math.sin(t * 2.1) * 0.008, sway = Math.sin(t * 1.1) * 0.014, hold = this.prop === 'ball';
    this.ballAt = new THREE.Vector3(0.335 + sway, 1.03 + b, -0.05);
    this.hero.pose({
      pelvis: [sway, 0.915 + b * 0.6, 0], lean: [-sway * 0.5, 1, -0.02], twist: hold ? 0.06 : 0,
      head: { pitch: 0.02 + Math.sin(t * 0.8) * 0.02, yaw: Math.sin(t * 0.55) * 0.09 },
      hands: [hold ? [0.44 + sway, 0.965 + b, -0.11] : [0.33 + sway, 0.85 + b, -0.07], [-0.33 + sway, 0.85 + b, -0.07]],
      palms: [hold ? [-0.85, 0.5, 0.35] : [-1, 0, 0.1], [1, 0, 0.1]],
      elbows: [[0.8, -0.1, 0.8], [-0.6, -0.3, 0.8]],
      feet: [{ p: [0.17, 0, 0.05], yaw: -0.3 }, { p: [-0.15, 0, -0.05], yaw: 0.12 }],
    });
  }
}
