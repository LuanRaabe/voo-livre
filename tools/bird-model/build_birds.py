#!/usr/bin/env python3
# Pipeline dos modelos gerados (build 13): corvo e gaivota do
# Hunyuan3D (só-forma, 10.000 tri) -> simplifica p/ 2.500 tri (QEM
# com peso por área²: rabo/pés dessas malhas são densos e, sem peso,
# roubam o orçamento do corpo/cabeça), segmenta com sobreposição
# (saia de anéis) + tampa em leque recuada em cada parte (zero
# arestas de borda — o conserto da build 12, sem rosto/junta
# vazados), pinta por face nas cores da referência e exporta
# src/birds/<espécie>Data.ts (posições quantizadas + índices/cor
# por parte em base64, sem fetch nem loader de GLB).
# Uso: python3 tools/bird-model/build_birds.py [corvo|gaivota]
import base64, collections, heapq, json, math, os, struct, sys
import numpy as np

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
PARTS = ['body', 'head', 'wingRInner', 'wingROuter', 'wingLInner',
         'wingLOuter', 'tail', 'legR', 'legL']

CONFIGS = {
    'corvo': dict(
        glb='referencias/corvo-hunyuan-34.glb', out='src/birds/crowData.ts',
        prefix='CROW', label='corvo',
        wing_x=0.34, wing_zmax=0.50, wing_ymin=-0.42,
        neck_c=(0.0, 0.259, 0.477), neck_n=(0.0, 0.85, 0.53), head_zmin=0.15,
        body_c=(0.0, -0.20, 0.05), body_r=(0.42, 0.58, 0.60),
        tail_z=-0.22, tail_y=-0.38, tail_ell=1.0,
        leg_y=-0.60, leg_zmin=-0.05, leg_x=0.30,
        shoulder=(0.30, 0.02, 0.28), wing_u=(0.62, 0.78, 0.02), elbow_s=0.52,
        head_pivot=(0.0, 0.20, 0.44), tail_pivot=(0.0, -0.50, -0.24),
        leg_pivot=(0.13, -0.60, 0.14),
        head_center=(-0.13, 0.46, 0.50), beak_tip=(-0.424, 0.345, 0.86),
        seed=11,
    ),
    'gaivota': dict(
        glb='referencias/gaivota-hunyuan-34.glb', out='src/birds/gullData.ts',
        prefix='GULL', label='gaivota',
        wing_x=0.32, wing_zmax=0.48, wing_ymin=-0.35,
        neck_c=(0.0, 0.245, 0.473), neck_n=(0.0, 0.85, 0.53), head_zmin=0.14,
        body_c=(0.0, -0.18, 0.08), body_r=(0.40, 0.54, 0.56),
        tail_z=-0.20, tail_y=-0.34, tail_ell=1.0,
        leg_y=-0.55, leg_zmin=-0.02, leg_x=0.28,
        shoulder=(0.28, 0.0, 0.28), wing_u=(0.60, 0.80, 0.02), elbow_s=0.55,
        head_pivot=(0.0, 0.16, 0.42), tail_pivot=(0.0, -0.44, -0.22),
        leg_pivot=(0.12, -0.55, 0.14),
        head_center=(-0.11, 0.42, 0.48), beak_tip=(-0.44, 0.24, 0.75),
        seed=13,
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

def simplify(V, F, target=2500):
    # Colapso de arestas QEM (link condition + checagem de flip),
    # quadric pesado por área² (ver cabeçalho).
    n = len(V); pos = V.copy()
    alive_v = np.ones(n, bool); alive_f = np.ones(len(F), bool)
    faces = [list(f) for f in F]; vfaces = [set() for _ in range(n)]
    for fi, f in enumerate(faces):
        for v in f: vfaces[v].add(fi)
    Q = np.zeros((n, 10))
    for f in faces:
        a, b, c = [V[i] for i in f]
        nrm = np.cross(b - a, c - a); ln = np.linalg.norm(nrm)
        if ln == 0: continue
        nrm = nrm / ln; d = -nrm @ a
        p = np.array([nrm[0], nrm[1], nrm[2], d]); M = np.outer(p, p)
        q = np.array([M[0,0], M[0,1], M[0,2], M[0,3], M[1,1],
                      M[1,2], M[1,3], M[2,2], M[2,3], M[3,3]])
        for v in f: Q[v] += q * ln * ln
    def qcost(q, p):
        x, y, z = p
        return (q[0]*x*x + 2*q[1]*x*y + 2*q[2]*x*z + 2*q[3]*x + q[4]*y*y
                + 2*q[5]*y*z + 2*q[6]*y + q[7]*z*z + 2*q[8]*z + q[9])
    def optimal(q, a, b):
        A = np.array([[q[0], q[1], q[2]], [q[1], q[4], q[5]], [q[2], q[5], q[7]]])
        rhs = -np.array([q[3], q[6], q[8]])
        try:
            p = np.linalg.solve(A, rhs)
            if not np.all(np.isfinite(p)): raise np.linalg.LinAlgError
            if np.linalg.norm(p - (a + b) / 2) > np.linalg.norm(b - a) * 1.5:
                return min([a, b, (a + b) / 2], key=lambda c: qcost(q, c))
            return p
        except np.linalg.LinAlgError:
            return min([a, b, (a + b) / 2], key=lambda c: qcost(q, c))
    version = np.zeros(n, int); heap = []
    def push(u, v):
        if u == v or not alive_v[u] or not alive_v[v]: return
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
        if (nu & nv) != opp: continue
        bad = False
        for w in (u, v):
            for fi in vfaces[w]:
                if not alive_f[fi] or fi in shared: continue
                f = faces[fi]; n0 = face_normal(f)
                f2 = [u if x == v else x for x in f]
                n1 = face_normal(f2, override=(u, p))
                if np.linalg.norm(n1) == 0 or n0 @ n1 < 0.05:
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
    return V2, F2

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

def face_adjacency(F):
    edge_faces = collections.defaultdict(list)
    for i, f in enumerate(F):
        for a, b in [(f[0], f[1]), (f[1], f[2]), (f[2], f[0])]:
            edge_faces[tuple(sorted((int(a), int(b))))].append(i)
    adj = [set() for _ in range(len(F))]
    for fs in edge_faces.values():
        for i in fs:
            for j in fs:
                if i != j: adj[i].add(j)
    return adj

# Saia: a parte móvel avança anéis sobre faces vizinhas do corpo
# (ombro<->ponta entre si), duplicando a superfície na junta — a
# cor é a mesma da face original, então a sobreposição não pisca.
ALLOWED = {
    'body': None, 'head': {'body'}, 'tail': {'body'},
    'legR': {'body'}, 'legL': {'body'},
    'wingRInner': {'body', 'wingROuter'}, 'wingROuter': {'wingRInner'},
    'wingLInner': {'body', 'wingLOuter'}, 'wingLOuter': {'wingLInner'},
}
RINGS = {'body': 1, 'head': 3, 'tail': 2, 'legR': 2, 'legL': 2,
         'wingRInner': 2, 'wingLInner': 2, 'wingROuter': 2, 'wingLOuter': 2}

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

def cap_faces(V, F, face_idx, interior):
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
    centers, tris = [], []
    for loop in loops:
        cen = V[loop].mean(0)
        centers.append(cen + (np.array(interior, float) - cen) * 0.38)
        ci = len(V) + len(centers) - 1  # índice provisório (base + local)
        for i in range(len(loop)):
            tris.append((loop[i], loop[(i + 1) % len(loop)], ci))
    return centers, tris

def hexc(h): return np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255], float)
PALETTES = {
    'corvo': dict(body=0x2c3a57, belly=0x3a4a6b, back=0x222e4a, wing=0x324468,
                  wingDark=0x182238, sheen=0x35548c, purple=0x45307d,
                  head=0x28334c, throat=0x322a56, beak=0x3d4450,
                  foot=0x17181d, tail=0x22304c, tailTip=0x35548c),
    'gaivota': dict(body=0xf2f5f7, belly=0xffffff, back=0xd9e1e9, wing=0xbcc9d7,
                    wingDark=0xa4b7c9, tip=0x23272e, head=0xf7f9fa,
                    beak=0xf7b500, beakDark=0xe89b00, red=0xe63b2e,
                    foot=0xf0767a, tail=0xe8edf2, tailTip=0xc3cfdb),
}

