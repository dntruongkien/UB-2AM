// Lấy lưới của skin súng dựng bằng JS (kuronamiVandal.js, gaiaVandal.js, oniPhantom.js, blastXPhantom.js)
// ra file .json để skin.py đưa vào Blender làm tiếp.
//   npm i three@0.160.0            (ở một thư mục nào đó)
//   node xuat-skin.mjs <thư_mục_public/js> <thư_mục_có_node_modules> <thư_mục_ra>
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [src, home, out] = process.argv.slice(2).map((p) => path.resolve(p));
const LIST = { kuronami: ['kuronamiVandal', 'buildKuronamiVandal'], gaia: ['gaiaVandal', 'buildGaiaVandal'], oni: ['oniPhantom', 'buildOniPhantom'], blastx: ['blastXPhantom', 'buildBlastXPhantom'] };
const tmp = fs.mkdtempSync(path.join(home, 'xuat-')); // đặt cạnh node_modules để tìm được 'three'
fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
for (const f of ['gunKit', ...Object.values(LIST).map((e) => e[0])]) fs.copyFileSync(path.join(src, f + '.js'), path.join(tmp, f + '.js'));
fs.mkdirSync(out, { recursive: true });
for (const [name, [file, fn]] of Object.entries(LIST)) {
  const { group } = (await import(pathToFileURL(path.join(tmp, file + '.js'))))[fn]();
  const parts = group.userData.parts, meshes = [];
  group.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material, g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    const part = Object.keys(parts).find((k) => parts[k] === o.parent) || 'body';
    meshes.push({ part, color: '#' + m.color.getHexString(), rough: m.roughness ?? 1, metal: m.metalness ?? 0, edge: m.userData.edge ?? 1, glow: !!m.userData.glow,
      emissive: m.emissiveIntensity && m.emissive?.getHex() ? ['#' + m.emissive.getHexString(), m.emissiveIntensity] : null, pos: Array.from(g.attributes.position.array, (v) => +v.toFixed(4)), col: Array.from(g.attributes.color.array, (v) => +v.toFixed(3)) });
  });
  fs.writeFileSync(path.join(out, name + '.json'), JSON.stringify(meshes));
  console.log(name, meshes.map((m) => `${m.part}:${m.color}${m.glow ? '*' : ''}(${m.pos.length / 9})`).join(' '));
}
fs.rmSync(tmp, { recursive: true });
