"""Reprojection des squelettes de capture sur les axes du marin. Python et NumPy,
uniquement pour la régénération des courbes. Les GLB restent hors du jeu."""
from pathlib import Path
import numpy as np
import struct,json,sys,hashlib
root=Path(__file__).resolve().parents[1]
def matrix(q):
    x,y,z,w=q.T
    return np.stack([1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w),2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-w*x),2*(x*z-w*y),2*(y*z+w*x),1-2*(x*x+y*y)],axis=1).reshape(-1,3,3)
def read(file):
    b=file.read_bytes()
    assert b[:4]==b'glTF'
    n=struct.unpack_from('<I',b,12)[0]
    doc=json.loads(b[20:20+n])
    def at(i):
        a=doc['accessors'][i]
        assert a['componentType']==5126
        v=doc['bufferViews'][a['bufferView']]
        cols={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']]
        offset=n+28+v.get('byteOffset',0)+a.get('byteOffset',0)
        return np.ndarray((a['count'],cols),'<f4',b,offset,(v.get('byteStride',cols*4),4)).astype(float)
    locals={}
    anim=doc['animations'][0]
    for ch in anim['channels']:
        target=ch['target']
        s=anim['samplers'][ch['sampler']]
        arr=at(s['output'])
        assert np.allclose(np.diff(at(s['input'])[:,0]),1/60,atol=2e-6)
        locals[target['node'],target['path']]=arr
    points={}
    def joint(k,origin,R):
        node=doc['nodes'][k]
        x=locals.get((k,'translation'),node.get('translation',[0,0,0]))
        y=locals.get((k,'rotation'),np.array([node.get('rotation',[0,0,0,1])]))
        p=origin+(R@np.asarray(x)[...,None])[...,0]
        M=R@matrix(y)
        points[node['name']]=p
        for child in node.get('children',[]):joint(child,p,M)
    joint(0,np.zeros(3),np.eye(3))
    return points
norm=lambda v:np.linalg.norm(v,axis=-1)
unit=lambda v:v/norm(v)[...,None]
def frame(d,a=0,b=None):
    right=(d['rfemur']-d['lfemur'])[a:b].mean(axis=0)
    right[1]=0
    right=unit(right)
    up=np.array([0,1,0])
    forward=np.cross(up,right)
    return {k:v@np.stack([right,up,forward],axis=1) for k,v in d.items()}
# Deux appuis consécutifs du même pied. La jambe droite passe devant la
# première. Les courbes de prise et de pivot sont lues une seule fois.
manifest=json.loads((root/'world/sources/captures-cmu.json').read_text())
clips={v['canal']:(k,v['premiere'],v['derniere']) for k,v in manifest.items()}
swimming={'breast','crawl'}
actions={'jump','leap','spade','net','sieve','mallet','basket','jar'}|swimming
def performance(name,v,spine,hip,shoulder):
    # Le repère du marin regarde vers -Z. Conserver les directions des os
    # pour adapter les longueurs au modèle sans dilater les articulations.
    water=name in swimming
    r=v['root']
    head=v['head']-v['lowerneck']
    def angle(x,y):
        a=np.unwrap(np.arctan2(x,y))
        return a-2*np.pi*np.round(a.mean()/(2*np.pi))
    def bank(axis):
        a=angle(axis[:,1],axis[:,0])
        return a-a.mean() if water else a
    def yaw(axis):return angle(axis[:,2],axis[:,0])
    def drift(x):return x-np.linspace(x[0],x[-1],len(x))
    def vec(x):return list((unit(x)*np.array([1,1,-1])).T)
    y=r[:,1]
    wr=v['rwrist'][:,1]-y
    strength=(wr-wr.min())/max(.01,np.ptp(wr))
    data=[y-y.mean() if water else y,angle(-spine[:,2],spine[:,1]),yaw(shoulder),bank(shoulder),
          yaw(hip),bank(hip),angle(-head[:,2],head[:,1]),angle(-head[:,0],np.hypot(head[:,1],head[:,2])),
          angle(-spine[:,0],np.hypot(spine[:,1],spine[:,2])),drift(r[:,0]),strength,drift(r[:,2])]
    for k in ('r','l'):
        toe=v[k+'toes']-v[k+'foot']
        pitch=angle(toe[:,1],toe[:,2])
        if water:pitch=pitch-2*np.pi*round((pitch.mean()+2.6)/(2*np.pi))+.29
        else:pitch+=.34
        data.extend([*vec(v[k+'radius']-v[k+'humerus']),*vec(v[k+'wrist']-v[k+'radius']),
                     *vec(v[k+'tibia']-v[k+'femur']),*vec(v[k+'foot']-v[k+'tibia']),pitch,
                     *vec(v[k+'fingers']-v[k+'wrist'])])
    return data
def sample(name,d,a,b):
    v=frame(d,a,b)
    # Repère du déplacement, enlever la progression et les pentes
    # de la piste d'enregistrement sans enlever les oscillations du bassin.
    v={k:x[a:b+1] for k,x in v.items()}
    f=np.linspace(0,1,b-a+1)
    def drift(x):
        return x-(x[0]+(x[-1]-x[0])*f)
    def center(x):
        return x-np.mean(x)
    def yaw(x):
        return np.unwrap(np.arctan2(x[:,2],x[:,0]))
    def roll(x):
        return np.arcsin(unit(x)[:,1])
    def angle(x,y):
        return np.arccos(np.clip(np.sum(unit(x)*unit(y),axis=1),-1,1))
    hip=v['rfemur']-v['lfemur']
    shoulder=v['rhumerus']-v['lhumerus']
    spine=v['lowerneck']-v['root']
    r=v['root']
    if name in actions:
        data=performance(name,v,spine,hip,shoulder)
    elif name=='pickup':
        # Mesures indépendantes du poignet, du bassin et de la colonne.
        u=v['rwrist'][:,1]
        data=[r[:,1].max()-r[:,1],np.arctan2(spine[:,2],spine[:,1]),
              u,v['lwrist'][:,1],r[:,2]-r[0,2],center(yaw(shoulder))]
    elif name=='pivot':
        data=[yaw(hip)-yaw(hip)[0],yaw(shoulder)-yaw(shoulder)[0],
              v['rfoot'][:,1]-min(v['rfoot'][:,1]),v['lfoot'][:,1]-min(v['lfoot'][:,1]),drift(r[:,1])]
    else:
        data=[center(drift(r[:,0])),center(drift(r[:,1])),center(yaw(hip)),center(roll(hip)),
              center(yaw(shoulder)),center(roll(shoulder)),center(np.arctan2(spine[:,2],spine[:,1])),
              center(np.arctan2(spine[:,0],spine[:,1]))]
        for j in ('r','l'):
            ankle=v[j+'foot']
            foot=v[j+'toes']-ankle
            arm=v[j+'radius']-v[j+'humerus']
            forearm=v[j+'wrist']-v[j+'radius']
            h=ankle[:,1]-f*(r[-1,1]-r[0,1])
            # La pointe peut dépasser la verticale au retour de course.
            pitch=np.unwrap(np.arctan2(foot[:,1],foot[:,2]))
            pitch-=np.median(pitch[h<=np.quantile(h,.19)])
            data.extend([center((ankle-r)[:,0]),(ankle-r)[:,2],np.maximum(0,h-np.quantile(h,.12)),pitch,
                         np.arctan2(arm[:,2],-arm[:,1]),np.arcsin(unit(arm)[:,0]),angle(arm,forearm),
                         np.arcsin(unit(forearm)[:,0])])
    x=np.array(data).T
    # Raccord de position et de tangente par filtrage circulaire. Les
    # courbes de transition conservent leurs deux extrémités distinctes.
    loop=name not in {'pickup','pivot'}|actions or name in swimming
    if loop:
        x=x[:-1]
        for _ in range(2 if name!='idle' else 5):
            x=.5*x+.25*(np.roll(x,1,axis=0)+np.roll(x,-1,axis=0))
        x=np.vstack([x,x[0]])
    else:
        for _ in range(2):x[1:-1]=.5*x[1:-1]+.25*(x[2:]+x[:-2])
    u=np.linspace(0,1,48,endpoint=not loop)
    samples=np.stack([np.interp(u,f,col) for col in x.T],axis=1)
    return np.rint(samples*1000).astype(int).tolist()
if __name__=='__main__':
    directory=Path(sys.argv[1])
    files=manifest
    bank={}
    for name,(id,a,b) in clips.items():
        path=directory/(id+'.glb')
        if not path.exists():path=directory/Path(files[id]['source']).name
        if hashlib.sha256(path.read_bytes()).hexdigest()!=files[id]['sha256']:raise ValueError(id)
        bank[name]=sample(name,read(path),a,b)
    destination=root/'world/generators/captures.js'
    with destination.open('w') as js:
        js.write('/* CMU Graphics Lab, NSF EIA-0196217 · CodePawl · voir docs/MOUVEMENTS.md.\n   Courbes dérivées, mètres et radians × 1000. Régénérer avec tools/mouvements.py. */\nDesert.captures={\n')
        for name,rows in bank.items():
            js.write(' '+name+':[\n  '+',\n  '.join(json.dumps(row,separators=(',',':')) for row in rows)+'\n ],\n')
        js.write('};\n')
