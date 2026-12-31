import { Match, RULES, DT, TEMPO } from './sim.js';
import { Bot, LEVELS } from './ai.js';
import { View, idealSpot } from './view.js';
import { Net } from './net.js';
import { sfx, unlock, setVolume } from './audio.js';
import {
  DEFAULT_CUSTOM, sanitizeCustom, cleanNumber, pickOpponentCustom,
  randomOutfit, randomRacket,
} from './custom.js';
import {
  DEFAULT_KEYS, FORBIDDEN_CODES, sanitizeKeys, bindKey, resetProfileKeys,
  buildActionMap, keyLabel, actionLabel,
} from './keys.js';
import * as ui from './ui.js';
import * as account from './account.js';

const $ = (id) => document.getElementById(id);
const KEY = 'cau-long-2am';
const cfg = {
  mode: 'may', level: 'de', rules: 'nhanh', quality: 'vua',
  guide: true, volume: 0.7, camMode: 0, name: 'Bạn',
  custom: sanitizeCustom(DEFAULT_CUSTOM),
  keys: sanitizeKeys(DEFAULT_KEYS),
};
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
  if (saved && typeof saved === 'object') {
    Object.assign(cfg, saved);
    cfg.custom = sanitizeCustom(saved.custom);
    cfg.keys = sanitizeKeys(saved.keys);
    cfg.camMode = saved.camMode === 1 ? 1 : 0;
  }
} catch { /* cấu hình hỏng thì dùng mặc định */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { /* chế độ ẩn danh */ } account.changed(); };

const view = new View($('c'));
let match, bots = [], humans = [], names = ['', ''], playing = false, paused = false, tempo = 1, acc = 0;
let menuOpen = false;
let currentScreen = 'home'; // 'home' | 'play' | 'customize' | 'hud' | 'room' | 'end'
let custTab = 'outfit';     // 'outfit' | 'racket'
let setTab = 'general';     // 'general' | 'keys'
let keyProfile = 'solo';    // 'solo' | 'p1' | 'p2'
let listening = null;       // { profile, action, shared } | null
let lastVol = cfg.volume > 0 ? cfg.volume : 0.7;
let me = 0, online = false, frozen = '', sendT = 0;     // me: người ngồi máy này; frozen: lý do đang đứng chờ
let spots = [null, null], spotId = [-1, -1], msgT = 0, tipT = 0;
let saveFlashT = 0;

// ---------- Phím ----------
const down = new Set();
let SOLO = buildActionMap(cfg.keys, 'solo');
let P1 = buildActionMap(cfg.keys, 'p1');
let P2 = buildActionMap(cfg.keys, 'p2');
let boundCodes = new Set();
let maps = [SOLO, null];
function rebuildMaps() {
  cfg.keys = sanitizeKeys(cfg.keys);
  SOLO = buildActionMap(cfg.keys, 'solo');
  P1 = buildActionMap(cfg.keys, 'p1');
  P2 = buildActionMap(cfg.keys, 'p2');
  boundCodes = new Set([
    ...Object.values(SOLO).flat(),
    ...Object.values(P1).flat(),
    ...Object.values(P2).flat(),
    ...Object.values(cfg.keys.util),
  ]);
  if (playing) {
    maps = online ? [SOLO, SOLO] : cfg.mode === 'hai' ? [P1, P2] : [SOLO, null];
    ui.drawKeys(cfg.mode === 'hai', cfg.keys);
  }
  ui.drawHowto(cfg.keys);
}
const held = (m, a) => m[a].some((k) => down.has(k));
// Người 2 online nhìn sân từ phía bên kia nên hướng phím đảo lại.
const axes = (m) => {
  const f = online && me === 1 ? -1 : 1;
  return [f * (held(m, 'right') - held(m, 'left')), f * (held(m, 'back') - held(m, 'up'))];
};

function setKeyNote(text, tone = '') {
  const n = $('keyBindNote');
  if (!n) return;
  n.textContent = text;
  n.className = `key-note${tone ? ` ${tone}` : ''}`;
}
function stopListening(resetNote = false) {
  if (!listening) return;
  listening = null;
  if (resetNote) setKeyNote('Bấm vào phím bất kỳ để đổi nút. Phím Esc để hủy.');
  keyUi?.sync(cfg.keys, keyProfile, listening);
}

