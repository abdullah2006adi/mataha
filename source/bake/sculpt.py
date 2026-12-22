import numpy as np, json, base64, sys
from skimage.measure import marching_cubes
import fast_simplification as fs
from scipy.ndimage import gaussian_filter
V=lambda *a:np.array(a,np.float32)
hexc=lambda h:np.array([int(h[i:i+2],16) for i in(1,3,5)],np.float32)/255
rng=np.random.default_rng(3)
def rot(rx=0,ry=0,rz=0):
    c,s=np.cos,np.sin
    X=np.array([[1,0,0],[0,c(rx),-s(rx)],[0,s(rx),c(rx)]]);Y=np.array([[c(ry),0,s(ry)],[0,1,0],[-s(ry),0,c(ry)]]);Z=np.array([[c(rz),-s(rz),0],[s(rz),c(rz),0],[0,0,1]]);return (Y@X@Z).astype(np.float32)
def ell(c,r,R=None):
    c=V(*c);r=V(*r)
    def f(p):
        q=p-c
        if R is not None:q=q@R
        k0=np.linalg.norm(q/r,axis=1);k1=np.linalg.norm(q/(r*r),axis=1)+1e-6;return k0*(k0-1)/k1
    f.bb=(c-r.max(),c+r.max());return f
def rc(a,b,ra,rb):
    a=V(*a);b=V(*b);ba=b-a;L=(ba@ba)
    def f(p):
        h=np.clip(((p-a)@ba)/L,0,1);return np.linalg.norm(p-a-h[:,None]*ba,axis=1)-(ra+(rb-ra)*h)
    m=max(ra,rb);f.bb=(np.minimum(a,b)-m,np.maximum(a,b)+m);return f
def box(c,h,r,R=None):
    c=V(*c);h=V(*h)
    def f(p):
        q=p-c
        if R is not None:q=q@R
        q=np.abs(q)-(h-r);return np.linalg.norm(np.maximum(q,0),axis=1)+np.minimum(q.max(1),0)-r
    m=np.linalg.norm(h);f.bb=(c-m,c+m);return f
class G:
    def __init__(s,k=.1,tris=3000,res=.03,cs=.03,bs=.07,nz=0,nf=8,pat=None,cut=None): s.__dict__.update(k=k,tris=tris,res=res,cs=cs,bs=bs,nz=nz,nf=nf,pat=pat,cut=cut);s.p=[]
    def add(s,f,col,bone,emi=0,k=None): s.p.append((f,hexc(col),bone,emi,s.k if k is None else k));return s
    def sym(s,mk,col,bone,emi=0,k=None):
        for sx,t in((1,'L'),(-1,'R')): s.add(mk(sx),col,bone.replace('#',t),emi,k)
        return s
    def dist(s,p,all=False):
        D=[f(p) for f,*_ in s.p]; d=D[0].copy()
        for q,(_,_,_,_,k) in zip(D[1:],s.p[1:]):
            if k<1e-3:d=np.minimum(d,q)
            else:h=np.maximum(k-np.abs(d-q),0)/k;d=np.minimum(d,q)-h*h*k*.25
        if s.nz:d=d+s.nz*np.sin(p[:,0]*s.nf+1.3*np.sin(p[:,1]*s.nf*.7))*np.sin(p[:,1]*s.nf*1.1+p[:,2]*3)*np.sin(p[:,2]*s.nf+1.7*np.sin(p[:,0]*s.nf*.6))
        if s.cut:d=np.maximum(d,s.cut(p))
        return (d,np.array(D)) if all else d
def grad(f,p,e=.006):
    n=np.stack([f(p+V(e,0,0))-f(p-V(e,0,0)),f(p+V(0,e,0))-f(p-V(0,e,0)),f(p+V(0,0,e))-f(p-V(0,0,e))],1);return n/(np.linalg.norm(n,axis=1,keepdims=True)+1e-9)
