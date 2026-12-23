// node frame.js <cổng>: mở game đang chạy ở cổng đó, ghi /tmp/t/frame_<cổng>.json cho sight.py
const { go } = require('../valorant-kiem-thu/vlib.js'); const fs = require('fs');
const port = +process.argv[2] || 8799;
go(port, ['Do'], async (p) => {
  const r = await p.evaluate(async () => {
    const f = __fps, { CAMPUS_SPAWNS } = await import('/js/mapUongBi.js'); f.mode = 'online'; f._showCampus(); f.scene.updateMatrixWorld(true);
    const solids = f.solids.map((m) => { m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld); return [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]; });
    const sp = Object.fromEntries(Object.entries(CAMPUS_SPAWNS).map(([k, s]) => [k, { ...s, r: 4.65 }])); // r = SPAWN_ZONE trong fps_match.py
    return { colliders: f.campus.colliders.map(({ minX, maxX, minY, maxY, minZ, maxZ }) => ({ minX, maxX, minY, maxY, minZ, maxZ })), solids, sp };
  });
  fs.mkdirSync('/tmp/t', { recursive: true }); fs.writeFileSync(`/tmp/t/frame_${port}.json`, JSON.stringify(r)); console.log('khối va chạm', r.colliders.length, 'khối chắn đạn', r.solids.length);
});
