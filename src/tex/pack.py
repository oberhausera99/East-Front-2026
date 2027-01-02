"""A próbajelenet képeinek összeállítása a Poly Haven (CC0) textúráiból. Használat: python3 pack.py <letöltött képek mappája>"""
import math, random, sys
from PIL import Image, ImageFilter, ImageStat, ImageOps
D = sys.argv[1].rstrip('/') + '/'; OUT = __file__.rsplit('/', 1)[0] + '/'
LAYERS = ['brown_mud_dry', 'brown_mud_03', 'withered_grass', 'forest_leaves_03', 'damaged_plaster', 'red_brick_plaster_patch_02', 'bark_brown_02', 'clay_roof_tiles_02', 'weathered_planks']
C, R = Image.new('RGB', (3072, 3072)), Image.new('RGB', (1536, 1536))
for i, n in enumerate(LAYERS):
    x, y = i % 3, i // 3
    C.paste(ImageOps.flip(Image.open(f'{D}{n}.diffuse.jpg').convert('RGB').resize((1024, 1024))), (x * 1024, y * 1024))
    nx, ny, _ = Image.open(f'{D}{n}.nor_gl.jpg').convert('RGB').resize((512, 512), Image.LANCZOS).split()
    h = Image.open(f'{D}{n}.displacement.jpg'); h = ImageOps.autocontrast(h.convert('L').resize((512, 512), Image.LANCZOS), 1)
    R.paste(ImageOps.flip(Image.merge('RGB', (nx, ny, h))), (x * 512, y * 512))
C.save(OUT + 'szin.webp', quality=76, method=6); R.save(OUT + 'relief.webp', quality=84, method=6)

def sprite(n, box, turn=0):
    c = Image.open(f'{D}{n}.jpg').convert('RGB').resize((1024, 1024)); a = Image.open(f'{D}{n.replace("leaves_diff", "leaves_alpha").replace("Diffuse", "Alpha")}.png').convert('L').resize((1024, 1024))
    c.putalpha(a); s = c.crop([round(v * 2.56) for v in box]).rotate(turn, expand=True)
    m = ImageStat.Stat(s.convert('RGB'), s.getchannel('A').point(lambda v: 255 if v > 128 else 0)).mean
    r, g, b, a = s.split(); g0 = (m[0] + m[1] + m[2]) / 3  # átlaguk középszürke legyen, a színt a növény adja
    f = [lambda v, k=k: min(255, int(v * 126 / (0.35 * g0 + 0.65 * k))) for k in m]
    return Image.merge('RGBA', (r.point(f[0]), g.point(f[1]), b.point(f[2]), a))
wide = [sprite('shrub_01.Diffuse', b) for b in [(178, 0, 274, 138), (78, 163, 190, 306), (286, 157, 371, 300), (272, 50, 328, 133)]]
slim = [sprite('shrub_02.Diffuse', b) for b in [(68, 120, 122, 335), (207, 125, 250, 335), (273, 160, 318, 328), (328, 150, 378, 328)]]
frond = [sprite('jacaranda_tree.leaves_diff', (65, 10, 395, 190), 90), sprite('jacaranda_tree.leaves_diff', (100, 235, 400, 395), -90)]
Z, K = 512, 2; rnd = random.Random(5); A = Image.new('RGBA', (Z * 2, Z * 2))
def leaf(cell, s, x, y, a, l, v):  # tövével (x, y)-ban, a irányba mutat
    w = max(3, round(s.width * l / s.height)); q = s.resize((w, max(3, round(l))), Image.LANCZOS); q = Image.merge('RGBA', [c.point(lambda p: min(255, int(p * v))) for c in q.split()[:3]] + [q.getchannel('A')])
    b = Image.new('RGBA', (w, q.height * 2)); b.paste(q, (0, 0)); b = b.rotate(-math.degrees(a) - 90, expand=True, resample=Image.BICUBIC); cell.alpha_composite(b, (max(0, round(x - b.width / 2)), max(0, round(y - b.height / 2)))) if x - b.width / 2 > 0 and y - b.height / 2 > 0 else None
for c in range(4):
    N = Z * K; cell = Image.new('RGBA', (N, N)); tw = []
    n = 6 if c == 1 else 17
    for i in range(n): tw.append((N / 2 + (rnd.random() - .5) * N * .12, N * .52 + (rnd.random() - .5) * N * .12, (i + rnd.random() * .8) / n * math.tau, N * (.24 + rnd.random() * .2)))
    for layer in range(3):
        for x, y, a, l in tw:
            sh = [.62, .85, 1.12][layer]
            if c == 1:
                for _ in range(2): leaf(cell, rnd.choice(frond), x + math.cos(a) * l * .25, y + math.sin(a) * l * .25, a + (rnd.random() - .5) * 1.5, N * (.2 + rnd.random() * .16), sh * (.85 + rnd.random() * .3))
                continue
            S, L0, st = (slim, 62, .12) if c > 1 else (wide, 50, .13)
            t = .1
            while t < 1:
                for s in (-1, 1):
                    if rnd.random() < .78: leaf(cell, rnd.choice(S), x + math.cos(a) * l * t + (rnd.random() - .5) * 50, y + math.sin(a) * l * t + (rnd.random() - .5) * 50, a + s * (.4 + rnd.random()), L0 * (.7 + rnd.random() * .7), sh * (.8 + rnd.random() * .4))
                t += st
    cell = cell.resize((Z, Z), Image.LANCZOS); A.paste(cell, ((c & 1) * Z, (c >> 1) * Z))
# az átlátszó részek is levélszínűek, hogy ne legyen világos szegély
bg = Image.new('RGBA', A.size, (110, 116, 92, 255)); bg.alpha_composite(A); solid = A.getchannel('A').point(lambda v: 255 if v > 250 else 0).filter(ImageFilter.MinFilter(3)); blur = Image.composite(bg, Image.new('RGBA', A.size, (110, 116, 92, 255)), solid).filter(ImageFilter.GaussianBlur(5)).convert('RGB'); rgb = Image.composite(bg.convert('RGB'), blur, solid); rgb.putalpha(A.getchannel('A')); rgb.save(OUT + 'lomb.webp', quality=82, method=6, exact=True)
