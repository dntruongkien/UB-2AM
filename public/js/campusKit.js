// Bộ đồ nghề dựng hình cho map THPT Uông Bí (mapUongBi.js + campusWorld.js):
//   - Texture vẽ bằng canvas (gạch sân, nhựa đường, tôn mái, gỗ, lá cây...).
//   - Vật liệu có ánh sáng môi trường theo độ thoáng trời (trong lớp tối hơn ngoài sân), gió, vải cờ.
//   - Batcher: gom hàng nghìn chi tiết tĩnh thành vài chục mesh để giảm draw call.
// File này chỉ lo phần NHÌN. Va chạm và khối chặn đạn nằm trong mapUongBi.js.
import * as THREE from 'three';

export const LOW_END = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

export function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ Texture
export function canvasTex(w, h, draw, { repeat = true, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = LOW_END ? 2 : 8;
  return t;
}

// Rắc đốm sáng/tối, lặp liền mạch qua mép texture
export function speckle(g, w, h, n, rng, colors, rMin, rMax) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[(rng() * colors.length) | 0];
    const r = rMin + rng() * (rMax - rMin);
    const x = rng() * w;
    const y = rng() * h;
    for (const ox of [0, x < r ? w : x > w - r ? -w : 0]) {
      for (const oy of [0, y < r ? h : y > h - r ? -h : 0]) {
        g.beginPath();
        g.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
}

// Mảng loang mềm (không có mép tròn cứng), lặp liền mạch
export function blotch(g, w, h, n, rng, colors, rMin, rMax) {
  for (let i = 0; i < n; i++) {
    const c = colors[(rng() * colors.length) | 0];
    const r = rMin + rng() * (rMax - rMin);
    const x = rng() * w;
    const y = rng() * h;
    for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
      if (x + ox < -r || x + ox > w + r || y + oy < -r || y + oy > h + r) continue;
      const grd = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      grd.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${c[3]})`);
      grd.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
      g.fillStyle = grd;
      g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
}

function makeTextures() {
  const rng = makeRng(2026);
  return {
    // Vữa tường: gần trắng, nhân với màu sơn (4 m)
    plaster: canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#fbfbfb';
      g.fillRect(0, 0, w, h);
      blotch(g, w, h, 26, rng, [[120, 110, 90, 0.05], [255, 255, 255, 0.2]], 60, 150);
      speckle(g, w, h, 2200, rng, ['rgba(90,80,60,0.022)', 'rgba(255,255,255,0.3)'], 0.4, 0.9);
    }),
    // Gạch sân trường: ô gạch xám hồng, kẻ chỉ đỏ thành ô lớn 6 m như ảnh
    paver: canvasTex(1024, 1024, (g, w, h) => {
      g.fillStyle = '#b3aaa3';
      g.fillRect(0, 0, w, h);
      const n = 20;
      const s = w / n;
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const v = 196 + ((rng() * 22) | 0);
          g.fillStyle = `rgb(${v},${v - 9},${v - 14})`;
          g.fillRect(x * s + 1.2, y * s + 1.2, s - 2.4, s - 2.4);
          g.strokeStyle = 'rgba(120,108,102,0.28)';
          g.lineWidth = 1.4;
          g.beginPath();
          g.moveTo(x * s + s / 2, y * s + 3);
          g.lineTo(x * s + s / 2, y * s + s - 3);
          g.moveTo(x * s + 3, y * s + s / 2);
          g.lineTo(x * s + s - 3, y * s + s / 2);
          g.stroke();
        }
      }
      g.fillStyle = '#a8584e';
      g.fillRect(0, 0, w, 13);
      g.fillRect(0, 0, 13, h);
      g.fillRect(0, h - 13, w, 13);
      g.fillRect(w - 13, 0, 13, h);
      blotch(g, w, h, 40, rng, [[70, 60, 52, 0.10], [255, 250, 240, 0.12]], 60, 220);
      speckle(g, w, h, 2500, rng, ['rgba(60,52,46,0.16)', 'rgba(255,255,255,0.12)'], 0.6, 1.8);
    }),
    asphalt: canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#6b6d72';
      g.fillRect(0, 0, w, h);
      blotch(g, w, h, 18, rng, [[30, 30, 34, 0.05], [190, 190, 190, 0.05]], 70, 190);
      speckle(g, w, h, 9000, rng, ['rgba(45,46,50,0.35)', 'rgba(165,167,172,0.24)', 'rgba(95,97,102,0.45)'], 0.4, 1.2);
    }),
    concrete: canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#c3beb4';
      g.fillRect(0, 0, w, h);
      blotch(g, w, h, 24, rng, [[90, 82, 70, 0.10], [255, 255, 255, 0.12]], 60, 180);
      speckle(g, w, h, 4500, rng, ['rgba(80,74,64,0.12)', 'rgba(255,255,255,0.12)'], 0.4, 1.1);
      g.strokeStyle = 'rgba(90,84,74,0.5)';
      g.lineWidth = 3;
      g.strokeRect(0, 0, w, h);
    }),
    // Gạch lát hành lang 40 cm màu vàng kem bóng nhẹ
    tile: canvasTex(512, 512, (g, w, h) => {
      const n = 8;
      const s = w / n;
      g.fillStyle = '#a99f8a';
      g.fillRect(0, 0, w, h);
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const v = 218 + ((rng() * 12) | 0);
          g.fillStyle = `rgb(${v},${v - 10},${v - 32})`;
          g.fillRect(x * s + 1, y * s + 1, s - 2, s - 2);
        }
      }
      speckle(g, w, h, 1800, rng, ['rgba(120,100,70,0.10)', 'rgba(255,255,255,0.2)'], 0.6, 2.2);
    }),
    sidewalk: canvasTex(512, 512, (g, w, h) => {
      const n = 8;
      const s = w / n;
      g.fillStyle = '#a9aaa9';
      g.fillRect(0, 0, w, h);
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const v = 214 + ((rng() * 18) | 0);
          g.fillStyle = `rgb(${v},${v},${v - 3})`;
          g.fillRect(x * s + 1.5, y * s + 1.5, s - 3, s - 3);
        }
      }
      speckle(g, w, h, 1600, rng, ['rgba(90,90,90,0.12)'], 0.6, 1.8);
    }),
    // Tôn sóng mái nhà (sóng chạy theo trục u)
    metalRoof: canvasTex(256, 256, (g, w, h) => {
      for (let i = 0; i < 4; i++) {
        const x0 = (i * w) / 4;
        const grd = g.createLinearGradient(x0, 0, x0 + w / 4, 0);
        grd.addColorStop(0, '#8d8d8d');
        grd.addColorStop(0.12, '#ffffff');
        grd.addColorStop(0.3, '#e2e2e2');
        grd.addColorStop(0.85, '#d6d6d6');
        grd.addColorStop(1, '#8d8d8d');
        g.fillStyle = grd;
        g.fillRect(x0, 0, w / 4 + 1, h);
      }
      blotch(g, w, h, 10, rng, [[70, 50, 45, 0.10], [255, 255, 255, 0.10]], 40, 110);
      g.fillStyle = 'rgba(60,50,50,0.22)';
      g.fillRect(0, h - 3, w, 3);
    }),
    deck: canvasTex(512, 512, (g, w, h) => {
      const n = 16;
      const s = h / n;
      for (let i = 0; i < n; i++) {
        const v = rng() * 22 - 11;
        g.fillStyle = `rgb(${142 + v},${96 + v},${66 + v * 0.8})`;
        g.fillRect(0, i * s, w, s);
        for (let k = 0; k < 9; k++) {
          g.fillStyle = `rgba(60,34,18,${0.05 + rng() * 0.1})`;
          g.fillRect(0, i * s + rng() * s, w, 1);
        }
        g.fillStyle = 'rgba(28,16,8,0.85)';
        g.fillRect(0, i * s + s - 4, w, 4);
        g.fillStyle = 'rgba(255,220,180,0.16)';
        g.fillRect(0, i * s, w, 2);
      }
    }),
    crate: canvasTex(512, 512, (g, w, h) => {
      const n = 6;
      for (let i = 0; i < n; i++) {
        const v = rng() * 26 - 13;
        g.fillStyle = `rgb(${176 + v},${131 + v},${82 + v})`;
        g.fillRect((i * w) / n, 0, w / n, h);
        for (let k = 0; k < 16; k++) {
          g.fillStyle = `rgba(86,54,24,${0.05 + rng() * 0.12})`;
          g.fillRect((i * w) / n + (rng() * w) / n, 0, 1 + rng() * 1.5, h);
        }
        g.fillStyle = 'rgba(45,26,10,0.75)';
        g.fillRect((i * w) / n, 0, 3, h);
      }
      const b = 62;
      const plank = (x, y, ww, hh) => {
        g.fillStyle = 'rgba(30,16,6,0.45)';
        g.fillRect(x - 4, y - 4, ww + 8, hh + 8);
        g.fillStyle = '#c4935c';
        g.fillRect(x, y, ww, hh);
        g.fillStyle = 'rgba(255,230,190,0.22)';
        g.fillRect(x, y, ww, 4);
      };
      g.save();
      g.translate(w / 2, h / 2);
      g.rotate(Math.PI / 4);
      plank(-w * 0.66, -b / 2, w * 1.32, b);
      g.restore();
      plank(0, 0, w, b);
      plank(0, h - b, w, b);
      plank(0, b, b, h - b * 2);
      plank(w - b, b, b, h - b * 2);
      g.fillStyle = '#4b3a2a';
      for (const x of [b / 2, w - b / 2]) for (const y of [b / 2, h - b / 2]) {
        g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill();
      }
    }, { repeat: false }),
    granite: canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#dcdcdc';
      g.fillRect(0, 0, w, h);
      speckle(g, w, h, 5200, rng, ['rgba(80,75,75,0.22)', 'rgba(255,255,255,0.5)', 'rgba(150,142,138,0.3)'], 0.4, 1.1);
    }),
    grass: canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#6f8f4a';
      g.fillRect(0, 0, w, h);
      blotch(g, w, h, 34, rng, [[120, 130, 60, 0.2], [50, 90, 40, 0.22], [150, 130, 90, 0.16]], 50, 150);
      for (let i = 0; i < 9000; i++) {
        g.strokeStyle = ['rgba(60,100,40,0.5)', 'rgba(140,170,85,0.45)', 'rgba(95,130,60,0.5)'][i % 3];
        const x = rng() * w;
        const y = rng() * h;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + rng() * 4 - 2, y - 3 - rng() * 4); g.stroke();
      }
    }),
    bark: canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#8b7762';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 420; i++) {
        g.fillStyle = i % 2 ? `rgba(50,38,28,${0.12 + rng() * 0.25})` : `rgba(205,190,165,${0.08 + rng() * 0.16})`;
        g.fillRect(rng() * w, rng() * h, 1.5 + rng() * 4, 10 + rng() * 46);
      }
    }),
    // Chùm lá (alpha) cho tán cây
    leaf: canvasTex(256, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      for (let i = 0; i < 74; i++) {
        const a = rng() * Math.PI * 2;
        const r = Math.sqrt(rng()) * w * 0.4;
        const l = 86 + rng() * 80;
        g.save();
        g.translate(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r);
        g.rotate(a + rng() * 1.6 - 0.8);
        g.fillStyle = `rgb(${l * 0.62 + rng() * 24},${l * 0.92 + 14},${l * 0.36})`;
        g.beginPath();
        g.ellipse(0, 0, 17 + rng() * 8, 6.5 + rng() * 3.5, 0, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = 'rgba(235,255,190,0.30)';
        g.lineWidth = 1;
        g.beginPath(); g.moveTo(-15, 0); g.lineTo(15, 0); g.stroke();
        g.restore();
      }
    }, { repeat: false }),
    // Tàu lá cọ / cau cảnh
    palm: canvasTex(128, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = '#6f8b3c';
      g.lineWidth = 5;
      g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w / 2, 6); g.stroke();
      for (let y = 14; y < h - 26; y += 8) {
        const len = 54 * Math.sin(Math.PI * Math.min(1, (y + 26) / h)) + 6;
        g.strokeStyle = y % 16 ? '#5f9a43' : '#79b256';
        g.lineWidth = 5;
        for (const s of [-1, 1]) {
          g.beginPath(); g.moveTo(w / 2, y + 14); g.lineTo(w / 2 + s * len, y - 6); g.stroke();
        }
      }
    }, { repeat: false }),
    // Mặt tiền nhà dân: 1 ô = 1 gian 3.2 m x 1 tầng 3.2 m
    house: canvasTex(256, 256, (g, w, h) => {
      const c = w / 2;
      for (let i = 0; i < 4; i++) {
        const x = (i % 2) * c;
        const y = (i >> 1) * c;
        g.fillStyle = '#f4f2ee';
        g.fillRect(x, y, c, c);
        g.fillStyle = 'rgba(80,70,60,0.35)';
        g.fillRect(x, y + c - 5, c, 5);
        g.fillStyle = '#ffffff';
        g.fillRect(x + 28, y + 26, 72, 66);
        g.fillStyle = i % 3 ? '#33424f' : '#4a6274';
        g.fillRect(x + 33, y + 31, 29, 56);
        g.fillRect(x + 66, y + 31, 29, 56);
        if (i === 2) {
          g.fillStyle = '#7c8a95';
          for (let k = 0; k < 9; k++) g.fillRect(x + 20 + k * 11, y + 92, 2.5, 26);
          g.fillRect(x + 18, y + 90, 94, 4);
        }
      }
    }),
    // Nhiễu mây lặp liền mạch
    cloud: canvasTex(512, 512, (g, w, h) => {
      const img = g.createImageData(w, h);
      const lat = [];
      for (let o = 0; o < 6; o++) {
        const n = 4 << o;
        lat.push({ n, v: Float32Array.from({ length: n * n }, () => rng()) });
      }
      const sm = (t) => t * t * (3 - 2 * t);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          let s = 0;
          let a = 0.5;
          for (const { n, v } of lat) {
            const fx = (x / w) * n;
            const fy = (y / h) * n;
            const ix = fx | 0;
            const iy = fy | 0;
            const tx = sm(fx - ix);
            const ty = sm(fy - iy);
            const jx = (ix + 1) % n;
            const jy = (iy + 1) % n;
            const top = v[iy * n + ix] * (1 - tx) + v[iy * n + jx] * tx;
            const bot = v[jy * n + ix] * (1 - tx) + v[jy * n + jx] * tx;
            s += a * (top * (1 - ty) + bot * ty);
            a *= 0.5;
          }
          const i = (y * w + x) * 4;
          img.data[i] = img.data[i + 1] = img.data[i + 2] = s * 255;
          img.data[i + 3] = 255;
        }
      }
      g.putImageData(img, 0, 0);
    }, { srgb: false }),
  };
}

// Biển chữ. lines: chuỗi (có thể xuống dòng) tự co cho vừa khung
export function textTex(text, {
  w = 1024, h = 128, bg = null, fg = '#fff', size = 0.6, border = null, borderW = 0.06,
  weight = 800, font = '"Segoe UI", Roboto, system-ui, sans-serif', before = null,
}) {
  return canvasTex(w, h, (g) => {
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
    if (before) before(g, w, h);
    if (border) {
      const lw = Math.min(w, h) * borderW;
      g.strokeStyle = border;
      g.lineWidth = lw;
      g.strokeRect(lw * 0.9, lw * 0.9, w - lw * 1.8, h - lw * 1.8);
    }
    const lines = text.split('\n');
    const lh = h / lines.length;
    let px = lh * size;
    g.font = `${weight} ${px}px ${font}`;
    const widest = Math.max(...lines.map((l) => g.measureText(l).width));
    if (widest > w * 0.92) px *= (w * 0.92) / widest;
    g.font = `${weight} ${px}px ${font}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = fg;
    const step = lines.length > 1 ? Math.min(lh, px * 1.32) : 0;
    lines.forEach((l, i) => g.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * step + px * 0.05));
  }, { repeat: false });
}

