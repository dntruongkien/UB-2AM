# ARAM: tướng, cân bằng, animation, map

## Tướng
| id | Vai trò | Q / E / R |
|---|---|---|
| `kien` | Đấu Sĩ | Thuấn Di Thuật / Chidori / Susanoo |
| `bach` | Xạ thủ | Mắt Hư Không / Gió Lướt / Bão Kunai |
| `the_anh` | Đỡ Đòn | Đẩy Ngực Tăng Cơ / SH 2022 125i / Ôm Ném |
| `dung` | Đấu Sĩ | Gậy Công An / Xích Khống Chế / Nhà Tù Không Gian |
| `minh` | Hỗ trợ | Kim Tiêm Cứu Trợ / Bước Nhảy Cấp Cứu / Khu Vực Cấp Cứu |
| `minh_anh` | Hỗ trợ | Dung Dịch Trắng / Vợt Khổng Lồ / Mưa Cúp Vàng |
| `dat_trinh` | Đấu Sĩ | Gậy Xoay Hất Tung / Bi Số 8 / Tam Thức Cơ Thủ |
| `dang` | Đấu Sĩ | Lên Sàn! / Cú Đấm Dằn Mặt / Không Phục! (nội tại Máu Nóng) |
| `vanh` | Đấu Sĩ | Cào Ba Nhát / Ở Yên Đó Nhé! / Lên Cơn |
| `kai` | Xạ thủ | Đổ Xúc Xắc / Rút Vốn / Tất Tay |

Số liệu nằm trong `shared/game_config.json`. Hệ số từng chiêu (`damagePerLevel`, `healPerLevel`, `shieldPerLevel`, `stun`, `pulseDamagePerLevel`...) cũng đọc từ đó, không viết cứng trong engine.

## Quyết định đã chốt
- Cân bằng theo **vai trò**, không theo 1v1 đều nhau. Đấu sĩ/sát thủ áp sát được xạ thủ thì phải thắng; không tướng nào quá mạnh tổng thể.
- Vanh: chủ dự án yêu cầu E để mèo ở lại rồi lao đi, ấn lại để về với mèo; Q và R do Claude nghĩ. Q cào thì mèo đang đợi cũng cào quanh nó. Hồi chiêu E tính từ lúc quay về, hết 4 giây hoặc chết.
- Kai: chủ dự án chọn hướng "Nhà cái". Chủ dự án yêu cầu (25/12): R làm mục tiêu suy yếu, và mục tiêu chết là thắng cược dù ai hay thứ gì hạ (trụ, lính cũng tính); hết giờ mà còn sống là thua (R hồi thêm 6 giây). Suy yếu = gây ít hơn 15% sát thương lên tướng (`weaken`, số Claude chọn).
- Có chiêu rồi nên chỉ số gốc của Vanh và Kai đã hạ. Mức cũ (Vanh 680 máu, 62 sát thương) thì bot đo Vanh chỉ thắng 38% ở 3v3, nên chọn 840 máu +112, 70 sát thương +9,5; Kai 62 sát thương +8 (từ 25/12 là 78 +10), máu +68. Bot đo 5v5: Vanh 48%, Kai 50%.
- Chủ dự án yêu cầu (25/12): Minh hồi máu nhiều hơn, xạ thủ đánh thường đau hơn, Thế Anh bớt sát thương. Mức cụ thể là Claude chọn (cũ > mới, số sau dấu + là mỗi cấp):
  - Minh: Q 80 +5 > 105 +7; E 65 +6 > 85 +8; R mỗi giây 36 +2 > 48 +3, mỗi cấp chiêu +10 > +13. Giáp R, sát thương, hồi chiêu giữ nguyên.
  - Đánh thường: tăng hai lần trong ngày, Bách 56 +7 > 66 +8 > 76 +9; Kai 62 +8 > 70 +9 > 78 +10. Kunai R của Bách và ba xu E của Kai tính theo đánh thường nên cũng tăng.
  - Kai E (yêu cầu riêng sau đó): mỗi xu 60% > 80% đánh thường, trúng cả ba là 240%. Sau tất cả thay đổi ngày 25/12, bot đo 3v3 / 5v5: Kai 68/62%, Bách 64/61%, cao nhất trong 10 tướng.
  - Thế Anh: đánh thường 54 +7 > 46 +6; Q mỗi nhịp 28 +2 > 23 +1,7; E 85 +12 > 70 +10; R 145 +12 > 120 +10. Máu, giáp, khống chế giữ nguyên.
  - Bot đo 3v3 / 5v5 (tỉ lệ thắng): Minh 46/48% lên 51/53%, Bách 57/57% lên 59/57%, Kai 57/57% lên 59/59%, Thế Anh 46/47% xuống 41/44%.
