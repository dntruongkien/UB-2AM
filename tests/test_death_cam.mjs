// Xem trận lúc chờ hồi sinh ở ARAM. Chạy: node tests/test_death_cam.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DeathCam, bindDeathCam } from '../public/js/deathCam.js';

const { map } = JSON.parse(readFileSync(new URL('../shared/game_config.json', import.meta.url), 'utf8'));
const H = (id, team, x, y, alive = true) => ({ id, team, x, y, alive });
const mid = { x: 1800, y: 1400 };
const match = (team = 'blue') => ({
  heroes: [H('me', team, mid.x, mid.y, false), H('a', team, 1500, 1620), H('b', team, 700, 2200), H('c', team, 900, 2100, false),
    H('dich', team === 'blue' ? 'red' : 'blue', 1850, 1350)],
});

// Còn sống thì màn hình không bị đụng tới
{
  const cam = new DeathCam(map);
  const s = match();
  s.heroes[0].alive = true;
  assert.equal(cam.update(s, 'me', 0), null);
  assert.equal(cam.on, false);
}

// Chết: đứng tại chỗ; đổi người chỉ qua đồng đội còn sống, không bao giờ là địch
{
  const cam = new DeathCam(map);
  const s = match();
  const at = cam.update(s, 'me', 0);
  assert.equal(at.targetId, null);
  assert.ok(Math.hypot(at.x - mid.x, at.y - mid.y) < 1);
  assert.equal(cam.ready, false, 'vừa chết thì chưa nhận chuột');
  cam.update(s, 'me', 1);
  assert.equal(cam.ready, true);

  const seen = [];
  for (let i = 0; i < 4; i++) { cam.cycle(1); seen.push(cam.update(s, 'me', 1 + i / 60).targetId); }
  assert.deepEqual(seen, ['a', 'b', 'a', 'b'], 'bắt đầu từ người gần nhất');
  cam.cycle(-1);
  assert.equal(cam.targetId, 'a');

  // Người đang xem chết thì sang người còn sống; chết hết thì xem tự do tại đó
  s.heroes[1].alive = false;
  assert.equal(cam.update(s, 'me', 2).targetId, 'b');
  s.heroes[2].alive = false;
  const free = cam.update(s, 'me', 3);
  assert.equal(free.targetId, null);
  assert.ok(Math.hypot(free.x - 700, free.y - 2200) < 1);
  cam.cycle(1);
  assert.equal(cam.update(s, 'me', 4).targetId, null);

  s.heroes[0].alive = true;
  assert.equal(cam.update(s, 'me', 5), null, 'hồi sinh thì về lại tướng mình');
}

// WASD theo hướng màn hình của từng đội, và phím còn giữ từ lúc sống thì chưa tính
for (const [team, sign] of [['blue', 1], ['red', -1]]) {
  const cam = new DeathCam(map);
  const s = match(team);
  cam.update(s, 'me', 0, { d: true });
  assert.ok(Math.abs(cam.update(s, 'me', 0.1, { d: true }).x - mid.x) < 1, 'phím giữ sẵn');
  cam.update(s, 'me', 0.2, {});
  cam.cycle(1);
  const from = { ...cam.update(s, 'me', 0.2, {}) };
  const to = cam.update(s, 'me', 0.25, { d: true });
  assert.ok((to.x - from.x) * sign > 50, `${team}: D là sang phải màn hình`);
  assert.equal(to.targetId, null, 'tự kéo thì thôi bám đồng đội');
}

// Không kéo ra khỏi cầu quá xa, kể cả khi chết trong Nhà Tù của Dũng (nằm ngoài map)
{
  const cam = new DeathCam(map);
  const s = match();
  Object.assign(s.heroes[0], { x: 1800, y: -1200 });
  for (const [x, y] of [[1800, -1200], [-9999, 9999], [9999, -9999], [0, 0], [3600, 2800]]) {
    cam.update(s, 'me', 0);
    cam.look(x, y);
    assert.ok(cam.x > -300 && cam.x < map.width + 300 && cam.y > -300 && cam.y < map.height + 300, `${x},${y} -> ${cam.x},${cam.y}`);
  }
}

// Chuột: bấm là đổi người, kéo là dời màn hình, hồi sinh giữa lúc kéo thì tướng không tự đánh
{
  globalThis.window = new EventTarget();
  const canvas = new EventTarget();
  const fire = (target, type, clientX, clientY, button = 0) => target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { clientX, clientY, button }));
  const renderer = {
    screenToWorld: (x, y) => ({ x, z: y }),
    minimapToWorld: (x, y, clamp) => (clamp || x > 900 ? { x: 700, y: 2200 } : null),
  };
  const input = { mouseDown: false };
  const cam = new DeathCam(map);
  const s = match();
  const release = bindDeathCam(cam, canvas, renderer, input);
  const click = (button) => { fire(canvas, 'mousedown', 100, 100, button); fire(window, 'mouseup', 102, 101, button); };

  cam.update(s, 'me', 0);
  click(0);
  assert.equal(cam.targetId, null, 'cú bấm đánh ngay lúc chết không đổi màn hình');
  cam.update(s, 'me', 1);
  click(0);
  assert.equal(cam.targetId, 'a');
  click(2);
  assert.equal(cam.targetId, 'b');
  assert.equal(fire(canvas, 'contextmenu', 0, 0, 2), false, 'chuột phải không mở menu trình duyệt');

  cam.look(mid.x, mid.y);
  input.mouseDown = true;
  fire(canvas, 'mousedown', 100, 100);
  fire(window, 'mousemove', 140, 70);
  assert.ok(Math.hypot(cam.x - (mid.x - 40), cam.y - (mid.y + 30)) < 1, 'mặt đất đi theo tay');
  release();
  assert.equal(input.mouseDown, false);
  fire(window, 'mouseup', 140, 70);
  assert.equal(cam.targetId, null, 'thả tay sau khi kéo không đổi người');

  fire(canvas, 'mousedown', 950, 500);
  assert.ok(Math.hypot(cam.x - 700, cam.y - 2200) < 1, 'bấm minimap là nhảy tới');
}
console.log('OK');
