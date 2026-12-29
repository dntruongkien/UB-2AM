// Cài đặt đồ họa dùng chung cho ARAM (renderer.js) và VALORANT (tactical.js).
// Lưu theo từng máy (localStorage), vì máy yếu và máy mạnh có thể dùng chung một tài khoản.
import * as THREE from 'three';

const KEY = 'ub2am_gfx';
const OLD_KEY = 'ub2am_quality';

// res: số điểm ảnh vẽ trên 1 điểm ảnh CSS (tối đa bằng độ nét màn hình). shadow/detail/fx: 0 thấp, 1 vừa, 2 cao.
export const GFX_PRESETS = {
  low: { res: 0.75, shadow: 0, detail: 0, fx: 0, aa: false, auto: true },
  medium: { res: 1, shadow: 1, detail: 1, fx: 1, aa: true, auto: false },
  high: { res: 2, shadow: 2, detail: 2, fx: 2, aa: true, auto: false },
};

const ONOFF = [[false, 'Tắt'], [true, 'Bật']];
const ROWS = [
  { key: 'res', name: 'Độ nét hình', note: 'Giảm mục này giúp máy yếu nhiều nhất', opts: [[0.5, '50%'], [0.75, '75%'], [1, '100%'], [2, 'Tối đa']] },
  { key: 'auto', name: 'Tự giảm độ nét khi giật', note: 'Hạ dần nếu dưới 45 FPS, tăng lại khi mượt', opts: ONOFF },
  { key: 'shadow', name: 'Bóng đổ', opts: [[0, 'Tắt'], [1, 'Vừa'], [2, 'Nét']] },
  { key: 'detail', name: 'Chi tiết cảnh', note: 'Lá cây, cỏ, chất liệu, sương và chim', opts: [[0, 'Ít'], [1, 'Vừa'], [2, 'Đầy đủ']] },
  { key: 'fx', name: 'Hiệu ứng', note: 'Hạt, ánh chớp và làm mờ nền menu', opts: [[0, 'Ít'], [1, 'Vừa'], [2, 'Đầy đủ']] },
  { key: 'aa', name: 'Khử răng cưa', note: 'Đổi xong cần tải lại trang', opts: ONOFF },
  { key: 'cap', name: 'Giới hạn FPS', note: 'Giúp máy bớt nóng và chạy đều hơn', opts: [[30, '30'], [60, '60'], [120, '120'], [0, 'Không']] },
  { key: 'showFps', name: 'Hiện FPS trong VALORANT', opts: ONOFF },
  { key: 'gunModels', name: 'Mẫu súng', note: 'Mới: dựng bằng Blender. Cũ: nhẹ hơn cho máy yếu', opts: [[false, 'Cũ'], [true, 'Mới']] },
];

