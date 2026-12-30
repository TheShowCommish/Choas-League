"""Cut owner photos out of their backgrounds into square transparent avatars.

Run once when new owner photos arrive:
    python scripts/process-avatars.py [source dir] [team ids to redo, e.g. 3 7]

Reads the source photos (passed as the DL dir below), removes the background
with rembg (u2net, fully local), auto-crops to the subject, squares it on a
transparent canvas, and writes public/wrapped/avatars/<teamId>.png.
Then bump PHOTO_VERSION in src/lib/wrapped/avatars.ts so browsers refetch.
"""
import sys
from pathlib import Path
import numpy as np
from scipy import ndimage
import cv2
from PIL import Image, ImageChops, ImageDraw, ImageFilter
from rembg import remove, new_session

_FRONTAL = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
_PROFILE = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_profileface.xml")

DL = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / "Downloads"
ONLY = {int(a) for a in sys.argv[2:]}  # empty = everyone
OUT = Path(__file__).resolve().parent.parent / "public" / "wrapped" / "avatars"
OUT.mkdir(parents=True, exist_ok=True)

session = new_session("u2net")
# Slower, but keeps dark detail (sunglasses, tuxedos, dark hair) that u2net eats.
FINE = {"jack.jpeg", "mike.jpg", "kyle.jpeg", "vetter.jpeg", "barone.jpeg", "coos", "don",
        "pointous.jpeg"}

# filename -> teamId (owner name confirmed from the ESPN snapshot)
SINGLES = {
    "jack.jpeg": 1,       # Jack Auteri      -> Daddy6k
    "Woodruff.jpeg": 2,   # Andrew Woodruff  -> Prince Andrew
    "pointous.jpeg": 4,   # Anthony Bozzelli -> Pointous
    "vetter.jpeg": 7,     # Matt Vetter      -> Martavious
    "trav.png": 8,        # travis ives      -> Tringus
    "brad.jpeg": 9,       # Brad Walentukonis-> Bingus
    "casc.jpeg": 11,      # Matt Cascioli    -> Caswoli
    "kyle.jpeg": 12,      # Kyle Self        -> Karl
    "barone.jpeg": 13,    # Baroner          -> Jetpack Joyride
    "mike.jpg": 10,       # Mike Eveland     -> Dirty Mig
}

# fractional pre-crop (l,t,r,b as 0..1) to drop neighbors / foreground junk
# before background removal
PRECROP = {
    "Woodruff.jpeg": (0.0, 0.0, 0.80, 1.0),   # drop neighbor on the right
    "trav.png": (0.06, 0.14, 1.0, 0.66),      # drop light fixture, EXIT sign, foreground plate
}