class Model:
    def __init__(s,name,bones): s.name=name;s.bones=bones;s.bi={b[0]:i for i,b in enumerate(bones)};s.g=[];s.hard=[]
    def group(s,**k): g=G(**k);s.g.append(g);return g
    def bpos(s,n): return V(*s.bones[s.bi[n]][2])
    def solid(s,verts,faces,col,bone,emi=0,smooth=True,shade=None):
        s.hard.append((np.asarray(verts,np.float32),np.asarray(faces,int),np.asarray(col if not isinstance(col,str) else np.tile(hexc(col),(len(verts),1)),np.float32),bone,emi))
    def tube(s,pts,r,c0,c1,bone,emi=0,n=7,ring=0,flat=1):
        pts=np.array(pts,float);m=len(pts);r=np.array(r,float);T=np.gradient(pts,axis=0);T/=np.linalg.norm(T,axis=1,keepdims=True)
        up=np.array([0,0,1.]) if abs(T[0][2])<.9 else np.array([1.,0,0]);v=[];c=[];a0,a1=hexc(c0),hexc(c1)
        for i in range(m):
            u=np.cross(T[i],up);u/=np.linalg.norm(u);w=np.cross(u,T[i]);up=np.cross(u,T[i])*-1 if False else up
            for j in range(n):
                a=6.2832*j/n;v.append(pts[i]+r[i]*(np.cos(a)*u+np.sin(a)*w*flat));t=i/(m-1);c.append((a0+(a1-a0)*t)*(1-ring*(i%2)))
        v.append(pts[-1]+T[-1]*r[-1]*.8);c.append(a1);f=[]
        for i in range(m-1):
            for j in range(n):
                a,b=i*n+j,i*n+(j+1)%n;f+=[[a,b,a+n],[b,b+n,a+n]]
        for j in range(n):f.append([(m-1)*n+j,(m-1)*n+(j+1)%n,m*n])
        s.solid(v,f,np.array(c),bone,emi)
    def spike(s,base,tip,r,c0,c1,bone,bend=(0,0,0),emi=0,n=6,m=5,flat=1):
        b=np.array(base,float);t=np.array(tip,float);be=np.array(bend,float);u=np.linspace(0,1,m)
        s.tube([b+(t-b)*k+be*np.sin(np.pi*k)for k in u],[max(r*(1-k)**.8,.004) for k in u],c0,c1,bone,emi,n,0,flat)
    def ball(s,c,r,col,bone,emi=0,R=None,n=12):
        r=np.array(r if hasattr(r,'__len__') else (r,)*3,float);v=[];f=[];m=n//2+1
        for i in range(m+1):
            for j in range(n):
                a=np.pi*i/m;b=2*np.pi*j/n;v.append(r*[np.sin(a)*np.cos(b),np.cos(a),np.sin(a)*np.sin(b)])
        for i in range(m):
            for j in range(n):
                a,b=i*n+j,i*n+(j+1)%n;f+=[[a,b,a+n],[b,b+n,a+n]]
        v=np.array(v)
        if R is not None:v=v@R.T
        s.solid(v+c,f,col,bone,emi)
    def build(s):
        P=[];N=[];C=[];I=[];W=[];F=[];off=0
        alld=lambda p:np.min([g.dist(p) for g in s.g],0)
        for g in s.g:
            lo=np.min([f.bb[0] for f,*_ in g.p],0)-.08;hi=np.max([f.bb[1] for f,*_ in g.p],0)+.08
            ax=[np.arange(lo[i],hi[i]+g.res,g.res,dtype=np.float32) for i in range(3)];sh=[len(a) for a in ax]
            p=np.stack(np.meshgrid(*ax,indexing='ij'),-1).reshape(-1,3);d=np.concatenate([g.dist(q) for q in np.array_split(p,max(1,len(p)//200000))]).reshape(sh)
            v,f,_,_=marching_cubes(d,0,spacing=(g.res,)*3);v=(v+lo).astype(np.float32);f=f[:,::-1]
            T=g.tris*(.62 if s.name=='hero' else .85)
            if len(f)>T:v,f=fs.simplify(v,f.astype(np.int32),target_reduction=1-T/len(f),agg=4)
            v=v.astype(np.float32)
            nn=grad(g.dist,v);d0,D=g.dist(v,True)
            fn=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]);
            if (fn*nn[f[:,0]]).sum()<0:f=f[:,::-1]
            m=D.min(0);w=np.exp(-(D-m)/g.cs);w/=w.sum(0);cols=np.array([c for _,c,*_ in g.p]);col=w.T@cols;emi=w.T@np.array([q[3] for q in g.p],np.float32)
            bw=np.exp(-(D-m)/g.bs);B=np.zeros((len(s.bones),len(v)));
            for q,x in zip(g.p,bw):B[s.bi[q[2]]]+=x
            if g.pat:col,emi=g.pat(v,nn,col,emi)
            P.append(v);N.append(nn);C.append(np.c_[col,emi]);W.append(B.T);F.append(f+off);off+=len(v)
        for v,f,c,b,e in s.hard:
            t=v[f];fn=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]);cen=v.mean(0)
            nn=np.zeros_like(v);np.add.at(nn,f.reshape(-1),np.repeat(fn,3,0));nn/=np.linalg.norm(nn,axis=1,keepdims=True)+1e-9
            vol=(t[:,0]*np.cross(t[:,1],t[:,2])).sum()
            vol=((t[:,0]-cen)*np.cross(t[:,1]-cen,t[:,2]-cen)).sum()
            if vol<0:f=f[:,::-1];nn=-nn
            B=np.zeros((len(v),len(s.bones)));
            if callable(b):B=b(v)
            else:B[:,s.bi[b]]=1
            P.append(v);N.append(nn.astype(np.float32));C.append(np.c_[c,np.full(len(v),e)]);W.append(B);F.append(f+off);off+=len(v)
        P=np.concatenate(P);N=np.concatenate(N);C=np.concatenate(C);W=np.concatenate(W);F=np.concatenate(F)
        ao=np.ones(len(P))
        for h,k in((.05,.35),(.12,.35),(.28,.35)):ao-=k*np.clip((h-alld(P+N*h))/h,0,1)
        ao=np.clip(ao,.25,1)*(.80+.20*np.clip(N[:,1]*.6+.5,0,1));C[:,:3]*=ao[:,None]**(1-.8*np.clip(C[:,3:4],0,1))
        idx=np.argsort(-W,1)[:,:4];w=np.take_along_axis(W,idx,1);w/=w.sum(1,keepdims=True);wi=np.round(w*255).astype(int);wi[:,0]+=255-wi.sum(1);idx=np.where(wi>0,idx,0)
        lo,hi=P.min(0),P.max(0);sc=(hi-lo).max()/65535;Q=np.round((P-lo)/sc).astype('<u2')
        b=lambda a:base64.b64encode(a.tobytes()).decode()
        out=dict(name=s.name,n=len(P),t=len(F),lo=lo.tolist(),sc=float(sc),bones=[[n,p,[float(x) for x in q]] for n,p,q in s.bones],pos=b(np.c_[Q,np.zeros(len(P),'<u2')].astype('<u2')),nor=b(np.c_[np.round(N*127),np.zeros(len(P))].astype(np.int8)),col=b(np.clip(np.round(C*255),0,255).astype(np.uint8)),si=b(idx.astype(np.uint8)),sw=b(wi.astype(np.uint8)),ix=b(F.astype('<u2')))
        assert len(P)<65536;json.dump(out,open(f'out/{s.name}.json','w'));print(s.name,len(P),len(F),'size',(hi-lo).round(2),round(len(json.dumps(out))/1024),'KB')

def snoise(p,f,seed=0):
    r=np.random.default_rng(seed);o=0
    for _ in range(7):
        d=r.normal(size=3);d/=np.linalg.norm(d);o=o+np.sin(p@(d*f*r.uniform(.6,1.6)).astype(np.float32)+r.uniform(0,6.28))
    return o/2.6
