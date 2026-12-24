// Phát tiếng chiêu ARAM (công thức ở aramSounds.js).
// Biết chiêu vừa được dùng nhờ so các snapshot, giống fx.js và heroAnim.js, nên tiếng chỉ kêu khi chiêu
// thật sự ra (không kêu khi đang hồi chiêu) và nghe được cả chiêu của người khác, nhỏ dần theo khoảng cách.
import { SOUNDS, renderSound } from './aramSounds.js';

const NEAR = 260; // trong khoảng này nghe to nhất
const FAR = 1150; // ngoài khoảng này không nghe thấy (hơi rộng hơn màn hình)
const OTHERS = 0.62; // tiếng không phải của mình nhỏ hơn
const MAX_VOICES = 18;
const REPEAT_GAP = 0.05; // cùng một tiếng không phát hai lần trong khoảng này (Tốc Biến, hồi máu nhiều người)

// Trạng thái của tướng vừa bật lên -> tiếng
const RISE = {
  chidoriCharge: 'kien.charge',
  chidoriDash: 'kien.dash',
  benchPress: 'the_anh.q',
  benchBuff: 'the_anh.flex',
  shRide: 'the_anh.engine',
  shSpin: 'the_anh.spin',
  rCharge: 'the_anh.charge',
  baton: 'dung.q',
  chainCharge: 'dung.spin',
  minhJump: 'minh.e',
  dangDash: 'dang.dash',
};
// Tiếng dài phải tắt khi trạng thái kết thúc sớm
const HELD = { shRide: true, rCharge: true, benchPress: true, chidoriCharge: true };

// Hiệu ứng server gửi -> tiếng
const EFFECT = {
  heal_pulse: 'common.heal',
  freeze: 'common.freeze',
  slash: 'kien.q2',
  indra_warn: 'kien.arrow',
  bach_eye_burst: 'bach.burst',
  bach_dash: 'bach.dash',
  bach_kunai_ready: 'bach.r',
  bach_kunai_hit: 'bach.kunaiHit',
  bench_pulse: 'the_anh.pulse',
  baton_fan: 'dung.fan',
  minh_landing: 'minh.land',
  healing_aura: 'minh.r',
  ma_warn: 'minh_anh.q',
  ma_splash: 'minh_anh.splash',
  ma_racket: 'minh_anh.e',
  ma_zone: 'minh_anh.r',
  ma_cup: 'minh_anh.cup',
  cue_spin: 'dat_trinh.q',
  eight_burst: 'dat_trinh.e2',
  cue_fan: 'dat_trinh.r1',
  cue_felt: 'dat_trinh.felt',
  cue_shot: 'dat_trinh.r3',
  cue_hit: 'dat_trinh.hit',
  dang_taunt: 'dang.q',
  dang_hit: 'dang.hit',
  dang_miss: 'dang.miss',
  dang_clap: 'dang.clap',
  dang_jab: 'dang.jab',
  dang_upper: 'dang.upper',
  dang_blood: 'dang.blood',
  vanh_claw: 'vanh.claw',
  vanh_cat_claw: 'vanh.catClaw',
  vanh_frenzy: 'vanh.r',
  kai_dice_land: 'kai.land',
  kai_dash: 'kai.e',
  kai_bet: 'kai.r',
  kai_win: 'kai.win',
  kai_lose: 'kai.lose',
};

// Đạn chiêu vừa bay ra -> tiếng
const PROJECTILE = {
  void_eye: 'bach.q',
  kunai: 'bach.kunai',
  chain: 'dung.chain',
  handcuffs: 'dung.r',
  giant_syringe: 'minh.q',
  eight_ball: 'dat_trinh.e',
  kai_dice: 'kai.q',
};

