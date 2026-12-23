// Cửa hàng vật phẩm UB-2AM: Hòm súng CS:GO (Vandal / Phantom), Avatar, Hiệu ứng tên, Hiệu ứng bảng tên.
// Kho đồ (INVENTORY) nằm ở inventory.js, dùng chung danh mục và hàm trang bị của file này.
import { getAccount, getAuthToken, setAccountFromServer } from './account.js';

const CATEGORY_LABELS = {
  all: 'Tất cả',
  cases: 'Hòm súng',
  avatar: 'Avatar',
  nameColor: 'Hiệu ứng tên',
  nameplate: 'Hiệu ứng bảng tên',
  weaponSkin: 'Skin súng',
};

const RARITY_LABELS = {
  common: 'Phổ thông',
  rare: 'Hiếm',
  epic: 'Sử thi',
  legendary: 'Huyền thoại',
};

const FRAME_CLASSES = ['frame-neon-cyan', 'frame-pink-heart', 'frame-gold-vip', 'frame-dragon-fire'];
const NAME_CLASSES = ['name-cyber-blue', 'name-pink-neon', 'name-gold-luxe', 'name-rainbow'];
const PLATE_CLASSES = [
  'plate-cyber-grid',
  'plate-sakura-breeze',
  'plate-aurora-nitro',
  'plate-gold-royale',
  'plate-dragon-ember',
];

const ID_TO_CLASS = {
  frame_neon_cyan: 'frame-neon-cyan',
  frame_pink_heart: 'frame-pink-heart',
  frame_gold_vip: 'frame-gold-vip',
  frame_dragon_fire: 'frame-dragon-fire',
  name_cyber_blue: 'name-cyber-blue',
  name_pink_neon: 'name-pink-neon',
  name_gold_luxe: 'name-gold-luxe',
  name_rainbow: 'name-rainbow',
  plate_cyber_grid: 'plate-cyber-grid',
  plate_sakura_breeze: 'plate-sakura-breeze',
  plate_aurora_nitro: 'plate-aurora-nitro',
  plate_gold_royale: 'plate-gold-royale',
  plate_dragon_ember: 'plate-dragon-ember',
};

let catalog = [];
let catalogById = {};
let casesList = [];
let casesById = {};
let catalogLoaded = false;
let activeCategory = 'all';
let busyItemId = null;
let noticeTimer = null;
let rollAudioCtx = null;
let rollAnimRaf = null;
let activeRollState = null;

const $ = (id) => document.getElementById(id);

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function formatVnd(amount) {
  return `${Math.max(0, Math.floor(Number(amount) || 0)).toLocaleString('en-US')} VNĐ`;
}

