#!/usr/bin/env python3
# Pipeline dos modelos gerados — build 16 (refeito, não remendado).
# Veredito do Luan na build 15: "o ajuste de modelos não ficou bom,
# está bem porco". Diagnóstico: a malha crua do Hunyuan é fofa e
# limpa; o pipeline destruía — simplificação 10.000->2.500 tri
# (asas/rabo/pés virando estilhaço), pintura por face com jitter
# aleatório e manchas (zigzag na gola, roxo picado no corvo),
# saias de junta grandes espetando e flat shading em tudo.
#
# Pipeline novo, igual pras 3 aves (pombo incluso; o pipeline
# separado em tools/pombo-model/ é da build 11 e não é mais usado):
# 1. Simplifica p/ ~6.000 tri (QEM, peso por área, ponto ótimo
#    preso ao segmento — sem vértice espetado; peso área² p/
#    corpo/cabeça não perderem orçamento pro rabo denso) + Taubin
#    leve (tira espinho sem encolher a silhueta).
# 2. Segmenta por regras espaciais (asas |x| além do flanco, cabeça
#    acima do plano do pescoço, rabo fora do elipsoide do corpo,
#    pernas abaixo da barriga; asa em ombro + ponta).
# 3. Espelha a asa mais longa e uma perna pro outro lado: a
#    referência 3/4 vem assimétrica (ponta da asa do corvo 23 cm
#    mais alta de um lado) e em voo isso lia como asa torta.
# 4. Sobreposição de junta mínima (1-2 anéis) + tampa em leque
#    recuada em cada parte: zero arestas de borda, sem gola.
# 5. Pinta POR VÉRTICE com gradientes suaves (smoothstep), sem
#    jitter nem mancha aleatória: gola do pombo vira degradê,
#    faixas da asa e pontas escuras entram e saem suaves.
# Exporta src/birds/<espécie>Data.ts (posições quantizadas, cor
# RGB por vértice e índices por parte em base64, sem fetch/loader).
# Uso: python3 tools/bird-model/build_birds.py [pombo|corvo|gaivota]
import base64, collections, heapq, json, math, os, struct, sys
import numpy as np

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
PARTS = ['body', 'head', 'wingRInner', 'wingROuter', 'wingLInner',
         'wingLOuter', 'tail', 'legR', 'legL']
TARGET_TRIS = 6000

CONFIGS = {
    'pombo': dict(
        glb='referencias/pombo-hunyuan-34.glb', out='src/birds/pigeonData.ts',
        prefix='PIGEON', label='pombo',
        wing_x=0.34, wing_zmax=0.46, wing_ymin=-0.40,
        neck_c=(0.0, 0.23, 0.46), neck_n=(0.0, 0.85, 0.53), head_zmin=0.18,
        body_c=(0.0, -0.22, 0.10), body_r=(0.42, 0.58, 0.58),
        tail_z=-0.34, tail_y=-0.48, tail_ell=1.08,
        leg_y=-0.665, leg_zmin=-0.04, leg_x=0.30,
        shoulder=(0.30, 0.02, 0.28), wing_u=(0.62, 0.78, 0.02), elbow_s=0.52,
        head_pivot=(0.0, 0.23, 0.46), tail_pivot=(0.0, -0.52, -0.22),
        leg_pivot=(0.13, -0.62, 0.16),
        head_center=(-0.065, 0.43, 0.43), beak_tip=(-0.32, 0.32, 0.78),
    ),
    'corvo': dict(
        # Build 19: peso maior em cabeça/corpo e quase nulo no rabo.
        # O rabo em leque do corvo consumia ~36% do orçamento (2.522
        # tri) e deixava cabeça/corpo com 430/1.154 tri.
        weights=dict(head=3.6, body=3.0, tail=0.006), tail_target=1400,
        glb='referencias/corvo-hunyuan-34.glb', out='src/birds/crowData.ts',
        prefix='CROW', label='corvo',
        wing_x=0.34, wing_zmax=0.50, wing_ymin=-0.42,
        neck_c=(0.0, 0.259, 0.477), neck_n=(0.0, 0.85, 0.53), head_zmin=0.15,
        body_c=(0.0, -0.20, 0.05), body_r=(0.42, 0.58, 0.60),
        tail_z=-0.36, tail_y=-0.48, tail_ell=1.10,
        leg_y=-0.60, leg_zmin=-0.05, leg_x=0.30,
        shoulder=(0.30, 0.02, 0.28), wing_u=(0.62, 0.78, 0.02), elbow_s=0.52,
        head_pivot=(0.0, 0.20, 0.44), tail_pivot=(0.0, -0.50, -0.24),
        leg_pivot=(0.13, -0.60, 0.14),
        head_center=(-0.13, 0.46, 0.50), beak_tip=(-0.438, 0.279, 0.876),
    ),
    'gaivota': dict(
        glb='referencias/gaivota-hunyuan-34.glb', out='src/birds/gullData.ts',
        prefix='GULL', label='gaivota',
        wing_x=0.32, wing_zmax=0.48, wing_ymin=-0.35,
        neck_c=(0.0, 0.245, 0.473), neck_n=(0.0, 0.85, 0.53), head_zmin=0.14,
        body_c=(0.0, -0.18, 0.08), body_r=(0.40, 0.54, 0.56),
        tail_z=-0.36, tail_y=-0.46, tail_ell=1.08,
        leg_y=-0.55, leg_zmin=-0.02, leg_x=0.28,
        shoulder=(0.28, 0.0, 0.28), wing_u=(0.60, 0.80, 0.02), elbow_s=0.55,
        head_pivot=(0.0, 0.16, 0.42), tail_pivot=(0.0, -0.44, -0.22),
        leg_pivot=(0.12, -0.55, 0.14),
        head_center=(-0.11, 0.42, 0.48), beak_tip=(-0.438, 0.228, 0.75),
    ),
}

