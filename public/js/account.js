// Tài khoản người chơi: đăng ký, đăng nhập, hồ sơ và thành tích.
// Bắt buộc: phải đăng nhập (hoặc tạo tài khoản) và đặt tên trong game mới vào được sảnh.
// Token đăng nhập lưu trong localStorage nên lần sau mở game vẫn còn đăng nhập.

const AUTH_KEY = 'ub2am_auth';

let authToken = null;
try { authToken = localStorage.getItem(AUTH_KEY); } catch (_) {}
let profile = null;
let opts = { sendAuth: () => {}, getConfig: () => null };
const listeners = [];

export function getAuthToken() {
  return authToken;
}

export function getAccount() {
  return profile;
}

export function onAccountChange(fn) {
  listeners.push(fn);
}

// Chưa đăng nhập hoặc chưa đặt tên trong game -> chưa được vào sảnh
function needsGate() {
  return !profile || !profile.displayName;
}

function emit() {
  listeners.forEach((fn) => {
    try { fn(profile); } catch (err) { console.error(err); }
  });
  renderAccountChip();
  if (needsGate()) openAccountModal();
}

function setToken(token) {
  authToken = token || null;
  try {
    if (authToken) localStorage.setItem(AUTH_KEY, authToken);
    else localStorage.removeItem(AUTH_KEY);
  } catch (_) {}
}

// Gọi khi server báo tài khoản gắn với kết nối (tin welcome / account)
export function setAccountFromServer(acc) {
  if (!acc && authToken) setToken(null); // token hết hạn hoặc không hợp lệ
  profile = acc || null;
  emit();
}

async function api(path, body, method = 'POST', token = authToken) {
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
    if (res.status === 401 && token && token === authToken && path !== '/api/login') {
      setToken(null);
      profile = null;
      emit();
    }
    return { ok: false, error: data.error || `Lỗi server (${res.status}).` };
  }
  return data;
}

// Lưu một cài đặt vào tài khoản (nếu đang đăng nhập)
export function saveAccountSetting(key, value) {
  if (!profile || !authToken) return;
  if (profile.settings && profile.settings[key] === value) return;
  profile.settings = { ...(profile.settings || {}), [key]: value };
  api('/api/profile', { settings: { [key]: value } });
}

// ---------- giao diện ----------
const $ = (id) => document.getElementById(id);

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function renderAccountChip() {
  const btn = $('btn-account');
  if (!btn) return;
  btn.textContent = profile ? `👤 ${profile.displayName || profile.username}` : 'Đăng nhập';
  btn.classList.toggle('logged-in', !!profile);
  btn.title = profile ? 'Xem tài khoản và thành tích' : 'Đăng nhập hoặc tạo tài khoản để lưu thành tích';
}

function setAuthTab(tab) {
  document.querySelectorAll('.account-tab').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  const isReg = tab === 'register';
  document.querySelectorAll('.register-only').forEach((el) => el.classList.toggle('hidden', !isReg));
  $('account-password2').required = isReg;
  $('account-submit').textContent = isReg ? 'Tạo tài khoản' : 'Đăng nhập';
  $('account-password').autocomplete = isReg ? 'new-password' : 'current-password';
  $('account-error').textContent = '';
  $('account-form').dataset.mode = tab;
}

export function openAccountModal() {
  const modal = $('account-modal');
  if (!modal) return;
  const view = !profile ? 'auth' : (!profile.displayName ? 'name' : 'profile');
  const wasOpen = !modal.classList.contains('hidden') && modal.dataset.view === view;
  modal.dataset.view = view;
  modal.classList.remove('hidden');
  modal.classList.toggle('gate', view !== 'profile');
  $('account-close').classList.toggle('hidden', view !== 'profile');
  $('account-auth-view').classList.toggle('hidden', view !== 'auth');
  $('account-name-view').classList.toggle('hidden', view !== 'name');
  $('account-profile-view').classList.toggle('hidden', view !== 'profile');
  if (wasOpen) return;
  if (view === 'profile') {
    profileHistory = null; // có thể là của tài khoản vừa đăng xuất
    renderProfile(profile);
    loadProfile();
  } else if (view === 'name') {
    $('account-name-error').textContent = '';
    $('account-name-hello').textContent = `@${profile.username}`;
    setTimeout(() => $('account-name-input')?.focus(), 50);
  } else {
    setAuthTab($('account-form').dataset.mode || 'login');
    setTimeout(() => $('account-username')?.focus(), 50);
  }
}

