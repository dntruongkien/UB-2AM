// Súng dựng bằng Blender (public/models/*.glb), đặt chồng lên mẫu ghép khối cũ trong tactical.js.
// Mẫu cũ vẫn còn nguyên: đổi qua lại trong Cài đặt > Đồ họa > "Mẫu súng Vandal", thấy ngay không cần tải lại.
// File Blender và cách xuất: docs/ban-giao/cong-cu/blender/vandal.py
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { gfx, onGfxChange } from './graphics.js';

const URL = '/models/vandal.glb';
let source = null; // cảnh trong file .glb khi đã tải xong
let loading = false;
const fitted = new Set(); // WeakRef tới các khẩu đang dùng, để đổi mẫu tại chỗ

const wanted = (id, skinId) => id === 'thunder' && !skinId && !!gfx.newVandal;

/** '' = mẫu cũ, '#moi' = mẫu Blender. Nối vào khoá lưu sẵn để ảnh và lưới không bị dùng lẫn. */
export const gunVariant = (id, skinId = null) => (wanted(id, skinId) && source ? '#moi' : '');

function load() {
  if (loading || !gfx.newVandal) return;
  loading = true;
  new GLTFLoader().load(URL, (gltf) => { source = gltf.scene; refresh(); }, undefined, (err) => {
    loading = false; // lần đổi cài đặt sau sẽ thử lại
    console.error('Không tải được mẫu Vandal mới, dùng mẫu cũ', err);
  });
}

function refresh() {
  for (const ref of fitted) {
    const vm = ref.deref();
    if (vm) swap(vm); else fitted.delete(ref);
  }
}

onGfxChange(() => { load(); refresh(); });
load();

// ------------------------------------------------------------------ Phản chiếu
// Kim loại cần có gì đó để soi vào: một phòng chụp vẽ tay cỡ nhỏ, trần sáng, hai tấm đèn và sàn tối.
let env = null;
function studio() {
  if (env) return env;
  const W = 64, H = 32, data = new Uint16Array(W * H * 4), half = THREE.DataUtils.toHalfFloat;
  const glow = (u, v, cu, cv, ru, rv) => { let du = Math.abs(u - cu); du = Math.min(du, 1 - du); return Math.exp(-((du / ru) ** 4) - ((v - cv) / rv) ** 4); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + 0.5) / W, v = (y + 0.5) / H; // v = 0 là sàn, 1 là trần
    const sky = 0.16 + 0.62 * THREE.MathUtils.smoothstep(v, 0.42, 0.95);
    const key = 5.5 * glow(u, v, 0.12, 0.76, 0.09, 0.10), rim = 3.2 * glow(u, v, 0.62, 0.68, 0.05, 0.16), low = 0.7 * glow(u, v, 0.4, 0.34, 0.14, 0.05);
    const i = (y * W + x) * 4;
    data[i] = half(sky * 0.86 + key + rim * 0.82 + low); data[i + 1] = half(sky * 0.95 + key * 0.97 + rim * 0.92 + low * 0.9); data[i + 2] = half(sky * 1.12 + key * 0.92 + rim * 1.05 + low * 0.85); data[i + 3] = half(1);
  }
  env = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  env.mapping = THREE.EquirectangularReflectionMapping;
  env.magFilter = env.minFilter = THREE.LinearFilter;
  env.wrapS = THREE.RepeatWrapping;
  env.needsUpdate = true;
  return env;
}

// ------------------------------------------------------------------ Lắp vào khẩu súng
function build() {
  const mats = new Map(), out = {};
  for (const part of source.children) {
    const g = out[part.name] = new THREE.Group();
    part.updateMatrix();
    part.traverse((o) => {
      if (!o.isMesh) return;
      if (!mats.has(o.material)) {
        const m = o.material.clone();
        m.envMap = studio();
        m.envMapIntensity = 0.8;
        m.userData.far = new THREE.Color(m.userData.xa || '#3a424d'); // người khác cầm: một màu, không dùng ảnh
        mats.set(o.material, m);
      }
      const mesh = new THREE.Mesh(o.geometry, mats.get(o.material));
      mesh.applyMatrix4(o === part ? o.matrix : new THREE.Matrix4().multiplyMatrices(part.matrix, o.matrix));
      g.add(mesh);
    });
  }
  // mặt kính và chấm đỏ
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.032, 0.027), new THREE.MeshBasicMaterial({ color: 0x8fd6ff, transparent: true, opacity: 0.10, side: THREE.DoubleSide, depthWrite: false }));
  glass.position.set(0, 0.0972, -0.098);
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0011, 16), new THREE.MeshBasicMaterial({ color: 0xff4655 }));
  dot.position.set(0, 0.097, -0.0975);
  out.body.add(glass, dot);
  return out;
}

function swap(vm) {
  const on = !!source && !!gfx.newVandal;
  if (on && !vm.modern) {
    vm.modern = build();
    vm.group.add(vm.modern.body);
    vm.parts.mag.add(vm.modern.mag);
    vm.parts.slide.add(vm.modern.slide);
  }
  for (const o of vm.old) o.visible = !on;
  if (vm.modern) for (const g of Object.values(vm.modern)) g.visible = on;
  vm.isModern = on;
}

/** Cho khẩu Vandal gốc khả năng đổi sang mẫu Blender. vm: kết quả của buildViewModel. */
export function fitGunModel(vm, id, skinId) {
  if (id !== 'thunder' || skinId) return vm;
  vm.old = [];
  vm.group.traverse((o) => { if (o.isMesh) vm.old.push(o); });
  fitted.add(new WeakRef(vm));
  swap(vm);
  return vm;
}
