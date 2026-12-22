import * as THREE from 'three';
import { mergeColored, nadeGeometry } from './viewAnim.js';

// Hoạt ảnh góc nhìn thứ ba của chế độ VALORANT: người chơi khác (mô hình tướng cầm súng) và hình nộm bãi tập.
// Nhịp chân, nghiêng người do heroAnim.js lo từ vận tốc thật; file này thêm tay cầm súng, ngồi, nhảy, giật, nạp đạn, đặt bom, gục.
// Hộp trúng đạn không nằm ở đây và không bị hoạt ảnh làm thay đổi.
// Hệ trục thân tướng: x = trước mặt, y = lên, z = bên phải; đơn vị của mô hình (khoảng 32 đơn vị = 1 m).

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const HALF = Math.PI / 2;
const lerp = THREE.MathUtils.lerp;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v) => { const t = clamp01(v); return t * t * (3 - 2 * t); };
const damp = (r, dt) => 1 - Math.exp(-r * dt);
const UP = V(0, 1, 0), DOWN = V(0, -1, 0), ZAX = V(0, 0, 1);
const HELD = ['heldFlask', 'heldVandal', 'heldSyringe', 'heldSword', 'heldPistol', 'heldBaton', 'heldBall', 'heldRacket', 'heldCue'];
const UTIL_TINT = { frag: 0x4d5b2f, smoke: 0x64748b, flash: 0xe2e8f0 };

// Hướng tay phải so với vai (trước, lên, phải) theo cách cầm; two = tay trái đỡ súng, reach = điểm đỡ (m, dọc nòng)
const HOLDS = {
  long: { dir: V(0.80, -0.34, -0.50).normalize(), two: 0.27, scale: 1.12 },
  short: { dir: V(0.93, -0.12, -0.36).normalize(), two: 0.02, scale: 1.25 },
  knife: { dir: V(0.78, -0.55, -0.10).normalize(), two: 0, scale: 1.2 },
};
const holdOf = (id) => (id === 'knife' || UTIL_TINT[id] ? HOLDS.knife : id === 'ranger' || id === 'magnum' ? HOLDS.short : HOLDS.long);

// Súng nhìn từ xa: gộp cả khẩu thành một lưới, mỗi người chỉ tốn thêm một lượt vẽ
const GUN_GEO = new Map();
function gunGeometry(id, build) {
  if (GUN_GEO.has(id)) return GUN_GEO.get(id);
  let geo, muzzle = 0;
  if (UTIL_TINT[id]) geo = nadeGeometry(id, UTIL_TINT[id]);
  else {
    const vm = build(id), list = []; vm.group.updateMatrixWorld(true); muzzle = -vm.muzzle.position.z;
    vm.group.traverse((o) => { if (o.isMesh && !(o.material.transparent && o.material.opacity < 0.5)) list.push([o.geometry.clone(), o.material.color.clone().lerp(new THREE.Color(0x6b7687), 0.18), o.matrixWorld]); });
    geo = mergeColored(list);
  }
  const r = { geo, muzzle }; GUN_GEO.set(id, r); return r;
}
let GUN_MAT = null;
const gunMat = () => (GUN_MAT ||= new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.55, metalness: 0.15, flatShading: true }));

