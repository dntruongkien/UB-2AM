import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createGoat } from './minhAnhAssets.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createKunai, createBlindHalo, updateBlindHalo } from './bachAssets.js';

// Hậu xử lý model tướng sau khi animator dựng xong:
//  1) Gộp các khối tĩnh dùng chung vật liệu -> giảm mạnh draw call (kể cả pass đổ bóng).
//  2) Viền sáng (rim light) theo màu đội + chớp trắng khi trúng đòn, chèn thẳng vào shader
//     MeshStandardMaterial nên không tốn thêm draw call nào.
//  3) Vòng sáng dưới chân theo cấp độ (Lv 6 / 11 / 15).

// ---------------------------------------------------------------------------
// Vóc dáng riêng từng tướng (điêu khắc lại model sau khi animator dựng xong).
// Hệ trục bodyGroup: x = phía trước mặt, z = ngang vai, y = chiều cao (cổ ~ y 35, đầu tâm y 44).
//  height: kéo dài phần thân dưới cổ (bớt "chibi")   head: tỉ lệ đầu (tóc, kính, mắt theo đầu)
//  chest/waist/hip/leg: hệ số bề ngang theo từng đoạn thân   depth: độ dày ngực-lưng
//  arm: độ to của tay   shoulder: độ rộng vai (đẩy tay ra/vào)
const PHYSIQUES = {
  // Kiên: giữ nguyên model gốc theo yêu cầu (không nắn dáng)
  // Bách - nhà hóa học 165/60: nhỏ con, gầy
  bach: { height: 1.04, head: 0.9, chest: 0.9, waist: 0.84, hip: 0.88, leg: 0.86, depth: 0.88, arm: 0.86, shoulder: 0.92 },
  // The Anh - gymer 175/68: ngực nở, vai rộng, lưng xô, eo chữ V, tay cuồn cuộn, đùi to
  the_anh: { height: 1.1, head: 0.84, chest: 1.16, waist: 0.98, hip: 1.04, leg: 1.14, depth: 1.12, arm: 1.24, shoulder: 1.1 },
  // Dũng - công an 173/68: săn chắc, vai vuông rộng, đứng thẳng
  dung: { height: 1.1, head: 0.88, chest: 1.1, waist: 0.94, hip: 0.98, leg: 1.0, depth: 1.04, arm: 1.08, shoulder: 1.1 },
  // Minh - bác sĩ 175/69: cao ráo, cân đối
  minh: { height: 1.14, head: 0.88, chest: 1.0, waist: 0.92, hip: 0.96, leg: 0.92, depth: 0.98, arm: 0.94, shoulder: 1.0 },
  // Minh Anh: giữ nguyên model gốc theo yêu cầu (không nắn dáng)
  // Đạt Trịnh - cơ thủ bi-a 175/65: cao, mảnh, hơi khom vai
  dat_trinh: { height: 1.14, head: 0.88, chest: 0.9, waist: 0.84, hip: 0.88, leg: 0.86, depth: 0.9, arm: 0.86, shoulder: 0.92 },
};

// Các node khung xương được phép biến dạng theo vóc dáng; mọi node khác mà animator tham chiếu
// (vũ khí cầm tay, Susanoo, xe SH, khiên, vòng chiêu...) giữ nguyên hình, chỉ đi theo node cha.
const BODY_ANCHORS = ['bodyGroup', 'leftLeg', 'rightLeg', 'weaponArm', 'cueIdleArm'];
const NECK_Y = 35.5;
const TORSO_HALF = 12.5;

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

// Hồ sơ thân người chuẩn (bán kính ngang theo độ cao) so với khối trụ gốc của animator
// (trụ r=13 ở hông y=14 thu dần còn r=11 ở vai y=38) -> thân dáng chữ V thay vì cái thùng.
const BASE_R = (y) => 13 - (Math.min(38, Math.max(14, y)) - 14) * (2 / 24);
const PROFILE_W = [[14, 11.6], [19, 11.0], [23, 10.4], [28, 11.6], [32, 12.4], [36, 12.6], [38, 11.8]];
const PROFILE_D = [[14, 11.8], [19, 11.2], [23, 10.6], [28, 11.4], [32, 11.8], [36, 11.2], [38, 10.4]];
const sampleProfile = (prof, y) => {
  if (y <= prof[0][0]) return prof[0][1];
  for (let i = 1; i < prof.length; i++) {
    if (y <= prof[i][0]) {
      const [y0, v0] = prof[i - 1];
      const [y1, v1] = prof[i];
      return lerp(v0, v1, smooth(y0, y1, y));
    }
  }
  return prof[prof.length - 1][1];
};