addEventListener('keydown', (e) => {
  if (listening) {
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    if (e.code === 'Escape') {
      stopListening(false);
      setKeyNote('Đã hủy đổi phím.');
      return;
    }
    if (FORBIDDEN_CODES.has(e.code)) {
      setKeyNote(`Phím ${keyLabel(e.code)} do hệ thống giữ riêng, hãy chọn phím khác.`, 'warn');
      return;
    }
    const { profile, action } = listening;
    const res = bindKey(cfg.keys, profile, action, e.code);
    cfg.keys = res.keys;
    listening = null;
    save();
    unlock(); sfx.ui();
    rebuildMaps();
    refresh();
    setKeyNote(
      res.swappedWith
        ? `Đã gán "${actionLabel(action)}" = ${keyLabel(e.code)} (đổi chéo với ${res.swappedWith}).`
        : `Đã gán "${actionLabel(action)}" = ${keyLabel(e.code)}.`,
      'hot',
    );
    return;
  }
  if (e.code === 'Escape' && ui.closeSheet()) return;
  if (e.target.tagName === 'INPUT') return;
  if (playing && (e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'Slash' || e.code === 'Tab' || e.code === 'Quote' || boundCodes.has(e.code))) {
    e.preventDefault();
  }
  if (e.repeat) return;
  if (e.code === 'Escape') {
    if (playing) { setPause(!menuOpen); return; }
    if (currentScreen === 'play' || currentScreen === 'customize') { openHome(); return; }
  }
  down.add(e.code);
  if (!playing || paused || frozen) return;
  if (e.code === cfg.keys.util.cam) view.camMode = 1 - view.camMode;
  if (e.code === cfg.keys.util.guide) { cfg.guide = !cfg.guide; save(); say(cfg.guide ? 'Bật vòng gợi ý' : 'Tắt vòng gợi ý', '', 0.9); }
  humans.forEach((i) => {
    for (const shot of ['clear', 'smash', 'drop', 'drive']) {
      if (maps[i][shot].includes(e.code)) {
        const [x, z] = axes(maps[i]);
        match.press(i, shot, x, z);
        if (online && match.players[i].swing?.age === 0) net.game('sw', shot);
      }
    }
  });
}, true);
addEventListener('keyup', (e) => down.delete(e.code));
addEventListener('blur', () => { down.clear(); if (playing && !online && match.state !== 'over') setPause(true); });

// ---------- Kéo chuột / cảm ứng để xoay nhân vật 360° ở Sảnh & Customize ----------
let dragging = false, dragX = 0;
$('c').addEventListener('pointerdown', (e) => {
  if (!view.isShowcaseStage() || e.button !== 0) return;
  dragging = true; dragX = e.clientX;
  document.body.classList.add('stage-dragging');
  $('c').setPointerCapture?.(e.pointerId);
  markAngleBtn('');
});
$('c').addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - dragX; dragX = e.clientX;
  view.spinShowcase(dx * 0.011);
});
const endDrag = () => { if (!dragging) return; dragging = false; document.body.classList.remove('stage-dragging'); };
$('c').addEventListener('pointerup', endDrag);
$('c').addEventListener('pointercancel', endDrag);

// ---------- Điều hướng màn hình ----------
const SCREENS = ['home', 'playView', 'customize', 'hud', 'end', 'room'];

function setScreen(id) {
  ui.closeSheet();
  currentScreen = id === 'playView' ? 'play' : id;
  for (const k of SCREENS) $(k).hidden = k !== id;
  $('pause').hidden = $('wait').hidden = true;
  menuOpen = false;

  const isLobbyUI = id === 'home' || id === 'playView' || id === 'customize';
  $('topbar').hidden = !isLobbyUI;
  $('scrim').hidden = !isLobbyUI;
  const isShowcase = id === 'home' || id === 'customize';
  $('stageBar').hidden = !isShowcase;
  $('stageAngles').hidden = id !== 'customize';
  document.body.classList.toggle('stage-drag', isShowcase);

  if (id === 'home') view.setStage('lobby');
  else if (id === 'playView') view.setStage('play');
  else if (id === 'customize') {
    view.setStage(custTab === 'racket' ? 'customize-racket' : 'customize-outfit');
    markAngleBtn(custTab === 'racket' ? 'racket' : 'front');
  } else {
    view.setStage('match');
  }
}

