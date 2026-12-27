"""Galería de prueba E10. La cámara no mira directamente a ningún emisor."""
import sys, hashlib, json
from pathlib import Path
import numpy as np
from math import sin,cos,pi,tau
D=Path(__file__).resolve().parent
sys.path.insert(0,str(D))
from escenas import X,Y,Z,plano,caja,texto

def mate(r,g,b): return r,g,b,0,0,0,1
cal=mate(.65,.53,.39)
arena=mate(.52,.39,.255)
tiza=mate(.77,.71,.572)
sombra=mate(.133,.195,.227)
pizarra=mate(.042,.072,.088)
tierra=mate(.551,.117,.046)
verde=mate(.08,.27,.249)
hueso=mate(.712,.695,.598)
suelo=mate(.363,.332,.275)
teja=mate(.354,.133,.079)
cobre=mate(.672,.272,.103)
# Los tonos son reflectancias difusas. No hay metal, mapas ni especular.
camera=(0,1.58,6.65,0,1.395,0,0,1,0,29)
objects=[]
lights=[]

def box(center,size,material,ang=0):
    objects.append(caja(center,size,ang,material))

def quad(a,b,c,d,material):
    v=np.asarray([a,b,c,d])
    n=np.cross(v[1]-v[0],v[2]-v[0])
    n/=np.linalg.norm(n)
    assert abs((v[3]-v[0])@n)<1e-6
    objects.append((np.c_[v,np.tile(n,(4,1))],np.array([[0,1,2],[0,2,3]]),material))

def shell():
    objects.extend([plano([0,0,.5],10.8*X,-12.6*Z,suelo),
        plano([0,4.95,.5],10.8*X,12.6*Z,arena),
        plano([0,2.475,-5.80],10.8*X,4.95*Y,verde),
        plano([-5.4,2.475,.5],-12.6*Z,4.95*Y,teja),
        plano([5.4,2.475,.5],12.6*Z,4.95*Y,sombra)])
    # Estrías del muro de fondo y zócalo, recortados por la luz rasante.
    for i in range(-23,24):
        x=i*.225
        box([x,2.62,-5.717],[.106,4.6,.165],sombra if abs(i)%6 else cobre)
    box([0,.16,-5.666],[10.78,.32,.25],pizarra)
    for s in (-1,1):
        for i in range(-3,4):
            z=i*1.52
            box([s*5.31,2.46,z],[.18,4.92,.17],cal)
        box([s*5.18,.15,0],[.203,.3,11.55],pizarra)
        for j in range(3):
            x=s*(1.021+j*.046)
            objects.append(plano([x,.0004,.34],(.019 if j==1 else .005)*X,-12.2*Z,cobre if j==1 else pizarra))

def column(x,z):
    for bottom,top,w,material in [
        (0,.158,.685,pizarra),(.158,.234,.599,arena),(.234,.294,.512,cobre),
        (.294,.389,.476,cal),(.389,2.008,.416,cal),(2.008,2.068,.468,cobre),
        (2.068,2.181,.55,arena),(2.181,2.283,.683,tiza)]:
        box([x,(top+bottom)/2,z],[w,top-bottom,w],material)
    for sign in (-1,1):
        for j in range(-2,3):
            box([x+.224*sign,1.1985,z+j*.073],[.031,.001+1.615,.025],tiza)
            box([x+j*.073,1.1985,z+.224*sign],[.025,1.616,.031],tiza)

def arch(x,z):
    # Lados de una arcada con dovelas, intradós y fábrica superior.
    edge=.226
    for j in range(19):
        a,b=j*pi/19,(j+1)*pi/19
        mat=arena if j%2==0 else cal
        if j==9: mat=cobre
        def v(d,r,t):
            return np.array([x+d,2.283+r*sin(t),z+r*cos(t)])
        for s in (-1,1):
            d=s*edge
            quad(v(d,.925,a),v(d,1.179,a),v(d,1.179,b),v(d,.925,b),mat) if s<0 else \
                quad(v(d,.925,b),v(d,1.179,b),v(d,1.179,a),v(d,.925,a),mat)
            A,B=v(d,1.179,a),v(d,1.179,b)
            A1,B1=A.copy(),B.copy()
            A1[1]=B1[1]=4.94
            quad(A,B,B1,A1,cal) if s>0 else quad(B,A,A1,B1,cal)
        quad(v(edge,.925,a),v(-edge,.925,a),v(-edge,.925,b),v(edge,.925,b),tiza)
    for side in (-1,1):
        box([x,3.6115,z+side*1.192],[2*edge,2.657,.026],cal)

def gallery():
    for s in (-1,1):
        x=s*2.345
        for z in (-4.820,-2.410,0,2.410,4.820): column(x,z)
        for z in (-3.615,-1.205,1.205,3.615): arch(x,z)
    # Patios de luz a distinta distancia del pasillo.
    for j,z in enumerate((-4.08,-1.665,.58,2.96)):
        for i,x in enumerate((-3.9,-1.285,1.285,3.9)):
            w=[.61,.305,.88,.4][(i+j)%4]
            h=[.33,.68,.44,.49][(i*3+j)%4]
            emit=([40.,29.,18.5],[19.1,28.6,39.],[14.,20.,32.],[31.,16.8,7.])[((j*2+i)%4)]
            lights.append((x,4.79,z,w,0,0,0,0,h,*emit))
    for j,z in enumerate((-3.67,-1.19,1.15,3.72)):
        for s in (-1,1):
            power=[1.11,.66,.97,.56][j if s<0 else 3-j]
            emit=np.array([45.,22.,9.] if s<0 else [9.,19.,42.])*power
            # La normal apunta hacia la nave.
            lights.append((s*5.035,1.56+.21*(j%2),z,0,0,s*.422,0,1.431,0,*emit))