- Thế Anh miễn mọi khống chế trong 1 giây tụ lực R, vẫn nhận sát thương. Nhà tù của Dũng vẫn bắt được (lựa chọn của Claude).
- Hồi chiêu vẫn giảm khi đang chết. Chiêu nhiều nhịp bắt đầu hồi từ lúc chết.
- Minh Anh: bấm R lần nữa để hủy, sau 0,4 giây đầu; không hoàn hồi chiêu (0,4 giây và việc không hoàn là Claude chọn). Khi dùng R thì cưỡi dê và đứng im.
- Đạt Trịnh: chờ 0,5 giây giữa các thức R.
- Dũng: vào tù hồi 40% máu tối đa, thêm 15% sát thương trong tù (hai số này là Claude chọn).
- Đăng: địch bị khiêu khích phải đánh thường Đăng, không dùng được chiêu hay Tốc Biến. Chỉ tướng địch làm tăng Nộ.
- Kunai R của Bách: đổi `width` trong config là cả vùng trúng lẫn hình cùng đổi.

## Lên cấp
- `expTable` là tổng EXP để đạt từng cấp. Cấp 2 đến 9 giữ nhịp cũ; từ cấp 10 đến 15 mỗi cấp cần 500 EXP, gần bằng cấp 9 (490). Trước đây tăng dần từ 580 tới 1180, chủ dự án thấy quá chậm (25/12). Số 500 là Claude chọn.
- Bot đấu 5v5: cấp 15 từ khoảng 13 phút còn 8,5 phút; 2v2: từ khoảng 21 phút còn 13 phút.

## Luật phòng
- Mỗi đội cần ít nhất 1 người mới được chọn tướng và bắt đầu trận (giống VALORANT). Muốn thử tướng một mình thì mở thêm một cửa sổ khác vào cùng phòng.
- Cả đội rời trận (bấm thoát, hoặc mất kết nối quá 60 giây) thì đội còn lại thắng, `end_reason = "team_left"`. Đội còn lại được lưu trận thắng; người đã rời chưa bị tính thua, chờ chủ dự án quyết.
- Đang chọn tướng mà một đội hết người thì phòng quay về sảnh.

## Bẫy trong engine
- Mọi choáng, trói, chậm, mù, đẩy, hất phải hỏi `self._cc_immune(target)`. `tests/test_the_anh.py` cho mọi chiêu đánh vào Thế Anh nên bắt được chỗ quên. Khiêu khích dùng `tauntUntil`.
- `effects` thiếu `maxTtl` thì `_step` lấy `ttl` ban đầu điền vào, nên mỗi hiệu ứng chỉ vẽ một lần (trước đây vẽ lại mỗi snapshot và cháy trắng).
- Vòng và cột sáng trong `fx.js` đi qua `softGlow()` để màu nhạt không cháy trắng. Muốn sáng/tối hơn thì đổi `MAX_GLOW`, `MAX_CHANNEL`.

## Trụ và màu phe
- Chủ dự án chốt (24/12): đạn trụ ghim mục tiêu, không né được. `_update_turret_shot` cho đạn đuổi theo tới khi trúng, không trúng ai khác trên đường bay. Đạn chỉ mất khi mục tiêu chết hoặc bị kéo vào Nhà Tù. Tàng hình không cắt được đạn (trụ vốn vẫn bắn tướng tàng hình).
- Chủ dự án chốt (24/12): thanh máu mình xanh lá, đồng đội xanh biển, địch đỏ, tính theo người xem chứ không theo đội XANH/ĐỎ. Đổi màu ở `SIDE_COLORS` trong `renderer.js`; lính, công trình, minimap và vòng dưới chân dùng chung.

