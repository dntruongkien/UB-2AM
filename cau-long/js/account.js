// Tài khoản, hồ sơ và bảng xếp hạng. Server: ranking.py. Mở game bằng choi.py (không có server online) thì phần này tự báo.
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const KEY = 'cau-long-tai-khoan';

let hooks = null;          // { collect(), apply(data), openSheet(id), click() }
let user = null, mode = 'don', creating = false;
let lastSaved = '', saveTimer = 0, waitResult = false;

export const token = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
const setToken = (t) => { try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); } catch { /* chế độ ẩn danh */ } };

async function api(path, body, keepalive = false) {
  let res, data = null;
  try {
    res = await fetch(`/api/${path}`, {
      method: body ? 'POST' : 'GET', keepalive,
      headers: { ...(token() ? { Authorization: `Bearer ${token()}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    data = await res.json();
  } catch { /* server cũ, server một máy, hoặc mất mạng */ }
  if (data && res.ok) return data;
  if (res?.status === 401 && data) { setToken(''); setUser(null); }
  throw new Error(data?.error || (res ? 'Cần server online bản mới: mở choi-online.bat, hoặc gõ R rồi Enter trong cửa sổ của nó nếu đang mở.' : 'Không kết nối được server.'));
}

// ---------- Lưu tên, trang phục, phím theo tài khoản ----------
const snapshot = () => JSON.stringify(hooks.collect());
export function changed() {
  if (!hooks || !user) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(push, 1200);
}
function push(leaving = false) {
  clearTimeout(saveTimer);
  if (!user || snapshot() === lastSaved) return;
  const now = snapshot(), settings = JSON.parse(now);
  lastSaved = now; user.name = settings.name;
  api('luu', { name: settings.name, settings }, leaving).catch(() => { lastSaved = ''; });
}

function setUser(u, fresh = false) {
  user = u;
  if (u && fresh) {
    if (Object.keys(u.settings).length) { hooks.apply({ ...u.settings, name: u.name }); lastSaved = snapshot(); }
    else { hooks.apply({ name: u.name }); lastSaved = ''; push(); }           // tài khoản mới: giữ đồ đang mặc
  }
  drawButton();
}
function drawButton() {
  const b = $('accBtn');
  b.replaceChildren(el('span', '', user ? 'Tài khoản' : 'Đăng nhập'), ...(user ? [el('b', '', user.ratings.don.elo)] : []));
  b.title = user ? `@${user.username}` : 'Đăng nhập để lưu dữ liệu và tính Elo';
}

// ---------- Hộp tài khoản ----------
function note(text, bad = true) { $('accNote').textContent = text; $('accNote').className = bad ? 'bad' : 'good'; }

function drawAccount() {
  note('');
  $('accForm').hidden = !!user; $('accProfile').hidden = !user;
  $('accTitle').textContent = user ? user.name : creating ? 'Tạo tài khoản' : 'Đăng nhập';
  if (!user) {
    $('accUserHint').hidden = !creating;
    $('accPass').autocomplete = creating ? 'new-password' : 'current-password';
    $('accGo').textContent = creating ? 'Tạo tài khoản' : 'Đăng nhập';
    $('accSwitch').textContent = creating ? 'Đã có tài khoản? Đăng nhập' : 'Chưa có tài khoản? Tạo mới';
    return;
  }
  $('accName').textContent = `@${user.username}`;
  const { don, doi } = user.ratings, t = user.total;
  const elo = [['Elo đơn', don]];
  if (doi.matches) elo.push(['Elo đôi', doi]);
  $('accElo').replaceChildren(...elo.map(([label, r]) => {
    const box = el('div');
    box.append(el('span', '', label), el('strong', '', r.elo), el('small', '', r.matches ? `Cao nhất ${r.peak}` : 'Chưa đấu trận tính Elo'));
    return box;
  }));
  const rows = [
    ['Trận online', t.matches], ['Thắng', t.matches ? `${t.wins} (${Math.round(t.wins / t.matches * 100)}%)` : 0],
    ['Điểm ăn trực tiếp', t.winners], ['Lỗi tự đánh hỏng', t.errors], ['Số cú đập', t.smashes],
    ['Đập nhanh nhất', t.topSmash ? `${t.topSmash} km/h` : 'Chưa có'], ['Pha cầu dài nhất', t.longest ? `${t.longest} lần chạm` : 'Chưa có'],
  ];
  $('accStats').replaceChildren(...rows.map(([k, v]) => { const r = el('div'); r.append(el('dt', '', k), el('dd', '', v)); return r; }));
  $('accRecentHead').hidden = !user.recent.length;
  $('accRecent').replaceChildren(...user.recent.map((m) => {
    const tr = el('tr', m.won ? 'won' : 'lost');
    const day = new Date(m.played * 1000).toLocaleDateString('vi-VN', { day: 'numeric', month: 'numeric' });
    tr.append(el('td', '', m.won ? 'Thắng' : 'Thua'), el('td', '', m.vs), el('td', 'num', m.forfeit ? 'Bỏ trận' : m.score.join(' - ')),
      el('td', 'num', m.elo === null ? '' : signed(m.elo)), el('td', 'num', day));
    return tr;
  }));
}
const signed = (n) => (n < 0 ? `−${-n}` : `+${n}`);

export function openAccount() {
  if (user) refreshUser();
  drawAccount(); hooks.openSheet('account');
  if (!user) $('accUser').focus();
}
async function refreshUser(fresh = false) {
  try {
    const d = await api('toi');
    if (fresh) setUser(d.user, true); else { user = { ...d.user, name: user?.name || d.user.name }; drawButton(); }
    if (!$('account').hidden) drawAccount();
  } catch { /* 401 đã tự đăng xuất; mất mạng thì giữ số cũ */ }
}

async function submit(e) {
  e.preventDefault();
  hooks.click();
  $('accGo').disabled = true; note('');
  try {
    const name = hooks.collect().name;
    const d = await api(creating ? 'dang-ky' : 'dang-nhap', {
      username: $('accUser').value, password: $('accPass').value, ...(creating && name !== 'Bạn' ? { name } : {}),
    });
    setToken(d.token); $('accPass').value = '';
    setUser(d.user, true); drawAccount();
    if (creating) note('Đã tạo tài khoản. Trận online với người cũng đăng nhập sẽ tính Elo.', false);
  } catch (err) { note(err.message); }
  $('accGo').disabled = false;
}

async function changePassword(e) {
  e.preventDefault();
  try {
    await api('doi-mat-khau', { old: $('accOld').value, password: $('accNew').value });
    $('accOld').value = $('accNew').value = ''; $('accPassBox').open = false;
    note('Đã đổi mật khẩu. Các máy khác phải đăng nhập lại.', false);
  } catch (err) { note(err.message); }
}

async function logout() {
  hooks.click(); push();
  try { await api('dang-xuat', {}); } catch { /* vẫn đăng xuất ở máy này */ }
  setToken(''); creating = false; setUser(null); drawAccount();
}

// ---------- Bảng xếp hạng ----------
export async function openRanking() { hooks.openSheet('ranking'); await drawRanking(); }
async function drawRanking() {
  $('rankNote').textContent = $('rankRows').children.length ? '' : 'Đang tải…';
  try {
    const d = await api(`bang-xep-hang?loai=${mode}`);
    $('rankModes').hidden = !d.doubles;
    [...$('rankModes').children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === mode)));
    $('rankTable').hidden = !d.rows.length;
    $('rankRows').replaceChildren(...d.rows.map((r) => {
      const tr = el('tr', user?.username === r.username ? 'me' : ''), who = el('td', 'who');
      who.append(el('strong', '', r.name), el('small', '', `@${r.username}`));
      tr.append(el('td', 'num', r.rank), who, el('td', 'num', `${r.wins} - ${r.matches - r.wins}`), el('td', 'num elo', r.elo));
      return tr;
    }));
    $('rankNote').textContent = d.rows.length ? (user ? '' : 'Đăng nhập rồi đấu online để có tên ở đây.')
      : 'Chưa có trận nào tính Elo. Hai người cùng đăng nhập rồi đấu online là có tên ở đây.';
  } catch (err) { $('rankTable').hidden = true; $('rankRows').replaceChildren(); $('rankNote').textContent = err.message; }
}

// ---------- Trận online ----------
/** Dòng chữ lúc vào trận: có tính Elo không. Server cũ không gửi gì thì trả về ''. */
export function startNote(acc) {
  waitResult = !!acc;
  if (!acc) return '';
  return acc.ranked && acc.elos.length > 2 ? 'Trận tính Elo đôi' : acc.ranked ? `Trận tính Elo: ${acc.elos.join(' gặp ')}` : acc.why;
}
const teamScore = (match) => ({ s: [...(match.state === 'over' ? match.history.at(-1) || match.score : match.score)], g: [...match.games] });
export function score(net, match) { if (waitResult) net.raw({ t: 'score', ...teamScore(match) }); }
export function report(net, match, w, me) {
  $('endElo').hidden = !waitResult;
  if (!waitResult) return;
  $('endElo').textContent = 'Đang lưu kết quả…'; $('endElo').className = '';
  net.raw({ t: 'result', w, ...teamScore(match), st: { ...match.players[me].stats, longest: match.longest } });
}
export const hideResult = () => { $('endElo').hidden = true; };
/** Server đã chốt trận. Trả về câu để hiện khi đối thủ bỏ trận (không có màn kết quả). */
export function result(d) {
  const elo = Number.isFinite(d.after) ? `Elo ${d.before} → ${d.after} (${signed(d.after - d.before)})` : d.text;
  $('endElo').textContent = elo;
  $('endElo').className = Number.isFinite(d.after) ? (d.won ? 'up' : 'down') : '';
  if (user) refreshUser();
  return d.forfeit ? `${d.won ? 'Bạn được xử thắng. ' : ''}${elo}` : '';
}

export function mount(h) {
  hooks = h;
  drawButton();
  $('accBtn').onclick = () => { h.click(); openAccount(); };
  $('rankBtn').onclick = () => { h.click(); openRanking(); };
  $('accForm').onsubmit = submit;
  $('accSwitch').onclick = () => { creating = !creating; drawAccount(); $('accUser').focus(); };
  $('accPassForm').onsubmit = changePassword;
  $('accLogout').onclick = logout;
  [...$('rankModes').children].forEach((b) => { b.onclick = () => { h.click(); mode = b.dataset.k; drawRanking(); }; });
  addEventListener('pagehide', () => push(true));
  if (token()) refreshUser(true);
}
