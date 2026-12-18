# UB-2AM — MOBA 2D (Max 5v5)

Game đối kháng MOBA 2D chạy trực tiếp trên trình duyệt web, kiến trúc **Authoritative Server 60Hz** + **Client Unlocked FPS** (60 / 120 / 144+ FPS).

## Tính năng hiện tại (MVP)
- **Phòng tự do (Custom Room):** Tạo phòng sinh mã 6 ký tự + link mời `?room=CODE`, chọn phe Xanh/Đỏ (tối đa 5v5, không Bot AI).
- **Điều khiển:** `WASD` di chuyển 8 hướng, **Chuột trái** đánh thường theo hướng con trỏ, **`Q` / `E` / `R`** kỹ năng, **`Space`** Tốc biến, **`Tab`** xem bảng chỉ số.
- **Bản đồ 1 đường lớn:** Tế đàn hồi máu, 2 Trụ bảo vệ + 1 Nhà chính mỗi phe (bảo vệ theo lớp), 4 Bụi cỏ ẩn tầm nhìn phía Server, lính sinh theo đợt.
- **Tiến trình:** Không Shop, không Quái rừng — chỉ tăng sức mạnh theo **Level (1–15)** từ EXP.
- **7 tướng có animation:** Kiên, Bách, The Anh, Dũng, Minh, Minh Anh và Đạt Trịnh.

## Cách chạy & chơi thử với bạn bè
1. Cài thư viện (chỉ cần 1 lần):
   ```bash
   pip install -r requirements.txt
   ```
2. Chạy server:
   ```bash
   python server/app.py
   ```
3. Mở trình duyệt vào `http://localhost:8080` (hoặc gửi địa chỉ `LAN` in trên terminal cho bạn bè cùng Wi-Fi).
4. **Chơi qua Internet:** Deploy miễn phí bằng file `render.yaml` lên Render.com, hoặc chạy `cloudflared tunnel --url http://localhost:8080` để lấy link HTTPS gửi bạn bè ngay.

## Chạy kiểm thử tự động
```bash
python -m unittest discover -s tests -v
```
