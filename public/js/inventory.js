// Kho đồ (INVENTORY) toàn màn hình kiểu Valorant.
// Màn COLLECTION: các ô súng xếp theo nhóm. Bấm một súng -> màn chọn skin của súng đó:
// danh sách skin bên trái, súng 3D xoay được ở giữa, nút EQUIP góc phải.
import { getAccount } from './account.js';
import { ensureShopCatalog, getCatalog, getCosmeticClasses, equipCosmetic } from './shop.js';
import { gunThumb, GunViewer } from './gunShowcase.js';

const WEAPONS = {
  ranger: { name: 'CLASSIC', desc: 'Súng lục tiêu chuẩn, bắn từng viên.' },
  magnum: { name: 'SHERIFF', desc: 'Súng lục ổ xoay sát thương cao, hạ gục bằng 1 phát vào đầu ở tầm gần.' },
  hornet: { name: 'SPECTRE', desc: 'Tiểu liên giảm thanh cơ động, mạnh ở tầm gần và tầm trung.' },
  breaker: { name: 'JUDGE', desc: 'Shotgun tự động, càn quét ở cự ly gần.' },
  ghost: { name: 'PHANTOM', slot: 'phantomSkin', caseId: 'case_phantom', desc: 'Súng trường giảm thanh, tốc độ bắn cao, ít giật.' },
  thunder: { name: 'VANDAL', slot: 'vandalSkin', caseId: 'case_vandal', desc: 'Súng trường chủ lực, hạ gục bằng 1 phát vào đầu ở mọi khoảng cách.' },
  longbow: { name: 'OPERATOR', desc: 'Súng bắn tỉa hạng nặng, 1 viên vào thân là hạ gục.' },
  knife: { name: 'MELEE', desc: 'Dao chiến thuật cận chiến, di chuyển nhanh nhất.' },
};

const COLUMNS = [
  [['SIDEARMS', ['ranger', 'magnum']]],
  [['SMGS', ['hornet']], ['SHOTGUNS', ['breaker']]],
  [['RIFLES', ['ghost', 'thunder']]],
  [['SNIPER RIFLES', ['longbow']], ['MELEE', ['knife']]],
];

const COSMETICS = {
  frame: { name: 'AVATAR', tab: 'KHUNG', none: 'Avatar mặc định', shop: 'avatar' },
  nameColor: { name: 'HIỆU ỨNG TÊN', tab: 'HIỆU ỨNG', none: 'Tên mặc định', shop: 'nameColor' },
  nameplate: { name: 'BẢNG TÊN', tab: 'BẢNG TÊN', none: 'Bảng tên mặc định', shop: 'nameplate' },
};

const TIERS = {
  standard: { label: 'Mặc định', color: '#9aa7b4' },
  common: { label: 'Phổ thông', color: '#5a9fe2' },
  rare: { label: 'Hiếm', color: '#1fae93' },
  epic: { label: 'Sử thi', color: '#d1548d' },
  legendary: { label: 'Huyền thoại', color: '#f5955b' },
};

const ICON = {
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><path d="M21 12H4M11 5l-7 7 7 7"/></svg>',
  bag: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5V3h8v2h1.5A2.5 2.5 0 0 1 20 7.5V13h-6v-1.5h-4V13H4V7.5A2.5 2.5 0 0 1 6.5 5H8zm1.8 0h4.4v-.5H9.8V5zM4 14.5h6V16h4v-1.5h6V21H4v-6.5z"/></svg>',
  cart: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M2 3h3.3l.9 3H22l-2.6 9H8.2L4.1 4.8H2V3zm7 14.2a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm9 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4z"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8"><circle cx="10" cy="10" r="6.5"/><path d="M15 15l6 6"/></svg>',
  filter: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h10M17 6h4M3 12h3M10 12h11M3 18h10M17 18h4M15 3.5v5M8 9.5v5M15 15.5v5"/></svg>',
  shuffle: '<svg viewBox="0 0 48 32" fill="none" stroke="currentColor" stroke-width="3.6"><path d="M2 16c0-5 3-8 7-8 9 0 13 16 23 16h10M2 16c0 5 3 8 7 8 3.5 0 6-2.5 8.5-5.5M23 12.5C26 9.5 29 8 32 8h10M37 2.5L43 8l-6 5.5M37 18.5l6 5.5-6 5.5"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.6"><path d="M3 13l6 6L21 5"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 1.8l3.1 6.9 7.4.8-5.5 5 1.5 7.4L12 18.1l-6.5 3.8L7 14.5l-5.5-5 7.4-.8z"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 10V7a5 5 0 0 1 10 0v3h2v11H5V10h2zm2.2 0h5.6V7a2.8 2.8 0 0 0-5.6 0v3z"/></svg>',
};

