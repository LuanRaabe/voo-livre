#!/usr/bin/env python3
"""Pombo construído por peças (build 72) — SÓ DEBUG, pra aprovação.

Mesmo jeito limpo do correio/prédios (build 71): nada de malha
gerada ondulada (massinha do Hunyuan). O pombo bonitinho é
montado por código em peças de superfície controlada e lisa —
corpo e cabeça em loft de anéis elípticos com normal suave,
faixa iridescente do pescoço em anéis chapados (verde/teal/
roxo), asas em painel sólido com as duas barras escuras e
primárias em leque, rabo em leque de penas, bico com cere
branca, pernas e pés vermelhos — UV pontual no atlas de paleta
256², AO assado em COLOR_0, 1 material (pipeline do correio).

Rig próprio de 9 ossos com os MESMOS nomes e pivôs do pombo
atual (organic.py/generatedModel.ts), no mesmo referencial de
malha (coluna ~(0, 0,72, 0,69), asa em V no repouso, pés em
y=-0,79): as animações atuais (bater asas sempre, fechar no
chão, andar, ciscar, dormir) rodam sem ajuste, só a cabeça já
nasce reta e simétrica (sem endireitar a referência virada).
Pesos por peça com mistura suave nas juntas (ombro, cotovelo,
pescoço, raiz do rabo/perna), pra não rasgar ao animar.

NÃO substitui o pombo do jogo: entra como asset `pombo-novo`,
só no menu de debug, pra comparar lado a lado com o atual.
Saídas: assets/pombo-novo.glb, referencias/pombo-novo.glb.gz.b64
e a métrica em src/assets/assetMetrics.ts.
Uso: python3 tools/assets-pipeline/pombo.py
"""
import base64
import gzip
import math
import struct
from pathlib import Path

import numpy as np

from glblib import Atlas, GlbWriter
from historia import update_metrics
from organic import BIRD_PARENTS, mat_inverse_bind, top4_weights

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'assets'
REFS = ROOT / 'referencias'

BONES = ['body', 'head', 'wingRInner', 'wingROuter', 'wingLInner',
         'wingLOuter', 'tail', 'legR', 'legL']
# Mesmos pivôs do pombo atual (pigeonModel.ts): compatibilidade
# total com generatedModel.ts sem tocar na animação.
PIVOTS = {
    'body': [0, 0, 0], 'head': [0, 0.23, 0.46],
    'wingRInner': [0.3, 0.02, 0.28],
    'wingROuter': [0.624, 0.427, 0.29],
    'wingLInner': [-0.3, 0.02, 0.28],
    'wingLOuter': [-0.624, 0.427, 0.29],
    'tail': [0, -0.52, -0.22],
    'legR': [0.13, -0.62, 0.16], 'legL': [-0.13, -0.62, 0.16],
}

# Referencial da malha (igual ao das aves geradas): +x lateral,
# +y cima, +z frente; coluna inclinada, dorsal perpendicular.
SPINE = np.array([0, 0.72, 0.69])
SPINE = SPINE / np.linalg.norm(SPINE)
DORSAL = np.array([0, 0.69, -0.72])
DORSAL = DORSAL / np.linalg.norm(DORSAL)
LATERAL = np.array([1.0, 0, 0])

PALETTE = [
    ('body', 0xaebfd4), ('belly', 0xd6e2ee), ('side', 0xb8c9da),
    ('head', 0x9db4cc), ('cheek', 0xb4c8dc),
    ('neckGreen', 0x0fb56b), ('neckTeal', 0x0d9488),
    ('neckPurple', 0x6d3bd1),
    ('wing', 0x96abc4), ('wingUnder', 0xc4d3e2),
    ('bar', 0x33415e), ('primary', 0x647b97),
    ('primaryTip', 0x42536e), ('covert', 0x8299b4),
    ('tail', 0x8aa2ba), ('tailBand', 0x33415e),
    ('beak', 0xc98a94), ('beakLow', 0xb57683), ('cere', 0xf4f1ea),
    ('leg', 0xe23b3b), ('claw', 0x8a4a52),
]


