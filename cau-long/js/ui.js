import {
  JERSEY_PATTERNS, SHIRT_COLORS, TRIM_COLORS, SHORTS_COLORS, SHOE_STYLES,
  SKIN_TONES, HAIR_COLORS, OUTFIT_PRESETS,
  RACKET_MODELS, RACKET_FRAME_COLORS, RACKET_ACCENT_COLORS,
  RACKET_STRING_COLORS, RACKET_GRIP_COLORS, RACKET_PRESETS,
  getRacketModel, contrastInk,
} from './custom.js';
import { teamOf } from './sim.js';
import { ACTION_GROUPS, sanitizeKeys, keyLabel, moveSummary } from './keys.js';

// Phần nhìn của sảnh chính, tùy chỉnh, bảng điểm và màn kết quả. Không giữ trạng thái trận.
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };

// Đường cầu nhìn ngang sân: mặt sân, lưới ở giữa, người đánh bên trái.
const ARC = { clear: 'M6 17 Q34 -12 59 23', smash: 'M12 4 L52 24', drop: 'M8 13 Q28 1 41 24', drive: 'M6 14 Q32 7 59 15' };
export const SHOTS = {
  clear: ['Cao sâu', 'Đẩy đối thủ về cuối sân, có thêm thời gian về vị trí.'],
  smash: ['Đập', 'Mạnh khi cầu còn cao. Cầu thấp thì thành tạt hoặc hất.'],
  drop: ['Bỏ nhỏ', 'Rơi sát lưới. Dùng khi đối thủ đứng xa.'],
  drive: ['Tạt', 'Bay ngang, nhanh, ép đối thủ đỡ vội.'],
};
export const arc = (shot) => `<svg class="arc" viewBox="0 0 64 27" aria-hidden="true"><path class="ground" d="M2 25H62M32 25V13"/><path class="fly" d="${ARC[shot]}"/></svg>`;

const shotKeys = (keys) => Object.keys(SHOTS).map((s) => `<span><b>${keyLabel(keys[s])}</b>${arc(s)}${SHOTS[s][0]}</span>`).join('');
export function drawKeys(keysCfg) {
  const k = sanitizeKeys(keysCfg), p = k.solo;
  $('keys').innerHTML = `<span><b>${moveSummary(p)}</b>Chạy, ngắm</span>${shotKeys(p)}<span><b>${keyLabel(p.jump)}</b>Nhảy</span>`;
  $('keys2').innerHTML = `<span><b>${keyLabel(k.util.cam)}</b>Góc nhìn</span><span><b>${keyLabel(k.util.guide)}</b>Vòng gợi ý</span><span><b>Esc</b>Tạm dừng</span>`;
  const hint = $('guideKeyHint');
  if (hint) hint.textContent = `Phím ${keyLabel(k.util.guide)} để bật tắt nhanh trong trận`;
}
export function drawHowto(keysCfg) {
  const k = sanitizeKeys(keysCfg).solo;
  $('shots').innerHTML = Object.entries(SHOTS).map(([s, [name, text]]) => `<li>${arc(s)}<div><h3><b>${keyLabel(k[s])}</b>${name}</h3><p>${text}</p></div></li>`).join('');
}

export function mountKeybinds({ onListen }) {
  return {
    sync(keysCfg, listening) {
      const k = sanitizeKeys(keysCfg);
      $('keyBindList').replaceChildren(...ACTION_GROUPS.map((g) => {
        const box = el('div', 'key-group');
        box.append(el('h3', '', g.title));
        const grid = el('div', 'key-grid');
        for (const a of g.actions) {
          const row = el('div', 'key-row');
          const code = g.shared ? k.util[a.id] : k.solo[a.id];
          const active = listening === a.id;
          const cap = el('button', `key-cap${active ? ' listening' : ''}`, active ? 'Nhấn phím...' : keyLabel(code));
          cap.type = 'button';
          cap.dataset.action = a.id;
          cap.setAttribute('aria-label', `Đổi phím ${a.label}, hiện tại là ${keyLabel(code)}`);
          cap.onclick = () => onListen(a.id);
          row.append(el('span', '', a.label), cap);
          grid.append(row);
        }
        box.append(grid);
        return box;
      }));
    },
  };
}

/** Đồng bộ màu áo hai đội vào bảng điểm và màn kết quả, đảm bảo chữ dễ đọc. */
export function applyTeamColors(looks) {
  const root = document.documentElement.style;
  [0, 1].forEach((i) => {
    const c = looks?.[i]?.outfit?.shirt || (i === 0 ? '#b3342c' : '#225096');
    root.setProperty(`--p${i}`, c);
    root.setProperty(`--p${i}-ink`, contrastInk(c));
  });
}

