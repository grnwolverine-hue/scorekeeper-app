"""Generates per-app, per-variant PWA icons + manifests.
   variants: live (clean logo) and staging (hazard-stripe 'under construction' field).
   Output: pwa/out/<variant>/icons/*.png and pwa/out/<variant>/manifest-<app>.webmanifest"""
import json, os, math
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "logo-square.png")          # tight-cropped square logo (transparent corners)
FONT = "/usr/share/fonts/opentype/inter/Inter-Bold.otf"
GOLD, DARK, CHALK = (212,175,55,255), (10,10,10,255), (245,241,230,255)
GREEN, RED = (61,170,92,255), (163,32,32,255)   # C.advance, C.foul
HAZ_Y, HAZ_K = (245,196,0,255), (17,17,17,255)
W = 1024                                            # work size; downscaled with LANCZOS
logo = Image.open(SRC).convert("RGBA")

APPS = {
  "scorekeeper": dict(name="Diamond HQ Scorekeeper", short="Scorekeeper", sshort="SK Staging", start="./index.html",
                      desc="Live scoring, rosters and lineups for coaches.", glyph="SS", fill=CHALK, ink=DARK),
  "basepath":    dict(name="Diamond HQ Basepath", short="Basepath", sshort="BP Staging", start="./basepath.html",
                      desc="Player stats, check-in and team join.", glyph="BP", fill=GREEN, ink=CHALK),
  "gift":        dict(name="Diamond HQ Gift Codes", short="Gift codes", sshort="Gift Staging", start="./gift.html",
                      desc="Create Basepath gift codes.", glyph="gift", fill=RED, ink=CHALK),
}

def rounded_mask(size, radius):
    m = Image.new("L", (size, size), 0)
    ImageDraw.Draw(m).rounded_rectangle((0,0,size-1,size-1), radius=radius, fill=255)
    return m

def hazard_field(size, pitch=7):
    f = Image.new("RGBA", (size, size), HAZ_K)
    d = ImageDraw.Draw(f)
    step = size // pitch                              # stripe pitch
    for k in range(-size, size*2, step*2):            # 45-degree yellow bands
        d.polygon([(k,0),(k+step,0),(k+step+size,size),(k+size,size)], fill=HAZ_Y)
    return f

def draw_gift(d, cx, cy, r, ink, accent):
    s = r*1.15
    x0,y0,x1,y1 = cx-s/2, cy-s*0.28, cx+s/2, cy+s*0.52          # box body
    d.rectangle((x0,y0,x1,y1), fill=ink)
    d.rectangle((x0-s*0.06, cy-s*0.48, x1+s*0.06, cy-s*0.2), fill=ink)   # lid
    rw = s*0.16
    d.rectangle((cx-rw/2, cy-s*0.48, cx+rw/2, y1), fill=accent)            # ribbon
    for sgn in (-1,1):                                                   # bow loops
        d.ellipse((cx+sgn*s*0.02-(s*0.26 if sgn<0 else 0), cy-s*0.78, cx+sgn*s*0.02+(0 if sgn<0 else s*0.26), cy-s*0.44), outline=ink, width=int(s*0.09))

def badge(img, glyph, right, bottom, h, fill=GOLD, ink=DARK):
    """Small pill tucked into the bottom-right corner. (right,bottom) = pill's lower-right corner."""
    d = ImageDraw.Draw(img)
    w = h if glyph == "gift" else h*2.0
    x1, y1 = right, bottom; x0, y0 = x1-w, y1-h
    ring = h*0.10
    d.rounded_rectangle((x0-ring, y0-ring, x1+ring, y1+ring), radius=h/2+ring, fill=DARK)   # dark outline
    d.rounded_rectangle((x0, y0, x1, y1), radius=h/2, fill=fill)
    cx, cy = (x0+x1)/2, (y0+y1)/2
    if glyph == "gift":
        draw_gift(d, cx, cy+h*0.03, h/2, ink, GOLD)
    else:
        f = ImageFont.truetype(FONT, int(h*0.62))
        bb = d.textbbox((0,0), glyph, font=f)
        d.text((cx-(bb[0]+bb[2])/2, cy-(bb[1]+bb[3])/2), glyph, font=f, fill=ink)

