// 7xbet — Tài Xỉu (tiền ảo VNĐ, chỉ để giải trí)

import { rollThreeDice } from './diceRng.js';

const STORAGE_HIST = 'ub2am_tx_history_v1';
const STORAGE_MYLOG = 'ub2am_tx_mylog_v1';
const STORAGE_SESSION = 'ub2am_tx_session_v1';

const DEFAULT_BALANCE = 200_000;
const BET_SECONDS = 15;
const SHAKE_SECONDS = 1.5;
const REVEAL_SECONDS = 6;
const NAN_REVEAL_SECONDS = 12;
const PAYOUT_RATE = 1.98; // 2,000,000 -> +3,960,000 (phế 2% chuẩn như ảnh mẫu)

const PIP_LAYOUTS = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};

function fmtNum(n) {
  return Math.max(0, Math.floor(Number(n) || 0)).toLocaleString('en-US');
}

function fmtVnd(n) {
  return `${fmtNum(n)} VNĐ`;
}

// Mỗi viên có id màu riêng: trùng id với viên ở màn đang ẩn (sảnh 7xbet) thì trình duyệt tô thành đen
let dieSeq = 0;

export function renderDieSvg(val) {
  const gradId = `dieGrad${++dieSeq}`;
  const pips = PIP_LAYOUTS[val] || PIP_LAYOUTS[1];
  const pipColor = val === 1 ? '#fef08a' : '#ffffff';
  const r = val === 1 ? 11.5 : 8.4;
  const circles = pips
    .map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${pipColor}" />`)
    .join('');
  return `
    <svg viewBox="0 0 100 100" class="tx-die-svg" aria-label="Xúc xắc ${val}">
      <defs>
        <linearGradient id="${gradId}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#f87171"/>
          <stop offset="45%" stop-color="#dc2626"/>
          <stop offset="100%" stop-color="#7f1d1d"/>
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="92" height="92" rx="18" fill="url(#${gradId})" stroke="#fca5a5" stroke-width="3"/>
      <rect x="10" y="10" width="80" height="34" rx="12" fill="rgba(255,255,255,0.16)"/>
      ${circles}
    </svg>`;
}

export class TaiXiuGame {
  constructor({ onClose, getPlayerName, getWalletBalance, send }) {
    this.onClose = onClose;
    this.getPlayerName = getPlayerName || (() => 'Kien');
    this.getWalletBalance = getWalletBalance || (() => DEFAULT_BALANCE);
    this.send = send || (() => false);
    this.deadline = 0;
    this.betInFlight = false;
    this.serverResult = null;
    this.deferredBalance = null;
    this.active = false;
    this.timerId = null;
    this.leaderboardRefreshId = null;
    this.leaderboardFetchInFlight = false;
    this.leaderboardLoaded = false;

    this.balance = this._normalizeBalance(this.getWalletBalance());
    this.sessionId = this._loadNumber(STORAGE_SESSION, 934042);
    this.history = this._loadJson(STORAGE_HIST, this._seedHistory());
    this.myLog = this._loadJson(STORAGE_MYLOG, []);

    this.phase = 'betting'; // 'betting' | 'shaking' | 'revealing'
    this.timeLeft = BET_SECONDS;
    this.selectedSide = 'tai'; // 'tai' | 'xiu'
    this.pendingBet = { side: null, amount: 0 };
    this.lockedBet = { side: null, amount: 0 };

    this.potTai = 0;
    this.potXiu = 0;
    this.playersTai = 0;
    this.playersXiu = 0;

    this.dice = [4, 5, 6];
    this.nanMode = true;
    this.lidOpened = true;
    this.lidOffset = { x: 0, y: 0 };
    this.draggingLid = false;
    this.dragStart = { x: 0, y: 0 };
    this.settled = false;

    this.audioCtx = null;
    this.marqueeMsgs = [
      'Chào mừng đến sảnh 7xbet Tài Xỉu — Tiền ảo VNĐ giải trí 100%!',
      'Tỉ lệ thưởng 1 : 1.98 (phế 2%) — Nặn bát bằng nút ✋ ở góc phải bàn!',
      'Mỗi lần server khởi động, mọi tài khoản được cộng thêm 200,000 VNĐ.',
    ];
    this.marqueeIdx = 0;

    this._cacheDom();
    this.el.btnNan?.classList.toggle('active', this.nanMode);
    this._bindEvents();
    this._renderHistory();
    this._updateBalanceUI();
  }

  _loadNumber(key, fallback) {
    try {
      const v = Number(localStorage.getItem(key));
      if (Number.isFinite(v) && v >= 0) return Math.floor(v);
    } catch (_) {}
    return fallback;
  }

  _normalizeBalance(balance) {
    const value = Number(balance);
    return Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
  }

