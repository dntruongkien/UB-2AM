// Kết nối online: vào phòng, đo trễ, tự nối lại. Tin trong trận đi thẳng qua server sang máy kia.
import { token } from './account.js';

const SAVE = `cau-long-phong${window.name}`;
const read = () => { try { return JSON.parse(sessionStorage.getItem(SAVE)); } catch { return null; } };
const write = (v) => { try { if (v) sessionStorage.setItem(SAVE, JSON.stringify(v)); else sessionStorage.removeItem(SAVE); } catch { /* không lưu được thì thôi */ } };

export class Net {
  /** on: { room, start, resumed, peer(online), game(data), sync(data), again, gone(text), error(text), link } */
  constructor(on) { this.on = on; this.ws = null; this.seat = null; this.rtt = 80; this.closed = true; this.epoch = 0; }

  static saved() { return read(); }

  create(name, rules, look) { this.open({ t: 'create', name, rules, look }); }
  join(name, code, look) { this.open({ t: 'join', name, code, look }); }
  resume() { this.seat = read(); if (this.seat) this.open({ t: 'resume', ...this.seat }); }

  open(first) {
    this.stop();
    this.closed = false; this.first = { ...first, auth: token() }; this.tries = 0; this.epoch = 0;
    this.connect();
    this.timer = setInterval(() => this.beat(), 500);   // đo trễ 2 lần/giây để bù trễ bám sát hơn
  }

  connect() {
    const ws = this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.heard = performance.now();
    ws.onopen = () => {
      if (ws !== this.ws) return;
      this.tries = 0; this.heard = performance.now();
      ws.send(JSON.stringify(this.seat ? { t: 'resume', code: this.seat.code, token: this.seat.token } : this.first));
    };
    ws.onmessage = (e) => {
      if (ws !== this.ws) return;
      this.heard = performance.now();
      let d; try { d = JSON.parse(e.data); } catch { return; }
      this.receive(d);
    };
    ws.onclose = () => { if (ws === this.ws) this.lost(); };
  }

  lost() {
    this.ws = null;
    if (this.closed) return;
    if (!this.seat) {                                // chưa vào phòng nào
      this.stop();
      this.on.error('Không kết nối được server online. Người mở phòng cần chạy choi-online.bat.');
      return;
    }
    this.on.peer(null);                              // chính mình rớt mạng
    this.tries++;
    clearTimeout(this.retry);
    this.retry = setTimeout(() => { if (!this.closed && !this.ws) this.connect(); }, Math.min(4000, 400 * this.tries));
  }

  beat() {
    if (!this.ws) return;
    if (performance.now() - this.heard > 7000) { const ws = this.ws; this.ws = null; ws.close(); this.lost(); return; }
    if (this.ws.readyState !== 1) return;
    this.ws.send('{"t":"ping"}');
    this.game('pi', performance.now());
  }

  receive(d) {
    if (d.t === 'g') {
      if (d.k === 'pi') this.game('po', d.d);
      else if (d.k === 'po') {
        const r = performance.now() - d.d;
        // Bám nhanh khi trễ giảm, chậm khi có gai trễ nhất thời
        if (r >= 0 && r < 5000) this.rtt += (r - this.rtt) * (r < this.rtt ? 0.5 : 0.25);
      } else if (d.k === 'sync') { this.epoch = d.e; this.on.sync(d.d); }
      else if (d.e === this.epoch) this.on.game(d.k, d.d);
    } else if (d.t === 'room') {
      this.seat = { code: d.code, token: d.token }; write(this.seat); this.on.room(d);
    } else if (d.t === 'start') { this.epoch = 0; this.info = d; this.remember(null); this.on.start(d); }
    else if (d.t === 'resumed') { this.on.resumed(d, read()?.state || null); }
    else if (d.t === 'drop') this.on.peer(false);
    else if (d.t === 'back') this.on.peer(true);
    else if (d.t === 'link') this.on.link(d);
    else if (d.t === 'again') this.on.again();
    else if (d.t === 'elo') this.on.elo(d);
    else if (d.t === 'gone') { this.stop(); write(null); this.seat = null; this.on.gone(d.text); }
    else if (d.t === 'error') { this.stop(); this.on.error(d.text); }
  }

  /** Giữ tỉ số trong tab, để lỡ tải lại trang vẫn vào tiếp được. */
  remember(state) { if (this.seat) write({ ...this.seat, state }); }

  raw(d) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(d)); }
  game(k, d) { this.raw({ t: 'g', k, e: this.epoch, d }); }
  sync(state) { this.epoch++; this.raw({ t: 'g', k: 'sync', e: this.epoch, d: state }); }

  leave() { this.raw({ t: 'leave' }); this.stop(); this.seat = null; write(null); }
  stop() {
    this.closed = true; clearInterval(this.timer); clearTimeout(this.retry);
    const ws = this.ws; this.ws = null; ws?.close();
  }
}