def compose(app, variant, kind):
    """kind: any | maskable | apple"""
    staging = variant == "staging"
    if kind == "any":
        if staging:
            base = hazard_field(W); base.putalpha(rounded_mask(W, int(W*0.22)))
            img = Image.new("RGBA", (W,W), (0,0,0,0)); img.paste(base, (0,0), base)
            frac = 0.80
        else:
            img = Image.new("RGBA", (W,W), (0,0,0,0)); frac = 1.0
        bc, br = (W*0.965, W*0.965), W*0.135
    elif kind == "maskable":
        img = hazard_field(W, 11) if staging else Image.new("RGBA", (W,W), DARK)
        frac = 0.50 if staging else 0.62          # visible mask area is ~0.667 of the canvas
        # pill's left edge sits ~4% of the canvas clear of the softball (ball right edge = 0.629 of the logo)
        bc, br = (W*0.77, W*0.77), W*0.075
    else:  # apple: opaque, iOS applies its own corners
        img = hazard_field(W) if staging else Image.new("RGBA", (W,W), DARK)
        frac = 0.74 if staging else 0.90
        bc, br = (W*0.965, W*0.965), W*0.125
    s = int(W*frac)
    lg = logo.resize((s,s), Image.LANCZOS)
    img.paste(lg, ((W-s)//2, (W-s)//2), lg)
    badge(img, APPS[app]["glyph"], bc[0], bc[1], br, APPS[app]["fill"], APPS[app]["ink"])
    return img

def save(img, path, size, opaque=False):
    out = img.resize((size,size), Image.LANCZOS)
    if opaque: out = out.convert("RGB")
    out.save(path)

if __name__ == "__main__":
    for variant in ("live","staging"):
        od = os.path.join(HERE, "out", variant); idir = os.path.join(od, "icons"); os.makedirs(idir, exist_ok=True)
        for app, a in APPS.items():
            anyi, mask, apple = (compose(app, variant, k) for k in ("any","maskable","apple"))
            for n in (192, 512):
                save(anyi, f"{idir}/{app}-{n}.png", n)
                save(mask, f"{idir}/{app}-maskable-{n}.png", n, opaque=True)
            save(apple, f"{idir}/{app}-apple.png", 180, opaque=True)
            save(anyi, f"{idir}/{app}-fav.png", 64)
            staging = variant == "staging"
            m = {"name": a["name"] + (" (Staging)" if staging else ""),
                 "short_name": a["sshort"] if staging else a["short"],
                 "description": a["desc"] + (" TEST build, not the live app." if staging else ""),
                 "id": a["start"], "start_url": a["start"], "scope": a["start"], "display": "standalone",   # scope = its own page so one installed app never claims the others
                 "background_color": "#0A0A0A", "theme_color": "#0A0A0A",
                 "icons": [
                   {"src": f"icons/{app}-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},
                   {"src": f"icons/{app}-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
                   {"src": f"icons/{app}-maskable-192.png", "sizes": "192x192", "type": "image/png", "purpose": "maskable"},
                   {"src": f"icons/{app}-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"}]}
            json.dump(m, open(f"{od}/manifest-{app}.webmanifest", "w"), indent=2)
    # contact sheet for eyeballing
    sheet = Image.new("RGBA", (6*200+20, 2*236+20), (190,190,190,255))
    for r, variant in enumerate(("live","staging")):
        for c, app in enumerate(APPS):
            for j, k in enumerate(("any","maskable")):
                p = os.path.join(HERE, "out", variant, "icons", f"{app}-{'maskable-' if k=='maskable' else ''}512.png")
                im = Image.open(p).convert("RGBA").resize((190,190))
                sheet.paste(im, (10+(c*2+j)*200, 20+r*236), im)
    sheet.save("/tmp/icon_sheet2.png")
    # what an Android launcher actually shows for the maskable icons (central 66.7%, squircle)
    prev = Image.new("RGBA", (6*200+20, 236), (60,110,60,255))
    c=0
    for variant in ("live","staging"):
        for app in APPS:
            im = Image.open(os.path.join(HERE,"out",variant,"icons",f"{app}-maskable-512.png")).convert("RGBA")
            a = int(512*0.667); o=(512-a)//2
            im = im.crop((o,o,o+a,o+a)).resize((190,190), Image.LANCZOS)
            m = Image.new("L",(190,190),0); ImageDraw.Draw(m).rounded_rectangle((0,0,189,189), radius=62, fill=255)
            prev.paste(im,(10+c*200,23),m); c+=1
    prev.save("/tmp/icon_launcher_preview.png")
    print("generated")
