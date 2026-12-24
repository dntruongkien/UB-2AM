// Súng dựng bằng Blender (public/models/*.glb), đặt chồng lên mẫu ghép khối cũ trong tactical.js.
// Mẫu cũ vẫn còn nguyên và hiện ra khi file .glb chưa tải xong hoặc khi chọn "Cũ" trong
// Cài đặt > Đồ họa > "Mẫu súng"; đổi qua lại thấy ngay, không cần tải lại trang.
// Script Blender và cách xuất: docs/ban-giao/cong-cu/blender/.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { gfx, onGfxChange } from './graphics.js';

// Khoá: id súng, hoặc id skin nếu skin có mô hình riêng. dot = [cao, z, màu]: kính và chấm ngắm của ống ngắm hở.
const MODELS = {
  ranger: { file: 'classic' },
  magnum: { file: 'sheriff' },
  hornet: { file: 'spectre', dot: [0.089, -0.067, 0xff4655, 0.86] },
  breaker: { file: 'judge' },
  ghost: { file: 'phantom', dot: [0.086, -0.095, 0x43e8ff, 0.86] },
  thunder: { file: 'vandal', dot: [0.097, -0.098, 0xff4655, 1] },
  longbow: { file: 'operator' },
  vandal_kuronami: { file: 'kuronami' },
  vandal_gaia: { file: 'gaia' },
  phantom_oni: { file: 'oni' },
  phantom_blastx: { file: 'blastx' },
};
const keyOf = (id, skinId) => (skinId ? (MODELS[skinId] ? skinId : '') : (MODELS[id] ? id : '')); // skin chỉ đổi màu thì vẫn dùng mẫu cũ
const ready = {}; // khoá -> cảnh trong file .glb đã tải xong
const pending = {}; // khoá -> Promise đang tải
const fitted = new Set(); // WeakRef tới các khẩu đang dùng, để đổi mẫu tại chỗ

/** Khẩu này có mẫu Blender và người chơi đang chọn dùng mẫu mới không. */
export const gunWanted = (id, skinId = null) => !!gfx.gunModels && !!keyOf(id, skinId);
/** '' = đang hiện mẫu cũ, '#moi' = mẫu Blender. Nối vào khoá lưu sẵn để lưới không bị dùng lẫn. */
export const gunVariant = (id, skinId = null) => (gunWanted(id, skinId) && ready[keyOf(id, skinId)] ? '#moi' : '');

function load(key) {
  return (pending[key] ||= new GLTFLoader().loadAsync(`/models/${MODELS[key].file}.glb`).then((gltf) => { ready[key] = gltf.scene; refresh(key); }, (err) => {
    delete pending[key]; // lần cần tới sau sẽ thử lại
    console.error('Không tải được mẫu súng mới, dùng mẫu cũ', key, err);
  }));
}

/** Đợi tới khi mẫu cần dùng đã sẵn sàng (xong ngay nếu dùng mẫu cũ). */
export const gunReady = (id, skinId = null) => (gunWanted(id, skinId) ? load(keyOf(id, skinId)) : Promise.resolve());

// Vào trận rồi thì tải dần các súng gốc còn lại, từng khẩu một, để lúc mua là có ngay
let warmed = false;
async function warmUp() {
  if (warmed) return;
  warmed = true;
  for (const key of Object.keys(MODELS)) if (!key.includes('_') && gfx.gunModels) await load(key);
}

function refresh(key) {
  for (const ref of fitted) {
    const vm = ref.deref();
    if (!vm) fitted.delete(ref);
    else if (!key || vm.modelKey === key) swap(vm);
  }
}

onGfxChange(() => refresh());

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
function convert(src) {
  const sang = src.userData.sang; // chấm ngắm, vạch đèn: tự sáng, không cần ảnh
  if (sang) {
    const m = new THREE.MeshBasicMaterial({ color: sang, toneMapped: false });
    m.userData.far = m.color;
    return m;
  }
  const m = src.clone();
  m.envMap = studio();
  m.envMapIntensity = m.userData.soi ?? 0.8; // sơn, vải, gỗ soi ít hơn kim loại để giữ đúng màu
  if (m.map) m.map.anisotropy = 4;
  if (m.userData.phat) { m.emissive.set(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = m.userData.phat; }
  m.userData.far = new THREE.Color(m.userData.xa || '#3a424d'); // người khác cầm: một màu, không dùng ảnh
  return m;
}

function build(key) {
  const mats = new Map(), out = {};
  for (const part of ready[key].children) {
    const g = out[part.name] = new THREE.Group();
    part.updateMatrix();
    part.traverse((o) => {
      if (!o.isMesh) return;
      if (!mats.has(o.material)) mats.set(o.material, convert(o.material));
      const mesh = new THREE.Mesh(o.geometry, mats.get(o.material));
      mesh.applyMatrix4(o === part ? o.matrix : new THREE.Matrix4().multiplyMatrices(part.matrix, o.matrix));
      g.add(mesh);
    });
  }
  const dot = MODELS[key].dot;
  if (dot) {
    const [y, z, color, s] = dot;
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.032 * s, 0.027 * s), new THREE.MeshBasicMaterial({ color: 0x8fd6ff, transparent: true, opacity: 0.10, side: THREE.DoubleSide, depthWrite: false }));
    glass.position.set(0, y + 0.0002, z);
    const point = new THREE.Mesh(new THREE.CircleGeometry(0.0011, 16), new THREE.MeshBasicMaterial({ color }));
    point.position.set(0, y, z + 0.0005);
    out.body.add(glass, point);
  }
  return out;
}

function swap(vm) {
  const on = !!gfx.gunModels && !!ready[vm.modelKey];
  if (gfx.gunModels && !on) load(vm.modelKey);
  if (on && !vm.modern) {
    vm.modern = build(vm.modelKey);
    // phần tháo rời gắn vào đúng nhóm của mẫu cũ để hoạt ảnh nạp đạn, giật khoá nòng chạy như trước
    const root = vm.parts.mag?.parent || vm.group; // skin xịn nằm trong một nhóm đã đẩy ra trước
    for (const [name, g] of Object.entries(vm.modern)) (vm.parts[name] || root).add(g);
  }
  for (const o of vm.old) o.visible = !on;
  if (vm.modern) for (const g of Object.values(vm.modern)) g.visible = on;
  vm.isModern = on;
}

/** Cho khẩu súng khả năng đổi sang mẫu Blender. vm: kết quả của buildViewModel. */
export function fitGunModel(vm, id, skinId) {
  const key = keyOf(id, skinId);
  if (!key) return vm;
  vm.modelKey = key;
  vm.old = [];
  vm.group.traverse((o) => { if (o.isMesh) vm.old.push(o); });
  fitted.add(new WeakRef(vm));
  swap(vm);
  if (gfx.gunModels) pending[key]?.then(warmUp);
  return vm;
}
