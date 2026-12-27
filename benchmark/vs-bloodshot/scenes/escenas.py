"""Produce exactamente la misma geometría para dos ejecutables independientes."""
from __future__ import annotations

import hashlib
import math
from pathlib import Path
import numpy as np

DIR = Path(__file__).resolve().parent
X, Y, Z = np.eye(3)
GRIS = (.62, .62, .62, .65, 0, 0, 1)
LAMPARA = (-.32, 2.92, .48, 1.24, 0, 0, 0, 0, .94, 13, 13, 13)
CAMARA = (0, 1.43, 5.85, 0, 1.43, 0, 0, 1, 0, 33.6)


def texto(datos):
    return ' '.join(format(float(v), '.9g') for v in datos)


def plano(c, u, v, mat=GRIS):
    n = np.cross(u, v)
    n /= np.linalg.norm(n)
    return (np.array([np.r_[c+(i*u+j*v)/2, n] for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]]),
            np.array([[0,1,2],[0,2,3]]), mat)


def caja(c, tam, ang, mat=GRIS):
    c = np.array(c)
    cs,sn = np.cos(ang),np.sin(ang)
    ejes = [tam[0]*(cs*X-sn*Z),tam[1]*Y,tam[2]*(sn*X+cs*Z)]
    caras = []
    for i,w in enumerate(ejes):
        for signo in (1,-1):
            u,v = ejes[(i+1)%3], ejes[(i+2)%3]
            caras.append(plano(c+signo*w/2, signo*u, v, mat))
    return np.vstack([v for v,_,_ in caras]),np.vstack([t+i*4 for i,(_,t,_) in enumerate(caras)]),mat


def esfera(c, radio, mat, pasos=48):
    # Dos polos únicos y anillos completos. El orden de cada triángulo mira hacia fuera.
    n = [Y]
    for j in range(1,pasos//2):
        a = 2*math.pi*j/pasos
        for i in range(pasos):
            b = 2*math.pi*i/pasos
            n.append(np.array([math.cos(b)*math.sin(a),math.cos(a),math.sin(b)*math.sin(a)]))
    n.append(-Y)
    indices = []
    for i in range(pasos):
        sig = (i+1)%pasos
        indices.append([0,1+sig,1+i])
        for a in range(1,len(n)-1-pasos,pasos):
            indices.extend([[a+i,a+sig,a+i+pasos],[a+sig,a+sig+pasos,a+i+pasos]])
        h = len(n)-1-pasos
        indices.append([len(n)-1,h+i,h+sig])
    n = np.asarray(n)
    return np.c_[n*radio+c,n], np.array(indices), mat


def guarda(nombre, objetos, camara=CAMARA, luz=LAMPARA):
    lineas = [str(len(objetos)),texto(camara),texto(luz)]
    total = 0
    for v,t,mat in objetos:
        assert v.shape[1]==6 and t.shape[1]==3 and t.min()>=0 and t.max()<len(v)
        assert np.allclose(np.linalg.norm(v[:,3:],axis=-1),1)
        p,q,r=v[t[:,0],:3],v[t[:,1],:3],v[t[:,2],:3]
        assert np.all((np.cross(q-p,r-p)*v[t[:,0],3:]).sum(axis=1)>0)
        lineas.append(f'{len(v)} {len(t)} {texto(mat)}')
        lineas.extend(texto(f) for f in v)
        lineas.extend(' '.join(map(str,f)) for f in t)
        total += len(t)
    buf=('\n'.join(lineas)+'\n').encode('ascii')
    (DIR / (nombre+'.esc')).write_bytes(buf)
    print(nombre, len(objetos), total, len(buf), hashlib.sha256(buf).hexdigest())


def interior(tipo='sala', f=0, pasos=48):
    # Paredes de albedo conocido y panel único a 8 cm del techo.
    paredes = [
        plano([0,0,.4],5.4*X,-4.8*Z),
        plano([0,3,.4],5.4*X,4.8*Z),
        plano([0,1.5,-2],5.4*X,3*Y),
        plano([-2.7,1.5,.4],-4.8*Z,3*Y,(.67,.102,.056,.55,0,0,1)),
        plano([2.7,1.5,.4],4.8*Z,3*Y,(.056,.39,.45,.55,0,0,1)),
    ]
    cobre = (.93,.57,.37,.21,1,0,1.5)
    vidrio = (1,1,1,.04,0,1,1.5)
    mate = (.65,.65,.65,.55,0,0,1)
    objetos = [caja([-1.38,.965,-.36],[1.04,1.93,1.16],.36),
               caja([1.37,.59,-.84],[1.06,1.18,1.12],-.35),
               esfera([-.018+.24*math.sin(2*math.pi*f/12),.648,.68],.648,
                      {'cristal':vidrio,'metal':cobre}.get(tipo,mate),pasos),
               esfera([1.37,1.64,-.84],.46, cobre if tipo!='sala' else (.37,.49,.61,.55,0,0,1),pasos)]
    return paredes+objetos


def referencia_centro():
    # Radiancia en el origen. Integral de un rectángulo paralelo sobre Lambert 50 %.
    # Centro a 2 m. Panel 1 × 1. Radiancia 12. Cuadratura Gauss-Legendre.
    x,w=np.polynomial.legendre.leggauss(80)
    f = 4/(4+(x[None,:]/2)**2+(x[:,None]/2)**2)**2
    return .5*12/math.pi*np.sum(f*w[None,:]*w[:,None])/4


if __name__ == '__main__':
    guarda('patron', [plano([0,0,0],16*X,-16*Z,(.5,.5,.5,.5,0,0,1))],
           (0,1.5,3, 0,0,0, 0,1,0, 28), (0,2,0, 1,0,0, 0,0,1, 12,12,12))
    print('Radiancia esperada en el centro de patrón',referencia_centro())
    for tipo in ['sala','metal','cristal']:
        guarda(tipo,interior(tipo))
    guarda('densa',interior('metal',pasos=192))
    for i in range(12):
        guarda(f'mov{i:02}',interior(f=i))