def load_glb(path):
    d = open(path, 'rb').read()
    assert d[:4] == b'glTF'
    ln = struct.unpack('<I', d[12:16])[0]
    js = json.loads(d[20:20 + ln])
    off = 20 + ln
    bln = struct.unpack('<I', d[off:off + 4])[0]
    binbuf = d[off + 8:off + 8 + bln]
    def acc(i):
        a = js['accessors'][i]; bv = js['bufferViews'][a['bufferView']]
        dt = {5126: 'f4', 5123: 'u2', 5125: 'u4', 5121: 'u1'}[a['componentType']]
        ncomp = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        arr = np.frombuffer(binbuf, dtype=dt, count=a['count'] * ncomp,
                            offset=bv.get('byteOffset', 0) + a.get('byteOffset', 0))
        return arr.reshape(-1, ncomp) if ncomp > 1 else arr
    Vs, Fs = [], []
    for m in js['meshes']:
        for p in m['primitives']:
            Vs.append(acc(p['attributes']['POSITION']).astype(float))
            Fs.append(acc(p['indices']).astype(int).reshape(-1, 3))
    V = np.vstack(Vs)
    F = np.vstack([f + sum(len(v) for v in Vs[:i]) for i, f in enumerate(Fs)])
    return V, F

def simplify(V, F, target=TARGET_TRIS, face_weight=None, strict=True, locked=None):
    # Colapso de arestas QEM (link condition + checagem de flip),
    # quadric pesado por área² (a malha crua concentra vértice no
    # rabo/pés; sem o peso, corpo/cabeça colapsam primeiro) e ótimo preso
    # ao segmento da aresta (sem vértice novo espetando pra fora).
    n = len(V); pos = V.copy()
    alive_v = np.ones(n, bool); alive_f = np.ones(len(F), bool)
    faces = [list(f) for f in F]; vfaces = [set() for _ in range(n)]
    for fi, f in enumerate(faces):
        for v in f: vfaces[v].add(fi)
    Q = np.zeros((n, 10))
    for fi, f in enumerate(faces):
        a, b, c = [V[i] for i in f]
        nrm = np.cross(b - a, c - a); ln = np.linalg.norm(nrm)
        if ln == 0: continue
        nrm = nrm / ln; d = -nrm @ a
        p = np.array([nrm[0], nrm[1], nrm[2], d]); M = np.outer(p, p)
        q = np.array([M[0,0], M[0,1], M[0,2], M[0,3], M[1,1],
                      M[1,2], M[1,3], M[2,2], M[2,3], M[3,3]])
        w = face_weight[fi] if face_weight is not None else 1.0
        for v in f: Q[v] += q * ln * ln * w  # área² × importância da região
    def qcost(q, p):
        x, y, z = p
        return (q[0]*x*x + 2*q[1]*x*y + 2*q[2]*x*z + 2*q[3]*x + q[4]*y*y
                + 2*q[5]*y*z + 2*q[6]*y + q[7]*z*z + 2*q[8]*z + q[9])
    def optimal(q, a, b):
        # Melhor ponto SOBRE o segmento a-b (amostra + refino):
        # nunca nasce vértice fora da superfície original.
        ts = np.linspace(0, 1, 9)
        pts = a[None, :] + (b - a)[None, :] * ts[:, None]
        costs = [qcost(q, p) for p in pts]
        i = int(np.argmin(costs))
        lo = ts[max(0, i - 1)]; hi = ts[min(8, i + 1)]
        for _ in range(12):
            m1 = lo + (hi - lo) / 3; m2 = hi - (hi - lo) / 3
            if qcost(q, a + (b - a) * m1) < qcost(q, a + (b - a) * m2): hi = m2
            else: lo = m1
        return a + (b - a) * ((lo + hi) / 2)
    version = np.zeros(n, int); heap = []
    def push(u, v):
        if u == v or not alive_v[u] or not alive_v[v]: return
        if locked is not None and (locked[u] or locked[v]): return
        if u > v: u, v = v, u
        q = Q[u] + Q[v]; p = optimal(q, pos[u], pos[v])
        heapq.heappush(heap, (qcost(q, p), u, v, version[u], version[v], p))
    edges = set()
    for f in faces:
        for i in range(3):
            u, v = f[i], f[(i + 1) % 3]
            edges.add((min(u, v), max(u, v)))
    for u, v in edges: push(u, v)
    def neighbors(v):
        nb = set()
        for fi in vfaces[v]:
            if alive_f[fi]:
                for w in faces[fi]:
                    if w != v: nb.add(w)
        return nb
    def face_normal(f, override=None):
        pts = [override[1] if override and v == override[0] else pos[v] for v in f]
        nrm = np.cross(pts[1] - pts[0], pts[2] - pts[0])
        ln = np.linalg.norm(nrm)
        return nrm / ln if ln > 0 else nrm
    nf = len(F)
    while nf > target and heap:
        c, u, v, vu, vv, p = heapq.heappop(heap)
        if not alive_v[u] or not alive_v[v]: continue
        if vu != version[u] or vv != version[v]: continue
        nu, nv = neighbors(u), neighbors(v); opp = set()
        shared = [fi for fi in vfaces[u] if fi in vfaces[v] and alive_f[fi]]
        for fi in shared:
            for w in faces[fi]:
                if w != u and w != v: opp.add(w)
        if strict and (nu & nv) != opp: continue
        bad = False
        for w in (u, v):
            for fi in vfaces[w]:
                if not alive_f[fi] or fi in shared: continue
                f = faces[fi]; n0 = face_normal(f)
                f2 = [u if x == v else x for x in f]
                n1 = face_normal(f2, override=(u, p))
                if np.linalg.norm(n1) == 0 or n0 @ n1 < (0.05 if strict else 0.0):
                    bad = True; break
            if bad: break
        if bad: continue
        pos[u] = p; Q[u] = Q[u] + Q[v]; alive_v[v] = False
        version[u] += 1; version[v] += 1
        for fi in list(vfaces[v]):
            if not alive_f[fi]: continue
            if fi in shared:
                alive_f[fi] = False; nf -= 1
                for w in faces[fi]: vfaces[w].discard(fi)
            else:
                faces[fi] = [u if x == v else x for x in faces[fi]]
                vfaces[u].add(fi)
        vfaces[v] = set()
        for w in neighbors(u): push(u, w)
    remap = -np.ones(n, int); remap[alive_v] = np.arange(alive_v.sum())
    V2 = pos[alive_v]
    F2 = np.array([remap[f] for fi, f in enumerate(faces) if alive_f[fi]])
    a, b, c = V2[F2[:, 0]], V2[F2[:, 1]], V2[F2[:, 2]]
    F2 = F2[np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-9]
    return V2, F2, np.where(alive_v)[0]

