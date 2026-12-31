import * as THREE from '../vendor/three.module.min.js';
import { COURT } from './sim.js';
import { buildArena } from './arena.js';
import { Body } from './body.js';

const TRAIL = 22;

function buildShuttle() {
  const g = new THREE.Group();                       // mũi lông hướng +y, mũ bần ở gốc
  const cork = new THREE.Mesh(new THREE.SphereGeometry(0.0135, 14, 10), new THREE.MeshStandardMaterial({ color: 0xf3ead8, roughness: 0.6 }));
  g.add(cork);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0138, 0.0135, 0.007, 14), new THREE.MeshStandardMaterial({ color: 0x2f6b4f }));
  band.position.y = 0.005; g.add(band);
  const feather = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: 0.22 });
  const shape = new THREE.Shape();
  shape.moveTo(-0.0015, 0); shape.lineTo(-0.0055, 0.045); shape.lineTo(-0.003, 0.064); shape.lineTo(0.004, 0.062); shape.lineTo(0.0055, 0.042); shape.lineTo(0.0015, 0);
  const geo = new THREE.ShapeGeometry(shape);
  for (let i = 0; i < 16; i++) {
    const piv = new THREE.Group(), f = new THREE.Mesh(geo, feather);
    f.position.set(0, 0.008, 0.012); f.rotation.x = 0.34; piv.rotation.y = i / 16 * Math.PI * 2;
    piv.add(f); g.add(piv);
  }
  g.scale.setScalar(2.1);                            // to hơn thật để nhìn rõ từ cuối sân
  g.traverse((o) => { if (o.isMesh) o.castShadow = o !== band; });
  return g;
}

export class View {
  constructor(canvas) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.r.toneMapping = THREE.ACESFilmicToneMapping;
    this.r.toneMappingExposure = 1.05;
    this.r.shadowMap.enabled = true;
    this.r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(40, 1, 0.1, 90);
    this.look = new THREE.Vector3(0, 0.8, -1);
    this.cam.position.set(0, 6, 14);
    this.arena = buildArena(this.scene);
    this.bodies = [];
    this.shuttle = buildShuttle(); this.scene.add(this.shuttle);
    this.up = new THREE.Vector3(0, 1, 0);
    this.excite = 0; this.shake = 0; this.camMode = 0; this.orbit = false; this.me = 0;

