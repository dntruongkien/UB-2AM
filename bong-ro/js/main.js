import { loadProfile, saveProfile } from '../../the-thao/js/chung.js';
import { Match, STEP, TUNE, isTwo } from './sim.js';
import { think, LEVELS } from './ai.js';
import { View } from './view.js';
import { Input, ACTIONS, clean, defaults, label } from './keys.js';
import { Net, Mirror, pack } from './net.js';
import { sfx, unlock, setVolume } from './audio.js';

const $ = (id) => document.getElementById(id), el = (t, c, s) => { const n = document.createElement(t); if (c) n.className = c; if (s !== undefined) n.textContent = s; return n; };
const me = loadProfile(), mine = me.mon?.['bong-ro'] || {};
const cfg = { size: mine.size === 3 ? 3 : 1, level: [0, 1, 2].includes(mine.level) ? mine.level : 0, target: [7, 11, 21].includes(mine.target) ? mine.target : 11, keys: clean(mine.keys), quality: me.quality || 'vua', volume: me.volume ?? 0.7, seen: !!mine.seen };
const save = () => saveProfile({ quality: cfg.quality, volume: cfg.volume, mon: { 'bong-ro': { size: cfg.size, level: cfg.level, target: cfg.target, keys: cfg.keys, seen: cfg.seen } } });
const BOTS = ['Tùng', 'Đức', 'Hải', 'Long', 'Nam', 'Quân'];

const view = new View($('c')), input = new Input(cfg.keys);
view.setQuality(cfg.quality); setVolume(cfg.volume);
let m = null, mode = 'menu', hero = -1, paused = false, acc = 0, last = performance.now(), mirror = null, room = null, evOut = [], hud = {}, tick = 0, seats = null, looks = [], left = '';

// ---------- Bắt đầu trận ----------
function build(size, target, level, players, practice = false) {
  // players: [{ id, name, look, team, slot }]
  const names = Array.from({ length: size * 2 }, (_, i) => BOTS[i]); looks = [];
  players.forEach((p) => { names[p.team * size + p.slot] = p.name; looks[p.team * size + p.slot] = p.look; });
  m = new Match({ size, target, level, names, think, practice }); view.setPlayers(m, looks, me.custom); hud = {};
  const side = (t) => { const l = players.filter((p) => p.team === t); return size === 1 || l.length ? (l[0]?.name || names[t * size]) : 'Đội máy'; };
  [0, 1].forEach((t) => { $(`t${t}`).querySelector('span').textContent = practice && t ? '' : side(t) || 'Đội máy'; $(`t${t}`).querySelector('i').style.background = view.kits[t * size].outfit.shirt; });
  $('goal').textContent = practice ? 'Tập ném. Esc để thoát' : `Đội nào tới ${target} điểm trước thì thắng`;
}
function enter() { for (const id of ['menu', 'dlg']) $(id).hidden = true; $('hud').hidden = false; view.orbit = false; paused = false; acc = 0; last = performance.now(); input.on = true; hints(); document.activeElement?.blur(); }
function solo(practice = false) {
  unlock(); build(practice ? 1 : cfg.size, cfg.target, cfg.level, [{ id: 0, name: me.name || 'Bạn', look: me.custom, team: 0, slot: 0 }], practice);
  m.addHuman(0, 0); mode = practice ? 'practice' : 'solo'; enter();
}
function toMenu() { mode = 'menu'; mirror = null; room = null; input.stop(); $('hud').hidden = true; $('dlg').hidden = true; $('menu').hidden = false; view.orbit = true; demo(); paused = false; }
function demo() { build(3, 99, 1, []); hero = -1; }