def slim_tail(V, F, tail_mask, target):
    # Build 19: o rabo em leque do corvo (lâmina fina) travava o
    # colapso estrito (link condition/flip) e ficava com ~36% do
    # orçamento. Aqui o rabo é simplificado à parte com colapso
    # agressivo (sem link condition, flip 0.0), mantendo FIXOS os
    # vértices da fronteira com o corpo — a junção não se move.
    t_idx = np.where(tail_mask)[0]
    t_set = set(t_idx.tolist())
    used = np.unique(F[t_idx].ravel())
    other = np.ones(len(F), bool); other[t_idx] = False
    other_v = set(int(v) for v in F[other].ravel())
    locked = np.array([int(v) in other_v for v in used], bool)
    remap = {int(v): i for i, v in enumerate(used)}
    Vt = V[used]; Ft = np.array([[remap[int(v)] for v in F[fi]] for fi in t_idx])
    V2, F2, old = simplify(Vt, Ft, target, strict=False, locked=locked)
    keep = np.where(other)[0]
    Vlist = [V]; Flist = [F[keep]]; off = len(V)
    back = {}
    for j, oi in enumerate(old):
        if locked[oi]: back[j] = int(used[oi])
        else:
            back[j] = off; Vlist.append(V2[j:j + 1]); off += 1
    Ftail = np.array([[back[int(v)] for v in f] for f in F2])
    Vnew = np.vstack(Vlist); Fnew = np.vstack([F[keep], Ftail])
    print(f'  rabo simplificado à parte: {len(t_idx)} -> {len(Ftail)} tri')
    return Vnew, Fnew

def taubin_smooth(V, F, pairs=3, lam=0.32, mu=-0.34):
    # Suavização Taubin: tira espinho de simplificação sem encolher
    # o volume (o passo mu desfaz o encolhimento do passo lambda).
    adj = [set() for _ in range(len(V))]
    for f in F:
        for i in range(3):
            adj[f[i]].add(f[(i + 1) % 3]); adj[f[(i + 1) % 3]].add(f[i])
    nbrs = [np.array(sorted(a)) for a in adj]
    out = V.copy()
    for _ in range(pairs):
        for k in (lam, mu):
            nxt = out.copy()
            for i, nb in enumerate(nbrs):
                if len(nb): nxt[i] = out[i] + k * (out[nb].mean(0) - out[i])
            out = nxt
    return out

def vertex_normals(V, F):
    N = np.zeros_like(V)
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    fn = np.cross(b - a, c - a)
    for i in range(3):
        np.add.at(N, F[:, i], fn)
    ln = np.linalg.norm(N, axis=1); ln[ln == 0] = 1
    return N / ln[:, None]

