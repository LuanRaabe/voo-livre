#!/usr/bin/env python3
"""Criaturas novas (build 52): galinha rechonchuda de asinhas curtas
e dragãozinho quadrúpede de asas bem largas, na identidade do jogo
(low-poly fofo, cores chapadas, atlas-paleta 256², AO assado em
COLOR_0, 1 material, GLB fonte única debug+jogo).

Rota de geração: procedural no pipeline do carro (glblib), como os
props aprovados — sem gastar o último rig grátis do AFK nem depender
de cota do Hunyuan. Skin própria por criatura (galinha: os mesmos
9 ossos das aves; dragão: 11 ossos quadrúpede), pesos rígidos por
parte com raízes embutidas no corpo (junta limpa, sem membrana).
Animação por código em src/birds/creatureModel.ts, como as aves.
Entram só no menu de debug pra aprovação visual — não são jogáveis
ainda (espécies/menu intactos).

Uso: python3 tools/assets-pipeline/criaturas.py
Escreve assets/{galinha,dragao}{,-lod}.glb, as cópias versionadas
referencias/*.glb.gz.b64 e imprime as métricas (assetMetrics.ts).
"""
import base64
import gzip
import json
import math
from pathlib import Path

from glblib import Atlas, GlbWriter, Mesh, rot_matrix

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'assets'
REF = ROOT / 'referencias'
BUDGET = 2850        # mesmo orçamento das aves (~2,8k tri)
LOD_BUDGET = 1200


def _norm(v):
    length = math.hypot(*v) or 1.0
    return tuple(x / length for x in v)


def _cross(a, b):
    return (a[1] * b[2] - a[2] * b[1],
            a[2] * b[0] - a[0] * b[2],
            a[0] * b[1] - a[1] * b[0])


class Part(Mesh):
    """Uma parte rígida de um osso: primitivas do glblib + cone
    direcionado e polígono extrudado (crista, membrana, seta)."""

    def __init__(self, lod=False, ao_top=0.6):
        super().__init__(ao_base=0.70, ao_top=ao_top)
        self.lod = lod

    def _seg(self, seg, rings):
        # orçamento das aves (~2,8k tri): esfera cheia nasce com
        # seg-2/rings-2 do pedido; LOD corta de verdade (< metade).
        if self.lod:
            return max(5, seg - 6), max(4, rings - 4)
        return max(5, seg - 2), max(4, rings - 2)

    def ell(self, center, radii, uv, seg=10, rings=8, rot=None, ao=1.0):
        seg, rings = self._seg(seg, rings)
        self.sphere(center, radii, uv, seg=seg, rings=rings, rot=rot,
                    ao_extra=ao)

    def cyl(self, center, r_bottom, r_top, height, uv, seg=8, rot=None):
        seg = max(5, seg - 4) if self.lod else max(6, seg - 1)
        self.cylinder(center, r_bottom, r_top, height, uv, seg=seg,
                      rot=rot, cap_top=True, cap_bottom=True)

    def tube_pts(self, points, radii, uv, seg=8):
        seg = max(4, seg - 4) if self.lod else max(6, seg - 1)
        self.tube(points, radii, uv, seg=seg)

    def cone_dir(self, base, direction, length, r0, r1, uv, seg=8,
                 flatten=1.0):
        """Cone/trco ao longo de uma direção (bico, chifre, garra,
        espinho). flatten achata um eixo da seção (bico/espinho)."""
        seg = max(4, seg - 3) if self.lod else seg
        d = _norm(direction)
        up = (0, 1, 0) if abs(d[1]) < 0.9 else (1, 0, 0)
        u = _norm(_cross(d, up))
        v = _cross(u, d)
        tip = tuple(base[i] + d[i] * length for i in range(3))

        def ring(center, r):
            pts = []
            for k in range(seg):
                a = k / seg * 2 * math.pi
                off = tuple(u[i] * math.cos(a) * r
                            + v[i] * math.sin(a) * r * flatten
                            for i in range(3))
                pts.append(tuple(center[i] + off[i] for i in range(3)))
            return pts

        rb, rt = ring(base, r0), ring(tip, max(r1, 0.0015))
        for k in range(seg):
            k1 = (k + 1) % seg
            mid = tuple((rb[k][i] + rt[k][i]) / 2 for i in range(3))
            axis = tuple((base[i] + tip[i]) / 2 for i in range(3))
            outward = tuple(mid[i] - axis[i] for i in range(3))
            self.quad([rb[k], rb[k1], rt[k1], rt[k]], [uv] * 4, outward)
        # tampa da base (embutida no corpo, mas fecha a malha)
        for k in range(seg):
            k1 = (k + 1) % seg
            self.tri([base, rb[k1], rb[k]], [uv] * 3)
        if r1 > 0.004:
            for k in range(seg):
                k1 = (k + 1) % seg
                self.tri([tip, rt[k], rt[k1]], [uv] * 3)

    def extrude(self, pts, normal, thick, uv):
        """Polígono plano com espessura (crista, membrana da asa,
        pena do rabo, ponta de seta). Tampas em leque do centroide:
        serve pra forma em estrela (membrana recortada)."""
        n = _norm(normal)
        half = thick / 2
        front = [tuple(p[i] + n[i] * half for i in range(3)) for p in pts]
        back = [tuple(p[i] - n[i] * half for i in range(3)) for p in pts]
        cf = tuple(sum(p[i] for p in front) / len(front) for i in range(3))
        cb = tuple(sum(p[i] for p in back) / len(back) for i in range(3))
        for k in range(len(pts)):
            k1 = (k + 1) % len(pts)
            self.tri([cf, front[k], front[k1]], [uv] * 3)
            self.tri([cb, back[k1], back[k]], [uv] * 3)
            outward = _cross(n, tuple(pts[k1][i] - pts[k][i]
                                      for i in range(3)))
            self.quad([front[k], front[k1], back[k1], back[k]],
                      [uv] * 4, outward)


