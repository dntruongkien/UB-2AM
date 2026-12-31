import { Match, RULES, DT } from './sim.js';
import { Bot, LEVELS } from './ai.js';
import { View, idealSpot } from './view.js';
import { sfx, unlock, setVolume } from './audio.js';

const $ = (id) => document.getElementById(id);
const KEY = 'cau-long-2am';
const cfg = { mode: 'may', level: 'de', rules: 'nhanh', quality: 'vua', guide: true, volume: 0.7, name: 'Bạn' };
try { Object.assign(cfg, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* cấu hình hỏng thì dùng mặc định */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { /* chế độ ẩn danh */ } };

const view = new View($('c'));
let match, bots = [], humans = [], names = ['', ''], playing = false, paused = false, tempo = 1, acc = 0;
let spots = [null, null], spotId = [-1, -1], msgT = 0, tipT = 0;

// ---------- Phím ----------
const down = new Set();
const SOLO = {
  up: ['KeyW', 'ArrowUp'], left: ['KeyA', 'ArrowLeft'], back: ['KeyS', 'ArrowDown'], right: ['KeyD', 'ArrowRight'],
  jump: ['Space'], clear: ['KeyJ'], smash: ['KeyK'], drop: ['KeyL'], drive: ['KeyI'],
};
const P1 = { up: ['KeyW'], left: ['KeyA'], back: ['KeyS'], right: ['KeyD'], jump: ['Space'], clear: ['KeyF'], smash: ['KeyG'], drop: ['KeyH'], drive: ['KeyT'] };
const P2 = {
  up: ['ArrowUp'], left: ['ArrowLeft'], back: ['ArrowDown'], right: ['ArrowRight'], jump: ['ShiftRight', 'Numpad0'],
  clear: ['Comma', 'Numpad1'], smash: ['Period', 'Numpad2'], drop: ['Slash', 'Numpad3'], drive: ['Semicolon', 'Numpad5'],
};
let maps = [SOLO, null];
const held = (m, a) => m[a].some((k) => down.has(k));
const axes = (m) => [held(m, 'right') - held(m, 'left'), held(m, 'back') - held(m, 'up')];

addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (playing && (e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'Slash')) e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'Escape' && playing) { setPause(!paused); return; }
  down.add(e.code);
  if (!playing || paused) return;
  if (e.code === 'KeyC') view.camMode = 1 - view.camMode;
  if (e.code === 'KeyV') { cfg.guide = !cfg.guide; save(); say(cfg.guide ? 'Bật vòng gợi ý' : 'Tắt vòng gợi ý', '', 0.9); }
  humans.forEach((i) => {
    for (const shot of ['clear', 'smash', 'drop', 'drive']) {
      if (maps[i][shot].includes(e.code)) { const [x, z] = axes(maps[i]); match.press(i, shot, x, z); }
    }
  });
});
addEventListener('keyup', (e) => down.delete(e.code));
addEventListener('blur', () => { down.clear(); if (playing && match.state !== 'over') setPause(true); });

// ---------- Bắt đầu và kết thúc ----------
function newMatch(demo) {
  const practice = !demo && cfg.mode === 'tap';
  match = new Match({ rules: demo ? 'bwf21' : cfg.rules, practice });
  bots = []; humans = [];
  if (demo) { bots = [new Bot(match, 0, 'kho'), new Bot(match, 1, 'kho')]; names = ['Kiên', 'Bách']; tempo = 0.8; }
  else if (cfg.mode === 'hai') { humans = [0, 1]; maps = [P1, P2]; names = [cfg.name, 'Bạn 2']; tempo = 0.85; }
  else {
    const lv = practice ? 'tap' : cfg.level;
    humans = [0]; maps = [SOLO, null]; bots = [new Bot(match, 1, lv)]; tempo = LEVELS[lv].tempo;
    names = [cfg.name, practice ? 'HLV' : 'Máy'];
  }
  spotId = [-1, -1]; spots = [null, null]; acc = 0;
  view.setPlayers(names);
  view.orbit = demo;
}

