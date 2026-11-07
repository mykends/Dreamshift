#!/usr/bin/env python3
"""
PLACEHOLDER ART for Dream Shift (Act 1, pastel dream house, side-on).

Every PNG this writes into public/assets/ is a stand-in, drawn in code.
The plan is for the team to redraw them by hand (Aseprite / LibreSprite)
at the SAME sizes and file names, then stop running this script.
Re-running it overwrites public/assets/.

Usage:  python3 tools/art/make_placeholder_art.py
"""
from __future__ import annotations

import math
import random
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[2] / "public" / "assets"
OUT.mkdir(parents=True, exist_ok=True)

CELL = 36  # one room, in game pixels
GAME_W, GAME_H = 480, 270


def hexc(h: str, a: int = 255) -> tuple[int, int, int, int]:
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


# ---------------------------------------------------------------- palette
P = {
    # night outside the dream
    "night0": "#141128", "night1": "#1c1838", "night2": "#272250", "night3": "#332d63",
    "trees": "#201c3e", "trees2": "#2a2550", "star": "#e8e0ff", "moon": "#fff1c9",
    # house structure
    "frame": "#2e2440", "beam": "#4a3a5e", "beam_l": "#6b5884", "trim": "#8d7aa6",
    # floor
    "floor": "#a07c6e", "floor_d": "#7d5e54", "floor_line": "#5e463f",
    # furniture wood (plum-ish pastel)
    "wood": "#9a7088", "wood_d": "#76546a", "wood_l": "#b78ea5",
    # plants
    "leaf": "#86c9a3", "leaf_d": "#5f9e80",
    # ladder
    "lad": "#c49a74", "lad_d": "#94704f",
    # light
    "bulb": "#fff2a8", "glow": "#fff6c8", "shade": "#e7b2c9",
    # sunrise / exit
    "sun0": "#fff8e0", "sun1": "#ffe9a8", "sun2": "#ffd27a", "sun3": "#f5b56b",
    # sleeper
    "skin": "#f3c9a8", "skin_d": "#d9a888", "cap": "#f0a8c8", "cap_d": "#d184aa",
    "pom": "#fff4fb", "pj": "#a9cdf2", "pj_d": "#7fa6db", "sock": "#e8e0ff", "line": "#4a3a5e",
    # memory fragment
    "frag": "#ff9ad5", "frag_l": "#ffd1ec", "white": "#ffffff",
    # anchored
    "bolt": "#a9bde0", "bolt_d": "#6f7fa3", "chain": "#8a97b8",
    # ui
    "ui": "#d9d2ff", "ui_hi": "#ffffff", "ui_dim": "#4a4370", "panel": "#221d42",
    # the house: kitchens, bathrooms, the phone
    "steel": "#d3dbea", "steel_d": "#98a3bd", "porcelain": "#f4f1f8", "porcelain_d": "#c9c3d8",
    "water": "#9fd3f0", "screen": "#7fd1c7", "screen_d": "#3b3b5c", "paper": "#f6edd9", "ink": "#3a2f4f",
    "phone": "#c0475f", "phone_d": "#8e2f45", "box": "#c9a27a", "box_d": "#9c7a58", "fabric": "#9db7e0", "fabric_d": "#7392c4",
    # the dream: odd things in the house
    "eye_w": "#f2eee8", "iris": "#4f7fa6", "fish": "#ffb072", "fish_d": "#d9784a", "cloud": "#f3f0ff",
    "hand": "#6a2a44", "drip": "#2c2440", "figure": "#0b0816",
}
C = {k: hexc(v) for k, v in P.items()}
CLEAR = (0, 0, 0, 0)

WALLPAPERS = {  # (base, pattern, shadow)
    "lavender": ("#c9b8e8", "#b9a6dd", "#a593cc"),
    "mint": ("#b5e2d0", "#a2d4c0", "#8fc1ad"),
    "peach": ("#f5cdb8", "#eab9a2", "#d9a48d"),
    "sky": ("#b8d4ef", "#a5c4e5", "#91b0d3"),
    "rose": ("#efc2d4", "#e2adc3", "#cf98af"),
    "plank": ("#b89a80", "#a68770", "#8f735f"),   # attic boards
    "stone": ("#9894ab", "#89859c", "#76728a"),   # the cellar
}


def new(w: int, h: int) -> Image.Image:
    return Image.new("RGBA", (w, h), CLEAR)


def rect(img: Image.Image, x: int, y: int, w: int, h: int, col) -> None:
    if w <= 0 or h <= 0:
        return
    ImageDraw.Draw(img).rectangle([x, y, x + w - 1, y + h - 1], fill=col)


def px(img: Image.Image, x: int, y: int, col) -> None:
    if 0 <= x < img.width and 0 <= y < img.height:
        img.putpixel((x, y), col)


def sprite(rows: list[str], key: dict[str, str]) -> Image.Image:
    """ASCII sprite: '.' is transparent, every other char maps to a palette name."""
    h, w = len(rows), max(len(r) for r in rows)
    img = new(w, h)
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch != ".":
                img.putpixel((x, y), C[key[ch]])
    return img


def save(img: Image.Image, name: str) -> None:
    img.save(OUT / name)


# ================================================================ ROOM LAYERS
# Room geometry (36x36):
#   ceiling band y0-1, floor band y32-35, side walls x0-1 / x34-35
#   side doorways: y18-31 (14 px, walker is 16 tall incl. cap so it ducks a bit)
#   hatches / ladder: x14-21 (centre)
DOOR_Y0, DOOR_Y1 = 17, 31
HATCH_X0, HATCH_X1 = 14, 21