// ---------- Vòng lặp ----------
function advance() {
  const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now; if (!m) return dt;
  if (mode === 'guest') return dt;
  if (paused) return dt;
  acc += dt;
  while (acc >= STEP) {
    acc -= STEP; for (const o of [...m.players, m.ball]) { o.px = o.x; o.py = o.y; o.pz = o.z; }
    if (m.humans.length && mode !== 'menu') { const h = m.humans[0]; Object.assign(h.in, input.read()); }
    const st = m.state; m.step(STEP); if (st !== 'check' && m.state === 'check') for (const o of [...m.players, m.ball]) { o.px = o.x; o.py = o.y; o.pz = o.z; }
    if (mode === 'menu' && m.time > 240) { demo(); break; }
    const ev = m.events.splice(0); ev.forEach(fire);
    if (mode === 'host') { evOut.push(...ev); if (++tick % 2 === 0) { room.net.send({ t: 's', d: pack(m, evOut, evOut.some((e) => e.k === 'over' || e.k === 'score')) }); evOut = []; } }
  }
  if (m.humans.length) hero = m.humans[0].p;
  return dt;
}
let sent = '', sentAt = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = advance(), t = performance.now() / 1000;
  if (mode === 'guest' && mirror) {
    const i = input.read(), s = JSON.stringify([i.x.toFixed(2), i.z.toFixed(2), i.sprint, i.guard, i.shoot, i.held, i.shootN, i.passN, i.moveN, i.screenN, i.swapN]);
    if (s !== sent || t - sentAt > 0.1) { sent = s; sentAt = t; room.net.send({ t: 'i', d: { ...i, x: +i.x.toFixed(2), z: +i.z.toFixed(2) } }); }
    mirror.update(dt, i, room.net.rtt, fire); hero = mirror.me;
  }
  if (!m) return;
  view.render(Math.max(dt, 0.001), m, mode === 'guest' ? 1 : acc / STEP, mode === 'menu' ? -1 : hero, t); if (mode !== 'menu') drawHud(t);
}
// Chủ phòng chuyển sang cửa sổ khác thì trận vẫn chạy cho bạn bè
const clock = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 16)'])));
clock.onmessage = () => { if (document.hidden && mode === 'host') advance(); };

// ---------- Sự kiện: âm thanh, chữ ----------
const GRADE = { perfect: ['Chuẩn!', '#7fe0a0'], early1: ['Hơi sớm', '#f4f1e8'], late1: ['Hơi muộn', '#f4f1e8'], early: ['Sớm quá', '#ffb09c'], late: ['Muộn quá', '#ffb09c'] };
function fire(e) {
  view.event(e, m); if (mode === 'menu') return; const p = m.players[e.i], own = e.i === hero, ours = p && hero >= 0 && p.team === m.players[hero].team;
  switch (e.k) {
    case 'dribble': sfx.bounce(own ? 4.5 : 3); break; case 'bounce': sfx.bounce(e.v); break; case 'rim': sfx.rim(e.v); break; case 'board': sfx.board(e.v); break;
    case 'pass': sfx.pass(); break; case 'catch': case 'grab': sfx.catch(); break; case 'step': sfx.land(); break; case 'move': sfx.squeak(); break; case 'bump': sfx.land(); break;
    case 'reb': sfx.catch(); if (own) feed('Bắt bóng bật', '#f4f1e8'); break;
    case 'shoot': if (own && !e.lay) { const [s, c] = GRADE[e.grade]; feed(e.c > 0.5 ? `${s} Bị che` : s, c); if (e.grade === 'perfect') sfx.green(); } else if (own && e.c > 0.5) feed('Bị che', '#ffb09c'); break;
    case 'block': sfx.block(); sfx.cheer(0.6); call('Chắn bóng!'); break;
    case 'steal': case 'poke': sfx.steal(); feedAt(e.i, 'Cướp bóng', '#f4f1e8'); break;
    case 'ankle': sfx.squeak(); sfx.cheer(0.5); if (e.by === hero || own) call(own ? 'Bị lừa rồi!' : 'Trượt chân!'); else feedAt(e.i, 'Trượt chân', '#f4f1e8'); break;
    case 'dunk': if (e.in) { sfx.dunk(); sfx.cheer(1); call(e.oop ? 'Alley-oop!' : 'Úp rổ!'); } else { sfx.block(); call('Úp hụt!'); } break;
    case 'score': if (e.clean) sfx.swish(); else sfx.swish(); sfx.cheer(e.pts > 1 ? 0.8 : 0.45); if (e.pts > 1) call('2 điểm!'); if (own && e.hot) setTimeout(() => feed('Nóng tay: khung ném rộng hơn', '#ff9d5c'), 500); break;
    case 'clear': if (own) { tip(`Đưa bóng ra ngoài vạch 2 điểm trước đã`, 1.6); } break; case 'tired': if (own) feed('Hết sức', '#ffb09c'); break;
    case 'call': if (own) feed('Xin bóng', '#f4f1e8'); break; case 'screen': if (own) feed('Gọi chắn', '#f4f1e8'); break;
    case 'dead': sfx.whistle(); if (!m.practice) call(e.why === 'clock' ? 'Hết giờ tấn công' : 'Bóng ra ngoài'); break;
    case 'live': sfx.whistle(); break; case 'over': sfx.buzzer(); sfx.cheer(1); setTimeout(finish, 1900); break;
  } void ours;
}
function call(s) { const c = $('call'); c.textContent = s; c.classList.remove('on'); void c.offsetWidth; c.classList.add('on'); }
let fbOn = 0;
function feed(s, c) { feedAt(hero, s, c); }
function feedAt(i, s, c) { const p = m.players[i]; if (!p) return; const f = $('fb'), [x, y] = view.screen(p.x, p.y + 2.3, p.z); f.textContent = s; f.style.color = c; f.style.left = `${x}px`; f.style.top = `${y}px`; f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); fbOn = 1; void fbOn; }
let tipT = 0, tipS = '';
function tip(s, sec) { tipS = s; tipT = performance.now() / 1000 + sec; }