function openHome(noteText = '') {
  if (noteText) $('homeNote').textContent = noteText;
  setScreen('home');
  refresh();
}
function openPlay() {
  $('homeNote').textContent = '';
  setScreen('playView');
  refresh();
}
function openCustomize(tab = 'outfit') {
  $('homeNote').textContent = '';
  custTab = tab;
  syncCustomizeTabs();
  setScreen('customize');
  refresh();
}

function syncCustomizeTabs() {
  $('tabBtnOutfit').setAttribute('aria-selected', String(custTab === 'outfit'));
  $('tabBtnRacket').setAttribute('aria-selected', String(custTab === 'racket'));
  $('tabOutfit').hidden = custTab !== 'outfit';
  $('tabRacket').hidden = custTab !== 'racket';
  if (currentScreen === 'customize') {
    view.setStage(custTab === 'racket' ? 'customize-racket' : 'customize-outfit');
    markAngleBtn(custTab === 'racket' ? 'racket' : 'front');
  }
}

function markAngleBtn(active) {
  [...$('stageAngles').children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.angle === active)));
}

function flashSaved() {
  const tag = $('saveTag');
  if (!tag) return;
  tag.textContent = 'Đã lưu thay đổi';
  clearTimeout(saveFlashT);
  saveFlashT = setTimeout(() => { tag.textContent = 'Đã lưu tự động'; }, 1400);
}

// ---------- Bắt đầu và kết thúc trận ----------
function matchLooks(demo) {
  if (demo) {
    const k0 = sanitizeCustom(cfg.custom);
    return [k0, pickOpponentCustom(k0, 0)];
  }
  const mine = sanitizeCustom(cfg.custom);
  return [mine, pickOpponentCustom(mine, cfg.mode === 'hai' ? 0 : cfg.level === 'kho' ? 1 : 0)];
}

function newMatch(demo) {
  online = false; me = 0; frozen = ''; view.me = 0;
  const practice = !demo && cfg.mode === 'tap';
  match = new Match({ rules: demo ? 'bwf21' : cfg.rules, practice });
  bots = []; humans = [];
  if (demo) { bots = [new Bot(match, 0, 'kho'), new Bot(match, 1, 'kho')]; names = [cfg.name, 'Bách']; tempo = 0.95; }
  else if (cfg.mode === 'hai') { humans = [0, 1]; maps = [P1, P2]; names = [cfg.name, 'Bạn 2']; tempo = TEMPO; }
  else {
    const lv = practice ? 'tap' : cfg.level;
    humans = [0]; maps = [SOLO, null]; bots = [new Bot(match, 1, lv)]; tempo = LEVELS[lv].tempo;
    names = [cfg.name, practice ? 'HLV' : 'Máy'];
  }
  spotId = [-1, -1]; spots = [null, null]; acc = 0;
  const looks = matchLooks(demo);
  ui.applyTeamColors(looks);
  view.setPlayers(names, looks);
  if (!demo) view.setStage('match');
}

function start() {
  unlock(); save(); down.clear();
  document.activeElement?.blur();
  newMatch(false);
  view.camMode = cfg.mode === 'hai' ? 1 : cfg.camMode;
  openHud();
}

