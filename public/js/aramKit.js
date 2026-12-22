// Đồ nghề dựng hình cho map ARAM: bộ gom tam giác, vật liệu, texture vẽ bằng canvas.
import * as THREE from 'three';

export function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp01 = (v) => Math.min(1, Math.max(0, v));
export const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Nhiễu mượt 2D, giá trị 0..1. */
export function makeNoise(seed) {
  const rng = makeRng(seed);
  const lat = Float32Array.from({ length: 65536 }, () => rng());
  const at = (x, y) => lat[((y & 255) << 8) | (x & 255)];
  const n2 = (x, y) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    let tx = x - ix;
    let ty = y - iy;
    tx *= tx * (3 - 2 * tx);
    ty *= ty * (3 - 2 * ty);
    return lerp(lerp(at(ix, iy), at(ix + 1, iy), tx), lerp(at(ix, iy + 1), at(ix + 1, iy + 1), tx), ty);
  };
  return (x, y, oct = 1) => {
    let s = 0;
    let a = 1;
    let t = 0;
    for (let i = 0; i < oct; i++) { s += n2(x, y) * a; t += a; a *= 0.5; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; }
    return s / t;
  };
}

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Color();
const _nm = new THREE.Matrix3();

/** Gom nhiều khối thành một BufferGeometry: màu theo đỉnh, glow = độ tự phát sáng. */
export class Geo {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.uv = [];
    this.glow = [];
  }

  vert(p, n, c, glow = 0, u = 0, v = 0) {
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(n[0], n[1], n[2]);
    this.col.push(c.r, c.g, c.b);
    this.uv.push(u, v);
    this.glow.push(glow);
  }

  /** Tam giác mặt phẳng, màu riêng từng đỉnh. */
  tri(a, b, c, ca, cb = ca, cc = ca, glow = 0) {
    _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    _b.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    _n.crossVectors(_a, _b).normalize();
    const n = [_n.x, _n.y, _n.z];
    this.vert(a, n, ca, glow);
    this.vert(b, n, cb, glow);
    this.vert(c, n, cc, glow);
  }

  quad(a, b, c, d, ca, cb = ca, cc = ca, cd = ca, glow = 0) {
    this.tri(a, b, c, ca, cb, cc, glow);
    this.tri(a, c, d, ca, cc, cd, glow);
  }

  /** Thêm geometry của THREE. shade: tối dần về đáy; flat: mặt phẳng kiểu tạc đá. */
  add(geometry, { p = [0, 0, 0], r = [0, 0, 0], s = 1, color = 0xffffff, bottom = null, glow = 0, flat = false, matrix = null } = {}) {
    let g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (flat) { g = g.clone(); g.computeVertexNormals(); }
    const m = matrix || new THREE.Matrix4().compose(
      new THREE.Vector3(...p),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)),
      Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s)
    );
    _nm.getNormalMatrix(m);
    const P = g.attributes.position;
    const N = g.attributes.normal;
    const top = new THREE.Color(color);
    const low = bottom === null ? top : new THREE.Color(bottom);
    if (!g.boundingBox) g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    const flip = m.determinant() < 0;
    for (let i = 0; i < P.count; i++) {
      const k = flip ? i - (i % 3) + (2 - (i % 3)) : i;
      _v.fromBufferAttribute(P, k);
      const t = (_v.y - min.y) / Math.max(1e-6, max.y - min.y);
      _c.copy(low).lerp(top, t);
      _v.applyMatrix4(m);
      _n.fromBufferAttribute(N, k).applyMatrix3(_nm).normalize();
      this.vert([_v.x, _v.y, _v.z], [_n.x, _n.y, _n.z], _c, glow);
    }
    return this;
  }

  /** Ống uốn theo đường cong, bán kính r(t), dùng cho rễ, thân cây, sừng, thân linh thú. */
  sweep(points, radius, { seg = 14, sides = 7, color = 0xffffff, tip = null, flatten = 1, twist = 0, glow = 0, ridge = 0 } = {}) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    const r = typeof radius === 'function' ? radius : (t) => lerp(radius[0], radius[1], t);
    const frames = curve.computeFrenetFrames(seg, false);
    const c0 = new THREE.Color(color);
    const c1 = tip === null ? c0 : new THREE.Color(tip);
    const ring = [];
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      const c = curve.getPointAt(t);
      const rr = Math.max(0.01, r(t));
      const row = [];
      for (let j = 0; j < sides; j++) {
        const a = (j / sides) * Math.PI * 2 + twist * t;
        const k = rr * (1 + (j % 2 ? ridge : -ridge));
        const nx = Math.cos(a);
        const ny = Math.sin(a) * flatten;
        const n = frames.normals[i].clone().multiplyScalar(nx).addScaledVector(frames.binormals[i], ny);
        row.push({ p: [c.x + n.x * k, c.y + n.y * k, c.z + n.z * k], n: n.normalize().toArray() });
      }
      ring.push({ row, col: c0.clone().lerp(c1, t) });
    }
    for (let i = 0; i < seg; i++) {
      for (let j = 0; j < sides; j++) {
        const k = (j + 1) % sides;
        const A = ring[i];
        const B = ring[i + 1];
        const put = (R, q) => this.vert(R.row[q].p, R.row[q].n, R.col, glow);
        put(A, j); put(A, k); put(B, k);
        put(A, j); put(B, k); put(B, j);
      }
    }
    const end = ring[seg];
    const cen = curve.getPointAt(1).toArray();
    for (let j = 0; j < sides; j++) this.tri(end.row[j].p, end.row[(j + 1) % sides].p, cen, end.col, end.col, end.col, glow);
    return this;
  }

  /** Cột đá nhiều cạnh, mặt trên phẳng có viền sáng, thân tối dần xuống vực. */
  rock(cx, cz, rad, top, bottom, { sides = 6, color, cap, rng, taper = 0.9, tilt = 0.12, foot = null }) {
    const ang0 = rng() * 6.28;
    const lip = Math.min(12, rad * 0.2);
    const tall = top - bottom > rad * 2.2;
    const squash = tall ? 0.62 + rng() * 0.38 : 1; // khối đá dài ngắn khác nhau, không đều như tổ ong
    const turn = rng() * 3.14;
    const [ct, st] = [Math.cos(turn), Math.sin(turn)];
    const put = (x, z) => { const [u, v] = [(x * ct + z * st) * 1.12, (-x * st + z * ct) * squash]; return [cx + u * ct - v * st, cz + u * st + v * ct]; };
    const [gx, gz] = [(rng() - 0.5) * 2 * tilt, (rng() - 0.5) * 2 * tilt];
    const rings = tall ? [[1, 0], [0.97 + rng() * 0.1, 0.16 + rng() * 0.1], [1.12 + rng() * 0.12, 0.2 + rng() * 0.1], [1.05 * taper, 0.55], [taper, 1]] : [[1, 0], [taper, 1]];
    const base = Array.from({ length: sides }, (_, i) => {
      const a = ang0 + ((i + (rng() - 0.5) * 0.8) / sides) * Math.PI * 2;
      return [Math.cos(a), Math.sin(a), rad * (0.76 + rng() * 0.42)];
    });
    const side = new THREE.Color(color);
    const topC = new THREE.Color(cap);
    const footC = foot === null ? side.clone().multiplyScalar(0.42) : new THREE.Color(foot);
    const up = base.map(([c, s, r]) => { const [x, z] = put(c * (r - lip), s * (r - lip)); return [x, top + (x - cx) * gx + (z - cz) * gz, z]; });
    const rows = rings.map(([k, t]) => base.map(([c, s, r]) => {
      const [x, z] = put(c * r * k * (0.95 + rng() * 0.1), s * r * k * (0.95 + rng() * 0.1));
      return [x, t ? top + (bottom - top) * t : top - lip * 0.8 + (x - cx) * gx + (z - cz) * gz, z];
    }));
    const cen = [cx, top + rad * 0.03, cz];
    const f = base.map(() => 0.8 + rng() * 0.4);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      this.tri(cen, up[j], up[i], topC.clone().multiplyScalar(0.92 + rng() * 0.16));
      this.quad(up[i], up[j], rows[0][j], rows[0][i], topC.clone().lerp(side, 0.4).multiplyScalar(1.1 + rng() * 0.25));
      for (let k = 0; k < rows.length - 1; k++) {
        const ledge = tall && k === 1;
        const c0 = side.clone().lerp(footC, rings[k][1]).multiplyScalar(f[i]);
        const c1 = side.clone().lerp(footC, rings[k + 1][1]).multiplyScalar(f[i]);
        if (ledge) { c0.lerp(topC, 0.6); c1.lerp(topC, 0.6); }
        this.quad(rows[k][i], rows[k][j], rows[k + 1][j], rows[k + 1][i], c0, c0, c1, c1);
      }
    }
    return this;
  }

  /** Tấm lá: p tâm, n hướng nhìn, size bán kính; normal lấy theo tán để bóng mềm. */
  card(p, n, size, spin, color, normal, color2 = color) {
    _n.set(...n).normalize();
    _a.set(0, 1, 0);
    if (Math.abs(_n.y) > 0.95) _a.set(1, 0, 0);
    _a.cross(_n).normalize();
    _b.crossVectors(_n, _a);
    const [c, s] = [Math.cos(spin) * size, Math.sin(spin) * size];
    const at = (u, v) => [
      p[0] + _a.x * (u * c - v * s) + _b.x * (u * s + v * c),
      p[1] + _a.y * (u * c - v * s) + _b.y * (u * s + v * c),
      p[2] + _a.z * (u * c - v * s) + _b.z * (u * s + v * c),
    ];
    const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => ({ p: at(u, v), uv: [(u + 1) / 2, (v + 1) / 2] }));
    const lowest = Math.min(...q.map((k) => k.p[1]));
    const highest = Math.max(...q.map((k) => k.p[1]));
    for (const k of [0, 1, 2, 0, 2, 3]) {
      const t = (q[k].p[1] - lowest) / Math.max(0.01, highest - lowest);
      this.vert(q[k].p, normal, _c.copy(color2).lerp(color, t), 0, ...q[k].uv);
    }
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('glow', new THREE.Float32BufferAttribute(this.glow, 1));
    g.computeBoundingSphere();
    return g;
  }

  mesh(material, { cast = true, receive = true } = {}) {
    const m = new THREE.Mesh(this.build(), material);
    m.castShadow = cast;
    m.receiveShadow = receive;
    return m;
  }
}

