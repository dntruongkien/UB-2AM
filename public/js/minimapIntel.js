// Lọc những gì một người chơi được phép thấy trên bản đồ nhỏ của map trường.
// Server gửi vị trí của cả hai đội cho mọi máy, nên phần lọc phải nằm hết ở đây, trước khi vẽ:
//   - Người chơi: chỉ đồng đội. Không bao giờ trả về địch, kể cả địch đang cầm bom.
//   - Bom rơi: chỉ bên công biết chỗ. Bên thủ phải tự nhìn thấy trong cảnh 3D.
//   - Bom đã đặt: bên công biết đúng chỗ; bên thủ chỉ biết điểm A hay B, đúng như thông báo của trận.

/**
 * @param st     gói fps_state mới nhất
 * @param myId   id của mình (quyết định đang ở đội nào)
 * @param viewId id người đang được nhìn theo (đã vẽ mũi tên xanh lá riêng); mặc định là mình
 * @param at     hàm (id) -> vị trí đã làm mượt, không có thì dùng vị trí trong st
 * @returns {{ mates: object[], bomb: object|null, site: string|null, carrying: boolean }|null}
 */
export function minimapIntel(st, myId, viewId = myId, at = null) {
  const me = st?.players?.find((p) => p.id === myId);
  if (!me) return null;
  const atk = me.side === 'atk';
  const mates = [];
  let carrying = false;
  for (const p of st.players) {
    if (p.squad !== me.squad) continue;
    if (p.id === viewId) { carrying = p.alive && !!p.bomb; continue; }
    const q = (p.alive && at?.(p.id)) || p;
    mates.push({ x: q.x, y: q.y, z: q.z, yaw: q.yaw, alive: p.alive, bomb: p.alive && !!p.bomb });
  }
  const b = st.bomb;
  const set = b?.state === 'planted' || b?.state === 'defused';
  const bomb = atk && (set || b?.state === 'dropped') ? { state: b.state, x: b.x, y: b.y, z: b.z } : null;
  return { mates, bomb, site: b?.state === 'planted' ? b.site : null, carrying };
}
