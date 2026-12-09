"""Cut owner photos out of their backgrounds into square transparent avatars.

Run once when new owner photos arrive:
    python scripts/process-avatars.py

Reads the source photos (passed as the DL dir below), removes the background
with rembg (u2net, fully local), auto-crops to the subject, squares it on a
transparent canvas, and writes public/wrapped/avatars/<teamId>.png.
"""
import sys
from pathlib import Path
import numpy as np
import cv2
from PIL import Image
from rembg import remove, new_session

_FRONTAL = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
_PROFILE = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_profileface.xml")

DL = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / "Downloads"
OUT = Path(__file__).resolve().parent.parent / "public" / "wrapped" / "avatars"
OUT.mkdir(parents=True, exist_ok=True)

session = new_session("u2net")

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
}

# fractional pre-crop (l,t,r,b as 0..1) to drop neighbors / foreground junk
# before background removal
PRECROP = {
    "Woodruff.jpeg": (0.0, 0.0, 0.80, 1.0),   # drop neighbor on the right
    "trav.png": (0.06, 0.14, 1.0, 0.66),      # drop light fixture, EXIT sign, foreground plate
}

# combined snapshot: Don top-left, Coos top-middle (crop boxes in original px)
COMBINED = ("don top left coos top middle.png", [
    (5, (70, 470, 430, 985)),    # Don  -> teamId 5
    (3, (450, 480, 815, 965)),   # Coos -> teamId 3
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
    face = detect_face(subj)
    if face:
        fx, fy, fw, fh = face
        cx, cy = fx + fw / 2, fy + fh / 2
        half = max(fw, fh) * 0.95
        l, t = int(cx - half), int(cy - half * 1.05)
        r, b = int(cx + half), int(cy + half * 1.1)
        l, t = max(0, l), max(0, t)
        r, b = min(w, r), min(h, b)
        fimg = subj.crop((l, t, r, b))
        tag = "face"
    else:  # no face found: take the top square of the subject
        s = min(w, h)
        fimg = subj.crop(((w - s) // 2, 0, (w - s) // 2 + s, s))
        tag = "top"
    square(fimg, FACE_SIZE, 0.04).save(OUT / f"{team_id}-face.png")
    print(f"  wrote {team_id}.png + {team_id}-face.png  ({w}x{h} subj, {tag})")


def cut(img: Image.Image) -> Image.Image:
    return remove(img, session=session)


print(f"source: {DL}")
for fname, tid in SINGLES.items():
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
    finish(cut(im), tid)

cf, crops = COMBINED
src = DL / cf
if src.exists():
    base = Image.open(src).convert("RGBA")
    for tid, box in crops:
        print(f"{cf} crop -> team {tid}")
        finish(cut(base.crop(box)), tid)
else:
    print(f"  MISSING {cf}")

print("done")