/** Đoán mức phù hợp cho lần chơi đầu tiên trên máy này. */
function guessLevel() {
  try {
    if (matchMedia('(pointer: coarse)').matches) return 'low';
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const name = gl ? String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : '';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    if (!gl || /swiftshader|llvmpipe|basic render/i.test(name)) return 'low'; // không có card đồ họa
    if ((navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 2) return 'low';
    if (/intel/i.test(name) && !/arc/i.test(name)) return 'medium';
  } catch (_) { /* trình duyệt chặn đọc thông tin: để mức cao */ }
  return 'high';
}

let hadChoice = false; // máy này đã từng chọn mức đồ họa
function load() {
  let saved = null;
  let old = null;
  try {
    saved = JSON.parse(localStorage.getItem(KEY));
    old = localStorage.getItem(OLD_KEY);
  } catch (_) {}
  hadChoice = !!saved || !!GFX_PRESETS[old];
  const level = GFX_PRESETS[old] ? old : hadChoice ? 'high' : guessLevel();
  const out = { ...GFX_PRESETS[level], cap: 0, showFps: false, gunModels: true };
  for (const r of ROWS) if (saved && r.opts.some(([v]) => v === saved[r.key])) out[r.key] = saved[r.key];
  return out;
}

export const gfx = load();
const startAA = gfx.aa; // ARAM tạo khung vẽ một lần lúc mở trang
const listeners = new Set();

/** Nghe thay đổi cài đặt; trả về hàm để thôi nghe. */
export function onGfxChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Tên mức đang dùng, hoặc 'custom' nếu người chơi đã chỉnh riêng từng mục. */
export function gfxLevel() {
  return Object.keys(GFX_PRESETS).find((k) => Object.entries(GFX_PRESETS[k]).every(([p, v]) => gfx[p] === v)) || 'custom';
}

export function setGfx(patch) {
  Object.assign(gfx, patch);
  hadChoice = true;
  const level = gfxLevel();
  try {
    localStorage.setItem(KEY, JSON.stringify(gfx));
    if (level !== 'custom') localStorage.setItem(OLD_KEY, level);
  } catch (_) {}
  refresh();
  for (const fn of listeners) fn(gfx);
}

/** Mức lưu trong tài khoản chỉ dùng cho máy chưa từng chọn. */
export function adoptAccountLevel(level) {
  if (!hadChoice && GFX_PRESETS[level]) setGfx(GFX_PRESETS[level]);
}

/** Số điểm ảnh thật trên 1 điểm ảnh CSS cho cảnh 3D. */
export function pixelRatio(max = 2) {
  return gfx.res < 1 ? gfx.res : Math.min(gfx.res, max, window.devicePixelRatio || 1);
}

// ------------------------------------------------------------------ Nhịp khung hình
/** Giới hạn FPS và tự chỉnh độ nét cho một vòng lặp vẽ. */
export class FramePacer {
  constructor(onScale) {
    this.onScale = onScale; // gọi khi độ nét tự chỉnh thay đổi
    this.scale = 1;
    this.reset();
  }

  reset() {
    this.last = 0;
    this.prev = 0;
    this.sum = 0;
    this.n = 0;
    this.hold = 0;
    this.raiseAt = 0;
    this.fps = 0;
  }

  /** true nếu đến lúc vẽ khung hình tiếp theo. now: ms từ requestAnimationFrame. */
  ready(now) {
    if (gfx.cap) {
      const gap = 1000 / gfx.cap;
      if (now - this.last < gap - 1.5) return false;
      // Giữ nhịp đều, không cộng dồn sai số; nghỉ lâu thì tính lại từ đầu
      this.last = now - this.last > gap * 2 ? now : this.last + gap;
    }
    const dt = this.prev ? now - this.prev : 0;
    this.prev = now;
    if (dt > 0 && dt < 500) { this.sum += dt; this.n++; }
    if (this.sum >= 1000) {
      this.fps = Math.round((this.n * 1000) / this.sum);
      this.sum = 0;
      this.n = 0;
      this._tune(now);
    }
    return true;
  }

  _tune(now) {
    if (!gfx.auto) {
      if (this.scale !== 1) { this.scale = 1; this.onScale?.(); }
      return;
    }
    if (now < this.hold) return;
    const goal = gfx.cap ? Math.min(gfx.cap, 60) : 60;
    if (this.fps < goal * 0.75 && this.scale > 0.6) {
      this.scale = Math.max(0.6, this.scale - 0.1);
      this.hold = now + 1500;
      this.raiseAt = now + 25000; // vừa phải hạ xong thì chưa thử tăng lại ngay
      this.onScale?.();
    } else if (this.fps >= goal * 0.96 && this.scale < 1 && now > this.raiseAt) {
      this.scale = Math.min(1, this.scale + 0.1);
      this.hold = now + 4000;
      this.onScale?.();
    }
  }
}

// ------------------------------------------------------------------ Vật liệu và lá cây nhẹ
const lites = new WeakMap();
const SHARED_PROPS = [
  'name', 'map', 'emissiveMap', 'emissiveIntensity', 'flatShading', 'fog', 'side', 'vertexColors', 'opacity', 'transparent',
  'alphaTest', 'alphaToCoverage', 'blending', 'depthTest', 'depthWrite', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'visible',
  'userData', 'onBeforeCompile', 'customProgramCacheKey',
];
function liteOf(m) {
  if (!m?.isMeshStandardMaterial) return m;
  let l = lites.get(m);
  if (!l) {
    l = new THREE.MeshLambertMaterial();
    for (const k of SHARED_PROPS) l[k] = m[k];
    l.color.copy(m.color).multiplyScalar(1 - m.metalness * 0.35);
    l.emissive.copy(m.emissive);
    lites.set(m, l);
  }
  return l;
}

/** Đổi vật liệu của cả nhóm sang bản tính sáng đơn giản (lite) hoặc trả lại bản gốc. */
export function setLiteMaterials(root, lite) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (lite && !o.userData.fullMat) {
      o.userData.fullMat = o.material;
      o.material = Array.isArray(o.material) ? o.material.map(liteOf) : liteOf(o.material);
    } else if (!lite && o.userData.fullMat) {
      o.material = o.userData.fullMat;
      delete o.userData.fullMat;
    }
  });
}

