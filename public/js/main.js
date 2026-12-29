import * as THREE from 'three';
import { createHeroMesh, updateHeroMesh } from './animator.js';
import { polishHeroMesh, updateHeroPolish } from './heroPolish.js';
import { InputHandler } from './input.js';
import { DeathCam, bindDeathCam } from './deathCam.js';
import { GameRenderer } from './renderer.js';
import { gfx, adoptAccountLevel, initGraphicsUI, FramePacer } from './graphics.js';
import { SoundFX } from './audio.js';
import { SkillAudio } from './skillAudio.js';
import { NetClient } from './netcode.js';
import { MatchChat } from './matchChat.js';
import { TaiXiuGame, renderDieSvg } from './taixiu.js';
import { BaccaratGame } from './baccarat.js';
import { FootballGame } from './football.js';
import { renderDealerPortrait } from './baccaratTable.js';
import { TacticalRange } from './tactical.js';
import { FruitWorld } from './fruitWorld.js';
import { initShopUI, openShopView, refreshShopUI, applyCosmeticsToLobby, getCosmeticClasses } from './shop.js';
import { initInventoryUI, openInventoryView, refreshInventoryUI, getMatchSkins, rollShuffledSkins } from './inventory.js';
import { initLobbyBoards, onLobbyBoards, refreshLobbyBoards } from './lobbyBoards.js';
import { initTradeUI, onTradeMessage, onTradeReconnect, onTradeScreen, refreshTradeUI } from './trade.js';
import {
  initAccountUI, openAccountModal, getAuthToken, getAccount, onAccountChange, setAccountFromServer, saveAccountSetting,
} from './account.js';

const screens = {
  home: document.getElementById('screen-home'),
  lobby: document.getElementById('screen-lobby'),
  select: document.getElementById('screen-select'),
  game: document.getElementById('screen-game'),
  xbet: document.getElementById('screen-xbet'),
  taixiu: document.getElementById('screen-taixiu'),
  baccarat: document.getElementById('screen-baccarat'),
  football: document.getElementById('screen-football'),
  fps: document.getElementById('screen-fps'),
  fruit: document.getElementById('screen-fruit'),
};

function showScreen(name) {
  Object.entries(screens).forEach(([k, el]) => {
    el.classList.toggle('active', k === name);
  });
  onTradeScreen(name);
  refreshLobbyBoards();
}

let ws = null;
let myId = null;
let config = null;
let currentRoom = null;
let currSnap = null;
let net = null;
let wsToken = null;
let reconnectDelay = 500;
let taiXiuGame = null;
let baccaratGame = null;
let footballGame = null;
let tacticalGame = null;
let openTactical = null; // gán trong bindUI
let fruitGame = null;
window.addEventListener('beforeunload', (event) => {
  if (currentRoom?.state !== 'playing') return;
  // Chrome owns Ctrl+W, so ask for confirmation instead of trying to cancel the shortcut.
  event.preventDefault();
  event.returnValue = true;
});
try { wsToken = sessionStorage.getItem('ub2am_token'); } catch (_) {}
let lastLevel = 1;
let lastAttackTime = 0;

const canvas = document.getElementById('game-canvas');
const sound = new SoundFX();
const skillAudio = new SkillAudio(sound);
const input = new InputHandler(canvas);
const matchChat = new MatchChat(send);
let renderer = null;
let deathCam = null;
let releaseDeathCam = null;

const DEFAULT_KEYBINDS = {
  skillQ: 'KeyQ',
  skillE: 'KeyE',
  skillR: 'KeyR',
  flash: 'Space',
};
const RESERVED_CODES = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Tab',
  'ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight',
  'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight',
]);
const BIND_LABELS = {
  skillQ: 'Chiêu Q',
  skillE: 'Chiêu E',
  skillR: 'Chiêu R',
  flash: 'Tốc biến',
};
let keybinds = { ...DEFAULT_KEYBINDS };
let recordingBind = null;

function formatKeyCode(code) {
  if (!code) return '?';
  if (code === 'Space') return 'SPC';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'N' + code.slice(6);
  const map = {
    Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']',
    Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/',
    CapsLock: 'CAPS', Enter: 'ENT', Backspace: 'BKSP',
    ArrowUp: '?', ArrowDown: '?', ArrowLeft: '?', ArrowRight: '?',
  };
  return map[code] || code.toUpperCase().slice(0, 5);
}

function loadKeybinds() {
  try {
    const raw = localStorage.getItem('ub2am_keybinds');
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        skillQ: parsed.skillQ || DEFAULT_KEYBINDS.skillQ,
        skillE: parsed.skillE || DEFAULT_KEYBINDS.skillE,
        skillR: parsed.skillR || DEFAULT_KEYBINDS.skillR,
        flash: parsed.flash || DEFAULT_KEYBINDS.flash,
      };
    }
  } catch (_) {}
  return { ...DEFAULT_KEYBINDS };
}

function applyKeybinds(binds) {
  keybinds = {
    skillQ: binds.skillQ || DEFAULT_KEYBINDS.skillQ,
    skillE: binds.skillE || DEFAULT_KEYBINDS.skillE,
    skillR: binds.skillR || DEFAULT_KEYBINDS.skillR,
    flash: binds.flash || DEFAULT_KEYBINDS.flash,
  };
  try { localStorage.setItem('ub2am_keybinds', JSON.stringify(keybinds)); } catch (_) {}
  input.setKeybinds(keybinds);
  const lblQ = formatKeyCode(keybinds.skillQ);
  const lblE = formatKeyCode(keybinds.skillE);
  const lblR = formatKeyCode(keybinds.skillR);
  const lblF = formatKeyCode(keybinds.flash);
  const bQ = document.getElementById('badge-Q');
  const bE = document.getElementById('badge-E');
  const bR = document.getElementById('badge-R');
  const bF = document.getElementById('badge-Flash');
  if (bQ) bQ.textContent = lblQ;
  if (bE) bE.textContent = lblE;
  if (bR) bR.textContent = lblR;
  if (bF) bF.textContent = lblF;
  const uQ = document.getElementById('up-Q');
  const uE = document.getElementById('up-E');
  const uR = document.getElementById('up-R');
  if (uQ) uQ.title = `Nâng chiêu Q (Ctrl+${lblQ} / 1)`;
  if (uE) uE.title = `Nâng chiêu E (Ctrl+${lblE} / 2)`;
  if (uR) uR.title = `Nâng chiêu R (Ctrl+${lblR} / 3)`;
  const fSlot = document.querySelector('.skill-slot.flash');
  if (fSlot) fSlot.title = `Tốc biến (${lblF})`;
  document.querySelectorAll('.keybind-btn').forEach((btn) => {
    const id = btn.dataset.bind;
    if (recordingBind === id) {
      btn.textContent = 'Nhấn phím...';
      btn.classList.add('recording');
    } else {
      btn.textContent = formatKeyCode(keybinds[id]);
      btn.classList.remove('recording');
    }
  });
}

function setSettingsHint(msg, kind = '') {
  const el = document.getElementById('settings-bind-hint');
  if (!el) return;
  el.innerHTML = msg;
  el.classList.remove('warn', 'ok');
  if (kind) el.classList.add(kind);
}

function isSettingsOpen() {
  const el = document.getElementById('settings-modal');
  return !!el && !el.classList.contains('hidden');
}

function openSettingsModal() {
  const modal = document.getElementById('settings-modal');
  if (!modal) return;
  recordingBind = null;
  applyKeybinds(keybinds);
  setSettingsHint('Bấm vào ô phím rồi nhấn phím mới trên bàn phím. Nhấn <b>Esc</b> để hủy.');
  modal.classList.remove('hidden');
  input.setPaused(true);
}

function closeSettingsModal() {
  const modal = document.getElementById('settings-modal');
  if (!modal) return;
  recordingBind = null;
  applyKeybinds(keybinds);
  modal.classList.add('hidden');
  input.setPaused(false);
}

async function init() {
  const res = await fetch('/shared/game_config.json');
  config = await res.json();
  renderer = new GameRenderer(canvas, config);
  net = new NetClient(config);
  initGraphicsUI((level) => saveAccountSetting('quality', level));
  applyKeybinds(loadKeybinds());
  input.onZoom = (d) => renderer.adjustZoom(d);
  deathCam = new DeathCam(config.map);
  releaseDeathCam = bindDeathCam(deathCam, canvas, renderer, input);
  input.onUpgradeSkill = (key) => send({ type: 'upgrade_skill', key });
  document.querySelectorAll('.skill-up').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      send({ type: 'upgrade_skill', key: btn.dataset.up });
    });
  });
  window.addEventListener('resize', () => renderer.resize());

  const params = new URLSearchParams(window.location.search);
  const urlRoom = params.get('room');
  if (urlRoom) {
    document.getElementById('room-code-input').value = urlRoom.toUpperCase();
    setHomeView('play');
  }

  initAccountUI({
    sendAuth: (token) => send({ type: 'auth', token }),
    getConfig: () => config,
  });
  initShopUI();
  initTradeUI({ send });
  initLobbyBoards({ send });
  onAccountChange(applyAccountToUI);
  connectWS();
  bindUI();
  requestAnimationFrame(renderLoop);
}

function setNetBanner(text) {
  let el = document.getElementById('net-banner');
  if (!el) {
    el = document.createElement('div');
    el.id = 'net-banner';
    el.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:9999;' +
      'padding:8px 16px;border-radius:8px;background:rgba(127,29,29,.92);color:#fff;' +
      'font:600 14px system-ui,sans-serif;pointer-events:none;display:none';
    document.body.appendChild(el);
  }
  el.textContent = text || '';
  el.style.display = text ? 'block' : 'none';
}

