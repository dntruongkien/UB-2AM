import * as THREE from '../vendor/three.module.min.js';

// Phần "máy ảnh": phản chiếu môi trường cho mọi vật liệu, và ở mức Cao thêm quầng sáng nhẹ, tối góc.

function buildEnv(renderer) {
  const s = new THREE.Scene();
  const lit = (r, g, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), side: THREE.DoubleSide });
  const room = new THREE.Mesh(new THREE.BoxGeometry(30, 12, 40), [
    lit(0.10, 0.12, 0.16), lit(0.10, 0.12, 0.16), lit(0.05, 0.06, 0.08), lit(0.07, 0.13, 0.10), lit(0.10, 0.12, 0.16), lit(0.10, 0.12, 0.16)]);
  room.position.y = 4; s.add(room);
  const add = (w, d, x, y, z, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, d), m); o.position.set(x, y, z); s.add(o); };
  const warm = lit(15, 13.6, 11.4);
  for (const x of [-5.2, 5.2]) for (let z = -12; z <= 12; z += 4) add(1.1, 2.2, x, 9.4, z, warm);
  const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(s, 0.02);
  pm.dispose(); s.traverse((o) => { o.geometry?.dispose(); [].concat(o.material || []).forEach((m) => m.dispose()); });
  return rt.texture;
}

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (frag, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: `varying vec2 vUv; ${frag}`, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });

export class Gfx {
  constructor(renderer, scene) {
    this.r = renderer; this.q = 'vua';
    scene.environment = buildEnv(renderer);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false;
    this.flat = new THREE.Scene(); this.flat.add(this.quad);
    this.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const tap = `vec3 four(sampler2D t, vec2 uv, vec2 px){
      return (texture2D(t, uv + px * vec2(-1.,-1.)).rgb + texture2D(t, uv + px * vec2(1.,-1.)).rgb + texture2D(t, uv + px * vec2(-1.,1.)).rgb + texture2D(t, uv + px * vec2(1.,1.)).rgb) * .25; }`;
    this.down = pass(`uniform sampler2D t; uniform vec2 px; uniform float cut; ${tap}
      void main(){ vec3 c = min(four(t, vUv, px), vec3(12.)); float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * (cut > 0. ? smoothstep(cut, cut * 2., l) : 1.), 1.); }`,
    { t: { value: null }, px: { value: new THREE.Vector2() }, cut: { value: 0 } });
    this.upm = pass(`uniform sampler2D t; uniform vec2 px; ${tap} void main(){ gl_FragColor = vec4(four(t, vUv, px) * .8, 1.); }`,
      { t: { value: null }, px: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.final = pass(`uniform sampler2D t; uniform sampler2D b; void main(){
        vec3 c = texture2D(t, vUv).rgb + texture2D(b, vUv).rgb * .11;
        vec2 d = vUv - .5; c *= 1. - dot(d, d) * .62;
        float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, 1.1);
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`, { t: { value: null }, b: { value: null } }, { toneMapped: true });
  }

  setQuality(q) { this.q = q; this.free(); this.scale = 1; this.ms = 16; this.t0 = 0; this.hold = 0; this.before = 0; this.stop = false; }

  /** Máy không giữ nổi 60 hình/giây thì tự hạ độ phân giải từng nấc; hạ mà không nhanh hơn thì trả lại. */
  tune(resize) {
    const now = performance.now(), d = now - this.t0; this.t0 = now;
    if (this.stop || d > 150) return;
    this.ms += (d - this.ms) * 0.04; this.hold += d;
    if (this.hold < 1800) return;
    if (this.before && this.ms > this.before * 0.97) { this.scale = Math.min(1, this.scale + 0.12); this.stop = true; resize(); return; }
    this.before = 0;
    if (this.ms < 18.5) return;
    if (this.scale < 0.7) { this.stop = true; return; }
    this.before = this.ms; this.scale -= 0.12; this.hold = 0; resize();
  }

  free() { this.main?.dispose(); this.chain?.forEach((c) => c.dispose()); this.main = this.chain = null; }

  alloc() {
    const s = this.r.getDrawingBufferSize(new THREE.Vector2()), o = { type: THREE.HalfFloatType, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(s.x, s.y, { type: THREE.HalfFloatType, samples: 4 });
    this.chain = [2, 4, 8, 16, 32].map((k) => new THREE.WebGLRenderTarget(Math.max(1, s.x / k | 0), Math.max(1, s.y / k | 0), o));
  }

  blit(mat, src, dst) {
    this.quad.material = mat;
    mat.uniforms.t.value = src.texture; mat.uniforms.px?.value.set(1 / src.width, 1 / src.height);
    this.r.setRenderTarget(dst); this.r.render(this.flat, this.ortho);
  }

  render(scene, cam) {
    const r = this.r;
    if (this.q !== 'cao') { r.render(scene, cam); return; }
    if (!this.main) this.alloc();
    const shadows = r.shadowMap.autoUpdate, keep = r.autoClear;
    r.setRenderTarget(this.main); r.render(scene, cam);
    r.shadowMap.autoUpdate = false;
    let src = this.main;
    this.chain.forEach((c, i) => { this.down.uniforms.cut.value = i ? 0 : 1.1; this.blit(this.down, src, c); src = c; });
    r.autoClear = false;
    for (let i = this.chain.length - 1; i > 0; i--) this.blit(this.upm, this.chain[i], this.chain[i - 1]);
    r.autoClear = keep;
    this.final.uniforms.b.value = this.chain[0].texture;
    this.blit(this.final, this.main, null);
    r.shadowMap.autoUpdate = shadows;
  }
}
