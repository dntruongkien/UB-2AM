// Trao đổi (TRADE) ở sảnh: danh sách người đang online, lời mời, bàn trao đổi hai bên.
// Server giữ luật (server/trade.py). Client chỉ gửi lệnh và vẽ lại theo trade_state.
import { getAccount } from './account.js';
import { ensureShopCatalog, getCatalog, getCosmeticClasses } from './shop.js';
import { gunThumb } from './gunShowcase.js';

const RARITY = {
  common: ['Phổ thông', '#5a9fe2'],
  rare: ['Hiếm', '#1fae93'],
  epic: ['Sử thi', '#d1548d'],
  legendary: ['Huyền thoại', '#f5955b'],
};
const FILTERS = [['all', 'Tất cả'], ['weaponSkin', 'Skin súng'], ['avatar', 'Avatar'], ['nameColor', 'Tên'], ['nameplate', 'Bảng tên']];
const QUICK = [[1e6, '+1M'], [1e7, '+10M'], [1e8, '+100M']];
const QUIET_SCREENS = ['select', 'game', 'fps']; // đang chọn tướng hoặc trong trận: không hiện gì

let send = () => false;
let root = null;
let toasts = null;
let players = null; // null = đang tải
let state = null; // trade_state mới nhất, null = chưa ngồi vào bàn
let result = null; // trade_done vừa xong
let sentTo = null; // {id, until}
let invites = new Map(); // người mời -> {name, username, until}
let draft = { items: [], money: 0 }; // phần của mình đang hiện trên màn hình
let dirty = false; // đã đổi nhưng server chưa xác nhận
let seq = 0; // số thứ tự lệnh đặt đồ đã gửi
let moneyTimer = null;
let filter = 'all';
let query = '';
let screen = 'home';
let pollTimer = null;
let noticeTimer = null;

const $ = (sel) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const vnd = (n) => Math.max(0, Math.floor(Number(n) || 0)).toLocaleString('en-US');
const plain = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
const isOpen = () => !root.classList.contains('hidden');
const balance = () => Math.max(0, Math.floor(Number(getAccount()?.walletBalance) || 0));

function notice(text, kind = 'info') {
  const el = $('.trade-notice');
  el.textContent = text || '';
  el.dataset.kind = kind;
  clearTimeout(noticeTimer);
  if (text) noticeTimer = setTimeout(() => { el.textContent = ''; }, 4500);
}

// ------------------------------------------------------------------ Mở / đóng
function open() {
  if (!getAccount()?.displayName) return;
  root.classList.remove('hidden');
  ensureShopCatalog().then(render);
  render();
  if (!state) refreshPlayers();
  clearInterval(pollTimer);
  pollTimer = setInterval(() => { if (!state && !result) refreshPlayers(); }, 3000);
}

function close() {
  if (state) send({ type: 'trade_cancel' });
  state = null;
  result = null;
  clearInterval(pollTimer);
  root.classList.add('hidden');
}

function refreshPlayers() {
  send({ type: 'trade_list' });
}

// ------------------------------------------------------------------ Vẽ vật phẩm
function itemArt(item) {
  if (item.category === 'weaponSkin') return `<img class="trade-gun" data-gun="${esc(item.weapon)}" data-skin="${esc(item.id)}" alt="" />`;
  const c = getCosmeticClasses({ [item.slot]: item.id });
  if (item.slot === 'frame') return `<span class="trade-avatar ${esc(c.frameClass)}">${esc((getAccount()?.displayName || 'P').charAt(0).toUpperCase())}</span>`;
  if (item.slot === 'nameColor') return `<b class="trade-name-sample ${esc(c.nameClass)}">Aa</b>`;
  return `<span class="trade-plate has-nameplate ${esc(c.plateClass)}"></span>`;
}

