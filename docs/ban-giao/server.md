# Server, netcode, tài khoản, mở cho bạn bè

## Netcode
- ARAM mô phỏng 120 tick/giây, gửi 60 snapshot/giây. Mỗi kết nối có hàng đợi gửi riêng. Trên Windows server bật timer 1 ms.
- VALORANT gửi trạng thái 20 lần/giây. Vòng `fps_loop` ngủ 1/40 giây để chia hết khoảng gửi 0,05 giây; để 1/30 thì chỉ còn 15 lần/giây.
- `public/js/netcode.js`: nội suy có độ trễ tự chỉnh, dự đoán tướng của mình bằng `seq`/`ack`.
- Rớt mạng: giữ chỗ 60 giây trong trận, 15 giây ở sảnh, token trong `sessionStorage`. Áp dụng cho cả ARAM và VALORANT. Tự bấm thoát trận (`leave_room`, `fps_room_leave`) thì rời hẳn, không giữ chỗ.
- VALORANT lúc rớt mạng: nhân vật đứng yên và vẫn bị bắn được, bom đang cầm rơi ra. Vào lại (kể cả tải lại trang) thì client bám theo vị trí server đang giữ (`net.resync` trong `tactical.js`).
- Nối lại khi kết nối cũ chưa đóng (đổi Wi-Fi sang 4G): server gửi `probe`, client còn sống phải trả `alive` trong 1,5 giây (`PROBE_TIMEOUT`). Không trả lời thì kết nối mới thế chỗ; có trả lời (nhân đôi tab) thì tab mới là người chơi khác.

## Tài khoản
- `server/accounts.py`: SQLite `data/accounts.db`, mật khẩu băm scrypt, phiên 30 ngày, API `/api/*`, WebSocket nhận `?auth=`.
- Đổi mật khẩu thì mọi phiên khác của tài khoản bị xóa, và các máy đang mở game bằng phiên đó bị đăng xuất ngay (`_kick_other_sessions`). Máy vừa đổi vẫn đăng nhập.
- Tên trong game mới không được có `<` hoặc `>`. Tên đặt từ trước vẫn dùng được, nên client vẫn phải chèn tên và tin nhắn dạng chữ (`textContent` hoặc `escapeHtml`), không đưa thẳng vào `innerHTML`.
- Bạn bè quên mật khẩu: bấm đúp `dat-lai-mat-khau.bat` trên máy mở server (chạy `dat_lai_mat_khau.py`), gõ tên tài khoản hoặc tên trong game, rồi gửi mật khẩu mới cho họ. Không cần tắt server. Máy nào đang đăng nhập tài khoản đó bị đăng xuất trong khoảng 5 giây (`session_loop`). Không có đường đặt lại qua mạng.
- Chủ dự án chốt: **bắt buộc đăng nhập**, không có khách. Tên trong game khác tên tài khoản, chọn ngay sau khi đăng ký.
- Kết quả trận lưu khi nhà chính sập hoặc đầu hàng.
- Mỗi lần khởi động, server cộng 1.000.000 VNĐ ảo cho mọi tài khoản (`SERVER_START_BONUS` trong `app.py`).
- Tạo tài khoản: mỗi mạng (IP, hoặc dải /64 với IPv6) tối đa 20 tài khoản trong 24 giờ (`REGISTER_LIMIT`, số tự chọn, đủ cho 10 người chung Wi-Fi). Đăng ký hỏng không tính, máy chủ tự vào localhost thì không giới hạn. Đếm trong bộ nhớ, nên chạy lại server là đếm lại từ đầu.
- Sao lưu tự động: lúc khởi động và mỗi ngày một lần, vào `data/backups/accounts-<ngày>.db`, giữ 14 bản mới nhất. Bản này nằm cùng ổ đĩa; muốn phòng hỏng máy thì thỉnh thoảng chép thư mục đó đi nơi khác.
- Khôi phục: tắt server, xoá `data/accounts.db-wal` và `data/accounts.db-shm` nếu có, chép bản sao lưu đè lên `data/accounts.db`, rồi mở lại.
- Sao lưu tay: tắt server rồi chép cả thư mục `data/`. Chép riêng `accounts.db` lúc server đang chạy có thể thiếu dữ liệu còn nằm trong file `-wal`.
- Cược Tài Xỉu và Baccarat đang treo nằm trong bảng `open_bets`, đổi cùng giao dịch với ví. Server tắt ngang thì lần mở sau hoàn lại. Bet Bóng dùng `data/football_open.json`.