function gunSilhouetteSvg(weapon, accent = '#cbd5e1', extraClass = '') {
  const cls = `shop-gun-svg ${extraClass}`.trim();
  if (weapon === 'ghost') {
    // Phantom (silenced sleek rifle)
    return `<svg class="${cls}" viewBox="0 0 180 60" fill="none" aria-hidden="true">
      <path d="M12 24h36v8H12z" fill="rgba(15,23,42,.92)" stroke="${accent}" stroke-width="2"/>
      <path d="M48 20h66l12 4h38l4 10-16 8-12-8h-18l-8 20h-11l4-20H92l-6 18H75l4-18H48z" fill="rgba(15,23,42,.9)" stroke="${accent}" stroke-width="2.2" stroke-linejoin="round"/>
      <rect x="66" y="13" width="22" height="6" rx="2" fill="${accent}" fill-opacity=".85"/>
      <line x1="20" y1="28" x2="44" y2="28" stroke="${accent}" stroke-width="1.6" stroke-dasharray="4 3"/>
    </svg>`;
  }
  if (weapon === 'ranger') {
    // Classic sidearm
    return `<svg class="${cls}" viewBox="0 0 180 60" fill="none" aria-hidden="true">
      <path d="M46 18h76l6 8-6 6H98l-5 6h-10l4 16H71l-7-22H46z" fill="rgba(15,23,42,.9)" stroke="${accent}" stroke-width="2.2" stroke-linejoin="round"/>
      <rect x="54" y="21" width="54" height="4" rx="1.5" fill="${accent}" fill-opacity=".55"/>
    </svg>`;
  }
  if (weapon === 'magnum') {
    // Sheriff revolver
    return `<svg class="${cls}" viewBox="0 0 180 60" fill="none" aria-hidden="true">
      <path d="M32 20h54l10-3h24l8 7-5 7h-12l-6 22H88l5-19H72l-4-6H32z" fill="rgba(15,23,42,.9)" stroke="${accent}" stroke-width="2.2" stroke-linejoin="round"/>
      <circle cx="96" cy="27" r="7" fill="rgba(15,23,42,.95)" stroke="${accent}" stroke-width="2"/>
      <circle cx="96" cy="27" r="2.2" fill="${accent}"/>
    </svg>`;
  }
  if (weapon === 'hornet') {
    // Spectre SMG (silenced)
    return `<svg class="${cls}" viewBox="0 0 180 60" fill="none" aria-hidden="true">
      <path d="M18 23h30v7H18z" fill="rgba(15,23,42,.92)" stroke="${accent}" stroke-width="2"/>
      <path d="M48 19h66l14 4h28l-2 10h-22l-10-4h-12l-5 17H95l3-17H82l-3 22H68l3-22H48z" fill="rgba(15,23,42,.9)" stroke="${accent}" stroke-width="2.2" stroke-linejoin="round"/>
      <rect x="64" y="13" width="18" height="5" rx="1.5" fill="${accent}" fill-opacity=".8"/>
    </svg>`;
  }
  if (weapon === 'breaker') {
    // Judge shotgun with drum mag
    return `<svg class="${cls}" viewBox="0 0 180 60" fill="none" aria-hidden="true">
      <path d="M14 21h98l14 4h38l3 11-16 7-14-7h-22l-6 16H98l3-16H48l-10-4H14z" fill="rgba(15,23,42,.9)" stroke="${accent}" stroke-width="2.2" stroke-linejoin="round"/>
      <circle cx="78" cy="39" r="11" fill="rgba(15,23,42,.95)" stroke="${accent}" stroke-width="2.2"/>
      <circle cx="78" cy="39" r="3.5" fill="${accent}" fill-opacity=".85"/>
    </svg>`;
  }
  if (weapon === 'longbow') {
    // Operator heavy sniper
    return `<svg class="${cls}" viewBox="0 0 180 60" fill="none" aria-hidden="true">
      <path d="M6 25h62l8-3h44l16 4h36l2 11-18 8-14-8h-20l-6 17h-10l3-17H90l-4 13H74l3-13H6z" fill="rgba(15,23,42,.9)" stroke="${accent}" stroke-width="2.2" stroke-linejoin="round"/>
      <rect x="72" y="10" width="38" height="8" rx="3" fill="rgba(15,23,42,.95)" stroke="${accent}" stroke-width="2"/>
      <line x1="6" y1="22" x2="16" y2="22" stroke="${accent}" stroke-width="2"/>
    </svg>`;
  }
  if (weapon === 'knife') {
    // Tactical Melee Knife
    return `<svg class="${cls}" viewBox="0 0 180 60" fill="none" aria-hidden="true">
      <path d="M36 42L108 14l36-4-24 22-48 16-24 5-12-11z" fill="rgba(15,23,42,.9)" stroke="${accent}" stroke-width="2.3" stroke-linejoin="round"/>
      <line x1="72" y1="36" x2="128" y2="16" stroke="${accent}" stroke-width="1.6" stroke-opacity=".85"/>
    </svg>`;
  }
  // Vandal (thunder — curved banana mag + muzzle brake)
  return `<svg class="${cls}" viewBox="0 0 180 60" fill="none" aria-hidden="true">
    <path d="M10 23l14-2 6 3h22l6-4h58l14 4h36l2 12-16 8-14-9h-18l-7 19h-10l3-19H94l-12 22-11-3 9-19H52l-10-4H24l-14 3z" fill="rgba(15,23,42,.9)" stroke="${accent}" stroke-width="2.2" stroke-linejoin="round"/>
    <circle cx="88" cy="28" r="5" fill="${accent}" fill-opacity=".9"/>
    <rect x="70" y="13" width="20" height="6" rx="2" fill="${accent}" fill-opacity=".85"/>
  </svg>`;
}

function playRollTick(pitch = 720, vol = 0.06) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!rollAudioCtx) rollAudioCtx = new AC();
    if (rollAudioCtx.state === 'suspended') rollAudioCtx.resume();
    const t = rollAudioCtx.currentTime;
    const osc = rollAudioCtx.createOscillator();
    const g = rollAudioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitch, t);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.45, t + 0.032);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.036);
    osc.connect(g);
    g.connect(rollAudioCtx.destination);
    osc.start(t);
    osc.stop(t + 0.04);
  } catch (_) {}
}

