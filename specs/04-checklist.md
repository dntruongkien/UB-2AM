# Bước 4: Bộ tiêu chí nghiệm thu & Kiểm tra chất lượng (CHECKLIST)

Bộ checklist này dùng để đối chiếu ở các bước `analyze`, `test`, `implement` và `converge`, đảm bảo không sót yêu cầu nào từ `spec`, `clarify` và `plan`.

## 1. Phòng chơi & Kết nối Online (Lobby & Networking)
- [ ] Tạo phòng mới sinh mã 6 ký tự duy nhất và link mời trực tiếp (`?room=CODE`).
- [ ] Người chơi mở link mời sẽ tự động điền mã phòng, nhập tên và vào thẳng phòng.
- [ ] Cho phép chuyển phe (Đội Xanh / Đội Đỏ), giới hạn tối đa **5 người/phe** (tổng 10 người).
- [ ] **Không** có Bot AI trong phòng chờ lẫn trong trận đấu.
- [ ] Màn hình Chọn tướng cho phép từng người chọn 1 trong các tướng có sẵn và bấm Sẵn sàng.
- [ ] Xử lý ngắt kết nối an toàn (rời phòng giữa chừng không làm sập server hoặc treo phòng).

## 2. Điều khiển & Đồng bộ (Controls & Sync)
- [ ] Di chuyển bằng **`WASD`** 8 hướng, chuẩn hóa vận tốc chéo (đi chéo không nhanh hơn đi thẳng).
- [ ] Xoay hướng ngắm theo vị trí con trỏ chuột trên bản đồ.
- [ ] **Chuột trái:** Đánh thường theo tốc độ đánh (Attack Speed) của tướng.
- [ ] **`Q`, `E`, `R`:** Kích hoạt 3 kỹ năng riêng của tướng; **`Space`:** Phép bổ trợ Tốc biến (lướt một đoạn ngắn theo hướng chuột/di chuyển).
- [ ] Khóa điều khiển tấn công/kỹ năng khi tướng đang trong thời gian chờ hồi sinh.
- [ ] Server chạy tick 30Hz (Authoritative), Client nội suy vị trí mượt 60fps.

## 3. Bản đồ 1 đường & Luật MOBA (Map & Mechanics)
- [ ] Bản đồ 1 đường lớn đối xứng (`3400 x 900`) gồm: Tế đàn, Nhà chính, 2 Trụ mỗi phe, và các bụi cỏ ở khu vực giữa đường.
- [ ] Tế đàn hồi máu/năng lượng nhanh cho tướng cùng phe và chặn/gây sát thương lớn nếu tướng địch đi vào.
- [ ] Cơ chế bảo vệ lớp công trình: Phải phá Trụ 1 mới đánh được Trụ 2; phải phá Trụ 2 mới đánh được Nhà chính.
- [ ] Logic chọn mục tiêu của Trụ: Ưu tiên bắn lính trong tầm; tự động chuyển sang bắn tướng địch nếu tướng đó gây sát thương lên tướng đồng minh trong tầm trụ.
- [ ] Bụi cỏ: Tướng đứng trong bụi được ẩn với đội địch, trừ khi địch bước vào cùng bụi hoặc tướng đó vừa tấn công/tung chiêu (hiện hình trong 1.5s).
- [ ] Lính (Minion) tự sinh theo đợt từ 2 Nhà chính, di chuyển dọc đường và tấn công mục tiêu địch gần nhất.

## 4. Tiến trình Level & Hoạt hình Nhân vật
- [ ] **Không** có Cửa hàng trang bị (Shop) và **không** có Quái rừng.
- [ ] Nhận **EXP** khi đứng gần lính địch bị tiêu diệt hoặc khi hạ gục/hỗ trợ hạ gục tướng địch.
- [ ] Lên cấp (Level 1 -> 15) tự động tăng chỉ số (HP, Mana, Sát thương) và cho điểm cộng/nâng cấp kỹ năng `Q/E/R`.
- [ ] Nhân vật hoạt hình tối giản **có chuyển động thực**:
  - Trạng thái đứng yên (nhịp thở).
  - Trạng thái di chuyển (bước chân, vung tay/thân nhún).
  - Trạng thái đánh thường / tung chiêu (vung vũ khí/giật nòng + hiệu ứng kỹ năng).
- [ ] Dữ liệu tướng tách rời trong `shared/heroes.js` để dễ bổ sung nhân vật theo đặc trưng người dùng cung cấp.

## 5. Giao diện (HUD), Âm thanh & Chơi thử Online
- [ ] HUD trong trận hiển thị: Thanh Máu/Mana, Level & thanh EXP, 4 ô kỹ năng + thời gian hồi chiêu, Minimap, tỷ số K/D/A, đồng hồ trận đấu.
- [ ] Bảng `Tab` hiển thị chỉ số của toàn bộ người chơi trong trận.
- [ ] Màn hình Victory / Defeat khi Nhà chính nổ và nút quay lại phòng chơi tiếp.
- [ ] Âm thanh hiệu ứng cơ bản qua Web Audio API (có nút Bật/Tắt tiếng).
- [ ] Chạy được ngay qua `npm start` (LAN) và kèm cấu hình deploy miễn phí (Render) để bạn bè vào chơi online.