let root = null;
let actions = { onBack() {}, onPlay() {}, onShop() {} };
let viewer = null;
let view = { kind: 'home' }; // home | weapon {weaponId} | cosmetic {slot}
let selectedId = null; // skin đang xem (null = mặc định)
let query = '';
let showLocked = true; // mặc định hiện cả skin chưa sở hữu (chỉ xem, không trang bị)
let busy = false;
let toastTimer = null;
let shownKey = '';
let shownSig = '';
let shownList = '';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const vnd = (n) => Math.max(0, Math.floor(Number(n) || 0)).toLocaleString('en-US');
const plain = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
const ownedIds = (acc) => new Set(Array.isArray(acc?.inventory) ? acc.inventory : []);

function tierIcon(rarity) {
  const t = TIERS[rarity] || TIERS.common;
  const shape = {
    standard: '<circle cx="12" cy="12" r="8.5"/>',
    common: '<path d="M12 2l10 10-10 10L2 12z"/>',
    rare: '<path d="M4 4h16v16H4z"/>',
    epic: '<path d="M12 2.5L22 20H2z"/>',
    legendary: '<path d="M7 3h10l5 9-10 9.5L2 12z"/>',
  }[rarity] || '';
  return `<svg class="vi-tier" viewBox="0 0 24 24" fill="${t.color}33" stroke="${t.color}" stroke-width="2.6" stroke-linejoin="round" role="img" aria-label="${t.label}">${shape}<circle cx="12" cy="12" r="2.6" fill="${t.color}" stroke="none"/></svg>`;
}

// ------------------------------------------------ Yêu thích và đổi skin ngẫu nhiên
// Lưu theo tài khoản, ngay trên máy này.
let prefs = { fav: [], shuffle: {} };
let prefsKey = '';
let rolled = {}; // slot -> skin bốc được cho lần vào trận này

function loadPrefs(acc) {
  const key = `ub2am_inventory_${acc?.id ?? 'guest'}`;
  if (key === prefsKey) return;
  prefsKey = key;
  rolled = {};
  prefs = { fav: [], shuffle: {} };
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '{}');
    if (Array.isArray(saved.fav)) prefs.fav = saved.fav;
    if (saved.shuffle && typeof saved.shuffle === 'object') prefs.shuffle = saved.shuffle;
  } catch (_) {}
}

function savePrefs() {
  try { localStorage.setItem(prefsKey, JSON.stringify(prefs)); } catch (_) {}
}

function shufflePool(slot, acc) {
  const owned = ownedIds(acc);
  const mine = getCatalog().items.filter((it) => it.slot === slot && owned.has(it.id)).map((it) => it.id);
  const fav = mine.filter((id) => prefs.fav.includes(id));
  return fav.length > 1 ? fav : mine;
}

// Gọi mỗi lần vào chế độ VALORANT: súng nào bật "Ngẫu nhiên" thì bốc skin mới
export function rollShuffledSkins() {
  const acc = getAccount();
  loadPrefs(acc);
  const before = rolled;
  rolled = {};
  for (const slot of Object.keys(prefs.shuffle)) {
    const pool = shufflePool(slot, acc);
    const fresh = pool.filter((id) => id !== before[slot]);
    const from = fresh.length ? fresh : pool;
    if (prefs.shuffle[slot] && from.length) rolled[slot] = from[Math.floor(Math.random() * from.length)];
  }
}