function playRollWin(rarity = 'rare') {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!rollAudioCtx) rollAudioCtx = new AC();
    if (rollAudioCtx.state === 'suspended') rollAudioCtx.resume();
    const notes = rarity === 'legendary'
      ? [523.25, 659.25, 783.99, 1046.5]
      : rarity === 'epic'
        ? [440, 554.37, 659.25, 880]
        : [392, 523.25, 659.25];
    notes.forEach((f, idx) => {
      const t = rollAudioCtx.currentTime + idx * 0.085;
      const osc = rollAudioCtx.createOscillator();
      const g = rollAudioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.09, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
      osc.connect(g);
      g.connect(rollAudioCtx.destination);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  } catch (_) {}
}

export function getCosmeticClasses(equipped) {
  const eq = equipped || {};
  const resolve = (id) => catalogById[id]?.styleClass || ID_TO_CLASS[id] || '';
  return {
    frameClass: resolve(eq.frame),
    nameClass: resolve(eq.nameColor),
    plateClass: resolve(eq.nameplate),
  };
}

async function shopApi(path, body, method = 'POST') {
  const token = getAuthToken();
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch (_) {
    return { ok: false, error: 'Không kết nối được tới server.' };
  }
  let data = {};
  try { data = await res.json(); } catch (_) {}
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || `Lỗi server (${res.status}).` };
  }
  return data;
}

export async function ensureShopCatalog() {
  if (catalogLoaded && catalog.length) return catalog;
  const data = await shopApi('/api/shop/catalog', null, 'GET');
  if (data.ok && Array.isArray(data.items)) {
    catalog = data.items;
    catalogById = Object.fromEntries(catalog.map((item) => [item.id, item]));
    casesList = Array.isArray(data.cases) ? data.cases : [];
    casesById = Object.fromEntries(casesList.map((c) => [c.id, c]));
    catalogLoaded = true;
    applyCosmeticsToLobby(getAccount());
  }
  return catalog;
}

export function getCatalog() {
  return { items: catalog, byId: catalogById, cases: casesList, casesById };
}

// Trang bị (itemId = null: trả về mặc định). Kho đồ và cửa hàng cùng cập nhật qua onAccountChange.
export async function equipCosmetic(slot, itemId) {
  const data = await shopApi('/api/shop/equip', { slot, itemId });
  if (data.ok) setAccountFromServer(data.account);
  return data;
}

function showShopNotice(text, kind = 'info') {
  const el = $('shop-notice');
  if (!el) return;
  el.textContent = text;
  el.className = `shop-notice ${kind}`;
  clearTimeout(noticeTimer);
  if (text) {
    noticeTimer = setTimeout(() => {
      if (el.textContent === text) {
        el.textContent = '';
        el.className = 'shop-notice';
      }
    }, 4200);
  }
}

export function applyCosmeticsToLobby(acc) {
  const { frameClass, nameClass, plateClass } = getCosmeticClasses(acc?.equipped);

  [$('topbar-avatar'), $('play-avatar-letter'), $('shop-preview-avatar')].forEach((avatarEl) => {
    if (!avatarEl) return;
    avatarEl.classList.remove(...FRAME_CLASSES);
    if (frameClass) avatarEl.classList.add(frameClass);
  });

  [$('home-player-badge'), $('shop-preview-name')].forEach((nameEl) => {
    if (!nameEl) return;
    nameEl.classList.remove(...NAME_CLASSES);
    if (nameClass) nameEl.classList.add(nameClass);
  });

  [$('shop-preview-plate'), $('home-player-chip')].forEach((plateEl) => {
    if (!plateEl) return;
    plateEl.classList.remove(...PLATE_CLASSES, 'has-nameplate');
    if (plateClass) plateEl.classList.add('has-nameplate', plateClass);
  });
}

function renderPreview(acc) {
  const name = acc?.displayName || acc?.username || 'Player';
  const avatar = $('shop-preview-avatar');
  const nameEl = $('shop-preview-name');
  if (avatar) avatar.textContent = name.charAt(0).toUpperCase();
  if (nameEl) nameEl.textContent = name;
  applyCosmeticsToLobby(acc);
}

const RARITY_RANK = { common: 0, rare: 1, epic: 2, legendary: 3 };

// 2 skin xịn nhất trong hòm: độ hiếm cao nhất trước, cùng độ hiếm thì tỉ lệ rơi thấp hơn trước
function topCaseSkins(c, n = 2) {
  return (c.drops || [])
    .map((d) => ({ it: catalogById[d.itemId], w: Number(d.weight) || 1 }))
    .filter((x) => x.it && x.it.weapon)
    .sort((a, b) => (RARITY_RANK[b.it.rarity] || 0) - (RARITY_RANK[a.it.rarity] || 0) || a.w - b.w)
    .slice(0, n)
    .map((x) => x.it);
}

