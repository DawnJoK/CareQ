"""Draws the sign-in screen's medical background (original artwork, no third-party images).
    python tools/art/medical.py      -> apps/shell/assets/medical-wide.jpg, medical-tall.jpg and their -dark versions
"""
import math
import os
import random

from PIL import Image, ImageDraw

SS = 2  # supersampling for smooth edges
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'apps', 'shell', 'assets')
DARK = False
BLUE, TEAL, NAVY = (194, 37, 107), (168, 69, 143), (110, 35, 75)
PAPER = (255, 255, 255)          # discs behind crosses, capsule bodies, soft halos
HOLE = (255, 235, 243, 255)      # inside of the stethoscope's chest piece
STOPS = [(0.0, (255, 239, 245)), (0.5, (253, 224, 236)), (1.0, (245, 224, 244))]
HALO = 110                       # strength of the large soft circles
DISC = 215                       # strength of the discs behind the big crosses


def use_dark():
    global DARK, BLUE, TEAL, NAVY, PAPER, HOLE, STOPS, HALO, DISC
    DARK = True
    BLUE, TEAL, NAVY = (229, 85, 155), (195, 105, 176), (226, 170, 198)
    PAPER, HOLE = (235, 180, 210), (40, 18, 30, 255)
    STOPS = [(0.0, (26, 12, 20)), (0.5, (40, 18, 32)), (1.0, (38, 18, 46))]
    HALO, DISC = 14, 34


def gradient(w, h):
    stops = STOPS
    col = Image.new('RGB', (1, h))
    for y in range(h):
        t = y / max(1, h - 1)
        for (a, ca), (b, cb) in zip(stops, stops[1:]):
            if a <= t <= b:
                f = (t - a) / (b - a)
                col.putpixel((0, y), tuple(int(ca[i] + (cb[i] - ca[i]) * f) for i in range(3)))
                break
    return col.resize((w, h)).convert('RGBA')