function connectWS() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const qs = new URLSearchParams();
  if (wsToken) qs.set('token', wsToken);
  const authToken = getAuthToken();
  if (authToken) qs.set('auth', authToken);
  const q = qs.toString() ? `?${qs}` : '';
  const sock = new WebSocket(`${proto}//${location.host}/ws${q}`);
  ws = sock;
  sock.onopen = () => {
    reconnectDelay = 500;
    setNetBanner('');
  };
  sock.onclose = () => {
    if (ws !== sock) return;
    ws = null;
    tacticalGame?.onDisconnect();
    fruitGame?.onDisconnect();
    setNetBanner('Mất kết nối tới server, đang kết nối lại...');
    setTimeout(connectWS, reconnectDelay);
    reconnectDelay = Math.min(5000, reconnectDelay * 2);
  };
  sock.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === 'welcome') {
      myId = msg.playerId;
      wsToken = msg.token;
      try { sessionStorage.setItem('ub2am_token', wsToken); } catch (_) {}
      setAccountFromServer(msg.account);
      taiXiuGame?.onReconnect();
      baccaratGame?.onReconnect();
      footballGame?.onReconnect();
      onTradeReconnect();
      if (msg.fpsRoom && !tacticalGame) openTactical?.(); // tải lại trang giữa trận: vào lại phòng cũ
      else if (msg.fpsRoom && !tacticalGame.active) send({ type: 'fps_room_leave' }); // đã bấm thoát lúc mất mạng
      else tacticalGame?.onReconnect(!!msg.fpsRoom);
      fruitGame?.onReconnect();
      if (net) net.reset();
      currSnap = null;
      if (!msg.resumed && currentRoom) {
        // Server không còn giữ chỗ (quá thời gian chờ hoặc server khởi động lại)
        currentRoom = null;
        matchChat.setMatch(null);
        showScreen('home');
        document.getElementById('home-error').textContent = 'Đã mất chỗ trong phòng do mất kết nối quá lâu.';
      }
    } else if (msg.type === 'probe') {
      send({ type: 'alive', n: msg.n });
    } else if (msg.type === 'account') {
      setAccountFromServer(msg.account);
    } else if (msg.type === 'left_room') {
      resetToHome();
    } else if (msg.type === 'error') {
      document.getElementById('home-error').textContent = msg.message;
      document.getElementById('lobby-msg').textContent = msg.message;
    } else if (msg.type === 'room_state') {
      handleRoomState(msg.room);
    } else if (msg.type === 'room_list') {
      renderAramRoomList(msg.rooms || []);
    } else if (msg.type === 'chat') {
      appendChat(msg);
      matchChat.add({ name: msg.name, text: msg.text, color: teamColor(msg.team), team: msg.teamOnly });
    } else if (msg.type === 'chat_slow') {
      matchChat.add({ text: msg.message, system: true });
      if (currentRoom?.state === 'lobby') appendChat({ system: true, text: msg.message });
    } else if (msg.type === 'fps_chat') {
      matchChat.add({ name: msg.name, text: msg.text, color: msg.squad === 1 ? '#5eead4' : '#fca5a5', team: msg.teamOnly });
    } else if (msg.type === 'lobby_boards') {
      onLobbyBoards(msg);
    } else if (typeof msg.type === 'string' && msg.type.startsWith('trade_')) {
      onTradeMessage(msg);
    } else if (typeof msg.type === 'string' && msg.type.startsWith('fps_')) {
      if (msg.type === 'fps_room') updateFpsChat(msg.room);
      tacticalGame?.onServerMessage(msg);
    } else if (typeof msg.type === 'string' && msg.type.startsWith('fr_')) {
      fruitGame?.onMessage(msg);
    } else if (typeof msg.type === 'string' && msg.type.startsWith('tx_')) {
      taiXiuGame?.onServerMessage(msg);
    } else if (typeof msg.type === 'string' && msg.type.startsWith('bac_')) {
      baccaratGame?.onServerMessage(msg);
    } else if (typeof msg.type === 'string' && msg.type.startsWith('fb_')) {
      footballGame?.onServerMessage(msg);
    } else if (msg.type === 'state') {
      currSnap = msg.state;
      if (net) net.onState(msg, myId);
    }
  };
}

function send(payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
    return true;
  }
  return false;
}

// ---- Sảnh 7xbet: chọn Tài Xỉu, Baccarat hoặc Bet Bóng ----
function openXbetHub() {
  const name = getAccount()?.displayName || 'Player';
  document.getElementById('xb-player-name').textContent = name;
  document.getElementById('xb-player-avatar').textContent = name.charAt(0).toUpperCase();
  const dice = document.getElementById('xb-art-taixiu');
  if (!dice.firstChild) dice.innerHTML = [5, 6, 3].map((n) => `<i>${renderDieSvg(n)}</i>`).join('');
  const dealer = document.getElementById('xb-art-baccarat');
  if (!dealer.firstChild && config?.heroes?.dang) {
    const portrait = renderDealerPortrait(config.heroes.dang);
    dealer.innerHTML = `<i class="xb-mini-card red">9<small>♥</small></i>${portrait ? `<img src="${portrait}" alt="">` : ''}<i class="xb-mini-card">K<small>♠</small></i>`;
  }
  showScreen('xbet');
}

// ---- Thoát trận ----
function isLeaveDialogOpen() {
  const el = document.getElementById('leave-overlay');
  return !!el && !el.classList.contains('hidden');
}

function openLeaveDialog() {
  if (!currentRoom) return;
  document.getElementById('leave-overlay')?.classList.remove('hidden');
}

function closeLeaveDialog() {
  document.getElementById('leave-overlay')?.classList.add('hidden');
}

function isSurrenderDialogOpen() {
  const el = document.getElementById('surrender-overlay');
  return !!el && !el.classList.contains('hidden');
}

function closeSurrenderDialog() {
  document.getElementById('surrender-overlay')?.classList.add('hidden');
}

function resetToHome() {
  closeLeaveDialog();
  closeSurrenderDialog();
  matchChat.setMatch(null);
  currentRoom = null;
  currSnap = null;
  if (net) net.reset();
  document.getElementById('end-overlay')?.classList.add('hidden');
  showScreen('home');
  setHomeView('play');
}

function leaveMatch() {
  closeLeaveDialog();
  if (!send({ type: 'leave_room' })) {
    // Đang mất kết nối: bỏ token để lần kết nối sau không chiếm lại chỗ cũ;
    // server sẽ tự xoá chỗ sau thời gian giữ chỗ.
    wsToken = null;
    try { sessionStorage.removeItem('ub2am_token'); } catch (_) {}
  }
  resetToHome();
}

// Đăng nhập: dùng tên trong game của tài khoản, khoá ô nhập tên; áp cài đặt đã lưu
let accountWasLoggedIn = false;
function applyAccountToUI(acc) {
  const nameInput = document.getElementById('player-name');
  if (nameInput) {
    // Tên trong game lấy từ tài khoản, chỉ đổi được trong mục Tài khoản
    nameInput.value = acc?.displayName || '';
    nameInput.readOnly = true;
    nameInput.title = 'Đổi tên trong game ở mục Tài khoản';
  }
  if (acc && !accountWasLoggedIn && acc.settings?.quality) adoptAccountLevel(acc.settings.quality);
  const walletValue = document.getElementById('home-wallet-balance');
  const balance = acc ? Math.max(0, Math.floor(Number(acc.walletBalance) || 0)) : null;
  if (walletValue) walletValue.textContent = balance === null ? '— VNĐ' : `${balance.toLocaleString('en-US')} VNĐ`;
  if (taiXiuGame) taiXiuGame.setAccountBalance(balance ?? 0);
  if (baccaratGame) baccaratGame.setAccountBalance(balance ?? 0);
  if (footballGame) footballGame.setAccountBalance(balance ?? 0);
  const hubBalance = document.getElementById('xb-balance');
  if (hubBalance) hubBalance.textContent = `${(balance ?? 0).toLocaleString('en-US')} VNĐ`;
  accountWasLoggedIn = !!acc;
  syncPlayerBadge();
  applyCosmeticsToLobby(acc);
  refreshShopUI(acc);
  refreshInventoryUI(acc);
  refreshTradeUI(acc);
  refreshLobbyBoards();
}

let aramRoomListTimer = null;

function escRoomHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function renderAramRoomList(rooms) {
  const box = document.getElementById('aram-room-list');
  if (!box) return;
  if (!rooms || !rooms.length) {
    box.innerHTML = '<div class="aram-room-empty">Chưa có phòng nào đang mở. Nhấn <b>TẠO PHÒNG</b> để bắt đầu trận đấu!</div>';
    return;
  }
  const st = { lobby: 'Đang chờ', select: 'Chọn tướng', playing: 'Đang đấu', ended: 'Kết thúc' };
  box.innerHTML = rooms.map((r) => `
    <div class="aram-room-row">
      <b>${escRoomHtml(r.code)}</b>
      <span class="aram-host">${escRoomHtml(r.host)}</span>
      <span class="aram-cap">${r.players}/${r.maxPlayers || 10}</span>
      <span class="st ${escRoomHtml(r.state)}">${st[r.state] || escRoomHtml(r.state)}</span>
      ${(r.state === 'lobby' || r.state === 'select') && r.players < (r.maxPlayers || 10)
        ? `<button type="button" class="aram-row-join" data-code="${escRoomHtml(r.code)}">VÀO</button>`
        : '<span></span>'}
    </div>
  `).join('');
}

