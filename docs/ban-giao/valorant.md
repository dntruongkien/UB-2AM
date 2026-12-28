# VALORANT: luật, map, nhân vật, súng, kho đồ

## Luật đã chốt
- Bắn kiểu Valorant/CS: đứng yên thì chính xác, di chuyển thì lệch. Không giật kiểu PUBG.
- Không có kỹ năng đặc vụ. Tướng chỉ là ngoại hình, đồng đội không chọn trùng. Thay kỹ năng bằng lựu đạn, khói, chớp sáng.
- Phòng mã 5 ký tự, tối đa 10 người, chọn nhân vật 30 giây. **Thắng 8 hiệp**, đổi phe sau hiệp 7. Một đội rời hết thì đội kia thắng.
- Lúc mua đồ được đi lại trong vòng xuất phát (`SPAWN_ZONE` 4,65 m, server gửi qua `you.zone`), chưa bắn hay ném được.
- Mua 15 giây, hiệp 100 giây, đặt bom 4 giây, bom nổ sau 40 giây, gỡ 7 giây.
- Gỡ qua 3,5 giây thì bom giữ mốc một nửa (`bomb.half`): ai gỡ lại cũng chỉ cần 3,5 giây nữa. Thả ra trước mốc thì gỡ lại từ đầu. Chỉ phe thủ được báo.
- Giáp nhẹ $400 (+25), giáp nặng $1000 (+50), chịu thay 66% sát thương. Sống thì giữ phần còn lại; chết hoặc đổi phe thì mất.
- Nút Hoàn hoặc chuột phải trong bảng mua để hoàn đủ tiền, chỉ trong giờ mua và chỉ với đồ mua ở hiệp đó. Món mới trong bảng mua phải đi qua `_pay()`.
- Bảng điểm Tab có hạ, chết, hỗ trợ, sát thương (`kills`, `deaths`, `assists`, `dmg`). Sát thương chỉ tính máu và giáp thật sự mất của địch. Hỗ trợ: đã gây từ 25 (`ASSIST_DAMAGE`, số tự chọn) lên người bị đồng đội hạ, tính từ lúc người đó hồi sinh. Cuối trận bốn số này kèm `id` người chơi nằm trong `last_result["players"]` (`fps_rooms.py`).
- Mã súng trong code khác tên hiện ra: `thunder` = Vandal, `ghost` = Phantom, `magnum` = Sheriff, `longbow` = Operator.

Phím: WASD, C/Ctrl ngồi, R nạp đạn, B mua, 1/2/3 súng chính/phụ/dao, 4/5/6 lựu đạn/khói/chớp. F đặt hoặc gỡ bom khi đứng đúng chỗ, còn lại là ngắm súng.

Bảng Esc (`_showOverlay`): lớp `paused` tách bảng tạm dừng (`on-pause`) khỏi bảng chọn chế độ (`on-start`). Góc trên phải là ✕ chơi tiếp; nút thoát nằm dưới cùng và phải bấm hai lần (`_sure`). `_backToModes()` đưa về bảng chọn chế độ từ The Range, map trường hoặc trận đấu.

Bảng mua (`_shopHtml`, `_renderBuy`, `_shopState`): cột theo loại súng khai trong `BUY_COLUMNS`, thêm súng mới thì thêm vào đó và vào `PRICES`. Ảnh súng lấy từ `gunThumb` của Kho đồ theo skin đang trang bị. Phải nạp `gunShowcase.js` bằng `import()` vì file đó đã import `tactical.js`.

## Đồng bộ và bẫy
- `WEAPONS` (kể cả số đạn và giây nạp), `ARMORS`, `ARMOR_ABSORB` có ở cả `server/fps_match.py` và `tactical.js`: phải bằng nhau.
- Client tính trúng đạn; server kiểm lại khoảng cách, tốc độ bắn và số đạn, **chưa** kiểm tường che. Trên map trường, lựu đạn nổ do máy người ném báo (`fps_detonate`).
- Server chặn đi nhanh hơn 5,9 m/s (`_can_reach`; tăng tốc độ chạy trong `tactical.js` thì tăng `MOVE_SPEED`). Mạng khựng tới 3 giây thì được đi bù. Vị trí sai liên tục 1 giây thì tăng `you.fix`, client nhảy về vị trí server đang giữ. Muốn dịch chuyển ai trong trận thì server phải gọi `_reset_move`.
- Client không báo nạp đạn: server coi như đã nạp khi súng nghỉ bắn đủ lâu (`_use_round`). `you.ammo` trả lại số đạn khi tải lại trang.
- `close()` dựng lại DOM và cảnh 3D, nên cờ "đã gắn" hay lưới lưu sẵn phải xóa ở đó. Sau trận gọi `_startPractice()`.
- `window.__fps` là đối tượng game để thử; `window.__fpsShowHitbox = true` hiện vùng trúng đạn.
- Khi thử mà bỏ bước vẽ, phải gọi `scene.updateMatrixWorld()`, nếu không tia bắn cho kết quả sai.
- `solo.js` có mục "Ném nhanh không xuyên tường" thỉnh thoảng sai 1/120, có từ trước.

