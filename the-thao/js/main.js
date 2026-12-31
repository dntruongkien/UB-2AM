import { loadProfile, saveProfile, contrastInk, sanitizeCustom, unlock, setVolume, sfx } from './chung.js';
import { SPORTS } from './mon.js';
import { Stage } from './sanKhau.js';
import { mountCustomize } from './tuyChinh.js';
import * as account from '../../cau-long/js/account.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const BADMINTON = 'cau-long-2am';                      // phím và góc nhìn riêng của cầu lông, đi kèm tài khoản

let me = loadProfile();
const stage = new Stage($('c'), me);
const back = SPORTS.find((s) => s.id === new URLSearchParams(location.search).get('ve'));   // từ môn nào sang để đổi đồ
const click = () => { unlock(); sfx.ui(); };
const go = (url) => { location.href = url; };

// ---------- Màn hình ----------
const SCREENS = { '': 'home', play: 'playView', customize: 'customize' };
let screen = 'home';
function show() {
  closeSheet();
  const hash = location.hash.slice(1);
  screen = SCREENS[hash] || 'home';
  for (const id of Object.values(SCREENS)) $(id).hidden = id !== screen;
  $('stageBar').hidden = screen !== 'customize';
  document.body.classList.toggle('stage-drag', screen !== 'playView');
  if (screen === 'customize') customize.open('outfit');
  else { stage.setView('home'); stage.setProp('ball'); }
  if (hash === 'setting') openSheet('settings');
}
const open = (hash) => { click(); if (location.hash.slice(1) === hash) show(); else location.hash = hash; };
addEventListener('hashchange', show);

$('navPlay').onclick = () => open('play');
$('navCustomize').onclick = $('playerBadge').onclick = () => open('customize');
$('navSetting').onclick = () => { click(); openSheet('settings'); };
$('brandBtn').onclick = $('playBack').onclick = () => open('');
$('custBack').onclick = $('custDone').onclick = () => { if (back) { click(); go(`../${back.id}/`); } else open(''); };
if (back) $('custBack').textContent = `← ${back.name}`;

