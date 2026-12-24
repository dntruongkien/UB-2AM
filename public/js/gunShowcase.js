// Trưng bày súng 3D trong Kho đồ: ảnh thu nhỏ cho từng ô và khung xem súng xoay được.
// Dùng đúng mô hình trong trận (buildViewModel), chỉ bỏ phần tay cầm.
import * as THREE from 'three';
import { buildViewModel } from './tactical.js';
import { gunReady, gunVariant, gunWanted } from './gunModels.js';

const FOV = 20;

// Phòng chụp: vài tấm đèn lớn để mặt kim loại có vệt phản chiếu
function makeStudioEnv(renderer) {
  const room = new THREE.Scene();
  room.background = new THREE.Color(0x141c26);
  const panel = (color, power, w, h, x, y, z) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }),
    );
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    room.add(m);
  };
  panel(0xf3f7ff, 7, 7, 1.6, -3, 5, 0);
  panel(0xcfe6ff, 3.5, 2, 4, -4, 1, 5);
  panel(0xffd9de, 2.6, 2, 4, -4, 0.5, -5);
  panel(0x9fc4e8, 1.6, 6, 2, 5, 2, 0);
  panel(0x33475c, 1, 9, 9, 0, -5, 0);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(room, 0.03).texture;
  pmrem.dispose();
  room.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  return env;
}

function makeStudio(renderer) {
  const scene = new THREE.Scene();
  scene.environment = makeStudioEnv(renderer);
  scene.add(new THREE.HemisphereLight(0xe6f0ff, 0x1c2530, 0.7));
  const light = (color, power, x, y, z) => {
    const l = new THREE.DirectionalLight(color, power);
    l.position.set(x, y, z);
    scene.add(l);
  };
  light(0xfff6ea, 2.5, -3, 3.4, 1.4); // đèn chính phía trước bên trên
  light(0xbcd8ff, 0.9, -2, -0.6, -3); // hắt nhẹ từ phía nòng
  light(0xffffff, 1.5, 2.4, 2.2, 0.6); // viền sáng tách súng khỏi nền
  const lamp = new THREE.PointLight(0xffffff, 0.95, 0, 2); // đèn gần: thân súng sáng dần về phía trên
  lamp.position.set(-0.42, 0.36, 0.05);
  scene.add(lamp);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 30);
  return { scene, camera };
}

// Súng đặt tâm tại gốc toạ độ; nhìn từ trục -X thì nòng quay sang trái
function makeGun(weaponId, skinId) {
  const { group } = buildViewModel(weaponId, skinId || null, { arms: false });
  const bounds = new THREE.Box3().setFromObject(group);
  const center = bounds.getCenter(new THREE.Vector3());
  group.position.sub(center);
  // Súng gốc ghép từ khối hộp màu rất tối: tăng độ sáng và kẻ cạnh sáng mảnh để nổi trên nền kho đồ
  const lit = new Set();
  const boxes = [];
  group.traverseVisible((o) => {
    const m = o.material;
    if (!o.isMesh || !m.isMeshStandardMaterial) return;
    if (m.map) { // súng Blender đã có ảnh bề mặt riêng, chỉ cần soi đèn của phòng chụp này; bớt chất kim loại để bạc, vàng không bị tối khi nhìn ngang
      if (m.envMap) { m.envMap = null; m.envMapIntensity *= 1.6; m.metalness = 0.45; }
      return;
    }
    if (!m.vertexColors) boxes.push(o);
    if (lit.has(m)) return;
    lit.add(m);
    if (m.vertexColors) { m.envMapIntensity = 0.45; return; }
    m.envMapIntensity = 1.25;
    const { h, s, l } = m.color.getHSL({ h: 0, s: 0, l: 0 });
    if (l < 0.35) m.color.setHSL(h, s * 0.85, 0.35 - (0.35 - l) * 0.86);
  });
  const edgeMat = new THREE.LineBasicMaterial({ color: 0xc9dcec, transparent: true, opacity: 0.28, depthWrite: false });
  boxes.forEach((o) => o.add(new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 40), edgeMat)));
  const holder = new THREE.Group();
  holder.add(group);
  return { holder, size: bounds.getSize(new THREE.Vector3()) };
}