## Xem đồng đội và tiếng bước chân
- Chết 1,5 giây (`SPEC_DELAY`) thì nhìn qua mắt đồng đội còn sống; chuột trái/phải đổi người. `this.spec` khác null là đang xem, lúc đó `_viewer()` và `_eye()` trả về người được xem. Không bao giờ xem được địch.
- Bước chân tính trên máy người nghe từ vị trí nội suy (`_trackMove`): chạy thì nghe trong 30 m, đi bộ/ngồi thì im, có tường thì đục tiếng. Đồng đội nhỏ hơn (45%). Tiếp đất dùng bộ đếm `ln` do máy người nhảy gửi. Các số này là tự chọn, nằm cạnh `STEP_RANGE` trong `tactical.js`.

## Map THPT Uông Bí
- Giữ khuôn: chủ dự án đã chỉnh cho giống trường thật. Trong `mapUongBi.js`, `addBox` là khuôn; `deco`/`B.*` chỉ là hình.
- Tòa 1 = A (cột vàng, thang thoát hiểm), Tòa 2 = B, Tòa 3 = E (sân khấu chính), Tòa 4 = G, Tòa 5 = C, Tòa 6 = D "Nhà đa năng" (theo sa bàn của trường, ảnh Kiên gửi 28/12).
- Điểm xuất phát: công (69, -4) giữa đường ngoài cổng, thủ (-60,6, -16) sát tường rào phía Tây. Không lùi thêm được nữa vì vòng 5 m đã chạm mép map. Đo lại 23/12 bằng `sight.py` (chạy `frame.js` trước để xuất dữ liệu map), tính từ mép vòng: sớm nhất 2,3 giây hai bên mới thấy nhau.
- Điểm xuất phát nằm ở cả `CAMPUS_SPAWNS` (`mapUongBi.js`) và `MAPS` (`fps_match.py`). Bên thủ ở sau Tòa 5.
- 15 xe đỗ che bên công (`campusCars.js`: vị trí, khối chặn đạn; `campusCarModel.js`: hình 4 loại xe, phải vừa khít khối chặn đạn) **chỉ có trong trận**, không có khi khám phá map, và luôn hiện ở mọi mức đồ họa. Sau khi dời xe hoặc điểm xuất phát, chạy `cong-cu/map-truong/sight.py` (hiện sớm nhất 3 giây hai bên mới thấy nhau). Kiên đã bảo bỏ 2 xe van trắng ngay trước cổng, đừng thêm lại.
- Bản đồ nhỏ: `minimapIntel.js` lọc thứ mỗi đội được biết (đồng đội; bom rơi chỉ bên công; bom đã đặt thì bên thủ chỉ biết điểm A hay B), `drawCampusMinimap` chỉ vẽ kết quả đó. Thêm thông tin mới thì thêm ở bộ lọc và ở `tests/test_minimap_intel.mjs`.
- Hình dựng theo ảnh 28/12 nằm trong `campusDetails.js` (cầu thép, nhà đa năng, thang máy, sân thể thao sơn trên đất, cây). Chỗ khác ảnh thật vì phải giữ khuôn: cầu ở tầng 2 (thật là tầng 3), không có vườn cây cao giữa Tòa 3 và Tòa 4, bể bơi có mái.
- Ánh sáng map trường nướng sẵn trong `public/images/truong/anh-sang.bin` (`campusLight.js` nạp, `campusKit.js` dùng qua `uBaked`). **Đổi khuôn map thì phải nướng lại** (khoảng 1 phút): `cong-cu/map-truong/xuat-khoi.js` rồi `anh-sang.py`. Không nạp được file thì game tự quay về cách tính cũ. The Range không dùng file này.
- Ảnh bề mặt và lá cây (`public/images/truong/*.webp`) dựng bằng Blender: `cong-cu/blender/be-mat-truong.py`. Không tải được thì dùng hình vẽ cũ.
- Đạn và chớp trúng khối ẩn, không trúng hình. Đừng đặt vật chỉ có hình trong khu chơi, vì người chơi sẽ tưởng nấp được.

