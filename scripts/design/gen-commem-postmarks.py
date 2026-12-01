#!/usr/bin/env python3
"""
纪念戳（风景日戳）生成器 —— 心愿签「马上有」、今日一签（2026-12-01 邮戳体系统一：纪念类时刻都用这一族）

与订单邮戳（gen-postmarks.py）同一套油印工艺（ink()），但是**另一种戳**：
  订单戳 = 邮局业务戳（双实线圈、中心叠中文状态）；
  心愿戳 = 风景日戳（纪念戳）—— 外圈实线 + 内圈连珠、内圈上半一枚马蹄铁（开口朝上 = 接住好运）、
           中间一条日期带（两道横线，日期由页面实时叠字）、带下压「马上有」三字。
油墨按**浅色签纸**调深（订单戳是深色纸面提亮色，放到米色签纸上会发灰）。

输出：miniprogram/subpackages/feature/assets/wish-postmarks/
  wish-<ink>.png       详情签（大，日期带留空给页面叠日期）
  wish-<ink>-mini.png  墙上小签（弧形英文读不出 → 齿孔刻度；日期带里放三颗星）
用法：python3 scripts/design/gen-commem-postmarks.py [--preview out.png]
原创图形：马蹄铁、连珠、日期带均为几何图元绘制；英文 Montserrat（OFL），中文 Noto Serif CJK（OFL）。
"""
import importlib.util, math, os, sys
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('pm', os.path.join(HERE, 'gen-postmarks.py'))
pm = importlib.util.module_from_spec(spec); spec.loader.exec_module(pm)
SS, font, arc_text, star, ink = pm.SS, pm.font, pm.arc_text, pm.star, pm.ink

OUT = os.path.join(pm.ROOT, 'miniprogram/subpackages/feature/assets/wish-postmarks')
FONT_ZH = '/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc'

# 浅色签纸用油墨（比订单戳暗一档、略饱和）
INK = pm.INK_PAPER   # 与业务戳浅纸版同一套（蓝 默认 / 绿 回响 / 红 精选·落定 / 金 我的 / 灰 收起）
# (输出目录, 文件名, 油墨, 上弧, 下弧, 图标, 带下中文, 要不要小戳)
FEATURE = os.path.join(pm.ROOT, 'miniprogram/subpackages/feature/assets/wish-postmarks')
PLAYS = os.path.join(pm.ROOT, 'miniprogram/subpackages/plays/assets/postmarks')
SPECS = [
    (FEATURE, 'wish-blue',  'blue',  'MA SHANG YOU', 'WISH POST', 'horseshoe', '马 上 有', True),
    (FEATURE, 'wish-green', 'green', 'MA SHANG YOU', 'ECHOED',    'horseshoe', '马 上 有', True),
    (FEATURE, 'wish-red',   'red',   'MA SHANG YOU', 'CURATED',   'horseshoe', '马 上 有', True),
    (FEATURE, 'wish-gold',  'gold',  'MA SHANG YOU', 'MY WISH',   'horseshoe', '马 上 有', True),
    (FEATURE, 'wish-grey',  'grey',  'MA SHANG YOU', 'WITHHELD',  'horseshoe', '马 上 有', True),
    # 今日一签：摇出那一刻盖一枚，日期带叠当天日期
    (PLAYS,   'qian-red',   'red',   'SHANHAI ZAOWU', 'DAILY LOT', 'lot',      '今日一签', False),
]

def zh(size):
    return ImageFont.truetype(FONT_ZH, size, index=0)

def horseshoe(d, cx, cy, r, w, holes=True):
    """开口朝上的马蹄铁：粗 U 形弧 + 两端蹄跟 + 6 个钉孔（挖空）"""
    box = [cx - r, cy - r, cx + r, cy + r]
    # PIL 角度：0° 在右、顺时针；U 形开口朝上 = 画下半圈并略向上延伸
    d.arc(box, start=-25, end=205, fill=255, width=w)
    for ang in (-25, 205):
        t = math.radians(ang)
        rr = r - w / 2
        x, y = cx + rr * math.cos(t), cy + rr * math.sin(t)
        d.rectangle([x - w * 0.62, y - w * 0.55, x + w * 0.62, y + w * 0.15], fill=255)
    if holes:
        rr = r - w / 2
        for ang in (20, 55, 90 + 0.01, 125, 160):
            if abs(ang - 90) < 1: continue
            t = math.radians(ang)
            x, y = cx + rr * math.cos(t), cy + rr * math.sin(t)
            hr = w * 0.17
            d.rectangle([x - hr, y - hr * 1.6, x + hr, y + hr * 1.6], fill=0) if False else d.ellipse([x - hr, y - hr, x + hr, y + hr], fill=0)
        for ang in (-8, 188):
            t = math.radians(ang)
            x, y = cx + rr * math.cos(t), cy + rr * math.sin(t)
            hr = w * 0.17
            d.ellipse([x - hr, y - hr, x + hr, y + hr], fill=0)

def lot(d, cx, cy, h, w):
    """签：一支竹签（圆头长条 + 两道竹节），略斜放"""
    t = math.radians(14)
    def rot(x, y):
        return (cx + x * math.cos(t) - y * math.sin(t), cy + x * math.sin(t) + y * math.cos(t))
    pts = [rot(-w / 2, -h / 2 + w / 2), rot(w / 2, -h / 2 + w / 2), rot(w / 2, h / 2), rot(-w / 2, h / 2)]
    d.polygon(pts, fill=255)
    hx, hy = rot(0, -h / 2 + w / 2)
    d.ellipse([hx - w / 2, hy - w / 2, hx + w / 2, hy + w / 2], fill=255)
    for k in (-0.05, 0.28):
        a, b = rot(-w / 2, h * k), rot(w / 2, h * k)
        d.line([a, b], fill=0, width=max(2, int(w * 0.16)))
    ox, oy = rot(0, -h / 2 + w * 0.55)
    r = w * 0.17
    d.ellipse([ox - r, oy - r, ox + r, oy + r], fill=0)

