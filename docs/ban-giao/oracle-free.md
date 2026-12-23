# Đưa UB-2AM lên server miễn phí (Oracle Cloud Always Free, Singapore)

Cập nhật 12/2026. Từ 15/06/2026 Oracle đã cắt gói ARM miễn phí xuống còn **2 OCPU + 12 GB RAM**. Mức này vẫn dư sức chạy game, vì mỗi tick server chỉ tốn khoảng 0.13 ms.

## 1. Đăng ký tài khoản
1. Vào https://cloud.oracle.com/free và bấm **Start for free**.
2. Ở mục **Home Region**, chọn **Singapore** (ping từ VN khoảng 30–50 ms). Sau này **không đổi được**, và máy miễn phí bắt buộc phải nằm ở home region.
3. Nhập thẻ Visa/Master để xác minh. Oracle chỉ giữ tạm một khoản nhỏ rồi hoàn lại, không trừ tiền nếu bạn chỉ dùng tài nguyên "Always Free".

## 2. Tạo máy ảo
1. Vào Menu, chọn **Compute > Instances > Create instance**.
2. **Image**: Canonical **Ubuntu 24.04**.
3. **Shape**: Change shape, chọn **Ampere > VM.Standard.A1.Flex**, đặt **2 OCPU, 12 GB**.
   - Nếu báo *Out of capacity* thì thử lại sau vài giờ, hoặc dùng tạm **VM.Standard.E2.1.Micro** (AMD, 1 GB RAM, yếu hơn nhưng vẫn chạy được).
4. **Add SSH keys**: chọn *Generate a key pair for me*, rồi bấm **Save private key**. Lưu file key, ví dụ `C:\Users\<bạn>\.ssh\oracle.key`.
5. Bấm Create và chờ máy chuyển sang *Running*. Ghi lại **Public IP address**.

## 3. Mở port 8080
**Trên Oracle:** vào trang instance, chọn Subnet, rồi **Security Lists > Default Security List > Add Ingress Rules**:
- Source CIDR: `0.0.0.0/0`
- IP Protocol: TCP
- Destination Port Range: `8080`

**Trong máy Ubuntu** (làm sau bước 4): image Ubuntu của Oracle có tường lửa riêng, cũng phải mở port:
```bash
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 8080 -j ACCEPT
sudo netfilter-persistent save
```

## 4. Kết nối vào máy (từ PowerShell trên Windows)
```powershell
ssh -i C:\Users\<bạn>\.ssh\oracle.key ubuntu@<PUBLIC_IP>
```
Nếu báo lỗi quyền file key, chạy lệnh này một lần rồi ssh lại:
```powershell
icacls C:\Users\<bạn>\.ssh\oracle.key /inheritance:r /grant:r "$($env:USERNAME):R"
```

## 5. Chép game lên và cài đặt
Mở **một PowerShell khác** trên máy bạn và chép thư mục game lên:
```powershell
scp -i C:\Users\<bạn>\.ssh\oracle.key -r D:\DTK\Game ubuntu@<PUBLIC_IP>:~/Game
```
Sau đó, trong cửa sổ ssh:
```bash
sudo apt update && sudo apt install -y python3-venv
cd ~/Game
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python server/app.py     # thử chạy, rồi mở http://<PUBLIC_IP>:8080
```
Bấm Ctrl+C để tắt bản chạy thử.

## 6. Cho server tự chạy 24/7 (tự bật lại khi lỗi hoặc khởi động lại máy)
```bash
sudo tee /etc/systemd/system/ub2am.service > /dev/null <<'EOF'
[Unit]
Description=UB-2AM game server
After=network.target

[Service]
User=ubuntu
WorkingDirectory=/home/ubuntu/Game
ExecStart=/home/ubuntu/Game/.venv/bin/python server/app.py
Restart=always
Environment=PORT=8080

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable --now ub2am
sudo systemctl status ub2am     # phải thấy "active (running)"
```
Giờ chỉ cần gửi bạn bè link **http://<PUBLIC_IP>:8080**.

## 7. Cập nhật code mới
Chép lại bằng lệnh `scp` ở bước 5, rồi chạy:
```bash
sudo systemctl restart ub2am
```

## Lưu ý
- **Oracle có thể thu hồi máy nếu "rảnh" quá lâu:** trong 7 ngày liền, CPU (mức 95%) dưới 20%, mạng dưới 20% và RAM dưới 20%. Lúc không ai chơi thì server game gần như không tốn tài nguyên. Muốn chắc chắn không bị thu hồi thì nâng tài khoản lên **Pay As You Go**: vẫn không mất tiền nếu chỉ dùng tài nguyên Always Free, nhưng có thẻ thật liên kết. Nên đặt thêm *budget alert* 1 USD cho yên tâm.
- Link là `http://` (không có https), nên nút **"Copy link mời"** có thể không chạy trên một số trình duyệt. Khi đó copy link trực tiếp trên thanh địa chỉ. Muốn có https thì chạy thêm `cloudflared tunnel --url http://localhost:8080` ngay trên server, hoặc mua tên miền rồi dùng Caddy.
- Nếu không muốn đăng ký Oracle thì có thể dùng **Render free**, nhưng server sẽ ngủ sau 15 phút không ai vào và CPU rất yếu.

Nguồn: [Oracle Always Free Resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm), [Oracle Free Tier](https://docs.oracle.com/iaas/Content/FreeTier/freetier.htm), [InfoQ: Oracle cắt gói A1 2026](https://infoq.com/news/2026/07/oracle-cloud-free-tier-limits/)