// ---------- Chọn môn ----------
const ready = new Map();
$('sports').replaceChildren(...SPORTS.map((s) => {
  const b = el('button', 'sport'), text = el('div'), note = el('small', '', s.desc);
  b.type = 'button'; b.innerHTML = s.art; b.dataset.id = s.id; text.append(el('strong', '', s.name), note); b.append(text);
  b.onclick = () => { click(); go(`../${s.id}/`); };
  b.onpointerenter = b.onfocus = () => stage.setProp(s.prop);
  const check = fetch(`../${s.id}/`, { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok, () => false).then((ok) => { b.disabled = !ok; note.textContent = ok ? s.desc : 'Sắp có'; return ok; });
  ready.set(s.id, check);
  return b;
}));
Promise.all(ready.values()).then((ok) => {
  const names = SPORTS.filter((s, i) => ok[i]).map((s) => s.name);
  $('navPlayNote').textContent = names.length ? `Chọn môn: ${names.join(', ')}` : 'Chọn môn thể thao';
  $('sportSettings').replaceChildren(...SPORTS.filter((s, i) => ok[i]).map((s) => { const b = el('button', '', s.name); b.type = 'button'; b.onclick = () => { click(); go(`../${s.id}/#setting`); }; return b; }));
});

// ---------- Nhân vật ----------
function drawBadge() {
  const { outfit, number } = me.custom;
  $('badgeJersey').style.background = outfit.shirt; $('badgeTrim').style.background = outfit.trim;
  $('badgeNum').textContent = number; $('badgeNum').style.color = contrastInk(outfit.shirt); $('badgeName').textContent = me.name;
}
function save(patch) { me = saveProfile(patch); account.changed(); }
function setLook(patch) {
  const racket = JSON.stringify(me.custom.racket);
  save(patch);
  stage.hero.setOutfit(me.name, me.custom);
  if (racket !== JSON.stringify(me.custom.racket)) stage.hero.setRacket(me.custom.racket);
  drawBadge(); customize.sync();
}
const customize = mountCustomize({
  tabs: $('custTabs'), body: $('custBody'), get: () => me,
  set(patch) { if (!('name' in patch)) click(); setLook(patch); },
  onTab(tab) { stage.setView(tab); stage.setProp(tab === 'racket' ? 'racket' : 'none'); },
  onText() { stage.face('back'); },
});
$('custRandom').onclick = () => customize.random();
$('custReset').onclick = () => customize.reset();
document.querySelectorAll('[data-angle]').forEach((b) => { b.onclick = () => { click(); stage.face(b.dataset.angle); }; });

let dragX = null;
$('c').onpointerdown = (e) => { if (screen === 'playView' || e.button) return; dragX = e.clientX; $('c').setPointerCapture(e.pointerId); document.body.classList.add('stage-dragging'); };
$('c').onpointermove = (e) => { if (dragX === null) return; stage.spin((e.clientX - dragX) * 0.011); dragX = e.clientX; };
$('c').onpointerup = $('c').onpointercancel = () => { dragX = null; document.body.classList.remove('stage-dragging'); };

// ---------- Setting ----------
const QUALITY = { thap: 'Thấp', vua: 'Vừa', cao: 'Cao' };
$('quality').replaceChildren(...Object.entries(QUALITY).map(([k, label]) => {
  const b = el('button', '', label); b.type = 'button'; b.dataset.k = k; b.onclick = () => { click(); save({ quality: k }); stage.setQuality(k); drawSettings(); }; return b;
}));
let lastVol = me.volume || 0.7;
const ICON = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4V5z${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
function drawSettings() {
  [...$('quality').children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === me.quality)));
  $('vol').value = me.volume; $('volVal').textContent = `${Math.round(me.volume * 100)}%`;
  $('muteBtn').classList.toggle('muted', !me.volume); $('muteBtn').innerHTML = ICON(me.volume ? 'M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13' : 'M16 9l5 6m0-6l-5 6');
}
function volume(v) { if (v) lastVol = v; save({ volume: v }); setVolume(v); drawSettings(); }
$('vol').oninput = () => volume(+$('vol').value);
$('muteBtn').onclick = () => { unlock(); volume(me.volume ? 0 : lastVol); sfx.ui(); };

const SHEETS = ['settings', 'account', 'ranking'];
let opener = null;
function openSheet(id) { closeSheet(); opener = document.activeElement; $(id).hidden = false; $(id).querySelector('.close').focus(); }
function closeSheet() { const id = SHEETS.find((x) => !$(x).hidden); if (!id) return false; $(id).hidden = true; opener?.focus(); return true; }
document.querySelectorAll('.sheet .close').forEach((b) => { b.onclick = () => { click(); closeSheet(); }; });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !closeSheet() && screen !== 'home') (screen === 'customize' ? $('custBack') : $('playBack')).click(); });

// ---------- Tài khoản ----------
const badminton = () => { try { return JSON.parse(localStorage.getItem(BADMINTON)) || {}; } catch { return {}; } };
account.mount({
  collect() { const { keys, camMode, guide } = badminton(); return { name: me.name, custom: me.custom, keys, camMode, guide, mon: me.mon }; },
  apply(d) {
    const extra = Object.fromEntries(['keys', 'camMode', 'guide'].filter((k) => k in d).map((k) => [k, d[k]]));
    try { localStorage.setItem(BADMINTON, JSON.stringify({ ...badminton(), ...extra })); } catch { /* chế độ ẩn danh */ }
    setLook({ name: d.name || me.name, custom: sanitizeCustom(d.custom || me.custom), ...(d.mon ? { mon: d.mon } : {}) });
  },
  openSheet, click,
});

setVolume(me.volume); drawBadge(); drawSettings(); show();
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });   // bấm Back từ một môn: đọc lại hồ sơ
let last = performance.now();
requestAnimationFrame(function frame(now) {
  requestAnimationFrame(frame);
  stage.render(Math.min(0.05, Math.max(0, now - last) / 1000), now / 1000); last = now;
});
window.__tt = { stage, get me() { return me; } };
