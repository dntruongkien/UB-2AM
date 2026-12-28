// node xuat-khoi.js <cổng>: mở map trường từ server đang chạy ở cổng đó, ghi /tmp/t/khoi.json cho anh-sang.py.
// Cổng có thể là server game, hoặc `python3 -m http.server` chạy trong thư mục public/.
const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const port = process.argv[2] || 8099;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage();
  const html = await (await fetch(`http://localhost:${port}/index.html`)).text();
  await p.route('**/trong.html', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' + html.match(/<script type="importmap">[\s\S]*?<\/script>/)[0] }));
  await p.goto(`http://localhost:${port}/trong.html`);
  const out = await p.evaluate(async () => {
    const T = await import('three'); const m = await import('/js/mapUongBi.js'); const { SUN_DIR } = await import('/js/campusWorld.js');
    const c = m.buildUongBiCampus(new T.Scene(), {}); c.setParkedCars(false);
    const root = c.solids[0].parent; const items = [];
    for (const o of root.children) {
      const g = o.geometry; const mat = o.userData.mat; const one = mat && (mat.isMaterial ? mat : mat.top || mat.side);
      const side = mat && (mat.isMaterial ? mat : mat.side);
      const v = new T.Vector3(); const P = g.attributes.position; const idx = g.index ? [...g.index.array] : [...Array(P.count).keys()];
      const pos = []; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); pos.push(+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)); }
      items.push({ type: g.type, solid: c.solids.includes(o), pos, idx, top: one ? one.color.toArray() : null, side: side ? side.color.toArray() : null });
    }
    return { sun: SUN_DIR.toArray(), bounds: m.CAMPUS_BOUNDS || null, items };
  });
  fs.mkdirSync('/tmp/t', { recursive: true }); fs.writeFileSync('/tmp/t/khoi.json', JSON.stringify(out));
  console.log('khối', out.items.length); await b.close();
})();
