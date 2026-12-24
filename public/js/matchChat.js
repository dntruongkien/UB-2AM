// Khung chat trong trận ARAM và VALORANT.
// Tên và tin nhắn là chữ người khác gõ: chỉ chèn bằng textContent.

const KEEP = 40; // số tin giữ lại để đọc khi mở khung chat

export class MatchChat {
  /** send(payload) trả về false nếu đang mất kết nối. */
  constructor(send) {
    this.send = send;
    this.match = null; // { type, mates }
    this.toAll = true;
    this.root = document.createElement('div');
    this.root.id = 'match-chat';
    this.root.className = 'match-chat hidden';
    this.root.innerHTML = `
      <div class="mc-log" aria-live="polite"></div>
      <form class="mc-form"><span class="mc-to"></span><input type="text" maxlength="120" autocomplete="off" placeholder="Enter để gửi, Esc để đóng" aria-label="Tin nhắn"></form>`;
    document.body.appendChild(this.root);
    this.log = this.root.querySelector('.mc-log');
    this.to = this.root.querySelector('.mc-to');
    this.input = this.root.querySelector('input');
    this.root.querySelector('form').addEventListener('submit', (e) => e.preventDefault());
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation(); // phím đang gõ không được thành phím tắt của game
      if (e.isComposing || e.repeat) return; // đang ghép dấu tiếng Việt, hoặc vẫn giữ Enter từ lúc mở
      if (e.key === 'Enter') this._submit();
      else if (e.key === 'Escape') this.close();
    });
    this.input.addEventListener('blur', () => this._setTyping(false));
  }

  get typing() { return document.activeElement === this.input; }

  /**
   * match = null: không trong trận, ẩn khung chat và xoá tin cũ.
   * type: loại tin gửi server ('chat' | 'fps_chat'). mates: có đồng đội không.
   */
  setMatch(match) {
    const started = match && !this.match;
    this.match = match;
    this.root.classList.toggle('hidden', !match);
    if (!match) {
      this.log.textContent = '';
      this.close();
    }
    if (started) {
      this.add({ text: match.mates ? 'Enter: chat với đội. Shift + Enter: chat cả phòng.' : 'Enter: chat với cả phòng.', system: true });
    }
  }

  add({ name, text, color, team, system }) {
    if (!this.match) return;
    const row = document.createElement('div');
    row.className = system ? 'mc-row system' : 'mc-row';
    if (name) {
      const who = document.createElement('b');
      who.style.color = color;
      who.textContent = `${team ? '[Đội] ' : '[Tất cả] '}${name}: `;
      row.append(who);
    }
    row.append(text);
    this.log.append(row);
    while (this.log.children.length > KEEP) this.log.firstChild.remove();
    this.log.scrollTop = this.log.scrollHeight;
  }

  open(toAll) {
    if (!this.match) return;
    this.toAll = toAll || !this.match.mates;
    this.to.textContent = this.toAll ? 'Cả phòng' : 'Đội';
    this.to.classList.toggle('team', !this.toAll);
    this._setTyping(true);
    this.input.focus();
  }

  close() {
    this.input.value = '';
    this.input.blur();
  }

  _setTyping(on) {
    this.root.classList.toggle('typing', on);
    this.log.scrollTop = this.log.scrollHeight;
  }

  _submit() {
    const text = this.input.value.trim();
    if (text && !this.send({ type: this.match.type, text, to: this.toAll ? 'all' : 'team' })) {
      this.add({ text: 'Đang mất kết nối, chưa gửi được.', system: true });
      return;
    }
    this.close();
  }
}