function openHud() {
  playing = true; setPause(false);
  setScreen('hud');
  $('wait').hidden = true; $('ping').textContent = '';
  $('restart').hidden = online; $('pauseNote').hidden = !online;
  $('again').disabled = false; $('again').textContent = 'Đấu lại';
  $('n0').textContent = names[0]; $('n1').textContent = names[1];
  $('hud').classList.toggle('two', cfg.mode === 'hai');
  $('st1').hidden = cfg.mode !== 'hai';
  $('st0').className = `stam p${online ? me : 0}`;
  [0, 1].forEach((i) => { $(`st${i}`).firstElementChild.textContent = cfg.mode === 'hai' ? `Thể lực ${names[i]}` : 'Thể lực'; });
  ui.drawKeys(cfg.mode === 'hai', cfg.keys);
  drawScore();
}

function toMenu() {
  net.leave();
  playing = false; paused = false;
  newMatch(true);
  openHome('');
}
function setPause(v) {
  paused = v && playing && !online;                  // online thì trận vẫn chạy sau bảng này
  ui.closeSheet();
  menuOpen = v && playing; $('pause').hidden = !menuOpen;
}

function finish(w) {
  const mine = online ? w === me : cfg.mode !== 'hai' && w === 0;
  if (online) account.report(net, match, w, me); else account.hideResult();
  ui.drawEnd(match, names, mine ? 'Bạn thắng' : `${names[w]} thắng`, w);
  playing = false; setScreen('end');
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
    view.onHit(e, online && e.i !== me);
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
    const dropK = keyLabel(cfg.keys.solo.drop), clearK = keyLabel(cfg.keys.solo.clear);
    if (humans.includes(e.i)) say(`${online ? 'Bạn' : names[e.i]} giao cầu`, cfg.mode === 'hai' ? 'Bỏ nhỏ: giao ngắn. Cao sâu: giao dài' : `${dropK}: giao ngắn. ${clearK}: giao cao sâu`, 1.6, e.i);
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
      startOnline({ me: d.me, names: d.names, looks: d.looks, rules: d.rules, first: 0, acc: d.acc });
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
      // Tin vị trí đã cũ khoảng nửa độ trễ: đẩy trước theo vận tốc để đối thủ trên màn hình đúng chỗ hơn.
      const lead = Math.min(0.1, net.rtt / 2000);
      const x = Math.max(-3.9, Math.min(3.9, d[0] + d[2] * lead));
      const z = p.side * Math.max(0.45, Math.min(8.2, (d[1] + d[3] * lead) * p.side));
      p.net = { x, z, vx: d[2], vz: d[3], y: d[4], vy: d[5], age: 0 }; p.stam = d[6];
    } else if (k === 'sw' && match.state === 'rally') p.swing = { shot: d, ax: 0, az: 0, age: 0 };
    else if (k === 'hit' && finite(d, ['n', 'q', 'x', 'y', 'z', 'vx', 'vy', 'vz'])) match.remoteHit(d);
    else if (k === 'pt' && finite(d, ['w', 'h', 'rally', 'x', 'z'])) match.remotePoint({ ...d, w: d.w ? 1 : 0, h: d.h ? 1 : 0 });
    drain();
  },
});

