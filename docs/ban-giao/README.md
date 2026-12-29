# Bàn giao UB-2AM

Chụp ngày 23/12/2026 từ `D:\DTK\Game` (máy chủ dự án). Các file `aram.md`, `valorant.md`, `7xbet.md`, `server.md` cạnh đây giữ chi tiết từng mảng.

## Trạng thái code
Trước lần bàn giao này, `main` trên GitHub dừng ở `ca77c32` và thiếu rất nhiều phần chỉ có trên máy: Baccarat, Bet Bóng, kho đồ, animation tướng mới, nhân vật VALORANT mới, giáp, hoàn đồ, cân bằng tướng. Commit bàn giao gom tất cả: 23 file sửa, 35 file mới.

- Bản chụp này là bản đầy đủ nhất. Nó đã gồm nội dung của PR 3 (tài khoản), PR 4 (map, đồ họa) và nhánh `claude/project-thread-nmphhz` (Đăng, chiêu R). **Đừng gộp các nhánh đó sau bản này**: chúng dựa trên code cũ hơn và sẽ gây xung đột hoặc kéo code cũ về.
- Không nằm trong git: `data/accounts.db` (tài khoản, ví, đồ đã mua) và `.trash/` (file tạm của các lần sửa trước).

Kiểm tra lúc chụp: 112 test, 111 đạt, 1 đỏ (`test_bach`, do test cũ, lý do ghi trong `CLAUDE.md`). Trang chủ mở không lỗi, đăng ký được, 12 module lớn nạp được. Chưa đo FPS trên card đồ họa thật và chưa có trận 5v5 thật nào được ghi nhận.

Sau đó (23/12): `test_bach` đã sửa theo chiêu Q mới, sau khi gộp PR 6 đến 21, 178 test đều đạt; ngày 24/12 gộp thêm PR 23 đến 31, 223 test đều đạt. Trận 5v5 giả lập (10 kết nối, bot điều khiển) chạy đúng ở cả ARAM và VALORANT; trận với 10 người thật vẫn chưa có.

## Đã có
- **ARAM:** 10 tướng, cả 10 đủ Q/E/R. Map, trụ, lính, animation mới. Phòng bằng mã, tự kết nối lại, đầu hàng, thoát trận, đổi phím.
- **VALORANT:** phòng 2 đội tối đa 10 người, thắng 8 hiệp, mua súng/giáp/lựu đạn, hoàn đồ, gỡ bom một nửa, xem đồng đội sau khi chết, tiếng bước chân, map THPT Uông Bí, bãi tập The Range, chế độ khám phá map.
- **7xbet:** Tài Xỉu, Baccarat (Đăng chia bài), Bet Bóng 3 phút có kèo đổi theo trận, cược xiên, rút tiền sớm.
- **Trái Lạ:** thế giới chung trên map trường, cày quái theo cấp, nhiệm vụ, 6 trái mỗi trái 4 chiêu, 2 boss, đánh người chơi, lưu tiến trình theo tài khoản. Xem `trai-la.md`.
- **Chung:** bắt buộc đăng nhập, ví tiền ảo, shop, hòm súng, kho đồ kiểu VALORANT, trao đổi vật phẩm ở sảnh (không đổi VNĐ), bảng người online và bảng đại gia (màn PLAY và 7xbet), ba mức đồ họa.

## Đang chờ chủ dự án
1. Chơi thử rồi nhận xét **Đăng** và ba chiêu R mới của **Minh Anh, Đạt Trịnh, Dũng**. Bot cho thấy Dũng giảm từ khoảng 50% xuống 43% thắng ở 5v5.
2. Xe đỗ ở map trường từng được báo mất khi để đồ họa Thấp; chưa tái hiện được. Nếu còn, cần ảnh và tên card đồ họa.
3. Đăng ký Oracle Cloud miễn phí bị lỗi, đang chờ hỗ trợ trả lời. Tạm thời tự mở server ở nhà.

Đã chốt 23/12: giữ nguyên R của Kiên (sống lại có R ngay nếu chưa bắn Mũi Tên Indra) và khói Q của Bách (cả hai đội đều thấy).

## Chưa làm
- Chủ dự án chưa chơi thử **Trái Lạ**; mọi con số là Claude chọn.
- Chủ dự án chưa chơi thử chiêu mới của **Vanh** và **Kai**; mọi con số là Claude chọn.
- Chế độ FC Online.

## Công cụ kèm theo (`cong-cu/`)
Đây là script dùng riêng lúc phát triển. Nhiều script còn đường dẫn `/tmp/...` cũ, sửa trước khi chạy.

| Thư mục | Dùng để |
|---|---|
| `valorant-kiem-thu/` | Thử VALORANT bằng Playwright. `mk.sh` dựng bản sao game với giờ ngắn; `full.js` trận 2 người 9 hiệp, `solo.js` bãi tập, `re.js` thoát và vào lại, `arm.js` giáp, `ref.js` hoàn đồ, `shop.js` bảng mua, `move.js` chặn chạy quá nhanh và đếm đạn (cần `MOVE=True`), `spec.js` trận 4 người thử bước chân, xem đồng đội, gỡ nửa bom, `ch.js` vùng trúng đạn |
| `kiem-tra-5v5/mang.py` | Bật server thật, cho 10 kết nối vào ARAM và VALORANT: luật phòng, nhịp gửi, rớt mạng, lưu kết quả |
| `can-bang-bot/` | Bot đấu bằng chính `GameEngine` để đo cân bằng. Biến `GAME` trỏ tới thư mục game |
| `map-truong/sight.py` | Tính lúc hai đội sớm nhất nhìn thấy nhau; chạy lại sau khi dời xe hoặc điểm xuất phát |
| `skin-sung/` | `grid.py`, `preview.js`, `range.js` cho skill "dung-skin-sung-3d" |
| `blender/` | Script dựng súng và skin xịn bằng Blender (`pip install bpy`), xuất ra `public/models/*.glb`; xem mục súng Blender trong `valorant.md` |