def core_masks(V, F, cfg):
    C = V[F].mean(1)
    neck_c = np.array(cfg['neck_c'])
    neck_n = np.array(cfg['neck_n'], float); neck_n /= np.linalg.norm(neck_n)
    head_d = (C - neck_c) @ neck_n
    def is_wing(xthr):
        return (np.abs(C[:, 0]) > xthr) & (C[:, 2] < cfg['wing_zmax']) & (C[:, 1] > cfg['wing_ymin'])
    body_c = np.array(cfg['body_c']); body_r = np.array(cfg['body_r'])
    ell = np.linalg.norm((C - body_c) / body_r, axis=1)
    core = {}
    wingR = is_wing(cfg['wing_x']) & (C[:, 0] > 0)
    wingL = is_wing(cfg['wing_x']) & (C[:, 0] < 0)
    for side, wing, pre in [(1, wingR, 'wingR'), (-1, wingL, 'wingL')]:
        sh = np.array([side * cfg['shoulder'][0], cfg['shoulder'][1], cfg['shoulder'][2]])
        u = np.array([side * cfg['wing_u'][0], cfg['wing_u'][1], cfg['wing_u'][2]], float)
        u /= np.linalg.norm(u)
        s = (C - sh) @ u
        core[pre + 'Outer'] = wing & (s > cfg['elbow_s'])
        core[pre + 'Inner'] = wing & (s <= cfg['elbow_s'])
    core['head'] = (head_d > 0) & (C[:, 2] > cfg['head_zmin']) & ~is_wing(cfg['wing_x'] - 0.01)
    core['tail'] = (C[:, 2] < cfg['tail_z']) & (C[:, 1] < cfg['tail_y']) & (ell > cfg['tail_ell'])
    leg = (C[:, 1] < cfg['leg_y']) & (C[:, 2] > cfg['leg_zmin']) & (np.abs(C[:, 0]) < cfg['leg_x'])
    core['legR'] = leg & (C[:, 0] >= 0)
    core['legL'] = leg & (C[:, 0] < 0)
    taken = np.zeros(len(F), bool)
    for k in core: taken |= core[k]
    core['body'] = ~taken
    return core

def face_adjacency(F, V=None):
    edge_faces = collections.defaultdict(list)
    for i, f in enumerate(F):
        for a, b in [(f[0], f[1]), (f[1], f[2]), (f[2], f[0])]:
            edge_faces[tuple(sorted((int(a), int(b))))].append(i)
    adj = [set() for _ in range(len(F))]
    for fs in edge_faces.values():
        for i in fs:
            for j in fs:
                if i != j: adj[i].add(j)
    if V is not None:
        # Adjacência por proximidade (build 16): a asa espelhada não
        # compartilha vértices com o corpo; sem isto a expansão do
        # corpo não cobre a raiz espelhada e a tampa do flanco
        # vira membrana visível. Faces com vértices a <3,5 cm
        # contam como vizinhas só pra expansão de sobreposição.
        cell = 0.035
        grid = collections.defaultdict(list)
        for vi, p in enumerate(V):
            grid[tuple(np.floor(p / cell).astype(int))].append(vi)
        vert_faces = collections.defaultdict(list)
        for i, f in enumerate(F):
            for v in f: vert_faces[int(v)].append(i)
        for vi, p in enumerate(V):
            base = np.floor(p / cell).astype(int)
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    for dz in (-1, 0, 1):
                        for vj in grid.get(tuple(base + [dx, dy, dz]), []):
                            if vj <= vi: continue
                            if np.linalg.norm(V[vi] - V[vj]) < cell:
                                for i in vert_faces[vi]:
                                    for j in vert_faces[vj]:
                                        if i != j:
                                            adj[i].add(j); adj[j].add(i)
    return adj

# Sobreposição de junta mínima (build 16): anéis suficientes pra
# não abrir buraco ao girar, sem a gola espetada das builds 13-15.
ALLOWED = {
    # Build 18: o corpo NÃO expande mais sobre asa/rabo/perna. A
    # sobreposição era uma cópia das faces da parte no corpo: ficava
    # parada na pose de repouso enquanto a asa/rabo/perna girava, e
    # virava "escama"/pedaço solto nas costas (o modelo parecia
    # quebrado em várias partes ao animar). O corpo fecha com as
    # tampas (ear clipping) e cada parte móvel mantém a sua saia.
    'body': set(),
    'head': {'body'}, 'tail': {'body'},
    'legR': {'body'}, 'legL': {'body'},
    # Asa NÃO expande sobre o corpo (build 16): a saia de flanco
    # girava junto com a asa e abria um leque espetado na dobra e
    # no planeio. A tampa recuada + a saia do corpo cobrem a raiz.
    'wingRInner': {'wingROuter'}, 'wingROuter': {'wingRInner'},
    'wingLInner': {'wingLOuter'}, 'wingLOuter': {'wingLInner'},
}
RINGS = {'body': 2, 'head': 2, 'tail': 1, 'legR': 1, 'legL': 1,
         'wingRInner': 1, 'wingLInner': 1, 'wingROuter': 1, 'wingLOuter': 1}

def expand(core, adj):
    owner = np.empty(len(adj), dtype=object)
    for k, m in core.items(): owner[m] = k
    out = {}
    for part, mask in core.items():
        cur = set(np.where(mask)[0].tolist()); frontier = set(cur)
        allowed = ALLOWED[part]
        for _ in range(RINGS[part]):
            nxt = set()
            for i in frontier:
                for j in adj[i]:
                    if j in cur: continue
                    if allowed is not None and owner[j] not in allowed: continue
                    nxt.add(j)
            cur |= nxt; frontier = nxt
        m = np.zeros(len(adj), bool); m[list(cur)] = True; out[part] = m
    return out

