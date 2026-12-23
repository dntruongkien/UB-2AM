// node preview.js <game_dir> <three_dir> <file.js> <buildFn> <ref.png> <out.png>
// Ảnh ra: ảnh gốc, góc ngang, góc nghiêng xếp chồng để so.
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const [G, T, F, FN, REF, OUT] = process.argv.slice(2);
const html = `<script type=importmap>{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script><body style="margin:0;background:#3c4b3c"><img src=/ref style="width:1500px;display:block"><script type=module>
import * as THREE from 'three';import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';import * as M from '/js/${F}';
const r=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});r.setSize(1500,560);const env=new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(),.04).texture;
const sc=new THREE.Scene();sc.environment=env;const {group,muzzle}=M['${FN}']();sc.add(group);let tri=0,n=0;group.traverse(o=>{if(o.isMesh){n++;o.material.envMapIntensity=.35;tri+=(o.geometry.index?o.geometry.index.count:o.geometry.attributes.position.count)/3}});
const L=(c,i,...p)=>{const l=new THREE.DirectionalLight(c,i);l.position.set(...p);sc.add(l)};L(0xfff4e8,2,-1.5,3.4,1.1);L(0xe8efff,.8,.1,.35,-3);L(0xffffff,1,1.4,1.6,1.5);
const box=new THREE.Box3().setFromObject(group),c=box.getCenter(new THREE.Vector3()),len=box.max.z-box.min.z,cam=new THREE.PerspectiveCamera(24,1500/560,.01,20);
for(const d of [[-1,.05,0],[-1,.26,-.34],[-1,.35,.7]]){cam.position.copy(c).add(new THREE.Vector3(...d).normalize().multiplyScalar(len*1.12/(2*Math.tan(12*Math.PI/180)*1500/560)));cam.lookAt(c);r.render(sc,cam);const i=new Image();i.src=r.domElement.toDataURL();i.style.display='block';document.body.append(i);await i.decode()}
window.info={tris:tri,meshes:n,lengthCm:len*100,stockZ:box.max.z,muzzle:muzzle.position.toArray()};</script>`;
const srv = http.createServer((q, s) => { const u = q.url.split('?')[0]; if (u === '/') { s.setHeader('Content-Type', 'text/html'); return s.end(html); }
  const p = u === '/ref' ? REF : u.startsWith('/three/') ? path.join(T, u.slice(7)) : path.join(G, 'public', u);
  fs.readFile(p, (e, d) => { s.writeHead(e ? 404 : 200, { 'Content-Type': p.endsWith('.js') ? 'text/javascript' : 'image/png' }); s.end(d); }); }).listen(0, async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 1500, height: 900 } });
  p.on('pageerror', (e) => console.log('LỖI', e.message)); await p.goto(`http://localhost:${srv.address().port}/`);
  try { await p.waitForFunction(() => window.info, null, { timeout: 40000 }); console.log(await p.evaluate(() => window.info)); await p.screenshot({ path: OUT, fullPage: true }); } finally { await b.close(); srv.close(); } });
