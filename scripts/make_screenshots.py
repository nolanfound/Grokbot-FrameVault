#!/usr/bin/env python3
"""Generate 1280x800 Chrome Web Store screenshots with synthetic content."""
from PIL import Image, ImageDraw, ImageFont
import os

OUT = os.path.expanduser('~/workspace/video-downloader-extension/yingxia/repo/store-assets')
os.makedirs(OUT, exist_ok=True)
REG = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
BOLD = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
BG = (18, 19, 28)
PANEL = (30, 32, 46)
CARD = (34, 37, 54)
TEXT = (241, 241, 242)
MUTED = (170, 172, 185)
ACCENT = (124, 108, 255)
ACCENT_L = (179, 169, 255)
MINT = (110, 231, 200)

def font(size, bold=False):
    return ImageFont.truetype(BOLD if bold else REG, size)

def canvas():
    img = Image.new('RGB', (1280, 800), BG)
    d = ImageDraw.Draw(img, 'RGBA')
    for i in range(220):
        d.ellipse([-220 + i, -260 + i, 180 + i, 140 + i], outline=(124, 108, 255, 3))
    return img, d

def wrap(d, text, f, max_w):
    lines, cur = [], ''
    for ch in text:
        if d.textlength(cur + ch, font=f) > max_w and cur:
            lines.append(cur); cur = ch
        else:
            cur += ch
    if cur:
        lines.append(cur)
    return lines

def left_text(d, title, sub, bullets):
    x, y = 72, 228
    for line in wrap(d, title, font(52, True), 520):
        d.text((x, y), line, font=font(52, True), fill=TEXT); y += 68
    y += 10
    for line in wrap(d, sub, font(24), 500):
        d.text((x, y), line, font=font(24), fill=MUTED); y += 36
    y += 28
    for b in bullets:
        d.ellipse([x, y + 9, x + 12, y + 21], fill=MINT)
        d.text((x + 26, y), b, font=font(23), fill=TEXT); y += 44
    icon = Image.open(os.path.expanduser(
        '~/workspace/video-downloader-extension/yingxia/repo/icons/icon128.png'))
    img.paste(icon, (72, 64), icon)
    d.text((216, 96), '影匣 FrameVault', font=font(30, True), fill=TEXT)

def thumb(d, box, c1, c2, label='▶'):
    x0, y0, x1, y1 = box
    for i in range(y1 - y0):
        t = i / max(1, y1 - y0)
        c = tuple(int(c1[j] + (c2[j] - c1[j]) * t) for j in range(3))
        d.line([(x0, y0 + i), (x1, y0 + i)], fill=c)
    cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
    d.polygon([(cx - 12, cy - 16), (cx - 12, cy + 16), (cx + 18, cy)], fill=(255, 255, 255, 235))

def pill(d, x, y, text, fill, fg=TEXT, fsize=19, pad=16):
    f = font(fsize, True)
    w = d.textlength(text, font=f) + pad * 2
    d.rounded_rectangle([x, y, x + w, y + 40], 20, fill=fill)
    d.text((x + pad, y + 7), text, font=f, fill=fg)
    return w

# ---- 1. Side panel batch list ----
img, d = canvas()
left_text(d, '批量下载，一次选完',
          '浏览抖音、TikTok、小红书时，视频自动进入侧边栏列表。',
          ['封面预览 + 作者 + 时长一目了然', '搜索、全选、批量下载', '下载进度与成功/失败数实时显示'])
