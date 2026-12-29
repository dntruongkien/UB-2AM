import * as THREE from 'three';
import { gfx } from './graphics.js';

// Giao diện của chế độ Trái Lạ: thanh máu, ô chiêu, nhiệm vụ, bản đồ nhỏ, các bảng NPC và túi đồ.
// Tên người chơi là chữ người khác gõ, luôn qua esc() trước khi vào innerHTML.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => Math.round(n).toLocaleString('vi-VN');
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const RARITY = { Thường: 'r0', Hiếm: 'r1', 'Sử thi': 'r2', 'Huyền thoại': 'r3' };
const STAT_NOTE = { me: 'Đấm đau hơn', hp: '+10 máu mỗi điểm', fr: 'Chiêu trái mạnh hơn' };
const SLOTS = ['Z', 'X', 'C', 'V'];
const V = new THREE.Vector3();

export class FruitHud {
  constructor(root, game) {
    this.root = root; this.game = game; this.openPanel = null; this.shown = {}; this.nums = [];
    root.innerHTML = `
      <canvas class="fw-canvas"></canvas>
      <div class="fw-hud">
        <div class="fw-hurt"></div>
        <div class="fw-nums"></div>
        <div class="fw-cross"></div>
        <div class="fw-left">
          <section class="fw-quest"></section>
          <section class="fw-boss"></section>
        </div>
        <div class="fw-right">
          <canvas class="fw-map" width="236" height="180"></canvas>
          <div class="fw-zone"></div>
          <div class="fw-feed" aria-live="polite"></div>
        </div>
        <div class="fw-news" aria-live="polite"></div>
        <div class="fw-foe hidden"><b></b><div class="fw-bar"><i></i></div></div>
        <div class="fw-status">
          <div class="fw-lv"><small>Cấp</small><b></b></div>
          <div class="fw-bars">
            <div class="fw-line"><b class="fw-name"></b><span class="fw-xu"></span></div>
            <div class="fw-bar hp"><i></i><span></span></div>
            <div class="fw-bar exp"><i></i><span></span></div>
          </div>
        </div>
        <div class="fw-skills"></div>
        <div class="fw-tip"></div>
        <div class="fw-toast"></div>
        <div class="fw-board hidden"></div>
        <div class="fw-death hidden"></div>
        <div class="fw-fps hidden"></div>
      </div>
      <div class="fw-modal hidden"></div>
      <div class="fw-overlay"></div>`;
    const $ = (q) => root.querySelector(q);
    this.canvas = $('.fw-canvas');
    this.el = Object.fromEntries(['hud', 'hurt', 'nums', 'cross', 'quest', 'boss', 'map', 'zone', 'feed', 'news', 'status', 'skills', 'tip', 'toast', 'board', 'death', 'modal', 'overlay', 'fps', 'foe'].map((k) => [k, $(`.fw-${k}`)]));
    this.el.lv = $('.fw-lv b'); this.el.name = $('.fw-name'); this.el.xu = $('.fw-xu');
    this.el.hp = $('.fw-bar.hp i'); this.el.hpT = $('.fw-bar.hp span'); this.el.exp = $('.fw-bar.exp i'); this.el.expT = $('.fw-bar.exp span');
    this.map = this.el.map.getContext('2d'); this.mapT = 0;
    this.onClick = (e) => this._click(e); root.addEventListener('click', this.onClick);
  }
  dispose() { this.root.removeEventListener('click', this.onClick); clearTimeout(this.toastT); clearTimeout(this.newsT); this.root.innerHTML = ''; }

  get blocked() { return !!this.openPanel || !this.el.overlay.classList.contains('hidden'); }
  setConfig(cfg, heroes) { this.cfg = cfg; this.heroes = heroes; }
  setIcons(list) { this.icons = list; }
  orb(id) { return `<img class="fw-orb" src="${this.icons[id]}" alt="">`; }
  text(el, v) { if (el.textContent !== v) el.textContent = v; }
  html(key, el, v) { if (this.shown[key] !== v) { this.shown[key] = v; el.innerHTML = v; } }

