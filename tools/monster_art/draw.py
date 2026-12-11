"""
Temporary pixel art for the Monsters faction, in the style of Keith's sprites: 32x32, three or four colours per
creature, lit hard from the upper left with the shadow side left pure black (it becomes the card's background when
the black is cleared), big dramatic shapes that fill the frame.
Each creature is a list of primitives drawn at 4x and reduced to 32x32 (most common colour in each 4x4 block):
  ('e', cx, cy, rx, ry, rot_deg, z, pal)   an ellipsoid (shaded as a 3D lump)
  ('p', [(x,y)...], z, pal, tone)          a flat polygon at one tone (0 dark, 1 mid, 2 light)
  ('l', [(x,y)...], width, z, pal, tone)   a thick line / limb at one tone
  ('d', cx, cy, r, z, rgb)                 a flat dot of one colour (eyes, gems)
python3 tools/monster_art/draw.py <outdir>
"""
import math, sys, os
from PIL import Image, ImageDraw
from collections import Counter

S = 4; N = 32 * S
L = (-0.55, -0.68, 0.48); ln = math.sqrt(sum(v * v for v in L)); L = tuple(v / ln for v in L)

def render(prims, pals):
    col = [[None] * N for _ in range(N)]; zb = [[-1e9] * N for _ in range(N)]
    for pr in prims:
        k = pr[0]
        if k == 'e':
            _, cx, cy, rx, ry, rot, z, pal = pr
            cx, cy, rx, ry = cx * S, cy * S, rx * S, ry * S
            c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot))
            R = int(max(rx, ry)) + 2
            for y in range(max(0, int(cy - R)), min(N, int(cy + R))):
                for x in range(max(0, int(cx - R)), min(N, int(cx + R))):
                    dx, dy = x + .5 - cx, y + .5 - cy
                    u, v = (dx * c + dy * s) / rx, (-dx * s + dy * c) / ry
                    d2 = u * u + v * v
                    if d2 > 1: continue
                    h = math.sqrt(1 - d2)
                    # normal in screen space (rotate back)
                    nu, nv = u, v
                    nx, ny = nu * c - nv * s, nu * s + nv * c
                    n = (nx, ny, h); nl = math.sqrt(sum(t * t for t in n)); n = tuple(t / nl for t in n)
                    zz = z + h
                    if zz < zb[y][x]: continue
                    i = n[0] * L[0] + n[1] * L[1] + n[2] * L[2]
                    tone = -1 if i < 0.12 else 0 if i < 0.5 else 1 if i < 0.82 else 2
                    zb[y][x] = zz; col[y][x] = None if tone < 0 else pals[pal][tone]
        elif k in ('p', 'l', 'd'):
            img = Image.new('L', (N, N), 0); dr = ImageDraw.Draw(img)
            if k == 'p':
                _, pts, z, pal, tone = pr; dr.polygon([(x * S, y * S) for x, y in pts], fill=255); rgb = pals[pal][tone] if tone >= 0 else None
            elif k == 'l':
                _, pts, w, z, pal, tone = pr; dr.line([(x * S, y * S) for x, y in pts], fill=255, width=int(w * S), joint='curve')
                for x, y in pts: dr.ellipse([x * S - w * S / 2, y * S - w * S / 2, x * S + w * S / 2, y * S + w * S / 2], fill=255)
                rgb = pals[pal][tone] if tone >= 0 else None
            else:
                _, cx, cy, r, z, rgb = pr; dr.ellipse([(cx - r) * S, (cy - r) * S, (cx + r) * S, (cy + r) * S], fill=255)
            px = img.load()
            for y in range(N):
                for x in range(N):
                    if px[x, y] and z >= zb[y][x]: zb[y][x] = z; col[y][x] = rgb
    out = Image.new('RGBA', (32, 32), (0, 0, 0, 255)); op = out.load()
    for by in range(32):
        for bx in range(32):
            cnt = Counter(col[by * S + j][bx * S + i] for j in range(S) for i in range(S))
            c, n = cnt.most_common(1)[0]
            if c is None and n < S * S * 0.6:  # mostly-shadow blocks keep a little colour at the edges
                rest = [(cc, nn) for cc, nn in cnt.most_common() if cc is not None]
                if rest and rest[0][1] >= S * S * 0.4: c = rest[0][0]
            if c is not None: op[bx, by] = (*c, 255)
    return out

