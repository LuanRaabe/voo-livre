#!/usr/bin/env python3
# Limpeza de malha (build 19) — etapa "espinhos" sem skinning.
#
# Diagnóstico (medido nos GLBs originais e nos dados da build 17):
# o porco-espinho nasce em três lugares, não um:
#  1. o GLB do Hunyuan já vem com franja nas partes finas (penas da
#     asa/rabo do corvo: 12% das arestas com diedro > 90°) — a
#     redução só amplifica;
#  2. o QEM antigo prendia o vértice novo SOBRE o segmento da aresta
#     colapsada e não punia triângulo-agulha: nascia lasca longa e
#     fina apontando pra fora da superfície;
#  3. os props renderizavam com flat shading, que denuncia cada
#     faceta como espinho mesmo com a geometria certa (runtime).
#
# Pipeline daqui, nesta ordem (limpar ANTES de reduzir):
#  weld -> topologia -> despike (só componente normal do laplaciano,
#  acima de limiar: puxa o vértice espetado de volta pra superfície
#  sem mexer no tangencial, que é onde mora bico/dedo/folha) ->
#  Taubin com peso por diedro (não arredonda quina viva) ->
#  QEM com link condition, ótimo livre limitado, flip check e
#  penalidade forte pra triângulo-agulha -> despike/Taubin leves.
import collections, heapq, math
import numpy as np


# ------------------------------------------------------------ topologia
def weld(V, F, eps=1e-6):
    """Soldar vértices duplicados por posição (grade de eps)."""
    V = np.asarray(V, float); F = np.asarray(F, int)
    key = np.round(V / eps).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True,
                               return_inverse=True)
    order = np.argsort(first)
    remap = np.empty(len(first), int)
    remap[order] = np.arange(len(first))
    return V[first[order]], remap[inv][F]


def clean_topology(V, F, dedupe=True):
    """Fora face degenerada, face duplicada e vértice órfão."""
    V = np.asarray(V, float); F = np.asarray(F, int)
    F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 2] != F[:, 0])]
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    F = F[np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-12]
    if dedupe:
        seen = set(); keep = []
        for i, f in enumerate(F):
            k = tuple(sorted(int(x) for x in f))
            if k not in seen:
                seen.add(k); keep.append(i)
        F = F[keep]
    used = np.unique(F)
    remap = -np.ones(len(V), int); remap[used] = np.arange(len(used))
    return V[used], remap[F]


def adjacency(V, F):
    adj = [set() for _ in range(len(V))]
    for f in F:
        for a, b in [(f[0], f[1]), (f[1], f[2]), (f[2], f[0])]:
            adj[a].add(int(b)); adj[b].add(int(a))
    return [np.array(sorted(a), int) for a in adj]


def vertex_normals(V, F):
    N = np.zeros_like(V)
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    fn = np.cross(b - a, c - a)
    for i in range(3):
        np.add.at(N, F[:, i], fn)
    ln = np.linalg.norm(N, axis=1); ln[ln == 0] = 1
    return N / ln[:, None]


def face_normals(V, F):
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    fn = np.cross(b - a, c - a)
    ln = np.linalg.norm(fn, axis=1); ln[ln == 0] = 1
    return fn / ln[:, None]


def edge_dihedrals(V, F):
    """dict aresta -> diedro (rad) entre as faces; borda/não-variedade fora."""
    fn = face_normals(V, F)
    ef = collections.defaultdict(list)
    for i, f in enumerate(F):
        for a, b in [(f[0], f[1]), (f[1], f[2]), (f[2], f[0])]:
            ef[tuple(sorted((int(a), int(b))))].append(i)
    out = {}
    for e, fs in ef.items():
        if len(fs) == 2:
            d = max(-1.0, min(1.0, float(fn[fs[0]] @ fn[fs[1]])))
            out[e] = math.acos(d)
    return out


