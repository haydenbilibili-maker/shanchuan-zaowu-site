#!/usr/bin/env python3
"""
山海造物 · 邮戳系统生成器（2026-12-01 产品负责人点名「邮戳更高级、有油印质感、按状态分色」）

输出：miniprogram/subpackages/business/assets/postmarks/*.png（单色 + 透明，油墨不均匀与漏墨颗粒已烤进 alpha）
图里只画「骨架」：双圈 / 弧形英文 / 星点 / 图标 / 注销波纹线 / 矩形框；
中文状态与日期由页面实时叠字（清晰、可变），见 order-detail 的 .pm-*。

用法：python3 scripts/design/gen-postmarks.py [--preview out.png]
原创图形：图标与版式都是这里用几何图元画的，不取自任何素材。
"""
import math, os, random, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'miniprogram/subpackages/business/assets/postmarks')
FONT_EN = '/usr/share/fonts/truetype/google-fonts/ofl/montserrat/Montserrat[wght].ttf'

# 油墨（深色纸面上提亮过的油印色）
INK = {
    'blue':  (98, 132, 190),   # 钴蓝 · 受理 / 处理中
    'green': (104, 160, 118),  # 邮政绿 · 在途
    'red':   (204, 76, 60),    # 朱砂红 · 签收落定
    'gold':  (204, 170, 104),  # 金 · 礼赠
    'grey':  (146, 138, 126),  # 旧墨 · 作废 / 退款完结
}

# 浅色纸面（米色签纸 / 票根 / 签文纸）用油墨：同五种色相、调深一档（深色纸面那套放到米纸上会发灰）
# 2026-12-01 邮戳体系统一：两套油墨同义 —— 蓝 = 受理 / 处理中，绿 = 在途 / 回响，红 = 落定 / 完成，金 = 礼赠 / 我的，灰 = 作废 / 过期
INK_PAPER = {
    'blue':  (40, 78, 140),
    'green': (42, 112, 72),
    'red':   (176, 50, 38),
    'gold':  (150, 106, 30),
    'grey':  (116, 108, 96),
}

SS = 4          # 超采样倍数
R_OUT = 132     # 成图外圈半径（px，成图 1x）

def font(size, wght=700):
    f = ImageFont.truetype(FONT_EN, size)
    try: f.set_variation_by_axes([wght])
    except Exception: pass
    return f

def arc_text(img, text, cx, cy, r, fnt, top=True, track=0.0):
    """沿圆弧排字：top=True 顶部顺时针读；False 底部从左到右读（字头朝圆心）"""
    d = ImageDraw.Draw(img)
    widths = [d.textlength(ch, font=fnt) + track for ch in text]
    total = sum(widths)
    span = total / r
    a = -span / 2
    for ch, w in zip(text, widths):
        mid = a + (w / 2) / r
        tile = Image.new('L', (int(fnt.size * 2), int(fnt.size * 2)), 0)
        td = ImageDraw.Draw(tile)
        td.text((tile.width / 2, tile.height / 2), ch, font=fnt, fill=255, anchor='mm')
        if top:
            x, y = cx + r * math.sin(mid), cy - r * math.cos(mid)
            tile = tile.rotate(-math.degrees(mid), resample=Image.BICUBIC)
        else:
            x, y = cx + r * math.sin(mid), cy + r * math.cos(mid)
            tile = tile.rotate(math.degrees(mid), resample=Image.BICUBIC)
        img.paste(255, (int(x - tile.width / 2), int(y - tile.height / 2)), tile)
        a += w / r

def star(d, cx, cy, r, fill=255):
    pts = []
    for i in range(10):
        rr = r if i % 2 == 0 else r * 0.42
        t = -math.pi / 2 + i * math.pi / 5
        pts.append((cx + rr * math.cos(t), cy + rr * math.sin(t)))
    d.polygon(pts, fill=fill)

# ── 图标（几何图元，原创） ──
def icon_parcel(d, cx, cy, s, w):
    d.rectangle([cx - s, cy - s * 0.72, cx + s, cy + s * 0.72], outline=255, width=w)
    d.line([cx, cy - s * 0.72, cx, cy + s * 0.72], fill=255, width=w)
    d.line([cx - s, cy - s * 0.1, cx + s, cy - s * 0.1], fill=255, width=w)