function makeDeformer(ph) {
  const headPivotY = NECK_Y * ph.height;
  const physW = (y) => {
    if (y < 14) return ph.leg;
    if (y < 19) return lerp(ph.leg, ph.hip, smooth(14, 19, y));
    if (y < 24) return lerp(ph.hip, ph.waist, smooth(19, 24, y));
    if (y < 31) return lerp(ph.waist, ph.chest, smooth(24, 31, y));
    return ph.chest;
  };
  const useProfile = ph.profile !== false;
  const widthAt = (y) => {
    if (y < 14) return ph.leg;
    if (!useProfile) return 1;
    return (sampleProfile(PROFILE_W, y) / BASE_R(y)) * physW(y);
  };
  const depthAt = (y) => {
    if (y < 14) return lerp(1, ph.leg, 0.6);
    if (!useProfile) return 1;
    return (sampleProfile(PROFILE_D, y) / BASE_R(y)) * lerp(1, ph.depth, smooth(16, 26, y));
  };
  return (p, n, isArm) => {
    const y = p.y;
    if (y > NECK_Y && !isArm) {
      // Đầu + tóc + kính: thu nhỏ quanh cổ rồi nâng lên theo thân dài hơn
      p.x *= ph.head;
      p.z *= ph.head;
      p.y = headPivotY + (y - NECK_Y) * ph.head;
      return;
    }
    if (isArm) {
      // Tay: dời vai theo độ rộng vai, to/nhỏ bắp tay quanh trục tay
      const sign = Math.sign(p.z) || 1;
      const armCenter = TORSO_HALF;
      const local = Math.abs(p.z) - armCenter;
      p.z = sign * (armCenter * ph.shoulder + local * ph.arm);
      p.x *= ph.arm;
      if (n) {
        n.x /= ph.arm;
        n.z /= ph.arm;
      }
    } else {
      const w = widthAt(y);
      const d = depthAt(y);
      p.z *= w;
      p.x *= d;
      if (n) {
        n.z /= w;
        n.x /= d;
      }
    }
    p.y = y * ph.height;
    if (n) n.y /= ph.height;
  };
}

// Thay hộp vuông bằng hộp bo tròn, trụ/cầu ít cạnh bằng bản mịn hơn (giữ nguyên kích thước & vị trí)
function smoothGeometry(geo) {
  const t = geo.type;
  const prm = geo.parameters || {};
  geo.computeBoundingBox();
  const center = new THREE.Vector3();
  geo.boundingBox.getCenter(center);
  let out = null;
  if (t === 'BoxGeometry') {
    const minDim = Math.min(prm.width, prm.height, prm.depth);
    if (minDim < 0.7) return null; // dải viền mỏng: giữ nguyên
    const across = Math.max(prm.width, prm.depth);
    if (prm.height >= across * 1.3 && minDim >= 2.5) {
      // Khối dài đứng (ống tay, ống quần, cẳng chân) -> khối thuôn tròn như chi người
      const r = Math.min(prm.width, prm.depth) / 2;
      out = new THREE.CapsuleGeometry(r, Math.max(0.1, prm.height - 2 * r * 0.6), 4, 12);
      out.scale(prm.width / (2 * r), prm.height / (prm.height - 2 * r * 0.6 + 2 * r), prm.depth / (2 * r));
    } else {
      out = new RoundedBoxGeometry(prm.width, prm.height, prm.depth, 2, Math.min(minDim * 0.42, 3.2));
    }
  } else if (t === 'CylinderGeometry' && prm.radialSegments < 14 && Math.max(prm.radiusTop, prm.radiusBottom) > 1.5) {
    out = new THREE.CylinderGeometry(prm.radiusTop, prm.radiusBottom, prm.height, 16, prm.heightSegments, prm.openEnded, prm.thetaStart, prm.thetaLength);
  } else if (t === 'CapsuleGeometry' && prm.radialSegments < 12) {
    out = new THREE.CapsuleGeometry(prm.radius, prm.length, Math.max(4, prm.capSegments), 12);
  } else {
    return null;
  }
  out.translate(center.x, center.y, center.z);
  return out;
}