def _write_creature(name, bones, parents, pivots, parts, atlas,
                    budget, route, lod):
    """Funde as partes (pesos rígidos por osso) numa malha única
    com skin e escreve o GLB (float, como as aves)."""
    positions, normals, uvs, colors, index = [], [], [], [], []
    joints, weights = [], []
    for bone_idx, bone in enumerate(bones):
        part = parts[bone]
        p, n, u, c, idx = part.finish(crease_deg=58)
        base = len(positions)
        positions += p
        normals += n
        uvs += u
        colors += c
        index += [i + base for i in idx]
        joints += [(bone_idx, 0, 0, 0)] * len(p)
        weights += [(1.0, 0.0, 0.0, 0.0)] * len(p)
    # pivôs locais (relativos ao pai) + inverse bind por translação
    local, world = [], []
    for i, pivot in enumerate(pivots):
        if parents[i] < 0:
            local.append(list(pivot))
            world.append(list(pivot))
        else:
            local.append([pivot[j] - pivots[parents[i]][j]
                          for j in range(3)])
            world.append(list(pivot))
    w = GlbWriter(atlas.png(),
                  generator='voo-livre assets-pipeline (build 52)')
    mesh_idx, tris = w.add_mesh(
        name, positions, normals, uvs, colors, index,
        joints=joints, weights=weights, quantized=False)
    bone_nodes = [w.add_node(b, translation=local[i])
                  for i, b in enumerate(bones)]
    for i in range(len(bones)):
        if parents[i] >= 0:
            w.nodes[bone_nodes[parents[i]]].setdefault(
                'children', []).append(bone_nodes[i])
    ibm = []
    for pivot in world:
        m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0,
             -pivot[0], -pivot[1], -pivot[2], 1]
        ibm += m
    import struct
    ibm_view = w.add_view(struct.pack('<%df' % len(ibm), *ibm))
    ibm_acc = w.add_accessor(ibm_view, 5126, len(bones), 'MAT4')
    w.skins.append({'name': name + '-skin', 'joints': bone_nodes,
                    'inverseBindMatrices': ibm_acc,
                    'skeleton': bone_nodes[0]})
    mesh_node = w.add_node(name, mesh=mesh_idx, skin=0,
                           children=[bone_nodes[0]])
    w.extras = {'build': 52, 'tris': tris, 'drawCalls': 1,
                'atlas': '256x256 paleta compartilhada',
                'ao': 'COLOR_0 assado por vértice',
                'bones': bones, 'variantBandRows': atlas.band,
                'budget': budget, 'lod': lod, 'route': route}
    info = {'tris': tris, 'verts': len(positions), 'drawCalls': 1,
            'variantBandRows': atlas.band, 'budget': budget}
    return w, mesh_node, info