export class BodyAnimator {
  // model: khung của buildHeroAvatar; build: buildViewModel
  constructor(model, build, flashTex) {
    this.model = model; this.mesh = model.userData.mesh; this.fake = model.userData.fake; this.build = build; this.unit = model.scale.x; this.baseY = model.scale.y;
    this.gun = new THREE.Mesh(new THREE.BufferGeometry(), gunMat()); this.mesh.userData.bodyGroup.add(this.gun);
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex || null, color: 0xffd27a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); this.flash.visible = false; this.gun.add(this.flash);
    this.id = null; this.crouch = 0; this.air = 0; this.kick = 0; this.flashT = 0; this.dead = 0; this.reload = 0; this.rl = 0; this.act = 0; this.swing = 9; this.draw = 1; this.pitch = 0; this.vy = 0; this.y = null; this.fall = V(0, 0, 1);
    this.q = new THREE.Quaternion(); this.q1 = new THREE.Quaternion(); this.q2 = new THREE.Quaternion(); this.aim = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.a = V(0, 0, 0); this.b = V(0, 0, 0); this.c = V(0, 0, 0); this.m = new THREE.Matrix4();
  }

  weapon(id) {
    if (id === this.id) return; this.id = id; const g = gunGeometry(id, this.build);
    this.gun.geometry = g.geo; this.muzzle = g.muzzle; this.hold = holdOf(id); this.gun.scale.setScalar(this.hold.scale / this.unit); this.flash.position.set(0, 0.034, -g.muzzle - 0.05); this.draw = 0;
  }

  shot(silenced, melee) { if (melee) { this.swing = 0; return; } this.kick = 1; if (!silenced) { this.flashT = 0.05; this.flash.scale.setScalar(0.22 + Math.random() * 0.14); this.flash.material.rotation = Math.random() * Math.PI; } const st = this.mesh.userData.animState; if (st) st.combat = 1.2; }
  muzzleWorld(out) { return this.gun.localToWorld(out.set(0, 0.034, -(this.muzzle || 0.5))); }
  // ngã theo hướng viên đạn: from = vị trí kẻ bắn
  die(pos, from) { if (from) { this.fall.set(pos.x - from.x, 0, pos.z - from.z); if (this.fall.lengthSq() > 0.01) this.fall.normalize(); else this.fall.set(0, 0, 1); } else this.fall.set(0, 0, 0); }

  // bàn tay thật nằm ở đâu trong nhóm tay: lấy khối nhìn thấy ở xa vai nhất
  _handPoint(arm, shoulder, skip) {
    const box = new THREE.Box3(), c = V(0, 0, 0), best = V(0, -10, 0); let far = 0; arm.updateMatrixWorld(true); const inv = this.m.copy(arm.matrixWorld).invert();
    const visit = (o) => { if (!o.visible || skip.includes(o)) return; if (o.isMesh && o.geometry) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); box.copy(o.geometry.boundingBox).getCenter(c).applyMatrix4(o.matrixWorld).applyMatrix4(inv); const d = c.distanceTo(shoulder); if (d > far && d < 26) { far = d; best.copy(c); } } o.children.forEach(visit); };
    arm.children.forEach(visit); return best;
  }

  _measure() {
    const ud = this.mesh.userData, st = ud.animState, props = HELD.map((k) => ud[k]).filter(Boolean); this.props = props; props.forEach((p) => { p.visible = false; });
    this.rHand = this._handPoint(ud.weaponArm, st.sLocal, props).clone();
    if (st.off3) {
      const f = ud.offFore; if (f) f.rotation.z = 0;
      this.lHand = this._handPoint(st.off3, V(0, 0, 0), props).clone();
      if (f) this.lFore = this.lHand.clone().sub(st.foreRest); // bàn tay so với khuỷu
    }
    this.ready = true;
  }

  // s: { yaw, pitch, crouch, alive, act, reload, reloadTime, hp }
  place(x, y, z, s, now, dt) {
    const { fake, mesh, model } = this, ud = mesh.userData, u = this.unit, alive = s.alive !== false;
    // vận tốc rơi / nhảy
    if (this.y !== null && dt > 0) { const vy = (y - this.y) / dt; this.vy += ((Math.abs(vy) > 20 ? 0 : vy) - this.vy) * damp(16, dt); } this.y = y;
    const flying = alive && Math.abs(this.vy) > 1.4 ? 1 : 0; if (this.air > 0.7 && !flying && this.vy < 0.5 && ud.animState) ud.animState.land = 1;
    this.air += (flying - this.air) * damp(flying ? 12 : 16, dt);
    if (alive) { fake.x = x / u; fake.y = z / u; fake.aimAngle = Math.atan2(-Math.cos(s.yaw), -Math.sin(s.yaw)); fake.hp = s.hp ?? 100; fake.maxHp = 100; this.yaw = s.yaw; }
    fake.anim = 'idle';
    this.update(fake, now); mesh.position.set(0, 0, 0);
    const st = ud.animState; if (!this.ready) this._measure(); for (const p of this.props) p.visible = false;
    if (alive) st.combat = Math.max(st.combat, 0.45);
    // các trạng thái chuyển êm
    const acting = !!s.act, cr = Math.max(s.crouch || 0, acting ? 0.55 : 0);
    this.crouch += (cr - this.crouch) * damp(14, dt); this.act += ((acting ? 1 : 0) - this.act) * damp(9, dt); this.pitch += ((s.pitch || 0) - this.pitch) * damp(22, dt);
    this.kick = Math.max(0, this.kick - dt * 8.5); this.draw = Math.min(1, this.draw + dt / 0.35); this.swing += dt; this.flashT -= dt; this.flash.visible = this.flashT > 0 && alive;
    if (s.reload && alive) this.reload = Math.min(0.97, this.reload + dt / (s.reloadTime || 2.3)); else if (this.reload > 0) this.reload = this.reload > 0.6 ? (this.reload + dt / 0.25 >= 1 ? 0 : this.reload + dt / 0.25) : Math.max(0, this.reload - dt / 0.2);
    this.dead = alive ? 0 : this.dead + dt;
    const lying = this.dead > 0 ? this._fallCurve() : 0, limp = smooth(this.dead / 0.30);

    this._legs(st, dt, limp);
    this._arms(st, acting, now, limp);
    // cả người: ngồi hạ thấp, ngã
    model.scale.set(u, this.baseY * lerp(1, 0.795, this.crouch * (1 - limp)), u);
    this.q.setFromAxisAngle(UP, -(this.yaw || 0)); model.position.set(0, 0, 0);
    if (lying > 0) {
      const f = this.fall; if (f.lengthSq() < 0.5) f.set(Math.sin(this.yaw || 0), 0, Math.cos(this.yaw || 0)); // không rõ kẻ bắn: ngã ngửa
      this.a.set(f.z, 0, -f.x); this.q1.setFromAxisAngle(this.a, lying * HALF); this.q.multiply(this.q1); model.position.y = 0.2 * clamp01(lying);
    }
    model.quaternion.copy(this.q);
  }

  // gục: khuỵu chậm rồi đổ nhanh dần, nảy nhẹ khi chạm đất
  _fallCurve() { const t = this.dead, T = 0.52; if (t < T) { const k = t / T; return 0.10 * k + 0.90 * k * k * k; } const b = (t - T) / 0.26; return b < 1 ? 1 - 0.055 * Math.sin(b * Math.PI) : 1; }

  // hạ hông khi ngồi, co chân khi nhảy, khuỵu gối khi gục; bàn chân giữ nguyên chỗ heroAnim đã đặt
  _legs(st, dt, limp) {
    const ud = this.mesh.userData, B = ud.bodyGroup, buckle = this.dead > 0 ? Math.sin(Math.min(1, this.dead / 0.5) * Math.PI) * 0.8 : 0;
    const low = Math.max(this.crouch * (1 - limp), buckle), air = this.air, lean = this.crouch * 0.20 * (1 - limp) + this.act * 0.30;
    if (low < 0.004 && air < 0.004 && lean < 0.004) return;
    const legs = [[ud.leftLeg, ud.leftShin, -1], [ud.rightLeg, ud.rightShin, 1]], feet = [];
    for (const [leg, shin] of legs) feet.push(V(0, -st.l2, 0).applyQuaternion(shin.quaternion).add(shin.position).applyQuaternion(leg.quaternion).add(leg.position).applyQuaternion(B.quaternion).add(B.position));
    const hip = this.a.set(0, st.hipY, 0).applyQuaternion(B.quaternion).add(B.position).clone();
    B.quaternion.multiply(this.q1.setFromAxisAngle(ZAX, -lean)); hip.y -= low * 4.6; B.position.copy(hip).sub(this.a.set(0, st.hipY, 0).applyQuaternion(B.quaternion));
    this.q.copy(B.quaternion).invert();
    legs.forEach(([leg, shin, side], i) => {
      const L1 = st.l1, L2 = st.l2, d = this.b.copy(feet[i]).sub(B.position).applyQuaternion(this.q).sub(leg.position);
      if (air > 0.004) d.lerp(this.c.set(side * 3.2 + 1.5, -(L1 + L2) * 0.70, side * 0.8), air);
      const len = Math.min(L1 + L2 - 0.02, Math.max(3, d.length())); d.normalize();
      const a = Math.acos(clamp01((L1 * L1 + len * len - L2 * L2) / (2 * L1 * len))), k = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + L2 * L2 - len * len) / (2 * L1 * L2))));
      leg.quaternion.setFromUnitVectors(DOWN, d).multiply(this.q1.setFromAxisAngle(UP, -st.legYaw * st.move * 0.8)).multiply(this.q2.setFromAxisAngle(ZAX, a)); shin.quaternion.setFromAxisAngle(ZAX, -(Math.PI - k));
    });
  }

  _arms(st, acting, now, limp) {
    const ud = this.mesh.userData, B = ud.bodyGroup, W = ud.weaponArm, H = this.hold || HOLDS.long, u = this.unit, knife = H === HOLDS.knife;
    // khung ngắm (x trước, y lên, z phải) tính trong hệ của thân
    const down = this.act, r = this.reload > 0 ? smooth(Math.min(this.reload / 0.12, (1 - this.reload) / 0.12)) : 0, k = this.kick * this.kick, lift = (1 - smooth(this.draw)) * -0.9;
    const pitch = Math.max(-1.1, Math.min(1.1, this.pitch)) * (1 - down) * (1 - limp) - down * 0.75 + lift + k * 0.10 + r * 0.32;
    this.aim.copy(B.quaternion).invert().multiply(this.q1.setFromAxisAngle(UP, -st.face)).multiply(this.q2.setFromAxisAngle(ZAX, pitch));
    // tay phải: xoay quanh vai để bàn tay ra đúng hướng cầm
    const sw = knife && this.swing < 0.42 ? this.swing / 0.42 : 1, slash = sw < 1 ? Math.sin(Math.min(1, sw * 1.6) * Math.PI) : 0, dir = this.a.copy(H.dir);
    if (slash) dir.set(lerp(dir.x, 0.95, slash), lerp(dir.y, 0.10, slash), lerp(dir.z, sw < 0.3 ? 0.6 : -0.75, slash)).normalize();
    if (limp) dir.lerp(this.b.set(0.15, -0.35, 0.95), limp).normalize();
    dir.applyQuaternion(this.aim); const h = this.b.copy(this.rHand).sub(st.sLocal), reach = h.length();
    W.quaternion.setFromUnitVectors(h.normalize(), dir);
    const back = k * 1.6; this.c.set(-back, 0, 0).applyQuaternion(this.aim);
    W.position.copy(st.sBody).sub(h.copy(st.sLocal).applyQuaternion(W.quaternion)).add(this.c);
    const hand = this.a.multiplyScalar(reach).add(st.sBody).add(this.c); // bàn tay trong hệ thân
    // súng: tay cầm nằm trong bàn tay, nòng theo hướng ngắm
    const g = this.gun, sc = H.scale / u; g.visible = this.act < 0.6 && !(this.dead > 0.45);
    g.quaternion.copy(this.aim).multiply(this.q1.setFromAxisAngle(UP, -HALF)); if (r || slash) g.quaternion.multiply(this.q1.setFromEuler(this.e.set(0, slash * 0.8, -r * 0.45 + slash * 0.9)));
    g.position.copy(hand).sub(this.b.set(0, knife ? 0 : -0.045 * sc, 0).applyQuaternion(g.quaternion));
    // tay trái: đỡ ốp tay, lấy băng đạn khi nạp, bấm bom khi đặt / gỡ
    if (!st.off3 || (!H.two && this.act < 0.01 && !limp)) return;
    const T = this.b.set(0, H.two < 0.1 ? -0.05 * sc : -0.005 * sc, -H.two * sc).applyQuaternion(g.quaternion).add(g.position);
    if (r) { // xuống hông lấy băng đạn, đưa lên lắp, lên đạn
      const p = this.reload, a = smooth((p - 0.12) / 0.10), hipT = smooth((p - 0.24) / 0.14) * (1 - smooth((p - 0.46) / 0.14)), rack = smooth((p - 0.70) / 0.06) * (1 - smooth((p - 0.86) / 0.06));
      T.lerp(this.c.set(0, -0.12 * sc, -0.17 * sc).applyQuaternion(g.quaternion).add(g.position), a * (1 - smooth((p - 0.86) / 0.08)));
      T.lerp(this.c.set(3, 17, -9), hipT); T.lerp(this.c.set(0, 0.07 * sc, (-0.10 + 0.05 * Math.sin(p * 40)) * sc).applyQuaternion(g.quaternion).add(g.position), rack);
    }
    if (down > 0.01) T.lerp(this.c.set(15, 15 + Math.sin(now * 13) * 1.2, -2 + Math.sin(now * 7) * 1.5), down);
    if (limp) T.lerp(this.c.set(st.offRest.x + 2, st.offRest.y - 3, st.offRest.z - 14), limp);
    this._offArm(st, T);
    if (down > 0.01 && !limp) { // tay phải cũng chúi xuống bấm bom
      const t = this.c.set(15, 14 + Math.sin(now * 13 + 2) * 1.4, 3 + Math.sin(now * 9) * 1.5).sub(st.sBody).normalize(); this.q1.setFromUnitVectors(this.a.copy(this.rHand).sub(st.sLocal).normalize(), t); W.quaternion.slerp(this.q1, down); W.position.copy(st.sBody).sub(this.a.copy(st.sLocal).applyQuaternion(W.quaternion));
    }
  }

  // tay trái có khuỷu: gập cho vừa khoảng cách rồi xoay cả cánh tay về đích
  _offArm(st, target) {
    const arm = st.off3, f = this.mesh.userData.offFore; arm.position.copy(st.offRest); const d = this.c.copy(target).sub(arm.position), dist = Math.max(2, d.length()); d.normalize();
    const h = this.a.copy(this.lHand);
    if (f && this.lFore) { const l1 = st.foreRest.length(), l2 = this.lFore.length(), c = (l1 * l1 + l2 * l2 - Math.min(l1 + l2 - 0.05, Math.max(Math.abs(l1 - l2) + 0.5, dist)) ** 2) / (2 * l1 * l2), bend = Math.PI - Math.acos(Math.max(-1, Math.min(1, c))); f.rotation.set(0, 0, bend); h.copy(this.lFore).applyAxisAngle(ZAX, bend).add(st.foreRest); }
    arm.quaternion.setFromUnitVectors(h.normalize(), d);
  }
}