function setHomeView(view) {
  const mainEl = document.getElementById('home-view-main');
  const modesEl = document.getElementById('home-view-modes');
  const shopEl = document.getElementById('home-view-shop');
  const invEl = document.getElementById('home-view-inventory');
  const playEl = document.getElementById('home-view-play');
  if (mainEl) mainEl.classList.toggle('active', view === 'main');
  if (modesEl) modesEl.classList.toggle('active', view === 'modes');
  if (shopEl) shopEl.classList.toggle('active', view === 'shop');
  if (invEl) invEl.classList.toggle('active', view === 'inventory');
  if (playEl) playEl.classList.toggle('active', view === 'play');
  refreshLobbyBoards();
  clearInterval(aramRoomListTimer);
  aramRoomListTimer = null;
  if (view === 'play') {
    send({ type: 'list_rooms' });
    aramRoomListTimer = setInterval(() => {
      const active = document.getElementById('home-view-play')?.classList.contains('active');
      if (active && !currentRoom) send({ type: 'list_rooms' });
    }, 3000);
  }
}

function syncPlayerBadge() {
  const val = (getAccount()?.displayName || document.getElementById('player-name')?.value || 'Kien').trim() || 'Kien';
  const initial = val.charAt(0).toUpperCase();
  const topBadge = document.getElementById('home-player-badge');
  const topAvatar = document.getElementById('topbar-avatar');
  const playAvatar = document.getElementById('play-avatar-letter');
  if (topBadge) topBadge.textContent = val;
  if (topAvatar) topAvatar.textContent = initial;
  if (playAvatar) playAvatar.textContent = initial;
}

function bindUI() {
  const menuPlayBtn = document.getElementById('btn-menu-play');
  const menuCharBtn = document.getElementById('btn-menu-character');
  const menuShopBtn = document.getElementById('btn-menu-shop');
  const walletPillBtn = document.getElementById('home-wallet-pill');
  const modesBackBtn = document.getElementById('btn-modes-back');
  const shopBackBtn = document.getElementById('btn-shop-back');
  const playBackBtn = document.getElementById('btn-play-back');
  const modesNotice = document.getElementById('modes-notice');
  const playerChip = document.getElementById('home-player-chip');
  const playerNameInput = document.getElementById('player-name');
  const roomCodeInput = document.getElementById('room-code-input');

  const showModeNotice = (text) => {
    if (!modesNotice) return;
    modesNotice.textContent = text;
    modesNotice.classList.remove('pop');
    void modesNotice.offsetWidth;
    modesNotice.classList.add('pop');
  };

  const xbetHandlers = {
    onClose: openXbetHub,
    getPlayerName: () => getAccount()?.displayName || 'Player',
    getWalletBalance: () => getAccount()?.walletBalance ?? 0,
    send,
  };
  taiXiuGame = new TaiXiuGame(xbetHandlers);
  baccaratGame = new BaccaratGame({ ...xbetHandlers, getHeroCfg: (id) => config?.heroes?.[id] });
  footballGame = new FootballGame(xbetHandlers);
  document.getElementById('xb-btn-exit').addEventListener('click', () => {
    showScreen('home');
    setHomeView('modes');
  });
  document.querySelector('.xb-games').addEventListener('click', (e) => {
    const game = e.target.closest('[data-xbet]')?.dataset.xbet;
    if (!game) return;
    showScreen(game);
    ({ taixiu: taiXiuGame, baccarat: baccaratGame, football: footballGame })[game].open();
  });

  const selectGameMode = (mode) => {
    if (mode === 'aram') {
      if (modesNotice) modesNotice.textContent = '';
      document.getElementById('home-error').textContent = '';
      setHomeView('play');
    } else if (mode === 'fc_online') {
      showModeNotice('⚽ Chế độ FC Online đang được chuẩn bị và sẽ sớm ra mắt!');
    } else if (mode === '7xbet') {
      if (modesNotice) modesNotice.textContent = '';
      openXbetHub();
    } else if (mode === 'tactical') {
      if (modesNotice) modesNotice.textContent = '';
      if (!tacticalGame) {
        tacticalGame = new TacticalRange({
          root: document.getElementById('screen-fps'),
          send,
          getHeroPortrait,
          getEquippedSkins: getMatchSkins,
          openSettings: openSettingsModal,
          chat: matchChat,
          onExit: () => {
            matchChat.setMatch(null);
            showScreen('home');
            setHomeView('modes');
          },
        });
      }
      showScreen('fps');
      rollShuffledSkins();
      tacticalGame.open();
    } else if (mode === 'fruit') {
      if (modesNotice) modesNotice.textContent = '';
      fruitGame ||= new FruitWorld({
        root: document.getElementById('screen-fruit'),
        send,
        getHeroPortrait,
        openSettings: openSettingsModal,
        chat: matchChat,
        onExit: () => {
          matchChat.setMatch(null);
          showScreen('home');
          setHomeView('modes');
        },
      });
      showScreen('fruit');
      fruitGame.open();
    }
  };

  openTactical = () => selectGameMode('tactical');

  const enterShop = (initialCategory = null) => {
    document.getElementById('home-error').textContent = '';
    if (modesNotice) modesNotice.textContent = '';
    setHomeView('shop');
    openShopView(initialCategory);
  };

  const enterInventory = () => {
    document.getElementById('home-error').textContent = '';
    if (modesNotice) modesNotice.textContent = '';
    setHomeView('inventory');
    openInventoryView();
  };

  if (menuPlayBtn) {
    menuPlayBtn.onclick = () => {
      document.getElementById('home-error').textContent = '';
      if (modesNotice) modesNotice.textContent = '';
      setHomeView('modes');
    };
  }
  if (menuShopBtn) {
    menuShopBtn.onclick = () => enterShop();
  }
  const menuInvBtn = document.getElementById('btn-menu-inventory');
  if (menuInvBtn) {
    menuInvBtn.onclick = enterInventory;
  }
  if (walletPillBtn) {
    walletPillBtn.onclick = () => enterShop();
  }
  if (modesBackBtn) {
    modesBackBtn.onclick = () => {
      if (modesNotice) modesNotice.textContent = '';
      setHomeView('main');
    };
  }
  if (shopBackBtn) {
    shopBackBtn.onclick = () => {
      setHomeView('main');
    };
  }
  initInventoryUI({
    onBack: () => setHomeView('main'),
    onPlay: () => setHomeView('modes'),
    onShop: (category) => enterShop(category),
  });
  if (playBackBtn) {
    playBackBtn.onclick = () => {
      document.getElementById('home-error').textContent = '';
      if (modesNotice) modesNotice.textContent = '';
      setHomeView('modes');
    };
  }
  document.querySelectorAll('.mode-card').forEach((card) => {
    card.addEventListener('click', () => selectGameMode(card.dataset.mode));
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectGameMode(card.dataset.mode);
      }
    });
  });
  if (playerChip) {
    playerChip.onclick = () => openAccountModal();
  }
  if (playerNameInput) {
    playerNameInput.addEventListener('input', syncPlayerBadge);
    syncPlayerBadge();
  }
  if (menuCharBtn) {
    menuCharBtn.onclick = () => {
      const rosterModal = document.getElementById('roster-modal');
      if (!rosterModal) return;
      const me = currentRoom?.players.find((p) => p.id === myId);
      rosterModal.classList.remove('hidden');
      renderRosterModal(me?.heroId);
    };
  }

  document.getElementById('btn-create-room').onclick = () => {
    document.getElementById('home-error').textContent = '';
    const name = getAccount()?.displayName || '';
    send({ type: 'create_room', name });
  };
  document.getElementById('btn-join-room').onclick = () => {
    document.getElementById('home-error').textContent = '';
    const name = getAccount()?.displayName || '';
    const code = document.getElementById('room-code-input').value;
    send({ type: 'join_room', code, name });
  };
  if (roomCodeInput) {
    roomCodeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') document.getElementById('btn-join-room')?.click();
    });
  }
  const aramRoomListEl = document.getElementById('aram-room-list');
  if (aramRoomListEl) {
    aramRoomListEl.addEventListener('click', (e) => {
      const btn = e.target.closest?.('.aram-row-join');
      if (!btn) return;
      const code = btn.dataset.code || '';
      if (!code) return;
      document.getElementById('home-error').textContent = '';
      const name = getAccount()?.displayName || '';
      send({ type: 'join_room', code, name });
    });
  }
  document.getElementById('btn-copy-link').onclick = () => {
    if (!currentRoom) return;
    const url = `${location.origin}/?room=${currentRoom.code}`;
    navigator.clipboard.writeText(url).catch(() => {});
    const btn = document.getElementById('btn-copy-link');
    btn.textContent = 'Đã copy link!';
    setTimeout(() => (btn.textContent = 'Copy link mời'), 1500);
  };
  const lobbyCodeEl = document.getElementById('lobby-code');
  if (lobbyCodeEl) {
    lobbyCodeEl.onclick = () => {
      if (!currentRoom) return;
      navigator.clipboard.writeText(currentRoom.code).catch(() => {});
      const prev = currentRoom.code;
      lobbyCodeEl.textContent = 'ĐÃ COPY';
      setTimeout(() => {
        if (currentRoom && currentRoom.code === prev) lobbyCodeEl.textContent = prev;
      }, 900);
    };
  }
  document.getElementById('btn-join-blue').onclick = () => send({ type: 'switch_team', team: 'blue' });
  document.getElementById('btn-join-red').onclick = () => send({ type: 'switch_team', team: 'red' });
  document.getElementById('btn-goto-select').onclick = () => send({ type: 'goto_select' });
  document.getElementById('btn-ready').onclick = () => {
    const me = currentRoom?.players.find((p) => p.id === myId);
    send({ type: 'set_ready', ready: !(me && me.ready) });
  };
  document.getElementById('btn-start-match').onclick = () => send({ type: 'start_match' });
  document.getElementById('btn-back-lobby').onclick = () => send({ type: 'back_to_lobby' });
  document.getElementById('btn-leave-match').onclick = (e) => {
    e.currentTarget.blur();
    openLeaveDialog();
  };
  document.getElementById('btn-leave-cancel').onclick = closeLeaveDialog;
  document.getElementById('btn-leave-confirm').onclick = leaveMatch;
  document.getElementById('btn-surrender').onclick = () => {
    if (currentRoom?.state === 'playing' && !currSnap?.winner) {
      document.getElementById('surrender-overlay')?.classList.remove('hidden');
    }
  };
  document.getElementById('btn-surrender-cancel').onclick = closeSurrenderDialog;
  document.getElementById('btn-surrender-confirm').onclick = () => {
    if (send({ type: 'surrender' })) closeSurrenderDialog();
  };
  const lobbyLeaveBtn = document.getElementById('btn-lobby-leave');
  if (lobbyLeaveBtn) lobbyLeaveBtn.onclick = leaveMatch;
  const endLeaveBtn = document.getElementById('btn-end-leave');
  if (endLeaveBtn) endLeaveBtn.onclick = leaveMatch;
  document.getElementById('leave-overlay').addEventListener('click', (e) => {
    if (e.target.id === 'leave-overlay') closeLeaveDialog();
  });
  document.getElementById('surrender-overlay').addEventListener('click', (e) => {
    if (e.target.id === 'surrender-overlay') closeSurrenderDialog();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || currentRoom?.state !== 'playing') return;
    if (isSettingsOpen()) return;
    if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
    if (isSurrenderDialogOpen()) closeSurrenderDialog();
    else if (isLeaveDialogOpen()) closeLeaveDialog();
    else openLeaveDialog();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.repeat || currentRoom?.state !== 'playing') return;
    if (isSettingsOpen() || isLeaveDialogOpen() || isSurrenderDialogOpen()) return;
    if (document.activeElement?.tagName === 'INPUT') return;
    e.preventDefault(); // không để Enter bấm luôn nút vừa dùng
    matchChat.open(e.shiftKey);
  });

  const sendChat = () => {
    const inp = document.getElementById('lobby-chat-input');
    if (inp.value.trim()) {
      send({ type: 'chat', text: inp.value.trim() });
      inp.value = '';
    }
  };
  document.getElementById('btn-lobby-send').onclick = sendChat;
  document.getElementById('lobby-chat-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') sendChat();
  });

  document.getElementById('btn-mute').onclick = () => {
    const muted = sound.toggleMute();
    document.getElementById('btn-mute').textContent = muted ? '🔇' : '🔊';
  };

  const rosterModal = document.getElementById('roster-modal');
  const openRosterBtn = document.getElementById('btn-open-roster');
  const closeRosterBtn = document.getElementById('btn-close-roster');
  const closeRoster = () => {
    rosterModal?.classList.add('hidden');
    stopRosterPreview();
  };
  if (openRosterBtn && rosterModal) {
    openRosterBtn.onclick = () => {
      const me = currentRoom?.players.find((p) => p.id === myId);
      rosterModal.classList.remove('hidden');
      renderRosterModal(me?.heroId);
    };
  }
  if (closeRosterBtn && rosterModal) {
    closeRosterBtn.onclick = closeRoster;
  }
  if (rosterModal) {
    rosterModal.addEventListener('click', (e) => {
      if (e.target === rosterModal) closeRoster();
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && rosterModal && !rosterModal.classList.contains('hidden')) {
      closeRoster();
    }
  });

  // ---- HUD Cài đặt (Đồ họa & Phím tắt kỹ năng) ----
  const settingsModal = document.getElementById('settings-modal');
  document.querySelectorAll('[data-open-settings]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.currentTarget.blur();
      openSettingsModal();
    });
  });
  document.getElementById('btn-close-settings')?.addEventListener('click', closeSettingsModal);
  document.getElementById('btn-settings-done')?.addEventListener('click', closeSettingsModal);
  settingsModal?.addEventListener('click', (e) => {
    if (e.target === settingsModal) closeSettingsModal();
  });
  document.getElementById('btn-reset-keybinds')?.addEventListener('click', () => {
    recordingBind = null;
    applyKeybinds(DEFAULT_KEYBINDS);
    setSettingsHint('Đã khôi phục phím mặc định: <b>Q / E / R / Space</b>.', 'ok');
  });
  document.querySelectorAll('.keybind-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.bind;
      recordingBind = recordingBind === target ? null : target;
      applyKeybinds(keybinds);
      if (recordingBind) {
        setSettingsHint(`Đang chờ phím mới cho <b>${BIND_LABELS[recordingBind]}</b>... Nhấn <b>Esc</b> để hủy.`);
      } else {
        setSettingsHint('Bấm vào ô phím rồi nhấn phím mới trên bàn phím. Nhấn <b>Esc</b> để hủy.');
      }
    });
  });
  window.addEventListener('keydown', (e) => {
    if (!isSettingsOpen()) return;
    if (recordingBind) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        recordingBind = null;
        applyKeybinds(keybinds);
        setSettingsHint('Đã hủy đổi phím.');
        return;
      }
      const code = e.code;
      if (RESERVED_CODES.has(code)) {
        setSettingsHint('Không thể dùng phím <b>WASD</b>, <b>Tab</b> hoặc phím chức năng (Ctrl/Shift/Alt).', 'warn');
        return;
      }
      const next = { ...keybinds };
      const dupKey = Object.keys(next).find((k) => k !== recordingBind && next[k] === code);
      if (dupKey) {
        next[dupKey] = next[recordingBind];
        setSettingsHint(`Đã đổi <b>${BIND_LABELS[recordingBind]}</b> sang <b>${formatKeyCode(code)}</b> (hoán đổi với ${BIND_LABELS[dupKey]}).`, 'ok');
      } else {
        setSettingsHint(`Đã đổi <b>${BIND_LABELS[recordingBind]}</b> sang phím <b>${formatKeyCode(code)}</b>.`, 'ok');
      }
      next[recordingBind] = code;
      recordingBind = null;
      applyKeybinds(next);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeSettingsModal();
    }
  }, true);
}