export function drawMuteIcon(btn, muted) {
  btn.classList.toggle('muted', muted);
  btn.setAttribute('aria-pressed', String(muted));
  btn.innerHTML = muted
    ? '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4V5zM16 9l5 6m0-6l-5 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    : '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}

/** Cập nhật thẻ thông tin nhân vật ở thanh đỉnh và màn PLAY. */
export function drawPlayerSummary(name, custom) {
  const shirt = custom.outfit.shirt;
  const trim = custom.outfit.trim;
  const ink = contrastInk(shirt);
  const racketName = getRacketModel(custom.racket.model).name;
  const shirtInfo = SHIRT_COLORS.find((c) => c.hex.toLowerCase() === shirt.toLowerCase());

  const paintChip = (boxId, trimId, numId) => {
    const box = $(boxId);
    if (!box) return;
    box.style.background = shirt;
    $(trimId).style.background = trim;
    const numEl = $(numId);
    numEl.textContent = custom.number;
    numEl.style.color = ink;
  };
  paintChip('badgeJersey', 'badgeTrim', 'badgeNum');
  paintChip('playKitJersey', 'playKitTrim', 'playKitNum');

  $('badgeName').textContent = name;
  $('badgeRacket').textContent = racketName;
  $('playKitName').textContent = `${name} · #${custom.number}`;
  $('playKitDesc').textContent = `${shirtInfo ? shirtInfo.name : 'Tùy chỉnh'} · Vợt ${racketName}`;
}

// ---------- Màn PLAY: 4 thẻ chế độ ----------
const MODE_META = [
  {
    id: 'may', label: 'Đấu với máy', desc: '1v1 với AI 3 cấp độ',
    ico: '<svg viewBox="0 0 24 24" width="20" height="20"><rect x="4" y="6" width="16" height="12" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9.5" cy="12" r="1.4" fill="currentColor"/><circle cx="14.5" cy="12" r="1.4" fill="currentColor"/><path d="M12 3v3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  },
  {
    id: 'doi', label: 'Đánh đôi 2vs2', desc: 'Cùng bạn bè hoặc máy',
    ico: '<svg viewBox="0 0 24 24" width="20" height="20"><circle cx="8.5" cy="8.5" r="3" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="16" cy="9.5" r="2.5" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M3.5 19a5 5 0 0 1 10 0M13.5 19a4.2 4.2 0 0 1 7 0" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  },
  {
    id: 'online', label: 'Online 1vs1', desc: 'Tạo phòng hoặc nhập mã',
    ico: '<svg viewBox="0 0 24 24" width="20" height="20"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M3.8 12h16.4M12 3.5c2.5 2.4 2.5 14.6 0 17M12 3.5c-2.5 2.4-2.5 14.6 0 17" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
  },
  {
    id: 'tap', label: 'Luyện tập', desc: 'Tập đánh tự do cùng HLV',
    ico: '<svg viewBox="0 0 24 24" width="20" height="20"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/></svg>',
  },
];

export function mountModes(container, onPick) {
  container.replaceChildren(...MODE_META.map((m) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'mode-card'; b.dataset.k = m.id;
    b.innerHTML = `<span class="mode-ico" aria-hidden="true">${m.ico}</span><strong>${m.label}</strong><small>${m.desc}</small>`;
    b.onclick = () => onPick(m.id);
    return b;
  }));
}

// ---------- Màn CUSTOMIZE: tạo và đồng bộ các lưới chọn quần áo & vợt ----------
function patternSvg(id, shirt, trim) {
  let detail = '';
  if (id === 'classic') {
    detail = `<path d="M8 14h4v18H8zM28 14h4v18h-4z" fill="${trim}"/>`;
  } else if (id === 'chevron') {
    detail = `<path d="M8 13l12 9 12-9v5l-12 9-12-9z" fill="${trim}"/>`;
  } else if (id === 'stripe') {
    detail = `<path d="M13 6h5l9 26h-5z" fill="${trim}"/>`;
  } else if (id === 'gradient') {
    detail = `<rect x="8" y="21" width="24" height="11" fill="${trim}" opacity="0.85"/>`;
  } else {
    detail = `<path d="M11 6h18v6H11zM8 28h24v4H8z" fill="${trim}"/>`;
  }
  return `<svg viewBox="0 0 40 36" aria-hidden="true"><defs><clipPath id="jc-${id}"><path d="M13 5l-9 5 3 6 4-2v18h18V14l4 2 3-6-9-5a4.5 4.5 0 0 1-14 0z"/></clipPath></defs><g clip-path="url(#jc-${id})"><rect width="40" height="36" fill="${shirt}"/>${detail}</g><path d="M13 5l-9 5 3 6 4-2v18h18V14l4 2 3-6-9-5a4.5 4.5 0 0 1-14 0z" fill="none" stroke="rgba(244,241,232,0.55)" stroke-width="1.3"/></svg>`;
}

function racketSvg(headShape) {
  const head = headShape === 'iso'
    ? '<rect x="13" y="4" width="14" height="17" rx="5.2" fill="none" stroke="currentColor" stroke-width="2.1"/>'
    : '<ellipse cx="20" cy="12.5" rx="6.6" ry="8.5" fill="none" stroke="currentColor" stroke-width="2.1"/>';
  return `<svg viewBox="0 0 40 40" width="28" height="28" aria-hidden="true">${head}<path d="M15.5 9h9M15.5 13h9M15.5 17h9M18 6.5v12M22 6.5v12" stroke="currentColor" stroke-width="0.9" opacity="0.5"/><path d="M20 21v15" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M18.2 31.5h3.6v5.5h-3.6z" fill="currentColor" opacity="0.85"/></svg>`;
}

function buildSwatches(containerId, list, onPick) {
  const box = $(containerId);
  box.replaceChildren(...list.map((c) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'swatch';
    b.dataset.v = c.hex.toLowerCase();
    b.title = c.name; b.setAttribute('aria-label', c.name);
    b.style.background = c.hex;
    b.style.setProperty('--chk', contrastInk(c.hex));
    b.onclick = () => onPick(c.hex);
    return b;
  }));
}

