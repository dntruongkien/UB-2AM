// 7xbet — Baccarat (tiền ảo VNĐ, chỉ để giải trí)
// Server (server/baccarat.py) giữ hộp bài, đồng hồ ván và tiền; file này lo giao diện cược.
// Bàn 3D và dealer Đăng nằm ở baccaratTable.js.
import { BaccaratTable3D } from './baccaratTable.js';

const STORAGE_LOG = 'ub2am_bac_log_v1';
const SIDES = ['ppair', 'player', 'tie', 'banker', 'bpair'];
const NAMES = { player: 'CON', banker: 'CÁI', tie: 'HÒA', ppair: 'ĐÔI CON', bpair: 'ĐÔI CÁI' };
const SUIT = { S: '♠', H: '♥', D: '♦', C: '♣' };
const MIN_BET = 1000;

const fmt = (n) => Math.floor(Number(n) || 0).toLocaleString('en-US');
const sumOf = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const pts = (cards) => cards.reduce((a, c) => a + (c ? Math.max(0, 'A23456789'.indexOf(c[0]) + 1) : 0), 0) % 10;

// 1.5K, 20M, 3.2B: cho chỗ hẹp
function short(n) {
  for (const [v, u] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) {
    if (n >= v) return `${Math.floor((n / v) * 10) / 10}${u}`;
  }
  return String(n);
}

export class BaccaratGame {
  constructor({ onClose, getPlayerName, getWalletBalance, getHeroCfg, send }) {
    this.onClose = onClose;
    this.getPlayerName = getPlayerName;
    this.getHeroCfg = getHeroCfg;
    this.send = send;
    this.active = false;
    this.table = null;
    this.state = null;
    this.deadline = 0;
    this.balance = Number(getWalletBalance()) || 0;
    this.chip = 10_000;
    this.pending = {}; // chip đã đặt xuống nhưng chưa chốt
    this.locked = {}; // cược server đã nhận
    this.lastBets = null; // cược ván trước, cho nút CƯỢC LẠI
    this.inFlight = false;
    this.log = this._loadLog();
    this._cacheDom();
    this._bind();
    this._setChip(this.chip);
  }

  _loadLog() {
    try {
      const v = JSON.parse(localStorage.getItem(STORAGE_LOG));
      return Array.isArray(v) ? v : [];
    } catch (_) { return []; }
  }

  _cacheDom() {
    const $ = (id) => document.getElementById(id);
    this.el = {
      screen: $('screen-baccarat'), canvas: $('bac-canvas'), bubble: $('bac-bubble'), clock: $('bac-clock'),
      scorePlayer: $('bac-score-player'), scoreBanker: $('bac-score-banker'), result: $('bac-result'),
      round: $('bac-round'), road: $('bac-road'), tally: $('bac-tally'), viewers: $('bac-viewers'), bettors: $('bac-bettors'),
      toast: $('bac-toast'), balance: $('bac-balance'), name: $('bac-player-name'), avatar: $('bac-player-avatar'),
      confirm: $('bac-btn-confirm'), cancel: $('bac-btn-cancel'), rebet: $('bac-btn-rebet'),
      modal: $('bac-modal'), modalTitle: $('bac-modal-title'), modalBody: $('bac-modal-body'),
    };
    this.zones = Object.fromEntries(SIDES.map((s) => [s, this.el.screen.querySelector(`[data-side="${s}"]`)]));
  }

  _bind() {
    const on = (id, fn) => document.getElementById(id).addEventListener('click', fn);
    on('bac-btn-exit', () => this.close());
    on('bac-btn-rules', () => this._openRules());
    on('bac-btn-log', () => this._openLog());
    on('bac-modal-close', () => this.el.modal.classList.add('hidden'));
    this.el.modal.addEventListener('click', (e) => { if (e.target === this.el.modal) this.el.modal.classList.add('hidden'); });
    for (const side of SIDES) this.zones[side].addEventListener('click', () => this._place(side));
    this.el.screen.querySelectorAll('[data-chip]').forEach((b) => b.addEventListener('click', () => {
      this._setChip(b.dataset.chip === 'all' ? 'all' : Number(b.dataset.chip));
      this._sound('chip');
    }));
    this.el.confirm.addEventListener('click', () => this._confirm());
    this.el.cancel.addEventListener('click', () => this._cancel());
    this.el.rebet.addEventListener('click', () => this._rebet());
  }

