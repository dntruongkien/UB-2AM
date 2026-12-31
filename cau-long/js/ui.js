// Phần nhìn của menu, bảng điểm và màn kết quả. Không giữ trạng thái trận: main.js đưa gì thì vẽ nấy.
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

const shotKeys = (keys) => Object.keys(SHOTS).map((s) => `<span><b>${keys[s]}</b>${arc(s)}${SHOTS[s][0]}</span>`).join('');
export function drawKeys(two) {
  $('keys').innerHTML = two
    ? `<span><b>WASD</b>Chạy</span>${shotKeys({ clear: 'F', smash: 'G', drop: 'H', drive: 'T' })}<span><b>Space</b>Nhảy</span>`
    : `<span><b>WASD</b>Chạy, ngắm</span>${shotKeys({ clear: 'J', smash: 'K', drop: 'L', drive: 'I' })}<span><b>Space</b>Nhảy</span>`;
  $('keysB').hidden = !two;
  if (two) $('keysB').innerHTML = `<span><b>Mũi tên</b>Chạy</span>${shotKeys({ clear: ',', smash: '.', drop: '/', drive: ';' })}<span><b>Shift phải</b>Nhảy</span>`;
}
export function drawHowto() {
  const keys = { clear: 'J', smash: 'K', drop: 'L', drive: 'I' };
  $('shots').innerHTML = Object.entries(SHOTS).map(([s, [name, text]]) => `<li>${arc(s)}<div><h3><b>${keys[s]}</b>${name}</h3><p>${text}</p></div></li>`).join('');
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
    $(`sv${i}`).classList.toggle('on', m.server === i);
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
  const [a, b] = m.players.map((p) => p.stats);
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

// ---------- Hộp cài đặt và cách đánh, mở được từ menu lẫn lúc tạm dừng ----------
const SHEETS = ['settings', 'howto', 'account', 'ranking'];
let opener = null;
export function openSheet(id) {
  closeSheet(); opener = document.activeElement; $(id).hidden = false; $(id).querySelector('.close').focus();
}
export function closeSheet() {
  const open = SHEETS.find((id) => !$(id).hidden);
  if (!open) return false;
  $(open).hidden = true; opener?.focus(); opener = null; return true;
}