class Art:
    """Draws each item on its own transparent layer so that transparency stacks correctly."""

    def __init__(self, w, h):
        self.img = gradient(w * SS, h * SS)

    def layer(self):
        return Image.new('RGBA', self.img.size, (255, 255, 255, 0))

    def stroke(self, d, pts, color, width):
        pts = [(x * SS, y * SS) for x, y in pts]
        w = int(width * SS)
        d.line(pts, fill=color, width=w, joint='curve')
        for x, y in (pts[0], pts[-1]):  # round ends
            d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=color)

    def put(self, layer):
        self.img.alpha_composite(layer)

    def cross(self, x, y, size, color, alpha):
        layer = self.layer()
        d = ImageDraw.Draw(layer)
        a, b = size / 2, size / 6
        for box in ([x - b, y - a, x + b, y + a], [x - a, y - b, x + a, y + b]):
            d.rounded_rectangle([v * SS for v in box], radius=b * 0.45 * SS, fill=color + (alpha,))
        self.put(layer)

    def capsule(self, x, y, length, angle, alpha):
        size = int(length * SS * 1.4)
        tile = Image.new('RGBA', (size, size), (255, 255, 255, 0))
        d = ImageDraw.Draw(tile)
        c, hl, hw = size / 2, length * SS / 2, length * SS * 0.19
        d.rounded_rectangle([c - hl, c - hw, c + hl, c + hw], radius=hw, fill=((232, 204, 220) if DARK else (255, 255, 255)) + (alpha,))
        half = Image.new('L', (size, size), 0)
        ImageDraw.Draw(half).rectangle([c, 0, size, size], fill=255)
        coloured = Image.new('RGBA', (size, size), (255, 255, 255, 0))
        ImageDraw.Draw(coloured).rounded_rectangle([c - hl, c - hw, c + hl, c + hw], radius=hw, fill=TEAL + (alpha,))
        tile.paste(coloured, (0, 0), Image.composite(coloured.split()[3], Image.new('L', (size, size), 0), half))
        d = ImageDraw.Draw(tile)
        d.rounded_rectangle([c - hl, c - hw, c + hl, c + hw], radius=hw, outline=BLUE + (alpha,), width=int(2.5 * SS))
        tile = tile.rotate(angle, resample=Image.BICUBIC)
        layer = self.layer()
        layer.paste(tile, (int(x * SS - c), int(y * SS - c)))
        self.put(layer)

    def molecule(self, x, y, r, cells, alpha):
        """A small cluster of hexagons with atoms on the corners."""
        layer = self.layer()
        d = ImageDraw.Draw(layer)
        for q, row in cells:
            cx = x + r * math.sqrt(3) * (q + row / 2)
            cy = y + r * 1.5 * row
            pts = [(cx + r * math.cos(math.radians(60 * i - 30)), cy + r * math.sin(math.radians(60 * i - 30))) for i in range(6)]
            self.stroke(d, pts + [pts[0]], BLUE + (alpha,), 3)
            for px, py in pts[::2]:
                d.ellipse([(px - 6) * SS, (py - 6) * SS, (px + 6) * SS, (py + 6) * SS], fill=TEAL + (min(255, alpha + 50),))
        self.put(layer)

    def heartbeat(self, y, width, start, end, alpha, thickness):
        """An ECG trace from x=start to x=end."""
        layer = self.layer()
        d = ImageDraw.Draw(layer)
        unit = width / 6
        beat = [(0, 0), (.20, 0), (.26, -14), (.32, 0), (.40, 0), (.44, 18), (.50, -92), (.56, 52), (.61, 0), (.72, 0), (.80, -24), (.88, 0), (1, 0)]
        pts = []
        x = start
        while x < end:
            pts += [(x + u * unit, y + v * (unit / 300)) for u, v in beat]
            x += unit
        pts = [p for p in pts if p[0] <= end]
        self.stroke(d, pts, TEAL + (alpha,), thickness)
        ex, ey = pts[-1]
        d.ellipse([(ex - 9) * SS, (ey - 9) * SS, (ex + 9) * SS, (ey + 9) * SS], fill=TEAL + (min(255, alpha + 60),))
        self.put(layer)

    def stethoscope(self, x, y, s, alpha):
        layer = self.layer()
        d = ImageDraw.Draw(layer)
        ink = NAVY + (alpha,)

        def curve(p0, p1, p2, p3, n=60):
            out = []
            for i in range(n + 1):
                t = i / n
                m = 1 - t
                out.append(tuple(x_y + s * (m**3 * p0[k] + 3 * m * m * t * p1[k] + 3 * m * t * t * p2[k] + t**3 * p3[k]) for k, x_y in enumerate((x, y))))
            return out

        self.stroke(d, curve((-70, -150), (-95, 20), (-45, 60), (0, 62)), ink, 13 * s)   # left ear tube
        self.stroke(d, curve((70, -150), (95, 20), (45, 60), (0, 62)), ink, 13 * s)      # right ear tube
        self.stroke(d, curve((0, 62), (0, 210), (185, 230), (190, 70)), ink, 15 * s)     # long tube
        for sign in (-1, 1):
            self.stroke(d, curve((sign * 70, -150), (sign * 66, -172), (sign * 52, -178), (sign * 38, -176)), ink, 9 * s)
            ex, ey = x + sign * 36 * s, y - 176 * s
            d.ellipse([(ex - 10 * s) * SS, (ey - 10 * s) * SS, (ex + 10 * s) * SS, (ey + 10 * s) * SS], fill=ink)
        cx, cy = x + 190 * s, y + 38 * s                                                 # chest piece
        for r, color in ((40, ink), (28, HOLE), (15, TEAL + (alpha,))):
            d.ellipse([(cx - r * s) * SS, (cy - r * s) * SS, (cx + r * s) * SS, (cy + r * s) * SS], fill=color)
        self.put(layer)

    def halo(self, x, y, r, color, alpha):
        layer = self.layer()
        ImageDraw.Draw(layer).ellipse([(x - r) * SS, (y - r) * SS, (x + r) * SS, (y + r) * SS], fill=color + (alpha,))
        self.put(layer)

    def save(self, name, w, h):
        name = name.replace('.jpg', '-dark.jpg') if DARK else name
        self.img.convert('RGB').resize((w, h), Image.LANCZOS).save(os.path.join(OUT, name), quality=86, optimize=True, progressive=True)
        print(name, w, h, os.path.getsize(os.path.join(OUT, name)) // 1024, 'KB')


def sprinkle(art, w, h, count, rng):
    """Faint small crosses on a jittered grid, for texture."""
    cols = max(1, int(math.sqrt(count * w / h)))
    rows = max(1, count // cols)
    for i in range(cols):
        for j in range(rows):
            art.cross((i + rng.uniform(.2, .8)) * w / cols, (j + rng.uniform(.2, .8)) * h / rows, rng.uniform(12, 22), BLUE, rng.randint(28, 52))


HEX = [(0, 0), (1, 0), (0, 1), (-1, 2), (1, -1)]


def wide():
    w, h, rng = 1920, 1100, random.Random(3)
    art = Art(w, h)
    art.halo(180, 160, 330, PAPER, HALO)
    art.halo(1760, 930, 380, PAPER, HALO)
    sprinkle(art, w, h, 70, rng)
    art.molecule(170, 110, 58, HEX, 75)
    art.molecule(1640, 140, 64, HEX[:4], 70)
    art.molecule(620, 1000, 42, HEX[:3], 55)
    art.heartbeat(880, 1500, -20, 640, 150, 7)
    art.heartbeat(300, 1500, 1290, 1940, 120, 6)
    art.stethoscope(265, 440, 1.35, 215)
    for x, y, size, color, alpha in ((1570, 540, 150, BLUE, 200), (1760, 420, 66, TEAL, 180), (1430, 760, 52, BLUE, 120), (480, 140, 58, TEAL, 150)):
        art.halo(x, y, size * .82, PAPER, DISC)
        art.cross(x, y, size * .9, color, alpha)
    for x, y, length, angle in ((1690, 800, 150, 32), (1520, 930, 96, -24), (1820, 660, 82, 68), (150, 720, 92, -38), (500, 830, 70, 20)):
        art.capsule(x, y, length, angle, 215)
    art.save('medical-wide.jpg', w, h)


def tall():
    w, h, rng = 860, 1800, random.Random(5)
    art = Art(w, h)
    art.halo(90, 130, 230, PAPER, HALO)
    sprinkle(art, w, h, 55, rng)
    art.molecule(70, 90, 46, HEX, 70)
    art.molecule(720, 1660, 46, HEX[:4], 65)
    art.heartbeat(250, 900, -20, 880, 110, 6)
    art.heartbeat(1620, 900, -20, 560, 130, 6)
    for x, y, size, color in ((760, 130, 90, BLUE), (110, 1700, 70, TEAL)):
        art.halo(x, y, size * .82, PAPER, DISC)
        art.cross(x, y, size * .9, color, 180)
    for x, y, length, angle in ((790, 1520, 100, 40), (80, 330, 80, -30)):
        art.capsule(x, y, length, angle, 200)
    art.save('medical-tall.jpg', w, h)


os.makedirs(OUT, exist_ok=True)
wide()
tall()
use_dark()
wide()
tall()