function backHome(text) {
  newMatch(true);
  playing = false;
  if (currentScreen === 'play') {
    setScreen('playView');
    $('note').textContent = text;
  } else {
    openHome(text);
    $('note').textContent = text;
  }
  refresh();
}
function wait(text) { frozen = text; $('wait').hidden = !text; $('waitText').textContent = text; last = performance.now(); }
function createRoom() { unlock(); save(); $('note').textContent = 'Đang tạo phòng…'; net.create(cfg.name, cfg.rules, cfg.custom); }
function joinRoom() {
  const code = $('code').value.trim().toUpperCase();
  if (code.length !== 5) { $('note').textContent = 'Mã phòng có 5 ký tự.'; return; }
  unlock(); save(); $('note').textContent = 'Đang vào phòng…'; net.join(cfg.name, code, cfg.custom);
}
let roomCode = '', linkTimer = 0, forfeitNote = '';
function setLink(d) {
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  const text = `${local ? d.link : location.origin}/?phong=${roomCode}`;
  if ($('link').value !== text) { $('link').value = text; $('copy').textContent = 'Chép link'; }
  $('roomNote').textContent = local && d.wifi
    ? 'Link này chỉ dùng được khi chung Wi-Fi. Đang chờ link cho bạn ở xa.'
    : local ? 'Link mới tạo có thể mất 5 đến 20 phút mới vào được. Cửa sổ server sẽ báo khi dùng được.' : '';
}
function showRoom(d) {
  roomCode = d.code; $('roomCode').textContent = d.code; $('note').textContent = '';
  setLink(d); setScreen('room');
  clearInterval(linkTimer);
  linkTimer = setInterval(() => { if ($('room').hidden) clearInterval(linkTimer); else net.raw({ t: 'link' }); }, 3000);
}
function startOnline(d) {
  down.clear(); document.activeElement?.blur();
  match = new Match({ rules: d.rules, me: d.me, first: d.first });
  me = d.me; online = true; frozen = ''; bots = []; humans = [me]; names = d.names; tempo = TEMPO;
  maps = [SOLO, SOLO];
  spotId = [-1, -1]; spots = [null, null]; acc = 0; sendT = 0; last = performance.now();

  const mine = sanitizeCustom(cfg.custom);
  const rawLooks = Array.isArray(d.looks) ? d.looks : [null, null];
  const looks = [0, 1].map((i) => (
    rawLooks[i] ? sanitizeCustom(rawLooks[i]) : i === me ? mine : pickOpponentCustom(mine, 0)
  ));
  ui.applyTeamColors(looks);
  view.setPlayers(names, looks);
  view.camMode = cfg.camMode; view.me = me;
  cfg.mode = 'online';
  openHud();
  $('note').textContent = '';
  sfx.beep(); say(`${names[0]} gặp ${names[1]}`, account.startNote(d.acc) || 'Sẵn sàng thi đấu!', 1.6, me);
}
let lastInput = '', pingT = 0;
function sendMe(dt) {
  sendT -= dt; pingT -= dt;
  const p = match.players[me];
  // Đổi hướng chạy / nhảy thì gửi ngay (tối đa 60 tin/giây), còn lại 30 tin/giây.
  const sig = `${p.input.mx},${p.input.mz},${p.input.jump ? 1 : 0}`;
  const urgent = sig !== lastInput && sendT < 1 / 30 - 1 / 60;
  if (sendT <= 0 || urgent) {
    lastInput = sig;
    sendT = 1 / 30;
    const r = (v) => Math.round(v * 1000) / 1000;
    net.game('p', [p.x, p.z, p.vx, p.vz, p.y, p.vy, p.stam].map(r));
  }
  if (pingT <= 0) {
    pingT = 0.5;
    const ms = Math.round(net.rtt);
    const el = $('ping');
    el.textContent = `Trễ ${ms} ms`;
    el.className = ms < 80 ? 'good' : ms < 160 ? 'mid' : 'bad';
  }
}

