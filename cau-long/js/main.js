import { Match, RULES, DT, TEMPO } from './sim.js';
import { Bot, LEVELS } from './ai.js';
import { View, idealSpot } from './view.js';
import { Net } from './net.js';
import { sfx, unlock, setVolume } from './audio.js';
import * as ui from './ui.js';
import * as account from './account.js';

const $ = (id) => document.getElementById(id);
const KEY = 'cau-long-2am';
const cfg = { mode: 'may', level: 'de', rules: 'nhanh', quality: 'vua', guide: true, volume: 0.7, name: 'Bạn' };
try { Object.assign(cfg, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* cấu hình hỏng thì dùng mặc định */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { /* chế độ ẩn danh */ } account.changed(); };

const view = new View($('c'));
let match, bots = [], humans = [], names = ['', ''], playing = false, paused = false, tempo = 1, acc = 0;
let menuOpen = false;
let me = 0, online = false, frozen = '', sendT = 0;     // me: người ngồi máy này; frozen: lý do đang đứng chờ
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
// Người 2 online nhìn sân từ phía bên kia nên hướng phím đảo lại.
const axes = (m) => {
  const f = online && me === 1 ? -1 : 1;
  return [f * (held(m, 'right') - held(m, 'left')), f * (held(m, 'back') - held(m, 'up'))];
};

addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && ui.closeSheet()) return;
  if (e.target.tagName === 'INPUT') return;
  if (playing && (e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'Slash')) e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'Escape' && playing) { setPause(!menuOpen); return; }
  down.add(e.code);
  if (!playing || paused || frozen) return;
  if (e.code === 'KeyC') view.camMode = 1 - view.camMode;
  if (e.code === 'KeyV') { cfg.guide = !cfg.guide; save(); say(cfg.guide ? 'Bật vòng gợi ý' : 'Tắt vòng gợi ý', '', 0.9); }
  humans.forEach((i) => {
    for (const shot of ['clear', 'smash', 'drop', 'drive']) {
      if (maps[i][shot].includes(e.code)) {
        const [x, z] = axes(maps[i]);
        match.press(i, shot, x, z);
        if (online && match.players[i].swing?.age === 0) net.game('sw', shot);
      }
    }
  });
});
addEventListener('keyup', (e) => down.delete(e.code));
addEventListener('blur', () => { down.clear(); if (playing && !online && match.state !== 'over') setPause(true); });

// ---------- Bắt đầu và kết thúc ----------
function newMatch(demo) {
  online = false; me = 0; frozen = ''; view.me = 0;
  const practice = !demo && cfg.mode === 'tap';
  match = new Match({ rules: demo ? 'bwf21' : cfg.rules, practice });
  bots = []; humans = [];
  if (demo) { bots = [new Bot(match, 0, 'kho'), new Bot(match, 1, 'kho')]; names = ['Kiên', 'Bách']; tempo = 0.95; }
  else if (cfg.mode === 'hai') { humans = [0, 1]; maps = [P1, P2]; names = [cfg.name, 'Bạn 2']; tempo = TEMPO; }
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
  openHud();
}

function openHud() {
  playing = true; setPause(false);
  show('hud');
  $('wait').hidden = true; $('ping').textContent = '';
  $('restart').hidden = online; $('pauseNote').hidden = !online;
  $('again').disabled = false; $('again').textContent = 'Đấu lại';
  $('n0').textContent = names[0]; $('n1').textContent = names[1];
  $('hud').classList.toggle('two', cfg.mode === 'hai');
  $('st1').hidden = cfg.mode !== 'hai';
  $('st0').className = `stam p${online ? me : 0}`;
  [0, 1].forEach((i) => { $(`st${i}`).firstElementChild.textContent = cfg.mode === 'hai' ? `Thể lực ${names[i]}` : 'Thể lực'; });
  ui.drawKeys(cfg.mode === 'hai');
  drawScore();
}

function toMenu() {
  net.leave();
  playing = false; paused = false; newMatch(true); show('menu'); refresh(); }