function renderCaseCard(c, acc, balance, ownedSet) {
  const drops = Array.isArray(c.drops) ? c.drops : [];
  const totalW = drops.reduce((s, d) => s + (Number(d.weight) || 1), 0) || 1;
  const ownedCount = drops.filter((d) => ownedSet.has(d.itemId)).length;
  const canAfford = !!acc && balance >= c.price;
  const isBusy = busyItemId === c.id;

  const dropChips = drops.map((d) => {
    const it = catalogById[d.itemId];
    if (!it) return '';
    const pct = Math.round(((Number(d.weight) || 1) / totalW) * 100);
    const has = ownedSet.has(it.id);
    return `<span class="case-drop-chip rarity-${escapeHtml(it.rarity)} ${has ? 'owned' : ''}" style="--skin-ac:${escapeHtml(it.accent || '#38bdf8')}">
      <i></i>${escapeHtml(it.name.replace(/ (Vandal|Phantom)$/, ''))} <b>${pct}%</b>${has ? ' ✓' : ''}
    </span>`;
  }).join('');

  let btnHtml = '';
  if (!acc) {
    btnHtml = `<button type="button" class="shop-action-btn locked" disabled>Cần đăng nhập</button>`;
  } else if (canAfford) {
    btnHtml = `<button type="button" class="shop-action-btn case-open-btn" data-shop-action="open-case" data-case-id="${escapeHtml(c.id)}" ${isBusy ? 'disabled' : ''}>${isBusy ? 'Đang mở...' : '🎰 Mở hòm'}</button>`;
  } else {
    btnHtml = `<button type="button" class="shop-action-btn locked" disabled>Không đủ VNĐ</button>`;
  }

  return `
    <article class="shop-card shop-case-card" style="--case-ac:${escapeHtml(c.accent || '#ff4655')}">
      <div class="shop-card-top">
        <span class="shop-rarity-pill legendary">HÒM CS:GO</span>
        <span class="shop-cat-pill">${ownedCount}/${drops.length} skin</span>
      </div>
      <div class="case-visual" aria-hidden="true">
        <div class="case-crate-glow"></div>
        ${(() => {
          const top = topCaseSkins(c);
          if (!top.length) return gunSilhouetteSvg(c.weapon, c.accent || '#ff4655');
          return `<div class="case-showcase${top.length > 1 ? ' is-cycling' : ''}">${top.map((it, i) => `
            <div class="case-show-slide case-tile-art" style="--slide:${i}" title="${escapeHtml(it.name)}">${caseSkinArt(it)}<span class="case-show-name">${escapeHtml(it.name)}</span></div>`).join('')}
          </div>`;
        })()}
        <span class="case-weapon-badge">${escapeHtml(c.weaponLabel || '')}</span>
      </div>
      <div class="shop-card-body">
        <h3>${escapeHtml(c.name)}</h3>
        <p>${escapeHtml(c.desc)}</p>
        <div class="case-drops-list">${dropChips}</div>
      </div>
      <div class="shop-card-footer">
        <div class="shop-price ${canAfford ? 'affordable' : 'short'}">
          <span>${formatVnd(c.price)}</span>
        </div>
        ${btnHtml}
      </div>
    </article>
  `;
}