// ------------------------------------------------------------------ Vật liệu
let sharedTextures = null; // các map dùng chung một bộ texture

export class CampusMaterials {
  // shade: màu ánh sáng còn lại ở chỗ không thấy trời (trong nhà, gầm cầu)
  constructor({ shade = [0.72, 0.69, 0.64] } = {}) {
    sharedTextures = sharedTextures || makeTextures();
    this.tex = sharedTextures;
    const blank = new THREE.Data3DTexture(new Uint8Array([255]), 1, 1, 1);
    blank.format = THREE.RedFormat;
    blank.needsUpdate = true;
    this.uniforms = {
      uTime: { value: 0 },
      uVis: { value: blank },
      uVisMin: { value: new THREE.Vector3() },
      uVisInv: { value: new THREE.Vector3(1, 1, 1) },
      uNoise: { value: this.tex.cloud },
      uShade: { value: new THREE.Vector3(...shade) },
      // Ánh sáng nướng sẵn (campusLight.js); uBaked = 0 thì dùng độ thoáng trời ở trên
      uBaked: { value: 0 },
      uLight: { value: blank },
      uLightDir: { value: blank },
      uLightMin: { value: new THREE.Vector3() },
      uLightInv: { value: new THREE.Vector3(1, 1, 1) },
      uLightScale: { value: 1 },
    };
    // Bầu trời thu nhỏ để kính và inox phản chiếu
    this.env = canvasTex(256, 128, (g, w, h) => {
      const s = g.createLinearGradient(0, 0, 0, h);
      s.addColorStop(0, '#5d9fd8');
      s.addColorStop(0.44, '#dbeaf4');
      s.addColorStop(0.5, '#b9b9a8');
      s.addColorStop(0.56, '#8d8577');
      s.addColorStop(1, '#77706a');
      g.fillStyle = s;
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,0.75)';
      for (const [x, y, r] of [[40, 34, 22], [70, 40, 16], [150, 28, 24], [180, 36, 18], [220, 44, 14]]) {
        g.beginPath(); g.ellipse(x, y, r, r * 0.34, 0, 0, 7); g.fill();
      }
    }, { repeat: false });
    this.env.mapping = THREE.EquirectangularReflectionMapping;
  }

  // meters: 1 lần lặp texture dài bao nhiêu mét (UV của Batcher tính theo mét)
  std({ color = 0xffffff, map = null, meters = 1, rough = 0.85, metal = 0, env = 0, fx = '', ...rest }) {
    const m = new THREE.MeshStandardMaterial({ color, map, roughness: rough, metalness: metal, ...rest });
    if (env) { m.envMap = this.env; m.envMapIntensity = env; }
    m.userData.uvScale = 1 / meters;
    return this.patch(m, fx);
  }

  // fx: '' | 'leaf' (lá đung đưa) | 'cloth' (cờ bay) | 'water'
  patch(m, fx = '') {
    const U = this.uniforms;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      const sway = fx === 'leaf' || fx === 'cloth';
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          varying vec3 vCampusPos; varying vec3 vCampusN; varying float vFold;
          uniform float uTime; ${sway ? 'attribute float sway;' : ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vFold = 0.0;
          ${fx === 'leaf' ? `
          float ph = position.x * 0.31 + position.z * 0.27;
          transformed += sway * vec3(
            sin(uTime * 1.15 + ph) * 0.11 + sin(uTime * 3.1 + ph * 5.0) * 0.03,
            sin(uTime * 2.3 + ph * 3.0) * 0.035,
            cos(uTime * 0.95 + ph * 1.3) * 0.09);` : ''}
          ${fx === 'cloth' ? `
          float cp = sway * 4.2 - uTime * 5.2 + position.x * 0.7 + position.z * 0.9 + position.y * 0.9;
          transformed += objectNormal * sin(cp) * 0.11 * min(1.0, sway * 1.4);
          transformed.y -= sway * sway * 0.05;
          vFold = cos(cp) * min(1.0, sway * 1.4);` : ''}`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 campusP = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            campusP = instanceMatrix * campusP;
          #endif
          vCampusPos = (modelMatrix * campusP).xyz;
          vCampusN = normal; // hình tĩnh đã nằm theo toạ độ map`);
      let fs = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          precision highp sampler3D;
          varying vec3 vCampusPos; varying vec3 vCampusN; varying float vFold;
          uniform sampler3D uVis; uniform vec3 uVisMin; uniform vec3 uVisInv;
          uniform sampler2D uNoise; uniform float uTime; uniform vec3 uShade;
          float campusSky(vec3 n) {
            vec3 q = (vCampusPos + n * 0.85 - uVisMin) * uVisInv;
            return texture(uVis, clamp(q, 0.001, 0.999)).r;
          }
          uniform float uBaked; uniform sampler3D uLight; uniform sampler3D uLightDir;
          uniform vec3 uLightMin; uniform vec3 uLightInv; uniform float uLightScale;
          // rgb: ánh sáng tới mặt có pháp tuyến n (1 = sân trống dưới trời), a: nắng rọi tới
          vec4 campusLight(vec3 n) {
            vec3 q = clamp((vCampusPos + n * 0.5 - uLightMin) * uLightInv, 0.0, 1.0);
            vec4 l = texture(uLight, q);
            #ifdef LAMBERT
              // Đồ họa Thấp: bớt một lần đọc ảnh, coi như sáng chủ yếu từ trên xuống
              float side = 1.0 + 0.4 * n.y * smoothstep(0.2, 0.7, l.g);
            #else
              float side = max(0.12, 1.0 + dot(texture(uLightDir, q).rgb * 2.0 - 1.0, n));
            #endif
            vec3 e = l.rgb * l.rgb * uLightScale * side;
            // Trong phòng có đèn, mắt cũng quen dần chỗ tối: nâng phần tối, giữ nguyên phần sáng
            return vec4(sqrt(e * e + vec3(0.27, 0.265, 0.25)) * vec3(0.97, 1.0, 1.05), l.a);
          }
          // Nén chỗ quá sáng để tường nắng còn giữ màu sơn, không cháy trắng
          vec3 campusTone(vec3 c) {
            vec3 hi = 0.62 + 0.40 * (1.0 - exp(-(c - 0.62) / 0.40));
            return mix(c, hi, step(0.62, c));
          }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          {
            float n1 = texture2D(uNoise, vCampusPos.xz * 0.017 + vCampusPos.y * 0.023).r;
            #ifdef LAMBERT
              float n2 = n1;
            #else
              float n2 = texture2D(uNoise, vec2(vCampusPos.x + vCampusPos.z, vCampusPos.y * 1.6) * 0.09).r;
            #endif
            diffuseColor.rgb *= 0.90 + 0.13 * n1 + 0.09 * n2;
            diffuseColor.rgb *= 1.0 + 0.20 * vFold;
            // Chân tường sậm dần vì bụi và bóng sát đất
            if (uBaked > 0.5) diffuseColor.rgb *= 1.0 - 0.2 * smoothstep(0.55, 0.0, vCampusPos.y) * (1.0 - abs(normalize(vCampusN).y));
          }`)
        .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
          vec3 campusN = inverseTransformDirection(normal, viewMatrix);
          float skyV;
          float sunV; // Tắt bóng đổ: chỗ khuất vẫn không bị nắng rọi xuyên mái
          if (uBaked > 0.5) {
            vec4 cl = campusLight(campusN);
            skyV = min(1.0, dot(cl.rgb, vec3(0.34)));
            sunV = smoothstep(0.2, 0.8, cl.a);
            #if defined( RE_IndirectDiffuse )
              irradiance = cl.rgb * 2.6;
            #endif
            reflectedLight.directDiffuse *= 1.12;
          } else {
            skyV = campusSky(campusN);
            sunV = smoothstep(0.3, 0.8, skyV);
            #if defined( RE_IndirectDiffuse )
              irradiance *= mix(uShade, vec3(1.0), skyV);
            #endif
          }
          #if ! defined( USE_SHADOWMAP ) || NUM_DIR_LIGHT_SHADOWS == 0
            reflectedLight.directDiffuse *= sunV;
          #endif`)
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
          #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
            radiance *= 0.25 + 0.75 * skyV;
          #endif`)
        .replace('#include <opaque_fragment>', `if (uBaked > 0.5) outgoingLight = campusTone(outgoingLight);
          #include <opaque_fragment>`);
      if (fx === 'leaf') {
        // Lá: pháp tuyến theo tán cây (không lật theo mặt sau) + chút sáng xuyên lá
        fs = fs.replace('#include <normal_fragment_begin>', `
            float faceDirection = 1.0;
            vec3 normal = normalize(vNormal);
            vec3 nonPerturbedNormal = normal;`)
          .replace('#include <opaque_fragment>', `
            outgoingLight += diffuseColor.rgb * vec3(0.07, 0.09, 0.02);
            #include <opaque_fragment>`);
      }
      if (fx === 'water') {
        fs = fs.replace('#include <map_fragment>', `
            float w1 = texture2D(uNoise, vCampusPos.xz * 0.16 + vec2(uTime * 0.018, uTime * 0.011)).r;
            float w2 = texture2D(uNoise, vCampusPos.zx * 0.21 - vec2(uTime * 0.013, uTime * 0.02)).r;
            float caustic = pow(1.0 - abs(w1 - w2) * 3.2, 9.0);
            diffuseColor.rgb *= 0.82 + 0.3 * w1;
            diffuseColor.rgb += vec3(0.30, 0.38, 0.36) * clamp(caustic, 0.0, 1.0);`);
      }
      sh.fragmentShader = fs;
    };
    m.userData.fx = fx;
    m.customProgramCacheKey = () => `campus-${fx}`;
    return m;
  }

  // Biển phẳng dán lên tường (sáng nhẹ để đọc được trong bóng râm)
  sign(tex, { glow = 0.12, transparent = false, rough = 0.6 } = {}) {
    const m = this.std({
      map: tex, rough, transparent,
      emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: glow,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    });
    if (transparent) m.depthWrite = false;
    m.userData.noShadow = true;
    return m;
  }
}

