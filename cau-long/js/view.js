import * as THREE from '../vendor/three.module.min.js';
import { COURT } from './sim.js';
import { buildArena } from './arena.js';
import { Body } from './body.js';
import { Gfx } from './gfx.js';
import { Effects } from './effects.js';
import { Flight } from './flight.js';
import { fuse } from './geo.js';
import { DEFAULT_CUSTOM, pickOpponentCustom } from './custom.js';

function buildShuttle() {
  const g = new THREE.Group();                       // mũi lông hướng +y, mũ bần ở gốc
  const cork = new THREE.Mesh(fuse([
    { g: new THREE.SphereGeometry(0.0135, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), c: 0xf3ead8 },
    { g: new THREE.CylinderGeometry(0.0136, 0.0135, 0.006, 20), c: 0xf3ead8, p: [0, 0.003, 0] },
    { g: new THREE.CylinderGeometry(0.0139, 0.0139, 0.004, 20), c: 0x2f6b4f, p: [0, 0.007, 0] },
  ]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }));
  g.add(cork);
  const shape = new THREE.Shape();                    // một chiếc lông: cuống mảnh, phiến xòe, đầu bo tròn
  shape.moveTo(-0.0007, 0); shape.lineTo(-0.0009, 0.026); shape.quadraticCurveTo(-0.0066, 0.034, -0.0066, 0.047);
  shape.quadraticCurveTo(-0.006, 0.063, -0.0005, 0.066); shape.quadraticCurveTo(0.0062, 0.063, 0.0064, 0.046);
  shape.quadraticCurveTo(0.006, 0.034, 0.0009, 0.026); shape.lineTo(0.0007, 0);
  const parts = [], blade = new THREE.ShapeGeometry(shape, 5), quill = new THREE.CylinderGeometry(0.0004, 0.0007, 0.06, 4);
  blade.rotateY(0.28); quill.translate(0, 0.03, 0.0004);
  for (const geo of [blade, quill]) { geo.rotateX(0.34); geo.translate(0, 0.008, 0.0105); }
  for (let i = 0; i < 16; i++) {
    const r = [0, i / 16 * Math.PI * 2, 0];
    parts.push({ g: blade, r, c: 0xf6f4ee }, { g: quill, r, c: 0xd9cfb4 });
  }
  for (const [y, r] of [[0.021, 0.0158], [0.029, 0.0187]]) parts.push({ g: new THREE.TorusGeometry(r, 0.0005, 4, 32), p: [0, y, 0], r: [Math.PI / 2, 0, 0], c: 0xe8e4d6 });
  g.add(new THREE.Mesh(fuse(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: 0.45 })));
  g.scale.setScalar(2.1);                            // to hơn thật để nhìn rõ từ cuối sân
  g.traverse((o) => { o.castShadow = o.isMesh; });
  return g;
}

export class View {
  constructor(canvas) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.r.toneMapping = THREE.ACESFilmicToneMapping;
    this.r.toneMappingExposure = 1.08;
    this.r.shadowMap.enabled = true;
    this.r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(40, 1, 0.1, 90);
    this.look = new THREE.Vector3(-0.6, 1.15, 2.25);
    this.cam.position.set(-0.6, 1.5, 5.8);
    this.gfx = new Gfx(this.r, this.scene);
    this.arena = buildArena(this.scene);
    this.bodies = [];
    this.fx = new Effects(this.scene);
    this.shuttle = buildShuttle(); this.scene.add(this.shuttle);
    this.up = new THREE.Vector3(0, 1, 0);
    this.excite = 0; this.shake = 0; this.camMode = 0; this.orbit = false; this.me = 0;

    // Nhân vật trưng bày ở sảnh chính và phòng tùy chỉnh
    this.stage = 'lobby'; // 'lobby' | 'play' | 'customize-outfit' | 'customize-racket' | 'match'
    this.showcase = new Body({ side: 1, name: 'Bạn', custom: DEFAULT_CUSTOM });
    this.scene.add(this.showcase.root);
    this.showcaseYaw = Math.PI + 0.28;
    this.showcaseTargetYaw = Math.PI + 0.28;
    this.showcaseSwing = 0;
    this.autoSpin = false;

