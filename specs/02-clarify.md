# Bước 2: Làm rõ yêu cầu (CLARIFY)

Các quyết định đã thống nhất với người dùng để chốt phạm vi MVP:

1. **Chế độ chơi & Người tham gia:**
   - **Không** làm Bot AI.
   - Chỉ hỗ trợ người chơi thật trong phòng tự do (tối đa **5v5**, có thể bắt đầu ngay với 1v1, 2v2, v.v.).
2. **Hệ thống điều khiển:**
   - **WASD** để di chuyển 8 hướng.
   - **Chuột** để ngắm hướng: Chuột trái đánh thường, phím **`Q`**, **`E`**, **`R`** tung kỹ năng (kèm **`Space`** cho phép bổ trợ Tốc biến).
3. **Bản đồ (Map):**
   - Phát triển **1 đường lớn duy nhất** (kiểu ARAM) đối xứng 2 đầu: Tế đàn -> Nhà chính -> 2 Trụ bảo vệ mỗi phe -> Khu vực giao tranh trung tâm có bụi cỏ hai bên.
4. **Tiến trình sức mạnh trong trận:**
   - **Không** có Cửa hàng trang bị (Shop) và **không** có Quái rừng.
   - Sức mạnh tăng duy nhất qua **Level (Kinh nghiệm)** nhận được khi tiêu diệt lính và hạ gục/hỗ trợ tướng địch (tăng máu, sát thương và mở/nâng cấp kỹ năng).
5. **Nhân vật & Hoạt hình:**
   - Phong cách hoạt hình tối giản **có chuyển động** (animation đi bộ, đứng yên, đánh thường, tung chiêu — không phải ảnh tĩnh đứng yên).
   - Người dùng sẽ gửi đặc trưng nhân vật để thiết kế riêng ở bước sau; trước mắt chuẩn hóa cấu trúc nhân vật động (Rig/Frame animation) để dễ thay thế và bổ sung.
6. **Chơi thử Online sớm:**
   - Ưu tiên đóng gói Client + Server chạy chung 1 cổng để dễ mở port / tunnel (Cloudflare Tunnel, ngrok) hoặc deploy miễn phí (Render/Railway) cho bạn bè vào chơi thử ngay từ bản đầu.
