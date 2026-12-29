import * as THREE from 'three';
import { gfx } from './graphics.js';

// Hiệu ứng chiêu của chế độ Trái Lạ. Server báo chiêu nào vừa ra và nổ ở đâu, file này chỉ vẽ.
// Tông tối, không chói: khối và khói vẽ đè bình thường, chỉ lõi mảnh mới cộng sáng, không dùng đèn thật.
// Mức Hiệu ứng Thấp: bớt hạt còn một phần ba và bỏ các lớp phụ, vùng trúng đòn vẫn hiện đủ.

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2, rnd = (a = 1, b = 0) => b + Math.random() * (a - b);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (v) => { const t = clamp01(v); return t * t * (3 - 2 * t); };
const inOut = (k, a = 0.12, b = 0.3) => Math.min(smooth(k / a), 1 - smooth((k - 1 + b) / b)); // hiện nhanh, tắt êm
const NOISE = `
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ return n2(p)*0.55+n2(p*2.1+3.7)*0.3+n2(p*4.3+9.1)*0.15; }`;

// Màu từng trái: [đậm, chính, sáng]
export const PAL = {
  gio: [0x2f5a55, 0x7db8ab, 0xd5ece5], lua: [0x5a1a0c, 0xc94f1c, 0xf0a04a], bang: [0x2b5674, 0x7fb4d6, 0xdcedf7],
  set: [0x4a4420, 0xbfa646, 0xf3e7a8], bongtoi: [0x120a1e, 0x4b2f73, 0x9b7ac8], chandong: [0x4b5560, 0xa9b6bf, 0xe8eef1],
};

// ---------------------------------------------------------------- hạt: một lượt vẽ cho tất cả
const SPR = { soft: 0, smoke: 1, spark: 2, shard: 3 };
function atlas() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  const rad = (x, y, r, stops) => { const q = g.createRadialGradient(x, y, 0, x, y, r); stops.forEach(([a, o]) => q.addColorStop(a, `rgba(255,255,255,${o})`)); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
  rad(64, 64, 60, [[0, 1], [0.35, 0.65], [1, 0]]);
  for (let i = 0; i < 26; i++) { const a = rnd(TAU), d = rnd(28); rad(192 + Math.cos(a) * d, 64 + Math.sin(a) * d, rnd(30, 16), [[0, 0.26], [1, 0]]); }
  g.save(); g.translate(64, 192); g.scale(1, 0.13); rad(0, 0, 60, [[0, 1], [0.4, 0.8], [1, 0]]); g.restore();
  g.fillStyle = '#fff'; g.beginPath(); [[192, 146], [214, 184], [204, 236], [180, 222], [172, 176]].forEach(([x, y]) => g.lineTo(x, y)); g.fill();
  const t = new THREE.CanvasTexture(c); t.flipY = false; return t;
}