function closeAccountModal() {
  if (needsGate()) return; // chưa đăng nhập / chưa đặt tên thì không đóng được
  $('account-modal')?.classList.add('hidden');
}

async function loadProfile() {
  const data = await api('/api/me', null, 'GET');
  if (!data.ok) {
    if (!profile) openAccountModal();
    return;
  }
  profile = data.account;
  emit();
  profileHistory = data.history || [];
  renderProfile(profile);
}

function heroName(id) {
  return opts.getConfig()?.heroes?.[id]?.name || id || '?';
}

// Chế độ đang xem trong hồ sơ. Chưa chọn thì mở chế độ chơi nhiều hơn
let profileMode = null;
let profileHistory = null; // null: chưa tải xong

function renderProfile(acc) {
  const played = (stats) => stats?.matches || 0;
  const mode = profileMode || (played(acc.fpsStats) > played(acc.stats) ? 'valorant' : 'aram');
  const fps = mode === 'valorant';
  document.querySelectorAll('.account-mode').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === mode);
    b.setAttribute('aria-pressed', b.dataset.mode === mode);
  });
  const s = (fps ? acc.fpsStats : acc.stats) || {};
  const rate = s.matches ? Math.round((s.wins / s.matches) * 100) : 0;
  const kda = s.deaths ? ((s.kills + s.assists) / s.deaths).toFixed(2) : (s.kills + s.assists).toFixed(0);
  $('account-hello').textContent = acc.displayName;
  $('account-username-label').textContent = `@${acc.username}`;
  $('account-display-input').value = acc.displayName;
  $('account-stats').innerHTML = [
    ['Trận', s.matches || 0],
    ['Thắng', s.wins || 0],
    ['Thua', s.losses || 0],
    ['Tỉ lệ thắng', `${rate}%`],
    ['Hạ / Chết / Hỗ trợ', `${s.kills || 0} / ${s.deaths || 0} / ${s.assists || 0}`],
    ['KDA', kda],
  ].map(([k, v]) => `<div class="account-stat"><span>${k}</span><b>${escapeHtml(v)}</b></div>`).join('');

  const heroes = Object.entries((fps ? acc.fpsHeroStats : acc.heroStats) || {})
    .sort((a, b) => b[1].matches - a[1].matches)
    .slice(0, 5);
  $('account-heroes').innerHTML = heroes.length
    ? heroes.map(([id, h]) => `<li><b>${escapeHtml(heroName(id))}</b><span>${h.matches} trận · ${h.wins} thắng · ${h.kills}/${h.deaths}/${h.assists}</span></li>`).join('')
    : `<li class="account-empty">Chưa có trận nào. ${fps ? 'Chơi hết một trận trong phòng đấu' : 'Chơi một trận đến khi phá Nhà chính'} để lưu thành tích.</li>`;

  const history = profileHistory?.filter((m) => m.mode === mode);
  if (!history?.length) {
    $('account-history').innerHTML = `<li class="account-empty">${history ? 'Chưa có trận nào.' : 'Đang tải…'}</li>`;
    return;
  }
  $('account-history').innerHTML = history.map((m) => {
    const when = new Date(m.playedAt * 1000)
      .toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const kda = `${m.kills}/${m.deaths}/${m.assists}`;
    const line = fps ? `${kda} · ${m.dmg.toLocaleString('vi-VN')} sát thương` : `Lv.${m.level} · ${kda}`;
    return `<li class="${m.won ? 'won' : 'lost'}"><b>${m.won ? 'THẮNG' : 'THUA'}${fps ? ` ${escapeHtml(m.score)}` : ''}</b><span>${escapeHtml(heroName(m.heroId))} · ${line} · ${Math.floor(m.duration / 60)} phút</span><small>${when}</small></li>`;
  }).join('');
}

