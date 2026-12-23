# 7xbet: Tài Xỉu, Baccarat, Bet Bóng

Toàn bộ là tiền ảo trong game để giải trí, không nạp hay rút tiền thật. Server giữ kết quả và ví; mọi người ở một bàn thấy cùng một ván.

Bấm 7xbet mở sảnh chọn trò, thoát trò nào cũng về sảnh. Thêm trò mới: một thẻ `.xb-card[data-xbet]` trong `#screen-xbet`, một nhánh ở đoạn `openXbetHub` trong `main.js`, một file server và một vòng lặp trong `app.py`.

Màu bị ngả xanh rêu, chữ tiêu đề tối đen là do Auto Dark Mode của Chrome đổi màu trang. Thẻ `color-scheme: only light` trong `index.html` chặn việc này; đừng đổi thành `dark`, đã thử và không chặn được.

## Tài Xỉu (`server/taixiu.py`, `taixiu.js`, `diceRng.js`)
- Bàn chạy liên tục: cược 15 giây, lắc 2 giây, mở 8 giây. Thắng nhận lại 1,98 lần tiền cược.
- Bảng top 10 đại gia: server tự đẩy **mỗi 2 phút**, không đẩy ngay khi cược hay trả thưởng (chủ dự án chốt).

## Baccarat (`server/baccarat.py`, `baccarat.js`, `baccaratTable.js`)
- 8 bộ bài, cược 20 giây, hiện kết quả 8 giây, rút lá thứ ba theo luật chuẩn. Đăng là người chia bài.
- Con 1:1, Cái 0,95:1, Hòa 8:1 (hoàn Con/Cái), Đôi 11:1. Không đặt cả Con lẫn Cái trong một ván. Tỷ lệ trả là Claude chọn.

## Bet Bóng (`server/football.py`, `football.js`, `footballPitch.js`)
- Cược trước trận 10 giây (chủ dự án chốt), hai hiệp 90 giây, nghỉ 10 giây, kết quả 14 giây. Chủ dự án yêu cầu trận dài 3 phút và mượt như thật.
- Kết quả được bốc từng giây, không định sẵn. Tỷ lệ cược = xác suất thật trừ phần lời nhà cái (`MARGIN`, 4 đến 12%). Sửa `_chain` hoặc bước mô phỏng thì phải sửa cả hai cho khớp; `tests/test_football.py` giả lập 1.600 trận để bắt lỗi này.
- Server chỉ gửi ý đồ bóng; `footballPitch.js` (`_direct()`, `_think()`) tự quyết đường chuyền từ vị trí cầu thủ. Đừng gắn lại bóng vào tọa độ server, đó là nguyên nhân giật trước đây.
- Năm loại kèo: thắng/hòa/thua, chấp, tổng bàn, đội ghi bàn tiếp, tỷ số. Đội hư cấu tên vùng ở Quảng Ninh.
- Cược xiên: 2 đến 4 cửa khác loại kèo trong cùng trận, không gồm tỷ số chính xác. Các cửa phụ thuộc nhau nên `ticket_probs` cộng xác suất trên từng tỷ số cuối; **đừng nhân tỷ lệ từng cửa**, người chơi sẽ lợi dụng được. Client gửi `fb_slip`, server báo giá mỗi giây. Hòa kèo một cửa thì hoàn tiền cả phiếu.
- Rút tiền sớm: `fb_cash`, trả 95% giá trị thật của phiếu, khoá cùng lúc với kèo, chỉ rút cả phiếu. Lời 8% của cược xiên và mức 95% là Claude chọn (`MARGIN["parlay"]`, `CASH_MARGIN`).
- Cược đang treo lưu ở `data/football_open.json` và được hoàn ở lần khởi động server sau.
- Thời gian hiện kết quả và mức lời là Claude chọn.
