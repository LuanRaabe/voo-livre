import numpy as np, heapq, time, sys

V=np.load('/tmp/pombo/V.npy'); F=np.load('/tmp/pombo/F.npy').astype(int)
target=int(sys.argv[1]) if len(sys.argv)>1 else 2500
n=len(V)
pos=V.copy()
alive_v=np.ones(n,bool); alive_f=np.ones(len(F),bool)
faces=[list(f) for f in F]
vfaces=[set() for _ in range(n)]
for fi,f in enumerate(faces):
    for v in f: vfaces[v].add(fi)
# quadrics: 4x4 symmetric stored as 10 coeffs
def qadd(a,b): return a+b
Q=np.zeros((n,10))
for f in faces:
    a,b,c=[V[i] for i in f]
    nrm=np.cross(b-a,c-a); ln=np.linalg.norm(nrm)
    if ln==0: continue
    nrm/=ln; d=-nrm@a
    p=np.array([nrm[0],nrm[1],nrm[2],d])
    M=np.outer(p,p)
    q=np.array([M[0,0],M[0,1],M[0,2],M[0,3],M[1,1],M[1,2],M[1,3],M[2,2],M[2,3],M[3,3]])
    for v in f: Q[v]+=q

def qcost(q,p):
    x,y,z=p
    return (q[0]*x*x+2*q[1]*x*y+2*q[2]*x*z+2*q[3]*x+q[4]*y*y+2*q[5]*y*z+2*q[6]*y+q[7]*z*z+2*q[8]*z+q[9])

def optimal(q,a,b):
    A=np.array([[q[0],q[1],q[2]],[q[1],q[4],q[5]],[q[2],q[5],q[7]]])
    rhs=-np.array([q[3],q[6],q[8]])
    try:
        p=np.linalg.solve(A,rhs)
        if not np.all(np.isfinite(p)): raise np.linalg.LinAlgError
        # clamp: if far from segment, use best of endpoints/midpoint
        if np.linalg.norm(p-(a+b)/2)>np.linalg.norm(b-a)*1.5:
            cand=[a,b,(a+b)/2]
            return min(cand,key=lambda c:qcost(q,c))
        return p
    except np.linalg.LinAlgError:
        cand=[a,b,(a+b)/2]
        return min(cand,key=lambda c:qcost(q,c))

version=np.zeros(n,int)
heap=[]
def push(u,v):
    if u==v or not alive_v[u] or not alive_v[v]: return
    if u>v: u,v=v,u
    q=Q[u]+Q[v]
    p=optimal(q,pos[u],pos[v])
    c=qcost(q,p)
    heapq.heappush(heap,(c,u,v,version[u],version[v],p))

edges=set()
for f in faces:
    for i in range(3):
        u,v=f[i],f[(i+1)%3]
        edges.add((min(u,v),max(u,v)))
for u,v in edges: push(u,v)

def neighbors(v):
    nb=set()
    for fi in vfaces[v]:
        if alive_f[fi]:
            for w in faces[fi]:
                if w!=v: nb.add(w)
    return nb

def face_normal(f,override=None):
    pts=[]
    for v in f:
        pts.append(override[1] if override and v==override[0] else pos[v])
    nrm=np.cross(pts[1]-pts[0],pts[2]-pts[0])
    ln=np.linalg.norm(nrm)
    return nrm/ln if ln>0 else nrm

nf=len(F); t0=time.time(); collapses=0; rejected=0
while nf>target and heap:
    c,u,v,vu,vv,p=heapq.heappop(heap)
    if not alive_v[u] or not alive_v[v]: continue
    if vu!=version[u] or vv!=version[v]: continue
    # link condition: common neighbors must be exactly the edge's opposite verts
    nu,nv=neighbors(u),neighbors(v)
    opp=set()
    shared=[fi for fi in vfaces[u] if fi in vfaces[v] and alive_f[fi]]
    for fi in shared:
        for w in faces[fi]:
            if w!=u and w!=v: opp.add(w)
    if (nu&nv)!=opp:
        rejected+=1; continue
    # flip check: faces around u/v not containing both must keep orientation
    bad=False
    for w in (u,v):
        for fi in vfaces[w]:
            if not alive_f[fi] or fi in shared: continue
            f=faces[fi]
            n0=face_normal(f)
            f2=[u if x==v else x for x in f]
            n1=face_normal(f2,override=(u,p))
            if np.linalg.norm(n1)==0 or n0@n1<0.05:
                bad=True; break
        if bad: break
    if bad:
        rejected+=1; continue
    # collapse v into u at p
    pos[u]=p; Q[u]=Q[u]+Q[v]; alive_v[v]=False
    version[u]+=1; version[v]+=1
    for fi in list(vfaces[v]):
        if not alive_f[fi]: continue
        if fi in shared:
            alive_f[fi]=False; nf-=1
            for w in faces[fi]: vfaces[w].discard(fi)
        else:
            faces[fi]=[u if x==v else x for x in faces[fi]]
            vfaces[u].add(fi)
    vfaces[v]=set()
    collapses+=1
    for w in neighbors(u): push(u,w)

print(f"faces {nf} verts {alive_v.sum()} collapses {collapses} rejected {rejected} time {time.time()-t0:.1f}s")
remap=-np.ones(n,int); remap[alive_v]=np.arange(alive_v.sum())
V2=pos[alive_v]
F2=np.array([remap[f] for fi,f in enumerate(faces) if alive_f[fi]])
# drop degenerate
a,b,c=V2[F2[:,0]],V2[F2[:,1]],V2[F2[:,2]]
area=np.linalg.norm(np.cross(b-a,c-a),axis=1)
F2=F2[area>1e-9]
print('final',V2.shape,F2.shape,'bbox min',V2.min(0).round(3),'max',V2.max(0).round(3))
np.save('/tmp/pombo/V2.npy',V2); np.save('/tmp/pombo/F2.npy',F2)
