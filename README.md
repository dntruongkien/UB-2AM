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

## Chơi qua Internet

### Netcode
- Server mô phỏng 120Hz (`map.tickRate` trong `shared/game_config.json`), gửi snapshot 60Hz (biến môi trường `SNAPSHOT_HZ`), nén permessage-deflate, mã hoá JSON 1 lần mỗi phe. Trên Windows server tự bật timer 1ms để tick đều nhịp.
- Mỗi kết nối có hàng đợi gửi riêng: người mạng chậm chỉ bị bỏ bớt snapshot cũ, không làm chậm cả phòng.
- Client (`public/js/netcode.js`): nội suy theo thời gian server (trễ tự điều chỉnh 30–200 ms theo độ dao động mạng, cả đạn bay); dự đoán chuyển động của tướng mình và đối chiếu lại theo số thứ tự input (`seq`/`ack`). Góc HUD hiện ping.
- Phím Q/E/R/Flash được gộp trong tick nên không bị mất khi mạng dồn gói.
- Rớt mạng: client tự kết nối lại bằng token (sessionStorage). Server giữ chỗ 60 giây khi đang trận, 15 giây ở sảnh.

### Cách mở server cho bạn bè
1. **Cloudflare Tunnel (nhanh, miễn phí, không cần mở port):** chạy `python server/app.py`, rồi ở cửa sổ khác chạy `cloudflared tunnel --url http://localhost:8080`. Gửi link `https://....trycloudflare.com` cho bạn bè.
2. **Mở port trên router:** forward TCP 8080 về máy chạy server, gửi `http://<IP-public>:8080`.
3. **Render / VPS:** repo có sẵn `render.yaml`. Chọn region Singapore cho ping thấp nhất ở Việt Nam. Gói free sẽ ngủ sau khoảng 15 phút không có ai.
