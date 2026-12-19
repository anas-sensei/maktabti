"""Synthetic shelf artwork for UI and screenshot tests, no external data."""
from PIL import Image,ImageDraw,ImageFilter
import random
from pathlib import Path
rng=random.Random(12)
w,h=1240,780
im=Image.new('RGB',(w,h));d=ImageDraw.Draw(im)
for y in range(h):
 f=abs(y-h*.44)/h;d.line((0,y,w,y),fill=(int(94-f*31),int(61-f*23),int(43-f*19)))
for _ in range(1100):
 y=rng.randrange(h);x=rng.randrange(w);z=rng.randrange(40,640);v=rng.randrange(50,85);d.line((x,y,min(x+z,w),y),fill=(v+23,v-5,v-20),width=1)
shade=Image.new('RGBA',(w,h));sd=ImageDraw.Draw(shade);sd.rectangle((0,0,w,138),fill=(21,7,3,170));sd.rectangle((0,630,w,h),fill=(10,6,4,210));shade=shade.filter(ImageFilter.GaussianBlur(30));im=Image.alpha_composite(im.convert('RGBA'),shade).convert('RGB');d=ImageDraw.Draw(im)
colors=['#8d503b','#28483e','#cdb38a','#d2a56d','#7d3035','#48535a','#7c715c','#d5bc98','#4b6958','#502b2c','#ae8c63','#264345','#714838','#b2a575','#5b2e3d','#a68c67','#493f49','#964d36','#8b9370','#593f2a','#b58050','#183b40','#c8aa74']
x=24
for i in range(23):
 bw=rng.randrange(32,64);bh=rng.randrange(338,556);bottom=650+rng.randint(-6,6);top=bottom-bh;c=colors[i];d.rounded_rectangle((x+4,top+7,x+bw+11,bottom+4),radius=7,fill='#2d1d16');d.rounded_rectangle((x,top,x+bw,bottom),radius=7,fill=c);d.line((x+2,top+8,x+2,bottom-6),fill='#ddd1aa',width=2);d.line((x+bw-2,top+8,x+bw-2,bottom-6),fill='#382f21',width=2)
 for yy in [top+22,top+32,bottom-62,bottom-54,bottom-25]:
  d.line((x+6,yy,x+bw-6,yy),fill='#e1bd79',width=2 if yy in [top+22,bottom-54] else 1)
 if i%3!=2:
  d.rounded_rectangle((x+9,top+62,x+bw-9,top+133),radius=3,outline='#e0b974',width=2)
  for yy in range(top+76,top+123,9):d.line((x+14,yy,x+bw-14,yy),fill='#d1a061',width=2)
 for j in range(90):
  xx=rng.randrange(x+4,x+bw-3);yy=rng.randrange(top+6,bottom-6);d.point((xx,yy),fill=colors[(i+5)%len(colors)])
 x+=bw+rng.randrange(2,8)
d.rectangle((0,656,w,677),fill='#8f603c');d.rectangle((0,656,w,661),fill='#b78a60');d.rectangle((0,678,w,722),fill='#392317')
for _ in range(220):
 x=rng.randrange(w);y=rng.randrange(657,720);d.line((x,y,min(w,x+rng.randrange(20,180)),y), fill=rng.choice(['#866044','#5c3b29','#664331','#9e744a']),width=1)
d.rectangle((0,723,w,h),fill='#231813');im.save(Path(__file__).with_name('synthetic-shelf.jpg'),quality=88,optimize=True)