// Những hiệu ứng dùng chung một tên cho nhiều chiêu
function effectSound(e, state) {
  switch (e.type) {
    case 'flash': // 28 = Tốc Biến, 44 = ra khỏi Nhà Tù, còn lại đã có tiếng riêng
      return e.radius === 28 ? 'common.flash' : (e.radius === 44 ? 'dung.release' : null);
    case 'clone': return 'kien.q';
    case 'indra': // bật Susanoo / mũi tên chạm đất / vào Nhà Tù (nghe theo state.prisons)
      return { '#9333ea': 'kien.r', '#a855f7': 'kien.boom' }[e.color] || null;
    case 'explosion': return e.color === '#f97316' && e.radius > 100 ? 'the_anh.throw' : null;
    case 'cue_thrust': return e.radius > 120 ? 'dat_trinh.r2' : null; // cú ngắn là của E, đã có tiếng chọc bi
    case 'vanh_dash': { // lao đi thì mèo ở lại đúng chỗ xuất phát; lao về thì không
      const leaves = state.heroes.some((h) => h.cat && Math.hypot(h.cat[0] - e.x, h.cat[1] - e.y) < 5);
      return leaves ? 'vanh.e' : 'vanh.back';
    }
    case 'kai_dice_burst': return e.n === 6 ? 'kai.six' : (e.n >= 4 ? 'kai.mid' : 'kai.low');
    default: return EFFECT[e.type];
  }
}

export class SkillAudio {
  /** @param {import('./audio.js').SoundFX} sound */
  constructor(sound) {
    this.sound = sound;
    this.buffers = new Map(); // 'kien.q' -> AudioBuffer, hoặc null khi đang dựng
    this.reset();
  }

  reset() {
    for (const v of this.voices || []) v.stop();
    this.time = -1;
    this.heroes = new Map();
    this.effects = new Map(); // hiệu ứng đã phát -> hạn nhớ
    this.shots = new Set();
    this.prisons = new Set();
    this.voices = [];
    this.last = new Map(); // tiếng -> lần phát gần nhất
    this.pending = []; // tiếng hẹn giờ (cúp chạm đất)
    this.fresh = true; // khung đầu tiên chỉ ghi nhớ, không phát lại chuyện đã xảy ra
  }

  // Dựng sẵn tiếng của các tướng có trong trận, lần lượt để không khựng hình
  async _prepare(group) {
    if (!SOUNDS[group] || this.buffers.has(group)) return;
    this.buffers.set(group, null);
    for (const [name, recipe] of Object.entries(SOUNDS[group])) {
      this.buffers.set(`${group}.${name}`, await renderSound(recipe));
    }
  }

  /** Gọi mỗi khung hình với đúng state đang được vẽ. `focus`: chỗ đang xem lúc chờ hồi sinh. */
  update(state, myId, focus = null) {
    if (state.t < this.time - 0.5) this.reset(); // trận mới
    this.time = state.t;
    const now = state.t;
    this.me = state.heroes.find((h) => h.id === myId) || state.heroes[0];
    this.ear = focus || this.me;
    this._prepare('common');
    for (const h of state.heroes) this._prepare(h.heroId);

    this.voices = this.voices.filter((v) => !v.done);
    this._heroes(state, now);
    this._effects(state, now);
    this._projectiles(state);
    this._prisons(state);
    this.pending = this.pending.filter((p) => {
      if (now < p.at) return true;
      this._play(p.name, p.x, p.y, this._isMine(p.name, p));
      return false;
    });
    this.fresh = false;
  }

  _heroes(state, now) {
    const seen = new Map();
    for (const h of state.heroes) {
      const p = this.heroes.get(h.id);
      const held = p?.held || {};
      if (p && h.alive) {
        for (const k in RISE) {
          if (!h[k] || p[k]) continue;
          const voice = this._play(RISE[k], h.x, h.y, h.id === this.me.id);
          if (voice && HELD[k]) held[k] = voice;
        }
        // Kai ném ba xu sau Rút Vốn (hết giờ mà chưa đánh thì cờ cũng tắt nhưng không có động tác đánh)
        if (p.triple && !h.triple && h.anim === 'attack') this._play('kai.triple', h.x, h.y, h.id === this.me.id);
        if (h.windState === 1 && !p.windState) held.windState = this._play('bach.wind', h.x, h.y, h.id === this.me.id);
      }
      for (const k in held) {
        const v = held[k];
        if (v && h.alive && h[k] && !v.done) v.place(...this._mix(h.x, h.y, h.id === this.me.id)); // tiếng đi theo tướng
        else { v?.stop(); delete held[k]; }
      }
      if (h.id === this.me.id) this.iFlashed = Boolean(p) && h.cdFlash > p.cdFlash + 1;
      const keep = { held, windState: h.windState, triple: h.triple, cdFlash: h.cdFlash };
      for (const k in RISE) keep[k] = h[k];
      seen.set(h.id, keep);
    }
    // Tướng khuất khỏi tầm nhìn hoặc rời trận: tắt tiếng đang kêu theo
    for (const [id, p] of this.heroes) if (!seen.has(id)) for (const v of Object.values(p.held)) v?.stop();
    this.heroes = seen;
  }