def voro(p,f,seed=0):
    r=np.random.default_rng(seed);q=p*f;c=np.floor(q);best=np.full(len(p),9.);sec=best.copy();H=r.uniform(0,1,(17,17,17,3))
    for dx in(-1,0,1):
        for dy in(-1,0,1):
            for dz in(-1,0,1):
                cc=c+[dx,dy,dz];h=H[tuple((cc.astype(int)%17).T)];d=np.linalg.norm(cc+h-q,axis=1);sec=np.where(d<best,best,np.minimum(sec,d));best=np.minimum(best,d)
    return best,sec-best

# ============ HERO ============
def hero():
    B=[('root',None,(0,0,0)),('hips','root',(0,.92,0)),('spine','hips',(0,1.06,0)),('chest','spine',(0,1.28,0)),('head','chest',(0,1.64,.01)),
       ('uaL','chest',(.27,1.50,0)),('laL','uaL',(.40,1.24,0)),('haL','laL',(.47,1.0,.03)),('uaR','chest',(-.27,1.50,0)),('laR','uaR',(-.40,1.24,0)),('haR','laR',(-.47,1.0,.03)),
       ('thL','hips',(.135,.90,0)),('shL','thL',(.15,.50,.01)),('ftL','shL',(.155,.13,0)),('thR','hips',(-.135,.90,0)),('shR','thR',(-.15,.50,.01)),('ftR','shR',(-.155,.13,0)),
       ('mouth','head',(0,1.80,.36)),('smile','head',(0,1.80,.36)),('hat','head',(0,2.15,0))]
    m=Model('hero',B);sk='#f2b988';shirt='#e6d3a3';vest='#8a5a30';tr='#77613a';boot='#6e3b1c'
    # head
    def fpat(p,n,c,e):
        blush=np.exp(-((np.abs(p[:,0])-.20)**2+(p[:,1]-1.83)**2+(p[:,2]-.30)**2)/.006);return c*(1-.35*blush[:,None]*V(0,.7,.8)),e
    g=m.group(k=.07,tris=3400,res=.017,pat=fpat);g.add(ell((0,1.99,0),(.335,.34,.325)),sk,'head').add(ell((0,1.82,.05),(.25,.18,.25)),sk,'head')
    g.add(ell((0,1.92,.345),(.045,.042,.05)),'#eba878','head',k=.03);g.sym(lambda s:ell((.335*s,1.95,0),(.045,.085,.06)),'#eba878','head',k=.02);g.add(rc((0,1.55,0),(0,1.75,0),.10,.10),sk,'head')
    # hair
    hr='#3a2112';g=m.group(k=.04,tris=1500,res=.02,cut=lambda p:-np.maximum(np.maximum(.245-p[:,2]+(p[:,1]-2.10)*.0,p[:,1]-9),-9)*0+np.where((p[:,2]>.17)&(p[:,1]<2.10),.05,-1))
    g.add(ell((0,2.03,-.035),(.362,.345,.345)),hr,'head').add(ell((0,1.86,-.16),(.27,.17,.21)),hr,'head')
    for x,r in((-.2,.07),(-.07,.085),(.07,.08),(.2,.07)): g.add(ell((x,2.14,.29),(r,.07,.055)),hr,'head')
    g.sym(lambda s:ell((.325*s,1.98,.10),(.04,.11,.055)),hr,'head')
    # hat
    ht='#e9cd8f';g=m.group(k=.05,tris=1700,res=.02);g.add(ell((0,2.19,0),(.64,.045,.61)),ht,'hat').add(ell((0,2.32,-.01),(.335,.27,.325)),ht,'hat').add(ell((0,2.50,-.01),(.24,.07,.23)),ht,'hat')
    g=m.group(k=.01,tris=500,res=.022);g.add(ell((0,2.265,-.01),(.352,.065,.342)),'#7a4320','hat')
    # torso + sleeves
    g=m.group(k=.09,tris=2600,res=.02,bs=.06);g.add(ell((0,1.36,0),(.265,.25,.185)),shirt,'chest').add(ell((0,1.13,0),(.225,.20,.165)),shirt,'spine').add(ell((0,1.0,0),(.225,.12,.17)),shirt,'hips')
    g.sym(lambda s:rc((.22*s,1.51,0),(.345*s,1.32,0),.105,.105),shirt,'ua#');g.sym(lambda s:rc((.335*s,1.335,0),(.355*s,1.30,0),.118,.118),'#d2bb84','ua#',k=.01)
    g=m.group(k=.03,tris=500,res=.018);g.sym(lambda s:rc((.03*s,1.60,.13),(.13*s,1.59,.06),.045,.05),'#f3e4bb','chest')
    g.add(rc((0,1.57,.15),(0,1.36,.20),.035,.045),'#b8392b','chest')
    # arms
    g=m.group(k=.04,tris=2300,res=.016,bs=.05);
    g.sym(lambda s:rc((.34*s,1.36,0),(.40*s,1.24,0),.073,.066),sk,'ua#').sym(lambda s:rc((.40*s,1.24,0),(.465*s,1.02,.025),.066,.055),sk,'la#').sym(lambda s:ell((.485*s,.93,.04),(.058,.085,.07)),sk,'ha#').sym(lambda s:rc((.45*s,.97,.09),(.43*s,.91,.125),.026,.022),sk,'ha#')
    for q in(-.045,0,.045): g.sym(lambda s:rc((.49*s,.90,.04+q),(.475*s,.835,.055+q),.027,.023),sk,'ha#',k=.012)
    g=m.group(k=.0,tris=300,res=.02);g.sym(lambda s:rc((.452*s,1.055,.02),(.462*s,1.025,.023),.071,.069),'#7a4320','la#')
    # trousers
    g=m.group(k=.07,tris=2300,res=.02,bs=.05);g.add(ell((0,.93,0),(.215,.13,.165)),tr,'hips');g.sym(lambda s:rc((.12*s,.86,0),(.15*s,.50,.01),.125,.105),tr,'th#').sym(lambda s:rc((.15*s,.50,.01),(.155*s,.30,0),.103,.108),tr,'sh#').sym(lambda s:rc((.155*s,.295,0),(.155*s,.275,0),.122,.122),'#8d7547','sh#',k=.01)
    g.sym(lambda s:box((.245*s,.68,0),(.03,.085,.08),.02),'#6a5531','th#',k=.01)
    # belt
    g=m.group(k=0,tris=500,res=.02);g.add(ell((0,1.0,0),(.24,.05,.187)),'#5c3013','hips');g.add(box((0,1.0,.185),(.055,.05,.02),.01),'#f2c14a','hips')
    g.add(box((.19,.94,.12),(.055,.07,.04),.02),'#7a4320','hips')
    # boots
    g=m.group(k=.05,tris=1700,res=.018);g.sym(lambda s:rc((.155*s,.26,0),(.155*s,.13,0),.098,.09),boot,'sh#').sym(lambda s:ell((.158*s,.095,.075),(.095,.085,.175)),boot,'ft#')
    g=m.group(k=.01,tris=700,res=.02);g.sym(lambda s:box((.158*s,.028,.07),(.10,.028,.18),.028),'#33190b','ft#');
    g=m.group(k=.0,tris=300,res=.02);g.sym(lambda s:rc((.155*s,.255,0),(.155*s,.24,0),.112,.112),'#8f5429','sh#')
    # backpack
    pk='#9a5c2b';g=m.group(k=.03,tris=1500,res=.022);g.add(box((0,1.32,-.30),(.23,.25,.125),.08),pk,'chest').add(box((0,1.23,-.43),(.15,.12,.05),.04),'#84491f','chest').sym(lambda s:box((.25*s,1.24,-.30),(.045,.11,.08),.035),'#84491f','chest')
    g=m.group(k=.0,tris=700,res=.022);g.add(rc((-.25,1.63,-.29),(.25,1.63,-.29),.095,.095),'#4f7f8f','chest');g.sym(lambda s:rc((.15*s,1.63,-.29),(.16*s,1.63,-.29),.105,.105),'#5c3013','chest')
    for s in(1,-1):
        a=np.linspace(0,1,12);m.tube([(s*(.155+.02*np.sin(t*3)),1.56-.40*t+.045*np.sin(np.pi*min(1,t*2.2)),-.17+.36*np.sin(np.pi*min(.62,t*.9+.02))**.7 if t<.6 else .185-.10*(t-.6)) for t in a],[.036]*12,'#6b3816','#6b3816','chest',n=6,flat=.6)
        # face
        R=rot(-.05,.32*s,0);c=V(.125*s,1.985,.283);m.ball(c,(.078,.092,.045),'#ffffff','head',emi=.12,R=R,n=16);m.ball(c+V(-.004*s,-.004,.030),(.046,.056,.024),'#5a3216','head',R=R,n=14);m.ball(c+V(-.004*s,-.004,.042),(.026,.034,.018),'#120804','head',R=R);m.ball(c+V(.014,.022,.058),(.012,.013,.008),'#ffffff','head',emi=.8)
        m.tube([(s*x,y,z) for x,y,z in((.045,2.092,.332),(.10,2.115,.322),(.165,2.108,.292),(.205,2.088,.262))],[.012,.019,.017,.008],hr,hr,'head',n=6)
    m.tube([(x,1.805+ (x/.09)**2*.028,.300-.45*x*x) for x in np.linspace(-.09,.09,9)],[.005,.010,.012,.013,.013,.013,.012,.010,.005],'#7c2f22','#7c2f22','smile',n=6)
    m.ball(V(0,1.785,.262),(.075,.085,.06),'#5a1010','mouth');m.ball(V(0,1.752,.285),(.048,.034,.045),'#e0616a','mouth')
    m.build()