function renderStandardCard(item, acc, balance, ownedSet, equipped, previewName, previewLetter) {
  const owned = ownedSet.has(item.id);
  const isEquipped = owned && equipped[item.slot] === item.id;
  const canAfford = !!acc && balance >= item.price;
  const isBusy = busyItemId === item.id;
  const rarity = item.rarity || 'common';
  const rarityLabel = RARITY_LABELS[rarity] || 'Phổ thông';
  const catLabel = item.weaponLabel ? `Skin ${item.weaponLabel}` : (CATEGORY_LABELS[item.category] || item.category);

  let actionHtml = '';
  if (owned) {
    actionHtml = isEquipped
      ? `<button type="button" class="shop-action-btn equipped" data-shop-action="unequip" data-item-id="${escapeHtml(item.id)}" data-slot="${escapeHtml(item.slot)}" ${isBusy ? 'disabled' : ''}>Đang trang bị ✓</button>`
      : `<button type="button" class="shop-action-btn equip" data-shop-action="equip" data-item-id="${escapeHtml(item.id)}" data-slot="${escapeHtml(item.slot)}" ${isBusy ? 'disabled' : ''}>Trang bị</button>`;
  } else if (item.caseOnly) {
    actionHtml = `<button type="button" class="shop-action-btn locked" disabled>Chỉ có trong Hòm</button>`;
  } else if (!acc) {
    actionHtml = `<button type="button" class="shop-action-btn locked" disabled>Cần đăng nhập</button>`;
  } else if (canAfford) {
    actionHtml = `<button type="button" class="shop-action-btn buy" data-shop-action="buy" data-item-id="${escapeHtml(item.id)}" ${isBusy ? 'disabled' : ''}>${isBusy ? 'Đang mua...' : 'Mua ngay'}</button>`;
  } else {
    actionHtml = `<button type="button" class="shop-action-btn locked" disabled>Không đủ VNĐ</button>`;
  }

  let visualHtml = '';
  if (item.category === 'weaponSkin') {
    visualHtml = `
      <div class="shop-card-skin-preview" style="background:${escapeHtml(item.bg || 'linear-gradient(135deg,#1e293b,#0f172a)')};--skin-ac:${escapeHtml(item.accent || '#38bdf8')}" aria-hidden="true">
        ${gunSilhouetteSvg(item.weapon, item.accent || '#38bdf8')}
      </div>
    `;
  } else if (item.category === 'nameplate') {
    visualHtml = `
      <div class="shop-card-plate-preview has-nameplate ${escapeHtml(item.styleClass || '')}" aria-hidden="true">
        <span class="shop-mini-av">${previewLetter}</span>
        <span class="shop-mini-name">${previewName}</span>
        <span class="shop-mini-pill">Bạn</span>
      </div>
    `;
  } else if (item.category === 'nameColor') {
    visualHtml = `
      <div class="shop-card-name-preview" aria-hidden="true">
        <span class="${escapeHtml(item.styleClass || '')}">${previewName}</span>
      </div>
    `;
  } else {
    visualHtml = `
      <div class="shop-card-emblem ${escapeHtml(item.styleClass || '')}" aria-hidden="true">
        <span>${previewLetter}</span>
      </div>
    `;
  }

  return `
    <article class="shop-card rarity-${escapeHtml(rarity)} ${owned ? 'is-owned' : ''} ${isEquipped ? 'is-equipped' : ''}">
      <div class="shop-card-top">
        <span class="shop-rarity-pill ${escapeHtml(rarity)}">${escapeHtml(rarityLabel)}</span>
        <span class="shop-cat-pill">${escapeHtml(catLabel)}</span>
      </div>
      ${visualHtml}
      <div class="shop-card-body">
        <h3>${escapeHtml(item.name)}</h3>
        <p>${escapeHtml(item.desc)}</p>
      </div>
      <div class="shop-card-footer">
        <div class="shop-price ${owned ? 'owned' : (canAfford ? 'affordable' : 'short')}">
          ${owned ? '<span class="owned-tag">Đã sở hữu</span>' : (item.caseOnly ? '<span class="case-only-tag">Mở hòm</span>' : `<span>${formatVnd(item.price)}</span>`)}
        </div>
        ${actionHtml}
      </div>
    </article>
  `;
}

export function refreshShopUI(acc = getAccount()) {
  const balance = Math.max(0, Math.floor(Number(acc?.walletBalance) || 0));
  const inventory = Array.isArray(acc?.inventory) ? acc.inventory : [];
  const equipped = acc?.equipped || {};

  const balEl = $('shop-wallet-balance');
  if (balEl) balEl.textContent = acc ? formatVnd(balance) : '— VNĐ';

  const ownedInCatalog = catalog.length
    ? inventory.filter((id) => !!catalogById[id]).length
    : inventory.length;
  const ownedEl = $('shop-owned-count');
  if (ownedEl) ownedEl.textContent = `${ownedInCatalog}/${catalog.length || 0} đã sở hữu`;

  renderPreview(acc);

  const tabsWrap = $('shop-tabs');
  if (tabsWrap) {
    tabsWrap.querySelectorAll('.shop-tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.category === activeCategory);
    });
  }

  const grid = $('shop-grid');
  if (!grid) return;

  if (!catalog.length) {
    grid.innerHTML = '<div class="shop-empty">Đang tải danh mục vật phẩm...</div>';
    return;
  }

  const ownedSet = new Set(inventory);
  const previewName = escapeHtml(acc?.displayName || acc?.username || 'Player');
  const previewLetter = escapeHtml((acc?.displayName || acc?.username || 'P').charAt(0).toUpperCase());

  let cardsHtml = '';

  if (activeCategory === 'cases') {
    cardsHtml += casesList.map((c) => renderCaseCard(c, acc, balance, ownedSet)).join('');
  } else {
    if (activeCategory === 'all') {
      cardsHtml += casesList.map((c) => renderCaseCard(c, acc, balance, ownedSet)).join('');
    }
    const filtered = catalog.filter((item) => {
      if (activeCategory === 'all') return !item.caseOnly;
      return item.category === activeCategory;
    });
    cardsHtml += filtered.map((item) => renderStandardCard(item, acc, balance, ownedSet, equipped, previewName, previewLetter)).join('');
  }

  if (!cardsHtml) {
    grid.innerHTML = '<div class="shop-empty">Chưa có vật phẩm trong mục này.</div>';
    return;
  }

  grid.innerHTML = cardsHtml;
  fillCaseThumbs(grid);
}

