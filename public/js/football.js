// 7xbet — Bet Bóng (tiền ảo VNĐ, chỉ để giải trí)
// Server (server/football.py) đá trận, tính tỷ lệ và giữ tiền; file này lo bảng kèo, phiếu cược và âm thanh.
// Phần nhìn sân bóng 3D nằm ở footballPitch.js.
import { FootballPitch, kitColors } from './footballPitch.js';

const STORAGE_LOG = 'ub2am_fb_log_v1';
const MIN_BET = 1000;
const GRID = [0, 1, 2, 3, 4];
const PARLAY = ['1x2', 'hcap', 'total', 'next']; // các loại kèo xiên được, mỗi loại một cửa
const FORM_NAME = { T: 'thắng', H: 'hòa', B: 'thua' };

const fmt = (n) => Math.floor(Number(n) || 0).toLocaleString('en-US');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const odd = (x) => (x == null ? '' : x < 10 ? x.toFixed(2) : x < 30 ? x.toFixed(1) : String(x));
const signed = (x) => (x > 0 ? `+${x}` : String(x));

/** Chữ đen hay trắng thì dễ đọc hơn trên màu áo này. */
function ink(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 140 ? '#15100b' : '#ffffff';
}

function short(n) {
  for (const [v, u] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) {
    if (n >= v) return `${Math.floor((n / v) * 10) / 10}${u}`;
  }
  return String(n);
}

export class FootballGame {
  constructor({ onClose, getPlayerName, getWalletBalance, send }) {
    this.onClose = onClose;
    this.getPlayerName = getPlayerName;
    this.send = send;
    this.active = false;
    this.pitch = null;
    this.state = null;
    this.balance = Number(getWalletBalance()) || 0;
    this.mode = 'single'; // 'single' | 'parlay'
    this.picks = []; // các cửa đang chọn { no, market, sel, line }; cược đơn chỉ có tối đa một
    this.cashing = null; // id phiếu đang chờ rút tiền
    this.stake = 0;
    this.inFlight = false;
    this.cells = new Map(); // nút kèo đang hiện: khoá -> { el, odds }
    this.log = this._loadLog();
    this._cacheDom();
    this._bind();
  }

  _loadLog() {
    try {
      const v = JSON.parse(localStorage.getItem(STORAGE_LOG));
      return Array.isArray(v) ? v : [];
    } catch (_) { return []; }
  }

  _cacheDom() {
    const $ = (id) => document.getElementById(`fb-${id}`);
    this.el = Object.fromEntries(['canvas', 'home', 'away', 'score', 'clock', 'intro', 'flash', 'toast', 'viewers', 'feed', 'prob', 'stats',
      'odds', 'mine', 'mine-count', 'legs', 'slip-name', 'slip-odds', 'stake', 'win', 'btn-bet', 'balance', 'player-name', 'player-avatar',
      'modal', 'modal-title', 'modal-body'].map((k) => [k, $(k)]));
    this.el.screen = document.getElementById('screen-football');
  }