function itemTile(id, { tag = 'button', attrs = '', note = '', cls = '' } = {}) {
  const item = getCatalog().byId[id];
  if (!item) return '';
  const [label, color] = RARITY[item.rarity] || RARITY.common;
  const type = tag === 'button' ? 'type="button"' : '';
  return `<${tag} ${type} class="trade-item ${cls}" style="--ac:${color}" ${attrs} title="${esc(item.name)} · ${label}">
    <span class="trade-item-art">${itemArt(item)}</span>
    <span class="trade-item-name">${esc(item.name)}</span>
    <small>${esc(note || label)}</small>
  </${tag}>`;
}

function fillGuns() {
  root.querySelectorAll('img[data-gun]:not([src])').forEach((img) => {
    gunThumb(img.dataset.gun, img.dataset.skin).then((url) => { if (url) img.src = url; });
  });
}

function avatar(name, equipped, letter = name) {
  const c = getCosmeticClasses(equipped);
  return `<span class="trade-avatar small ${esc(c.frameClass)}">${esc(String(letter).charAt(0).toUpperCase())}</span><b class="${esc(c.nameClass)}">${esc(name)}</b>`;
}

// ------------------------------------------------------------------ Các màn
let shown = '';

function render() {
  if (!root || !isOpen()) return;
  const kind = state ? 'table' : result ? 'done' : 'list';
  if (shown !== kind) {
    shown = kind;
    $('.trade-body').innerHTML = { table: tableShell, done: () => '', list: listShell }[kind]();
    $('.trade-body').dataset.view = kind;
  }
  $('.trade-close').textContent = state ? 'Hủy trao đổi' : '✕ Đóng';
  ({ table: renderTable, done: renderDone, list: renderList })[kind]();
  fillGuns();
}

function listShell() {
  return `<label class="trade-search"><span>Tìm người chơi</span>
      <input type="search" data-in="query" value="${esc(query)}" placeholder="Tên trong game hoặc tên tài khoản" autocomplete="off" spellcheck="false" /></label>
    <ul class="trade-players"></ul>`;
}

function renderList() {
  const box = $('.trade-players');
  if (!players) { box.innerHTML = '<li class="trade-empty">Đang tải danh sách…</li>'; return; }
  const q = plain(query.trim());
  const list = players.filter((p) => !q || plain(`${p.name} ${p.username}`).includes(q));
  if (!list.length) {
    box.innerHTML = `<li class="trade-empty">${players.length ? 'Không tìm thấy ai khớp.' : 'Chưa có ai khác online. Rủ bạn bè vào sảnh rồi mời trao đổi.'}</li>`;
    return;
  }
  const now = Date.now();
  box.innerHTML = list.map((p) => {
    const inv = invites.get(p.id);
    let action;
    if (inv && inv.until > now) action = `<button type="button" class="trade-btn go" data-act="accept" data-id="${esc(p.id)}">Nhận lời</button>`;
    else if (sentTo?.id === p.id && sentTo.until > now) action = '<button type="button" class="trade-btn" disabled>Đang chờ trả lời…</button>';
    else if (p.state === 'free') action = `<button type="button" class="trade-btn go" data-act="invite" data-id="${esc(p.id)}">Mời trao đổi</button>`;
    else action = `<span class="trade-state">${p.state === 'busy' ? 'Đang trong trận' : 'Đang trao đổi'}</span>`;
    return `<li><span class="trade-who">${avatar(p.name, p.equipped)}<small>@${esc(p.username)}</small></span>${action}</li>`;
  }).join('');
}