def quadbones(hz,hy,cz,cy,head,jaw,fx,fz,bx,bz,elb=.58,tail=None):
    t=tail or [(0,hy-.02,hz-.35),(0,hy-.15,hz-.65),(0,hy-.25,hz-.95),(0,hy-.25,hz-1.2)]
    B=[('root',None,(0,0,0)),('hips','root',(0,hy,hz)),('chest','hips',(0,cy,cz)),('head','chest',head),('jaw','head',jaw)]
    for s,q in((1,'L'),(-1,'R')):B+=[('fu'+q,'chest',(fx*s,cy-.05,fz)),('fl'+q,'fu'+q,((fx+.07)*s,elb,fz-.06)),('ff'+q,'fl'+q,((fx+.07)*s,.16,fz+.04)),('bu'+q,'hips',(bx*s,hy-.05,bz)),('bl'+q,'bu'+q,((bx+.05)*s,.52,bz+.12)),('bf'+q,'bl'+q,((bx+.05)*s,.15,bz-.05))]
    p='hips'
    for i,x in enumerate(t):B.append((f't{i+1}',p,x));p=f't{i+1}'
    return B
def limbs(g,m,cu,cl,cf,ru,rl,bu,bl,pawf=1,shoulder=1):
    for q in'LR':
        b=m.bpos;s=1 if q=='L' else -1
        g.add(ell(b('fu'+q)+V(.02*s,.0,0),(ru*1.05*shoulder,ru*1.35*shoulder,ru*1.2*shoulder)),cu,'fu'+q).add(rc(b('fu'+q),b('fl'+q),ru,ru*.78),cu,'fu'+q).add(rc(b('fl'+q),b('ff'+q)+V(0,.06,0),rl,rl*.86),cl,'fl'+q)
        f=b('ff'+q);g.add(ell((f[0],.11,f[2]+.08),(rl*1.05*pawf,.115,rl*1.35*pawf)),cf,'ff'+q)
        g.add(ell(b('bu'+q)+V(.02*s,-.08,.03),(bu*1.0,bu*1.5,bu*1.35)),cu,'bu'+q).add(rc(b('bu'+q)+V(0,-.05,0),b('bl'+q),bu*.95,bl*1.05),cu,'bu'+q).add(rc(b('bl'+q),b('bf'+q)+V(0,.05,0),bl,bl*.8),cl,'bl'+q)
        f2=b('bf'+q);g.add(ell((f2[0],.10,f2[2]+.10),(bl*1.05*pawf,.10,bl*1.5*pawf)),cf,'bf'+q)
        for j in(-1,0,1):
            for F,bn,rr in((f,'ff'+q,rl*pawf),(f2,'bf'+q,bl*pawf)):
                z=F[2]+(.08 if bn[0]=='f' else .10)+rr*1.0;x=F[0]+j*rr*.62;g.add(ell((x,.075,z),(rr*.36,.078,rr*.55)),cf,bn,k=.03);m.claw.append(((x,.085,z+rr*.38),(x+j*.02,.015,z+rr*.38+.17),bn))