  _effects(state, now) {
    let zone = false;
    for (const e of state.effects) {
      if (e.type === 'ma_zone') zone = true;
      if (e.ttl < e.maxTtl - 0.15) continue; // chỉ hiệu ứng mới sinh
      // Vùng của Minh đi theo người nên không nhận theo vị trí được
      const key = e.type === 'healing_aura' ? e.type : `${e.type}|${e.x}|${e.y}|${e.maxTtl}|${e.n || 0}`;
      const known = this.effects.get(key) > now;
      this.effects.set(key, now + 0.25);
      if (known || this.fresh) continue;
      const name = effectSound(e, state);
      if (!name) continue;
      if (e.type === 'ma_cup') { this.pending.push({ at: now + e.ttl, name, x: e.x, y: e.y }); continue; }
      const rate = e.type === 'vanh_claw' ? 0.86 + 0.14 * (e.n || 0) : 1;
      const voice = this._play(name, e.x, e.y, this._isMine(name, e), rate);
      if (e.type === 'ma_zone') this.zone = voice;
    }
    if (!zone && this.zone) { this.zone.stop(0.4); this.zone = null; } // Minh Anh hủy mưa cúp sớm
    if (this.effects.size > 96) for (const [k, until] of this.effects) if (until < now) this.effects.delete(k);
  }

  _projectiles(state) {
    const ids = new Set();
    for (const p of state.projectiles) {
      ids.add(p.id);
      if (this.shots.has(p.id) || this.fresh) continue;
      if (PROJECTILE[p.shape]) this._play(PROJECTILE[p.shape], p.x, p.y, this._isMine(PROJECTILE[p.shape], p));
    }
    this.shots = ids;
  }

  _prisons(state) {
    const ids = new Set();
    for (const p of state.prisons || []) {
      ids.add(p.id);
      if (!this.prisons.has(p.id) && !this.fresh) this._play('dung.prison', p.cx, p.cy, this.me.prisonId === p.id);
    }
    this.prisons = ids;
  }

  // Hiệu ứng và đạn không ghi chủ: coi là của mình nếu là chiêu của tướng mình đang chơi, hoặc xảy ra ngay trên người mình
  _isMine(name, at) {
    if (name === 'common.flash' && this.iFlashed) return true;
    return name.startsWith(`${this.me.heroId}.`) || Math.hypot(at.x - this.me.x, at.y - this.me.y) < 60;
  }

  // Độ to và lệch trái/phải theo chỗ phát so với chỗ màn hình đang nhìn
  _mix(x, y, mine) {
    const dx = x - this.ear.x;
    const d = Math.hypot(dx, y - this.ear.y);
    const k = Math.max(0, Math.min(1, 1 - (d - NEAR) / (FAR - NEAR)));
    const side = this.me.team === 'red' ? -1 : 1; // đội đỏ nhìn từ phía ngược lại
    return [k * k * (mine ? 1 : OTHERS), Math.max(-0.65, Math.min(0.65, (dx / 700) * side))];
  }

  _play(name, x, y, mine = false, rate = 1) {
    const buffer = this.buffers.get(name);
    if (!buffer || this.sound.muted) return null;
    const [gain, pan] = this._mix(x, y, mine);
    if (gain < 0.02 || this.voices.length >= MAX_VOICES + (mine ? 6 : 0)) return null;
    if (this.time - (this.last.get(name) ?? -9) < REPEAT_GAP) return null;
    this.last.set(name, this.time);
    // Lệch cao độ một chút mỗi lần để nghe đi nghe lại không chán
    const voice = this.sound.playBuffer(buffer, { gain, pan, rate: rate * (0.97 + Math.random() * 0.06) });
    if (voice) this.voices.push(voice);
    return voice;
  }
}
