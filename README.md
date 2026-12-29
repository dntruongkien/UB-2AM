# UB-2AM

Game nhiều người chơi chạy thẳng trên trình duyệt, đồ họa 3D. Một máy mở server, bạn bè vào bằng link, không cần cài gì.

## Chế độ chơi

| Chế độ | Nội dung |
|---|---|
| **ARAM** | MOBA tối đa 5v5, một đường, 10 tướng. Phá nhà chính của đối phương để thắng. Vào bằng mã phòng 6 ký tự. |
| **VALORANT** | Bắn súng góc nhìn thứ nhất, tối đa 10 người, đặt và gỡ bom trên map THPT Uông Bí. Đội thắng 8 hiệp trước là thắng. Vào bằng mã phòng 5 ký tự. Có thêm bãi tập The Range. |
| **7xbet** | Tài Xỉu, Baccarat và Bet Bóng, mọi người ngồi chung bàn. Chỉ dùng tiền ảo trong game, không nạp hay rút tiền thật. |
| **Trái Lạ** | Thế giới chung trên map THPT Uông Bí, góc nhìn thứ ba. Cày quái, làm nhiệm vụ, ăn trái lấy chiêu, hạ boss, săn người chơi khác. Tiến trình lưu theo tài khoản. |

FC Online mới có thẻ "sắp ra mắt", chưa chơi được.

Ngoài trận còn có cửa hàng mở hòm skin súng, kho đồ, trao đổi vật phẩm giữa hai người chơi (TRADE), bảng người đang online và bảng đại gia.

Phải đăng ký tài khoản mới chơi được. Game chưa có bot, nên trận ARAM hay VALORANT cần người thật ở cả hai đội. Ai quên mật khẩu thì chủ server đặt lại bằng `dat-lai-mat-khau.bat`.

### Tướng ARAM

| Vai trò | Tướng |
|---|---|
| Đấu sĩ | Kiên, Dũng, Đạt Trịnh, Đăng, Vanh |
| Xạ thủ | Bách, Kai |
| Hỗ trợ | Minh, Minh Anh |
| Đỡ đòn | The Anh |

Không có shop trang bị trong trận: tướng mạnh lên theo cấp, tối đa cấp 15.

## Chạy trên máy

Cần Python 3 và trình duyệt có WebGL. Three.js nằm sẵn trong repo, nên chơi trong mạng LAN không cần Internet.

```bash
pip install -r requirements.txt
python server/app.py
```

Mở `http://localhost:8080`. Người cùng Wi-Fi vào bằng địa chỉ LAN in trong cửa sổ server.

## Mở cho bạn bè qua Internet

Trên Windows, cài cloudflared một lần:

```powershell
winget install Cloudflare.cloudflared
```

Sau đó bấm đúp `mo-server.bat`. Nó mở server, tạo link Cloudflare, chép link vào clipboard và báo khi link vào được. Link mới có thể mất 5 đến 20 phút mới hoạt động, cứ để yên cửa sổ. Trong cửa sổ đó, gõ một chữ rồi Enter:

| Phím | Việc |
|---|---|
| `R` | Chạy lại server để nhận code mới, giữ nguyên link |
| `K` | Kiểm tra link ngay |
| `L` | Xin link mới, chỉ dùng khi link cũ hỏng |
| `Q` | Tắt tất cả |

Cách mở bằng tay và các lựa chọn khác nằm trong [docs/ban-giao/server.md](docs/ban-giao/server.md). `render.yaml` dùng được cho Render, nhưng gói miễn phí không giữ thư mục `data/`, nên tài khoản sẽ mất khi dịch vụ khởi động lại.

## Điều khiển

**ARAM** (đổi được phím Q, E, R và Space trong cài đặt)

| Phím | Việc |
|---|---|
| `W` `A` `S` `D` | Di chuyển |
| Chuột trái | Đánh thường về phía con trỏ |
| `Q` `E` `R` | Dùng chiêu |
| `Ctrl` + `Q` `E` `R`, hoặc `1` `2` `3` | Nâng chiêu |
| `Space` | Tốc biến |
| `Tab` | Bảng chỉ số |
| `Enter`, `Shift` + `Enter` | Chat với đội, chat cả phòng |
| Lăn chuột | Phóng to, thu nhỏ |

**VALORANT** (cần chuột và bàn phím)

| Phím | Việc |
|---|---|
| `W` `A` `S` `D` | Di chuyển |
| `Shift` | Đi bộ, không phát tiếng bước chân |
| `C` hoặc `Ctrl` | Ngồi |
| `Space` | Nhảy |
| `1` `2` `3` | Súng chính, súng phụ, dao |
| `4` `5` `6` | Lựu đạn, khói, chớp sáng |
| `Q` | Đổi về món vừa cầm |
| `R` | Nạp đạn |
| `B` | Mua đồ đầu hiệp |
| `F` | Giữ để đặt hoặc gỡ bom; ở chỗ khác thì ngắm súng |
| `Tab` | Bảng điểm |
| `Enter`, `Shift` + `Enter` | Chat với đội, chat cả phòng |

**Trái Lạ** (cần chuột và bàn phím)

| Phím | Việc |
|---|---|
| `W` `A` `S` `D` | Di chuyển |
| `Space` | Nhảy, bấm lần nữa để nhảy tiếp |
| `Q` | Lướt né đòn |
| Chuột trái | Đấm, giữ để đấm liên tục |
| `Z` `X` `C` `V`, hoặc `1` đến `4` | Bốn chiêu của trái |
| `E` | Nói chuyện, nhặt trái |
| `B` | Túi trái, chỉ số, ngoại hình |
| `Tab` | Người đang chơi |
| `Enter` | Chat |
| Lăn chuột | Kéo camera gần, xa |

## Dành cho người sửa code

Server Python (aiohttp) giữ luật chơi, client là Three.js r160 viết bằng ES module, không có bước build.

| Thư mục | Nội dung |
|---|---|
| `server/` | HTTP, WebSocket, luật từng chế độ, tài khoản |
| `shared/game_config.json` | Số liệu tướng và bản đồ ARAM |
| `shared/fruit_config.json` | Số liệu Trái Lạ |
| `public/` | Giao diện, đồ họa, âm thanh |
| `tests/` | Kiểm thử |
| `docs/ban-giao/` | Tài liệu chi tiết từng phần |

Biến môi trường:

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `PORT` | `8080` | Cổng server |
| `SNAPSHOT_HZ` | `60` | Số lần gửi trạng thái ARAM mỗi giây |
| `UB2AM_DB` | `data/accounts.db` | File tài khoản. Khi thử nghiệm hãy trỏ sang file tạm |

Chạy kiểm thử (các lệnh `node` cần Node.js):

```bash
python -m unittest discover -s tests
node tests/test_dice_rng.mjs
node tests/test_input_blur.mjs
node tests/test_minimap_intel.mjs
node tests/test_skill_audio.mjs
```

`data/` chứa tài khoản của người chơi, đã nằm trong `.gitignore`; đừng đưa lên GitHub.

Trước khi sửa, đọc [CLAUDE.md](CLAUDE.md) rồi tới [docs/ban-giao/README.md](docs/ban-giao/README.md).
