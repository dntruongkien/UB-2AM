// Kiểm tra thống kê bộ tung xúc xắc 7xbet. Chạy: node tests/test_dice_rng.mjs
import assert from 'node:assert/strict';
import { randomInt, rollDie, rollThreeDice, judgeDice } from '../public/js/diceRng.js';

const N = 600_000;

// 1) Mỗi mặt 1..6 xuất hiện đều: kiểm định chi-bình phương, 5 bậc tự do.
const faces = new Array(7).fill(0);
for (let i = 0; i < N; i++) faces[rollDie()]++;
const exp = N / 6;
const chi2 = faces.slice(1).reduce((a, o) => a + (o - exp) ** 2 / exp, 0);
console.log('mặt 1..6:', faces.slice(1).join(' '), ' chi2 =', chi2.toFixed(2));
assert.ok(chi2 < 20.52, `chi2 quá lớn (${chi2}) — ngưỡng p=0.001`);

// 2) Tổng 3 viên khớp phân bố lý thuyết (216 tổ hợp).
const theo = new Array(19).fill(0);
for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) for (let c = 1; c <= 6; c++) theo[a + b + c]++;
const sums = new Array(19).fill(0);
let tai = 0, triple = 0;
for (let i = 0; i < N; i++) {
  const d = rollThreeDice();
  const j = judgeDice(d);
  sums[j.sum]++;
  if (j.result === 'tai') tai++;
  if (j.isTriple) triple++;
}
let chi2s = 0;
for (let s = 3; s <= 18; s++) { const e = (N * theo[s]) / 216; chi2s += (sums[s] - e) ** 2 / e; }
console.log('chi2 tổng 3..18 =', chi2s.toFixed(2), ' (15 bậc tự do)');
assert.ok(chi2s < 37.7, `phân bố tổng lệch (${chi2s}) — ngưỡng p=0.001`);
console.log('tỉ lệ TÀI =', (tai / N).toFixed(4), ' (lý thuyết 0.5000)');
console.log('tỉ lệ bão =', (triple / N).toFixed(4), ' (lý thuyết', (6 / 216).toFixed(4) + ')');
assert.ok(Math.abs(tai / N - 0.5) < 0.005);
assert.ok(Math.abs(triple / N - 6 / 216) < 0.002);

// 3) Rejection sampling loại đúng các giá trị ở phần dư của dải 2^32.
const seq = [0xffffffff, 0xfffffffe, 7];
let k = 0;
assert.equal(randomInt(6, () => seq[k++]), 7 % 6);
assert.equal(k, 3, 'phải bỏ 2 giá trị nằm trong vùng dư');

console.log('OK: bộ tung xúc xắc đạt mọi kiểm tra');