def cap_faces(V, F, face_idx, interior, recess=0.82):
    # Fecha cada loop de borda com leque p/ um centro recuado em
    # direção ao interior da parte: nenhuma aresta de borda sobra.
    faces = [tuple(int(x) for x in F[i]) for i in face_idx]
    edge_count = collections.Counter(); edge_dir = set()
    for f in faces:
        for a, b in [(f[0], f[1]), (f[1], f[2]), (f[2], f[0])]:
            edge_count[tuple(sorted((a, b)))] += 1; edge_dir.add((a, b))
    directed = []
    for (a, b), c in edge_count.items():
        if c == 1:
            directed.append((b, a) if (a, b) in edge_dir else (a, b))
    nxt = collections.defaultdict(list)
    for a, b in directed: nxt[a].append(b)
    loops = []; used = set()
    for a, b in directed:
        if (a, b) in used: continue
        loop = [a]; cur = a
        while True:
            cand = [x for x in nxt[cur] if (cur, x) not in used]
            if not cand: break
            nb = cand[0]; used.add((cur, nb))
            if nb == loop[0]: break
            loop.append(nb); cur = nb
        if len(loop) >= 3: loops.append(loop)
    # Triangulação do loop por ear clipping (build 16): tampa em
    # leque com vértice central denunciava um "sol" radial no
    # flanco; sem centro, a membrana usa só os vértices da borda
    # (cor/normal interpoladas da superfície) e some.
    tris = []
    for loop in loops:
        pts = V[loop]
        cen = pts.mean(0)
        cov = np.cov((pts - cen).T)
        _, evecs = np.linalg.eigh(cov)
        basis = evecs[:, 1:]
        p2 = (pts - cen) @ basis
        area = 0.5 * np.sum(p2[:, 0] * np.roll(p2[:, 1], -1)
                            - np.roll(p2[:, 0], -1) * p2[:, 1])
        idxs = list(range(len(loop)))
        if area < 0:
            p2 = p2[:, ::-1]
        def cross2(a, b, c):
            return ((b[0] - a[0]) * (c[1] - a[1])
                    - (b[1] - a[1]) * (c[0] - a[0]))
        def in_tri(p, a, b, c):
            return (cross2(a, b, p) >= -1e-12 and cross2(b, c, p) >= -1e-12
                    and cross2(c, a, p) >= -1e-12)
        guard = 0
        while len(idxs) > 3 and guard < 10000:
            guard += 1
            clipped = False
            for k in range(len(idxs)):
                ia, ib, ic = idxs[k - 1], idxs[k], idxs[(k + 1) % len(idxs)]
                a, b, c = p2[ia], p2[ib], p2[ic]
                if cross2(a, b, c) <= 1e-12:
                    continue
                if any(in_tri(p2[j], a, b, c) for j in idxs
                       if j not in (ia, ib, ic)):
                    continue
                tris.append((loop[ia], loop[ib], loop[ic]))
                del idxs[k]
                clipped = True
                break
            if not clipped:
                break
        if len(idxs) == 3:
            tris.append(tuple(loop[j] for j in idxs))
        elif len(idxs) > 3:
            for k in range(1, len(idxs) - 1):
                tris.append((loop[idxs[0]], loop[idxs[k]], loop[idxs[k + 1]]))
    return [], tris, loops

def hexc(h): return np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255], float)
def sstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)
def mix(c1, c2, t): return c1 + (c2 - c1) * t
def band(x, lo, hi, edge=0.045):
    return sstep(lo - edge, lo + edge, x) * (1 - sstep(hi - edge, hi + edge, x))

PALETTES = {
    'pombo': dict(body=0x93a7bd, belly=0xc7d3e0, back=0x7488a3, wing=0x869cb4,
                  wingDark=0x5d7492, bar=0x3d5170, head=0x8299b2,
                  neckG=0x1fae72, neckT=0x1b93a8, neckP=0x6a5fc0,
                  beak=0x8d7d88, cere=0xe6ded2, foot=0xd63a47,
                  tail=0x7188a6, tailTip=0x3a4c68),
    'corvo': dict(body=0x35466a, belly=0x46597e, back=0x2a3854, wing=0x3c5078,
                  wingDark=0x1b2740, sheen=0x3d5f9e, purple=0x443a78,
                  head=0x303f5e, throat=0x3d3468, beak=0x454e5e,
                  foot=0x1d1f26, tail=0x273654, tailTip=0x3d5f9e),
    'gaivota': dict(body=0xf0f4f7, belly=0xffffff, back=0xc7d3df, wing=0xaebfd0,
                    wingDark=0x9fb4c8, tip=0x23272e, head=0xf7f9fa,
                    beak=0xf7b500, beakDark=0xe89b00, red=0xe63b2e,
                    foot=0xef7d84, tail=0xe4ebf1, tailTip=0xbccbd9),
}

