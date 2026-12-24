import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createHeroMesh, updateHeroMesh, createBasketball, createSyringe, createShuttlecock, createBilliardBall, createBoxingGlove, createPrincessBoxingGlove } from './animator.js';
import { polishHeroMesh, updateHeroPolish } from './heroPolish.js';
import { HeroFX } from './fx.js';
import { createVoidEye, createKunai } from './bachAssets.js';
import { MinhAnhFX } from './minhAnhAssets.js';
import { DangFX } from './dangAssets.js';
import { VanhFX } from './vanhAssets.js';
import { KaiFX, createDice } from './kaiAssets.js';
import { buildAramWorld } from './aramWorld.js';
import { buildStructures, updateStructures, buildRelic, MinionArmy } from './aramUnits.js';
import { pointScale } from './aramKit.js';
import { gfx, onGfxChange, pixelRatio, setLiteMaterials, thinLeaves, setSunShadow, LEAF_KEEP } from './graphics.js';

// Bi số 8: cầu đen bóng, vòng tròn trắng có số 8, quầng tím mờ khi chờ dịch chuyển
function createEightBall(radius) {
  const g = new THREE.Group();
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 20, 16),
    new THREE.MeshStandardMaterial({ color: 0x0b0b0f, roughness: 0.18, metalness: 0.15 }),
  );
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(32, 32, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0b0b0f';
  ctx.font = 'bold 44px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('8', 32, 35);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Mesh(
    new THREE.CircleGeometry(radius * 0.48, 20),
    new THREE.MeshBasicMaterial({ map: tex }),
  );
  label.position.y = radius * 0.99;
  label.rotation.x = -Math.PI / 2;
  const label2 = label.clone();
  label2.position.y = -radius * 0.99;
  label2.rotation.x = Math.PI / 2;
  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.45, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  g.add(sphere, label, label2, glow);
  g.userData.glow = glow;
  sphere.castShadow = true;
  return g;
}

// Màu thanh máu, chấm minimap và vòng dưới chân: mình, phe mình, phe địch.
const SIDE_COLORS = { me: '#4ade80', ally: '#3b82f6', enemy: '#ef4444' };

export class GameRenderer {
  constructor(canvas, config) {
    this.canvas = canvas;
    this.hudCanvas = document.getElementById('hud-canvas');
    this.hudCtx = this.hudCanvas.getContext('2d');
    this.config = config;

    // WebGL 3D Renderer
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: gfx.aa, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1a2a66);
    this.scene.fog = new THREE.FogExp2(0x22337a, 0.00012);

