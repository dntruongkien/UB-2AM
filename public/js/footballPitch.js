// Sân bóng 3D của Bet Bóng (7xbet): 22 cầu thủ chạy theo diễn biến do server/football.py gửi mỗi giây.
// Server chỉ báo đội nào giữ bóng, bóng ở đâu và tình huống gì; chạy chỗ, chuyền, sút, bay người là do file này diễn.
import * as THREE from 'three';
import { pixelRatio } from './graphics.js';

const HX = 52.5, HZ = 34; // nửa chiều dài, nửa chiều rộng sân (mét)
const GOAL_Z = 4.9, GOAL_H = 3.3;
const SCALE = 1.55; // cầu thủ (và khung thành) to hơn thật để nhìn rõ từ khán đài
const KEEPER_KIT = [0x2fbf5a, 0xd9c21c];
const BALL_R = 0.34;
const ACCEL = 13; // gia tốc cầu thủ (m/s²)
const FADE = 0.2; // giây tối dần / sáng dần khi chuyển cảnh
const OPEN = ['B', 'M', 'A', 'D'];
const SETUP = { G1: 'goalkick', G2: 'goalkick', C1: 'corner', C2: 'corner', C3: 'corner', F1: 'penalty', F2: 'penalty', P: 'penalty', H1: 'goalkick', H2: 'goalkick' };
const MARK = { 1: 9, 4: 8, 2: 10 }; // hậu vệ kèm tiền đạo đối phương
const SKIN = [0xe0ac7e, 0xc98f62, 0xf0c49a];
// Sơ đồ 4-3-3 của đội tấn công về +x
const FORMATION = [
  [-0.96, 0], [-0.60, -0.68], [-0.68, -0.24], [-0.68, 0.24], [-0.60, 0.68],
  [-0.22, 0], [-0.08, -0.46], [-0.08, 0.46], [0.34, -0.64], [0.34, 0.64], [0.42, 0.04],
];

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (t) => t * t * (3 - 2 * t);
const m4 = new THREE.Matrix4(), base = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
const p3 = new THREE.Vector3(), s3 = new THREE.Vector3(), v1 = new THREE.Vector3();

function canvasTexture(w, h, draw) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function grassTexture() {
  const W = 2048, H = 1400, PAD = 6; // mỗi bên chừa 6 m ngoài vạch
  const sx = W / (2 * (HX + PAD)), sz = H / (2 * (HZ + PAD));
  return canvasTexture(W, H, (c) => {
    const X = (x) => (x + HX + PAD) * sx, Z = (z) => (z + HZ + PAD) * sz;
    c.fillStyle = '#24542c'; c.fillRect(0, 0, W, H);
    for (let i = 0; i < 18; i++) {
      c.fillStyle = i % 2 ? '#2c6234' : '#26562d';
      c.fillRect(X(-HX + (i * 105) / 18), 0, (105 / 18) * sx + 1, H);
    }
    for (let i = 0; i < 26000; i++) { // hạt cỏ
      c.fillStyle = i % 2 ? 'rgba(255,255,220,.045)' : 'rgba(0,20,0,.07)';
      c.fillRect(Math.random() * W, Math.random() * H, 2, 5);
    }
    c.strokeStyle = 'rgba(245,250,240,.9)'; c.fillStyle = c.strokeStyle; c.lineWidth = 3.4;
    const box = (x0, z0, x1, z1) => c.strokeRect(X(x0), Z(z0), (x1 - x0) * sx, (z1 - z0) * sz);
    const arc = (x, z, r, a, b) => { c.beginPath(); c.ellipse(X(x), Z(z), r * sx, r * sz, 0, a, b); c.stroke(); };
    const dot = (x, z) => { c.beginPath(); c.arc(X(x), Z(z), 4.5, 0, 7); c.fill(); };
    box(-HX, -HZ, HX, HZ);
    c.beginPath(); c.moveTo(X(0), Z(-HZ)); c.lineTo(X(0), Z(HZ)); c.stroke();
    arc(0, 0, 9.15, 0, 7); dot(0, 0);
    for (const s of [-1, 1]) {
      box(s * HX, -20.16, s * (HX - 16.5), 20.16);
      box(s * HX, -9.16, s * (HX - 5.5), 9.16);
      dot(s * (HX - 11), 0);
      const a = Math.acos(5.5 / 9.15);
      if (s > 0) arc(HX - 11, 0, 9.15, Math.PI - a, Math.PI + a); else arc(-HX + 11, 0, 9.15, -a, a);
      for (const t of [-1, 1]) arc(s * HX, t * HZ, 1, s > 0 ? (t > 0 ? Math.PI : Math.PI / 2) : (t > 0 ? -Math.PI / 2 : 0), s > 0 ? (t > 0 ? Math.PI * 1.5 : Math.PI) : (t > 0 ? 0 : Math.PI / 2));
    }
  });
}

function crowdTexture() {
  return canvasTexture(1024, 256, (c, w, h) => {
    c.fillStyle = '#0b1018'; c.fillRect(0, 0, w, h);
    const tones = ['#4b2020', '#1c3355', '#54503f', '#3a3f49', '#5b4a35', '#2a2f38', '#6b5b52'];
    for (let y = 6; y < h; y += 11) {
      for (let x = (y % 2) * 4; x < w; x += 8) {
        if (Math.random() < 0.13) continue;
        c.fillStyle = tones[Math.floor(Math.random() * tones.length)];
        c.fillRect(x, y + 3, 6, 7);
        c.fillStyle = 'rgba(214,170,134,.7)';
        c.fillRect(x + 1.5, y, 3, 3);
      }
    }
  });
}

/** Màu áo hai đội quá giống nhau thì đội khách mặc màu phụ. */
function kits(teams) {
  const [h, a] = teams.map((t) => ({ shirt: new THREE.Color(t.color), short: new THREE.Color(t.trim) }));
  const d = (x, y) => Math.hypot(x.r - y.r, x.g - y.g, x.b - y.b);
  if (d(h.shirt, a.shirt) < 0.42) [a.shirt, a.short] = [a.short, a.shirt];
  return [h, a];
}

export function kitColors(teams) {
  return kits(teams).map((k) => `#${k.shirt.getHexString()}`);
}