function sculptBody(root, ph) {
  const ud = root.userData;
  const bodyGroup = ud.bodyGroup;
  if (!bodyGroup) return;
  const anchors = new Set(BODY_ANCHORS.map((k) => ud[k]).filter(Boolean));
  const rigid = new Set();
  for (const [k, v] of Object.entries(ud)) {
    if (v && v.isObject3D && !BODY_ANCHORS.includes(k)) rigid.add(v);
  }
  root.updateMatrixWorld(true);
  const toBody = new THREE.Matrix4().copy(bodyGroup.matrixWorld).invert();
  const deform = makeDeformer(ph);

  // 1) Gom các mesh cần biến dạng + ma trận cũ (trong hệ bodyGroup)
  const jobs = [];
  const visit = (node) => {
    for (const child of node.children) {
      if (rigid.has(child)) continue;
      if (child.isMesh && child.geometry && child.geometry.attributes.position) {
        const before = new THREE.Matrix4().multiplyMatrices(toBody, child.matrixWorld);
        if (!child.geometry.boundingBox) child.geometry.computeBoundingBox();
        const box = child.geometry.boundingBox.clone().applyMatrix4(before);
        const c = box.getCenter(new THREE.Vector3());
        // Mesh nằm hẳn một bên thân, ở tầm vai-tay -> là tay
        const isArm = Math.abs(c.z) > 10.5 && box.min.z * box.max.z > 0 && c.y > 8 && c.y < NECK_Y + 3;
        jobs.push({ mesh: child, before, isArm });
      }
      visit(child);
    }
  };
  visit(bodyGroup);

  // 2) Dời gốc các khớp (vai, hông) theo vóc dáng mới
  const tmp = new THREE.Vector3();
  for (const a of anchors) {
    if (a === bodyGroup) continue;
    tmp.setFromMatrixPosition(new THREE.Matrix4().multiplyMatrices(toBody, a.matrixWorld));
    const moved = tmp.clone();
    deform(moved, null, Math.abs(tmp.z) > 10.5 && tmp.y > 8);
    const delta = moved.sub(tmp);
    a.position.add(delta.applyMatrix3(new THREE.Matrix3().setFromMatrix4(a.parent.matrixWorld).invert()));
  }
  // Vũ khí/hiệu ứng nằm trong thân (không phải khớp) giữ vị trí tương đối theo đầu/thân
  root.updateMatrixWorld(true);

  // 3) Biến dạng từng đỉnh: v' = after^-1 * deform(before * v)
  const geoCache = new Map();
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (const { mesh, before, isArm } of jobs) {
    let src = mesh.geometry;
    if (!geoCache.has(src)) geoCache.set(src, smoothGeometry(src));
    const smoothed = geoCache.get(src);
    const g = (smoothed || src).clone();
    const after = new THREE.Matrix4().multiplyMatrices(toBody, mesh.matrixWorld);
    const afterInv = after.clone().invert();
    const nBefore = new THREE.Matrix3().getNormalMatrix(before);
    const nAfterInv = new THREE.Matrix3().getNormalMatrix(afterInv);
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(before);
      if (nor) n.fromBufferAttribute(nor, i).applyMatrix3(nBefore).normalize();
      deform(p, nor ? n : null, isArm);
      p.applyMatrix4(afterInv);
      pos.setXYZ(i, p.x, p.y, p.z);
      if (nor) {
        n.normalize().applyMatrix3(nAfterInv).normalize();
        nor.setXYZ(i, n.x, n.y, n.z);
      }
    }
    pos.needsUpdate = true;
    if (nor) nor.needsUpdate = true;
    g.computeBoundingBox();
    g.computeBoundingSphere();
    mesh.geometry = g;
  }

  // 4) Vật thể cứng gắn trên thân (vd. huy hiệu, khiên) dời theo điểm gắn
  for (const r of rigid) {
    if (!r.parent || anchors.has(r.parent) === false) continue;
    if (r.parent !== bodyGroup) continue;
    tmp.copy(r.position);
    const moved = tmp.clone();
    deform(moved, null, Math.abs(tmp.z) > 10.5 && tmp.y > 8 && tmp.y < NECK_Y + 3);
    r.position.copy(moved);
  }
}

const TEAM_RIM = { blue: new THREE.Color(0x60a5fa), red: new THREE.Color(0xf87171) };
const SELF_RIM = new THREE.Color(0x86efac);

function collectProtected(userData, out, depth = 0) {
  if (!userData || depth > 4) return;
  const visit = (v) => {
    if (!v) return;
    if (v.isObject3D) {
      if (out.has(v)) return;
      out.add(v);
      collectProtected(v.userData, out, depth + 1);
    } else if (Array.isArray(v)) {
      v.forEach(visit);
    } else if (typeof v === 'object' && !v.isMaterial && !v.isTexture && !v.isBufferGeometry) {
      for (const k of Object.keys(v)) visit(v[k]);
    }
  };
  for (const k of Object.keys(userData)) visit(userData[k]);
}