def eyes(m,x,y,z,col,r=.062,tilt=.45,pup='#1a0500',yaw=.5,brow=None,br=.05):
    for s in(1,-1):
        R=rot(0,yaw*s,-tilt*s*-1);c=V(x*s,y,z);m.ball(c,(r*1.35,r*.85,r*.7),col,'head',emi=1,R=R);d=R@V(0,0,1);m.ball(c+d*r*.52,(r*.28,r*.70,r*.3),pup,'head',R=R,n=8)
        if brow:m.tube([c+R@V(-r*1.9*1,r*.75,r*.35),c+R@V(0,r*1.05,r*.65),c+R@V(r*2.0,r*.8,r*.05)],[br*.55,br,br*.45],brow,brow,'head',n=7)
def teeth(m,xs,y,z,h,bone,up,col='#fff3d6',r=.028,zf=lambda x:0):
    for x,k in xs:m.spike((x,y,z+zf(x)),(x*1.02,y+(h*k if up else -h*k),z+zf(x)+.02),r*(.7+.5*k),col,'#ffffff',bone,n=5,m=3)

def purple():
    m=Model('purple',quadbones(-.62,1.02,.28,1.22,(0,1.52,.72),(0,1.36,.92),.50,.42,.36,-.70,elb=.62,tail=[(0,1.0,-1.0),(0,.9,-1.2),(0,.8,-1.4),(0,.7,-1.55)]));m.claw=[]
    c1,c2,c3='#9348bf','#6c2f9a','#b06ad4'
    def pat(p,n,c,e):
        t=snoise(p,9,1);v,ed=voro(p,5.5,2);c=c*(1+.13*t[:,None]);c=c*(1-.28*np.clip(1-ed*5,0,1))[:,None];belly=np.clip(-n[:,1]*.9-.1,0,1)[:,None];return c*(1-.35*belly)+hexc('#b98bc9')*.35*belly,e
    g=m.group(k=.16,tris=8200,res=.034,cs=.06,bs=.09,nz=.012,nf=13,pat=pat)
    g.add(ell((0,1.22,.22),(.56,.50,.55)),c1,'chest').add(ell((0,1.52,.02),(.42,.30,.42)),c2,'chest').add(ell((0,1.02,-.55),(.42,.40,.48)),c1,'hips').add(ell((0,1.05,-.15),(.44,.40,.45)),c1,'hips')
    g.sym(lambda s:ell((.22*s,1.18,.62),(.24,.20,.17)),c3,'chest',k=.06)
    limbs(g,m,c1,c1,c2,.27,.24,.23,.17,pawf=1.12,shoulder=1.12)
    g.add(rc((0,1.45,.45),(0,1.52,.72),.30,.27),c1,'head').add(ell((0,1.60,.82),(.27,.25,.27)),c1,'head').add(ell((0,1.50,1.06),(.19,.125,.20)),c3,'head',k=.09).add(ell((0,1.575,1.19),(.085,.05,.06)),'#3a1455','head',k=.03).sym(lambda s:ell((.14*s,1.70,.98),(.10,.05,.09)),c2,'head',k=.05)
    g.add(rc((0,1.0,-.95),(0,.78,-1.42),.10,.05),c2,'t1')
    j=m.group(k=.07,tris=900,res=.025,pat=pat);j.add(ell((0,1.33,1.02),(.175,.075,.20)),c2,'jaw').add(rc((0,1.36,.80),(0,1.33,.98),.13,.11),c2,'jaw')
    mo=m.group(k=.0,tris=250,res=.03);mo.add(ell((0,1.415,1.02),(.145,.05,.17)),'#7a1020','jaw')
    teeth(m,[(-.13,1.6),(-.07,.8),(0,.7),(.07,.8),(.13,1.6)],1.42,1.17,.10,'head',False,zf=lambda x:-abs(x)*.5);teeth(m,[(-.14,2.1),(-.05,.8),(.05,.8),(.14,2.1)],1.37,1.13,.10,'jaw',True,r=.034,zf=lambda x:-abs(x)*.4)
    eyes(m,.125,1.66,1.035,'#ffb020',.052,brow=c2,br=.06)
    for s in(1,-1):
        a=np.linspace(0,1,22);pts=[]
        for t in a:
            th=1.35+4.9*t;R=.29*(1-.38*t);pts.append((s*(.18+.36*np.sin(t*1.75)),1.72+R*np.sin(th),.74+R*np.cos(th)))
        m.tube(pts,[.135*(1-t)**.65+.012 for t in a],'#a86a1e','#ffdf80','head',n=9,ring=.22)
        m.spike((.24*s,1.62,.70),(.50*s,1.56,.66),.07,c2,c3,'head',flat=.5)
        f=m.bpos('fl'+('L' if s>0 else 'R'));g=m.group(k=.0,tris=700,res=.03);q='fl'+('L' if s>0 else 'R');g.add(rc((f[0],.52,f[2]+.03),(f[0],.36,f[2]+.06),.275,.265),'#8c5a26',q);g.add(rc((f[0],.545,f[2]+.03),(f[0],.53,f[2]+.03),.295,.295),'#f0b840',q).add(rc((f[0],.35,f[2]+.06),(f[0],.335,f[2]+.06),.285,.285),'#f0b840',q)
        for k in range(5):a=-.9+k*.45;m.spike((f[0]+.26*np.sin(a),.45,f[2]+.05+.26*np.cos(a)),(f[0]+.36*np.sin(a),.46,f[2]+.05+.36*np.cos(a)),.045,'#f0b840','#fff0b0',q)
    r=np.random.default_rng(5)
    for i in range(46):
        u=r.uniform(-.7,.55);x=r.normal(0,.17);y=1.74-.55*x*x-.42*max(0,-u)**1.1;b='chest' if u>-.2 else 'hips';m.spike((x,y-.05,u),(x*1.5,y+r.uniform(.10,.2),u-r.uniform(.14,.26)),.06,c2,'#b06ad8',b,n=4,m=3)
    for i in range(12):
        x=(i-5.5)*.028;m.spike((x,1.30,1.05-abs(x)*.5),(x*1.3,1.30-r.uniform(.16,.27),1.10),.035,c2,'#d9b8ea','jaw',n=4,m=3)
    for a,b,q in m.claw:m.spike(a,b,.045,'#d8c8b0','#fffbe8',q,n=5,m=3,bend=(0,.02,0))
    m.build()