H = lambda s: tuple(int(s[i:i + 2], 16) for i in (1, 3, 5))
def pal(*hexes): return [H(h) for h in hexes]

P = {
    'green': pal('#1f5a2a', '#3f9a3a', '#9fe05a'),
    'beetle': pal('#183c5a', '#2f78a8', '#8fd8f0'),
    'purple': pal('#3a1f5c', '#6c3aa0', '#b88ae0'),
    'bone': pal('#6a6058', '#b8ab96', '#f2ead6'),
    'red': pal('#5c1418', '#a8282a', '#f06a4a'),
    'gold': pal('#6a4a10', '#c0901c', '#f8e070'),
    'pink': pal('#6a1a4a', '#c43a8a', '#f8a0d0'),
    'ice': pal('#1c3a6a', '#3a7ac8', '#c8f0ff'),
    'rust': pal('#5a2a10', '#a8581c', '#f0a050'),
    'teal': pal('#0f4a4a', '#1f9a8a', '#8ff0d0'),
    'grey': pal('#3a3a48', '#7a7a90', '#d0d0e0'),
    'olive': pal('#3a4214', '#7a8a28', '#d0e070'),
    'brown': pal('#4a2a14', '#8a5a2a', '#d8a868'),
    'cyan': pal('#123a5a', '#1f88b0', '#7ff0f0'),
    'white': pal('#5a6070', '#a8b0c8', '#ffffff'),
    'leaf': pal('#1a4a24', '#2f8a3a', '#a0e870'),
    'violet': pal('#2a1a4a', '#5a3aa0', '#a890f0'),
    'orange': pal('#6a2a0a', '#c8601a', '#f8b050'),
}
EYE = (255, 240, 120); RED_EYE = (255, 70, 60); WHITE = (255, 255, 255)

def legs(cx, cy, n, spread, length, pal_, z=0.2, w=1.6, side=1):
    out = []
    for i in range(n):
        a = math.radians(-spread / 2 + spread * i / max(1, n - 1))
        x1, y1 = cx + side * math.cos(a) * length * .55, cy + math.sin(a) * length * .55 - 3
        x2, y2 = cx + side * math.cos(a) * length, cy + math.sin(a) * length + 2
        out.append(('l', [(cx, cy), (x1, y1), (x2, y2)], w, z, pal_, 0 if side < 0 else 1))
    return out

C = {}
# --- tokens ---
C['beetle'] = [*legs(16, 20, 3, 70, 13, 'beetle', side=-1), *legs(16, 20, 3, 70, 13, 'beetle'),
    ('e', 16, 19, 10, 11, -20, 1, 'beetle'), ('e', 13, 8, 6, 5, -20, 1.4, 'beetle'),
    ('l', [(12, 5), (7, 1)], 1.2, 2, 'beetle', 2), ('l', [(15, 4), (17, 0)], 1.2, 2, 'beetle', 2),
    ('p', [(16, 10), (17, 29), (15.5, 29)], 3, 'beetle', 0), ('d', 11, 8, 1.2, 3, EYE)]
C['spiderling'] = [*legs(16, 18, 4, 100, 12, 'violet', side=-1), *legs(16, 18, 4, 100, 12, 'violet'),
    ('e', 16, 19, 6, 5, 0, 1, 'violet'), ('e', 16, 13, 4, 3.5, 0, 1.3, 'violet'), ('d', 14.5, 12.5, .9, 3, RED_EYE), ('d', 17.5, 12.5, .9, 3, RED_EYE)]