    // Vòng ánh sáng nhẹ dưới chân nhân vật ở sảnh / phòng tùy chỉnh
    this.stageRing = new THREE.Group();
    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.64, 0.69, 64),
      new THREE.MeshBasicMaterial({ color: 0xefc64f, transparent: true, opacity: 0.7, depthWrite: false }),
    );
    outerRing.rotation.x = -Math.PI / 2;
    const innerDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.63, 48),
      new THREE.MeshBasicMaterial({ color: 0x0b1f1a, transparent: true, opacity: 0.34, depthWrite: false }),
    );
    innerDisc.rotation.x = -Math.PI / 2;
    this.stageRing.add(innerDisc, outerRing);
    this.stageRing.position.set(0, 0.02, 2.25);
    this.scene.add(this.stageRing);

    // Đèn chiếu nhẹ làm nổi nhân vật ở sảnh / tùy chỉnh
    this.showcaseLight = new THREE.PointLight(0xfff2d6, 2.2, 6.5, 1.5);
    this.showcaseLight.position.set(1.1, 2.5, 4.3);
    this.scene.add(this.showcaseLight);

    // Đường bay và vệt cầu: một dải duy nhất, luôn quay mặt về camera
    this.flight = new Flight(this.scene, this.shuttle);
    this.trail = this.flight.trail; this.drop = this.flight.drop;

    // Vòng gợi ý chỗ đứng và vòng canh nhịp cho từng người
    this.marks = [0xe0b84e, 0x7fb0d8].map((c) => {
      const mk = (a, b, o) => {
        const m = new THREE.Mesh(new THREE.RingGeometry(a, b, 48), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false }));
        m.rotation.x = -Math.PI / 2; m.position.y = 0.02; m.visible = false; this.scene.add(m); return m;
      };
      return { spot: mk(0.25, 0.3, 0.85), beat: mk(0.93, 1, 0.6) };
    });
    this.setQuality('cao');
    addEventListener('resize', () => this.resize());
  }

  isShowcaseStage() {
    return this.stage === 'lobby' || this.stage === 'customize-outfit' || this.stage === 'customize-racket';
  }

  setStage(stage) {
    const prev = this.stage;
    this.stage = stage;
    this.orbit = stage === 'play';
    if (stage === 'lobby' && prev !== 'lobby') {
      this.autoSpin = false;
      this.showcaseTargetYaw = Math.PI + 0.28;
    } else if (stage === 'customize-outfit' && prev !== 'customize-outfit') {
      this.autoSpin = false;
      if (prev === 'customize-racket') this.showcaseTargetYaw = Math.PI + 0.22;
    } else if (stage === 'customize-racket') {
      this.autoSpin = false;
      this.showcaseTargetYaw = Math.PI + 0.14;
    }
    const showHero = this.isShowcaseStage();
    this.showcase.root.visible = showHero;
    this.stageRing.visible = showHero;
    this.showcaseLight.visible = showHero;
    this.bodies.forEach((b) => { b.root.visible = !showHero; });
    this.shuttle.visible = !showHero;
    this.trail.visible = !showHero;
    if (showHero) {
      this.drop.visible = false;
      this.marks.forEach((k) => { k.spot.visible = false; k.beat.visible = false; });
    }
  }

  setShowcaseAppearance(name, custom) {
    this.showcase.setAppearance(name, custom);
  }

  setShowcaseOutfit(name, custom) {
    this.showcase.setOutfit(name, custom);
  }

  setShowcaseRacket(racket) {
    this.showcase.setRacket(racket);
  }

  setShowcaseYaw(angle, snap = false) {
    this.autoSpin = false;
    this.showcaseTargetYaw = angle;
    if (snap) this.showcaseYaw = angle;
  }

  spinShowcase(deltaRad) {
    this.autoSpin = false;
    this.showcaseTargetYaw += deltaRad;
  }

  triggerShowcaseSwing() {
    this.showcaseSwing = 1;
  }

  setQuality(q) {
    this.q = q;
    this.gfx.setQuality(q); this.arena.setQuality(q);
    this.r.shadowMap.enabled = q !== 'thap';
    this.arena.key.castShadow = q !== 'thap';
    this.arena.key.shadow.mapSize.setScalar(q === 'cao' ? 2048 : 1024);
    this.arena.key.shadow.map?.dispose(); this.arena.key.shadow.map = null;
    this.scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => { m.needsUpdate = true; }); });
    this.resize();
  }

  resize() {
    const w = innerWidth || 1280, h = innerHeight || 720;
    this.r.setPixelRatio(Math.min(devicePixelRatio, this.q === 'cao' ? 2 : this.q === 'vua' ? 1.25 : 0.85) * this.gfx.scale);
    this.r.setSize(w, h, false);
    this.gfx.free();
    this.cam.aspect = w / h;
    this.cam.fov = w / h < 1.15 ? 54 : 40;
    this.cam.updateProjectionMatrix();
  }

  setPlayers(names, looks = null) {
    this.bodies.forEach((b) => { this.scene.remove(b.root); b.dispose(); });
    const k0 = looks?.[0] || DEFAULT_CUSTOM;
    const k1 = looks?.[1] || pickOpponentCustom(k0, 0);
    this.bodies = [
      new Body({ side: 1, name: names[0], custom: k0 }),
      new Body({ side: -1, name: names[1], custom: k1 }),
    ];
    const showHero = this.isShowcaseStage();
    this.bodies.forEach((b) => { b.root.visible = !showHero; this.scene.add(b.root); });
  }

  onHit(e, remote = false) {
    if (!this.bodies[e.i]) return;
    this.bodies[e.i].hit(e);
    this.fx.hit(e);
    this.flight.hit(e);
    if (e.shot === 'smash') this.shake = e.jump ? 0.05 : 0.03;
  }

  render(dt, m, guides, t) {
    this.gfx.tune(() => this.resize());
    const showHero = this.isShowcaseStage();
    if (showHero) {
      this.fx.update(dt, null, 0, false);
      if (this.autoSpin) this.showcaseTargetYaw += dt * 0.65;
      this.showcaseYaw += (this.showcaseTargetYaw - this.showcaseYaw) * (1 - Math.exp(-Math.max(dt, 0.008) * 10));
      if (this.showcaseSwing > 0) this.showcaseSwing = Math.max(0, this.showcaseSwing - Math.max(dt, 0.008) * 1.45);
      this.showcase.updateShowcase(Math.max(dt, 0.008), {
        mode: this.stage === 'customize-racket' ? 'racket' : 'idle',
        t,
        yaw: this.showcaseYaw,
        swing: this.showcaseSwing,
      });
      this.stageRing.rotation.y = t * 0.18;
      this.arena.hall.rotation.y = 0;
      this.arena.updateCrowd(t, 0.06);
      this.arena.update(dt, t);
      this.cameraShowcase(Math.max(dt, 0.008), t);
      this.gfx.render(this.scene, this.cam);
      return;
    }

    const s = m.shuttle, lead = this.flight.begin(dt, m);
    const ended = m.state === 'point' || m.state === 'over';
    m.players.forEach((p, i) => {
      const b = this.bodies[i];
      if (!b) return;
      const est = p.swing ? m.estimate(p, 0.5, Math.max(0, 0.06 - p.swing.age)) : null;
      const incoming = m.state === 'rally' && m.lastHitter === 1 - i && s.y > 2.2 && Math.hypot(s.x - p.x, s.z - p.z) < 5.5 && s.vy < 4;
      b.look = Math.max(-0.2, Math.min(0.6, Math.atan2(s.y - 1.65, Math.hypot(s.x - p.x, s.z - p.z) + 0.3)));
      const mood = ended ? ((m.state === 'over' ? m.winner : m.lastWinner) === i ? 'win' : 'lose') : null;
      b.update(dt, p, est, incoming, mood);
      b.root.position.x += p.vx * lead; b.root.position.z += p.vz * lead;
    });

    this.flight.update(dt, m, this.cam);
    this.fx.update(dt, m, this.r.domElement.height);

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
    this.gfx.render(this.scene, this.cam);
  }

  cameraShowcase(dt, t) {
    const want = new THREE.Vector3(), look = new THREE.Vector3();
    const wide = this.cam.aspect >= 1.2;
    const xShift = wide ? -0.68 : 0;
    if (this.stage === 'lobby') {
      const drift = Math.sin(t * 0.35) * 0.14;
      want.set(xShift + drift, 1.48, 5.75);
      look.set(xShift * 0.95, 1.06, 2.25);
    } else if (this.stage === 'customize-outfit') {
      want.set(wide ? -0.68 : 0, 1.38, 5.75);
      look.set(wide ? -0.64 : 0, 0.96, 2.25);
    } else {
      // Cận cảnh cây vợt cầm gọn bên vai phải nhân vật, không che mặt
      want.set(wide ? -0.68 : -0.18, 1.56, 4.12);
      look.set(wide ? -0.62 : -0.16, 1.44, 2.55);
    }
    const k = 1 - Math.exp(-dt * 5.2);
    this.cam.position.lerp(want, k);
    this.look.lerp(look, k);
    this.cam.lookAt(this.look);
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
