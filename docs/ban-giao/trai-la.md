# Trái Lạ (chế độ cày cấp, ăn trái)

Chủ dự án muốn **lối chơi** kiểu Blox Fruits trên map Uông Bí, **không bê y nguyên**. Vì vậy tên, hình và chiêu lấy chất Uông Bí: trái là quả vườn trong vùng, quái là thổ phỉ mỏ than, người than Vàng Danh, đá rừng thông. Thêm nội dung mới thì giữ hướng đó, đừng lấy tên, nhân vật, trái hay chiêu của game hoặc truyện khác.

**Mọi con số trong `shared/fruit_config.json` là Claude chọn**, chưa ai chơi thử thật. Bot không né đòn mất khoảng 1 giờ để lên cấp 50.

## Lối chơi
- Một thế giới chung trên map THPT Uông Bí, góc nhìn thứ ba. Ai có tài khoản cũng vào được, không cần phòng.
- Cổng trường là khu an toàn: Bác Bảo Vệ giao nhiệm vụ (xong tự nhận lại), Cô Ba Trái Cây cho quay trái (lượt đầu miễn phí).
- 4 khu quái theo cấp, 2 boss hồi lại theo giờ. Tối đa cấp 50, mỗi cấp 3 điểm chỉ số.
- 6 trái, mỗi trái 4 chiêu `Z X C V` mở ở cấp 1, 4, 8, 15. Trái có từ quay, boss rơi, hoặc mọc ngẫu nhiên trên map. Trái trùng khi quay đổi lại nửa giá.
- Đánh nhau: cả hai cùng bật "Săn người" và từ cấp 5, ngoài khu an toàn. Chết không mất gì, hồi sinh ở cổng sau 5 giây.
- Xu của chế độ này tách riêng, **không đổi ra VNĐ và không thưởng VNĐ** (thưởng VNĐ khi chơi trận vẫn chờ chủ dự án quyết).

## Code
| File | Việc |
|---|---|
| `server/fruit_world.py` | Toàn bộ luật, 20 lần/giây. `on_<tên>` nhận tin `fr_<tên>` từ client |
| `server/app.py` | Vào, ra, gửi trạng thái, lưu tiến trình (`fruit_loop`, `_handle_fruit`) |
| `server/accounts.py` | Bảng `fruit_progress` |
| `shared/fruit_config.json` | Số liệu dùng chung hai bên |
| `shared/campus_colliders.json` | Khối va chạm của map trường cho server |
| `public/js/fruitWorld.js` | Điều khiển, camera, nội suy, nhận tin server |
| `public/js/fruitHud.js`, `public/css/fruit.css` | Giao diện |
| `fruitBody.js`, `fruitMobs.js`, `fruitFx.js`, `fruitAudio.js` | Người chơi, quái và NPC và quả, hiệu ứng, tiếng |

## Dễ vấp
- Đổi khuôn map (`addBox`, cầu thang trong `mapUongBi.js`) thì chạy lại `docs/ban-giao/cong-cu/map-truong/xuat-va-cham.js`, nếu không server và client lệch tường. Chỉ đổi hình thì không cần.
- Server tự dời người chơi (hồi sinh, chiêu lướt) thì tăng `fix`; client phải gửi lại đúng số đó, tin vị trí mang `fix` cũ bị bỏ.
- Quái vẽ bằng InstancedMesh, tối đa 12 con mỗi loại (`CAP` trong `fruitMobs.js`). Tăng `count` trong config quá số này thì tăng cả `CAP`.
- `applyMapGraphics` trong `graphics.js` dùng chung với VALORANT.
- Đổi id của trái hoặc nhiệm vụ thì tiến trình đã lưu mang id cũ bị bỏ phần đó.

## Chưa làm
- Khu ngoài trường (Yên Tử, mỏ than, sông Uông...). Đây là đề xuất, chủ dự án chưa chốt.
- Đo FPS trên card đồ họa thật.