# ------------------------------------------------------------------
# Galinha rechonchuda, asinhas curtas (9 ossos, como as aves)
# ------------------------------------------------------------------
GALINHA_BONES = ['body', 'head', 'wingRInner', 'wingROuter',
                 'wingLInner', 'wingLOuter', 'tail', 'legR', 'legL']
GALINHA_PARENTS = [-1, 0, 0, 2, 0, 4, 0, 0, 0]
GALINHA_PIVOTS = [(0, 0.32, 0), (0, 0.46, 0.15),
                  (0.16, 0.41, 0.04), (0.23, 0.35, -0.07),
                  (-0.16, 0.41, 0.04), (-0.23, 0.35, -0.07),
                  (0, 0.43, -0.19), (0.09, 0.17, 0.02),
                  (-0.09, 0.17, 0.02)]
# variantes: branca / caramelo / cinza-azulada (corpo, asa/rabo, barriga)
GALINHA_VARIANTS = [
    [0xf6f1e7, 0xd99a55, 0x9fb0c0],
    [0xdcc7a4, 0xa96f36, 0x71869c],
    [0xfffaf0, 0xf3d9ae, 0xdbe4ec],
]


def build_galinha(lod=False):
    atlas = Atlas(GALINHA_VARIANTS)
    for name, color in [('crista', 0xd64550), ('bico', 0xf2a03d),
                        ('bico-escuro', 0xd97f26), ('olho', 0x1c1a17),
                        ('brilho', 0xffffff), ('bochecha', 0xf2a7a0)]:
        atlas.color(name, color)
    body_uv = atlas.uv_variant(0)
    wing_uv = atlas.uv_variant(1)
    belly_uv = atlas.uv_variant(2)
    red = atlas.uv_fixed('crista')
    beak = atlas.uv_fixed('bico')
    beak_dark = atlas.uv_fixed('bico-escuro')
    eye = atlas.uv_fixed('olho')
    glint = atlas.uv_fixed('brilho')
    cheek = atlas.uv_fixed('bochecha')
    parts = {b: Part(lod=lod, ao_top=0.55) for b in GALINHA_BONES}

    # corpo ovo gordo, peito pra frente/baixo, rabo empinado
    p = parts['body']
    p.ell((0, 0.33, -0.03), (0.205, 0.195, 0.235), body_uv,
          seg=14, rings=10, rot=rot_matrix(rx=-14))
    p.ell((0, 0.27, 0.13), (0.165, 0.155, 0.14), belly_uv,
          seg=11, rings=8)
    p.ell((0, 0.42, -0.16), (0.16, 0.14, 0.15), body_uv, seg=11, rings=8)
    p.ell((0, 0.45, 0.12), (0.115, 0.12, 0.115), body_uv, seg=10, rings=8)
    for s in (1, -1):  # coxinhas de pena
        p.ell((s * 0.11, 0.19, 0.03), (0.09, 0.10, 0.11), body_uv,
              seg=10, rings=8)

    # cabeça: crista, barbela, bico curto, olhos grandes
    p = parts['head']
    p.ell((0, 0.53, 0.19), (0.115, 0.11, 0.115), body_uv, seg=11, rings=8)
    p.ell((0, 0.49, 0.23), (0.10, 0.085, 0.09), belly_uv, seg=10, rings=8)
    comb = [(0, 0.60, 0.275), (0, 0.71, 0.25), (0, 0.685, 0.19),
            (0, 0.73, 0.16), (0, 0.685, 0.105), (0, 0.715, 0.06),
            (0, 0.64, 0.035), (0, 0.59, 0.10), (0, 0.59, 0.19)]
    p.extrude(comb, (1, 0, 0), 0.034, red)
    for s in (1, -1):
        p.ell((s * 0.036, 0.415, 0.265), (0.028, 0.052, 0.036), red,
              seg=8, rings=6)
    p.cone_dir((0, 0.518, 0.282), (0, -0.16, 1), 0.088, 0.043, 0.006,
               beak, seg=9, flatten=0.62)
    p.cone_dir((0, 0.488, 0.278), (0, -0.34, 1), 0.062, 0.033, 0.005,
               beak_dark, seg=8, flatten=0.5)
    for s in (1, -1):
        p.ell((s * 0.082, 0.555, 0.262), (0.030, 0.035, 0.027), eye,
              seg=9, rings=7, ao=1.2)
        if not lod:
            p.ell((s * 0.092, 0.572, 0.285), (0.010, 0.012, 0.008),
                  glint, seg=6, rings=5, ao=1.2)
            p.ell((s * 0.098, 0.498, 0.248), (0.016, 0.027, 0.036),
                  cheek, seg=7, rings=5)

    # asinhas curtas coladas no flanco, pontinhas de pena atrás
    for s, inner, outer in [(1, 'wingRInner', 'wingROuter'),
                            (-1, 'wingLInner', 'wingLOuter')]:
        parts[inner].ell((s * 0.185, 0.41, 0.03), (0.055, 0.085, 0.11),
                         wing_uv, seg=10, rings=8,
                         rot=rot_matrix(rz=s * -8))
        p = parts[outer]
        p.ell((s * 0.228, 0.335, -0.06), (0.046, 0.105, 0.155), wing_uv,
              seg=12, rings=9, rot=rot_matrix(rx=18, rz=s * 8))
        tips = [(0.27, -0.155), (0.295, -0.185)] if not lod else \
            [(0.285, -0.17)]
        for y, z in tips:
            p.ell((s * 0.232, y, z), (0.034, 0.068, 0.09), body_uv,
                  seg=8, rings=6, rot=rot_matrix(rx=38, rz=s * 6))

    # rabo empinado em leque
    p = parts['tail']
    for i, yaw in enumerate([-26, 0, 26] if lod else [-34, -17, 0, 17, 34]):
        a = math.radians(yaw)
        axis = _norm((math.sin(a) * 0.62, 0.78, -math.cos(a) * 0.62))
        side = _norm(_cross(axis, (0, 0, 1))) if abs(axis[2]) < 0.99 \
            else (1, 0, 0)
        base = (math.sin(a) * 0.03, 0.44, -0.20)
        length = 0.25 - abs(yaw) * 0.0012
        width = 0.042
        pts = []
        for t, wdt in [(0, 0.35), (0.45, 1.0), (0.8, 0.82), (1.0, 0.12)]:
            c = tuple(base[j] + axis[j] * length * t for j in range(3))
            pts.append(tuple(c[j] + side[j] * width * wdt
                             for j in range(3)))
        for t, wdt in [(0.8, 0.82), (0.45, 1.0), (0, 0.35)]:
            c = tuple(base[j] + axis[j] * length * t for j in range(3))
            pts.append(tuple(c[j] - side[j] * width * wdt
                             for j in range(3)))
        normal = _cross(axis, side)
        p.extrude(pts, normal, 0.02, wing_uv if i % 2 == 0 else body_uv)

    # perninhas curtas laranja, pés de três dedos
    for s, leg in [(1, 'legR'), (-1, 'legL')]:
        p = parts[leg]
        p.cyl((s * 0.09, 0.09, 0.02), 0.015, 0.019, 0.17, beak, seg=7)
        for yaw in (-36, 0, 36):
            a = math.radians(yaw)
            end = (s * 0.09 + math.sin(a) * 0.085, 0.013,
                   0.03 + math.cos(a) * 0.085)
            p.tube_pts([(s * 0.09, 0.02, 0.03), end], [0.0135, 0.009],
                       beak, seg=6)
        p.tube_pts([(s * 0.09, 0.02, 0.02), (s * 0.09, 0.013, -0.035)],
                   [0.012, 0.008], beak, seg=6)

    return _write_creature(
        'galinha', GALINHA_BONES, GALINHA_PARENTS, GALINHA_PIVOTS,
        parts, atlas, LOD_BUDGET if lod else BUDGET,
        'procedural no pipeline do carro (criaturas.py): corpo ovo, '
        'skin própria de 9 ossos, atlas-paleta com 3 variantes',
        lod)