ICONS_C = {
    'horseshoe': lambda d, cx, cy: horseshoe(d, cx, cy, 27 * SS, int(10 * SS)),
    'horseshoe-mini': lambda d, cx, cy: horseshoe(d, cx, cy, 21 * SS, int(8.5 * SS)),
    'lot': lambda d, cx, cy: lot(d, cx, cy - 2 * SS, 40 * SS, 13 * SS),
    'lot-mini': lambda d, cx, cy: lot(d, cx, cy + 2 * SS, 44 * SS, 12 * SS),
}

def bead_ring(d, cx, cy, r, n, br):
    for k in range(n):
        t = 2 * math.pi * k / n
        x, y = cx + r * math.cos(t), cy + r * math.sin(t)
        d.ellipse([x - br, y - br, x + br, y + br], fill=255)

def band(img, cx, cy, ri, half, w):
    """日期带：两道横线，裁在内圈里"""
    lay = Image.new('L', img.size, 0)
    ld = ImageDraw.Draw(lay)
    for y in (cy - half, cy + half):
        ld.line([cx - ri, y, cx + ri, y], fill=255, width=w)
    clip = Image.new('L', img.size, 0)
    ImageDraw.Draw(clip).ellipse([cx - ri, cy - ri, cx + ri, cy + ri], fill=255)
    img.paste(255, (0, 0), Image.composite(lay, Image.new('L', img.size, 0), clip))

def commem_mark(top_text, bottom_text, icon, zh_text):
    R = 132 * SS
    pad = 10 * SS
    W = H = 2 * R + 2 * pad
    cx, cy = pad + R, pad + R
    img = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(img)
    d.ellipse([cx - R, cy - R, cx + R, cy + R], outline=255, width=int(7 * SS))
    ri = R * 0.68
    bead_ring(d, cx, cy, ri, 56, 2.6 * SS)
    rt = (R + ri) / 2
    f = font(int(24 * SS), 700)
    arc_text(img, top_text, cx, cy, rt, f, top=True, track=6 * SS)
    arc_text(img, bottom_text, cx, cy, rt, f, top=False, track=6 * SS)
    star(d, cx - rt, cy, 9 * SS)
    star(d, cx + rt, cy, 9 * SS)
    inner = ri - 8 * SS
    half = 23 * SS
    band(img, cx, cy + 6 * SS, inner, half, int(3 * SS))
    ICONS_C[icon](d, cx, cy - inner * 0.56)
    fz = zh(int(30 * SS if len(zh_text) <= 5 else 26 * SS))
    d.text((cx, cy + 6 * SS + half + (inner - half) * 0.42), zh_text, font=fz, fill=255, anchor='mm')
    return img, (cx / SS, (cy + 6 * SS) / SS)

def commem_mini(icon):
    R = 66 * SS
    pad = 6 * SS
    W = H = 2 * R + 2 * pad
    cx, cy = pad + R, pad + R
    img = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(img)
    d.ellipse([cx - R, cy - R, cx + R, cy + R], outline=255, width=int(5.5 * SS))
    ri = R * 0.76
    bead_ring(d, cx, cy, ri, 30, 2.2 * SS)
    rt = (R + ri) / 2
    for k in range(20):
        t = 2 * math.pi * k / 20
        x0, y0 = cx + (rt - 2.5 * SS) * math.cos(t), cy + (rt - 2.5 * SS) * math.sin(t)
        x1, y1 = cx + (rt + 2.5 * SS) * math.cos(t), cy + (rt + 2.5 * SS) * math.sin(t)
        d.line([x0, y0, x1, y1], fill=255, width=int(2 * SS))
    inner = ri - 5 * SS
    # 小签：日期带下移、马蹄铁放大居上；「马上有」在 88rpx 下只有 7px 读不出 → 不放字，带里三颗星
    bc = cy + 26 * SS
    half = 8 * SS
    band(img, cx, bc, inner, half, int(2.6 * SS))
    for dx in (-13, 0, 13):
        star(d, cx + dx * SS, bc, 4.6 * SS)
    ICONS_C[icon + '-mini'](d, cx, cy - 12 * SS)
    return img, (cx / SS, cy / SS)

def main():
    made = []
    for i, (out, name, color, top, bottom, icon, zh_text, mini) in enumerate(SPECS):
        os.makedirs(out, exist_ok=True)
        for is_mini in ((False, True) if mini else (False,)):
            hi, center = commem_mini(icon) if is_mini else commem_mark(top, bottom, icon, zh_text)
            img = ink(hi, INK[color], seed=20261211 + i * 2 + int(is_mini))
            fn = name + ('-mini' if is_mini else '')
            p = os.path.join(out, fn + '.png')
            img.save(p, optimize=True)
            made.append((fn, img))
            print(f'{fn:16s} {img.width}x{img.height}  center={center}  {os.path.getsize(p)/1024:.1f} KiB')
    if '--preview' in sys.argv:
        out = sys.argv[sys.argv.index('--preview') + 1]
        cw = sum(m[1].width for m in made) + 30 * (len(made) + 1)
        ch = max(m[1].height for m in made) + 60
        sheet = Image.new('RGB', (cw, ch), (238, 228, 204))
        x = 30
        for _, img in made:
            rgba = img.convert('RGBA')
            sheet.paste(rgba, (x, 30), rgba)
            x += img.width + 30
        sheet.save(out)
        print('preview →', out)

if __name__ == '__main__':
    main()