function tableShell() {
  const side = (who) => `<section class="trade-side" data-side="${who}">
      <header><span class="trade-who"></span><span class="trade-lock-tag"></span></header>
      <div class="trade-slots"></div>
      <div class="trade-money">${who === 'me' ? `
        <label>VNĐ bạn đưa <input type="text" inputmode="numeric" data-in="money" value="0" autocomplete="off" /></label>
        <div class="trade-quick">${QUICK.map(([n, t]) => `<button type="button" data-add="${n}">${t}</button>`).join('')}<button type="button" data-add="0">Xóa</button></div>`
    : '<span>VNĐ bạn nhận</span><strong class="trade-their-money">0</strong>'}</div>
    </section>`;
  return `<div class="trade-table">${side('me')}<span class="trade-swap" aria-hidden="true">⇄</span>${side('them')}</div>
    <section class="trade-bag">
      <div class="trade-filters">${FILTERS.map(([id, t]) => `<button type="button" data-filter="${id}">${t}</button>`).join('')}<span class="trade-balance"></span></div>
      <div class="trade-bag-grid"></div>
    </section>
    <footer class="trade-foot"><p class="trade-hint"></p>
      <button type="button" class="trade-btn" data-act="unlock">Mở khóa</button>
      <button type="button" class="trade-btn go big" data-act="main"></button></footer>`;
}

function renderTable() {
  const { me, them, themOwned } = state;
  const both = me.locked && them.locked;
  const catalog = getCatalog().byId;

  for (const [who, s] of [['me', me], ['them', them]]) {
    const box = $(`[data-side="${who}"]`);
    box.classList.toggle('is-locked', s.locked);
    box.querySelector('.trade-who').innerHTML = who === 'me'
      ? avatar('Bạn đưa', { frame: getAccount()?.equipped?.frame }, s.name)
      : avatar(s.name, s.equipped);
    box.querySelector('.trade-lock-tag').textContent = s.confirmed ? '✓ Đã xác nhận' : s.locked ? 'Đã khóa' : 'Đang chọn';
    const items = who === 'me' ? draft.items : s.items;
    box.querySelector('.trade-slots').innerHTML = items.length
      ? items.map((id) => (who === 'me' && !me.locked
        ? itemTile(id, { attrs: `data-take="${esc(id)}"`, note: 'Bấm để bỏ ra' })
        : itemTile(id, { tag: 'div' }))).join('')
      : `<p class="trade-empty">${who === 'me' ? 'Bấm vật phẩm bên dưới để đặt lên.' : 'Chưa đặt vật phẩm nào.'}</p>`;
  }
  $('.trade-their-money').textContent = vnd(them.money);
  const money = $('[data-in="money"]');
  if (document.activeElement !== money || !dirty) money.value = vnd(draft.money);
  money.disabled = me.locked;
  root.querySelectorAll('[data-add]').forEach((b) => { b.disabled = me.locked; });

  $('.trade-balance').textContent = `Số dư: ${vnd(balance())} VNĐ`;
  root.querySelectorAll('[data-filter]').forEach((b) => b.classList.toggle('active', b.dataset.filter === filter));
  const owned = new Set(getAccount()?.inventory || []);
  const theirs = new Set(themOwned);
  const bag = Object.values(catalog).filter((it) => owned.has(it.id) && !draft.items.includes(it.id)
    && (filter === 'all' || it.category === filter));
  const grid = $('.trade-bag-grid');
  const scroll = grid.scrollTop;
  grid.innerHTML = bag.length
    ? bag.map((it) => (theirs.has(it.id)
      ? itemTile(it.id, { attrs: 'disabled', cls: 'is-off', note: 'Người kia đã có' })
      : itemTile(it.id, { attrs: `data-put="${esc(it.id)}" ${me.locked ? 'disabled' : ''}` }))).join('')
    : `<p class="trade-empty">${owned.size ? 'Không còn vật phẩm nào ở mục này.' : 'Kho đồ của bạn đang trống. Bạn vẫn đưa VNĐ được.'}</p>`;
  grid.scrollTop = scroll;

  const empty = !draft.items.length && !draft.money && !them.items.length && !them.money;
  const main = $('[data-act="main"]');
  main.textContent = both ? (me.confirmed ? 'Chờ người kia…' : 'Xác nhận đổi') : me.locked ? 'Chờ người kia khóa…' : 'Khóa phần của tôi';
  main.disabled = dirty || empty || me.confirmed || (me.locked && !both);
  $('[data-act="unlock"]').hidden = !me.locked;
  const oneWay = !them.items.length && !them.money;
  const hint = $('.trade-hint');
  hint.classList.toggle('warn', oneWay && !empty);
  hint.textContent = oneWay && !empty ? 'Bạn đang cho mà không nhận lại gì.'
    : both ? 'Xem kỹ hai bên rồi xác nhận. Xác nhận xong không hoàn lại được.'
      : 'Cả hai khóa rồi mới xác nhận được. Ai đổi đồ thì cả hai tự mở khóa.';
}

