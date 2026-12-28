// Ánh sáng nướng sẵn của map trường: file do docs/ban-giao/cong-cu/map-truong/anh-sang.py tạo.
import * as THREE from 'three';

async function readVolume(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const raw = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const cut = raw.indexOf(10);
  const head = JSON.parse(new TextDecoder().decode(raw.subarray(0, cut)));
  const count = head.n[0] * head.n[1] * head.n[2];
  const light = raw.slice(cut + 1, cut + 1 + count * 4);
  const rgb = raw.subarray(cut + 1 + count * 4);
  const dir = new Uint8Array(count * 4);
  for (let i = 0, j = 0; i < dir.length; i += 4, j += 3) {
    dir[i] = rgb[j];
    dir[i + 1] = rgb[j + 1];
    dir[i + 2] = rgb[j + 2];
    dir[i + 3] = 255;
  }
  return { ...head, light, dir };
}

function volumeTexture(data, n) {
  const t = new THREE.Data3DTexture(data, n[0], n[1], n[2]);
  t.format = THREE.RGBAFormat;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/** Nạp ánh sáng nướng sẵn vào bộ vật liệu. Trả về hàm dọn; ném lỗi nếu trình duyệt hoặc file không dùng được. */
export async function loadBakedLight(materials, url) {
  const v = await readVolume(url);
  const light = volumeTexture(v.light, v.n);
  const dir = volumeTexture(v.dir, v.n);
  const U = materials.uniforms;
  U.uLight.value = light;
  U.uLightDir.value = dir;
  // Tâm ô đầu tiên nằm ở nửa điểm ảnh
  U.uLightMin.value.set(...v.min.map((m, i) => m - v.step[i] / 2));
  U.uLightInv.value.set(...v.n.map((n, i) => 1 / (n * v.step[i])));
  U.uLightScale.value = v.scale;
  U.uBaked.value = 1;
  return () => { U.uBaked.value = 0; light.dispose(); dir.dispose(); };
}
