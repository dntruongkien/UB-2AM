# UB-2AM

Game trình duyệt nhiều người chơi: server Python (aiohttp) giữ luật chơi, client Three.js r160 thuần ES module, không có bước build. Giao diện và trao đổi với chủ dự án đều bằng tiếng Việt.

Bốn chế độ: **ARAM** (MOBA tối đa 5v5, một đường), **VALORANT** (bắn súng góc nhìn thứ nhất, đặt/gỡ bom, map THPT Uông Bí), **7xbet** (Tài Xỉu, Baccarat, Bet Bóng, cược bằng tiền ảo trong game) và **Trái Lạ** (thế giới chung, cày cấp, ăn trái lấy chiêu, boss, trên map trường). Thẻ "FC Online" mới chỉ là nút "sắp ra mắt".

## Lệnh
```bash
pip install -r requirements.txt
python server/app.py                       # http://localhost:8080 (đổi bằng PORT)
python -m unittest discover -s tests       # máy chủ dự án không có pytest
node tests/test_skill_audio.mjs
node tests/test_dice_rng.mjs
node tests/test_input_blur.mjs
node tests/test_minimap_intel.mjs
```
Biến môi trường: `PORT`, `SNAPSHOT_HZ` (mặc định 60), `UB2AM_DB` (mặc định `data/accounts.db`). Khi thử nghiệm luôn trỏ `UB2AM_DB` sang file tạm.

Kiểm tra 5v5 qua server thật (10 kết nối mỗi trận, tự dùng DB tạm): `python docs/ban-giao/cong-cu/kiem-tra-5v5/mang.py`, hơn 1 phút.

## Quy tắc của chủ dự án
- Sửa thẳng trong `D:\DTK\Game` **và** đẩy lên GitHub. Chỉ nằm trên GitHub là chưa xong.
- Xong việc thì nói rõ cần làm gì để thấy thay đổi: sửa `server/` hoặc `shared/` thì khởi động lại server, sửa `public/` thì Ctrl+F5.
- Không tự đổi hồi chiêu, sát thương hay luật chơi khi không được yêu cầu. Nếu phải tự chọn số thì nói rõ số nào là tự chọn.
- Không cần tự chơi trọn trận thật để kiểm tra; chủ dự án sẽ chơi thử. Ý kiến của họ khi chơi thắng kết quả bot.
- Hiệu ứng chiêu phải hợp với tướng và vũ khí, tông tối, không chói. Chỉ một vệt đi theo vũ khí, khớp động tác; không vẽ nhiều bản sao vũ khí.
- Skin súng mới: gửi ảnh mẫu trước, duyệt rồi mới gắn vào game. Riêng khi được bảo "thay skin đang có" thì làm luôn.
- Trong ARAM, Kiên và Minh Anh giữ nguyên mô hình gốc.
- Giữ nguyên khuôn map THPT Uông Bí (vật cản, dốc, bãi bom). Chỉ làm lại phần nhìn.
- Hiệu năng quan trọng: hiệu ứng mới phải chạy được ở mức đồ họa Thấp.

## Cấu trúc
| Phần | File chính |
|---|---|
| HTTP, WebSocket, các vòng lặp | `server/app.py` |
| Luật ARAM (120 tick/giây) | `server/game_engine.py`, số liệu trong `shared/game_config.json` |
| Trận VALORANT, phòng | `server/fps_match.py`, `server/fps_rooms.py` |
| Tài khoản, ví, shop, trao đổi | `server/accounts.py` (SQLite), `server/shop.py`, `server/trade.py` |
| 7xbet | `server/taixiu.py`, `baccarat.py`, `football.py` |
| Điều phối client | `public/js/main.js`, `public/index.html` |
| Hình ARAM | `renderer.js`, `aram*.js`, `animator.js`, `heroAnim.js`, `heroPolish.js`, `fx.js` |
| VALORANT client | `tactical.js`, `viewAnim.js`, `fpsBodyAnim.js`, `fpsHero.js`, `mapUongBi.js`, `campus*.js`, `mapTheRange.js` |
| Kho đồ, shop | `inventory.js`, `gunShowcase.js`, `shop.js`, `trade.js` |
| Trái Lạ | `server/fruit_world.py`, `shared/fruit_config.json`, `public/js/fruit*.js` |
| Bảng online, bảng đại gia (màn PLAY, 7xbet) | `lobbyBoards.js` |

## Dễ vấp
- Số liệu súng, giáp và điểm xuất phát nằm ở **cả** `server/fps_match.py` và client (`tactical.js`, `mapUongBi.js`). Sửa một bên phải sửa bên kia.
- Đổi khuôn map trường thì chạy lại `docs/ban-giao/cong-cu/map-truong/xuat-va-cham.js`: server của Trái Lạ đọc va chạm từ `shared/campus_colliders.json`.
- `HITBOX` trong `fpsHero.js` phải giống class `Dummy` trong `tactical.js`.
- Khống chế mới trong `game_engine.py` phải hỏi `self._cc_immune(target)`; hồi chiêu mới phải nằm trong `_tick_cooldowns`.
- Phần tử trong `effects` của server cần `maxTtl` không đổi suốt đời hiệu ứng, nếu không client vẽ chồng mỗi snapshot. `_step` tự điền khi thiếu; đừng bỏ dòng đó.
- Đổi bước mô phỏng bóng đá thì đổi cả bảng xác suất trong `football.py`, nếu không tỷ lệ cược bị lợi dụng.
- `data/` chứa tài khoản thật của người chơi: không commit, không xóa, không ghi thử vào đó.
- `README.md` là trang giới thiệu ngắn. Đổi chế độ, phím hay cách chạy thì sửa cả ở đó; khi mâu thuẫn thì tin code và `docs/ban-giao/`.

## Đọc thêm trước khi sửa
- Bắt đầu ở đây, trạng thái và việc còn dở: `docs/ban-giao/README.md`
- Tướng, cân bằng, animation, map ARAM: `docs/ban-giao/aram.md`
- VALORANT, skin súng, kho đồ, map trường: `docs/ban-giao/valorant.md`
- Trái Lạ: `docs/ban-giao/trai-la.md`
- Tài Xỉu, Baccarat, Bet Bóng: `docs/ban-giao/7xbet.md`
- Netcode, tài khoản, mở server cho bạn bè: `docs/ban-giao/server.md`