C['fledgeling'] = [('e', 17, 19, 10, 10, 0, 1, 'gold'), ('e', 13, 9, 6.5, 6, 0, 1.5, 'gold'),
    ('p', [(6, 10), (1, 12), (6, 13)], 3, 'orange', 2), ('d', 11, 8, 1.3, 3, (20, 20, 20)), ('d', 10.6, 7.6, .5, 4, WHITE),
    ('p', [(22, 14), (31, 9), (28, 22)], 2, 'gold', 1), ('l', [(14, 28), (12, 31)], 1.3, 2, 'orange', 1), ('l', [(20, 28), (22, 31)], 1.3, 2, 'orange', 1),
    ('p', [(13, 2), (15, 4), (11, 4)], 2.5, 'gold', 2)]
# --- tier 1 ---
C['spider'] = [*legs(17, 17, 4, 120, 16, 'purple', side=-1, w=2), *legs(17, 17, 4, 120, 16, 'purple', w=2),
    ('e', 20, 22, 10, 9, 25, 1, 'purple'), ('e', 12, 13, 6, 5.5, 20, 1.4, 'purple'),
    ('d', 9.5, 12, 1.1, 3, RED_EYE), ('d', 12.5, 11, 1.1, 3, RED_EYE), ('d', 11, 14, .8, 3, RED_EYE),
    ('l', [(9, 16), (7, 20)], 1.4, 3, 'bone', 2), ('l', [(12, 17), (12, 21)], 1.4, 3, 'bone', 2)]
C['oddity'] = [('e', 16, 16, 13, 13, 0, 1, 'pink'), ('e', 15, 15, 8, 7, 0, 1.6, 'white'), ('e', 14, 14, 4.5, 4.5, 0, 2.2, 'teal'),
    ('d', 13.5, 13.5, 2, 3, (10, 10, 14)), ('d', 12.5, 12.5, .8, 4, WHITE),
    ('l', [(5, 26), (2, 31)], 2, 0.5, 'pink', 1), ('l', [(16, 28), (16, 31)], 2, 0.5, 'pink', 1), ('l', [(27, 25), (30, 30)], 2, 0.5, 'pink', 0),
    ('l', [(8, 5), (5, 1)], 1.4, .5, 'pink', 2), ('l', [(24, 6), (28, 2)], 1.4, .5, 'pink', 1)]
C['chalk_digger'] = [('e', 17, 20, 12, 10, -10, 1, 'bone'), ('e', 10, 12, 7, 6, -15, 1.5, 'bone'),
    ('p', [(2, 15), (8, 12), (6, 22), (1, 24)], 2, 'grey', 2), ('l', [(4, 24), (1, 30)], 1.5, 2, 'grey', 1), ('l', [(7, 23), (6, 30)], 1.5, 2, 'grey', 1),
    ('l', [(25, 26), (29, 31)], 2.4, 1.6, 'bone', 0), ('l', [(16, 28), (15, 31)], 2.4, 1.6, 'bone', 1),
    ('d', 8, 10, 1.1, 3, RED_EYE), ('p', [(12, 4), (15, 1), (15, 7)], 2, 'bone', 2), ('p', [(22, 10), (28, 6), (27, 13)], 2, 'bone', 1)]
# --- tier 2 ---
C['grover'] = [('e', 16, 21, 11, 10, 0, 1, 'brown'), ('e', 16, 12, 9, 8, 0, 1.4, 'leaf'),
    ('e', 8, 7, 5, 4, -30, 1.6, 'leaf'), ('e', 24, 6, 5, 4, 30, 1.6, 'leaf'), ('e', 16, 4, 4, 3.5, 0, 1.8, 'leaf'),
    ('d', 12, 18, 1.4, 3, EYE), ('d', 19, 18, 1.4, 3, EYE), ('p', [(12, 24), (20, 24), (16, 27)], 3, 'brown', 0),
    ('l', [(6, 22), (1, 17)], 2.4, 2, 'brown', 2), ('l', [(26, 22), (31, 27)], 2.4, 2, 'brown', 0)]