async function submitAuth(e) {
  e.preventDefault();
  const mode = $('account-form').dataset.mode || 'login';
  const username = $('account-username').value.trim();
  const password = $('account-password').value;
  const errEl = $('account-error');
  errEl.textContent = '';
  if (mode === 'register' && password !== $('account-password2').value) {
    errEl.textContent = 'Hai lần nhập mật khẩu không khớp.';
    return;
  }
  const btn = $('account-submit');
  btn.disabled = true;
  const body = { username, password };
  const data = await api(mode === 'register' ? '/api/register' : '/api/login', body);
  btn.disabled = false;
  if (!data.ok) {
    errEl.textContent = data.error;
    return;
  }
  setToken(data.token);
  profile = data.account;
  $('account-password').value = '';
  $('account-password2').value = '';
  opts.sendAuth(authToken);
  emit(); // chưa có tên trong game -> chuyển sang bước đặt tên
  closeAccountModal(); // đã có tên -> vào sảnh luôn
}

async function submitGameName(e) {
  e.preventDefault();
  const name = $('account-name-input').value.trim();
  const errEl = $('account-name-error');
  errEl.textContent = '';
  if (name.length < 2) {
    errEl.textContent = 'Tên trong game cần ít nhất 2 ký tự.';
    return;
  }
  const btn = $('account-name-submit');
  btn.disabled = true;
  const data = await api('/api/profile', { displayName: name });
  btn.disabled = false;
  if (!data.ok) {
    errEl.textContent = data.error;
    return;
  }
  profile = data.account;
  opts.sendAuth(authToken);
  emit();
  closeAccountModal();
}

async function saveDisplayName() {
  const name = $('account-display-input').value.trim();
  const msg = $('account-profile-msg');
  if (!name) return;
  const data = await api('/api/profile', { displayName: name });
  if (!data.ok) {
    msg.textContent = data.error;
    return;
  }
  profile = data.account;
  opts.sendAuth(authToken); // để server cập nhật tên trong phòng
  emit();
  renderProfile(profile);
  msg.textContent = 'Đã lưu tên hiển thị.';
}

async function changePassword() {
  const msg = $('account-profile-msg');
  const oldPassword = $('account-old-pass').value;
  const newPassword = $('account-new-pass').value;
  const data = await api('/api/password', { oldPassword, newPassword });
  msg.textContent = data.ok ? 'Đã đổi mật khẩu. Các máy khác đã bị đăng xuất.' : data.error;
  if (data.ok) {
    $('account-old-pass').value = '';
    $('account-new-pass').value = '';
  }
}

async function logout() {
  await api('/api/logout');
  setToken(null);
  profile = null;
  opts.sendAuth('');
  $('account-form').dataset.mode = 'login';
  emit(); // quay lại màn đăng nhập
}

export function initAccountUI(options) {
  opts = { ...opts, ...options };
  $('btn-account')?.addEventListener('click', openAccountModal);
  $('account-close')?.addEventListener('click', closeAccountModal);
  $('account-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'account-modal') closeAccountModal();
  });
  document.querySelectorAll('.account-tab').forEach((b) => {
    b.addEventListener('click', () => setAuthTab(b.dataset.tab));
  });
  $('account-form')?.addEventListener('submit', submitAuth);
  $('account-name-form')?.addEventListener('submit', submitGameName);
  $('account-save-name')?.addEventListener('click', saveDisplayName);
  $('account-change-pass')?.addEventListener('click', changePassword);
  document.querySelectorAll('.account-mode').forEach((b) => {
    b.addEventListener('click', () => {
      profileMode = b.dataset.mode;
      renderProfile(profile);
    });
  });
  $('account-logout')?.addEventListener('click', logout);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('account-modal')?.classList.contains('hidden')) closeAccountModal();
  });
  renderAccountChip();
  // Chưa có token đăng nhập: hiện màn đăng nhập ngay khi mở link game.
  // Có token: chờ server xác nhận (tin welcome) rồi mới quyết định.
  if (!authToken) openAccountModal();
}