const set = (k, v, fn) => { if (hud[k] !== v) { hud[k] = v; fn(v); } };
function drawHud(t) {
  [0, 1].forEach((i) => { set(`s${i}`, m.practice && i ? '' : m.score[i], (v) => { $(`t${i}`).querySelector('b').textContent = v; }); set(`o${i}`, m.offense === i, (v) => $(`t${i}`).classList.toggle('on', v)); });
  set('clk', m.practice ? '∞' : Math.max(0, Math.ceil(m.clock)), (v) => { $('clock').textContent = v; $('clock').classList.toggle('low', v <= 4); if (v <= 4 && v > 0 && m.state === 'live') sfx.tick(); });
  set('goal', m.practice || m.state === 'check' && m.time < 6, (v) => { $('goal').hidden = !v; });
  const p = m.players[hero]; if (!p) return;
  set('st', Math.round(p.st), (v) => { $('stam').firstElementChild.style.width = `${v}%`; $('stam').classList.toggle('low', v < 22); });
  const has = m.holder() === p, off = m.offense === p.team, b = m.ball; let s = '';
  if (m.state === 'live') {
    if (has && !m.cleared) s = 'Đưa bóng ra ngoài vạch 2 điểm';
    else if (!cfg.seen && has && p.act === '') s = isTwo(p.x, p.z) ? `Giữ ${label(cfg.keys.shoot)}, thả khi thanh chạm vùng xanh` : `Chạy nhanh vào rổ rồi bấm ${label(cfg.keys.shoot)} để úp`;
    else if (b.state === 'loose' && b.y > 1.6) s = 'Tranh bóng!';
  }
  if (t < tipT) s = tipS; set('tip', s, (v) => { $('tip').textContent = v; }); set('hint', `${has}${off}`, hints);
  // Thanh canh nhịp ném
  const on = p.act === 'shot' && !p.done, M = $('meter'); if (M.hidden === on) M.hidden = !on;
  if (on) {
    const held = input.shooting ? (performance.now() - input.t0) / 1000 : input.held ?? p.t, full = TUNE.ideal + TUNE.late, g = m.greenWindow(p), [x, y] = view.screen(p.x + 0.62, p.y + 1.5, p.z);
    M.style.transform = `translate(${x}px, ${y}px)`; $('green').style.bottom = `${(TUNE.ideal - g) / full * 100}%`; $('green').style.height = `${2 * g / full * 100}%`; $('fill').style.height = `${Math.min(1, held / full) * 100}%`;
  }
  if (room) set('ping', `${Math.round(room.net.rtt)} ms`, (v) => { $('ping').textContent = v; });
}
function hints() {
  const p = m?.players[hero < 0 ? 0 : hero]; if (!p) return; const k = cfg.keys, has = m.holder() === p, off = m.offense === p.team, L = (a, s) => [label(k[a]), s];
  const rows = has ? [L('shoot', 'ném, úp'), ...(m.size > 1 ? [L('pass', 'chuyền'), L('screen', 'gọi chắn')] : []), L('move', 'rê qua người'), L('sprint', 'chạy nhanh')]
    : off ? [L('pass', 'xin bóng'), L('shoot', 'nhảy'), L('sprint', 'chạy nhanh')] : [L('shoot', 'nhảy chắn'), L('pass', 'cướp'), L('move', 'giữ để kèm'), L('sprint', 'chạy nhanh'), ...(m.size > 1 && !m.humans[0]?.locked ? [L('swap', 'đổi người')] : [])];
  $('keys').replaceChildren(...rows.map(([a, s]) => { const n = el('span'); n.append(el('kbd', '', a), ` ${s}`); return n; }));
}