C['crystal_hollow'] = [('e', 16, 22, 14, 9, 0, 0.8, 'grey'), ('e', 16, 23, 9, 5, 0, 1.2, 'violet'),
    ('p', [(8, 22), (11, 6), (14, 22)], 2, 'cyan', 2), ('p', [(13, 22), (17, 1), (21, 22)], 2.2, 'cyan', 1), ('p', [(18, 22), (23, 9), (26, 22)], 2, 'cyan', 0),
    ('p', [(11, 6), (12, 22), (14, 22)], 2.1, 'cyan', 1), ('p', [(17, 1), (19, 22), (21, 22)], 2.3, 'cyan', 0),
    ('d', 14, 25, 1.3, 3, EYE), ('d', 19, 25, 1.3, 3, EYE)]
C['yip_kite'] = [('p', [(16, 12), (1, 3), (6, 16)], 1, 'orange', 2), ('p', [(16, 12), (31, 4), (26, 17)], 1, 'orange', 0),
    ('e', 16, 15, 5, 8, 0, 1.4, 'orange'), ('e', 16, 7, 4, 3.5, 0, 1.8, 'orange'), ('p', [(13, 4), (12, 0), (15, 3)], 2, 'orange', 2), ('p', [(19, 4), (20, 0), (17, 3)], 2, 'orange', 1),
    ('d', 14.5, 7, .9, 3, EYE), ('d', 17.5, 7, .9, 3, EYE), ('l', [(16, 22), (14, 27), (18, 31)], 1.2, 1, 'gold', 1), ('p', [(17, 30), (21, 29), (19, 32)], 1, 'red', 2)]
C['airfrog'] = [('p', [(14, 14), (2, 4), (8, 18)], 1, 'teal', 2), ('p', [(18, 14), (30, 4), (24, 18)], 1, 'teal', 1),
    ('e', 16, 19, 10, 8, 0, 1.4, 'green'), ('e', 11, 12, 3.5, 3.5, 0, 2, 'green'), ('e', 21, 12, 3.5, 3.5, 0, 2, 'green'),
    ('d', 11, 12, 1.5, 3, EYE), ('d', 21, 12, 1.5, 3, EYE), ('d', 11, 12, .6, 4, (10, 10, 10)), ('d', 21, 12, .6, 4, (10, 10, 10)),
    ('l', [(8, 24), (3, 28), (6, 31)], 2, 1, 'green', 2), ('l', [(24, 24), (29, 28), (26, 31)], 2, 1, 'green', 0), ('p', [(11, 22), (21, 22), (16, 24)], 3, 'green', 0)]
# --- tier 3 ---
C['frizzy_bird'] = [('e', 16, 18, 11, 11, 0, 1, 'pink'), *[('l', [(16 + 9 * math.cos(a), 18 + 9 * math.sin(a)), (16 + 15 * math.cos(a), 18 + 15 * math.sin(a))], 1.6, 1.2, 'pink', 2 if math.cos(a) + math.sin(a) < 0 else 1) for a in [i * math.pi / 6 for i in range(12)]],
    ('e', 13, 13, 5, 5, 0, 1.8, 'pink'), ('p', [(8, 13), (2, 16), (8, 16)], 3, 'orange', 2), ('d', 12, 12, 1.3, 3, (20, 10, 10)), ('d', 11.6, 11.6, .5, 4, WHITE),
    ('l', [(14, 28), (12, 31)], 1.3, 2, 'orange', 1), ('l', [(19, 28), (21, 31)], 1.3, 2, 'orange', 1)]