  // ================= mở / đóng =================
  open() {
    this.active = true;
    this.state = null;
    this.pending = {};
    this.locked = {};
    this.inFlight = false;
    const name = (this.getPlayerName() || 'Player').trim();
    this.el.name.textContent = name;
    this.el.avatar.textContent = name.charAt(0).toUpperCase();
    if (!this.table) {
      try {
        this.table = new BaccaratTable3D(this.el.canvas, this.getHeroCfg('dang'));
        this.table.onSound = (kind) => this._sound(kind);
      } catch (err) {
        // Máy không có WebGL vẫn chơi được bằng bảng điểm và tên lá bài
        console.warn('[baccarat] Không dựng được bàn 3D:', err);
      }
    }
    this._render();
    this.send({ type: 'bac_join' });
    this.last = performance.now();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame((t) => this._loop(t));
  }

  onReconnect() {
    if (!this.active) return;
    this.inFlight = false;
    this.send({ type: 'bac_join' });
  }

  close() {
    this.active = false;
    cancelAnimationFrame(this.raf);
    this.send({ type: 'bac_leave' });
    this.pending = {};
    this.el.modal.classList.add('hidden');
    this.table?.sync({ player: [], banker: [] }, false);
    this.table?.clearChips();
    this.onClose?.();
  }

  setAccountBalance(balance) {
    this.balance = Math.max(0, Math.floor(Number(balance) || 0));
    if (this.active) this._renderBets();
  }

  // ================= đồng bộ với bàn trên server =================
  onServerMessage(msg) {
    if (!this.active) return;
    if (msg.type === 'bac_state') this._apply(msg);
    else if (msg.type === 'bac_bet_ok') {
      this.inFlight = false;
      this.locked = msg.myBets;
      this.pending = {};
      this._sound('bet');
      this._toast(`Đã đặt ${fmt(msg.amount)} VNĐ`, 'win');
      this._renderBets();
    } else if (msg.type === 'bac_error') {
      this.inFlight = false;
      this._toast(msg.message || 'Có lỗi khi đặt cược.', 'warn');
    } else if (msg.type === 'bac_result') this._showMyResult(msg);
  }

  _apply(st) {
    const prev = this.state, first = !prev;
    this.state = st;
    this.deadline = performance.now() + st.remainingMs;
    if (!this.inFlight || st.phase !== 'betting') this.locked = st.myBets || {};
    if (first || st.round !== prev.round || st.phase !== prev.phase) this._enterPhase(st, first);
    // Quá lâu không nhận tin (tab ngủ): đặt bài thẳng vào chỗ, không diễn lại
    const fresh = !first && prev.round === st.round && !document.hidden;
    this.table?.sync(st, fresh || (!first && st.phase === 'betting'));
    if (st.phase !== 'result') this.table?.setPots(st.pots);
    this._announceStep(prev, st, fresh);
    this._render();
  }

  _enterPhase(st, first) {
    const t = this.table;
    if (t) t.zoomGoal = st.phase === 'betting' ? 0 : 1;
    if (st.phase === 'betting') {
      this.pending = {};
      this.inFlight = false;
      this.el.result.classList.add('hidden');
      t?.lookAtPlayers();
      t?.gesture('invite');
      this._say(st.shuffled ? 'Bộ bài mới đã xáo. Mời đặt cược!' : 'Mời quý khách đặt cược!');
    } else if (st.phase === 'dealing') {
      if (sumOf(this.locked)) this.lastBets = { ...this.locked };
      this.pending = {};
      if (!first) {
        t?.gesture('close');
        this._say('Hết giờ đặt cược!');
      }
    } else if (st.phase === 'result') {
      const { winner, ps, bs, pp, bp } = st.result;
      const pair = [pp && 'Đôi Con', bp && 'Đôi Cái'].filter(Boolean).join(', ');
      this._say(`Con ${ps}, Cái ${bs}. ${winner === 'tie' ? 'Hòa!' : `${winner === 'player' ? 'Con' : 'Cái'} thắng!`}${pair ? ` Có ${pair}.` : ''}`, 6500);
      if (!first) {
        t?.gesture(winner);
        const back = SIDES.filter((s) => (s === 'ppair' ? pp : s === 'bpair' ? bp : s === winner || winner === 'tie'));
        t?.payChips(back);
        this._sound('result');
      } else t?.clearChips();
      if (!sumOf(this.locked)) this._banner(winner === 'tie' ? 'HÒA' : `${NAMES[winner]} THẮNG`, winner);
    }
  }

