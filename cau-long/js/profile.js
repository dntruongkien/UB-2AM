// Hồ sơ dùng chung cho mọi môn: tên, nhân vật, đồ họa, âm lượng, và một ngăn riêng cho từng môn.
// Sảnh, cầu lông, bóng rổ đều đọc ghi ở đây. Các trang phải mở cùng một địa chỉ mới thấy chung dữ liệu.
import { DEFAULT_CUSTOM, sanitizeCustom } from './custom.js';

const KEY = 'the-thao-2am', OLD = 'cau-long-2am';
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const read = (key) => { try { const v = JSON.parse(localStorage.getItem(key)); return isObj(v) ? v : null; } catch { return null; } };

function clean(raw) {
  return {
    name: String(raw.name || '').trim().slice(0, 12) || 'Bạn',
    custom: sanitizeCustom(raw.custom || DEFAULT_CUSTOM),
    quality: ['thap', 'vua', 'cao'].includes(raw.quality) ? raw.quality : 'vua',
    volume: Number.isFinite(raw.volume) ? Math.max(0, Math.min(1, raw.volume)) : 0.7,
    mon: isObj(raw.mon) ? raw.mon : {},
  };
}

/** Lần đầu mở sảnh thì lấy đồ đã chọn trong cầu lông. */
export const loadProfile = () => clean(read(KEY) || read(OLD) || {});

/** Chỉ ghi những mục có trong patch. patch.mon gộp theo từng môn: { mon: { 'bong-ro': {...} } }. */
export function saveProfile(patch) {
  const cur = loadProfile();
  const next = clean({ ...cur, ...patch, mon: { ...cur.mon, ...(isObj(patch.mon) ? patch.mon : {}) } });
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* chế độ ẩn danh */ }
  return next;
}