## The Range
`mapTheRange.js`, tự dựng theo ảnh tham khảo, không dùng tài nguyên của Riot. Giữ trống |x| < 13,5 và z > -19 làm đường bắn.

## Nhân vật và animation
- `fpsHero.js`: mọi nhân vật thon, cao 1,8 m, đầu nhỏ như bot, **cùng một vùng trúng đạn**. Tướng mới cần một dòng trong `LOOKS`.
- Địch có viền đỏ, bị tường che thì không thấy.
- `viewAnim.js`: tay và súng của mình. Bảng `GUNS`, `SKINS`, `RELOADS`, `DRAWS`, `BOLT`, `THROWS`. Động tác dài đúng bằng thời gian nạp/đổi súng nên không đổi cân bằng.
- `fpsBodyAnim.js`: người chơi khác và hình nộm.

## Skin súng và hòm
- Mỗi hòm có 6 skin (`server/shop.py`): 4 skin thường và 2 skin hiếm, tổng 10% ra hiếm. Vandal: Gaia's Vengeance, Kuronami. Phantom: BlastX, Oni. Trùng thì hoàn 50%.
- Mô hình 3D riêng: `gaiaVandal.js`, `kuronamiVandal.js`, `blastXPhantom.js`, `oniPhantom.js`, dùng chung `gunKit.js`.
- Thêm skin: khai trong `server/shop.py`, nối vào `buildViewModel` trong `tactical.js`, bọc băng đạn bằng `k.part('mag')`, thêm dòng trong `SKINS` của `viewAnim.js`.
- Người khác thấy skin của mình: client gửi `skin` trong `fps_input`, `_owned_skin` (`server/app.py`) kiểm quyền sở hữu, `public_state` trả lại. Skin có mô hình riêng phải khai `grip` trong `SKINS`, nếu không người khác thấy tay cầm lệch súng.
- Quy trình dựng từ ảnh nằm trong skill "dung-skin-sung-3d" trên tài khoản Claude của chủ dự án. Skill trỏ tới thư mục của project cũ; ở project mới dùng `docs/ban-giao/cong-cu/skin-sung/`.
- Vũ khí của Bách trong ARAM cũng tên `vandal_kuronami` nhưng là mô hình khác, trong `animator.js`.

## Súng dựng bằng Blender
- 7 súng gốc và 4 skin xịn (Kuronami, Gaia, Oni, BlastX) dùng mẫu Blender trong `public/models/`: `classic`, `sheriff`, `spectre`, `judge`, `vandal`, `phantom`, `operator`, `kuronami`, `gaia`, `oni`, `blastx`. Skin chỉ đổi màu và dao vẫn là mẫu cũ (chủ dự án chọn vậy).
- `gunModels.js` đặt file .glb chồng lên mẫu cũ trong `tactical.js`, tải khi cần, vào trận thì tải dần các súng gốc còn lại. Chưa tải xong hoặc tải lỗi thì hiện mẫu cũ, nên đừng xoá mẫu cũ. Cài đặt > Đồ họa > "Mẫu súng" (`gfx.gunModels`, mặc định Mới, lưu theo máy) đổi qua lại ngay trong trận.
- Script dựng và nướng ảnh ở `cong-cu/blender/` (mỗi khẩu 1 đến 3 phút, cách chạy ghi ở đầu `gunlib.py`). Sửa hình thì sửa script rồi xuất lại. Tên các phần phải là `body`, `mag`, `slide`, `bolt`, `cyl`, trùng với `vm.parts`. Tay cầm, băng đạn, kính ngắm, đầu nòng phải giữ đúng chỗ của mẫu cũ, nếu không thì sửa cả `GUNS` trong `viewAnim.js`. Không bật nén Draco.
- Bốn skin xịn lấy khối từ `kuronamiVandal.js`, `gaiaVandal.js`, `oniPhantom.js`, `blastXPhantom.js`: sửa hình ở đó, chạy `xuat-skin.mjs` rồi `skin.py`.
- Người khác cầm thì dùng cùng hình nhưng một màu cho mỗi phần, vẫn là một lưới.

## Kho đồ
- `inventory.js`, `gunShowcase.js`, `inventory.css`. Skin mới tự hiện, không cần sửa gì ở đây. Súng lần đầu có skin thì thêm `slot`/`caseId` vào `WEAPONS` và `_skinFor` trong `tactical.js`.
- Skin chưa sở hữu vẫn hiện để xem nhưng không trang bị được. Thanh trên không có nút PLAY/SHOP.
- Ảnh hòm trong shop đổi qua lại giữa hai skin xịn nhất mỗi 3 giây.