export function mountCustomize({ onOutfit, onRacket, onOutfitPreset, onRacketPreset }) {
  // Bộ phối nhanh trang phục
  $('outfitPresets').replaceChildren(...OUTFIT_PRESETS.map((p) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'preset-btn'; b.dataset.id = p.id;
    b.innerHTML = `<span class="preset-dot" style="background:${p.outfit.shirt}"><i style="background:${p.outfit.trim}"></i></span><span>${p.name}</span>`;
    b.onclick = () => onOutfitPreset(p.outfit);
    return b;
  }));

  // Kiểu họa tiết áo
  $('patternGrid').replaceChildren(...JERSEY_PATTERNS.map((pt) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'pattern-btn'; b.dataset.id = pt.id;
    b.innerHTML = `<span class="pat-ico"></span><span>${pt.label}</span>`;
    b.onclick = () => onOutfit({ pattern: pt.id });
    return b;
  }));

  buildSwatches('shirtSwatches', SHIRT_COLORS, (hex) => onOutfit({ shirt: hex }));
  buildSwatches('trimSwatches', TRIM_COLORS, (hex) => onOutfit({ trim: hex }));
  buildSwatches('shortsSwatches', SHORTS_COLORS, (hex) => onOutfit({ shorts: hex }));
  buildSwatches('skinSwatches', SKIN_TONES, (hex) => onOutfit({ skin: hex }));
  buildSwatches('hairSwatches', HAIR_COLORS, (hex) => onOutfit({ hair: hex }));

  // Giày 2 tông màu
  $('shoeSwatches').replaceChildren(...SHOE_STYLES.map((s) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'duo-btn'; b.dataset.id = s.id;
    b.innerHTML = `<span class="shoe-chip" style="background:${s.upper}"><i style="background:${s.sole}"></i></span><span>${s.name}</span>`;
    b.onclick = () => onOutfit({ shoes: s.id });
    return b;
  }));

  // Bộ vợt gợi ý
  $('racketPresets').replaceChildren(...RACKET_PRESETS.map((p) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'preset-btn'; b.dataset.id = p.id;
    b.innerHTML = `<span class="preset-dot" style="background:${p.racket.frame}"><i style="background:${p.racket.accent}"></i></span><span>${p.name}</span>`;
    b.onclick = () => onRacketPreset(p.racket);
    return b;
  }));

  // Kiểu khung vợt
  $('racketModels').replaceChildren(...RACKET_MODELS.map((m) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'model-btn'; b.dataset.id = m.id;
    b.innerHTML = `<span class="model-ico">${racketSvg(m.headShape)}</span><div><strong>${m.name}</strong><small>${m.desc}</small></div>`;
    b.onclick = () => onRacket({ model: m.id });
    return b;
  }));

  buildSwatches('racketFrameSwatches', RACKET_FRAME_COLORS, (hex) => onRacket({ frame: hex }));
  buildSwatches('racketAccentSwatches', RACKET_ACCENT_COLORS, (hex) => onRacket({ accent: hex }));
  buildSwatches('racketStringSwatches', RACKET_STRING_COLORS, (hex) => onRacket({ string: hex }));
  buildSwatches('racketGripSwatches', RACKET_GRIP_COLORS, (hex) => onRacket({ grip: hex }));

  const findName = (list, hex) => list.find((c) => c.hex.toLowerCase() === String(hex).toLowerCase())?.name || '';
  const markSwatch = (id, hex) => {
    const target = String(hex).toLowerCase();
    [...$(id).children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === target)));
  };

  return {
    sync(name, custom) {
      const { outfit: o, racket: r } = custom;
      if ($('name').value !== name && document.activeElement !== $('name')) $('name').value = name;
      if ($('jerseyNum').value !== custom.number && document.activeElement !== $('jerseyNum')) $('jerseyNum').value = custom.number;

      // Đồng bộ bộ phối áo
      [...$('outfitPresets').children].forEach((b) => {
        const p = OUTFIT_PRESETS.find((x) => x.id === b.dataset.id);
        const match = p && p.outfit.pattern === o.pattern && p.outfit.shirt.toLowerCase() === o.shirt.toLowerCase()
          && p.outfit.trim.toLowerCase() === o.trim.toLowerCase() && p.outfit.shorts.toLowerCase() === o.shorts.toLowerCase();
        b.setAttribute('aria-pressed', String(!!match));
      });

      // Cập nhật hình thu nhỏ kiểu áo theo màu đang chọn
      [...$('patternGrid').children].forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.id === o.pattern));
        b.querySelector('.pat-ico').innerHTML = patternSvg(b.dataset.id, o.shirt, o.trim);
      });

      markSwatch('shirtSwatches', o.shirt);
      markSwatch('trimSwatches', o.trim);
      markSwatch('shortsSwatches', o.shorts);
      markSwatch('skinSwatches', o.skin);
      markSwatch('hairSwatches', o.hair);
      $('shirtColorName').textContent = findName(SHIRT_COLORS, o.shirt);
      $('trimColorName').textContent = findName(TRIM_COLORS, o.trim);
      $('shortsColorName').textContent = findName(SHORTS_COLORS, o.shorts);
      $('shoeColorName').textContent = SHOE_STYLES.find((s) => s.id === o.shoes)?.name || '';
      [...$('shoeSwatches').children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === o.shoes)));
      $('headbandToggle').checked = !!o.headband;
      $('wristbandToggle').checked = !!o.wristband;

      // Đồng bộ vợt
      [...$('racketPresets').children].forEach((b) => {
        const p = RACKET_PRESETS.find((x) => x.id === b.dataset.id);
        const match = p && p.racket.model === r.model && p.racket.frame.toLowerCase() === r.frame.toLowerCase()
          && p.racket.accent.toLowerCase() === r.accent.toLowerCase();
        b.setAttribute('aria-pressed', String(!!match));
      });
      [...$('racketModels').children].forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === r.model)));
      markSwatch('racketFrameSwatches', r.frame);
      markSwatch('racketAccentSwatches', r.accent);
      markSwatch('racketStringSwatches', r.string);
      markSwatch('racketGripSwatches', r.grip);
      $('rFrameName').textContent = findName(RACKET_FRAME_COLORS, r.frame);
      $('rAccentName').textContent = findName(RACKET_ACCENT_COLORS, r.accent);
      $('rStringName').textContent = findName(RACKET_STRING_COLORS, r.string);
      $('rGripName').textContent = findName(RACKET_GRIP_COLORS, r.grip);
    },
  };
}