const KEEP_ATTRS = ['position', 'normal', 'uv'];

// Vật liệu Standard đơn giản (không texture, không trong suốt) có thể gộp chung một
// "uber material": màu/roughness/metalness/emissive được nướng vào thuộc tính đỉnh.
function isUberEligible(mat) {
  if (!mat || !mat.isMeshStandardMaterial) return false;
  if (mat.transparent || mat.opacity < 1 || mat.alphaTest > 0 || mat.wireframe || mat.vertexColors) return false;
  if (mat.map || mat.normalMap || mat.bumpMap || mat.emissiveMap || mat.roughnessMap || mat.metalnessMap || mat.alphaMap || mat.aoMap || mat.envMap || mat.lightMap || mat.displacementMap) return false;
  if (mat.isMeshPhysicalMaterial && (mat.transmission > 0 || mat.clearcoat > 0 || mat.sheen > 0 || mat.iridescence > 0)) return false;
  return true;
}

function makeUberMaterial(side, flatShading) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side, flatShading, roughness: 1, metalness: 1 });
  mat.userData.uber = true;
  return mat;
}

function bakeUberAttrs(g, mat) {
  const count = g.attributes.position.count;
  const col = new Float32Array(count * 3);
  const rm = new Float32Array(count * 2);
  const em = new Float32Array(count * 3);
  const c = mat.color;
  const e = mat.emissive;
  const ei = mat.emissiveIntensity ?? 1;
  for (let i = 0; i < count; i++) {
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    rm[i * 2] = mat.roughness; rm[i * 2 + 1] = mat.metalness;
    em[i * 3] = e.r * ei; em[i * 3 + 1] = e.g * ei; em[i * 3 + 2] = e.b * ei;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aRM', new THREE.BufferAttribute(rm, 2));
  g.setAttribute('aEm', new THREE.BufferAttribute(em, 3));
}

function normalizeGeometry(mesh, matrix) {
  const src = mesh.geometry;
  if (!src || !src.isBufferGeometry || src.morphAttributes.position) return null;
  for (const name of Object.keys(src.attributes)) {
    if (!KEEP_ATTRS.includes(name)) return null;
  }
  if (!src.attributes.position || !src.attributes.normal) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', src.attributes.position.clone());
  g.setAttribute('normal', src.attributes.normal.clone());
  const count = src.attributes.position.count;
  g.setAttribute('uv', src.attributes.uv ? src.attributes.uv.clone() : new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  if (src.index) {
    g.setIndex(src.index.clone());
  } else {
    const idx = new (count > 65535 ? Uint32Array : Uint16Array)(count);
    for (let i = 0; i < count; i++) idx[i] = i;
    g.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  g.applyMatrix4(matrix);
  // Ma trận lật (scale âm) làm đảo chiều tam giác -> đảo lại thứ tự index
  if (matrix.determinant() < 0) {
    const ia = g.index.array;
    for (let i = 0; i < ia.length; i += 3) {
      const t = ia[i + 1];
      ia[i + 1] = ia[i + 2];
      ia[i + 2] = t;
    }
  }
  return g;
}

// Gộp tất cả mesh tĩnh nằm dưới một "neo" (node có animation) vào chính neo đó.
function mergeStaticMeshes(root) {
  const protectedSet = new Set();
  collectProtected(root.userData, protectedSet);
  protectedSet.add(root);
  root.updateMatrixWorld(true);
  // Đối tượng có tên/userData riêng có thể được code khác tham chiếu -> giữ nguyên
  root.traverse((o) => {
    if (o !== root && o.userData && Object.keys(o.userData).length) protectedSet.add(o);
  });

  const anchors = [root, ...[...protectedSet].filter((o) => o !== root)];
  const tmp = new THREE.Matrix4();
  const uberMats = new Map();
  let removed = 0;

  for (const anchor of anchors) {
    const buckets = new Map();
    const walk = (node, matrix) => {
      for (const child of node.children) {
        if (protectedSet.has(child) || !child.visible) continue;
        const m = tmp.clone().multiplyMatrices(matrix, child.matrix);
        if (child.isMesh && !child.isInstancedMesh && !child.isSkinnedMesh && !Array.isArray(child.material)) {
          const mat = child.material;
          const uber = isUberEligible(mat);
          const matKey = uber ? `uber${mat.side}${mat.flatShading ? 1 : 0}` : mat.uuid;
          const key = `${matKey}|${child.castShadow ? 1 : 0}|${child.receiveShadow ? 1 : 0}|${child.renderOrder}`;
          let b = buckets.get(key);
          if (!b) {
            b = { material: mat, uber, castShadow: child.castShadow, receiveShadow: child.receiveShadow, renderOrder: child.renderOrder, items: [] };
            buckets.set(key, b);
          }
          b.items.push({ mesh: child, matrix: m });
        }
        if (!child.isMesh || child.children.length) walk(child, m);
      }
    };
    anchor.updateMatrix();
    walk(anchor, new THREE.Matrix4());

    for (const b of buckets.values()) {
      // Chỉ gộp mesh lá (không có con) để không làm mất node con
      const items = b.items.filter((it) => it.mesh.children.length === 0);
      if (items.length < 2) continue;
      const geos = [];
      const used = [];
      for (const it of items) {
        it.mesh.updateMatrix();
        const g = normalizeGeometry(it.mesh, it.matrix);
        if (g && b.uber) bakeUberAttrs(g, it.mesh.material);
        if (g) {
          geos.push(g);
          used.push(it.mesh);
        }
      }
      if (geos.length < 2) continue;
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) continue;
      merged.computeBoundingSphere();
      let material = b.material;
      if (b.uber) {
        const key = `${b.material.side}|${b.material.flatShading ? 1 : 0}`;
        material = uberMats.get(key);
        if (!material) {
          material = makeUberMaterial(b.material.side, b.material.flatShading);
          uberMats.set(key, material);
        }
      }
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = b.castShadow;
      mesh.receiveShadow = b.receiveShadow;
      mesh.renderOrder = b.renderOrder;
      mesh.userData.ownedGeometry = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      for (const old of used) old.parent.remove(old);
      anchor.add(mesh);
      removed += used.length - 1;
    }
  }

  // Group rỗng còn sót lại sau khi gộp: bỏ đi cho scene graph gọn hơn
  const empties = [];
  root.traverse((o) => {
    if (o !== root && !o.isMesh && o.children.length === 0 && !protectedSet.has(o) && o.type === 'Group') empties.push(o);
  });
  empties.forEach((o) => o.parent && o.parent.remove(o));
  // Cho phép hiệu ứng tàng hình/bụi cỏ làm mờ cả vật liệu gộp
  const states = root.userData.visualMaterialStates;
  if (states) {
    for (const m of uberMats.values()) states.push({ material: m, opacity: 1, transparent: false, depthWrite: true });
  }
  return removed;
}

function installRim(material, uniforms) {
  if (!material.isMeshStandardMaterial || material.userData.heroRim) return;
  material.userData.heroRim = true;
  const uber = Boolean(material.userData.uber);
  material.onBeforeCompile = (shader) => {
    if (uber) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aRM;\nattribute vec3 aEm;\nvarying vec2 vRM;\nvarying vec3 vEm;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRM = aRM;\nvEm = aEm;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vRM;\nvarying vec3 vEm;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRM.x;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRM.y;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vEm;');
    }
    shader.uniforms.uRimColor = uniforms.uRimColor;
    shader.uniforms.uRimStrength = uniforms.uRimStrength;
    shader.uniforms.uFlash = uniforms.uFlash;
    shader.uniforms.uFlashColor = uniforms.uFlashColor;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRimColor;\nuniform float uRimStrength;\nuniform float uFlash;\nuniform vec3 uFlashColor;')
      .replace('#include <opaque_fragment>', `
        {
          float rimDot = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
          float rim = rimDot * rimDot;
          rim = rim * rim * smoothstep(0.0, 0.6, normal.y * 0.5 + 0.5);
          outgoingLight += uRimColor * (rim * uRimStrength);
          outgoingLight = mix(outgoingLight, uFlashColor, uFlash * (0.35 + 0.65 * rimDot));
        }
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => (uber ? 'heroRimUber1' : 'heroRim1');
  material.needsUpdate = true;
}

const tierGeo = new THREE.RingGeometry(0.62, 1.0, 40, 1);
tierGeo.rotateX(-Math.PI / 2);
const TIER_COLORS = [0x000000, 0x93c5fd, 0xc084fc, 0xfbbf24];
const BLOOD_RIM = new THREE.Color(0xdc2626);
const POWER_RIM = new THREE.Color(0xd97706);

export function polishHeroMesh(root, hero, heroCfg, isSelf) {
  const rigPh = heroCfg.visualRig && heroCfg.visualRig.physique;
  const ph = rigPh || PHYSIQUES[hero.heroId];
  if (ph) sculptBody(root, { height: 1, head: 1, chest: 1, waist: 1, hip: 1, leg: 1, depth: 1, arm: 1, shoulder: 1, ...ph });
  const merged = mergeStaticMeshes(root);

  const uniforms = {
    uRimColor: { value: (isSelf ? SELF_RIM : (TEAM_RIM[hero.team] || TEAM_RIM.blue)).clone() },
    uRimStrength: { value: 0.35 },
    uFlash: { value: 0 },
    uFlashColor: { value: new THREE.Color(0xffffff) },
  };
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => installRim(m, uniforms));
  });

  // Vòng cấp độ (chỉ 1 mesh, additive) — hiện từ Lv 6
  const r = (heroCfg.radius || 20) * 1.55;
  const tierMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const tierRing = new THREE.Mesh(tierGeo, tierMat);
  tierRing.scale.setScalar(r);
  tierRing.position.y = 1.6;
  tierRing.visible = false;
  root.add(tierRing);

  root.userData.polish = { uniforms, tierRing, tier: 0, flash: 0, flashColor: uniforms.uFlashColor.value, mergedCount: merged, headY: NECK_Y * (ph?.height ?? 1) + (44 - NECK_Y) * (ph?.head ?? 1), headScale: ph?.head ?? 1 };
  return root;
}

// Gọi mỗi khung hình sau updateHeroMesh
// Hoạt ảnh kỹ năng Đạt Trịnh, chạy sau updateHeroMesh để ghi đè tư thế mặc định
// Độ dài gậy (bội số) đo sao cho đầu gậy chạm mép vùng: Q bán kính 155, R thức 1 bán kính 215
const CUE_SPIN_LEN = 3.7;
const CUE_SPIN_THICK = 2.2;
const CUE_GIANT_LEN = 5.0;
const CUE_GIANT_THICK = 2.6;

function animateCueSkills(root, hero, p, timeSec) {
  const ud = root.userData;
  const { bodyGroup, weaponArm, heldCue } = ud;
  if (!bodyGroup || !weaponArm) return;
  const startOf = (flag, key) => {
    if (flag && !p[key + 'On']) p[key + 'At'] = timeSec;
    p[key + 'On'] = flag;
    return flag ? timeSec - p[key + 'At'] : -1;
  };
  const spinT = startOf(Boolean(hero.cueSpin), 'spin');
  const giantT = startOf(Boolean(hero.cueGiant), 'giant');
  const thrustT = startOf(Boolean(hero.cueThrust), 'thrust');
  // Q và R thức 1: gậy dài + to ra để đầu gậy quét đúng mép vùng sát thương (mượt khi phóng to / thu nhỏ)
  if (heldCue) {
    const tl = spinT >= 0 ? CUE_SPIN_LEN : (giantT >= 0 ? CUE_GIANT_LEN : 1);
    const tt = spinT >= 0 ? CUE_SPIN_THICK : (giantT >= 0 ? CUE_GIANT_THICK : 1);
    const k = spinT >= 0 || giantT >= 0 ? 0.6 : 0.35;
    const nx = heldCue.scale.x + (tl - heldCue.scale.x) * k;
    const ny = heldCue.scale.y + (tt - heldCue.scale.y) * k;
    heldCue.scale.set(Math.abs(nx - tl) < 0.01 ? tl : nx, Math.abs(ny - tt) < 0.01 ? tt : ny, Math.abs(ny - tt) < 0.01 ? tt : ny);
    // các phần gậy nằm ở y = -9.2 trong nhóm: bù vị trí để gậy to ra vẫn nằm đúng trong lòng bàn tay
    heldCue.position.y = 9.2 * (heldCue.scale.y - 1);
  }
  // Vụt 1 tay khi gậy dài ra: tay trái thả lỏng (tay đỡ gậy sẽ bị kéo dài theo gậy nếu để nguyên)
  if ((spinT >= 0 || giantT >= 0) && ud.cueSupportArm) {
    ud.cueSupportArm.visible = false;
    if (ud.cueIdleArm) ud.cueIdleArm.visible = true;
  }
  if (spinT >= 0) {
    // Q: xoay 1 vòng tròn, tay đưa gậy ngang tầm hông
    const k = Math.min(1, spinT / 0.36);
    const ease = 1 - Math.pow(1 - k, 2);
    bodyGroup.rotation.y = -hero.aimAngle + ease * Math.PI * 2;
    bodyGroup.rotation.z = -0.12;
    // tay duỗi ngang ngang hông để gậy dài quét quanh người
    weaponArm.rotation.set(0, 0.2, 0.3);
    if (heldCue) heldCue.visible = true;
  } else if (giantT >= 0) {
    // R thức 1: vụt ngang từ phải sang trái qua vùng quạt phía trước
    const k = Math.min(1, giantT / 0.3);
    const ease = 1 - Math.pow(1 - k, 3);
    bodyGroup.rotation.y = -hero.aimAngle + 1.15 - ease * 2.3;
    bodyGroup.rotation.z = -0.16;
    weaponArm.rotation.set(0, 0.15, 0.3);
    if (heldCue) heldCue.visible = true;
  } else if (hero.cueAim && thrustT < 0) {
    // R thức 3: ngắm gậy, kéo lùi chuẩn bị chọc 5 viên bi (0.3s)
    bodyGroup.rotation.y = -hero.aimAngle;
    bodyGroup.rotation.z = -0.22;
    weaponArm.rotation.set(0, 0.1, 0.02);
    if (heldCue) {
      heldCue.visible = true;
      heldCue.position.x = -5;
    }
  } else if (thrustT >= 0) {
    // R thức 2/3: chọc mạnh về trước, người nhoài theo
    const k = Math.min(1, thrustT / 0.22);
    bodyGroup.rotation.y = -hero.aimAngle;
    bodyGroup.rotation.z = -0.28 - Math.sin(k * Math.PI) * 0.1;
    weaponArm.rotation.set(0, 0.1, 0.05 + k * 0.25);
    if (heldCue) {
      heldCue.visible = true;
      heldCue.position.x = Math.sin(Math.min(1, k * 1.4) * Math.PI * 0.5) * 9;
    }
  }
}

// Minh Anh E: vợt cầu lông hóa khổng lồ, vụt ngang từ phải sang trái qua vùng tứ giác phía trước
const RACKET_GIANT = 4.6;
function animateRacketSmash(root, hero, p, timeSec) {
  const ud = root.userData;
  const { bodyGroup, weaponArm, heldRacket } = ud;
  if (!bodyGroup || !weaponArm || !heldRacket) return;
  const on = Boolean(hero.racketSmash);
  if (on && !p.racketOn) p.racketAt = timeSec;
  p.racketOn = on;
  const target = on ? RACKET_GIANT : 1;
  const cur = heldRacket.scale.x;
  const k = on ? 0.55 : 0.3;
  const sc = Math.abs(cur - target) < 0.01 ? target : cur + (target - cur) * k;
  heldRacket.scale.setScalar(sc);
  // các phần vợt nằm ở y = -9.3 trong nhóm: bù để vợt to ra vẫn nằm trong lòng bàn tay
  heldRacket.position.y = 9.3 * (sc - 1);
  if (!on) return;
  const t = Math.min(1, (timeSec - p.racketAt) / 0.3);
  const ease = 1 - Math.pow(1 - t, 3);
  bodyGroup.rotation.y = -hero.aimAngle + 1.2 - ease * 2.4;
  bodyGroup.rotation.z = -0.14;
  weaponArm.rotation.set(0, 0.15, 0.32);
  heldRacket.visible = true;
  heldRacket.rotation.z = 0;
}

// Minh Anh R: ngồi trên lưng dê, đứng im tại chỗ suốt lúc gọi mưa cúp
function rideGoat(root, hero, p, timeSec) {
  const ud = root.userData;
  const on = Boolean(hero.goatRide) && hero.alive !== false;
  if (!on) {
    if (ud.goat) ud.goat.visible = false;
    return;
  }
  const { bodyGroup, leftLeg, rightLeg } = ud;
  if (!bodyGroup) return;
  if (!ud.goat) {
    ud.goat = createGoat();
    ud.goat.scale.setScalar(1.6);
    root.add(ud.goat);
  }
  const bob = Math.sin(timeSec * 7) * 0.6;
  ud.goat.visible = true;
  ud.goat.position.set(0, bob * 0.5, 0);
  ud.goat.rotation.y = bodyGroup.rotation.y;
  // ngồi lên yên: nâng người, hai chân dạng ra ôm hai bên sườn dê
  bodyGroup.position.y = 30 + bob;
  bodyGroup.rotation.z = 0;
  bodyGroup.rotation.x = 0;
  if (leftLeg) leftLeg.rotation.set(0.75, 0, 0.35);
  if (rightLeg) rightLeg.rotation.set(-0.75, 0, 0.35);
}

// Bách R: số kunai còn lại bay lơ lửng thành vòng quanh người
function updateKunaiOrbit(root, hero, p, timeSec) {
  const n = hero.kunai || 0;
  if (!n && !p.kunaiOrbit) return;
  if (!p.kunaiOrbit) {
    const g = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const k = createKunai(18);
      k.traverse((o) => { o.castShadow = false; });
      g.add(k);
    }
    root.add(g);
    p.kunaiOrbit = g;
  }
  const g = p.kunaiOrbit;
  g.visible = n > 0 && !hero.stealth;
  if (!g.visible) return;
  for (let i = 0; i < 5; i++) {
    const k = g.children[i];
    k.visible = i < n;
    const a = timeSec * 1.6 + (i / 5) * Math.PI * 2;
    k.position.set(Math.cos(a) * 30, 58 + Math.sin(timeSec * 3 + i) * 3, Math.sin(a) * 30);
    // mũi kunai chỉ lên trời, hơi chếch ra ngoài
    k.rotation.set(0, -a, Math.PI / 2 - 0.25);
  }
}

// Dính Q của Bách: khói tím quấn quanh đầu suốt thời gian mù, cả hai đội đều thấy
function updateBlind(root, hero, p, timeSec, dt) {
  const remain = hero.stealth ? 0 : hero.blind || 0;
  if (!remain && !p.blindHalo) return;
  if (!p.blindHalo) {
    p.blindHalo = createBlindHalo();
    p.blindHalo.position.y = p.headY;
    p.blindHalo.scale.setScalar(p.headScale);
    root.userData.bodyGroup.add(p.blindHalo); // đi theo đầu khi cúi, nhảy, cưỡi dê
  }
  updateBlindHalo(p.blindHalo, remain, timeSec, dt);
}

export function updateHeroPolish(root, hero, timeSec, dt) {
  const p = root.userData.polish;
  if (!p) return;
  if (hero.heroId === 'dat_trinh') animateCueSkills(root, hero, p, timeSec);
  if (hero.heroId === 'bach') updateKunaiOrbit(root, hero, p, timeSec);
  if (hero.heroId === 'minh_anh') {
    animateRacketSmash(root, hero, p, timeSec);
    rideGoat(root, hero, p, timeSec);
  }
  updateBlind(root, hero, p, timeSec, dt);
  if (p.flash > 0) {
    p.flash = Math.max(0, p.flash - dt * 6.5);
  }
  p.uniforms.uFlash.value = p.flash * p.flash * 0.85;
  // Tàng hình/bụi cỏ: tắt viền sáng để không lộ vị trí
  const hidden = hero.stealth || hero.inBush;
  p.uniforms.uRimStrength.value = hidden ? 0.0 : 0.35 + Math.sin(timeSec * 2.2) * 0.04;
  const heated = hero.blood > 0 || hero.prisonPower;
  if (heated || p.bloodK > 0) { // Đăng Sung Máu: viền đỏ; Dũng trong Nhà Tù: viền hổ phách; đập theo nhịp tim
    if (!p.rimBase) p.rimBase = p.uniforms.uRimColor.value.clone();
    p.bloodK = Math.max(0, Math.min(1, (p.bloodK || 0) + (heated ? dt * 6 : -dt * 3)));
    p.uniforms.uRimColor.value.copy(p.rimBase).lerp(hero.heroId === 'dung' ? POWER_RIM : BLOOD_RIM, p.bloodK);
    if (!hidden) p.uniforms.uRimStrength.value += p.bloodK * (0.4 + 0.2 * Math.sin(timeSec * 11));
  }

  const lv = hero.level || 1;
  const tier = lv >= 15 ? 3 : lv >= 11 ? 2 : lv >= 6 ? 1 : 0;
  if (tier !== p.tier) {
    p.tier = tier;
    p.tierRing.visible = tier > 0;
    p.tierRing.material.color.setHex(TIER_COLORS[tier]);
  }
  if (p.tier > 0) {
    p.tierRing.rotation.y = timeSec * 0.8;
    p.tierRing.material.opacity = hidden ? 0 : (0.28 + 0.1 * p.tier) * (0.75 + 0.25 * Math.sin(timeSec * 3.0));
  }
}

export function flashHero(root, intensity = 1, color = 0xffffff) {
  const p = root && root.userData.polish;
  if (!p) return;
  p.flash = Math.min(1, Math.max(p.flash, intensity));
  p.flashColor.setHex(color);
}