function renderDone() {
  const part = (items, money) => `${items.map((id) => itemTile(id, { tag: 'div' })).join('')}
    ${money ? `<div class="trade-cash">${vnd(money)} VNĐ</div>` : ''}${!items.length && !money ? '<p class="trade-empty">Không có gì.</p>' : ''}`;
  $('.trade-body').innerHTML = `<div class="trade-done">
      <h4>Trao đổi với ${esc(result.with)} thành công</h4>
      <div class="trade-done-cols">
        <section><h5>Bạn nhận</h5><div class="trade-slots">${part(result.gotItems, result.gotMoney)}</div></section>
        <section><h5>Bạn đã đưa</h5><div class="trade-slots">${part(result.gaveItems, result.gaveMoney)}</div></section>
      </div>
      <button type="button" class="trade-btn go big" data-act="again">Trao đổi tiếp</button>
    </div>`;
}

// ------------------------------------------------------------------ Lời mời nổi
function renderToasts() {
  const now = Date.now();
  for (const [id, inv] of invites) if (inv.until <= now) invites.delete(id);
  const quiet = QUIET_SCREENS.includes(screen) || !!state;
  toasts.innerHTML = quiet ? '' : [...invites].map(([id, inv]) => `
    <div class="trade-toast"><p><b>${esc(inv.name)}</b> <small>@${esc(inv.username)}</small><br>muốn trao đổi với bạn <span>${Math.ceil((inv.until - now) / 1000)}s</span></p>
      <button type="button" class="trade-btn" data-act="decline" data-id="${esc(id)}">Từ chối</button>
      <button type="button" class="trade-btn go" data-act="accept" data-id="${esc(id)}">Nhận lời</button></div>`).join('');
}

function tick() {
  if (invites.size) renderToasts();
  if (sentTo && sentTo.until <= Date.now()) {
    sentTo = null;
    if (!state) { notice('Người kia chưa trả lời lời mời.'); render(); }
  }
}

// ------------------------------------------------------------------ Thao tác
function pushOffer() {
  clearTimeout(moneyTimer);
  moneyTimer = null;
  seq += 1;
  send({ type: 'trade_offer', n: seq, items: draft.items, money: draft.money });
}

function changeOffer(next, wait = 0) {
  if (!state || state.me.locked) return;
  draft = { ...draft, ...next };
  dirty = true;
  clearTimeout(moneyTimer);
  if (wait) moneyTimer = setTimeout(pushOffer, wait);
  else pushOffer();
  render();
}

function onClick(e) {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  const { act, id } = b.dataset;
  if (b.dataset.put) changeOffer({ items: [...draft.items, b.dataset.put] });
  else if (b.dataset.take) changeOffer({ items: draft.items.filter((x) => x !== b.dataset.take) });
  else if (b.dataset.add) changeOffer({ money: +b.dataset.add ? Math.min(balance(), draft.money + +b.dataset.add) : 0 });
  else if (b.dataset.filter) { filter = b.dataset.filter; render(); }
  else if (act === 'close') close();
  else if (act === 'invite') send({ type: 'trade_invite', to: id });
  else if (act === 'accept') { invites.delete(id); renderToasts(); send({ type: 'trade_accept', from: id }); }
  else if (act === 'decline') { invites.delete(id); renderToasts(); render(); send({ type: 'trade_decline', from: id }); }
  else if (act === 'unlock') send({ type: 'trade_unlock' });
  else if (act === 'main') send({ type: state.me.locked ? 'trade_confirm' : 'trade_lock', rev: state.rev });
  else if (act === 'again') { result = null; players = null; render(); refreshPlayers(); }
}