def dragon():
    T=[(0,.96,-.92),(0,.72,-1.22),(.0,.46,-1.50),(0,.28,-1.80)]
    m=Model('dragon',quadbones(-.60,1.0,.25,1.12,(0,1.48,.70),(0,1.40,.86),.36,.36,.36,-.62,elb=.56,tail=T));m.claw=[]
    c1,c2,c3,bl='#4fb044','#2a8040','#7fd054','#f0d47c'
    def pat(p,n,c,e):
        v,ed=voro(p,8.5,4);t=snoise(p,6,3);c=c*(1+.10*t[:,None])*(1-.42*np.clip(1-ed*5.5,0,1)+.14*np.clip(.5-v,0,1))[:,None]
        be=np.clip((-n[:,1]*.7+n[:,2]*.55-.28)*3,0,1)*(np.abs(p[:,0])<.26)*(p[:,1]>.55)*(p[:,2]<.86);st=.72+.28*(np.sin(p[:,1]*42+p[:,2]*18)>-.4);c=c*(1-be[:,None])+hexc(bl)*st[:,None]*be[:,None]
        bk=np.clip((n[:,1]-.55)*2.2,0,1)*(p[:,1]>.8);c=c*(1-.45*bk[:,None]);return c,e
    g=m.group(k=.14,tris=9000,res=.032,cs=.05,bs=.09,pat=pat)
    g.add(ell((0,1.10,.22),(.40,.42,.46)),c1,'chest').add(ell((0,1.0,-.52),(.37,.38,.46)),c1,'hips').add(ell((0,1.0,-.15),(.38,.36,.42)),c1,'hips')
    limbs(g,m,c1,c1,c2,.20,.15,.22,.135,pawf=1.2)
    g.add(rc((0,1.22,.42),(0,1.46,.66),.25,.20),c1,'chest').add(ell((0,1.55,.78),(.23,.205,.25)),c1,'head').add(rc((0,1.52,.92),(0,1.475,1.28),.155,.115),c1,'head',k=.09).sym(lambda s:ell((.065*s,1.575,1.32),(.05,.045,.055)),c3,'head',k=.03).sym(lambda s:ell((.13*s,1.665,.93),(.085,.05,.12)),c2,'head',k=.04)
    g.add(rc((0,1.0,-.78),T[1],.26,.17),c1,'t1').add(rc(T[1],T[2],.17,.11),c1,'t2').add(rc(T[2],T[3],.11,.075),c1,'t3').add(rc(T[3],(0,.27,-2.1),.075,.03),c2,'t4')
    j=m.group(k=.06,tris=900,res=.024,pat=lambda p,n,c,e:(c*(1+.1*snoise(p,14,5))[:,None],e));j.add(rc((0,1.36,.84),(0,1.27,1.22),.125,.085),bl,'jaw')
    mo=m.group(k=.0,tris=300,res=.026);mo.add(rc((0,1.415,.90),(0,1.335,1.22),.10,.075),'#8a1420','jaw')
    m.tube([(0,1.41,1.0),(0,1.385,1.18),(0,1.36,1.34)],[.05,.045,.012],'#e0506a','#ff8aa0','jaw',n=6,flat=.4)
    teeth(m,[(-.11,1.5),(-.085,.9),(-.05,1),(.05,1),(.085,.9),(.11,1.5)],1.42,1.30,.085,'head',False,r=.024,zf=lambda x:-(abs(x)-.05)*3.6);teeth(m,[(-.09,1.5),(-.07,.8),(-.04,1),(.04,1),(.07,.8),(.09,1.5)],1.33,1.25,.08,'jaw',True,r=.022,zf=lambda x:-(abs(x)-.04)*4)
    eyes(m,.155,1.615,.985,'#ffd21f',.052,yaw=.75,brow=c2,br=.05)
    for s in(1,-1):
        a=np.linspace(0,1,9);m.tube([(s*(.13+.14*t),1.68+.42*t-.10*t*t,.72-.52*t-.10*np.sin(t*3)) for t in a],[.075*(1-t)**.75+.008 for t in a],'#b9791f','#ffe48a','head',n=8,ring=.18)
        m.spike((.20*s,1.60,.68),(.42*s,1.68,.42),.055,'#c98a28','#ffe48a','head')
        for i,(y,z,l) in enumerate(((1.50,.66,.24),(1.42,.62,.20))):m.spike((.20*s,y,z),((.20+l)*s,y-.02,z-.22),.05,c2,c3,'head',flat=.45)
    L=[(1.60,.60,'head',.16),(1.56,.44,'chest',.22),(1.54,.24,'chest',.26),(1.48,.03,'chest',.28),(1.40,-.18,'hips',.28),(1.36,-.40,'hips',.26),(1.32,-.62,'hips',.24),(1.18,-.86,'t1',.21),(1.0,-1.08,'t1',.18),(.82,-1.28,'t2',.16),(.62,-1.48,'t2',.14),(.45,-1.68,'t3',.12),(.35,-1.86,'t4',.10)]
    for y,z,b,h in L:m.spike((0,y-.07,z),(0,y+h,z-h*.75),.085,'#2c7a34','#f0d878',b,n=6,m=4,flat=.45,bend=(0,.03,.03))
    for y,z,b,h in L[2:7]:
        for s in(1,-1):m.spike((.16*s,y-.10,z+.05),(.25*s,y+h*.35,z-h*.5),.05,c2,'#d8d070',b,n=5,m=3)
    m.spike((0,.27,-2.05),(0,.36,-2.34),.075,c2,'#f0d878','t4',flat=.3)
    for a,b,q in m.claw:m.spike(a,b,.04,'#c8b070','#fff6d0',q,n=5,m=3,bend=(0,.02,0))
    m.build()