## Chat
- Phòng chờ ARAM có khung chat riêng. Trong trận ARAM và VALORANT dùng chung `public/js/matchChat.js`: Enter chat với đội, Shift + Enter chat cả phòng, không có đồng đội thì Enter là cả phòng.
- Tin `chat` (ARAM) và `fps_chat` (VALORANT). Server lọc người nhận theo đội (`to: "team"`, chỉ khi đang đấu), client không nhận được tin riêng của đội kia.
- Số tự chọn: tối đa 120 chữ một tin, 6 tin trong 8 giây (`CHAT_BURST`, `CHAT_WINDOW`), tin mờ dần sau 9 giây.

## Bảng online và bảng đại gia
- Chủ dự án chọn chỗ hiện (23/12): màn PLAY (chọn chế độ) và sảnh 7xbet, không để ở sảnh chính.
- Client (`public/js/lobbyBoards.js`) hỏi `lobby_boards` mỗi 5 giây, chỉ khi một trong hai màn đó đang hiện và tab đang mở. Server trả người online kèm việc đang làm, và top 10 số dư VNĐ (đọc DB nhiều nhất 5 giây một lần).
- Mở nhiều tab cùng tài khoản chỉ tính một người. Số dư là tiền trong ví, không tính tiền đang cược hay giá trị vật phẩm.

## Trao đổi (TRADE) ở sảnh
- `server/trade.py` giữ lời mời và bàn trao đổi, `public/js/trade.js` vẽ giao diện, tin WebSocket bắt đầu bằng `trade_`.
- Chỉ đổi vật phẩm. Chủ dự án chốt 23/12: không cho đổi VNĐ, và server không có đường nào chuyển tiền giữa hai tài khoản.
- Mời, nhận lời, đặt đồ, cả hai khóa, cả hai xác nhận. Đổi đồ thì cả hai bị mở khóa; lệnh khóa và xác nhận kèm `rev` để không tráo đồ phút chót.
- Đồ chỉ rời tài khoản trong `AccountStore.execute_trade`, một giao dịch SQLite. Hủy hay rớt mạng trước đó thì không mất gì. Mỗi lần đổi ghi một dòng vào bảng `trades` (hai cột `money_a`, `money_b` là của bản đầu, giờ luôn bằng 0).
- Kho đồ không chứa hai món giống nhau, nên không đưa được món người kia đã có. Món đang đeo mà đưa đi thì tự tháo.
- Đang chọn tướng, trong trận ARAM hoặc trong phòng VALORANT thì không mời được.
- Số tự chọn: lời mời hết hạn sau 30 giây, bị từ chối thì chờ 10 giây mới mời lại người đó.

## Mở cho bạn bè từ máy ở nhà
Bấm đúp `mo-server.bat` (chạy `mo_server.py`): mở server, xin link Cloudflare, chép link vào clipboard và giữ máy không tự Sleep. Server lỗi thì tự mở lại. Nó tự kiểm tra link và báo khi vào được (hỏi DNS thẳng Cloudflare/Google để Windows không nhớ nhầm "link không tồn tại"). Trong cửa sổ đó gõ `R` để chạy lại server với code mới mà giữ link, `K` để kiểm tra link, `L` để xin link mới, `Q` để tắt.

Server nén file chữ (js, css, html, json) khi gửi và cho trình duyệt giữ bản cũ nhưng luôn hỏi lại bằng ETag, nên F5 là thấy code mới.

Three.js r160 nằm sẵn trong `public/vendor/three/` (bản rút gọn, cùng các addon game đang dùng, thêm `SkeletonUtils` và `RoomEnvironment`), nên game không tải gì từ trang ngoài. Cần addon khác thì chép từ gói npm `three
0.160.0`, thư mục `examples/jsm/`, vào `public/vendor/three/addons/` đúng đường dẫn con; `tests/test_vendor.py` báo nếu thiếu file. Mô hình `.glb` xuất từ Blender thì đừng bật nén Draco, vì chưa có bộ giải nén.

Mở bằng tay:
```powershell
cd D:\DTK\Game
python server/app.py
# cửa sổ khác:
cloudflared tunnel --protocol http2 --url http://localhost:8080
```
- Luôn dùng `--protocol http2`. Từ giữa tháng 12/2026 link mới của Cloudflare có thể mất 5 đến 20 phút mới vào được: để yên cửa sổ, **đừng chạy lại**, vì link mới lại phải chờ từ đầu.
- Cập nhật code chỉ cần chạy lại `python server/app.py`; link cloudflared giữ nguyên. Máy Sleep là mất kết nối.
- Dự phòng: `tailscale funnel 8080` (link cố định, bạn bè không cần cài), hoặc cả nhóm cài Tailscale để nối thẳng, thường ít trễ hơn. Độ trễ thực tế chưa đo.
- Muốn chạy 24/7: hướng dẫn trong `oracle-free.md`. Đăng ký Oracle đang bị lỗi và chờ hỗ trợ. `render.yaml` dùng được cho Render, nhưng gói miễn phí sẽ ngủ và ổ đĩa không giữ `data/`.
