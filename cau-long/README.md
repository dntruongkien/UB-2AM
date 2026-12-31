# Cầu Lông 2AM

Game cầu lông đơn 3D chạy trên trình duyệt. Tách riêng với UB-2AM: không cần server, tài khoản hay mạng.

## Chơi
Bấm đúp `choi-cau-long.bat` (cần Python 3, không phải cài thêm gì), hoặc chạy `python choi.py`. Trình duyệt tự mở `http://localhost:8090`.

| | Đấu máy, luyện tập | 2 người: bên trái | 2 người: bên phải |
|---|---|---|---|
| Chạy và ngắm | WASD hoặc mũi tên | WASD | Mũi tên |
| Cao sâu | J | F | `,` hoặc numpad 1 |
| Đập | K | G | `.` hoặc numpad 2 |
| Bỏ nhỏ | L | H | `/` hoặc numpad 3 |
| Tạt | I | T | `;` hoặc numpad 5 |
| Nhảy | Space | Space | Shift phải hoặc numpad 0 |

C đổi góc nhìn, V bật tắt vòng gợi ý, Esc tạm dừng.

- Chạy tới vòng nhỏ trên sân, đợi vòng lớn co lại sát chân rồi bấm đánh. Bấm sớm hay muộn thì cầu kém chính xác, có thể rúc lưới.
- Giữ phím hướng lúc bấm đánh để chọn góc. Ở phía gần, lên là đánh sâu, xuống là đánh ngắn.
- Đập chỉ mạnh khi cầu còn cao. Cầu dưới khoảng 2 m thì cú đập thành cú tạt hoặc cú hất.
- Đập và chạy nhiều tốn thể lực; hết thể lực thì chạy chậm và đánh kém.

## Khảo sát (31/12/2026)

| Game | Cách chơi | Rút ra |
|---|---|---|
| [Badminton League](https://apps.apple.com/app/1230352595) (điện thoại) | 1 đấu 1, thiên về đập và nhảy, [có thể lực và nâng cấp](https://sourceforge.net/app/badminton-league/android/) | Giữ ít nút, có thể lực. Bỏ nâng cấp chỉ số để thắng thua do tay người chơi |
| [Pure Badminton](https://sourceforge.net/app/pure-badminton/) (PC) | Mô phỏng: vị trí, nhịp và chọn cú đánh. [Người chơi khen vật lý, chê di chuyển](https://vaporlens.app/app/2591310/pure_badminton.md) | Lấy vật lý thật và nhịp đánh; di chuyển phải nhạy |
| [Casual Sport Series: Badminton](https://store.playstation.com/concept/10014414) (PS, Steam) | Arcade: đập, bỏ nhỏ, cao sâu, vào trận nhanh | Bốn cú đánh cơ bản, ván ngắn 7 điểm |

Khảo sát này dựa trên trang cửa hàng và bản tổng hợp đánh giá, chưa chơi thử từng game.

- **Vật lý:** quả cầu chịu lực cản theo bình phương vận tốc và rơi đều ở khoảng 6,8 m/s ([JSSM](https://www.jssm.org/jssm-08-657.xml-Fulltext), [Darbois Texier và cộng sự](https://orbi.uliege.be/bitstream/2268/173879/1/1-s2.0-S187770581201644X-main.pdf)). Game dùng đúng mô hình này nên cầu bay nhanh rồi khựng lại và rơi dốc.
- **Luật điểm:** BWF chuyển sang [3 ván 15 điểm từ 4/1/2027](https://bwfbadminton.com/news-single/2026/04/26/key-changes-under-the-3x15-scoring-system), chạm trần 21. Game có luật này, luật 21 điểm cũ và ván nhanh 7 điểm (tự đặt, trần 11).
- **Công nghệ:** chọn Three.js r160 như UB-2AM vì đã có sẵn trên máy, chạy ngay trên trình duyệt và sau này dễ ghép vào UB-2AM.

## Số tự chọn
Tốc độ chạy, tầm với, lực đập, thể lực (`js/sim.js`) và ba mức độ khó (`LEVELS` trong `js/ai.js`) đều tự chọn, chưa qua người chơi thật. Quả cầu vẽ to gấp khoảng hai lần thật để dễ nhìn. Hai bên không đổi sân giữa các ván.

## File
`js/sim.js` luật và vật lý, `js/ai.js` máy, `js/body.js` người và động tác, `js/arena.js` nhà thi đấu, `js/view.js` vẽ và camera, `js/audio.js` âm thanh, `js/main.js` phím, menu, vòng lặp.
