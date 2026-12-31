import * as THREE from '../vendor/three.module.min.js';

// Hiệu ứng khi đánh và khi cầu rơi: vài hạt mờ, một vòng nén khí mảnh, bóng tiếp đất dưới chân.
// Mọi thứ nằm trong một cụm điểm và ba tấm phẳng nên mức Thấp vẫn chạy nhẹ.

const N = 48;

export class Effects {
  constructor(scene) {
    this.p = Array.from({ length: N }, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, size: 0, a: 0, c: [1, 1, 1], drag: 3 }));
    this.next = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    g.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(N * 4), 4));
    g.setAttribute('size', new THREE.BufferAttribute(new Float32Array(N), 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { h: { value: 800 } }, transparent: true, depthWrite: false,
      vertexShader: 'attribute vec4 tint; attribute float size; varying vec4 vT; uniform float h; void main(){ vT = tint; vec4 m = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * m; gl_PointSize = size * h * projectionMatrix[1][1] * .5 / -m.z; }',
      fragmentShader: 'varying vec4 vT; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vT.rgb, vT.a * smoothstep(1., .15, d));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
    });
    this.dots = new THREE.Points(g, this.mat); this.dots.frustumCulled = false; scene.add(this.dots);

    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 40), new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    this.ring.visible = false; this.ringT = 1; scene.add(this.ring);

    const c = document.createElement('canvas'); c.width = c.height = 64;
    const k = c.getContext('2d'), r = k.createRadialGradient(32, 32, 2, 32, 32, 32);
    r.addColorStop(0, 'rgba(0,0,0,.62)'); r.addColorStop(0.5, 'rgba(0,0,0,.26)'); r.addColorStop(1, 'rgba(0,0,0,0)');
    k.fillStyle = r; k.fillRect(0, 0, 64, 64);
    const soft = new THREE.CanvasTexture(c);
    this.blobs = [0, 1, 2, 3].map(() => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.y = 0.0165; scene.add(m); return m;
    });
    this.wasRally = false;
  }

  emit(n, make) { for (let i = 0; i < n; i++) { const q = this.p[this.next]; this.next = (this.next + 1) % N; Object.assign(q, { g: 0, drag: 3 }, make(i)); q.life = q.max; } }

  hit(e) {
    const smash = e.shot === 'smash', d = Math.hypot(e.vx, e.vy, e.vz) || 1, r = () => Math.random() - 0.5;
    this.emit(smash ? 12 : 4, () => ({                 // vụn lông vũ và phấn bay theo hướng cầu
      x: e.x, y: e.y, z: e.z, vx: e.vx / d * 2.4 + r() * 2.2, vy: e.vy / d * 2.4 + r() * 2.2, vz: e.vz / d * 2.4 + r() * 2.2,
      g: 1.6, max: 0.28 + Math.random() * 0.22, size: smash ? 0.05 : 0.032, a: smash ? 0.6 : 0.4, c: smash ? [1, 0.74, 0.42] : [0.95, 0.93, 0.86],
    }));
    if (!smash) return;
    this.ringT = 0; this.ring.position.set(e.x, e.y, e.z);
    this.ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(e.vx / d, e.vy / d, e.vz / d));
    if (e.jump) this.emit(6, () => ({ x: e.x + r() * 0.5, y: 0.05, z: e.z + r() * 0.5, vx: r(), vy: 0.25, vz: r(), max: 0.5, size: 0.3, a: 0.13, c: [0.75, 0.8, 0.76] }));
  }

  land(s) {
    this.emit(9, (i) => { const a = i / 9 * 6.28, v = 0.7 + Math.random() * 0.6; return { x: s.x, y: 0.05, z: s.z, vx: Math.cos(a) * v, vy: 0.3, vz: Math.sin(a) * v, max: 0.45, size: 0.17, a: 0.22, c: [0.86, 0.88, 0.82] }; });
  }

  clear() { this.p.forEach((q) => { q.life = 0; }); this.ringT = 1; this.wasRally = false; }

  update(dt, m, height, shown = true) {
    this.dots.visible = shown; this.mat.uniforms.h.value = height;
    this.blobs.forEach((b, i) => {
      const p = m?.players[i]; b.visible = shown && !!p; if (!b.visible) return;
      b.position.x = p.x; b.position.z = p.z; b.scale.setScalar(0.95 + p.y * 0.5); b.material.opacity = Math.max(0.25, 0.85 - p.y);
    });
    if (!shown) { this.ring.visible = false; return; }
    const rally = m.state === 'rally';
    if (this.wasRally && !rally && m.shuttle.y < 0.25) this.land(m.shuttle);
    this.wasRally = rally;
    this.ringT = Math.min(1, this.ringT + dt / 0.2);
    this.ring.visible = this.ringT < 1; this.ring.scale.setScalar(0.08 + this.ringT * 0.42); this.ring.material.opacity = (1 - this.ringT) * 0.45;
    this.dots.visible = this.p.some((q) => q.life > 0);
    if (!this.dots.visible) return;
    const { position: P, tint: T, size: S } = this.dots.geometry.attributes;
    this.p.forEach((q, i) => {
      q.life = Math.max(0, q.life - dt);
      const f = q.life / q.max, k = Math.exp(-dt * q.drag);
      q.vx *= k; q.vy = q.vy * k - q.g * dt; q.vz *= k; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      P.setXYZ(i, q.x, q.y, q.z); T.setXYZW(i, ...q.c, q.a * f); S.setX(i, f > 0 ? q.size * (1.5 - f * 0.5) : 0);
    });
    P.needsUpdate = T.needsUpdate = S.needsUpdate = true;
  }
}
