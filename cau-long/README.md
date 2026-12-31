# Cầu Lông 2AM

Game cầu lông 3D chạy trên trình duyệt, đánh đơn và đánh đôi 2vs2. Tài khoản là tùy chọn, dùng để lưu dữ liệu và tính Elo khi chơi online. Chơi một máy thì không cần mạng; chơi online thì mỗi người một máy.

Cầu lông giờ là một môn trong tổ hợp Thể Thao 2AM, mở từ sảnh chung bằng `../the-thao/choi-the-thao.bat` hoặc `../the-thao/choi-online.bat`. Các file trong thư mục này vẫn chạy riêng được.

## Chơi
Bấm đúp `choi-cau-long.bat` (cần Python 3, không phải cài thêm gì), hoặc chạy `python choi.py`. Trình duyệt tự mở `http://localhost:8090`.

| Phím | Việc |
|---|---|
| WASD hoặc mũi tên | Chạy và ngắm |
| J, K, L, I | Cao sâu, đập, bỏ nhỏ, tạt |
| Space | Nhảy |

Đổi phím trong Cài đặt. Các chế độ: **Đấu với máy**, **Đánh đôi 2vs2**, **Online 1vs1**, **Luyện tập**.

C đổi góc nhìn, V bật tắt vòng gợi ý, Esc tạm dừng.

- Chạy tới vòng nhỏ trên sân, đợi vòng lớn co lại sát chân rồi bấm đánh. Bấm sớm hay muộn thì cầu kém chính xác, có thể rúc lưới.
- Giữ phím hướng lúc bấm đánh để chọn góc. Ở phía gần, lên là đánh sâu, xuống là đánh ngắn.
- Đập chỉ mạnh khi cầu còn cao. Cầu dưới khoảng 2 m thì cú đập thành cú tạt hoặc cú hất.
- Đập và chạy nhiều tốn thể lực; hết thể lực thì chạy chậm và đánh kém.

## Đánh đôi 2vs2
Bấm chơi ngay thì bạn đánh cặp với một máy, đấu hai máy. Muốn chơi với bạn bè thì bấm **Tạo phòng 2vs2 với bạn bè** (cần mở bằng `choi-online.bat`).

- Sân rộng hết biên ngoài. Giao cầu phải rơi trước vạch giao cầu dài của đánh đôi, chỉ người đứng ô chéo được đỡ. Thắng điểm khi đang giao thì hai người đổi ô và giao tiếp, thua thì đối thủ giao (`nextPoint` trong `js/sim.js`).
- Vòng gợi ý hiện cho người gần cầu nhất trong đội. Vẫn được chạy ra đánh thay đồng đội.
- Hai người cùng đội mặc trang phục của người ngồi chỗ đầu để dễ phân biệt đội.

## Chơi online với bạn bè
1. Người mở phòng bấm đúp `choi-online.bat`. Cửa sổ này mở server ở cổng 8091 và xin link Cloudflare (dùng lại `mo_server.py` ở thư mục cha, cần `cloudflared` như UB-2AM). Giữ cửa sổ mở suốt lúc chơi.
2. Trong game chọn **Online 1vs1**, bấm **Tạo phòng mới**, chép link gửi đi. Link Cloudflare mới có thể mất 5 đến 20 phút mới vào được, cửa sổ báo khi dùng được. Chung Wi-Fi thì vào được ngay bằng link hiện ra lúc đầu; Windows có thể hỏi cho phép qua tường lửa.
3. Bạn bè mở link, bấm **Vào phòng**. Đủ hai người là trận bắt đầu.
4. **Phòng 2vs2:** chọn thẻ Đánh đôi rồi bấm **Tạo phòng 2vs2 với bạn bè**. Bạn bè vào bằng link hoặc mã, bấm chỗ trống để chọn đội. Chủ phòng bấm **Bắt đầu** lúc nào cũng được, chỗ trống do máy đánh. Ai rời giữa trận thì máy vào thay, trận vẫn tiếp tục.

Rớt mạng hoặc lỡ tải lại trang thì được giữ chỗ 60 giây, tỉ số còn nguyên, pha đang dở đánh lại.

**Nếu bị lag:** góc phải trên khi đang chơi online có số `Trễ ... ms` (xanh dưới 80, vàng dưới 160, đỏ từ 160 trở lên). Link Cloudflare đi vòng qua máy chủ Cloudflare nên thường chậm hơn. Chung Wi-Fi thì dùng link Wi-Fi. Ở xa thì cả hai cài chung một mạng LAN ảo (Radmin VPN, Tailscale hoặc ZeroTier) rồi mở `http://<IP-ảo-của-người-mở-phòng>:8091`. Nếu vẫn giật hình mà số trễ thấp thì đó là máy yếu, không phải mạng: hạ Đồ họa xuống Thấp.