  setAccountBalance(balance) {
    const value = this._normalizeBalance(balance);
    // Đang nặn bát: giữ số dư mới tới khi mở bát để không lộ kết quả
    if (this.active && this.phase === 'revealing' && !this.settled) {
      this.deferredBalance = value;
      return;
    }
    this.balance = value;
    this._renderBalanceUI();
  }

  _loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (_) {}
    return fallback;
  }

  _saveState() {
    try {
      localStorage.setItem(STORAGE_SESSION, String(this.sessionId));
      localStorage.setItem(STORAGE_HIST, JSON.stringify(this.history.slice(-24)));
      localStorage.setItem(STORAGE_MYLOG, JSON.stringify(this.myLog.slice(0, 30)));
    } catch (_) {}
  }

  _seedHistory() {
    const out = [];
    let s = 934028;
    for (let i = 0; i < 14; i++) {
      const d = rollThreeDice();
      const sum = d[0] + d[1] + d[2];
      out.push({ session: s++, dice: d, sum, result: sum >= 11 ? 'tai' : 'xiu' });
    }
    return out;
  }

  _beep(freq = 520, dur = 0.06, type = 'triangle', gainVal = 0.06) {
    try {
      if (!this.audioCtx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        this.audioCtx = new Ctx();
      }
      const ctx = this.audioCtx;
      if (ctx.state === 'suspended') ctx.resume();
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      g.gain.setValueAtTime(gainVal, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + dur);
    } catch (_) {}
  }

  _cacheDom() {
    const $ = (id) => document.getElementById(id);
    this.el = {
      screen: $('screen-taixiu'),
      playerName: $('tx-player-name'),
      playerAvatar: $('tx-player-avatar'),
      balance: $('tx-balance'),
      btnExit: $('tx-btn-exit'),
      btnCloseX: $('tx-btn-close-x'),
      marquee: $('tx-marquee-text'),
      session: $('tx-session-id'),
      phaseTimer: $('tx-phase-timer'),
      playersTai: $('tx-players-tai'),
      playersXiu: $('tx-players-xiu'),
      wingTai: $('tx-wing-tai'),
      wingXiu: $('tx-wing-xiu'),
      potTai: $('tx-pot-tai'),
      potXiu: $('tx-pot-xiu'),
      myTai: $('tx-my-tai'),
      myXiu: $('tx-my-xiu'),
      btnPickTai: $('tx-pick-tai'),
      btnPickXiu: $('tx-pick-xiu'),
      bowl: $('tx-bowl'),
      countdownBig: $('tx-countdown-big'),
      diceWrap: $('tx-dice-wrap'),
      lid: $('tx-lid'),
      resultBanner: $('tx-result-banner'),
      sumBadge: $('tx-sum-badge'),
      beads: $('tx-beads'),
      btnNan: $('tx-btn-nan'),
      btnAllIn: $('tx-btn-allin'),
      btnConfirm: $('tx-btn-confirm'),
      btnCancel: $('tx-btn-cancel'),
      toast: $('tx-toast'),
      modal: $('tx-info-modal'),
      modalTitle: $('tx-modal-title'),
      modalBody: $('tx-modal-body'),
      modalClose: $('tx-modal-close'),
      btnRules: $('tx-btn-rules'),
      btnMyHist: $('tx-btn-myhist'),
      btnSoiCau: $('tx-btn-soicau'),
      btnStats: $('tx-btn-stats'),
      btnHistLeft: $('tx-btn-hist-left'),
      leaderboard: $('tx-leaderboard'),
      lbList: $('tx-lb-list'),
      lbToggle: $('tx-lb-toggle'),
    };
  }

  _bindEvents() {
    this.el.btnExit?.addEventListener('click', () => this.close());
    this.el.btnCloseX?.addEventListener('click', () => this.close());

    this.el.btnPickTai?.addEventListener('click', () => this._selectSide('tai'));
    this.el.btnPickXiu?.addEventListener('click', () => this._selectSide('xiu'));
    this.el.wingTai?.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      this._selectSide('tai');
    });
    this.el.wingXiu?.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      this._selectSide('xiu');
    });

    document.querySelectorAll('.tx-chip-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const amt = Number(btn.dataset.amount) || 0;
        this._addChip(amt);
      });
    });

    this.el.btnAllIn?.addEventListener('click', () => this._allIn());
    this.el.btnConfirm?.addEventListener('click', () => this._confirmBet());
    this.el.btnCancel?.addEventListener('click', () => this._cancelPending());

    this.el.btnNan?.addEventListener('click', () => {
      this.nanMode = !this.nanMode;
      this.el.btnNan.classList.toggle('active', this.nanMode);
      this._beep(600, 0.05);
      this._showToast(
        this.nanMode ? '✋ Đã bật chế độ Nặn bát — kéo bát để xem xúc xắc!' : 'Đã tắt Nặn bát — tự động mở kết quả.',
        'info'
      );
    });

    // Kéo nắp bát từ từ để nặn xúc xắc (không tự bung khi mới hé 1 viên)
    const startDrag = (clientX, clientY) => {
      if (this.phase !== 'revealing' || !this.nanMode || this.lidOpened) return;
      this.draggingLid = true;
      this.dragStart = { x: clientX - this.lidOffset.x, y: clientY - this.lidOffset.y };
      this.el.lid?.classList.add('dragging');
    };
    const moveDrag = (clientX, clientY) => {
      if (!this.draggingLid) return;
      let dx = clientX - this.dragStart.x;
      let dy = clientY - this.dragStart.y;
      const dist = Math.hypot(dx, dy);
      const maxDist = 230;
      if (dist > maxDist) {
        dx = (dx / dist) * maxDist;
        dy = (dy / dist) * maxDist;
      }
      this.lidOffset = { x: dx, y: dy };
      if (this.el.lid) {
        this.el.lid.style.transform = `translate(${dx}px, ${dy}px)`;
      }
      // Chỉ tự mở hẳn khi người chơi đã kéo nắp gần như rời hoàn toàn khỏi đĩa (>= 205px)
      if (dist >= 205) {
        this.draggingLid = false;
        this.el.lid?.classList.remove('dragging');
        this._revealLidAndSettle();
      }
    };
    const endDrag = () => {
      if (!this.draggingLid) return;
      this.draggingLid = false;
      this.el.lid?.classList.remove('dragging');
      // Nếu thả chuột khi đã kéo lộ gần hết cả 3 viên (>= 175px) mới chốt mở hẳn
      if (Math.hypot(this.lidOffset.x, this.lidOffset.y) >= 175) {
        this._revealLidAndSettle();
      }
    };

    this.el.lid?.addEventListener('mousedown', (e) => {
      e.preventDefault();
      startDrag(e.clientX, e.clientY);
    });
    window.addEventListener('mousemove', (e) => moveDrag(e.clientX, e.clientY));
    window.addEventListener('mouseup', endDrag);
    this.el.lid?.addEventListener('touchstart', (e) => {
      const t = e.touches[0];
      if (t) startDrag(t.clientX, t.clientY);
    }, { passive: true });
    window.addEventListener('touchmove', (e) => {
      const t = e.touches[0];
      if (t) moveDrag(t.clientX, t.clientY);
    }, { passive: true });
    window.addEventListener('touchend', endDrag);

    // Info modals & quick dock shortcuts
    this.el.btnRules?.addEventListener('click', () => this._openRulesModal());
    this.el.btnMyHist?.addEventListener('click', () => this._openMyHistoryModal());
    this.el.btnHistLeft?.addEventListener('click', () => this._openMyHistoryModal());
    this.el.btnSoiCau?.addEventListener('click', () => this._openSoiCauModal());
    this.el.btnStats?.addEventListener('click', () => this._openStatsModal());
    document.getElementById('tx-btn-chat')?.addEventListener('click', () => {
      this._showToast('7xbet Tài Xỉu — Tiền ảo VNĐ 100% miễn phí, không đổi thưởng!', 'info');
    });
    document.getElementById('tx-dock-stats')?.addEventListener('click', () => this._openStatsModal());
    document.getElementById('tx-dock-rules')?.addEventListener('click', () => this._openRulesModal());
    document.getElementById('tx-dock-soicau')?.addEventListener('click', () => this._openSoiCauModal());
    document.getElementById('tx-dock-hist')?.addEventListener('click', () => this._openMyHistoryModal());
    this.el.modalClose?.addEventListener('click', () => this._closeModal());
    this.el.modal?.addEventListener('click', (e) => {
      if (e.target === this.el.modal) this._closeModal();
    });
    this.el.lbToggle?.addEventListener('click', () => {
      if (!this.el.leaderboard) return;
      const collapsed = this.el.leaderboard.classList.toggle('collapsed');
      if (this.el.lbToggle) this.el.lbToggle.textContent = collapsed ? '❮' : '❯';
    });
  }

  // ================= Đồng bộ với bàn chung trên server =================
  // Server giữ đồng hồ phiên, tung xúc xắc và tính tiền. Client chỉ hiển thị,
  // gửi lệnh cược và tự chạy hiệu ứng (lắc bát, nặn bát) theo trạng thái server.

  open() {
    this.active = true;
    const name = (this.getPlayerName() || 'Kien').trim() || 'Kien';
    if (this.el.playerName) this.el.playerName.textContent = name;
    if (this.el.playerAvatar) this.el.playerAvatar.textContent = name.charAt(0).toUpperCase();
    this.phase = null;
    this.serverSession = null;
    this._renderBalanceUI();
    this.send({ type: 'tx_join' });
    this._fetchLeaderboard();
    if (this.leaderboardRefreshId) clearInterval(this.leaderboardRefreshId);
    this.leaderboardRefreshId = setInterval(() => {
      // Chỉ tự tải khi chưa có dữ liệu; sau đó server tự đẩy BXH mỗi 2 phút
      if (this.active && !this.leaderboardLoaded) this._fetchLeaderboard();
    }, 3000);
    if (this.timerId) clearInterval(this.timerId);
    this.timerId = setInterval(() => this._frame(), 100);
  }

  /** Gọi lại sau khi WebSocket kết nối lại để server gửi tiếp trạng thái bàn. */
  onReconnect() {
    if (this.active) this.send({ type: 'tx_join' });
  }

  close() {
    this.active = false;
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.leaderboardRefreshId) {
      clearInterval(this.leaderboardRefreshId);
      this.leaderboardRefreshId = null;
    }
    this.send({ type: 'tx_leave' });
    // Tiền chip chưa chốt chưa bị trừ trên server, chỉ cần xoá
    this.pendingBet = { side: null, amount: 0 };
    this._renderBalanceUI();
    this._closeModal();
    if (this.onClose) this.onClose();
  }

  onServerMessage(msg) {
    if (msg.type === 'tx_state') {
      this._applyServerState(msg);
    } else if (msg.type === 'tx_bet_ok') {
      this.betInFlight = false;
      this.lockedBet = { side: msg.myBet.side, amount: msg.myBet.amount };
      this.pendingBet = { side: null, amount: 0 };
      this._renderBalanceUI();
      this._renderMyBets();
      this._beep(760, 0.08, 'sine', 0.07);
      this._showToast(`Đã chốt ${fmtVnd(msg.amount)} vào cửa ${msg.side === 'tai' ? 'TÀI' : 'XỈU'}!`, 'win');
    } else if (msg.type === 'tx_error') {
      this.betInFlight = false;
      this._showToast(msg.message || 'Có lỗi khi đặt cược.', 'warn');
    } else if (msg.type === 'tx_result') {
      this.serverResult = msg;
      if (this.lidOpened && this.settled) this._showMyResult();
    } else if (msg.type === 'tx_leaderboard') {
      this._renderLeaderboard(msg.leaderboard || []);
    }
  }

  async _fetchLeaderboard() {
    if (this.leaderboardFetchInFlight) return;
    this.leaderboardFetchInFlight = true;
    try {
      // Hết 4 giây mà chưa có phản hồi thì huỷ, để lần sau còn thử lại (tránh kẹt "Đang tải")
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 4000) : null;
      let res;
      try {
        res = await fetch('/api/leaderboard/wallet', { cache: 'no-store', signal: ctrl?.signal });
      } finally {
        if (timer) clearTimeout(timer);
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!data?.ok || !Array.isArray(data.leaderboard)) throw new Error('Phản hồi bảng xếp hạng không hợp lệ.');
      this._renderLeaderboard(data.leaderboard);
    } catch (err) {
      if (!this.leaderboardLoaded && this.el.lbList) {
        this.el.lbList.innerHTML = '<li class="tx-lb-empty">Không tải được bảng xếp hạng. Đang thử lại...</li>';
      }
      console.warn('[7xbet] Không tải được bảng xếp hạng:', err);
    } finally {
      this.leaderboardFetchInFlight = false;
    }
  }

  _renderLeaderboard(rows) {
    if (!this.el.lbList) return;
    this.leaderboardLoaded = true;
    const myName = (this.getPlayerName() || '').trim().toLowerCase();
    if (!Array.isArray(rows) || !rows.length) {
      this.el.lbList.innerHTML = '<li class="tx-lb-empty">Chưa có dữ liệu xếp hạng.</li>';
      return;
    }
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
    const medals = { 1: '🥇', 2: '🥈', 3: '🥉' };
    this.el.lbList.innerHTML = rows.slice(0, 10).map((row, idx) => {
      const rank = Number(row.rank) || (idx + 1);
      const isMe = myName && String(row.name || '').trim().toLowerCase() === myName;
      const rankCls = rank <= 3 ? `top-${rank}` : '';
      const badge = medals[rank] || `#${rank}`;
      return `
        <li class="tx-lb-row ${rankCls} ${isMe ? 'is-me' : ''}">
          <span class="tx-lb-rank">${badge}</span>
          <span class="tx-lb-name" title="${esc(row.name)}">${esc(row.name)}</span>
          <span class="tx-lb-bal">${fmtNum(row.balance)} ₫</span>
        </li>
      `;
    }).join('');
  }

  _applyServerState(st) {
    this.deadline = performance.now() + (Number(st.remainingMs) || 0);
    this.potTai = st.potTai;
    this.potXiu = st.potXiu;
    this.playersTai = st.playersTai;
    this.playersXiu = st.playersXiu;
    const keepLocalHist = st.phase === 'revealing' && this.settled && st.session === this.serverSession;
    if (Array.isArray(st.history) && !keepLocalHist) this.history = st.history;

    const newRound = st.session !== this.serverSession;
    const newPhase = st.phase !== this.phase;
    this.serverSession = st.session;
    this.sessionId = st.session;

    if (st.phase === 'betting') {
      if (newRound || newPhase) this._startBettingRound();
      if (!this.betInFlight && st.myBet) this.lockedBet = { side: st.myBet.side, amount: st.myBet.amount };
    } else if (st.phase === 'shaking') {
      if (newPhase) this._enterShaking();
    } else if (st.phase === 'revealing') {
      if (newPhase || newRound) {
        // Vào sòng giữa lúc mở bát: chỉ cho nặn nếu còn đủ thời gian
        this._enterRevealing(st.dice, (Number(st.remainingMs) || 0) > 4000);
      }
    }
    this.phase = st.phase;
    this._renderRoundUI();
    if (!keepLocalHist) this._renderHistory();
  }

  _secondsLeft() {
    return Math.max(0, Math.ceil((this.deadline - performance.now()) / 1000));
  }

  _frame() {
    if (!this.active || !this.phase) return;
    const left = this._secondsLeft();
    if (left !== this.timeLeft) {
      this.timeLeft = left;
      if (this.phase === 'betting') {
        if (left <= 3 && left > 0) this._beep(440, 0.05, 'sine', 0.05);
        this._renderRoundUI();
      } else if (this.phase === 'revealing' && this.el.phaseTimer) {
        this.el.phaseTimer.textContent = String(left);
      }
    }
    // Quên bấm ĐẶT CƯỢC: tự gửi tiền chip đang chờ trước khi server khoá cược
    if (this.phase === 'betting' && this.pendingBet.amount > 0 && !this.betInFlight
        && this.deadline - performance.now() < 800) {
      this._confirmBet(true);
    }
    if (this.phase === 'revealing' && !this.lidOpened && this.deadline - performance.now() <= 2000) {
      this._revealLidAndSettle();
    }
  }

  _startBettingRound() {
    this.phase = 'betting';
    this.pendingBet = { side: null, amount: 0 };
    this.lockedBet = { side: null, amount: 0 };
    this.betInFlight = false;
    this.serverResult = null;
    this.deferredBalance = null;
    this.settled = false;
    this.lidOpened = true;
    this.lidOffset = { x: 0, y: 0 };
    this.timeLeft = this._secondsLeft();

    this.el.wingTai?.classList.remove('winner');
    this.el.wingXiu?.classList.remove('winner');
    this.el.bowl?.classList.remove('shaking', 'revealed');
    this.el.resultBanner?.classList.add('hidden');
    this.el.sumBadge?.classList.add('hidden');
    this.el.diceWrap?.classList.add('hidden');
    this.el.countdownBig?.classList.remove('hidden');
    if (this.el.lid) {
      this.el.lid.classList.add('hidden');
      this.el.lid.style.transform = '';
    }
    this.marqueeIdx = (this.marqueeIdx + 1) % this.marqueeMsgs.length;
    if (this.el.marquee) this.el.marquee.textContent = this.marqueeMsgs[this.marqueeIdx];

    this._selectSide(this.selectedSide || 'tai', true);
    this._renderBalanceUI();
    this._renderRoundUI();
  }

  _enterShaking() {
    this.phase = 'shaking';
    this.el.countdownBig?.classList.add('hidden');
    this.el.diceWrap?.classList.add('hidden');
    if (this.el.phaseTimer) this.el.phaseTimer.textContent = '...';
    if (this.el.lid) {
      this.el.lid.classList.remove('hidden', 'opened');
      this.el.lid.style.transform = '';
    }
    this.el.bowl?.classList.add('shaking');
    this._beep(280, 0.14, 'square', 0.04);
    setTimeout(() => { if (this.active) this._beep(330, 0.12, 'square', 0.04); }, 350);
    setTimeout(() => { if (this.active) this._beep(260, 0.12, 'square', 0.04); }, 750);
  }

  _enterRevealing(dice, allowNan = true) {
    this.phase = 'revealing';
    this.settled = false;
    this.el.bowl?.classList.remove('shaking');
    this.el.countdownBig?.classList.add('hidden');
    // Kết quả do server tung lúc khoá cược
    this.dice = Array.isArray(dice) && dice.length === 3 ? dice : [1, 1, 1];

    if (this.el.diceWrap) {
      this.el.diceWrap.innerHTML = `
        <div class="tx-die tx-die-top">${renderDieSvg(this.dice[0])}</div>
        <div class="tx-die tx-die-bl">${renderDieSvg(this.dice[1])}</div>
        <div class="tx-die tx-die-br">${renderDieSvg(this.dice[2])}</div>
      `;
      this.el.diceWrap.classList.remove('hidden');
    }
    if (this.el.phaseTimer) this.el.phaseTimer.textContent = String(this._secondsLeft());

    if (this.nanMode && allowNan) {
      this.lidOpened = false;
      this.lidOffset = { x: 0, y: 0 };
      if (this.el.lid) {
        this.el.lid.classList.remove('hidden', 'opened');
        this.el.lid.style.transform = 'translate(0px, 0px)';
      }
      this._showToast('✋ Kéo nắp bát để nặn xúc xắc!', 'info');
    } else {
      this._revealLidAndSettle();
    }
  }

  _revealLidAndSettle() {
    if (this.settled) return;
    this.settled = true;
    this.lidOpened = true;

    if (this.el.lid) {
      this.el.lid.classList.add('opened');
      setTimeout(() => {
        if (this.lidOpened && this.el.lid) this.el.lid.classList.add('hidden');
      }, 360);
    }
    this.el.bowl?.classList.add('revealed');

    const sum = this.dice[0] + this.dice[1] + this.dice[2];
    const result = sum >= 11 ? 'tai' : 'xiu';
    const isTriple = this.dice[0] === this.dice[1] && this.dice[1] === this.dice[2];

    this.el.wingTai?.classList.toggle('winner', result === 'tai');
    this.el.wingXiu?.classList.toggle('winner', result === 'xiu');

    if (this.el.sumBadge) {
      const label = result === 'tai' ? 'TÀI' : 'XỈU';
      this.el.sumBadge.textContent = `${sum} • ${label}${isTriple ? ' (BÃO)' : ''}`;
      this.el.sumBadge.className = `tx-sum-badge ${result}`;
    }

    // Thêm phiên vừa mở vào dải cầu (server gửi đủ lịch sử ở phiên sau)
    if (!this.history.some((h) => h.session === this.sessionId)) {
      this.history = [...this.history, { session: this.sessionId, dice: [...this.dice], sum, result }].slice(-24);
    }
    this._renderHistory();

    if (this.lockedBet.amount > 0) {
      // Tiền thưởng do server tính; nếu chưa tới thì _showMyResult chạy khi nhận tx_result
      if (this.serverResult && this.serverResult.session === this.sessionId) this._showMyResult();
    } else if (this.el.resultBanner) {
      this.el.resultBanner.textContent = `${result === 'tai' ? 'TÀI' : 'XỈU'} ${sum} ĐIỂM`;
      this.el.resultBanner.className = 'tx-result-banner neutral';
    }
    if (this.deferredBalance !== null && this.deferredBalance !== undefined) {
      this.balance = this.deferredBalance;
      this.deferredBalance = null;
      this._renderBalanceUI();
    }
  }

  _showMyResult() {
    const r = this.serverResult;
    if (!r || r.session !== this.sessionId) return;
    if (r.won) {
      this._beep(660, 0.1, 'sine', 0.08);
      setTimeout(() => this._beep(880, 0.16, 'sine', 0.09), 110);
    } else {
      this._beep(220, 0.18, 'sawtooth', 0.05);
    }
    this.myLog.unshift({
      session: r.session, side: r.side, bet: r.bet, result: r.result,
      sum: r.sum, dice: [...r.dice], payout: r.payout, won: r.won,
    });
    if (this.myLog.length > 30) this.myLog.pop();
    this._saveState();
    if (this.el.resultBanner) {
      this.el.resultBanner.textContent = r.won ? `+${fmtNum(r.payout)} VNĐ` : `-${fmtNum(r.bet)} VNĐ`;
      this.el.resultBanner.className = `tx-result-banner ${r.won ? 'win' : 'lose'}`;
    }
    this.serverResult = null;
  }

  _selectSide(side, silent = false) {
    if (this.lockedBet.amount > 0 && this.lockedBet.side !== side) {
      if (!silent) this._showToast(`Bạn đã đặt cửa ${this.lockedBet.side === 'tai' ? 'TÀI' : 'XỈU'} phiên này rồi!`, 'warn');
      return;
    }
    if (this.pendingBet.amount > 0 && this.pendingBet.side !== side) {
      this.pendingBet.side = side;
    }
    this.selectedSide = side;
    this.el.wingTai?.classList.toggle('selected', side === 'tai');
    this.el.wingXiu?.classList.toggle('selected', side === 'xiu');
    if (!silent) this._beep(500, 0.04, 'triangle', 0.04);
    this._renderMyBets();
  }

  _available() {
    return Math.max(0, this.balance - this.pendingBet.amount);
  }

  _addChip(amount) {
    if (this.phase !== 'betting') {
      this._showToast('Đã hết thời gian đặt cược, vui lòng chờ phiên sau!', 'warn');
      return;
    }
    if (!this.selectedSide) this.selectedSide = 'tai';
    if (this.lockedBet.amount > 0 && this.lockedBet.side !== this.selectedSide) {
      this._showToast(`Chỉ được đặt 1 cửa trong mỗi phiên (${this.lockedBet.side === 'tai' ? 'TÀI' : 'XỈU'})!`, 'warn');
      return;
    }
    const avail = this._available();
    if (avail <= 0) {
      this._showToast('Hết tiền. Tài khoản được cộng thêm 200,000 VNĐ khi server khởi động.', 'warn');
      return;
    }
    this.pendingBet.side = this.selectedSide;
    this.pendingBet.amount += Math.min(amount, avail);
    this._beep(640, 0.04, 'triangle', 0.05);
    this._renderBalanceUI();
    this._renderMyBets();
  }

  _allIn() {
    if (this.phase !== 'betting') {
      this._showToast('Đã hết thời gian đặt cược!', 'warn');
      return;
    }
    if (this._available() <= 0) {
      this._showToast('Số dư đã hết. Tài khoản được cộng thêm 200,000 VNĐ khi server khởi động.', 'warn');
      return;
    }
    this._addChip(this._available());
    this._showToast(`ALL-IN vào cửa ${this.selectedSide === 'tai' ? 'TÀI' : 'XỈU'}! Bấm ĐẶT CƯỢC để chốt.`, 'info');
  }

  _confirmBet(silent = false) {
    if (this.phase !== 'betting' || this.betInFlight) return;
    if (this.pendingBet.amount <= 0) {
      if (!silent) this._showToast('Hãy chọn mệnh giá chip (1K → 50M) trước khi bấm ĐẶT CƯỢC!', 'warn');
      return;
    }
    const side = this.pendingBet.side || this.selectedSide;
    this.betInFlight = this.send({ type: 'tx_bet', side, amount: this.pendingBet.amount }) !== false;
    if (!this.betInFlight) this._showToast('Mất kết nối tới server, chưa đặt được cược.', 'warn');
  }

  _cancelPending() {
    if (this.pendingBet.amount <= 0) {
      this._showToast('Không có tiền cược chờ để hủy.', 'info');
      return;
    }
    this.pendingBet = { side: null, amount: 0 };
    this._beep(360, 0.06, 'triangle', 0.05);
    this._renderBalanceUI();
    this._renderMyBets();
    this._showToast('Đã hủy tiền cược chưa chốt.', 'info');
  }

  _updateBalanceUI() {
    this._renderBalanceUI();
  }

  _renderBalanceUI() {
    if (this.el.balance) this.el.balance.textContent = fmtVnd(this._available());
  }

  _renderMyBets() {
    const taiLocked = this.lockedBet.side === 'tai' ? this.lockedBet.amount : 0;
    const xiuLocked = this.lockedBet.side === 'xiu' ? this.lockedBet.amount : 0;
    const taiPend = this.pendingBet.side === 'tai' ? this.pendingBet.amount : 0;
    const xiuPend = this.pendingBet.side === 'xiu' ? this.pendingBet.amount : 0;

    if (this.el.myTai) {
      const total = taiLocked + taiPend;
      this.el.myTai.textContent = total > 0 ? `${fmtNum(total)} VNĐ` : '0 VNĐ';
      this.el.myTai.classList.toggle('pending', taiPend > 0);
      this.el.myTai.classList.toggle('locked', taiLocked > 0 && taiPend === 0);
    }
    if (this.el.myXiu) {
      const total = xiuLocked + xiuPend;
      this.el.myXiu.textContent = total > 0 ? `${fmtNum(total)} VNĐ` : '0 VNĐ';
      this.el.myXiu.classList.toggle('pending', xiuPend > 0);
      this.el.myXiu.classList.toggle('locked', xiuLocked > 0 && xiuPend === 0);
    }
  }

  _renderRoundUI() {
    if (this.el.session) this.el.session.textContent = `#${this.sessionId}`;
    if (this.el.phaseTimer) this.el.phaseTimer.textContent = String(Math.max(0, this.timeLeft));
    if (this.el.countdownBig) {
      this.el.countdownBig.textContent = String(Math.max(0, this.timeLeft));
      this.el.countdownBig.classList.toggle('urgent', this.timeLeft <= 5);
    }
    if (this.el.playersTai) this.el.playersTai.textContent = fmtNum(this.playersTai);
    if (this.el.playersXiu) this.el.playersXiu.textContent = fmtNum(this.playersXiu);
    if (this.el.potTai) this.el.potTai.textContent = fmtNum(this.potTai);
    if (this.el.potXiu) this.el.potXiu.textContent = fmtNum(this.potXiu);
    this._renderMyBets();
  }

  _renderHistory() {
    if (!this.el.beads) return;
    const items = this.history.slice(-14);
    this.el.beads.innerHTML = items
      .map((item, idx) => {
        const isLast = idx === items.length - 1;
        const label = item.result === 'tai' ? 'Tài' : 'Xỉu';
        const title = `Phiên #${item.session}: ${item.dice.join('-')} = ${item.sum} (${label})`;
        return `<span class="tx-bead ${item.result}${isLast ? ' latest' : ''}" title="${title}"></span>`;
      })
      .join('');
  }

  _showToast(msg, kind = 'info') {
    if (!this.el.toast) return;
    this.el.toast.textContent = msg;
    this.el.toast.className = `tx-toast show ${kind}`;
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this.el.toast?.classList.remove('show');
    }, 2400);
  }

  _openModal(title, html) {
    if (!this.el.modal) return;
    this.el.modalTitle.textContent = title;
    this.el.modalBody.innerHTML = html;
    this.el.modal.classList.remove('hidden');
  }

  _closeModal() {
    this.el.modal?.classList.add('hidden');
  }

  _openRulesModal() {
    this._openModal('Luật chơi Tài Xỉu (7xbet)', `
      <ul class="tx-rules-list">
        <li><b>Tiền ảo VNĐ:</b> Mọi số dư và tiền cược đều là tiền ảo giải trí, không quy đổi tiền thật. Mỗi lần server khởi động, mọi tài khoản hiện có được cộng thêm <b>200,000 VNĐ</b>. Tài khoản mới bắt đầu với <b>200,000 VNĐ</b>.</li>
        <li><b>Cách chơi:</b> Tung 3 viên xúc xắc 6 mặt mỗi phiên (15 giây đặt cược).</li>
        <li><b>Cửa XỈU:</b> Tổng 3 viên từ <b>3 đến 10</b> điểm.</li>
        <li><b>Cửa TÀI:</b> Tổng 3 viên từ <b>11 đến 18</b> điểm.</li>
        <li><b>Tỷ lệ thưởng:</b> Đặt thắng nhận <b>×1.98</b> tiền cược (ví dụ cược 2,000,000 VNĐ thắng nhận +3,960,000 VNĐ).</li>
        <li><b>Nặn bát (✋):</b> Bật nút bàn tay góc phải để tự dùng chuột kéo nắp bát xem kết quả.</li>
      </ul>
    `);
  }

  _openMyHistoryModal() {
    if (!this.myLog.length) {
      this._openModal('Lịch sử cược của bạn', '<p class="muted">Bạn chưa có ván cược nào. Hãy chọn cửa TÀI hoặc XỈU và thử vận may nhé!</p>');
      return;
    }
    const rows = this.myLog.slice(0, 15).map((r) => `
      <tr>
        <td>#${r.session}</td>
        <td>${r.side === 'tai' ? 'TÀI' : 'XỈU'}</td>
        <td>${r.dice.join('-')} (${r.sum})</td>
        <td>${fmtNum(r.bet)}</td>
        <td class="${r.won ? 'tx-win-txt' : 'tx-lose-txt'}">${r.won ? '+' + fmtNum(r.payout) : '-' + fmtNum(r.bet)}</td>
      </tr>
    `).join('');
    this._openModal('Lịch sử cược của bạn (VNĐ)', `
      <table class="tx-table">
        <thead><tr><th>Phiên</th><th>Đặt</th><th>Kết quả</th><th>Cược</th><th>Nhận</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    `);
  }

  _openSoiCauModal() {
    const items = this.history.slice(-20);
    const taiCount = items.filter((i) => i.result === 'tai').length;
    const xiuCount = items.length - taiCount;
    const dots = items.map((i) => `
      <div class="tx-cau-cell ${i.result}" title="#${i.session}: ${i.dice.join('-')} = ${i.sum}">
        <span>${i.sum}</span>
      </div>
    `).join('');
    this._openModal('Soi cầu 20 phiên gần nhất', `
      <div class="tx-cau-summary">
        <span class="tx-pill tai">TÀI: ${taiCount} (${Math.round((taiCount / Math.max(1, items.length)) * 100)}%)</span>
        <span class="tx-pill xiu">XỈU: ${xiuCount} (${Math.round((xiuCount / Math.max(1, items.length)) * 100)}%)</span>
      </div>
      <div class="tx-cau-grid">${dots}</div>
    `);
  }

  _openStatsModal() {
    const total = this.myLog.length;
    const wins = this.myLog.filter((r) => r.won).length;
    const rate = total ? Math.round((wins / total) * 100) : 0;
    const bestWin = this.myLog.reduce((m, r) => (r.won && r.payout > m ? r.payout : m), 0);
    this._openModal('Thống kê phiên chơi', `
      <div class="tx-stats-grid">
        <div class="tx-stat-box"><span>Tổng số ván</span><strong>${total}</strong></div>
        <div class="tx-stat-box"><span>Tỉ lệ thắng</span><strong>${rate}%</strong></div>
        <div class="tx-stat-box"><span>Thắng lớn nhất</span><strong>${fmtVnd(bestWin)}</strong></div>
        <div class="tx-stat-box"><span>Số dư hiện tại</span><strong>${fmtVnd(this.balance)}</strong></div>
      </div>
    `);
  }
}