# ------------------------------------------------------------------
# Dragãozinho quadrúpede, asas bem largas (11 ossos)
# ------------------------------------------------------------------
DRAGAO_BONES = ['body', 'head', 'wingRInner', 'wingROuter',
                'wingLInner', 'wingLOuter', 'tail',
                'legFR', 'legFL', 'legBR', 'legBL']
DRAGAO_PARENTS = [-1, 0, 0, 2, 0, 4, 0, 0, 0, 0, 0]
DRAGAO_PIVOTS = [(0, 0.40, 0), (0, 0.54, 0.32),
                 (0.13, 0.54, 0.08), (0.60, 0.74, 0.0),
                 (-0.13, 0.54, 0.08), (-0.60, 0.74, 0.0),
                 (0, 0.44, -0.32),
                 (0.14, 0.32, 0.22), (-0.14, 0.32, 0.22),
                 (0.15, 0.32, -0.24), (-0.15, 0.32, -0.24)]
# variantes: verde / azul / coral (corpo, barriga, membrana)
DRAGAO_VARIANTS = [
    [0x4da862, 0x5486cf, 0xdd6353],
    [0xf3e5b8, 0xd8e9f7, 0xf7ddc0],
    [0xa9deb2, 0xb4d2f2, 0xf6b3a6],
]