  // ------------------------------------------------------------ bảng phủ: tải, bắt đầu, tạm dừng, lỗi
  overlay(kind, msg = '') {
    const o = this.el.overlay; this.kind = kind; this.leaving = false; o.classList.toggle('hidden', !kind); if (!kind) return;
    const keys = [['WASD', 'Di chuyển'], ['Space', 'Nhảy, bấm thêm lần nữa để nhảy tiếp'], ['Q', 'Lướt né đòn'], ['Chuột trái', 'Đấm, giữ để đấm liên tục'], ['Z X C V', 'Bốn chiêu của trái, ngắm bằng tâm màn hình'], ['E', 'Nói chuyện, nhặt trái'], ['B', 'Túi trái, chỉ số, ngoại hình'], ['Tab', 'Người đang chơi'], ['Enter', 'Chat'], ['Lăn chuột', 'Kéo camera gần, xa']]
      .map(([k, t]) => `<li><kbd>${k}</kbd><span>${t}</span></li>`).join('');
    const body = {
      loading: '<h2>Đang dựng map trường…</h2><p>Lần đầu có thể mất vài giây.</p>',
      error: `<h2>Không vào được</h2><p>${esc(msg)}</p><div class="fw-acts"><button type="button" class="btn primary" data-a="quit">Về màn chọn chế độ</button></div>`,
      start: `<h2>Trái Lạ</h2><p>Trái cây trong vùng bỗng mang sức mạnh lạ, mỏ than và rừng thông sống dậy quanh THPT Uông Bí. Cày quái, ăn trái, hạ boss, săn nhau. Cổng trường là khu an toàn: nhận nhiệm vụ ở Bác Bảo Vệ, quay trái đầu tiên miễn phí ở Cô Ba Trái Cây.</p><ul class="fw-keys">${keys}</ul><div class="fw-acts"><button type="button" class="btn primary" data-a="play" ${this.isReady ? '' : 'disabled'}>${this.isReady ? 'Vào chơi' : 'Đang vào…'}</button><button type="button" class="btn secondary" data-a="quit">Quay lại</button></div>`,
      pause: `<h2>Tạm dừng</h2><p>Thế giới vẫn chạy. Muốn nghỉ yên tâm thì đứng ở cổng trường.</p><ul class="fw-keys">${keys}</ul><div class="fw-acts"><button type="button" class="btn primary" data-a="play" ${this.isReady ? '' : 'disabled'}>Chơi tiếp</button><button type="button" class="btn secondary" data-a="settings">Cài đặt đồ họa</button><button type="button" class="btn secondary fw-quit" data-a="quit">Thoát chế độ</button></div>`,
    }[kind];
    o.innerHTML = `<div class="fw-card">${body}</div>`;
  }
  ready(on) { this.isReady = on; if (on && (this.kind === 'start' || this.kind === 'pause')) this.overlay(this.kind); if (!on && !this.blocked) { this.game.keys = {}; } }

  // ------------------------------------------------------------ chỉ số của mình
  setMe(me, old) {
    this.me = me; const { el, cfg } = this, max = me.lv >= cfg.maxLevel;
    this.text(el.lv, String(me.lv)); this.text(el.xu, `${num(me.xu)} xu`);
    el.exp.style.transform = `scaleX(${max ? 1 : me.exp / me.need})`; this.text(el.expT, max ? 'Đã đạt cấp tối đa' : `${num(me.exp)} / ${num(me.need)} EXP`);
    const f = me.fruit && cfg.fruits[me.fruit];
    this.html('skills', el.skills, SLOTS.map((k) => { const s = f?.skills[k], lock = !s || me.lv < s.lv; return `<div class="fw-slot ${lock ? 'lock' : ''}" data-k="${k}" style="--c:${f?.color || '#64748b'}"><kbd>${k}</kbd><i></i><b></b><span>${s ? (lock ? `Cấp ${s.lv}` : esc(s.name)) : 'Chưa có trái'}</span></div>`; }).join('') + '<div class="fw-slot dash" data-k="Q"><kbd>Q</kbd><i></i><b></b><span>Lướt</span></div>');
    this.slots = Object.fromEntries([...el.skills.children].map((d) => [d.dataset.k, { d, fill: d.querySelector('i'), t: d.querySelector('b'), max: d.dataset.k === 'Q' ? cfg.move.dashCd : f?.skills[d.dataset.k]?.cd || 1 }]));
    const q = me.quest && cfg.quests.find((x) => x.id === me.quest.id), m = q && cfg.mobs[q.mob], z = q && cfg.zones.find((x) => x.mob === q.mob);
    this.html('quest', el.quest, q ? `<h3>Hạ ${esc(m.name)}</h3><div class="fw-prog"><i style="width:${(me.quest.n / q.n) * 100}%"></i></div><p>${me.quest.n}/${q.n} · thưởng ${num(q.exp)} EXP, ${num(q.xu)} xu</p><p>${z ? esc(z.name) : 'Chấm vàng trên bản đồ'}</p>` : `<h3>Chưa nhận nhiệm vụ</h3><p>Gặp Bác Bảo Vệ ở cổng trường, làm nhiệm vụ lên cấp nhanh hơn nhiều.</p>`);
    if (me.pts > 0 && (!old || me.pts > old.pts)) this.toast(`Bạn có ${me.pts} điểm chỉ số chưa cộng, bấm B`);
    if (this.openPanel) this._render();
  }