    // Vệt cầu: một dải duy nhất, luôn quay mặt về camera.
    this.trailPts = [];
    this.trailGeo = new THREE.BufferGeometry();
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3));
    this.trailGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TRAIL * 8), 4));
    const idx = [];
    for (let i = 0; i < TRAIL - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    this.trailGeo.setIndex(idx);
    this.trail = new THREE.Mesh(this.trailGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.trail.frustumCulled = false; this.scene.add(this.trail);
    this.hot = 0;

    // Vòng gợi ý chỗ đứng và vòng canh nhịp cho từng người
    this.marks = [0xe0b84e, 0x7fb0d8].map((c) => {
      const mk = (a, b, o) => {
        const m = new THREE.Mesh(new THREE.RingGeometry(a, b, 48), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false }));
        m.rotation.x = -Math.PI / 2; m.position.y = 0.02; m.visible = false; this.scene.add(m); return m;
      };
      return { spot: mk(0.25, 0.3, 0.85), beat: mk(0.93, 1, 0.6) };
    });
    this.drop = new THREE.Mesh(new THREE.CircleGeometry(0.07, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false }));
    this.drop.rotation.x = -Math.PI / 2; this.drop.position.y = 0.018; this.scene.add(this.drop);
    this.setQuality('cao');
    addEventListener('resize', () => this.resize());
  }

  setQuality(q) {
    this.q = q;
    this.r.shadowMap.enabled = q !== 'thap';
    this.arena.key.castShadow = q !== 'thap';
    this.arena.key.shadow.mapSize.setScalar(q === 'cao' ? 2048 : 1024);
    this.arena.key.shadow.map?.dispose(); this.arena.key.shadow.map = null;
    this.scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
    this.resize();
  }

  resize() {
    const w = innerWidth || 1280, h = innerHeight || 720;
    this.r.setPixelRatio(Math.min(devicePixelRatio, this.q === 'cao' ? 2 : this.q === 'vua' ? 1.25 : 0.85));
    this.r.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.cam.fov = w / h < 1.2 ? 58 : 40;
    this.cam.updateProjectionMatrix();
  }

  setPlayers(names) {
    this.bodies.forEach((b) => this.scene.remove(b.root));
    this.bodies = [
      new Body({ side: 1, color: '#a3322b', trim: '#1c1d22', name: names[0], number: '2' }),
      new Body({ side: -1, color: '#23477a', trim: '#d8d3c4', name: names[1], number: '7', skin: 0xb98260, hair: 0x2a1b12 }),
    ];
    this.bodies.forEach((b) => this.scene.add(b.root));
  }

  onHit(e) {
    this.bodies[e.i].hit(e);
    this.hot = e.shot === 'smash' ? 1 : 0;
    this.trailPts.length = 0;
    if (e.shot === 'smash') this.shake = e.jump ? 0.1 : 0.06;
  }

  render(dt, m, guides, t) {
    const s = m.shuttle, live = m.state === 'rally' || m.state === 'point';
    const ended = m.state === 'point' || m.state === 'over';
    m.players.forEach((p, i) => {
      const b = this.bodies[i];
      const est = p.swing ? m.estimate(p, 0.5, Math.max(0, 0.06 - p.swing.age)) : null;
      const incoming = m.state === 'rally' && m.lastHitter === 1 - i && s.y > 2.2 && Math.hypot(s.x - p.x, s.z - p.z) < 5.5 && s.vy < 4;
      b.look = Math.max(-0.2, Math.min(0.6, Math.atan2(s.y - 1.65, Math.hypot(s.x - p.x, s.z - p.z) + 0.3)));
      const mood = ended ? ((m.state === 'over' ? m.winner : m.lastWinner) === i ? 'win' : 'lose') : null;
      b.update(dt, p, est, incoming, mood);
    });

    // Cầu: mũ bần luôn đi trước
    this.shuttle.position.set(s.x, s.y, s.z);
    const v = new THREE.Vector3(-s.vx, -s.vy, -s.vz);
    if (v.lengthSq() > 0.05) {
      const q = new THREE.Quaternion().setFromUnitVectors(this.up, v.normalize());
      this.shuttle.quaternion.slerp(q, 1 - Math.exp(-dt * 26));
    } else if (!live) this.shuttle.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
    this.drop.position.x = s.x; this.drop.position.z = s.z; this.drop.visible = m.state === 'rally';
    this.updateTrail(m.state === 'rally', s);

    guides.forEach((g, i) => {
      const k = this.marks[i];
      k.spot.visible = !!g; k.beat.visible = !!g && g.beat !== null;
      if (!g) return;
      k.spot.position.x = g.x; k.spot.position.z = g.z;
      if (g.beat !== null) {
        const p = m.players[i];
        k.beat.position.x = p.x; k.beat.position.z = p.z;
        k.beat.scale.setScalar(0.45 + g.beat * 1.6);
        k.beat.material.opacity = g.beat < 0.16 ? 0.95 : 0.45;
      }
    });

    this.excite = Math.max(0, this.excite - dt * 0.5);
    this.arena.updateCrowd(t, this.excite);
    this.arena.update(dt, t);
    this.camera(dt, m, t);
    this.r.render(this.scene, this.cam);
  }

  updateTrail(on, s) {
    const P = this.trailPts;
    if (on) P.unshift(new THREE.Vector3(s.x, s.y, s.z)); else if (P.length) P.pop();
    if (P.length > TRAIL) P.pop();
    const pos = this.trailGeo.attributes.position, col = this.trailGeo.attributes.color;
    const side = new THREE.Vector3(), dir = new THREE.Vector3(), eye = new THREE.Vector3();
    for (let i = 0; i < TRAIL; i++) {
      const a = P[Math.min(i, P.length - 1)] || this.shuttle.position, b = P[Math.min(i + 1, P.length - 1)] || a;
      dir.subVectors(a, b);
      if (dir.lengthSq() > 1e-7) side.crossVectors(dir, eye.subVectors(this.cam.position, a)).normalize();
      const f = 1 - i / (TRAIL - 1), w = 0.035 * f * (1 + this.hot * 0.5);
      pos.setXYZ(i * 2, a.x + side.x * w, a.y + side.y * w, a.z + side.z * w);
      pos.setXYZ(i * 2 + 1, a.x - side.x * w, a.y - side.y * w, a.z - side.z * w);
      const al = f * f * (this.hot ? 0.6 : 0.32) * (i < P.length ? 1 : 0);
      for (const j of [0, 1]) col.setXYZW(i * 2 + j, 0.95, this.hot ? 0.55 : 0.92, this.hot ? 0.25 : 0.82, al);
    }
    pos.needsUpdate = col.needsUpdate = true;
  }

  camera(dt, m, t) {
    const want = new THREE.Vector3(), look = new THREE.Vector3();
    const p = m.players[this.me], f = p.side;       // f = -1: nhìn từ phía bên kia lưới
    if (this.orbit) {
      const a = Math.sin(t * 0.09) * 0.7 + 0.35;
      want.set(Math.sin(a) * 11.5, 3.6, Math.cos(a) * 11.5); look.set(-1.6, 1.2, 0);
    } else if (this.camMode === 1) { want.set(p.x * 0.1, 9.6, 14.2 * f); look.set(0, 0, -0.4 * f); }
    else { want.set(p.x * 0.35, 5.1, 14.4 * f); look.set(p.x * 0.14, 0.75, -0.2 * f); }
    this.arena.hall.rotation.y = f > 0 ? 0 : Math.PI;
    if (this.cam.aspect < 1.2) want.z += 3 * f;
    let k = 1 - Math.exp(-dt * 4);
    if (this.cam.position.z * want.z < 0) k = 1;     // đổi phía thì nhảy thẳng, không bay xuyên lưới
    this.cam.position.lerp(want, k); this.look.lerp(look, k);
    this.shake = Math.max(0, this.shake - dt * 0.35);
    this.cam.lookAt(this.look.x + Math.sin(t * 71) * this.shake * 0.5, this.look.y + Math.cos(t * 83) * this.shake * 0.5, this.look.z);
  }
}

/** Chỗ nên đứng để đón cầu, tính một lần cho mỗi đường bay. */
export function idealSpot(m, p) {
  const path = m.path(), end = path[path.length - 1];
  if (!end || end.z * p.side < 0) return null;
  let pt = null;
  for (const c of path) {
    if (c.z * p.side < 0.15) continue;
    if (c.vy < 0 && c.y < 2.4) { pt = c; break; }
  }
  pt = pt || end;
  const out = Math.abs(end.x) > COURT.halfW || Math.abs(end.z) > COURT.halfL;
  return { x: pt.x - 0.15 * p.side, z: Math.max(0.5, pt.z * p.side + 0.35) * p.side, out };
}