function start() {
  unlock(); save(); down.clear();
  document.activeElement?.blur();
  newMatch(false);
  view.camMode = cfg.mode === 'hai' ? 1 : 0;
  playing = true; setPause(false);
  show('hud');
  $('n0').textContent = names[0]; $('n1').textContent = names[1];
  $('rule').textContent = match.practice ? 'Luyện tập, không tính điểm' : match.rules.label;
  $('st1').hidden = cfg.mode !== 'hai';
  [0, 1].forEach((i) => { $(`st${i}`).firstElementChild.textContent = cfg.mode === 'hai' ? `Thể lực ${names[i]}` : 'Thể lực'; });
  $('keys').innerHTML = cfg.mode === 'hai'
    ? '<b>WASD</b> chạy <b>F</b> cao sâu <b>G</b> đập <b>H</b> bỏ nhỏ <b>T</b> tạt <b>Space</b> nhảy<br><b>Mũi tên</b> chạy <b>,</b> cao sâu <b>.</b> đập <b>/</b> bỏ nhỏ <b>;</b> tạt <b>Shift phải</b> nhảy'
    : '<b>WASD</b> chạy và ngắm <b>J</b> cao sâu <b>K</b> đập <b>L</b> bỏ nhỏ <b>I</b> tạt <b>Space</b> nhảy';
  drawScore();
}

function toMenu() { playing = false; paused = false; newMatch(true); show('menu'); refresh(); }
function setPause(v) { paused = v && playing; $('pause').hidden = !paused; }
function show(id) { for (const k of ['menu', 'hud', 'end']) $(k).hidden = k !== id; $('pause').hidden = true; }

function finish(w) {
  const [a, b] = match.players;
  $('endTitle').textContent = cfg.mode === 'hai' ? `${names[w]} thắng` : w === 0 ? 'Bạn thắng' : 'Máy thắng';
  $('endScore').textContent = match.history.map((s) => s.join(' - ')).join('   ');
  const rows = [
    ['Điểm ăn trực tiếp', a.stats.winners, b.stats.winners], ['Lỗi tự đánh hỏng', a.stats.errors, b.stats.errors],
    ['Số cú đập', a.stats.smashes, b.stats.smashes],
    ['Đập nhanh nhất', `${a.stats.topSmash} km/h`, `${b.stats.topSmash} km/h`],
  ];
  $('endStats').replaceChildren(...[['', ...names], ...rows].map((r) => {
    const tr = document.createElement('tr');
    r.forEach((v) => { const td = document.createElement('td'); td.textContent = v; tr.append(td); });
    return tr;
  }));
  $('endRally').textContent = `Pha cầu dài nhất: ${match.longest} lần chạm vợt`;
  playing = false; show('end');
}

// ---------- Chữ trên màn hình ----------
function say(big, small = '', dur = 1.7) {
  $('big').textContent = big; $('small').textContent = small;
  $('msg').classList.add('on'); msgT = dur;
}
function tip(text, cls) { $('tip').textContent = text; $('tip').className = `on ${cls}`; tipT = 0.9; }
function drawScore() {
  for (const i of [0, 1]) {
    $(`s${i}`).textContent = match.practice ? '·' : match.score[i];
    $(`g${i}`).textContent = match.rules.games > 1 && !match.practice ? match.games[i] : '';
    $(`sv${i}`).classList.toggle('on', match.server === i);
  }
}

function handle(e) {
  if (e.type === 'hit') {
    view.onHit(e);
    if (playing) sfx.hit(e.shot, e.q);
    if (playing && humans.includes(e.i) && e.timing) {
      const who = cfg.mode === 'hai' ? `${names[e.i]}: ` : '';
      tip(e.shot === 'smash' ? `${who}${e.timing} · ${e.kmh} km/h` : who + e.timing, e.q > 0.8 ? 'good' : e.q > 0.55 ? 'mid' : 'bad');
    } else if (playing && e.shot === 'smash') tip(`${names[e.i]} đập ${e.kmh} km/h`, 'mid');
  } else if (e.type === 'net') { view.arena.hitNet(); if (playing) sfx.net(); }
  else if (e.type === 'point') {
    view.excite = Math.min(1, 0.35 + e.rally * 0.05);
    if (playing) {
      sfx.land(); sfx.cheer(view.excite);
      const who = match.practice ? (e.w === 0 ? 'Tốt lắm' : 'Thử lại nhé') : `Điểm cho ${names[e.w]}`;
      say(who, `${e.why}${e.rally > 5 ? ` · ${e.rally} lần chạm` : ''}`);
      drawScore();
    }
  }
  if (!playing) { if (e.type === 'over') newMatch(true); return; }
  if (e.type === 'whiff' && humans.includes(e.i)) { sfx.whiff(); tip(cfg.mode === 'hai' ? `${names[e.i]}: Đánh hụt` : 'Đánh hụt', 'bad'); }
  if (e.type === 'step') sfx.step();
  if (e.type === 'game') { sfx.beep(); say(`${names[e.w]} thắng ván`, e.score.join(' - '), 2.2); drawScore(); }
  if (e.type === 'serveReady') {
    drawScore();
    if (humans.includes(e.i)) say(`${names[e.i]} giao cầu`, cfg.mode === 'hai' ? 'Bỏ nhỏ: giao ngắn. Cao sâu: giao dài' : 'L: giao ngắn. J: giao cao sâu', 1.6);
  }
  if (e.type === 'over') finish(e.w);
}