def paint_vertices(name, V, F, core, cfg):
    # Cor por vértice com gradientes suaves; dono do vértice = parte
    # majoritária das faces incidentes. Sem jitter/mancha aleatória.
    N = vertex_normals(V, F)
    owner = np.empty(len(V), dtype=object)
    votes = [collections.Counter() for _ in range(len(V))]
    for part, mask in core.items():
        for fi in np.where(mask)[0]:
            for v in F[fi]: votes[v][part] += 1
    for i, c in enumerate(votes):
        owner[i] = c.most_common(1)[0][0] if c else 'body'
    P = {k: hexc(v) for k, v in PALETTES[name].items()}
    center = np.array(cfg['head_center'], float)
    fwd = np.array(cfg['beak_tip'], float) - center; fwd[1] = 0
    fwd /= np.linalg.norm(fwd)
    side = np.array([fwd[2], 0, -fwd[0]])
    neck_c = np.array(cfg['neck_c'])
    neck_n = np.array(cfg['neck_n'], float); neck_n /= np.linalg.norm(neck_n)
    shoulder = np.array(cfg['shoulder'], float)
    colors = np.zeros((len(V), 3))
    for i in range(len(V)):
        x, y, z = V[i]; nx, ny, nz = N[i]
        part = owner[i]
        rel = V[i] - center
        along = rel @ fwd; lat = abs(rel @ side)
        if part.startswith('wing'):
            s = np.linalg.norm(np.array([abs(x), y, z]) - shoulder)
            col = P['wing'].copy()
            if name == 'pombo':
                col = mix(col, P['wingDark'], sstep(0.88, 1.08, s))
                col = mix(col, P['bar'], band(s, 0.44, 0.54) * 0.9)
                col = mix(col, P['bar'], band(s, 0.66, 0.76) * 0.9)
            elif name == 'corvo':
                col = mix(col, P['wingDark'], sstep(0.80, 1.05, s))
                col = mix(col, P['sheen'], sstep(0.25, 0.75, nz) * 0.28)
            else:
                col = mix(col, P['wingDark'], sstep(0.62, 0.86, s))
                col = mix(col, P['tip'], sstep(0.84, 0.97, s))  # pontas pretas
            col = mix(col, col * 0.93, sstep(-0.1, -0.6, nz))  # verso
        elif part == 'head':
            col = P['head'].copy()
            if name == 'pombo':
                beak_m = sstep(0.16, 0.26, along) * (1 - sstep(0.07, 0.13, lat)) \
                    * band(y, 0.14, 0.44, 0.07)
                col = mix(col, P['beak'], beak_m)
                cere_m = beak_m * sstep(0.30, 0.38, y) * (1 - sstep(0.30, 0.40, along))
                col = mix(col, P['cere'], cere_m)
                # gola iridescente começa na base da cabeça
                hd = (V[i] - neck_c) @ neck_n
                collar = band(hd, 0.0, 0.13, 0.07) * sstep(-0.45, 0.05, nz)
                col = mix(col, mix(P['neckT'], P['neckG'], sstep(0.02, 0.14, hd)), collar * 0.85)
            elif name == 'corvo':
                beak_m = sstep(0.17, 0.27, along) * (1 - sstep(0.08, 0.14, lat)) \
                    * band(y, 0.12, 0.52, 0.08)
                col = mix(col, P['beak'], beak_m)
                throat = sstep(0.34, 0.22, y) * sstep(0.02, 0.16, along) * sstep(-0.2, 0.35, nz)
                col = mix(col, mix(P['throat'], P['purple'], 0.45), throat * 0.8)
                col = mix(col, P['sheen'], sstep(0.45, 0.9, ny) * 0.22)
            else:
                beak_m = sstep(0.17, 0.26, along) * (1 - sstep(0.06, 0.115, lat)) \
                    * band(y, 0.13, 0.42, 0.07)
                col = mix(col, mix(P['beak'], P['beakDark'], sstep(0.30, 0.45, along)), beak_m)
                red_m = beak_m * sstep(0.32, 0.40, along) * sstep(0.30, 0.22, y)
                col = mix(col, P['red'], red_m)  # mancha vermelha
        elif part in ('legR', 'legL'):
            col = P['foot'].copy()
            if name == 'pombo':
                col = mix(col, P['belly'], sstep(-0.72, -0.60, y) * 0.55)  # coxinha
        elif part == 'tail':
            col = P['tail'].copy()
            col = mix(col, P['tailTip'], sstep(-0.50, -0.68, z))
            if name == 'corvo':
                col = mix(col, P['sheen'], sstep(0.3, 0.8, nz) * 0.25)
        else:  # body
            col = P['body'].copy()
            col = mix(col, P['belly'], sstep(0.05, 0.55, nz) * sstep(0.22, -0.25, y))
            col = mix(col, P['back'], sstep(-0.05, -0.55, nz))
            if name == 'gaivota':
                col = mix(col, P['back'], sstep(0.25, 0.75, ny) * sstep(-0.35, 0.05, y))
            hd = (V[i] - neck_c) @ neck_n
            if name == 'pombo':
                # gola: degradê roxo (baixo) -> teal -> verde (alto),
                # só na frente/laterais do pescoço, sem zigzag.
                collar = band(hd, -0.13, 0.05, 0.07) * sstep(-0.5, 0.0, nz) \
                    * (1 - sstep(0.30, 0.42, abs(x))) * sstep(-0.28, -0.05, y)
                grad = mix(P['neckP'], P['neckT'], sstep(-0.11, -0.03, hd))
                grad = mix(grad, P['neckG'], sstep(-0.03, 0.05, hd))
                col = mix(col, grad, collar * 0.85)
                col = mix(col, P['belly'], sstep(-0.52, -0.68, y) * sstep(0.0, 0.3, nz) * 0.6)
            elif name == 'corvo':
                throat = band(hd, -0.12, 0.03, 0.07) * sstep(-0.35, 0.15, nz) \
                    * (1 - sstep(0.28, 0.40, abs(x)))
                col = mix(col, mix(P['throat'], P['purple'], 0.4), throat * 0.7)
                col = mix(col, P['sheen'], sstep(-0.3, -0.8, nz) * 0.2)
        colors[i] = np.clip(col, 0, 255)
    return colors

