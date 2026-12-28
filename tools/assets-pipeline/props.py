#!/usr/bin/env python3
"""Props limpos do zero a partir das referências *-referencia-34.png
(build 30, mesmo caminho do carro): barraca, palmeira, guarda-sol
(antes Hunyuan ~10-17k tri pintado por face) e os que faltavam sem
GLB: árvore, banco, poste, prédio (kit), píer, pizza, comida de
praia. Medidas casadas com a colisão atual (src/world/props.ts):
barraca 4,03×3,58×3,48 · palmeira copa Ø5 a 4,55 topo 6,19 ·
guarda-sol copa Ø3,2 topo 3,11, haste (0,25;0,14), cadeira
(1,35;0,74) · banco 2,0×0,8 topo 1,05 · poste 6,4 · píer deck 1,2.
Frente do modelo = +z (balcão/cadeira/encosto), origem no chão.
"""
import math

from glblib import Atlas, Mesh, rot_matrix, shade

WOOD = 0xb07a45
WOOD_LIGHT = 0xc98f57
WOOD_DARK = 0x8a5a33


def _striped_roof(m, atlas, cx, cy, cz, width, depth, rise, stripes,
                  thickness=0.07, overhang=0.18):
    """Telhado de duas águas listrado (listra = geometria + variante)."""
    uv_var, uv_white = atlas.uv_variant(0), atlas.uv_fixed('stripeWhite')
    half_w = width / 2 + overhang
    slope = math.hypot(depth / 2 + overhang, rise)
    ang = math.degrees(math.atan2(rise, depth / 2 + overhang))
    for side in (1, -1):
        for i in range(stripes):
            x0 = cx - half_w + 2 * half_w * i / stripes
            x1 = cx - half_w + 2 * half_w * (i + 1) / stripes
            uv = uv_var if i % 2 == 0 else uv_white
            # painel inclinado: caixa fina girada em torno de X
            rot = rot_matrix(rx=side * ang)
            m.box(((x0 + x1) / 2, cy + rise / 2,
                   cz + side * (depth / 4 + overhang / 2)),
                  (x1 - x0 + 0.012, thickness, slope), uv, rot=rot,
                  ao_extra=1.0)
    # cumeeira
    m.box((cx, cy + rise + 0.02, cz), (width + 2 * overhang, 0.09, 0.16),
          atlas.uv_fixed('woodDark'))


def build_barraca(lod=False):
    stripes = [0x25a79b, 0xd95f4b, 0xe3b34c, 0x5b7fa6]
    atlas = Atlas([stripes, [shade(c, 0.82) for c in stripes]])
    for name, color in [('stripeWhite', 0xf6f1e4), ('wood', WOOD),
                        ('woodLight', WOOD_LIGHT), ('woodDark', WOOD_DARK),
                        ('coconut', 0x6fae3f), ('coconutDark', 0x4e7d2c),
                        ('banana', 0xf2c94c), ('bottle', 0x3f8f83),
                        ('bottleRed', 0xd64550), ('bottleYellow', 0xf2b134),
                        ('cooler', 0x2a9d8f), ('board', 0x2e4038),
                        ('stoolWhite', 0xf2ead8), ('glass', 0xbfd9e2)]:
        atlas.color(name, color)
    m = Mesh(ao_base=0.55, ao_top=2.6)
    wood, wood_l, wood_d = (atlas.uv_fixed(n)
                            for n in ('wood', 'woodLight', 'woodDark'))
    # Corpo: paredes laterais/fundo e balcão frontal (+z).
    m.box((0, 1.05, -1.55), (3.6, 2.1, 0.14), wood)               # fundo
    for sx in (-1, 1):
        m.box((sx * 1.78, 1.05, -0.55), (0.14, 2.1, 2.1), wood)   # laterais
        m.box((sx * 1.78, 2.35, -0.55), (0.14, 0.55, 2.1), wood_l)
    m.box((0, 0.55, 0.62), (3.7, 1.1, 0.16), wood_l)              # frente balcão
    m.box((0, 0.28, 0.72), (3.7, 0.34, 0.06), atlas.uv_variant(1))  # faixa variante
    m.box((0, 1.16, 0.55), (3.95, 0.1, 0.62), wood_l)             # tampo
    m.box((0, 0.06, -0.4), (3.9, 0.12, 2.6), wood_d)              # piso
    for sx in (-1, 1):                                            # pilares
        m.box((sx * 1.82, 1.55, 0.62), (0.16, 3.1, 0.16), wood_d)
        m.box((sx * 1.82, 1.55, -1.55), (0.16, 3.1, 0.16), wood_d)
    # Prateleira interna + mercadoria.
    m.box((0, 1.78, -1.38), (3.2, 0.08, 0.4), wood_l)
    m.box((-0.4, 1.42, -1.35), (2.6, 0.08, 0.36), wood)
    bottle_uvs = [atlas.uv_fixed(n) for n in
                  ('bottle', 'bottleRed', 'bottleYellow', 'glass')]
    for i in range(0 if lod else 9):
        x = -1.35 + i * 0.3
        m.cylinder((x, 1.98, -1.38), 0.055, 0.045, 0.32,
                   bottle_uvs[i % 4], seg=5)
    for i in range(0 if lod else 6):  # garrafinhas no balcão
        m.cylinder((0.55 + i * 0.17, 1.36, 0.52), 0.045, 0.038, 0.26,
                   bottle_uvs[(i + 1) % 4], seg=5)
    # Cocos: pilha no balcão + cachos pendurados nos pilares.
    coco, coco_d = atlas.uv_fixed('coconut'), atlas.uv_fixed('coconutDark')
    cocos = [] if lod else [(-1.25, 1.34, 0.5), (-1.02, 1.34, 0.62),
                            (-1.14, 1.34, 0.34), (-1.13, 1.55, 0.48),
                            (-0.82, 1.34, 0.45), (-1.45, 1.34, 0.42)]
    for i, (x, y, z) in enumerate(cocos):
        m.sphere((x, y, z), (0.13, 0.12, 0.13), coco if i % 2 else coco_d,
                 seg=6, rings=3)
    for sx in (() if lod else (-1, 1)):
        for i, (dx, dy) in enumerate([(0, 0), (0.16, -0.14), (-0.14, -0.18)]):
            m.sphere((sx * 1.82 + dx, 2.62 + dy, 0.78), (0.12, 0.13, 0.12),
                     coco if i % 2 else coco_d, seg=6, rings=3)
    # Bananas penduradas à esquerda, quadro-negro e cooler à direita.
    for i in range(0 if lod else 4):
        m.cylinder((-1.62 + i * 0.09, 2.28, 0.72), 0.035, 0.02, 0.34,
                   atlas.uv_fixed("banana"), seg=5,
                   rot=rot_matrix(rz=18 - i * 10))
    if not lod:
        m.box((1.18, 1.72, -0.2), (0.62, 0.85, 0.06),
              atlas.uv_fixed('board'), rot=rot_matrix(rx=-8))
        m.box((1.18, 1.72, -0.24), (0.7, 0.93, 0.04), wood_d,
              rot=rot_matrix(rx=-8))
        m.box((0.62, 1.42, -0.55), (0.66, 0.42, 0.44),
              atlas.uv_fixed('cooler'))
        m.box((0.62, 1.66, -0.55), (0.7, 0.08, 0.48),
              atlas.uv_fixed('stripeWhite'))
    # Bandeirinhas sob o beiral.
    flag_uvs = [atlas.uv_variant(0), atlas.uv_fixed('bottleYellow'),
                atlas.uv_fixed('stripeWhite')]
    for i in range(0 if lod else 11):
        x = -1.6 + i * 0.32
        y = 2.52 - 0.1 * math.sin(i / 10 * math.pi)
        m.panel([(x - 0.11, y, 0.86), (x + 0.11, y, 0.86), (x, y - 0.24, 0.86)],
                flag_uvs[i % 3], (0, 0, 1))
    # Telhado listrado (topo ~3,48) + toldinho lateral.
    _striped_roof(m, atlas, 0, 2.62, -0.45, 3.85, 2.9, 0.82,
                  6 if lod else 10)
    for sx in (-1, 1):  # empenas triangulares
        m.panel([(sx * 1.86, 2.62, -1.9), (sx * 1.86, 2.62, 1.0),
                 (sx * 1.86, 3.44, -0.45)], wood_l, (sx, 0, 0))
    for i in range(0 if lod else 4):
        z = -1.5 + i * 0.42
        uv = atlas.uv_variant(0) if i % 2 == 0 else atlas.uv_fixed('stripeWhite')
        m.box((-2.02, 2.28, z), (0.55, 0.06, 0.44), uv,
              rot=rot_matrix(rz=24))
    # Banquinhos na frente (assento acompanha a variante).
    for i, x in enumerate([-1.35, -0.45, 0.45, 1.35]):
        seat = atlas.uv_variant(0) if i % 2 == 0 else atlas.uv_fixed('stoolWhite')
        m.cylinder((x, 0.62, 1.42), 0.24, 0.26, 0.09, seat,
                   seg=6 if lod else 8)
        if lod:
            m.box((x, 0.29, 1.42), (0.34, 0.58, 0.34), wood)
        for dx, dz in ([] if lod else
                       [(-0.15, -0.15), (0.15, -0.15),
                        (-0.15, 0.15), (0.15, 0.15)]):
            m.cylinder((x + dx * 1.25, 0.29, 1.42 + dz * 1.25), 0.032, 0.028,
                       0.6, wood, seg=5,
                       rot=rot_matrix(rx=dz * 55, rz=-dx * 55))
    return m, atlas