// ============================================================================ Hình nộm bãi tập
// dời gốc của khối về khớp (vai / hông) để xoay được
export function limb(mesh, pivotY) { const dy = pivotY - mesh.position.y; mesh.geometry.translate(0, -dy, 0); mesh.position.y = pivotY; return mesh; }

export class DummyAnimator {
  constructor(group, { legs, arms, torso, head }) { Object.assign(this, { group, legs, arms, torso, head }); this.phase = 0; this.move = 0; this.yaw = 0; this.flinch = 0; this.fv = 0; this.rise = 1; this.x = null; this.side = 1; }
  hit() { this.fv = Math.min(12, this.fv + 9); }
  // trả về tư thế: t < 0 là đang sống, ngược lại là số giây từ lúc gục
  update(dt, now, t, blind) {
    const g = this.group, vx = this.x === null || dt <= 0 ? 0 : (g.position.x - this.x) / dt; this.x = g.position.x;
    if (t >= 0) { // khuỵu gối, đổ ra sau, nảy nhẹ
      const T = 0.5, k = t / T, f = k < 1 ? 0.12 * k + 0.88 * k * k * k : k < 1.5 ? 1 - 0.05 * Math.sin((k - 1) * 2 * Math.PI) : 1, b = Math.sin(Math.min(1, k) * Math.PI);
      g.rotation.set(-f * HALF, this.yaw + f * 0.25 * this.side, 0); g.position.y = this.home + f * 0.14 - b * 0.10 * (1 - f);
      this.legs[0].rotation.x = b * 0.75; this.legs[1].rotation.x = b * 0.45; this.arms[0].rotation.set(-b * 1.1, 0, -f * 0.9); this.arms[1].rotation.set(-b * 0.8, 0, f * 0.9); this.head.position.z = 0; this.rise = 0; this.flinch = this.fv = 0; return;
    }
    if (this.rise < 1) { this.rise = Math.min(1, this.rise + dt / 0.3); const r = 1 - this.rise; g.scale.y = Math.max(0.05, 1 - r * r * r + Math.sin(this.rise * Math.PI) * 0.07); if (this.rise === 1) { g.scale.y = 1; this.side = Math.random() < 0.5 ? -1 : 1; } }
    this.fv += (-this.flinch * 260 - this.fv * 20) * dt; this.flinch += this.fv * dt; // giật người khi trúng đạn
    const mv = Math.min(1, Math.abs(vx) / 2.5); this.move += (mv - this.move) * damp(9, dt); this.phase += Math.abs(vx) * dt * 3.4;
    this.yaw += ((blind ? 0 : Math.sign(vx) * this.move * 0.55) - this.yaw) * damp(8, dt); g.rotation.set(0, this.yaw, 0);
    const s = Math.sin(this.phase) * this.move * 0.62, i = Math.sin(now * 1.8 + g.position.x) * 0.02, bl = blind ? 1 : 0;
    this.legs[0].rotation.set(s, 0, 0); this.legs[1].rotation.set(-s, 0, 0); g.position.y = this.home + Math.abs(Math.cos(this.phase)) * 0.025 * this.move;
    this.arms[0].rotation.set(-s * 0.9 - this.flinch * 1.6 - bl * 2.3, 0, -0.06 + i - bl * 0.4); this.arms[1].rotation.set(s * 0.9 - this.flinch * 1.6 - bl * 2.3, 0, 0.06 - i + bl * 0.4);
    this.torso.rotation.set(-this.flinch * 0.55 + this.move * 0.07, s * 0.16, 0); this.head.position.z = -this.flinch * 0.16;
  }
}