function guide(i) {
  const p = match.players[i];
  if (!playing || !cfg.guide || !humans.includes(i) || match.state !== 'rally' || match.lastHitter === i) return null;
  if (spotId[i] !== match.trajId) { spotId[i] = match.trajId; spots[i] = idealSpot(match, p); }
  if (!spots[i]) return null;
  const est = p.swing || p.inReach > 0 ? (p.inReach > 0 ? { t: 0 } : null) : match.estimate(p, 1);
  return { x: spots[i].x, z: spots[i].z, beat: est ? est.t : null };
}

// ---------- Vòng lặp ----------
let last = performance.now(), stepT = 0;
function advance(dt) {
  acc += dt * tempo;
  while (acc >= DT) {
    acc -= DT;
    humans.forEach((i) => {
      const p = match.players[i], [x, z] = axes(maps[i]);
      p.input.mx = x; p.input.mz = z; p.input.jump = held(maps[i], 'jump');
    });
    bots.forEach((b) => b.update());
    match.step();
    if (match.events.length) match.events.splice(0).forEach(handle);
    if (match.state === 'over') { acc = 0; break; }
  }
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!paused && match.state !== 'over') advance(dt);
  if (playing && !paused) {
    msgT -= dt; if (msgT < 0) $('msg').classList.remove('on');
    tipT -= dt; if (tipT < 0) $('tip').classList.remove('on');
    match.players.forEach((p, i) => { $(`b${i}`).style.transform = `scaleX(${p.stam})`; });
    // Sau vài điểm thì cất bảng phím lúc cầu đang bay, khỏi che góc sân
    $('keys').classList.toggle('off', match.state === 'rally' && match.score[0] + match.score[1] + match.games[0] + match.games[1] > 2);
    const p = match.players[0], v = Math.hypot(p.vx, p.vz);
    stepT += v * dt; if (stepT > 1.3 && match.state === 'rally') { stepT = 0; if (v > 2.5) sfx.step(); }
  }
  view.render(paused ? 0 : dt * tempo, match, [guide(0), guide(1)], now / 1000);
}

// ---------- Menu ----------
function group(id, key, items, after) {
  $(id).replaceChildren(...Object.entries(items).map(([k, label]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.dataset.k = k;
    b.onclick = () => { unlock(); sfx.ui(); cfg[key] = k; save(); after?.(k); refresh(); };
    return b;
  }));
}
function refresh() {
  for (const [id, key] of [['mode', 'mode'], ['level', 'level'], ['rules', 'rules'], ['quality', 'quality']]) {
    [...$(id).children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === cfg[key])));
  }
  $('levelRow').hidden = cfg.mode !== 'may';
  $('rulesRow').hidden = cfg.mode === 'tap';
}
group('mode', 'mode', { may: 'Đấu với máy', hai: '2 người chung máy', tap: 'Luyện tập' });
group('level', 'level', { de: 'Dễ', vua: 'Vừa', kho: 'Khó' });
group('rules', 'rules', { nhanh: '7 điểm, 1 ván', bwf15: '15 điểm, 3 ván', bwf21: '21 điểm, 3 ván' });
group('quality', 'quality', { thap: 'Thấp', vua: 'Vừa', cao: 'Cao' }, (q) => view.setQuality(q));
$('name').value = cfg.name;
$('name').oninput = () => { cfg.name = $('name').value.trim().slice(0, 12) || 'Bạn'; save(); };
$('name').onkeydown = (e) => { if (e.key === 'Enter') start(); };
$('vol').value = cfg.volume;
$('vol').oninput = () => { cfg.volume = +$('vol').value; setVolume(cfg.volume); save(); };
$('play').onclick = start;
$('again').onclick = start;
$('endMenu').onclick = toMenu;
$('resume').onclick = () => setPause(false);
$('restart').onclick = start;
$('quit').onclick = toMenu;
setVolume(cfg.volume);
view.setQuality(cfg.quality);
toMenu();
requestAnimationFrame(frame);

// Để kiểm tra bằng console
window.__cl = { get match() { return match; }, view, cfg, advance, start, toMenu, down, guide, RULES };