// ---------- Hộp thoại ----------
function dialog(...kids) { $('box').replaceChildren(...kids); $('dlg').hidden = false; $('box').scrollTop = 0; $('box').querySelector('button')?.focus({ preventScroll: true }); }
const btn = (s, fn, c) => { const b = el('button', c, s); b.onclick = () => { sfx.ui(); fn(); }; return b; };
const row = (...k) => { const r = el('div', 'row'); r.append(...k); return r; };
const close = () => { $('dlg').hidden = true; };
function pause() {
  if (mode === 'menu' || !$('dlg').hidden && !paused) return; if (paused) { close(); paused = false; input.on = true; last = performance.now(); return; }
  paused = mode !== 'host' && mode !== 'guest'; input.stop(); const back = () => { close(); paused = false; input.on = true; last = performance.now(); };
  dialog(el('h2', '', paused ? 'Tạm dừng' : 'Trận vẫn đang chạy'), btn('Chơi tiếp', back, 'go'), row(btn('Cách chơi', () => help(() => { paused = false; $('dlg').hidden = true; pause(); })), btn('Cài đặt', () => settings(() => { paused = false; $('dlg').hidden = true; pause(); }))), btn(room ? 'Rời phòng' : 'Về menu', () => { room?.net.leave(); toMenu(); }));
}
function finish() {
  if (!m || m.state !== 'over' || mode === 'menu') return; input.stop(); cfg.seen = true; save(); const won = hero >= 0 && m.players[hero].team === m.winner;
  const t = el('table'), h = el('tr'); ['', 'Điểm', 'Ném vào', 'Bóng bật', 'Kiến tạo', 'Chắn', 'Cướp'].forEach((s) => h.append(el('th', '', s))); t.append(h);
  [...m.players].sort((a, b) => a.team - b.team || b.stat.pts - a.stat.pts).forEach((p) => { const r = el('tr', p.i === hero ? 'me' : ''), s = p.stat; [p.name, s.pts, `${s.fgm}/${s.fga}`, s.reb, s.ast, s.blk, s.stl].forEach((v) => r.append(el('td', '', String(v)))); t.append(r); });
  const act = room ? (room.host ? [btn('Đấu lại', () => room.net.send({ t: 'start' }), 'go'), btn('Về phòng chờ', () => room.net.send({ t: 'lobby' }))] : [el('p', '', 'Chờ chủ phòng bấm đấu lại.')]) : [btn('Đấu lại', () => solo(), 'go')];
  dialog(el('div', 'final', won ? 'Thắng rồi!' : 'Thua mất rồi'), el('p', '', `Tỉ số ${m.score[0]} : ${m.score[1]}`), t, row(...act, btn(room ? 'Rời phòng' : 'Về menu', () => { room?.net.leave(); toMenu(); })));
}
function help(back = close) {
  const k = cfg.keys, d = el('dl'), add = (a, s) => { const t = el('dt'); String(a).split(' ').forEach((x) => t.append(el('kbd', '', x), ' ')); d.append(t, el('dd', '', s)); };
  add(label(k.shoot), 'Giữ rồi thả lúc thanh trắng chạm vùng xanh. Bấm thả thật nhanh là ném giả, dụ người kia nhảy. Đang chạy gần rổ thì thành lên rổ; chạy nhanh vào rổ thì úp.');
  add(label(k.move), 'Kèm một hướng: ngang là đổi tay, về phía rổ là xoay người, lùi là bước lùi để ném, không hướng là khựng lại. Người kèm đang lao sai hướng sẽ trượt chân.');
  add(label(k.pass), 'Chuyền theo hướng đang giữ. Đồng đội đang lao vào rổ thì thành alley-oop.'); add(label(k.screen), 'Gọi đồng đội tới chắn người kèm, rồi bạn ấy lao vào rổ chờ bóng (3 vs 3).');
  const f = el('dl'), addf = (a, s) => { const t = el('dt'); t.append(el('kbd', '', a)); f.append(t, el('dd', '', s)); };
  addf(label(k.shoot), 'Nhảy chắn hoặc tranh bóng bật rổ. Nhảy lúc người kia vừa bật lên.'); addf(label(k.pass), 'Thò tay cướp. Dễ trúng khi bóng đang sát sàn; hụt thì bị chậm lại.'); addf(label(k.move), 'Giữ để bám giữa người cầm bóng và rổ.'); addf(label(k.swap), 'Đổi sang đồng đội gần bóng (3 vs 3).');
  dialog(el('h2', '', 'Cách chơi'), el('p', '', 'Trong vạch cong 1 điểm, ngoài vạch 2 điểm, 12 giây mỗi lượt. Cướp được bóng hoặc bắt bóng bật của đối phương thì phải đưa ra ngoài vạch rồi mới được ném.'), el('h3', '', 'Khi có bóng'), d, el('h3', '', 'Khi phòng thủ'), f, el('p', '', 'Vào hai quả liên tiếp thì nóng tay: vùng xanh rộng hơn tới khi ném trượt. Tay cầm Xbox: X ném, A chuyền hoặc cướp, B rê, RT chạy nhanh, LT kèm, LB gọi chắn, RB đổi người.'), btn('Đã hiểu', back, 'go'));
}
function settings(back = close) {
  const seg = el('div', 'seg'); for (const [v, s] of [['thap', 'Thấp'], ['vua', 'Vừa'], ['cao', 'Cao']]) { const b = btn(s, () => { cfg.quality = v; view.setQuality(v); save(); settings(back); }); b.setAttribute('aria-pressed', String(cfg.quality === v)); seg.append(b); }
  const vol = el('input'); vol.type = 'range'; vol.min = 0; vol.max = 1; vol.step = 0.05; vol.value = cfg.volume; vol.setAttribute('aria-label', 'Âm lượng'); vol.oninput = () => { cfg.volume = +vol.value; setVolume(cfg.volume); save(); };
  const g = el('div', 'bind'); ACTIONS.forEach(([a, s]) => {
    const b = el('button'); b.append(el('span', '', s), el('kbd', '', label(cfg.keys[a])));
    b.onclick = () => { b.classList.add('wait'); b.lastChild.textContent = 'Bấm phím'; const on = (e) => { e.preventDefault(); e.stopPropagation(); removeEventListener('keydown', on, true); if (e.code !== 'Escape' && /^[A-Za-z0-9]+$/.test(e.code)) { for (const o in cfg.keys) if (cfg.keys[o] === e.code) cfg.keys[o] = cfg.keys[a]; cfg.keys[a] = e.code; save(); } settings(back); }; addEventListener('keydown', on, true); }; g.append(b);
  });
  dialog(el('h2', '', 'Cài đặt'), el('h3', '', 'Đồ họa'), seg, el('h3', '', 'Âm lượng'), vol, el('h3', '', 'Phím'), g, row(btn('Về phím gốc', () => { Object.assign(cfg.keys, defaults()); save(); settings(back); }), btn('Xong', back, 'go')));
}