// ------------------------------------------------------------------ Gom hình tĩnh
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const FACES = [
  // [trục pháp tuyến, chiều, u, v]
  [0, 1, 2, 1], [0, -1, 2, 1],
  [1, 1, 0, 2], [1, -1, 0, 2],
  [2, 1, 0, 1], [2, -1, 0, 1],
];

export class Batcher {
  constructor() {
    this.sets = new Map();
    this.chunk = 'yard';
  }

  _set(mat) {
    const key = `${this.chunk}|${mat.uuid}`;
    let s = this.sets.get(key);
    if (!s) {
      s = { mat, chunk: this.chunk, pos: [], nor: [], uv: [], col: mat.vertexColors ? [] : null, sway: mat.userData.sway ? [] : null, idx: [] };
      this.sets.set(key, s);
    }
    return s;
  }

  _vert(s, p, n, u, v, color, sway) {
    s.pos.push(p[0], p[1], p[2]);
    s.nor.push(n[0], n[1], n[2]);
    s.uv.push(u, v);
    if (s.col) { const c = color || Batcher.white; s.col.push(c.r, c.g, c.b); }
    if (s.sway) s.sway.push(sway || 0);
  }

  // Hộp. mat là vật liệu, hoặc { top, bottom, side }. UV theo mét toạ độ thế giới; uv01: mỗi mặt 1 lần texture.
  box(mat, w, h, d, x, y, z, { uv01 = false, color = null, skip = '' } = {}) {
    const half = [w / 2, h / 2, d / 2];
    const c = [x, y, z];
    for (const [a, sg, ua, va] of FACES) {
      if (a === 1 && skip.includes(sg > 0 ? 't' : 'b')) continue;
      const m = mat.isMaterial ? mat : a === 1 ? (sg > 0 ? mat.top : mat.bottom) || mat.side : mat.side;
      const s = this._set(m);
      const k = m.userData.uvScale || 1;
      const base = s.pos.length / 3;
      const n = [0, 0, 0];
      n[a] = sg;
      const flipU = (a === 0 && sg > 0) || (a === 2 && sg < 0) ? -1 : 1;
      for (const [du, dv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const p = [0, 0, 0];
        p[a] = c[a] + sg * half[a];
        p[ua] = c[ua] + du * half[ua];
        p[va] = c[va] + dv * half[va];
        if (uv01) this._vert(s, p, n, (du * flipU + 1) / 2, (dv + 1) / 2, color);
        else this._vert(s, p, n, p[ua] * flipU * k, p[va] * k, color);
      }
      // Chiều quấn đúng khi (u x v) cùng hướng pháp tuyến
      const ccw = (a === 2 ? 1 : -1) * sg > 0;
      if (ccw) s.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      else s.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
  }

  // Đa giác lồi phẳng, tự quay mặt về phía `out`. uvFn(p) -> [mét, mét]
  poly(mat, pts, out, { uvFn = null, color = null, uvs = null, sway = null } = {}) {
    const s = this._set(mat);
    const k = mat.userData.uvScale || 1;
    const a = V(...pts[0]);
    const n = V(...pts[1]).sub(a).cross(V(...pts[2]).sub(a)).normalize();
    const flip = n.dot(V(...out)) < 0;
    if (flip) n.negate();
    const na = [n.x, n.y, n.z];
    const ax = Math.abs(n.x) > Math.abs(n.y) && Math.abs(n.x) > Math.abs(n.z) ? 0 : Math.abs(n.y) >= Math.abs(n.z) ? 1 : 2;
    const base = s.pos.length / 3;
    pts.forEach((p, i) => {
      let uv;
      if (uvs) uv = uvs[i];
      else {
        const m = uvFn ? uvFn(p) : ax === 0 ? [p[2], p[1]] : ax === 1 ? [p[0], p[2]] : [p[0], p[1]];
        uv = [m[0] * k, m[1] * k];
      }
      this._vert(s, p, na, uv[0], uv[1], color, sway ? sway[i] : 0);
    });
    for (let i = 1; i < pts.length - 1; i++) {
      if (flip) s.idx.push(base, base + i + 1, base + i);
      else s.idx.push(base, base + i, base + i + 1);
    }
  }

  // Ống tròn / thanh nối 2 điểm, bán kính đầu r0, cuối r1
  tube(mat, p, q, r0, r1 = r0, seg = 6, color = null) {
    const s = this._set(mat);
    const k = mat.userData.uvScale || 1;
    const A = V(...p);
    const B = V(...q);
    const dir = B.clone().sub(A);
    const len = dir.length();
    if (len < 1e-4) return;
    dir.divideScalar(len);
    const side = Math.abs(dir.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0);
    const e1 = side.cross(dir).normalize();
    const e2 = dir.clone().cross(e1);
    const base = s.pos.length / 3;
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * Math.PI * 2;
      const n = e1.clone().multiplyScalar(Math.cos(t)).addScaledVector(e2, Math.sin(t));
      const na = [n.x, n.y, n.z];
      const u = (i / seg) * Math.PI * 2 * r0 * k;
      this._vert(s, [A.x + n.x * r0, A.y + n.y * r0, A.z + n.z * r0], na, u, 0, color);
      this._vert(s, [B.x + n.x * r1, B.y + n.y * r1, B.z + n.z * r1], na, u, len * k, color);
    }
    for (let i = 0; i < seg; i++) {
      const b = base + i * 2;
      s.idx.push(b, b + 2, b + 1, b + 2, b + 3, b + 1);
    }
  }

  // Chèn một BufferGeometry bất kỳ (đã đặt theo ma trận). uvMul: nhân UV gốc
  geo(mat, geometry, matrix, { color = null, uvMul = [1, 1], sway = 0 } = {}) {
    const g = geometry.index ? geometry : geometry.clone().setIndex([...Array(geometry.attributes.position.count).keys()]);
    const s = this._set(mat);
    const nm = new THREE.Matrix3().getNormalMatrix(matrix);
    const P = g.attributes.position;
    const N = g.attributes.normal;
    const T = g.attributes.uv;
    const G = g.attributes.color; // màu sẵn từng đỉnh, nhân với color
    const tint = new THREE.Color();
    const base = s.pos.length / 3;
    const p = V(0, 0, 0);
    const n = V(0, 0, 0);
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i).applyMatrix4(matrix);
      n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      this._vert(s, [p.x, p.y, p.z], [n.x, n.y, n.z], (T ? T.getX(i) : 0) * uvMul[0], (T ? T.getY(i) : 0) * uvMul[1], G ? tint.fromBufferAttribute(G, i).multiply(color || Batcher.white) : color, sway);
    }
    const flip = matrix.determinant() < 0;
    const I = g.index;
    for (let i = 0; i < I.count; i += 3) {
      const [a, b, c] = [I.getX(i), I.getX(i + 1), I.getX(i + 2)];
      if (flip) s.idx.push(base + a, base + c, base + b);
      else s.idx.push(base + a, base + b, base + c);
    }
  }

  // Tấm biển phẳng kích thước w x h, tâm (x,y,z), quay mặt theo yaw (0 = +Z, PI/2 = +X)
  plane(mat, w, h, x, y, z, yaw, opt = {}) {
    const cx = Math.cos(yaw) * w / 2;
    const cz = -Math.sin(yaw) * w / 2;
    const uvs = opt.uvRect
      ? [[opt.uvRect[0], opt.uvRect[1]], [opt.uvRect[2], opt.uvRect[1]], [opt.uvRect[2], opt.uvRect[3]], [opt.uvRect[0], opt.uvRect[3]]]
      : [[0, 0], [1, 0], [1, 1], [0, 1]];
    this.poly(mat, [
      [x - cx, y - h / 2, z - cz], [x + cx, y - h / 2, z + cz],
      [x + cx, y + h / 2, z + cz], [x - cx, y + h / 2, z - cz],
    ], [Math.sin(yaw), 0, Math.cos(yaw)], { uvs, color: opt.color });
  }

  // Hình phẳng nằm ngang trên mặt đất
  floor(mat, x0, x1, z0, z1, y = 0, opt = {}) {
    this.poly(mat, [[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]], [0, 1, 0], opt);
  }

  // Lá cờ: cán tại (x,y,z) (mép trên), bay theo hướng (dx,dz)
  flag(mat, x, y, z, dx, dz, w, h, segs = 8) {
    const s = this._set(mat);
    const n = [-dz, 0, dx];
    const base = s.pos.length / 3;
    for (let i = 0; i <= segs; i++) {
      const u = (i / segs) * w;
      for (const v of [0, 1]) {
        this._vert(s, [x + dx * u, y - h * (1 - v), z + dz * u], n, i / segs, v, null, u);
      }
    }
    for (let i = 0; i < segs; i++) {
      const b = base + i * 2;
      s.idx.push(b, b + 2, b + 1, b + 2, b + 3, b + 1);
    }
  }

  build(group) {
    let tris = 0;
    for (const s of this.sets.values()) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(s.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(s.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(s.uv, 2));
      if (s.col) g.setAttribute('color', new THREE.Float32BufferAttribute(s.col, 3));
      if (s.sway) g.setAttribute('sway', new THREE.Float32BufferAttribute(s.sway, 1));
      g.setIndex(s.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(s.idx, 1) : new THREE.Uint16BufferAttribute(s.idx, 1));
      const m = new THREE.Mesh(g, s.mat);
      m.name = `campus:${s.chunk}`;
      m.castShadow = !s.mat.userData.noShadow && !s.chunk.startsWith('world');
      m.receiveShadow = !s.chunk.startsWith('world');
      m.matrixAutoUpdate = false;
      m.raycast = () => {}; // đạn và chớp sáng tính trên khối khuôn, không tính trên hình trang trí
      m.renderOrder = s.mat.userData.order || 0;
      group.add(m);
      tris += s.idx.length / 3;
    }
    this.sets.clear();
    return tris;
  }
}
Batcher.white = new THREE.Color(1, 1, 1);