function disposeGun(gun) {
  gun.holder.removeFromParent();
  gun.holder.traverse((o) => {
    if (!o.isMesh && !o.isLineSegments) return;
    o.geometry.dispose();
    o.material.dispose();
  });
}

function fitDistance(size, aspect, fill) {
  const t = Math.tan((FOV * Math.PI) / 360);
  return Math.max(size.y / (2 * t * fill), size.z / (2 * t * aspect * fill)) + size.x / 2;
}

// ---------------------------------------------------------------- Ảnh thu nhỏ
// side: ngang cả khẩu súng (ô COLLECTION); angle: nghiêng, phóng to (ô chọn skin)
const THUMB = {
  side: { w: 696, h: 372, fill: 0.92, roll: 0, yaw: 0.1 },
  angle: { w: 300, h: 300, fill: 1.36, roll: -0.5, yaw: 0.3 },
};
const thumbs = new Map(); // khoá -> Promise<url>
let thumbQueue = [];
let thumbStudio = null;
let thumbBusy = false;
let thumbIdle = 0;

function releaseThumbStudio() {
  if (!thumbStudio || thumbBusy) return;
  thumbStudio.scene.environment.dispose();
  thumbStudio.renderer.dispose();
  thumbStudio.renderer.forceContextLoss();
  thumbStudio = null;
}

function renderThumb({ weaponId, skinId, kind }) {
  if (!thumbStudio) {
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    thumbStudio = { renderer, ...makeStudio(renderer) };
  }
  const { renderer, scene, camera } = thumbStudio;
  const k = THUMB[kind];
  renderer.setSize(k.w, k.h, false);
  const gun = makeGun(weaponId, skinId);
  gun.holder.rotation.y = k.yaw;
  scene.add(gun.holder);
  camera.aspect = k.w / k.h;
  camera.position.set(-fitDistance(gun.size, camera.aspect, k.fill), 0, 0);
  camera.up.set(0, Math.cos(k.roll), Math.sin(k.roll));
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  disposeGun(gun);
  return new Promise((resolve) => {
    renderer.domElement.toBlob((blob) => resolve(blob ? URL.createObjectURL(blob) : ''));
  });
}

async function pumpThumbs() {
  if (thumbBusy) return;
  thumbBusy = true;
  clearTimeout(thumbIdle);
  while (thumbQueue.length) {
    const job = thumbQueue.shift();
    try {
      await gunReady(job.weaponId, job.skinId);
      // vừa đổi mẫu súng trong Cài đặt hoặc tải lỗi: ảnh không đúng mẫu đã hẹn thì lần sau chụp lại
      if (job.modern !== !!gunVariant(job.weaponId, job.skinId)) thumbs.delete(job.key);
      job.resolve(await renderThumb(job));
    } catch (err) {
      console.error('Không vẽ được ảnh súng', job.weaponId, job.skinId, err);
      job.resolve('');
    }
    await new Promise((r) => setTimeout(r, 0)); // nhường luồng cho giao diện giữa các ảnh
  }
  thumbBusy = false;
  thumbIdle = setTimeout(releaseThumbStudio, 4000);
}

export function gunThumb(weaponId, skinId, kind = 'side') {
  const modern = gunWanted(weaponId, skinId);
  const key = `${weaponId}:${skinId || ''}:${kind}${modern ? '#moi' : ''}`;
  if (!thumbs.has(key)) {
    thumbs.set(key, new Promise((resolve) => thumbQueue.push({ weaponId, skinId, kind, key, modern, resolve })));
    pumpThumbs();
  }
  return thumbs.get(key);
}

