# Bóng Rổ 2AM

Bóng rổ đường phố nửa sân, 1 vs 1 và 3 vs 3, đấu máy hoặc online. Là một môn của Thể Thao 2AM: mở bằng `the-thao/choi-the-thao.bat` (một máy) hoặc `the-thao/choi-online.bat` (có online), rồi Play, Bóng rổ. Quần áo, tóc lấy từ Customize của sảnh; đội khách tự đổi màu áo cho khác đội nhà.

## Luật
Theo 3x3 của FIBA: trong vạch cong 1 điểm, ngoài vạch 2 điểm, 12 giây mỗi lượt. Cướp được bóng hoặc bắt bóng bật của đối phương thì phải đưa ra ngoài vạch rồi mới được ném. Tới 7, 11 hoặc 21 điểm thì thắng. Khác luật thật: không thổi lỗi va chạm, ghi điểm xong hai đội xếp lại ở đỉnh vạch, không có giờ thi đấu chung.

## Phím (đổi được trong Cài đặt)
| Phím | Có bóng | Không có bóng |
|---|---|---|
| WASD, mũi tên | chạy | chạy |
| J, Space | giữ rồi thả để ném; bấm nhả thật nhanh là ném giả; gần rổ thành lên rổ, đang chạy nhanh thành úp | nhảy chắn, tranh bóng bật |
| K | chuyền theo hướng đang giữ; đồng đội đang lao vào rổ thành alley-oop | cướp; khi đội mình có bóng là xin bóng |
| L | rê qua người: ngang là đổi tay, về phía rổ là xoay, lùi là bước lùi, không hướng là khựng | giữ để bám người cầm bóng |
| Shift | chạy nhanh | chạy nhanh |
| I | gọi đồng đội chắn | |
| Q | | đổi người (3 vs 3) |

Tay cầm Xbox: X ném, A chuyền hoặc cướp, B rê, RT chạy nhanh, LT kèm, LB gọi chắn, RB đổi người. Esc tạm dừng.

## Khảo sát (31/12/2026)
Dựa trên bài đánh giá và trang giới thiệu, chưa chơi thử từng game.

| Game | Điều rút ra | Áp dụng |
|---|---|---|
| [NBA 2K25](https://www.escapistmagazine.com/how-all-shot-time-profiles-work-in-nba-2k25-explained/), [2K26](https://www.techradar.com/gaming/nba-2k26-review) | Canh nhịp thả tay là phần được khen nhất | Thanh canh nhịp, vùng xanh hẹp lại khi bị che, xa rổ, mệt |
| [Bài phê bình cách ném của 2K](https://www.nba-live.com/mto-dichotomy-of-modern-shooting-mechanics/) | Kiểu "xanh là vào, trượt là hỏng" làm mất hồi hộp khi tranh bóng bật; trễ mạng làm lệch nhịp | Nhịp ném chỉ quyết định độ lệch, vào hay không do bóng va vành thật. Online đo nhịp ngay trên máy người ném |
| [Đánh giá 2K26](https://noobfeed.com/reviews/nba-2k26-review) | Chê ném quá dễ, máy phòng thủ yếu | Máy biết kèm, bọc lót, nhảy chắn, bị ném giả lừa; ba mức khó |
| [NBA Street Vol. 2](https://www.gamespot.com/articles/nba-street-vol-2-preview/1100-6023920/) | Ba nút khi tấn công: ném, chuyền, rê. [Điểm yếu](https://www.gamerevolution.com/?p=32455): cứ rê liên tục để đầy thanh | Ba nút chính đổi nghĩa theo công và thủ. Rê tốn thể lực và chỉ lừa được khi người kèm lao sai hướng |
| [Luật FIBA 3x3](https://about.fiba.basketball/en/news/simple-fast-entertaining-get-to-know-the-rules-of-fiba-3x3-basketball) | Nửa sân, 12 giây, nhịp nhanh | Luật ở trên |

## Số tự chọn
Mọi số trong `TUNE` (`js/sim.js`) và `LEVELS` (`js/ai.js`) là Claude tự chọn, mới đo bằng máy đấu máy, chưa qua người chơi thật. Một trận 11 điểm giữa hai máy dài khoảng 2,5 tới 3,5 phút. Vào hai quả liên tiếp thì "nóng tay", vùng xanh rộng thêm 35% tới khi ném trượt. Ở 3 vs 3, đồng đội máy của người chơi luôn đánh từ mức Vừa trở lên.

## File
`js/sim.js` luật và vật lý, `js/ai.js` máy, `js/anim.js` động tác, `js/court.js` sân, `js/view.js` vẽ và camera, `js/keys.js` phím và tay cầm, `js/net.js` và `online.py` online, `js/main.js` menu, bảng điểm, vòng lặp, `js/audio.js` âm thanh, `js/do-luong.js` cho máy đấu máy để đo cân bằng.

Online: máy chủ phòng chạy trận, máy khác gửi phím và nhận thế trận 30 lần mỗi giây. Chủ phòng thoát thì phòng đóng; người khác rớt mạng thì máy đánh thay tới khi vào lại. Trận bóng rổ chưa tính Elo.

Thử nghiệm: `python -m unittest tests.test_bong_ro`.
