// Danh mục tùy chỉnh trang phục nhân vật và vợt cầu lông (thuần thẩm mỹ, không đổi chỉ số).

export const JERSEY_PATTERNS = [
  { id: 'classic', label: 'Sườn cổ điển' },
  { id: 'chevron', label: 'Chữ V pro' },
  { id: 'stripe', label: 'Sọc chéo' },
  { id: 'gradient', label: 'Chuyển sắc' },
  { id: 'pro', label: 'Đấu trường' },
];

export const SHIRT_COLORS = [
  { id: 'crimson', hex: '#b3342c', name: 'Đỏ Chiến' },
  { id: 'royal', hex: '#225096', name: 'Xanh Biển' },
  { id: 'emerald', hex: '#1a6e54', name: 'Ngọc Lục' },
  { id: 'ivory', hex: '#ece8dc', name: 'Trắng Sứ' },
  { id: 'carbon', hex: '#1e232a', name: 'Đen Carbon' },
  { id: 'gold', hex: '#d9a42b', name: 'Vàng Hoàng Kim' },
  { id: 'violet', hex: '#5c3b94', name: 'Tím Hoàng Gia' },
  { id: 'flame', hex: '#d65a24', name: 'Cam Lửa' },
  { id: 'cyan', hex: '#1c8696', name: 'Xanh Băng' },
  { id: 'coral', hex: '#cc4569', name: 'Hồng San Hô' },
];

export const TRIM_COLORS = [
  { id: 'obsidian', hex: '#181b21', name: 'Đen Than' },
  { id: 'cream', hex: '#f2efe6', name: 'Trắng Kem' },
  { id: 'gold', hex: '#ecc24d', name: 'Vàng Gold' },
  { id: 'red', hex: '#d93d35', name: 'Đỏ Rực' },
  { id: 'ice', hex: '#5fd4e8', name: 'Xanh Băng' },
  { id: 'lime', hex: '#9ee048', name: 'Xanh Neon' },
  { id: 'amber', hex: '#f08733', name: 'Cam Cháy' },
  { id: 'silver', hex: '#a9b4c2', name: 'Bạc Titan' },
];

export const SHORTS_COLORS = [
  { id: 'obsidian', hex: '#181b21', name: 'Đen Than' },
  { id: 'navy', hex: '#172845', name: 'Xanh Navy' },
  { id: 'ivory', hex: '#e8e4d8', name: 'Trắng Kem' },
  { id: 'wine', hex: '#5c1d22', name: 'Đỏ Đô' },
  { id: 'forest', hex: '#133b2f', name: 'Xanh Rêu' },
  { id: 'slate', hex: '#38414d', name: 'Xám Chì' },
  { id: 'plum', hex: '#2f1f4a', name: 'Tím Than' },
  { id: 'sand', hex: '#c7b083', name: 'Vàng Cát' },
];

export const SHOE_STYLES = [
  { id: 'classic', name: 'Trắng · Đỏ', upper: '#ece9e1', sole: '#a83a2c', sock: '#dedbd2' },
  { id: 'shadow', name: 'Đen · Vàng', upper: '#1c2026', sole: '#e0b33d', sock: '#252a32' },
  { id: 'arctic', name: 'Trắng · Xanh', upper: '#eff2f5', sole: '#2760a8', sock: '#e5e9ee' },
  { id: 'mint', name: 'Ngọc · Trắng', upper: '#1f7a62', sole: '#e9e6dc', sock: '#e8e5dc' },
  { id: 'blaze', name: 'Cam · Đen', upper: '#dc5c24', sole: '#1a1d22', sock: '#1f2329' },
  { id: 'royal', name: 'Tím · Bạc', upper: '#493078', sole: '#c9d2dd', sock: '#e4e6eb' },
];

export const SKIN_TONES = [
  { id: 'light', hex: '#dfb08c', name: 'Sáng' },
  { id: 'warm', hex: '#c98f68', name: 'Ấm' },
  { id: 'tan', hex: '#ad734d', name: 'Nâu nhẹ' },
  { id: 'deep', hex: '#7c4d32', name: 'Nâu đậm' },
];