def fire():
    T=[(0,.98,-.98),(0,.82,-1.25),(0,.74,-1.52),(0,.86,-1.78)]
    m=Model('fire',quadbones(-.62,1.02,.28,1.18,(0,1.48,.72),(0,1.36,.90),.46,.40,.38,-.68,elb=.6,tail=T));m.claw=[]
    c1,c2='#3a2a2a','#231818'
    def pat(p,n,c,e):
        v,ed=voro(p,4.3,8);cr=np.clip(1-ed*7.5,0,1)**1.3;zone=np.clip(.45+.8*np.clip(-n[:,1]+.35,0,1)+.35*n[:,2]*(p[:,1]>.7)+.25*snoise(p,3,2),0,1);g=cr*zone
        hot=hexc('#ff5a0a')*(1-g[:,None])+hexc('#ffc840')*g[:,None];c=c*(1+.16*snoise(p,12,1))[:,None];k=np.clip(g*1.7,0,1)[:,None];return c*(1-k)+hot*k,np.clip(g*1.8,0,1)
    g=m.group(k=.14,tris=9000,res=.033,cs=.05,bs=.09,nz=.012,nf=12,pat=pat)
    g.add(ell((0,1.18,.22),(.50,.47,.52)),c1,'chest').add(ell((0,1.42,.02),(.40,.28,.42)),c2,'chest').add(ell((0,1.03,-.55),(.42,.40,.46)),c1,'hips').add(ell((0,1.04,-.15),(.44,.40,.44)),c1,'hips').sym(lambda s:ell((.19*s,1.12,.62),(.20,.18,.15)),c1,'chest',k=.05)
    limbs(g,m,c1,c1,c2,.24,.20,.23,.165,pawf=1.12,shoulder=1.1)
    g.add(rc((0,1.38,.42),(0,1.50,.70),.27,.24),c1,'head').add(ell((0,1.56,.80),(.255,.225,.26)),c1,'head').add(rc((0,1.50,.92),(0,1.47,1.16),.17,.14),c1,'head',k=.08).sym(lambda s:ell((.135*s,1.68,.96),(.10,.05,.11)),c2,'head',k=.04)
    g.add(rc((0,1.0,-.85),T[1],.20,.14),c1,'t1').add(rc(T[1],T[2],.14,.10),c1,'t2').add(rc(T[2],T[3],.10,.07),c1,'t3')
    j=m.group(k=.06,tris=900,res=.025,pat=pat);j.add(rc((0,1.33,.82),(0,1.29,1.10),.145,.115),c2,'jaw')
    mo=m.group(k=.0,tris=300,res=.03);mo.add(rc((0,1.41,.88),(0,1.375,1.12),.125,.105),'#ff6a10','jaw',emi=1)
    teeth(m,[(-.13,1.7),(-.08,.9),(-.03,.9),(.03,.9),(.08,.9),(.13,1.7)],1.41,1.23,.10,'head',False,r=.03,zf=lambda x:-abs(x)*.8);teeth(m,[(-.12,1.6),(-.05,.9),(.05,.9),(.12,1.6)],1.35,1.16,.10,'jaw',True,r=.03,zf=lambda x:-abs(x)*.6)
    eyes(m,.14,1.625,1.0,'#ffd040',.055,brow=c2,br=.065)
    for s in(1,-1):
        a=np.linspace(0,1,12);m.tube([(s*(.17+.24*np.sin(t*2.1)),1.68+.52*t,.72-.16*np.sin(t*2.6)+.10*t*t) for t in a],[.10*(1-t)**.7+.008 for t in a],'#d04a08','#ffd050','head',n=9,ring=.10,emi=.55)
        for y,z,l in((1.56,.68,.26),(1.44,.62,.22)):m.spike((.22*s,y,z),((.22+l)*s,y+.06,z-.2),.06,c2,'#ff7a20','head',flat=.5)
        for i,(x,y,z) in enumerate(((.42,1.42,.42),(.46,1.36,.20),(.44,1.34,-.02))):m.spike((x*s,y-.06,z),((x+.17)*s,y+.22,z-.14),.10,c2,'#e8601a','chest',n=6,m=4,flat=.6)
        for i,(x,y,z) in enumerate(((.36,1.24,-.45),(.36,1.2,-.68))):m.spike((x*s,y-.06,z),((x+.13)*s,y+.18,z-.14),.09,c2,'#e8601a','hips',n=6,m=4,flat=.6)
    for y,z,b,h in((1.72,.62,'head',.2),(1.66,.38,'chest',.28),(1.66,.14,'chest',.32),(1.60,-.10,'chest',.32),(1.44,-.34,'hips',.30),(1.38,-.58,'hips',.28),(1.24,-.84,'t1',.22),(1.0,-1.10,'t1',.18),(.90,-1.34,'t2',.15)):m.spike((0,y-.08,z),(0,y+h,z-h*.7),.11,c2,'#ff6a14',b,n=6,m=5,flat=.5)
    for i in range(9):
        a=i/9*6.28;m.spike((.05*np.cos(a),.90,-1.80+.05*np.sin(a)),(.16*np.cos(a),1.22+.12*np.sin(i*2.3),-1.98+.14*np.sin(a)),.085,'#ff5a08','#ffe070','t4',emi=1,n=5,m=4,bend=(.05*np.cos(a),0,-.05))
    for a,b,q in m.claw:m.spike(a,b,.045,'#e06a20','#ffcf70',q,n=5,m=3,bend=(0,.02,0),emi=.4)
    m.build()