let rosterPreview = null;

function stopRosterPreview() {
  if (!rosterPreview) return;
  cancelAnimationFrame(rosterPreview.rafId);
  rosterPreview.renderer.dispose();
  rosterPreview = null;
}

function startRosterPreview(hero) {
  stopRosterPreview();
  const canvasEl = document.getElementById('roster-preview-canvas');
  const boxEl = canvasEl?.parentElement;
  if (!canvasEl || !boxEl || !hero) return;

  const w = Math.max(180, boxEl.clientWidth || 220);
  const h = Math.max(180, boxEl.clientHeight || 220);

  const previewRenderer = new THREE.WebGLRenderer({ canvas: canvasEl, alpha: true, antialias: true });
  previewRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  previewRenderer.setSize(w, h, false);
  previewRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  previewRenderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, w / h, 1, 1000);
  camera.position.set(0, 56, 128);
  camera.lookAt(0, 32, 0);

  // Studio lighting
  scene.add(new THREE.AmbientLight(0xf8fafc, 0.85));
  scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.9));
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
  keyLight.position.set(80, 120, 100);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(hero.visualRig?.accentColor || 0x60a5fa, 0.9);
  rimLight.position.set(-80, 60, -70);
  scene.add(rimLight);

  // Subtle glowing pedestal
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(34, 38, 3, 36),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.35 })
  );
  disc.position.y = -1.6;
  scene.add(disc);

  const holder = new THREE.Group();
  const mesh = buildMenuHeroMesh(hero);
  const heroRoot = mesh?.root || mesh;
  if (mesh?.heldSword) {
    mesh.heldSword.visible = true;
  }
  if (heroRoot) {
    // Rotate hero so front (+X in game world) faces camera (+Z)
    heroRoot.rotation.y = -Math.PI / 2;
    holder.add(heroRoot);
  }
  scene.add(holder);

  let yaw = 0;
  let dragging = false;
  let lastX = 0;

  boxEl.onpointerdown = (e) => {
    dragging = true;
    lastX = e.clientX;
    boxEl.setPointerCapture?.(e.pointerId);
  };
  boxEl.onpointermove = (e) => {
    if (!dragging) return;
    yaw += (e.clientX - lastX) * 0.012;
    lastX = e.clientX;
  };
  boxEl.onpointerup = () => {
    dragging = false;
  };
  boxEl.onpointercancel = () => {
    dragging = false;
  };

  const state = { renderer: previewRenderer, rafId: 0 };
  rosterPreview = state;

  const tick = () => {
    if (rosterPreview !== state) return;
    holder.rotation.y = yaw;
    previewRenderer.render(scene, camera);
    state.rafId = requestAnimationFrame(tick);
  };
  state.rafId = requestAnimationFrame(tick);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderRosterModal(initialHeroId) {
  const listEl = document.getElementById('roster-list');
  const detailEl = document.getElementById('roster-detail');
  if (!listEl || !detailEl || !config?.heroes) return;

  const heroes = Object.values(config.heroes);
  if (!heroes.length) {
    listEl.innerHTML = '';
    detailEl.innerHTML = '<p class="roster-empty">Chưa có dữ liệu tướng.</p>';
    return;
  }

  const activeId = heroes.some((h) => h.id === initialHeroId) ? initialHeroId : heroes[0].id;
  listEl.innerHTML = '';

  heroes.forEach((hero) => {
    const color = hero.visualRig?.bodyColor || '#3b82f6';
    const accent = hero.visualRig?.accentColor || '#60a5fa';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'roster-hero-btn' + (hero.id === activeId ? ' active' : '');
    btn.dataset.heroId = hero.id;
    btn.style.setProperty('--hero-accent', accent);
    btn.innerHTML = `
      <span class="roster-dot" style="background:${escapeHtml(color)};color:${escapeHtml(color)}"></span>
      <span class="roster-hero-meta">
        <span class="roster-hero-name" style="display:block">${escapeHtml(hero.name)}</span>
        <span class="roster-hero-role" style="display:block">${escapeHtml(hero.role || 'Chưa rõ vai trò')}</span>
      </span>
    `;
    btn.onclick = () => {
      listEl.querySelectorAll('.roster-hero-btn').forEach((el) => el.classList.remove('active'));
      btn.classList.add('active');
      renderRosterDetail(hero.id);
    };
    listEl.appendChild(btn);
  });

  renderRosterDetail(activeId);
}