def paint(name, V, F, core, cfg):
    C = V[F].mean(1)
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    N = np.cross(b - a, c - a); ln = np.linalg.norm(N, axis=1); ln[ln == 0] = 1
    N = N / ln[:, None]
    rng = np.random.default_rng(cfg['seed'])
    jitter = 1 + (rng.random(len(F)) - 0.5) * 0.08
    roll = rng.random(len(F))
    P = PALETTES[name]
    center = np.array(cfg['head_center'], float)
    fwd = np.array(cfg['beak_tip'], float) - center; fwd[1] = 0
    fwd /= np.linalg.norm(fwd)
    side = np.array([fwd[2], 0, -fwd[0]])
    shoulder = np.array(cfg['shoulder'], float)
    colors = np.zeros((len(F), 3))
    for i in range(len(F)):
        x, y, z = C[i]; nx, ny, nz = N[i]
        part = [k for k in core if core[k][i]][0]
        if part.startswith('wing'):
            s = np.linalg.norm(np.array([abs(x), y, z]) - shoulder)
            col = hexc(P['wing']).copy()
            if name == 'corvo':
                if s > 0.88: col = hexc(P['wingDark']).copy()
                if roll[i] > 0.82 and nz > 0: col = hexc(P['sheen']).copy()
                if roll[i] < 0.04: col = hexc(P['purple']).copy()
            else:
                if s > 0.78: col = hexc(P['wingDark']).copy()
                if s > 0.86: col = hexc(P['tip']).copy()  # pontas pretas
            if nz < -0.3: col = col * 0.94
        elif part == 'head':
            col = hexc(P['head']).copy()
            rel = np.array([x, y, z]) - center
            along = rel @ fwd; lat = abs(rel @ side)
            if name == 'corvo':
                if along > 0.20 and lat < 0.11 and y < 0.48:
                    col = hexc(P['beak']).copy()  # bico grosso cinza-escuro
                if y < 0.27 and along > 0.06 and nz > 0.1:
                    col = hexc(P['throat']).copy()  # garganta desfiada
                    if roll[i] > 0.78: col = hexc(P['purple']).copy()
                if roll[i] > 0.9 and ny > 0.3: col = hexc(P['sheen']).copy()
            else:
                if along > 0.20 and lat < 0.085 and 0.17 < y < 0.40:
                    col = hexc(P['beak']).copy()  # bico amarelo
                    if along > 0.335 and y < 0.27:
                        col = hexc(P['red']).copy()  # mancha vermelha
                    elif roll[i] > 0.7:
                        col = hexc(P['beakDark']).copy()
        elif part in ('legR', 'legL'):
            col = hexc(P['foot']).copy()
        elif part == 'tail':
            col = hexc(P['tail']).copy()
            if z < -0.62: col = hexc(P['tailTip']).copy()
            if name == 'corvo' and roll[i] > 0.85: col = hexc(P['sheen']).copy()
        else:
            col = hexc(P['body']).copy()
            if nz > 0.35 and y < 0.05: col = hexc(P['belly']).copy()
            if nz < -0.35: col = hexc(P['back']).copy()
            if name == 'corvo':
                if y > 0.06 and z > 0.40 and nz > 0.2:
                    col = hexc(P['throat']).copy()
                    if roll[i] > 0.8: col = hexc(P['purple']).copy()
                if roll[i] > 0.92 and nz < -0.2: col = hexc(P['sheen']).copy()
            else:
                if ny > 0.45 and y > -0.1: col = hexc(P['back']).copy()
        colors[i] = np.clip(col * jitter[i], 0, 255)
    return colors