def icon_plane(d, cx, cy, s, w):
    # 机身 + 主翼 + 尾翼，朝右上
    body = [(-1.0, 0.08), (0.78, 0.08), (1.0, 0), (0.78, -0.08), (-1.0, -0.08)]
    wing = [(0.15, 0), (-0.35, 0.78), (-0.15, 0.78), (0.42, 0)]
    wing2 = [(0.15, 0), (-0.35, -0.78), (-0.15, -0.78), (0.42, 0)]
    tail = [(-0.8, 0), (-1.0, 0.36), (-0.9, 0.36), (-0.62, 0)]
    tail2 = [(-0.8, 0), (-1.0, -0.36), (-0.9, -0.36), (-0.62, 0)]
    rot = math.radians(-28)
    for poly in (body, wing, wing2, tail, tail2):
        pts = [(cx + s * (x * math.cos(rot) - y * math.sin(rot)), cy + s * (x * math.sin(rot) + y * math.cos(rot))) for x, y in poly]
        d.polygon(pts, fill=255)

def icon_leaf_seal(d, cx, cy, s, w):
    # 签收：一枚压花叶 —— 叶形 + 中脉 + 侧脉（山海造物的标本语言）
    pts = []
    for i in range(41):
        t = i / 40 * math.pi
        pts.append((cx + s * math.cos(t) * 0.0 + s * (1 - 2 * i / 40) * 0.0, 0))
    leaf = []
    for i in range(61):
        t = i / 60
        y = cy - s + 2 * s * t
        half = s * 0.62 * math.sin(math.pi * t) ** 0.9
        leaf.append((cx - half, y))
    for i in range(60, -1, -1):
        t = i / 60
        y = cy - s + 2 * s * t
        half = s * 0.62 * math.sin(math.pi * t) ** 0.9
        leaf.append((cx + half, y))
    d.polygon(leaf, outline=255, width=w)
    d.line([cx, cy - s * 0.92, cx, cy + s * 1.25], fill=255, width=w)
    for k in (-0.45, -0.05, 0.35):
        y0 = cy + s * k
        d.line([cx, y0, cx - s * 0.42, y0 - s * 0.32], fill=255, width=max(1, w - 2))
        d.line([cx, y0, cx + s * 0.42, y0 - s * 0.32], fill=255, width=max(1, w - 2))

def icon_gift(d, cx, cy, s, w):
    d.rectangle([cx - s, cy - s * 0.2, cx + s, cy + s * 0.85], outline=255, width=w)
    d.rectangle([cx - s * 1.1, cy - s * 0.5, cx + s * 1.1, cy - s * 0.2], outline=255, width=w)
    d.line([cx, cy - s * 0.5, cx, cy + s * 0.85], fill=255, width=w)
    d.ellipse([cx - s * 0.78, cy - s * 1.05, cx - s * 0.02, cy - s * 0.5], outline=255, width=w)
    d.ellipse([cx + s * 0.02, cy - s * 1.05, cx + s * 0.78, cy - s * 0.5], outline=255, width=w)

def icon_return(d, cx, cy, s, w):
    # 回邮：信封 + 左折回箭头
    d.rectangle([cx - s * 0.75, cy - s * 0.55, cx + s * 1.05, cy + s * 0.65], outline=255, width=w)
    d.line([cx - s * 0.75, cy - s * 0.55, cx + s * 0.15, cy + s * 0.1, cx + s * 1.05, cy - s * 0.55], fill=255, width=w, joint='curve')
    d.line([cx - s * 1.25, cy + s * 0.95, cx - s * 0.2, cy + s * 0.95], fill=255, width=w)
    d.polygon([(cx - s * 1.45, cy + s * 0.95), (cx - s * 1.0, cy + s * 0.68), (cx - s * 1.0, cy + s * 1.22)], fill=255)

