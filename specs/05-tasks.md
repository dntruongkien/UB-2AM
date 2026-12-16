# Bước 5: Danh sách đầu việc chi tiết (TASKS)

## Nhóm 1: Khởi tạo & Dữ liệu dùng chung (`Setup & Shared`)
- **T1:** Khởi tạo `package.json` (cài `express`, `ws`, script `start` và `test`) cùng file `render.yaml` để sẵn sàng deploy miễn phí.
- **T2:** Xây dựng `shared/constants.js` định nghĩa kích thước bản đồ 1 đường (`3400 x 900`), tọa độ Tế đàn, Nhà chính, Trụ 1 & 2 mỗi phe, 4 Bụi cỏ, tick rate (30Hz) và bảng EXP từ Level 1 đến 15.
- **T3:** Xây dựng `shared/heroes.js` định nghĩa cấu trúc tướng mở rộng (`visualRig`, chỉ số theo cấp, kỹ năng `Q/E/R`) và tạo sẵn 4 tướng mẫu (Đấu sĩ, Xạ thủ, Pháp sư, Đỡ đòn).

## Nhóm 2: Server, Phòng chơi & Game Engine (`Server`)
- **T4:** Tạo `server/index.js` chạy HTTP Server (phục vụ `public/` và `shared/`) kết hợp WebSocket Server trên cùng 1 port.
- **T5:** Xây dựng `server/RoomManager.js`: tạo phòng mã 6 ký tự, vào phòng qua link `?room=CODE`, đổi phe Xanh/Đỏ (tối đa 5 người/phe, không Bot AI), chọn tướng, xử lý rớt mạng/thoát phòng.
- **T6:** Xây dựng `server/GameEngine.js` (Cốt lõi): vòng lặp 30Hz, xử lý di chuyển `WASD` chuẩn hóa vector chéo, va chạm biên/công trình, đánh thường chuột trái và hệ thống đạn/va chạm.
- **T7:** Mở rộng `GameEngine.js` (Luật MOBA): sinh lính theo đợt, AI lính di chuyển & đánh nhau, Trụ ưu tiên bắn lính trước & bảo vệ theo lớp (Trụ 1 -> Trụ 2 -> Nhà chính), Tế đàn hồi máu/bắn địch, Bụi cỏ ẩn tầm nhìn.
- **T8:** Mở rộng `GameEngine.js` (Kỹ năng & Tiến trình): xử lý kỹ năng `Q/E/R` của 4 tướng + phép bổ trợ `Space` (Tốc biến), chia EXP & lên cấp 1–15, đếm ngược hồi sinh, kết thúc trận (Victory/Defeat).

## Nhóm 3: Giao diện, Điều khiển, Đồ họa & Âm thanh (`Client`)
- **T9:** Tạo `public/index.html` và `public/css/style.css` cho Trang chủ, Sảnh chờ, Chọn tướng, HUD trong trận (Máu/Mana, Level/EXP, 4 ô kỹ năng, Minimap, K/D/A), bảng `Tab` và màn hình Kết thúc trận.
- **T10:** Tạo `public/js/main.js` và `public/js/input.js`: kết nối WebSocket, tự nhận mã phòng từ URL, bắt phím `WASD`, `Q/E/R`, `Space`, chuột trái/tọa độ ngắm và nội suy snapshot 60fps.
- **T11:** Tạo `public/js/animator.js`: bộ vẽ nhân vật hoạt hình 2D tối giản **có chuyển động** (nhịp thở khi đứng, bước chân/nhún khi chạy, vung vũ khí/giật nòng khi đánh & tung chiêu).
- **T12:** Tạo `public/js/renderer.js`: vẽ bản đồ 1 đường, bụi cỏ (hiện mờ cho người đứng trong), trụ, nhà chính, lính, hiệu ứng kỹ năng, thanh máu/level và Minimap.
- **T13:** Tạo `public/js/audio.js`: tổng hợp âm thanh phản hồi bằng Web Audio API (bắn, trúng đòn, lên cấp, phá trụ, hạ gục) kèm nút Bật/Tắt tiếng.

## Nhóm 4: Kiểm thử & Triển khai (`Test & Deploy`)
- **T14:** Viết bộ test tự động (`tests/`) kiểm tra logic `RoomManager` (giới hạn 5v5, không Bot) và `GameEngine` (chuẩn hóa `WASD`, bảo vệ lớp trụ, ẩn bụi cỏ, EXP/Level, điều kiện thắng).
- **T15:** Kiểm thử chạy thực tế nhiều tab + viết hướng dẫn ngắn cách chơi thử cùng bạn bè qua LAN / Cloudflare Tunnel / Render.