export const HAIR_COLORS = [
  { id: 'black', hex: '#171311', name: 'Đen' },
  { id: 'espresso', hex: '#2f1e15', name: 'Nâu đậm' },
  { id: 'chestnut', hex: '#5b3722', name: 'Hạt dẻ' },
  { id: 'blonde', hex: '#c7a45e', name: 'Vàng sáng' },
  { id: 'silver', hex: '#b8c0cc', name: 'Bạch kim' },
  { id: 'crimson', hex: '#7a2328', name: 'Đỏ rượu' },
];

export const HAIR_STYLES = [
  { id: 'crop', name: 'Ngắn gọn' },
  { id: 'buzz', name: 'Đầu đinh' },
  { id: 'slick', name: 'Vuốt ngược' },
  { id: 'spiky', name: 'Dựng' },
  { id: 'curly', name: 'Xoăn' },
  { id: 'afro', name: 'Xù tròn' },
  { id: 'bob', name: 'Ngang vai' },
  { id: 'pony', name: 'Đuôi ngựa' },
  { id: 'bun', name: 'Búi cao' },
  { id: 'bald', name: 'Cạo trọc' },
];

export const SHIRT_CUTS = [
  { id: 'tee', name: 'Ngắn tay' },
  { id: 'tank', name: 'Ba lỗ' },
];

export const SHORTS_CUTS = [
  { id: 'short', name: 'Ngắn' },
  { id: 'long', name: 'Dài ngang gối' },
];

export const OUTFIT_PRESETS = [
  {
    id: 'uongbi',
    name: 'Uông Bí Đỏ',
    outfit: { pattern: 'classic', shirt: '#b3342c', trim: '#181b21', shorts: '#181b21', shoes: 'classic', headband: true, wristband: true },
  },
  {
    id: 'ocean',
    name: 'Biển Sâu',
    outfit: { pattern: 'chevron', shirt: '#225096', trim: '#5fd4e8', shorts: '#172845', shoes: 'arctic', headband: true, wristband: true },
  },
  {
    id: 'imperial',
    name: 'Hoàng Kim',
    outfit: { pattern: 'pro', shirt: '#1e232a', trim: '#ecc24d', shorts: '#181b21', shoes: 'shadow', headband: true, wristband: true },
  },
  {
    id: 'emerald',
    name: 'Ngọc Lục',
    outfit: { pattern: 'stripe', shirt: '#1a6e54', trim: '#f2efe6', shorts: '#133b2f', shoes: 'mint', headband: false, wristband: true },
  },
  {
    id: 'ivory',
    name: 'Bạch Long',
    outfit: { pattern: 'chevron', shirt: '#ece8dc', trim: '#d93d35', shorts: '#181b21', shoes: 'classic', headband: true, wristband: false },
  },
  {
    id: 'phoenix',
    name: 'Phượng Hoàng',
    outfit: { pattern: 'gradient', shirt: '#d65a24', trim: '#ecc24d', shorts: '#181b21', shoes: 'blaze', headband: true, wristband: true },
  },
];

export const RACKET_MODELS = [
  { id: 'classic', name: 'Pro Classic', desc: 'Khung bầu cổ điển, cân bằng', headShape: 'oval', metallic: 0.58, roughness: 0.30, rings: 'clean' },
  { id: 'aero', name: 'Aero Blade', desc: 'Khung Isometric khí động học', headShape: 'iso', metallic: 0.65, roughness: 0.25, rings: 'blade' },
  { id: 'dragon', name: 'Long Ảnh', desc: 'Khung lực carbon viền kim loại', headShape: 'iso', metallic: 0.78, roughness: 0.18, rings: 'power' },
  { id: 'cyber', name: 'Xung Kích', desc: 'Cạnh sắc nét, viền nổi bật', headShape: 'iso', metallic: 0.45, roughness: 0.28, rings: 'pulse' },
  { id: 'feather', name: 'Ngọc Vũ', desc: 'Thân mảnh, lớp sơn satin mịn', headShape: 'oval', metallic: 0.35, roughness: 0.38, rings: 'twin' },
];