def icon_pin(d, cx, cy, s, w):
    # 售罄：一枚标本针 —— 圆针帽 + 斜针 + 针下一张小标签
    hx, hy = cx - s * 0.45, cy - s * 0.55
    d.ellipse([hx - s * 0.32, hy - s * 0.32, hx + s * 0.32, hy + s * 0.32], fill=255)
    d.line([hx, hy, cx + s * 0.75, cy + s * 0.85], fill=255, width=w)
    tx, ty = cx + s * 0.1, cy + s * 0.15
    d.polygon([(tx - s * 0.55, ty - s * 0.05), (tx + s * 0.35, ty - s * 0.05), (tx + s * 0.55, ty + s * 0.2), (tx + s * 0.35, ty + s * 0.45), (tx - s * 0.55, ty + s * 0.45)], outline=255, width=max(1, w - 1))

def icon_lens(d, cx, cy, s, w):
    # 鉴定：放大镜
    r = s * 0.62
    d.ellipse([cx - r - s * 0.2, cy - r - s * 0.2, cx + r - s * 0.2, cy + r - s * 0.2], outline=255, width=w)
    d.line([cx + s * 0.25, cy + s * 0.25, cx + s * 0.95, cy + s * 0.95], fill=255, width=int(w * 1.6))

def icon_book(d, cx, cy, s, w):
    # 图鉴：摊开的书
    d.line([cx, cy - s * 0.6, cx, cy + s * 0.75], fill=255, width=w)
    d.polygon([(cx, cy - s * 0.6), (cx - s * 1.05, cy - s * 0.8), (cx - s * 1.05, cy + s * 0.55), (cx, cy + s * 0.75)], outline=255, width=w)
    d.polygon([(cx, cy - s * 0.6), (cx + s * 1.05, cy - s * 0.8), (cx + s * 1.05, cy + s * 0.55), (cx, cy + s * 0.75)], outline=255, width=w)

def icon_bubble(d, cx, cy, s, w):
    # 博物君：对话气泡
    d.rounded_rectangle([cx - s, cy - s * 0.72, cx + s, cy + s * 0.5], radius=s * 0.3, outline=255, width=w)
    d.polygon([(cx - s * 0.45, cy + s * 0.45), (cx - s * 0.6, cy + s * 0.95), (cx - s * 0.05, cy + s * 0.48)], fill=255)
    for k in (-0.45, 0, 0.45):
        d.ellipse([cx + s * k - s * 0.1, cy - s * 0.2, cx + s * k + s * 0.1, cy], fill=255)

def icon_medal(d, cx, cy, s, w):
    # 成就：缎带奖章
    d.polygon([(cx - s * 0.5, cy - s * 1.05), (cx - s * 0.1, cy - s * 0.25), (cx - s * 0.35, cy - s * 0.25), (cx - s * 0.75, cy - s * 1.05)], fill=255)
    d.polygon([(cx + s * 0.5, cy - s * 1.05), (cx + s * 0.1, cy - s * 0.25), (cx + s * 0.35, cy - s * 0.25), (cx + s * 0.75, cy - s * 1.05)], fill=255)
    d.ellipse([cx - s * 0.62, cy - s * 0.35, cx + s * 0.62, cy + s * 0.89], outline=255, width=w)
    star(d, cx, cy + s * 0.27, s * 0.36)

def icon_museum(d, cx, cy, s, w):
    # 到店：馆舍（山墙 + 四柱 + 台基）
    d.polygon([(cx - s * 1.05, cy - s * 0.35), (cx, cy - s * 1.0), (cx + s * 1.05, cy - s * 0.35)], outline=255, width=w)
    for k in (-0.7, -0.23, 0.23, 0.7):
        d.line([cx + s * k, cy - s * 0.25, cx + s * k, cy + s * 0.6], fill=255, width=w)
    d.line([cx - s * 1.1, cy + s * 0.75, cx + s * 1.1, cy + s * 0.75], fill=255, width=w)

ICONS = {'lens': icon_lens, 'book': icon_book, 'bubble': icon_bubble, 'medal': icon_medal, 'museum': icon_museum, 'pin': icon_pin, 'parcel': icon_parcel, 'plane': icon_plane, 'leaf': icon_leaf_seal, 'gift': icon_gift, 'return': icon_return}

def waves(d, x0, cy, length, gap, n, w, amp, period):
    for k in range(n):
        y = cy + (k - (n - 1) / 2) * gap
        pts = [(x0 + t, y + amp * math.sin(2 * math.pi * t / period)) for t in range(0, int(length) + 1, 2)]
        d.line(pts, fill=255, width=w, joint='curve')