// ============================================================================
// CS:GO-STYLE CASE ROULETTE MODAL
// ============================================================================
function ensureRollModal() {
  let modal = $('case-roll-modal');
  if (modal) return modal;
  modal = document.createElement('div');
  modal.id = 'case-roll-modal';
  modal.className = 'case-roll-modal hidden';
  modal.innerHTML = `
    <div class="case-roll-dialog">
      <div class="case-roll-head">
        <div>
          <span class="case-roll-tag">MỞ HÒM SÚNG • CS:GO ROULETTE</span>
          <h3 id="case-roll-title">Hòm Vandal</h3>
        </div>
        <button type="button" class="case-roll-close" data-roll-action="close" aria-label="Đóng">✕</button>
      </div>
      <div class="case-reel-viewport">
        <div class="case-reel-needle" aria-hidden="true"></div>
        <div class="case-reel-fade-l" aria-hidden="true"></div>
        <div class="case-reel-fade-r" aria-hidden="true"></div>
        <div id="case-reel-track" class="case-reel-track"></div>
      </div>
      <div id="case-roll-result" class="case-roll-result hidden"></div>
      <div class="case-roll-actions">
        <button type="button" id="case-roll-equip-btn" class="shop-action-btn equip hidden" data-roll-action="equip">Trang bị ngay</button>
        <button type="button" id="case-roll-again-btn" class="shop-action-btn case-open-btn hidden" data-roll-action="again">🎰 Mở tiếp</button>
        <button type="button" id="case-roll-close-btn" class="shop-action-btn locked" data-roll-action="close">Đóng</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  modal.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-roll-action]');
    if (!btn || btn.disabled) return;
    const act = btn.dataset.rollAction;
    if (act === 'close') {
      if (activeRollState?.spinning) return;
      closeRollModal();
    } else if (act === 'equip' && activeRollState?.wonItem) {
      const it = activeRollState.wonItem;
      handleEquip(it.slot, it.id).then(() => {
        const eqBtn = $('case-roll-equip-btn');
        if (eqBtn) {
          eqBtn.textContent = 'Đang trang bị ✓';
          eqBtn.disabled = true;
        }
      });
    } else if (act === 'again' && activeRollState?.caseId) {
      const cid = activeRollState.caseId;
      handleOpenCase(cid);
    }
  });
  return modal;
}

function closeRollModal() {
  cancelAnimationFrame(rollAnimRaf);
  const modal = $('case-roll-modal');
  if (modal) modal.classList.add('hidden');
  activeRollState = null;
}

// Ảnh skin súng thật (mô hình 3D chụp lại, giống ô trong Kho đồ) cho ô quay hòm.
// gunShowcase kéo theo tactical.js + three nên chỉ nạp khi cần.
let gunThumbFn = null;
function loadGunThumb() {
  if (!gunThumbFn) gunThumbFn = import('./gunShowcase.js').then((m) => m.gunThumb).catch(() => null);
  return gunThumbFn;
}
function warmCaseThumbs(caseData) {
  loadGunThumb().then((thumb) => {
    if (!thumb) return;
    (caseData?.drops || []).forEach((d) => {
      const it = catalogById[d.itemId];
      if (it?.weapon) thumb(it.weapon, it.id, 'side');
    });
  });
}
function fillCaseThumbs(scope) {
  loadGunThumb().then((thumb) => {
    if (!thumb) return;
    scope.querySelectorAll('img[data-case-gun]').forEach((img) => {
      const { caseGun, caseSkin } = img.dataset;
      img.removeAttribute('data-case-gun');
      thumb(caseGun, caseSkin, 'side').then((url) => {
        if (!url) return;
        img.src = url;
        img.closest('.case-tile-art, .case-win-art')?.classList.add('has-thumb');
      });
    });
  });
}
const caseSkinArt = (it) => `${gunSilhouetteSvg(it.weapon, it.accent || '#38bdf8')}<img class="case-skin-img" data-case-gun="${escapeHtml(it.weapon || '')}" data-case-skin="${escapeHtml(it.id || '')}" alt="" draggable="false">`;

function pickWeightedDrop(drops) {
  const total = drops.reduce((s, d) => s + (Number(d.weight) || 1), 0) || 1;
  let r = Math.random() * total;
  for (const d of drops) {
    r -= (Number(d.weight) || 1);
    if (r <= 0) return catalogById[d.itemId];
  }
  return catalogById[drops[0]?.itemId];
}

function startCaseRoulette(caseData, wonItem, duplicate, refund, updatedAcc) {
  const modal = ensureRollModal();
  modal.classList.remove('hidden');

  const titleEl = $('case-roll-title');
  const track = $('case-reel-track');
  const resultEl = $('case-roll-result');
  const equipBtn = $('case-roll-equip-btn');
  const againBtn = $('case-roll-again-btn');
  const closeBtn = $('case-roll-close-btn');

  if (titleEl) titleEl.textContent = caseData.name;
  resultEl.classList.add('hidden');
  resultEl.innerHTML = '';
  equipBtn.classList.add('hidden');
  againBtn.classList.add('hidden');
  closeBtn.disabled = true;

  const TILE_W = 156;
  const GAP = 10;
  const STEP = TILE_W + GAP;
  const TOTAL_TILES = 48;
  const WIN_INDEX = 38;

  const tiles = [];
  for (let i = 0; i < TOTAL_TILES; i += 1) {
    const it = i === WIN_INDEX ? wonItem : pickWeightedDrop(caseData.drops || []);
    tiles.push(it || wonItem);
  }

  track.style.transform = 'translateX(0px)';
  track.innerHTML = tiles.map((it, idx) => `
    <div class="case-tile rarity-${escapeHtml(it.rarity || 'common')} ${idx === WIN_INDEX ? 'is-target' : ''}" style="background:${escapeHtml(it.bg || '#0f172a')};--skin-ac:${escapeHtml(it.accent || '#38bdf8')}">
      <div class="case-tile-bar"></div>
      <div class="case-tile-art">${caseSkinArt(it)}</div>
      <div class="case-tile-name">${escapeHtml(it.name)}</div>
    </div>
  `).join('');
  fillCaseThumbs(track);

  const viewportW = track.parentElement?.clientWidth || 720;
  const jitter = (Math.random() - 0.5) * (TILE_W * 0.72);
  const targetX = WIN_INDEX * STEP + TILE_W / 2 - viewportW / 2 + jitter;
  const DURATION = 5000;
  const startTime = performance.now();
  let lastTickIdx = -1;

  activeRollState = {
    spinning: true,
    caseId: caseData.id,
    wonItem,
  };

  cancelAnimationFrame(rollAnimRaf);
  const stepFrame = (now) => {
    const t = Math.min(1, (now - startTime) / DURATION);
    const ease = 1 - Math.pow(1 - t, 4.4);
    const curX = targetX * ease;
    track.style.transform = `translate3d(${-curX}px, 0, 0)`;

    const centerIdx = Math.floor((curX + viewportW / 2) / STEP);
    if (centerIdx !== lastTickIdx && centerIdx >= 0) {
      lastTickIdx = centerIdx;
      playRollTick(640 + Math.min(260, (1 - t) * 260), 0.055);
    }

    if (t < 1) {
      rollAnimRaf = requestAnimationFrame(stepFrame);
      return;
    }

    activeRollState.spinning = false;
    closeBtn.disabled = false;
    playRollWin(wonItem.rarity);

    setAccountFromServer(updatedAcc);
    refreshShopUI(updatedAcc);

    const isEquipped = updatedAcc?.equipped?.[wonItem.slot] === wonItem.id;
    const rarityLabel = RARITY_LABELS[wonItem.rarity] || 'Hiếm';
    resultEl.innerHTML = `
      <div class="case-win-card rarity-${escapeHtml(wonItem.rarity || 'rare')}" style="--skin-ac:${escapeHtml(wonItem.accent || '#38bdf8')}">
        <span class="shop-rarity-pill ${escapeHtml(wonItem.rarity || 'rare')}">${escapeHtml(rarityLabel)}</span>
        <div class="case-win-art">${caseSkinArt(wonItem)}</div>
        <h4>${escapeHtml(wonItem.name)}</h4>
        <p>${duplicate
          ? `Bạn đã sở hữu skin này • Hoàn lại <b>+${formatVnd(refund)}</b>`
          : 'Skin mới đã được thêm vào Inventory và sẵn sàng dùng trong Valorant!'}</p>
      </div>
    `;
    resultEl.classList.remove('hidden');
    fillCaseThumbs(resultEl);

    if (!isEquipped) {
      equipBtn.textContent = 'Trang bị ngay';
      equipBtn.disabled = false;
      equipBtn.classList.remove('hidden');
    } else {
      equipBtn.textContent = 'Đang trang bị ✓';
      equipBtn.disabled = true;
      equipBtn.classList.remove('hidden');
    }

    const canAffordAgain = (updatedAcc?.walletBalance ?? 0) >= caseData.price;
    againBtn.textContent = `🎰 Mở tiếp (${formatVnd(caseData.price)})`;
    againBtn.disabled = !canAffordAgain;
    againBtn.classList.remove('hidden');

    showShopNotice(
      duplicate
        ? `🎰 Mở ${caseData.name} trúng "${wonItem.name}" (trùng • hoàn +${formatVnd(refund)})!`
        : `🎉 Chúc mừng! Mở ${caseData.name} trúng skin mới "${wonItem.name}"!`,
      'success'
    );
  };
  rollAnimRaf = requestAnimationFrame(stepFrame);
}

async function handleOpenCase(caseId) {
  const c = casesById[caseId];
  if (!c || busyItemId || activeRollState?.spinning) return;
  busyItemId = caseId;
  refreshShopUI();
  warmCaseThumbs(c);
  const data = await shopApi('/api/shop/open-case', { caseId });
  busyItemId = null;
  if (!data.ok) {
    showShopNotice(data.error || 'Không thể mở hòm súng.', 'error');
    refreshShopUI();
    return;
  }
  startCaseRoulette(data.case || c, data.wonItem, !!data.duplicate, Number(data.refund) || 0, data.account);
}

async function handleBuy(itemId) {
  const item = catalogById[itemId];
  if (!item || busyItemId) return;
  busyItemId = itemId;
  refreshShopUI();
  const data = await shopApi('/api/shop/buy', { itemId });
  busyItemId = null;
  if (!data.ok) {
    showShopNotice(data.error || 'Không thể mua vật phẩm.', 'error');
    refreshShopUI();
    return;
  }
  setAccountFromServer(data.account);
  showShopNotice(`🎉 Đã mua thành công "${item.name}" (-${formatVnd(item.price)})!`, 'success');
  refreshShopUI(data.account);
}

async function handleEquip(slot, itemId) {
  if (busyItemId) return;
  busyItemId = itemId || slot;
  refreshShopUI();
  const data = await equipCosmetic(slot, itemId);
  busyItemId = null;
  if (!data.ok) {
    const msg = data.error || 'Không thể cập nhật trang bị.';
    showShopNotice(msg, 'error');
    refreshShopUI();
    return;
  }
  const item = itemId ? catalogById[itemId] : null;
  const okMsg = item ? `✨ Đã trang bị "${item.name}".` : 'Đã chuyển về Mặc định.';
  showShopNotice(okMsg, 'info');
  refreshShopUI(data.account);
}

export async function openShopView(initialCategory = null) {
  if (initialCategory && CATEGORY_LABELS[initialCategory]) {
    activeCategory = initialCategory;
  }
  showShopNotice('', 'info');
  await ensureShopCatalog();
  refreshShopUI();
}

export function initShopUI() {
  ensureShopCatalog();

  const tabsWrap = $('shop-tabs');
  if (tabsWrap) {
    tabsWrap.addEventListener('click', (e) => {
      const btn = e.target.closest('.shop-tab-btn');
      if (!btn) return;
      activeCategory = btn.dataset.category || 'all';
      refreshShopUI();
    });
  }

  const grid = $('shop-grid');
  if (grid) {
    grid.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-shop-action]');
      if (!btn || btn.disabled) return;
      const action = btn.dataset.shopAction;
      const itemId = btn.dataset.itemId;
      const caseId = btn.dataset.caseId;
      const slot = btn.dataset.slot;
      if (action === 'buy') handleBuy(itemId);
      else if (action === 'open-case') handleOpenCase(caseId);
      else if (action === 'equip') handleEquip(slot, itemId);
      else if (action === 'unequip') handleEquip(slot, null);
    });
  }
}