// ------------------------------------------------------------------ Độ thoáng trời
/**
 * Tính trước mỗi điểm trong map nhìn thấy bao nhiêu bầu trời (0..1), lưu vào texture 3D.
 * Nhờ vậy lớp học, gầm cầu, hành lang tự tối dần và góc tường có bóng mềm mà không tốn GPU.
 * boxes: AABB của các khối đặc { minX, maxX, minY, maxY, minZ, maxZ }.
 */
export function buildSkyVisibility(materials, boxes, bounds) {
  const cell = [1.0, 0.72, 1.0];
  const min = [bounds.minX - 4, -0.72, bounds.minZ - 4];
  const max = [bounds.maxX + 4, 23, bounds.maxZ + 4];
  const n = [0, 1, 2].map((i) => Math.ceil((max[i] - min[i]) / cell[i]));
  const total = n[0] * n[1] * n[2];
  const strideOf = [1, n[0], n[0] * n[1]];
  const solid = new Uint8Array(total);
  for (const b of boxes) {
    const lo = [b.minX, b.minY, b.minZ];
    const hi = [b.maxX, b.maxY, b.maxZ];
    const i0 = [0, 0, 0];
    const i1 = [0, 0, 0];
    let ok = true;
    for (let a = 0; a < 3; a++) {
      if (hi[a] - lo[a] < 0.24) ok = false; // thanh mảnh không che trời
      i0[a] = Math.max(0, Math.floor((lo[a] - min[a]) / cell[a] + 0.8));
      i1[a] = Math.min(n[a] - 1, Math.ceil((hi[a] - min[a]) / cell[a] - 0.8) - 1);
      if (i1[a] < i0[a]) {
        // Tường mỏng hơn 1 ô: lấy ô chứa tâm tường
        const c = Math.floor(((lo[a] + hi[a]) / 2 - min[a]) / cell[a]);
        if (c < 0 || c >= n[a]) ok = false;
        i0[a] = i1[a] = c;
      }
    }
    if (!ok) continue;
    for (let z = i0[2]; z <= i1[2]; z++) for (let y = i0[1]; y <= i1[1]; y++) {
      solid.fill(1, i0[0] + y * n[0] + z * strideOf[2], i1[0] + 1 + y * n[0] + z * strideOf[2]);
    }
  }

  const dirs = [[0, 1, 0, 1.2]];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    dirs.push([Math.cos(a) * 0.72, 0.7, Math.sin(a) * 0.72, 0.8]);
  }
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * Math.PI * 2 + 0.3;
    dirs.push([Math.cos(a) * 0.95, 0.31, Math.sin(a) * 0.95, 0.5]);
  }
  const acc = new Float32Array(total);
  const vis = new Float32Array(total);
  let wsum = 0;
  for (const [dx, dy, dz, w] of dirs) {
    wsum += w;
    const d = [dx / cell[0], dy / cell[1], dz / cell[2]];
    let a = 0;
    if (Math.abs(d[1]) > Math.abs(d[a])) a = 1;
    if (Math.abs(d[2]) > Math.abs(d[a])) a = 2;
    const [b, c] = [0, 1, 2].filter((i) => i !== a);
    const sg = d[a] > 0 ? 1 : -1;
    const ob = d[b] / Math.abs(d[a]);
    const oc = d[c] / Math.abs(d[a]);
    const [sa, sb, sc] = [strideOf[a], strideOf[b], strideOf[c]];
    for (let k = 0; k < n[a]; k++) {
      const ia = sg > 0 ? n[a] - 1 - k : k;
      for (let ic = 0; ic < n[c]; ic++) {
        for (let ib = 0; ib < n[b]; ib++) {
          const id = ia * sa + ib * sb + ic * sc;
          let v = 1;
          if (k > 0) {
            const fb = Math.max(0, Math.min(n[b] - 1, ib + ob));
            const fc = Math.max(0, Math.min(n[c] - 1, ic + oc));
            const b0 = fb | 0;
            const c0 = fc | 0;
            const b1 = Math.min(n[b] - 1, b0 + 1);
            const c1 = Math.min(n[c] - 1, c0 + 1);
            const tb = fb - b0;
            const tc = fc - c0;
            const p = (ia + sg) * sa;
            v = (vis[p + b0 * sb + c0 * sc] * (1 - tb) + vis[p + b1 * sb + c0 * sc] * tb) * (1 - tc)
              + (vis[p + b0 * sb + c1 * sc] * (1 - tb) + vis[p + b1 * sb + c1 * sc] * tb) * tc;
          }
          if (solid[id]) v = 0;
          vis[id] = v;
          acc[id] += v * w;
        }
      }
    }
  }

  // Ô đặc lấy trung bình ô thoáng xung quanh để mép tường không bị vệt đen
  const out = new Uint8Array(total);
  const filled = solid.slice();
  for (let i = 0; i < total; i++) acc[i] /= wsum;
  for (let pass = 0; pass < 2; pass++) {
    const was = filled.slice();
    for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++) {
      const id = x + y * strideOf[1] + z * strideOf[2];
      if (!was[id]) continue;
      let s = 0;
      let cnt = 0;
      const look = (cond, j) => { if (cond && !was[j]) { s += acc[j]; cnt++; } };
      look(x > 0, id - 1);
      look(x < n[0] - 1, id + 1);
      look(y > 0, id - strideOf[1]);
      look(y < n[1] - 1, id + strideOf[1]);
      look(z > 0, id - strideOf[2]);
      look(z < n[2] - 1, id + strideOf[2]);
      if (cnt) { acc[id] = s / cnt; filled[id] = 0; }
    }
  }
  for (let i = 0; i < total; i++) out[i] = Math.round(255 * Math.min(1, acc[i]));
  const t = new THREE.Data3DTexture(out, n[0], n[1], n[2]);
  t.format = THREE.RedFormat;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  materials.uniforms.uVis.value = t;
  materials.uniforms.uVisMin.value.set(min[0], min[1], min[2]);
  materials.uniforms.uVisInv.value.set(1 / (n[0] * cell[0]), 1 / (n[1] * cell[1]), 1 / (n[2] * cell[2]));
  return t;
}