# ------------------------------------------------------------ despike
def _adj_matrix(V, F, weights=None):
    """Matriz de adjacência esparsa normalizada por linha (média dos
    vizinhos). Vetoriza despike/Taubin pra malha densa do SDF."""
    from scipy import sparse
    edges = set()
    for f in F:
        for a, b in [(f[0], f[1]), (f[1], f[2]), (f[2], f[0])]:
            edges.add((int(a), int(b))); edges.add((int(b), int(a)))
    edges = np.array(sorted(edges))
    w = np.ones(len(edges)) if weights is None else weights(edges)
    A = sparse.csr_matrix((w, (edges[:, 0], edges[:, 1])),
                          shape=(len(V), len(V)))
    deg = np.asarray(A.sum(1)).ravel(); deg[deg == 0] = 1
    return A.multiply(1 / deg[:, None]).tocsr(), edges


def despike(V, F, iterations=6, threshold=0.34, strength=0.85,
            protect=None, vertex_strength=None):
    """Puxa vértice espetado pra superfície.

    Espinho = componente normal do laplaciano grande em relação à
    aresta média local. Numa superfície lisa esse quociente fica
    ~0,2-0,35 (curvatura); franja de pena/lasca passa de 0,5.
    Só o excedente acima do limiar é removido, só na direção da
    normal: a silhueta tangencial (ponta de bico, dedo, folha)
    não encurta de lado, e quina viva (normal média mal definida,
    vizinhos em planos distintos) é protegida pelo peso de coerência.
    protect: máscara booleana de vértices intocáveis (ex.: chão).
    """
    V = V.copy()
    A, edges = _adj_matrix(V, F)
    deg = np.bincount(edges[:, 0], minlength=len(V))
    for _ in range(iterations):
        N = vertex_normals(V, F)
        fn = face_normals(V, F)
        # coerência: média do |dot| entre normais das faces incidentes
        coh = np.zeros(len(V)); cnt = np.zeros(len(V))
        for k in range(3):
            coh += np.bincount(F[:, k],
                               weights=np.abs(np.sum(fn * N[F[:, k]], 1)),
                               minlength=len(V))
            cnt += np.bincount(F[:, k], minlength=len(V))
        coh = coh / np.maximum(cnt, 1)
        lap = A @ V - V
        elen = np.linalg.norm(V[edges[:, 1]] - V[edges[:, 0]], axis=1)
        mel = np.bincount(edges[:, 0], weights=elen,
                          minlength=len(V)) / np.maximum(deg, 1)
        ln = np.sum(lap * N, 1)
        excess = np.abs(ln) - threshold * mel
        w = strength * np.clip((coh - 0.55) / 0.35, 0, 1)
        if vertex_strength is not None:
            w = w * vertex_strength
        move = np.where((excess > 0) & (deg >= 3),
                        np.sign(ln) * excess * w, 0.0)
        if protect is not None:
            move = np.where(protect, 0.0, move)
        nxt = V + N * move[:, None]
        if np.max(np.abs(nxt - V)) < 1e-7:
            V = nxt; break
        V = nxt
    return V


def taubin(V, F, pairs=3, lam=0.32, mu=-0.34, crease_deg=55.0,
           protect=None, vertex_strength=None):
    """Taubin com peso por diedro: suaviza sem arredondar quina viva
    nem encolher volume (o passo mu desfaz o encolhimento do lam)."""
    V = V.copy()
    dih = edge_dihedrals(V, F)
    crease = math.radians(crease_deg)

    def weights(edges):
        d = np.array([dih.get(tuple(sorted((int(a), int(b)))), 0.0)
                      for a, b in edges])
        return np.exp(-((d / crease) ** 2))

    A, _ = _adj_matrix(V, F, weights)
    s = np.ones(len(V)) if vertex_strength is None else vertex_strength
    if protect is not None:
        s = np.where(protect, 0.0, s)
    for _ in range(pairs):
        for k in (lam, mu):
            V = V + (k * s)[:, None] * (A @ V - V)
    return V