// ---------------------------------------------------------------- Khung xem súng
export class GunViewer {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'vi-gun-canvas';
    this.gun = null;
    this.key = '';
    this.yaw = 0;
    this.pitch = 0;
    this.spin = 0;
    this.zoom = 1;
    this.enter = 1;
    this.raf = 0;
    this.last = 0;
    this.idleSince = 0;
    this.drag = null;
    this._bind();
  }

  _init() {
    const renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer = renderer;
    Object.assign(this, makeStudio(renderer));
  }

  _bind() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      this.drag = { x: e.clientX, y: e.clientY };
      this.spin = 0;
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x;
      this.drag = { x: e.clientX, y: this.drag.y + (e.clientY - this.drag.y) };
      this.yaw += dx * 0.009;
      this.spin = dx * 0.5;
      this.pitch = THREE.MathUtils.clamp(this.pitch + (e.movementY || 0) * 0.006, -0.7, 0.7);
    });
    const drop = () => { this.drag = null; this.idleSince = performance.now(); };
    c.addEventListener('pointerup', drop);
    c.addEventListener('pointercancel', drop);
    c.addEventListener('dblclick', () => this.resetView());
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoom = THREE.MathUtils.clamp(this.zoom * (e.deltaY > 0 ? 0.92 : 1.08), 0.8, 1.9);
    }, { passive: false });
  }

  resetView() {
    this.yaw = 0;
    this.pitch = 0;
    this.spin = 0;
    this.zoom = 1;
  }

  show(weaponId, skinId) {
    const key = `${weaponId}:${skinId || ''}${gunVariant(weaponId, skinId)}`;
    if (key === this.key) return;
    if (!gunVariant(weaponId, skinId)) gunReady(weaponId, skinId).then(() => { if (this.key === key) this.show(weaponId, skinId); }); // mẫu mới tải xong thì thay vào
    if (!this.renderer) this._init();
    if (this.gun) disposeGun(this.gun);
    this.key = key;
    this.gun = makeGun(weaponId, skinId);
    this.scene.add(this.gun.holder);
    this.resetView();
    this.enter = 0;
    this.idleSince = performance.now();
  }

  start() {
    if (this.raf) return;
    this.last = performance.now();
    const loop = (now) => {
      if (!this.canvas.isConnected || !this.canvas.offsetParent) { this.raf = 0; return; }
      this.raf = requestAnimationFrame(loop);
      this._frame(Math.min(0.05, (now - this.last) / 1000), now);
      this.last = now;
    };
    this.raf = requestAnimationFrame(loop);
  }

  _frame(dt, now) {
    if (!this.gun) return;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    if (w !== this.w || h !== this.h) {
      this.w = w; this.h = h;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    const idle = now - this.idleSince;
    if (!this.drag) {
      this.yaw += this.spin * 0.009 * dt * 60;
      this.spin *= Math.exp(-5 * dt);
      if (idle > 5000) { // để yên một lúc thì súng tự quay về góc ngang
        const turn = Math.PI * 2;
        const rest = Math.round(this.yaw / turn) * turn;
        const k = 1 - Math.exp(-2.2 * dt);
        this.yaw += (rest - this.yaw) * k;
        this.pitch -= this.pitch * k;
      }
    }
    this.enter = Math.min(1, this.enter + dt / 0.45);
    const e = 1 - (1 - this.enter) ** 3;
    const sway = Math.sin(now / 2100) * 0.07;
    const { holder, size } = this.gun;
    holder.rotation.set(0, this.yaw + sway + (1 - e) * 0.55, this.pitch, 'ZYX');
    holder.position.set(0, Math.sin(now / 1500) * size.y * 0.012, (1 - e) * size.z * 0.12);
    this.camera.position.set(-fitDistance(size, w / h, 0.84) / this.zoom, 0, 0);
    this.camera.lookAt(0, 0, 0);
    this.canvas.style.opacity = String(Math.min(1, e * 1.4));
    this.renderer.render(this.scene, this.camera);
  }
}
