import {
  JERSEY_PATTERNS, SHIRT_COLORS, TRIM_COLORS, SHORTS_COLORS, SHOE_STYLES, SKIN_TONES, HAIR_COLORS, HAIR_STYLES, SHIRT_CUTS, SHORTS_CUTS,
  OUTFIT_PRESETS, RACKET_MODELS, RACKET_FRAME_COLORS, RACKET_ACCENT_COLORS, RACKET_STRING_COLORS, RACKET_GRIP_COLORS, RACKET_PRESETS,
  DEFAULT_CUSTOM, cleanNumber, contrastInk, randomOutfit, randomRacket,
} from '../../cau-long/js/custom.js';

// Màn Customize của sảnh: ba thẻ, mỗi thẻ là một danh sách ô chọn. Thêm món mới thì thêm một dòng ở PANES.
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const pick = (list) => list[Math.floor(Math.random() * list.length)];

const PANES = {
  outfit: { label: 'Quần áo', part: 'outfit', rows: [
    { type: 'preset', title: 'Bộ phối nhanh', list: OUTFIT_PRESETS },
    { type: 'id', title: 'Tên và số áo' },
    { type: 'choice', title: 'Kiểu áo', key: 'cut', list: SHIRT_CUTS, cls: 'two' },
    { type: 'choice', title: 'Họa tiết áo', key: 'pattern', list: JERSEY_PATTERNS },
    { type: 'color', title: 'Màu áo', key: 'shirt', list: SHIRT_COLORS },
    { type: 'color', title: 'Màu viền', key: 'trim', list: TRIM_COLORS, cls: 'four' },
    { type: 'choice', title: 'Kiểu quần', key: 'legs', list: SHORTS_CUTS, cls: 'two' },
    { type: 'color', title: 'Màu quần', key: 'shorts', list: SHORTS_COLORS, cls: 'four' },
    { type: 'duo', title: 'Giày', key: 'shoes', list: SHOE_STYLES },
    { type: 'toggle', title: 'Phụ kiện', list: [{ key: 'headband', name: 'Băng đô' }, { key: 'wristband', name: 'Băng cổ tay' }] },
  ] },
  hair: { label: 'Tóc và da', part: 'outfit', rows: [
    { type: 'choice', title: 'Kiểu tóc', key: 'hairStyle', list: HAIR_STYLES },
    { type: 'color', title: 'Màu tóc', key: 'hair', list: HAIR_COLORS, cls: 'six' },
    { type: 'color', title: 'Màu da', key: 'skin', list: SKIN_TONES, cls: 'four' },
  ] },
  racket: { label: 'Vợt', part: 'racket', rows: [
    { type: 'preset', title: 'Bộ gợi ý', list: RACKET_PRESETS },
    { type: 'choice', title: 'Kiểu vợt', key: 'model', list: RACKET_MODELS },
    { type: 'color', title: 'Màu khung', key: 'frame', list: RACKET_FRAME_COLORS },
    { type: 'color', title: 'Màu điểm nhấn', key: 'accent', list: RACKET_ACCENT_COLORS, cls: 'four' },
    { type: 'color', title: 'Màu dây', key: 'string', list: RACKET_STRING_COLORS, cls: 'four' },
    { type: 'color', title: 'Màu cán', key: 'grip', list: RACKET_GRIP_COLORS, cls: 'four' },
  ] },
};

