import * as THREE from '../../cau-long/vendor/three.module.min.js';
import { Body, elbow, place } from '../../cau-long/js/body.js';

// Nhân vật chung cho mọi môn: cùng hình dáng, quần áo, tóc với vận động viên cầu lông, nhưng tư thế do từng môn đặt.
// Hệ trục riêng: -z là phía trước mặt, +x là bên tay phải, mét. Mọi mảng hai phần tử là [phải, trái].

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const UP = new THREE.Vector3(0, 1, 0);
const THIGH = 0.46, SHIN = 0.46;
const STAND = {
  pelvis: [0, 0.93, 0], lean: [0, 1, -0.03], twist: 0, head: { pitch: 0, yaw: 0 },
  hands: [[0.3, 0.86, -0.08], [-0.3, 0.86, -0.08]], palms: [null, null], elbows: [[0.6, -0.4, 0.7], [-0.6, -0.4, 0.7]],
  feet: [{ p: [0.14, 0, 0.03] }, { p: [-0.14, 0, -0.03] }], knees: [[0.22, 0, -1], [-0.22, 0, -1]],
};

function mirror(geo) {                                 // bàn tay trái thành bàn tay phải
  const g = (geo.index ? geo.toNonIndexed() : geo.clone()).scale(-1, 1, 1);
  for (const a of Object.values(g.attributes)) for (let i = 0; i < a.count; i += 3) {
    for (let k = 0; k < a.itemSize; k++) { const p = (i + 1) * a.itemSize + k, q = p + a.itemSize, t = a.array[p]; a.array[p] = a.array[q]; a.array[q] = t; }
  }
  return g;
}

export class Character extends Body {
  constructor({ name = 'Bạn', custom } = {}) {
    super({ side: 1, name, custom });
    this.gripGeo = this.arms[0].hand.geometry;
    this.openGeo = mirror(this.arms[1].hand.geometry);
    this.racketArm = this.arm;                          // cách đặt tay khi cầm vợt, do human.js gắn vào
    this.palms = [null, null];
    this.setRacketShown(false);
    this.pose({});
  }

  /** Chỉ sảnh cần: cầm vợt cầu lông hay để tay mở. */
  setRacketShown(on) {
    this.racket.visible = on;
    this.arms[0].hand.geometry = on ? this.gripGeo : this.openGeo;
    this.arm = on ? this.racketArm : this.openArm;
  }

  setRacket(cfg) {
    const shown = this.racket ? this.racket.visible : true;
    super.setRacket(cfg);
    this.racket.visible = shown;
  }

  openArm(A, sh, hand, pole) {
    Body.prototype.arm.call(this, A, sh, hand, pole);
    const palm = this.palms[A === this.arms[0] ? 0 : 1];
    const y = hand.clone().sub(A.el.position).normalize();
    if (!palm) { A.hand.quaternion.copy(A.fore.quaternion); return; }
    const z = V(palm).normalize().negate();
    y.addScaledVector(z, -y.dot(z));
    if (y.lengthSq() < 1e-4) y.set(0, 1, 0).addScaledVector(z, -z.y);
    y.normalize();
    A.hand.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z));
  }

  /** Đặt tư thế cho khung hình này. Bỏ trống mục nào thì mục đó lấy tư thế đứng yên. */
  pose(p) {
    const o = { ...STAND, ...p }, pel = V(o.pelvis), lean = V(o.lean).normalize(), twist = o.twist;
    this.palms = o.palms;
    const chest = pel.clone().addScaledVector(lean, 0.5), tilt = new THREE.Quaternion().setFromUnitVectors(UP, lean);
    this.torso.position.copy(pel).addScaledVector(lean, -0.01);
    this.torso.quaternion.copy(tilt).multiply(new THREE.Quaternion().setFromAxisAngle(UP, twist));
    this.hips.position.copy(pel).y -= 0.03;
    this.hips.quaternion.setFromAxisAngle(UP, twist * 0.35);
    const head = chest.clone().addScaledVector(lean, 0.27);
    place(this.neck, chest.clone().addScaledVector(lean, 0.05), head);
    this.head.position.copy(head);
    this.head.rotation.set(o.head.pitch || 0, o.head.yaw || 0, 0, 'YXZ');
    [1, -1].forEach((s, i) => {
      const sh = new THREE.Vector3(s * 0.205, 0, 0).applyAxisAngle(UP, twist).applyQuaternion(tilt).add(chest);
      this.arm(this.arms[i], sh, V(o.hands[i]), V(o.elbows[i]));
    });
    this.legs.forEach((L, i) => {
      const s = i ? -1 : 1, f = o.feet[i];
      const hip = pel.clone().add(new THREE.Vector3(s * 0.09, -0.06, 0)), ank = V(f.p).add(new THREE.Vector3(0, 0.085, 0));
      const kn = elbow(hip, ank, THIGH, SHIN, V(o.knees[i])), hem = hip.clone().lerp(kn, this.hem);
      place(L.thigh, hip, kn); place(L.shin, kn, ank); L.knee.position.copy(kn);
      place(L.shorts, hip.clone().add(new THREE.Vector3(0, 0.03, 0)), hem);
      place(L.shortsHem, hip.clone().lerp(kn, this.hem - 0.05), hem);
      place(L.sock, ank.clone().add(new THREE.Vector3(0, -0.02, 0)), ank.clone().lerp(kn, 0.3));
      L.foot.position.copy(ank).y -= 0.085;
      L.foot.rotation.set(f.pitch || 0, f.yaw ?? -s * 0.18, 0);
    });
  }

  dispose() { super.dispose(); this.gripGeo.dispose(); this.openGeo.dispose(); }
}