def round_mark(top_text, bottom_text, icon, wave=False):
    """圆戳骨架：粗外圈 + 细内圈 + 弧形英文 + 两枚星 + 图标位（中心留给页面叠字）"""
    R = R_OUT * SS
    pad = 10 * SS
    wave_len = 150 * SS if wave else 0
    W = 2 * R + 2 * pad + wave_len
    H = 2 * R + 2 * pad
    cx, cy = pad + R, pad + R
    img = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(img)
    d.ellipse([cx - R, cy - R, cx + R, cy + R], outline=255, width=int(7.5 * SS))
    ri = R * 0.66
    d.ellipse([cx - ri, cy - ri, cx + ri, cy + ri], outline=255, width=int(3 * SS))
    rt = (R + ri) / 2
    f = font(int(25 * SS), 700)
    arc_text(img, top_text, cx, cy, rt, f, top=True, track=6 * SS)
    arc_text(img, bottom_text, cx, cy, rt, f, top=False, track=6 * SS)
    star(d, cx - rt, cy, 10 * SS)
    star(d, cx + rt, cy, 10 * SS)
    ICONS[icon](d, cx, cy - ri * 0.62, 19 * SS, int(3.4 * SS))
    if wave:
        # 注销波纹：从外圈右缘伸出 5 道，穿过圆的部分断开（真邮戳的盖法）
        waves(d, cx + R * 0.55, cy, R * 0.45 + wave_len, 17 * SS, 5, int(4 * SS), 6 * SS, 64 * SS)
        hole = Image.new('L', img.size, 0)
        ImageDraw.Draw(hole).ellipse([cx - R + 9 * SS, cy - R + 9 * SS, cx + R - 9 * SS, cy + R - 9 * SS], fill=255)
        # 圆内保留骨架、去掉波纹：先单独画一遍不含波纹的骨架
        base = round_mark(top_text, bottom_text, icon, wave=False)[0]
        canvas = Image.new('L', img.size, 0)
        canvas.paste(base, (0, 0))
        img = Image.composite(canvas, img, hole)
    return img, (cx / SS, cy / SS)

def mini_mark(icon):
    """小尺寸邮戳（会员卡背面 88rpx 用）：弧形英文在这个尺寸读不出 → 改为一圈齿孔刻度；图标放大居中填满内圈"""
    R = 66 * SS
    pad = 6 * SS
    W = H = 2 * R + 2 * pad
    cx, cy = pad + R, pad + R
    img = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(img)
    d.ellipse([cx - R, cy - R, cx + R, cy + R], outline=255, width=int(6 * SS))
    ri = R * 0.72
    d.ellipse([cx - ri, cy - ri, cx + ri, cy + ri], outline=255, width=int(2.6 * SS))
    rt = (R + ri) / 2
    for k in range(24):
        t = 2 * math.pi * k / 24
        if k % 6 == 0:
            star(d, cx + rt * math.cos(t), cy + rt * math.sin(t), 4.2 * SS)
        else:
            x0, y0 = cx + (rt - 3 * SS) * math.cos(t), cy + (rt - 3 * SS) * math.sin(t)
            x1, y1 = cx + (rt + 3 * SS) * math.cos(t), cy + (rt + 3 * SS) * math.sin(t)
            d.line([x0, y0, x1, y1], fill=255, width=int(2.2 * SS))
    ICONS[icon](d, cx, cy, ri * 0.62, int(5.2 * SS))
    return img, (cx / SS, cy / SS)