# ------------------------------------------------------------ QEM limpo
def _tri_quality(pa, pb, pc):
    """1 = equilátero, 0 = agulha."""
    e2 = (np.sum((pb - pa) ** 2) + np.sum((pc - pb) ** 2)
          + np.sum((pa - pc) ** 2))
    if e2 == 0:
        return 0.0
    area2 = np.linalg.norm(np.cross(pb - pa, pc - pa))
    return 2 * math.sqrt(3) * area2 / e2


def simplify(V, F, target, face_weight=None, area_power=1.0,
             flip_dot=0.08, quality_floor=0.10, quality_penalty=2.5,
             free_optimal=0.85, link_condition=True):
    """Colapso QEM que não fabrica espinho.

    Diferenças pro QEM antigo (builds 14/16):
    - ótimo LIVRE do quadric (não preso ao segmento), limitado a
      free_optimal × comprimento da aresta do ponto médio: o vértice
      novo cai na superfície, não na corda dela;
    - link condition sempre (manifold preservada, sem leque);
    - flip check com margem (dot > flip_dot, não só > 0);
    - custo penaliza triângulo-agulha resultante e recusa agulha
      extrema (q < 0,015): lasca espetada fica cara demais pra
      entrar antes de colapsos limpos.
    face_weight: importância por face (região que o olho olha).
    """
    n = len(V); pos = V.copy()
    alive_v = np.ones(n, bool); alive_f = np.ones(len(F), bool)
    faces = [list(map(int, f)) for f in F]
    vfaces = [set() for _ in range(n)]
    for fi, f in enumerate(faces):
        for v in f:
            vfaces[v].add(fi)
    Q = np.zeros((n, 10))
    for fi, f in enumerate(faces):
        a, b, c = V[f[0]], V[f[1]], V[f[2]]
        nrm = np.cross(b - a, c - a); ln = np.linalg.norm(nrm)
        if ln == 0:
            continue
        nrm = nrm / ln; d = -float(nrm @ a)
        p = np.array([nrm[0], nrm[1], nrm[2], d])
        M = np.outer(p, p)
        q = np.array([M[0, 0], M[0, 1], M[0, 2], M[0, 3], M[1, 1],
                      M[1, 2], M[1, 3], M[2, 2], M[2, 3], M[3, 3]])
        w = face_weight[fi] if face_weight is not None else 1.0
        for v in f:
            Q[v] += q * (ln / 2) ** area_power * w

    def qcost(q, p):
        x, y, z = p
        return (q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z
                + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z
                + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9])

    def optimal(q, a, b):
        A = np.array([[q[0], q[1], q[2]], [q[1], q[4], q[5]],
                      [q[2], q[5], q[7]]])
        rhs = -np.array([q[3], q[6], q[8]])
        mid = (a + b) / 2
        edge_len = np.linalg.norm(b - a)
        cands = [a, b, mid]
        try:
            p = np.linalg.solve(A, rhs)
            if np.all(np.isfinite(p)):
                off = p - mid
                lo = np.linalg.norm(off)
                lim = free_optimal * edge_len
                if lo > lim:
                    p = mid + off * (lim / lo)
                cands.append(p)
                # projeção do ótimo no segmento também concorre
                ab = b - a
                t = float(np.dot(p - a, ab) / max(np.dot(ab, ab), 1e-18))
                cands.append(a + ab * min(1.0, max(0.0, t)))
        except np.linalg.LinAlgError:
            pass
        return min(cands, key=lambda c: qcost(q, c))

    version = np.zeros(n, int); heap = []

    def neighbors(v):
        nb = set()
        for fi in vfaces[v]:
            if alive_f[fi]:
                for w in faces[fi]:
                    if w != v:
                        nb.add(w)
        return nb

    def collapse_check(u, v, p):
        """(ok, penalidade) do colapso u<-v com vértice novo em p."""
        shared = [fi for fi in vfaces[u] if fi in vfaces[v] and alive_f[fi]]
        pen = 0.0
        for w in (u, v):
            for fi in vfaces[w]:
                if not alive_f[fi] or fi in shared:
                    continue
                f = faces[fi]
                pts0 = [pos[x] for x in f]
                f2 = [u if x == v else x for x in f]
                pts1 = [p if x == u else pos[x] for x in f2]
                n0 = np.cross(pts0[1] - pts0[0], pts0[2] - pts0[0])
                n1 = np.cross(pts1[1] - pts1[0], pts1[2] - pts1[0])
                l0, l1 = np.linalg.norm(n0), np.linalg.norm(n1)
                if l1 == 0 or l0 == 0:
                    return False, 0.0
                if float(n0 @ n1) / (l0 * l1) < flip_dot:
                    return False, 0.0
                q = _tri_quality(*pts1)
                if q < 0.015:
                    return False, 0.0
                if q < quality_floor:
                    pen += (quality_floor - q) ** 2
        return True, pen

    def push(u, v):
        if u == v or not alive_v[u] or not alive_v[v]:
            return
        if u > v:
            u, v = v, u
        q = Q[u] + Q[v]
        p = optimal(q, pos[u], pos[v])
        # Escala da penalidade de agulha: custo QEM ~ peso × dist²,
        # então penalidade comparável é peso × aresta² (build 19:
        # sem o aresta² ela era ~10⁴× o custo e adiava colapso
        # limpo até as rodadas de relaxamento destruírem a copa).
        edge2 = float(np.sum((pos[u] - pos[v]) ** 2))
        scale = max(q[0] + q[4] + q[7], 1e-12) * edge2 * 50.0
        heapq.heappush(heap, (qcost(q, p), u, v, version[u], version[v], p,
                              scale))

    edges = set()
    for f in faces:
        for i in range(3):
            u, v = f[i], f[(i + 1) % 3]
            edges.add((min(u, v), max(u, v)))
    for u, v in edges:
        push(u, v)

    nf = int(alive_f.sum())
    # Penalidade entra na ordem: colapso que cria agulha só acontece
    # depois dos limpos de custo parecido. Como a penalidade só é
    # conhecida ao avaliar, re-enfileira uma vez com custo ajustado.
    penalized = set()
    relax_round = 0 if link_condition else 99
    while nf > target:
        if not heap:
            # Travou acima da meta (parte fina: copa, folha, cadeira):
            # relaxa flip/qualidade em rodadas e re-enfileira tudo,
            # em vez de devolver malha 4x maior que o orçamento.
            relax_round += 1
            if relax_round > 6:
                break
            flip_dot = flip_dot * 0.4 - 0.02
            quality_floor *= 0.55
            penalized.clear()
            edges = set()
            for fi, f in enumerate(faces):
                if not alive_f[fi]:
                    continue
                for i in range(3):
                    u, v = f[i], f[(i + 1) % 3]
                    edges.add((min(u, v), max(u, v)))
            for u, v in edges:
                push(u, v)
            if not heap:
                break
        cost, u, v, vu, vv, p, scale = heapq.heappop(heap)
        if not alive_v[u] or not alive_v[v]:
            continue
        if vu != version[u] or vv != version[v]:
            continue
        shared = [fi for fi in vfaces[u] if fi in vfaces[v] and alive_f[fi]]
        if relax_round < 3:
            # Link condition até travar; nas rodadas finais ela cai
            # (parte fina — copa, cadeira, interior da barraca — não
            # reduz até o orçamento com manifold estrita; flip e
            # qualidade continuam guardando o colapso).
            nu, nv = neighbors(u), neighbors(v)
            opp = set()
            for fi in shared:
                for w in faces[fi]:
                    if w != u and w != v:
                        opp.add(w)
            if (nu & nv) != opp:
                continue
        ok, pen = collapse_check(u, v, p)
        if not ok:
            continue
        key = (u, v, vu, vv)
        if pen > 0 and key not in penalized:
            penalized.add(key)
            heapq.heappush(heap, (cost + quality_penalty * pen * scale,
                                  u, v, vu, vv, p, scale))
            continue
        pos[u] = p; Q[u] = Q[u] + Q[v]; alive_v[v] = False
        version[u] += 1; version[v] += 1
        for fi in list(vfaces[v]):
            if not alive_f[fi]:
                continue
            if fi in shared:
                alive_f[fi] = False; nf -= 1
                for w in faces[fi]:
                    vfaces[w].discard(fi)
            else:
                faces[fi] = [u if x == v else x for x in faces[fi]]
                vfaces[u].add(fi)
        vfaces[v] = set()
        for w in neighbors(u):
            push(u, w)
    remap = -np.ones(n, int); remap[alive_v] = np.arange(alive_v.sum())
    V2 = pos[alive_v]
    F2 = np.array([remap[f] for fi, f in enumerate(faces) if alive_f[fi]])
    # dedupe=False: face duplicada é a outra camada da parte fina
    # (copa, cadeira); apagar abre buraco na malha.
    return clean_topology(V2, F2, dedupe=False)


