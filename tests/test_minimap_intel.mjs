// Chạy: node tests/test_minimap_intel.mjs
import assert from 'node:assert/strict';
import { minimapIntel } from '../public/js/minimapIntel.js';

const P = (id, squad, side, x, extra = {}) => ({ id, squad, side, x, y: 0, z: x, yaw: 0, alive: true, bomb: false, ...extra });
const state = (bomb, carrier) => ({
  players: [P('a1', 1, 'atk', 1), P('a2', 1, 'atk', 2), P('a3', 1, 'atk', 3, { alive: false }), P('d1', 2, 'def', 11), P('d2', 2, 'def', 12)]
    .map((p) => ({ ...p, bomb: p.id === carrier })),
  bomb,
});
const at = (s, x = 99) => ({ state: s, x, y: 0, z: x, site: s === 'planted' || s === 'defused' ? 'B' : null, carrier: null });

// Mỗi bên chỉ thấy đồng đội, không thấy địch
assert.deepEqual(minimapIntel(state(null), 'a1').mates.map((m) => m.x), [2, 3]);
assert.deepEqual(minimapIntel(state(null), 'd1').mates.map((m) => m.x), [12]);
assert.deepEqual(minimapIntel(state(null), 'a1').mates.map((m) => m.alive), [true, false]);

// Bom đang cầm: bên công biết ai cầm, bên thủ không có dấu vết gì
const carried = state({ ...at('carried', 2), carrier: 'a2' }, 'a2');
assert.equal(minimapIntel(carried, 'a1').mates[0].bomb, true);
assert.equal(minimapIntel(carried, 'a2').carrying, true);
assert.equal(minimapIntel(carried, 'a1').carrying, false);
assert.deepEqual(minimapIntel(carried, 'd1'), { mates: [{ x: 12, y: 0, z: 12, yaw: 0, alive: true, bomb: false }], bomb: null, site: null, carrying: false });

// Bom rơi: chỉ bên công biết
assert.equal(minimapIntel(state(at('dropped')), 'a1').bomb.x, 99);
assert.equal(minimapIntel(state(at('dropped')), 'd1').bomb, null);

// Bom đã đặt: bên thủ chỉ biết tên điểm, không có toạ độ
assert.equal(minimapIntel(state(at('planted')), 'a1').bomb.x, 99);
const def = minimapIntel(state(at('planted')), 'd1');
assert.equal(def.bomb, null);
assert.equal(def.site, 'B');
assert.ok(!JSON.stringify(def).includes('99'));

// Xem đồng đội sau khi chết: người đang xem không bị vẽ hai lần, mình hiện là đã chết
const spec = minimapIntel(state(null), 'a3', 'a1');
assert.deepEqual(spec.mates.map((m) => [m.x, m.alive]), [[2, true], [3, false]]);

// Vị trí làm mượt chỉ được hỏi cho đồng đội còn sống
const asked = [];
const smooth = minimapIntel(state(null), 'a1', 'a1', (id) => { asked.push(id); return { x: 5, y: 4, z: 5, yaw: 1 }; });
assert.deepEqual(asked, ['a2']);
assert.equal(smooth.mates[0].x, 5);

assert.equal(minimapIntel(null, 'a1'), null);
assert.equal(minimapIntel(state(null), 'khong-co'), null);
console.log('minimapIntel: đạt');