def wallpaper(name: str, base: str, pat: str, shadow: str) -> None:
    img = new(CELL, CELL)
    rect(img, 0, 0, CELL, CELL, hexc(base))
    # little diamond / dot pattern
    for y in range(4, 30, 6):
        for x in range(2 + (y // 6) % 2 * 3, 34, 6):
            px(img, x, y, hexc(pat))
            px(img, x + 1, y + 1, hexc(pat))
    # shadow under the ceiling and baseboard
    rect(img, 0, 2, CELL, 2, hexc(shadow))
    rect(img, 0, 30, CELL, 2, hexc(shadow))
    save(img, f"wallpaper_{name}.png")


def sunrise_wallpaper() -> None:
    img = new(CELL, CELL)
    bands = ["sun3", "sun2", "sun1", "sun1", "sun0"]
    for y in range(CELL):
        rect(img, 0, y, CELL, 1, C[bands[min(len(bands) - 1, y * len(bands) // 32)]])
    save(img, "wallpaper_sunrise.png")


def side_wall(side: str, open_: bool) -> None:
    img = new(CELL, CELL)
    x = 0 if side == "w" else CELL - 2
    rect(img, x, 0, 2, CELL, C["beam"])
    rect(img, x + (1 if side == "w" else 0), 0, 1, CELL, C["frame"])
    if open_:
        rect(img, x, DOOR_Y0, 2, DOOR_Y1 - DOOR_Y0 + 1, CLEAR)
        # door trim: lintel + jamb highlight
        rect(img, x, DOOR_Y0 - 1, 2, 1, C["trim"])
        jamb = x + 1 if side == "w" else x
        rect(img, jamb + (1 if side == "w" else -1), DOOR_Y0 - 1, 1, DOOR_Y1 - DOOR_Y0 + 2, C["beam_l"])
    save(img, f"wall_{side}_{'open' if open_ else 'closed'}.png")


def ceiling(open_: bool) -> None:
    img = new(CELL, CELL)
    rect(img, 0, 0, CELL, 2, C["beam"])
    rect(img, 0, 1, CELL, 1, C["frame"])
    if open_:
        rect(img, HATCH_X0, 0, HATCH_X1 - HATCH_X0 + 1, 2, CLEAR)
        px(img, HATCH_X0 - 1, 1, C["trim"])
        px(img, HATCH_X1 + 1, 1, C["trim"])
    save(img, f"ceiling_{'open' if open_ else 'closed'}.png")


def floor(open_: bool) -> None:
    img = new(CELL, CELL)
    rect(img, 0, 32, CELL, 4, C["floor"])
    rect(img, 0, 32, CELL, 1, C["floor_d"])
    rect(img, 0, 35, CELL, 1, C["frame"])
    for x in range(3, CELL, 8):
        rect(img, x, 33, 1, 2, C["floor_line"])
    if open_:
        rect(img, HATCH_X0, 32, HATCH_X1 - HATCH_X0 + 1, 4, CLEAR)
        rect(img, HATCH_X0 - 1, 32, 1, 4, C["floor_line"])
        rect(img, HATCH_X1 + 1, 32, 1, 4, C["floor_line"])
    save(img, f"floor_{'open' if open_ else 'closed'}.png")


def ladder(name: str, y0: int, y1: int) -> None:
    img = new(CELL, CELL)
    rect(img, HATCH_X0 + 1, y0, 1, y1 - y0 + 1, C["lad_d"])
    rect(img, HATCH_X1 - 1, y0, 1, y1 - y0 + 1, C["lad_d"])
    for y in range(y0 + 1, y1 + 1, 4):
        rect(img, HATCH_X0 + 1, y, HATCH_X1 - HATCH_X0 - 1, 1, C["lad"])
    save(img, f"ladder_{name}.png")


def void(i: int) -> None:
    """A room that isn't there tonight: the inside of the house's walls (studs, lath, plaster)."""
    rng = random.Random(100 + i)
    img = new(CELL, CELL)
    rect(img, 0, 0, CELL, CELL, hexc("#2f2742"))
    for y in range(2, CELL, 4):  # lath
        rect(img, 0, y, CELL, 2, hexc("#3a3050"))
    for x in (0, 18):  # studs
        rect(img, x, 0, 4, CELL, hexc("#4a3d5c"))
        rect(img, x + 3, 0, 1, CELL, hexc("#271f37"))
    for _ in range(5):  # plaster crumbs
        px(img, rng.randint(5, 34), rng.randint(1, 34), hexc("#5b4d6e"))
    if i == 2:  # a scrap of old wallpaper
        rect(img, 7, 9, 7, 9, hexc("#8d7aa6", 160))
        px(img, 9, 11, hexc("#b9a6dd")); px(img, 11, 14, hexc("#b9a6dd"))
    save(img, f"void_{i}.png")


# ================================================================ PROPS
WOODKEY = {"o": "frame", "w": "wood", "d": "wood_d", "l": "wood_l"}

PROPS: dict[str, tuple[list[str], dict[str, str]]] = {
    "bed": ([
        "o.........",
        "lo........",
        "lo.ppppp..",
        "lobbbbbbbo",
        "lobbbbbbbo",
        "loooooooo.",
        "wwwwwwwwww",
        "d........d",
    ], {**WOODKEY, "p": "pom", "b": "cap"}),
    "dresser": ([
        "oooooooo",
        "olllllll",
        "owwwwwwo",
        "owddwddo",
        "owwwwwwo",
        "owddwddo",
        "owwwwwwo",
        "odddddo.",
        "d.....d.",
    ], WOODKEY),
    "shelf": ([
        "oooooooo",
        "o.r.bg.o",
        "o.rpbg.o",
        "oooooooo",
        "o..ss..o",
        "o.yss..o",
        "oooooooo",
    ], {**WOODKEY, "r": "frag", "b": "pj_d", "g": "line", "p": "pom", "s": "sun2", "y": "sun3"}),
    "plant": ([
        "..g.G.",
        ".gGggg",
        "gg.gG.",
        ".gGgg.",
        "..Gg..",
        ".dwwd.",
        ".dwwd.",
        "..dd..",
    ], {**WOODKEY, "g": "leaf", "G": "leaf_d"}),
    "clock": ([
        ".ooo.",
        "owwwo",
        "ossso",
        "osdso",
        "owwwo",
        "ow.wo",
        "owdwo",
        "ow.wo",
        "owwwo",
        "owwwo",
        "odddo",
    ], {**WOODKEY, "s": "sun0"}),
    "teddy": ([
        "b...b",
        "bbbbb",
        "bebeb",
        ".bbb.",
        "bbbbb",
        "b.b.b",
    ], {"b": "lad", "e": "frame"}),
    "chair": ([
        "o.....",
        "o.....",
        "o.....",
        "oooooo",
        "owwwwo",
        "o....o",
        "o....o",
    ], WOODKEY),
}

WALL_PROPS: dict[str, tuple[list[str], dict[str, str]]] = {
    "window": ([
        "oooooooo",
        "onnnnnmo",
        "onsnnmmo",
        "onnnnnno",
        "oooooooo",
        "onnsnnno",
        "onnnnnno",
        "oooooooo",
    ], {"o": "wood_d", "n": "night2", "s": "star", "m": "moon"}),
    "picture": ([
        "oooooo",
        "osssso",
        "oskkso",
        "okkkko",
        "oooooo",
    ], {"o": "wood_d", "s": "pj", "k": "cap_d"}),
    "frame_round": ([
        ".ooo.",
        "offfo",
        "ofmfo",
        ".ooo.",
    ], {"o": "wood_d", "f": "frag_l", "m": "frag"}),
}


def props() -> None:
    for name, (rows, key) in {**PROPS, **WALL_PROPS}.items():
        save(sprite(rows, key), f"prop_{name}.png")

    lamp = sprite([
        "..o..",
        "..o..",
        "..o..",
        ".hhh.",
        "hhhhh",
        ".bbb.",
    ], {"o": "frame", "h": "shade", "b": "bulb"})
    save(lamp, "prop_lamp.png")

    # soft light cone under a lamp (drawn with ADD blend in game)
    cone = new(24, 26)
    for y in range(26):
        half = 2 + y * 10 // 26
        a = int(70 * (1 - y / 26) ** 1.3)
        rect(cone, 12 - half, y, half * 2, 1, hexc(P["glow"], a))
    save(cone, "light_cone.png")


# ================================================================ EXIT, ANCHOR, FRAGMENT
def exit_door() -> None:
    w, h = 14, 18
    img = new(w, h)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, w - 1, h - 1], radius=6, fill=C["wood_d"])
    d.rounded_rectangle([2, 2, w - 3, h - 1], radius=4, fill=C["sun0"])
    rect(img, 3, 10, w - 6, h - 10, C["white"])
    for x in range(4, w - 4, 3):
        px(img, x, 5, C["sun1"])
    save(img, "exit_door.png")

    glow = new(48, 48)
    for y in range(48):
        for x in range(48):
            dist = math.hypot(x - 23.5, y - 23.5) / 24
            if dist < 1:
                glow.putpixel((x, y), hexc(P["sun1"], int(120 * (1 - dist) ** 2)))
    save(glow, "exit_glow.png")


def anchor() -> None:
    img = new(CELL, CELL)
    for (x, y) in [(2, 2), (32, 2), (2, 30), (32, 30)]:
        rect(img, x, y, 2, 2, C["bolt"])
        px(img, x + 1, y + 1, C["bolt_d"])
    # chain hanging from the ceiling to a padlock
    for y in range(2, 7):
        px(img, 28, y, C["chain"] if y % 2 else C["bolt_d"])
    lock = sprite([
        ".ooo.",
        "o...o",
        "bbbbb",
        "bbdbb",
        "bbdbb",
        "bbbbb",
    ], {"o": "chain", "b": "bolt", "d": "bolt_d"})
    img.alpha_composite(lock, (26, 7))
    save(img, "anchor_overlay.png")
    save(lock, "icon_lock.png")


def fragment() -> None:
    frames = [
        ["...l...", "..lfl..", ".lfffl.", "lfffffl", ".lfffl.", "..lfl..", "...l..."],
        ["...w...", "..lfl..", ".lfwfl.", "wffwffw", ".lfwfl.", "..lfl..", "...w..."],
        ["...l...", "..lfl..", ".lfffl.", "lffwffl", ".lfffl.", "..lfl..", "...l..."],
        [".......", "..lfl..", ".lfffl.", ".fffff.", ".lfffl.", "..lfl..", "......."],
    ]
    key = {"l": "frag_l", "f": "frag", "w": "white"}
    sheet = new(7 * len(frames), 7)
    for i, rows in enumerate(frames):
        sheet.alpha_composite(sprite(rows, key), (i * 7, 0))
    save(sheet, "fragment.png")


# ================================================================ SLEEPER
# 12x16 frames, facing right, feet on the bottom row. Arms out: sleepwalking.
SLEEPER_KEY = {
    "o": "frame", "s": "skin", "S": "skin_d", "c": "cap", "C": "cap_d", "w": "pom",
    "p": "pj", "P": "pj_d", "e": "line", "f": "sock",
}
HEAD = [
    "............",
    "....oooo....",
    "...occcco...",
    "..occcccco..",
    ".wocCCCCCo..",
    "wwossssssso.",
    ".w.osesesso.",
    "...ossssSso.",
]
BODY_ARMS_OUT = [
    "....oPpPpo..",
    "...oppppppss",
    "...opPpPpo..",
    "...oppppo...",
    "...oPpPpo...",
]
BODY_ARMS_UP = [
    "...soPpPpos.",
    "...sppppppo.",
    "...opPpPpo..",
    "...oppppo...",
    "...oPpPpo...",
]
LEGS = {
    "stand": ["...op..po...", "...op..po...", "...ff..ff..."],
    "step1": ["...op...po..", "..op....po..", "..ff....ff.."],
    "step2": ["....op.po...", "....oppo....", "....ffff...."],
    "climb": ["...op..po...", "...ff..po...", ".......ff..."],
}


def sleeper() -> None:
    frames: list[list[str]] = []

    def frame(body, legs, bob=0):
        rows = HEAD + body + LEGS[legs]
        if bob:
            rows = ["............"] + rows[:-4] + rows[-3:]  # drop one body row: squash
        frames.append(rows)

    frame(BODY_ARMS_OUT, "stand")          # 0 idle
    frame(BODY_ARMS_OUT, "stand", bob=1)   # 1 idle (breath)
    frame(BODY_ARMS_OUT, "step1")          # 2 walk
    frame(BODY_ARMS_OUT, "stand")          # 3 walk
    frame(BODY_ARMS_OUT, "step2")          # 4 walk
    frame(BODY_ARMS_OUT, "stand")          # 5 walk
    frame(BODY_ARMS_UP, "climb")           # 6 climb
    frame(BODY_ARMS_UP, "stand")           # 7 climb / wake (arms up)

    sheet = new(12 * len(frames), 16)
    for i, rows in enumerate(frames):
        assert len(rows) == 16, (i, len(rows))
        sheet.alpha_composite(sprite(rows, SLEEPER_KEY), (i * 12, 0))
    save(sheet, "sleeper.png")

    z = sprite(["eeee", "..e.", ".e..", "eeee"], {"e": "ui"})
    save(z, "z.png")


# ================================================================ UI
def ui() -> None:
    arrow = sprite([
        "o......",
        "oo.....",
        "oio....",
        "oiio...",
        "oio....",
        "oo.....",
        "o......",
    ], {"o": "ui", "i": "ui_hi"})
    save(arrow, "arrow.png")

    icons = {
        "undo": ["..o......", ".oo......", "ooooooo..", ".oo....o.", "..o.....o", "........o", "......oo.", "...ooo...", "........."],
        "restart": ["...ooo...", ".oo...oo.", "o.......o", "o.......o", "o.....ooo", "o......o.", ".oo......", "...ooo...", "........."],
        "wait": ["ooooooo..", "...oo....", "..oo.....", ".oo......", "ooooooo..", ".....oooo", "......oo.", ".....oo..", ".....oooo"],
        "menu": ["....o....", "...ooo...", "..ooooo..", ".ooooooo.", "ooooooooo", ".o.....o.", ".o..o..o.", ".o..o..o.", ".ooooooo."],
        "fragment_empty": [".........", "....o....", "...o.o...", "..o...o..", ".o.....o.", "..o...o..", "...o.o...", "....o....", "........."],
        "fragment_full": [".........", "....o....", "...ooo...", "..ooooo..", ".ooooooo.", "..ooooo..", "...ooo...", "....o....", "........."],
    }
    for name, rows in icons.items():
        col = "frag" if name.startswith("fragment") else "ui"
        save(sprite(rows, {"o": col}), f"icon_{name}.png")


# ================================================================ BACKGROUND
def background() -> None:
    rng = random.Random(7)
    img = new(GAME_W, GAME_H)
    top, bot = hexc(P["night0"]), hexc(P["night2"])
    for y in range(GAME_H):
        t = (y / GAME_H) ** 1.4
        col = tuple(int(top[i] + (bot[i] - top[i]) * t) for i in range(3)) + (255,)
        # dither the band edges a little for a pixel-art gradient
        rect(img, 0, y, GAME_W, 1, col)
    for _ in range(90):
        x, y = rng.randrange(GAME_W), rng.randrange(GAME_H - 80)
        px(img, x, y, hexc(P["star"], rng.choice([90, 140, 220])))
    # moon with halo
    d = ImageDraw.Draw(img)
    mx, my = 420, 42
    for r, a in [(22, 18), (16, 30)]:
        d.ellipse([mx - r, my - r, mx + r, my + r], fill=hexc(P["moon"], a))
    d.ellipse([mx - 9, my - 9, mx + 9, my + 9], fill=C["moon"])
    d.ellipse([mx - 4, my - 11, mx + 12, my + 5], fill=hexc(P["night1"]))  # crescent bite
    # tree trunks and branches at the edges, the way old forests lean in at night
    def tree(x, w, lean, col):
        for y in range(GAME_H):
            off = int(lean * (1 - y / GAME_H) ** 2)
            rect(img, x + off, y, w, 1, col)
        for by in range(30, GAME_H - 60, 38):
            off = int(lean * (1 - by / GAME_H) ** 2)
            bx = x + off + (w if lean >= 0 else 0)
            dirn = 1 if rng.random() < 0.5 else -1
            for i in range(18):
                rect(img, bx + dirn * i, by - i // 2, 2, 2, col)
    tree(6, 10, 14, hexc(P["trees2"]))
    tree(34, 6, -8, hexc(P["trees"]))
    tree(GAME_W - 28, 12, -16, hexc(P["trees2"]))
    tree(GAME_W - 56, 6, 10, hexc(P["trees"]))
    # low hills
    for x in range(GAME_W):
        h = int(14 + 6 * math.sin(x / 37) + 4 * math.sin(x / 13))
        rect(img, x, GAME_H - h, 1, h, hexc(P["night1"]))
    save(img, "bg_night.png")

    vig = new(GAME_W, GAME_H)
    for y in range(GAME_H):
        for x in range(GAME_W):
            dx, dy = (x - GAME_W / 2) / (GAME_W / 2), (y - GAME_H / 2) / (GAME_H / 2)
            dist = math.hypot(dx * 0.85, dy)
            a = max(0, min(200, int((dist - 0.65) * 320)))
            if a:
                vig.putpixel((x, y), (8, 6, 20, a))
    save(vig, "vignette.png")


# ================================================================ FREE-ROAM TILES (8x8)
T8 = 8


def tile_strip(name: str, tiles: list[Image.Image]) -> None:
    sheet = new(T8 * len(tiles), T8)
    for i, t in enumerate(tiles):
        sheet.alpha_composite(t, (i * T8, 0))
    save(sheet, name)


def free_roam_tiles() -> None:
    # side-on: 0 wall, 1 floor (wall with open space above), 2 platform, 3 ladder, 4 ceiling (open below)
    wall = new(T8, T8); rect(wall, 0, 0, 8, 8, C["beam"])
    for (x, y) in [(1, 2), (5, 5), (3, 6), (6, 1)]:
        px(wall, x, y, C["frame"])
    floor_ = new(T8, T8); rect(floor_, 0, 0, 8, 8, C["floor_d"]); rect(floor_, 0, 0, 8, 2, C["floor"])
    px(floor_, 3, 3, C["floor_line"]); px(floor_, 7, 5, C["floor_line"])
    plat = new(T8, T8); rect(plat, 0, 0, 8, 3, C["wood_l"]); rect(plat, 0, 2, 8, 1, C["wood_d"])
    px(plat, 1, 3, C["wood_d"]); px(plat, 1, 4, C["wood_d"]); px(plat, 6, 3, C["wood_d"]); px(plat, 6, 4, C["wood_d"])
    lad = new(T8, T8); rect(lad, 1, 0, 1, 8, C["lad_d"]); rect(lad, 6, 0, 1, 8, C["lad_d"])
    rect(lad, 1, 2, 6, 1, C["lad"]); rect(lad, 1, 6, 6, 1, C["lad"])
    ceil = new(T8, T8); rect(ceil, 0, 0, 8, 8, C["beam"]); rect(ceil, 0, 6, 8, 2, C["frame"])
    tile_strip("tiles_side.png", [wall, floor_, plat, lad, ceil])

    # top-down: 0 wall top, 1 wall face (open below), 2 dresser, 3 plant, 4 bed, 5 table
    wtop = new(T8, T8); rect(wtop, 0, 0, 8, 8, C["frame"]); rect(wtop, 0, 0, 8, 1, C["beam"])
    wface = new(T8, T8); rect(wface, 0, 0, 8, 8, C["frame"]); rect(wface, 0, 4, 8, 4, C["beam_l"]); rect(wface, 0, 4, 8, 1, C["trim"])
    dresser = new(T8, T8); rect(dresser, 0, 1, 8, 7, C["wood_d"]); rect(dresser, 1, 1, 6, 5, C["wood"]); px(dresser, 3, 3, C["wood_l"])
    plant = new(T8, T8)
    d = ImageDraw.Draw(plant); d.ellipse([0, 0, 7, 7], fill=C["leaf_d"]); d.ellipse([1, 1, 6, 6], fill=C["leaf"]); px(plant, 3, 3, C["wood_d"]); px(plant, 4, 4, C["wood_d"])
    bed = new(T8, T8); rect(bed, 0, 0, 8, 8, C["wood_d"]); rect(bed, 1, 1, 6, 6, C["cap"]); rect(bed, 1, 1, 6, 2, C["pom"])
    table = new(T8, T8); d = ImageDraw.Draw(table); d.ellipse([0, 0, 7, 7], fill=C["wood_d"]); d.ellipse([1, 1, 6, 5], fill=C["wood_l"])
    tile_strip("tiles_top.png", [wtop, wface, dresser, plant, bed, table])

    # backgrounds, one 8x8 tile per colour: wallpaper (side) and floor/carpet (top)
    for name, (b, p_, _s) in WALLPAPERS.items():
        bg = new(T8, T8); rect(bg, 0, 0, 8, 8, hexc(b)); px(bg, 2, 2, hexc(p_)); px(bg, 3, 3, hexc(p_)); px(bg, 6, 6, hexc(p_))
        save(bg, f"bg_side_{name}.png")
        fl = new(T8, T8); rect(fl, 0, 0, 8, 8, hexc(p_)); rect(fl, 0, 3, 8, 1, hexc(_s)); rect(fl, 0, 7, 8, 1, hexc(_s)); px(fl, 4, 1, hexc(b)); px(fl, 1, 5, hexc(b))
        save(fl, f"bg_top_{name}.png")
    sun = new(T8, T8); rect(sun, 0, 0, 8, 8, C["sun1"]); px(sun, 2, 2, C["sun0"]); px(sun, 6, 5, C["sun0"])
    save(sun, "bg_side_sunrise.png"); save(sun, "bg_top_sunrise.png")

    # top-down waking spot: a sunlit window-square on the floor
    mat = new(16, 16)
    d = ImageDraw.Draw(mat)
    d.rectangle([0, 0, 15, 15], fill=C["wood_d"])
    d.rectangle([1, 1, 14, 14], fill=C["sun1"])
    d.rectangle([7, 1, 8, 14], fill=C["sun2"]); d.rectangle([1, 7, 14, 8], fill=C["sun2"])
    d.rectangle([2, 2, 5, 5], fill=C["sun0"]); d.rectangle([10, 10, 13, 13], fill=C["white"])
    save(mat, "exit_mat.png")

    # top-down sleeper, 10x10: down x2, up x2, side x2 (side faces right)
    key = {"o": "frame", "c": "cap", "C": "cap_d", "w": "pom", "s": "skin", "p": "pj", "P": "pj_d", "e": "line"}
    frames = {
        "down0": ["...oooo...", "..occcCo..", ".ocwccCCo.", ".osssssso.", ".oseesseo.", "spppppppps", ".oPpPpPpo.", "..oppppo..", "..o.oo.o..", ".........."],
        "down1": ["...oooo...", "..occcCo..", ".ocwccCCo.", ".osssssso.", ".oseesseo.", "spppppppps", ".oPpPpPpo.", "..oppppo..", "...o..o...", ".........."],
        "up0":   ["...oooo...", "..oCcccC..", ".oCcccccCo", ".occcwcccoo", ".occcccco.", "spppppppps", ".oPpPpPpo.", "..oppppo..", "..o.oo.o..", ".........."],
        "up1":   ["...oooo...", "..oCcccC..", ".oCcccccCo", ".occcwccco", ".occcccco.", "spppppppps", ".oPpPpPpo.", "..oppppo..", "...o..o...", ".........."],
        "side0": ["..oooo....", ".occcCo...", "wocccCCo..", ".osssseo..", "..osssso..", "..oppppsss", "..oPpPpo..", "..oppppo..", "..oo..oo..", ".........."],
        "side1": ["..oooo....", ".occcCo...", "wocccCCo..", ".osssseo..", "..osssso..", "..oppppsss", "..oPpPpo..", "..oppppo..", "...oooo...", ".........."],
    }
    sheet = new(10 * len(frames), 10)
    for i, rows in enumerate(frames.values()):
        rows = [r[:10].ljust(10, ".") for r in rows]
        sheet.alpha_composite(sprite(rows, key), (i * 10, 0))
    save(sheet, "sleeper_top.png")



# ================================================================ THE HOUSE
# Every dream happens in your house: bedrooms, a kitchen, a bathroom, the living
# room, a study, the hall, the attic and the cellar. Side-view props stand on the
# floor (bottom row = floor); wall props hang. Then the DREAM: odd things that
# don't belong, stranger in each act.
def _img(w: int, h: int, draw) -> Image.Image:
    img = new(w, h)
    draw(img)
    return img


def house() -> None:
    c = C
    side: dict[str, Image.Image] = {}
    side["fridge"] = _img(10, 18, lambda i: (rect(i, 0, 0, 10, 18, c["frame"]), rect(i, 1, 1, 8, 16, c["steel"]),
        rect(i, 1, 6, 8, 1, c["steel_d"]), rect(i, 7, 2, 1, 3, c["steel_d"]), rect(i, 7, 8, 1, 4, c["steel_d"]), rect(i, 2, 9, 3, 2, c["fish"])))
    side["stove"] = _img(12, 10, lambda i: (rect(i, 0, 0, 12, 10, c["frame"]), rect(i, 1, 1, 10, 8, c["porcelain"]), rect(i, 1, 1, 10, 2, c["screen_d"]),
        px(i, 3, 1, c["phone"]), px(i, 8, 1, c["phone"]), rect(i, 2, 4, 8, 4, c["porcelain_d"]), rect(i, 3, 5, 6, 2, c["screen_d"])))
    side["sink"] = _img(14, 12, lambda i: (rect(i, 0, 3, 14, 9, c["frame"]), rect(i, 1, 4, 12, 7, c["wood"]), rect(i, 0, 2, 14, 2, c["steel"]),
        rect(i, 6, 0, 1, 3, c["steel_d"]), rect(i, 6, 0, 3, 1, c["steel_d"]), rect(i, 3, 6, 3, 4, c["wood_d"]), rect(i, 8, 6, 3, 4, c["wood_d"])))
    side["tub"] = _img(22, 10, lambda i: (rect(i, 0, 1, 22, 7, c["porcelain_d"]), rect(i, 1, 1, 20, 6, c["porcelain"]), rect(i, 2, 1, 18, 2, c["water"]),
        rect(i, 2, 8, 2, 2, c["frame"]), rect(i, 18, 8, 2, 2, c["frame"]), rect(i, 19, 0, 2, 1, c["steel_d"])))
    side["toilet"] = _img(8, 11, lambda i: (rect(i, 5, 0, 3, 6, c["porcelain_d"]), rect(i, 0, 5, 8, 2, c["porcelain"]), rect(i, 1, 7, 5, 4, c["porcelain"]), rect(i, 1, 10, 5, 1, c["porcelain_d"])))
    side["sofa"] = _img(22, 11, lambda i: (rect(i, 0, 2, 22, 8, c["frame"]), rect(i, 1, 3, 20, 4, c["fabric"]), rect(i, 3, 6, 16, 3, c["fabric_d"]),
        rect(i, 0, 4, 3, 5, c["fabric_d"]), rect(i, 19, 4, 3, 5, c["fabric_d"]), rect(i, 1, 10, 2, 1, c["wood_d"]), rect(i, 19, 10, 2, 1, c["wood_d"])))
    side["tv"] = _img(12, 14, lambda i: (rect(i, 0, 0, 12, 9, c["frame"]), rect(i, 1, 1, 10, 7, c["screen"]), px(i, 3, 3, c["white"]),
        rect(i, 2, 9, 8, 5, c["wood_d"]), rect(i, 3, 10, 6, 1, c["wood"])))
    def books(i):
        rect(i, 0, 0, 10, 18, c["frame"]); rect(i, 1, 1, 8, 16, c["wood_d"])
        for y in (1, 7, 13):
            for k, col in enumerate(["phone", "fabric", "paper", "leaf", "sun2", "pj_d"]):
                if k < 4 + y % 3:
                    rect(i, 1 + k * 1 + (1 if k > 2 else 0), y + (1 if k % 2 else 0), 1, 5 - (1 if k % 2 else 0), c[col])
            rect(i, 1, y + 5, 8, 1, c["frame"])
    side["bookcase"] = _img(10, 18, books)
    side["desk"] = _img(18, 12, lambda i: (rect(i, 0, 4, 18, 2, c["wood_l"]), rect(i, 0, 6, 2, 6, c["wood_d"]), rect(i, 12, 6, 6, 6, c["wood"]),
        rect(i, 13, 7, 4, 1, c["wood_d"]), rect(i, 13, 9, 4, 1, c["wood_d"]), rect(i, 3, 1, 5, 3, c["phone"]), rect(i, 2, 0, 7, 1, c["phone_d"]), rect(i, 10, 2, 3, 2, c["paper"])))
    side["wardrobe"] = _img(12, 20, lambda i: (rect(i, 0, 0, 12, 20, c["frame"]), rect(i, 1, 1, 10, 18, c["wood"]), rect(i, 6, 1, 1, 18, c["wood_d"]),
        px(i, 4, 9, c["sun2"]), px(i, 8, 9, c["sun2"]), rect(i, 1, 18, 10, 1, c["wood_d"])))
    side["coatrack"] = _img(8, 18, lambda i: (rect(i, 3, 1, 2, 17, c["wood_d"]), rect(i, 1, 0, 6, 1, c["wood_d"]), rect(i, 0, 2, 3, 7, c["fabric"]),
        rect(i, 5, 2, 3, 6, c["phone_d"]), rect(i, 1, 17, 6, 1, c["wood_d"])))
    side["boxes"] = _img(16, 12, lambda i: (rect(i, 0, 4, 9, 8, c["box_d"]), rect(i, 1, 5, 7, 6, c["box"]), rect(i, 3, 5, 3, 1, c["paper"]),
        rect(i, 8, 0, 8, 12, c["box_d"]), rect(i, 9, 1, 6, 10, c["box"]), rect(i, 9, 5, 6, 1, c["box_d"])))
    side["trunk"] = _img(14, 9, lambda i: (rect(i, 0, 1, 14, 8, c["frame"]), rect(i, 1, 2, 12, 6, c["wood_d"]), rect(i, 1, 0, 12, 2, c["wood"]),
        rect(i, 6, 3, 2, 2, c["sun2"]), rect(i, 3, 2, 1, 6, c["bolt_d"]), rect(i, 10, 2, 1, 6, c["bolt_d"])))
    side["pipes"] = _img(10, 18, lambda i: (rect(i, 2, 0, 2, 18, c["bolt_d"]), rect(i, 6, 0, 2, 12, c["bolt_d"]), rect(i, 6, 11, 4, 2, c["bolt_d"]),
        rect(i, 1, 6, 4, 1, c["bolt"]), rect(i, 5, 3, 4, 1, c["bolt"]), px(i, 3, 15, c["water"])))

    # things that hang on walls
    side["mirror"] = _img(8, 11, lambda i: (rect(i, 0, 0, 8, 11, c["wood_d"]), rect(i, 1, 1, 6, 9, c["steel"]), rect(i, 2, 2, 1, 4, c["white"])))
    side["calendar"] = _img(7, 9, lambda i: (rect(i, 0, 0, 7, 9, c["paper"]), rect(i, 0, 0, 7, 2, c["phone"]),
        [px(i, 1 + (k % 3) * 2, 3 + (k // 3) * 2, c["ink"]) for k in range(9)], px(i, 5, 7, c["phone"])))
    side["wallphone"] = _img(7, 12, lambda i: (rect(i, 0, 0, 7, 8, c["phone_d"]), rect(i, 1, 1, 5, 6, c["phone"]), rect(i, 2, 2, 3, 3, c["paper"]),
        [px(i, 3, y, c["frame"]) for y in range(8, 12)]))
    side["photo"] = _img(9, 7, lambda i: (rect(i, 0, 0, 9, 7, c["wood_d"]), rect(i, 1, 1, 7, 5, c["sky" if False else "pj"]),
        rect(i, 2, 3, 2, 3, c["cap_d"]), rect(i, 5, 2, 2, 4, c["fabric_d"]), px(i, 2, 2, c["skin"]), px(i, 5, 1, c["skin"])))

    # ---- the dream: act 1 (whimsy)
    side["odd_teacup"] = _img(7, 5, lambda i: (rect(i, 0, 0, 6, 4, c["porcelain"]), rect(i, 1, 0, 4, 1, c["water"]), px(i, 6, 1, c["porcelain"]), px(i, 6, 2, c["porcelain"]), rect(i, 0, 4, 7, 1, c["porcelain_d"])))
    side["odd_fish"] = _img(8, 5, lambda i: (rect(i, 1, 1, 5, 3, c["fish"]), rect(i, 2, 0, 3, 5, c["fish"]), rect(i, 6, 0, 2, 1, c["fish_d"]), rect(i, 6, 4, 2, 1, c["fish_d"]), px(i, 6, 2, c["fish_d"]), px(i, 2, 2, c["frame"])))
    side["odd_tinydoor"] = _img(5, 8, lambda i: (rect(i, 0, 0, 5, 8, c["frame"]), rect(i, 1, 1, 3, 7, c["frag"]), px(i, 3, 4, c["sun2"])))
    side["odd_cloud"] = _img(14, 6, lambda i: (ImageDraw.Draw(i).ellipse([0, 2, 7, 5], fill=c["cloud"]), ImageDraw.Draw(i).ellipse([4, 0, 11, 5], fill=c["cloud"]), ImageDraw.Draw(i).ellipse([8, 2, 13, 5], fill=c["cloud"])))
    # ---- act 2 (surreal)
    def melt(i):
        d = ImageDraw.Draw(i); d.ellipse([0, 0, 9, 7], fill=c["sun1"]); d.ellipse([1, 1, 8, 6], fill=c["paper"])
        rect(i, 3, 6, 3, 3, c["sun1"]); rect(i, 4, 9, 1, 3, c["sun1"]); px(i, 4, 3, c["ink"]); px(i, 5, 3, c["ink"]); px(i, 5, 4, c["ink"])
    side["odd_meltclock"] = _img(10, 12, melt)
    def stairs(i):
        for k in range(6):
            rect(i, k * 2, 10 - k * 2, 14 - k * 2, 2, c["wood_l" if k % 2 else "wood"])
        rect(i, 12, 0, 2, 2, c["frame"])
    side["odd_wallstairs"] = _img(14, 12, stairs)
    side["odd_door"] = _img(10, 18, lambda i: (rect(i, 0, 0, 10, 18, c["frame"]), rect(i, 1, 1, 8, 17, c["wood"]), rect(i, 2, 2, 6, 6, c["wood_d"]), rect(i, 2, 10, 6, 6, c["wood_d"]), px(i, 7, 9, c["sun2"])))
    side["odd_eye"] = _img(10, 6, lambda i: (ImageDraw.Draw(i).ellipse([0, 0, 9, 5], fill=c["frame"]), ImageDraw.Draw(i).ellipse([1, 1, 8, 4], fill=c["eye_w"])))
    side["odd_pupil"] = _img(3, 3, lambda i: (rect(i, 0, 0, 3, 3, c["iris"]), px(i, 1, 1, c["figure"])))
    # ---- act 3 (nightmare): the phone, everywhere
    side["odd_phone"] = _img(10, 7, lambda i: (rect(i, 1, 3, 8, 4, c["phone"]), rect(i, 0, 1, 10, 2, c["phone_d"]), rect(i, 3, 4, 4, 2, c["paper"]), px(i, 4, 4, c["ink"]), px(i, 6, 5, c["ink"])))
    def cords(i):
        for k, x in enumerate((2, 9, 15, 22)):
            for y in range(0, 14 + (k % 2) * 6):
                px(i, x + (1 if (y // 3) % 2 else 0), y, c["phone_d"])
            rect(i, x - 1, 14 + (k % 2) * 6, 3, 2, c["phone"])
    side["odd_cords"] = _img(26, 22, cords)
    def hands(i):
        for (ox, oy) in ((0, 2), (7, 0)):
            rect(i, ox + 1, oy + 4, 4, 4, c["hand"])
            for f in range(4):
                rect(i, ox + f + (1 if f else 0), oy + (1 if f in (0, 3) else 0), 1, 4, c["hand"])
    side["odd_hands"] = _img(13, 10, hands)
    side["odd_faceless"] = _img(9, 11, lambda i: (rect(i, 0, 0, 9, 11, c["wood_d"]), rect(i, 1, 1, 7, 9, c["fabric_d"]), ImageDraw.Draw(i).ellipse([2, 1, 6, 6], fill=c["skin"]), rect(i, 2, 7, 5, 3, c["ink"])))
    side["odd_window"] = _img(8, 8, lambda i: (rect(i, 0, 0, 8, 8, c["wood_d"]), rect(i, 1, 1, 6, 6, c["night2"]), rect(i, 3, 2, 2, 2, c["figure"]), rect(i, 2, 4, 4, 3, c["figure"]), px(i, 3, 2, c["phone"]), px(i, 4, 2, c["phone"])))
    side["odd_drip"] = _img(3, 6, lambda i: (rect(i, 0, 0, 3, 2, c["drip"]), rect(i, 1, 2, 1, 3, c["drip"]), px(i, 1, 5, c["drip"])))
    for name, img in side.items():
        save(img, f"house_{name}.png")

    # top-down furniture, one 8x8 tile each (frames continue tiles_top after the first six)
    T = {}
    T["sofa"] = _img(8, 8, lambda i: (rect(i, 0, 1, 8, 7, c["fabric_d"]), rect(i, 1, 3, 6, 4, c["fabric"])))
    T["tv"] = _img(8, 8, lambda i: (rect(i, 0, 2, 8, 4, c["frame"]), rect(i, 1, 3, 6, 2, c["screen"])))
    T["counter"] = _img(8, 8, lambda i: (rect(i, 0, 0, 8, 8, c["wood_d"]), rect(i, 1, 1, 6, 6, c["steel"]), rect(i, 2, 2, 3, 3, c["steel_d"])))
    T["tub"] = _img(8, 8, lambda i: (rect(i, 0, 0, 8, 8, c["porcelain_d"]), rect(i, 1, 1, 6, 6, c["water"])))
    T["toilet"] = _img(8, 8, lambda i: (rect(i, 2, 0, 4, 2, c["porcelain_d"]), ImageDraw.Draw(i).ellipse([1, 2, 6, 7], fill=c["porcelain"]), ImageDraw.Draw(i).ellipse([2, 3, 5, 6], fill=c["water"])))
    T["desk"] = _img(8, 8, lambda i: (rect(i, 0, 1, 8, 6, c["wood_l"]), rect(i, 1, 2, 3, 2, c["phone"]), rect(i, 5, 3, 2, 3, c["paper"])))
    T["box"] = _img(8, 8, lambda i: (rect(i, 0, 0, 8, 8, c["box_d"]), rect(i, 1, 1, 6, 6, c["box"]), rect(i, 3, 0, 2, 8, c["paper"])))
    T["shelf"] = _img(8, 8, lambda i: (rect(i, 0, 0, 8, 4, c["wood_d"]), [rect(i, k * 2, 1, 1, 2, c[col]) for k, col in enumerate(["phone", "fabric", "leaf", "sun2"])]))
    for name, img in T.items():
        save(img, f"top_{name}.png")
    # the hiding wardrobe, from above: 16x16, doors ajar
    ward = new(16, 16)
    rect(ward, 0, 0, 16, 16, C["frame"]); rect(ward, 1, 1, 14, 14, C["wood_d"]); rect(ward, 2, 2, 12, 11, C["figure"])
    rect(ward, 1, 13, 6, 3, C["wood"]); rect(ward, 9, 13, 6, 3, C["wood"]); px(ward, 6, 14, C["sun2"]); px(ward, 9, 14, C["sun2"])
    save(ward, "top_wardrobe.png")
    # top-down dream things
    save(_img(8, 6, lambda i: (rect(i, 0, 2, 8, 3, c["paper"]), rect(i, 3, 0, 2, 2, c["paper"]), rect(i, 1, 4, 6, 1, c["porcelain_d"]))), "top_odd_boat.png")
    save(_img(16, 12, lambda i: (ImageDraw.Draw(i).ellipse([0, 0, 15, 11], fill=c["cap_d"]), ImageDraw.Draw(i).ellipse([3, 3, 12, 8], fill=c["eye_w"]), ImageDraw.Draw(i).ellipse([6, 4, 9, 7], fill=c["iris"]))), "top_odd_rug.png")
    save(_img(14, 10, lambda i: (ImageDraw.Draw(i).ellipse([0, 0, 13, 9], fill=c["drip"]), ImageDraw.Draw(i).ellipse([3, 2, 8, 5], fill=hexc("#4a3d68")))), "top_odd_puddle.png")


# ================================================================ THE SHADE (nightmare)
def shade() -> None:
    body = hexc("#0b0816")
    rim = hexc("#3a1f4f")
    frames = [
        ["....oooo....", "..oo####oo..", ".o########o.", ".o########o.", "o##########o", "o##########o", "o##########o", "o##########o", ".o########o.", ".o#.##.##.o.", "..o..o#..o..", "......o....."],
        ["....oooo....", "..oo####oo..", ".o########o.", ".o########o.", "o##########o", "o##########o", "o##########o", "o##########o", ".o########o.", "..o##.##.#o.", "..o.o..#o...", "....o......."],
        ["....oooo....", "..oo####oo..", ".o########o.", ".o########o.", "o##########o", "o##########o", "o##########o", "o##########o", ".o########o.", ".o.##.##.#o.", "...o.#o..o..", ".......o...."],
    ]
    sheet = new(12 * len(frames), 12)
    for i, rows in enumerate(frames):
        img = new(12, 12)
        for y, row in enumerate(rows):
            for x, ch in enumerate(row):
                if ch == "#":
                    img.putpixel((x, y), body)
                elif ch == "o":
                    img.putpixel((x, y), rim)
        sheet.alpha_composite(img, (i * 12, 0))
    save(sheet, "shade.png")

    # eyes are separate so they can glow above the darkness layer
    eyes = new(8, 3)
    for (x, y, c) in [(1, 1, "#ff5a7a"), (2, 1, "#ffd1dc"), (5, 1, "#ffd1dc"), (6, 1, "#ff5a7a"), (1, 0, "#7a1f3a"), (6, 0, "#7a1f3a"), (2, 2, "#7a1f3a"), (5, 2, "#7a1f3a")]:
        eyes.putpixel((x, y), hexc(c))
    save(eyes, "shade_eyes.png")

    # soft round light, erased out of the darkness (only alpha matters)
    size = 96
    light = new(size, size)
    for y in range(size):
        for x in range(size):
            d = math.hypot(x - size / 2 + 0.5, y - size / 2 + 0.5) / (size / 2)
            if d < 1:
                # stepped falloff reads as pixel-art light rings
                a = 255 if d < 0.55 else 190 if d < 0.75 else 110 if d < 0.9 else 45
                light.putpixel((x, y), (255, 255, 255, a))
    save(light, "light_mask.png")


def main() -> None:
    for name, (b, p_, s) in WALLPAPERS.items():
        wallpaper(name, b, p_, s)
    sunrise_wallpaper()
    for side in "we":
        side_wall(side, False)
        side_wall(side, True)
    ceiling(False); ceiling(True)
    floor(False); floor(True)
    ladder("up", 0, 31)      # room with a north hatch: ladder from floor up through the ceiling
    ladder("down", 26, 35)   # room with a south hatch: ladder top poking up through the floor
    for i in range(3):
        void(i)
    props()
    exit_door()
    anchor()
    fragment()
    sleeper()
    ui()
    background()
    free_roam_tiles()
    shade()
    house()
    print(f"wrote {len(list(OUT.glob('*.png')))} PNGs to {OUT}")


if __name__ == "__main__":
    main()
