"""Pixel-art sprites for the battle effects (src/assets/fx): rings, glows, orbs and sparks drawn pixel by pixel,
shown scaled up with image-rendering: pixelated (theme.css "pixel effects"). Run: python3 tools/fx_sprites.py"""
from PIL import Image
import os

OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'assets', 'fx')
os.makedirs(OUT, exist_ok=True)

def hexc(h, a=255):
    h = h.lstrip('#'); return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)

def d(x, y, w, h):
    """distance of pixel (x,y)'s centre from the centre of a w x h grid, 1.0 at the ellipse's edge"""
    cx, cy = w / 2, h / 2
    return (((x + 0.5 - cx) / (w / 2)) ** 2 + ((y + 0.5 - cy) / (h / 2)) ** 2) ** 0.5

def glow(name, w, h, bands, dither=True):
    """a filled blob: bands = [(edge, colour)] from the centre out (edge in 0..1); the outermost band is checkered"""
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0)); px = im.load()
    for y in range(h):
        for x in range(w):
            r = d(x, y, w, h)
            for i, (edge, col) in enumerate(bands):
                if r <= edge:
                    if dither and i == len(bands) - 1 and (x + y) % 2: break
                    px[x, y] = hexc(col); break
    im.save(os.path.join(OUT, name + '.png'))

def ring(name, w, h, bands):
    """a ring: bands = [(inner, outer, colour)] as fractions of the radius"""
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0)); px = im.load()
    for y in range(h):
        for x in range(w):
            r = d(x, y, w, h)
            for lo, hi, col in bands:
                if lo <= r <= hi:
                    if col.endswith('~'):
                        if (x + y) % 2: break
                        col = col[:-1]
                    px[x, y] = hexc(col); break
    im.save(os.path.join(OUT, name + '.png'))

def grid(name, rows, pal):
    h = len(rows); w = max(len(r) for r in rows)
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0)); px = im.load()
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch in pal: px[x, y] = hexc(pal[ch])
    im.save(os.path.join(OUT, name + '.png'))

# a hit: a white ring with pink edges
ring('impact', 15, 15, [(0.62, 0.74, '#ff8fc8'), (0.74, 0.92, '#ffffff'), (0.92, 1.05, '#ff8fc8')])
# Bubble: an aqua oval (gained, or popping)
ring('shield', 19, 23, [(0.70, 0.80, '#a8f6fb~'), (0.80, 0.90, '#3fd8e8'), (0.90, 1.04, '#a8f6fb')])
glow('shatter', 22, 26, [(0.35, '#f0ffff'), (0.65, '#a8f6fb'), (1.0, '#46d2e6')])
grid('shard', ['.w..', 'wwa.', '.aac', '..c.'], {'w': '#f0ffff', 'a': '#5fe3ef', 'c': '#2bb8d6'})
# glows: stats (green), Doomstrike (green), a summon (pink), Reborn (a pale pillar), Gems (red)
glow('buff', 19, 23, [(0.45, '#c8ffdc'), (0.75, '#9dffc0'), (1.0, '#5fd68e')])
glow('venom', 17, 17, [(0.35, '#d4ffc8'), (0.7, '#8cff78'), (1.0, '#3cc85a')])
glow('summon', 20, 20, [(0.4, '#ffe0f0'), (0.72, '#ffb6dc'), (1.0, '#b79cf2')])
glow('reborn', 13, 36, [(0.4, '#ffffff'), (0.72, '#dcfaff'), (1.0, '#96e6ff')])
glow('gem', 11, 11, [(0.3, '#ffffff'), (0.65, '#ff466e'), (1.0, '#c21e4a')])
glow('muzzle', 9, 9, [(0.35, '#ffffff'), (0.7, '#ffe38a'), (1.0, '#ff9640')])
# flying balls: ability damage (white), the hero (gold), a kill (purple); a mote (gold); Tinker's dot (white)
for n, cols in {'orb': ('#ffffff', '#ffffff', '#c8dcff'), 'orb_hero': ('#ffffff', '#ffe08a', '#ffb43c'),
                'orb_kill': ('#ffffff', '#a77bff', '#5a32a0'), 'orb_gold': ('#ffffff', '#ffe38a', '#ffc850')}.items():
    glow(n, 9, 9, [(0.35, cols[0]), (0.7, cols[1]), (1.0, cols[2])])
ring('burst', 11, 11, [(0.55, 0.8, '#fff0b4'), (0.8, 1.05, '#ffe38a')])
# the triple: a big gold flash, and its sparks
glow('flash', 31, 31, [(0.2, '#ffffff'), (0.45, '#ffeca0'), (0.75, '#ffd36a'), (1.0, '#ffb4dc')])
grid('spark', ['.y.', 'ywy', '.y.'], {'w': '#ffffff', 'y': '#ffd36a'})
# a bullet (Shotgun): a gold slug with a short trail
grid('bullet', ['..oyyyw.', 'ooyyywww', '..oyyyw.'], {'o': '#ff9640', 'y': '#ffe7a6', 'w': '#ffffff'})
# a kill: a purple X; Taunt gained: a shield
grid('kill', ['xx...xx', 'xXx.xXx', '.xXxXx.', '..xXx..', '.xXxXx.', 'xXx.xXx', 'xx...xx'], {'x': '#5a32a0', 'X': '#c9a8ff'})
grid('taunt', ['.kkkkkkk.', 'kwwwwwwwk', 'kwssssswk', 'kwssssswk', 'kwssssswk', '.kwsssswk.'[:9], '.kwssswk.', '..kwswk..', '...kwk...', '....k....'],
     {'k': '#201f23', 'w': '#f4eee8', 's': '#9aa4b4'})
print('fx sprites:', sorted(os.listdir(OUT)))