px, py, pw, ph = 700, 70, 480, 660
d.rounded_rectangle([px, py, px + pw, py + ph], 24, fill=(22, 24, 35), outline=(255, 255, 255, 40), width=2)
d.text((px + 28, py + 26), '影匣 · 视频下载', font=font(26, True), fill=TEXT)
pill(d, px + 330, py + 22, '12 个视频', (124, 108, 255, 60), ACCENT_L, 18)
d.rounded_rectangle([px + 28, py + 84, px + pw - 28, py + 128], 10, fill=CARD)
d.text((px + 44, py + 94), '搜索作者或标题…', font=font(19), fill=MUTED)
items = [
    ('山野厨房', '抖音', '0:42', '冬日暖锅，十分钟上桌', (255, 140, 66), (190, 60, 60), True),
    ('CityWalk 日常', '小红书', '1:08', '老城区半日散步路线', (66, 160, 255), (60, 80, 200), True),
    ('SUP 玩家小林', 'TikTok', '0:31', 'Sunrise paddle session', (66, 220, 190), (40, 130, 200), True),
    ('旅行摄影师 Leo', '抖音', '2:15', '云海延时摄影全记录', (180, 120, 255), (90, 60, 190), False),
]
y = py + 148
for i, (author, plat, dur, desc, c1, c2, checked) in enumerate(items):
    d.rounded_rectangle([px + 28, y, px + pw - 28, y + 96], 14, fill=CARD)
    d.rounded_rectangle([px + 44, y + 36, px + 68, y + 60], 5,
                        fill=ACCENT if checked else (60, 63, 84))
    if checked:
        d.text((px + 48, y + 35), '✓', font=font(20, True), fill=TEXT)
    thumb(d, (px + 84, y + 12, px + 140, y + 84), c1, c2)
    d.text((px + 156, y + 14), f'#{i+1}', font=font(19, True), fill=ACCENT_L)
    d.text((px + 192, y + 14), author, font=font(20, True), fill=TEXT)
    pill(d, px + 156, y + 46, f'{plat} · {dur}', (124, 108, 255, 55), ACCENT_L, 15, 10)
    d.text((px + 156, y + 70), desc, font=font(17), fill=MUTED)
    pill(d, px + pw - 116, y + 28, '下载', (124, 108, 255, 70), ACCENT_L, 18)
    y += 110
d.rounded_rectangle([px + 28, y + 4, px + 218, y + 56], 12, fill=(255, 255, 255, 26))
d.text((px + 66, y + 16), '全选 / 取消', font=font(20, True), fill=TEXT)
d.rounded_rectangle([px + 232, y + 4, px + pw - 28, y + 56], 12, fill=ACCENT)
d.text((px + 288, y + 16), '批量下载 (3)', font=font(20, True), fill=TEXT)
img.save(f'{OUT}/screenshot-1-batch.png')

# ---- 2. Card one-click ----
img, d = canvas()
left_text(d, '卡片上一键下载',
          '每个视频卡片右上角都有下载按钮，当前播放的视频也能直接保存。',
          ['不用复制链接、不用打开第三方网站', '下载当前视频 + 批量列表双入口', '成功或失败当场提示'])
gx, gy = 660, 80
cards = [((255, 140, 66), (190, 60, 60)), ((66, 160, 255), (60, 80, 200)),
         ((66, 220, 190), (40, 130, 200)), ((180, 120, 255), (90, 60, 190)),
         ((255, 190, 80), (220, 110, 60)), ((120, 220, 120), (50, 150, 110))]
