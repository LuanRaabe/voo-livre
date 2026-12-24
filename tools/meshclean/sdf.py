#!/usr/bin/env python3
# Remesh volumétrico (build 19): SDF + marching tetrahedra.
#
# Por que: a franja de pena da asa/rabo das aves não é ruído de
# vértice — é geometria (sulcos entre penas esculpidos no GLB).
# Suavizar amassa os sulcos uns contra os outros e vira crumple;
# reduzir amplifica. O campo de distância com blur de ~1 voxel
# derrete sulco fino (< ~2 voxels) e devolve um painel limpo e
# fofo, mantendo silhueta, bico e pés. É a limpeza de verdade
# pras aves; props de quina viva (barraca, palmeira, guarda-sol)
# continuam no pipeline de despike+QEM (meshclean.py).
#
# Método: amostras densas na superfície -> grade de ocupação ->
# flood fill do exterior -> distância assinada (EDT) -> blur
# gaussiano -> marching tetrahedra no iso 0 -> cluster de
# vértices (pré-decimação barata da malha uniforme) -> QEM.
import numpy as np
from scipy import ndimage

from meshclean import clean_topology, simplify, despike, taubin


def _sample_surface(V, F, n=500000, seed=1):
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    area = .5 * np.linalg.norm(np.cross(b - a, c - a), axis=1)
    rng = np.random.default_rng(seed)
    idx = rng.choice(len(F), size=n, p=area / area.sum())
    u = rng.random((n, 1)); v = rng.random((n, 1))
    su = np.sqrt(u)
    return a[idx] * (1 - su) + b[idx] * (su * (1 - v)) + c[idx] * (su * v)


_TETS = [(0, 1, 2, 6), (0, 1, 5, 6), (0, 4, 5, 6),
         (0, 4, 7, 6), (0, 3, 7, 6), (0, 2, 3, 6)]
_CORN = np.array([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0],
                  [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]])


def _marching_tets(phi, lo, vox, iso=0.0):
    # Cubos que cruzam o iso (min/max dos 8 cantos via shifts).
    cmin = phi[:-1, :-1, :-1].copy(); cmax = cmin.copy()
    for dx, dy, dz in _CORN[1:]:
        sl = phi[dx:dx + cmin.shape[0] or None,
                 dy:dy + cmin.shape[1] or None,
                 dz:dz + cmin.shape[2] or None]
        # shapes casam porque phi tem +1 em cada eixo
        sl = phi[dx:dx + phi.shape[0] - 1, dy:dy + phi.shape[1] - 1,
                 dz:dz + phi.shape[2] - 1]
        np.minimum(cmin, sl, out=cmin); np.maximum(cmax, sl, out=cmax)
    cubes = np.argwhere((cmin < iso) & (cmax > iso))
    verts = {}; Vlist = []; Flist = []

    def vid(p):
        k = (round(float(p[0]), 5), round(float(p[1]), 5),
             round(float(p[2]), 5))
        i = verts.get(k)
        if i is None:
            i = len(Vlist); verts[k] = i; Vlist.append(p)
        return i

    for ci, cj, ck in cubes:
        corner_phi = np.array([phi[ci + dx, cj + dy, ck + dz]
                               for dx, dy, dz in _CORN])
        corner_pos = lo + (np.array([ci, cj, ck]) + _CORN) * vox
        for tet in _TETS:
            tp = corner_pos[list(tet)]; tv = corner_phi[list(tet)]
            inside = [i for i in range(4) if tv[i] < iso]
            outside = [i for i in range(4) if tv[i] >= iso]
            if not inside or not outside:
                continue

            def interp(i, j):
                t = (iso - tv[i]) / (tv[j] - tv[i])
                return tp[i] + t * (tp[j] - tp[i])

            # Orientação: normal de dentro pra fora do sólido.
            # (Sem isto cada triângulo nasce com winding aleatório:
            # diedro ~180° em metade das arestas e sombreamento
            # amassado, mesmo com a geometria certa.)
            out_dir = tp[outside].mean(0) - tp[inside].mean(0)

            def emit(pts):
                n = np.cross(pts[1] - pts[0], pts[2] - pts[0])
                if float(n @ out_dir) < 0:
                    pts = pts[::-1]
                Flist.append([vid(p) for p in pts])

            if len(inside) == 1:
                i = inside[0]
                emit([interp(i, j) for j in outside])
            elif len(inside) == 3:
                i = outside[0]
                emit([interp(i, j) for j in inside])
            else:
                a, b = inside; c, d = outside
                ac, ad = interp(a, c), interp(a, d)
                bc, bd = interp(b, c), interp(b, d)
                emit([ac, bc, bd]); emit([ac, bd, ad])
    V = np.array(Vlist); F = np.array(Flist)
    vol = np.sum(np.cross(V[F[:, 0]], V[F[:, 1]]) * V[F[:, 2]]) / 6
    if vol < 0:
        F = F[:, ::-1]
    return clean_topology(V, F)