function setPause(v) {
  paused = v && playing && !online;                  // online thì trận vẫn chạy sau bảng này
  ui.closeSheet();
  menuOpen = v && playing; $('pause').hidden = !menuOpen;
}
function show(id) { ui.closeSheet(); for (const k of ['menu', 'hud', 'end', 'room']) $(k).hidden = k !== id; $('pause').hidden = $('wait').hidden = true; menuOpen = false; }

function finish(w) {
  const mine = online ? w === me : cfg.mode !== 'hai' && w === 0;
  if (online) account.report(net, match, w, me); else account.hideResult();
  ui.drawEnd(match, names, mine ? 'Bạn thắng' : `${names[w]} thắng`, w);
  playing = false; show('end');
}

// ---------- Chữ trên màn hình ----------
function say(big, small = '', dur = 1.7, who = -1) {     // who: tô theo màu áo người đó
  $('big').textContent = big; $('small').textContent = small;
  $('msg').className = `on${who < 0 ? '' : ` p${who}`}`; msgT = dur;
}
function tip(text, cls) { $('tip').textContent = text; $('tip').className = `on ${cls}`; tipT = 0.9; }
const drawScore = () => ui.drawBoard(match, names);

function handle(e) {
  if (e.type === 'hit') {
    view.onHit(e);
    if (online && e.i === me) net.game('hit', { n: e.n, shot: e.shot, q: e.q, x: e.x, y: e.y, z: e.z, vx: e.vx, vy: e.vy, vz: e.vz });
    if (playing) sfx.hit(e.shot, e.q);
    if (playing && humans.includes(e.i) && e.timing) {
      const who = cfg.mode === 'hai' ? `${names[e.i]}: ` : '';
      tip(e.shot === 'smash' ? `${who}${e.timing} · ${e.kmh} km/h` : who + e.timing, e.q > 0.8 ? 'good' : e.q > 0.55 ? 'mid' : 'bad');
    } else if (playing && e.shot === 'smash') tip(`${names[e.i]} đập ${e.kmh} km/h`, 'mid');
  } else if (e.type === 'net') { view.arena.hitNet(); if (playing) sfx.net(); }
  else if (e.type === 'point') {
    if (online && (e.z >= 0 ? 0 : 1) === me) {
      net.game('pt', { w: e.w, h: e.h, good: e.good, why: e.why, rally: e.rally, x: e.x, z: e.z });
    }
    view.excite = Math.min(1, 0.35 + e.rally * 0.05);
    if (playing) {
      sfx.land(); sfx.cheer(view.excite);
      const who = match.practice ? (e.w === 0 ? 'Tốt lắm' : 'Thử lại nhé') : `Điểm cho ${names[e.w]}`;
      say(who, `${e.why}${e.rally > 5 ? ` · ${e.rally} lần chạm` : ''}`, 1, match.practice ? -1 : e.w);
      drawScore();
      if (online) account.score(net, match);
    }
  }
  if (!playing) { if (e.type === 'over' && !online) newMatch(true); return; }
  if (e.type === 'whiff' && humans.includes(e.i)) { sfx.whiff(); tip(cfg.mode === 'hai' ? `${names[e.i]}: Đánh hụt` : 'Đánh hụt', 'bad'); }
  if (e.type === 'step') sfx.step();
  if (e.type === 'game') { sfx.beep(); say(`${names[e.w]} thắng ván`, e.score.join(' - '), 2.2, e.w); drawScore(); }
  if (e.type === 'serveReady') {
    if (online) net.remember(match.save());
    drawScore();
    if (humans.includes(e.i)) say(`${online ? 'Bạn' : names[e.i]} giao cầu`, cfg.mode === 'hai' ? 'Bỏ nhỏ: giao ngắn. Cao sâu: giao dài' : 'L: giao ngắn. J: giao cao sâu', 1.6, e.i);
  }
  if (e.type === 'over') finish(e.w);
}

const drain = () => { if (match.events.length) match.events.splice(0).forEach(handle); };

