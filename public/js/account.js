// Tài khoản người chơi: đăng ký, đăng nhập, hồ sơ và thành tích.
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

function emit() {
  listeners.forEach((fn) => {
    try { fn(profile); } catch (err) { console.error(err); }
  });
  renderAccountChip();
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

async function api(path, body, method = 'POST') {
  const headers = { 'Content-Type': 'application/json' };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  let res;
  try {
    res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch (_) {
    return { ok: false, error: 'Không kết nối được tới server.' };
  }
  let data = {};
  try { data = await res.json(); } catch (_) {}
  if (!res.ok || !data.ok) {
    if (res.status === 401 && authToken && path !== '/api/login') {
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
  btn.textContent = profile ? `👤 ${profile.displayName}` : 'Đăng nhập';
  btn.classList.toggle('logged-in', !!profile);
  btn.title = profile ? 'Xem tài khoản và thành tích' : 'Đăng nhập hoặc tạo tài khoản để lưu thành tích';
}

function setAuthTab(tab) {
  document.querySelectorAll('.account-tab').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  const isReg = tab === 'register';
  document.querySelectorAll('.register-only').forEach((el) => el.classList.toggle('hidden', !isReg));
  $('account-submit').textContent = isReg ? 'Tạo tài khoản' : 'Đăng nhập';
  $('account-password').autocomplete = isReg ? 'new-password' : 'current-password';
  $('account-error').textContent = '';
  $('account-form').dataset.mode = tab;
}

export function openAccountModal() {
  const modal = $('account-modal');
  if (!modal) return;
  modal.classList.remove('hidden');
  $('account-auth-view').classList.toggle('hidden', !!profile);
  $('account-profile-view').classList.toggle('hidden', !profile);
  if (profile) {
    renderProfile(profile, null);
    loadProfile();
  } else {
    setAuthTab('login');
    setTimeout(() => $('account-username')?.focus(), 50);
  }
}

function closeAccountModal() {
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
  renderProfile(profile, data.history || []);
}

function heroName(id) {
  return opts.getConfig()?.heroes?.[id]?.name || id || '?';
}

function renderProfile(acc, history) {
  const s = acc.stats || {};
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

  const heroes = Object.entries(acc.heroStats || {})
    .sort((a, b) => b[1].matches - a[1].matches)
    .slice(0, 5);
  $('account-heroes').innerHTML = heroes.length
    ? heroes.map(([id, h]) => `<li><b>${escapeHtml(heroName(id))}</b><span>${h.matches} trận · ${h.wins} thắng · ${h.kills}/${h.deaths}/${h.assists}</span></li>`).join('')
    : '<li class="account-empty">Chưa có trận nào. Chơi một trận đến khi phá Nhà chính để lưu thành tích.</li>';

  if (history) {
    $('account-history').innerHTML = history.length
      ? history.map((m) => {
        const d = new Date(m.playedAt * 1000);
        const mins = Math.floor(m.duration / 60);
        const when = d.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
        return `<li class="${m.won ? 'won' : 'lost'}"><b>${m.won ? 'THẮNG' : 'THUA'}</b><span>${escapeHtml(heroName(m.heroId))} · Lv.${m.level} · ${m.kills}/${m.deaths}/${m.assists} · ${mins} phút</span><small>${when}</small></li>`;
      }).join('')
      : '<li class="account-empty">Chưa có trận nào.</li>';
  }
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
  if (mode === 'register') body.displayName = $('account-display-new').value.trim() || $('player-name')?.value || '';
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
  emit();
  openAccountModal();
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
  renderProfile(profile, null);
  msg.textContent = 'Đã lưu tên hiển thị.';
}

async function changePassword() {
  const msg = $('account-profile-msg');
  const oldPassword = $('account-old-pass').value;
  const newPassword = $('account-new-pass').value;
  const data = await api('/api/password', { oldPassword, newPassword });
  msg.textContent = data.ok ? 'Đã đổi mật khẩu.' : data.error;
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
  emit();
  closeAccountModal();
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
  $('account-save-name')?.addEventListener('click', saveDisplayName);
  $('account-change-pass')?.addEventListener('click', changePassword);
  $('account-logout')?.addEventListener('click', logout);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('account-modal')?.classList.contains('hidden')) closeAccountModal();
  });
  renderAccountChip();
}
