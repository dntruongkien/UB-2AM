// Quản lý phím điều khiển tùy chỉnh cho Đánh đơn/Online và 2 người chung máy.

export const PROFILES = [
  { id: 'solo', label: 'Đánh đơn / Online' },
  { id: 'p1', label: '2P · Bên trái' },
  { id: 'p2', label: '2P · Bên phải' },
];

export const ACTION_GROUPS = [
  {
    title: 'Di chuyển',
    actions: [
      { id: 'up', label: 'Tiến lên' },
      { id: 'back', label: 'Lùi lại' },
      { id: 'left', label: 'Sang trái' },
      { id: 'right', label: 'Sang phải' },
    ],
  },
  {
    title: 'Cú đánh & Nhảy',
    actions: [
      { id: 'clear', label: 'Cao sâu' },
      { id: 'smash', label: 'Đập cầu' },
      { id: 'drop', label: 'Bỏ nhỏ' },
      { id: 'drive', label: 'Tạt cầu' },
      { id: 'jump', label: 'Nhảy' },
    ],
  },
  {
    title: 'Phím nhanh',
    shared: true,
    actions: [
      { id: 'cam', label: 'Đổi góc nhìn' },
      { id: 'guide', label: 'Bật/tắt vòng gợi ý' },
    ],
  },
];

export const DEFAULT_KEYS = {
  solo: {
    up: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD',
    clear: 'KeyJ', smash: 'KeyK', drop: 'KeyL', drive: 'KeyI', jump: 'Space',
  },
  p1: {
    up: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD',
    clear: 'KeyF', smash: 'KeyG', drop: 'KeyH', drive: 'KeyT', jump: 'Space',
  },
  p2: {
    up: 'ArrowUp', back: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
    clear: 'Comma', smash: 'Period', drop: 'Slash', drive: 'Semicolon', jump: 'ShiftRight',
  },
  util: {
    cam: 'KeyC',
    guide: 'KeyV',
  },
};

export const FORBIDDEN_CODES = new Set([
  'Escape', 'MetaLeft', 'MetaRight', 'OSLeft', 'OSRight',
  'ContextMenu', 'PrintScreen', 'CapsLock', 'NumLock', 'ScrollLock', 'Pause',
]);

const MOVE_KEYS = ['up', 'back', 'left', 'right'];
const PLAYER_KEYS = [...MOVE_KEYS, 'clear', 'smash', 'drop', 'drive', 'jump'];
const UTIL_KEYS = ['cam', 'guide'];
const CODE_RE = /^[A-Za-z0-9]{1,24}$/;