// Đồng hồ và màu vực dùng chung cho mọi shader của map
export const shared = {
  uTime: { value: 0 },
  uAbyssA: { value: new THREE.Color(0x1d2c6b) },
  uAbyssB: { value: new THREE.Color(0x16323f) },
};

/**
 * Vật liệu chuẩn có thêm: chìm dần vào sương vực theo độ cao, tự phát sáng theo đỉnh (glow),
 * viền sáng mép (rim), lá đung đưa (wind).
 */
export function worldMaterial(params, { abyss = false, wind = 0, rim = 0, rimColor = 0xffffff } = {}) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, ...params });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared, { uRim: { value: new THREE.Color(rimColor).multiplyScalar(rim) } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;\nvarying vec3 vWPos;\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vGlow = glow;
        ${wind ? `{
          vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
          float ph = wp.x * 0.011 + wp.z * 0.013;
          transformed.x += (sin(uTime * 1.3 + ph) + 0.4 * sin(uTime * 3.1 + ph * 3.0 + uv.x * 3.0)) * ${wind.toFixed(2)};
          transformed.z += cos(uTime * 1.1 + ph * 1.3 + uv.y * 2.0) * ${(wind * 0.7).toFixed(2)};
        }` : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec4 wq = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wq = instanceMatrix * wq;
          #endif
          vWPos = (modelMatrix * wq).xyz;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;\nvarying vec3 vWPos;\nuniform vec3 uRim, uAbyssA, uAbyssB;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vGlow;
        ${rim ? 'totalEmissiveRadiance += uRim * pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.5);' : ''}`)
      .replace('#include <dithering_fragment>', `${abyss ? `{
          float k = smoothstep(-60.0, -820.0, vWPos.y);
          vec3 fogC = mix(uAbyssA, uAbyssB, smoothstep(1300.0, 2500.0, vWPos.x));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogC, k * 0.94);
        }` : ''}
        #include <dithering_fragment>`);
  };
  mat.customProgramCacheKey = () => `aram|${abyss}|${wind}|${rim}`;
  return mat;
}

