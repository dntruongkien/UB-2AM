// node range.js <game_dir> <three_dir> <skinId> <weaponId> <out_dir>
// Chạy tactical.js thật trong bãi tập, chụp: hip, ads, fire, reload.
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const [G, T, SKIN, GUN, OUT] = process.argv.slice(2), MIME = { js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png' };
const html = `<!doctype html><link rel=stylesheet href=/css/style.css><link rel=stylesheet href=/css/tactical.css><style>html,body{margin:0;height:100%}</style><script type=importmap>{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script><section id=screen-fps class="screen fps-screen active"></section><script type=module>
import {TacticalRange} from '/js/tactical.js';const g=window.g=new TacticalRange({root:document.getElementById('screen-fps'),send(){},getHeroPortrait:()=>'',getEquippedSkins:()=>({vandalSkin:'${SKIN}',phantomSkin:'${SKIN}'})});
g.open();cancelAnimationFrame(g.raf);g.el.overlay.style.display='none';g.mode='practice';g.inv.primary={id:'${GUN}',ammo:25,reserve:75};g.slot=null;g._equip('primary',true);let t=performance.now()/1000;
window.fr=(n,f)=>{for(let i=0;i<n;i++){t+=1/60;f&&f();g.step(1/60,t)}g.render()};window.now=()=>t;window.ready=1</script>`;
const srv = http.createServer((q, s) => { const u = decodeURIComponent(q.url.split('?')[0]); if (u === '/') { s.setHeader('Content-Type', 'text/html'); return s.end(html); }
  const p = u.startsWith('/three/') ? path.join(T, u.slice(7)) : path.join(G, u.startsWith('/shared/') ? '' : 'public', u);
  fs.readFile(p, (e, d) => { s.writeHead(e ? 404 : 200, { 'Content-Type': MIME[p.split('.').pop()] || 'application/octet-stream' }); s.end(d); }); }).listen(0, async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on('pageerror', (e) => console.log('LỖI', e.message));
  try { await p.goto(`http://localhost:${srv.address().port}/`); await p.waitForFunction(() => window.ready, null, { timeout: 60000 });
    const step = async (n, f) => { await p.evaluate(f); await p.screenshot({ path: `${OUT}/${n}.png` }); };
    await step('hip', () => fr(3)); await step('ads', () => fr(12, () => { g.scoped = true; }));
    await step('fire', () => { g.scoped = false; g._fire(g._cur().w, g._cur().state, now()); g.muzzleUntil = 1e9; fr(1); g.muzzleUntil = 0; });
    await step('reload', () => { g.kick = 0; g.inv.primary.ammo = 5; g._startReload(); fr(70); });
    console.log('xong, đạn đã bắn:', await p.evaluate(() => g.stats.shots));
  } finally { await b.close(); srv.close(); } });