def build(name):
    cfg = CONFIGS[name]
    V0, F0 = load_glb(os.path.join(ROOT, cfg['glb']))
    V, F = simplify(V0, F0, 2500)
    print(name, 'simplificado', len(V0), '->', len(V), 'verts,', len(F), 'tris')
    core = core_masks(V, F, cfg)
    print(' núcleo', {k: int(v.sum()) for k, v in core.items()})
    colors = paint(name, V, F, core, cfg)
    exp = expand(core, face_adjacency(F))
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
    Vlist = [V]; offset = len(V); final = {}
    for part in PARTS:
        idx = np.where(exp[part])[0]
        centers, cap_tris = cap_faces(V, F, idx, interiors[part])
        remap = {}
        for j, cen in enumerate(centers):
            remap[len(V) + j] = offset
            Vlist.append(np.array([cen])); offset += 1
        faces = [tuple(int(x) for x in F[i]) for i in idx]
        cols = [colors[i] for i in idx]
        cap_col = colors[idx].mean(0)
        for f in cap_tris:
            faces.append(tuple(remap.get(v, v) for v in f)); cols.append(cap_col)
        final[part] = (np.array(faces), np.array(cols), pivots[part])
        e = collections.Counter()
        for f in faces:
            for a, b in [(f[0], f[1]), (f[1], f[2]), (f[2], f[0])]:
                e[tuple(sorted((a, b)))] += 1
        boundary = sum(1 for v in e.values() if v == 1)
        print(' ', part, 'tris', len(faces), 'arestas de borda', boundary)
        assert boundary == 0, part
    Vall = np.vstack(Vlist)
    total = sum(len(final[p][0]) for p in PARTS)
    print(name, 'total renderizado', total, 'tris,', len(Vall), 'verts')
    export_ts(name, cfg, Vall, final, total)