export function canvasTex(w, h, draw, { repeat = false, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d', { willReadFrequently: false }), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 8;
  return t;
}

let kitTex = null;
/** Texture dùng chung: chùm lá, đốm sáng mềm, mây sương, vòng phép. */
export function kitTextures() {
  if (kitTex) return kitTex;
  const rng = makeRng(7);
  const noise = makeNoise(99);
  kitTex = {
    leaf: canvasTex(256, 256, (g, w, h) => {
      for (let i = 0; i < 60; i++) {
        const a = rng() * 6.283;
        const r = Math.sqrt(rng()) * w * 0.38;
        const v = 208 + rng() * 47;
        g.save();
        g.translate(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r);
        g.rotate(rng() * 6.283);
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.beginPath();
        g.ellipse(0, 0, 21, 15, 0, 0, 6.283);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,0.35)';
        g.beginPath();
        g.ellipse(-3, -3, 9, 4, 0, 0, 6.283);
        g.fill();
        g.restore();
      }
    }),
    soft: canvasTex(128, 128, (g, w, h) => {
      const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(0.25, 'rgba(255,255,255,0.5)');
      grd.addColorStop(0.6, 'rgba(255,255,255,0.12)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
    }),
    cloud: canvasTex(256, 256, (g, w, h) => {
      const img = g.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        // Trộn 4 góc để lát liền mạch
        const f = (u, v) => noise(u / 32, v / 32, 4);
        const [tx, ty] = [x / w, y / h];
        const n = lerp(lerp(f(x, y), f(x - w, y), tx), lerp(f(x, y - h), f(x - w, y - h), tx), ty);
        const v = clamp01((n - 0.3) * 2.4) * 255;
        const i = (y * w + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      g.putImageData(img, 0, 0);
    }, { repeat: true, srgb: false }),
    ring: canvasTex(512, 512, (g, w) => {
      g.translate(w / 2, w / 2);
      g.strokeStyle = '#fff';
      g.fillStyle = '#fff';
      g.shadowColor = '#fff';
      g.shadowBlur = 14;
      for (const [r, lw] of [[238, 5], [222, 2], [150, 3], [70, 3]]) { g.lineWidth = lw; g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); }
      for (let i = 0; i < 24; i++) {
        g.save();
        g.rotate((i / 24) * Math.PI * 2);
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(-9, -194); g.lineTo(0, -208); g.lineTo(9, -194); g.lineTo(0, -178); g.closePath();
        if (i % 3) g.stroke(); else g.fill();
        g.restore();
      }
      for (let i = 0; i < 6; i++) {
        g.save();
        g.rotate((i / 6) * Math.PI * 2);
        g.lineWidth = 3;
        g.beginPath(); g.moveTo(0, -72); g.bezierCurveTo(46, -92, 40, -130, 0, -148); g.bezierCurveTo(-40, -130, -46, -92, 0, -72); g.stroke();
        g.restore();
      }
    }),
  };
  return kitTex;
}

/** Đốm sáng cộng màu, nhiều đốm gộp trong một Points. */
export function glowPoints(list, { pulse = 0.25 } = {}) {
  const g = new THREE.BufferGeometry();
  const pos = [];
  const col = [];
  const size = [];
  for (const [x, y, z, s, color, k = 1] of list) {
    pos.push(x, y, z);
    _c.set(color).multiplyScalar(k);
    col.push(_c.r, _c.g, _c.b);
    size.push(s);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('size', new THREE.Float32BufferAttribute(size, 1));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { ...shared, uMap: { value: kitTextures().soft }, uScale: pointScale },
    vertexShader: `attribute vec3 color; attribute float size; varying vec3 vC; uniform float uTime, uScale;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float p = 1.0 + ${pulse.toFixed(2)} * sin(uTime * 2.1 + position.x * 0.05 + position.z * 0.07);
        vC = color * p;
        gl_PointSize = size * uScale / -mv.z;
        gl_Position = projectionMatrix * mv;
        // Kéo độ sâu về phía camera nửa cỡ đốm sáng để mặt đất không cắt ngang quầng sáng
        vec4 near = projectionMatrix * vec4(mv.xyz * max(0.5, 1.0 + size * 0.6 / mv.z), 1.0);
        gl_Position.z = near.z / near.w * gl_Position.w;
      }`,
    fragmentShader: `varying vec3 vC; uniform sampler2D uMap;
      void main() { float a = texture2D(uMap, gl_PointCoord).a; gl_FragColor = vec4(vC * a, 1.0); }`,
  }));
  m.frustumCulled = false;
  return m;
}
// Hệ số đổi cỡ đốm sáng từ đơn vị map sang pixel, renderer cập nhật khi đổi cỡ cửa sổ
export const pointScale = { value: 1300 };