C['bully'] = [('e', 17, 19, 12, 11, 0, 1, 'red'), ('e', 9, 10, 7, 6, 0, 1.4, 'red'),
    ('e', 25, 9, 6, 7, 20, 1.6, 'red'), ('d', 7, 9, 1.2, 3, EYE), ('p', [(4, 13), (11, 13), (8, 16)], 3, 'bone', 2),
    ('p', [(4, 5), (2, 0), (7, 4)], 2, 'bone', 2), ('p', [(12, 5), (14, 0), (10, 4)], 2, 'bone', 1),
    ('l', [(11, 26), (9, 31)], 3, 1.5, 'red', 1), ('l', [(22, 27), (24, 31)], 3, 1.5, 'red', 0), ('e', 29, 4, 3, 3, 0, 2, 'red')]
C['crystal_mage'] = [('p', [(16, 8), (5, 31), (27, 31)], 1, 'violet', 1), ('p', [(16, 8), (16, 31), (27, 31)], 1.1, 'violet', 0),
    ('e', 16, 9, 5, 5, 0, 1.6, 'violet'), ('p', [(16, 0), (10, 8), (22, 8)], 2, 'violet', 2),
    ('d', 14.5, 10, .9, 3, EYE), ('d', 17.5, 10, .9, 3, EYE), ('l', [(25, 31), (26, 6)], 1.4, 2, 'brown', 1),
    ('p', [(26, 0), (23, 5), (26, 9), (29, 5)], 3, 'cyan', 2), ('p', [(26, 0), (26, 9), (29, 5)], 3.1, 'cyan', 1), ('e', 9, 19, 3, 3, 0, 2, 'violet')]
C['white_worm'] = [('e', 26, 26, 6, 5, 0, 1, 'white'), ('e', 21, 21, 6, 6, 0, 1.2, 'white'), ('e', 16, 15, 6.5, 6.5, 0, 1.4, 'white'), ('e', 11, 9, 7, 7, 0, 1.6, 'white'),
    ('d', 8, 9, 3, 2.5, (40, 10, 20)), ('p', [(5, 7), (7, 9), (5, 11)], 3, 'bone', 2), ('p', [(10, 6), (8, 9), (11, 11)], 3, 'bone', 2), ('d', 12, 5, 1, 3, RED_EYE)]
# --- tier 4 ---
C['bomb'] = [('e', 15, 19, 12, 12, 0, 1, 'grey'), ('e', 21, 6, 3, 3, 0, 1.5, 'grey'), ('l', [(22, 5), (25, 2), (28, 3)], 1.2, 2, 'brown', 2),
    ('d', 29, 2, 2.2, 3, (255, 210, 80)), ('d', 29, 2, 1, 4, WHITE), ('d', 11, 17, 1.6, 3, RED_EYE), ('d', 18, 17, 1.6, 3, RED_EYE), ('p', [(10, 23), (20, 23), (15, 26)], 3, 'grey', 0)]
C['skull_arms'] = [('e', 16, 12, 9, 9, 0, 1.4, 'bone'), ('d', 12, 12, 2.3, 3, (0, 0, 0)), ('d', 20, 12, 2.3, 3, (0, 0, 0)), ('d', 12, 12, .9, 4, RED_EYE), ('d', 20, 12, .9, 4, RED_EYE),
    ('p', [(13, 19), (19, 19), (18, 23), (14, 23)], 2, 'bone', 1), ('l', [(8, 16), (3, 22), (5, 30)], 3, 1, 'bone', 2), ('l', [(24, 16), (29, 22), (27, 30)], 3, 1, 'bone', 0),
    ('l', [(9, 20), (6, 27), (9, 31)], 2.4, 0.9, 'bone', 1), ('l', [(23, 20), (26, 27), (23, 31)], 2.4, 0.9, 'bone', 0), ('e', 16, 26, 6, 5, 0, 1, 'brown')]
