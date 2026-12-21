// Cửa hàng vật phẩm sảnh UB-2AM (mua bằng số dư tiền ảo VNĐ của tài khoản)
// Gồm 3 mục: Avatar, Hiệu ứng tên, Hiệu ứng bảng tên (Discord Nameplate cho phòng chờ ARAM)
import { getAccount, getAuthToken, setAccountFromServer } from './account.js';

const CATEGORY_LABELS = {
  all: 'Tất cả',
  avatar: 'Avatar',
  nameColor: 'Hiệu ứng tên',
  nameplate: 'Hiệu ứng bảng tên',
  owned: 'Kho đồ',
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
let catalogLoaded = false;
let activeCategory = 'all';
let busyItemId = null;
let noticeTimer = null;

const $ = (id) => document.getElementById(id);

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function formatVnd(amount) {
  return `${Math.max(0, Math.floor(Number(amount) || 0)).toLocaleString('en-US')} VNĐ`;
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
    catalogLoaded = true;
    applyCosmeticsToLobby(getAccount());
  }
  return catalog;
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
    }, 3600);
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
  const filtered = catalog.filter((item) => {
    if (activeCategory === 'all') return true;
    if (activeCategory === 'owned') return ownedSet.has(item.id);
    return item.category === activeCategory;
  });

  if (!filtered.length) {
    grid.innerHTML = activeCategory === 'owned'
      ? '<div class="shop-empty">Kho đồ của bạn đang trống. Hãy chọn vật phẩm yêu thích và mua bằng tiền VNĐ!</div>'
      : '<div class="shop-empty">Chưa có vật phẩm trong mục này.</div>';
    return;
  }

  const previewName = escapeHtml(acc?.displayName || acc?.username || 'Player');
  const previewLetter = escapeHtml((acc?.displayName || acc?.username || 'P').charAt(0).toUpperCase());

  grid.innerHTML = filtered.map((item) => {
    const owned = ownedSet.has(item.id);
    const isEquipped = owned && equipped[item.slot] === item.id;
    const canAfford = !!acc && balance >= item.price;
    const isBusy = busyItemId === item.id;
    const rarity = item.rarity || 'common';
    const rarityLabel = RARITY_LABELS[rarity] || 'Phổ thông';
    const catLabel = CATEGORY_LABELS[item.category] || item.category;

    let actionHtml = '';
    if (owned) {
      actionHtml = isEquipped
        ? `<button type="button" class="shop-action-btn equipped" data-shop-action="unequip" data-item-id="${escapeHtml(item.id)}" data-slot="${escapeHtml(item.slot)}" ${isBusy ? 'disabled' : ''}>Đang trang bị ✓</button>`
        : `<button type="button" class="shop-action-btn equip" data-shop-action="equip" data-item-id="${escapeHtml(item.id)}" data-slot="${escapeHtml(item.slot)}" ${isBusy ? 'disabled' : ''}>Trang bị</button>`;
    } else if (!acc) {
      actionHtml = `<button type="button" class="shop-action-btn locked" disabled>Cần đăng nhập</button>`;
    } else if (canAfford) {
      actionHtml = `<button type="button" class="shop-action-btn buy" data-shop-action="buy" data-item-id="${escapeHtml(item.id)}" ${isBusy ? 'disabled' : ''}>${isBusy ? 'Đang mua...' : 'Mua ngay'}</button>`;
    } else {
      actionHtml = `<button type="button" class="shop-action-btn locked" disabled>Không đủ VNĐ</button>`;
    }

    let visualHtml = '';
    if (item.category === 'nameplate') {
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
            ${owned ? '<span class="owned-tag">Đã sở hữu</span>' : `<span>${formatVnd(item.price)}</span>`}
          </div>
          ${actionHtml}
        </div>
      </article>
    `;
  }).join('');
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
  const data = await shopApi('/api/shop/equip', { slot, itemId });
  busyItemId = null;
  if (!data.ok) {
    showShopNotice(data.error || 'Không thể cập nhật trang bị.', 'error');
    refreshShopUI();
    return;
  }
  setAccountFromServer(data.account);
  const item = itemId ? catalogById[itemId] : null;
  showShopNotice(item ? `✨ Đã trang bị "${item.name}".` : 'Đã gỡ trang bị.', 'info');
  refreshShopUI(data.account);
}

export async function openShopView() {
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
      const slot = btn.dataset.slot;
      if (action === 'buy') handleBuy(itemId);
      else if (action === 'equip') handleEquip(slot, itemId);
      else if (action === 'unequip') handleEquip(slot, null);
    });
  }
}