    // Camera cố định góc nghiêng từ trên cao kiểu LoL / Liên Quân (~53 độ)
    this.camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 20, 8000);
    this.camTarget = new THREE.Vector3(1800, 0, 1400);
    this.zoom = 1.0;
    this.viewerTeam = 'blue';

    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._rayHit = new THREE.Vector3();
    this._projVec = new THREE.Vector3();
    this._ndc = new THREE.Vector2();
    this._stHpMap = new Map();
    this.autoScale = 1;

    this.heroMeshes = new Map();
    this.relicMeshes = new Map();
    this.bushMeshes = [];
    this.projMeshes = [];
    this.effectMeshes = [];

    this._setupLights();
    this._buildAramMap();
    this._buildPrisonArena();
    this.fx = new HeroFX(this.scene, config);
    this.maFx = new MinhAnhFX(this.scene, this.fx);
    this.dangFx = new DangFX(this.scene, this.fx);
    this.vanhFx = new VanhFX(this.scene, this.fx);
    this.kaiFx = new KaiFX(this.scene, this.fx);
    this._fxDt = 0;
    this.applyGraphics();
    onGfxChange(() => this.applyGraphics());
  }

  _buildPrisonArena() {
    const cx = 1800;
    const cz = -1200;
    const half = 360;
    const group = new THREE.Group();
    group.position.set(cx, 0, cz);

    // Sàn bê tông tối màu kẻ ô (to gấp 1.5 lần)
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(half * 2 + 32, 18, half * 2 + 32),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.92, metalness: 0.08 })
    );
    floor.position.y = -9;
    floor.receiveShadow = true;
    group.add(floor);

    const gridHelper = new THREE.GridHelper(half * 2, 18, 0x1e293b, 0x1e293b);
    gridHelper.position.y = 0.6;
    group.add(gridHelper);

    // Bệ tường thấp & 4 trụ góc bê tông nặng
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.15 });
    const barMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.82, roughness: 0.32 });
    const pillarGeo = new THREE.BoxGeometry(32, 138, 32);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const pillar = new THREE.Mesh(pillarGeo, wallMat);
        pillar.position.set(sx * half, 69, sz * half);
        pillar.castShadow = true;
        group.add(pillar);
      }
    }

    // Chân tường bao quanh + thanh chắn sắt đứng 4 mặt
    const barGeo = new THREE.CylinderGeometry(3.4, 3.4, 126, 8);
    const barCount = 19;
    for (const side of [-1, 1]) {
      const curbZ = new THREE.Mesh(new THREE.BoxGeometry(half * 2, 18, 16), wallMat);
      curbZ.position.set(0, 9, side * half);
      const topZ = new THREE.Mesh(new THREE.BoxGeometry(half * 2, 10, 14), barMat);
      topZ.position.set(0, 126, side * half);
      group.add(curbZ, topZ);

      const curbX = new THREE.Mesh(new THREE.BoxGeometry(16, 18, half * 2), wallMat);
      curbX.position.set(side * half, 9, 0);
      const topX = new THREE.Mesh(new THREE.BoxGeometry(14, 10, half * 2), barMat);
      topX.position.set(side * half, 126, 0);
      group.add(curbX, topX);

      for (let i = 1; i < barCount; i++) {
        const pos = -half + (i / barCount) * (half * 2);
        const bz = new THREE.Mesh(barGeo, barMat);
        bz.position.set(pos, 64, side * half);
        const bx = new THREE.Mesh(barGeo, barMat);
        bx.position.set(side * half, 64, pos);
        group.add(bz, bx);
      }
    }

    // Đèn vàng áp mái rọi giữa buồng giam
    const cellLight = this.prisonLight = new THREE.PointLight(0xfde68a, 2.4, 1050, 1.0);
    cellLight.position.set(0, 230, 0);
    group.add(cellLight);

    // Vòng cảnh báo vàng giữa sàn
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(half - 16, half - 6, 48),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.25, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.8;
    group.add(ring);

    this.prisonArena = group;
    this.scene.add(group);
  }

  adjustZoom(delta) {
    this.zoom = Math.max(0.65, Math.min(1.5, this.zoom + delta));
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const rawDpr = window.devicePixelRatio || 1;
    const dpr = Math.min(rawDpr, 2); // thanh máu và tên luôn nét, chỉ cảnh 3D đổi độ nét
    const sceneDpr = pixelRatio() * this.autoScale;
    this.renderer.setPixelRatio(sceneDpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    this.hudCanvas.width = Math.floor(w * dpr);
    this.hudCanvas.height = Math.floor(h * dpr);
    this.hudCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    pointScale.value = (h * sceneDpr) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
  }

  screenToWorld(screenX, screenY) {
    this._ndc.set(
      (screenX / window.innerWidth) * 2 - 1,
      -(screenY / window.innerHeight) * 2 + 1
    );
    this.raycaster.setFromCamera(this._ndc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.groundPlane, this._rayHit);
    if (hit) return { x: hit.x, z: hit.z };
    return { x: this.camTarget.x, z: this.camTarget.z };
  }

  _minimapRect() {
    const size = 168;
    return { size, x: window.innerWidth - size - 14, y: window.innerHeight - size - 14 };
  }

  /** Điểm trên minimap ứng với chỗ nào trên map; ngoài minimap thì null, trừ khi `clamp` (đang kéo dở). */
  minimapToWorld(screenX, screenY, clamp = false) {
    const { size, x, y } = this._minimapRect();
    let u = (screenX - x) / size;
    let v = (screenY - y) / size;
    if (!clamp && (u < 0 || u > 1 || v < 0 || v > 1)) return null;
    u = Math.max(0, Math.min(1, u));
    v = Math.max(0, Math.min(1, v));
    if (this.viewerTeam === 'red') { u = 1 - u; v = 1 - v; } // minimap đội đỏ xoay 180 độ
    return { x: u * this.config.map.width, y: v * this.config.map.height };
  }

  _setupLights() {
    const amb = new THREE.AmbientLight(0xf1f5f9, 0.62);
    this.scene.add(amb);

    const hemi = new THREE.HemisphereLight(0xc4b5fd, 0x1e293b, 1.05);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xfff1f2, 1.38);
    dir.position.set(1200, 1700, 1800);
    dir.castShadow = true;
    dir.shadow.mapSize.width = 2048;
    dir.shadow.mapSize.height = 2048;
    dir.shadow.camera.near = 200;
    dir.shadow.camera.far = 5000;
    const d = 1250; // bóng chỉ phủ quanh camera (xem _followSun) nên nét hơn
    dir.shadow.camera.left = -d;
    dir.shadow.camera.right = d;
    dir.shadow.camera.top = d;
    dir.shadow.camera.bottom = -d;
    this.dirLight = dir;
    this.scene.add(dir, dir.target);
  }

  // Dời vùng đổ bóng theo camera, bám lưới điểm ảnh của shadow map để bóng không rung
  _followSun() {
    const dir = this.dirLight;
    const step = 2500 / dir.shadow.mapSize.width * 8;
    const x = Math.round(this.camTarget.x / step) * step;
    const z = Math.round(this.camTarget.z / step) * step;
    dir.target.position.set(x, 0, z);
    dir.position.set(x + 1200, 1700, z + 1800);
  }

  // Độ nét tự chỉnh khi máy giật (0.6 đến 1)
  setAutoScale(k) {
    this.autoScale = k;
    this.resize();
  }

  /** Áp cài đặt đồ họa đang chọn (graphics.js) lên toàn bộ cảnh ARAM. */
  applyGraphics() {
    const { detail, fx } = gfx;
    setSunShadow(this.renderer, this.dirLight, [1024, 2048]);
    const { group, petals } = this.world;
    const lite = detail === 0;
    setLiteMaterials(group, lite);
    for (const g of this.structureMeshes.values()) setLiteMaterials(g, lite);
    for (const g of this.relicMeshes.values()) setLiteMaterials(g, lite);
    this.army.setLite(lite);
    group.traverse((o) => {
      if (o.name === 'leaves') thinLeaves(o, LEAF_KEEP[detail]);
      if (o.name === 'extra') o.visible = !lite;
    });
    petals.visible = fx > 0;
    this.prisonLight.visible = !lite;
    this.renderer.toneMappingExposure = lite ? 1.16 : 1.1;
    this.fx.setQuality(['low', 'medium', 'high'][fx]);
    this.resize();
  }

  _buildAramMap() {
    this.world = buildAramWorld(this.scene, this.config);
    this.structureMeshes = buildStructures(this.scene, this.config);
    this.army = new MinionArmy(this.scene, this.config);
    this.structList = this.config.structures.map((s) => ({ ...s }));
    for (const r of (this.config.relics || [])) {
      const g = buildRelic(r);
      this.scene.add(g);
      this.relicMeshes.set(r.id, g);
    }

    // Bụi cỏ 3D sử dụng mô hình grass02.glb (nhiều cụm xoay/tỉ lệ tự nhiên, mờ mượt khi đứng trong & đung đưa theo gió)
    const seededRand = (seed) => {
      const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
      return x - Math.floor(x);
    };

    const bushBuilders = [];
    for (let bi = 0; bi < this.config.bushes.length; bi++) {
      const b = this.config.bushes[bi];
      const bGroup = new THREE.Group();
      const isRedZone = b.x + b.y > 3200;
      const cx = b.x + b.w / 2;
      const cz = b.y + b.h / 2;
      bGroup.position.set(cx, 0, cz);

      // Nụ hoa phát sáng / đom đóm lơ lửng trên tán cỏ cao
      const blossomMat = new THREE.MeshBasicMaterial({
        color: isRedZone ? 0xf9a8d4 : 0x67e8f9,
        transparent: true,
        opacity: 0.88,
      });
      const petals = [];
      for (let i = 0; i < 6; i++) {
        const s = bi * 500 + i * 13;
        const px = (seededRand(s + 1) - 0.5) * b.w * 0.72;
        const pz = (seededRand(s + 2) - 0.5) * b.h * 0.62;
        const py = 46 + seededRand(s + 3) * 26;
        const bud = new THREE.Mesh(
          new THREE.OctahedronGeometry(2.2 + seededRand(s + 4) * 1.4, 0),
          blossomMat
        );
        bud.position.set(px, py, pz);
        bGroup.add(bud);
        petals.push({ mesh: bud, baseY: py, phase: seededRand(s + 5) * Math.PI * 2 });
      }

      this.scene.add(bGroup);
      const entry = {
        cfg: b,
        bGroup,
        isRedZone,
        blossomMat,
        petals,
        modelMats: [],
        modelClumps: [],
        opacity: 0.98,
      };
      this.bushMeshes.push(entry);
      bushBuilders.push({ bi, entry });
    }

    const grassLoader = new GLTFLoader();
    grassLoader.load(
      '/models/grass02.glb',
      (gltf) => {
        const template = gltf.scene;
        for (const { bi, entry } of bushBuilders) {
          const b = entry.cfg;
          const bushMats = [];
          const cols = 4;
          const rows = 3;
          const clumpCount = cols * rows;

          // Sắp xếp 12 cụm grass02.glb dày, cao, to theo 3 hàng so le phủ kín bụi cỏ
          for (let i = 0; i < clumpCount; i++) {
            const s = bi * 200 + i * 17;
            const clone = template.clone(true);
            clone.traverse((child) => {
              if (!child.isMesh) return;
              child.castShadow = true;
              child.receiveShadow = true;
              const orig = child.material;
              const mat = orig.clone();
              mat.transparent = true;
              mat.alphaTest = 0.08;
              mat.side = THREE.DoubleSide;
              mat.opacity = entry.opacity;
              mat.depthWrite = true;
              // Pha nhẹ sắc xanh ngọc / xanh rừng cho hợp hai cánh bản đồ
              if (mat.color) {
                mat.color.multiply(new THREE.Color(entry.isRedZone ? 0xc8e8a0 : 0x7fb4d8));
              }
              child.material = mat;
              bushMats.push(mat);
            });

            const col = i % cols;
            const row = Math.floor(i / cols);
            const rowOffset = row === 1 ? 0.12 : -0.06;
            const baseX = (((col + 0.5) / cols) - 0.5 + rowOffset) * (b.w * 0.86);
            const baseZ = (((row + 0.5) / rows) - 0.5) * (b.h * 0.68);
            const jitterX = (seededRand(s + 1) - 0.5) * 18;
            const jitterZ = (seededRand(s + 2) - 0.5) * 14;
            const scaleBase = 24.0 + seededRand(s + 3) * 7.0;
            const scaleY = scaleBase * (1.22 + seededRand(s + 4) * 0.34);

            const pivot = new THREE.Group();
            pivot.position.set(baseX + jitterX, 0, baseZ + jitterZ);
            clone.rotation.y = seededRand(s + 5) * Math.PI * 2;
            clone.scale.set(scaleBase, scaleY, scaleBase);
            pivot.add(clone);
            entry.bGroup.add(pivot);
            entry.modelClumps.push({ obj: pivot, phase: seededRand(s + 6) * Math.PI * 2 });
          }

          entry.modelMats = bushMats;
        }
      },
      undefined,
      (err) => {
        console.warn('Không tải được /models/grass02.glb:', err);
      }
    );

  }

  _syncDynamicObjects(state, myId, timeSec) {
    // Xoay tinh thể trụ/nhà chính (tái sử dụng Map, tránh cộng dồn sai số position.y)
    const stHpMap = this._stHpMap;
    stHpMap.clear();
    for (let i = 0; i < state.structures.length; i++) {
      const s = state.structures[i];
      stHpMap.set(s.id, s);
    }
    updateStructures(this.structureMeshes, stHpMap, timeSec);

    // Relics
    for (const r of (state.relics || [])) {
      const grp = this.relicMeshes.get(r.id);
      if (grp) {
        grp.visible = r.active;
        if (grp.userData.cross) grp.userData.cross.rotation.y = timeSec * 0.8;
      }
    }

    // Bụi cỏ mờ mượt khi người chơi đứng trong + hiệu ứng đung đưa theo gió
    const viewed = state.heroes.find((h) => h.id === (this.focus?.targetId ?? myId));
    for (const bm of this.bushMeshes) {
      const inside = viewed && viewed.alive &&
        viewed.x >= bm.cfg.x && viewed.x <= bm.cfg.x + bm.cfg.w &&
        viewed.y >= bm.cfg.y && viewed.y <= bm.cfg.y + bm.cfg.h;
      const targetOp = inside ? 0.34 : 0.98;
      bm.opacity += (targetOp - bm.opacity) * 0.14;
      if (bm.modelMats) {
        for (const m of bm.modelMats) {
          m.opacity = bm.opacity;
          m.depthWrite = bm.opacity > 0.6;
        }
      }
      if (bm.baseMat) bm.baseMat.opacity = inside ? 0.42 : 0.86;
      if (bm.rimMat) bm.rimMat.opacity = inside ? 0.48 : 0.22;
      if (bm.blossomMat) bm.blossomMat.opacity = bm.opacity * 0.9;

      // Gió lay nhẹ các cụm cỏ 3D (grass02.glb)
      if (bm.modelClumps) {
        for (const c of bm.modelClumps) {
          const sway = Math.sin(timeSec * 1.65 + c.phase) * 0.045;
          c.obj.rotation.x = sway;
          c.obj.rotation.z = sway * 0.65;
        }
      }
      if (bm.petals) {
        for (const p of bm.petals) {
          p.mesh.position.y = p.baseY + Math.sin(timeSec * 2.2 + p.phase) * 2.4;
          p.mesh.rotation.y = timeSec * 1.1 + p.phase;
        }
      }
    }

    // Tướng 3D
    const activeHeroIds = new Set();
    for (const h of state.heroes) {
      activeHeroIds.add(h.id);
      let mesh = this.heroMeshes.get(h.id);
      // Model phải khớp đúng tướng/đội/góc nhìn hiện tại. Id người chơi được giữ lại giữa các
      // trận (và khi đổi tướng), nên nếu chỉ tra theo id sẽ dùng lại model của tướng cũ.
      const ringColor = h.id === myId ? SIDE_COLORS.me : this._sideColor(h.team);
      const heroKey = `${h.heroId}|${h.team}|${ringColor}`;
      if (mesh && mesh.userData.heroKey !== heroKey) {
        this._disposeHeroMesh(mesh);
        this.heroMeshes.delete(h.id);
        mesh = null;
      }
      if (!mesh) {
        const cfg = this.config.heroes[h.heroId] || Object.values(this.config.heroes)[0];
        mesh = createHeroMesh(h, cfg, h.id === myId, ringColor);
        polishHeroMesh(mesh, { ...h, team: h.team === this.viewerTeam ? 'blue' : 'red' }, cfg, h.id === myId); // viền sáng cũng theo phe người xem
        mesh.userData.heroKey = heroKey;
        this.scene.add(mesh);
        this.heroMeshes.set(h.id, mesh);
      }
      mesh.visible = h.alive;
      if (h.alive) {
        updateHeroMesh(mesh, h, timeSec);
        updateHeroPolish(mesh, h, timeSec, this._fxDt);
      }
    }
    for (const [id, mesh] of this.heroMeshes.entries()) {
      if (!activeHeroIds.has(id)) {
        this._disposeHeroMesh(mesh);
        this.heroMeshes.delete(id);
      }
    }

    // Lính
    for (const s of this.structList) s.hp = stHpMap.get(s.id)?.hp ?? 0;
    this.army.update(state, this.structList, timeSec, this._fxDt);

    // Đạn 3D (hỗ trợ cả cầu tròn lẫn vòng cung chém kiếm)
    while (this.projMeshes.length < state.projectiles.length) {
      const grp = new THREE.Group();
      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(1, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      const arcGroup = new THREE.Group();
      const arcMain = new THREE.Mesh(
        new THREE.TorusGeometry(1.15, 0.24, 6, 18, Math.PI * 0.9),
        new THREE.MeshBasicMaterial({ color: 0x09090b })
      );
      arcMain.rotation.x = Math.PI / 2;
      arcMain.rotation.z = -Math.PI * 0.45;
      const arcRim = new THREE.Mesh(
        new THREE.TorusGeometry(1.22, 0.08, 6, 18, Math.PI * 0.9),
        new THREE.MeshBasicMaterial({ color: 0xa855f7 })
      );
      arcRim.rotation.x = Math.PI / 2;
      arcRim.rotation.z = -Math.PI * 0.45;
      arcGroup.add(arcMain, arcRim);
      const flaskGroup = new THREE.Group();
      const flaskGlass = new THREE.MeshPhysicalMaterial({ color: 0xe0f2fe, roughness: 0.2, transparent: true, opacity: 0.62, side: THREE.DoubleSide });
      const flaskLiquid = new THREE.MeshBasicMaterial({ color: 0xa3e635 });
      const bottle = new THREE.Mesh(
        new THREE.LatheGeometry([
          new THREE.Vector2(0, 0), new THREE.Vector2(7.2, 0), new THREE.Vector2(8.8, 1.8),
          new THREE.Vector2(8.8, 4.5), new THREE.Vector2(7.2, 10), new THREE.Vector2(4.7, 16),
          new THREE.Vector2(3.1, 19), new THREE.Vector2(3.1, 27), new THREE.Vector2(0, 27),
        ], 12),
        flaskGlass,
      );
      bottle.rotation.z = -Math.PI / 2;
      const liquid = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 6.2, 8, 12), flaskLiquid);
      liquid.position.x = 5.3;
      liquid.rotation.z = -Math.PI / 2;
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 8, 10), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.4 }));
      neck.position.x = 23;
      neck.rotation.z = -Math.PI / 2;
      const lip = new THREE.Mesh(new THREE.TorusGeometry(3.15, 0.65, 6, 14), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.4 }));
      lip.position.x = 27;
      lip.rotation.y = Math.PI / 2;
      flaskGroup.add(bottle, liquid, neck, lip);
      flaskGroup.visible = false;
      const ballGroup = createBasketball(6.8);
      ballGroup.visible = false;
      const billiardBallGroup = createBilliardBall(6.5);
      billiardBallGroup.visible = false;
      // Bi số 8 (Đạt Trịnh chiêu E)
      const eightBallGroup = createEightBall(8.5);
      eightBallGroup.visible = false;
      const shuttlecockGroup = createShuttlecock();
      shuttlecockGroup.visible = false;
      const syringeGroup = createSyringe();
      syringeGroup.visible = false;
      const syringeAura = new THREE.Group();
      const auraShell = new THREE.Mesh(
        new THREE.CapsuleGeometry(6.3, 31, 5, 10),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.16, wireframe: true })
      );
      auraShell.rotation.z = -Math.PI / 2;
      const auraCore = new THREE.Mesh(
        new THREE.SphereGeometry(7.2, 12, 10),
        new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.13 })
      );
      const auraRings = [];
      for (const x of [-9, 0, 9]) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(8.4, 0.68, 6, 18),
          new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.7 })
        );
        ring.rotation.y = Math.PI / 2;
        ring.position.x = x;
        auraRings.push(ring);
      }
      syringeAura.add(auraShell, auraCore, ...auraRings);
      syringeAura.visible = false;
      syringeGroup.add(syringeAura);
      syringeGroup.userData.aura = { group: syringeAura, auraShell, auraCore, auraRings };

      const boxingGloveGroup = createBoxingGlove(0.9);
      boxingGloveGroup.visible = false;

      // Đạn súng lục (Dũng đánh thường)
      const bulletGroup = new THREE.Group();
      const bulletTip = new THREE.Mesh(
        new THREE.ConeGeometry(2.6, 8.5, 8),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 })
      );
      bulletTip.rotation.z = -Math.PI / 2;
      bulletTip.position.x = 4.2;
      const bulletTrail = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1, 0.3, 18, 6),
        new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.72 })
      );
      bulletTrail.rotation.z = Math.PI / 2;
      bulletTrail.position.x = -8.5;
      bulletGroup.add(bulletTip, bulletTrail);
      bulletGroup.visible = false;

      // Dây xích sắt (Dũng chiêu E)
      const chainGroup = new THREE.Group();
      const chainLine = new THREE.Mesh(
        new THREE.CylinderGeometry(4.0, 4.0, 1, 6),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8, roughness: 0.3 })
      );
      chainLine.rotation.z = Math.PI / 2;
      const chainHook = new THREE.Mesh(
        new THREE.TorusGeometry(12.4, 3.0, 6, 12, Math.PI * 1.4),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.25 })
      );
      chainHook.rotation.x = Math.PI / 2;
      chainGroup.add(chainLine, chainHook);
      chainGroup.visible = false;

      // Còng tay bạc (Dũng chiêu R)
      const cuffsGroup = new THREE.Group();
      const cuffMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.88, roughness: 0.2 });
      const cuffL = new THREE.Mesh(new THREE.TorusGeometry(6.2, 1.4, 8, 16), cuffMat);
      cuffL.rotation.x = Math.PI / 2;
      cuffL.position.z = -7.2;
      const cuffR = cuffL.clone();
      cuffR.position.z = 7.2;
      const cuffLink = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 6.2, 6), cuffMat);
      cuffLink.rotation.x = Math.PI / 2;
      cuffsGroup.add(cuffL, cuffR, cuffLink);
      cuffsGroup.visible = false;

      const boxingGloveV2Group = new THREE.Group();
      const v2Glove = createPrincessBoxingGlove(1.35);
      const v2Ring = new THREE.Mesh(
        new THREE.TorusGeometry(9.5, 0.9, 8, 18),
        new THREE.MeshBasicMaterial({ color: 0xf9a8d4, transparent: true, opacity: 0.65 }),
      );
      v2Ring.rotation.y = Math.PI / 2;
      v2Ring.position.set(-2, 0, 0);
      boxingGloveV2Group.add(v2Glove, v2Ring);
      boxingGloveV2Group.visible = false;

      // Vanh: 3 vết xước mèo cào phát sáng bay về phía trước
      const catClawSlashGroup = new THREE.Group();
      const clawOuterMat = new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
      const clawCoreMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb, transparent: true, opacity: 0.96, side: THREE.DoubleSide });
      const clawGlowMat = new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
      const clawSpecs = [
        { z: -7.5, y: 2.2, len: 1.0, spread: -0.14 },
        { z: 0.0, y: 0.0, len: 1.24, spread: 0.0 },
        { z: 7.5, y: -2.2, len: 1.0, spread: 0.14 },
      ];
      for (const spec of clawSpecs) {
        const scratch = new THREE.Group();
        const outerArc = new THREE.Mesh(new THREE.RingGeometry(11.5, 14.8, 18, 1, -Math.PI * 0.34, Math.PI * 0.68), clawOuterMat);
        outerArc.rotation.x = Math.PI / 2;
        const coreArc = new THREE.Mesh(new THREE.RingGeometry(12.6, 13.9, 18, 1, -Math.PI * 0.3, Math.PI * 0.6), clawCoreMat);
        coreArc.rotation.x = Math.PI / 2;
        coreArc.position.y = 0.25;
        const tailGlow = new THREE.Mesh(new THREE.RingGeometry(8.5, 13.2, 16, 1, -Math.PI * 0.38, Math.PI * 0.76), clawGlowMat);
        tailGlow.rotation.x = Math.PI / 2;
        tailGlow.position.y = -0.2;
        scratch.add(outerArc, coreArc, tailGlow);
        scratch.scale.set(spec.len, 1, 0.52);
        scratch.position.set(-2.5, spec.y, spec.z);
        scratch.rotation.y = spec.spread;
        catClawSlashGroup.add(scratch);
      }
      catClawSlashGroup.visible = false;

      // Kai: đồng xu bet casino đỏ-vàng-trắng xoay tròn phát sáng bay về phía trước
      const casinoChipGroup = new THREE.Group();
      const chipRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.32, metalness: 0.25 });
      const chipWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
      const chipGoldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.38, roughness: 0.25, metalness: 0.72 });
      const chipDisc = new THREE.Mesh(new THREE.CylinderGeometry(8.8, 8.8, 2.2, 22), chipRedMat);
      const chipInner = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.2, 2.35, 18), chipWhiteMat);
      const chipCore = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 2.48, 16), chipGoldMat);
      casinoChipGroup.add(chipDisc, chipInner, chipCore);
      for (let s = 0; s < 6; s++) {
        const ang = (s / 6) * Math.PI * 2;
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.32, 1.5), chipWhiteMat);
        stripe.position.set(Math.cos(ang) * 7.6, 0, Math.sin(ang) * 7.6);
        stripe.rotation.y = -ang;
        casinoChipGroup.add(stripe);
      }
      const chipAura = new THREE.Mesh(
        new THREE.TorusGeometry(10.6, 0.75, 8, 24),
        new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.65 })
      );
      chipAura.rotation.x = Math.PI / 2;
      casinoChipGroup.add(chipAura);
      casinoChipGroup.visible = false;

      grp.add(orb, arcGroup, flaskGroup, ballGroup, billiardBallGroup, eightBallGroup, shuttlecockGroup, syringeGroup, boxingGloveGroup, boxingGloveV2Group, catClawSlashGroup, casinoChipGroup, bulletGroup, chainGroup, cuffsGroup);
      // Bách: con mắt hư không (Q) và kunai khổng lồ (R)
      const voidEye = createVoidEye(50);
      voidEye.visible = false;
      const kunaiGroup = createKunai(72);
      kunaiGroup.visible = false;
      const kaiDice = createDice(); // Kai Q
      kaiDice.visible = false;
      grp.add(voidEye, kunaiGroup, kaiDice);
      grp.userData = { orb, arcGroup, arcMain, arcRim, flaskGroup, ballGroup, billiardBallGroup, eightBallGroup, shuttlecockGroup, syringeGroup, boxingGloveGroup, boxingGloveV2Group, catClawSlashGroup, casinoChipGroup, bulletGroup, chainGroup, chainLine, chainHook, cuffsGroup };
      grp.userData.voidEye = voidEye;
      grp.userData.kunaiGroup = kunaiGroup;
      grp.userData.kaiDice = kaiDice;
      this.scene.add(grp);
      this.projMeshes.push(grp);
    }
    for (let i = 0; i < this.projMeshes.length; i++) {
      const grp = this.projMeshes[i];
      if (i < state.projectiles.length) {
        const p = state.projectiles[i];
        grp.visible = true;
        grp.position.set(p.x, 26, p.y);
        grp.userData.lastX = grp.userData.curX;
        grp.userData.lastY = grp.userData.curY;
        grp.userData.curX = p.x;
        grp.userData.curY = p.y;
        const { orb, arcGroup, arcMain, arcRim, flaskGroup, ballGroup, billiardBallGroup, eightBallGroup, shuttlecockGroup, syringeGroup, boxingGloveGroup, boxingGloveV2Group, catClawSlashGroup, casinoChipGroup, bulletGroup, chainGroup, chainLine, chainHook, cuffsGroup } = grp.userData;
        eightBallGroup.visible = false;
        orb.visible = false;
        grp.userData.voidEye.visible = false;
        grp.userData.kunaiGroup.visible = false;
        grp.userData.kaiDice.visible = false;
        arcGroup.visible = false;
        flaskGroup.visible = false;
        ballGroup.visible = false;
        billiardBallGroup.visible = false;
        shuttlecockGroup.visible = false;
        syringeGroup.visible = false;
        boxingGloveGroup.visible = false;
        boxingGloveV2Group.visible = false;
        catClawSlashGroup.visible = false;
        casinoChipGroup.visible = false;
        bulletGroup.visible = false;
        chainGroup.visible = false;
        cuffsGroup.visible = false;

        if (p.shape === 'slash_arc') {
          arcGroup.visible = true;
          arcGroup.scale.set(p.r * 1.6, 1, p.r * 1.6);
          arcGroup.rotation.y = -(p.angle || 0);
          arcMain.material.color.set(p.color || '#09090b');
          if (arcRim) arcRim.material.color.set(p.color === '#a855f7' ? '#f3e8ff' : '#a855f7');
        } else if (p.shape === 'lab_flask') {
          flaskGroup.visible = true;
          flaskGroup.rotation.y = -(p.angle || 0);
          flaskGroup.rotation.x = Math.sin(timeSec * 24 + p.x) * 0.28;
          flaskGroup.children[1].material.color.set(p.color || '#a3e635');
        } else if (p.shape === 'basketball') {
          ballGroup.visible = true;
          ballGroup.rotation.z = -timeSec * 14;
          ballGroup.rotation.y = -(p.angle || 0);
          ballGroup.rotation.x = timeSec * 5;
        } else if (p.shape === 'billiard_ball') {
          billiardBallGroup.visible = true;
          billiardBallGroup.scale.setScalar((p.r || 9) / 9);
          billiardBallGroup.rotation.y = -(p.angle || 0);
          billiardBallGroup.rotation.x = timeSec * 8;
          billiardBallGroup.rotation.z = timeSec * 5;
        } else if (p.shape === 'eight_ball') {
          eightBallGroup.visible = true;
          grp.position.y = 9;
          // lăn theo hướng bay, chậm dần khi dừng (lắc nhẹ chờ dịch chuyển)
          eightBallGroup.rotation.y = -(p.angle || 0);
          const rolling = grp.userData.lastX !== undefined && Math.hypot(p.x - grp.userData.lastX, p.y - grp.userData.lastY) > 0.5;
          if (rolling) eightBallGroup.rotation.z -= 0.35;
          eightBallGroup.userData.glow.material.opacity = 0.12 + Math.sin(timeSec * 9) * 0.05;
        } else if (p.shape === 'shuttlecock') {
          shuttlecockGroup.visible = true;
          shuttlecockGroup.rotation.y = -(p.angle || 0);
          shuttlecockGroup.rotation.z = Math.sin(timeSec * 22 + p.x * 0.025) * 0.05;
        } else if (p.shape === 'syringe' || p.shape === 'giant_syringe') {
          syringeGroup.visible = true;
          if (p.shape === 'giant_syringe') {
            syringeGroup.scale.set(2.05, 3.075, 3.075);
          } else {
            syringeGroup.scale.setScalar(0.72);
          }
          syringeGroup.rotation.set(0, -(p.angle || 0), Math.sin(timeSec * 13 + p.x * 0.02) * 0.06);
          const aura = syringeGroup.userData.aura;
          aura.group.visible = p.shape === 'giant_syringe';
          aura.auraShell.material.opacity = 0.12 + (0.5 + Math.sin(timeSec * 18) * 0.5) * 0.1;
          aura.auraCore.material.opacity = 0.08 + (0.5 + Math.sin(timeSec * 14 + 1) * 0.5) * 0.12;
          aura.auraCore.scale.setScalar(0.94 + Math.sin(timeSec * 18) * 0.08);
          aura.auraRings.forEach((ring, index) => {
            ring.rotation.x = timeSec * (index % 2 ? -4.5 : 4.5);
            ring.rotation.z = Math.sin(timeSec * 8 + index) * 0.18;
          });
        } else if (p.shape === 'boxing_glove') {
          boxingGloveGroup.visible = true;
          boxingGloveGroup.rotation.y = -(p.angle || 0);
          boxingGloveGroup.rotation.x = Math.sin(timeSec * 12 + p.x * 0.03) * 0.08;
        } else if (p.shape === 'boxing_glove_v2') {
          boxingGloveV2Group.visible = true;
          boxingGloveV2Group.rotation.y = -(p.angle || 0);
          boxingGloveV2Group.rotation.x = Math.sin(timeSec * 16 + p.x * 0.03) * 0.09;
        } else if (p.shape === 'cat_claw_slash') {
          catClawSlashGroup.visible = true;
          catClawSlashGroup.rotation.y = -(p.angle || 0);
          catClawSlashGroup.rotation.x = -0.34 + Math.sin(timeSec * 22 + p.x * 0.04) * 0.06;
          const pulse = 1.0 + Math.sin(timeSec * 28) * 0.06;
          catClawSlashGroup.scale.set(pulse, 1, pulse);
        } else if (p.shape === 'casino_chip') {
          casinoChipGroup.visible = true;
          casinoChipGroup.rotation.y = timeSec * 22 + (p.x || 0) * 0.08;
          casinoChipGroup.rotation.x = 0.22;
          casinoChipGroup.rotation.z = Math.sin(timeSec * 14 + (p.y || 0) * 0.05) * 0.14;
        } else if (p.shape === 'kai_dice') {
          grp.userData.kaiDice.visible = true;
          grp.userData.kaiDice.rotation.set(timeSec * 13, timeSec * 5, timeSec * 9);
        } else if (p.shape === 'bullet') {
          bulletGroup.visible = true;
          bulletGroup.rotation.y = -(p.angle || 0);
          bulletGroup.children[0].material.color.set(p.color || '#facc15');
          bulletGroup.children[1].material.color.set(p.color || '#fef08a');
        } else if (p.shape === 'chain') {
          chainGroup.visible = true;
          const ox = p.ox != null ? p.ox : p.x;
          const oy = p.oy != null ? p.oy : p.y;
          const dx = p.x - ox;
          const dy = p.y - oy;
          const len = Math.max(8, Math.hypot(dx, dy));
          const ang = Math.atan2(dy, dx);
          chainGroup.rotation.y = -ang;
          chainLine.scale.set(1, len, 1);
          chainLine.position.set(-len / 2, 0, 0);
          chainHook.position.set(0, 0, 0);
        } else if (p.shape === 'void_eye') {
          const eye = grp.userData.voidEye;
          eye.visible = true;
          grp.position.y = 34 + Math.sin(timeSec * 10) * 3;
          eye.material.rotation = Math.sin(timeSec * 6) * 0.15;
        } else if (p.shape === 'kunai') {
          const kg = grp.userData.kunaiGroup;
          kg.visible = true;
          grp.position.y = 22;
          // Kích thước theo bán kính trúng ("width" của R trong game_config.json)
          const len = (p.r || 22) * 3.3;
          kg.scale.set(len, len, len * 1.4);
          kg.rotation.set(0, -(p.angle || 0), 0);
        } else if (p.shape === 'handcuffs') {
          cuffsGroup.visible = true;
          cuffsGroup.rotation.y = timeSec * 12;
        } else {
          orb.visible = true;
          orb.scale.setScalar(p.r);
          orb.material.color.set(p.color || '#ffffff');
        }
      } else {
        grp.visible = false;
      }
    }

    // Hiệu ứng kỹ năng 3D
    while (this.effectMeshes.length < state.effects.length) {
      const grp = new THREE.Group();
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.86, 1, 32),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;

      const fillDisc = new THREE.Mesh(
        new THREE.CircleGeometry(1, 32),
        new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.25, side: THREE.DoubleSide })
      );
      fillDisc.rotation.x = -Math.PI / 2;
      fillDisc.visible = false;

      const core = new THREE.Mesh(
        new THREE.SphereGeometry(0.45, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, wireframe: true })
      );
      core.position.y = 0.35;

      // Mũi tên lửa tím rơi từ trên trời xuống
      const arrowGroup = new THREE.Group();
      const arrowShaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.08, 0.9, 8),
        new THREE.MeshBasicMaterial({ color: 0xe879f9, transparent: true, opacity: 0.95 })
      );
      const arrowHead = new THREE.Mesh(
        new THREE.ConeGeometry(0.16, 0.36, 8),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.98 })
      );
      arrowHead.rotation.x = Math.PI;
      arrowHead.position.y = -0.55;
      const fireAura = new THREE.Mesh(
        new THREE.ConeGeometry(0.24, 1.15, 10),
        new THREE.MeshBasicMaterial({ color: 0x9333ea, transparent: true, opacity: 0.55, wireframe: true })
      );
      fireAura.position.y = 0.1;
      arrowGroup.add(arrowShaft, arrowHead, fireAura);
      arrowGroup.visible = false;

      const fanMesh = new THREE.Mesh(
        new THREE.CircleGeometry(1, 24, -1.32, 2.64),
        new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.42, side: THREE.DoubleSide })
      );
      fanMesh.rotation.x = -Math.PI / 2;
      fanMesh.visible = false;

      const fanRim = new THREE.Mesh(
        new THREE.RingGeometry(0.86, 1.0, 24, 1, -1.32, 2.64),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
      );
      fanRim.rotation.x = -Math.PI / 2;
      fanRim.visible = false;

      grp.add(ring, fillDisc, core, arrowGroup, fanMesh, fanRim);
      grp.userData = { ring, fillDisc, core, arrowGroup, fanMesh, fanRim };
      this.scene.add(grp);
      this.effectMeshes.push(grp);
    }
    for (let i = 0; i < this.effectMeshes.length; i++) {
      const grp = this.effectMeshes[i];
      if (i < state.effects.length) {
        const e = state.effects[i];
        // Hiệu ứng chiêu Đạt Trịnh do fx.js vẽ (quạt, chọc thẳng, tứ giác, xoay vòng)
        if (e.type && (e.type.startsWith('cue_') || e.type.startsWith('eight_') || e.type.startsWith('bach_') || e.type.startsWith('ma_') || e.type.startsWith('dang_') || e.type.startsWith('vanh_') || e.type.startsWith('kai_'))) {
          grp.visible = false;
          continue;
        }
        const { ring, fillDisc, core, arrowGroup, fanMesh, fanRim } = grp.userData;
        grp.visible = true;
        grp.position.set(e.x, 4, e.y);
        grp.scale.setScalar(e.radius);
        const alpha = Math.min(1, e.ttl * 2.2);

        if (e.type === 'baton_fan') {
          ring.visible = false;
          fillDisc.visible = false;
          core.visible = false;
          arrowGroup.visible = false;
          fanMesh.visible = true;
          fanRim.visible = true;
          fanMesh.rotation.z = -(e.angle || 0);
          fanRim.rotation.z = -(e.angle || 0);
          fanMesh.material.color.set(e.color || '#f8fafc');
          fanMesh.material.opacity = alpha * 0.42;
          fanRim.material.opacity = alpha * 0.9;
        } else if (e.type === 'healing_aura') {
          ring.visible = true;
          fanMesh.visible = false;
          fanRim.visible = false;
          arrowGroup.visible = false;
          core.visible = false;
          // Keep Minh's healing zone readable without the bright cyan-green fill.
          fillDisc.visible = false;
          ring.material.color.set('#718778');
          ring.material.opacity = 0.28;
          ring.rotation.z = timeSec * 0.22;
        } else if (e.type === 'minh_landing') {
          ring.visible = true;
          fanMesh.visible = false;
          fanRim.visible = false;
          arrowGroup.visible = false;
          core.visible = false;
          fillDisc.visible = true;
          const maxTtl = e.maxTtl || 0.75;
          const progress = Math.min(1, Math.max(0, 1 - e.ttl / maxTtl));
          ring.material.color.set(e.color || '#4ade80');
          ring.material.opacity = alpha * 0.95;
          fillDisc.material.color.set('#4ade80');
          fillDisc.material.opacity = alpha * (0.2 - progress * 0.1);
          fillDisc.scale.setScalar(0.2 + progress * 0.8);
        } else if (e.type === 'bench_pulse') {
          ring.visible = true;
          fanMesh.visible = false;
          fanRim.visible = false;
          arrowGroup.visible = false;
          core.visible = false;
          fillDisc.visible = true;
          const maxTtl = e.maxTtl || 0.42;
          const prog = Math.min(1, Math.max(0, 1 - e.ttl / maxTtl));
          grp.scale.setScalar(e.radius * (0.25 + 0.75 * prog));
          ring.material.color.set(e.color || '#f97316');
          ring.material.opacity = (1 - prog) * 0.95;
          fillDisc.material.color.set('#fb923c');
          fillDisc.material.opacity = (1 - prog) * 0.22;
          fillDisc.scale.setScalar(1.0);
        } else if (e.type === 'indra_warn') {
          ring.visible = true;
          fanMesh.visible = false;
          fanRim.visible = false;
          const maxTtl = e.maxTtl || 1.0;
          const prog = Math.min(1, Math.max(0, 1 - e.ttl / maxTtl));
          ring.material.color.set('#f43f5e');
          ring.material.opacity = 0.95;
          fillDisc.visible = true;
          fillDisc.scale.setScalar(Math.max(0.08, prog));
          fillDisc.material.color.set('#a855f7');
          fillDisc.material.opacity = 0.18 + prog * 0.25;
          core.visible = false;
          arrowGroup.visible = true;
          arrowGroup.position.y = Math.max(0.4, (1 - prog) * 3.2);
          arrowGroup.rotation.y = timeSec * 12;
        } else {
          ring.visible = true;
          fanMesh.visible = false;
          fanRim.visible = false;
          fillDisc.visible = false;
          arrowGroup.visible = false;
          ring.material.color.set(e.color);
          ring.material.opacity = alpha;

          if (e.type === 'chidori' || e.type === 'indra' || e.type === 'clone' || e.type === 'amaterasu') {
            core.visible = true;
            core.material.color.set(e.type === 'chidori' ? '#e0f2fe' : (e.type === 'amaterasu' ? '#dc2626' : e.color));
            core.material.opacity = alpha * 0.85;
            core.rotation.y = timeSec * 8;
          } else {
            core.visible = false;
          }
        }
      } else {
        grp.visible = false;
      }
    }
  }

  // Gỡ model tướng khỏi scene. Chỉ giải phóng vật liệu riêng của tướng đó và geometry đã gộp
  // (geometry dùng chung như model GLB thì giữ lại).
  _disposeHeroMesh(mesh) {
    this.scene.remove(mesh);
    const states = mesh.userData.visualMaterialStates || [];
    for (const st of states) st.material.dispose();
    mesh.traverse((o) => {
      if (o.isMesh && o.userData.ownedGeometry) o.geometry.dispose();
    });
  }

  _worldToScreen(wx, wy, wz) {
    this._projVec.set(wx, wy, wz);
    this._projVec.project(this.camera);
    if (this._projVec.z > 1) return null;
    return {
      x: (this._projVec.x * 0.5 + 0.5) * window.innerWidth,
      y: (-this._projVec.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  /** `focus` là chỗ màn hình nhìn lúc chờ hồi sinh (xem deathCam.js); bình thường thì bám tướng mình. */
  render(state, myId, timeSec, focus = null) {
    this.focus = focus;
    const myHero = state.heroes.find((h) => h.id === myId) || state.heroes[0];
    if (myHero) {
      this.viewerTeam = myHero.team || this.viewerTeam;
      // Camera bám theo tướng, độ mượt không phụ thuộc FPS (60/144/240Hz như nhau)
      const camDt = this._lastRenderT !== undefined ? Math.min(0.1, Math.max(0, timeSec - this._lastRenderT)) : 1;
      const camK = 1 - Math.exp(-camDt * 18);
      const at = focus || myHero;
      this.camTarget.x += (at.x - this.camTarget.x) * camK;
      this.camTarget.z += (at.y - this.camTarget.z) * camK;
    }

    this._fxDt = this._lastRenderT !== undefined ? Math.min(0.1, Math.max(0, timeSec - this._lastRenderT)) : 0;
    this._lastRenderT = timeSec;

    // Đặt camera cố định góc nghiêng LoL / Liên Quân
    const viewDirection = this.viewerTeam === 'red' ? -1 : 1;
    this.camera.position.set(
      this.camTarget.x,
      820 * this.zoom,
      this.camTarget.z + viewDirection * 620 * this.zoom
    );
    this.camera.lookAt(this.camTarget.x, 15, this.camTarget.z);

    this._followSun();
    this.world.update(timeSec, this.camTarget);

    this._syncDynamicObjects(state, myId, timeSec);
    this.fx.update(state, myId, this.heroMeshes, this._fxDt, this.camera, this.renderer);
    this.maFx.update(state, this._fxDt);
    this.dangFx.update(state, this.heroMeshes, this._fxDt);
    this.vanhFx.update(state, this._fxDt);
    this.kaiFx.update(state, this._fxDt);
    this.renderer.render(this.scene, this.camera);

    // Vẽ thanh máu 2D sắc nét & Minimap lên hudCanvas
    this._renderHudOverlay(state, myId);
  }

  // Màu theo phe của người xem, không theo đội XANH/ĐỎ: đồng đội xanh biển, địch đỏ.
  _sideColor(team) {
    return team === this.viewerTeam ? SIDE_COLORS.ally : SIDE_COLORS.enemy;
  }

  _renderHudOverlay(state, myId) {
    const ctx = this.hudCtx;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    ctx.clearRect(0, 0, vw, vh);

    // Thanh máu Công trình
    const stHpMap = new Map(state.structures.map((s) => [s.id, s]));
    for (const st of this.config.structures) {
      const cur = stHpMap.get(st.id);
      if (!cur || cur.hp <= 0) continue;
      const topY = this.structureMeshes.get(st.id).userData.top;
      const pos = this._worldToScreen(st.x, topY, st.y);
      if (!pos) continue;
      const bw = 64;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(pos.x - bw / 2, pos.y, bw, 7);
      ctx.fillStyle = this._sideColor(st.team);
      ctx.fillRect(pos.x - bw / 2 + 1, pos.y + 1, (bw - 2) * (cur.hp / cur.maxHp), 5);
    }

    // Thanh máu Lính
    for (const m of state.minions) {
      const pos = this._worldToScreen(m.x, 64, m.y);
      if (!pos) continue;
      const bw = 28;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(pos.x - bw / 2, pos.y, bw, 4);
      ctx.fillStyle = this._sideColor(m.team);
      ctx.fillRect(pos.x - bw / 2, pos.y, bw * Math.max(0, m.hp / m.maxHp), 4);
    }

    // Thanh máu + Tên + Level Tướng
    for (const h of state.heroes) {
      if (!h.alive) continue;
      const pos = this._worldToScreen(h.x, 72, h.y);
      if (!pos) continue;
      const bw = 58;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(pos.x - bw / 2, pos.y, bw, 7);
      ctx.fillStyle = h.id === myId ? SIDE_COLORS.me : this._sideColor(h.team);
      ctx.fillRect(pos.x - bw / 2 + 1, pos.y + 1, (bw - 2) * Math.max(0, h.hp / h.maxHp), 5);
      if (typeof h.rage === 'number') { // thanh Nộ của Đăng; sáng cam khi đang Sung Máu
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(pos.x - bw / 2, pos.y + 7, bw, 4);
        ctx.fillStyle = h.blood > 0 ? '#f97316' : '#b91c1c';
        ctx.fillRect(pos.x - bw / 2 + 1, pos.y + 7, (bw - 2) * Math.min(1, h.rage / 100), 3);
      }

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 11px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`Lv.${h.level} ${h.name}`, pos.x, pos.y - 4);
    }

    // Số sát thương / hồi máu nổi lên
    if (!this._w2s) this._w2s = (x, y, z) => this._worldToScreen(x, y, z);
    this.fx.drawHud(ctx, this._w2s);
    this.dangFx.drawHud(ctx, this._w2s, state);
    this.kaiFx.drawHud(ctx, this._w2s, state);

    // Minimap vuông góc dưới phải
    this._drawMinimap(ctx, state, myId);
  }

  _drawMinimap(ctx, state, myId) {
    const { size, x: mx, y: my } = this._minimapRect();
    const sx = size / this.config.map.width;
    const sy = size / this.config.map.height;

    ctx.save();
    ctx.fillStyle = 'rgba(7, 17, 34, 0.9)';
    ctx.strokeStyle = '#334e6e';
    ctx.lineWidth = 2;
    ctx.fillRect(mx, my, size, size);
    ctx.strokeRect(mx, my, size, size);

    // Xoay cả sơ đồ minimap để căn cứ của người chơi luôn nằm phía dưới trái.
    ctx.save();
    ctx.beginPath();
    ctx.rect(mx, my, size, size);
    ctx.clip();
    const myHero = state.heroes.find((h) => h.id === myId);
    if (myHero?.team === 'red') {
      ctx.translate(mx + size / 2, my + size / 2);
      ctx.rotate(Math.PI);
      ctx.translate(-(mx + size / 2), -(my + size / 2));
    }

    const bs = this.config.map.bridgeStart;
    const be = this.config.map.bridgeEnd;
    const lane = ctx.createLinearGradient(mx + bs.x * sx, my + bs.y * sy, mx + be.x * sx, my + be.y * sy);
    lane.addColorStop(0, '#4a4a9c');
    lane.addColorStop(0.42, '#6d5590');
    lane.addColorStop(0.52, '#8a7452');
    lane.addColorStop(0.66, '#5f7a3a');
    lane.addColorStop(1, '#527a3c');
    ctx.lineCap = 'round';
    for (const [style, width] of [['#141c3a', 40], [lane, 34]]) {
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(mx + bs.x * sx, my + bs.y * sy);
      ctx.lineTo(mx + be.x * sx, my + be.y * sy);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(20, 60, 52, 0.85)';
    for (const b of this.config.bushes) ctx.fillRect(mx + b.x * sx, my + b.y * sy, b.w * sx, b.h * sy);

    const stHpMap = new Map(state.structures.map((s) => [s.id, s]));
    for (const st of this.config.structures) {
      const cur = stHpMap.get(st.id);
      if (!cur || cur.hp <= 0) continue;
      ctx.fillStyle = this._sideColor(st.team);
      const r = st.type === 'nexus' ? 4 : 2.8;
      ctx.fillRect(mx + st.x * sx - r, my + st.y * sy - r, r * 2, r * 2);
    }

    for (const m of state.minions) {
      ctx.fillStyle = this._sideColor(m.team);
      ctx.fillRect(mx + m.x * sx - 1, my + m.y * sy - 1, 2, 2);
    }

    for (const h of state.heroes) {
      if (!h.alive) continue;
      ctx.fillStyle = h.id === myId ? SIDE_COLORS.me : this._sideColor(h.team);
      ctx.beginPath();
      ctx.arc(mx + h.x * sx, my + h.y * sy, h.id === myId ? 4 : 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Lúc chờ hồi sinh: khung vùng đang nhìn
    if (this.focus) {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.75)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (const [px, py] of [[0, 0], [vw, 0], [vw, vh], [0, vh]]) {
        const at = this.screenToWorld(px, py);
        ctx.lineTo(mx + at.x * sx, my + at.z * sy);
      }
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
  }
}
