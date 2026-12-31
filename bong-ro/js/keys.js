// Phím của bóng rổ và tay cầm. Mỗi nút đổi nghĩa theo lúc tấn công hay phòng thủ.
export const ACTIONS = [
  ['up', 'Lên (về phía rổ)', 'KeyW'], ['down', 'Xuống', 'KeyS'], ['left', 'Trái', 'KeyA'], ['right', 'Phải', 'KeyD'],
  ['shoot', 'Ném / nhảy chắn', 'KeyJ'], ['pass', 'Chuyền / cướp', 'KeyK'], ['move', 'Rê qua người / kèm', 'KeyL'],
  ['sprint', 'Chạy nhanh', 'ShiftLeft'], ['screen', 'Gọi đồng đội chắn', 'KeyI'], ['swap', 'Đổi người', 'KeyQ'],
];
const EXTRA = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', shoot: 'Space', sprint: 'ShiftRight' };
export const defaults = () => Object.fromEntries(ACTIONS.map(([k, , c]) => [k, c]));
export function clean(raw) { const d = defaults(); for (const k in d) if (raw && typeof raw[k] === 'string' && /^[A-Za-z0-9]{1,24}$/.test(raw[k])) d[k] = raw[k]; return d; }
const NAMES = { Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'Shift phải', ControlLeft: 'Ctrl', ControlRight: 'Ctrl phải', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", AltLeft: 'Alt', Tab: 'Tab', Enter: 'Enter' };
export const label = (c) => NAMES[c] || c.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');

export class Input {
  constructor(keys) {
    this.keys = keys; this.down = new Set(); this.on = false; this.pad = {}; this.n = { shoot: 0, pass: 0, move: 0, screen: 0, swap: 0 }; this.t0 = 0; this.held = null; this.shooting = false;
    addEventListener('keydown', (e) => { if (!this.on || e.repeat && this.map(e.code)) { if (this.on && this.map(e.code)) e.preventDefault(); return; } const a = this.map(e.code); if (!a) return; e.preventDefault(); this.down.add(e.code); this.press(a); });
    addEventListener('keyup', (e) => { this.down.delete(e.code); this.sync(); });
    addEventListener('blur', () => { this.down.clear(); this.sync(); });
  }
  map(code) { for (const k in this.keys) if (this.keys[k] === code) return k; for (const k in EXTRA) if (EXTRA[k] === code && !Object.values(this.keys).includes(code)) return k; return null; }
  is(a) { if (this.pad[a]) return true; for (const c of this.down) if (this.map(c) === a) return true; return false; }
  press(a) { if (a === 'shoot' && !this.shooting) { this.shooting = true; this.t0 = performance.now(); this.held = null; } if (a in this.n) this.n[a]++; }
  sync() { if (this.shooting && !this.is('shoot')) { this.shooting = false; this.held = (performance.now() - this.t0) / 1000; } }
  stop() { this.on = false; this.down.clear(); this.pad = {}; this.sync(); }
  /** Trạng thái phím cho một nhịp mô phỏng. */
  read() {
    const g = [...(navigator.getGamepads?.() || [])].find((p) => p && p.connected); let gx = 0, gz = 0;
    if (g && this.on) {
      const b = (i) => !!g.buttons[i] && g.buttons[i].value > 0.4, now = { shoot: b(2) || b(3), pass: b(0), move: b(1) || b(6), sprint: b(7), screen: b(4), swap: b(5) };
      for (const k in now) { const was = this.pad[k]; this.pad[k] = now[k]; if (now[k] && !was) this.press(k); }
      gx = g.axes[0] || 0; gz = g.axes[1] || 0; if (Math.hypot(gx, gz) < 0.22) gx = gz = 0; if (b(14)) gx = -1; if (b(15)) gx = 1; if (b(12)) gz = -1; if (b(13)) gz = 1; this.sync();
    } else if (Object.keys(this.pad).length) { this.pad = {}; this.sync(); }
    let x = (this.is('right') ? 1 : 0) - (this.is('left') ? 1 : 0) + gx, z = (this.is('down') ? 1 : 0) - (this.is('up') ? 1 : 0) + gz; const m = Math.hypot(x, z); if (m > 1) { x /= m; z /= m; }
    const n = this.n; return { x, z, sprint: this.is('sprint'), guard: this.is('move'), shoot: this.shooting, held: this.held, shootN: n.shoot, passN: n.pass, moveN: n.move, screenN: n.screen, swapN: n.swap };
  }
}