export class FootballPitch {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070b13);
    this.scene.fog = new THREE.Fog(0x070b13, 95, 190);
    this.camera = new THREE.PerspectiveCamera(27, 2, 1, 260);
    this.time = 0;
    this.step = null;
    this.mode = null;
    this.aim = new THREE.Vector3(); // nơi đội cầm bóng muốn đưa bóng tới
    this.focus = new THREE.Vector3(); // vị trí bóng đã làm mượt, đội hình dịch theo
    this.goalDelay = 0; // ms từ lúc sút tới lúc bóng qua vạch, để tỷ số nhảy đúng lúc
    this.onKick = null;
    this._buildStadium();
    this._buildPlayers();
    this._buildBall();
  }

  // ---------------------------------------------------------------- dựng cảnh
  _buildStadium() {
    const { scene } = this;
    scene.add(new THREE.HemisphereLight(0xdfeaff, 0x24402a, 1.5));
    const key = new THREE.DirectionalLight(0xffffff, 1.9);
    key.position.set(-30, 60, 40);
    scene.add(key);
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(320, 240), new THREE.MeshLambertMaterial({ color: 0x141a20 }));
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = -0.06;
    const grass = new THREE.Mesh(new THREE.PlaneGeometry((HX + 6) * 2, (HZ + 6) * 2), new THREE.MeshLambertMaterial({ map: grassTexture() }));
    grass.rotation.x = -Math.PI / 2;
    scene.add(outer, grass);

    // khán đài ba phía, máy quay đứng ở phía còn lại
    const crowd = crowdTexture();
    crowd.wrapS = THREE.RepeatWrapping;
    const stand = (w, x, z, ry) => {
      const tex = crowd.clone();
      tex.repeat.set(w / 52, 1);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 25), new THREE.MeshBasicMaterial({ map: tex }));
      const g = new THREE.Group();
      m.rotation.x = -0.72;
      m.position.set(0, 11.5, -9);
      g.add(m);
      g.position.set(x, 0, z);
      g.rotation.y = ry;
      scene.add(g);
    };
    stand(140, 0, -HZ - 11, 0);
    stand(92, -HX - 13, 0, Math.PI / 2);
    stand(92, HX + 13, 0, -Math.PI / 2);

    // bảng quảng cáo điện tử chạy chữ
    this.boardTex = canvasTexture(2048, 64, (c, w, h) => {
      c.fillStyle = '#16100a'; c.fillRect(0, 0, w, h);
      c.font = '900 42px Georgia, serif'; c.textBaseline = 'middle'; c.textAlign = 'center';
      ['7xbet', 'UB-2AM', 'TÀI XỈU', 'THPT UÔNG BÍ', '7xbet', 'BACCARAT', 'UB-2AM', 'BET BÓNG'].forEach((t, i) => {
        c.fillStyle = i % 2 ? '#e9dcc0' : '#f0b84f';
        c.fillText(t, 128 + i * 256, h / 2 + 2);
      });
    });
    this.boardTex.wrapS = THREE.RepeatWrapping;
    const board = (w, x, z, ry) => {
      const tex = this.boardTex.clone();
      tex.repeat.set(w / 60, 1);
      (this.boards ??= []).push(tex);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.7), new THREE.MeshBasicMaterial({ map: tex }));
      m.position.set(x, 0.85, z);
      m.rotation.y = ry;
      scene.add(m);
    };
    board(108, 0, -HZ - 5, 0);
    board(66, -HX - 6, 0, Math.PI / 2);
    board(66, HX + 6, 0, -Math.PI / 2);

    // khung thành và lưới
    const white = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const netTex = canvasTexture(128, 128, (c) => {
      c.clearRect(0, 0, 128, 128);
      c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 3;
      for (let i = 0; i <= 128; i += 16) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i, 128); c.moveTo(0, i); c.lineTo(128, i); c.stroke(); }
    });
    netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping;
    this.nets = [];
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      const bar = (len, x, y, z, rx) => {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, len, 8), white);
        m.position.set(x, y, z);
        m.rotation.x = rx;
        g.add(m);
      };
      bar(GOAL_H, 0, GOAL_H / 2, -GOAL_Z, 0);
      bar(GOAL_H, 0, GOAL_H / 2, GOAL_Z, 0);
      bar(GOAL_Z * 2, 0, GOAL_H, 0, Math.PI / 2);
      const net = (w, h, rep) => {
        const tex = netTex.clone();
        tex.repeat.set(...rep);
        return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
      };
      const back = net(GOAL_Z * 2, GOAL_H, [5, 2]);
      back.position.set(2, GOAL_H / 2, 0);
      back.rotation.y = Math.PI / 2;
      const top = net(2, GOAL_Z * 2, [1.4, 5]);
      top.position.set(1, GOAL_H, 0);
      top.rotation.x = Math.PI / 2;
      g.add(back, top);
      for (const z of [-GOAL_Z, GOAL_Z]) {
        const sideNet = net(2, GOAL_H, [1.4, 2]);
        sideNet.position.set(1, GOAL_H / 2, z);
        g.add(sideNet);
      }
      g.position.x = s * HX;
      if (s < 0) g.rotation.y = Math.PI;
      scene.add(g);
      this.nets.push(back);
    }
  }

  _buildPlayers() {
    const lam = () => new THREE.MeshLambertMaterial({ color: 0xffffff });
    const inst = (geo, n) => {
      const m = new THREE.InstancedMesh(geo, lam(), n);
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(m);
      return m;
    };
    const torso = new THREE.CylinderGeometry(0.23, 0.17, 0.56, 10);
    torso.scale(1, 1, 0.66);
    const hips = new THREE.CylinderGeometry(0.19, 0.22, 0.26, 10);
    hips.scale(1, 1, 0.74);
    const limb = (r0, r1, len) => { const g = new THREE.CylinderGeometry(r0, r1, len, 7); g.translate(0, -len / 2, 0); return g; };
    const hair = new THREE.SphereGeometry(0.128, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.52);
    this.parts = {
      torso: inst(torso, 22), hips: inst(hips, 22), head: inst(new THREE.SphereGeometry(0.118, 12, 9), 22), hair: inst(hair, 22),
      thigh: inst(limb(0.095, 0.072, 0.42), 44), shin: inst(limb(0.074, 0.05, 0.44), 44), arm: inst(limb(0.062, 0.045, 0.52), 44),
      foot: inst(new THREE.BoxGeometry(0.1, 0.07, 0.25), 44),
    };
    const blob = new THREE.InstancedMesh(new THREE.CircleGeometry(0.42, 14), new THREE.MeshBasicMaterial({ color: 0x04140a, transparent: true, opacity: 0.42, depthWrite: false }), 23);
    blob.frustumCulled = false;
    this.scene.add(blob);
    this.parts.blob = blob;
    // vòng sáng dưới chân người giữ bóng
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.08, 28), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.8, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.04;
    this.scene.add(this.ring);
    this.players = [];
    for (let i = 0; i < 22; i++) {
      const side = i < 11 ? 0 : 1, n = i % 11, f = FORMATION[n], dir = side ? -1 : 1;
      this.players.push({
        side, n, dir, keeper: n === 0, fx: f[0], fz: f[1] * dir, x: f[0] * dir * HX * 0.5, z: f[1] * dir * HZ, vx: 0, vz: 0,
        yaw: side ? -Math.PI / 2 : Math.PI / 2, phase: Math.random() * 6, seed: Math.random() * 100, cheer: 0, dive: 0, diveDir: 1, kick: 0, fall: 0, stun: 0, pace: 0, speed: 0, ox: 0, oz: 0, tx: 0, tz: 0,
      });
    }
  }

  _buildBall() {
    const tex = canvasTexture(128, 64, (c, w, h) => {
      c.fillStyle = '#fbfbf6'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#1b1d22';
      for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) { c.beginPath(); c.arc(12 + i * 26 + (j % 2) * 13, 10 + j * 22, 6, 0, 7); c.fill(); }
    });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 16, 12), new THREE.MeshLambertMaterial({ map: tex, emissive: 0x333333 }));
    this.scene.add(this.ball);
    this.ballPos = new THREE.Vector3(0, BALL_R, 0);
    this.holder = null; // người đang có bóng
    this.flight = null; // đường chuyền đang bay tới một cầu thủ
    this.loose = null; // bóng đi theo đường định sẵn: sút, bật ra, ra ngoài
    this.setup = null; // bóng chết: giao bóng, phạt góc, phát bóng, phạt đền
    this.fade = null;
    this.shooter = null;
  }

  // ---------------------------------------------------------------- diễn biến từ server
  setTeams(teams) {
    const kit = kits(teams), c = new THREE.Color();
    this.players.forEach((p, i) => {
      const k = kit[p.side], P = this.parts, skin = c.clone().setHex(SKIN[Math.floor(p.seed) % 3]);
      const shirt = p.keeper ? c.clone().setHex(KEEPER_KIT[p.side]) : k.shirt;
      const shorts = p.keeper ? c.clone().setHex(0x1c1f26) : k.short;
      P.torso.setColorAt(i, shirt);
      P.hips.setColorAt(i, shorts);
      P.head.setColorAt(i, skin);
      P.hair.setColorAt(i, c.clone().setHex([0x17120f, 0x2b1c12, 0x0d0d10][Math.floor(p.seed * 3) % 3]));
      for (const j of [i * 2, i * 2 + 1]) {
        P.thigh.setColorAt(j, skin);
        P.shin.setColorAt(j, shirt);
        P.arm.setColorAt(j, skin);
        P.foot.setColorAt(j, c.clone().setHex(0x14151a));
      }
    });
    for (const m of Object.values(this.parts)) if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }

  /** Nhận trạng thái mới mỗi giây. snap = true khi vừa vào xem giữa chừng: xếp người và bóng vào chỗ luôn.
   *  Server chỉ cho biết đội nào cầm bóng, ở tuyến nào và tình huống gì; đường bóng do _direct() diễn liền mạch. */
  sync(st, snap) {
    if (this.matchNo !== st.no) {
      this.matchNo = st.no;
      this.setTeams(st.teams);
    }
    const key = `${st.no}:${st.phase}:${st.t}`;
    if (key === this.step) return;
    const prev = this.mode;
    this.step = key;
    this.goalDelay = 0;
    const { side, kind, ball, fx } = st.play;
    const live = st.phase === 'h1' || st.phase === 'h2';
    const m = this.mode = {
      live, side, kind, phase: st.phase, red: st.stats.red, over: st.phase === 'ft',
      winner: st.score[0] > st.score[1] ? 0 : st.score[1] > st.score[0] ? 1 : -1,
    };
    this.aim.set(ball[0] * (HX - 0.6), 0, ball[1] * (HZ - 0.6));
    if (snap || !prev) {
      this.fade = null;
      this._place(OPEN.includes(kind) || kind === 'S' ? 'open' : SETUP[kind] || 'kickoff');
      return;
    }
    if (!live) {
      if (prev.live && m.over) this._release(); // hết trận: bóng lăn tự do, không ai đá nữa
      else if (prev.phase !== st.phase) this._cut('kickoff', prev.live ? 1.2 : 0);
      return;
    }
    if (fx) this._shoot(fx);
    else if (kind === 'C1') this._deflect(); // hậu vệ chặn quả tạt, bóng đi hết biên ngang
    if (kind === 'F1') this._foul();
    if (kind === 'K5') this._cut('kickoff');
    if (kind === 'C2') this._cut('corner');
    if (kind === 'G2') this._cut('goalkick');
    if (kind === 'F2') this._cut('penalty');
    if (kind === 'C3') this._cross();
  }

  // ---------------------------------------------------------------- điều khiển bóng
  /** Chuyển cảnh như truyền hình: tối nhanh, xếp lại đội hình, sáng lên. */
  _cut(setup, delay = 0) {
    this.fade = { t: -delay, setup };
  }

  /** Xếp cầu thủ và bóng vào chỗ cho một tình huống, dùng khi màn hình đang tối hoặc vừa vào xem. */
  _place(setup) {
    const m = this.mode, dir = m.side ? -1 : 1, keeper = this.players[m.side * 11];
    this.setup = setup === 'open' ? null : setup;
    this.flight = null;
    this.loose = null;
    this.holder = null;
    this.shooter = null;
    for (const p of this.players) { p.cheer = p.dive = p.kick = p.fall = 0; p.hold = false; }
    const spot = { kickoff: [0, 0], goalkick: [-dir * (HX - 6), 5], corner: [this.aim.x, this.aim.z], penalty: [dir * (HX - 11), 0] }[setup];
    if (setup === 'open') { this.ballPos.set(this.aim.x, BALL_R, this.aim.z); } else this.ballPos.set(spot[0], BALL_R, spot[1]);
    this.focus.copy(this.ballPos);
    this._think(0);
    for (const p of this.players) {
      p.x = p.tx; p.z = p.tz; p.vx = p.vz = p.speed = 0;
      p.yaw = Math.atan2(this.ballPos.x - p.x, this.ballPos.z - p.z);
    }
    if (setup === 'open') {
      this.holder = this._nearest(m.side, this.ballPos);
      this.holder.x = this.ballPos.x - dir * 0.9;
      this.holder.z = this.ballPos.z;
    } else if (setup === 'goalkick') this.holder = keeper;
    this._resetHold();
    this._snapCamera();
  }

  _nearest(side, pos, skip = null, keeperToo = false) {
    let best = null, bd = 1e9;
    for (const p of this.players) {
      if (p.side !== side || p === skip || p.off || (p.keeper && !keeperToo)) continue;
      const d = Math.hypot(p.x - pos.x, p.z - pos.z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  _resetHold() {
    this.held = 0;
    this.holdFor = 1.1 + Math.random() * 1.6;
  }

  /** Bóng bay hoặc lăn từ chỗ hiện tại tới chân một cầu thủ; điểm rơi bám theo người nhận nên không bao giờ giật. */
  _passTo(to, { power = 1, loft = null } = {}) {
    const from = this.ballPos.clone(), kicker = this.holder;
    const d0 = Math.hypot(to.x - from.x, to.z - from.z), speed = clamp(12 + d0 * 0.36, 13, 25) * power, dur = clamp(d0 / speed, 0.3, 1.9);
    const at = new THREE.Vector3(clamp(to.x + to.vx * dur * 0.7, -HX + 1.5, HX - 1.5), 0, clamp(to.z + to.vz * dur * 0.7, -HZ + 1.5, HZ - 1.5));
    this.flight = { from, at, to, t: 0, dur, arc: loft ?? (d0 > 27 ? d0 * 0.12 : 0) };
    if (kicker) {
      kicker.kick = 1;
      kicker.hold = false;
      this.lastKicker = kicker;
    }
    this.holder = null;
    this.setup = null;
    this.onKick?.(0.25 + Math.min(0.35, d0 / 90));
  }

  /** Chọn đồng đội để chuyền: gần hướng cần đưa bóng tới, đường chuyền không bị đối phương chắn. */
  _pickMate(from, maxDist = 38) {
    let best = null, bc = 1e9;
    for (const p of this.players) {
      if (p.side !== from.side || p === from || p.keeper || p.off) continue;
      const dx = p.x - from.x, dz = p.z - from.z, d = Math.hypot(dx, dz);
      if (d < 6 || d > maxDist) continue;
      let cost = Math.hypot(p.x - this.aim.x, (p.z - this.aim.z) * 0.8) + d * 0.3 + (p === this.lastKicker ? 9 : 0) + Math.random() * 5;
      for (const o of this.players) {
        if (o.side === from.side) continue;
        const k = clamp(((o.x - from.x) * dx + (o.z - from.z) * dz) / (d * d), 0, 1.05);
        const gap = Math.hypot(from.x + dx * k - o.x, from.z + dz * k - o.z);
        if (gap < 3 && k > 0.12) cost += (3 - gap) * 7;
      }
      if (cost < bc) { bc = cost; best = p; }
    }
    return best;
  }

  /** Quyết định của người đang có bóng, chạy mỗi khung hình. */
  _direct(dt) {
    const m = this.mode;
    if (!m.live || this.fade || this.loose) return;
    const open = OPEN.includes(m.kind) || m.kind === 'S';
    if (this.flight) {
      // mất bóng khi bóng đang bay: đối thủ gần điểm rơi nhất băng ra cắt đường chuyền
      if (open && this.flight.to.side !== m.side && !this.flight.cut) {
        this.flight.cut = true;
        this.flight.to = this._nearest(m.side, this.flight.at);
      }
      return;
    }
    if (!open) return;
    const h = this.holder;
    if (!h) { // sau giao bóng, bóng bật ra: người gần nhất của đội có bóng tới lấy
      const p = this._nearest(m.side, this.ballPos);
      if (this.setup === 'kickoff') { // giao bóng: chuyền về cho tiền vệ
        this.holder = p;
        this._passTo(this.players[m.side * 11 + 5]);
      } else if (Math.hypot(p.x - this.ballPos.x, p.z - this.ballPos.z) < 1.9) this._collect(p);
      return;
    }
    if (h.side !== m.side) {
      if (h.keeper) { this._passTo(this._nearest(m.side, this.ballPos)); return; }
      // cướp bóng: hậu vệ đang áp sát thì xoạc lấy, còn ở xa thì thành đường chuyền hỏng
      const thief = this._nearest(m.side, this.ballPos);
      const d = Math.hypot(thief.x - this.ballPos.x, thief.z - this.ballPos.z);
      if (d < 3.2) this._collect(thief);
      else this._passTo(thief, { power: 0.85 });
      return;
    }
    this.held += dt;
    if (h.keeper) { // thủ môn phát bóng lên cho tuyến dưới
      if (this.held > 0.5) {
        const mate = this._pickMate(h, 60);
        if (mate) this._passTo(mate);
      }
      return;
    }
    if (m.kind === 'S') return; // chuẩn bị dứt điểm
    const gap = (this.aim.x - h.x) * h.dir; // còn phải đưa bóng lên bao xa
    if (this.held > this.holdFor || (this.held > 0.4 && gap > 12)) {
      const mate = this._pickMate(h);
      if (mate) this._passTo(mate);
      else this._resetHold();
    }
  }

  /** Bóng về chân một người ở ngay gần. */
  _collect(p) {
    if (this.holder) { this.holder.hold = false; this.holder.stun = 0.7; }
    this.holder = p;
    this._resetHold();
  }

  _release() {
    this.holder = null;
    this.flight = null;
  }

  /** Cú sút vừa có kết quả: bóng đi về khung thành, thủ môn đổ người, rồi diễn tiếp theo loại kết quả. */
  _shoot({ type, side }) {
    const s = side ? -1 : 1, b = this.ballPos, gk = this.players[side ? 0 : 11], dist = Math.hypot(s * HX - b.x, b.z);
    const shooter = this.holder?.side === side ? this.holder : this.flight?.to.side === side ? this.flight.to : this._nearest(side, b);
    const sign = Math.random() < 0.5 ? -1 : 1, dur = clamp(dist / 32, 0.34, 1.1);
    const z = { goal: sign * (2 + Math.random() * 2.2), save: gk.z + sign * (0.6 + Math.random() * 1.7), corner: sign * (2.6 + Math.random() * 1.6), post: sign * GOAL_Z, off: sign * (GOAL_Z + 1.4 + Math.random() * 3.4) }[type];
    const x = { goal: s * (HX + 1.4), save: gk.x - s * 0.5, corner: s * (HX - 0.9), post: s * HX, off: s * (HX + 7) }[type];
    const y = { goal: 0.5 + Math.random() * 2, save: 1.3, corner: 1.6, post: 1.4, off: 1.6 + Math.random() * 2.6 }[type];
    const path = [{ to: new THREE.Vector3(x, y, z), dur: type === 'off' ? dur * 1.25 : dur, arc: 0.35 }];
    if (type === 'goal') path.push({ to: new THREE.Vector3(s * (HX + 1.2), BALL_R, z * 0.96), dur: 0.55, arc: 0 });
    if (type === 'corner') path.push({ to: new THREE.Vector3(s * (HX + 6), 0.8, sign * (GOAL_Z + 9)), dur: 0.75, arc: 1.4, ease: true });
    if (type === 'post') path.push({ to: new THREE.Vector3(s * (HX - 14), BALL_R, sign * 11), dur: 0.95, arc: 0.8, ease: true });
    this.flight = null;
    this.holder = null;
    this.setup = null;
    this.loose = { path, then: type === 'save' ? gk : null };
    this.goalDelay = type === 'goal' ? dur * 1000 : 0;
    shooter.kick = 1;
    this.shooter = shooter;
    shooter.stun = 0.35;
    gk.dive = 1;
    gk.diveDir = Math.sign(z - gk.z) || 1;
    gk.diveReach = type === 'goal' ? 1.2 : type === 'save' ? clamp(Math.abs(z - gk.z), 0.2, 2.6) : clamp(Math.abs(z - gk.z), 0.8, 2.6);
    this.netShake = type === 'goal' ? { i: side ? 0 : 1, t: -dur } : null;
    this.onKick?.(1);
  }

  /** Hậu vệ chạm bóng đi hết biên ngang. */
  _deflect() {
    const s = Math.sign(this.aim.x), z = this.ballPos.z, out = Math.sign(this.aim.z) * clamp(Math.abs(z) + 6, GOAL_Z + 6, 28); // luôn đi ngoài khung thành
    this.flight = null;
    if (this.holder) this.holder.kick = 1;
    this.holder = null;
    this.loose = { path: [{ to: new THREE.Vector3(s * (HX + 4), 0.7, out), dur: 0.85, arc: 1.2, ease: true }], then: null };
    this.onKick?.(0.6);
  }

  _foul() {
    const h = this.holder || this._nearest(this.mode.side, this.ballPos);
    h.fall = 1;
    this.flight = null;
    this.holder = null;
    this.loose = { path: [{ to: new THREE.Vector3(this.ballPos.x + h.dir * 2.5, BALL_R, this.ballPos.z + 1), dur: 0.8, arc: 0, ease: true }], then: null };
  }

  /** Đá phạt góc: bóng treo vào giữa vòng cấm. */
  _cross() {
    const m = this.mode, dir = m.side ? -1 : 1, taker = this._nearest(m.side, this.ballPos);
    const mark = { x: dir * (HX - 9), z: -Math.sign(this.ballPos.z) * 2 };
    this.holder = taker;
    this._passTo(this._nearest(m.side, mark, taker), { loft: 5.5, power: 0.95 });
  }

  // ---------------------------------------------------------------- chạy chỗ
  /** Tính chỗ muốn đứng của từng cầu thủ. Đội hình bám theo this.focus (bóng đã làm mượt) nên cả khối dịch chuyển êm. */
  _think(dt) {
    const m = this.mode, f = this.focus, setup = this.setup;
    // vừa có bàn thắng thì đội thủng lưới được giao bóng
    const own = setup === 'kickoff' && m.kind[0] === 'K' ? 1 - m.side : m.side;
    const cheer = m.live && /^K[1-4]$/.test(m.kind) && !this.loose?.path.length;
    for (const p of this.players) {
      p.boost = 1;
      p.rush = false;
      p.cheer = 0;
      p.off = m.red[p.side] > 0 && p.n === 6;
      p.wait = (p.wait ?? 0) - dt;
      if (p.wait <= 0) { // thỉnh thoảng đổi ý chạy sang khoảng trống khác
        p.wait = 2.5 + Math.random() * 3;
        p.ox = (Math.random() - 0.5) * 7;
        p.oz = (Math.random() - 0.5) * 7;
      }
      if (p.off) { p.tx = 6 * p.dir; p.tz = -HZ - 16; continue; } // thẻ đỏ: đi khuất sau bảng quảng cáo
      if (p.keeper) {
        const near = clamp((-p.dir * f.x) / HX, 0, 1); // bóng càng gần khung thành mình thì càng lùi về vạch
        p.tx = -p.dir * (HX - 1.4 - (1 - near) * 8);
        p.tz = clamp(f.z * 0.12, -2.8, 2.8);
        if (setup === 'penalty' && p.side !== own) { p.tx = -p.dir * (HX - 0.3); p.tz = 0; }
        if (setup === 'goalkick' && p.side === own) { p.tx = -p.dir * (HX - 4.2); p.tz = 5.6; }
      } else if (m.over) {
        const a = p.n * 0.63;
        if (p.side === m.winner) { p.tx = Math.cos(a) * 5.5; p.tz = 5 + Math.sin(a) * 5.5; p.cheer = Math.hypot(p.x - p.tx, p.z - p.tz) < 3 ? 1 : 0; } else { p.tx = p.x; p.tz = p.z; }
      } else if (setup === 'kickoff' || !m.live) {
        p.tx = p.dir * Math.min(-1.5, p.fx * HX * 0.62 - 6);
        p.tz = p.fz * HZ * 0.74;
        if (p.n === 10) { p.tx = p.side === own ? -p.dir * 0.8 : -p.dir * 10.5; p.tz = p.side === own ? 0.3 : 0; }
      } else if (setup === 'penalty') {
        p.tx = (own ? -1 : 1) * (HX - 19 - (p.n % 4) * 1.8);
        p.tz = (p.n - 5.5) * 3.4 + (p.side ? 1.5 : 0);
        if (p.side === own && p.n === 10) { p.tx = this.ballPos.x - p.dir * (m.kind === 'P' ? 1 : 4); p.tz = m.kind === 'P' ? 0 : 0.9; }
      } else if (setup === 'corner') {
        const s = Math.sign(this.ballPos.x), box = p.side === own ? [10, 9, 8, 2, 3, 7] : [1, 2, 3, 4, 5, 7, 6, 10];
        const i = box.indexOf(p.n);
        if (p.side === own && p.n === 5) { p.tx = this.ballPos.x - s * 0.3; p.tz = this.ballPos.z + Math.sign(this.ballPos.z) * 0.9; }
        else if (i >= 0) { p.tx = s * (HX - 5 - ((i * 5) % 11) - (p.side === own ? 1.2 : 0)); p.tz = ((i * 4.1 + p.side * 1.7) % 15) - 7.5; }
        else { p.tx = s * (HX - 27 - p.n); p.tz = p.fz * HZ * 0.6; }
      } else if (cheer && p.side === own) {
        // người ghi bàn chạy ra góc sân, đồng đội đuổi theo ôm
        const cx = p.dir * (HX - 8), a = p.n * 0.63, lead = p === this.shooter;
        p.tx = cx + (lead ? 0 : Math.cos(a) * 2.6) - (p.n < 5 && !lead ? p.dir * 12 : 0);
        p.tz = 24 + (lead ? 0 : Math.sin(a) * 2.6 - 1);
        p.cheer = 1;
        p.boost = lead ? 1.1 : 1;
      } else if (cheer) {
        p.tx = p.x - p.dir * 2;
        p.tz = p.z;
        p.boost = 0.25;
      } else {
        const attack = p.side === own, deep = p.dir * f.x; // dương: bóng ở phần sân đối phương
        let x = p.fx * HX * 0.58 + deep * 0.56 + (attack ? 6 : -4), z = p.fz * HZ * (attack ? 0.86 : 0.66) + f.z * (attack ? 0.16 : 0.34);
        if (attack && p.n >= 8) x += 5; // tiền đạo lao lên sau lưng hậu vệ
        x = Math.min(x, attack ? Math.max(deep + 14, 8) : 30);
        p.tx = p.dir * clamp(x, -HX + 8, HX - 6) + p.ox;
        p.tz = clamp(z + p.oz, -HZ + 2, HZ - 2);
        const mark = !attack && MARK[p.n] !== undefined ? this.players[own * 11 + MARK[p.n]] : null;
        if (mark) { // hậu vệ kèm người, luôn đứng giữa đối thủ và khung thành
          p.tx += (mark.x - p.dir * 2.5 - p.tx) * 0.45;
          p.tz += (mark.z - p.tz) * 0.55;
        }
      }
    }
    // giữ khoảng cách để cầu thủ không chồng lên nhau
    if (!setup && m.live && !cheer) {
      for (let i = 0; i < 22; i++) for (let j = i + 1; j < 22; j++) {
        const a = this.players[i], b = this.players[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
        if (d > 2.6 || d < 1e-3) continue;
        const k = ((2.6 - d) / d) * 0.9;
        a.tx -= dx * k; a.tz -= dz * k; b.tx += dx * k; b.tz += dz * k;
      }
    }
    if (m.live && !this.fade && !cheer) this._ballRoles(own);
  }

  /** Người có bóng, người sắp nhận bóng và người áp sát được ưu tiên hơn vị trí đội hình. */
  _ballRoles(own) {
    const m = this.mode, h = this.holder, b = this.ballPos;
    if (this.flight) {
      const r = this.flight.to;
      r.tx = this.flight.at.x;
      r.tz = this.flight.at.z;
      r.boost = 1.45;
      r.rush = true;
    }
    if (!h && !this.flight && !this.setup && OPEN.includes(m.kind)) { // bóng bật ra: người gần nhất lao tới điểm rơi
      const at = this.loose?.path.at(-1)?.to || b, p = this._nearest(own, at);
      p.tx = at.x;
      p.tz = at.z;
      p.boost = 1.4;
      p.rush = true;
    }
    if (h && !h.keeper && !this.setup) {
      // dắt bóng về phía cần tới, lượn nhẹ; sắp sút thì hướng vào khung thành
      const shoot = m.kind === 'S' && h.side === own, tx = shoot ? h.dir * HX : this.aim.x + h.dir * 9, tz = shoot ? 0 : this.aim.z;
      const dx = tx - h.x, dz = tz - h.z, d = Math.hypot(dx, dz) || 1, run = Math.min(d, 5);
      h.tx = h.dir * Math.min(h.dir * (h.x + (dx / d) * run), HX - (Math.abs(h.z) < 14 ? 10 : 4)); // không dắt bóng vào sát thủ môn
      h.tz = clamp(h.z + (dz / d) * run, -HZ + 1.5, HZ - 1.5);
      h.boost = shoot ? 0.7 : (this.aim.x - h.x) * h.dir > 12 ? 1.05 : 0.82; // bóng cần lên nhanh thì dắt hết tốc lực
    }
    if (this.setup && this.setup !== 'kickoff') return;
    const ball = this.flight ? this.flight.at : b, chaser = this.setup ? null : this._nearest(1 - own, ball);
    if (chaser && chaser !== h && this.flight?.to !== chaser) {
      chaser.tx = ball.x - chaser.dir * 1.7;
      chaser.tz = ball.z + (chaser.z > ball.z ? 0.7 : -0.7);
      chaser.boost = 1.12;
    }
  }

  // ---------------------------------------------------------------- mỗi khung hình
  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    const dpr = pixelRatio(1.75);
    if (!w || !h || (this.w === w && this.h === h && this.dpr === dpr)) return;
    this.w = w; this.h = h; this.dpr = dpr;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render(dt) {
    this.resize();
    if (!this.w || !this.mode) return;
    // khung hình đến chậm thì chia nhỏ bước tính để chuyển động vẫn êm
    for (let left = dt; left > 1e-6; left -= 1 / 60) this._advance(Math.min(left, 1 / 60));
    this._posePlayers();
    this._aimCamera();
    for (const t of this.boards) t.offset.x = (this.time * 0.012) % 1;
    this.renderer.render(this.scene, this.camera);
  }

  _advance(dt) {
    this.time += dt;
    this._runFade(dt);
    this._direct(dt);
    this._think(dt);
    this._movePlayers(dt);
    this._moveBall(dt);
    this._moveCamera(dt);
    if (this.netShake) {
      const n = this.netShake, back = this.nets[n.i];
      n.t += dt;
      back.position.x = 2 + (n.t > 0 ? Math.sin(n.t * 16) * Math.exp(-n.t * 3.2) * 0.5 : 0);
      if (n.t > 2) this.netShake = null;
    }
  }

  _runFade(dt) {
    const f = this.fade;
    if (!f) return;
    f.t += dt;
    if (f.t >= FADE && !f.done) { f.done = true; this._place(f.setup); }
    const dark = f.t <= 0 ? 0 : f.t < FADE ? f.t / FADE : clamp(1 - (f.t - FADE - 0.05) / FADE, 0, 1);
    this.canvas.style.opacity = String(1 - dark);
    if (f.done && dark === 0) this.fade = null;
  }

  _movePlayers(dt) {
    for (const p of this.players) {
      if (p.stun > 0) p.stun -= dt;
      const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz);
      // xa thì chạy nước rút, gần thì chậm dần; đứng sát chỗ thì thôi, không nhích qua nhích lại
      const max = p.fall > 0.15 || p.dive > 0.1 ? 0 : (p.stun > 0 ? 2.2 : 8.2) * p.boost;
      const want = d < 0.5 ? 0 : Math.min(max, (d - 0.3) * (p.rush ? 5 : 1.15));
      const ax = (d ? dx / d : 0) * want - p.vx, az = (d ? dz / d : 0) * want - p.vz, a = Math.hypot(ax, az);
      const step = Math.min(1, (ACCEL * dt) / (a || 1), dt * 5); // có đà: tăng tốc, đổi hướng từ từ
      p.vx += ax * Math.max(step, Math.min(1, dt * 1.5));
      p.vz += az * Math.max(step, Math.min(1, dt * 1.5));
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.speed = Math.hypot(p.vx, p.vz);
      p.pace += (p.speed - p.pace) * (1 - Math.exp(-dt * 7));
      const face = p.speed > 1.6 && !(p.keeper && p.speed < 4.5) ? Math.atan2(p.vx, p.vz) : Math.atan2(this.ballPos.x - p.x, this.ballPos.z - p.z);
      let dy = face - p.yaw;
      dy -= Math.round(dy / (Math.PI * 2)) * Math.PI * 2;
      p.yaw += clamp(dy * (1 - Math.exp(-dt * 7)), -9 * dt, 9 * dt);
      p.phase += dt * p.speed * 1.35; // bước chân khớp quãng đường nên không trượt
      if (p.dive > 0) p.dive = Math.max(0, p.dive - dt * 0.62);
      if (p.kick > 0) p.kick = Math.max(0, p.kick - dt * 2.8);
      if (p.fall > 0) p.fall = Math.max(0, p.fall - dt * 0.45);
    }
  }

  _moveBall(dt) {
    const b = this.ballPos, px = b.x, pz = b.z;
    if (this.loose) {
      const seg = this.loose.path[0];
      if (seg) {
        seg.from ??= b.clone();
        seg.t = Math.min(1, (seg.t || 0) + dt / seg.dur);
        const k = seg.ease ? 1 - (1 - seg.t) ** 2 : seg.t;
        b.lerpVectors(seg.from, seg.to, k);
        b.y += Math.sin(k * Math.PI) * seg.arc;
        if (seg.t >= 1) this.loose.path.shift();
      } else {
        const gk = this.loose.then;
        if (gk) { gk.hold = true; this.holder = gk; this._resetHold(); }
        if (gk || !/^[KCGF]/.test(this.mode.kind)) this.loose = null;
      }
    } else if (this.flight) {
      const f = this.flight, r = f.to;
      f.t += dt / f.dur;
      // điểm rơi trượt dần về chân người nhận
      const k = 1 - Math.exp(-dt * (1.5 + f.t * 5));
      f.at.x += (r.x + Math.sin(r.yaw) * 0.8 - f.at.x) * k;
      f.at.z += (r.z + Math.cos(r.yaw) * 0.8 - f.at.z) * k;
      const t = Math.min(1, f.t), e1 = f.arc ? t : t * (1.45 - 0.45 * t); // bóng sệt lăn chậm dần
      v1.set(f.from.x + (f.at.x - f.from.x) * e1, 0, f.from.z + (f.at.z - f.from.z) * e1);
      b.set(v1.x, BALL_R + Math.sin(t * Math.PI) * f.arc, v1.z);
      if (f.t >= 1) {
        this.flight = null;
        this.holder = r;
        this._resetHold();
      }
    } else if (this.holder) {
      const h = this.holder;
      if (h.hold) { // thủ môn ôm bóng trước ngực
        v1.set(h.x + Math.sin(h.yaw) * 0.6, 1.75, h.z + Math.cos(h.yaw) * 0.6);
      } else if (this.setup) v1.copy(b);
      else {
        const reach = 0.75 + h.pace * 0.07 + Math.sin(h.phase * 2) * 0.1 * Math.min(1, h.pace / 4);
        v1.set(h.x + Math.sin(h.yaw) * reach, BALL_R, h.z + Math.cos(h.yaw) * reach);
      }
      const k = 1 - Math.exp(-dt * 11), dx = (v1.x - b.x) * k, dz = (v1.z - b.z) * k, lim = Math.min(1, (17 * dt) / (Math.hypot(dx, dz) || 1));
      b.x += dx * lim;
      b.z += dz * lim;
      b.y += (v1.y - b.y) * k;
    } else b.y += (BALL_R - b.y) * (1 - Math.exp(-dt * 8));
    this.ball.position.copy(b);
    // lăn theo đúng quãng đường và hướng đi
    const mx = b.x - px, mz = b.z - pz, dist = Math.hypot(mx, mz);
    if (dist > 1e-4) this.ball.quaternion.premultiply(q.setFromAxisAngle(s3.set(mz / dist, 0, -mx / dist), dist / BALL_R));
    // tâm đội hình đi theo bóng nhưng trễ và êm
    const k = 1 - Math.exp(-dt * 1.4), lead = this.setup || !this.mode.live ? 0 : 0.4; // chạy đón trước hướng bóng sắp tới
    this.focus.x += (clamp(b.x + (this.aim.x - b.x) * lead, -HX, HX) - this.focus.x) * k;
    this.focus.z += (clamp(b.z + (this.aim.z - b.z) * lead, -HZ, HZ) - this.focus.z) * k;
    const c = this.holder && !this.holder.keeper && this.mode.live ? this.holder : null;
    const ring = this.ring.material;
    ring.opacity += ((c && !this.setup ? 0.7 : 0) - ring.opacity) * (1 - Math.exp(-dt * 9));
    this.ring.visible = ring.opacity > 0.03;
    if (c) { this.ring.position.x = c.x; this.ring.position.z = c.z; }
  }

  _posePlayers() {
    const P = this.parts;
    const put = (mesh, i, x, y, z, rx, rz = 0, ry = 0) => {
      m4.compose(p3.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), s3.set(1, 1, 1)).premultiply(base);
      mesh.setMatrixAt(i, m4);
    };
    this.players.forEach((p, i) => {
      const run = clamp(p.pace / 8, 0, 1), sw = Math.sin(p.phase), amp = Math.min(1, p.pace / 1.5) * (0.22 + run * 0.8);
      const hop = p.cheer ? Math.abs(Math.sin(this.time * 7 + p.seed)) * 0.22 : Math.abs(Math.cos(p.phase)) * 0.05 * run;
      // thủ môn đổ người: nghiêng cả thân rồi đứng dậy
      let tilt = 0, dz = 0, lift = 0;
      if (p.dive > 0) {
        const t = 1 - p.dive, k = t < 0.32 ? smooth(t / 0.32) : t > 0.72 ? smooth((1 - t) / 0.28) : 1;
        tilt = k * 1.35 * p.diveDir;
        dz = k * (p.diveReach || 1) * p.diveDir * 0.55;
        lift = Math.sin(clamp(t / 0.5, 0, 1) * Math.PI) * 0.45;
      }
      const down = p.fall > 0 ? smooth(clamp(Math.min((1 - p.fall) / 0.16, p.fall / 0.2), 0, 1)) : 0; // bị phạm lỗi: ngã sấp rồi đứng dậy
      base.compose(p3.set(p.x, hop + lift, p.z + dz), q.setFromEuler(e.set(tilt, 0, 0)), s3.setScalar(SCALE));
      m4.makeRotationFromEuler(e.set(run * 0.2 + down * 1.4, p.yaw, 0, 'YXZ'));
      e.order = 'XYZ';
      base.multiply(m4);
      put(P.torso, i, 0, 1.2, 0, 0);
      put(P.hips, i, 0, 0.86, 0, 0);
      put(P.head, i, 0, 1.63, 0.01, 0);
      put(P.hair, i, 0, 1.65, -0.012, -0.25);
      for (let s = 0; s < 2; s++) {
        const j = i * 2 + s, sx = s ? 0.1 : -0.1, w = s ? sw : -sw;
        let hip = -w * amp * 0.85, knee = Math.max(0, (s ? Math.cos(p.phase) : -Math.cos(p.phase))) * amp * 1.25 + 0.08;
        if (p.kick && s) { hip = -1.25 * Math.sin(p.kick * Math.PI) + 0.5 * p.kick; knee = 0.2; }
        put(P.thigh, j, sx, 0.82, 0, hip);
        // gối và bàn chân nối theo đùi
        const ky = 0.82 - Math.cos(hip) * 0.42, kz = -Math.sin(hip) * 0.42, a = hip + knee;
        put(P.shin, j, sx, ky, kz, a);
        put(P.foot, j, sx, ky - Math.cos(a) * 0.45, kz - Math.sin(a) * 0.45 + 0.06, a * 0.6);
        const up = p.hold ? -1.15 : p.cheer ? -2.7 + Math.sin(this.time * 9 + p.seed + s) * 0.25 : p.dive > 0.2 ? -2.8 : w * amp * 0.9 - run * 0.25;
        put(P.arm, j, s ? 0.255 : -0.255, 1.43, 0, up, (s ? 1 : -1) * (p.hold ? -0.25 : p.cheer ? 0.35 : 0.2));
      }
      m4.compose(p3.set(p.x, 0.03, p.z + dz), q.setFromEuler(e.set(-Math.PI / 2, 0, 0)), s3.setScalar(SCALE * (1 - hop)));
      P.blob.setMatrixAt(i, m4);
    });
    const b = this.ballPos;
    m4.compose(p3.set(b.x, 0.035, b.z), q.setFromEuler(e.set(-Math.PI / 2, 0, 0)), s3.setScalar(0.95));
    P.blob.setMatrixAt(22, m4);
    for (const m of Object.values(P)) m.instanceMatrix.needsUpdate = true;
  }

  /** Máy quay truyền hình: lò xo tắt dần đi theo bóng, không giật theo từng đường chuyền. */
  _camGoal() {
    const b = this.ballPos, m = this.mode, deep = clamp(Math.abs(b.x) / HX, 0, 1);
    const narrow = clamp(1.75 / this.camera.aspect, 1, 1.9); // điện thoại dọc: lùi ra để vẫn thấy đủ người
    const party = m.live && /^K[1-4]$/.test(m.kind) && this.shooter && !this.loose?.path.length;
    const at = party ? this.shooter : b;
    // phạt góc: lùi ra để thấy cả người đá lẫn vòng cấm
    if (m.live && this.setup === 'corner') return [clamp(b.x * 0.8, -42, 42), b.z > 0 ? 17 : -5, 76 * narrow];
    return [clamp(at.x * 0.88, -45, 45), clamp(at.z * 0.45, -13, 13) + 1, (party ? 42 : 66 - deep * deep * 15) * narrow];
  }

  _snapCamera() {
    this.cam = this._camGoal().map((x) => ({ x, v: 0 }));
  }

  _moveCamera(dt) {
    this._camGoal().forEach((goal, i) => {
      const c = this.cam[i], w = i === 2 ? 1.6 : 2.6; // tần số lò xo, tắt dần tới hạn nên không dao động
      c.v += ((goal - c.x) * w * w - 2 * w * c.v) * dt;
      c.x += c.v * dt;
    });
  }

  _aimCamera() {
    const [x, z, d] = this.cam.map((c) => c.x);
    this.camera.position.set(x * 0.82, d * 0.44, z + d * 0.9);
    this.camera.lookAt(x, 1.2, z - 2);
  }
}