/** Giữ lại một phần số tấm lá (mỗi tấm vẽ bằng 6 đỉnh), rải đều nên tán cây vẫn tròn. */
export function thinLeaves(mesh, keep) {
  const g = mesh.geometry;
  const u = g.userData;
  if (u.fullIndex === undefined) u.fullIndex = g.index;
  if (keep >= 1) { g.setIndex(u.fullIndex); return; }
  const total = u.fullIndex ? u.fullIndex.count : g.attributes.position.count;
  const out = [];
  for (let i = 0, q = 0; i + 5 < total; i += 6, q++) {
    if ((q * 0.618034) % 1 >= keep) continue;
    for (let k = 0; k < 6; k++) out.push(u.fullIndex ? u.fullIndex.getX(i + k) : i + k);
  }
  g.setIndex(out);
}

export const LEAF_KEEP = [0.5, 0.8, 1]; // theo mức chi tiết cảnh

/** Bật tắt bóng nắng và cỡ bản đồ bóng. once: bóng chỉ vẽ một lần (map đứng yên). */
export function setSunShadow(renderer, sun, sizes, once = false) {
  const on = gfx.shadow > 0;
  renderer.shadowMap.enabled = on;
  sun.castShadow = on;
  if (!on) return;
  const size = Math.min(sizes[gfx.shadow - 1], renderer.capabilities.maxTextureSize);
  if (sun.shadow.mapSize.width !== size) {
    sun.shadow.mapSize.set(size, size);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  }
  if (once) sun.shadow.needsUpdate = true;
}

/** Áp mức đồ họa đang chọn lên một map của VALORANT ({ group, sun }), dùng chung với Trái Lạ. */
export function applyMapGraphics(renderer, map, shadowSizes) {
  const lite = gfx.detail === 0;
  setLiteMaterials(map.group, lite);
  map.group.traverse((o) => {
    if (o.isMesh && o.material.userData?.fx === 'leaf') thinLeaves(o, LEAF_KEEP[gfx.detail]);
    if (o.name === 'extra') { o.visible = !lite; o.userData.hide = lite; }
    if (o.name === 'fill') { o.userData.full ??= o.intensity; o.intensity = o.userData.full * (lite ? 1.5 : 1); }
  });
  if (map.group.visible) setSunShadow(renderer, map.sun, shadowSizes, true);
}

// ------------------------------------------------------------------ Bảng cài đặt
function mark(b, on) {
  b.classList.toggle('active', on);
  b.setAttribute('aria-pressed', String(on));
}

function refresh() {
  document.documentElement.classList.toggle('gfx-low', gfx.fx === 0);
  const level = gfxLevel();
  document.querySelectorAll('.quality-btn').forEach((b) => mark(b, b.dataset.quality === level));
  document.querySelectorAll('#gfx-rows [data-gfx]').forEach((b) => mark(b, String(gfx[b.dataset.gfx]) === b.dataset.val));
  document.getElementById('gfx-custom')?.classList.toggle('hidden', level !== 'custom');
  document.getElementById('gfx-reload')?.classList.toggle('hidden', gfx.aa === startAA);
}

/** Dựng các hàng chỉnh trong Cài đặt. onLevel(level): lưu mức vào tài khoản. */
export function initGraphicsUI(onLevel) {
  const host = document.getElementById('gfx-rows');
  if (host) {
    host.innerHTML = ROWS.map((r) => `
      <div class="gfx-row">
        <div class="keybind-meta"><strong>${r.name}</strong>${r.note ? `<small>${r.note}</small>` : ''}</div>
        <div class="gfx-seg" role="group" aria-label="${r.name}">${r.opts.map(([v, t]) => `<button type="button" data-gfx="${r.key}" data-val="${v}">${t}</button>`).join('')}</div>
      </div>`).join('');
    host.addEventListener('click', (e) => {
      const b = e.target.closest('[data-gfx]');
      if (!b) return;
      const row = ROWS.find((r) => r.key === b.dataset.gfx);
      setGfx({ [row.key]: row.opts.find(([v]) => String(v) === b.dataset.val)[0] });
      if (gfxLevel() !== 'custom') onLevel?.(gfxLevel());
    });
  }
  document.querySelectorAll('.quality-btn').forEach((b) => b.addEventListener('click', () => {
    setGfx(GFX_PRESETS[b.dataset.quality]);
    onLevel?.(b.dataset.quality);
  }));
  refresh();
}