function renderRosterDetail(heroId) {
  const detailEl = document.getElementById('roster-detail');
  const hero = config?.heroes?.[heroId];
  if (!detailEl || !hero) return;

  const color = hero.visualRig?.bodyColor || '#3b82f6';
  const accent = hero.visualRig?.accentColor || '#93c5fd';
  const initial = (hero.name || '?').trim().charAt(0).toUpperCase();
  const titleText = hero.title ? `${hero.title}` : '';
  const bodySpecs = [];
  if (hero.heightCm) bodySpecs.push(`${hero.heightCm} cm`);
  if (hero.weightKg) bodySpecs.push(`${hero.weightKg} kg`);

  const stats = [
    { label: 'Máu (HP)', val: hero.baseHp, sub: hero.hpPerLevel ? `+${hero.hpPerLevel} / cấp` : '' },
    { label: 'Năng lượng', val: hero.baseMana, sub: hero.manaPerLevel ? `+${hero.manaPerLevel} / cấp` : '' },
    { label: 'Sát thương', val: hero.baseDamage, sub: hero.damagePerLevel ? `+${hero.damagePerLevel} / cấp` : '' },
    { label: 'Tầm đánh', val: hero.attackRange, sub: hero.attackCooldown ? `${hero.attackCooldown}s / đòn` : '' },
    { label: 'Tốc chạy', val: hero.speed, sub: hero.projectileSpeed ? `Đạn ${hero.projectileSpeed}` : '' },
  ];

  const skillKeys = ['Q', 'E', 'R'];
  const skillsHtml = skillKeys.map((key) => {
    const sk = hero.skills?.[key];
    if (!sk || !sk.name) {
      return `
        <div class="roster-skill-card">
          <div class="roster-skill-key">${key}</div>
          <div class="roster-skill-body">
            <div class="roster-skill-head">
              <span class="roster-skill-name roster-empty">Đang cập nhật</span>
            </div>
            <p class="roster-skill-desc roster-empty">Kỹ năng này chưa được cấu hình.</p>
          </div>
        </div>
      `;
    }

    const tags = [];
    if (sk.damage) tags.push(`Sát thương: ${sk.damage}`);
    if (sk.heal) tags.push(`Hồi máu: ${sk.heal}`);
    if (sk.healPerSecond) tags.push(`Hồi máu: ${sk.healPerSecond}/giây`);
    if (sk.shield) tags.push(`Giáp: ${sk.shield}`);
    if (sk.range) tags.push(`Tầm: ${sk.range}`);
    if (sk.radius) tags.push(`Phạm vi: ${sk.radius}`);
    if (sk.duration) tags.push(`Thời lượng: ${sk.duration}s`);
    if (sk.stunDuration || sk.stun) tags.push(`Choáng: ${sk.stunDuration || sk.stun}s`);
    if (sk.slow) tags.push(`Làm chậm: ${Math.round(sk.slow * 100)}%`);
    if (sk.throwDistance) tags.push(`Ném xa: ${sk.throwDistance}`);
    if (sk.airborneDuration) tags.push(`Thời gian bay: ${sk.airborneDuration}s`);
    if (sk.flightTime) tags.push(`Thời gian bay: ${sk.flightTime}s`);
    if (sk.stealthDuration) tags.push(`Tàng hình: ${sk.stealthDuration}s`);
    if (sk.damageReduction) tags.push(`Giảm sát thương: ${Math.round(sk.damageReduction * 100)}%`);

    return `
      <div class="roster-skill-card">
        <div class="roster-skill-key" style="border-color:${escapeHtml(accent)};color:${escapeHtml(accent)}">${key}</div>
        <div class="roster-skill-body">
          <div class="roster-skill-head">
            <span class="roster-skill-name">${escapeHtml(sk.name)}</span>
            <div class="roster-skill-costs">
              ${sk.mana != null ? `<span class="roster-cost-pill mana">Mana: ${sk.mana}</span>` : ''}
              ${sk.cooldown != null ? `<span class="roster-cost-pill cd">Hồi chiêu: ${sk.cooldown}s</span>` : ''}
            </div>
          </div>
          <p class="roster-skill-desc">${escapeHtml(sk.desc || 'Đang cập nhật mô tả.')}</p>
          ${tags.length ? `<div class="roster-skill-tags">${tags.map((t) => `<span class="roster-skill-tag">${escapeHtml(t)}</span>`).join('')}</div>` : ''}
        </div>
      </div>
    `;
  }).join('');

  const passiveHtml = hero.passive ? `
      <div class="roster-skill-card">
        <div class="roster-skill-key" title="Nội tại" style="border-color:${escapeHtml(accent)};color:${escapeHtml(accent)}">NT</div>
        <div class="roster-skill-body">
          <div class="roster-skill-head">
            <span class="roster-skill-name">${escapeHtml(hero.passive.name)}</span>
            <div class="roster-skill-costs"><span class="roster-cost-pill">Nội tại</span></div>
          </div>
          <p class="roster-skill-desc">${escapeHtml(hero.passive.desc || '')}</p>
        </div>
      </div>
    ` : '';

  detailEl.innerHTML = `
    <div class="roster-detail-top">
      <div class="roster-preview-box">
        <canvas id="roster-preview-canvas"></canvas>
        <div class="roster-preview-hint">Kéo để xoay 3D</div>
      </div>
      <div class="roster-hero-summary">
        <div class="roster-detail-heading">
          <div class="roster-detail-title">
            <div class="roster-avatar" style="background:${escapeHtml(color)}">${escapeHtml(initial)}</div>
            <div>
              <h4>${escapeHtml(hero.name)}</h4>
              <div class="roster-detail-sub">${escapeHtml(titleText || hero.role || 'Tướng đấu trường')}</div>
            </div>
          </div>
          <div class="roster-badges">
            <span class="roster-badge" style="border-color:${escapeHtml(accent)};color:${escapeHtml(accent)}">${escapeHtml(hero.role || 'Đa dụng')}</span>
            ${bodySpecs.length ? `<span class="roster-badge">${escapeHtml(bodySpecs.join(' • '))}</span>` : ''}
          </div>
        </div>

        <div>
          <h5 class="roster-section-title">Chỉ số cơ bản</h5>
          <div class="roster-stats-grid">
            ${stats.map((s) => `
              <div class="roster-stat-tile">
                <div class="roster-stat-label">${s.label}</div>
                <div class="roster-stat-val">${s.val ?? '-'}</div>
                ${s.sub ? `<div class="roster-stat-sub">${escapeHtml(s.sub)}</div>` : ''}
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    </div>

    <div>
      <h5 class="roster-section-title">Bộ kỹ năng (Q / E / R)</h5>
      <div class="roster-skills-list">
        ${passiveHtml}${skillsHtml}
      </div>
    </div>
  `;

  startRosterPreview(hero);
}

const teamColor = (team) => (team === 'blue' ? '#60a5fa' : '#f87171');

// Khung chat trong trận chỉ hiện khi đang đấu; phòng chờ ARAM có khung chat riêng
function updateAramChat(room) {
  if (room.state !== 'playing') { matchChat.setMatch(null); return; }
  const me = room.players.find((p) => p.id === myId);
  matchChat.setMatch({ type: 'chat', mates: room.players.some((p) => p.id !== myId && p.team === me?.team) });
}

function updateFpsChat(room) {
  if (room?.state !== 'playing') { matchChat.setMatch(null); return; }
  const me = room.members.find((m) => m.id === tacticalGame?.myId);
  matchChat.setMatch({ type: 'fps_chat', mates: room.members.some((m) => m !== me && m.squad === me?.squad) });
}

function appendChat(msg) {
  const log = document.getElementById('lobby-chat-log');
  const div = document.createElement('div');
  const who = document.createElement('b');
  who.style.color = teamColor(msg.team);
  who.textContent = msg.system ? '' : `${msg.name}:`;
  div.append(who, ` ${msg.text}`); // chữ người khác gõ: chỉ chèn dạng chữ, không dùng innerHTML
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
}

function handleRoomState(room) {
  const prevState = currentRoom?.state;
  currentRoom = room;
  updateAramChat(room);
  const isHost = room.hostId === myId;

  if (room.state === 'lobby') {
    currSnap = null;
    if (net) net.reset();
    closeSurrenderDialog();
    document.getElementById('end-overlay').classList.add('hidden');
    showScreen('lobby');
    document.getElementById('lobby-code').textContent = room.code;
    document.getElementById('btn-goto-select').classList.toggle('hidden', !isHost);

    const blueList = document.getElementById('blue-list');
    const redList = document.getElementById('red-list');
    blueList.innerHTML = '';
    redList.innerHTML = '';

    const blues = room.players.filter((p) => p.team === 'blue');
    const reds = room.players.filter((p) => p.team === 'red');
    // Server cũng chặn; ở đây chỉ báo trước lý do
    const teamEmpty = !blues.length || !reds.length;
    document.getElementById('btn-goto-select').disabled = teamEmpty;
    document.getElementById('lobby-msg').textContent = teamEmpty
      ? 'Mỗi đội cần ít nhất 1 người để bắt đầu.'
      : '';
    document.getElementById('blue-count').textContent = blues.length;
    document.getElementById('red-count').textContent = reds.length;
    const totalEl = document.getElementById('lobby-total-count');
    if (totalEl) totalEl.textContent = `${room.players.length}/10`;

    const renderTeamList = (el, list, team) => {
      if (!list.length) {
        const empty = document.createElement('li');
        empty.className = 'empty-slot';
        empty.textContent = 'Chưa có người chơi';
        el.appendChild(empty);
        return;
      }
      for (const p of list) {
        const li = document.createElement('li');
        const isHostPlayer = p.id === room.hostId;
        const isMe = p.id === myId;
        const { frameClass, nameClass, plateClass } = getCosmeticClasses(p.equipped || (isMe ? getAccount()?.equipped : null));
        if (isMe) li.classList.add('is-me');
        if (plateClass) li.classList.add('has-nameplate', plateClass);

        const main = document.createElement('div');
        main.className = 'player-main';
        const avatar = document.createElement('span');
        avatar.className = `player-avatar ${team}${frameClass ? ` ${frameClass}` : ''}`;
        avatar.textContent = (p.name || '?').trim().charAt(0).toUpperCase();
        const nameSpan = document.createElement('span');
        nameSpan.className = `player-name-text${nameClass ? ` ${nameClass}` : ''}`;
        nameSpan.textContent = p.name;
        main.append(avatar, nameSpan);

        const tags = document.createElement('div');
        tags.className = 'player-tags';
        if (isHostPlayer) {
          const b = document.createElement('span');
          b.className = 'p-badge host';
          b.textContent = 'Chủ phòng';
          tags.appendChild(b);
        }
        if (isMe) {
          const b = document.createElement('span');
          b.className = 'p-badge me';
          b.textContent = 'Bạn';
          tags.appendChild(b);
        }
        li.append(main, tags);
        el.appendChild(li);
      }
    };
    renderTeamList(blueList, blues, 'blue');
    renderTeamList(redList, reds, 'red');
  } else if (room.state === 'select') {
    showScreen('select');
    document.getElementById('select-code').textContent = room.code;
    document.getElementById('btn-start-match').classList.toggle('hidden', !isHost);

    const me = room.players.find((p) => p.id === myId);
    document.getElementById('btn-ready').textContent = me?.ready ? 'Hủy sẵn sàng' : 'Sẵn sàng';

    const heroList = Object.values(config.heroes || {});
    const activeHeroId = selectedPreviewHeroId && config.heroes[selectedPreviewHeroId]
      ? selectedPreviewHeroId
      : (me?.heroId && config.heroes[me.heroId] ? me.heroId : heroList[0]?.id);
    selectedPreviewHeroId = activeHeroId;

    // Cột trái (Đội 1 / Xanh) và Cột phải (Đội 2 / Đỏ)
    const renderSelectTeam = (listElId, countElId, teamPlayers) => {
      const listEl = document.getElementById(listElId);
      const countEl = document.getElementById(countElId);
      if (countEl) countEl.textContent = `${teamPlayers.length}/5`;
      if (!listEl) return;
      listEl.innerHTML = '';

      for (let i = 0; i < 5; i++) {
        const p = teamPlayers[i];
        const li = document.createElement('li');
        if (!p) {
          li.className = 'select-slot empty';
          li.textContent = 'Trống';
          listEl.appendChild(li);
          continue;
        }
        const h = config.heroes[p.heroId];
        const imgUrl = h ? getHeroPortrait(h) : '';
        li.className = `select-slot${p.id === myId ? ' is-me' : ''}${p.ready ? ' ready' : ''}`;
        const hName = h?.name || p.heroId || 'Chưa chọn';
        li.innerHTML = `
          ${imgUrl
            ? `<img class="select-slot-avatar" src="${imgUrl}" alt="${escapeHtml(hName)}" />`
            : `<div class="select-slot-avatar hero-portrait-fallback">${escapeHtml(hName.charAt(0).toUpperCase())}</div>`
          }
          <div class="select-slot-info">
            <div class="select-slot-player">${escapeHtml(p.name)}${p.id === room.hostId ? ' 👑' : ''}</div>
            <div class="select-slot-hero">${escapeHtml(hName)}</div>
            <div class="select-slot-status ${p.ready ? 'ok' : 'wait'}">${p.ready ? '✓ Sẵn sàng' : 'Đang chọn...'}</div>
          </div>
        `;
        listEl.appendChild(li);
      }
    };

    renderSelectTeam('select-team-blue', 'select-blue-count', room.players.filter((p) => p.team === 'blue'));
    renderSelectTeam('select-team-red', 'select-red-count', room.players.filter((p) => p.team === 'red'));

    // Ở giữa: Bảng chọn tướng (chỉ ảnh nhân vật + tên tướng)
    const grid = document.getElementById('hero-grid');
    grid.innerHTML = '';
    heroList.forEach((h) => {
      const card = document.createElement('button');
      card.type = 'button';
      const isSelected = activeHeroId === h.id;
      card.className = `hero-card${isSelected ? ' selected' : ''}`;
      const imgUrl = getHeroPortrait(h);
      card.innerHTML = `
        <div class="hero-portrait-wrap">
          ${imgUrl
            ? `<img class="hero-portrait-img" src="${imgUrl}" alt="${escapeHtml(h.name)}" />`
            : `<span class="hero-portrait-fallback">${escapeHtml((h.name || '?').charAt(0).toUpperCase())}</span>`
          }
        </div>
        <div class="hero-card-name">${escapeHtml(h.name)}</div>
      `;
      card.onclick = () => {
        selectedPreviewHeroId = h.id;
        grid.querySelectorAll('.hero-card').forEach((el) => el.classList.remove('selected'));
        card.classList.add('selected');
        renderSelectSkillSummary(h);
        send({ type: 'select_hero', heroId: h.id });
      };
      grid.appendChild(card);
    });

    // Bên phải bảng chọn tướng: Tóm tắt bộ kỹ năng
    renderSelectSkillSummary(config.heroes[activeHeroId]);
  } else if (room.state === 'playing' && prevState !== 'playing') {
    showScreen('game');
    if (renderer) renderer.resize();
    lastLevel = 1;
  }
}

let selectedPreviewHeroId = null;
const heroPortraitCache = new Map();

// Model tướng cho menu (ảnh chân dung + xem 3D): dựng giống hệt trong trận
// (vóc dáng, bo tròn khối, vật liệu gộp) rồi đặt về tư thế đứng yên.
function buildMenuHeroMesh(hero) {
  const fake = {
    id: `menu_${hero.id}`, heroId: hero.id, team: 'blue', x: 0, y: 0,
    aimAngle: 0, anim: 'idle', alive: true, level: 1, combo: 0,
    hp: hero.baseHp || 1, maxHp: hero.baseHp || 1,
  };
  const root = createHeroMesh(fake, hero, false);
  if (!root) return root;
  try {
    polishHeroMesh(root, fake, hero, false);
    updateHeroMesh(root, fake, 0);
    updateHeroPolish(root, fake, 0, 0);
    root.position.set(0, 0, 0);
  } catch (err) {
    console.warn('Không áp được tạo hình trong trận cho model menu:', hero.id, err);
  }
  return root;
}

function getHeroPortrait(hero) {
  if (!hero?.id) return '';
  if (heroPortraitCache.has(hero.id)) return heroPortraitCache.get(hero.id);

  try {
    const size = 160;
    const offCanvas = document.createElement('canvas');
    offCanvas.width = size;
    offCanvas.height = size;
    const r = new THREE.WebGLRenderer({ canvas: offCanvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1);
    r.setSize(size, size, false);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.18;

    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(32, 1, 1, 500);
    cam.position.set(0, 46, 86);
    cam.lookAt(0, 39, 0);

    scene.add(new THREE.AmbientLight(0xf8fafc, 0.95));
    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.95));
    const key = new THREE.DirectionalLight(0xffffff, 1.35);
    key.position.set(45, 90, 90);
    scene.add(key);
    const rim = new THREE.DirectionalLight(hero.visualRig?.accentColor || 0x38bdf8, 0.9);
    rim.position.set(-55, 50, -50);
    scene.add(rim);

    const mesh = buildMenuHeroMesh(hero);
    const root = mesh?.root || mesh;
    if (mesh?.heldSword) mesh.heldSword.visible = true;
    if (root) {
      root.rotation.y = -Math.PI / 2;
      scene.add(root);
    }

    r.render(scene, cam);
    const dataUrl = offCanvas.toDataURL('image/png');
    r.dispose();
    heroPortraitCache.set(hero.id, dataUrl);
    return dataUrl;
  } catch (err) {
    console.warn('Không tạo được ảnh chân dung tướng:', hero.id, err);
    heroPortraitCache.set(hero.id, '');
    return '';
  }
}

function renderSelectSkillSummary(hero) {
  const box = document.getElementById('select-skill-summary');
  if (!box) return;
  if (!hero) {
    box.innerHTML = '<div class="summary-empty">Bấm vào một tướng để xem tóm tắt bộ kỹ năng Q / E / R.</div>';
    return;
  }
  const imgUrl = getHeroPortrait(hero);
  const bodySpecs = [];
  if (hero.heightCm) bodySpecs.push(`${(hero.heightCm / 100).toFixed(2)}m`);
  if (hero.weightKg) bodySpecs.push(`${hero.weightKg}kg`);

  const skillItems = ['Q', 'E', 'R'].map((k) => {
    const sk = hero.skills?.[k];
    if (!sk) return '';
    const metaParts = [];
    if (sk.cooldown != null) metaParts.push(`CD ${sk.cooldown}s`);
    const mana = sk.mana ?? sk.manaCost;
    if (mana != null) metaParts.push(`${mana} MP`);
    return `
      <div class="summary-skill-item">
        <div class="summary-skill-top">
          <span class="summary-skill-key">${k}</span>
          <span class="summary-skill-name">${escapeHtml(sk.name || 'Chưa cập nhật')}</span>
          ${metaParts.length ? `<span class="summary-skill-meta">${escapeHtml(metaParts.join(' • '))}</span>` : ''}
        </div>
        <div class="summary-skill-desc">${escapeHtml(sk.short || sk.desc || sk.description || 'Đang cập nhật mô tả kỹ năng.')}</div>
      </div>
    `;
  }).join('');

  const passiveItem = hero.passive ? `
      <div class="summary-skill-item">
        <div class="summary-skill-top">
          <span class="summary-skill-key" title="Nội tại">NT</span>
          <span class="summary-skill-name">${escapeHtml(hero.passive.name)}</span>
          <span class="summary-skill-meta">Nội tại</span>
        </div>
        <div class="summary-skill-desc">${escapeHtml(hero.passive.short || hero.passive.desc || '')}</div>
      </div>
    ` : '';

  box.innerHTML = `
    <div class="select-panel-title">Tóm tắt bộ kỹ năng</div>
    <div class="summary-hero-head">
      ${imgUrl
        ? `<img class="summary-portrait" src="${imgUrl}" alt="${escapeHtml(hero.name)}" />`
        : `<div class="summary-portrait hero-portrait-fallback">${escapeHtml((hero.name || '?').charAt(0).toUpperCase())}</div>`
      }
      <div class="summary-hero-meta">
        <h3>${escapeHtml(hero.name)}</h3>
        ${hero.title ? `<div class="summary-hero-title">${escapeHtml(hero.title)}</div>` : ''}
        <div class="summary-badges">
          <span class="summary-badge">${escapeHtml(hero.role || 'Tướng')}</span>
          ${bodySpecs.length ? `<span class="summary-badge">${escapeHtml(bodySpecs.join(' • '))}</span>` : ''}
        </div>
      </div>
    </div>
    <div class="summary-stats-row">
      <div class="summary-stat"><span>HP</span><strong>${hero.baseHp ?? '-'}</strong></div>
      <div class="summary-stat"><span>MP</span><strong>${hero.baseMana ?? '-'}</strong></div>
      <div class="summary-stat"><span>Công</span><strong>${hero.baseDamage ?? '-'}</strong></div>
      <div class="summary-stat"><span>Tầm</span><strong>${hero.attackRange ?? '-'}</strong></div>
      <div class="summary-stat"><span>Tốc</span><strong>${hero.speed ?? '-'}</strong></div>
    </div>
    <div class="summary-skills-list">${passiveItem}${skillItems}</div>
  `;
}

// Gửi input 60Hz lên server
setInterval(() => {
  if (currentRoom?.state === 'playing' && currSnap && renderer) {
    const me = currSnap.heroes.find((h) => h.id === myId);
    if (me) {
      renderer.viewerTeam = me.team || renderer.viewerTeam;
      const pos = net?.myDisplayPos() || me;
      const pkt = input.buildInputPacket(renderer, pos.x, pos.y);
      if (ws && ws.readyState === WebSocket.OPEN) {
        net.stampInput(pkt);
        send({ type: 'input', input: pkt });
      }
      const now = performance.now();
      if (pkt.attack && now - lastAttackTime > 380 && me.alive) {
        sound.attack();
        lastAttackTime = now;
      }
    }
  }
}, 1000 / 60);

// Vòng lặp vẽ mở khóa FPS theo màn hình (60/120/144+fps)
let fpsFrames = 0;
let fpsLast = performance.now();
let fpsPrevFrame = 0;
let fpsWorstMs = 0;
let lastHudSnap = null;
let lastHudScoreboard = false;
const pacer = new FramePacer(() => renderer?.setAutoScale(pacer.scale));
function renderLoop(now) {
  requestAnimationFrame(renderLoop);
  if (!pacer.ready(now)) return;
  fpsFrames++;
  if (fpsPrevFrame) fpsWorstMs = Math.max(fpsWorstMs, now - fpsPrevFrame);
  fpsPrevFrame = now;
  if (now - fpsLast >= 500) {
    const avgFps = Math.round((fpsFrames * 1000) / (now - fpsLast));
    // Hiện cả FPS thấp nhất (khung hình chậm nhất) để thấy được giật khung
    const lowFps = fpsWorstMs > 0 ? Math.round(1000 / fpsWorstMs) : avgFps;
    const fps = lowFps < avgFps * 0.8 ? `${avgFps} (min ${lowFps})` : `${avgFps}`;
    fpsWorstMs = 0;
    const ping = net?.ping;
    document.getElementById('hud-fps').textContent =
      ping != null && currentRoom?.state === 'playing' ? `${fps} FPS · ${Math.round(ping)}ms` : `${fps} FPS`;
    fpsFrames = 0;
    fpsLast = now;
  }

  if (currentRoom?.state !== 'playing' || !renderer) return;
  if (!currSnap) {
    const rb = document.getElementById('respawn-banner');
    rb.classList.remove('hidden');
    rb.textContent = 'Đang chờ dữ liệu 60Hz từ server...';
    return;
  }

  // Nội suy theo thời gian server + prediction cho tướng của mình (xem netcode.js)
  const interpSnap = net.buildFrame(myId, now) || currSnap;

  try {
    const focus = deathCam.update(interpSnap, myId, now / 1000, input.keys);
    if (!focus) releaseDeathCam();
    renderer.render(interpSnap, myId, now / 1000, focus);
    skillAudio.update(interpSnap, myId, focus);
    updateDeathCamBar(interpSnap, focus);
    // HUD (DOM) chỉ cập nhật khi có snapshot mới, tránh layout lại mỗi khung hình
    if (currSnap !== lastHudSnap || input.showScoreboard !== lastHudScoreboard) {
      lastHudSnap = currSnap;
      lastHudScoreboard = input.showScoreboard;
      updateHUD(currSnap);
    }
  } catch (err) {
    console.error('Render error:', err);
    const rb = document.getElementById('respawn-banner');
    rb.classList.remove('hidden');
    rb.textContent = 'Lỗi 3D: ' + (err?.message || err);
  }
}

// Dòng dưới "Đang hồi sinh": đang xem ai và các phím dùng được
let deathCamView = null;
function updateDeathCamBar(snap, focus) {
  const view = focus && `${focus.targetId}|${deathCam.mates.length > 0}`;
  if (view === deathCamView) return;
  deathCamView = view;
  document.getElementById('death-cam-bar').classList.toggle('hidden', !focus);
  if (!focus) return;
  const mate = snap.heroes.find((h) => h.id === focus.targetId);
  document.getElementById('death-cam-who').textContent = mate
    ? `Đang xem: ${mate.name} · ${config.heroes?.[mate.heroId]?.name || mate.heroId}`
    : 'Xem tự do';
  document.getElementById('death-cam-mates').classList.toggle('hidden', !deathCam.mates.length);
}

let lastHudHeroId = null;

// Chỉ số của mọi tướng trong trận. Server không gửi địch đang nấp bụi hay tàng hình,
// nên phải nhớ lần thấy gần nhất: thiếu thì tỉ số tụt và bảng Tab lộ ra ai đang nấp.
const scoreRows = new Map();
let scoreTime = 0;

function rememberScores(snap) {
  if (snap.t < scoreTime) scoreRows.clear(); // trận mới
  scoreTime = snap.t;
  for (const h of snap.heroes) scoreRows.set(h.id, h);
}

function scoreTeamHtml(team, title, kills) {
  const rows = [...scoreRows.values()].filter((h) => h.team === team)
    .sort((a, b) => b.kills - a.kills || b.assists - a.assists || a.deaths - b.deaths)
    .map((h) => `<tr class="${h.id === myId ? 'is-me' : ''} ${h.alive ? '' : 'is-dead'}"><td>${escapeHtml(h.name)}</td>
      <td>${escapeHtml(config.heroes?.[h.heroId]?.name || h.heroId)}</td><td>${h.level}</td><td>${h.kills}</td><td>${h.deaths}</td><td>${h.assists}</td></tr>`).join('');
  return `<section class="${team}"><h4>${title} — ${kills}</h4><table>
    <thead><tr><th>Tên</th><th>Tướng</th><th>Cấp</th><th>Hạ</th><th>Chết</th><th>Hỗ trợ</th></tr></thead><tbody>${rows}</tbody></table></section>`;
}

function updateHUD(snap) {
  const mins = String(Math.floor(snap.t / 60)).padStart(2, '0');
  const secs = String(Math.floor(snap.t % 60)).padStart(2, '0');
  document.getElementById('hud-time').textContent = `${mins}:${secs}`;

  rememberScores(snap);
  // Tổng mạng hạ gục 2 phe trên thanh tỉ số
  let blueKills = 0;
  let redKills = 0;
  for (const h of scoreRows.values()) {
    if (h.team === 'blue') blueKills += (h.kills || 0);
    else if (h.team === 'red') redKills += (h.kills || 0);
  }
  const sbBlue = document.getElementById('hud-score-blue');
  const sbRed = document.getElementById('hud-score-red');
  if (sbBlue) sbBlue.textContent = blueKills;
  if (sbRed) sbRed.textContent = redKills;

  const me = snap.heroes.find((h) => h.id === myId);
  if (me) {
    if (me.level > lastLevel) {
      lastLevel = me.level;
      sound.levelUp();
    }
    document.getElementById('hud-level').textContent = me.level;
    document.getElementById('hud-kda').textContent = `${me.kills} / ${me.deaths} / ${me.assists}`;
    const hpPct = me.maxHp > 0 ? Math.max(0, Math.min(100, (me.hp / me.maxHp) * 100)) : 0;
    document.getElementById('hud-hp-fill').style.width = `${hpPct}%`;
    document.getElementById('hud-hp-text').textContent = `${Math.ceil(me.hp)}/${Math.ceil(me.maxHp)}`;
    document.getElementById('hud-hp-bar')?.classList.toggle('low', hpPct > 0 && hpPct < 25);

    const manaPct = me.maxMana > 0 ? Math.max(0, Math.min(100, (me.mana / me.maxMana) * 100)) : 0;
    document.getElementById('hud-mana-fill').style.width = `${manaPct}%`;
    document.getElementById('hud-mana-text').textContent = `${Math.ceil(me.mana)}/${Math.ceil(me.maxMana)}`;
    updateRageBar(me);

    const curBaseExp = config.expTable[me.level - 1] || 0;
    const nextExp = config.expTable[me.level] || curBaseExp + 1;
    const expPct = me.level >= 15 ? 100 : Math.min(100, ((me.exp - curBaseExp) / (nextExp - curBaseExp)) * 100);
    document.getElementById('hud-exp-fill').style.width = `${expPct}%`;

    // Cập nhật ảnh chân dung, tên tướng & tên chiêu Q/E/R chỉ khi đổi tướng hoặc đổi phe
    const hudHeroKey = `${me.heroId}:${me.team}`;
    if (lastHudHeroId !== hudHeroKey) {
      lastHudHeroId = hudHeroKey;
      const hCfg = config.heroes?.[me.heroId];
      const portraitEl = document.getElementById('hud-hero-portrait');
      const fallbackEl = document.getElementById('hud-hero-portrait-fallback');
      const wrapEl = document.getElementById('hud-portrait-wrap');
      if (wrapEl) wrapEl.classList.toggle('red', me.team === 'red');
      if (hCfg) {
        const url = getHeroPortrait(hCfg);
        if (url && portraitEl) {
          portraitEl.src = url;
          portraitEl.classList.remove('hidden');
          fallbackEl?.classList.add('hidden');
        } else if (fallbackEl) {
          fallbackEl.textContent = (hCfg.name || '?').charAt(0).toUpperCase();
          fallbackEl.classList.remove('hidden');
          portraitEl?.classList.add('hidden');
        }
        const nameEl = document.getElementById('hud-hero-name');
        const roleEl = document.getElementById('hud-hero-role');
        if (nameEl) nameEl.textContent = hCfg.name || me.heroId;
        if (roleEl) roleEl.textContent = hCfg.role || '5v5';
        ['Q', 'E', 'R'].forEach((k) => {
          const skNameEl = document.getElementById(`name-${k}`);
          if (skNameEl) skNameEl.textContent = hCfg.skills?.[k]?.name || k;
        });
      }
    }

    setCd('cd-Q', me.cdQ);
    setCd('cd-E', me.cdE);
    setCd('cd-R', me.cdR || me.lockR || 0); // lockR: chờ giữa các thức R của Đạt Trịnh
    if (me.goatRide && me.recastR > 0) document.getElementById('cd-R').textContent = 'HỦY'; // Minh Anh: ấn R lần nữa
    setCd('cd-Flash', me.cdFlash);

    setRecastRing('Q', me.recastQ, me.recastQMax);
    setRecastRing('R', me.recastR, me.recastRMax);
    setRecastRing('E', me.recastE, me.recastEMax);
    updateBlindOverlay(me.blind || 0);
    updateSkillUpgradeUI(me);

    const rb = document.getElementById('respawn-banner');
    rb.classList.toggle('hidden', me.alive);
    if (!me.alive) rb.textContent = `Đang hồi sinh: ${Math.ceil(me.respawn)}s`;
  }

  // Bảng Tab
  const sb = document.getElementById('scoreboard');
  sb.classList.toggle('hidden', !input.showScoreboard);
  if (input.showScoreboard) {
    document.getElementById('scoreboard-teams').innerHTML = scoreTeamHtml('blue', 'ĐỘI XANH', blueKills)
      + scoreTeamHtml('red', 'ĐỘI ĐỎ', redKills);
  }

  // Kết thúc trận
  const endOv = document.getElementById('end-overlay');
  if (snap.winner) {
    endOv.classList.remove('hidden');
    const won = me && snap.winner === me.team;
    document.getElementById('end-title').textContent = won ? 'CHIẾN THẮNG!' : 'THẤT BẠI!';
    const winningTeam = snap.winner === 'blue' ? 'Xanh' : 'Đỏ';
    const losingTeam = snap.surrenderedTeam === 'blue' ? 'Xanh' : 'Đỏ';
    document.getElementById('end-subtitle').textContent = snap.endReason === 'surrender'
      ? `Đội ${losingTeam} đã đầu hàng. Đang quay về phòng...`
      : snap.endReason === 'team_left'
        ? `Đội ${winningTeam === 'Xanh' ? 'Đỏ' : 'Xanh'} đã rời trận hết.`
        : `Đội ${winningTeam} đã phá hủy Nhà chính.`;
    const surrenderEnded = snap.endReason === 'surrender';
    const backButton = document.getElementById('btn-back-lobby');
    backButton.classList.toggle('hidden', !surrenderEnded && currentRoom?.hostId !== myId);
    backButton.textContent = surrenderEnded ? 'Quay lại phòng ngay' : 'Quay lại phòng';
    const note = document.getElementById('end-account-note');
    if (note) {
      const acc = getAccount();
      note.textContent = acc ? `Kết quả trận đã được lưu vào tài khoản ${acc.displayName}.` : '';
      note.classList.toggle('hidden', !acc);
    }
    document.getElementById('btn-surrender').disabled = true;
  } else {
    document.getElementById('btn-surrender').disabled = false;
  }
}

function setCd(id, val) {
  const el = document.getElementById(id);
  if (val > 0.05) {
    el.textContent = val.toFixed(1);
    el.classList.add('active');
  } else {
    el.classList.remove('active');
  }
}

function setRecastRing(key, remain, maxDur) {
  const slot = document.querySelector(`.skill-slot[data-key="${key}"]`);
  if (!slot) return;
  if (remain > 0.05 && maxDur > 0) {
    const deg = Math.max(0, Math.min(360, (remain / maxDur) * 360));
    slot.classList.add('recast-active');
    slot.style.setProperty('--recast-deg', `${deg.toFixed(1)}deg`);
  } else {
    slot.classList.remove('recast-active');
    slot.style.removeProperty('--recast-deg');
  }
}

function updateSkillUpgradeUI(me) {
  const pts = me.skillPoints || 0;
  const lvs = me.skillLevels || { Q: 0, E: 0, R: 0 };
  const availableSkills = config.heroes[me.heroId]?.skills || {};
  for (const key of ['Q', 'E', 'R']) {
    const lv = lvs[key] || 0;
    const maxLv = key === 'R' ? 3 : 6;
    const canUp = pts > 0 && Boolean(availableSkills[key]) && lv < maxLv && (key !== 'R' || me.level >= (lv + 1) * 4);
    const slot = document.querySelector(`.skill-slot[data-key="${key}"]`);
    const upBtn = document.getElementById(`up-${key}`);
    const pipsEl = document.getElementById(`pips-${key}`);
    if (slot) slot.classList.toggle('locked', lv <= 0);
    if (upBtn) upBtn.classList.toggle('hidden', !canUp);
    if (pipsEl) {
      let html = '';
      for (let i = 1; i <= maxLv; i++) {
        html += `<span class="skill-pip ${i <= lv ? 'on' : ''}"></span>`;
      }
      pipsEl.innerHTML = html;
    }
  }
}

init();

// Bách Q: bị mù -> phủ tím toàn màn hình, mờ dần ở 0.35s cuối
let blindOverlayEl = null;
// Thanh Nộ dưới thanh năng lượng (chỉ hiện với tướng có Nộ: Đăng)
let rageBarEl = null;
function updateRageBar(me) {
  const has = typeof me.rage === 'number';
  if (!has && !rageBarEl) return;
  if (!rageBarEl) {
    rageBarEl = document.createElement('div');
    rageBarEl.className = 'bar rage-bar';
    rageBarEl.title = 'Nộ: đầy thanh thì Sung Máu';
    rageBarEl.innerHTML = '<div class="fill"></div><span></span>';
    document.querySelector('#hud-bottom .mana-bar').after(rageBarEl);
  }
  rageBarEl.classList.toggle('hidden', !has);
  if (!has) return;
  const blood = me.blood > 0;
  rageBarEl.classList.toggle('blood', blood);
  rageBarEl.firstElementChild.style.width = `${Math.min(100, me.rage)}%`;
  rageBarEl.lastElementChild.textContent = blood ? `SUNG MÁU ${me.blood.toFixed(1)}s` : `Nộ ${Math.floor(me.rage)}/100`;
}

function updateBlindOverlay(remain) {
  if (!blindOverlayEl) {
    if (remain <= 0) return;
    blindOverlayEl = document.createElement('div');
    blindOverlayEl.id = 'blind-overlay';
    blindOverlayEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:40;opacity:0;transition:opacity 0.12s linear;'
      + 'background:radial-gradient(circle at 50% 50%, rgba(88,28,135,0.97) 0%, rgba(46,16,101,0.99) 60%, rgba(10,4,24,1) 100%);';
    document.body.appendChild(blindOverlayEl);
  }
  const op = remain > 0 ? Math.min(1, remain / 0.35) : 0;
  blindOverlayEl.style.opacity = String(op);
}