## Xem trận lúc chờ hồi sinh
- Chủ dự án yêu cầu (24/12): chết thì được xem đồng đội hoặc tự dời màn hình quanh map. Chuột trái/phải đổi đồng đội, kéo chuột, WASD hoặc bấm minimap là xem tự do; hồi sinh thì màn hình tự về tướng mình. Cách bấm và các số ở đầu `deathCam.js` là Claude chọn.
- `deathCam.js` chỉ quyết định màn hình nhìn vào đâu; `renderer.render(..., focus)` và `skillAudio.update(..., focus)` dùng chỗ đó thay cho tướng mình. Kiểm tra: `node tests/test_death_cam.mjs`.
- Không cần giấu gì ở client: `get_snapshot_for_team` đã bỏ địch nấp bụi và tàng hình trên cả map. Đừng gửi snapshot đầy đủ cho người đã chết.

## Animation và hiệu ứng
- `heroAnim.js`: `HEROES` là dáng đứng/chạy/đánh, `CLIPS` là động tác theo khung, `HOLDS` là trạng thái lặp, `detectActions()` đoán động tác từ chênh lệch giữa các snapshot. Chiêu mới = thêm một clip và một luật ở đó.
- Đòn trong clip phải chạm ở khoảng 0,1 giây, vì server tính trúng ngay lúc bắt đầu đánh. Nhịp gậy Q/R1 và vợt E phải khớp vệt trong `fx.js` (0,36 / 0,3 giây).
- `animator.js` dựng mô hình; `heroPolish.js` gộp lưới và viền sáng; `fx.js` là hiệu ứng dùng lại đối tượng. Hiệu ứng riêng: `bachAssets.js`, `minhAnhAssets.js` (tiền tố `ma_`), `dangAssets.js` (tiền tố `dang_`), `vanhAssets.js` (`vanh_`), `kaiAssets.js` (`kai_`). Nhịp Q của Vanh (0,08 / 0,23 / 0,38 giây) phải khớp clip `vanh_q`.
- Hiệu ứng quanh đầu dùng `headY`/`headScale` trong `heroPolish.js`.
- `createHeroMesh`, `updateHeroMesh` còn được VALORANT và ảnh ở menu dùng: giữ nguyên cách gọi.

## Âm thanh
- `audio.js` là đầu ra chung của ARAM: mọi tiếng đi qua một nút `master`. Chỉnh âm lượng bằng `sound.setVolume(0..1)`, tắt tiếng bằng `toggleMute()`.
- `aramSounds.js` là công thức từng tiếng (tổng hợp, không có file âm thanh), gom theo id tướng. Độ to được cân tự động; muốn một tiếng to/nhỏ hơn thì đổi `vol`.
- `skillAudio.js` so các snapshot để biết chiêu vừa ra rồi phát tiếng, nhỏ dần theo khoảng cách. Chiêu mới = thêm công thức và một dòng trong `RISE`, `EFFECT` hoặc `PROJECTILE`, rồi chạy `node tests/test_skill_audio.mjs`.
- Tiếng đánh thường và lên cấp vẫn là tiếng bíp cũ trong `audio.js`.

## Map
- `aramKit.js` (khối, vật liệu), `aramWorld.js` (địa hình, cây, nước), `aramUnits.js` (công trình, lính). `renderer.js` chỉ gọi chúng.
- Mặt cầu phẳng ở y=0, nửa bề rộng 360. Vật cao H che khoảng 0,75 H phía sau với **cả hai** góc nhìn, nên cây cao phải đặt xa mép.
- Hướng, bước chân, đòn đánh của lính do client tự suy ra; server không gửi.
- Đã đo: 578 xuống 132 lệnh vẽ, 36 nghìn lên 417 nghìn tam giác. Chưa đo FPS trên card thật.
- Server không gửi địch đang nấp bụi hay tàng hình. Bảng Tab và tỉ số vì vậy dùng `scoreRows` trong `main.js` (nhớ lần thấy gần nhất); lấy thẳng từ `snap.heroes` thì địch nấp sẽ mất khỏi bảng.

## Đồ họa (dùng chung với VALORANT)
- `graphics.js`: ba mức và từng mục, áp ngay. Lưu theo máy trong `localStorage` (`ub2am_gfx`).
- Trình duyệt không GPU tự chọn mức Thấp; muốn chụp ảnh đủ đẹp thì gọi `setGfx(GFX_PRESETS.high)`.
- Vật trang trí đặt tên `extra` sẽ bị ẩn ở mức Thấp. Không bao giờ ẩn khói, địch, vật cản hay xe.