def drum(cx,cz,lo,hi,r,mat,count=80):
    p=[];t=[]
    for i in range(count):
        a=tau*i/count
        n=cos(a)*X+sin(a)*Z
        j=i*4; k=(i+1)%count*4
        b=np.array([cx,0,cz])+n*r
        p.extend((np.r_[b+lo*Y,n],np.r_[b+hi*Y,n],np.r_[b+lo*Y,-Y],np.r_[b+hi*Y,Y]))
        t.extend(((j,j+1,k),(k,j+1,k+1),(count*4,j+2,k+2),(count*4+1,k+3,j+3)))
    p.extend(((cx,lo,cz,0,-1,0),(cx,hi,cz,0,1,0)))
    objects.append((np.array(p),np.array(t),mat))

def knot():
    # Nudo de trébol de sección variable, construido con una base tangente periódica.
    n,m=288,36
    a=np.arange(n)*tau/n
    scale=.322
    P=np.c_[np.sin(a)+2*np.sin(2*a),np.cos(a)-2*np.cos(2*a),-np.sin(3*a)]*scale
    P[:,2]*=1.088
    P[:,1]*=-1
    def unit(v): return v/np.linalg.norm(v,axis=-1,keepdims=True)
    T=unit(np.roll(P,-1,axis=0)-np.roll(P,1,axis=0))
    U=unit(np.cross(T,Z))
    V=unit(np.cross(T,U))
    b=np.arange(m)*tau/m
    rad=.147+.021*np.sin(a*3+.73)
    pos=P[:,None,:]+rad[:,None,None]*(np.cos(b)[None,:,None]*U[:,None,:]+np.sin(b)[None,:,None]*V[:,None,:])
    normal=unit(np.cross(np.roll(pos,-1,axis=1)-np.roll(pos,1,axis=1),np.roll(pos,-1,axis=0)-np.roll(pos,1,axis=0)))
    assert np.min(np.sum((pos-P[:,None,:])*normal,axis=2))>.1
    for arr in (pos,normal):
        for ax,ay,theta in ((0,1,.128),(0,2,-.26)):
            ca,sa=cos(theta),sin(theta)
            arr[:,:,ax],arr[:,:,ay]=arr[:,:,ax]*ca-arr[:,:,ay]*sa,arr[:,:,ax]*sa+arr[:,:,ay]*ca
    pos+=np.array([.055,.686-pos[:,:,1].min(),.136])
    v=np.c_[pos.reshape(-1,3),normal.reshape(-1,3)]
    p=np.arange(m*n).reshape(n,m)
    q=np.roll(p,-1,axis=1)
    r=np.roll(p,-1,axis=0)
    s=np.roll(q,-1,axis=0)
    objects.append((v,np.stack([p,q,r,r,q,s],axis=-1).reshape(-1,3),hueso))
    foot=v[np.argmin(v[:,1])]
    assert np.linalg.norm(foot[[0,2]]-[.0,.13])<.804

def exhibit():
    for lo,hi,r,mat in [(0,.106,.875,pizarra),(.106,.146,.847,cobre),(.146,.580,.824,tierra),(.58,.623,.815,pizarra),(.623,.642,.84,cobre),(.642,.686,.864,cal)]:
        drum(0,.13,lo,hi,r,mat)
    knot()

def assemble():
    objects.clear()
    lights.clear()
    shell()
    gallery()
    exhibit()
    # Agrupar por material conserva el orden de inserción y las normales originales.
    grouped={}
    for v,t,mat in objects:
        g=grouped.setdefault(mat,[[],[],0])
        g[0].append(v)
        g[1].append(t+g[2])
        g[2]+=len(v)
    lines=[f'{len(grouped)} {len(lights)}',texto(camera)]
    for light in lights:
        c,u,v,e=np.array(light).reshape(4,3)
        assert np.all(e>0) and np.linalg.norm(np.cross(u,v))>.01 and abs(u@v)<1e-6
        lines.append(texto(light))
    total=0
    for mat,(vs,ts,count) in grouped.items():
        v,t=np.vstack(vs).astype('f4'),np.vstack(ts)
        assert t.min()==0 and t.max()==len(v)-1 and len(v)==count
        assert np.allclose(np.linalg.norm(v[:,3:],axis=-1),1)
        p,q,r=v[t[:,0],:3],v[t[:,1],:3],v[t[:,2],:3]
        assert np.all((np.cross(q-p,r-p)*v[t[:,0],3:]).sum(axis=1)>0)
        lines.append(f'{len(v)} {len(t)} {texto(mat)}')
        lines.extend(texto(f) for f in v)
        lines.extend(' '.join(map(str,f)) for f in t)
        total+=len(t)
    buf=('\n'.join(lines)+'\n').encode('ascii')
    return buf,dict(sha256=hashlib.sha256(buf).hexdigest(),mallas=len(grouped),paneles=len(lights),triangulos=total,
        emisores=len(lights)*2,camara=camera,detalle=[190,41,450,318],arco=[40,39,164,293])

if __name__=='__main__':
    buf,meta=assemble()
    fname=D/'galeria.esc'
    if '--comprobar' in sys.argv:
        assert buf==fname.read_bytes()
        assert json.loads(json.dumps(meta))==json.loads((D/'galeria.json').read_text(encoding='ascii'))
    else:
        fname.write_bytes(buf)
        (D/'galeria.json').write_bytes((json.dumps(meta,indent=2)+'\n').encode('ascii'))
    print(meta)