function guide(i) {
  const p = match.players[i];
  if (!playing || !cfg.guide || !humans.includes(i) || match.state !== 'rally' || match.lastHitter === i) return null;
  if (spotId[i] !== match.trajId) { spotId[i] = match.trajId; spots[i] = idealSpot(match, p); }
  if (!spots[i]) return null;
  const est = p.swing || p.inReach > 0 ? (p.inReach > 0 ? { t: 0 } : null) : match.estimate(p, 1);
  return { x: spots[i].x, z: spots[i].z, beat: est ? est.t : null };
}

// ---------- Online ----------
const finite = (o, keys) => keys.every((k) => Number.isFinite(o?.[k]));
const net = new Net({
  room(d) {
    if (d.link) showRoom(d);
  },
  link(d) { setLink(d); },
  start(d) { startOnline(d); },
  resumed(d, state) {
    if (!d.playing) { showRoom(d); return; }
    if (!online) {                                   // tải lại trang: dựng lại trận từ tỉ số đã giữ
      startOnline({ me: d.me, names: d.names, rules: d.rules, first: 0, acc: d.acc });
      if (state) { match.load(state); match.events.length = 0; drawScore(); if (match.state === 'over') finish(match.winner); }
    }
    if (match.state !== 'over') wait(d.peer ? 'Đang nối lại trận' : `Đang chờ ${names[1 - me]} quay lại`);
  },
  peer(on) {
    if (!online) { if (on === null) $('roomNote').textContent = 'Mất kết nối, đang thử lại…'; return; }
    const ended = match.state === 'over' && !playing;
    if (ended && !on) return;
    if (on === null) wait('Mất kết nối, đang thử lại');
    else if (on === false) wait(`${names[1 - me]} rớt mạng, giữ chỗ 60 giây`);
    else {                                           // người kia đã về: gửi tỉ số, đánh lại pha đang dở
      const s = match.save();
      net.sync(s); match.replay(); wait('');
      if (ended) match.events.length = 0; else drain();
      drawScore();
    }
  },
  sync(s) {
    if (!online) return;
    const ended = match.state === 'over' && !playing;
    match.load(s); wait('');
    if (ended) match.events.length = 0; else drain();
    drawScore();
  },
  again() { $('again').textContent = `${names[1 - me]} muốn đấu lại`; },
  elo(d) { forfeitNote = account.result(d); },
  gone(text) { backHome([text, forfeitNote].filter(Boolean).join(' ')); forfeitNote = ''; },
  error(text) { backHome(text); },
  game(k, d) {
    if (!online) return;
    const p = match.players[1 - me];
    if (k === 'p' && Array.isArray(d) && d.length === 7 && d.every(Number.isFinite)) {
      p.net = { x: d[0], z: d[1], vx: d[2], vz: d[3], y: d[4], vy: d[5], age: 0 }; p.stam = d[6];
    } else if (k === 'sw' && match.state === 'rally') p.swing = { shot: d, ax: 0, az: 0, age: 0 };
    else if (k === 'hit' && finite(d, ['n', 'q', 'x', 'y', 'z', 'vx', 'vy', 'vz'])) match.remoteHit(d);
    else if (k === 'pt' && finite(d, ['w', 'h', 'rally', 'x', 'z'])) match.remotePoint({ ...d, w: d.w ? 1 : 0, h: d.h ? 1 : 0 });
    drain();
  },
});