def blue():
    T=[(0,.92,-.92),(0,.80,-1.25),(0,.72,-1.55),(0,.80,-1.85)]
    m=Model('blue',quadbones(-.62,.98,.25,1.06,(0,1.34,.74),(0,1.24,.92),.30,.34,.30,-.64,elb=.54,tail=T));m.claw=[]
    c1,c2,c3='#3f9ade','#2468a8','#8cd0f4'
    def pat(p,n,c,e):
        v,ed=voro(p,7,14);t=snoise(p,7,9);c=c*(1+.12*t[:,None])*(1-.30*np.clip(1-ed*5,0,1))[:,None];gl=np.clip(snoise(p,8,3)-1.05,0,1)[:,None]*(p[:,1]>.5)[:,None];c=c*(1-gl)+hexc('#e0b85a')*gl
        be=np.clip(-n[:,1]*.9+n[:,2]*.3-.2,0,1)[:,None]*(p[:,1]>.5)[:,None];return c*(1-.5*be)+hexc('#9ad4f0')*.5*be,e
    g=m.group(k=.12,tris=8600,res=.031,cs=.05,bs=.08,pat=pat)
    g.add(ell((0,1.05,.20),(.33,.36,.44)),c1,'chest').add(ell((0,.98,-.55),(.30,.31,.40)),c1,'hips').add(ell((0,1.0,-.18),(.30,.28,.42)),c1,'hips')
    limbs(g,m,c1,c1,c2,.17,.125,.185,.115,pawf=1.3)
    g.add(rc((0,1.14,.42),(0,1.32,.70),.22,.18),c1,'chest').add(ell((0,1.42,.80),(.205,.18,.23)),c1,'head').add(rc((0,1.385,.94),(0,1.345,1.28),.125,.085),c1,'head',k=.08).add(ell((0,1.385,1.37),(.055,.042,.04)),'#0d2338','head',k=.02).sym(lambda s:ell((.11*s,1.52,.94),(.075,.04,.10)),c2,'head',k=.04)
    g.add(rc((0,.95,-.80),T[1],.17,.13),c1,'t1').add(rc(T[1],T[2],.13,.09),c1,'t2').add(rc(T[2],T[3],.09,.05),c2,'t3').add(rc(T[3],(0,.92,-2.05),.05,.02),c2,'t4')
    j=m.group(k=.05,tris=800,res=.023,pat=pat);j.add(rc((0,1.225,.88),(0,1.15,1.20),.10,.065),c2,'jaw')
    mo=m.group(k=.0,tris=250,res=.025);mo.add(rc((0,1.285,.94),(0,1.215,1.20),.08,.055),'#8a1630','jaw')
    m.tube([(0,1.28,1.0),(0,1.255,1.16),(0,1.21,1.30)],[.045,.04,.012],'#e0506a','#ff8aa0','jaw',n=6,flat=.4)
    teeth(m,[(-.085,1.6),(-.065,.8),(-.035,1),(.035,1),(.065,.8),(.085,1.6)],1.295,1.29,.08,'head',False,r=.021,zf=lambda x:-(abs(x)-.035)*3.4);teeth(m,[(-.065,1.5),(-.03,1),(.03,1),(.065,1.5)],1.205,1.22,.075,'jaw',True,r=.02,zf=lambda x:-(abs(x)-.03)*3)
    eyes(m,.125,1.475,.985,'#eaffff',.05,yaw=.7,brow=c2,br=.045,pup='#063050')
    r=np.random.default_rng(8)
    for s in(1,-1):
        m.spike((.13*s,1.52,.72),(.25*s,1.86,.52),.085,c1,'#dff4ff','head',flat=.45)
        for i in range(7):t=i/6;m.spike((.17*s,1.44-.16*t,.66-.10*t),((.38+.05*np.sin(i*2))*s,1.52-.22*t,.34-.08*t),.05,c1,'#ffffff','head',n=5,m=4)
    for i in range(44):
        t=i/43;z=.74-1.62*t;y=(1.52-.14*t if z>.35 else 1.36-.12*(.35-z)) ;b='head' if z>.6 else 'chest' if z>-.15 else 'hips' if z>-.75 else 't1';x=r.uniform(-.13,.13);h=(.34+.14*np.sin(t*3.1))*r.uniform(.75,1.1)*(1-.35*t);m.spike((x*.8,y-.07,z),(x*2.3,y+h,z-h*.75),.05,'#3f98d8','#f4fcff',b,n=5,m=4,bend=(0,.03,0))
    for i,(z,y,b) in enumerate(((-1.02,1.0,'t1'),(-1.2,.94,'t1'),(-1.38,.87,'t2'),(-1.55,.82,'t2'),(-1.72,.82,'t3'),(-1.9,.88,'t4'))):m.spike((0,y-.05,z),(0,y+.22,z-.16),.045,'#3f98d8','#f4fcff',b,n=5,m=3)
    for k in range(5):m.spike((0,.90,-2.0),((k-2)*.06,1.0+.04*k%.1,-2.28),.035,'#3f98d8','#f4fcff','t4',n=5,m=3)
    for a,b,q in m.claw:m.spike(a,b,.036,'#e8f0f4','#ffffff',q,n=5,m=3,bend=(0,.02,0))
    m.build()
w=sys.argv[1:] or ['hero','purple','dragon','fire','blue']
for n in w:globals()[n]()
