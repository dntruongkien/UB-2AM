# python3 grid.py ref.png out_dir  -> ảnh phóng to 8 lần có lưới tọa độ (vàng = 50 px)
import sys
from PIL import Image, ImageDraw
im = Image.open(sys.argv[1]).convert('RGBA'); W, H = im.size; k = max(1, round(1500 / min(W, 190)))
bg = Image.new('RGB', im.size, (60, 75, 60)); bg.paste(im, (0, 0), im)
step, n, a = 160, 0, 0
while a < W - 20:
    b = min(W, a + 190); z = bg.crop((a, 0, b, H)).resize(((b - a) * k, H * k), 3); d = ImageDraw.Draw(z)
    for x in range(a - a % 10 + 10, b, 10):
        d.line([((x - a) * k, 0), ((x - a) * k, H * k)], fill=(255, 255, 0) if x % 50 == 0 else (110, 120, 90))
        if x % 50 == 0: d.text(((x - a) * k + 2, 2), str(x), fill=(255, 60, 60))
    for y in range(0, H, 10):
        d.line([(0, y * k), ((b - a) * k, y * k)], fill=(255, 255, 0) if y % 50 == 0 else (110, 120, 90)); d.text((2, y * k), str(y), fill=(255, 60, 60))
    z.save(f'{sys.argv[2]}/grid{n}.png'); n += 1; a += step
print(W, H, n, 'ảnh')