function backHome(text) { newMatch(true); playing = false; show('menu'); refresh(); $('note').textContent = text; }
function wait(text) { frozen = text; $('wait').hidden = !text; $('waitText').textContent = text; last = performance.now(); }
function createRoom() { unlock(); save(); $('note').textContent = 'Đang tạo phòng…'; net.create(cfg.name, cfg.rules); }
function joinRoom() {
  const code = $('code').value.trim().toUpperCase();
  if (code.length !== 5) { $('note').textContent = 'Mã phòng có 5 ký tự.'; return; }
  unlock(); save(); $('note').textContent = 'Đang vào phòng…'; net.join(cfg.name, code);
}
let roomCode = '', linkTimer = 0, forfeitNote = '';
function setLink(d) {
  // Đã mở game bằng link ngoài thì dùng luôn link đó.
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  const text = `${local ? d.link : location.origin}/?phong=${roomCode}`;
  if ($('link').value !== text) { $('link').value = text; $('copy').textContent = 'Chép link'; }
  $('roomNote').textContent = local && d.wifi
    ? 'Link này chỉ dùng được khi chung Wi-Fi. Đang chờ link cho bạn ở xa.'
    : local ? 'Link mới tạo có thể mất 5 đến 20 phút mới vào được. Cửa sổ server sẽ báo khi dùng được.' : '';
}
function showRoom(d) {
  roomCode = d.code; $('roomCode').textContent = d.code; $('note').textContent = '';
  setLink(d); show('room');
  clearInterval(linkTimer);
  linkTimer = setInterval(() => { if ($('room').hidden) clearInterval(linkTimer); else net.raw({ t: 'link' }); }, 3000);
}
function startOnline(d) {
  down.clear(); document.activeElement?.blur();
  match = new Match({ rules: d.rules, me: d.me, first: d.first });
  me = d.me; online = true; frozen = ''; bots = []; humans = [me]; names = d.names; tempo = TEMPO;
  maps = [SOLO, SOLO];
  spotId = [-1, -1]; spots = [null, null]; acc = 0; sendT = 0; last = performance.now();
  view.setPlayers(names); view.orbit = false; view.camMode = 0; view.me = me;
  cfg.mode = 'online';
  openHud();
  $('note').textContent = '';
  sfx.beep(); say(`${names[0]} gặp ${names[1]}`, account.startNote(d.acc) || (me === 0 ? 'Bạn mặc áo đỏ' : 'Bạn mặc áo xanh'), 1.6, me);
}
function sendMe(dt) {
  sendT -= dt;
  if (sendT > 0) return;
  sendT = 1 / 30;
  const p = match.players[me], r = (v) => Math.round(v * 1000) / 1000;
  net.game('p', [p.x, p.z, p.vx, p.vz, p.y, p.vy, p.stam].map(r));
  $('ping').textContent = `Trễ ${Math.round(net.rtt)} ms`;
}