def build_dragao(lod=False):
    atlas = Atlas(DRAGAO_VARIANTS)
    for name, color in [('chifre', 0xf6ead2), ('olho', 0x1c1a17),
                        ('brilho', 0xffffff), ('narina', 0x3a2e28)]:
        atlas.color(name, color)
    body_uv = atlas.uv_variant(0)
    belly_uv = atlas.uv_variant(1)
    memb_uv = atlas.uv_variant(2)
    horn = atlas.uv_fixed('chifre')
    eye = atlas.uv_fixed('olho')
    glint = atlas.uv_fixed('brilho')
    dark = atlas.uv_fixed('narina')
    parts = {b: Part(lod=lod, ao_top=0.75) for b in DRAGAO_BONES}

    # tronco fofo de quatro patas, barriga clara, espinhos nas costas
    p = parts['body']
    p.ell((0, 0.42, -0.02), (0.20, 0.19, 0.31), body_uv,
          seg=13, rings=9)
    p.ell((0, 0.44, 0.20), (0.175, 0.17, 0.17), body_uv, seg=11, rings=8)
    p.ell((0, 0.43, -0.22), (0.185, 0.175, 0.17), body_uv,
          seg=11, rings=8)
    p.ell((0, 0.318, 0.08), (0.145, 0.135, 0.28), belly_uv,
          seg=11, rings=8)
    if not lod:
        p.ell((0, 0.51, 0.28), (0.135, 0.13, 0.135), body_uv, seg=9, rings=7)
    spikes = [(0.22, 0.585), (0.09, 0.605), (-0.04, 0.61),
              (-0.17, 0.595), (-0.29, 0.565)]
    for z, y in (spikes[::2] if lod else spikes):
        p.cone_dir((0, y, z), (0, 1, -0.38), 0.095, 0.036, 0.005,
                   horn, seg=5, flatten=0.45)

    # cabeça grande e fofa: focinho, chifrinhos, orelhas de membrana
    p = parts['head']
    p.ell((0, 0.58, 0.44), (0.155, 0.14, 0.16), body_uv, seg=12, rings=9)
    p.ell((0, 0.525, 0.575), (0.115, 0.09, 0.115), body_uv,
          seg=10, rings=8)
    if not lod:
        p.ell((0, 0.475, 0.55), (0.10, 0.055, 0.11), belly_uv, seg=9, rings=7)
    for s in (1, -1):
        p.ell((s * 0.10, 0.625, 0.545), (0.037, 0.043, 0.033), eye,
              seg=9, rings=7, ao=1.2)
        if not lod:
            p.ell((s * 0.112, 0.645, 0.572), (0.012, 0.014, 0.009),
                  glint, seg=6, rings=5, ao=1.2)
            p.ell((s * 0.042, 0.558, 0.672), (0.014, 0.011, 0.010),
                  dark, seg=6, rings=5)
            p.cone_dir((s * 0.072, 0.478, 0.628), (0, -1, 0.18), 0.038,
                       0.013, 0.003, horn, seg=6)
        p.cone_dir((s * 0.085, 0.695, 0.405), (s * 0.34, 0.78, -0.55),
                   0.175, 0.039, 0.006, horn, seg=6)
        if not lod:
            ear = [(s * 0.14, 0.63, 0.43), (s * 0.25, 0.69, 0.33),
                   (s * 0.205, 0.56, 0.29), (s * 0.145, 0.52, 0.38)]
            p.extrude(ear, (s * 0.8, 0.2, 0.55), 0.016, memb_uv)

    # asas bem largas: braço + dedos + membrana recortada
    for s, inner, outer in [(1, 'wingRInner', 'wingROuter'),
                            (-1, 'wingLInner', 'wingLOuter')]:
        p = parts[inner]
        if not lod:
            p.ell((s * 0.15, 0.55, 0.08), (0.078, 0.072, 0.092), body_uv,
                  seg=9, rings=7)
        p.tube_pts([(s * 0.13, 0.56, 0.10), (s * 0.37, 0.69, 0.06),
                    (s * 0.60, 0.74, 0.0)], [0.05, 0.042, 0.034],
                   body_uv, seg=7)
        memb_in = [(s * 0.16, 0.56, 0.15), (s * 0.38, 0.68, 0.08),
                   (s * 0.60, 0.74, 0.0), (s * 0.52, 0.55, -0.20),
                   (s * 0.38, 0.50, -0.30), (s * 0.24, 0.44, -0.34),
                   (s * 0.15, 0.47, -0.18)]
        p.extrude(memb_in, (0, 1, 0.25), 0.013, memb_uv)
        p = parts[outer]
        p.tube_pts([(s * 0.60, 0.74, 0.0), (s * 0.84, 0.845, -0.06),
                    (s * 1.04, 0.88, -0.14)], [0.032, 0.024, 0.013],
                   body_uv, seg=7)
        p.tube_pts([(s * 0.60, 0.74, 0.0), (s * 0.78, 0.66, -0.20),
                    (s * 0.90, 0.58, -0.36)], [0.026, 0.02, 0.011],
                   body_uv, seg=7)
        if not lod:
            p.tube_pts([(s * 0.60, 0.74, 0.0), (s * 0.67, 0.58, -0.28),
                        (s * 0.69, 0.48, -0.42)], [0.021, 0.015, 0.009],
                       body_uv, seg=7)
        memb_out = [(s * 0.60, 0.74, 0.0), (s * 0.84, 0.845, -0.06),
                    (s * 1.04, 0.88, -0.14), (s * 0.97, 0.70, -0.30),
                    (s * 0.90, 0.58, -0.36), (s * 0.79, 0.52, -0.44),
                    (s * 0.69, 0.48, -0.42), (s * 0.52, 0.55, -0.20)]
        p.extrude(memb_out, (0, 1, 0.25), 0.013, memb_uv)

    # quatro patas com garrinhas claras
    for s, leg, front in [(1, 'legFR', True), (-1, 'legFL', True),
                          (1, 'legBR', False), (-1, 'legBL', False)]:
        p = parts[leg]
        if front:
            p.ell((s * 0.15, 0.25, 0.23), (0.066, 0.115, 0.078), body_uv,
                  seg=8, rings=7)
            p.cyl((s * 0.15, 0.105, 0.24), 0.040, 0.052, 0.20, body_uv,
                  seg=7)
            foot = (s * 0.15, 0.038, 0.285)
        else:
            p.ell((s * 0.175, 0.27, -0.25), (0.088, 0.135, 0.115),
                  body_uv, seg=8, rings=7, rot=rot_matrix(rx=14))
            p.cyl((s * 0.175, 0.105, -0.22), 0.043, 0.055, 0.20, body_uv,
                  seg=7)
            foot = (s * 0.175, 0.038, -0.175)
        p.ell(foot, (0.062, 0.037, 0.088), body_uv, seg=8, rings=7)
        for dx in (() if lod else (-0.036, 0, 0.036)):
            p.cone_dir((foot[0] + dx, 0.032, foot[2] + 0.072),
                       (dx * 2.2, -0.28, 1), 0.048, 0.0135, 0.003,
                       horn, seg=6)

    # rabo longo com ponta de seta
    p = parts['tail']
    p.tube_pts([(0, 0.44, -0.30), (0, 0.42, -0.52), (0, 0.405, -0.74),
                (0, 0.44, -0.93)], [0.105, 0.082, 0.054, 0.030],
               body_uv, seg=8)
    for z, y in ([] if lod else
                 [(-0.45, 0.50), (-0.62, 0.475), (-0.79, 0.455)]):
        p.cone_dir((0, y, z), (0, 1, -0.38), 0.072, 0.028, 0.004,
                   horn, seg=6, flatten=0.45)
    arrow = [(0, 0.575, -0.965), (0.095, 0.45, -0.965),
             (0.037, 0.45, -0.965), (0.037, 0.345, -0.965),
             (-0.037, 0.345, -0.965), (-0.037, 0.45, -0.965),
             (-0.095, 0.45, -0.965)]
    p.extrude(arrow, (0, 0, 1), 0.026, memb_uv)

    return _write_creature(
        'dragao', DRAGAO_BONES, DRAGAO_PARENTS, DRAGAO_PIVOTS,
        parts, atlas, LOD_BUDGET if lod else BUDGET,
        'procedural no pipeline do carro (criaturas.py): quadrúpede '
        'de asas largas, skin própria de 11 ossos, atlas-paleta com '
        '3 variantes',
        lod)


BUILDERS = {'galinha': build_galinha, 'dragao': build_dragao}


def main():
    ASSETS.mkdir(exist_ok=True)
    metrics = {}
    for name, builder in BUILDERS.items():
        for lod in (False, True):
            asset = name + ('-lod' if lod else '')
            writer, node, info = builder(lod=lod)
            path = ASSETS / f'{asset}.glb'
            info['bytes'] = writer.write(path, [node])
            info['uniqueTris'] = info['tris']
            info['uniquePrimitives'] = 1
            info['beforeTris'] = 0
            info['beforeChars'] = 0
            metrics[asset] = info
            # cópia versionada (binário fora do Git, como os outros)
            raw = path.read_bytes()
            encoded = base64.b64encode(
                gzip.compress(raw, mtime=0)).decode()
            (REF / f'{asset}.glb.gz.b64').write_text(encoded)
            print(asset, info)
    print(json.dumps(metrics, indent=1))


if __name__ == '__main__':
    main()