  // ------------------------------------------------------------ mỗi khung hình
  frame(dt) {
    const g = this.game, you = g.you, { el } = this; if (!this.me) return;
    const k = Math.max(0, Math.min(1, you.hp / this.me.mhp)); if (k !== this.hpK) { this.hpK = k; el.hp.style.transform = `scaleX(${k})`; el.hp.classList.toggle('low', k < 0.3); this.text(el.hpT, `${num(you.hp)} / ${num(this.me.mhp)}`); }
    const past = g.now - (g.cdAt || 0);
    for (const [key, s] of Object.entries(this.slots || {})) {
      const left = key === 'Q' ? g.dashAt - g.now : (you.cd[key] || 0) - past, on = left > 0.03; if (on !== s.on) { s.on = on; s.d.classList.toggle('cd', on); if (!on) s.t.textContent = ''; }
      if (on) { s.fill.style.transform = `scaleY(${Math.min(1, left / s.max)})`; this.text(s.t, left > 1 ? String(Math.ceil(left)) : left.toFixed(1)); }
    }
    this.text(el.tip, g.near ? `E  ${g.near.text}` : ''); el.tip.classList.toggle('on', !!g.near);
    if ((this.mapT -= dt) <= 0) {
      this.mapT = 0.1; g.drawMap(this.map, 236, 180);
      const { x, z } = g.p.pos, safe = x >= this.cfg.safe.minX, zone = this.cfg.zones.find((q) => x > q.rect[0] - 3 && x < q.rect[2] + 3 && z > q.rect[1] - 3 && z < q.rect[3] + 3);
      this.text(el.zone, safe ? 'Cổng trường · an toàn' : zone ? `${zone.name} · cấp ${zone.lv[0]}-${zone.lv[1]}` : 'THPT Uông Bí'); el.zone.classList.toggle('safe', safe);
      this.html('boss', el.boss, (g.boss || []).map(([i, left]) => `<p class="${left ? '' : 'up'}"><span>${esc(this.cfg.mobs[g.mobIds[i]].name)} <small>cấp ${this.cfg.mobs[g.mobIds[i]].lv}</small></span><b>${left ? clock(left) : 'Đã ra'}</b></p>`).join(''));
      const foe = g.view?.mobs.find((m) => this.cfg.mobs[g.mobIds[m.type]].boss && g.dist(m.x, m.z) < 26); el.foe.classList.toggle('hidden', !foe);
      if (foe) { this.text(el.foe.firstChild, this.cfg.mobs[g.mobIds[foe.type]].name); el.foe.querySelector('i').style.transform = `scaleX(${foe.hp / 100})`; }
      el.fps.classList.toggle('hidden', !gfx.showFps); if (gfx.showFps) this.text(el.fps, `${g.pacer.fps || '…'} FPS`);
      if (this.deathAt !== undefined) { const s = this.el.death.querySelector('b'); if (s) this.text(s, String(Math.max(0, Math.ceil(you.dead)))); }
    }
    this.hurtA = Math.max(0, (this.hurtA || 0) - dt * 1.6); const a = Math.max(this.hurtA, k < 0.25 && !you.dead ? 0.35 : 0); if (a !== this.hurtS) { this.hurtS = a; el.hurt.style.opacity = a; }
    const cam = g.camera; let n = 0;
    for (const q of this.nums) {
      q.t += dt; if (q.t > 0.85) { q.d.remove(); continue; } this.nums[n++] = q; V.set(q.x, q.y + q.t * 1.1, q.z).project(cam);
      if (V.z > 1) { q.d.style.opacity = 0; continue; } q.d.style.opacity = q.t < 0.55 ? 1 : 1 - (q.t - 0.55) / 0.3;
      q.d.style.transform = `translate(${((V.x + 1) / 2) * g.w + q.dx}px, ${((1 - V.y) / 2) * g.h}px) translate(-50%,-50%) scale(${1 + Math.max(0, 0.12 - q.t) * 4})`;
    }
    this.nums.length = n;
  }
  number(x, y, z, n, cls) { if (this.nums.length > 26) this.nums.shift().d.remove(); const d = document.createElement('div'); d.className = `fw-num ${cls}`; d.textContent = num(n); this.el.nums.append(d); this.nums.push({ d, x, y, z, t: 0, dx: (Math.random() - 0.5) * 90 }); }
  nope(k) { const s = this.slots?.[k]?.d; if (!s) return; s.classList.remove('nope'); void s.offsetWidth; s.classList.add('nope'); }
  hurt(f) { this.hurtA = Math.min(0.7, (this.hurtA || 0) + 0.15 + f * 2); }