function onInput(e) {
  if (e.target.dataset.in === 'query') { query = e.target.value; renderList(); return; }
  if (e.target.dataset.in !== 'money') return;
  const n = Math.min(balance(), Number(e.target.value.replace(/\D/g, '').slice(0, 16)) || 0);
  e.target.value = vnd(n);
  changeOffer({ money: n }, 350);
}

// ------------------------------------------------------------------ Nối với main.js
export function onTradeMessage(msg) {
  if (msg.type === 'trade_players') {
    players = msg.players;
    if (!state && !result) render();
  } else if (msg.type === 'trade_invited') {
    invites.set(msg.from, { name: msg.name, username: msg.username, until: Date.now() + msg.seconds * 1000 });
    renderToasts();
    render();
  } else if (msg.type === 'trade_invite_gone') {
    invites.delete(msg.from);
    renderToasts();
    render();
  } else if (msg.type === 'trade_invite_sent') {
    sentTo = { id: msg.to, until: Date.now() + msg.seconds * 1000 };
    render();
  } else if (msg.type === 'trade_invite_result') {
    sentTo = null;
    notice(msg.message, 'error');
    render();
  } else if (msg.type === 'trade_state') {
    if (QUIET_SCREENS.includes(screen)) { send({ type: 'trade_cancel' }); return; } // vừa vào trận
    const fresh = !state;
    state = msg;
    result = null;
    sentTo = null;
    // Còn lệnh đặt đồ chưa được trả lời hoặc đang gõ dở số tiền thì giữ bản nháp
    if (fresh || (!moneyTimer && msg.me.seq === seq)) {
      draft = { items: [...msg.me.items], money: msg.me.money };
      dirty = false;
    }
    if (fresh) { clearTimeout(moneyTimer); moneyTimer = null; notice(''); renderToasts(); }
    if (isOpen()) render(); else open();
  } else if (msg.type === 'trade_done') {
    state = null;
    result = msg;
    render();
  } else if (msg.type === 'trade_closed') {
    state = null;
    if (msg.message) notice(msg.message, 'error');
    if (isOpen()) { render(); refreshPlayers(); }
  } else if (msg.type === 'trade_error') {
    notice(msg.message, 'error');
    if (!state && isOpen()) refreshPlayers();
  }
}

// Mất kết nối: server đã hủy bàn, đồ và tiền vẫn nguyên
export function onTradeReconnect() {
  invites = new Map();
  sentTo = null;
  renderToasts();
  if (state) { state = null; notice('Mất kết nối nên cuộc trao đổi đã bị hủy.', 'error'); }
  if (isOpen()) { render(); refreshPlayers(); }
}

export function onTradeScreen(name) {
  screen = name;
  if (!root) return;
  if (QUIET_SCREENS.includes(name) && isOpen()) close();
  renderToasts();
}

export function refreshTradeUI(acc) {
  if (!root) return;
  if (!acc) { state = null; result = null; if (isOpen()) close(); return; }
  if (state) render();
}

export function initTradeUI(options) {
  send = options.send;
  root = document.createElement('div');
  root.id = 'trade-modal';
  root.className = 'trade-modal hidden';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'trade-title');
  root.innerHTML = `<div class="trade-card">
      <header class="trade-head"><h3 id="trade-title">Trao đổi</h3>
        <button type="button" class="trade-btn trade-close" data-act="close"></button></header>
      <p class="trade-notice" aria-live="polite"></p>
      <div class="trade-body"></div>
    </div>`;
  toasts = document.createElement('div');
  toasts.className = 'trade-toasts';
  toasts.setAttribute('aria-live', 'polite');
  document.body.append(root, toasts);
  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  toasts.addEventListener('click', onClick);
  document.getElementById('btn-menu-trade')?.addEventListener('click', open);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen() && !state) close(); // đang trao đổi thì phải bấm Hủy
  });
  setInterval(tick, 1000);
}