// Skin dùng trong trận: skin đang trang bị, trừ súng đang bật "Ngẫu nhiên"
export function getMatchSkins() {
  const equipped = getAccount()?.equipped || {};
  return Object.keys(rolled).length ? { ...equipped, ...rolled } : equipped;
}

// ------------------------------------------------------------------ Dữ liệu màn chi tiết
function currentSlot() {
  return view.kind === 'weapon' ? WEAPONS[view.weaponId].slot || null : view.slot || null;
}

function entries(acc) {
  const slot = currentSlot();
  const owned = ownedIds(acc);
  const items = slot ? getCatalog().items.filter((it) => it.slot === slot) : [];
  const base = view.kind === 'weapon'
    ? { id: null, name: `Standard ${WEAPONS[view.weaponId].name}`, rarity: 'standard', desc: WEAPONS[view.weaponId].desc, owned: true }
    : { id: null, name: COSMETICS[slot].none, rarity: 'standard', desc: 'Không dùng hiệu ứng.', owned: true };
  const list = [base, ...items.map((it) => ({ ...it, owned: owned.has(it.id), fav: prefs.fav.includes(it.id) }))];
  const rank = (e) => (e.id === null ? 0 : e.owned ? (e.fav ? 1 : 2) : 3);
  return list.map((e, i) => [e, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([e]) => e);
}

function equippedId(slot, acc) {
  const id = slot ? acc?.equipped?.[slot] : null;
  return id && ownedIds(acc).has(id) ? id : null;
}

// ------------------------------------------------------------------ Khung chung
function buildShell() {
  root.innerHTML = `
    <div class="vi-backdrop" aria-hidden="true"></div>
    <header class="vi-top">
      <button type="button" class="vi-back" data-vi="back">${ICON.back}<span class="vi-crumb"></span></button>
      <div class="vi-wallet"><span class="vi-count" title="Skin súng đã sở hữu"></span><span class="vi-money" title="Số dư"></span></div>
    </header>
    <main class="vi-body"></main>
    <p class="vi-toast" role="status" aria-live="polite"></p>`;
}

function toast(text, isError = false) {
  const el = root.querySelector('.vi-toast');
  el.textContent = text;
  el.className = `vi-toast is-on${isError ? ' is-error' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-on'), 2600);
}

function fillThumbs(scope) {
  scope.querySelectorAll('img[data-gun]').forEach((img) => {
    const { gun, skin, kind } = img.dataset;
    img.removeAttribute('data-gun');
    gunThumb(gun, skin || null, kind).then((url) => {
      if (!url) return;
      img.src = url;
      img.classList.add('is-ready');
    });
  });
}

const gunImg = (weaponId, skinId, kind) => `<img class="vi-gun-img" data-gun="${weaponId}" data-skin="${esc(skinId || '')}" data-kind="${kind}" alt="" draggable="false">`;

// ------------------------------------------------------------------ Màn COLLECTION
function weaponTile(weaponId, acc) {
  const w = WEAPONS[weaponId];
  const { items, byId } = getCatalog();
  const owned = ownedIds(acc);
  const eq = equippedId(w.slot, acc);
  const skins = w.slot ? items.filter((it) => it.slot === w.slot) : [];
  const shuffled = !!(w.slot && prefs.shuffle[w.slot]);
  const dots = [null, ...skins.map((s) => s.id)]
    .map((id) => `<i class="${id === null || owned.has(id) ? 'on' : ''}${id === eq ? ' cur' : ''}"></i>`).join('');
  const skinName = shuffled ? 'Ngẫu nhiên' : eq ? byId[eq].name.replace(/ (Vandal|Phantom)$/i, '') : '';
  return `
    <button type="button" class="vi-tile" data-weapon="${weaponId}" style="--ac:${esc(eq ? byId[eq].accent : '#8fa3b5')}" aria-label="${esc(w.name)}: chọn skin">
      ${gunImg(weaponId, eq, 'side')}
      <span class="vi-tile-name">${esc(w.name)}</span>
      <span class="vi-dots" aria-hidden="true">${dots}</span>
      <span class="vi-tile-skin">${esc(skinName)}</span>
    </button>`;
}

function playerCard(acc, equipped, big = false) {
  const name = acc?.displayName || acc?.username || 'Player';
  const c = getCosmeticClasses(equipped);
  return `
    <div class="vi-card${big ? ' is-big' : ''}">
      <svg class="vi-card-art" viewBox="0 0 200 330" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <path d="M0 0h200v70L100 150 0 70z" fill="#17364a"/><path d="M0 95l100 80 100-80v60L100 235 0 155z" fill="#0f2738"/>
        <path d="M0 180l100 80 100-80v150H0z" fill="#0b1c29"/><path d="M0 70l100 80 100-80M0 155l100 80 100-80" fill="none" stroke="#2f6d86" stroke-width="1.5"/>
      </svg>
      <span class="vi-card-tag">UB-2AM</span>
      <span class="vi-avatar ${esc(c.frameClass)}">${esc(name.charAt(0).toUpperCase())}</span>
      <span class="vi-plate ${c.plateClass ? `has-nameplate ${esc(c.plateClass)}` : ''}"><b class="${esc(c.nameClass)}">${esc(name)}</b></span>
    </div>`;
}

function renderHome(body, acc) {
  const { byId } = getCatalog();
  const label = (slot) => byId[acc?.equipped?.[slot]]?.name || 'Mặc định';
  const group = ([title, ids]) => `<section class="vi-group"><h3>${title}</h3>${ids.map((id) => weaponTile(id, acc)).join('')}</section>`;
  body.innerHTML = `
    <div class="vi-home">
      ${COLUMNS.map((groups) => `<div class="vi-col">${groups.map(group).join('')}</div>`).join('')}
      <div class="vi-col vi-col-card">
        <section class="vi-group"><h3>PLAYER CARD</h3>
          <button type="button" class="vi-card-btn" data-cosmetic="frame" aria-label="Chọn khung avatar">${playerCard(acc, acc?.equipped)}</button>
        </section>
        <section class="vi-group vi-mini">
          <button type="button" data-cosmetic="nameColor"><b>HIỆU ỨNG TÊN</b><span>${esc(label('nameColor'))}</span></button>
          <button type="button" data-cosmetic="nameplate"><b>BẢNG TÊN</b><span>${esc(label('nameplate'))}</span></button>
        </section>
      </div>
    </div>`;
  fillThumbs(body);
}

// ------------------------------------------------------------------ Màn chọn skin
function buildDetail(body) {
  shownList = '';
  const isGun = view.kind === 'weapon';
  body.innerHTML = `
    <div class="vi-detail">
      <aside class="vi-side">
        <div class="vi-tabs"><span class="is-active">${isGun ? 'SKINS' : COSMETICS[view.slot].tab}</span><em class="vi-owned"></em></div>
        <div class="vi-find">
          <label>${ICON.search}<input type="search" placeholder="Search" aria-label="Tìm skin" autocomplete="off" spellcheck="false"></label>
          <button type="button" data-vi="filter" title="Ẩn/hiện skin chưa sở hữu" aria-label="Ẩn/hiện skin chưa sở hữu" aria-pressed="false">${ICON.filter}</button>
        </div>
        <div class="vi-grid"></div>
        <p class="vi-hidden-note"></p>
      </aside>
      <section class="vi-stage">
        <div class="vi-title"></div>
        <div class="vi-model"></div>
        <div class="vi-info"></div>
        <div class="vi-act"></div>
      </section>
    </div>`;
  const input = body.querySelector('input');
  input.value = query;
  input.addEventListener('input', () => { query = input.value; renderList(getAccount()); });
  if (isGun) {
    viewer = viewer || new GunViewer();
    body.querySelector('.vi-model').append(viewer.canvas);
  }
}

function cosmeticSample(entry, acc) {
  const eq = { ...(acc?.equipped || {}), [view.slot]: entry.id };
  const c = getCosmeticClasses(eq);
  const letter = esc((acc?.displayName || 'P').charAt(0).toUpperCase());
  if (view.slot === 'frame') return `<span class="vi-avatar ${esc(c.frameClass)}">${letter}</span>`;
  if (view.slot === 'nameColor') return `<b class="vi-name-sample ${esc(c.nameClass)}">${esc(acc?.displayName || 'Player')}</b>`;
  return `<span class="vi-plate ${c.plateClass ? `has-nameplate ${esc(c.plateClass)}` : ''}"><b>${letter}</b></span>`;
}

function renderList(acc) {
  // Chỉ đổi skin đang xem: đánh dấu lại ô, không dựng lại cả danh sách
  const sig = JSON.stringify([view, query, showLocked, acc?.inventory, acc?.equipped, prefs]);
  if (sig === shownList) {
    root.querySelectorAll('[data-skin-id]').forEach((el) => {
      const on = (el.dataset.skinId || null) === selectedId;
      el.classList.toggle('is-selected', on);
      el.setAttribute('aria-pressed', String(on));
    });
    return;
  }
  shownList = sig;
  const slot = currentSlot();
  const all = entries(acc);
  const eq = equippedId(slot, acc);
  const isGun = view.kind === 'weapon';
  const shuffled = isGun && !!prefs.shuffle[slot];
  const locked = all.filter((e) => !e.owned).length;
  const q = plain(query.trim());
  const list = all.filter((e) => (e.owned || showLocked) && (!q || plain(e.name).includes(q)));
  const canShuffle = isGun && slot && all.length - locked > 2;

  const shuffleTile = canShuffle && !q ? `
    <button type="button" class="vi-skin vi-shuffle${shuffled ? ' is-equipped' : ''}" data-vi="shuffle" aria-pressed="${shuffled}" title="Mỗi lần vào VALORANT dùng một skin ngẫu nhiên trong số skin bạn có (ưu tiên skin gắn sao)">
      ${ICON.shuffle}${shuffled ? `<i class="vi-check">${ICON.check}</i>` : ''}
    </button>` : '';

  const grid = root.querySelector('.vi-grid');
  const scroll = grid.scrollTop;
  grid.innerHTML = shuffleTile + list.map((e) => `
    <button type="button" class="vi-skin${e.id === selectedId ? ' is-selected' : ''}${e.owned ? '' : ' is-locked'}" data-skin-id="${esc(e.id || '')}"
      style="--ac:${esc(e.accent || TIERS[e.rarity]?.color || '#8fa3b5')}" title="${esc(e.name)}" aria-pressed="${e.id === selectedId}">
      ${isGun ? gunImg(view.weaponId, e.id, 'angle') : cosmeticSample(e, acc)}
      ${e.owned && e.id === eq && !shuffled ? `<i class="vi-check">${ICON.check}</i>` : ''}
      ${e.fav && e.owned ? `<i class="vi-fav">${ICON.star}</i>` : ''}
      ${e.owned ? '' : `<i class="vi-lock">${ICON.lock}</i>`}
    </button>`).join('') || '';
  if (!grid.innerHTML) grid.innerHTML = '<p class="vi-empty">Không có skin nào khớp.</p>';
  grid.scrollTop = scroll;
  fillThumbs(grid);

  root.querySelector('.vi-owned').textContent = all.length > 1 ? `${all.length - 1 - locked}/${all.length - 1}` : '';
  const filterBtn = root.querySelector('[data-vi="filter"]');
  filterBtn.setAttribute('aria-pressed', String(showLocked));
  filterBtn.disabled = !locked;
  root.querySelector('.vi-hidden-note').textContent = locked && !showLocked
    ? `Đang ẩn ${locked} ${isGun ? 'skin' : 'món'} chưa sở hữu.`
    : all.length === 1 ? 'Súng này chưa có skin.' : '';
}

function renderStage(acc) {
  const slot = currentSlot();
  const e = entries(acc).find((x) => x.id === selectedId) || entries(acc)[0];
  const isGun = view.kind === 'weapon';
  const shuffled = isGun && !!prefs.shuffle[slot];
  const isEq = e.id === equippedId(slot, acc) && !shuffled;
  const tier = TIERS[e.rarity] || TIERS.common;
  const theCase = isGun ? getCatalog().casesById[WEAPONS[view.weaponId].caseId] : null;

  root.style.setProperty('--ac', e.accent || tier.color);
  root.querySelector('.vi-title').innerHTML = `${tierIcon(e.rarity)}<h2>${esc(e.name)}</h2>`;
  root.querySelector('.vi-info').innerHTML = `
    <h4>TIER</h4><p class="vi-tier-name" style="color:${tier.color}">${tier.label}</p>
    <h4>THÔNG TIN</h4><p>${esc(e.desc)}</p>`;

  const favBtn = e.id && e.owned
    ? `<button type="button" class="vi-star${e.fav ? ' is-on' : ''}" data-vi="fav" aria-pressed="${!!e.fav}" title="${e.fav ? 'Bỏ yêu thích' : 'Yêu thích'}" aria-label="Yêu thích">${ICON.star}</button>`
    : '';
  let main;
  if (!e.owned) {
    const price = isGun ? theCase?.price : e.price;
    const text = isGun ? `MỞ ${String(theCase?.name || 'HÒM SÚNG').toUpperCase()}` : 'MUA Ở SHOP';
    main = `<button type="button" class="vi-equip is-shop" data-vi="get"><span>${esc(text)}</span><small>${vnd(price)} VNĐ</small></button>`;
  } else if (isEq) {
    main = '<button type="button" class="vi-equip" disabled><span>EQUIPPED</span></button>';
  } else {
    main = `<button type="button" class="vi-equip" data-vi="equip" ${busy ? 'disabled' : ''}><span>EQUIP</span></button>`;
  }
  root.querySelector('.vi-act').innerHTML = favBtn + main;

  if (isGun) {
    viewer.show(view.weaponId, e.id);
    viewer.start();
  } else {
    root.querySelector('.vi-model').innerHTML = playerCard(acc, { ...(acc?.equipped || {}), [slot]: e.id }, true);
  }
}

// ------------------------------------------------------------------ Vẽ lại
const isOpen = () => !!root?.classList.contains('active');

export function refreshInventoryUI(acc = getAccount()) {
  if (!root || !isOpen()) return;
  loadPrefs(acc);
  const { items, byId } = getCatalog();
  const body = root.querySelector('.vi-body');
  const guns = items.filter((it) => it.category === 'weaponSkin');
  const owned = ownedIds(acc);
  root.querySelector('.vi-count').textContent = `${guns.filter((it) => owned.has(it.id)).length}/${guns.length} SKIN`;
  root.querySelector('.vi-money').textContent = `${vnd(acc?.walletBalance)} VNĐ`;
  const title = view.kind === 'weapon' ? WEAPONS[view.weaponId].name : view.kind === 'cosmetic' ? COSMETICS[view.slot].name : '';
  root.querySelector('.vi-crumb').innerHTML = title ? `<b>${esc(title)}</b>` : 'BACK <i>/</i> <b>COLLECTION</b>';
  root.dataset.view = view.kind;

  const key = `${view.kind}:${view.weaponId || view.slot || ''}`;
  const sig = JSON.stringify([key, selectedId, showLocked, busy, acc?.id, acc?.displayName, acc?.inventory, acc?.equipped, prefs, items.length]);
  if (sig === shownSig && key === shownKey) return; // số dư đổi thì không cần vẽ lại cả màn
  const newView = key !== shownKey;
  shownSig = sig;
  shownKey = key;
  if (!Object.keys(byId).length) {
    body.innerHTML = '<p class="vi-empty">Đang tải kho đồ...</p>';
    shownKey = '';
    return;
  }
  if (view.kind === 'home') {
    root.style.removeProperty('--ac');
    renderHome(body, acc);
    return;
  }
  if (newView) buildDetail(body);
  renderList(acc);
  renderStage(acc);
}

function go(next) {
  view = next;
  query = '';
  showLocked = true;
  selectedId = view.kind === 'home' ? null : equippedId(currentSlot(), getAccount());
  refreshInventoryUI();
}

async function equipSelected() {
  const slot = currentSlot();
  if (!slot || busy) return;
  const id = selectedId;
  busy = true;
  refreshInventoryUI();
  const data = await equipCosmetic(slot, id);
  busy = false;
  if (data.ok) {
    if (prefs.shuffle[slot]) {
      delete prefs.shuffle[slot];
      delete rolled[slot];
      savePrefs();
    }
    toast(id ? `Đã trang bị ${getCatalog().byId[id].name}` : 'Đã chuyển về mặc định');
  } else {
    toast(data.error || 'Không thể trang bị.', true);
  }
  refreshInventoryUI();
}

function toggleShuffle() {
  const slot = currentSlot();
  if (prefs.shuffle[slot]) {
    delete prefs.shuffle[slot];
    delete rolled[slot];
    toast('Đã tắt skin ngẫu nhiên');
  } else {
    prefs.shuffle[slot] = true;
    toast('Mỗi lần vào VALORANT sẽ đổi một skin ngẫu nhiên');
  }
  savePrefs();
  refreshInventoryUI();
}

function toggleFavourite() {
  prefs.fav = prefs.fav.includes(selectedId) ? prefs.fav.filter((id) => id !== selectedId) : [...prefs.fav, selectedId];
  savePrefs();
  refreshInventoryUI();
}

function goBack() {
  if (view.kind === 'home') actions.onBack();
  else go({ kind: 'home' });
}

export async function openInventoryView() {
  shownKey = '';
  go({ kind: 'home' });
  await ensureShopCatalog();
  refreshInventoryUI();
}

export function initInventoryUI(handlers) {
  root = document.getElementById('home-view-inventory');
  if (!root) return;
  actions = { ...actions, ...handlers };
  buildShell();

  root.addEventListener('click', (e) => {
    const tile = e.target.closest('[data-weapon]');
    if (tile) return go({ kind: 'weapon', weaponId: tile.dataset.weapon });
    const cosmetic = e.target.closest('[data-cosmetic]');
    if (cosmetic) return go({ kind: 'cosmetic', slot: cosmetic.dataset.cosmetic });
    const skin = e.target.closest('[data-skin-id]');
    if (skin) {
      selectedId = skin.dataset.skinId || null;
      return refreshInventoryUI();
    }
    const btn = e.target.closest('[data-vi]');
    if (!btn || btn.disabled) return undefined;
    switch (btn.dataset.vi) {
      case 'back': return goBack();
      case 'get': return actions.onShop(view.kind === 'weapon' ? 'cases' : COSMETICS[view.slot].shop);
      case 'filter':
        showLocked = !showLocked;
        if (!showLocked && !entries(getAccount()).find((x) => x.id === selectedId)?.owned) selectedId = equippedId(currentSlot(), getAccount());
        return refreshInventoryUI();
      case 'shuffle': return toggleShuffle();
      case 'fav': return toggleFavourite();
      case 'equip': return equipSelected();
      default: return undefined;
    }
  });
  root.addEventListener('dblclick', (e) => {
    const skin = e.target.closest('[data-skin-id]');
    if (!skin || skin.classList.contains('is-locked')) return;
    if (selectedId !== equippedId(currentSlot(), getAccount()) || prefs.shuffle[currentSlot()]) equipSelected();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !isOpen() || !document.getElementById('screen-home').classList.contains('active')) return;
    if (document.querySelector('[role="dialog"]:not(.hidden)')) return;
    e.preventDefault();
    goBack();
  });
}
