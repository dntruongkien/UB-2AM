// Hai bảng ở màn PLAY và sảnh 7xbet: người đang online và bảng đại gia (top 10 số dư VNĐ).
// Mỗi thẻ .lobby-boards trong index.html là một chỗ hiện, nội dung giống nhau.
import { getAccount } from './account.js';
import { getCosmeticClasses } from './shop.js';

const POLL_MS = 5000;
const ACTIVITY = {
  home: 'Ở sảnh',
  trade: 'Trao đổi',
  aram_room: 'Chờ ARAM',
  aram: 'ARAM',
  valorant_room: 'Chờ VALORANT',
  valorant: 'VALORANT',
  xbet: '7xbet',
  fruit: 'Trái Lạ',
};

let send = () => false;
let shown = '';
let hosts = [];

const active = (id) => document.getElementById(id).classList.contains('active');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function visible() {
  return !document.hidden
    && (active('screen-xbet') || (active('screen-home') && active('home-view-modes')));
}

export function refreshLobbyBoards() {
  if (getAccount()?.displayName && visible()) send({ type: 'lobby_boards' });
}

export function onLobbyBoards({ online, rich }) {
  const myId = getAccount()?.id;
  const sig = JSON.stringify([online, rich, myId]);
  if (sig === shown) return; // không đổi gì thì giữ nguyên, khỏi mất vị trí cuộn
  shown = sig;
  // Mình đứng đầu, sau đó theo tên
  const list = [...online].sort((a, b) => (b.id === myId) - (a.id === myId) || a.name.localeCompare(b.name, 'vi'));
  const onlineHtml = list.map((p) => {
    const c = getCosmeticClasses(p.equipped);
    return `<li class="${p.id === myId ? 'is-me' : ''}">
      <span class="lobby-avatar ${esc(c.frameClass)}" aria-hidden="true">${esc(p.name.charAt(0).toUpperCase())}</span>
      <b class="${esc(c.nameClass)}" title="${esc(p.name)}">${esc(p.name)}</b>
      <small>${p.id === myId ? 'Bạn' : ACTIVITY[p.activity] || ''}</small></li>`;
  }).join('');
  const richHtml = rich.map((r) => `<li class="top${r.rank} ${r.id === myId ? 'is-me' : ''}">
      <i>${r.rank}</i><b title="${esc(r.name)}">${esc(r.name)}</b><span>${r.balance.toLocaleString('en-US')}</span></li>`).join('');
  for (const host of hosts) {
    host.querySelector('h2 span').textContent = `${online.length} người`;
    host.querySelector('ul').innerHTML = onlineHtml;
    host.querySelector('ol').innerHTML = richHtml;
  }
}

export function initLobbyBoards(options) {
  send = options.send;
  hosts = [...document.querySelectorAll('.lobby-boards')];
  for (const host of hosts) {
    host.innerHTML = `<section class="lobby-board">
        <h2><i class="live-dot" aria-hidden="true"></i>Đang online <span></span></h2>
        <ul><li class="lobby-board-empty">Đang tải…</li></ul>
      </section>
      <section class="lobby-board rich">
        <h2>Bảng đại gia <span>Top 10 VNĐ</span></h2>
        <ol><li class="lobby-board-empty">Đang tải…</li></ol>
      </section>`;
  }
  setInterval(refreshLobbyBoards, POLL_MS);
  document.addEventListener('visibilitychange', refreshLobbyBoards);
}