  // ------------------------------------------------------------ thông báo
  toast(t) { const e = this.el.toast; e.textContent = t; e.classList.add('on'); clearTimeout(this.toastT); this.toastT = setTimeout(() => e.classList.remove('on'), 3200); }
  news(t) { const e = this.el.news; e.textContent = t; e.classList.add('on'); clearTimeout(this.newsT); this.newsT = setTimeout(() => e.classList.remove('on'), 5000); }
  feed(html, cls = '') { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; this.el.feed.append(d); while (this.el.feed.children.length > 6) this.el.feed.firstChild.remove(); setTimeout(() => d.remove(), 5000); }
  gain({ exp, xu, why }) { this.feed(`${why ? '<b>Xong nhiệm vụ</b> ' : ''}+${num(exp)} EXP · +${num(xu)} xu`, why ? 'gold' : ''); if (why) this.toast('Xong nhiệm vụ, đã nhận lại lượt mới'); }
  level(lv) { const f = this.me.fruit && this.cfg.fruits[this.me.fruit], s = f && SLOTS.find((k) => f.skills[k].lv === lv); this.toast(s ? `Lên cấp ${lv}, mở chiêu ${s}: ${f.skills[s].name}` : `Lên cấp ${lv}, thêm 3 điểm chỉ số (bấm B)`); }
  gotFruit({ f, why, dup }) { const c = this.cfg.fruits[f]; this.got = { f, dup }; this.toast(dup ? `${why}: ${c.name}, trùng nên đổi thành ${num(dup)} xu` : `${why}: ${c.name} (${c.rarity})`); if (this.openPanel === 'fruit') this._render(); }
  kill({ p, by, src, bounty }, name) { const me = this.game.id; this.feed(`${by ? `<b>${esc(by)}</b> hạ ` : ''}<b>${esc(name)}</b>${bounty && src === me ? ` · +${num(bounty)} truy nã` : ''}`, p === me || src === me ? 'red' : ''); }
  death(e) {
    const d = this.el.death; d.classList.toggle('hidden', !e); this.deathAt = e ? 1 : undefined; if (!e) return;
    d.innerHTML = `<h2>Bạn đã gục</h2><p>${e.by ? `Bị ${esc(e.by)} hạ. ` : ''}Hồi sinh ở cổng trường sau <b>${Math.ceil(e.t)}</b> giây, không mất gì.</p>`;
  }
  setRoster(list, me) { this.roster = list; this.myId = me; const mine = list.find((q) => q.id === me); if (mine) this.text(this.el.name, mine.name); if (!this.el.board.classList.contains('hidden')) this.board(true); }
  board(on) {
    this.el.board.classList.toggle('hidden', !on); if (!on) return;
    const rows = [...(this.roster || [])].sort((a, b) => b.lv - a.lv || b.bounty - a.bounty).map((q) => `<tr class="${q.id === this.myId ? 'me' : ''}"><td>${esc(q.name)}</td><td>${q.lv}</td><td>${q.fruit ? `${this.orb(q.fruit)} ${esc(this.cfg.fruits[q.fruit].name)}` : 'Chưa có'}</td><td>${num(q.bounty)}</td><td>${q.pvp ? 'Bật' : 'Tắt'}</td></tr>`).join('');
    this.el.board.innerHTML = `<h2>Đang chơi: ${this.roster?.length || 0} người</h2><table><thead><tr><th>Tên</th><th>Cấp</th><th>Trái</th><th>Truy nã</th><th>Săn người</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  // ------------------------------------------------------------ bảng NPC, túi
  panel(name) { this.openPanel = name; this.got = this.eatAsk = null; this.el.modal.classList.toggle('hidden', !name); if (name) this._render(); }
  _render() {
    const body = { quest: () => this._quest(), fruit: () => this._fruit(), bag: () => this._bag() }[this.openPanel]?.(); if (!body) return;
    const old = this.el.modal.querySelector('.fw-card'), top = old?.scrollTop || 0;
    this.el.modal.innerHTML = `<div class="fw-card wide" role="dialog" aria-label="${body[0]}"><header><h2>${body[0]}</h2><span>${num(this.me.xu)} xu</span><button type="button" class="fw-x" data-a="play" aria-label="Đóng">✕</button></header>${body[1]}</div>`;
    this.el.modal.querySelector('.fw-card').scrollTop = top;
  }
  _quest() {
    const { me, cfg } = this;
    return ['Bác Bảo Vệ: nhiệm vụ', `<p class="fw-note">Xong thì tự nhận lại, không cần quay về cổng.</p><ul class="fw-list">${cfg.quests.map((q) => {
      const m = cfg.mobs[q.mob], on = me.quest?.id === q.id, lock = me.lv < q.lv, z = cfg.zones.find((x) => x.mob === q.mob);
      return `<li class="${on ? 'on' : ''} ${lock ? 'lock' : ''}"><div><b>Hạ ${q.n} ${esc(m.name)}</b><small>${m.boss ? `Boss cấp ${m.lv}` : `${esc(z.name)}, quái cấp ${m.lv}`} · ${num(q.exp)} EXP, ${num(q.xu)} xu</small></div>${on ? '<button type="button" class="btn secondary" data-a="unquest">Bỏ</button>' : `<button type="button" class="btn primary" data-a="quest" data-v="${q.id}" ${lock ? 'disabled' : ''}>${lock ? `Cần cấp ${q.lv}` : 'Nhận'}</button>`}</li>`;
    }).join('')}</ul>`];
  }
  _fruitRow(id, acts) { const f = this.cfg.fruits[id]; return `<li>${this.orb(id)}<div><b>${esc(f.name)}</b> <em class="${RARITY[f.rarity]}">${f.rarity}</em><small>${SLOTS.map((k) => `${k} ${esc(f.skills[k].name)}`).join(' · ')}</small></div>${acts}</li>`; }
  _fruit() {
    const { me, cfg } = this, sum = Object.values(cfg.fruits).reduce((a, f) => a + f.weight, 0), got = this.got && cfg.fruits[this.got.f];
    return ['Cô Ba Trái Cây: quay trái', `<div class="fw-roll">${got ? `<p class="fw-got">${this.orb(this.got.f)}<span><b>${esc(got.name)}</b><em class="${RARITY[got.rarity]}">${got.rarity}</em>${this.got.dup ? `<small>Đã có trong túi, đổi thành ${num(this.got.dup)} xu</small>` : '<small>Đã vào túi, bấm Ăn để dùng</small>'}</span>${this.got.dup || !me.bag.includes(this.got.f) ? '' : `<button type="button" class="btn secondary" data-a="eat" data-v="${this.got.f}">Ăn</button>`}</p>` : '<p class="fw-got empty">Mỗi lượt ra một trái ngẫu nhiên. Trái trùng với trong túi được đổi lại một nửa số xu.</p>'}
      <button type="button" class="btn primary" data-a="roll" ${me.xu < me.roll ? 'disabled' : ''}>${me.roll ? `Quay: ${num(me.roll)} xu` : 'Quay miễn phí lần đầu'}</button></div>
      <ul class="fw-list fruits">${Object.keys(cfg.fruits).map((id) => this._fruitRow(id, `<span class="fw-pct">${((cfg.fruits[id].weight / sum) * 100).toFixed(0)}%</span>`)).join('')}</ul>`];
  }
  _bag() {
    const { me, cfg } = this, f = me.fruit && cfg.fruits[me.fruit], used = Object.values(me.st).some((v) => v > 0);
    const eat = (id) => { const ask = this.eatAsk === id; return `<span class="fw-two"><button type="button" class="btn ${ask ? 'primary' : 'secondary'}" data-a="eat" data-v="${id}" ${id === me.fruit ? 'disabled' : ''}>${ask ? `Bỏ ${esc(f.name)}, ăn trái này?` : 'Ăn'}</button><button type="button" class="btn secondary" data-a="drop" data-v="${id}" title="Đặt xuống đất cho người khác nhặt, 60 giây thì mất">Thả</button></span>`; };
    return ['Nhân vật', `<div class="fw-cols"><section><h3>Trái đang dùng${f ? `: ${esc(f.name)}` : ''}</h3>${f ? `<ul class="fw-list skills">${SLOTS.map((k) => { const s = f.skills[k]; return `<li class="${me.lv < s.lv ? 'lock' : ''}"><kbd>${k}</kbd><div><b>${esc(s.name)}</b><small>${esc(s.note)}. Hồi ${String(s.cd).replace('.', ',')} giây${me.lv < s.lv ? `, mở ở cấp ${s.lv}` : ''}</small></div></li>`; }).join('')}</ul>` : '<p class="fw-note">Chưa ăn trái nào.</p>'}
        <h3>Túi trái</h3>${me.bag.length ? `<ul class="fw-list fruits">${me.bag.map((id) => this._fruitRow(id, eat(id))).join('')}</ul>` : '<p class="fw-note">Túi trống. Trái mọc ngẫu nhiên trong trường, rơi từ boss hoặc quay ở Cô Ba Trái Cây.</p>'}</section>
      <section><h3>Chỉ số <small>${me.pts ? `còn ${me.pts} điểm` : 'lên cấp để có thêm điểm'}</small></h3><ul class="fw-list stats">${Object.entries(cfg.stats).map(([k, n]) => `<li><div><b>${n}</b><small>${STAT_NOTE[k]}</small></div><strong>${me.st[k]}</strong><span class="fw-two"><button type="button" class="btn secondary" data-a="stat" data-v="${k}" data-n="1" ${me.pts ? '' : 'disabled'}>+1</button><button type="button" class="btn secondary" data-a="stat" data-v="${k}" data-n="10" ${me.pts ? '' : 'disabled'}>+10</button></span></li>`).join('')}</ul>
        <p class="fw-sum">Máu ${num(me.mhp)} · Đấm ${me.punch} · Sức mạnh trái ${me.power} · Truy nã ${num(me.bounty)}</p>
        <div class="fw-rowbtn"><button type="button" class="btn secondary" data-a="reset" ${used ? '' : 'disabled'}>Tẩy điểm: ${num(40 * me.lv)} xu</button><button type="button" class="btn secondary" data-a="pvp" aria-pressed="${me.pvp}">Săn người: ${me.pvp ? 'Bật' : 'Tắt'}</button></div>
        <p class="fw-note">Chỉ đánh được nhau khi cả hai cùng bật và từ cấp ${cfg.newbieLevel}.</p>
        <h3>Ngoại hình</h3><div class="fw-looks">${Object.entries(this.heroes).map(([id, h]) => { const src = this.game.getHeroPortrait?.({ ...h, id }); return `<button type="button" data-a="look" data-v="${id}" class="${me.hero === id ? 'on' : ''}" title="${esc(h.name)}">${src ? `<img src="${src}" alt="">` : ''}<span>${esc(h.name)}</span></button>`; }).join('')}</div></section></div>`];
  }

  _click(e) {
    const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; const g = this.game, v = b.dataset.v, a = b.dataset.a; g.audio.resume(); g.audio.play('ui');
    if (a === 'play') return this.isReady ? g.lock() : undefined;
    if (a === 'settings') return g.openSettings();
    if (a === 'quit') { if (this.kind === 'pause' && !this.leaving) { this.leaving = true; b.textContent = 'Bấm lần nữa để thoát'; b.classList.add('sure'); return; } return g.close(); }
    if (a === 'quest') { g.send({ type: 'fr_quest', id: v }); return; }
    if (a === 'unquest') return g.send({ type: 'fr_quest', id: null });
    if (a === 'roll') return g.send({ type: 'fr_roll' });
    if (a === 'eat') { if (this.me.fruit && this.eatAsk !== v) { this.eatAsk = v; if (this.openPanel !== 'bag') this.openPanel = 'bag'; return this._render(); } this.eatAsk = null; return g.send({ type: 'fr_eat', f: v }); }
    if (a === 'drop') return g.send({ type: 'fr_drop', f: v });
    if (a === 'stat') return g.send({ type: 'fr_stat', k: v, n: Number(b.dataset.n) });
    if (a === 'reset') return g.send({ type: 'fr_reset' });
    if (a === 'pvp') return g.send({ type: 'fr_pvp', on: !this.me.pvp });
    if (a === 'look') return g.send({ type: 'fr_look', hero: v });
  }
}