def sdf_remesh(V, F, res=176, sigma=1.0):
    """Malha limpa (ainda densa) a partir do campo de distância."""
    lo = V.min(0); hi = V.max(0)
    pad = 0.06 * (hi - lo).max(); lo = lo - pad; hi = hi + pad
    vox = (hi - lo).max() / res
    dims = np.ceil((hi - lo) / vox).astype(int) + 1
    pts = _sample_surface(V, F)
    ijk = np.floor((pts - lo) / vox).astype(int)
    surf = np.zeros(dims, bool)
    surf[ijk[:, 0], ijk[:, 1], ijk[:, 2]] = True
    barrier = ndimage.binary_dilation(surf, iterations=1)
    lab, _ = ndimage.label(~barrier)
    border = set(np.unique(np.concatenate([
        lab[0].ravel(), lab[-1].ravel(), lab[:, 0].ravel(),
        lab[:, -1].ravel(), lab[:, :, 0].ravel(), lab[:, :, -1].ravel()])))
    outside = np.isin(lab, list(border - {0}))
    inside = ~outside
    phi = (ndimage.distance_transform_edt(~inside)
           - ndimage.distance_transform_edt(inside))
    phi = ndimage.gaussian_filter(phi, sigma)
    return _marching_tets(phi, lo, vox)


def vertex_cluster(V, F, cell):
    """Pré-decimação por grade: vértices na mesma célula viram um
    (centroide). Na malha uniforme do marching tets isso corta
    3-5x sem criar espinho, e o QEM depois trabalha leve."""
    key = np.floor(V / cell).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    V2 = np.zeros((inv.max() + 1, 3)); cnt = np.zeros(len(V2))
    np.add.at(V2, inv, V); np.add.at(cnt, inv, 1)
    V2 /= cnt[:, None]
    return clean_topology(V2, inv[F])


def sdf_clean_and_simplify(V, F, target, face_weight=None, res=176,
                           sigma=1.0, cluster_cell=0.02):
    V, F = sdf_remesh(V, F, res=res, sigma=sigma)
    # A malha do marching tets vem em degrau de voxel: Taubin
    # uniforme (sem preservação de quina — não há quina viva aqui)
    # apaga o degrau antes de reduzir.
    V = taubin(V, F, pairs=10, crease_deg=180.0)
    V, F = vertex_cluster(V, F, cluster_cell)
    V = taubin(V, F, pairs=4, crease_deg=180.0)
    fw = face_weight(V, F) if callable(face_weight) else face_weight
    # Sem link condition: com ela a ordem dos colapsos desequilibra
    # e a malha amassa (medido no guarda-sol e no corvo, build 19).
    V, F = simplify(V, F, target, face_weight=fw, area_power=1.0,
                    free_optimal=0.35, flip_dot=0.05, link_condition=False)
    V = despike(V, F, iterations=6, threshold=0.30)
    V = taubin(V, F, pairs=3)
    return V, F