def _n(v):
    v = np.array(v, dtype=float)
    return v / np.linalg.norm(v)


def _rot(axis, deg):
    """Rotação de Rodrigues (vetor -> vetor)."""
    a = _n(axis)
    t = math.radians(deg)
    c, s = math.cos(t), math.sin(t)

    def apply(v):
        v = np.array(v, dtype=float)
        return v * c + np.cross(a, v) * s + a * (a @ v) * (1 - c)
    return apply


class Pieces:
    """Acumula peças (vértices com pesos de skin + triângulos com
    cor de paleta e AO por vértice) e fecha com normais suaves
    com vinco, como o Mesh.finish do glblib."""

    def __init__(self):
        self.verts = []
        self.weights = []   # dict osso -> peso por vértice
        self.aos = []
        self.tris = []      # (a, b, c, cor)

    def vert(self, p, weights, ao=1.0):
        self.verts.append(np.array(p, dtype=float))
        self.weights.append(dict(weights))
        self.aos.append(float(ao))
        return len(self.verts) - 1

    def tri(self, a, b, c, color):
        self.tris.append((a, b, c, color))

    def quad(self, a, b, c, d, color):
        self.tri(a, b, c, color)
        self.tri(a, c, d, color)

    def loft(self, rings, color_fn, cap_start=None, cap_end=None):
        """Anéis de mesmo tamanho ligados em tubo. color_fn(seg,
        quad) -> cor do quad entre o anel seg e seg+1 na posição
        quad do anel. Tampas são cores (leque pro centroide)."""
        idx = [[self.vert(p, w, ao) for p, w, ao in ring]
               for ring in rings]
        n = len(rings[0])
        for seg in range(len(rings) - 1):
            for j in range(n):
                j1 = (j + 1) % n
                self.quad(idx[seg][j], idx[seg][j1],
                          idx[seg + 1][j1], idx[seg + 1][j],
                          color_fn(seg, j))
        for ring_i, cap, flip in ((0, cap_start, True),
                                  (-1, cap_end, False)):
            if cap is None:
                continue
            ring = rings[ring_i]
            center = np.mean([p for p, _w, _ao in ring], axis=0)
            weights = {}
            for _p, w, _ao in ring:
                for bone, value in w.items():
                    weights[bone] = weights.get(bone, 0) + value / n
            ao = float(np.mean([a for _p, _w, a in ring]))
            c = self.vert(center, weights, ao)
            for j in range(n):
                j1 = (j + 1) % n
                if flip:
                    self.tri(c, idx[ring_i][j1], idx[ring_i][j], cap)
                else:
                    self.tri(c, idx[ring_i][j], idx[ring_i][j1], cap)
        return idx

    def finish(self, atlas, crease_deg=55):
        verts = np.array(self.verts)
        tris = np.array([[a, b, c] for a, b, c, _ in self.tris])
        fn = np.cross(verts[tris[:, 1]] - verts[tris[:, 0]],
                      verts[tris[:, 2]] - verts[tris[:, 0]])
        fn_unit = fn / np.maximum(
            np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
        touching = [[] for _ in range(len(verts))]
        for fi, face in enumerate(tris):
            for vi in face:
                touching[int(vi)].append(fi)
        cos_min = math.cos(math.radians(crease_deg))
        full = np.zeros((len(verts), len(BONES)))
        for i, w in enumerate(self.weights):
            for bone, value in w.items():
                full[i, BONES.index(bone)] += value
        joints, weights = top4_weights(full)
        uv = {name: atlas.uv_fixed(name) for name in atlas.fixed}
        positions, normals, uvs, colors = [], [], [], []
        joint_list, weight_list, index = [], [], []
        seen = {}
        for fi, (a, b, c, color) in enumerate(self.tris):
            for vi in (a, b, c):
                acc = np.zeros(3)
                for fj in touching[vi]:
                    if fn_unit[fi] @ fn_unit[fj] >= cos_min:
                        acc += fn[fj]
                ln = np.linalg.norm(acc)
                normal = acc / ln if ln > 1e-12 else fn_unit[fi]
                key = (vi, color,
                       tuple(np.round(normal, 3)))
                ci = seen.get(key)
                if ci is None:
                    ci = len(positions)
                    seen[key] = ci
                    positions.append(tuple(verts[vi]))
                    normals.append(tuple(normal))
                    uvs.append(uv[color])
                    colors.append(self.aos[vi])
                    joint_list.append(
                        tuple(int(j) for j in joints[vi]))
                    weight_list.append(
                        tuple(float(x) for x in weights[vi]))
                index.append(ci)
        return (positions, normals, uvs, colors, index,
                joint_list, weight_list)


def _ellipse_ring(center, axis_u, ru, axis_v, rv, weights, seg=24,
                  ao_fn=None):
    ring = []
    for j in range(seg):
        t = j / seg * 2 * math.pi
        p = (np.array(center, dtype=float)
             + axis_u * (ru * math.cos(t))
             + axis_v * (rv * math.sin(t)))
        ao = ao_fn(t) if ao_fn else 1.0
        ring.append((p, weights, ao))
    return ring


def _body_ao(t):
    # ventre (sin t = -1) um pouco mais escuro, dorso claro
    return 0.88 + 0.12 * (0.5 + 0.5 * math.sin(t))


def build_body(p):
    # (centro y,z), raio lateral, raio dorso-ventre — barriga
    # rechonchuda, peito cheio, pescoço curto (referência).
    profile = [
        ((-0.46, -0.34), 0.10, 0.12),
        ((-0.44, -0.26), 0.26, 0.28),
        ((-0.38, -0.12), 0.38, 0.40),
        ((-0.28, 0.04), 0.44, 0.47),
        ((-0.14, 0.20), 0.43, 0.46),
        ((0.02, 0.34), 0.40, 0.42),
        ((0.14, 0.42), 0.34, 0.36),
        ((0.24, 0.47), 0.27, 0.29),
        ((0.32, 0.50), 0.20, 0.22),
    ]
    rings = []
    for i, ((y, z), rx, rp) in enumerate(profile):
        weights = {'body': 1.0}
        if i == len(profile) - 1:
            weights = {'body': 0.6, 'head': 0.4}
        rings.append(_ellipse_ring(
            (0, y, z), LATERAL, rx, DORSAL, rp, weights, ao_fn=_body_ao))

    def color(seg, j):
        t = (j + 0.5) / 24 * 2 * math.pi
        s = math.sin(t)
        if s < -0.45:
            return 'belly'
        if s < 0.05:
            return 'side'
        return 'body'
    p.loft(rings, color, cap_start='body', cap_end='body')


def build_neck_band(p):
    # Faixa iridescente: anéis um fio acima do corpo, roxo em
    # baixo -> teal -> verde junto à cabeça (referência).
    profile = [
        ((0.09, 0.385), 0.375, 0.395, {'body': 1.0}),
        ((0.155, 0.43), 0.335, 0.355, {'body': 0.75, 'head': 0.25}),
        ((0.215, 0.465), 0.30, 0.32, {'body': 0.45, 'head': 0.55}),
        ((0.275, 0.49), 0.272, 0.292, {'body': 0.15, 'head': 0.85}),
        ((0.335, 0.505), 0.248, 0.268, {'head': 1.0}),
    ]
    rings = [_ellipse_ring((0, y, z), LATERAL, rx, DORSAL, rp, w,
                           ao_fn=_body_ao)
             for (y, z), rx, rp, w in profile]
    seg_colors = ['neckPurple', 'neckTeal', 'neckGreen', 'neckGreen']
    p.loft(rings, lambda seg, j: seg_colors[seg])


def build_head(p):
    axis = _n([0, 0.88, 0.47])          # cabeça erguida, leve frente
    face = _n([0, -0.47, 0.88])         # direção do rosto
    center = np.array([0, 0.40, 0.50])
    # (altura no eixo, raio lateral, raio rosto-nuCA): bochecha
    # cheia na linha dos olhos, coroa redonda, saia no pescoço.
    profile = [
        (-0.20, 0.13, 0.12), (-0.12, 0.21, 0.19),
        (-0.04, 0.26, 0.235), (0.04, 0.275, 0.25),
        (0.12, 0.26, 0.24), (0.20, 0.225, 0.21),
        (0.27, 0.16, 0.155), (0.32, 0.07, 0.07),
        (0.345, 0.006, 0.006),
    ]
    rings = []
    for i, (h, rx, rf) in enumerate(profile):
        weights = {'head': 1.0}
        if i == 0:
            weights = {'head': 0.7, 'body': 0.3}
        rings.append(_ellipse_ring(
            center + axis * h, LATERAL, rx, face, rf, weights,
            ao_fn=lambda t: 0.94 + 0.06 * (0.5 + 0.5 * math.sin(t))))

    def color(seg, j):
        t = (j + 0.5) / 24 * 2 * math.pi
        # bochecha/queixo mais claros que a coroa
        return 'cheek' if math.sin(t) > 0.35 and seg < 4 else 'head'
    p.loft(rings, color, cap_start='head')

    # Bico curto rosado com cere branca (referência): loft
    # afunilando pra frente e levemente pra baixo.
    def beak(base, tip, r0, color_name, weights):
        direction = _n(np.array(tip) - np.array(base))
        side = LATERAL
        up = _n(np.cross(direction, side))
        rings = []
        for f, r in ((0.0, r0), (0.45, r0 * 0.78), (0.8, r0 * 0.45),
                     (1.0, 0.008)):
            c = np.array(base) + (np.array(tip) - np.array(base)) * f
            rings.append(_ellipse_ring(
                c, side, r, up, r * 0.82, weights, seg=14))
        p.loft(rings, lambda seg, j: color_name, cap_start=color_name)

    beak((0, 0.395, 0.70), (0, 0.335, 0.90), 0.078, 'beak',
         {'head': 1.0})
    beak((0, 0.335, 0.70), (0, 0.315, 0.855), 0.052, 'beakLow',
         {'head': 1.0})
    # cere: calotinha branca na base do bico de cima
    cere_center = np.array([0, 0.44, 0.725])
    rings = []
    for h, r in ((-0.045, 0.02), (-0.02, 0.062), (0.015, 0.07),
                 (0.045, 0.045), (0.065, 0.008)):
        rings.append(_ellipse_ring(
            cere_center + np.array([0, 0.35, 0.94]) * h,
            LATERAL, r * 1.15, np.array([0, 0.94, -0.35]), r * 0.72,
            {'head': 1.0}, seg=14))
    p.loft(rings, lambda seg, j: 'cere', cap_start='cere')


def _feather(p, base, direction, width_axis, length, width,
             thickness, colors, weights_fn, ao=1.0):
    """Pena achatada afunilando: painel sólido de 3 trechos,
    colors por trecho (base -> ponta)."""
    direction = _n(direction)
    width_axis = _n(width_axis)
    normal = _n(np.cross(direction, width_axis))
    profile = [(0.0, 0.55), (0.35, 1.0), (0.7, 0.92), (1.0, 0.30)]
    top, bottom = [], []
    for f, wf in profile:
        c = np.array(base, dtype=float) + direction * (length * f)
        half = width / 2 * wf
        t = thickness / 2 * (1 - 0.55 * f)
        w = weights_fn(f)
        top.append([p.vert(c - width_axis * half + normal * t, w, ao),
                    p.vert(c + width_axis * half + normal * t, w, ao)])
        bottom.append([
            p.vert(c - width_axis * half - normal * t, w, ao * 0.82),
            p.vert(c + width_axis * half - normal * t, w, ao * 0.82)])
    for seg in range(len(profile) - 1):
        color = colors[min(seg, len(colors) - 1)]
        # topo, baixo e bordas laterais
        p.quad(top[seg][0], top[seg][1], top[seg + 1][1],
               top[seg + 1][0], color)
        p.quad(bottom[seg][1], bottom[seg][0], bottom[seg + 1][0],
               bottom[seg + 1][1], color)
        p.quad(bottom[seg][0], top[seg][0], top[seg + 1][0],
               bottom[seg + 1][0], color)
        p.quad(top[seg][1], bottom[seg][1], bottom[seg + 1][1],
               top[seg + 1][1], color)
    # ponta fechada
    p.quad(top[-1][0], top[-1][1], bottom[-1][1], bottom[-1][0],
           colors[-1])


def build_wing(p, side):
    """Asa em V no repouso (mesma pose do pombo atual): painel
    sólido com corda ao longo da coluna, duas barras escuras no
    segmento externo e primárias em leque na borda de fuga.
    side=+1 direita (espelho exato da esquerda, como no
    pipeline atual — wingQuat conta com isso)."""
    inner = 'wingRInner' if side > 0 else 'wingLInner'
    outer = 'wingROuter' if side > 0 else 'wingLOuter'
    span_dir = _n([side * 0.62, 0.78, 0.02])   # wingRestU
    shoulder = np.array([side * 0.26, -0.02, 0.30])
    chord_dir = -SPINE                          # ataque -> fuga
    normal = _n(np.cross(span_dir, chord_dir))
    if normal @ DORSAL < 0:
        normal = -normal
    # estações ao longo da envergadura: (L, corda, espessura)
    stations = [
        (0.0, 0.62, 0.055), (0.14, 0.60, 0.052), (0.28, 0.56, 0.048),
        (0.42, 0.52, 0.044), (0.553, 0.48, 0.040), (0.68, 0.44, 0.034),
        (0.80, 0.40, 0.030), (0.92, 0.34, 0.025), (1.02, 0.27, 0.020),
        (1.125, 0.16, 0.014),
    ]

    def weights_at(length):
        if length < 0.14:
            k = length / 0.14
            return {'body': 0.5 - 0.35 * k, inner: 0.5 + 0.35 * k}
        if length < 0.42:
            return {inner: 1.0}
        if length < 0.68:
            k = (length - 0.42) / 0.26
            return {inner: 1 - k, outer: k}
        return {outer: 1.0}

    def center_at(length):
        sweep = 0.06 * (length / 1.125) ** 2
        return shoulder + span_dir * length + np.array([0, 0, -sweep])

    # grade topo/baixo: frações da corda com camber no topo
    fracs = [0.0, 0.25, 0.5, 0.75, 1.0]
    top, bottom = [], []
    for length, chord, thick in stations:
        center = center_at(length)
        leading = center + SPINE * (chord * 0.38)
        w = weights_at(length)
        t_row, b_row = [], []
        for f in fracs:
            point = (leading + chord_dir * (chord * f)
                     + normal * 0.035)
            camber = math.sin(math.pi * f) * 0.018
            t_row.append(p.vert(
                point + normal * (thick / 2 + camber), w, 1.0))
            b_row.append(p.vert(
                point - normal * (thick / 2 * (1 - 0.5 * f)), w, 0.8))
        top.append(t_row)
        bottom.append(b_row)

    def bar_color(seg):
        mid = (stations[seg][0] + stations[seg + 1][0]) / 2
        if 0.58 <= mid <= 0.74 or 0.86 <= mid <= 0.97:
            return 'bar'
        return 'wing'

    for seg in range(len(stations) - 1):
        color = bar_color(seg)
        for j in range(len(fracs) - 1):
            # topo (normal dorsal) e baixo (claro)
            if side > 0:
                p.quad(top[seg][j + 1], top[seg][j], top[seg + 1][j],
                       top[seg + 1][j + 1], color)
                p.quad(bottom[seg][j], bottom[seg][j + 1],
                       bottom[seg + 1][j + 1], bottom[seg + 1][j],
                       'wingUnder' if color == 'wing' else color)
            else:
                p.quad(top[seg][j], top[seg][j + 1],
                       top[seg + 1][j + 1], top[seg + 1][j], color)
                p.quad(bottom[seg][j + 1], bottom[seg][j],
                       bottom[seg + 1][j], bottom[seg + 1][j + 1],
                       'wingUnder' if color == 'wing' else color)
        # bordas de ataque e de fuga
        for j, flip in ((0, False), (len(fracs) - 1, True)):
            quad = [top[seg][j], bottom[seg][j],
                    bottom[seg + 1][j], top[seg + 1][j]]
            if (side > 0) != flip:
                quad = quad[::-1]
            p.quad(*quad, color)
    # ponta fechada
    tip = [top[-1][0], top[-1][-1], bottom[-1][-1], bottom[-1][0]]
    if side < 0:
        tip = tip[::-1]
    p.quad(*tip, 'primaryTip')

    # Primárias: leque na borda de fuga do segmento externo,
    # girando da direção da corda pra direção da envergadura.
    for i in range(6):
        length = 0.60 + i * 0.095
        chord = 0.46 - i * 0.035
        center = center_at(length)
        base = (center + SPINE * (chord * 0.38)
                + chord_dir * (chord * 0.82) + normal * 0.035)
        angle = 58 - i * 9  # graus da corda pra envergadura
        direction = _rot(normal, side * angle)(chord_dir)
        width_axis = _n(np.cross(normal, direction))
        _feather(p, base, direction, width_axis, 0.36 - i * 0.012, 0.10,
                 0.016, ['primary', 'primary', 'primaryTip'],
                 lambda f, i=i: ({inner: 0.3, outer: 0.7}
                                 if i == 0 else {outer: 1.0}))
    # Secundárias curtas no segmento interno (camada da referência)
    for i in range(4):
        length = 0.18 + i * 0.11
        chord = 0.58 - i * 0.03
        center = center_at(length)
        base = (center + SPINE * (chord * 0.38)
                + chord_dir * (chord * 0.85) + normal * 0.035)
        direction = _rot(normal, side * 42)(chord_dir)
        width_axis = _n(np.cross(normal, direction))
        _feather(p, base, direction, width_axis, 0.24, 0.11, 0.016,
                 ['covert', 'covert', 'primary'],
                 lambda f: {inner: 1.0})


def build_tail(p):
    base = np.array([0, -0.48, -0.28])
    tail_dir = _n([0, -0.70, -0.71])
    for i in range(-3, 4):
        direction = _rot(DORSAL, i * 11)(tail_dir)
        width_axis = _n(np.cross(direction, DORSAL))
        length = 0.60 - abs(i) * 0.035
        start = base + LATERAL * (i * 0.055) + DORSAL * (-0.012 * abs(i))
        _feather(
            p, start, direction, width_axis, length, 0.115, 0.02,
            ['tail', 'tail', 'tailBand'],
            lambda f: {'body': 0.35 * (1 - f), 'tail': 0.65 + 0.35 * f},
            ao=0.95)


def build_leg(p, side):
    leg = 'legR' if side > 0 else 'legL'
    x = side * 0.13
    # coxa emplumada saindo da barriga
    rings = []
    for (y, z), r, w in [
            ((-0.50, 0.18), 0.09, {'body': 0.7, leg: 0.3}),
            ((-0.60, 0.165), 0.075, {'body': 0.3, leg: 0.7}),
            ((-0.68, 0.16), 0.055, {leg: 1.0})]:
        rings.append(_ellipse_ring(
            (x, y, z), LATERAL, r, np.array([0, 0, 1.0]), r * 1.15,
            w, seg=14, ao_fn=lambda t: 0.9))
    p.loft(rings, lambda seg, j: 'belly', cap_end='belly')
    # canela vermelha
    rings = []
    for (y, z), r in [((-0.66, 0.16), 0.034), ((-0.76, 0.17), 0.030)]:
        rings.append(_ellipse_ring(
            (x, y, z), LATERAL, r, np.array([0, 0, 1.0]), r,
            {leg: 1.0}, seg=10))
    p.loft(rings, lambda seg, j: 'leg')
    # pé: 3 dedos pra frente em leque + 1 pra trás, com garra;
    # sola em y=-0,79, igual ao pombo atual (pés no chão).
    foot = np.array([x, -0.762, 0.17])
    for angle, length in ((-38, 0.125), (0, 0.14), (38, 0.125),
                          (180, 0.07)):
        direction = _rot([0, 1, 0], angle)(np.array([0, -0.10, 1.0]))
        width_axis = _n(np.cross(direction, [0, 1, 0]))
        _feather(p, foot, direction, width_axis, length, 0.056,
                 0.032, ['leg', 'leg', 'leg'],
                 lambda f: {leg: 1.0}, ao=0.96)
        if angle != 180:
            tip = foot + _n(direction) * length
            claw_dir = _rot([0, 1, 0], angle)(np.array([0, -0.35, 1.0]))
            _feather(p, tip, claw_dir, width_axis, 0.04, 0.026,
                     0.02, ['claw'], lambda f: {leg: 1.0}, ao=0.96)


def build_pombo_novo():
    atlas = Atlas([])
    for name, color in PALETTE:
        atlas.color(name, color)
    p = Pieces()
    build_body(p)
    build_neck_band(p)
    build_head(p)
    build_wing(p, -1)
    build_wing(p, 1)
    build_tail(p)
    build_leg(p, -1)
    build_leg(p, 1)
    (positions, normals, uvs, colors, index,
     joints, weights) = p.finish(atlas)

    writer = GlbWriter(
        atlas.png(), generator='voo-livre pombo construído (build 72)',
        material_name='atlas-paleta', texture_name='pombo-novo-paleta')
    mesh_idx, tris = writer.add_mesh(
        'pombo-novo', positions, normals, uvs, colors, index,
        joints=joints, weights=weights, quantized=False)
    parents = [BIRD_PARENTS[b] for b in BONES]
    local = []
    for i, bone in enumerate(BONES):
        if parents[i] >= 0 and 'Outer' in bone:
            local.append([PIVOTS[bone][j] - PIVOTS[BONES[parents[i]]][j]
                          for j in range(3)])
        else:
            local.append(list(PIVOTS[bone]))
    bone_nodes = [writer.add_node(bone, translation=local[i])
                  for i, bone in enumerate(BONES)]
    for i, bone in enumerate(BONES):
        if parents[i] >= 0:
            writer.nodes[bone_nodes[parents[i]]].setdefault(
                'children', []).append(bone_nodes[i])
    ibm, _world = mat_inverse_bind(local, parents)
    ibm_view = writer.add_view(ibm.astype('<f4').tobytes())
    ibm_acc = writer.add_accessor(ibm_view, 5126, len(BONES), 'MAT4')
    writer.skins.append({'name': 'pombo-novo-skin',
                         'joints': bone_nodes,
                         'inverseBindMatrices': ibm_acc,
                         'skeleton': bone_nodes[0]})
    mesh_node = writer.add_node('pombo-novo', mesh=mesh_idx, skin=0,
                                children=[bone_nodes[0]])
    writer.extras = {
        'build': 72, 'tris': tris, 'drawCalls': 1,
        'origem': 'construído por peças (pipeline do correio/prédio): '
                  'loft liso + atlas de paleta + AO, só debug',
        'atlas': '256x256 paleta por peça',
        'ao': 'COLOR_0 assado por vértice',
        'bones': BONES, 'variantBandRows': 0,
    }
    ASSETS.mkdir(exist_ok=True)
    path = ASSETS / 'pombo-novo.glb'
    size = writer.write(path, [mesh_node])
    # cópia versionada (binário fora do Git, como os outros)
    encoded = base64.b64encode(
        gzip.compress(path.read_bytes(), mtime=0)).decode()
    (REFS / 'pombo-novo.glb.gz.b64').write_text(encoded)
    metrics = {
        'tris': tris, 'verts': len(positions), 'drawCalls': 1,
        'variantBandRows': 0, 'bytes': size, 'budget': 3500,
        'beforeTris': 2824, 'beforeChars': 0,
        'uniqueTris': tris, 'uniquePrimitives': 1,
    }
    print('pombo-novo', metrics)
    return metrics


if __name__ == '__main__':
    update_metrics({'pombo-novo': build_pombo_novo()})
