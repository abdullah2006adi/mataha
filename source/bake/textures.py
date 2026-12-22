import numpy as np, cv2, os
rng=np.random.default_rng(7); O='out/'
def noise(h,w,beta=1.6,lo=1,hi=400,seed=0):
    r=np.random.default_rng(seed); f=np.fft.fft2(r.normal(size=(h,w)))
    k=np.hypot(np.fft.fftfreq(h)[:,None]*h,np.fft.fftfreq(w)[None]*w); k[0,0]=1e9
    a=k**(-beta)*(k>=lo)*(k<=hi); n=np.fft.ifft2(f*a).real; return (n-n.mean())/n.std()
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def mix(a,b,t): return a+(b-a)*t[...,None]
def normal(h,s):
    dx=(np.roll(h,-1,1)-np.roll(h,1,1))*s; dy=(np.roll(h,-1,0)-np.roll(h,1,0))*s
    n=np.dstack([-dx,dy,np.ones_like(h)]); n/=np.linalg.norm(n,axis=2,keepdims=True); return n*127.5+127.5
def save(n,rgb,q=84): cv2.imwrite(O+n+'.jpg',np.clip(rgb,0,255).astype(np.uint8)[...,::-1],[cv2.IMWRITE_JPEG_QUALITY,q])
C=lambda *a:np.array(a,float)
def blocks(H,W,rows,seed,nmin,nmax,rad,wob):
    """irregular courses, periodic; returns edge distance, block id"""
    r=np.random.default_rng(seed); y,x=np.mgrid[0:H,0:W].astype(float)
    wx=noise(H,W,1.5,3,60,seed+1)*wob; wy=noise(H,W,1.5,3,60,seed+2)*wob
    x=(x+wx)%W; y=(y+wy)
    d=np.full((H,W),-1.); idm=np.zeros((H,W),int); k=0; top=0
    for i,rh in enumerate(rows):
        y0,y1=top,top+rh; top=y1; n=r.integers(nmin,nmax+1); e=np.cumsum(r.uniform(.75,1.25,n)); e=np.concatenate([[0],e/e[-1]*W]); off=r.uniform(0,W)
        yy=y.copy()
        if i==0: yy=np.where(y>H-20,y-H,y)
        if i==len(rows)-1: yy=np.where(y<20,y+H,y)
        inr=(yy>=y0)&(yy<y1); xx=(x+off)%W
        for j in range(n):
            m=inr&(xx>=e[j])&(xx<e[j+1]); k+=1
            a=np.minimum(xx-e[j],e[j+1]-xx); b=np.minimum(yy-y0,y1-yy)
            dd=np.where((a<rad)&(b<rad),rad-np.hypot(rad-a,rad-b),np.minimum(a,b))
            d=np.where(m,dd,d); idm=np.where(m,k,idm)
    return d,idm,k
def cracks(H,W,n,seed):
    r=np.random.default_rng(seed); im=np.zeros((H,W),np.uint8)
    for _ in range(n):
        p=r.uniform(0,[W,H]); a=r.uniform(0,6.28)
        for _ in range(r.integers(6,16)):
            q=p+np.array([np.cos(a),np.sin(a)])*r.uniform(5,14); 
            for ox in(-W,0,W):
                for oy in(-H,0,H): cv2.line(im,(int(p[0]+ox),int(p[1]+oy)),(int(q[0]+ox),int(q[1]+oy)),255,1,cv2.LINE_AA)
            p=q; a+=r.normal(0,.5)
    return im/255.