export const RACKET_FRAME_COLORS = [
  { id: 'carbon', hex: '#1d2026', name: 'Đen Carbon' },
  { id: 'crimson', hex: '#b82a24', name: 'Đỏ Chiến' },
  { id: 'electric', hex: '#1f5ec4', name: 'Xanh Điện' },
  { id: 'gold', hex: '#cfa032', name: 'Vàng Gold' },
  { id: 'pearl', hex: '#e9e6dc', name: 'Trắng Ngọc' },
  { id: 'emerald', hex: '#1a7d5c', name: 'Lục Bảo' },
  { id: 'plasma', hex: '#6c3fb5', name: 'Tím Plasma' },
  { id: 'blaze', hex: '#de5b20', name: 'Cam Lửa' },
  { id: 'titan', hex: '#8894a6', name: 'Bạc Titan' },
  { id: 'rose', hex: '#cf3c6e', name: 'Hồng Neon' },
];

export const RACKET_ACCENT_COLORS = [
  { id: 'gold', hex: '#f0c84b', name: 'Vàng Gold' },
  { id: 'ice', hex: '#58d8eb', name: 'Xanh Băng' },
  { id: 'red', hex: '#eb3f36', name: 'Đỏ Đậm' },
  { id: 'lime', hex: '#a4e842', name: 'Xanh Neon' },
  { id: 'white', hex: '#f4f2eb', name: 'Trắng Sáng' },
  { id: 'orange', hex: '#f5842a', name: 'Cam Cháy' },
  { id: 'magenta', hex: '#ec5aa6', name: 'Hồng Tím' },
  { id: 'dark', hex: '#171a20', name: 'Đen Nhám' },
];

export const RACKET_STRING_COLORS = [
  { id: 'white', hex: '#f1efe6', name: 'Trắng' },
  { id: 'neon-yellow', hex: '#e8e44c', name: 'Vàng Chanh' },
  { id: 'lime', hex: '#8ef054', name: 'Xanh Neon' },
  { id: 'ice', hex: '#6be0f5', name: 'Xanh Băng' },
  { id: 'crimson', hex: '#ef5249', name: 'Đỏ' },
  { id: 'coral', hex: '#f56ca8', name: 'Hồng' },
  { id: 'orange', hex: '#f7953e', name: 'Cam' },
  { id: 'black', hex: '#262b33', name: 'Đen' },
];

export const RACKET_GRIP_COLORS = [
  { id: 'black', hex: '#181a1f', name: 'Đen' },
  { id: 'white', hex: '#ece9e0', name: 'Trắng' },
  { id: 'yellow', hex: '#e8c43c', name: 'Vàng' },
  { id: 'red', hex: '#c8332b', name: 'Đỏ' },
  { id: 'blue', hex: '#2458a8', name: 'Xanh Dương' },
  { id: 'mint', hex: '#2da687', name: 'Xanh Mint' },
  { id: 'purple', hex: '#683ca8', name: 'Tím' },
  { id: 'orange', hex: '#db6326', name: 'Cam' },
];

export const RACKET_PRESETS = [
  { id: 'astro', name: 'Long Ảnh Gold', racket: { model: 'dragon', frame: '#1d2026', accent: '#f0c84b', string: '#e8e44c', grip: '#181a1f' } },
  { id: 'aero-ice', name: 'Aero Băng Giá', racket: { model: 'aero', frame: '#1f5ec4', accent: '#58d8eb', string: '#f1efe6', grip: '#ece9e0' } },
  { id: 'crimson-pro', name: 'Hỏa Diệm', racket: { model: 'classic', frame: '#b82a24', accent: '#f4f2eb', string: '#f1efe6', grip: '#181a1f' } },
  { id: 'cyber-volt', name: 'Xung Kích Neon', racket: { model: 'cyber', frame: '#1d2026', accent: '#a4e842', string: '#8ef054', grip: '#e8c43c' } },
  { id: 'pearl-wing', name: 'Ngọc Vũ', racket: { model: 'feather', frame: '#e9e6dc', accent: '#ec5aa6', string: '#f56ca8', grip: '#ece9e0' } },
];