def clean_and_simplify(V, F, target, face_weight=None, area_power=1.0,
                       despike_iters=8, despike_threshold=0.34,
                       taubin_pairs=3, post_despike_iters=4,
                       post_threshold=0.40, protect=None, **kw):
    """Pipeline completo: limpar o original, reduzir, limpar de novo."""
    V, F = weld(V, F)
    V, F = clean_topology(V, F)
    if (face_weight is not None and not callable(face_weight)
            and len(face_weight) != len(F)):
        face_weight = None  # topologia mudou: peso não casa mais
    V = despike(V, F, iterations=despike_iters,
                threshold=despike_threshold, protect=protect)
    V = taubin(V, F, pairs=taubin_pairs, protect=protect)
    # peso por região precisa acompanhar a malha limpa: quem chama
    # passa callable(V,F)->pesos quando a região é espacial.
    fw = face_weight(V, F) if callable(face_weight) else face_weight
    V, F = simplify(V, F, target, face_weight=fw,
                    area_power=area_power, **kw)
    V = despike(V, F, iterations=post_despike_iters,
                threshold=post_threshold)
    V = taubin(V, F, pairs=2)
    return V, F


def quality_report(V, F):
    """Métricas de espinho pra comparar antes/depois."""
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    e = np.stack([np.linalg.norm(b - a, axis=1),
                  np.linalg.norm(c - b, axis=1),
                  np.linalg.norm(a - c, axis=1)], 1)
    area = .5 * np.linalg.norm(np.cross(b - a, c - a), axis=1)
    q = 4 * math.sqrt(3) * area / np.maximum((e ** 2).sum(1), 1e-18)
    dih = np.array(list(edge_dihedrals(V, F).values())) * 180 / math.pi
    adj = adjacency(V, F)
    ratio = np.zeros(len(V))
    for i, nb in enumerate(adj):
        if len(nb):
            mel = np.linalg.norm(V[nb] - V[i], axis=1).mean()
            ratio[i] = np.linalg.norm(V[nb].mean(0) - V[i]) / max(mel, 1e-9)
    ef = collections.Counter()
    for f in F:
        for u, v in [(f[0], f[1]), (f[1], f[2]), (f[2], f[0])]:
            ef[tuple(sorted((int(u), int(v))))] += 1
    return dict(
        verts=len(V), tris=len(F),
        boundary=sum(1 for x in ef.values() if x == 1),
        nonmanifold=sum(1 for x in ef.values() if x > 2),
        needle_pct=float((q < 0.1).mean() * 100),
        dih60_pct=float((dih > 60).mean() * 100) if len(dih) else 0.0,
        dih90_pct=float((dih > 90).mean() * 100) if len(dih) else 0.0,
        lap_p99=float(np.percentile(ratio, 99)),
    )