# Hand-drawn outlines (source px) for what no model separates.
ERASE = {
    # the guitarist's arm and headstock behind his face
    "jack.jpeg": [(0, 180), (166, 198), (166.5, 222), (163, 232), (150, 240), (131, 250),
                  (131.5, 268), (135, 285), (139.5, 293), (147, 299), (148, 310), (147, 325),
                  (148, 342), (140, 348), (0, 348)],
}
KEEP = {
    # the photo came with bits of pillow stuck to his hair
    "don": [(87, 286), (80, 277), (72, 266), (62, 253), (53, 240), (48, 228), (46, 212), (48, 198), (53, 185),
        (56, 170), (57, 155), (59, 140), (61, 126), (65, 113), (70, 102), (76, 93), (85, 86), (96, 83),
        (109, 81), (123, 77), (137, 72), (149, 68), (161, 66), (173, 66), (185, 67), (196, 70), (208, 75),
        (219, 81), (229, 88), (237, 96), (244, 105), (253, 111), (264, 116), (275, 121), (286, 127), (296,
        135), (304, 145), (310, 157), (314, 171), (315, 187), (315, 204), (313, 221), (310, 236), (305,
        250), (299, 261), (292, 270), (286, 277), (283, 288), (282, 300), (280, 315), (278, 330), (274,
        345), (269, 358), (262, 371), (258, 384), (255, 397), (245, 408), (231, 419), (215, 429), (199,
        437), (180, 441), (165, 442), (150, 438), (136, 431), (125, 421), (116, 409), (108, 396), (103,
        380), (100, 362), (95, 345), (92, 325), (90, 308)],
    # head and collar only: a friend beside him, a hand on his shoulder
    "barone.jpeg": [(230, 520), (255, 300), (290, 200), (500, 110), (800, 110), (880, 160), (950, 250), (972, 340),
        (966, 400), (954, 450), (936, 505), (918, 560), (910, 610), (916, 650), (908, 690), (888, 740),
        (855, 792), (838, 860), (803, 950), (742, 1030), (716, 1055), (712, 1075), (728, 1120), (744, 1190),
        (735, 1245), (700, 1285), (600, 1310), (480, 1285), (385, 1210), (328, 1110), (312, 1000), (310,
        900), (310, 850), (290, 790), (250, 760), (230, 680)],
    # the photo came with scraps of other people around his head
    "coos": [(74, 211), (80, 208.5), (87, 209), (84, 195), (83, 170), (85, 145), (91, 130), (98, 112), (104,
        100), (109, 88), (113, 79), (120, 72), (131, 66), (146, 60), (160, 55), (175, 54), (190, 57), (202,
        57), (214, 59), (224, 62), (236, 66), (248, 71), (258, 78), (265, 86), (269, 95), (269, 106), (270,
        116), (275, 126), (280, 138), (282, 150), (281, 166), (278, 180), (277.5, 240), (276, 262), (269,
        295), (261, 325), (249, 350), (234, 369), (219, 378), (200, 381), (170, 381), (145, 385), (125,
        386), (113, 379), (107, 365), (106, 340), (103, 318), (101, 300), (101, 284), (95, 278), (92, 270),
        (88, 258), (82, 245), (77, 232), (73.5, 220)],
    # head and neck only: he is leaning on a couch
    "mike.jpg": [(20, 113), (18, 91), (26, 78), (38, 69), (42, 56), (56, 42), (71, 29), (92, 22),
                 (123, 19), (142, 25), (165, 28), (183, 41), (201, 59), (214, 76), (221, 94), (226, 108),
                 (230.5, 124), (234, 140), (232, 147), (224, 151), (220, 154), (224.5, 180), (229, 207), (232, 220),
                 (238, 231), (243, 249), (229, 261), (208, 274), (188, 282), (160, 287), (143, 276), (130, 261),
                 (121, 247), (111, 235), (93, 220), (80, 204), (74.5, 183), (61, 162), (52, 146), (43, 130),
                 (34, 119)],
}
WHOLE_HEAD = {3, 5, 10, 13}  # already just a head: the face crop is the whole cut-out

# hand-set face crops (cut-out px): all of his hair, and enough blanket to read as one
FACE_BOX = {4: (0, 30, 819, 930)}

# combined snapshot: Don top-left, Papa John ("coos") top-middle (crop boxes in original px)
COMBINED = ("don top left coos top middle.png", [
    (5, (70, 470, 430, 985), "don"),        # Don       -> teamId 5
    (3, (450, 480, 815, 965), "coos"),   # Papa John -> teamId 3
])

SIZE = 512       # full cut-out (hero slides)
FACE_SIZE = 256  # tight face crop (small dots: .500 race, all-league)