  _announceStep(prev, st, fresh) {
    if (!fresh || st.phase !== 'dealing') return;
    for (const side of ['player', 'banker']) {
      const a = prev[side], b = st[side], name = side === 'player' ? 'Con' : 'Cái';
      if (b.length === 2 && b[0] && !a[0]) this._say(`${name} ${pts(b)} điểm${pts(b) >= 8 ? ' tự nhiên!' : '.'}`);
      if (b.length === 3 && a.length === 2) this._say(`${name} rút thêm một lá.`);
    }
  }

  _loop(t) {
    if (!this.active) return;
    this.raf = requestAnimationFrame((n) => this._loop(n));
    const dt = Math.min(0.1, (t - this.last) / 1000);
    this.last = t;
    this.table?.render(Math.max(0, dt));
    this._placeBubble();
    if (!this.state) return;
    const ms = this.deadline - performance.now(), left = Math.max(0, Math.ceil(ms / 1000));
    if (left !== this.left) {
      this.left = left;
      this._renderClock();
      if (this.state.phase === 'betting' && left <= 3 && left > 0) this._sound('tick');
    }
    // Quên bấm ĐẶT CƯỢC: tự gửi chip đang chờ trước khi server khoá cược
    if (this.state.phase === 'betting' && ms < 800 && sumOf(this.pending) && !this.inFlight) this._confirm();
  }

  // ================= đặt cược =================
  _available() { return Math.max(0, this.balance - sumOf(this.pending)); }

  _canBet() {
    if (this.state?.phase === 'betting') return !this.inFlight;
    this._toast('Chờ ván sau để đặt cược nhé!', 'warn');
    return false;
  }