// ---------- Vòng lặp ----------
let last = performance.now(), stepT = 0;
function advance(dt) {
  if (frozen) return;
  if (online) { match.rtt = net.rtt / 1000 * tempo; sendMe(dt); }
  acc += dt * tempo;
  while (acc >= DT) {
    acc -= DT;
    humans.forEach((i) => {
      const p = match.players[i], [x, z] = axes(maps[i]);
      p.input.mx = x; p.input.mz = z; p.input.jump = held(maps[i], 'jump');
    });
    bots.forEach((b) => b.update());
    match.step();
    drain();
    if (match.state === 'over') { acc = 0; break; }
  }
}
// Tab online bị che thì trình duyệt ngừng vẽ; vẫn phải tính tiếp để người kia không bị treo trận.
function tick(gap = 0) {
  const now = performance.now();
  if (online && playing && now - last > gap && match.state !== 'over') { advance(Math.min(2, (now - last) / 1000)); last = now; }
}
setInterval(() => tick(200), 100);
function frame(now) {
  requestAnimationFrame(frame);
  now = Math.max(now, last);
  const dt = Math.min(online ? 0.25 : 0.05, (now - last) / 1000); last = now;
  if (!paused && match.state !== 'over') advance(dt);
  if (playing && !paused) {
    msgT -= dt; if (msgT < 0) $('msg').classList.remove('on');
    tipT -= dt; if (tipT < 0) $('tip').classList.remove('on');
    match.players.forEach((p, i) => { $(`b${online ? (i === me ? 0 : 1) : i}`).style.transform = `scaleX(${p.stam})`; });
    // Sau vài điểm thì cất bảng phím lúc cầu đang bay, khỏi che góc sân
    $('hud').classList.toggle('calm', match.state === 'rally' && match.score[0] + match.score[1] + match.games[0] + match.games[1] > 2);
    const p = match.players[me], v = Math.hypot(p.vx, p.vz);
    stepT += v * dt; if (stepT > 1.3 && match.state === 'rally') { stepT = 0; if (v > 2.5) sfx.step(); }
  }
  view.render(paused || frozen ? 0 : dt * tempo, match, [guide(0), guide(1)], now / 1000);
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
  $('joinRow').hidden = cfg.mode !== 'online';
  $('play').textContent = cfg.mode === 'online' ? 'Tạo phòng mới' : 'Vào sân';
}
group('mode', 'mode', { may: 'Đấu với máy', hai: '2 người chung máy', online: 'Online với bạn', tap: 'Luyện tập' });
group('level', 'level', { de: 'Dễ', vua: 'Vừa', kho: 'Khó' });
group('rules', 'rules', { nhanh: '7 điểm, 1 ván', bwf15: '15 điểm, 3 ván', bwf21: '21 điểm, 3 ván' });
group('quality', 'quality', { thap: 'Thấp', vua: 'Vừa', cao: 'Cao' }, (q) => view.setQuality(q));
$('name').value = cfg.name;
$('name').oninput = () => { cfg.name = $('name').value.trim().slice(0, 12) || 'Bạn'; save(); };
$('name').onkeydown = (e) => { if (e.key === 'Enter') $('play').click(); };
ui.drawHowto();
document.querySelectorAll('[data-sheet]').forEach((b) => { b.onclick = () => { $('guideBox').checked = cfg.guide; ui.openSheet(b.dataset.sheet); }; });
document.querySelectorAll('.sheet .close').forEach((b) => { b.onclick = ui.closeSheet; });
$('guideBox').onchange = () => { cfg.guide = $('guideBox').checked; save(); };
$('vol').value = cfg.volume;
$('vol').oninput = () => { cfg.volume = +$('vol').value; setVolume(cfg.volume); save(); };
$('play').onclick = () => (cfg.mode === 'online' ? createRoom() : start());
$('again').onclick = () => {
  if (!online) { start(); return; }
  net.raw({ t: 'again' });
  $('again').disabled = true; $('again').textContent = `Đang chờ ${names[1 - me]}`;
};
$('endMenu').onclick = toMenu;
$('resume').onclick = () => setPause(false);
$('restart').onclick = start;
$('quit').onclick = toMenu;
$('join').onclick = joinRoom;
$('code').onkeydown = (e) => { if (e.key === 'Enter') joinRoom(); };
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('link').value); } catch { $('link').select(); document.execCommand('copy'); }
  $('copy').textContent = 'Đã chép';
};
$('roomMenu').onclick = toMenu;
$('waitQuit').onclick = toMenu;
setVolume(cfg.volume);
view.setQuality(cfg.quality);
newMatch(true); show('menu');
const invited = new URLSearchParams(location.search).get('phong');
if (invited) { cfg.mode = 'online'; $('code').value = invited.toUpperCase().slice(0, 5); }
refresh();
const old = Net.saved();
if (old && (!invited || invited.toUpperCase() === old.code)) net.resume();   // vừa tải lại trang giữa trận
requestAnimationFrame(frame);

// Tài khoản: những gì đi theo người chơi sang máy khác. Đồ họa và âm lượng là của từng máy nên không gửi.
account.mount({
  collect: () => ({ name: cfg.name, guide: cfg.guide }),
  apply(d) {
    if (typeof d.name === 'string') cfg.name = d.name.trim().slice(0, 12) || 'Bạn';
    if ('guide' in d) cfg.guide = !!d.guide;
    $('name').value = cfg.name; $('guideBox').checked = cfg.guide; save();
  },
  openSheet: (id) => ui.openSheet(id),
  click() { unlock(); sfx.ui(); },
});

// Để kiểm tra bằng console
window.__cl = { net, tick,  get match() { return match; }, view, cfg, advance, start, toMenu, down, guide, RULES };