def build_palmeira(lod=False):
    # Build 34: variante = coluna do atlas (tons de folha), não
    # tint multiplicado por instância no runtime.
    leaf_rows = [[0x3f9e4d, 0x4fae57, 0x55a83f, 0x379e63],
                 [0x63c15e, 0x74cc6b, 0x7cc24e, 0x57c47a],
                 [0x2c7a3a, 0x357f42, 0x3d7a30, 0x267a4c]]
    atlas = Atlas(leaf_rows)
    for name, color in [('trunk', 0xc9a06b), ('trunkDark', 0xa87f4e),
                        ('coconut', 0x6fae3f),
                        ('coconutDark', 0x4e7d2c)]:
        atlas.color(name, color)
    m = Mesh(ao_base=0.6, ao_top=4.5)
    # Tronco curvo pendendo pra -x (colisão segue a curva).
    pts, radii = [], []
    n_pts = 5 if lod else 9
    for i in range(n_pts):
        t = i / (n_pts - 1)
        pts.append((-1.05 * t * t, 4.55 * t, 0.12 * math.sin(t * 2.2)))
        radii.append(0.34 - 0.15 * t + (0.1 if i == 0 else 0))
    # anéis do tronco: alterna tom por segmento via tubos curtos
    for i in range(len(pts) - 1):
        uv = atlas.uv_fixed('trunk' if i % 2 == 0 else 'trunkDark')
        m.tube([pts[i], pts[i + 1]], [radii[i], radii[i + 1]], uv,
               seg=6 if lod else 8,
               cap_end=False)
    top = pts[-1]
    # Cocos sob a copa.
    coco_pts = [(0.22, -0.28, 0.1), (-0.2, -0.3, 0.16),
                (0.05, -0.34, -0.2), (-0.26, -0.22, -0.08),
                (0.28, -0.2, -0.14)]
    for i, (dx, dy, dz) in enumerate(coco_pts[:3] if lod else coco_pts):
        m.sphere((top[0] + dx, top[1] + dy, top[2] + dz), (0.19, 0.2, 0.19),
                 atlas.uv_fixed('coconut' if i % 2 else 'coconutDark'),
                 seg=6 if lod else 8, rings=3 if lod else 5)
    # Folhas: painéis curvos afunilados em leque (copa Ø~5, topo 6,19).
    leaf_uvs = [atlas.uv_variant(r) for r in range(3)]
    fronds = 9 if lod else 11
    for f in range(fronds):
        ang = f / fronds * 2 * math.pi + 0.35
        tilt = 0.5 + 0.38 * math.sin(f * 2.7)     # inclinação variada
        length = 2.45 + 0.3 * math.cos(f * 1.9)
        segs = 3 if lod else 5
        spine = []
        for s in range(segs + 1):
            t = s / segs
            r = length * t
            y = top[1] + 0.15 + length * (math.sin(tilt) * t
                                          - 0.85 * t * t)
            spine.append((top[0] + math.cos(ang) * r, y,
                          top[2] + math.sin(ang) * r))
        side = (-math.sin(ang), 0, math.cos(ang))
        for s in range(segs):
            t0, t1 = s / segs, (s + 1) / segs
            w0 = 0.34 * math.sin(math.pi * min(1, t0 * 1.15)) + 0.02
            w1 = 0.34 * math.sin(math.pi * min(1, t1 * 1.15)) + 0.01
            droop0, droop1 = 0.16 * t0, 0.16 * t1
            p0, p1 = spine[s], spine[s + 1]
            quad = [
                (p0[0] - side[0] * w0, p0[1] - droop0, p0[2] - side[2] * w0),
                (p0[0] + side[0] * w0, p0[1] - droop0, p0[2] + side[2] * w0),
                (p1[0] + side[0] * w1, p1[1] - droop1, p1[2] + side[2] * w1),
                (p1[0] - side[0] * w1, p1[1] - droop1, p1[2] - side[2] * w1),
            ]
            uv = leaf_uvs[(f + s) % 3]
            m.quad(quad, [uv] * 4, (0, 1, 0))
            if lod:
                continue
            # nervura central levantada (dá volume à folha)
            rib = [(p0[0], p0[1] + 0.05, p0[2]), quad[1], quad[2],
                   (p1[0], p1[1] + 0.04, p1[2])]
            m.quad(rib, [uv] * 4, (0, 1, 0))
    return m, atlas


