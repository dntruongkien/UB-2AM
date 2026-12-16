# Bước 1: Đặc tả sản phẩm (SPEC) — Game MOBA 2D (Max 5v5)

## 1. Tổng quan dự án
- **Thể loại:** Game MOBA đối kháng 2D góc nhìn từ trên xuống (Top-down), thời gian thực.
- **Quy mô trận đấu:** Tối đa **5v5** (linh hoạt 1v1, 2v2, 3v3, 5v5; hỗ trợ thêm Bot AI lấp chỗ trống).
- **Chế độ chơi (MVP):** Tạo phòng tự do (Custom Room) & gửi mã/link mời bạn bè vào chơi cùng.
- **Phong cách đồ họa:** Hoạt hình 2D tối giản (Minimalist Cartoon — nét viền rõ, màu sắc tương phản cao, hiệu ứng kỹ năng dễ nhìn).
- **Nền tảng mục tiêu:** Chạy trực tiếp trên trình duyệt Web (HTML5 Canvas + JavaScript/TypeScript) kết nối qua Server Node.js + WebSocket (chơi được cả qua Wi-Fi/LAN lẫn Internet khi deploy server).
- **Tính mở rộng nhân vật:** Tách rời dữ liệu tướng (chỉ số, bộ kỹ năng, sprite/hình ảnh) khỏi engine cốt lõi để người dùng tự thêm/cập nhật nhân vật sau này.

---

## 2. Vòng lặp gameplay cốt lõi (Core Gameplay Loop)
1. **Vào phòng & Chọn tướng:** Người chơi tạo/nhập mã phòng -> Chọn phe (Đội Xanh / Đội Đỏ) -> Chọn tướng -> Sẵn sàng -> Đếm ngược vào trận.
2. **Giai đoạn đi đường (Laning):**
   - Lính (Minion) tự động sinh ra theo đợt từ Nhà chính 2 phe, di chuyển dọc theo đường và tấn công mục tiêu gần nhất.
   - Người chơi tiêu diệt lính/quái/tướng địch để nhận **Kinh nghiệm (EXP)** (lên cấp, tối đa cấp 15) và **Vàng (Gold)** (mua trang bị tăng chỉ số).
3. **Giao tranh & Đẩy trụ:**
   - Tướng sử dụng đòn đánh thường + 3 kỹ năng cơ bản (`Q`, `W`, `E`) + 1 Chiêu cuối (`R`) + Phép bổ trợ (`D`/`F` như Tốc biến, Hồi máu).
   - Phá hủy các Trụ bảo vệ (Turret) theo thứ tự từng lớp trước khi tiếp cận Nhà chính.
4. **Kết thúc trận:** Phá hủy **Nhà chính (Nexus/Core)** của đối phương để giành chiến thắng (hoặc kích hoạt bỏ phiếu đầu hàng).

---

## 3. Hệ thống Bản đồ (Map)
- **Bố cục:** Bản đồ đối xứng 2 góc (Đội Xanh góc dưới-trái, Đội Đỏ góc trên-phải).
- **Thành phần trên bản đồ:**
  - **Đường (Lanes):** 3 đường (Top, Mid, Bot) hoặc bản đồ 1–2 đường nhịp độ nhanh (sẽ chốt ở bước Clarify).
  - **Trụ bảo vệ (Turret):** Bắn tia năng lượng vào lính/tướng địch trong tầm; ưu tiên bắn lính trước, nhưng sẽ chuyển mục tiêu sang tướng địch nếu tướng đó tấn công tướng đồng minh trong tầm trụ.
  - **Bụi cỏ (Brush):** Tướng đứng trong bụi sẽ tàng hình với đội địch trừ khi địch bước vào cùng bụi, cắm mắt, hoặc tướng trong bụi tung đòn đánh/kỹ năng.
  - **Tế đàn (Fountain):** Điểm hồi sinh, hồi máu/năng lượng nhanh và mở Cửa hàng trang bị.
  - **Sông & Quái rừng (tùy chọn MVP):** Các bãi quái trung lập mang lại vàng/EXP hoặc bùa lợi.

---

## 4. Hệ thống Nhân vật (Custom Hero Architecture)
- **Giai đoạn MVP:** Cung cấp sẵn **4 tướng mẫu** đại diện 4 vai trò (Đấu sĩ, Xạ thủ, Pháp sư, Đỡ đòn) bằng hình khối/hoạt hình tối giản để kiểm thử toàn bộ cơ chế.
- **Cấu trúc mở rộng cho tướng tự tạo:**
  - Mỗi tướng được khai báo trong thư mục/file dữ liệu riêng (ví dụ `heroes/<hero_id>.json`) gồm: `id`, `name`, `role`, `baseStats` (HP, Mana, tốc độ chạy, sát thương, tầm đánh), `skills` (mô tả kỹ năng định hướng/vùng/nhắm mục tiêu, hồi chiêu, năng lượng tiêu hao), và `visual` (đường dẫn sprite sheet hoặc vector tối giản).
  - Cho phép thay thế hình ảnh hoặc thêm tướng mới mà không cần viết lại logic mạng hay va chạm.

---

## 5. Hệ thống Phòng chơi & Mời bạn bè (Lobby & Room)
- **Tạo phòng:** Đặt tên phòng (tùy chọn), chọn kích thước tối đa (1v1 đến 5v5), hệ thống sinh **Mã phòng** (6 ký tự) và **Link mời trực tiếp**.
- **Quản lý phòng:**
  - Chủ phòng có quyền đổi map/chế độ, thêm/xóa **Bot AI** vào các ô trống, kick người chơi, và bấm Bắt đầu.
  - Người chơi có thể chuyển phe (Xanh/Đỏ) tự do trước khi khóa đội hình.
- **Chat phòng & trong trận:** Khung chat text nhanh giữa các thành viên.

---

## 6. Giao diện người dùng (UI / HUD)
- **Màn hình ngoài trận:** Trang chủ (Nhập tên, Tạo phòng / Vào phòng bằng mã), Sảnh chờ (Chọn phe, thêm Bot, copy link mời), Màn hình Chọn tướng.
- **HUD trong trận:**
  - Góc dưới giữa: Thanh Máu/Năng lượng, ô 4 kỹ năng (`Q, W, E, R`) + phép bổ trợ + hiển thị thời gian hồi chiêu.
  - Góc dưới trái/phải: Bản đồ thu nhỏ (Minimap) hiển thị vị trí đồng đội, trụ, lính và địch trong tầm nhìn.
  - Góc trên phải: Bảng tỷ số (K/D/A), thời gian trận đấu, lượng Vàng.
  - Phím `B` (Biến về Tế đàn), `P` hoặc nút Cửa hàng (Mua nhanh trang bị), `Tab` (Xem bảng chỉ số 10 người).

---

## 7. Kiến trúc kỹ thuật & Mạng (Tech Stack)
- **Client:** HTML5 Canvas (Render 60fps), JavaScript/TypeScript, WebSocket Client.
- **Server:** Node.js + WebSocket (`ws` hoặc `Socket.IO`), mô hình **Authoritative Server** (Server tính toán vị trí, va chạm đạn, sát thương, máu, tầm nhìn để chống gian lận và đảm bảo đồng bộ 10 người).
- **Đồng bộ:** Server chạy vòng lặp mô phỏng (Tick rate 20–30Hz), gửi trạng thái rút gọn (snapshot) về Client; Client thực hiện nội suy (interpolation) để chuyển động mượt mà.