def square(img: Image.Image, size: int, pad_frac: float) -> Image.Image:
    w, h = img.size
    side = max(w, h)
    pad = int(side * pad_frac)
    side += pad * 2
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.paste(img, ((side - w) // 2, (side - h) // 2), img)
    return canvas.resize((size, size), Image.LANCZOS)


def biggest_piece(alpha: Image.Image) -> Image.Image:
    """Drop loose scraps: only the largest solid shape stays."""
    a = np.array(alpha)
    pieces, n = ndimage.label(a > 24)
    if n > 1:
        big = 1 + int(np.argmax(ndimage.sum(a > 24, pieces, range(1, n + 1))))
        a[~ndimage.binary_dilation(pieces == big, iterations=2)] = 0
    return Image.fromarray(a)


def detect_face(subj: Image.Image):
    """Largest face box (x,y,w,h) on the cut-out, or None."""
    rgb = Image.new("RGB", subj.size, (255, 255, 255))
    rgb.paste(subj, mask=subj.split()[3])
    gray = cv2.cvtColor(np.array(rgb), cv2.COLOR_RGB2GRAY)
    best = None
    for casc in (_FRONTAL, _PROFILE):
        for (x, y, w, h) in casc.detectMultiScale(gray, 1.1, 5, minSize=(60, 60)):
            if best is None or w * h > best[2] * best[3]:
                best = (x, y, w, h)
    # try mirrored for right-facing profiles
    flipped = cv2.flip(gray, 1)
    W = gray.shape[1]
    for (x, y, w, h) in _PROFILE.detectMultiScale(flipped, 1.1, 5, minSize=(60, 60)):
        fx = W - x - w
        if best is None or w * h > best[2] * best[3]:
            best = (fx, y, w, h)
    return best


def finish(img: Image.Image, team_id: int):
    """Write the full cut-out and a tight face crop."""
    subj = img.convert("RGBA")
    bbox = subj.split()[3].getbbox()
    if bbox:
        subj = subj.crop(bbox)
    w, h = subj.size

    square(subj, SIZE, 0.06).save(OUT / f"{team_id}.png")

    # face crop: expand the detected face box to include hair + chin
    face = None if team_id in WHOLE_HEAD else detect_face(subj)
    if team_id in FACE_BOX:
        fimg, tag = subj.crop(FACE_BOX[team_id]), "box"
    elif face:
        fx, fy, fw, fh = face
        cx, cy = fx + fw / 2, fy + fh / 2
        half = max(fw, fh) * 0.95
        l, t = int(cx - half), int(cy - half * 1.05)
        r, b = int(cx + half), int(cy + half * 1.1)
        l, t = max(0, l), max(0, t)
        r, b = min(w, r), min(h, b)
        fimg = subj.crop((l, t, r, b))
        fimg.putalpha(biggest_piece(fimg.split()[3]))  # e.g. a raised fist beside the head
        tag = "face"
    elif team_id in WHOLE_HEAD:
        fimg, tag = subj, "whole"
    else:  # no face found: take the top square of the subject
        s = min(w, h)
        fimg = subj.crop(((w - s) // 2, 0, (w - s) // 2 + s, s))
        tag = "top"
    square(fimg, FACE_SIZE, 0 if tag == "box" else 0.04).save(OUT / f"{team_id}-face.png")
    print(f"  wrote {team_id}.png + {team_id}-face.png  ({w}x{h} subj, {tag})")


def outline(size, points) -> Image.Image:
    """A soft-edged mask of a hand-drawn polygon."""
    big = Image.new("L", (size[0] * 4, size[1] * 4), 0)
    ImageDraw.Draw(big).polygon([(x * 4, y * 4) for x, y in points], fill=255)
    return big.filter(ImageFilter.GaussianBlur(4)).resize(size, Image.LANCZOS)


def cut(img: Image.Image, fname: str = "") -> Image.Image:
    fine = new_session("birefnet-portrait") if fname in FINE else session
    out = remove(img, session=fine)
    alpha = out.split()[3]
    if fname in ERASE:
        alpha = ImageChops.multiply(alpha, ImageChops.invert(outline(out.size, ERASE[fname])))
    if fname in KEEP:
        alpha = ImageChops.multiply(alpha, outline(out.size, KEEP[fname]))
    if fname in FINE:
        alpha = biggest_piece(alpha)
    out.putalpha(alpha)
    return out


print(f"source: {DL}")
for fname, tid in SINGLES.items():
    if ONLY and tid not in ONLY:
        continue
    src = DL / fname
    if not src.exists():
        print(f"  MISSING {fname}")
        continue
    print(f"{fname} -> team {tid}")
    im = Image.open(src).convert("RGBA")
    if fname in PRECROP:
        l, t, r, b = PRECROP[fname]
        W, H = im.size
        im = im.crop((int(l * W), int(t * H), int(r * W), int(b * H)))
    finish(cut(im, fname), tid)

cf, crops = COMBINED
src = DL / cf
if src.exists():
    base = Image.open(src).convert("RGBA")
    for tid, box, name in crops:
        if ONLY and tid not in ONLY:
            continue
        print(f"{cf} crop -> team {tid}")
        finish(cut(base.crop(box), name), tid)
else:
    print(f"  MISSING {cf}")

print("done")
