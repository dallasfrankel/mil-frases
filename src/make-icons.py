# Draw the app icons (green, white M, Copacabana waves, a small yellow sun). Run from the repo root: python3 src/make-icons.py
from PIL import Image, ImageDraw, ImageFont
import math
GREEN=(11,122,87); WHITE=(255,255,255); SUN=(233,168,0)
FONT="/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf"
def icon(size, maskable):
    S=size*4  # draw big, then downsample for smooth edges
    im=Image.new("RGBA",(S,S),(0,0,0,0)); d=ImageDraw.Draw(im)
    if maskable: d.rectangle([0,0,S,S],fill=GREEN)
    else: d.rounded_rectangle([0,0,S-1,S-1],radius=int(S*0.22),fill=GREEN)
    band_top=int(S*0.66); amp=S*0.035; wl=S*0.25
    for k,(y0,col) in enumerate([(band_top,WHITE),(band_top+int(S*0.09),GREEN),(band_top+int(S*0.18),WHITE)]):
        pts=[(x, y0+amp*math.sin(2*math.pi*x/wl)) for x in range(0,S+1,4)]
        d.polygon(pts+[(S,S),(0,S)],fill=col)
    if not maskable:  # keep rounded corners clean after the bands
        mask=Image.new("L",(S,S),0); ImageDraw.Draw(mask).rounded_rectangle([0,0,S-1,S-1],radius=int(S*0.22),fill=255)
        im.putalpha(Image.composite(im.getchannel("A"),Image.new("L",(S,S),0),mask))
    f=ImageFont.truetype(FONT,int(S*(0.42 if maskable else 0.5)))
    bbox=d.textbbox((0,0),"M",font=f); w=bbox[2]-bbox[0]; h=bbox[3]-bbox[1]
    d.text(((S-w)/2-bbox[0], S*0.36-h/2-bbox[1]),"M",font=f,fill=WHITE)
    d.ellipse([S*0.70,S*0.16,S*0.70+S*0.07,S*0.16+S*0.07],fill=SUN)
    return im.resize((size,size),Image.LANCZOS)
icon(192,False).save("icon-192.png"); icon(512,False).save("icon-512.png"); icon(512,True).save("icon-maskable-512.png")
print("icons written")