// ---------- Vòng lặp ----------
let last = performance.now(), stepT = 0;
function advance(dt) {
  if (frozen) return;
  if (online) match.rtt = net.rtt / 1000 * tempo;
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
  if (online) sendMe(dt);                          // gửi sau khi đã tính bước mới, vị trí & phím bấm mới nhất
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
  const simRunning = !paused && match.state !== 'over' && !view.isShowcaseStage();
  if (simRunning) advance(dt);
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

// ---------- Gắn sự kiện UI ----------
const QUALITY_HINTS = {
  thap: 'Tắt bóng đổ, độ phân giải nhẹ — mượt tối đa trên máy yếu.',
  vua: 'Bóng đổ cân bằng, hình ảnh sắc nét ổn định.',
  cao: 'Bóng đổ độ nét cao và độ phân giải tối đa.',
};

function group(id, key, items, after) {
  $(id).replaceChildren(...Object.entries(items).map(([k, label]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.dataset.k = k;
    b.onclick = () => { unlock(); sfx.ui(); cfg[key] = k; save(); after?.(k); refresh(); };
    return b;
  }));
}

function syncAppearance(part = 'all') {
  cfg.custom = sanitizeCustom(cfg.custom);
  save();
  if (part === 'outfit') view.setShowcaseOutfit(cfg.name, cfg.custom);
  else if (part === 'racket') view.setShowcaseRacket(cfg.custom.racket);
  else view.setShowcaseAppearance(cfg.name, cfg.custom);
  // Đồng bộ nhân vật trong trận demo nền nếu đang mở
  if (!playing && view.bodies[0]) {
    if (part === 'outfit') view.bodies[0].setOutfit(cfg.name, cfg.custom);
    else if (part === 'racket') view.bodies[0].setRacket(cfg.custom.racket);
    else view.bodies[0].setAppearance(cfg.name, cfg.custom);
  }
  ui.drawPlayerSummary(cfg.name, cfg.custom);
  customUi.sync(cfg.name, cfg.custom);
  flashSaved();
}

const customUi = ui.mountCustomize({
  onOutfit(patch) {
    unlock(); sfx.ui();
    cfg.custom = { ...cfg.custom, outfit: { ...cfg.custom.outfit, ...patch } };
    syncAppearance('outfit');
  },
  onRacket(patch) {
    unlock(); sfx.ui();
    cfg.custom = { ...cfg.custom, racket: { ...cfg.custom.racket, ...patch } };
    syncAppearance('racket');
  },
  onOutfitPreset(preset) {
    unlock(); sfx.ui();
    cfg.custom = { ...cfg.custom, outfit: { ...cfg.custom.outfit, ...preset } };
    syncAppearance('outfit');
  },
  onRacketPreset(preset) {
    unlock(); sfx.ui();
    cfg.custom = { ...cfg.custom, racket: { ...cfg.custom.racket, ...preset } };
    syncAppearance('racket');
  },
});

const keyUi = ui.mountKeybinds({
  onSelectProfile(profile) {
    unlock(); sfx.ui();
    stopListening(true);
    keyProfile = profile;
    keyUi.sync(cfg.keys, keyProfile, listening);
  },
  onListen(profile, action, shared) {
    unlock(); sfx.ui();
    if (listening && listening.action === action && (shared || listening.profile === profile)) {
      stopListening(true);
      return;
    }
    listening = { profile, action, shared };
    setKeyNote(`Đang chờ phím mới cho "${actionLabel(action)}"… Nhấn Esc để hủy.`, 'hot');
    keyUi.sync(cfg.keys, keyProfile, listening);
  },
});

function syncSettingsTabs() {
  stopListening(true);
  $('setTabGeneral').setAttribute('aria-selected', String(setTab === 'general'));
  $('setTabKeys').setAttribute('aria-selected', String(setTab === 'keys'));
  $('setPaneGeneral').hidden = setTab !== 'general';
  $('setPaneKeys').hidden = setTab !== 'keys';
  if (setTab === 'keys') keyUi.sync(cfg.keys, keyProfile, listening);
}

[$('setTabGeneral'), $('setTabKeys')].forEach((btn) => {
  btn.onclick = () => {
    unlock(); sfx.ui();
    setTab = btn.dataset.setTab;
    syncSettingsTabs();
  };
});

$('keyReset').onclick = () => {
  unlock(); sfx.ui();
  stopListening(false);
  cfg.keys = resetProfileKeys(cfg.keys, keyProfile);
  save();
  rebuildMaps();
  refresh();
  setKeyNote('Đã khôi phục phím mặc định.', 'hot');
};

ui.setSheetCloseHook(() => stopListening(true));

ui.mountModes($('mode'), (k) => {
  unlock(); sfx.ui();
  cfg.mode = k;
  save();
  refresh();
});

group('level', 'level', { de: 'Dễ', vua: 'Vừa', kho: 'Khó' });
group('rules', 'rules', { nhanh: '7 điểm · 1 ván', bwf15: '15 điểm · 3 ván', bwf21: '21 điểm · 3 ván' });
group('quality', 'quality', { thap: 'Thấp', vua: 'Vừa', cao: 'Cao' }, (q) => view.setQuality(q));
group('camDefault', 'camMode', { 0: 'Sau lưng', 1: 'Toàn sân' }, (v) => { cfg.camMode = Number(v); save(); });

function refresh() {
  [...$('mode').children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === cfg.mode)));
  for (const [id, key] of [['level', 'level'], ['rules', 'rules'], ['quality', 'quality']]) {
    [...$(id).children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === cfg[key])));
  }
  [...$('camDefault').children].forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.k) === cfg.camMode)));
  $('qualityHint').textContent = QUALITY_HINTS[cfg.quality] || '';
  $('levelRow').hidden = cfg.mode !== 'may';
  $('rulesRow').hidden = cfg.mode === 'tap';
  $('joinRow').hidden = cfg.mode !== 'online';
  $('play').textContent = cfg.mode === 'online' ? 'Tạo phòng mới' : 'Vào sân';
  $('guideBox').checked = cfg.guide;
  $('vol').value = cfg.volume;
  $('volVal').textContent = `${Math.round(cfg.volume * 100)}%`;
  ui.drawMuteIcon($('muteBtn'), cfg.volume <= 0.001);
  ui.drawPlayerSummary(cfg.name, cfg.custom);
  customUi.sync(cfg.name, cfg.custom);
  keyUi.sync(cfg.keys, keyProfile, listening);
  ui.drawKeys(cfg.mode === 'hai', cfg.keys);
}

