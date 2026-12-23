# Server, netcode, tài khoản, mở cho bạn bè

## Netcode
- ARAM mô phỏng 120 tick/giây, gửi 60 snapshot/giây. Mỗi kết nối có hàng đợi gửi riêng. Trên Windows server bật timer 1 ms.
- `public/js/netcode.js`: nội suy có độ trễ tự chỉnh, dự đoán tướng của mình bằng `seq`/`ack`.
- Rớt mạng: giữ chỗ 60 giây trong trận, 15 giây ở sảnh, token trong `sessionStorage`. Tự bấm thoát trận (`leave_room`) thì rời hẳn, không giữ chỗ.

## Tài khoản
- `server/accounts.py`: SQLite `data/accounts.db`, mật khẩu băm scrypt, phiên 30 ngày, API `/api/*`, WebSocket nhận `?auth=`.
- Chủ dự án chốt: **bắt buộc đăng nhập**, không có khách. Tên trong game khác tên tài khoản, chọn ngay sau khi đăng ký.
- Kết quả trận lưu khi nhà chính sập hoặc đầu hàng.
- Mỗi lần khởi động, server cộng 1.000.000 VNĐ ảo cho mọi tài khoản (`SERVER_START_BONUS` trong `app.py`).
- Sao lưu: tắt server rồi chép cả thư mục `data/`. Chép riêng `accounts.db` lúc server đang chạy có thể thiếu dữ liệu còn nằm trong file `-wal`.

## Mở cho bạn bè từ máy ở nhà
Bấm đúp `mo-server.bat` (chạy `mo_server.py`): mở server, xin link Cloudflare, chép link vào clipboard và giữ máy không tự Sleep. Server lỗi thì tự mở lại. Trong cửa sổ đó gõ `R` để chạy lại server với code mới mà giữ link, `L` để xin link mới, `Q` để tắt.

Server nén file chữ (js, css, html, json) khi gửi và cho trình duyệt giữ bản cũ nhưng luôn hỏi lại bằng ETag, nên F5 là thấy code mới.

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