def export_ts(name, cfg, V, final, total):
    pre = cfg['prefix']
    def b64(arr): return base64.b64encode(arr.tobytes()).decode()
    q = np.round(V * 4000).astype('<i2')
    out = []
    out.append(f"// Geometria da {cfg['label']} gerada (Hunyuan3D, só-forma), build 13:")
    out.append("// simplificada de 10.000 p/ 2.500 triângulos (QEM), segmentada")
    out.append("// com sobreposições (saia) e tampas fechando cada parte —")
    out.append("// cabeça inteira, asas em dois segmentos (ombro + ponta),")
    out.append("// zero arestas de borda. Pintada por face nas cores da")
    out.append("// referência. Pipeline em tools/bird-model/. Posições")
    out.append("// quantizadas Int16 (escala 4000), índices Uint16 e cor RGB")
    out.append("// por face em base64, embutidos no bundle (sem fetch/loader).")
    out.append(f"export const {pre}_VERTS_B64 =")
    s = b64(q)
    for i in range(0, len(s), 100):
        out.append(f"  '{s[i:i+100]}'" + (';' if i + 100 >= len(s) else ' +'))
    out.append(f"export const {pre}_VERT_SCALE = 4000;")
    out.append(f"export interface {pre.capitalize()}PartData {{ pivot: [number, number, number]; tris: number; indexB64: string; colorB64: string; }}")
    out.append(f"export const {pre}_PARTS: Record<string, {pre.capitalize()}PartData> = {{")
    for part in PARTS:
        faces, cols, pivot = final[part]
        piv = ', '.join(f'{v:.3f}' for v in pivot)
        out.append(f"  {part}: {{ pivot: [{piv}], tris: {len(faces)},")
        out.append(f"    indexB64: '{b64(faces.astype('<u2'))}',")
        out.append(f"    colorB64: '{b64(np.round(cols).astype(np.uint8))}' }},")
    out.append("};")
    out.append(f"export const {pre}_TOTAL_TRIS = {total};")
    path = os.path.join(ROOT, cfg['out'])
    open(path, 'w').write('\n'.join(out) + '\n')
    print(' escrito', cfg['out'])

if __name__ == '__main__':
    names = sys.argv[1:] or ['corvo', 'gaivota']
    for n in names: build(n)