def rect_mark(top_text, bottom_text, w_px=300, h_px=150):
    """矩形戳：双线框 + 上下英文；中间留给页面叠中文（作废 / 签收旅程站）"""
    W, H = w_px * SS, h_px * SS
    pad = 8 * SS
    img = Image.new('L', (W + 2 * pad, H + 2 * pad), 0)
    d = ImageDraw.Draw(img)
    d.rectangle([pad, pad, pad + W, pad + H], outline=255, width=int(7 * SS))
    inset = 15 * SS
    d.rectangle([pad + inset, pad + inset, pad + W - inset, pad + H - inset], outline=255, width=int(2.6 * SS))
    f = font(int(20 * SS), 700)
    for txt, y in ((top_text, pad + inset + 22 * SS), (bottom_text, pad + H - inset - 22 * SS)):
        if not txt: continue
        x = pad + W / 2
        # 字距
        chars = list(txt)
        widths = [d.textlength(c, font=f) + 5 * SS for c in chars]
        x0 = x - sum(widths) / 2
        for c, cw in zip(chars, widths):
            d.text((x0 + cw / 2, y), c, font=f, fill=255, anchor='mm')
            x0 += cw
    star(d, pad + inset + 26 * SS, pad + H / 2, 8 * SS)
    star(d, pad + W - inset - 26 * SS, pad + H / 2, 8 * SS)
    return img, ((pad + W / 2) / SS, (pad + H / 2) / SS)