  _setChip(chip) {
    this.chip = chip;
    this.el.screen.querySelectorAll('[data-chip]').forEach((b) => {
      const on = b.dataset.chip === String(chip);
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  _place(side) {
    if (!this._canBet()) return;
    const other = side === 'player' ? 'banker' : side === 'banker' ? 'player' : null;
    if (other && (this.locked[other] || this.pending[other])) {
      this._toast(`Bạn đã chọn cửa ${NAMES[other]}. Mỗi ván chỉ đặt một trong hai cửa CON hoặc CÁI.`, 'warn');
      return;
    }
    const avail = this._available(), amount = this.chip === 'all' ? avail : Math.min(this.chip, avail);
    if (amount < MIN_BET) {
      this._toast('Số dư không đủ để đặt thêm.', 'warn');
      return;
    }
    this.pending[side] = (this.pending[side] || 0) + amount;
    this._sound('chip');
    this._renderBets();
  }

  _confirm() {
    if (!this._canBet()) return;
    if (!sumOf(this.pending)) {
      this._toast('Chọn chip rồi bấm vào cửa muốn cược trước nhé!', 'warn');
      return;
    }
    this.inFlight = this.send({ type: 'bac_bet', bets: this.pending }) !== false;
    if (!this.inFlight) this._toast('Mất kết nối tới server, chưa đặt được cược.', 'warn');
    this._renderBets();
  }

  _cancel() {
    if (this.inFlight) return;
    if (!sumOf(this.pending)) {
      this._toast(sumOf(this.locked) ? 'Cược đã chốt thì không hủy được.' : 'Chưa có chip nào để hủy.', 'warn');
      return;
    }
    this.pending = {};
    this._sound('chip');
    this._renderBets();
  }

  _rebet() {
    if (!this._canBet()) return;
    if (!this.lastBets || sumOf(this.locked) || sumOf(this.pending)) {
      this._toast(this.lastBets ? 'Ván này bạn đã đặt cược rồi.' : 'Chưa có ván trước để cược lại.', 'warn');
      return;
    }
    if (sumOf(this.lastBets) > this.balance) {
      this._toast('Số dư không đủ để cược lại như ván trước.', 'warn');
      return;
    }
    this.pending = { ...this.lastBets };
    this._confirm();
  }

  _showMyResult(r) {
    this.log.unshift({ round: r.round, sides: r.sides, winner: r.winner, ps: r.ps, bs: r.bs, net: r.net });
    this.log = this.log.slice(0, 30);
    try { localStorage.setItem(STORAGE_LOG, JSON.stringify(this.log)); } catch (_) {}
    const kind = r.net > 0 ? 'win' : r.net < 0 ? 'lose' : 'even';
    const head = r.winner === 'tie' ? 'HÒA' : `${NAMES[r.winner]} THẮNG`;
    this._banner(`${head}<b>${r.net > 0 ? `+${fmt(r.net)}` : r.net < 0 ? `-${fmt(-r.net)}` : 'Hoàn tiền cược'}${r.net ? ' VNĐ' : ''}</b>`, kind);
    this._sound(kind === 'win' ? 'win' : 'lose');
  }

  // ================= hiển thị =================
  _render() {
    const st = this.state;
    this._renderBets();
    if (!st) return;
    this._renderClock();
    for (const [side, el] of [['player', this.el.scorePlayer], ['banker', this.el.scoreBanker]]) {
      const cards = st[side], open = cards.filter(Boolean);
      el.classList.toggle('on', open.length > 0);
      el.classList.toggle('winner', st.phase === 'result' && st.result?.winner === side);
      el.querySelector('b').textContent = open.length ? pts(cards) : '';
      el.querySelector('small').innerHTML = open.map((c) => `<i class="${'HD'.includes(c[1]) ? 'red' : ''}">${c[0] === 'T' ? '10' : c[0]}${SUIT[c[1]]}</i>`).join('');
    }
    this.el.round.textContent = `Ván #${st.round}`;
    this.el.viewers.textContent = `${st.viewers} người ở bàn`;
    const last = st.history[st.history.length - 1]?.round;
    if (this.roadKey !== `${last}:${st.history.length}`) {
      this.roadKey = `${last}:${st.history.length}`;
      this.el.road.innerHTML = roadSvg(st.history);
      const n = (w) => st.history.filter((h) => h.winner === w).length;
      this.el.tally.innerHTML = `<span class="player">Con ${n('player')}</span><span class="banker">Cái ${n('banker')}</span><span class="tie">Hòa ${n('tie')}</span>`;
    }
    this.el.bettors.innerHTML = st.bettors.length
      ? st.bettors.map((b) => `<li><span>${esc(b.name)}</span><em>${SIDES.filter((s) => b.sides[s]).map((s) => `<i class="${s}">${NAMES[s]} ${short(b.sides[s])}</i>`).join('')}</em></li>`).join('')
      : '<li class="empty">Chưa có ai đặt cược ván này.</li>';
  }

  _renderClock() {
    const { phase } = this.state, [b, span] = this.el.clock.children;
    this.el.clock.classList.toggle('urgent', phase === 'betting' && this.left <= 5);
    b.textContent = phase === 'betting' ? this.left : '';
    span.textContent = phase === 'betting' ? 'Đặt cược' : phase === 'dealing' ? 'Đang chia bài' : 'Kết quả';
  }

  _renderBets() {
    const st = this.state, res = st?.phase === 'result' ? st.result : null, betting = st?.phase === 'betting';
    for (const side of SIDES) {
      const z = this.zones[side], lock = this.locked[side] || 0, pend = this.pending[side] || 0, n = st?.counts[side] || 0;
      z.classList.toggle('closed', !betting);
      z.classList.toggle('winner', !!res && (side === 'ppair' ? res.pp : side === 'bpair' ? res.bp : res.winner === side));
      z.classList.toggle('mine', lock + pend > 0);
      z.querySelector('[data-pot]').textContent = n ? `${n} người • ${short(st.pots[side])}` : '';
      const my = z.querySelector('[data-my]');
      my.textContent = lock + pend ? fmt(lock + pend) : '';
      my.classList.toggle('pending', pend > 0);
    }
    this.el.balance.textContent = `${fmt(this._available())} VNĐ`;
    const pend = sumOf(this.pending);
    this.el.confirm.disabled = !betting || this.inFlight || !pend;
    this.el.cancel.disabled = !betting || this.inFlight || !pend;
    this.el.rebet.disabled = !betting || this.inFlight || !this.lastBets || pend > 0 || sumOf(this.locked) > 0;
    this.el.confirm.textContent = pend ? `ĐẶT ${short(pend)}` : sumOf(this.locked) ? 'ĐÃ ĐẶT' : 'ĐẶT CƯỢC';
  }

  _banner(html, kind) {
    this.el.result.innerHTML = html;
    this.el.result.className = `bac-result ${kind}`;
  }

  _say(text, ms = 2600) {
    this.el.bubble.textContent = text;
    this.el.bubble.classList.remove('hidden');
    clearTimeout(this.sayTimer);
    this.sayTimer = setTimeout(() => this.el.bubble.classList.add('hidden'), ms);
  }

  _placeBubble() {
    if (!this.table?.w || this.el.bubble.classList.contains('hidden')) return;
    const { x, y } = this.table.headScreen();
    // Bàn thấp (điện thoại ngang): né đồng hồ phía trên thì dịch sang phải để không che mặt dealer
    const top = Math.max(54, y);
    this.el.bubble.style.transform = `translate(${Math.round(x + Math.min(36, top - y))}px, ${Math.round(top)}px)`;
  }

  _toast(text, kind = '') {
    this.el.toast.textContent = text;
    this.el.toast.className = `bac-toast show ${kind}`;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.el.toast.classList.remove('show'), 2600);
  }

  _openModal(title, html) {
    this.el.modalTitle.textContent = title;
    this.el.modalBody.innerHTML = html;
    this.el.modal.classList.remove('hidden');
  }

  _openRules() {
    this._openModal('Luật chơi Baccarat', `
      <ul class="tx-rules-list">
        <li><b>Mục tiêu:</b> đoán bên CON hay bên CÁI có điểm gần 9 hơn, hoặc hai bên HÒA. Bạn có thể cược cửa nào cũng được, không phải đóng vai bên nào.</li>
        <li><b>Tính điểm:</b> A là 1, từ 2 đến 9 tính theo số, còn 10, J, Q, K là 0. Tổng chỉ lấy chữ số cuối, ví dụ 7 + 8 = 15 là 5 điểm.</li>
        <li><b>Lá thứ 3 của CON:</b> từ 0 đến 5 điểm thì rút, 6 hoặc 7 thì dừng. Bên nào có 8 hoặc 9 điểm ngay từ 2 lá đầu thì cả hai bên dừng.</li>
        <li><b>Lá thứ 3 của CÁI:</b> nếu CON không rút thì CÁI rút khi có từ 0 đến 5 điểm. Nếu CON đã rút, CÁI rút hay dừng theo bảng luật chuẩn, dựa vào điểm của mình và lá CON vừa rút.</li>
        <li><b>Trả thưởng:</b> CON 1 ăn 1, CÁI 1 ăn 0,95, HÒA 1 ăn 8, ĐÔI CON và ĐÔI CÁI 1 ăn 11 (2 lá đầu cùng số hoặc cùng hình). Khi ra HÒA, tiền cược CON và CÁI được hoàn lại.</li>
        <li><b>Bài:</b> 8 bộ, server xáo và chia nên mọi người ở bàn thấy cùng một ván.</li>
        <li><b>Tiền ảo:</b> số dư VNĐ chỉ để giải trí, không đổi ra tiền thật.</li>
      </ul>`);
  }

  _openLog() {
    const rows = this.log.map((r) => `<tr><td>#${r.round}</td><td>${SIDES.filter((s) => r.sides[s]).map((s) => `${NAMES[s]} ${short(r.sides[s])}`).join('<br>')}</td>
      <td>${r.winner === 'tie' ? 'Hòa' : r.winner === 'player' ? 'Con' : 'Cái'} (${r.ps} - ${r.bs})</td><td class="${r.net > 0 ? 'win' : r.net < 0 ? 'lose' : ''}">${r.net > 0 ? '+' : ''}${fmt(r.net)}</td></tr>`).join('');
    this._openModal('Lịch sử cược của bạn', rows
      ? `<table class="bac-log"><thead><tr><th>Ván</th><th>Cược</th><th>Kết quả</th><th>Lãi / lỗ</th></tr></thead><tbody>${rows}</tbody></table>`
      : '<p>Bạn chưa cược ván Baccarat nào.</p>');
  }

  // ================= âm thanh =================
  _sound(kind) {
    try {
      this.audio ??= new (window.AudioContext || window.webkitAudioContext)();
      const ctx = this.audio, now = ctx.currentTime;
      if (ctx.state === 'suspended') ctx.resume();
      const tone = (f, at, dur, vol, type = 'sine') => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type;
        o.frequency.value = f;
        g.gain.setValueAtTime(vol, now + at);
        g.gain.exponentialRampToValueAtTime(0.0001, now + at + dur);
        o.connect(g).connect(ctx.destination);
        o.start(now + at);
        o.stop(now + at + dur);
      };
      // tiếng bài sượt trên nỉ: nhiễu trắng qua bộ lọc
      const swish = (freq, dur, vol) => {
        const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
        const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        s.buffer = buf;
        f.type = 'bandpass';
        f.frequency.value = freq;
        g.gain.value = vol;
        s.connect(f).connect(g).connect(ctx.destination);
        s.start();
      };
      if (kind === 'deal') swish(2600, 0.28, 0.3);
      else if (kind === 'flip') swish(4200, 0.1, 0.4);
      else if (kind === 'chip') { tone(2400, 0, 0.04, 0.05, 'triangle'); tone(3100, 0.03, 0.04, 0.04, 'triangle'); }
      else if (kind === 'bet') { tone(620, 0, 0.08, 0.05); tone(930, 0.07, 0.12, 0.05); }
      else if (kind === 'tick') tone(440, 0, 0.05, 0.05);
      else if (kind === 'result') tone(520, 0, 0.18, 0.05);
      else if (kind === 'win') [660, 830, 990].forEach((f, i) => tone(f, i * 0.1, 0.18, 0.07));
      else if (kind === 'lose') tone(210, 0.1, 0.25, 0.05, 'triangle');
    } catch (_) { /* trình duyệt chặn âm thanh thì thôi */ }
  }
}

// Cầu lớn: mỗi cột là một chuỗi cùng cửa thắng, hòa gạch xanh lên ô trước đó, chuỗi dài hơn 6 thì rẽ ngang
function roadSvg(history) {
  const ROWS = 6, COLS = 17, S = 15, used = new Set(), cells = [];
  let start = -1, col = 0, row = 0, last = null, cur = null;
  for (const h of history) {
    if (h.winner === 'tie') {
      if (cur) cur.ties++;
      continue;
    }
    if (h.winner !== last) {
      start++;
      while (used.has(`${start},0`)) start++;
      col = start; row = 0;
    } else if (row + 1 < ROWS && !used.has(`${col},${row + 1}`) && col === cur.home) row++;
    else col++;
    used.add(`${col},${row}`);
    cur = { col, row, home: h.winner === last ? cur.home : col, w: h.winner, pp: h.pp, bp: h.bp, ties: 0 };
    cells.push(cur);
    last = h.winner;
  }
  const shift = Math.max(0, Math.max(0, ...cells.map((c) => c.col)) - COLS + 1);
  let out = '';
  for (let i = 0; i <= COLS; i++) out += `<path class="grid" d="M${i * S} 0V${ROWS * S}"/>`;
  for (let i = 0; i <= ROWS; i++) out += `<path class="grid" d="M0 ${i * S}H${COLS * S}"/>`;
  for (const c of cells) {
    if (c.col < shift) continue;
    const x = (c.col - shift + 0.5) * S, y = (c.row + 0.5) * S;
    out += `<circle class="${c.w}" cx="${x}" cy="${y}" r="5"/>`;
    if (c.ties) out += `<path class="tie" d="M${x - 5} ${y + 5}L${x + 5} ${y - 5}"/>`;
    if (c.pp) out += `<circle class="dot player" cx="${x + 5}" cy="${y + 5}" r="2"/>`;
    if (c.bp) out += `<circle class="dot banker" cx="${x - 5}" cy="${y - 5}" r="2"/>`;
  }
  return `<svg viewBox="-1 -1 ${COLS * S + 2} ${ROWS * S + 2}" role="img" aria-label="Cầu lớn">${out}</svg>`;
}