// Điều hướng sảnh chính
$('brandBtn').onclick = () => { unlock(); sfx.ui(); openHome(''); };
$('navPlay').onclick = () => { unlock(); sfx.ui(); openPlay(); };
$('navCustomize').onclick = () => { unlock(); sfx.ui(); openCustomize('outfit'); };
$('navSetting').onclick = () => { unlock(); sfx.ui(); refresh(); ui.openSheet('settings'); };
$('playerBadge').onclick = () => { unlock(); sfx.ui(); openCustomize('outfit'); };
$('playBack').onclick = () => { unlock(); sfx.ui(); openHome(''); };
$('custBack').onclick = () => { unlock(); sfx.ui(); openHome(''); };
$('custDone').onclick = () => { unlock(); sfx.ui(); openHome(''); };
$('playToCustomize').onclick = () => { unlock(); sfx.ui(); openCustomize('outfit'); };

// Tab Customize
[$('tabBtnOutfit'), $('tabBtnRacket')].forEach((btn) => {
  btn.onclick = () => {
    unlock(); sfx.ui();
    custTab = btn.dataset.tab;
    syncCustomizeTabs();
  };
});

// Tên & số áo (tự quay lưng nhân vật để thấy trực tiếp)
const showBackForText = () => {
  if (currentScreen === 'customize') {
    view.setStage('customize-outfit');
    view.setShowcaseYaw(0);
    markAngleBtn('back');
  }
};
$('name').onfocus = showBackForText;
$('jerseyNum').onfocus = showBackForText;
$('name').oninput = () => {
  showBackForText();
  cfg.name = $('name').value.trim().slice(0, 12) || 'Bạn';
  syncAppearance('outfit');
};
$('jerseyNum').oninput = () => {
  showBackForText();
  const cleaned = $('jerseyNum').value.replace(/\D+/g, '').slice(0, 2);
  $('jerseyNum').value = cleaned;
  cfg.custom = { ...cfg.custom, number: cleanNumber(cleaned, cfg.custom.number) };
  syncAppearance('outfit');
};

$('headbandToggle').onchange = () => {
  unlock(); sfx.ui();
  cfg.custom = { ...cfg.custom, outfit: { ...cfg.custom.outfit, headband: $('headbandToggle').checked } };
  syncAppearance('outfit');
};
$('wristbandToggle').onchange = () => {
  unlock(); sfx.ui();
  cfg.custom = { ...cfg.custom, outfit: { ...cfg.custom.outfit, wristband: $('wristbandToggle').checked } };
  syncAppearance('outfit');
};

$('custRandom').onclick = () => {
  unlock(); sfx.ui();
  cfg.custom = custTab === 'racket' ? randomRacket(cfg.custom) : randomOutfit(cfg.custom);
  syncAppearance(custTab === 'racket' ? 'racket' : 'outfit');
};
$('custReset').onclick = () => {
  unlock(); sfx.ui();
  if (custTab === 'racket') {
    cfg.custom = { ...cfg.custom, racket: { ...DEFAULT_CUSTOM.racket } };
    syncAppearance('racket');
  } else {
    cfg.custom = { ...cfg.custom, number: DEFAULT_CUSTOM.number, outfit: { ...DEFAULT_CUSTOM.outfit } };
    syncAppearance('outfit');
  }
};