def mirror_side(V, F, colors, core, cfg):
    # Espelha asa (a mais longa) e perna pro lado oposto. Retorna
    # V/F/colors/core novos; as faces do lado substituído somem e a
    # tampa do corpo fecha o flanco por baixo da raiz espelhada.
    owner = np.empty(len(F), dtype=object)
    for k, m in core.items(): owner[m] = k
    C = V[F].mean(1)
    def wing_span(pre):
        sh = np.array(cfg['shoulder'], float)
        pts = C[core[pre + 'Inner'] | core[pre + 'Outer']]
        if len(pts) == 0: return 0
        return np.linalg.norm(np.abs(pts) - sh, axis=1).max()
    src = 'wingR' if wing_span('wingR') >= wing_span('wingL') else 'wingL'
    dst = 'wingL' if src == 'wingR' else 'wingR'
    print(f'  espelhando {src} -> {dst} (envergadura simétrica)')
    drop = np.zeros(len(F), bool)
    additions = []  # (faces, owner)
    Vlist = [V]; Clist = [colors]; offset = len(V)
    def add_mirrored(groups):
        # groups: [(face_idx, new_owner)] compartilhando o mesmo
        # remap — inner e outer espelhados continuam adjacentes no
        # cotovelo (senão a sobreposição entre segmentos não fecha).
        nonlocal offset
        used = sorted(set(np.concatenate(
            [F[idx].ravel() for idx, _ in groups]).tolist()))
        remap = {v: offset + j for j, v in enumerate(used)}
        mv = V[used].copy(); mv[:, 0] *= -1
        Vlist.append(mv); Clist.append(colors[used].copy())
        offset += len(used)
        for face_idx, new_owner in groups:
            faces = np.array([[remap[a], remap[c], remap[b]] for a, b, c in F[face_idx]])
            additions.append((faces, new_owner))
    for seg in ('Inner', 'Outer'):
        drop |= core[dst + seg]
    add_mirrored([(np.where(core[src + seg])[0], dst + seg)
                  for seg in ('Inner', 'Outer')])
    # perna: espelha a direita (ou a que existir) pra esquerda e vice-versa
    leg_src = 'legR' if core['legR'].sum() >= core['legL'].sum() else 'legL'
    leg_dst = 'legL' if leg_src == 'legR' else 'legR'
    drop |= core[leg_dst]
    add_mirrored([(np.where(core[leg_src])[0], leg_dst)])
    keep = np.where(~drop)[0]
    F2 = [F[keep]]; owner2 = [owner[keep]]
    for faces, own in additions:
        F2.append(faces); owner2.append(np.full(len(faces), own, dtype=object))
    F2 = np.vstack(F2); owner2 = np.concatenate(owner2)
    Vall = np.vstack(Vlist); Call = np.vstack(Clist)
    core2 = {p: owner2 == p for p in PARTS}
    return Vall, F2, Call, core2

