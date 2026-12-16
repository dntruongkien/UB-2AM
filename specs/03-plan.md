# Bước 3: Kế hoạch kiến trúc & kỹ thuật (PLAN)

## 1. Lựa chọn công nghệ (Tech Stack)
- **Backend (Authoritative Server):** Node.js + Express (phục vụ file tĩnh của game) + `ws` (WebSocket thuần, độ trễ thấp, nhẹ).
- **Frontend (Client):** HTML5 Canvas 2D + Vanilla JavaScript (ES Modules) + Web Audio API (tạo âm thanh tổng hợp không cần tải file ngoài).
  - *Lý do chọn Vanilla JS + 1 server Express/WS:* Không cần bước build phức tạp, chỉ cần `npm start` là chạy cả Web lẫn Socket trên **cùng 1 cổng (port)**, cực kỳ thuận tiện để tunnel hoặc deploy lên Render/Railway cho bạn bè vào link chơi ngay.

---

## 2. Cấu trúc thư mục dự án (`D:\DTK\Game\`)
```text
D:\DTK\Game\
├── package.json
├── render.yaml               # Cấu hình deploy 1-click lên Render.com
├── specs/                    # Tài liệu 9 bước (spec, clarify, plan, ...)
├── shared/
│   ├── constants.js          # Kích thước map 1 đường, vị trí trụ, bụi cỏ, tốc độ tick
│   └── heroes.js             # Định nghĩa chỉ số, kỹ năng & cấu hình visual rig của tướng
├── server/
│   ├── index.js              # HTTP + WebSocket Server
│   ├── RoomManager.js        # Quản lý phòng (tạo mã, link mời, chọn phe, max 5v5)
│   └── GameEngine.js         # Vòng lặp 30Hz: WASD, va chạm, lính, trụ, đạn, EXP/Level
└── public/
    ├── index.html            # Giao diện Lobby, Chọn tướng, Canvas & HUD
    ├── css/style.css         # Style UI tối giản
    └── js/
        ├── main.js           # Điều phối màn hình & WebSocket client
        ├── input.js          # Bắt phím WASD, Q/E/R/Space, chuột trái + tọa độ ngắm
        ├── renderer.js       # Vẽ bản đồ 1 đường, bụi cỏ, trụ, lính, skill, minimap
        ├── animator.js       # Vẽ nhân vật hoạt hình tối giản có chuyển động (walk/idle/attack)
        └── audio.js          # Âm thanh hiệu ứng Web Audio API
```

---

## 3. Thiết kế chi tiết các hệ thống cốt lõi

### A. Hệ thống Phòng & Mời bạn bè (`RoomManager.js`)
- Tạo phòng -> Sinh mã 6 ký tự ngẫu nhiên (ví dụ `AB12CD`) + URL mời dạng `https://<domain>/?room=AB12CD`.
- Người chơi vào link sẽ tự điền mã phòng, nhập tên và chọn phe **Đội Xanh** hoặc **Đội Đỏ** (tối đa 5 người mỗi phe).
- Chủ phòng bấm **Vào chọn tướng** -> Mọi người có 30 giây chọn tướng (hoặc khóa sớm khi tất cả đã sẵn sàng) -> Bắt đầu trận.

### B. Bản đồ 1 đường lớn (`constants.js`)
- Kích thước thế giới: `3400 x 900` px (ngang dài, hành lang rộng).
- Bố cục đối xứng:
  - **Tế đàn Xanh** (`x: 0..220`) — hồi máu nhanh khi đứng trong vùng.
  - **Nhà chính Xanh** (`x: 360`) -> **Trụ 1** (`x: 780`) -> **Trụ 2** (`x: 1220`).
  - **Khu giao tranh giữa bản đồ** (`x: 1220..2180`): Có 4 **bụi cỏ** bố trí dọc hai bên mép đường để phục kích / ẩn thân.
  - **Trụ 2 Đỏ** (`x: 2180`) -> **Trụ 1 Đỏ** (`x: 2620`) -> **Nhà chính Đỏ** (`x: 3040`) -> **Tế đàn Đỏ** (`x: 3180..3400`).
- Không cho phép tấn công Nhà chính khi Trụ phía trước chưa bị phá.

### C. Vòng lặp Server & Đồng bộ mạng (`GameEngine.js`)
- **Tick rate:** `30 ticks/giây` (33ms/tick).
- **Chuyển động:** Client gửi input `{ up, down, left, right, aimAngle, actions }` lên Server; Server tính vị trí mới, kiểm tra biên bản đồ và va chạm vật cản.
- **Tầm nhìn bụi cỏ:** Server kiểm tra nếu tướng A đứng trong bụi cỏ mà không có tướng địch nào trong cùng bụi (và A chưa đánh/tung chiêu trong 1.5s gần nhất), Server tạm ẩn tọa độ của A khỏi gói tin gửi cho đội địch.
- **Nội suy Client:** Client nhận snapshot 30Hz và nội suy vị trí mượt mà lên 60fps.

### D. Hệ thống Level (Không Shop, Không Quái rừng)
- Lính (3 lính cận chiến + 1 lính đánh xa) sinh ra mỗi 25 giây từ hai Nhà chính, chạy dọc trục giữa và tự đánh mục tiêu địch gần nhất.
- Đứng gần lính địch chết hoặc hạ gục/hỗ trợ tướng địch nhận **EXP**.
- Lên cấp (tối đa Level 15) tự động tăng Máu tối đa, Sát thương, và cho điểm cộng kỹ năng (`Q`, `E`, `R`).

### E. Hệ thống Nhân vật có chuyển động (`animator.js` + `heroes.js`)
- Mỗi nhân vật được dựng theo cấu trúc **2D Procedural Cartoon Rig** (thân, đầu/mũ, 2 tay/vũ khí, 2 chân, bóng đổ):
  - **Idle:** Nhịp thở phập phồng nhẹ.
  - **Walk:** Hai chân bước xen kẽ, thân nhún nhẹ theo chu kỳ vận tốc, hướng mặt/vũ khí xoay theo góc chuột.
  - **Attack / Skill:** Tay/vũ khí giật hoặc vung mạnh theo hướng ngắm, kèm hiệu ứng vệt sáng/hạt.
- Cấu trúc này tách riêng thông số tạo hình (`palette`, `weaponType`, `headShape`, `aura`) trong `heroes.js`, sẵn sàng để bạn gửi đặc trưng nhân vật và mình thiết kế thêm tướng mới nhanh chóng.
