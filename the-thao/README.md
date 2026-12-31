# Thể Thao 2AM

Tổ hợp game thể thao 3D trên trình duyệt: một sảnh, một nhân vật dùng cho mọi môn. Hiện có cầu lông (`../cau-long`) và bóng rổ (`../bong-ro`). Môn đã khai báo mà thư mục chưa có `index.html` thì thẻ ở màn Play hiện "Sắp có".

## Chơi
- `choi-the-thao.bat`: chơi trên máy này, cổng 8090, chỉ cần Python 3.
- `choi-online.bat`: chơi với bạn bè, có tài khoản và Elo, cổng 8091. Cửa sổ và phím giống bản online của cầu lông.

Đóng cửa sổ game cũ trước khi mở. Cổng khác nhau thì trình duyệt coi là trang khác, nên tên và quần áo ở 8090 không tự sang 8091; đăng nhập thì đi theo tài khoản.

Sảnh có ba mục: **Play** chọn môn, **Customize** quần áo, tóc, da, vợt, **Setting** đồ họa, âm lượng và lối tắt tới phím của từng môn. File `.bat` trong `cau-long/` vẫn mở riêng cầu lông như trước.

## Thêm một môn
1. Tạo thư mục cạnh `the-thao/` có `index.html`, dùng đường dẫn tương đối.
2. Thêm một mục trong `js/mon.js` và tên thư mục vào `MON` trong `may_chu.py`. Bóng rổ đã khai báo sẵn.
3. Phần online riêng: `online.py` có hàm `setup(app)` (aiohttp), dùng `/ws/<tên-môn>`. `/ws` và `/api/` là của cầu lông và tài khoản. `app["share_link"]()` trả về link gửi bạn bè, `app["accounts"]` là tài khoản.

Địa chỉ: `/the-thao/#play` chọn môn, `/the-thao/?ve=<môn>#customize` đổi đồ rồi quay lại môn đó, `/<môn>/#setting` nên mở cài đặt của môn, `/<môn>/?phong=MÃ` là link mời. `/?phong=MÃ` vẫn vào cầu lông.

## Nhân vật và hồ sơ chung
```js
import { THREE, Character, loadProfile, saveProfile } from '../../the-thao/js/chung.js';
const me = loadProfile();                   // { name, custom, quality, volume, mon }
saveProfile({ mon: { 'bong-ro': { keys } } });   // ngăn riêng của môn, không đụng môn khác
const c = new Character({ name: me.name, custom: me.custom });
scene.add(c.root);                          // tự đặt c.root.position và rotation.y
c.pose({ pelvis: [0, 0.93, 0], hands: [[0.3, 0.9, -0.3], [-0.3, 0.9, -0.3]] });   // mỗi khung hình
```
- Hệ riêng của người: -z phía trước mặt, +x bên tay phải, đơn vị mét. Mảng hai phần tử là [phải, trái].
- `pose` nhận `pelvis, lean, twist, head {pitch, yaw}, hands, palms, elbows, feet [{p, pitch, yaw}], knees`. Thiếu mục nào thì lấy tư thế đứng yên. Khuỷu tay, đầu gối tự tính.
- Dùng đúng `THREE` xuất từ `chung.js`; hai bản three.js khác nhau thì vật liệu và hình khối không ghép được.
- Hình dáng nằm ở `cau-long/js/body.js`, `human.js`; danh mục đồ ở `cau-long/js/custom.js`. `outfit` đang có đúng 12 mục, server chỉ chuyển 12 mục đầu sang máy bạn (`clean_look`): thêm mục mới thì nâng số đó.

Thử nghiệm: `python -m unittest tests.test_the_thao` (tự dùng tài khoản tạm).
