import sys,glob
from PIL import Image, ImageDraw
name, cols, scale = sys.argv[1], int(sys.argv[2]), float(sys.argv[3])
files=sorted(glob.glob(f'out/{name}/x*.png'))
ims=[Image.open(f) for f in files]
w,h=int(ims[0].width*scale),int(ims[0].height*scale)
rows=(len(ims)+cols-1)//cols
S=Image.new('RGB',(cols*w,rows*h),'black')
for i,(f,im) in enumerate(zip(files,ims)):
    im=im.convert('RGB').resize((w,h))
    d=ImageDraw.Draw(im); d.rectangle([0,0,150,22],fill='black'); d.text((4,4),f"{f.split('/')[-1][1:-4]} m past fork",fill='white')
    S.paste(im,((i%cols)*w,(i//cols)*h))
S.save(f'sheet-{name}.png'); print(S.size)
