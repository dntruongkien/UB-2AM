// Lúc chờ hồi sinh ở ARAM: xem theo đồng đội còn sống hoặc tự kéo màn hình quanh map.
// Server chỉ gửi những gì đội mình đang thấy, nên kéo đi đâu cũng không lộ địch nấp bụi hay tàng hình.

const PAN_SPEED = 1500; // đơn vị map mỗi giây khi giữ WASD
const DRAG_START = 6; // px, dưới mức này là bấm chứ không phải kéo
const GRACE = 0.6; // giây đầu sau khi chết bỏ qua chuột, vì tay còn đang bấm đánh
const EDGE = 140; // được nhìn ra ngoài mép cầu ngần này

export class DeathCam {
  constructor(map) {
    const { bridgeStart: s, bridgeEnd: e } = map;
    this.start = s;
    this.length = Math.hypot(e.x - s.x, e.y - s.y);
    this.ux = (e.x - s.x) / this.length;
    this.uy = (e.y - s.y) / this.length;
    this.side = map.bridgeHalfWidth + EDGE;
    this.on = false;
    this.targetId = null; // đồng đội đang xem; null là xem tự do
    this.mates = [];
    this.x = 0;
    this.y = 0;
  }

  /** Gọi mỗi khung hình. Trả về chỗ màn hình phải nhìn, hoặc null khi mình đang sống. */
  update(state, myId, now, keys = {}) {
    const me = state.heroes.find((h) => h.id === myId);
    if (!me || me.alive) {
      this.on = false;
      this.targetId = null;
      return null;
    }
    const dt = this.on ? Math.min(0.1, Math.max(0, now - this.last)) : 0;
    this.last = now;
    if (!this.on) {
      this.on = true;
      this.since = now;
      this.keysReady = false;
      this.look(me.x, me.y);
    }
    this.dir = me.team === 'red' ? -1 : 1; // đội đỏ nhìn từ phía ngược lại
    this.mates = state.heroes.filter((h) => h.team === me.team && h.alive);

    const right = (keys.d ? 1 : 0) - (keys.a ? 1 : 0);
    const down = (keys.s ? 1 : 0) - (keys.w ? 1 : 0);
    if (!keys.w && !keys.a && !keys.s && !keys.d) this.keysReady = true; // phím đi còn giữ từ lúc sống thì chưa tính
    if (this.keysReady && (right || down)) {
      const step = (PAN_SPEED * dt * this.dir) / Math.hypot(right, down);
      this.look(this.x + right * step, this.y + down * step);
    }

    if (this.targetId !== null) {
      // Người đang xem vừa chết hoặc rời trận thì chuyển sang người còn sống gần đó
      const mate = this.mates.find((h) => h.id === this.targetId) || this._nearest();
      this.targetId = mate ? mate.id : null;
      if (mate) { this.x = mate.x; this.y = mate.y; }
      else this.look(this.x, this.y);
    }
    return { x: this.x, y: this.y, targetId: this.targetId };
  }

  get ready() {
    return this.on && this.last - this.since >= GRACE;
  }

  /** Sang đồng đội kế tiếp (1) hoặc trước đó (-1); đang xem tự do thì chọn người gần nhất. */
  cycle(step) {
    const i = this.mates.findIndex((h) => h.id === this.targetId);
    const n = this.mates.length;
    const mate = i < 0 ? this._nearest() : this.mates[(i + step + n) % n];
    if (mate) this.targetId = mate.id;
  }

  /** Xem tự do tại một chỗ, không cho ra quá xa cầu. */
  look(x, y) {
    const dx = x - this.start.x;
    const dy = y - this.start.y;
    const along = Math.max(0, Math.min(this.length, dx * this.ux + dy * this.uy));
    const off = Math.max(-this.side, Math.min(this.side, dy * this.ux - dx * this.uy));
    this.x = this.start.x + this.ux * along - this.uy * off;
    this.y = this.start.y + this.uy * along + this.ux * off;
    this.targetId = null;
  }

  _nearest() {
    const far = (h) => Math.hypot(h.x - this.x, h.y - this.y);
    return this.mates.reduce((best, h) => (!best || far(h) < far(best) ? h : best), null);
  }
}

/** Nối chuột với màn hình lúc chết: bấm đổi người, kéo để dời màn hình, bấm minimap để nhảy tới. */
export function bindDeathCam(cam, canvas, renderer, input) {
  let press = null; // lần bấm chuột trái bắt đầu lúc đang chết
  let rightPress = false;

  const lookAtMinimap = (e) => {
    const at = renderer.minimapToWorld(e.clientX, e.clientY, press.map);
    if (at) cam.look(at.x, at.y);
  };

  canvas.addEventListener('mousedown', (e) => {
    if (!cam.ready) return;
    if (e.button === 2) {
      rightPress = true;
      cam.cycle(-1);
    } else if (e.button === 0) {
      press = { x: e.clientX, y: e.clientY, moved: false, map: Boolean(renderer.minimapToWorld(e.clientX, e.clientY)) };
      if (press.map) lookAtMinimap(e);
    }
  });

  window.addEventListener('mousemove', (e) => {
    if (!press || !cam.on) return;
    if (press.map) { lookAtMinimap(e); return; }
    if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_START) return;
    press.moved = true;
    const from = renderer.screenToWorld(press.x, press.y);
    const to = renderer.screenToWorld(e.clientX, e.clientY);
    cam.look(cam.x + from.x - to.x, cam.y + from.z - to.z);
    press.x = e.clientX;
    press.y = e.clientY;
  });

  window.addEventListener('mouseup', (e) => {
    if (e.button !== 0 || !press) return;
    if (cam.on && !press.map && !press.moved) cam.cycle(1);
    press = null;
  });

  window.addEventListener('blur', () => { press = null; });

  canvas.addEventListener('contextmenu', (e) => {
    if (cam.on || rightPress) e.preventDefault();
    rightPress = false;
  });

  /** Vừa hồi sinh: đang kéo dở thì bỏ, để tướng không tự đánh. */
  return () => {
    if (!press) return;
    press = null;
    input.mouseDown = false;
  };
}