export const DEFAULT_CUSTOM = {
  number: '2',
  outfit: {
    pattern: 'classic',
    shirt: '#b3342c',
    trim: '#181b21',
    shorts: '#181b21',
    shoes: 'classic',
    skin: '#c98f68',
    hair: '#171311',
    hairStyle: 'crop',
    cut: 'tee',
    legs: 'short',
    headband: true,
    wristband: true,
  },
  racket: {
    model: 'aero',
    frame: '#1d2026',
    accent: '#f0c84b',
    string: '#f1efe6',
    grip: '#181a1f',
  },
};

const HEX_RE = /^#[0-9a-f]{6}$/i;
const pickHex = (v, list, fallback) => {
  if (typeof v === 'string' && HEX_RE.test(v)) {
    const found = list.find((item) => item.hex.toLowerCase() === v.toLowerCase());
    if (found) return found.hex;
  }
  return fallback;
};
const pickId = (v, list, fallback) => (list.some((item) => item.id === v) ? v : fallback);

export function cleanNumber(v, fallback = '2') {
  const s = String(v ?? '').replace(/\D+/g, '').slice(0, 2);
  return s || fallback;
}

export function sanitizeCustom(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const o = src.outfit && typeof src.outfit === 'object' ? src.outfit : {};
  const r = src.racket && typeof src.racket === 'object' ? src.racket : {};
  const d = DEFAULT_CUSTOM;
  return {
    number: cleanNumber(src.number, d.number),
    outfit: {
      pattern: pickId(o.pattern, JERSEY_PATTERNS, d.outfit.pattern),
      shirt: pickHex(o.shirt, SHIRT_COLORS, d.outfit.shirt),
      trim: pickHex(o.trim, TRIM_COLORS, d.outfit.trim),
      shorts: pickHex(o.shorts, SHORTS_COLORS, d.outfit.shorts),
      shoes: pickId(o.shoes, SHOE_STYLES, d.outfit.shoes),
      skin: pickHex(o.skin, SKIN_TONES, d.outfit.skin),
      hair: pickHex(o.hair, HAIR_COLORS, d.outfit.hair),
      hairStyle: pickId(o.hairStyle, HAIR_STYLES, d.outfit.hairStyle),
      cut: pickId(o.cut, SHIRT_CUTS, d.outfit.cut),
      legs: pickId(o.legs, SHORTS_CUTS, d.outfit.legs),
      headband: typeof o.headband === 'boolean' ? o.headband : d.outfit.headband,
      wristband: typeof o.wristband === 'boolean' ? o.wristband : d.outfit.wristband,
    },
    racket: {
      model: pickId(r.model, RACKET_MODELS, d.racket.model),
      frame: pickHex(r.frame, RACKET_FRAME_COLORS, d.racket.frame),
      accent: pickHex(r.accent, RACKET_ACCENT_COLORS, d.racket.accent),
      string: pickHex(r.string, RACKET_STRING_COLORS, d.racket.string),
      grip: pickHex(r.grip, RACKET_GRIP_COLORS, d.racket.grip),
    },
  };
}

export function getShoeStyle(id) {
  return SHOE_STYLES.find((s) => s.id === id) || SHOE_STYLES[0];
}

export function getRacketModel(id) {
  return RACKET_MODELS.find((m) => m.id === id) || RACKET_MODELS[0];
}

