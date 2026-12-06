import numpy as np, matplotlib
matplotlib.use('Agg'); import matplotlib.pyplot as plt
from matplotlib import cm, colors
from matplotlib.colors import LightSource
from PIL import Image, ImageDraw, ImageFilter
B=[1/6,-1/30,1/42,-1/30,5/66,-691/2730,7/6,-3617/510,43867/798,-174611/330]
def zeta(s,N=50):
    n=np.arange(1,N)[:,None]; z=(n**(-s[None,:])).sum(0)
    z+=N**(-s)/2+N**(1-s)/(s-1); p=s.copy(); fact=2.0; c=N**(-s-1)
    for k in range(1,11):
        z+=B[k-1]/fact*p*c; p=p*(s+2*k-1)*(s+2*k); fact*=(2*k+1)*(2*k+2); c=c/(N*N)
    return z
ZEROS=[14.1347,21.0220,25.0109,30.4249,32.9351,37.5862,40.9187,43.3271,48.0052,49.7738,52.9703,56.4462,59.3470]
def render(t0,t1,elev,azim,fname,cap=3.2,W=16,H=6):
    sig=np.linspace(-1.2,3.2,260); t=np.linspace(t0,t1,1100)
    S,T=np.meshgrid(sig,t); Z=zeta((S+1j*T).ravel()).reshape(S.shape)
    Hh=np.clip(-np.log(np.abs(Z)),-3,cap)
    ls=LightSource(azdeg=300,altdeg=35)
    rgb=ls.shade(Hh,cmap=cm.magma,vert_exag=0.25,blend_mode='soft',vmin=-3,vmax=cap)
    fig=plt.figure(figsize=(W,H),dpi=200); fig.patch.set_alpha(0)
    ax=fig.add_axes([0,0,1,1],projection='3d',computed_zorder=False); ax.patch.set_alpha(0)
    # t runs across the horizon, sigma runs away from the viewer
    ax.plot_surface(S,T,Hh,facecolors=rgb,rstride=2,cstride=2,linewidth=0,antialiased=False,shade=False)
    j=np.argmin(np.abs(sig-0.5))
    for zt in ZEROS:
        if t0<zt<t1:
            i=np.argmin(np.abs(t-zt)); ax.scatter([0.5],[zt],[Hh[i,j]+0.06],color='#fff6e8',s=26,depthshade=False,zorder=5)
    ax.view_init(elev=elev,azim=azim); ax.set_box_aspect((2.0,4.2,1.1))
    ax.set_axis_off(); ax.set_xlim(-1.2,3.2); ax.set_ylim(t0,t1)
    fig.savefig(fname,transparent=True); plt.close(fig)
render(10,62,14,-128,'range-wide.png',W=16,H=8)
render(14,50,9,-118,'range-ride.png',W=16,H=8)

rng=np.random.default_rng(3)
def compose(rangefile,out,horizon,scale,yoff,tall,label,xoff=0):
    Wd,Hd=1280,720
    img=Image.new('RGB',(Wd,Hd))
    d=ImageDraw.Draw(img)
    for y in range(Hd):  # sky: deep violet to vermilion haze at the horizon
        k=min(1,max(0,(y-60)/(Hd-horizon-60)))
        c=np.array([10,6,22])*(1-k)+np.array([120,40,46])*k
        if y>Hd-horizon: c=np.array([8,6,12])
        d.line([(0,y),(Wd,y)],fill=tuple(int(v) for v in c))
    rg=Image.open(rangefile).convert('RGBA'); rg=rg.crop(rg.getbbox())
    w=int(Wd*scale); rg=rg.resize((w,int(rg.height*w/rg.width)),Image.LANCZOS)
    # haze: tint toward the horizon colour, and fade the slab's lower part and sides into the sky
    a=np.array(rg).astype(float); h,wd=a.shape[:2]
    yy=np.linspace(0,1,h)[:,None]; xx=np.linspace(0,1,wd)[None,:]
    fade=np.clip((1-yy)/0.35,0,1)**0.8*np.clip(np.minimum(xx,1-xx)/0.12,0,1)
    tint=np.array([120,40,50]); k=0.25+0.35*yy
    a[...,:3]=a[...,:3]*(1-k[...,None]*np.ones((1,1,1)))+tint*k[...,None]
    a[...,3]=a[...,3]*np.clip(fade+0.0,0,1)
    rg=Image.fromarray(a.astype('uint8'),'RGBA')
    layer=Image.new('RGBA',(Wd,Hd),(0,0,0,0)); layer.paste(rg,((Wd-rg.width)//2+xoff,Hd-horizon-rg.height+yoff),rg)
    la=np.array(layer); la[Hd-horizon:,:,3]=0; layer=Image.fromarray(la,'RGBA')   # nothing below the horizon
    img=Image.alpha_composite(img.convert('RGBA'),layer).convert('RGB')
    d=ImageDraw.Draw(img)
    x=0
    while x<Wd:
        w=int(rng.uniform(26,70)); dist=abs(x+w/2-Wd/2)/(Wd/2)
        if dist<0.16: x+=w; continue
        hh=int(rng.uniform(30,150)*tall*(0.45+dist))
        top=Hd-horizon-hh; d.rectangle([x,top,x+w,Hd-horizon+30],fill=(5,4,8))
        for _ in range(int(hh*w/200)):
            wx=x+rng.uniform(3,w-5); wy=top+rng.uniform(4,hh); col=[(242,185,122),(224,96,58),(201,194,232)][rng.integers(3)]
            a=rng.uniform(.3,.9); d.rectangle([wx,wy,wx+2,wy+3],fill=tuple(int(c*a) for c in col))
        if rng.random()<.25: yy=top+int(hh*rng.uniform(.2,.8)); d.rectangle([x+2,yy,x+w-2,yy+1],fill=(255,74,42))
        x+=w+int(rng.uniform(0,10))
    d.polygon([(Wd/2-30,Hd-horizon+30),(Wd/2+30,Hd-horizon+30),(Wd*1.05,Hd),(-Wd*0.05,Hd)],fill=(13,12,18))
    for s in (-1,1): d.line([(Wd/2+s*30,Hd-horizon+30),(Wd/2+s*Wd*0.55,Hd)],fill=(255,90,48),width=2)
    d.text((18,14),label,fill=(240,230,220))
    img.save(out)
compose('range-wide.png','sky3d-wide.png',horizon=300,scale=1.15,yoff=95,xoff=30,tall=1.0,label='A. Wide view (crane-up): the -log|zeta| landscape itself on the horizon, t from 10 to 62 across the skyline')
compose('range-ride.png','sky3d-ride.png',horizon=310,scale=1.25,yoff=105,xoff=60,tall=1.9,label='B. Riding view: glimpsed through the gap in the towers, t from 20 to 48')