C['cyanotoad'] = [('e', 16, 21, 14, 9, 0, 1, 'cyan'), ('e', 10, 11, 4.5, 4.5, 0, 1.6, 'cyan'), ('e', 22, 11, 4.5, 4.5, 0, 1.6, 'cyan'),
    ('d', 10, 11, 2.2, 3, EYE), ('d', 22, 11, 2.2, 3, EYE), ('d', 10, 11, .9, 4, (0, 0, 0)), ('d', 22, 11, .9, 4, (0, 0, 0)),
    ('p', [(6, 22), (26, 22), (16, 25)], 3, 'cyan', 0), ('l', [(4, 26), (1, 31)], 2.4, 1, 'cyan', 2), ('l', [(28, 26), (31, 31)], 2.4, 1, 'cyan', 0),
    ('d', 15, 17, 1, 3, (255, 140, 60)), ('d', 20, 19, .9, 3, (255, 140, 60)), ('d', 12, 20, .9, 3, (255, 140, 60))]
C['desert_peeper'] = [('e', 16, 25, 15, 7, 0, 0.6, 'gold'), ('e', 16, 17, 7, 9, 0, 1.2, 'olive'), ('e', 16, 9, 6, 6, 0, 1.6, 'olive'),
    ('d', 16, 9, 3, 3, WHITE), ('d', 16, 9, 1.4, 4, (10, 10, 10)), ('p', [(10, 6), (6, 1), (12, 4)], 2, 'olive', 2), ('p', [(22, 6), (26, 1), (20, 4)], 2, 'olive', 1),
    ('l', [(9, 18), (3, 14)], 1.6, 1.5, 'olive', 2), ('l', [(23, 18), (29, 14)], 1.6, 1.5, 'olive', 0)]
# --- tier 5 ---
C['beetle_ghost'] = [('p', [(6, 14), (26, 14), (29, 31), (24, 27), (20, 31), (16, 27), (12, 31), (8, 27), (3, 31)], 1, 'white', 1),
    ('p', [(16, 14), (26, 14), (29, 31), (24, 27), (20, 31), (16, 27)], 1.1, 'white', 0),
    ('e', 16, 14, 11, 10, 0, 1.4, 'white'), ('d', 12, 13, 2, 3, (20, 40, 80)), ('d', 20, 13, 2, 3, (20, 40, 80)), ('d', 12, 13, .8, 4, (140, 220, 255)), ('d', 20, 13, .8, 4, (140, 220, 255)),
    ('l', [(11, 5), (6, 0)], 1.2, 2, 'white', 2), ('l', [(21, 5), (26, 0)], 1.2, 2, 'white', 1)]
C['black_thatch'] = [*[('l', [(16, 18), (16 + 16 * math.cos(a), 18 + 16 * math.sin(a))], 2, 0.5, 'brown', 2 if math.cos(a) + math.sin(a) < 0 else 1) for a in [i * math.pi / 8 + .2 for i in range(16)]],
    ('e', 16, 18, 10, 10, 0, 1, 'brown'), ('d', 12, 16, 1.6, 3, EYE), ('d', 20, 16, 1.6, 3, EYE), ('p', [(11, 22), (21, 22), (16, 25)], 3, 'brown', 0),
    ('e', 6, 27, 3, 2.5, 0, 2, 'beetle'), ('e', 26, 28, 3, 2.5, 0, 2, 'beetle'), ('e', 16, 30, 3, 2, 0, 2, 'beetle')]