def build_guarda_sol(lod=False):
    stripes = [0xf27059, 0x25a79b, 0xe3b34c, 0xc96f8a]
    atlas = Atlas([stripes, [shade(c, 0.85) for c in stripes]])
    for name, color in [('stripeWhite', 0xf8f3e8), ('wood', 0xd9a86c),
                        ('woodDark', 0xb07a45), ('sand', 0xeed9a4),
                        ('sandDark', 0xdcc08a)]:
        atlas.color(name, color)
    m = Mesh(ao_base=0.66, ao_top=2.2)
    # Monte de areia.
    m.sphere((0.1, -0.32, 0.1), (1.05, 0.55, 0.95), atlas.uv_fixed('sand'),
             seg=8 if lod else 10, rings=4 if lod else 5)
    if not lod:
        m.sphere((0.75, -0.4, 0.55), (0.6, 0.42, 0.55),
                 atlas.uv_fixed('sandDark'), seg=8, rings=4)
    # Haste inclinada: base em (0,25;0,14), copa centrada na origem.
    base = (0.25, 0.05, 0.14)
    hub = (0.0, 2.62, 0.0)
    m.tube([base, (0.13, 1.35, 0.07), hub], [0.045, 0.04, 0.035],
           atlas.uv_fixed('wood'), seg=5 if lod else 7)
    # Copa listrada Ø3,2 em dois anéis (borda ~2,15, topo 3,11).
    seg = 12 if lod else 16
    for ring, (r0, y0, r1, y1) in enumerate([(0.12, 3.02, 0.95, 2.72),
                                             (0.95, 2.72, 1.62, 2.18)]):
        for i in range(seg):
            a0 = i / seg * 2 * math.pi
            a1 = (i + 1) / seg * 2 * math.pi
            uv = (atlas.uv_variant(0) if (i // 2) % 2 == 0
                  else atlas.uv_fixed('stripeWhite'))
            if ring == 1 and (i // 2) % 2 == 1:
                uv = atlas.uv_fixed('stripeWhite')
            pts = [(r0 * math.cos(a0), y0, r0 * math.sin(a0)),
                   (r0 * math.cos(a1), y0, r0 * math.sin(a1)),
                   (r1 * math.cos(a1), y1, r1 * math.sin(a1)),
                   (r1 * math.cos(a0), y1, r1 * math.sin(a0))]
            mid = (a0 + a1) / 2
            m.quad(pts, [uv] * 4,
                   (math.cos(mid) * 0.5, 1, math.sin(mid) * 0.5))
    m.cone((0, 3.08, 0), 0.09, 0.16, atlas.uv_variant(0),
           seg=6 if lod else 8)
    if not lod:
        m.sphere((0, 2.6, 0), (0.07, 0.07, 0.07),
                 atlas.uv_fixed('woodDark'), seg=6, rings=3)
    # Cadeira de praia listrada em (1,35;0,74), tecido na variante.
    cx, cz = 1.35, 0.74
    yaw = rot_matrix(ry=-32)
    wood = atlas.uv_fixed('wood')

    def local(p):
        q = yaw(p)
        return (cx + q[0], q[1], cz + q[2])
    # tecido: faixas ao longo do assento+encosto inclinado
    n_stripes = 4 if lod else 6
    for i in range(n_stripes):
        x0 = -0.3 + i * (0.6 / n_stripes)
        uv = atlas.uv_variant(0) if i % 2 == 0 else atlas.uv_fixed('stripeWhite')
        seat = [local((x0, 0.42, 0.42)), local((x0 + 0.6 / n_stripes, 0.42, 0.42)),
                local((x0 + 0.6 / n_stripes, 0.34, -0.18)), local((x0, 0.34, -0.18))]
        m.quad(seat, [uv] * 4, (0, 1, 0))
        back = [local((x0, 0.34, -0.18)), local((x0 + 0.6 / n_stripes, 0.34, -0.18)),
                local((x0 + 0.6 / n_stripes, 0.92, -0.52)), local((x0, 0.92, -0.52))]
        m.quad(back, [uv] * 4, (0, 0.6, 1))
    for sx in (-0.34, 0.34):  # estrutura de madeira
        m.tube([local((sx, 0.02, 0.48)), local((sx, 0.44, 0.4)),
                local((sx, 0.36, -0.2)), local((sx, 0.96, -0.55))],
               [0.035] * 4, wood, seg=5 if lod else 6, cap_end=False)
        m.tube([local((sx, 0.02, -0.42)), local((sx, 0.5, -0.3))],
               [0.032, 0.032], wood, seg=5 if lod else 6, cap_end=False)
    return m, atlas


def build_arvore(lod=False):
    leafs = [0x4e8f52, 0x5da05e, 0x3f7f4c, 0x6fae63, 0x7fae57, 0x35704a]
    atlas = Atlas([leafs, [shade(c, 0.78) for c in leafs],
                   [shade(c, 1.18) for c in leafs]])
    for name, color in [('trunk', 0x8a5a33), ('trunkDark', 0x6e4525)]:
        atlas.color(name, color)
    m = Mesh(ao_base=0.58, ao_top=4.0)
    # Tronco com raízes e galhos (copa pousável ~4,9-6,5 na escala s).
    m.tube([(0, -0.1, 0), (0.06, 1.4, 0.02), (-0.04, 2.9, -0.03)],
           [0.42, 0.3, 0.2], atlas.uv_fixed('trunk'),
           seg=6 if lod else 8, cap_end=False)
    for i in range(0 if lod else 5):
        a = i / 5 * 2 * math.pi
        m.tube([(0, 0.25, 0), (math.cos(a) * 0.55, 0.02, math.sin(a) * 0.55)],
               [0.16, 0.05], atlas.uv_fixed('trunkDark'), seg=6)
    branches = [((0, 2.6, 0), (1.15, 3.9, 0.4)), ((0, 2.8, 0), (-1.25, 4.1, -0.3)),
                ((0, 3.0, 0), (0.3, 4.4, -1.0)), ((0, 2.7, 0), (-0.5, 4.2, 0.95)),
                ((0, 3.1, 0), (0.15, 4.8, 0.1))]
    for a, b in (branches[::2] if lod else branches):
        m.tube([a, b], [0.15, 0.06], atlas.uv_fixed('trunk'),
               seg=5 if lod else 6)
    # Copa: bolhas facetadas (referência), tons por variante.
    blobs = [((0, 5.15, 0), 1.65), ((1.25, 4.55, 0.45), 1.15),
             ((-1.3, 4.7, -0.35), 1.2), ((0.35, 4.6, -1.15), 1.05),
             ((-0.55, 4.85, 1.05), 1.0), ((0.1, 6.15, -0.1), 1.15),
             ((1.05, 5.6, -0.7), 0.85), ((-1.1, 5.75, 0.6), 0.9)]
    for i, (c, r) in enumerate(blobs[:5] if lod else blobs):
        row = i % 3
        m.sphere(c, (r * 1.12 if lod else r, r * 0.98 if lod else r * 0.88,
                    r * 1.12 if lod else r),
                 atlas.uv_variant(row), seg=6 if lod else 9,
                 rings=4 if lod else 6,
                 ao_extra=0.92 + 0.08 * (i % 2))
    return m, atlas


def build_banco(lod=False):
    slats = [0xd98e4a, 0x3f8f83, 0xdd7a52, 0x5b7fa6]
    atlas = Atlas([slats, [shade(c, 0.8) for c in slats]])
    for name, color in [('iron', 0x1e5c46), ('ironDark', 0x14402f),
                        ('bolt', 0x2b2e33)]:
        atlas.color(name, color)
    m = Mesh(ao_base=0.6, ao_top=1.0)
    iron = atlas.uv_fixed('iron')
    # Réguas do assento e encosto (variante), topo 1,05.
    for i in range(3 if lod else 4):
        z = 0.26 - i * (0.26 if lod else 0.17)
        m.box((0, 0.46, z), (1.92, 0.055, 0.14), atlas.uv_variant(0))
    for i in range(2 if lod else 3):
        y = 0.72 + i * (0.3 if lod else 0.17)
        z = -0.3 - i * 0.045
        m.box((0, y, z), (1.92, 0.14, 0.05), atlas.uv_variant(0),
              rot=rot_matrix(rx=-14))
    # Laterais de ferro fundido: pernas, braço e apoio do encosto.
    for sx in (-0.92, 0.92):
        m.box((sx, 0.24, 0.3), (0.09, 0.48, 0.14), iron,
              rot=rot_matrix(rx=10))
        m.box((sx, 0.24, -0.3), (0.09, 0.48, 0.14), iron,
              rot=rot_matrix(rx=-8))
        if not lod:
            m.box((sx, 0.05, 0), (0.1, 0.1, 0.78),
                  atlas.uv_fixed('ironDark'))
            m.box((sx, 0.56, 0.3), (0.08, 0.22, 0.1), iron)  # suporte
            m.sphere((sx, 1.06, -0.44), (0.07, 0.07, 0.07), iron,
                     seg=6, rings=3)
        m.box((sx, 0.66, 0.02), (0.09, 0.07, 0.72), iron)          # braço
        m.box((sx, 0.82, -0.36), (0.09, 0.62, 0.12), iron,
              rot=rot_matrix(rx=-14))                              # encosto
    return m, atlas


def build_poste(lod=False):
    atlas = Atlas([[]])
    for name, color in [('green', 0x14532d), ('greenLight', 0x1e6b3e),
                        ('globe', 0xffd9a0), ('globeDark', 0xf2b56b)]:
        atlas.color(name, color)
    m = Mesh(ao_base=0.62, ao_top=3.5)
    green, green_l = atlas.uv_fixed('green'), atlas.uv_fixed('greenLight')
    # Base escalonada + fuste com anéis (topo 6,4 com a ponta).
    seg_b = 8 if lod else 10
    m.cylinder((0, 0.14, 0), 0.42, 0.34, 0.28, green, seg=seg_b)
    m.cylinder((0, 0.42, 0), 0.26, 0.2, 0.3, green_l, seg=seg_b)
    if not lod:
        m.cylinder((0, 0.72, 0), 0.17, 0.13, 0.32, green, seg=9)
    m.tube([(0, 0.8, 0), (0, 3.2, 0), (0, 5.55, 0)], [0.085, 0.07, 0.055],
           green, seg=6 if lod else 8, cap_end=False)
    for y in (() if lod else (1.5, 3.1, 4.6)):
        m.cylinder((0, y, 0), 0.115, 0.115, 0.14, green_l, seg=9)
    m.cone((0, 5.82, 0), 0.11, 0.42, green_l, seg=6 if lod else 8)
    if not lod:
        m.sphere((0, 6.12, 0), (0.055, 0.09, 0.055), green,
                 seg=6, rings=3)
    # Dois braços curvos com globos (referência), ao longo de ±x.
    for sx in (-1, 1):
        pts = [(0, 5.35, 0), (sx * 0.34, 5.62, 0), (sx * 0.72, 5.66, 0),
               (sx * 0.95, 5.42, 0), (sx * 0.98, 5.18, 0)]
        m.tube(pts, [0.045, 0.04, 0.036, 0.032, 0.03], green,
               seg=5 if lod else 7,
               cap_end=False)
        m.cone((sx * 0.98, 5.08, 0), 0.24, 0.2, green_l,
               seg=7 if lod else 9)
        m.sphere((sx * 0.98, 4.78, 0), (0.21, 0.23, 0.21),
                 atlas.uv_fixed('globe'), seg=6 if lod else 9,
                 rings=3 if lod else 6, ao_extra=1.0)
    return m, atlas


def build_predio(lod=False):
    """Kit de prédio da orla: térreo comercial + andar repetível +
    topo com caixa-d'água. Nós separados no GLB (terreo/andar/topo)
    pra empilhar andares sem distorcer a fachada. Footprint 8×8,
    andar de 3,2 m, frente +z com varandas."""
    # Build 33: fachadas pastel demais lavavam no jogo (ACES +
    # ambiente azul do céu) e liam bege/cinza, diferente do debug
    # de perto no fundo neutro. Saturação ~1,75× mantendo o matiz
    # e o valor — prédio da orla é colorido mesmo.
    # Build 61: ainda lavava. No aparelho do Luan os prédios de
    # perto liam todos cinza-azulados (#6e8491 medido nas capturas,
    # igual em prédios diferentes): fachada na sombra dos vizinhos
    # só recebe hemisfério/fill azulados, e o pastel da build 33
    # não tinha saturação pra sobreviver a isso — o matiz sumia e
    # sobrava o azul da luz. Paleta um passo mais saturada e mais
    # funda (mesmos matizes), vidro e guarda-corpo mais escuros
    # pra janela/varanda lerem contra a fachada na sombra.
    facade = [0xeda06f, 0x7fc9b4, 0xe8c355, 0x84aede, 0xe97f92,
              0xab8fdd]
    atlas = Atlas([facade, [shade(c, 0.86) for c in facade]])
    for name, color in [('trim', 0xf7f3e8), ('glass', 0x2e7fa8),
                        ('glassDark', 0x1d5a7d), ('rail', 0x63b6c4),
                        ('ac', 0xdfe5ea), ('plant', 0x4e8f52),
                        ('plantDark', 0x35704a), ('tank', 0x4a7fa5),
                        ('tankDark', 0x38617f), ('roof', 0xc4a484),
                        ('shopGlass', 0x3d6e80), ('door', 0x6e4525)]:
        atlas.color(name, color)
    awning_colors = [0xd95f4b, 0x3f8f83, 0xe3b34c, 0xdd7a52]
    meshes = {}

    # ---- andar tipo (3,2 m) ----
    m = Mesh(ao_base=0.82, ao_top=3.2)
    wall, wall_d = atlas.uv_variant(0), atlas.uv_variant(1)
    m.box((0, 1.6, 0), (8, 3.2, 8), wall, uv_side=wall)
    m.box((0, 3.14, 0), (8.24, 0.14, 8.24), atlas.uv_fixed('trim'))
    m.box((0, 0.07, 0), (8.24, 0.14, 8.24), wall_d)
    glass, glass_d = atlas.uv_fixed('glass'), atlas.uv_fixed('glassDark')
    for face in range(4):
        rot = rot_matrix(ry=face * 90)

        def place(p, rot=rot):
            q = rot(p)
            return q
        for i, x in enumerate((-2.6, 0, 2.6)):
            # janela/porta da varanda na face (LOD: painel plano,
            # o andar é a instância mais repetida do mundo)
            if lod:
                pts = [place((x - 0.75, 0.7, 4.06)),
                       place((x + 0.75, 0.7, 4.06)),
                       place((x + 0.75, 2.8, 4.06)),
                       place((x - 0.75, 2.8, 4.06))]
                m.panel(pts, glass if i != 1 else glass_d,
                        place((0, 0, 1)))
            else:
                c = place((x, 1.75, 4.03))
                size = ((1.5, 2.1, 0.08) if face % 2 == 0
                        else (0.08, 2.1, 1.5))
                m.box(c, size, glass if i != 1 else glass_d)
            if not lod:
                c2 = place((x, 2.86, 4.05))
                size2 = ((1.62, 0.1, 0.1) if face % 2 == 0
                         else (0.1, 0.1, 1.62))
                m.box(c2, size2, atlas.uv_fixed('trim'))
            if face == 0:  # varandas só na frente (+z)
                # Build 61: a varanda lia flutuando/descolada no
                # jogo. Causas: laje fina (0,14) e pálida encostando
                # exatamente na face da parede (z=4,0) sem entrar
                # nela, laterais do guarda-corpo ausentes no LOD
                # (andares altos e anéis externos são LOD — de lado
                # sobrava só a faixa da frente, sem ligação visual
                # com a fachada) e nenhuma sombra de contato nos
                # andares altos. Agora: laje mais grossa embutida
                # 0,16 na parede com lateral na cor sombreada da
                # fachada (amarra na parede), laterais também no
                # LOD encostando na parede e duas mãos-francesas
                # sob a laje. Topo da laje segue em 0,69 (pouso).
                m.box((x, 0.60, 4.42), (2.1, 0.18, 1.16),
                      wall_d, uv_top=atlas.uv_fixed('trim'))
                m.box((x, 1.12, 4.96), (2.1, 0.85, 0.06),
                      atlas.uv_fixed('rail'), ao_extra=0.95)
                for sx in (-1, 1):
                    m.box((x + sx * 1.02, 1.12, 4.48), (0.08, 0.85, 1.0),
                          atlas.uv_fixed('rail'))
                    m.box((x + sx * 0.85, 0.30, 4.30), (0.12, 0.72, 0.12),
                          wall_d, rot=rot_matrix(rx=42))
                if i != 1 and not lod:  # plantinhas na varanda
                    m.sphere((x + 0.7, 0.95, 4.75), (0.24, 0.2, 0.24),
                             atlas.uv_fixed('plant'), seg=6, rings=3)
                    m.cylinder((x + 0.7, 0.76, 4.75), 0.13, 0.16, 0.2,
                               atlas.uv_fixed('door'), seg=7)
            if (face + i) % 2 == 0 and not lod:  # ar-condicionado
                c3 = place((x + 1.15, 1.1, 4.22))
                size3 = (0.8, 0.58, 0.42) if face % 2 == 0 else (0.42, 0.58, 0.8)
                m.box(c3, size3, atlas.uv_fixed('ac'))
    meshes['andar'] = m

    # ---- térreo comercial (3,6 m) ----
    m = Mesh(ao_base=0.6, ao_top=3.0)
    m.box((0, 1.8, 0), (8.3, 3.6, 8.3), wall_d)
    m.box((0, 3.52, 0), (8.6, 0.18, 8.6), atlas.uv_fixed('trim'))
    for i, x in enumerate((-2.7, 0, 2.7)):
        if lod:
            m.panel([(x - 1.1, 0.1, 4.24), (x + 1.1, 0.1, 4.24),
                     (x + 1.1, 2.6, 4.24), (x - 1.1, 2.6, 4.24)],
                    atlas.uv_fixed('shopGlass'), (0, 0, 1))
        else:
            m.box((x, 1.35, 4.18), (2.2, 2.5, 0.1),
                  atlas.uv_fixed('shopGlass'))
            m.box((x, 2.68, 4.2), (2.34, 0.14, 0.12),
                  atlas.uv_fixed('trim'))
        # toldo listrado inclinado (LOD: painel sólido na variante)
        if lod:
            m.box((x, 3.0, 4.75), (2.65, 0.06, 1.25),
                  atlas.uv_variant(0), rot=rot_matrix(rx=26))
        for s in range(0 if lod else 5):
            uv = (atlas.uv_fixed('trim') if s % 2
                  else atlas.uv_variant(0))
            m.box((x - 1.05 + s * 0.53, 3.0, 4.75), (0.54, 0.06, 1.25), uv,
                  rot=rot_matrix(rx=26))
    m.box((0, 1.05, 4.22), (0.95, 2.1, 0.1), atlas.uv_fixed('door'))
    for sx in (() if lod else (-3.6, 3.6)):  # arbustos da calçada
        m.sphere((sx, 0.42, 4.6), (0.48, 0.42, 0.48),
                 atlas.uv_fixed('plantDark'), seg=8, rings=5)
        m.sphere((sx * 0.82, 0.32, 4.85), (0.34, 0.3, 0.34),
                 atlas.uv_fixed('plant'), seg=6, rings=3)
    meshes['terreo'] = m

    # ---- topo: laje, parapeito, casinha, antena ----
    # Build 60: a caixa-d'água saiu do topo e virou nó próprio
    # (mesmas coordenadas locais). O topo é esticado em X/Z pra
    # fechar a footprint do prédio; com a caixa junto ela virava
    # oval em prédio largo. O nó 'caixa-dagua' é instanciado com
    # escala uniforme (chunkBuilder/props.ts), sempre redondo.
    m = Mesh(ao_base=0.85, ao_top=2.0)
    m.box((0, 0.1, 0), (8.3, 0.2, 8.3), atlas.uv_fixed('roof'))
    for sx, sz, w, d in [(0, -4.05, 8.3, 0.24), (0, 4.05, 8.3, 0.24),
                         (-4.05, 0, 0.24, 8.3), (4.05, 0, 0.24, 8.3)]:
        m.box((sx, 0.5, sz), (w, 0.62, d), wall)
    m.box((2.0, 0.95, -1.8), (2.6, 1.55, 2.2), wall_d)       # casinha
    m.box((2.0, 1.8, -1.8), (2.85, 0.14, 2.45), atlas.uv_fixed('trim'))
    m.box((2.0, 0.8, -0.66), (0.8, 1.4, 0.08), atlas.uv_fixed('door'))
    m.tube([(3.3, 0.2, 2.6), (3.3, 3.4, 2.6)], [0.035, 0.02],
           atlas.uv_fixed('ac'), seg=4 if lod else 5)
    for i, y in enumerate((2.9, 3.2)):
        m.box((3.3, y, 2.6), (1.1 - i * 0.3, 0.04, 0.04),
              atlas.uv_fixed('ac'))
    if not lod:
        m.sphere((2.9, 0.55, 1.2), (0.55, 0.45, 0.55),
                 atlas.uv_fixed('plant'), seg=8, rings=5)
    meshes['topo'] = m
    # Caixa-d'água (cilindro + cone) separada, nas coordenadas do topo.
    m = Mesh(ao_base=0.85, ao_top=2.0)
    m.cylinder((-2.2, 1.15, -1.6), 1.35, 1.15, 1.7,
               atlas.uv_fixed('tank'), seg=8 if lod else 10)
    m.cone((-2.2, 2.25, -1.6), 1.3, 0.55, atlas.uv_fixed('tankDark'),
           seg=8 if lod else 10)
    meshes['caixa-dagua'] = m
    return meshes, atlas


def build_pier():
    """Módulo de píer 4×4: deck de tábuas sobre estacas (topo 1,2,
    igual ao deck atual), guarda-corpo de madeira nos dois lados
    longos. Runtime instancia por célula I e gira conforme a borda."""
    atlas = Atlas([[]])
    for name, color in [('plank', 0xb07a45), ('plankLight', 0xc98f57),
                        ('plankDark', 0x9a6a3e), ('post', 0x7a4e2a)]:
        atlas.color(name, color)
    m = Mesh(ao_base=0.5, ao_top=1.4)
    rail = Mesh(ao_base=0.72, ao_top=2.2)
    planks = [atlas.uv_fixed(n) for n in ('plank', 'plankLight', 'plankDark')]
    # Subdeck escuro sob as tábuas (build 35): fecha as frestas
    # de 6 cm entre tábuas — sem ele via-se o chão/mar através
    # do deck e as laterais das tábuas viravam faixas escuras.
    m.box((0, 1.0, 0), (4.06, 0.1, 4.0), atlas.uv_fixed('post'))
    for i in range(7):  # tábuas ao longo de z
        x = -1.8 + i * 0.6
        m.box((x, 1.12, 0), (0.54, 0.16, 4.0), planks[i % 3])
    # Fascia lateral: viga de borda legível de lado/de longe.
    for x in (-2.02, 2.02):
        m.box((x, 1.02, 0), (0.12, 0.34, 4.0), planks[1])
    for z in (-1.7, 0, 1.7):  # vigas transversais
        m.box((0, 0.94, z), (4.0, 0.2, 0.3), atlas.uv_fixed('post'))
    for x in (-1.7, 1.7):
        for z in (-1.7, 0, 1.7):  # estacas pra água
            m.cylinder((x, 0.1, z), 0.17, 0.19, 1.9,
                       atlas.uv_fixed('post'), seg=7)
        # escora diagonal
        m.tube([(x, 0.0, -1.7), (x, 0.95, -0.2)], [0.09, 0.09],
               atlas.uv_fixed('post'), seg=6)
        m.tube([(x, 0.0, 1.7), (x, 0.95, 0.2)], [0.09, 0.09],
               atlas.uv_fixed('post'), seg=6)
    # guarda-corpo nos lados ±x (trilhos + montantes, topo ~2,4)
    # Build 35: trilho superior mais largo/claro e montantes mais
    # grossos pra ler de longe e contra o deck (mesma cor sumia).
    for x in (1.92,):  # um lado só: o jogo instancia por borda
        rail.box((x, 2.24, 0), (0.2, 0.14, 4.0), planks[1])
        rail.box((x, 1.8, 0), (0.12, 0.11, 4.0), planks[0])
        for z in (-1.9, -0.65, 0.65, 1.9):
            rail.box((x, 1.74, z), (0.18, 1.1, 0.18), atlas.uv_fixed('post'))
            rail.sphere((x, 2.36, z), (0.12, 0.09, 0.12), planks[1],
                     seg=6, rings=3)
    return {'deck': m, 'guarda-corpo': rail}, atlas


def build_pizza():
    atlas = Atlas([[]])
    for name, color in [('crust', 0xe0a458), ('crustDark', 0xc47f3a),
                        ('cheese', 0xf7c948), ('sauce', 0xd64550),
                        ('pepperoni', 0xb03030), ('pepperoniDark', 0x8f2424),
                        ('basil', 0x3e9e5f), ('board', 0xc98f57),
                        ('boardDark', 0xa8743f)]:
        atlas.color(name, color)
    m = Mesh(ao_base=0.72, ao_top=0.5)
    # Tábua redonda com cabo.
    m.cylinder((0, -0.1, 0), 1.02, 1.02, 0.12, atlas.uv_fixed('board'),
               seg=14)
    m.box((0, -0.1, -1.22), (0.42, 0.11, 0.55), atlas.uv_fixed('boardDark'))
    # Massa + molho + queijo (discos empilhados com borda levantada).
    m.cylinder((0, 0.0, 0), 0.88, 0.84, 0.14, atlas.uv_fixed('crust'),
               seg=14)
    m.cylinder((0, 0.06, 0), 0.78, 0.78, 0.06, atlas.uv_fixed('sauce'),
               seg=14)
    m.cylinder((0, 0.1, 0), 0.74, 0.72, 0.06, atlas.uv_fixed('cheese'),
               seg=14)
    # Borda (anel de esferas achatadas = crosta fofa).
    for i in range(16):
        a = i / 16 * 2 * math.pi
        m.sphere((math.cos(a) * 0.83, 0.09, math.sin(a) * 0.83),
                 (0.13, 0.09, 0.13),
                 atlas.uv_fixed('crust' if i % 2 else 'crustDark'),
                 seg=6, rings=3)
    # Pepperoni e manjericão.
    spots = [(0.35, 0.3), (-0.3, 0.42), (-0.48, -0.15), (0.15, -0.45),
             (0.55, -0.2), (-0.05, 0.05), (0.42, 0.58), (-0.58, 0.25)]
    for i, (x, z) in enumerate(spots):
        m.cylinder((x, 0.15, z), 0.13, 0.125, 0.035,
                   atlas.uv_fixed('pepperoni' if i % 2 else 'pepperoniDark'),
                   seg=8)
    for i, (x, z) in enumerate([(0.05, 0.55), (-0.42, 0.1), (0.3, -0.12),
                                (-0.18, -0.52), (0.62, 0.18)]):
        m.sphere((x, 0.16, z), (0.09, 0.035, 0.13),
                 atlas.uv_fixed('basil'), seg=7, rings=4,
                 rot=rot_matrix(ry=i * 57))
    return m, atlas


def build_comida_praia():
    """Batata frita na caixinha vermelha + peixe grelhado na bandeja
    (referência comida-praia)."""
    atlas = Atlas([[]])
    for name, color in [('box', 0xd92b2b), ('boxDark', 0xb01e24),
                        ('fry', 0xf2b134), ('fryLight', 0xf7c948),
                        ('tray', 0xf2ead8), ('trayDark', 0xdccdb2),
                        ('fish', 0xd98e4a), ('fishDark', 0xa85f28),
                        ('eye', 0x2b2118)]:
        atlas.color(name, color)
    m = Mesh(ao_base=0.7, ao_top=0.8)
    # Bandeja.
    m.box((0, -0.32, 0), (2.1, 0.09, 1.45), atlas.uv_fixed('tray'))
    for sx, sz, w, d, rz, rx in [(-1.02, 0, 0.08, 1.45, 18, 0),
                                 (1.02, 0, 0.08, 1.45, -18, 0),
                                 (0, -0.7, 2.1, 0.08, 0, -18),
                                 (0, 0.7, 2.1, 0.08, 0, 18)]:
        m.box((sx, -0.22, sz), (w, 0.22, d), atlas.uv_fixed('trayDark'),
              rot=rot_matrix(rx=rx, rz=rz))
    # Caixinha de fritas (tronco de pirâmide) à esquerda.
    cx, cz = -0.48, -0.08
    top_w, bot_w, h = 0.78, 0.52, 0.72
    y0, y1 = -0.28, -0.28 + h
    corners_b = [(cx - bot_w / 2, y0, cz - bot_w / 2),
                 (cx + bot_w / 2, y0, cz - bot_w / 2),
                 (cx + bot_w / 2, y0, cz + bot_w / 2),
                 (cx - bot_w / 2, y0, cz + bot_w / 2)]
    corners_t = [(cx - top_w / 2, y1, cz - top_w / 2),
                 (cx + top_w / 2, y1, cz - top_w / 2),
                 (cx + top_w / 2, y1, cz + top_w / 2),
                 (cx - top_w / 2, y1, cz + top_w / 2)]
    for i in range(4):
        j = (i + 1) % 4
        pts = [corners_b[i], corners_b[j], corners_t[j], corners_t[i]]
        mid = [(pts[0][k] + pts[2][k]) / 2 for k in range(3)]
        out = [mid[0] - cx, 0.2, mid[2] - cz]
        m.quad(pts, [atlas.uv_fixed('box' if i % 2 == 0 else 'boxDark')] * 4,
               out)
    # Batatas: palitos dourados espetados.
    import random
    rng = random.Random(7)
    for i in range(17):
        x = cx + rng.uniform(-0.26, 0.26)
        z = cz + rng.uniform(-0.26, 0.26)
        hh = rng.uniform(0.55, 0.95)
        uv = atlas.uv_fixed('fry' if i % 2 else 'fryLight')
        m.box((x, y1 + hh / 2 - 0.18, z), (0.11, hh, 0.11), uv,
              rot=rot_matrix(rx=rng.uniform(-14, 14),
                             rz=rng.uniform(-14, 14)))
    # Peixe grelhado à direita.
    fx, fz = 0.52, 0.22
    m.sphere((fx, -0.16, fz), (0.52, 0.14, 0.24), atlas.uv_fixed('fish'),
             seg=11, rings=6, rot=rot_matrix(ry=-18))
    m.cone((fx - 0.58, -0.16, fz + 0.18), 0.2, 0.34,
           atlas.uv_fixed('fishDark'), seg=4,
           rot=rot_matrix(rz=90, ry=-18))
    for i in range(3):  # marcas da grelha
        m.box((fx - 0.18 + i * 0.2, -0.03, fz - 0.02 + i * 0.03),
              (0.07, 0.05, 0.4), atlas.uv_fixed('fishDark'),
              rot=rot_matrix(ry=-18, rz=12))
    m.sphere((fx + 0.38, -0.08, fz - 0.12), (0.045, 0.045, 0.045),
             atlas.uv_fixed('eye'), seg=6, rings=3)
    return m, atlas


# ---------- build 34: fim dos procedurais de runtime ----------
# Lixeira, arbusto, comidas restantes, nuvem e olhos das aves
# viram GLB do mesmo pipeline (atlas de paleta, 1 material).
# Antes eram primitivas fundidas/pintadas por código no runtime
# (mergeParts/vertexColors) — segunda implementação do modelo.

def build_lixeira():
    atlas = Atlas([[]])
    for name, color in [('body', 0x3f8f83), ('bodyDark', 0x2f6f66),
                        ('lid', 0x46525e), ('band', 0xe3b34c),
                        ('slot', 0x22303a)]:
        atlas.color(name, color)
    m = Mesh(ao_base=0.55, ao_top=1.0)
    m.box((0, 0.45, 0), (0.7, 0.9, 0.7), atlas.uv_fixed('body'))
    m.box((0, 0.12, 0), (0.74, 0.12, 0.74), atlas.uv_fixed('bodyDark'))
    m.box((0, 0.78, 0), (0.74, 0.1, 0.74), atlas.uv_fixed('band'))
    m.box((0, 0.96, 0), (0.8, 0.12, 0.8), atlas.uv_fixed('lid'))
    m.box((0, 0.62, 0.36), (0.42, 0.16, 0.04), atlas.uv_fixed('slot'))
    return m, atlas


def build_arbusto():
    leafs = [0x4e8f52, 0x5da05e, 0x3f7f4c, 0x6fae63, 0x7fae57, 0x35704a]
    atlas = Atlas([leafs, [shade(c, 0.78) for c in leafs],
                   [shade(c, 1.18) for c in leafs]])
    m = Mesh(ao_base=0.6, ao_top=1.2)
    # Unidade ~1 m de raio; runtime escala 0,7-1,4 (mesma silhueta
    # da copa facetada antiga, agora com bolhas como a árvore).
    blobs = [((0, 0.55, 0), 0.95), ((0.62, 0.42, 0.25), 0.62),
             ((-0.6, 0.48, -0.2), 0.66), ((0.1, 0.9, -0.15), 0.6),
             ((-0.15, 0.4, 0.55), 0.55)]
    for i, (c, r) in enumerate(blobs):
        m.sphere(c, (r, r * 0.72, r), atlas.uv_variant(i % 3),
                 seg=7, rings=4, ao_extra=0.92 + 0.08 * (i % 2))
    return m, atlas


def build_peixe():
    atlas = Atlas([[]])
    for name, color in [('body', 0x8ecae6), ('fin', 0x5aa9cf),
                        ('belly', 0xd9eef7), ('eye', 0x14202b)]:
        atlas.color(name, color)
    m = Mesh(ao_base=0.75, ao_top=0.6)
    m.sphere((0, 0, 0), (0.25, 0.28, 0.72), atlas.uv_fixed('body'),
             seg=11, rings=7)
    m.sphere((0, -0.12, 0.05), (0.2, 0.18, 0.6),
             atlas.uv_fixed('belly'), seg=9, rings=5)
    m.cone((0, 0, -0.95), 0.34, 0.6, atlas.uv_fixed('fin'), seg=4,
           rot=rot_matrix(rx=-90))
    m.cone((0, 0.34, -0.1), 0.2, 0.42, atlas.uv_fixed('fin'), seg=4)
    for side in (-1, 1):
        m.box((side * 0.23, 0.02, 0.05), (0.04, 0.3, 0.12),
              atlas.uv_fixed('fin'), rot=rot_matrix(rx=17))
        m.sphere((side * 0.16, 0.12, 0.5), (0.07, 0.07, 0.07),
                 atlas.uv_fixed('eye'), seg=7, rings=5)
    return m, atlas


def build_fruta():
    atlas = Atlas([[]])
    for name, color in [('apple', 0xe63946), ('appleDark', 0xc22e3c),
                        ('leaf', 0x3e9e5f), ('stem', 0x7a5a3d)]:
        atlas.color(name, color)
    m = Mesh(ao_base=0.7, ao_top=0.7)
    m.sphere((0, 0, 0), (0.5, 0.48, 0.5), atlas.uv_fixed('apple'),
             seg=11, rings=8)
    m.cylinder((0, 0.52, 0), 0.05, 0.04, 0.3, atlas.uv_fixed('stem'),
               seg=6)
    m.cone((0.16, 0.58, 0), 0.2, 0.42, atlas.uv_fixed('leaf'), seg=6,
           rot=rot_matrix(rz=-55))
    return m, atlas


def build_pipoca():
    atlas = Atlas([[]])
    for name, color in [('bucket', 0xf2ead8), ('stripe', 0xc94f42),
                        ('pop', 0xfff3d6), ('popDark', 0xf0dcae)]:
        atlas.color(name, color)
    m = Mesh(ao_base=0.65, ao_top=0.8)
    m.cylinder((0, -0.05, 0), 0.38, 0.52, 0.75,
               atlas.uv_fixed('bucket'), seg=12, cap_bottom=True)
    for i in range(6):
        a = i / 6 * 2 * math.pi
        m.box((math.sin(a) * 0.44, -0.02, math.cos(a) * 0.44),
              (0.16, 0.64, 0.05), atlas.uv_fixed('stripe'),
              rot=rot_matrix(ry=math.degrees(a)))
    for i in range(9):
        a = i * 2.4
        m.sphere((math.sin(a) * 0.32, 0.4 + (i % 3) * 0.15,
                  math.cos(a) * 0.32), (0.21, 0.19, 0.21),
                 atlas.uv_fixed('pop' if i % 2 else 'popDark'),
                 seg=6, rings=4)
    m.sphere((0, 0.62, 0), (0.24, 0.2, 0.24), atlas.uv_fixed('pop'),
             seg=6, rings=4)
    return m, atlas


def build_resto():
    """Coco aberto com canudo (resto de praia)."""
    atlas = Atlas([[]])
    for name, color in [('coco', 0x5da75f), ('cocoDark', 0x4a8a4c),
                        ('flesh', 0xf7f3e8), ('straw', 0xd95f4b)]:
        atlas.color(name, color)
    m = Mesh(ao_base=0.7, ao_top=0.7)
    m.sphere((0, 0, 0), (0.52, 0.48, 0.52), atlas.uv_fixed('coco'),
             seg=11, rings=8)
    m.sphere((0.2, -0.2, 0.32), (0.2, 0.18, 0.2),
             atlas.uv_fixed('cocoDark'), seg=7, rings=5)
    m.cylinder((0, 0.44, 0), 0.3, 0.3, 0.1, atlas.uv_fixed('flesh'),
               seg=10)
    m.cylinder((0.16, 0.72, 0), 0.045, 0.045, 0.7,
               atlas.uv_fixed('straw'), seg=6,
               rot=rot_matrix(rz=-20))
    return m, atlas


def build_nuvem():
    """Grupo de 3 puffs (unidade: base 1; runtime escala 20-50 m e
    instancia 64 grupos). Mesmas proporções do procedural antigo."""
    atlas = Atlas([[]])
    for name, color in [('puff', 0xffffff), ('puffShade', 0xdcebf4)]:
        atlas.color(name, color)
    m = Mesh(ao_base=0.92, ao_top=1.0)
    puffs = [(-0.85, 0, 0, 0.8), (0, 0.22, 0, 1.15), (0.85, 0, 0.2, 0.8)]
    for i, (x, y, z, s) in enumerate(puffs):
        m.sphere((x, y, z), (s, s * 0.34, s * 0.62),
                 atlas.uv_fixed('puff' if i == 1 else 'puffShade'),
                 seg=9, rings=6)
    return m, atlas


def build_olhos():
    """Olho unitário (raio 1) das aves: calota + pupila + brilho.
    Variante = cor da íris (pombo laranja, corvo escuro, gaivota
    marrom). Runtime escala pelo eyeR da espécie e prende no osso
    da cabeça — mesmo GLB no jogo, nos bots e no debug."""
    iris = [0xf06a12, 0x14100c, 0x241611]
    atlas = Atlas([iris])
    for name, color in [('pupil', 0x14161c), ('glint', 0xffffff)]:
        atlas.color(name, color)
    m = Mesh(ao_base=1.0, ao_top=1.0)
    m.sphere((0, 0, 0), (0.94, 1.02, 0.30), atlas.uv_variant(0),
             seg=9, rings=7)
    m.sphere((0, 0, 0.2), (0.5, 0.56, 0.18), atlas.uv_fixed('pupil'),
             seg=7, rings=5)
    m.sphere((0.3, 0.38, 0.32), (0.17, 0.17, 0.09),
             atlas.uv_fixed('glint'), seg=6, rings=4)
    return m, atlas
