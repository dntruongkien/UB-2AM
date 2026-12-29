// node xuat-va-cham.js <cổng>: mở map trường từ server đang chạy ở cổng đó, ghi lại shared/campus_colliders.json
// cho server/fruit_world.py (chế độ Trái Lạ). Chạy lại mỗi khi đổi khuôn map (addBox, cầu thang) trong mapUongBi.js.
// Cổng có thể là server game, hoặc `python3 -m http.server` chạy trong thư mục public/.
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
(async () => {
  const port = process.argv[2] || 8080;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage();
  const html = await (await fetch(`http://localhost:${port}/index.html`)).text();
  await p.route('**/trong.html', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' + html.match(/<script type="importmap">[\s\S]*?<\/script>/)[0] }));
  await p.goto(`http://localhost:${port}/trong.html`);
  const out = await p.evaluate(async () => {
    const T = await import('three'); const m = await import('/js/mapUongBi.js');
    const c = m.buildUongBiCampus(new T.Scene(), {}); c.setParkedCars(false);
    const f = (v) => +v.toFixed(3);
    return {
      bounds: m.CAMPUS_BOUNDS,
      boxes: c.colliders.map((q) => [q.minX, q.minY, q.minZ, q.maxX, q.maxY, q.maxZ].map(f)),
      ramps: c.ramps.map((r) => [f(r.minX), f(r.maxX), f(r.minZ), f(r.maxZ), r.axis, f(r.fromCoord), f(r.toCoord), f(r.y0), f(r.y1)]),
    };
  });
  const file = path.join(__dirname, '../../../../shared/campus_colliders.json');
  const note = JSON.parse(fs.readFileSync(file, 'utf8'))._ghiChu;
  fs.writeFileSync(file, JSON.stringify({ _ghiChu: note, ...out }));
  console.log('khối', out.boxes.length, 'cầu thang', out.ramps.length); await b.close();
})();
