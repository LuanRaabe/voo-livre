import numpy as np, json, math

V=np.load('/tmp/pombo/V2.npy'); F=np.load('/tmp/pombo/F2.npy')
C=V[F].mean(1)  # face centroids
a,b,c=V[F[:,0]],V[F[:,1]],V[F[:,2]]
N=np.cross(b-a,c-a); N/=np.linalg.norm(N,axis=1,keepdims=True)

# --- regras de segmentação (coords da malha: +x direita, +y cima, +z frente/bico) ---
# cabeça: acima do plano do pescoço (normal ao longo da coluna)
neck_c=np.array([0.0,0.23,0.46]); neck_n=np.array([0.0,0.85,0.53]); neck_n/=np.linalg.norm(neck_n)
head_d=(C-neck_c)@neck_n
def is_wing(xthr):
    return (np.abs(C[:,0])>xthr)&(C[:,2]<0.46)&(C[:,1]>-0.40)
def is_head(dthr):
    return (head_d>dthr)&(C[:,2]>0.18)&~is_wing(0.33)
body_c=np.array([0.0,-0.22,0.10]); body_r=np.array([0.42,0.58,0.58])
ell=np.linalg.norm((C-body_c)/body_r,axis=1)
def is_tail(zthr,ythr):
    return (C[:,2]<zthr)&(C[:,1]<ythr)&(ell>1.02)
def is_leg(ythr):
    return (C[:,1]<ythr)&(C[:,2]>-0.04)&(np.abs(C[:,0])<0.30)

# núcleo de cada parte (exclusivo) e saia de sobreposição (duplicada na parte móvel)
core={}
core['wingR']=is_wing(0.34)&(C[:,0]>0)
core['wingL']=is_wing(0.34)&(C[:,0]<0)
core['head']=is_head(0.0)&~core['wingR']&~core['wingL']
core['tail']=is_tail(-0.20,-0.40)&~core['head']
core['legR']=is_leg(-0.665)&(C[:,0]>=0)
core['legL']=is_leg(-0.665)&(C[:,0]<0)
taken=np.zeros(len(F),bool)
for k in core: taken|=core[k]
core['body']=~taken

skirt={}
skirt['wingR']=np.zeros(len(F),bool)
skirt['wingL']=np.zeros(len(F),bool)
skirt['head']=np.zeros(len(F),bool)
skirt['tail']=(is_tail(-0.12,-0.34))&~core['tail']
skirt['legR']=np.zeros(len(F),bool)
skirt['legL']=np.zeros(len(F),bool)
skirt['body']=np.zeros(len(F),bool)

for k in core:
    print(k,'core',int(core[k].sum()),'skirt',int(skirt[k].sum()))
print('total core',sum(int(core[k].sum()) for k in core))

# --- pintura por face nas cores da referência ---
def hexc(h): return np.array([(h>>16)&255,(h>>8)&255,h&255],float)/255
PAL=dict(
  body=hexc(0x93a7bc), belly=hexc(0xb9c9da), back=hexc(0x7f97b0),
  wing=hexc(0x86a0b8), wingDark=hexc(0x5f7896), bar=hexc(0x35486b),
  head=hexc(0x8ba3ba), neckG=hexc(0x10c465), neckP=hexc(0x6a3df0), neckT=hexc(0x0e9db0),
  beak=hexc(0xd98aa6), cere=hexc(0xf4f1e8), foot=hexc(0xe02b2b),
  tail=hexc(0x6d86a3), tailTip=hexc(0x33455f),
)
rng=np.random.default_rng(7)
jitter=1+(rng.random(len(F))-0.5)*0.09
colors=np.zeros((len(F),3))
shoulder=np.array([0.30,0.02,0.28])
for i in range(len(F)):
    x,y,z=C[i]; nx,ny,nz=N[i]
    part=[k for k in core if core[k][i]][0]
    if part in ('wingR','wingL'):
        s=np.linalg.norm(np.array([abs(x),y,z])-shoulder)  # distância do ombro
        col=PAL['wing'].copy()
        if s>0.95: col=PAL['wingDark'].copy()            # primárias mais escuras
        if 0.45<s<0.53 or 0.67<s<0.75: col=PAL['bar'].copy()  # duas faixas
        if nz<-0.3: col=col*0.92                          # verso levemente mais escuro
    elif part=='head':
        col=PAL['head'].copy()
        # bico: frente da cabeça, baixo e perto do eixo (cabeça virada p/ -x)
        if z>0.70 and 0.16<y<0.42 and x<-0.14:
            col=PAL['beak'].copy()
            if y>0.34: col=PAL['cere'].copy()             # cera branca na base
    elif part in ('legR','legL'):
        col=PAL['foot'].copy()
    elif part=='tail':
        col=PAL['tail'].copy()
        if z<-0.58: col=PAL['tailTip'].copy()             # faixa terminal
    else:
        col=PAL['body'].copy()
        if nz>0.35 and y<0.05: col=PAL['belly'].copy()    # peito/barriga claros
        if nz<-0.35: col=PAL['back'].copy()               # costas
        # colar iridescente: banda ao redor do pescoço, verde em cima, roxo embaixo
        if -0.14<head_d[i]<0.04 and z>0.30 and abs(x)<0.36 and y>-0.06 and nz>-0.25:
            t=(head_d[i]+0.14)/0.18
            if t>0.62: col=PAL['neckG'].copy()
            elif t>0.38: col=PAL['neckT'].copy()
            else: col=PAL['neckP'].copy()
            # variação iridescente por lado
            if x>0.15 and t<=0.62: col=PAL['neckP'].copy()
            if x<-0.15 and t>0.38: col=PAL['neckG'].copy()
        if y<-0.60 and z>0.0: col=PAL['belly'].copy()     # coxinhas claras
    colors[i]=np.clip(col*jitter[i],0,1)

np.save('/tmp/pombo/colors.npy',colors)
import pickle
pickle.dump({'core':core,'skirt':skirt},open('/tmp/pombo/parts.pkl','wb'))

from render import render
partcol={'body':(150,170,195),'head':(240,180,80),'wingR':(90,200,120),'wingL':(60,160,90),
         'tail':(200,90,200),'legR':(240,70,70),'legL':(180,40,40)}
pc=np.zeros((len(F),3))
for k in core: pc[core[k]]=partcol[k]
render(V,F,pc,views=('front','side','top','persp')).save('/tmp/pombo/parts.png')
render(V,F,colors*255,views=('front','side','top','persp','back')).save('/tmp/pombo/painted.png')
print('ok')