// Thanh góc nhìn 3D bên phải
[...$('stageAngles').children].forEach((b) => {
  b.onclick = () => {
    unlock(); sfx.ui();
    const a = b.dataset.angle;
    if (a === 'front') { view.setStage('customize-outfit'); view.setShowcaseYaw(Math.PI + 0.24); }
    else if (a === 'back') { view.setStage('customize-outfit'); view.setShowcaseYaw(0); }
    else if (a === 'racket') { view.setStage('customize-racket'); }
    else if (a === 'spin') { view.setStage('customize-outfit'); view.autoSpin = !view.autoSpin; markAngleBtn(view.autoSpin ? 'spin' : ''); return; }
    markAngleBtn(a);
  };
});
$('swingBtn').onclick = () => {
  unlock(); sfx.whiff();
  view.triggerShowcaseSwing();
};

// Âm thanh & cài đặt
$('muteBtn').onclick = () => {
  unlock();
  if (cfg.volume > 0.001) { lastVol = cfg.volume; cfg.volume = 0; }
  else cfg.volume = lastVol || 0.7;
  setVolume(cfg.volume); save(); refresh();
  if (cfg.volume > 0) sfx.ui();
};
$('guideBox').onchange = () => { cfg.guide = $('guideBox').checked; save(); };
$('vol').oninput = () => {
  cfg.volume = +$('vol').value;
  if (cfg.volume > 0.001) lastVol = cfg.volume;
  setVolume(cfg.volume); save();
  $('volVal').textContent = `${Math.round(cfg.volume * 100)}%`;
  ui.drawMuteIcon($('muteBtn'), cfg.volume <= 0.001);
};

rebuildMaps();
document.querySelectorAll('[data-sheet]').forEach((b) => {
  b.onclick = () => { unlock(); sfx.ui(); refresh(); ui.openSheet(b.dataset.sheet); };
});
document.querySelectorAll('.sheet .close').forEach((b) => { b.onclick = () => { sfx.ui(); ui.closeSheet(); }; });

// Nút chơi & hộp thoại trận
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

// Khởi chạy
setVolume(cfg.volume);
view.setQuality(cfg.quality);
view.setShowcaseAppearance(cfg.name, cfg.custom);
newMatch(true);
const invited = new URLSearchParams(location.search).get('phong');
if (invited) {
  cfg.mode = 'online';
  $('code').value = invited.toUpperCase().slice(0, 5);
  openPlay();
} else {
  openHome();
}
const old = Net.saved();
if (old && (!invited || invited.toUpperCase() === old.code)) net.resume();   // vừa tải lại trang giữa trận
requestAnimationFrame(frame);

// Tài khoản: những gì đi theo người chơi sang máy khác. Đồ họa và âm lượng là của từng máy nên không gửi.
account.mount({
  collect: () => ({ name: cfg.name, custom: cfg.custom, keys: cfg.keys, camMode: cfg.camMode, guide: cfg.guide }),
  apply(d) {
    if (typeof d.name === 'string') cfg.name = d.name.trim().slice(0, 12) || 'Bạn';
    if (d.custom) cfg.custom = sanitizeCustom(d.custom);
    if (d.keys) cfg.keys = sanitizeKeys(d.keys);
    if ('camMode' in d) cfg.camMode = d.camMode === 1 ? 1 : 0;
    if ('guide' in d) cfg.guide = !!d.guide;
    rebuildMaps(); syncAppearance(); refresh();
  },
  openSheet: (id) => ui.openSheet(id),
  click() { unlock(); sfx.ui(); },
});

// Để kiểm tra bằng console
window.__cl = {
  net, tick, get match() { return match; }, view, cfg, advance, start, toMenu,
  openHome, openPlay, openCustomize, down, guide, RULES,
};