const SPECIAL_LABELS = {
  Space: 'Space',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  ShiftLeft: 'Shift trái', ShiftRight: 'Shift phải',
  ControlLeft: 'Ctrl trái', ControlRight: 'Ctrl phải',
  AltLeft: 'Alt trái', AltRight: 'Alt phải',
  Enter: 'Enter', Tab: 'Tab', Backspace: 'Bksp', Delete: 'Del',
  Insert: 'Ins', Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn',
  Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'",
  BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`',
  NumpadEnter: 'Num ↵', NumpadAdd: 'Num +', NumpadSubtract: 'Num -',
  NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .',
};

export function keyLabel(code) {
  if (!code) return '—';
  if (SPECIAL_LABELS[code]) return SPECIAL_LABELS[code];
  if (code.startsWith('Key') && code.length === 4) return code.slice(3);
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5);
  if (code.startsWith('Numpad') && code.length === 7) return `Num ${code.slice(6)}`;
  return code;
}

export function actionLabel(action) {
  for (const g of ACTION_GROUPS) {
    const found = g.actions.find((a) => a.id === action);
    if (found) return found.label;
  }
  return action;
}

function cleanCode(v, fallback) {
  if (typeof v === 'string' && CODE_RE.test(v) && !FORBIDDEN_CODES.has(v)) return v;
  return fallback;
}

export function cloneDefaultKeys() {
  return {
    solo: { ...DEFAULT_KEYS.solo },
    p1: { ...DEFAULT_KEYS.p1 },
    p2: { ...DEFAULT_KEYS.p2 },
    util: { ...DEFAULT_KEYS.util },
  };
}

export function sanitizeKeys(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = cloneDefaultKeys();
  for (const prof of ['solo', 'p1', 'p2']) {
    const p = src[prof] && typeof src[prof] === 'object' ? src[prof] : {};
    for (const a of PLAYER_KEYS) out[prof][a] = cleanCode(p[a], DEFAULT_KEYS[prof][a]);
  }
  const u = src.util && typeof src.util === 'object' ? src.util : {};
  for (const a of UTIL_KEYS) out.util[a] = cleanCode(u[a], DEFAULT_KEYS.util[a]);
  return out;
}

/**
 * Gán phím mới cho một hành động và tự đổi chéo nếu trùng phím trong cùng chế độ.
 * Trả về { keys, swappedWith } (swappedWith là chuỗi mô tả hành động bị đổi chéo, hoặc '').
 */
export function bindKey(current, profile, action, code) {
  const next = sanitizeKeys(current);
  const isUtil = UTIL_KEYS.includes(action);
  const targetBucket = isUtil ? 'util' : profile;
  const oldCode = next[targetBucket][action];
  if (oldCode === code) return { keys: next, swappedWith: '' };

  // Các nhóm có thể đụng phím cùng nhau
  const peerBuckets = isUtil
    ? ['solo', 'p1', 'p2', 'util']
    : profile === 'solo'
      ? ['solo', 'util']
      : ['p1', 'p2', 'util'];

  const swapped = [];
  for (const bucket of peerBuckets) {
    for (const [k, v] of Object.entries(next[bucket])) {
      if (bucket === targetBucket && k === action) continue;
      if (v === code) {
        next[bucket][k] = oldCode;
        const prefix = bucket === 'p1' && profile !== 'p1' ? '2P Trái · '
          : bucket === 'p2' && profile !== 'p2' ? '2P Phải · '
            : bucket === 'solo' && isUtil ? 'Đánh đơn · ' : '';
        swapped.push(`${prefix}${actionLabel(k)}`);
      }
    }
  }
  next[targetBucket][action] = code;
  return { keys: next, swappedWith: swapped.join(', ') };
}

/** Khôi phục mặc định cho riêng hồ sơ đang chọn (hoặc toàn bộ). */
export function resetProfileKeys(current, profile) {
  const next = sanitizeKeys(current);
  if (profile === 'all') return cloneDefaultKeys();
  next[profile] = { ...DEFAULT_KEYS[profile] };
  if (profile === 'solo') next.util = { ...DEFAULT_KEYS.util };
  return next;
}

/** Dựng bảng mã phím dạng mảng cho vòng lặp game (giữ hỗ trợ mũi tên phụ ở đánh đơn nếu chưa bị gán chỗ khác). */
export function buildActionMap(keys, profile) {
  const k = sanitizeKeys(keys);
  const src = k[profile];
  const map = {};
  for (const a of PLAYER_KEYS) map[a] = [src[a]];

  if (profile === 'solo') {
    const used = new Set([...Object.values(src), ...Object.values(k.util)]);
    const arrows = { up: 'ArrowUp', back: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };
    for (const a of MOVE_KEYS) {
      if (src[a] === DEFAULT_KEYS.solo[a] && !used.has(arrows[a])) {
        map[a].push(arrows[a]);
      }
    }
  } else if (profile === 'p2') {
    // Giữ thêm phím Numpad tiện lợi cho người 2 nếu chưa bị gán vào hành động khác
    const used = new Set([...Object.values(k.p1), ...Object.values(k.p2), ...Object.values(k.util)]);
    const numpad = { clear: 'Numpad1', smash: 'Numpad2', drop: 'Numpad3', drive: 'Numpad5', jump: 'Numpad0' };
    for (const [a, np] of Object.entries(numpad)) {
      if (src[a] === DEFAULT_KEYS.p2[a] && !used.has(np)) {
        map[a].push(np);
      }
    }
  }
  return map;
}

/** Chuỗi hiển thị ngắn gọn cho cụm di chuyển trên HUD (VD: "WASD" hoặc "↑↓←→" hoặc "W/S/A/D"). */
export function moveSummary(profileKeys) {
  const { up, left, back, right } = profileKeys;
  if (up === 'KeyW' && left === 'KeyA' && back === 'KeyS' && right === 'KeyD') return 'WASD';
  if (up === 'ArrowUp' && left === 'ArrowLeft' && back === 'ArrowDown' && right === 'ArrowRight') return 'Mũi tên';
  return `${keyLabel(up)}${keyLabel(left)}${keyLabel(back)}${keyLabel(right)}`;
}