/** Phòng chờ 2vs2: bốn chỗ, bấm vào chỗ trống để đổi sang. */
export function drawSlots(d, onPick) {
  $('slots').replaceChildren(...[0, 1].map((t) => {
    const box = el('div', 'slot-team');
    box.append(el('h3', '', `Đội ${t + 1}`));
    for (const i of [t, t + 2]) {
      const name = d.names[i], b = el('button', `slot${i === d.me ? ' me' : name ? ' taken' : ''}`);
      b.type = 'button'; b.disabled = !!name;
      b.append(el('strong', '', name || 'Máy'), el('small', '', i === d.me ? 'Bạn' : name ? 'Đã vào' : 'Bấm để ngồi đây'));
      b.onclick = () => onPick(i);
      box.append(b);
    }
    return box;
  }));
}

/** Ai đang còn đúng một điểm nữa là thắng ván. Trả về -1 nếu chưa ai. */
export function gamePoint(m) {
  const { target, cap } = m.rules;
  return [0, 1].findIndex((i) => {
    const mine = m.score[i] + 1, other = m.score[1 - i];
    return m.score[i] > other && ((mine >= target && mine - other >= 2) || mine >= cap);
  });
}

export function drawBoard(m, names) {
  const live = m.state !== 'over' && m.state !== 'point' ? m.history : m.history.filter((s, i) => i < m.history.length - 1 || s[0] !== m.score[0] || s[1] !== m.score[1]);
  $('board').classList.toggle('practice', !!m.practice);
  for (const i of [0, 1]) {
    $(`s${i}`).textContent = m.practice ? '' : m.score[i];
    $(`g${i}`).replaceChildren(...live.map((s) => el('span', s[i] > s[1 - i] ? 'won' : '', s[i])));
    $(`sv${i}`).classList.toggle('on', teamOf(m.server) === i);
  }
  const gp = m.practice || m.state === 'over' ? -1 : gamePoint(m);
  const last = gp >= 0 && (m.rules.games === 1 || m.games[gp] === 1);
  $('rule').classList.toggle('hot', gp >= 0);
  $('rule').textContent = m.practice ? 'Luyện tập, không tính điểm'
    : gp >= 0 ? `${names[gp]} còn 1 điểm thắng ${last ? 'trận' : 'ván'}`
      : m.rules.games > 1 ? `Ván ${m.games[0] + m.games[1] + 1} / ${m.rules.games}, chạm ${m.rules.target}` : `Một ván, chạm ${m.rules.target}`;
}

