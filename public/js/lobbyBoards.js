// Hai bảng ở sảnh chính: người đang online và bảng đại gia (top 10 số dư VNĐ).
import { getAccount } from './account.js';
import { getCosmeticClasses } from './shop.js';

const POLL_MS = 5000;
const ACTIVITY = {
  home: 'Ở sảnh',
  trade: 'Đang trao đổi',
  aram_room: 'Phòng chờ ARAM',
  aram: 'Đang đánh ARAM',
  valorant_room: 'Phòng chờ VALORANT',
  valorant: 'Đang đánh VALORANT',
  xbet: 'Đang chơi 7xbet',
};

let send = () => false;
let shown = '';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function visible() {
  return !document.hidden
    && $('screen-home').classList.contains('active')
    && $('home-view-main').classList.contains('active');
}

export function refreshLobbyBoards() {
  if (getAccount()?.displayName && visible()) send({ type: 'lobby_boards' });
}

export function onLobbyBoards({ online, rich }) {
  const myId = getAccount()?.id;
  const sig = JSON.stringify([online, rich, myId]);
  if (sig === shown) return; // không đổi gì thì giữ nguyên, khỏi mất vị trí cuộn
  shown = sig;
  $('lobby-online-count').textContent = `${online.length} người`;
  // Mình đứng đầu, sau đó theo tên
  const list = [...online].sort((a, b) => (b.id === myId) - (a.id === myId) || a.name.localeCompare(b.name, 'vi'));
  $('lobby-online').innerHTML = list.map((p) => {
    const c = getCosmeticClasses(p.equipped);
    return `<li class="${p.id === myId ? 'is-me' : ''}">
      <span class="lobby-avatar ${esc(c.frameClass)}" aria-hidden="true">${esc(p.name.charAt(0).toUpperCase())}</span>
      <b class="${esc(c.nameClass)}">${esc(p.name)}</b>
      <small>${p.id === myId ? 'Bạn' : ACTIVITY[p.activity] || ''}</small></li>`;
  }).join('');
  $('lobby-rich').innerHTML = rich.map((r) => `<li class="top${r.rank} ${r.id === myId ? 'is-me' : ''}">
      <i>${r.rank}</i><b title="${esc(r.name)}">${esc(r.name)}</b><span>${r.balance.toLocaleString('en-US')}</span></li>`).join('');
}

export function initLobbyBoards(options) {
  send = options.send;
  setInterval(refreshLobbyBoards, POLL_MS);
  document.addEventListener('visibilitychange', refreshLobbyBoards);
}