def ink(mask_hi, color, seed):
    """降采样 + 油印质感：低频浓淡 + 边缘毛刺 + 漏墨白点；输出单色 RGBA"""
    rnd = np.random.default_rng(seed)
    w, h = mask_hi.width // SS, mask_hi.height // SS
    a = np.asarray(mask_hi.filter(ImageFilter.GaussianBlur(SS * 0.35)).resize((w, h), Image.LANCZOS), dtype=np.float32) / 255
    def noise(scale):
        n = rnd.random((max(2, h // scale), max(2, w // scale))).astype(np.float32)
        return np.asarray(Image.fromarray((n * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC), dtype=np.float32) / 255
    low = 0.70 + 0.30 * noise(46)                 # 压力不均：一侧浓一侧淡
    mid = noise(14)
    fine = noise(3)
    clump = (noise(6) > 0.80).astype(np.float32) * (fine > 0.45)   # 成团的缺墨
    pin = (rnd.random((h, w)) > 0.985).astype(np.float32)         # 少量针孔
    patch = np.clip(0.72 + 0.5 * (mid - 0.5), 0.45, 1.0)          # 中频斑驳（更平）
    alpha = a * low * patch * (1 - 0.85 * clump) * (1 - 0.7 * pin)
    # 边缘毛刺：笔画边缘（a 在 0.15–0.7 之间）随机吃掉一些
    edge = (a > 0.12) & (a < 0.7)
    alpha = np.where(edge & (fine < 0.38), alpha * 0.35, alpha)
    alpha = np.clip(alpha * 1.3, 0, 1)
    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[..., 0], out[..., 1], out[..., 2] = color
    out[..., 3] = (alpha * 255).astype(np.uint8)
    img = Image.fromarray(out, 'RGBA')
    return img.quantize(colors=48, method=Image.FASTOCTREE, dither=Image.NONE)

SPECS = [
    # 文件名, 形状, 颜色, 参数
    ('office',    'round', 'blue',  ('SHANHAI ZAOWU', 'PARCEL POST', 'parcel', False)),
    ('returns',   'round', 'blue',  ('SHANHAI ZAOWU', 'RETURN POST', 'return', False)),
    ('transit',   'round', 'green', ('SHANHAI ZAOWU', 'IN TRANSIT', 'plane', True)),
    ('delivered', 'round', 'red',   ('SHANHAI ZAOWU', 'DELIVERED', 'leaf', False)),
    ('gift',      'round', 'gold',  ('SHANHAI ZAOWU', 'GIFT POST', 'gift', False)),
    ('void',      'rect',  'grey',  ('SHANHAI ZAOWU', 'CANCELLED')),
    # 旅程「抵达」站：比作废戳更高，中间要放「已签收」+ 签收日期（2026-12-01 真机反馈放大）
    ('arrive',    'rect',  'red',   ('SHANHAI ZAOWU', 'DELIVERED', 340, 200)),
    # 售罄（主包 assets/postmarks：商品卡 / 分类 / 购物车 / 积分商城共用）
    ('soldout',   'round', 'red',   ('SHANHAI ZAOWU', 'SOLD OUT', 'pin', False)),
    # 藏家护照六站（主包：成就页 / 图鉴 / 鉴定结果 / 我的 共用）
    ('st-identify', 'round', 'blue',  ('SHANHAI ZAOWU', 'IDENTIFY', 'lens', False)),
    ('st-atlas',    'round', 'green', ('SHANHAI ZAOWU', 'ATLAS', 'book', False)),
    ('st-guide',    'round', 'blue',  ('SHANHAI ZAOWU', 'ASK', 'bubble', False)),
    ('st-badge',    'round', 'gold',  ('SHANHAI ZAOWU', 'BADGES', 'medal', False)),
    ('st-collect',  'round', 'red',   ('SHANHAI ZAOWU', 'COLLECT', 'parcel', False)),
    ('st-visit',    'round', 'green', ('SHANHAI ZAOWU', 'VISIT', 'museum', False)),
    # 2026-12-01 邮戳体系统一：预约核销（深色列表行；票根米色码面用 admit-paper）
    ('admit',       'round', 'red',   ('SHANHAI ZAOWU', 'ADMITTED', 'museum', False)),
]
# 浅纸面版本（入馆券 / 自取码的米色码面）：文件名带 -paper，油墨取 INK_PAPER
SPECS_PAPER = [
    ('admit-paper', 'round', 'red',  ('SHANHAI ZAOWU', 'ADMITTED', 'museum', False)),
    ('delivered-paper', 'round', 'red', ('SHANHAI ZAOWU', 'DELIVERED', 'leaf', False)),   # 自取码已核销（米色码面）
]
OUT_MAIN = os.path.join(ROOT, 'miniprogram/assets/postmarks')
MAIN_KINDS = {'soldout', 'st-identify', 'st-atlas', 'st-guide', 'st-badge', 'st-collect', 'st-visit'}

MINI = [('st-identify-mini', 'blue', 'lens'), ('st-atlas-mini', 'green', 'book'), ('st-guide-mini', 'blue', 'bubble'),
        ('st-badge-mini', 'gold', 'medal'), ('st-collect-mini', 'red', 'parcel'), ('st-visit-mini', 'green', 'museum')]

def main():
    os.makedirs(OUT, exist_ok=True)
    made = []
    os.makedirs(OUT_MAIN, exist_ok=True)
    for i, (name, color, icon) in enumerate(MINI):
        hi, center = mini_mark(icon)
        img = ink(hi, INK[color], seed=20261202 + i)
        p = os.path.join(OUT_MAIN, f'{name}.png')
        img.save(p, optimize=True)
        made.append((name, img, center, os.path.getsize(p)))
        print(f'{name:16s} {img.width}x{img.height}  {os.path.getsize(p)/1024:.1f} KiB')
    for i, (name, shape, color, args) in enumerate(SPECS):
        hi, center = round_mark(*args) if shape == 'round' else rect_mark(*args)
        img = ink(hi, INK[color], seed=20261201 + i)
        os.makedirs(OUT_MAIN, exist_ok=True)
        p = os.path.join(OUT_MAIN if name in MAIN_KINDS else OUT, f'{name}.png')
        img.save(p, optimize=True)
        made.append((name, img, center, os.path.getsize(p)))
        print(f'{name:10s} {img.width}x{img.height}  center={center}  {os.path.getsize(p)/1024:.1f} KiB')
    for i, (name, shape, color, args) in enumerate(SPECS_PAPER):
        hi, center = round_mark(*args) if shape == 'round' else rect_mark(*args)
        img = ink(hi, INK_PAPER[color], seed=20261231 + i)
        p = os.path.join(OUT, f'{name}.png')
        img.save(p, optimize=True)
        made.append((name, img, center, os.path.getsize(p)))
        print(f'{name:10s} {img.width}x{img.height}  center={center}  {os.path.getsize(p)/1024:.1f} KiB')
    if '--preview' in sys.argv:
        out = sys.argv[sys.argv.index('--preview') + 1]
        cw = sum(m[1].width for m in made) + 40 * (len(made) + 1)
        ch = max(m[1].height for m in made) + 80
        sheet = Image.new('RGB', (cw, ch), (26, 24, 20))
        x = 40
        for name, img, _, _ in made:
            sheet.paste(img.convert('RGBA'), (x, 40), img.convert('RGBA'))
            x += img.width + 40
        sheet.save(out)
        print('preview →', out)

if __name__ == '__main__':
    main()
