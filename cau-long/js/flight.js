import * as THREE from '../vendor/three.module.min.js';
import { DT, stepShuttle } from './sim.js';

// Vẽ đường bay của cầu. Mô phỏng chạy từng nấc 1/240 giây, còn màn hình 60 hay 144 hình/giây, nên vẽ thẳng vị trí
// mô phỏng thì cầu lúc nhanh lúc chậm. Ở đây cầu được vẽ đúng thời điểm của khung hình, vệt bám đúng đường bay thật
// và dài theo thời gian chứ không theo số khung hình. Chỉ đọc trận đấu, không sửa gì trong đó.

const LEN = 0.26, MAX = 96;                            // vệt dài 0,26 giây trong trận
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const copy = (s) => ({ x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz });

export class Flight {
  constructor(scene, shuttle) {
    this.shuttle = shuttle; this.base = shuttle.scale.x * 1.15;
    this.pos = new THREE.Vector3(); this.off = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0);
    const g = new THREE.BufferGeometry(), n = MAX + 1;  // ba đỉnh mỗi khúc: giữa đậm, hai mép tan dần
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 9), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 12), 4));
    const idx = [];
    for (let i = 0; i < MAX; i++) for (const k of [0, 1]) { const a = i * 3 + k; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
    g.setIndex(idx);
    this.trail = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    this.trail.frustumCulled = false; scene.add(this.trail);
    this.drop = new THREE.Mesh(new THREE.CircleGeometry(0.1, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false }));
    this.drop.rotation.x = -Math.PI / 2; this.drop.position.y = 0.018; scene.add(this.drop);
    this.reset();
  }

  reset() { this.m = null; this.pts = []; this.last = null; this.hot = 0; this.off.set(0, 0, 0); this.state = ''; this.grow = 1; this.clock = 0; this.rate = 1; }

  /** Phần thời gian của khung hình này mà mô phỏng chưa kịp chạy tới, giây. */
  begin(dt, m) {
    if (this.m !== m) { this.reset(); this.m = m; this.clock = m.time; }
    this.clock += dt;
    const lead = this.clock - m.time;
    if (lead < 0 || lead > DT) this.clock = m.time + clamp(lead, 0, DT);   // vài hình đầu là khớp nhịp với mô phỏng
    this.lead = clamp(this.clock - m.time, 0, DT);
    return this.lead;
  }

  add(s, t) { this.pts.push({ x: s.x + this.off.x, y: s.y + this.off.y, z: s.z + this.off.z, t, hot: this.hot }); }

  /** Bay lại từng nấc từ khung hình trước tới giờ, để vệt cong mượt cả khi máy chỉ vẽ được ít hình. */
  replay(time, end) {
    const a = this.last;
    if (!a) return end;
    const n = Math.round((time - a.t) / DT);
    if (n > 60) { this.pts.length = 0; return end; }
    const s = copy(a), path = [];
    for (let i = 1, acc = a.acc; i <= n; i++) {
      acc += this.rate;
      while (acc >= 1) { acc--; stepShuttle(s); }
      path.push([copy(s), a.t + i * DT]);
    }
    const miss = Math.hypot(s.x - end.x, s.y - end.y, s.z - end.z);
    if (miss > 0.02) {                                  // online cầu có lúc bị hãm chậm: chỉ lấy đoạn đã bay thật
      const gap = ([q]) => Math.hypot(q.x - end.x, q.y - end.y, q.z - end.z);
      let k = 0;
      path.forEach((p, i) => { if (gap(p) < gap(path[k])) k = i; });
      if (path.length && gap(path[k]) < 0.06) {
        path.length = k + 1;
        path.forEach((p, i) => { p[1] = a.t + (time - a.t) * (i + 1) / (k + 1); this.add(p[0], p[1]); });
      }
    } else path.forEach(([q, t]) => this.add(q, t));
    return s;
  }

  hit(e) {
    const m = this.m;
    if (!m) return;
    if (this.state === 'rally' && this.last) {          // online: tin tới trễ thì kéo cầu về chỗ mới, không nhảy cóc
      const s = this.replay(m.time, e);
      this.off.x += s.x - e.x; this.off.y += s.y - e.y; this.off.z += s.z - e.z;
      if (this.off.length() > 3) { this.off.set(0, 0, 0); this.pts.length = 0; }
    } else { this.pts.length = 0; this.off.set(0, 0, 0); }
    this.hot = e.shot === 'smash' ? 1 : 0;
    this.state = 'rally'; this.rate = m.flyRate;
    this.last = { ...copy(e), t: m.time, acc: 0 };
    this.add(e, m.time);
  }

  update(dt, m, cam) {
    const s = m.shuttle, rally = m.state === 'rally', held = m.state === 'walk' || m.state === 'serve';
    if (rally) {
      if (!m.waiting) this.replay(m.time, s);
      this.rate = m.flyRate; this.last = { ...copy(s), t: m.time, acc: m.flyAcc };
    } else this.last = null;
    if (m.state === 'walk' && this.state !== 'walk') { this.grow = 0; this.off.set(0, 0, 0); }   // cầu mới hiện dần trên tay người giao
    this.state = m.state;
    this.grow = Math.min(1, this.grow + dt / 0.22);
    this.off.multiplyScalar(Math.exp(-dt * 13));

    const v = held ? m.players[m.server] : s;
    const ahead = rally ? (m.waiting ? 0 : Math.min(2, this.lead / DT * m.flyRate + m.flyAcc) * DT) : this.lead;
    this.pos.set(s.x + v.vx * ahead, held ? s.y : Math.max(0.03, s.y + s.vy * ahead), s.z + v.vz * ahead).add(this.off);
    if (this.pos.y < 0.03) this.pos.y = 0.03;
    const far = this.pos.distanceTo(cam.position);
    this.shuttle.position.copy(this.pos);
    this.shuttle.scale.setScalar(this.base * clamp(far / 11, 1, 1.5) * Math.max(0.01, this.grow));   // ở xa vẽ to hơn chút cho dễ thấy

    const back = new THREE.Vector3(-s.vx, -s.vy, -s.vz);  // mũ bần luôn đi trước
    if (back.lengthSq() > 0.05) {
      this.shuttle.quaternion.slerp(new THREE.Quaternion().setFromUnitVectors(this.up, back.normalize()), 1 - Math.exp(-dt * 26));
    } else if (held) this.shuttle.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);

    this.drop.visible = rally;
    this.drop.position.x = this.pos.x; this.drop.position.z = this.pos.z;
    this.drop.scale.setScalar(1 + this.pos.y * 0.12); this.drop.material.opacity = clamp(0.62 - this.pos.y * 0.07, 0.3, 0.62);
    this.ribbon(m.time + this.lead, rally, cam);
  }

  ribbon(now, live, cam) {
    const P = this.pts;
    while (P.length && now - P[0].t > LEN) P.shift();
    if (P.length > MAX) P.splice(0, P.length - MAX);
    const line = live && P.length ? [...P, { x: this.pos.x, y: this.pos.y, z: this.pos.z, t: now, hot: this.hot }] : P;
    const { position, color } = this.trail.geometry.attributes, n = line.length;
    this.trail.geometry.setDrawRange(0, Math.max(0, n - 1) * 12);
    if (n < 2) return;
    const dir = new THREE.Vector3(), eye = new THREE.Vector3(), side = new THREE.Vector3(), prev = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    for (let i = 0; i < n; i++) {
      const a = line[i], b = line[Math.max(0, i - 1)], c = line[Math.min(n - 1, i + 1)];
      dir.set(c.x - b.x, c.y - b.y, c.z - b.z).normalize();
      eye.set(cam.position.x - a.x, cam.position.y - a.y, cam.position.z - a.z);
      const far = eye.length(); side.crossVectors(dir, eye.divideScalar(far || 1));
      if (side.dot(prev) < 0) side.negate();
      side.addScaledVector(prev, 0.25).normalize(); prev.copy(side);   // bay thẳng về phía camera thì hướng mép vẫn ổn định
      const f = clamp(1 - (now - a.t) / LEN, 0, 1), w = (a.hot ? 0.085 : 0.066) * clamp(far / 11, 1, 1.6) * (0.25 + 0.75 * f);
      position.setXYZ(i * 3, a.x + side.x * w, a.y + side.y * w, a.z + side.z * w);
      position.setXYZ(i * 3 + 1, a.x, a.y, a.z);
      position.setXYZ(i * 3 + 2, a.x - side.x * w, a.y - side.y * w, a.z - side.z * w);
      const al = Math.pow(f, 1.1) * (a.hot ? 0.95 : 0.85), g = a.hot ? 0.42 : 0.95, bl = a.hot ? 0.1 : 0.84;
      color.setXYZW(i * 3, 1, g, bl, 0); color.setXYZW(i * 3 + 1, 1, g, bl, al); color.setXYZW(i * 3 + 2, 1, g, bl, 0);
    }
    position.needsUpdate = color.needsUpdate = true;
  }
}