  _bind() {
    const on = (id, fn) => document.getElementById(`fb-${id}`).addEventListener('click', fn);
    on('btn-exit', () => this.close());
    on('btn-rules', () => this._openRules());
    on('btn-log', () => this._openLog());
    on('modal-close', () => this.el.modal.classList.add('hidden'));
    this.el.modal.addEventListener('click', (e) => { if (e.target === this.el.modal) this.el.modal.classList.add('hidden'); });
    on('btn-all', () => { this.stake = this.balance; this._tone('chip'); this._renderSlip(); });
    on('btn-clear', () => { this.stake = 0; this._tone('chip'); this._renderSlip(); });
    on('btn-bet', () => this._bet());
    this.el.screen.querySelectorAll('[data-chip]').forEach((b) => b.addEventListener('click', () => {
      this.stake = Math.min(this.balance, this.stake + Number(b.dataset.chip));
      this._tone('chip');
      this._renderSlip();
    }));
    this.el.screen.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => this._tab(b.dataset.tab)));
    this.el.odds.addEventListener('click', (e) => {
      const b = e.target.closest('[data-key]');
      if (b) this._choose(b.dataset.key);
    });
    this.el.screen.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => this._setMode(b.dataset.mode)));
    this.el.legs.addEventListener('click', (e) => {
      const b = e.target.closest('[data-drop]');
      if (b) this._setPicks(this.picks.filter((p) => p.market !== b.dataset.drop));
    });
    this.el.mine.addEventListener('click', (e) => {
      const b = e.target.closest('[data-cash]');
      if (b) this._cashOut(b.dataset.cash);
    });
  }

  // ================= mở / đóng =================
  open() {
    this.active = true;
    this.state = null;
    this.picks = [];
    this.cashing = null;
    this.inFlight = false;
    const name = (this.getPlayerName() || 'Player').trim();
    this.el['player-name'].textContent = name;
    this.el['player-avatar'].textContent = name.charAt(0).toUpperCase();
    if (!this.pitch) {
      try {
        this.pitch = new FootballPitch(this.el.canvas);
        this.pitch.onKick = (power) => this._tone('kick', power);
      } catch (err) {
        console.warn('[football] Không dựng được sân 3D:', err); // vẫn cược được bằng bảng kèo và diễn biến chữ
      }
    }
    this._tab('odds');
    this._renderSlip();
    this.send({ type: 'fb_join' });
    this._crowdOn();
    this.last = performance.now();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame((t) => this._loop(t));
  }

  onReconnect() {
    if (!this.active) return;
    this.inFlight = false;
    this.cashing = null;
    this.state = null;
    this.send({ type: 'fb_join' });
    this._sendSlip();
  }

  close() {
    this.active = false;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.goalTimer);
    this.send({ type: 'fb_leave' });
    this.el.modal.classList.add('hidden');
    this.crowd?.gain.gain.setTargetAtTime(0, this.audio.currentTime, 0.2);
    this.onClose?.();
  }

  setAccountBalance(balance) {
    this.balance = Math.max(0, Math.floor(Number(balance) || 0));
    if (this.active) this._renderSlip();
  }

  _loop(t) {
    if (!this.active) return;
    this.raf = requestAnimationFrame((n) => this._loop(n));
    const dt = Math.min(0.1, Math.max(0, (t - this.last) / 1000));
    this.last = t;
    this.pitch?.render(dt);
    if (this.state) this._renderClock();
  }

  // ================= tin từ server =================
  onServerMessage(msg) {
    if (!this.active) return;
    if (msg.type === 'fb_state') this._apply(msg);
    else if (msg.type === 'fb_bet_ok') {
      this.inFlight = false;
      this._setPicks([]);
      this._tone('bet');
      this._toast(`Đã cược ${short(msg.stake)} vào ${msg.label} @${odd(msg.odds)}`, 'win');
    } else if (msg.type === 'fb_error') {
      this.inFlight = false;
      this.cashing = null;
      this._renderCash();
      this._toast(msg.message || 'Có lỗi khi đặt cược.', 'warn');
      this._renderSlip();
    } else if (msg.type === 'fb_result') this._onResult(msg);
  }

  _apply(st) {
    const prev = this.state, first = !prev, step = `${st.no}:${st.phase}:${st.t}`, fresh = step !== this.step;
    this.step = step;
    this.state = st;
    this.deadline = performance.now() + st.remainingMs;
    if (first || prev.no !== st.no) {
      this.el.flash.classList.add('hidden');
      const [home, away] = kitColors(st.teams);
      this.el.screen.style.setProperty('--fb-home', home);
      this.el.screen.style.setProperty('--fb-away', away);
      this.el.screen.style.setProperty('--fb-home-ink', ink(home));
      this.el.screen.style.setProperty('--fb-away-ink', ink(away));
      this._buildOdds();
    }
    const valid = this.picks.filter((p) => this._pickValid(p));
    if (valid.length < this.picks.length) {
      this.picks = valid;
      this._sendSlip();
      this._toast('Kèo bạn chọn vừa đổi mốc, chọn lại nhé.', 'warn');
    }
    this.pitch?.sync(st, first || document.hidden);
    if (!first && fresh) this._sounds(prev, st);
    clearTimeout(this.goalTimer);
    // đợi bóng vào lưới rồi mới nhảy tỷ số
    if (!first && fresh && st.play.fx?.type === 'goal') {
      this.goalTimer = setTimeout(() => {
        this._render();
        const g = st.goals[st.goals.length - 1];
        this._flash(`<b>VÀO!</b><span>${esc(g.name)} ${g.minute}'${g.pen ? ' (phạt đền)' : ''}</span>`, g.side ? 'away' : 'home', 3000);
      }, this.pitch?.goalDelay || 0);
    } else this._render();
    if (!first && fresh && st.play.kind === 'F') this._flash(`<b>PHẠT ĐỀN</b><span>${esc(st.teams[st.play.side].name)}</span>`, st.play.side ? 'away' : 'home', 1900);
  }

  _onResult(r) {
    for (const b of r.bets) this.log.unshift({ no: r.no, match: `${r.home} - ${r.away}`, score: r.live ? null : r.score.join(' - '), label: b.label, stake: b.stake, odds: b.odds, status: b.status, payout: b.payout });
    this.log = this.log.slice(0, 40);
    try { localStorage.setItem(STORAGE_LOG, JSON.stringify(this.log)); } catch (_) {}
    const text = r.net > 0 ? `Thắng +${fmt(r.net)} VNĐ` : r.net < 0 ? `Thua ${fmt(-r.net)} VNĐ` : 'Hoàn tiền cược';
    this._tone(r.net > 0 ? 'win' : 'lose');
    if (r.bets[0].status === 'cash') {
      this.cashing = null;
      this._toast(`Đã rút ${fmt(r.payout)} VNĐ`, 'win');
    } else if (r.live) this._toast(`${r.bets.length > 1 ? `${r.bets.length} cược` : r.bets[0].label}: ${text}`, r.net > 0 ? 'win' : 'warn');
  }

  // ================= hiển thị trận đấu =================
  _render() {
    const st = this.state;
    if (!st) return;
    this.el.home.textContent = st.teams[0].name;
    this.el.away.textContent = st.teams[1].name;
    this.el.score.textContent = `${st.score[0]} - ${st.score[1]}`;
    this.el.viewers.textContent = `${st.viewers} người đang xem`;
    this._renderClock();
    this._renderIntro();
    this._renderFeed();
    this._renderStats();
    this._renderOdds();
    this._renderMine();
    this._renderSlip();
  }

  _renderClock() {
    const st = this.state, left = Math.max(0, Math.ceil((this.deadline - performance.now()) / 1000));
    const text = { pre: `Bóng lăn sau ${left} giây`, h1: `Hiệp 1 • ${st.minute}'`, ht: `Nghỉ giữa giờ • ${left} giây`, h2: `Hiệp 2 • ${st.minute}'`, ft: `Hết trận • trận mới sau ${left} giây` }[st.phase];
    if (text !== this.clockText) this.el.clock.textContent = this.clockText = text;
  }

  /** Bảng lớn giữa sân: giới thiệu hai đội trước trận, tổng kết sau trận. */
  _renderIntro() {
    const st = this.state, box = this.el.intro;
    const show = st && (st.phase === 'pre' || st.phase === 'ft');
    box.classList.toggle('hidden', !show);
    if (!show) return;
    let html;
    if (st.phase === 'pre') {
      const team = (t) => `<div><strong>${esc(t.name)}</strong><span class="fb-form">${t.form.map((f) => `<i class="${f}" title="${FORM_NAME[f]}">${f}</i>`).join('')}</span></div>`;
      html = `<small>5 trận gần nhất</small><div class="fb-intro-teams">${st.teams.map(team).join('<em>gặp</em>')}</div>`;
    } else {
      const goals = (side) => st.goals.filter((g) => g.side === side).map((g) => `${esc(g.name)} ${g.minute}'${g.pen ? ' (p)' : ''}`).join('<br>') || '&nbsp;';
      const net = st.myBets.reduce((sum, b) => sum + b.payout - b.stake, 0);
      const mine = st.myBets.length ? `<p class="${net > 0 ? 'win' : net < 0 ? 'lose' : ''}">${net > 0 ? `Bạn lãi ${fmt(net)} VNĐ` : net < 0 ? `Bạn lỗ ${fmt(-net)} VNĐ` : 'Bạn hòa vốn'}</p>` : '';
      html = `<small>Kết thúc</small><div class="fb-intro-teams"><div><strong>${esc(st.teams[0].name)}</strong><span>${goals(0)}</span></div><em class="big">${st.score.join(' - ')}</em><div><strong>${esc(st.teams[1].name)}</strong><span>${goals(1)}</span></div></div>${mine}`;
    }
    if (html !== this.introHtml) box.innerHTML = this.introHtml = html;
  }

  _renderFeed() {
    const st = this.state, last = st.feed[st.feed.length - 1]?.id, key = `${st.no}:${last}`;
    if (key === this.feedKey) return;
    this.feedKey = key;
    this.el.feed.innerHTML = [...st.feed].reverse()
      .map((f) => `<li class="${f.type}"><time>${f.min ? `${f.min}'` : ''}</time><span>${esc(f.text)}</span></li>`).join('');
  }

  _renderStats() {
    const { stats, prob } = this.state;
    if (prob) [...this.el.prob.children].forEach((el, i) => {
      const pc = Math.round(prob[i] * 100);
      el.style.flexGrow = Math.max(0.001, prob[i]);
      el.textContent = pc >= 9 ? `${pc}%` : '';
    });
    const row = (name, v, unit = '') => `<div><b>${v[0]}${unit}</b><span>${name}</span><b>${v[1]}${unit}</b></div>`;
    this.el.stats.innerHTML = row('Cầm bóng', stats.poss, '%') + row('Sút (trúng đích)', [0, 1].map((i) => `${stats.shots[i]} (${stats.target[i]})`))
      + row('Phạt góc', stats.corners) + row('Thẻ vàng / đỏ', [0, 1].map((i) => `${stats.yellow[i]} / ${stats.red[i]}`));
  }

  _flash(html, kind, ms) {
    this.el.flash.innerHTML = html;
    this.el.flash.className = `fb-flash ${kind}`;
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => this.el.flash.classList.add('hidden'), ms);
  }

  // ================= bảng kèo =================
  _buildOdds() {
    const [h, a] = this.state.teams, btn = (market, sel, name) => `<button type="button" data-key="${market}|${sel}"><span>${name}</span><b></b></button>`;
    const group = (title, cls, body) => `<section class="${cls}"><h4>${title}</h4><div>${body}</div></section>`;
    this.el.odds.innerHTML = `<p class="fb-lock">Tạm khoá kèo</p>`
      + group('Kết quả trận', 'c3', btn('1x2', 'home', esc(h.name)) + btn('1x2', 'draw', 'Hòa') + btn('1x2', 'away', esc(a.name)))
      + group('Kèo chấp', 'c2', btn('hcap', 'home', '') + btn('hcap', 'away', ''))
      + group('Tổng số bàn', 'c2', btn('total', 'over', '') + btn('total', 'under', ''))
      + group('<i data-next></i>', 'c3', btn('next', 'home', esc(h.name)) + btn('next', 'none', 'Không có') + btn('next', 'away', esc(a.name)))
      + `<section class="score"><h4>Tỷ số chính xác <small>hàng: ${esc(h.short)}, cột: ${esc(a.short)}</small>${btn('score', 'other', 'Khác')}</h4><div class="fb-grid"><i></i>${GRID.map((x) => `<i>${x}</i>`).join('')}`
      + GRID.map((y) => `<i>${y}</i>${GRID.map((x) => `<button type="button" data-key="score|${y}-${x}" aria-label="Tỷ số ${y} - ${x}"><b></b></button>`).join('')}`).join('')
      + '</div></section>';
    this.cells = new Map([...this.el.odds.querySelectorAll('[data-key]')].map((el) => [el.dataset.key, { el, price: el.querySelector('b'), odds: undefined }]));
    this.nextTitle = this.el.odds.querySelector('[data-next]');
  }

  _book(key) {
    const [market, sel] = key.split('|');
    return { market, sel, book: this.state?.odds?.[market], odds: this.state?.odds?.[market]?.[sel] ?? null };
  }

  _renderOdds() {
    const st = this.state;
    if (!st || !this.cells.size) return;
    const open = !st.suspended && !st.closed && !!st.odds;
    this.el.odds.classList.toggle('locked', !open);
    this.el.odds.firstElementChild.textContent = st.phase === 'ft' ? 'Hết trận, chờ trận mới' : st.closed ? 'Đã khoá cược trận này' : 'Tạm khoá kèo';
    if (!st.odds) return;
    const [h, a] = st.teams, name = (k, text) => { const s = this.cells.get(k).el.querySelector('span'); if (s.textContent !== text) s.textContent = text; };
    name('hcap|home', `${h.name} ${signed(st.odds.hcap.line)}`);
    name('hcap|away', `${a.name} ${signed(-st.odds.hcap.line)}`);
    name('total|over', `Tài ${st.odds.total.line}`);
    name('total|under', `Xỉu ${st.odds.total.line}`);
    this.nextTitle.textContent = `Đội ghi bàn thứ ${st.odds.next.line}`;
    const moved = [];
    const mine = new Set(st.myBets.filter((b) => b.status === 'open').map((b) => `${b.market}|${b.sel}`));
    for (const [key, c] of this.cells) {
      const { odds, book } = this._book(key), line = `${st.no}:${book.line ?? ''}`;
      c.el.disabled = odds == null || (this.mode === 'parlay' && !PARLAY.includes(key.split('|')[0]));
      c.el.classList.toggle('picked', this.picks.some((p) => `${p.market}|${p.sel}` === key));
      c.el.classList.toggle('mine', mine.has(key));
      if (odds === c.odds && line === c.line) continue;
      // cùng một mốc kèo mà tỷ lệ đổi: nháy xanh khi tăng, đỏ khi giảm
      const move = line === c.line && odds != null && c.odds != null ? (odds > c.odds ? 'up' : 'down') : '';
      c.odds = odds;
      c.line = line;
      c.price.textContent = odds == null ? '—' : odd(odds);
      c.el.classList.remove('up', 'down');
      if (move) moved.push([c.el, move]);
    }
    // chạy lại hiệu ứng nháy: chỉ bắt trình duyệt dàn trang một lần cho cả bảng, để sân bóng không khựng mỗi giây
    if (moved.length) void this.el.odds.offsetWidth;
    for (const [el, move] of moved) el.classList.add(move);
  }

  _renderMine() {
    const bets = this.state.myBets, key = JSON.stringify(bets.map((b) => [b.id, b.status, b.legs?.map((g) => g.status)])) + this.state.no;
    this.el['mine-count'].textContent = bets.length ? bets.length : '';
    if (key === this.mineKey) return this._renderCash();
    this.mineKey = key;
    const tag = { open: 'Đang chờ', win: 'Thắng', lose: 'Thua', push: 'Hoàn tiền', cash: 'Đã rút tiền' };
    const legs = (b) => (b.legs ? `<ul>${b.legs.map((g) => `<li class="${g.status}"><span>${esc(g.label)}</span><b>${tag[g.status]}</b></li>`).join('')}</ul>` : '');
    this.el.mine.innerHTML = bets.length ? [...bets].reverse().map((b) => `<article class="${b.status}">
      <header><strong>${b.legs ? `Xiên ${b.legs.length} cửa` : esc(b.label)}</strong><b>@${odd(b.odds)}</b></header>${legs(b)}
      <div><span>Cược ${fmt(b.stake)}</span><span>${b.status === 'open' ? `Thắng nhận ${fmt(Math.floor(b.stake * b.odds))}` : b.status === 'win' ? `Nhận ${fmt(b.payout)}` : b.status === 'cash' ? `Rút được ${fmt(b.payout)}` : b.status === 'push' ? `Nhận lại ${fmt(b.payout)}` : 'Mất tiền cược'}</span></div>
      <footer><span>${b.at ? `Đặt phút ${b.at}, tỷ số ${b.score.join(' - ')}` : 'Đặt trước trận'}</span><em>${tag[b.status]}</em></footer>${b.status === 'open' ? `<button type="button" class="fb-cash" data-cash="${b.id}"></button>` : ''}</article>`).join('')
      : '<p class="empty">Bạn chưa cược trận này. Chọn một cửa ở Bảng kèo để bắt đầu.</p>';
    this._renderCash();
  }

  /** Giá rút đổi từng giây: chỉ sửa chữ trên nút, không dựng lại nút kẻo mất cú bấm. */
  _renderCash() {
    for (const btn of this.el.mine.querySelectorAll('[data-cash]')) {
      const value = this.state?.myBets.find((b) => b.id === btn.dataset.cash)?.cash;
      btn.disabled = !value || !!this.cashing;
      btn.textContent = this.cashing === btn.dataset.cash ? 'Đang rút...' : value ? `Rút tiền sớm: ${fmt(value)} VNĐ` : 'Chưa rút được lúc này';
    }
  }

  _cashOut(id) {
    const value = this.state?.myBets.find((b) => b.id === id)?.cash;
    if (!value || this.cashing) return;
    if (this.send({ type: 'fb_cash', id, value }) === false) this._toast('Mất kết nối tới server, chưa rút được tiền.', 'warn');
    else this.cashing = id;
    this._renderCash();
  }

  _tab(name) {
    this.el.screen.querySelectorAll('[data-tab]').forEach((b) => { b.classList.toggle('active', b.dataset.tab === name); b.setAttribute('aria-selected', String(b.dataset.tab === name)); });
    this.el.odds.classList.toggle('hidden', name !== 'odds');
    this.el.mine.classList.toggle('hidden', name !== 'mine');
  }

  // ================= phiếu cược =================
  _choose(key) {
    const { market, sel, book, odds } = this._book(key);
    if (odds == null) return;
    const same = this.picks.some((p) => p.market === market && p.sel === sel);
    const keep = this.mode === 'parlay' ? this.picks.filter((p) => p.market !== market) : [];
    this._tone('chip');
    this._setPicks(same ? keep : [...keep, { no: this.state.no, market, sel, line: book.line ?? null }]);
  }

  _setMode(mode) {
    this.mode = mode;
    this.el.screen.querySelectorAll('[data-mode]').forEach((b) => { b.classList.toggle('active', b.dataset.mode === mode); b.setAttribute('aria-pressed', String(b.dataset.mode === mode)); });
    this._tone('chip');
    this._setPicks(mode === 'parlay' ? this.picks.filter((p) => PARLAY.includes(p.market)) : this.picks.slice(-1));
  }

  _setPicks(picks) {
    this.picks = picks;
    this._sendSlip();
    this._renderOdds();
    this._renderSlip();
  }

  /** Báo server các cửa đang xiên để nhận tỷ lệ chung; các cửa phụ thuộc nhau nên không tự nhân ở đây được. */
  _sendSlip() {
    const legs = this._legs();
    if (legs.length < 2 && !this.slipSent) return;
    this.slipSent = legs.length >= 2;
    this.send({ type: 'fb_slip', legs: this.slipSent ? legs : [] });
  }

  _legs() {
    return this.mode === 'parlay' ? this.picks.map(({ market, sel, line }) => ({ market, sel, line })) : [];
  }

  /** Tỷ lệ của phiếu đang chọn, hoặc lý do chưa cược được. */
  _slipPrice() {
    const n = this.picks.length;
    if (this.mode === 'single') return n ? { odds: this._book(`${this.picks[0].market}|${this.picks[0].sel}`).odds } : { why: 'Chọn một cửa ở bảng kèo để cược' };
    if (n < 2) return { why: n ? 'Chọn thêm ít nhất một cửa ở loại kèo khác' : 'Chọn từ 2 cửa ở các loại kèo khác nhau' };
    const slip = this.state?.slip;
    if (!slip || JSON.stringify(slip.legs) !== JSON.stringify(this._legs())) return { why: 'Đang tính tỷ lệ...' };
    return { odds: slip.odds, why: slip.why };
  }

  _pickValid(p) {
    const book = this.state.odds?.[p.market];
    return p.no === this.state.no && this.state.phase !== 'ft' && (!book || ((book.line ?? null) === p.line && book[p.sel] != null));
  }

  _pickName({ market, sel, line }) {
    const [h, a] = this.state.teams, team = { home: h.name, away: a.name }[sel];
    if (market === '1x2') return sel === 'draw' ? 'Hòa' : `${team} thắng`;
    if (market === 'hcap') return `${team} ${signed(sel === 'home' ? line : -line)}`;
    if (market === 'total') return `${sel === 'over' ? 'Tài' : 'Xỉu'} ${line} bàn`;
    if (market === 'next') return sel === 'none' ? `Không có bàn thứ ${line}` : `${team} ghi bàn thứ ${line}`;
    return sel === 'other' ? 'Tỷ số khác' : `Tỷ số ${sel.replace('-', ' - ')}`;
  }

  _renderSlip() {
    const st = this.state;
    this.stake = Math.min(this.stake, this.balance);
    const { odds, why } = st ? this._slipPrice() : {}, parlay = this.mode === 'parlay';
    const open = !!st && !st.suspended && !st.closed;
    this.el.balance.textContent = `${fmt(this.balance)} VNĐ`;
    this.el['slip-name'].textContent = (parlay ? odds && `Xiên ${this.picks.length} cửa` : this.picks[0] && this._pickName(this.picks[0])) || why || '';
    this._renderLegs(parlay);
    this.el['slip-odds'].textContent = odds ? `@${odd(odds)}` : '';
    this.el.stake.textContent = fmt(this.stake);
    this.el.win.textContent = odds ? fmt(Math.floor(this.stake * odds + 1e-6)) : '0';
    const b = this.el['btn-bet'];
    b.disabled = !odds || !open || this.inFlight || this.stake < MIN_BET;
    b.textContent = this.picks.length && !open ? 'TẠM KHOÁ' : 'ĐẶT CƯỢC';
  }

  _renderLegs(parlay) {
    const html = parlay ? this.picks.map((p) => {
      const name = esc(this._pickName(p));
      return `<li><span>${name}</span><b>${odd(this._book(`${p.market}|${p.sel}`).odds)}</b><button type="button" data-drop="${p.market}" aria-label="Bỏ ${name}">✕</button></li>`;
    }).join('') : '';
    this.el.legs.classList.toggle('hidden', !html);
    if (html !== this.legsHtml) this.el.legs.innerHTML = this.legsHtml = html;
  }

  _bet() {
    const { odds } = this._slipPrice();
    if (!odds || this.inFlight) return;
    const ticket = this.mode === 'parlay' ? { no: this.state.no, legs: this._legs() } : this.picks[0];
    this.inFlight = this.send({ type: 'fb_bet', ...ticket, odds, amount: this.stake }) !== false;
    if (!this.inFlight) this._toast('Mất kết nối tới server, chưa đặt được cược.', 'warn');
    this._renderSlip();
  }

  _toast(text, kind = '') {
    this.el.toast.textContent = text;
    this.el.toast.className = `bac-toast show ${kind}`;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.el.toast.classList.remove('show'), 3000);
  }

  _openModal(title, html) {
    this.el['modal-title'].textContent = title;
    this.el['modal-body'].innerHTML = html;
    this.el.modal.classList.remove('hidden');
  }

  _openRules() {
    this._openModal('Luật chơi Bet Bóng', `
      <ul class="tx-rules-list">
        <li><b>Trận đấu:</b> 10 giây đặt cược trước trận, mỗi hiệp đá 90 giây, giữa hai hiệp nghỉ 10 giây. Mọi người cùng xem một trận.</li>
        <li><b>Cược lúc nào cũng được:</b> trước trận, trong lúc đá và giờ nghỉ. Kèo tạm khoá khi có cú sút, phạt đền, vừa có bàn thắng và 4 giây cuối trận.</li>
        <li><b>Tỷ lệ thay đổi từng giây</b> theo tỷ số, thời gian còn lại, đội nào đang tấn công và thẻ đỏ. Cược của bạn giữ nguyên tỷ lệ lúc đặt. Tiền nhận về bằng tiền cược nhân tỷ lệ.</li>
        <li><b>Kèo chấp:</b> cộng số chấp vào tỷ số của đội bạn chọn rồi so sánh. Ví dụ chọn đội -1 thì đội đó phải thắng cách biệt từ 2 bàn, thắng đúng 1 bàn thì hoàn tiền. Tính theo tỷ số cả trận.</li>
        <li><b>Tổng số bàn:</b> Tài 2.5 thắng khi cả trận có từ 3 bàn, Xỉu 2.5 thắng khi có tối đa 2 bàn.</li>
        <li><b>Đội ghi bàn tiếp theo:</b> trả tiền ngay khi có bàn thắng đó.</li>
        <li><b>Tỷ số chính xác:</b> tính theo tỷ số cuối trận. "Tỷ số khác" là khi có đội ghi từ 5 bàn.</li>
        <li><b>Cược xiên:</b> ghép 2 đến 4 cửa khác loại kèo của trận này vào một phiếu (trừ tỷ số chính xác). Phải trúng hết mới thắng, trượt một cửa là thua, hòa kèo chấp thì hoàn tiền cả phiếu. Các cửa cùng trận ảnh hưởng nhau nên tỷ lệ chung không bằng tích các tỷ lệ.</li>
        <li><b>Rút tiền sớm:</b> vào "Cược của tôi" để bán lại phiếu đang chờ, nhận 95% giá trị của phiếu lúc đó. Giá đổi từng giây và tạm khoá cùng lúc với kèo.</li>
        <li><b>Công bằng:</b> server bốc ngẫu nhiên từng giây, không có tỷ số định sẵn. Phần lời của nhà cái từ 4% đến 12% tùy kèo, cược xiên 8%.</li>
        <li><b>Tiền ảo:</b> số dư VNĐ chỉ để giải trí, không đổi ra tiền thật.</li>
      </ul>`);
  }

  _openLog() {
    const mine = this.log.map((r) => `<tr><td>${esc(r.match)}${r.score ? `<br><small>${r.score}</small>` : ''}</td><td>${esc(r.label)}<br><small>${short(r.stake)} @${odd(r.odds)}${r.status === 'cash' ? ', rút sớm' : ''}</small></td>
      <td class="${r.status}">${r.status === 'win' || r.status === 'cash' ? `${r.payout < r.stake ? '-' : '+'}${fmt(Math.abs(r.payout - r.stake))}` : r.status === 'push' ? 'Hoàn tiền' : `-${fmt(r.stake)}`}</td></tr>`).join('');
    const past = (this.state?.history || []).map((m) => `<li>${esc(m.home)} <b>${m.score.join(' - ')}</b> ${esc(m.away)}</li>`).join('');
    this._openModal('Lịch sử', `<h4 class="fb-h">Cược của bạn</h4>${mine ? `<table class="bac-log"><thead><tr><th>Trận</th><th>Cửa</th><th>Lãi / lỗ</th></tr></thead><tbody>${mine}</tbody></table>` : '<p>Bạn chưa có cược nào được chốt.</p>'}
      <h4 class="fb-h">Các trận vừa đá</h4>${past ? `<ul class="fb-past">${past}</ul>` : '<p>Chưa có trận nào kết thúc từ lúc server mở.</p>'}`);
  }

  // ================= âm thanh =================
  _sounds(prev, st) {
    const { kind, fx } = st.play, live = st.phase === 'h1' || st.phase === 'h2';
    if (prev.phase !== st.phase && st.phase !== 'pre') this._tone('whistle', st.phase === 'ft' ? 3 : st.phase === 'ht' ? 2 : 1);
    if (kind === 'F') this._tone('whistle', 1);
    if (fx?.type === 'goal') setTimeout(() => this._roar(1), 380);
    else if (fx) this._roar(0.45);
    // khán giả ồn dần khi bóng áp sát khung thành
    this.crowdBase = live ? { M: 0.035, A: 0.05, D: 0.085, S: 0.11, F: 0.1, P: 0.05 }[kind] ?? 0.12 : 0.025;
    if (this.crowd) this.crowd.gain.gain.setTargetAtTime(this.crowdBase, this.audio.currentTime, 0.4);
  }

  _ctx() {
    this.audio ??= new (window.AudioContext || window.webkitAudioContext)();
    if (this.audio.state === 'suspended') this.audio.resume();
    return this.audio;
  }

  _noise(sec) {
    const ctx = this.audio, buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * sec), ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = ctx.createBufferSource();
    s.buffer = buf;
    return s;
  }

  _crowdOn() {
    try {
      const ctx = this._ctx();
      if (!this.crowd) {
        const src = this._noise(4), f = ctx.createBiquadFilter(), gain = ctx.createGain();
        src.loop = true;
        f.type = 'bandpass'; f.frequency.value = 620; f.Q.value = 0.6;
        gain.gain.value = 0;
        src.connect(f).connect(gain).connect(ctx.destination);
        src.start();
        this.crowd = { gain };
      }
      this.crowd.gain.gain.setTargetAtTime(0.03, ctx.currentTime, 0.5);
    } catch (_) { /* trình duyệt chặn âm thanh thì thôi */ }
  }

  _roar(power) {
    if (!this.crowd || !this.active) return;
    const g = this.crowd.gain.gain, now = this.audio.currentTime;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(0.34 * power, now, 0.08);
    g.setTargetAtTime(this.crowdBase ?? 0.04, now + 0.6 + power * 1.8, 0.9);
  }

  _tone(kind, n = 1) {
    if (!this.active) return;
    try {
      const ctx = this._ctx(), now = ctx.currentTime;
      const beep = (f, at, dur, vol, type = 'sine') => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type;
        o.frequency.value = f;
        g.gain.setValueAtTime(vol, now + at);
        g.gain.exponentialRampToValueAtTime(0.0001, now + at + dur);
        o.connect(g).connect(ctx.destination);
        o.start(now + at);
        o.stop(now + at + dur);
        return o;
      };
      if (kind === 'kick') beep(120, 0, 0.09, 0.12 * n).frequency.exponentialRampToValueAtTime(52, now + 0.09);
      else if (kind === 'whistle') for (let i = 0; i < n; i++) { const d = i === n - 1 ? 0.55 : 0.2; beep(2350, i * 0.32, d, 0.05, 'triangle'); beep(2430, i * 0.32, d, 0.04, 'triangle'); }
      else if (kind === 'chip') { beep(2400, 0, 0.04, 0.05, 'triangle'); beep(3100, 0.03, 0.04, 0.04, 'triangle'); }
      else if (kind === 'bet') { beep(620, 0, 0.08, 0.05); beep(930, 0.07, 0.12, 0.05); }
      else if (kind === 'win') [660, 830, 990].forEach((f, i) => beep(f, i * 0.1, 0.18, 0.07));
      else if (kind === 'lose') beep(210, 0.1, 0.25, 0.05, 'triangle');
    } catch (_) { /* trình duyệt chặn âm thanh thì thôi */ }
  }
}