function rgb(hex) {
  const n = parseInt(String(hex || '#000000').slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function luminance(hex) {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Trả về màu chữ dễ đọc trên nền hex. */
export function contrastInk(hex) {
  return luminance(hex) > 0.44 ? '#13191e' : '#f4f1ea';
}

export function colorDist(a, b) {
  const [r1, g1, b1] = rgb(a), [r2, g2, b2] = rgb(b);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

const OPPONENT_KITS = [
  {
    number: '7',
    outfit: { pattern: 'chevron', shirt: '#225096', trim: '#f2efe6', shorts: '#172845', shoes: 'arctic', skin: '#ad734d', hair: '#2f1e15', headband: true, wristband: true },
    racket: { model: 'aero', frame: '#1f5ec4', accent: '#58d8eb', string: '#f1efe6', grip: '#ece9e0' },
  },
  {
    number: '9',
    outfit: { pattern: 'stripe', shirt: '#b3342c', trim: '#ecc24d', shorts: '#181b21', shoes: 'classic', skin: '#c98f68', hair: '#171311', headband: true, wristband: false },
    racket: { model: 'dragon', frame: '#b82a24', accent: '#f0c84b', string: '#e8e44c', grip: '#181a1f' },
  },
  {
    number: '11',
    outfit: { pattern: 'pro', shirt: '#1a6e54', trim: '#ecc24d', shorts: '#133b2f', shoes: 'mint', skin: '#dfb08c', hair: '#171311', headband: false, wristband: true },
    racket: { model: 'cyber', frame: '#1a7d5c', accent: '#a4e842', string: '#8ef054', grip: '#181a1f' },
  },
  {
    number: '8',
    outfit: { pattern: 'gradient', shirt: '#5c3b94', trim: '#5fd4e8', shorts: '#2f1f4a', shoes: 'royal', skin: '#c98f68', hair: '#2f1e15', headband: true, wristband: true },
    racket: { model: 'feather', frame: '#6c3fb5', accent: '#f4f2eb', string: '#6be0f5', grip: '#ece9e0' },
  },
];

/** Chọn trang phục đối thủ tương phản rõ với áo người chơi. */
export function pickOpponentCustom(playerCustom, fallbackIndex = 0) {
  const mine = sanitizeCustom(playerCustom).outfit.shirt;
  const ranked = OPPONENT_KITS.map((kit, idx) => ({ kit, dist: colorDist(mine, kit.outfit.shirt), idx }));
  const preferred = ranked[fallbackIndex % ranked.length];
  if (preferred.dist > 115) return sanitizeCustom(preferred.kit);
  ranked.sort((a, b) => b.dist - a.dist);
  return sanitizeCustom(ranked[0].kit);
}

const pickRandom = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function randomOutfit(base) {
  const cur = sanitizeCustom(base);
  const shirt = pickRandom(SHIRT_COLORS).hex;
  const trimPool = TRIM_COLORS.filter((c) => colorDist(c.hex, shirt) > 80);
  const trim = pickRandom(trimPool.length ? trimPool : TRIM_COLORS).hex;
  return {
    ...cur,
    outfit: {
      ...cur.outfit,
      pattern: pickRandom(JERSEY_PATTERNS).id,
      shirt,
      trim,
      shorts: pickRandom(SHORTS_COLORS).hex,
      shoes: pickRandom(SHOE_STYLES).id,
      headband: Math.random() > 0.25,
      wristband: Math.random() > 0.25,
    },
  };
}

export function randomRacket(base) {
  const cur = sanitizeCustom(base);
  const frame = pickRandom(RACKET_FRAME_COLORS).hex;
  const accentPool = RACKET_ACCENT_COLORS.filter((c) => colorDist(c.hex, frame) > 75);
  return {
    ...cur,
    racket: {
      model: pickRandom(RACKET_MODELS).id,
      frame,
      accent: pickRandom(accentPool.length ? accentPool : RACKET_ACCENT_COLORS).hex,
      string: pickRandom(RACKET_STRING_COLORS).hex,
      grip: pickRandom(RACKET_GRIP_COLORS).hex,
    },
  };
}