export function drawEnd(m, names, title, w) {
  $('endTitle').textContent = title;
  $('end').dataset.w = w;
  const multi = m.rules.games > 1, last = m.history[m.history.length - 1] || m.score;
  $('endScore').replaceChildren(...[0, 1].map((i) => {
    const side = el('div', `side p${i}`);
    side.append(el('b', '', names[i]), el('strong', '', multi ? m.games[i] : last[i]));
    return side;
  }));
  $('endGames').hidden = !multi;
  $('endGames').textContent = m.history.map((s) => s.join('-')).join('    ');
  const [a, b] = [0, 1].map((t) => {                  // đánh đôi thì cộng số của hai người
    const all = m.team(t).map((p) => p.stats), sum = (k) => all.reduce((n, x) => n + x[k], 0);
    return { winners: sum('winners'), errors: sum('errors'), smashes: sum('smashes'), topSmash: Math.max(...all.map((x) => x.topSmash)) };
  });
  const rows = [['Điểm ăn trực tiếp', 'winners'], ['Lỗi tự đánh hỏng', 'errors'], ['Số cú đập', 'smashes'], ['Đập nhanh nhất', 'topSmash', ' km/h']];
  $('endStats').replaceChildren(...rows.map(([label, key, unit = '']) => {
    const tr = el('tr'), top = Math.max(a[key], b[key], 1);
    const cell = (v, i) => {
      const td = el('td', `p${i}`), bar = el('i');
      bar.style.width = `${v / top * 100}%`; td.append(el('span', '', v ? `${v}${unit}` : key === 'topSmash' ? 'Chưa có' : '0'), bar); return td;
    };
    const th = el('th', '', label); th.scope = 'row';
    tr.append(cell(a[key], 0), th, cell(b[key], 1)); return tr;
  }));
  $('endRally').textContent = `Pha cầu dài nhất: ${m.longest} lần chạm vợt`;
}

// ---------- Hộp cài đặt và cách đánh, mở được từ sảnh chính lẫn lúc tạm dừng ----------
const SHEETS = ['settings', 'howto', 'account', 'ranking'];
let opener = null;
let onSheetClose = null;
export function setSheetCloseHook(fn) { onSheetClose = fn; }
export function openSheet(id) {
  closeSheet(); opener = document.activeElement; $(id).hidden = false; $(id).querySelector('.close')?.focus();
}
export function closeSheet() {
  const open = SHEETS.find((id) => !$(id).hidden);
  if (!open) return false;
  $(open).hidden = true; onSheetClose?.(open); opener?.focus(); opener = null; return true;
}