def build(name):
    cfg = CONFIGS[name]
    V0, F0 = load_glb(os.path.join(ROOT, cfg['glb']))
    # Importância por região (build 16): a malha crua concentra
    # detalhe no rabo em leque (corvo: 58% das faces) e a cabeça
    # vem grossa; sem peso, o orçamento vai todo pro rabo e a
    # cabeça/corpo viram estilhaço. Peso baixo no rabo/pés faz a
    # simplificação gastar triângulo onde o olho olha.
    core0 = core_masks(V0, F0, cfg)
    if cfg.get('tail_target'):
        V0, F0 = slim_tail(V0, F0, core0['tail'], cfg['tail_target'])
        core0 = core_masks(V0, F0, cfg)
    w = cfg.get('weights', {})
    face_weight = np.ones(len(F0))
    face_weight[core0['head']] = w.get('head', 2.4)
    face_weight[core0['body']] = w.get('body', 1.7)
    face_weight[core0['tail']] = w.get('tail', 0.05)
    face_weight[core0['legR'] | core0['legL']] = w.get('legs', 0.45)
    V, F, _ = simplify(V0, F0, TARGET_TRIS, face_weight)
    V = taubin_smooth(V, F)
    print(name, 'simplificado', len(V0), '->', len(V), 'verts,', len(F), 'tris')
    core = core_masks(V, F, cfg)
    print(' núcleo', {k: int(v.sum()) for k, v in core.items()})
    colors = paint_vertices(name, V, F, core, cfg)
    V, F, colors, core = mirror_side(V, F, colors, core, cfg)
    exp = expand(core, face_adjacency(F, V))
    pivots = {'body': (0, 0, 0), 'head': cfg['head_pivot'], 'tail': cfg['tail_pivot'],
              'wingRInner': cfg['shoulder'],
              'wingLInner': (-cfg['shoulder'][0], cfg['shoulder'][1], cfg['shoulder'][2]),
              'legR': cfg['leg_pivot'],
              'legL': (-cfg['leg_pivot'][0], cfg['leg_pivot'][1], cfg['leg_pivot'][2])}
    for sgn, pre in [(1, 'wingR'), (-1, 'wingL')]:
        sh = np.array([sgn * cfg['shoulder'][0], cfg['shoulder'][1], cfg['shoulder'][2]], float)
        u = np.array([sgn * cfg['wing_u'][0], cfg['wing_u'][1], cfg['wing_u'][2]], float)
        u /= np.linalg.norm(u)
        pivots[pre + 'Outer'] = tuple(sh + u * cfg['elbow_s'])
    interiors = {'body': (0, -0.15, 0.05), 'head': cfg['head_center'],
                 'tail': (0, -0.62, -0.45), 'legR': pivots['legR'], 'legL': pivots['legL'],
                 'wingRInner': pivots['wingRInner'], 'wingLInner': pivots['wingLInner'],
                 'wingROuter': pivots['wingROuter'], 'wingLOuter': pivots['wingLOuter']}
    Vlist = [V]; Clist = [colors]; offset = len(V); final = {}
    for part in PARTS:
        idx = np.where(exp[part])[0]
        # Build 19: asa TAMBÉM é tampada (ear clipping, igual às
        # outras partes). O motivo da build 16 (tampa em leque
        # virando membrana visível) não vale para o ear clipping,
        # sem vértice central. Sem tampa, a raiz e o cotovelo da
        # asa ficavam abertos e davam frestas na dobra e no bater.
        centers, cap_tris, cap_loops = cap_faces(
            V, F, idx, interiors[part],
            recess=0.06 if part == 'body' else 0.82)
        remap = {}
        for j, cen in enumerate(centers):
            remap[len(V) + j] = offset
            Vlist.append(np.array([cen]))
            # cor da tampa: média dos vértices do loop (casa com a
            # borda, sem leque radial de contraste)
            Clist.append(np.array([colors[cap_loops[j]].mean(0) * 0.94]))
            offset += 1
        faces = [tuple(int(x) for x in F[i]) for i in idx]
        for f in cap_tris:
            faces.append(tuple(remap.get(v, v) for v in f))
        final[part] = (np.array(faces), pivots[part])
        e = collections.Counter()
        for f in faces:
            for a, b in [(f[0], f[1]), (f[1], f[2]), (f[2], f[0])]:
                e[tuple(sorted((a, b)))] += 1
        boundary = sum(1 for v in e.values() if v == 1)
        print(' ', part, 'tris', len(faces), 'arestas de borda', boundary)
        assert boundary == 0, part
    Vall = np.vstack(Vlist); Call = np.vstack(Clist)
    total = sum(len(final[p][0]) for p in PARTS)
    print(name, 'total renderizado', total, 'tris,', len(Vall), 'verts')
    export_ts(name, cfg, Vall, Call, final, total)

def export_ts(name, cfg, V, colors, final, total):
    pre = cfg['prefix']
    def b64(arr): return base64.b64encode(arr.tobytes()).decode()
    q = np.round(V * 4000).astype('<i2')
    out = []
    out.append(f"// Geometria do {cfg['label']} gerado (Hunyuan3D, só-forma), build 16:")
    out.append("// reconstruído do GLB original com pipeline limpo — simplificado")
    out.append(f"// de 10.000 p/ ~{TARGET_TRIS} triângulos (QEM + Taubin), segmentado com")
    out.append("// sobreposição mínima e tampas fechando cada parte (zero arestas")
    out.append("// de borda), asa/perna espelhadas p/ envergadura simétrica e")
    out.append("// pintado por VÉRTICE com gradientes suaves nas cores da")
    out.append("// referência. Pipeline em tools/bird-model/. Posições")
    out.append("// quantizadas Int16 (escala 4000), cor RGB Uint8 por vértice e")
    out.append("// índices Uint16 por parte em base64 (sem fetch/loader).")
    for const, data in [(f'{pre}_VERTS_B64', b64(q)),
                        (f'{pre}_COLORS_B64', b64(np.round(colors).astype(np.uint8)))]:
        out.append(f"export const {const} =")
        for i in range(0, len(data), 100):
            out.append(f"  '{data[i:i+100]}'" + (';' if i + 100 >= len(data) else ' +'))
    out.append(f"export const {pre}_VERT_SCALE = 4000;")
    out.append(f"export interface {pre.capitalize()}PartData {{ pivot: [number, number, number]; tris: number; indexB64: string; }}")
    out.append(f"export const {pre}_PARTS: Record<string, {pre.capitalize()}PartData> = {{")
    for part in PARTS:
        faces, pivot = final[part]
        piv = ', '.join(f'{v:.3f}' for v in pivot)
        out.append(f"  {part}: {{ pivot: [{piv}], tris: {len(faces)},")
        out.append(f"    indexB64: '{b64(faces.astype('<u2'))}' }},")
    out.append("};")
    out.append(f"export const {pre}_TOTAL_TRIS = {total};")
    path = os.path.join(ROOT, cfg['out'])
    open(path, 'w').write('\n'.join(out) + '\n')
    print(' escrito', cfg['out'])

if __name__ == '__main__':
    names = sys.argv[1:] or ['pombo', 'corvo', 'gaivota']
    for n in names: build(n)