# floor
S=1024; d,i,k=blocks(S,S,[170,171,171,171,171,170],3,5,7,16,4)
j=rng.normal(size=(k+1,3)); n1=noise(S,S,1.3,2,200,11); n2=noise(S,S,.7,20,500,12); n3=noise(S,S,2,1,20,13); cr=cracks(S,S,26,5)
top=ss(2,13,d); h=top*(1+.10*j[i,0])+.05*n2+.05*n1-.35*cr
col=mix(C(212,172,118)+0*top[...,None],C(233,200,150),ss(-1,1.3,n1+.5*j[i,1])); col*=(1+.055*j[i,0]+.045*n2+.05*n3)[...,None]
col=mix(col,C(196,140,92),.30*ss(.4,1.8,j[i,2])); col*=(1-.45*cr)[...,None]
edge=ss(3,9,d)*(1-ss(9,20,d)); col*=(1+.10*edge)[...,None]
moss=ss(.5,1.6,noise(S,S,1.8,2,30,14)); g=mix(C(132,92,56)+0*top[...,None],C(112,120,52),moss)
col=mix(g,col,ss(1,8,d)); save('floor',col); save('floorN',normal(h*6,.9),80)
# wall : 1024x512 = 6 x 1.9 units
H,W=512,1024; d,i,k=blocks(H,W,[100,34,58,96,84,72,68],21,7,10,12,3)
y=np.arange(H)[:,None]*np.ones((1,W)); n1=noise(H,W,1.2,2,200,31); n2=noise(H,W,.6,20,400,32); n3=noise(H,W,2,1,12,33); cr=cracks(H,W,16,8)
# plain strip under coping, mosaic band
band=(y>=62)&(y<126); strip=(y<62)
j=rng.normal(size=(k+1,3)); 
top=ss(2,12,d); h=top*(1+.22*j[i,0])+.07*n2+.09*n1-.35*cr
col=mix(C(196,146,88)+0*top[...,None],C(226,184,124),ss(-1,1.2,n1+.8*j[i,1])); col*=(1+.075*j[i,0]+.055*n2+.05*n3)[...,None]
col=mix(col,C(172,116,70),.45*ss(.5,1.8,j[i,2])); col*=(1-.5*cr)[...,None]; col=mix(C(112,72,42)+0*col,col,ss(1,8,d)); col*=(1+.12*ss(3,8,d)*(1-ss(8,18,d)))[...,None]
gw=1024/36; gx=(np.arange(W)[None]*np.ones((H,1)))%gw; gy=(y-68)%26; md=np.minimum(np.minimum(gx,gw-gx),np.minimum(gy,26-gy)); mi=((np.arange(W)[None]/gw).astype(int)+37*((y-68)//26).astype(int))%997
mj=rng.normal(size=(997,3)); mcol=mix(C(14,98,108)+0*col,C(38,176,176),ss(-1.2,1.4,mj[mi,0])); mcol=mix(mcol,C(24,74,120),.6*ss(.9,1.4,mj[mi,1])); mcol*=(1+.08*n2)[...,None]; mcol=mix(C(70,54,40)+0*col,mcol,ss(1.5,4.5,md)); frame=(y<68)|(y>=120)
mcol=np.where(frame[...,None],C(104,68,40)*(1+.05*n2)[...,None],mcol); mh=np.where(frame,.2,ss(1,6,md)*.8)
col=np.where(band[...,None],mcol,col); h=np.where(band,mh,h)
grad=1-.30*ss(300,512,y); col*=grad[...,None]; damp=ss(.6,1.7,noise(H,W,1.8,2,24,34))*ss(330,500,y); col=mix(col,C(104,112,52),.55*damp)
save('wall',col); save('wallN',normal(h*6,.9),80)
# cap stone
S=512; n1=noise(S,S,1.4,1,120,41); n2=noise(S,S,.6,16,250,42); cr=cracks(S,S,9,9); pits=ss(1.7,2.6,noise(S,S,.8,14,90,43))
col=mix(C(222,184,128)+0*n1[...,None],C(246,218,170),ss(-1.4,1.4,n1)); col*=(1+.045*n2-.35*cr-.18*pits)[...,None]; save('cap',col); save('capN',normal((.10*n1+.10*n2-.4*cr-.4*pits)*5,.9),80)
# cliff rock
S=512; a=noise(S,S,1.5,1,200,51); y=np.arange(S)[:,None]/S*2*np.pi; ridge=np.abs(noise(S,S,1.4,2,60,52)); st=noise(S,S,1.2,1,100,53)
v=cv2.resize(noise(S,S,1.2,3,90,54)[:64],(S,S)); v=(np.tile(noise(1,S,1.0,3,90,54),(S,1))*.6+a*.5); 
col=mix(C(92,74,58)+0*a[...,None],C(170,142,108),ss(-1.3,1.5,v)); col*=(0.62+.38*ss(0,.55,ridge)+.05*st)[...,None]; col=mix(col,C(128,122,118),.35*ss(.4,1.6,st)); save('rock',col); save('rockN',normal((v*.3+ss(0,.5,ridge)*.7+.05*noise(S,S,.5,20,250,55))*5,.9),80)
# grass
n1=noise(S,S,1.4,2,80,61); n2=noise(S,S,.4,30,256,62); str_=__import__("scipy.ndimage",fromlist=["x"]).gaussian_filter(np.random.default_rng(5).normal(size=(S,S)),(4,1),mode="wrap"); str_/=str_.std()
col=mix(C(62,112,24)+0*n1[...,None],C(136,178,44),ss(-1.5,1.5,n1*.7+str_*.8)); col*=(1+.06*n2)[...,None]; save('grass',col)
# tile cloud density
c=noise(S,S,1.75,1,200,71); save('cloud',np.repeat((ss(-1.1,2.2,c)*255)[...,None],3,2),88)
# water noise: R ripples, G foam, B fine
r1=noise(256,256,1.0,3,40,81);r2=np.abs(noise(256,256,1.2,3,30,82));r3=noise(256,256,.6,8,90,83)
save('water',np.dstack([ss(-2,2,r1),1-ss(0,.9,r2),ss(-2,2,r3)])*255,88)
# cloud puff sprite (png alpha)
P=256; y,x=np.mgrid[-1:1:P*1j,-1:1:P*1j]; r=np.random.default_rng(4); b=np.zeros((P,P)); L=np.zeros((P,P))
for q in range(46):
    cx=r.normal(0,.36); cy=r.uniform(-.05,.28)-.32*max(0,1-abs(cx)*2)*r.uniform(0,1); s=r.uniform(.12,.26)*(1-.5*abs(cx)); g=np.exp(-((x-cx)**2+(y-cy)**2)/s**2*1.6); b=1-(1-b)*(1-.8*g); L=np.maximum(L*(1-g*.7),0)+g*.7*np.clip(.72-(y-cy)/s*.32,0,1)
b=ss(.22,.95,b+.10*noise(P,P,1.4,3,60,91))*ss(1,.72,np.abs(x))*ss(1,.7,np.abs(y)); L=np.clip(L+.03*noise(P,P,1.3,3,60,92),0,1)
rgb=mix(C(168,200,232)+0*b[...,None],C(255,255,255),L); cv2.imwrite(O+'puff.png',np.dstack([rgb[...,::-1],b*255]).clip(0,255).astype(np.uint8))
# UI wood
H,W=256,512; y,x=np.mgrid[0:H,0:W].astype(float); w=noise(H,W,2.2,1,12,101); g=noise(H,W,.9,2,200,102); g=__import__('scipy.ndimage',fromlist=['x']).gaussian_filter(g,(0,9),mode='wrap');g/=g.std()
r=np.sin(2*np.pi*(y/H*9+w*.55)); col=mix(C(150,88,38)+0*y[...,None],C(205,136,68),ss(-1.6,1.6,r*.8+g*.75)); pl=np.minimum(y%85.4,85.4-y%85.4); col*=(1-.45*(1-ss(0,3,pl)))[...,None]; save('wood',col,80)
