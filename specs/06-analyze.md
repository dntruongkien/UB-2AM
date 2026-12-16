# Bước 6: Phân tích rủi ro, ca biên & đối chiếu chéo (ANALYZE)

## 1. Đối chiếu chéo tính nhất quán (`Spec` ↔ `Clarify` ↔ `Plan` ↔ `Checklist` ↔ `Tasks`)
- **Chế độ chơi:** Đã loại bỏ hoàn toàn Bot AI; chỉ hỗ trợ người chơi thật tạo phòng và mời qua mã/link (max 5v5).
- **Điều khiển:** Thống nhất `WASD` di chuyển 8 hướng + Chuột ngắm & đánh thường + `Q/E/R` kỹ năng + `Space` Tốc biến.
- **Bản đồ & Tiến trình:** 1 đường lớn (`3400 x 900`), không Shop, không Quái rừng; sức mạnh chỉ tăng theo Level (1–15).
- **Nhân vật:** Cấu trúc Procedural Cartoon Rig có animation chuyển động (`idle`, `walk`, `attack`, `skill`), tách dữ liệu trong `shared/heroes.js`.

---

## 2. Phân tích rủi ro kỹ thuật & Phương án xử lý

### Rủi ro 1: Giật/khựng hình khi đồng bộ mạng 30Hz
- **Nguyên nhân:** Server gửi trạng thái 30 lần/giây, nếu Client vẽ trực tiếp sẽ bị giật ở màn hình 60Hz–144Hz.
- **Giải pháp:** Client dùng **Snapshot Interpolation** (nội suy giữa 2 gói tin gần nhất, trễ ~50–66ms) để chuyển động mượt 60fps. Riêng góc xoay ngắm chuột của chính người chơi được phản hồi tức thì ở Client.

### Rủi ro 2: Lộ vị trí tướng trong Bụi cỏ
- **Nguyên nhân:** Nếu Server gửi toàn bộ tọa độ tướng rồi để Client tự ẩn, người chơi biết kỹ thuật có thể xem packet mạng để gian lận.
- **Giải pháp:** **Server-side Fog of War**: Server lọc danh sách thực thể theo từng phe trước khi gửi. Tướng đứng trong bụi cỏ chỉ được gửi sang phe địch khi: (a) có tướng/lính địch ở trong cùng bụi cỏ, hoặc (b) tướng đó vừa đánh/tung chiêu trong `1.5s` gần nhất.

### Rủi ro 3: Kẹt va chạm quanh Trụ / Lính / Tướng
- **Nguyên nhân:** Va chạm cứng giữa nhiều lính và tướng ở 1 đường hẹp dễ gây kẹt hoặc rung lắc.
- **Giải pháp:** Va chạm cứng (push-out) chỉ áp dụng với biên bản đồ và công trình (Trụ, Nhà chính). Giữa các đơn vị di động (tướng-tướng, lính-lính) dùng lực tách mềm (soft separation) để đi xuyên/lách mượt mà.

### Rủi ro 4: Rớt mạng hoặc Chủ phòng thoát giữa chừng
- **Nguyên nhân:** Nếu chủ phòng thoát ở sảnh chờ, các thành viên còn lại bị kẹt không bắt đầu trận được.
- **Giải pháp:** `RoomManager` tự động chuyển quyền chủ phòng sang người chơi kế tiếp khi chủ phòng rời đi; tự động hủy phòng khi số người về `0`.

### Rủi ro 5: Quản lý Git & Cộng tác nhóm
- **Hiện trạng:** Máy đã cài `git 2.53.0`, đã khởi tạo nhánh `main` và `.gitignore`, nhưng chưa có `gh` CLI và chưa cấu hình `git user.name` / `user.email` toàn cục.
- **Giải pháp:** Tạo commit ban đầu sau khi cấu hình tên/email Git cục bộ; khi người dùng tạo repo trống trên GitHub/GitLab và cung cấp URL, gắn `remote origin` và push nhánh `main` lên để các nhà phát triển khác clone về làm việc chung.

---

## 3. Rà soát cân bằng gameplay ban đầu
- **Tốc độ di chuyển:** Tướng `260 px/s`, Lính `135 px/s` (đảm bảo tướng dễ né chiêu và tiếp cận/rút lui).
- **Thời gian hồi sinh:** `4s + Level * 1s` (tối đa `19s` ở Level 15) — đầu trận giao tranh liên tục, cuối trận đủ thời gian đẩy trụ kết thúc ván.
- **Đợt lính:** Sinh mỗi `22s` (3 lính cận chiến + 1 lính đánh xa) để nhịp độ bản đồ 1 đường luôn sôi động.
- **Sát thương trụ:** Bắn mỗi `1.2s`, sát thương đủ để tướng cấp thấp không thể băng trụ lâu nếu không có lính đi cùng.