/** get() -> { name, custom }, set({ name?, custom? }) khi người chơi đổi, onTab(id), onText() khi đang gõ tên. */
export function mountCustomize({ tabs, body, get, set, onTab, onText }) {
  let tab = 'outfit', syncs = [];
  const patch = (part, values) => { const { custom } = get(); set({ custom: { ...custom, [part]: { ...custom[part], ...values } } }); };

  function row(r, part) {
    const box = el('div', 'cust-group'), head = el('div', 'group-head'), note = el('span');
    head.append(el('h3', '', r.title), note); box.append(head);
    const button = (cls, item, on, isOn) => {
      const b = el('button', cls); b.type = 'button'; b.onclick = on;
      syncs.push((c) => { const yes = isOn(c[part]); b.setAttribute('aria-pressed', String(yes)); if (yes) note.textContent = r.type === 'color' ? item.name : ''; });
      return b;
    };
    if (r.type === 'id') {
      const line = el('div', 'id-row');
      const field = (cls, text, max) => { const l = el('label', `field ${cls}`), i = el('input'); i.maxLength = max; i.autocomplete = 'off'; i.spellcheck = false; i.onfocus = onText; l.append(el('span', '', text), i); line.append(l); return i; };
      const name = field('grow', 'Tên', 12), num = field('num-field', 'Số', 2);
      num.inputMode = 'numeric';
      name.oninput = () => set({ name: name.value.trim() || 'Bạn' });
      num.oninput = () => { num.value = num.value.replace(/\D+/g, ''); if (num.value) set({ custom: { ...get().custom, number: cleanNumber(num.value) } }); };
      syncs.push((c, n) => { if (document.activeElement !== name) name.value = n; if (document.activeElement !== num) num.value = c.number; });
      box.append(line);
    } else if (r.type === 'toggle') {
      const line = el('div', 'toggle-row');
      for (const t of r.list) {
        const l = el('label', 'switch-chip'), i = el('input'); i.type = 'checkbox';
        i.onchange = () => patch(part, { [t.key]: i.checked });
        syncs.push((c) => { i.checked = c[part][t.key]; });
        l.append(i, el('span', '', t.name)); line.append(l);
      }
      box.append(line);
    } else if (r.type === 'color') {
      const grid = el('div', `swatch-grid ${r.cls || ''}`);
      for (const c of r.list) {
        const b = button('swatch', c, () => patch(part, { [r.key]: c.hex }), (v) => same(v[r.key], c.hex));
        b.title = c.name; b.setAttribute('aria-label', c.name); b.style.background = c.hex; b.style.setProperty('--chk', contrastInk(c.hex)); grid.append(b);
      }
      box.append(grid);
    } else {
      const grid = el('div', r.type === 'preset' ? 'preset-grid' : r.type === 'duo' ? 'duo-grid' : `choice-grid ${r.cls || ''}`);
      for (const it of r.list) {
        const vals = r.type === 'preset' ? it[part] : { [r.key]: it.id };
        const b = button({ preset: 'preset-btn', duo: 'duo-btn', choice: 'choice' }[r.type], it, () => patch(part, vals), (v) => Object.entries(vals).every(([k, x]) => same(v[k], x)));
        if (r.type !== 'choice') {
          const dot = el('span', r.type === 'duo' ? 'shoe-chip' : 'preset-dot'), i = el('i');
          dot.style.background = it.upper || it[part].shirt || it[part].frame; i.style.background = it.sole || it[part].trim || it[part].accent;
          dot.append(i); b.append(dot);
        }
        b.append(el('span', '', it.name || it.label)); grid.append(b);
      }
      box.append(grid);
    }
    return box;
  }

  const sync = () => { const { name, custom } = get(); syncs.forEach((f) => f(custom, name)); };
  function open(id) {
    tab = PANES[id] ? id : 'outfit'; syncs = [];
    [...tabs.children].forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    body.replaceChildren(...PANES[tab].rows.map((r) => row(r, PANES[tab].part))); body.scrollTop = 0;
    sync(); onTab(tab);
  }
  tabs.replaceChildren(...Object.entries(PANES).map(([id, p]) => {
    const b = el('button', '', p.label); b.type = 'button'; b.dataset.tab = id; b.setAttribute('role', 'tab'); b.onclick = () => open(id); return b;
  }));

  return {
    open, sync,
    random() {
      const { custom } = get();
      if (tab === 'racket') set({ custom: randomRacket(custom) });
      else if (tab === 'hair') patch('outfit', { hairStyle: pick(HAIR_STYLES).id, hair: pick(HAIR_COLORS).hex });
      else { const c = randomOutfit(custom); set({ custom: { ...c, outfit: { ...c.outfit, cut: pick(SHIRT_CUTS).id, legs: pick(SHORTS_CUTS).id } } }); }
    },
    reset() {
      const d = DEFAULT_CUSTOM, { hairStyle, hair, skin, ...clothes } = d.outfit;
      if (tab === 'racket') patch('racket', d.racket);
      else patch('outfit', tab === 'hair' ? { hairStyle, hair, skin } : clothes);
    },
  };
}