for i, (c1, c2) in enumerate(cards):
    cx = gx + (i % 3) * 178
    cy = gy + (i // 3) * 300
    thumb(d, (cx, cy, cx + 162, cy + 240), c1, c2)
    d.rounded_rectangle([cx, cy, cx + 162, cy + 240], 16, outline=(255, 255, 255, 45), width=2)
    d.ellipse([cx + 112, cy + 12, cx + 150, cy + 50], fill=(22, 24, 35, 210),
              outline=(255, 255, 255, 120), width=2)
    d.line([(cx + 131, cy + 20), (cx + 131, cy + 36)], fill=TEXT, width=4)
    d.polygon([(cx + 122, cy + 31), (cx + 140, cy + 31), (cx + 131, cy + 43)], fill=TEXT)
    d.rounded_rectangle([cx + 10, cy + 252, cx + 120, cy + 264], 6, fill=(255, 255, 255, 60))
    d.rounded_rectangle([cx + 10, cy + 272, cx + 84, cy + 282], 5, fill=(255, 255, 255, 35))
for i, label in enumerate(['下载当前视频', '批量列表 (12)']):
    by = 640 + i * 62
    w = d.textlength(label, font=font(21, True)) + 44
    d.rounded_rectangle([1210 - w, by, 1210, by + 48], 24, fill=(22, 24, 35, 235),
                        outline=(255, 255, 255, 70), width=2)
    d.text((1210 - w + 22, by + 10), label, font=font(21, True), fill=TEXT)
img.save(f'{OUT}/screenshot-2-card.png')

# ---- 3. Local + settings ----
img, d = canvas()
left_text(d, '纯本地运行，隐私优先',
          '没有账号、没有服务器、没有追踪。解析和下载都在你的浏览器里完成。',
          ['开源（MIT），代码公开可查', '按平台 / 作者自动建文件夹', '只申请必需的域名权限'])
px, py, pw, ph = 700, 90, 480, 620
d.rounded_rectangle([px, py, px + pw, py + ph], 24, fill=(22, 24, 35), outline=(255, 255, 255, 40), width=2)
d.text((px + 28, py + 28), '下载设置', font=font(26, True), fill=TEXT)
d.text((px + 28, py + 92), '自定义下载子目录', font=font(20, True), fill=TEXT)
d.rounded_rectangle([px + 28, py + 128, px + pw - 28, py + 180], 10, fill=CARD,
                    outline=ACCENT, width=2)
d.text((px + 46, py + 141), '影匣/{platform}/{author}', font=font(21), fill=TEXT)
d.text((px + 28, py + 196), '支持 {platform} 按平台、{author} 按作者分文件夹',
       font=font(17), fill=MUTED)
d.rounded_rectangle([px + 28, py + 240, px + 52, py + 264], 5, fill=(60, 63, 84))
d.text((px + 66, py + 238), '每次下载弹出“另存为”', font=font(20), fill=TEXT)
d.rounded_rectangle([px + 28, py + 292, px + 188, py + 344], 12, fill=ACCENT)
d.text((px + 58, py + 304), '保存设置', font=font(20, True), fill=TEXT)
rows = [('抖音', 'douyin_山野厨房_261229_a1b2c3.mp4'),
        ('小红书', 'xiaohongshu_CityWalk日常_261229_d4e5f6.mp4'),
        ('TikTok', 'tiktok_SUP玩家小林_261229_g7h8i9.mp4')]
y = py + 376
d.text((px + 28, y), '保存结果示例', font=font(20, True), fill=TEXT); y += 42
for plat, name in rows:
    pill(d, px + 28, y, plat, (124, 108, 255, 55), ACCENT_L, 16, 12)
    d.text((px + 28, y + 48), name, font=font(16), fill=MUTED)
    y += 76
img.save(f'{OUT}/screenshot-3-privacy.png')
print('screenshots:', os.listdir(OUT))

# ---- Promo tiles ----
for name, (w, h) in [('promo-small-440x280.png', (440, 280)), ('promo-marquee-1400x560.png', (1400, 560))]:
    img = Image.new('RGB', (w, h), BG)
    d = ImageDraw.Draw(img, 'RGBA')
    for i in range(160):
        d.ellipse([w - 260 + i, -220 + i, w + 60 + i, 100 + i], outline=(124, 108, 255, 4))
    icon = Image.open(os.path.expanduser(
        '~/workspace/video-downloader-extension/yingxia/repo/icons/icon128.png'))
    isz = int(h * 0.42)
    icon = icon.resize((isz, isz))
    img.paste(icon, (int(w * 0.07), (h - isz) // 2), icon)
    tx = int(w * 0.07) + isz + int(w * 0.045)
    d.text((tx, h * 0.30), '影匣 FrameVault', font=font(int(h * 0.13), True), fill=TEXT)
    d.text((tx, h * 0.52), '抖音 / TikTok / 小红书视频下载', font=font(int(h * 0.075)), fill=MUTED)
    d.text((tx, h * 0.66), '免费 · 开源 · 纯本地', font=font(int(h * 0.075), True), fill=MINT)
    img.save(f'{OUT}/{name}')
print('promo tiles done')