// ---------- Online ----------
function online(err) {
  const code = el('input'); code.placeholder = 'Mã phòng'; code.maxLength = 5; code.setAttribute('aria-label', 'Mã phòng'); code.value = new URLSearchParams(location.search).get('phong') || '';
  const join = () => { if (code.value.trim()) connect({ t: 'join', code: code.value.trim().toUpperCase() }); }; code.onkeydown = (e) => { if (e.key === 'Enter') join(); };
  const kids = [el('h2', '', 'Online với bạn')]; if (err) kids.push(el('p', 'err', err));
  dialog(...kids, el('p', '', 'Mỗi người một máy. Chỗ trống thì máy đánh thay.'), btn(`Tạo phòng ${cfg.size} vs ${cfg.size}`, () => connect({ t: 'create', size: cfg.size, target: cfg.target, level: cfg.level }), 'go'), row(code, btn('Vào phòng', join)), btn('Quay lại', close));
}
function connect(first) { unlock(); room = { net: new Net(message), host: false }; dialog(el('h2', '', 'Đang kết nối')); room.net.open({ ...first, name: me.name || 'Bạn', look: me.custom }); }
function message(d) {
  if (!room) return;
  if (d.t === 'error') { room = null; online(d.text); } else if (d.t === 'gone') { room = null; toMenu(); online(d.text); }
  else if (d.t === 'lost') { $('ping').hidden = false; $('ping').textContent = 'Mất mạng, đang nối lại'; hud.ping = ''; }
  else if (d.t === 'room') { room.host = d.host; seats = d; if (mode === 'host') bots(d); if (!d.playing || mode === 'menu' && !d.playing) waiting(d); else if (mode === 'menu' && !d.host) begin(d); }
  else if (d.t === 'start') begin(d); else if (d.t === 's' && mirror) mirror.push(d.d);
  else if (d.t === 'i' && mode === 'host') { const k = room.order.indexOf(d.from), h = m.humans[k]; if (h && k > 0) { const i = h.in, s = d.d, n = (v) => (Number.isFinite(v) ? v : 0); Object.assign(i, { x: n(s.x), z: n(s.z), sprint: !!s.sprint, guard: !!s.guard, shoot: !!s.shoot, held: s.held === null ? null : n(s.held), shootN: n(s.shootN), passN: n(s.passN), moveN: n(s.moveN), screenN: n(s.screenN), swapN: n(s.swapN) }); } }
}
function bots(d) { d.seats.forEach((s) => { const h = m.humans[room.order.indexOf(s.id)]; if (h && !s.on) Object.assign(h.in, { x: 0, z: 0, sprint: false, shoot: false, guard: false }); if (h && room.order.indexOf(s.id) > 0) m.afk(h, !s.on); }); }
function begin(d) {
  const list = d.seats.map((s) => ({ ...s })), cnt = [0, 0]; list.forEach((s) => { s.slot = cnt[s.team]++; }); list.sort((a, b) => (b.id === d.hostId) - (a.id === d.hostId));
  room.order = list.map((s) => s.id); room.host = d.host; build(d.size, d.target, d.level, list); input.keys = cfg.keys;
  if (d.host) { list.forEach((s) => m.addHuman(s.team, s.slot)); mode = 'host'; evOut = []; } else { mirror = new Mirror(m, room.order.indexOf(d.me)); mode = 'guest'; hero = list.find((s) => s.id === d.me).team * d.size; }
  $('ping').hidden = false; enter();
}
function waiting(d) {
  if (mode !== 'menu') { mode = 'menu'; mirror = null; input.stop(); $('hud').hidden = true; $('menu').hidden = false; view.orbit = true; demo(); }
  const g = el('div', 'seats'); [0, 1].forEach((t) => { const b = btn('', () => room.net.send({ t: 'team', team: t })), l = d.seats.filter((s) => s.team === t); b.append(el('h3', '', t ? 'Đội B' : 'Đội A')); for (let i = 0; i < d.size; i++) { b.append(el('div', '', l[i] ? l[i].name + (l[i].id === d.hostId ? ' (chủ phòng)' : '') : `Máy ${LEVELS[d.level].name.toLowerCase()}`)); } if (l.some((s) => s.id === d.me)) b.classList.add('mine'); g.append(b); });
  const url = `${d.link || location.origin}/bong-ro/?phong=${d.code}`, cp = btn('Chép link mời', async () => { try { await navigator.clipboard.writeText(url); cp.textContent = 'Đã chép'; } catch { const i = el('input'); i.value = url; cp.replaceWith(i); i.select(); } });
  dialog(el('h2', '', `Phòng ${d.code}`), el('p', '', `${d.size} vs ${d.size}, tới ${d.target} điểm. Bấm vào một đội để sang đội đó.`), g, cp, d.host ? btn('Bắt đầu', () => room.net.send({ t: 'start' }), 'go') : el('p', '', 'Chờ chủ phòng bắt đầu.'), btn('Rời phòng', () => { room.net.leave(); room = null; close(); }));
}

// ---------- Menu ----------
for (const id of ['size', 'level', 'target']) { const paint = () => $(id).querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.v === cfg[id]))); $(id).onclick = (e) => { const v = e.target.dataset?.v; if (v === undefined) return; cfg[id] = +v; unlock(); sfx.ui(); save(); paint(); }; paint(); }
$('play').onclick = () => solo(); $('practice').onclick = () => solo(true); $('online').onclick = () => { unlock(); online(); }; $('how').onclick = () => help(); $('setBtn').onclick = () => settings();
addEventListener('keydown', (e) => { if (e.code === 'Escape' && !e.defaultPrevented) { if (mode === 'menu') { if (!room) close(); } else pause(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden && (mode === 'solo' || mode === 'practice') && !paused && m.state !== 'over') pause(); last = performance.now(); });
demo(); requestAnimationFrame(frame);
const invite = new URLSearchParams(location.search).get('phong'), old = Net.saved();
if (location.hash === '#setting') settings(); else if (old) { room = { net: new Net(message), host: false }; room.net.open({ t: 'resume', ...old }); } else if (invite) online();
window.__br = { get m() { return m; }, view, get mode() { return mode; }, input, get room() { return room; } };   // để kiểm tra
void left; void seats;