class Particles {
  constructor(scene, cap) {
    this.cap = cap; this.live = []; this.pool = [];
    const g = this.geo = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    const at = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; };
    this.aPos = at('aPos'); this.aCol = at('aCol'); this.aEx = at('aEx');
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { map: { value: atlas() } }, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 aPos, aCol, aEx; varying vec2 vUv; varying vec4 vCol; varying float vAdd;
        void main(){ float s=sin(aEx.x), c=cos(aEx.x); vec2 q=vec2(position.x*c-position.y*s, position.x*s+position.y*c)*aPos.w;
          float k=aEx.z; vUv=(uv*0.94+0.03+vec2(mod(k,2.0), floor(k*0.5)))*0.5; vCol=aCol; vAdd=aEx.y;
          vec4 p=modelViewMatrix*vec4(aPos.xyz,1.0); p.xy+=q; gl_Position=projectionMatrix*p; }`,
      fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying vec4 vCol; varying float vAdd;
        void main(){ float a=texture2D(map,vUv).a*vCol.a; if(a<0.004) discard; gl_FragColor=vec4(vCol.rgb,1.0);\n#include <colorspace_fragment>\ngl_FragColor=vec4(gl_FragColor.rgb*a, a*(1.0-vAdd)); }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; scene.add(this.mesh);
    this.c = new THREE.Color();
  }

  /** o: x y z, vx vy vz, life, size, grow, color, a, add, drag, grav, spr, rot, spin */
  add(o) {
    if (this.live.length >= this.cap) return;
    const p = this.pool.pop() || {};
    this.c.set(o.color);
    p.x = o.x; p.y = o.y; p.z = o.z; p.vx = o.vx || 0; p.vy = o.vy || 0; p.vz = o.vz || 0;
    p.t = 0; p.life = o.life || 0.6; p.size = o.size || 0.3; p.grow = o.grow ?? 1; p.r = this.c.r; p.g = this.c.g; p.b = this.c.b;
    p.a = o.a ?? 0.8; p.plus = o.add || 0; p.drag = o.drag || 0; p.grav = o.grav || 0; p.spr = SPR[o.spr || 'soft']; p.rot = o.rot ?? rnd(TAU); p.spin = o.spin || 0;
    p.home = o.home || null;
    this.live.push(p);
  }

  update(dt) {
    let n = 0;
    for (let i = 0; i < this.live.length; i++) {
      const p = this.live[i]; p.t += dt;
      if (p.t >= p.life) { this.pool.push(p); continue; }
      const k = p.t / p.life, d = Math.max(0, 1 - p.drag * dt);
      p.vx *= d; p.vy = p.vy * d - p.grav * dt; p.vz *= d;
      if (p.home) { // bị hút xoáy vào tâm
        const [hx, hy, hz, pull] = p.home, dx = hx - p.x, dz = hz - p.z; p.vx += (dx * pull - dz * pull * 0.6) * dt; p.vz += (dz * pull + dx * pull * 0.6) * dt; p.vy += (hy - p.y) * pull * dt;
      }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0.03 && p.grav) { p.y = 0.03; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; } p.rot += p.spin * dt;
      this.live[n] = p;
      this.aPos.setXYZW(n, p.x, p.y, p.z, p.size * (1 + (p.grow - 1) * k));
      this.aCol.setXYZW(n, p.r, p.g, p.b, p.a * Math.min(1, k * 8) * (1 - k * k));
      this.aEx.setXYZW(n, p.rot, p.plus, p.spr, 0); n++;
    }
    this.live.length = n; this.geo.instanceCount = n; this.mesh.visible = n > 0;
    if (n) this.aPos.needsUpdate = this.aCol.needsUpdate = this.aEx.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- vật liệu năng lượng: vân khói cuộn, mép mờ
const GEO = {};
const geo = (k, make) => (GEO[k] ||= make());
const G = {
  tube: () => geo('tube', () => new THREE.CylinderGeometry(1, 1, 1, 28, 1, true).translate(0, 0.5, 0)),
  funnel: () => geo('funnel', () => new THREE.CylinderGeometry(1, 0.28, 1, 28, 6, true).translate(0, 0.5, 0)),
  ball: () => geo('ball', () => new THREE.SphereGeometry(1, 22, 14)),
  dome: () => geo('dome', () => new THREE.SphereGeometry(1, 28, 12, 0, TAU, 0, Math.PI / 2)),
  disc: () => geo('disc', () => new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)),
  spike: () => geo('spike', () => new THREE.ConeGeometry(0.5, 1, 5, 1).translate(0, 0.5, 0)),
  rock: () => geo('rock', () => new THREE.IcosahedronGeometry(1, 0)),
  blade: () => geo('blade', () => { // lưỡi trăng khuyết nằm ngang, mũi hướng -z
    const N = 22, pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++) { const t = i / N, a = (t - 0.5) * 2.3, w = Math.sin(t * Math.PI) * 0.42; for (const [r, v] of [[1, 1], [1 - w, 0]]) { pos.push(Math.sin(a) * r, 0, 0.55 - Math.cos(a) * r); uv.push(t, v); } if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }),
};

// mode: 0 thành ống (mờ hai đầu), 1 cầu (viền sáng), 2 đĩa đất (vòng), 3 lưỡi gió, 4 vết nứt, 5 đĩa đặc
const FRAG = `uniform vec3 cA, cB, cC; uniform float uT, uA, uMode, uK, uSeed, uAdd; varying vec2 vUv; varying vec3 vN, vP; ${NOISE}
void main(){ vec3 c; float a;
  if(uMode<0.5){ float n=fbm(vec2(vUv.x*7.0+uSeed+vUv.y*2.0, vUv.y*2.6-uT*1.9)); float e=smoothstep(0.0,0.10,vUv.y)*(1.0-smoothstep(0.45,1.0,vUv.y)); a=smoothstep(0.30,0.72,n)*e; c=mix(cA,cB,smoothstep(0.38,0.62,n)); c=mix(c,cC,smoothstep(0.66,0.82,n)); }
  else if(uMode<1.5){ vec3 v=normalize(-vP); float f=1.0-abs(dot(normalize(vN),v)); float n=fbm(vUv*vec2(9.0,5.0)+vec2(uSeed,-uT*1.4)); c=mix(cA,cB,smoothstep(0.35,0.65,n)); c=mix(c,cC,smoothstep(0.62,0.80,n)*0.8+pow(f,3.0)*0.45); a=mix(0.94,0.55,f*f); a=mix(a, smoothstep(0.35,0.7,n)*0.35+pow(f,2.0)*0.75, uK); }
  else if(uMode<2.5){ vec2 p=vUv*2.0-1.0; float r=length(p); if(r>1.0) discard; float n=fbm(p*4.0+uSeed+uT*0.4); float rim=smoothstep(0.90,0.965,r)*(1.0-smoothstep(0.985,1.0,r)); float fill=step(r,uK)*(0.13+0.10*n)+smoothstep(uK-0.05,uK,r)*step(r,uK)*0.35; a=rim*0.85+fill; c=mix(cB,cC,rim*0.4); }
  else if(uMode<3.5){ float n=fbm(vec2(vUv.x*8.0-uT*3.0,vUv.y*2.0+uSeed)); a=pow(vUv.y,1.6)*sin(vUv.x*3.14159)*(0.55+0.6*n); c=mix(cB,cC,pow(vUv.y,3.0)); }
  else if(uMode<4.5){ vec2 p=vUv*2.0-1.0; float r=length(p); float an=atan(p.y,p.x)*1.75; float w=fbm(p*5.0+uSeed)*1.5; float l=abs(fract(an+w+uSeed)-0.5); float th=0.075*(1.0-r)+0.004; float cr=1.0-smoothstep(th,th+0.045,l); a=cr*(1.0-smoothstep(uK-0.12,uK,r))*0.9+(1.0-smoothstep(0.0,uK*0.8+0.01,r))*0.35*n2(p*7.0+uSeed); c=mix(cA*0.35,cB,smoothstep(0.02,0.0,l)*0.6); }
  else { vec2 p=vUv*2.0-1.0; float r=length(p); float an=atan(p.y,p.x); float sw=fbm(vec2(an*1.6+r*5.0+uT*2.2, r*4.0-uT*0.6)+uSeed); a=(1.0-smoothstep(0.72,1.0,r))*mix(0.55+0.5*sw,1.0,uK*step(r,0.5)); c=mix(cA,cB,smoothstep(0.42,0.75,sw)); c=mix(c,cC,smoothstep(0.70,0.88,sw)*0.6); c=mix(c,cA*0.15,(1.0-smoothstep(0.20,0.52,r))*uK); }
  if(uMode<1.5) a*=smoothstep(1.2,7.0,length(vP))*(gl_FrontFacing?1.0:0.6); // sát mặt hoặc đứng trong lòng chiêu thì mờ đi, không che màn hình
  a=clamp(a*uA,0.0,1.0); if(a<0.004) discard; gl_FragColor=vec4(c,1.0);\n#include <colorspace_fragment>\ngl_FragColor=vec4(gl_FragColor.rgb*a, a*(1.0-uAdd)); }`;
const VERT = 'varying vec2 vUv; varying vec3 vN, vP; void main(){ vUv=uv; vN=normalMatrix*normal; vec4 p=modelViewMatrix*vec4(position,1.0); vP=p.xyz; gl_Position=projectionMatrix*p; }';
const MODE = { tube: 0, ball: 1, ring: 2, blade: 3, crack: 4, pool: 5 };
const MATS = [];
function energy(mode, pal, { k = 0, add = 0, ground = false } = {}) {
  const m = MATS.pop() || new THREE.ShaderMaterial({
    uniforms: { cA: { value: new THREE.Color() }, cB: { value: new THREE.Color() }, cC: { value: new THREE.Color() }, uT: { value: 0 }, uA: { value: 1 }, uMode: { value: 0 }, uK: { value: 0 }, uSeed: { value: 0 }, uAdd: { value: 0 } },
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const u = m.uniforms; u.cA.value.setHex(pal[0]); u.cB.value.setHex(pal[1]); u.cC.value.setHex(pal[2]);
  u.uMode.value = MODE[mode]; u.uK.value = k; u.uAdd.value = add; u.uSeed.value = rnd(50); u.uA.value = 1;
  m.polygonOffset = ground; m.polygonOffsetFactor = -4; m.polygonOffsetUnits = -8;
  return m;
}
const RED = [0x4a0d0d, 0xb3261e, 0xf08a6a];
const DUST = [0x4a453d, 0x8d8576, 0xc9c1b0];

// ---------------------------------------------------------------- bộ hiệu ứng
export class FruitFx {
  constructor(scene, cfg, floor) {
    this.scene = scene; this.cfg = cfg; this.floor = floor;
    this.root = new THREE.Group(); scene.add(this.root);
    this.list = []; this.shots = new Map(); this.time = 0; this.shake = 0; this.later = [];
    this.parts = new Particles(scene, [420, 1100, 2200][gfx.fx]);
    this.lit = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  }

  get rich() { return gfx.fx > 0; }
  n(count) { return Math.max(1, Math.round(count * [0.34, 0.7, 1][gfx.fx])); }

  // Thêm một vật sống trong dur giây; fn(k 0..1, dt, vật)
  show(mesh, dur, fn) { mesh.renderOrder ||= 3; this.root.add(mesh); const e = { mesh, dur, t: 0, fn }; this.list.push(e); fn?.(0, 0, mesh); return e; }
  mesh(g, mat, x, y, z, sx = 1, sy = sx, sz = sx) { const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); return m; }
  after(sec, fn) { this.later.push({ at: this.time + sec, fn }); }
  // rung màn hình theo khoảng cách tới mình
  bump(x, z, power) { if (this.eye) this.shake = Math.min(1, this.shake + power * clamp01(1 - Math.hypot(x - this.eye.x, z - this.eye.z) / 26)); }

  update(dt, eye) {
    this.time += dt; this.eye = eye; this.shake = Math.max(0, this.shake - dt * 2.4);
    if (this.later.length) { const due = this.later.filter((q) => q.at <= this.time); if (due.length) { this.later = this.later.filter((q) => q.at > this.time); due.forEach((q) => q.fn()); } }
    let n = 0;
    for (const e of this.list) {
      e.t += dt;
      const done = e.t >= e.dur;
      if (!done) { e.fn?.(e.t / e.dur, dt, e.mesh); e.mesh.traverse((o) => { if (o.material?.uniforms?.uT) o.material.uniforms.uT.value = this.time; }); this.list[n++] = e; } else this._free(e.mesh);
    }
    this.list.length = n;
    for (const s of this.shots.values()) this._fly(s, dt);
    this.parts.update(dt);
  }

  _free(mesh) {
    this.root.remove(mesh);
    mesh.traverse((o) => { if (o.material?.uniforms?.uMode && MATS.length < 60) MATS.push(o.material); else if (o.material && o.material !== this.lit) o.material.dispose(); if (o.userData.own) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
  }

  // ------------------------------------------------------------ mẫu dùng lại
  /** Vòng báo vùng trúng trên mặt đất: ruột đầy dần tới lúc nổ. */
  warn(x, y, z, r, sec, pal = RED) {
    const m = this.mesh(G.disc(), energy('ring', pal, { ground: true }), x, y + 0.05, z, r);
    this.show(m, sec + 0.12, (k, _, o) => { o.material.uniforms.uK.value = Math.min(1, k * (sec + 0.12) / sec); o.material.uniforms.uA.value = Math.min(1, k * 8) * (1 - smooth((k - 0.9) / 0.1)) * 0.9; });
  }
  shock(x, y, z, r, sec, pal, a = 0.8) {
    const m = this.mesh(G.disc(), energy('ring', pal, { ground: true }), x, y + 0.07, z, 0.1);
    this.show(m, sec, (k, _, o) => { const e = 1 - (1 - k) ** 3; o.scale.setScalar(Math.max(0.05, r * e)); o.material.uniforms.uK.value = 0; o.material.uniforms.uA.value = a * (1 - k); });
  }
  crack(x, y, z, r, sec, pal, a = 0.9) {
    const m = this.mesh(G.disc(), energy('crack', pal, { ground: true }), x, y + 0.04, z, r); m.renderOrder = 2;
    this.show(m, sec, (k, _, o) => { o.material.uniforms.uK.value = Math.min(1, k * sec / 0.16); o.material.uniforms.uA.value = a * (1 - smooth((k - 0.6) / 0.4)); });
  }
  column(x, y, z, r, h, sec, pal, { a = 0.85, add = 0, spin = 1.5, wide = 1 } = {}) {
    const m = this.mesh(G.tube(), energy('tube', pal, { add }), x, y, z);
    this.show(m, sec, (k, dt, o) => { const g = 1 - (1 - clamp01(k * 4)) ** 2; o.scale.set(r * (0.75 + 0.25 * g) * (1 + k * (wide - 1)), h * g, r * (0.75 + 0.25 * g) * (1 + k * (wide - 1))); o.rotation.y += dt * spin; o.material.uniforms.uA.value = a * inOut(k, 0.08, 0.5); });
  }
  puff(x, y, z, count, o = {}) {
    const { r = 0.4, speed = 2, up = 1, color = DUST, spr = 'smoke', size = 0.8, life = 0.8, a = 0.5, add = 0, grav = 0, drag = 2.2, grow = 2, spin = 1.5 } = o;
    for (let i = this.n(count); i--;) {
      const q = rnd(TAU), d = Math.sqrt(Math.random()) * r, v = rnd(speed, speed * 0.35);
      this.parts.add({ x: x + Math.cos(q) * d, y: y + rnd(0.3), z: z + Math.sin(q) * d, vx: Math.cos(q) * v, vy: rnd(up, up * 0.2), vz: Math.sin(q) * v, life: rnd(life * 1.2, life * 0.6), size: rnd(size * 1.25, size * 0.6), grow, color: color[Math.floor(Math.random() * color.length)], a, add, grav, drag, spr, spin: rnd(spin, -spin) });
    }
  }
  debris(x, y, z, count, color, { r = 0.5, speed = 4, up = 6, size = 0.16, life = 0.9 } = {}) {
    const n = this.n(count), m = new THREE.InstancedMesh(G.rock(), this.lit, n), c = new THREE.Color(), d = [], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
    for (let i = 0; i < n; i++) { const a = rnd(TAU), q = rnd(r); d.push({ p: V(x + Math.cos(a) * q, y + 0.1, z + Math.sin(a) * q), v: V(Math.cos(a) * rnd(speed, 1), rnd(up, up * 0.4), Math.sin(a) * rnd(speed, 1)), s: rnd(size * 1.4, size * 0.5), w: rnd(9, -9) }); m.setColorAt(i, c.set(color).multiplyScalar(rnd(1.15, 0.7))); }
    m.frustumCulled = false;
    this.show(m, life, (k, dt) => { d.forEach((o, i) => { o.v.y -= 17 * dt; o.p.addScaledVector(o.v, dt); if (o.p.y < y + 0.05) { o.p.y = y + 0.05; o.v.multiplyScalar(0.4); o.v.y *= -0.6; } const s = o.s * (1 - smooth((k - 0.7) / 0.3)); m.setMatrixAt(i, M.compose(o.p, Q.setFromEuler(E.set(o.w * k * life, o.w * k, 0)), TMP.setScalar(Math.max(0.001, s)))); }); m.instanceMatrix.needsUpdate = true; });
  }
  /** Gai (băng) mọc lên tại các điểm [x, y, z, cao, trễ]. */
  spikes(pts, pal, hold = 0.9, width = 0.34) {
    const m = new THREE.InstancedMesh(G.spike(), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true, transparent: true, opacity: 0.88, emissive: pal[0], emissiveIntensity: 0.35 }), pts.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), c = new THREE.Color(), last = Math.max(...pts.map((p) => p[4])), dur = last + hold + 0.35;
    const tilt = pts.map(() => [rnd(0.28, -0.28), rnd(TAU), rnd(0.28, -0.28), rnd(1.3, 0.7)]);
    pts.forEach((_, i) => m.setColorAt(i, c.set(pal[Math.random() < 0.6 ? 1 : 2]).multiplyScalar(rnd(1, 0.8)))); m.frustumCulled = false;
    this.show(m, dur, (k) => { const t = k * dur; pts.forEach(([x, y, z, h, d], i) => { const g = clamp01((t - d) / 0.11), out = smooth((t - last - hold) / 0.35), q = tilt[i], s = h * (g < 1 ? g * (2 - g) : 1) * (1 - out); m.setMatrixAt(i, M.compose(TMP.set(x, y - 0.1, z), Q.setFromEuler(E.set(q[0], q[1], q[2])), TM2.set(h * width * q[3] + 0.001, Math.max(0.001, s), h * width * q[3] + 0.001))); }); m.instanceMatrix.needsUpdate = true; m.material.opacity = 0.88 * (1 - smooth((k - 0.75) / 0.25)); });
  }
  /** Tia sét gấp khúc từ a tới b, có nhánh; nháy đổi hình vài lần. */
  bolt(a, b, pal, { w = 0.07, sec = 0.26, jag = 0.09, forks = 2 } = {}) {
    const g = new THREE.BufferGeometry(), mat = new THREE.MeshBasicMaterial({ color: pal[1], transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexColors: true }), m = new THREE.Mesh(g, mat); m.userData.own = true; m.frustumCulled = false;
    const len = a.distanceTo(b), dir = V().subVectors(b, a).normalize(), side = V().crossVectors(dir, Math.abs(dir.y) > 0.8 ? V(1, 0, 0) : V(0, 1, 0)).normalize(), up = V().crossVectors(side, dir);
    const cm = new THREE.Color(pal[1]), cl = new THREE.Color(pal[2]);
    const build = () => {
      const pos = [], col = [], line = (p, q, wd, n, core) => {
        let prev = p.clone(); const L = p.distanceTo(q);
        for (let i = 1; i <= n; i++) {
          const t = i / n, c = V().lerpVectors(p, q, t); if (i < n) c.addScaledVector(side, rnd(jag, -jag) * L * 0.6).addScaledVector(up, rnd(jag, -jag) * L * 0.6);
          for (const ax of [side, up]) { // hai dải vuông góc để nhìn từ đâu cũng thấy
            const o = ax.clone().multiplyScalar(wd * (1 - t * 0.35)), v = [prev.clone().add(o), prev.clone().sub(o), c.clone().add(o), c.clone().sub(o)];
            for (const j of [0, 1, 2, 1, 3, 2]) { pos.push(v[j].x, v[j].y, v[j].z); const cc = core ? cl : cm; col.push(cc.r, cc.g, cc.b); }
          }
          prev = c; if (!core && forks && i > 1 && i < n - 1 && Math.random() < forks / n) line(c, c.clone().addScaledVector(dir, len * rnd(0.22, 0.1)).addScaledVector(side, rnd(1, -1) * len * 0.13).addScaledVector(up, rnd(1, -1) * len * 0.13), wd * 0.45, 3, true);
        }
      };
      line(a, b, w, Math.max(5, Math.min(14, Math.round(len / 1.4))), false); line(a, b, w * 0.4, Math.max(5, Math.min(14, Math.round(len / 1.4))), true);
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    };
    build(); let next = 0.07; mat.color.set(0xffffff);
    this.show(m, sec, (k) => { if (k * sec > next && this.rich) { next += 0.07; build(); } mat.opacity = 0.9 * (1 - k * k); });
  }

  // ------------------------------------------------------------ đạn
  shot(id, kind, o, v, r, pal) {
    const g = new THREE.Group(); g.position.set(...o);
    const dir = V(...v).normalize(); g.lookAt(g.position.clone().sub(dir)); // -z của nhóm là hướng bay
    const s = { id, kind, g, v: V(...v), r, pal, t: 0, acc: 0 };
    if (kind === 'gio') { const b = this.mesh(G.blade(), energy('blade', pal), 0, 0, 0, r * 1.7); b.rotation.z = 0.35; const c = this.mesh(G.blade(), energy('blade', pal), 0, 0.05, 0.35, r * 1.35); c.rotation.z = 0.35; g.add(b, c); }
    else if (kind === 'bang') { const m = new THREE.Mesh(G.spike(), new THREE.MeshLambertMaterial({ color: pal[1], emissive: pal[0], emissiveIntensity: 0.5, flatShading: true })); m.rotation.x = -Math.PI / 2; m.scale.set(0.34, 1.15, 0.34); m.position.z = 0.4; g.add(m); }
    else if (kind === 'coal') { const m = new THREE.Mesh(G.rock(), new THREE.MeshLambertMaterial({ color: 0x24252b, emissive: 0x7a2c08, emissiveIntensity: 0.45, flatShading: true })); m.scale.setScalar(0.3); g.add(m); }
    else { g.add(this.mesh(G.ball(), energy('ball', pal, { k: 0 }), 0, 0, 0, r * 0.95)); if (this.rich) g.add(this.mesh(G.ball(), energy('ball', pal, { k: 1 }), 0, 0, 0, r * 1.35)); }
    g.traverse((q) => { q.renderOrder = 3; });
    this.root.add(g); this.shots.set(id, s);
  }

  _fly(s, dt) {
    s.t += dt; s.g.position.addScaledVector(s.v, dt); const p = s.g.position;
    s.g.traverse((o) => { if (o.material?.uniforms?.uT) o.material.uniforms.uT.value = this.time * 1.6; });
    if (s.kind === 'coal') s.g.children[0].rotation.x += dt * 9;
    if (s.t > 4) return this._endShot(s);
    s.acc += dt * [14, 32, 55][gfx.fx];
    while (s.acc > 1) {
      s.acc -= 1; const j = s.r * 0.6, at = { x: p.x + rnd(j, -j), y: p.y + rnd(j, -j), z: p.z + rnd(j, -j) };
      if (s.kind === 'lua' || s.kind === 'coal') { this.parts.add({ ...at, vy: rnd(1), life: rnd(0.55, 0.25), size: s.r * rnd(1.7, 0.8), grow: 0.4, color: Math.random() < 0.5 ? s.pal[1] : s.pal[2], a: 0.6, add: 0.55 }); if (Math.random() < 0.5) this.parts.add({ ...at, vy: 0.7, life: 0.9, size: s.r * 1.7, grow: 2, color: 0x241c1a, a: 0.4, spr: 'smoke' }); }
      else if (s.kind === 'bongtoi') this.parts.add({ ...at, life: 0.6, size: s.r * 1.9, grow: 0.3, color: Math.random() < 0.6 ? s.pal[0] : s.pal[1], a: 0.65, spr: 'smoke', spin: 3 });
      else if (s.kind === 'bang') this.parts.add({ ...at, life: 0.5, size: 0.3, grow: 1.8, color: s.pal[1], a: 0.35, spr: 'smoke' });
      else this.parts.add({ ...at, x: at.x + rnd(1, -1), z: at.z + rnd(1, -1), life: 0.35, size: 0.4, grow: 1.6, color: s.pal[1], a: 0.3, spr: 'smoke' });
    }
  }
  _endShot(s) { this.shots.delete(s.id); this._free(s.g); }

  boom(id, x, y, z) {
    const s = this.shots.get(id); if (!s) return;
    this._endShot(s); const [A, B, D] = s.pal;
    if (s.kind === 'lua') this.fireBoom(x, y, z, s.boom || 2.2);
    else if (s.kind === 'coal') { this.puff(x, y, z, 8, { color: [0x2a2622, 0x4a3a30], size: 0.7 }); this.debris(x, Math.max(0, y - 0.5), z, 6, 0x2a2b31, { size: 0.12, up: 4 }); }
    else if (s.kind === 'bang') { this.puff(x, y, z, 8, { color: [B, D], size: 0.6, a: 0.45 }); this.puff(x, y, z, 7, { spr: 'shard', color: [B, D], size: 0.16, grow: 0.6, speed: 5, up: 3, grav: 12, drag: 0.5, a: 0.9 }); }
    else if (s.kind === 'bongtoi') this.darkBoom(x, y, z, s.boom || 2.6);
    else this.puff(x, y, z, 8, { color: [A, B, D], size: 0.7, a: 0.35, speed: 3 });
  }
  fireBoom(x, y, z, r) {
    const p = PAL.lua, big = r > 4, fl = this.floor(x, y, z);
    const m = this.mesh(G.ball(), energy('ball', p, { k: 0 }), x, y, z, 0.1);
    this.show(m, big ? 0.55 : 0.34, (k, _, o) => { o.scale.setScalar(r * (0.25 + 0.6 * (1 - (1 - k) ** 3))); o.material.uniforms.uK.value = smooth(k * 1.4); o.material.uniforms.uA.value = 1 - k * k; });
    this.puff(x, y, z, big ? 38 : 13, { r: r * 0.45, speed: r * 2.1, up: r * 1.1, color: [p[1], p[2], p[1]], size: r * 0.45, a: 0.65, add: 0.45, life: 0.5, grow: 0.7, drag: 4 });
    this.puff(x, y, z, big ? 26 : 8, { r: r * 0.5, speed: r * 1.2, up: r * 0.8, color: [0x1d1715, 0x2e2520], size: r * 0.55, a: 0.55, life: 1.2, grow: 1.9 });
    this.puff(x, y, z, big ? 18 : 6, { spr: 'spark', speed: r * 3, up: 5, color: [p[2]], size: 0.35, a: 0.9, add: 0.8, life: 0.55, grow: 0.2, grav: 9, drag: 0.6 });
    if (y - fl < r) this.crack(x, fl, z, r * 0.9, big ? 3.2 : 1.6, [0x0c0605, 0x7a2a0c, 0xd0641f], 0.8);
    if (big) { this.shock(x, fl, z, r * 1.15, 0.5, p); this.debris(x, fl, z, 14, 0x4a3b33, { r: 2, speed: 7, up: 9 }); }
    this.bump(x, z, big ? 0.8 : 0.22);
  }
  darkBoom(x, y, z, r) {
    const p = PAL.bongtoi, m = this.mesh(G.ball(), energy('ball', p, { k: 0.15 }), x, y, z, 0.1);
    this.show(m, 0.45, (k, _, o) => { const e = k < 0.45 ? smooth(k / 0.45) : 1 - smooth((k - 0.45) / 0.55); o.scale.setScalar(Math.max(0.02, r * 0.75 * e)); });
    this.inward(x, y, z, r, 16, 0.5);
    this.bump(x, z, 0.2);
  }
  // hạt bị hút xoáy vào giữa
  inward(x, y, z, r, count, life = 0.8, color = PAL.bongtoi) {
    for (let i = this.n(count); i--;) { const a = rnd(TAU), d = r * rnd(1.05, 0.7); this.parts.add({ x: x + Math.cos(a) * d, y: y + rnd(1.2, 0), z: z + Math.sin(a) * d, life: rnd(life * 1.2, life * 0.7), size: rnd(0.7, 0.3), grow: 0.3, color: color[Math.floor(Math.random() * 2)], a: 0.7, spr: 'smoke', home: [x, y + 0.5, z, 9], drag: 1.2 }); }
  }

  // ------------------------------------------------------------ chiêu
  skill(ev, owner) {
    const sk = this.cfg.fruits[ev.f].skills[ev.k], pal = PAL[ev.f], [A, B, D] = pal;
    if (ev.shots) {
      const fx = -Math.sin(ev.yaw), fz = -Math.cos(ev.yaw), o = [ev.x + fx * 0.5, ev.y + 1.25, ev.z + fz * 0.5];
      for (const [id, ...v] of ev.shots) { this.shot(id, ev.f, o, v, sk.r, pal); this.shots.get(id).boom = sk.boom; }
      this.puff(...o, 6, { r: 0.2, speed: 1.5, color: [B, D], size: 0.5, a: 0.4, life: 0.4 });
      return;
    }
    (this[`_${ev.f}${ev.k}`] || (() => {})).call(this, ev, sk, pal, owner);
  }
  // Vệt dọc đường lướt: gọi khi người đang trượt từ (x, z) tới (tx, tz)
  along(ev, sec, step, fn) { const n = Math.max(2, Math.round(Math.hypot(ev.tx - ev.x, ev.tz - ev.z) / step)); for (let i = 0; i <= n; i++) { const t = i / n; this.after(sec * t, () => fn(ev.x + (ev.tx - ev.x) * t, ev.ty, ev.z + (ev.tz - ev.z) * t, t)); } }
  // Lặp theo nhịp sát thương của chiêu nhiều đợt
  beats(sk, fn) { const n = sk.ticks || 1; for (let i = 0; i < n; i++) this.after(sk.delay + i * (sk.every || 0), () => fn(i)); }

  _gioX(ev, sk, pal) { this.tornado(ev, sk, pal, 6, 1); }
  _gioV(ev, sk, pal) { this.tornado(ev, sk, pal, 9, 0.8); this.shock(ev.tx, ev.ty, ev.tz, sk.r, 0.6, pal, 0.6); this.bump(ev.tx, ev.tz, 0.4); }
  tornado(ev, sk, pal, h, a) {
    const { tx: x, ty: y, tz: z } = ev, dur = sk.delay + sk.ticks * sk.every + 0.25, g = new THREE.Group(), layers = this.rich ? [[1, 1, 7], [0.68, 0.92, -9], [0.4, 0.8, 13]] : [[1, 1, 7], [0.5, 0.85, 11]];
    g.position.set(x, y, z);
    for (const [r, hh] of layers) g.add(this.mesh(G.funnel(), energy('tube', pal), 0, 0, 0, sk.r * r, h * hh, sk.r * r));
    let acc = 0;
    this.show(g, dur, (k, dt) => {
      const e = inOut(k, 0.15, 0.25); g.scale.set(0.4 + 0.6 * e, e || 0.01, 0.4 + 0.6 * e);
      g.children.forEach((c, i) => { c.rotation.y += layers[i][2] * dt; c.position.x = Math.sin(this.time * 3 + i) * 0.25; c.material.uniforms.uA.value = a * e; });
      acc += dt * this.n(46);
      while (acc > 1) { acc -= 1; const q = rnd(TAU), d = sk.r * rnd(1, 0.4), leaf = Math.random() < 0.35; this.parts.add({ x: x + Math.cos(q) * d, y: y + rnd(h * 0.4), z: z + Math.sin(q) * d, vx: -Math.sin(q) * 7, vy: rnd(5, 1), vz: Math.cos(q) * 7, life: 0.8, size: leaf ? 0.15 : rnd(0.9, 0.4), color: leaf ? 0x5d7a35 : Math.random() < 0.5 ? 0x9a917f : pal[1], a: leaf ? 0.95 : 0.32, spr: leaf ? 'shard' : 'smoke', spin: 8, home: [x, y + h * 0.5, z, 6] }); }
    });
  }
  _gioC(ev, sk, pal) { this.along(ev, sk.dur, 1.3, (x, y, z) => { this.puff(x, y + 0.9, z, 3, { r: 0.6, speed: 1.2, color: [pal[1], pal[2]], size: 0.9, a: 0.35, life: 0.5 }); }); this.streak(ev, pal, 3); this.shock(ev.x, ev.ty, ev.z, 2, 0.35, pal, 0.6); }
  // dải mảnh kéo theo người khi lướt
  streak(ev, pal, count, w = 0.05) {
    const dx = ev.tx - ev.x, dz = ev.tz - ev.z, len = Math.hypot(dx, dz) || 0.1;
    for (let i = 0; i < count; i++) { const m = this.mesh(geo('plane', () => new THREE.PlaneGeometry(1, 1)), new THREE.MeshBasicMaterial({ color: pal[2], transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }), (ev.x + ev.tx) / 2, ev.ty + 0.5 + i * 0.45, (ev.z + ev.tz) / 2, len, w, 1); m.rotation.y = -Math.atan2(dz, dx); this.show(m, 0.32 + i * 0.04, (k, _, o) => { o.material.opacity = 0.45 * (1 - k); o.scale.y = w * (1 - k); }); }
  }

  _luaX(ev, sk, pal) {
    const { tx: x, ty: y, tz: z } = ev; this.warn(x, y, z, sk.r, sk.delay, pal);
    this.after(sk.delay, () => { this.column(x, y, z, sk.r * 0.8, 7, 0.8, pal, { add: 0.2 }); if (this.rich) this.column(x, y, z, sk.r * 0.45, 8, 0.7, [pal[1], pal[2], pal[2]], { add: 0.3, spin: -3 }); this.puff(x, y, z, 26, { r: sk.r * 0.7, speed: 1.4, up: 9, color: [pal[1], pal[2]], size: 1.1, a: 0.6, add: 0.5, life: 0.75, grow: 0.4, drag: 0.8 }); this.puff(x, y, z, 12, { r: sk.r * 0.8, speed: 2, up: 4, color: [0x1d1715, 0x32271f], size: 1.4, a: 0.5, life: 1.3 }); this.crack(x, y, z, sk.r, 2.4, [0x0c0605, 0x7a2a0c, 0xd0641f]); this.bump(x, z, 0.35); });
  }
  _luaC(ev, sk, pal) { this.along(ev, sk.dur, 0.9, (x, y, z, t) => { this.puff(x, y + 0.2, z, 5, { r: 0.55, speed: 0.8, up: 3.2, color: [pal[1], pal[2]], size: 0.85, a: 0.6, add: 0.5, life: 0.6, grow: 0.4 }); this.puff(x, y + 0.4, z, 2, { r: 0.4, speed: 0.6, up: 1.5, color: [0x241b18], size: 0.9, a: 0.45, life: 1 }); if (Math.round(t * 20) % 4 === 0) this.crack(x, y, z, 1.1, 1.8, [0x0c0605, 0x7a2a0c, 0xd0641f], 0.7); }); }

  _bangX(ev, sk, pal) {
    const fx = -Math.sin(ev.yaw), fz = -Math.cos(ev.yaw), pts = [], n = Math.round(ev.len / 0.55) * (this.rich ? 2 : 1);
    for (let i = 0; i < n; i++) { const d = 1 + (i / n) * (ev.len - 1), s = rnd(1, -1) * sk.w * 0.36, x = ev.x + fx * d - fz * s, z = ev.z + fz * d + fx * s; pts.push([x, this.floor(x, ev.y + 0.6, z), z, rnd(1.9, 0.9) * (1 - Math.abs(s) * 0.3), sk.delay * (0.25 + 0.75 * d / ev.len)]); }
    if (pts.length) this.spikes(pts, pal, 0.8);
    for (let d = 1; d < ev.len; d += 2) this.after(sk.delay * d / ev.len, () => this.puff(ev.x + fx * d, ev.y, ev.z + fz * d, 4, { r: 0.8, speed: 1, up: 1.4, color: [pal[1], pal[2]], size: 1, a: 0.32 }));
    this.after(sk.delay, () => this.bump(ev.x + fx * 5, ev.z + fz * 5, 0.25));
  }
  _bangC(ev, sk, pal) { this.along(ev, sk.dur, 1, (x, y, z) => { const m = this.mesh(G.disc(), energy('pool', [pal[1], pal[1], pal[2]], { ground: true }), x, y + 0.045, z, 1.2); m.renderOrder = 2; this.show(m, 1.9, (k, _, o) => { o.material.uniforms.uA.value = 0.5 * inOut(k, 0.06, 0.6); }); this.puff(x, y + 0.2, z, 3, { r: 0.6, speed: 0.8, up: 0.9, color: [pal[1], pal[2]], size: 0.9, a: 0.35 }); }); }
  _bangV(ev, sk, pal) {
    const { tx: x, ty: y, tz: z } = ev; this.warn(x, y, z, sk.r, sk.delay, pal); this.inward(x, y, z, sk.r * 0.6, 18, 0.5, [pal[1], pal[2]]);
    this.after(sk.delay, () => {
      const m = this.mesh(G.disc(), energy('pool', [pal[0], pal[1], pal[2]], { ground: true }), x, y + 0.05, z, 1); m.renderOrder = 2;
      this.show(m, 2.6, (k, _, o) => { o.scale.setScalar(sk.r * Math.min(1, 0.2 + k * 9)); o.material.uniforms.uA.value = 0.55 * inOut(k, 0.03, 0.4); });
      const pts = []; for (let i = this.n(44); i--;) { const a = rnd(TAU), d = Math.sqrt(rnd(1, 0.08)) * sk.r * 0.94; pts.push([x + Math.cos(a) * d, y, z + Math.sin(a) * d, rnd(2.4, 0.8) * (0.6 + d / sk.r * 0.6), d / sk.r * 0.16]); }
      this.spikes(pts, pal, 1.4); this.shock(x, y, z, sk.r * 1.05, 0.45, pal); this.puff(x, y, z, 34, { r: sk.r * 0.8, speed: 3, up: 1.6, color: [pal[1], pal[2]], size: 1.8, a: 0.32, life: 1.4 }); this.bump(x, z, 0.7);
    });
  }

  _setZ(ev, sk, pal) { const a = V(ev.x - Math.sin(ev.yaw) * 0.5, ev.y + 1.25, ev.z - Math.cos(ev.yaw) * 0.5), b = V(ev.tx, ev.ty, ev.tz); this.bolt(a, b, pal, { w: 0.10, sec: 0.32, jag: 0.045, forks: 4 }); this.sparks(b.x, b.y, b.z, 9, pal); this.sparks(a.x, a.y, a.z, 4, pal); }
  sparks(x, y, z, count, pal) { this.puff(x, y, z, count, { r: 0.15, spr: 'spark', speed: 6, up: 4, color: [pal[2], pal[1]], size: 0.42, a: 0.85, add: 0.7, life: 0.35, grow: 0.2, grav: 8, drag: 1 }); }
  strike(x, y, z, pal, w = 0.16) { this.bolt(V(x + rnd(2, -2), y + 17, z + rnd(2, -2)), V(x, y, z), pal, { w, sec: 0.34, jag: 0.07, forks: 3 }); this.sparks(x, y + 0.1, z, 10, pal); this.puff(x, y, z, 5, { r: 0.6, color: [0x2c2a24, 0x4a463a], size: 1, a: 0.42 }); this.crack(x, y, z, 1.5, 1.5, [0x0d0c08, 0x6e5f22, 0xd8c25e], 0.8); }
  _setX(ev, sk, pal) { const { tx: x, ty: y, tz: z } = ev; this.warn(x, y, z, sk.r, sk.delay, pal); this.after(sk.delay, () => { this.strike(x, y, z, pal, 0.24); if (this.rich) this.strike(x + rnd(1, -1), y, z + rnd(1, -1), pal, 0.1); this.shock(x, y, z, sk.r, 0.35, pal); this.bump(x, z, 0.4); }); }
  _setC(ev, sk, pal) { this.bolt(V(ev.x, ev.y + 1, ev.z), V(ev.tx, ev.ty + 1, ev.tz), pal, { w: 0.09, sec: 0.35, jag: 0.06 }); this.sparks(ev.x, ev.y + 1, ev.z, 8, pal); this.after(0.1, () => { this.shock(ev.tx, ev.ty, ev.tz, sk.r, 0.35, pal); this.sparks(ev.tx, ev.ty + 1, ev.tz, 12, pal); for (let i = 0; i < 3; i++) { const a = rnd(TAU); this.bolt(V(ev.tx, ev.ty + 1.1, ev.tz), V(ev.tx + Math.cos(a) * sk.r, ev.ty + 0.05, ev.tz + Math.sin(a) * sk.r), pal, { w: 0.05, sec: 0.25, forks: 0 }); } }); }
  _setV(ev, sk, pal) {
    const { tx: x, ty: y, tz: z } = ev, dur = sk.delay + sk.ticks * sk.every, m = this.mesh(G.disc(), energy('pool', [0x15161b, 0x2f3138, 0x8a7c40]), x, y + 11, z, sk.r * 1.15);
    this.show(m, dur + 0.5, (k, _, o) => { o.material.uniforms.uA.value = 0.85 * inOut(k, 0.15, 0.2); }); this.warn(x, y, z, sk.r, sk.delay, pal);
    this.beats(sk, (i) => { for (let j = this.rich ? 2 : 1; j--;) { const a = i * 2.4 + j * 3.1 + rnd(0.6), d = sk.r * Math.sqrt(rnd(0.95, 0.05)); this.strike(x + Math.cos(a) * d, y, z + Math.sin(a) * d, pal, 0.13); } this.shock(x, y, z, sk.r, 0.3, pal, 0.4); this.bump(x, z, 0.16); });
  }

  _bongtoiX(ev, sk, pal) { this.hole(ev.tx, ev.ty, ev.tz, sk.r, sk.delay + sk.ticks * sk.every + 0.2, pal); }
  hole(x, y, z, r, dur, pal) {
    const m = this.mesh(G.disc(), energy('pool', pal, { k: 1, ground: true }), x, y + 0.06, z, 0.1), b = this.mesh(G.ball(), energy('ball', [0x050308, 0x1b0f2e, pal[2]], { k: 0 }), x, y + 1.3, z, 0.1); let acc = 0;
    this.show(m, dur, (k, dt, o) => { o.scale.setScalar(Math.max(0.05, r * inOut(k, 0.16, 0.15))); o.material.uniforms.uA.value = 0.95; acc += dt; if (acc > 0.12) { acc = 0; this.inward(x, y, z, r, 5, 0.6, pal); } });
    this.show(b, dur, (k, _, o) => o.scale.setScalar(Math.max(0.02, 0.75 * inOut(k, 0.2, 0.12) * (1 + Math.sin(this.time * 14) * 0.04)))); this.bump(x, z, 0.2);
  }
  _bongtoiC(ev, sk, pal) { const veil = (x, y, z) => this.puff(x, y + 0.7, z, 14, { r: 0.6, speed: 1.6, up: 1.8, color: [pal[0], pal[0], pal[1]], size: 1.3, a: 0.75, life: 0.7 }); veil(ev.x, ev.y, ev.z); this.along(ev, 0.08, 1.5, (x, y, z) => this.puff(x, y + 0.2, z, 2, { r: 0.4, color: [pal[0]], size: 1, a: 0.6, up: 0.5 })); this.after(0.1, () => { veil(ev.tx, ev.ty, ev.tz); this.shock(ev.tx, ev.ty, ev.tz, sk.r, 0.4, pal); }); }
  _bongtoiV(ev, sk, pal) {
    const { tx: x, ty: y, tz: z } = ev; this.warn(x, y, z, sk.r, sk.delay, pal);
    const d = this.mesh(G.dome(), energy('ball', [0x08050d, 0x24143d, pal[2]], { k: 1 }), x, y, z, sk.r);
    this.show(d, sk.delay + 0.35, (k, _, o) => { const t = k * (sk.delay + 0.35), c = smooth(t / sk.delay); o.scale.setScalar(Math.max(0.03, t < sk.delay ? sk.r : sk.r * (1 - smooth((t - sk.delay) / 0.3)))); o.material.uniforms.uK.value = 1 - c * 0.92; o.material.uniforms.uA.value = 0.35 + 0.6 * c; });
    for (let i = 0; i < 4; i++) this.after(i * sk.delay / 4, () => this.inward(x, y, z, sk.r, 12, 0.7, pal));
    this.after(sk.delay, () => { this.shock(x, y, z, sk.r * 1.1, 0.5, pal); this.puff(x, y, z, 26, { r: 1.4, speed: 7, up: 3, color: [pal[0], pal[1]], size: 1.7, a: 0.65, life: 0.9 }); this.crack(x, y, z, sk.r * 0.8, 2, [0x050308, 0x3b2461, 0x8f6cc0]); this.bump(x, z, 0.7); });
  }

  _chandongZ(ev, sk, pal) {
    const fx = -Math.sin(ev.yaw), fz = -Math.cos(ev.yaw), y = ev.y + 1.2;
    for (let i = 0; i < (this.rich ? 3 : 2); i++) this.after(i * 0.06, () => { // vòng xung kích dựng đứng, lao tới trước
      const m = this.mesh(geo('pane', () => new THREE.PlaneGeometry(2, 2)), energy('ring', pal, { k: 0 }), ev.x + fx, y, ev.z + fz, 0.5); m.rotation.y = ev.yaw;
      this.show(m, 0.42, (k, _, o) => { const e = 1 - (1 - k) ** 2, d = 1 + (sk.len - 2) * e; o.position.set(ev.x + fx * d, y, ev.z + fz * d); o.scale.setScalar(0.6 + d * 0.42); o.material.uniforms.uA.value = (1 - k) * 0.8; });
    });
    for (let d = 1; d < sk.len; d += 1.6) this.after(d * 0.025, () => this.puff(ev.x + fx * d, ev.y, ev.z + fz * d, 4, { r: d * 0.45, speed: 2, up: 1, color: DUST, size: 0.9, a: 0.4 }));
    this.bump(ev.x + fx * 3, ev.z + fz * 3, 0.35);
  }
  _chandongX(ev, sk) {
    const fx = -Math.sin(ev.yaw), fz = -Math.cos(ev.yaw);
    for (let d = 1.2; d < ev.len; d += 1.7) this.after(sk.delay * d / ev.len, () => { const x = ev.x + fx * d, z = ev.z + fz * d, y = this.floor(x, ev.y + 0.6, z); this.crack(x, y, z, sk.w * 0.72, 2.6, [0x141210, 0x3a332b, 0x8a7f6e]); this.debris(x, y, z, 4, 0x6b6459, { r: sk.w * 0.4, speed: 2, up: 6 }); this.puff(x, y, z, 3, { r: 0.8, up: 2, color: DUST, size: 1.1, a: 0.42 }); });
    this.after(sk.delay, () => this.bump(ev.x + fx * 6, ev.z + fz * 6, 0.45));
  }
  _chandongC(ev, sk) { this.puff(ev.x, ev.y, ev.z, 8, { r: 0.6, speed: 3, color: DUST, size: 1, a: 0.45 }); this.streak(ev, PAL.chandong, 2); this.after(sk.dur, () => this.quake(ev.tx, ev.ty, ev.tz, sk.boom, 0.5)); }
  _chandongV(ev, sk) { const { tx: x, ty: y, tz: z } = ev; this.warn(x, y, z, sk.r, sk.delay, PAL.chandong); this.beats(sk, (i) => this.quake(x, y, z, sk.r * (0.6 + 0.2 * i), 0.8)); }
  quake(x, y, z, r, power) { this.shock(x, y, z, r, 0.5, PAL.chandong); this.crack(x, y, z, r * 0.85, 2.8, [0x141210, 0x3a332b, 0x8a7f6e]); this.debris(x, y, z, r * 2.4, 0x6b6459, { r: r * 0.7, speed: 3, up: 7 + power * 3, size: 0.2 }); this.puff(x, y, z, r * 2.6, { r: r * 0.7, speed: 3, up: 2, color: DUST, size: 1.5, a: 0.42, life: 1.1 }); this.bump(x, z, power); }

  // ------------------------------------------------------------ chung
  punch(x, y, z, heavy) { this.puff(x, y, z, heavy ? 8 : 4, { r: 0.1, spr: 'spark', speed: heavy ? 6 : 4, up: 2.5, color: [0xe8dcc0, 0xc9a869], size: 0.32, a: 0.85, add: 0.5, life: 0.25, grow: 0.2 }); this.puff(x, y, z, heavy ? 5 : 2, { r: 0.1, speed: 1.6, up: 0.8, color: [0xb8ae9c], size: 0.45, a: 0.35, life: 0.35 }); }
  dash(x, y, z) { this.puff(x, y + 0.1, z, 6, { r: 0.35, speed: 1.6, up: 0.7, color: DUST, size: 0.7, a: 0.4, life: 0.5 }); }
  poof(x, z, scale = 1) { this.puff(x, 0.5, z, 10 * scale, { r: 0.5 * scale, speed: 2, up: 1.6, color: [0x3b3a40, 0x5b5963], size: 0.9 * scale, a: 0.45 }); }
  level(x, y, z) { const p = [0x3f3a1c, 0xb59a3c, 0xe9d79a]; this.shock(x, y, z, 2.2, 0.8, p); this.column(x, y, z, 0.9, 3.2, 1.2, p, { a: 0.55 }); this.puff(x, y, z, 14, { r: 0.8, spr: 'spark', speed: 0.4, up: 3.4, color: [0xe9d79a], size: 0.24, a: 0.8, add: 0.5, life: 1.1, grow: 0.3, drag: 0.6 }); }
  slam(x, z, r) { this.quake(x, 0, z, r, 0.7); }
  rocks(o, l, r, t) {
    for (const [x, y, z] of l) {
      this.warn(x, y, z, r, t); const m = new THREE.Mesh(G.rock(), new THREE.MeshLambertMaterial({ color: 0x4a4b4e, flatShading: true })); m.scale.setScalar(r * 0.36);
      this.show(m, t, (k, dt, q) => { q.position.set(o[0] + (x - o[0]) * k, o[1] + (y - o[1]) * k + Math.sin(k * Math.PI) * 7, o[2] + (z - o[2]) * k); q.rotation.x += dt * 5; q.rotation.z += dt * 3; });
      this.after(t, () => { this.crack(x, y, z, r, 2, [0x141210, 0x3a332b, 0x8a7f6e]); this.debris(x, y, z, 10, 0x55565a, { r: 1, speed: 5, up: 7, size: 0.22 }); this.puff(x, y, z, 9, { r: r * 0.6, speed: 3, up: 2, size: 1.2, a: 0.45 }); this.bump(x, z, 0.3); });
    }
  }
  burning(x, y, z) { this.parts.add({ x: x + rnd(0.3, -0.3), y: y + rnd(1.5, 0.3), z: z + rnd(0.3, -0.3), vy: 1.6, life: 0.45, size: 0.42, grow: 0.3, color: Math.random() < 0.5 ? PAL.lua[1] : PAL.lua[2], a: 0.55, add: 0.5 }); }

  clear() { for (const e of this.list) this._free(e.mesh); this.list = []; for (const s of [...this.shots.values()]) this._endShot(s); this.later = []; }
}
const TMP = new THREE.Vector3(), TM2 = new THREE.Vector3();