C['arachna_witch'] = [*legs(16, 22, 4, 110, 16, 'purple', side=-1, w=1.8), *legs(16, 22, 4, 110, 16, 'purple', w=1.8),
    ('e', 16, 24, 9, 7, 0, 1, 'purple'), ('e', 16, 14, 5, 7, 0, 1.4, 'pink'), ('e', 16, 6, 4, 4, 0, 1.7, 'pink'),
    ('p', [(16, 0), (9, 4), (12, 9), (8, 12), (13, 7)], 2, 'red', 2), ('p', [(16, 0), (23, 4), (20, 9), (24, 12), (19, 7)], 2, 'red', 0),
    ('d', 14.5, 6, .8, 3, EYE), ('d', 17.5, 6, .8, 3, EYE), ('l', [(12, 13), (5, 9)], 1.4, 2, 'pink', 2), ('l', [(20, 13), (27, 9)], 1.4, 2, 'pink', 1)]
C['frost_beast'] = [('e', 16, 20, 13, 11, 0, 1, 'ice'), ('e', 10, 10, 7, 6, -10, 1.4, 'ice'),
    ('p', [(4, 6), (1, 0), (7, 4)], 2, 'ice', 2), ('p', [(14, 5), (17, 0), (12, 4)], 2, 'ice', 1), ('d', 8, 10, 1.3, 3, (180, 240, 255)),
    ('p', [(20, 9), (23, 2), (25, 10)], 2, 'ice', 2), ('p', [(25, 10), (29, 4), (30, 13)], 2, 'ice', 1),
    ('l', [(9, 27), (7, 31)], 3, 1.5, 'ice', 1), ('l', [(23, 28), (25, 31)], 3, 1.5, 'ice', 0), ('p', [(4, 13), (11, 13), (7, 16)], 3, 'white', 2)]
# --- tier 6 ---
C['rust_angel'] = [('p', [(16, 14), (0, 2), (2, 22)], 1, 'rust', 2), ('p', [(16, 14), (32, 2), (30, 22)], 1, 'rust', 0),
    ('p', [(16, 14), (3, 8), (5, 18)], 1.1, 'rust', 1), ('p', [(16, 14), (29, 8), (27, 18)], 1.1, 'rust', 1),
    ('p', [(16, 10), (10, 31), (22, 31)], 1.4, 'rust', 1), ('p', [(16, 10), (16, 31), (22, 31)], 1.5, 'rust', 0),
    ('e', 16, 8, 4, 4.5, 0, 1.8, 'rust'), ('l', [(10, 2), (22, 2)], 1, 2, 'gold', 2), ('d', 14.5, 8, .8, 3, (120, 255, 240)), ('d', 17.5, 8, .8, 3, (120, 255, 240))]
C['t_rex'] = [('e', 20, 19, 9, 8, 20, 1, 'green'), ('e', 10, 9, 8, 6, -15, 1.5, 'green'), ('p', [(3, 12), (13, 12), (8, 15)], 2.5, 'bone', 2),
    ('p', [(2, 11), (4, 13), (6, 11), (8, 13), (10, 11)], 3, 'bone', 2), ('d', 9, 7, 1.2, 3, RED_EYE),
    ('l', [(26, 22), (31, 30)], 3, .8, 'green', 0), ('l', [(17, 25), (14, 31)], 3, 1.5, 'green', 1), ('l', [(23, 25), (25, 31)], 3, 1.2, 'green', 0),
    ('l', [(14, 17), (11, 20)], 1.2, 2, 'green', 2)]
C['beetle_basket'] = [('e', 16, 23, 13, 8, 0, 1, 'brown'), ('l', [(4, 21), (16, 4), (28, 21)], 1.6, .5, 'brown', 2),
    ('e', 10, 16, 5, 4.5, -20, 1.6, 'beetle'), ('e', 21, 15, 5, 4.5, 20, 1.6, 'beetle'), ('d', 8, 15, 1, 3, EYE), ('d', 23, 14, 1, 3, EYE),
    ('l', [(5, 23), (27, 23)], 1, 2, 'brown', 0), ('l', [(5, 26), (27, 26)], 1, 2, 'brown', 0)]

if __name__ == '__main__':
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    for k, prims in C.items():
        render(prims, P).save(os.path.join(out, f'{k}.png'))
    print(len(C), 'sprites')