**Cách đồng bộ** (`js/net.js`, phần `remote` trong `js/sim.js`, `online_server.py`): máy nào quyết người của máy đó, máy của người vào phòng trước điều khiển các máy đánh thay. Server chốt thứ tự: hai người cùng chạm cầu thì tin tới trước được tính, cầu rơi ở phần sân của hai máy thì cả hai phải cùng thấy cầu chạm đất. Sau mỗi cú đánh các máy tự tính cùng một đường bay, nên **sửa vật lý thì mọi máy phải cùng bản code**. Cầu mình đánh đi bay chậm lại vừa đủ bù trễ mạng, còn người đỡ luôn thấy cầu bay đúng tốc độ. Vì mỗi máy tự quyết nên cách này hợp để chơi với bạn, không chống gian lận.

## Tài khoản và Elo
Bấm **Đăng nhập** ở màn hình chính để tạo tài khoản, **Xếp hạng** để xem bảng Elo. Cần mở game bằng `choi-online.bat`. Mỗi người một tài khoản; khách không đăng nhập vẫn chơi được.

- **Lưu theo tài khoản:** tên, trang phục, vợt, phím; lịch sử trận online và số liệu (thắng thua, điểm ăn trực tiếp, lỗi, đập nhanh nhất). Đồ họa và âm lượng là của từng máy.
- **Elo** chỉ tính khi mọi người trong trận đăng nhập bằng tài khoản khác nhau và không có máy đánh thay. Đánh đơn và đánh đôi có Elo riêng, đánh đôi so Elo trung bình hai đội.
- **Bỏ trận:** bấm rời phòng khi đã có điểm là xử thua. Rớt mạng quá 60 giây chỉ bị xử thua nếu đang bị dẫn.
- **Quên mật khẩu:** chủ máy bấm đúp `dat-lai-mat-khau.bat`.
- **Dữ liệu** nằm ở `cau-long/data/players.db` trên máy mở server, sao lưu mỗi ngày vào `data/sao-luu/` (giữ 14 bản), không đưa lên GitHub. Thử nghiệm thì trỏ `CAU_LONG_DB` sang file khác. Link Cloudflare đổi mỗi lần mở nên bạn bè phải đăng nhập lại khi có link mới.
- **Số tự chọn** (đầu file `ranking.py`): bắt đầu 1000 Elo; K = 40 trong 10 trận đầu, sau đó 24; thấp nhất 100.
- Kết quả do máy người chơi báo, server chỉ lưu khi hai bên khớp nhau hoặc bên thua xác nhận. Đủ dùng với bạn bè, không chống được người cố tình gian lận.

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
Tốc độ chạy, tầm với, lực đập, thể lực (`js/sim.js`) và ba mức độ khó (`LEVELS` trong `js/ai.js`) đều tự chọn, chưa qua người chơi thật. Nhịp độ đã tăng ngày 31/12/2026 theo ý Kien: tốc độ trận (`tempo` trong `LEVELS`, `TEMPO` trong `js/sim.js` cho online), tốc độ chạy (`RUN_SPEED`), góc cầu cao sâu thấp hơn và nghỉ giữa điểm ngắn hơn (`POINT_TIME`). Quả cầu vẽ to gấp khoảng hai lần thật để dễ nhìn. Hai bên không đổi sân giữa các ván. Đánh đôi: máy đập và tạt nhiều hơn, đánh cao sâu ít hơn đánh đơn (hệ số trong `js/ai.js`).

## File
`js/sim.js` luật và vật lý, `js/ai.js` máy, `js/body.js` người và động tác, `js/arena.js` nhà thi đấu, `js/human.js` hình dáng vận động viên (tay chân, mặt, tóc, giày), `js/effects.js` hạt và bóng dưới chân, `js/gfx.js` phản chiếu, quầng sáng và tự hạ độ phân giải, `js/geo.js` gộp khối, `js/flight.js` đường bay và vệt cầu, `js/view.js` vẽ và camera, `js/audio.js` âm thanh, `js/main.js` phím, menu, vòng lặp, `js/ui.js` vẽ bảng điểm, bảng phím, màn kết quả và hộp cài đặt, `js/net.js` kết nối online. `choi.py` mở game một máy, `mo_online.py` và `online_server.py` cho online, `ranking.py` và `js/account.js` cho tài khoản, lưu trận, Elo (test: `tests/test_cau_long_ranking.py`).

## Đồ họa
Ba mức trong Cài đặt: **Thấp** bỏ bóng đổ và vật liệu bóng, **Vừa** có bóng đổ, **Cao** thêm quầng sáng, luồng đèn và sàn gỗ phản chiếu. Máy không giữ nổi 60 hình/giây thì game tự hạ độ phân giải từng nấc (`tune` trong `js/gfx.js`). Phần hình không đụng tới `js/sim.js` nên online vẫn khớp.
