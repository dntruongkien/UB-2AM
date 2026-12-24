// Kiểm tra bảng tiếng chiêu ARAM. Chạy: node tests/test_skill_audio.mjs
// Gõ sai tên tiếng thì game không báo lỗi, chỉ im lặng, nên phải kiểm tra ở đây.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SOUNDS } from '../public/js/aramSounds.js';

const config = JSON.parse(readFileSync(new URL('../shared/game_config.json', import.meta.url), 'utf8'));
const player = readFileSync(new URL('../public/js/skillAudio.js', import.meta.url), 'utf8');

const groups = Object.keys(SOUNDS);
const made = new Set(groups.flatMap((g) => Object.keys(SOUNDS[g]).map((n) => `${g}.${n}`)));
const used = new Set([...player.matchAll(/'([a-z_]+\.[a-zA-Z0-9]+)'/g)].map((m) => m[1]).filter((n) => groups.includes(n.split('.')[0])));

// 1) Tiếng nào được gọi cũng phải có công thức, và công thức nào cũng được dùng.
assert.deepEqual([...used].filter((n) => !made.has(n)), [], 'gọi tới tiếng không có công thức');
assert.deepEqual([...made].filter((n) => !used.has(n)), [], 'công thức không được dùng ở đâu');

// 2) Tướng nào cũng có bộ tiếng riêng.
assert.deepEqual(Object.keys(config.heroes).filter((id) => !SOUNDS[id]), [], 'tướng chưa có tiếng chiêu');

console.log(`OK: ${made.size} tiếng, ${groups.length - 1} tướng`);
