#!/usr/bin/env python3
# Pipeline das estruturas geradas (build 14; originais na 22):
# barraca, palmeira, carro, pedestre e guarda-sol do Hunyuan3D
# (só-forma, 10.000 tri, referencias/*-hunyuan-34.glb) -> malha
# COMPLETA sem redução (pedido do Luan: "fique pesado o que for...
# sem reduzir os polígonos"; até a build 21 simplificava p/
# 700-1.200 tri). Limpeza só soldar/deduplicar coincidente e
# despike/Taubin leve por reposicionamento. Pinta por face em
# classes de cor (referencias/*-referencia-34.png) com variação
# ESPACIAL coerente (sorteio por face em malha densa vira ruído),
# transforma pra metros do jogo (origem no chão, frente +z) e
# exporta src/world/propModelData.ts (posições quantizadas Int16
# escala 1000 + índices Uint16 + classe Uint8 por face em base64,
# sem fetch nem loader de GLB). Classes permitem repintura em
# runtime (variantes de carro/pedestre/barraca/guarda-sol).
#
# Barraca mantém os componentes (corpo + 4 banquinhos) pra pintura
# saber o que é banquinho; nenhum componente é reduzido.
# Carro: rodas segmentadas por região cilíndrica e exportadas à
# parte (instanciadas e girando no jogo); o furo no corpo fecha
# com tampa recuada escura (caixa de roda). Escala não-uniforme
# do corpo (4,3 m x 1,9 m x teto 1,55 m) deixaria a roda elíptica
# se ela fosse junto — separada, ela escala uniforme.
# Uso: python3 tools/prop-model/build_props.py [nome...]
import base64, collections, heapq, math, os, sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'bird-model'))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'meshclean'))
from build_birds import load_glb, cap_faces, fill_boundary, resolve_glb  # noqa: E402
from meshclean import weld, clean_topology, despike, taubin  # noqa: E402

# Limpeza build 22 (sem reduzir): só reposicionamento de vértice.
# Carro/pedestre aguentam despike/Taubin um pouco mais fortes;
# parte fina (barraca/palmeira/guarda-sol) vai leve pra não
# amassar copa/folha/cadeira (Taubin forte distorcia a barraca).
CLEAN_STRONG = dict(despike_iters=8, despike_threshold=0.28, taubin_pairs=2)
CLEAN_LIGHT = dict(despike_iters=6, despike_threshold=0.30, taubin_pairs=1)

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')

def components(V, F):
    parent = list(range(len(V)))
    def find(a):
        while parent[a] != a: parent[a] = parent[parent[a]]; a = parent[a]
        return a
    for f in F:
        for a, b in [(f[0], f[1]), (f[1], f[2])]:
            ra, rb = find(a), find(b)
            if ra != rb: parent[ra] = rb
    groups = collections.defaultdict(list)
    for fi, f in enumerate(F): groups[find(f[0])].append(fi)
    out = []
    for fis in sorted(groups.values(), key=len, reverse=True):
        Fsub = F[fis]; used = np.unique(Fsub)
        remap = {v: i for i, v in enumerate(used)}
        out.append((V[used], np.array([[remap[v] for v in f] for f in Fsub])))
    return out

def face_data(V, F):
    C = V[F].mean(1)
    a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    N = np.cross(b - a, c - a); ln = np.linalg.norm(N, axis=1)
    ln[ln == 0] = 1; N = N / ln[:, None]
    return C, N

def boundary_count(F):
    e = collections.Counter()
    for f in F:
        for a, b in [(f[0], f[1]), (f[1], f[2]), (f[2], f[0])]:
            e[tuple(sorted((int(a), int(b))))] += 1
    return sum(1 for v in e.values() if v == 1)

# ---------------------------------------------------------------- pintura
# Cada pintor recebe (V, F, comp_id_por_face) no espaço do modelo e
# devolve (classes_por_face, paleta [(nome, 0xRRGGBB)]).
def spatial_roll(C, seed, cell=0.07):
    # Variação de cor coerente no espaço (build 22): hash da célula
    # do centroide — faces vizinhas caem na mesma célula e a mancha
    # tem tamanho de tábua/folha, não de triângulo. Sorteio por face
    # (builds <=21, malha grossa) em 10k tri vira chuvisco.
    q = np.floor((C + seed * 0.618) / cell).astype(np.int64)
    h = (q[:, 0] * 374761393 + q[:, 1] * 668265263
         + q[:, 2] * 1274126177 + seed * 974634211)
    h = (h ^ (h >> 13)) * 1274126177
    return ((h ^ (h >> 16)) & 0xFFFFFF) / 0x1000000

def painter(palette):
    idx = {name: i for i, (name, _) in enumerate(palette)}
    return idx

def paint_barraca(V, F, comp):
    pal = [('stripe', 0x25a79b), ('stripeWhite', 0xf7f3e8),
           ('wood', 0xd9a05e), ('woodDark', 0xb57f47), ('woodLight', 0xecc084),
           ('shadow', 0x9a7448), ('coconut', 0x6fae3f), ('coconutDark', 0x4e8f35),
           ('goodsTeal', 0x2a9d8f), ('goodsYellow', 0xe3b34c),
           ('goodsRed', 0xd95f4b), ('goodsBlue', 0x5b7fa6),
           ('goodsWhite', 0xf2ead8), ('stoolSeat', 0x25a79b),
           ('stoolSeatAlt', 0xf7f3e8)]
    K = painter(pal); C, N = face_data(V, F)
    roll = spatial_roll(C, 41)
    goods = [K['goodsTeal'], K['goodsYellow'], K['goodsRed'], K['goodsBlue'], K['goodsWhite']]
    out = np.full(len(F), K['wood'], int)
    for i in range(len(F)):
        x, y, z = C[i]; nx, ny, nz = N[i]
        if comp[i] > 0:  # banquinhos na frente
            if y > -0.56 and ny > 0.25:
                out[i] = K['stoolSeat'] if comp[i] % 2 else K['stoolSeatAlt']
            else:
                out[i] = K['woodDark'] if roll[i] < 0.4 else K['wood']
            continue
        # telhado listrado (inclui beiral) + toldinho lateral
        if y > 0.42 or (y > 0.30 and ny > 0.35 and abs(z) > 0.55):
            out[i] = K['stripe'] if int((x + 1.08) / 0.36) % 2 == 0 else K['stripeWhite']
            continue
        if x < -0.80 and -0.02 < y < 0.34 and ny > 0.1:
            out[i] = K['stripe'] if int((z + 0.6) / 0.22) % 2 == 0 else K['stripeWhite']
            continue
        if y > 0.14 and ny < -0.15:  # forro do telhado
            out[i] = K['shadow']; continue
        if y > 0.18 and abs(nx) > 0.45:  # empenas
            out[i] = K['woodDark'] if roll[i] < 0.5 else K['wood']; continue
        # cachos de coco pendurados nos cantos da frente
        if z > 0.48 and -0.08 < y < 0.22 and abs(x) > 0.52:
            out[i] = K['coconut'] if roll[i] < 0.65 else K['coconutDark']; continue
        # mercadoria no balcão: cocos à esquerda, garrafas à direita
        if 0.18 < z < 0.62 and -0.36 < y < 0.02:
            if x < -0.18:
                out[i] = K['coconut'] if roll[i] < 0.6 else K['coconutDark']
            elif roll[i] < 0.30:
                out[i] = goods[int(abs(x) * 9 + roll[i] * 3) % len(goods)]
            else:
                out[i] = K['woodLight']
            continue
        # prateleiras do fundo com garrafas
        if -0.82 < z < -0.30 and -0.32 < y < 0.18 and nz > 0.15:
            if roll[i] < 0.22:
                out[i] = goods[int((x + 1) * 7 + (y + 0.3) * 11) % len(goods)]
            else:
                out[i] = K['shadow']
            continue
        if z < -0.55 and nz > 0.2:  # parede interna do fundo
            out[i] = K['shadow']; continue
        # balcão: tampo claro, frente em tábuas com faixa verde-azulada
        if z > 0.42 and y < -0.20:
            if ny > 0.5: out[i] = K['woodLight']
            elif -0.74 < y < -0.60: out[i] = K['stripe']
            else: out[i] = K['wood'] if int((y + 0.8) / 0.13) % 2 == 0 else K['woodDark']
            continue
        if abs(x) > 0.70 and y < 0.18:  # laterais em tábuas
            out[i] = K['wood'] if int((z + 1) / 0.16) % 2 == 0 else K['woodDark']
            continue
        if z < -0.72 and nz < -0.2:  # fundo externo
            out[i] = K['woodDark'] if int((x + 1) / 0.16) % 2 == 0 else K['wood']
            continue
        if y < -0.70: out[i] = K['woodDark']; continue
        out[i] = K['wood'] if roll[i] < 0.6 else K['woodDark']
    return out, pal

def paint_palmeira(V, F, comp):
    pal = [('trunk', 0xd9b47e), ('trunkDark', 0xb08a52),
           ('leaf', 0x2f9e44), ('leafLight', 0x57c84f), ('leafDark', 0x1f7a38),
           ('coconut', 0x69a83e), ('coconutDark', 0x4c8430)]
    K = painter(pal); C, N = face_data(V, F)
    roll = spatial_roll(C, 43)
    out = np.full(len(F), K['leaf'], int)
    for i in range(len(F)):
        x, y, z = C[i]; nx, ny, nz = N[i]
        # eixo do tronco curvo (base x~0,09 -> topo x~-0,08)
        cx = 0.09 - 0.20 * min(1.0, max(0.0, (y + 1.0) / 1.15))
        cz = 0.04 - 0.03 * min(1.0, max(0.0, (y + 1.0) / 1.15))
        dist_axis = math.hypot(x - cx, z - cz)
        if y < 0.16 and dist_axis < 0.25:
            out[i] = K['trunk'] if int((y + 1.0) / 0.15) % 2 == 0 else K['trunkDark']
            continue
        # cacho de cocos sob a copa
        if -0.18 < y < 0.22 and math.hypot(x + 0.03, z) < 0.36:
            out[i] = K['coconut'] if roll[i] < 0.6 else K['coconutDark']; continue
        if ny > 0.35: out[i] = K['leafLight'] if roll[i] < 0.7 else K['leaf']
        elif ny < -0.25: out[i] = K['leafDark']
        else: out[i] = K['leaf'] if roll[i] < 0.65 else K['leafDark']
    return out, pal

def paint_carro(V, F, comp):
    pal = [('body', 0xe83224), ('bodyDark', 0xc22418), ('glass', 0x1f2c3d),
           ('glassLight', 0x33465c), ('dark', 0x33373d), ('well', 0x1d1f24),
           ('headlight', 0xf3ead0), ('taillight', 0x8f1620),
           ('plate', 0xf2f0e8), ('mirror', 0xd63a2f)]
    K = painter(pal); C, N = face_data(V, F)
    roll = spatial_roll(C, 47)
    out = np.full(len(F), K['body'], int)
    for i in range(len(F)):
        x, y, z = C[i]; nx, ny, nz = N[i]
        if y > 0.44: out[i] = K['dark']; continue  # antena
        if abs(z) > 0.50 and -0.02 < y < 0.22: out[i] = K['mirror']; continue
        # cabine envidraçada por regra ESPACIAL (build 22): a regra
        # por normal da malha grossa, na malha original densa,
        # deixava ilhas da cor do corpo dentro do vidro (para-brisa
        # estilhaçado). Teto acima de y=0,385, colunas A/B/C nas
        # laterais, vidro na faixa da cabine (lateral/frente/trás).
        if y > 0.15 and -0.55 < x < 0.92:
            if y > 0.41:
                out[i] = K['body']  # teto
            elif abs(z) > 0.30 and (abs(x + 0.30) < 0.028 or abs(x - 0.16) < 0.026
                                    or abs(x - 0.64) < 0.032):
                out[i] = K['body']  # colunas A/B/C
            elif abs(z) > 0.26 or x < -0.28 or x > 0.60:
                out[i] = K['glassLight'] if ny > 0.72 else K['glass']
            else:
                out[i] = K['body']
            continue
        if x < -0.94 and -0.17 < y < -0.06 and 0.28 < abs(z) < 0.44 and nx < -0.55:
            out[i] = K['headlight']; continue
        if x < -0.92 and -0.37 < y < -0.21 and abs(z) < 0.27:
            out[i] = K['dark']; continue  # grade
        if x > 0.88 and -0.14 < y < 0.10 and abs(z) > 0.23 and nx > 0.35:
            out[i] = K['taillight']; continue
        if x > 0.95 and -0.30 < y < -0.18 and abs(z) < 0.13:
            out[i] = K['plate']; continue
        if abs(x) > 0.88 and y < -0.33: out[i] = K['dark']; continue
        if y < -0.40 and abs(z) > 0.38: out[i] = K['dark']; continue
        out[i] = K['bodyDark'] if (y < -0.26 and roll[i] < 0.55) or roll[i] < 0.04 else K['body']
    return out, pal

def paint_roda(V, F, comp):
    # Espaço do modelo, roda dianteira do lado +z (centro -0,62,-0,32).
    pal = [('tire', 0x23252a), ('hub', 0xc7ccd1), ('hubDark', 0x8a929c)]
    K = painter(pal); C, N = face_data(V, F)
    out = np.full(len(F), K['tire'], int)
    for i in range(len(F)):
        x, y, z = C[i]
        r = math.hypot(x + 0.62, y + 0.32)
        if abs(z) > 0.42 and r < 0.085:
            out[i] = K['hubDark'] if r < 0.04 else K['hub']
    return out, pal

def paint_pedestre(V, F, comp):
    pal = [('skin', 0xe8a05c), ('skinDark', 0xc97e42), ('hair', 0x2e1c10),
           ('shirt', 0x1fae4a), ('shirtDark', 0x178a3a),
           ('emblem', 0xf7d117), ('emblemCore', 0x2456a6),
           ('shorts', 0x1663d9), ('shortsDark', 0x114ea8),
           ('flipflop', 0x1f6fd0), ('dark', 0x2b2118), ('teeth', 0xffffff)]
    K = painter(pal); C, N = face_data(V, F)
    roll = spatial_roll(C, 53)
    out = np.full(len(F), K['skin'], int)
    for i in range(len(F)):
        x, y, z = C[i]; nx, ny, nz = N[i]
        # cabeça: cabelo em cima/atrás/franja, rosto na frente
        if y > 0.20:
            if abs(x) > 0.34 and 0.30 < y < 0.62 and abs(z) < 0.14:
                out[i] = K['skin']  # orelhas
            elif y > 0.72 or z < 0.10 or ny > 0.45:
                out[i] = K['hair']
            elif 0.32 < y < 0.385 and z > 0.38 and abs(x) < 0.08 and nz > 0.7:
                out[i] = K['teeth'] if y > 0.345 else K['skinDark']  # sorriso
            elif z > 0.36 and 0.40 < y < 0.56 and abs(x) < 0.07:
                out[i] = K['skin']  # nariz (antes virava borrão branco)
            else:
                out[i] = K['skin'] if roll[i] < 0.97 else K['skinDark']
            continue
        if y > 0.10 and abs(x) < 0.20: out[i] = K['skin']; continue  # pescoço
        # camiseta + mangas, com emblema losango/círculo na frente
        if -0.40 < y < 0.18 and abs(x) < 0.54:
            if nz > 0.4 and z > 0.16:
                if math.hypot(x, y + 0.13) < 0.105:
                    out[i] = K['emblemCore']; continue
                if abs(x) / 0.26 + abs(y + 0.13) / 0.21 < 1.0:
                    out[i] = K['emblem']; continue
            if abs(x) > 0.40 and y < -0.14:
                out[i] = K['skin']; continue  # antebraço/mão
            out[i] = K['shirt'] if roll[i] < 0.85 else K['shirtDark']; continue
        if abs(x) > 0.38 and y < 0.10: out[i] = K['skin']; continue  # braços
        if -0.70 < y <= -0.38 and abs(x) < 0.42:
            out[i] = K['shortsDark'] if y < -0.62 else K['shorts']; continue
        if y <= -0.90:  # chinelos + dedos
            if ny > 0.45 and z > 0.10: out[i] = K['skin']
            elif ny > 0.45 and z < -0.02: out[i] = K['skin']
            else: out[i] = K['flipflop']
            continue
        out[i] = K['skin'] if roll[i] < 0.88 else K['skinDark']  # pernas
    return out, pal

def paint_guarda_sol(V, F, comp):
    pal = [('stripe', 0xf27059), ('stripeWhite', 0xfaf5ec),
           ('stripeShade', 0xd95a44), ('stripeWhiteShade', 0xe8e0d0),
           ('wood', 0xd9a066), ('woodDark', 0xb57f47),
           ('sand', 0xe8cf9e), ('sandDark', 0xd8bc84)]
    K = painter(pal); C, N = face_data(V, F)
    roll = spatial_roll(C, 59)
    out = np.full(len(F), K['sand'], int)
    canopy_c = (-0.11, -0.14)  # centro da copa (x, z)
    pole_a = np.array([0.14, -0.86, 0.02]); pole_b = np.array([-0.11, 0.50, -0.14])
    for i in range(len(F)):
        x, y, z = C[i]; nx, ny, nz = N[i]
        # haste inclinada primeiro: a regra da copa vazava listra nela
        p = np.array([x, y, z]); ab = pole_b - pole_a
        t = min(1.0, max(0.0, np.dot(p - pole_a, ab) / np.dot(ab, ab)))
        if np.linalg.norm(p - (pole_a + ab * t)) < 0.075 and y < 0.40:
            out[i] = K['wood'] if roll[i] < 0.7 else K['woodDark']; continue
        # copa listrada por setor angular
        if y > -0.16 and math.hypot(x - canopy_c[0], z - canopy_c[1]) < 1.02:
            ang = math.atan2(z - canopy_c[1], x - canopy_c[0])
            sector = int((ang + math.pi) / (math.pi / 4)) % 2
            if ny < -0.22:
                out[i] = K['stripeShade'] if sector == 0 else K['stripeWhiteShade']
            else:
                out[i] = K['stripe'] if sector == 0 else K['stripeWhite']
            continue
        # cadeira de praia: tecido listrado + armação de madeira
        if x > 0.26 and y > -0.72:
            if y < -0.66 or abs(z - 0.22) > 0.42:
                out[i] = K['wood'] if roll[i] < 0.7 else K['woodDark']
            else:
                out[i] = K['stripe'] if int((z + 0.30) / 0.11) % 2 == 0 else K['stripeWhite']
            continue
        if y < -0.58:
            out[i] = K['sand'] if roll[i] < 0.82 else K['sandDark']; continue
        out[i] = K['wood'] if roll[i] < 0.6 else K['woodDark']
    return out, pal

# ---------------------------------------------------------------- transformações
# Modelo -> metros do jogo: origem no chão sob o centro, frente +z.
def tf_barraca(V):
    out = V.copy()
    out[:, 0] = V[:, 0] * 2.05          # 4,08 m de largura
    out[:, 1] = (V[:, 1] + 0.802) * 2.182  # chão 0, topo ~3,48 m (bbox original)
    out[:, 2] = V[:, 2] * 1.825         # 3,65 m de fundo (banquinhos inclusos)
    return out

def tf_palmeira(V):
    # Build 24 (auditoria): proporção da referência — tronco grosso e
    # copa larga caindo. Antes esticava o tronco p/ copa a 6,35 m e
    # comprimia a copa: palmeira fina, fronde pequena, sem coco visível.
    out = V.copy()
    y = V[:, 1]
    widen = np.where(y <= 0.10, 3.15, 3.45)  # tronco grosso, copa larga
    out[:, 0] = (V[:, 0] - 0.085) * widen
    out[:, 2] = (V[:, 2] - 0.04) * widen    # copa ~5,0 x 5,2 m
    out[:, 1] = np.where(y <= 0.10, (y + 0.997) / 1.097 * 4.55,
                         4.55 + (y - 0.10) * 1.85)  # topo ~6,2 m
    return out

def tf_carro(V):
    out = np.zeros_like(V)
    out[:, 0] = V[:, 2] * 1.845           # largura 1,90 m (retrovisores 2,08)
    out[:, 1] = (V[:, 1] + 0.498) * 1.652  # teto 1,55 m, antena 1,64 m
    out[:, 2] = -V[:, 0] * 2.163          # comprimento 4,30 m, frente +z
    return out

def tf_roda(V):
    # Roda dianteira +z do modelo -> local do jogo: origem no centro,
    # eixo em x, escala uniforme (diâmetro 0,68 m).
    out = np.zeros_like(V)
    out[:, 0] = (V[:, 2] - 0.45) * 1.84
    out[:, 1] = (V[:, 1] + 0.32) * 1.84
    out[:, 2] = -(V[:, 0] + 0.62) * 1.84
    return out

def tf_pedestre(V):
    s = 1.73 / 1.987
    out = V * s
    out[:, 1] = (V[:, 1] + 0.998) * s     # 1,73 m
    return out

def tf_guarda_sol(V):
    out = V.copy()
    out[:, 0] = (V[:, 0] + 0.11) * 1.9    # centro da copa na origem
    out[:, 1] = (V[:, 1] + 0.90) * 1.756  # topo 3,11 m = surfaceY da colisão, borda da copa ~1,6 m
    out[:, 2] = (V[:, 2] + 0.14) * 1.9    # copa ~3,2 m, cadeira ao lado
    return out

# Olhos/sobrancelhas do pedestre como geometria extra (face pintada
# borraria): octaedros achatados fundidos na mesma malha/classe.
def pedestre_extras(pal):
    K = painter(pal); verts, faces, classes = [], [], []
    def octa(cx, cy, cz, rx, ry, rz, cls):
        base = len(verts)
        verts.extend([(cx + rx, cy, cz), (cx - rx, cy, cz), (cx, cy + ry, cz),
                      (cx, cy - ry, cz), (cx, cy, cz + rz), (cx, cy, cz - rz)])
        for a, b, c in [(4, 0, 2), (4, 2, 1), (4, 1, 3), (4, 3, 0),
                        (5, 2, 0), (5, 1, 2), (5, 3, 1), (5, 0, 3)]:
            faces.append((base + a, base + b, base + c)); classes.append(cls)
    def box(cx, cy, cz, sx, sy, sz, rotz, cls):
        base = len(verts); cs, sn = math.cos(rotz), math.sin(rotz)
        for dx, dy, dz in [(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),
                           (-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]:
            px, py = dx * sx / 2, dy * sy / 2
            verts.append((cx + px * cs - py * sn, cy + px * sn + py * cs, cz + dz * sz / 2))
        for a, b, c, d in [(4,5,6,7),(1,0,3,2),(0,4,7,3),(5,1,2,6),(7,6,2,3),(0,1,5,4)]:
            faces.append((base + a, base + b, base + c)); classes.append(cls)
            faces.append((base + a, base + c, base + d)); classes.append(cls)
    for side in (-1, 1):
        octa(side * 0.14, 1.33, 0.295, 0.040, 0.056, 0.024, K['dark'])
        box(side * 0.145, 1.455, 0.28, 0.095, 0.016, 0.018, -side * 0.07, K['hair'])
    return np.array(verts, float), np.array(faces, int), np.array(classes, int)

MODELS = {
    'barraca': dict(paint=paint_barraca, tf=tf_barraca, components=5, clean=CLEAN_LIGHT),
    'palmeira': dict(paint=paint_palmeira, tf=tf_palmeira, clean=CLEAN_LIGHT),
    'carro': dict(paint=paint_carro, tf=tf_carro, clean=CLEAN_STRONG),
    'pedestre': dict(paint=paint_pedestre, tf=tf_pedestre, clean=CLEAN_STRONG),
    'guarda-sol': dict(paint=paint_guarda_sol, tf=tf_guarda_sol, clean=CLEAN_LIGHT),
}

def clean_original(V0, F0, clean):
    """Soldar/deduplicar coincidente + despike/Taubin leve.
    Nenhum triângulo some por decimação (build 22)."""
    V, F = clean_topology(*weld(V0, F0))
    # Base intocável: despike/Taubin não podem afundar/levantar o
    # contato com o chão (barraca afundava 3 cm).
    protect = V[:, 1] < V[:, 1].min() + 0.015
    V = despike(V, F, iterations=clean['despike_iters'],
                threshold=clean['despike_threshold'], protect=protect)
    V = taubin(V, F, pairs=clean['taubin_pairs'], protect=protect)
    return V, F

def subdivide_long(V, F, comp, max_edge=0.18, rounds=4):
    # Build 24: o original tem triângulos enormes (aresta até ~1,0)
    # ao lado de miúdos; pintura por classe/centroide nesses triângulos
    # vira zigzag (listra do toldo, setor da copa, vidro do carro).
    # Subdividir (adiciona triângulo, nunca reduz) só nas arestas
    # longas, de forma conforme (vizinho que compartilha a aresta
    # também divide nela): forma idêntica, zero arestas de borda.
    V = [row.copy() for row in V]
    F = [tuple(int(x) for x in f) for f in F]
    comp = list(comp)
    for _ in range(rounds):
        long_edges = set()
        for a, b, d in F:
            for u, w in [(a, b), (b, d), (d, a)]:
                if np.linalg.norm(V[u] - V[w]) > max_edge:
                    long_edges.add((min(u, w), max(u, w)))
        if not long_edges:
            break
        mid = {}
        def midpoint(a, b):
            key = (min(a, b), max(a, b))
            if key not in mid:
                mid[key] = len(V)
                V.append((V[a] + V[b]) / 2)
            return mid[key]
        F2, comp2 = [], []
        for (a, b, d), c in zip(F, comp):
            m = {}
            for u, w in [(a, b), (b, d), (d, a)]:
                if (min(u, w), max(u, w)) in long_edges:
                    m[(u, w)] = midpoint(u, w)
            if not m:
                F2.append((a, b, d)); comp2.append(c); continue
            ab, bd, da = m.get((a, b)), m.get((b, d)), m.get((d, a))
            if ab is not None and bd is not None and da is not None:
                tris = [(a, ab, da), (ab, b, bd), (da, bd, d), (ab, bd, da)]
            elif ab is not None and bd is not None:
                tris = [(a, ab, d), (ab, bd, d), (ab, b, bd)]
            elif bd is not None and da is not None:
                tris = [(a, b, bd), (a, bd, da), (da, bd, d)]
            elif da is not None and ab is not None:
                tris = [(a, ab, da), (ab, b, d), (ab, d, da)]
            elif ab is not None:
                tris = [(a, ab, d), (ab, b, d)]
            elif bd is not None:
                tris = [(a, b, bd), (a, bd, d)]
            else:
                tris = [(a, b, da), (b, d, da)]
            F2 += tris; comp2 += [c] * len(tris)
        F, comp = F2, comp2
    return np.array(V), np.array(F), np.array(comp)

def build_model(name):
    cfg = MODELS[name]
    V0, F0 = load_glb(resolve_glb(f'referencias/{name}-hunyuan-34.glb'))
    if cfg.get('components'):
        parts = components(V0, F0)
        assert len(parts) == cfg['components'], (name, len(parts))
        Vs, Fs, comp = [], [], []
        off = 0
        for ci, (Vc, Fc) in enumerate(parts):
            V2, F2 = clean_original(Vc, Fc, cfg['clean'])
            Vs.append(V2); Fs.append(F2 + off); comp += [ci] * len(F2); off += len(V2)
        V, F, comp = np.vstack(Vs), np.vstack(Fs), np.array(comp)
    else:
        V, F = clean_original(V0, F0, cfg['clean'])
        comp = np.zeros(len(F), int)
    if name in ('barraca', 'palmeira', 'carro', 'guarda-sol'):
        V, F, comp = subdivide_long(V, F, comp)
    print(f"{name}: {len(F0)} -> {len(F)} tri (sem redução), {len(V)} verts, "
          f"arestas de borda {boundary_count(F)}")
    classes, pal = cfg['paint'](V, F, comp)
    Vg = cfg['tf'](V)
    extra = None
    if name == 'pedestre':
        ev, ef, ec = pedestre_extras(pal)
        extra = (ev, ef + len(Vg), ec)
        Vg = np.vstack([Vg, ev]); F = np.vstack([F, ef + (len(Vg) - len(ev))])
        classes = np.concatenate([classes, ec])
    if name == 'carro':
        # segmenta as 4 rodas; corpo fecha os furos com tampa escura
        C, _ = face_data(V, F)
        wheel = np.zeros(len(F), bool)
        for sx in (-1, 1):
            wheel |= (np.abs(C[:, 2]) > 0.38) & \
                     (((C[:, 0] - sx * 0.62) / 0.185) ** 2 +
                      ((C[:, 1] + 0.32) / 0.185) ** 2 < 1)
        body_idx = np.where(~wheel)[0]
        centers, cap_tris, _loops = cap_faces(V, F, body_idx, (0, -0.1, 0))
        K = painter(pal)
        Fbody = [tuple(int(x) for x in F[i]) for i in body_idx]
        cbody = [int(classes[i]) for i in body_idx]
        for f in cap_tris:
            Fbody.append(tuple(int(x) for x in f))
            cbody.append(K['well'])
        # Borda ramificada do corte da roda (malha densa): leque
        # recuado fecha o que o ear clipping deixou aberto.
        extra_v = []
        for _round in range(6):
            Vall = np.vstack([V] + extra_v) if extra_v else V
            fill_c, fill_tris, _fl = fill_boundary(Vall, Fbody, (0, -0.1, 0))
            if not fill_tris:
                break
            remap_fill = {}
            for j, cen in enumerate(fill_c):
                extra_v.append(np.array([cen]))
                remap_fill[-(j + 1)] = len(V) + sum(len(e) for e in extra_v) - 1
            for f in fill_tris:
                Fbody.append(tuple(remap_fill.get(v, v) for v in f))
                cbody.append(K['well'])
        Vbody = np.vstack([Vg, cfg['tf'](np.vstack(extra_v))]) if extra_v else Vg
        print(f"  carro corpo {len(Fbody)} tri (tampas {len(cap_tris)}), "
              f"rodas {int(wheel.sum())} tri nas 4")
        # uma roda (dianteira, lado +z do modelo) como modelo próprio
        one = np.where(wheel & (C[:, 0] < 0) & (C[:, 2] > 0))[0]
        centers_w, cap_w, _loops_w = cap_faces(V, F, one, (-0.62, -0.32, 0.0))
        Fw = [tuple(int(x) for x in F[i]) for i in one] + \
             [tuple(int(x) for x in f) for f in cap_w]
        cw_all, pal_w = paint_roda(V, F, comp)
        cw = [int(cw_all[i]) for i in one] + [painter(pal_w)['tire']] * len(cap_w)
        extra_w = []
        for _round in range(6):
            Vall = np.vstack([V] + extra_w) if extra_w else V
            fill_c, fill_tris, _fl = fill_boundary(Vall, Fw, (-0.62, -0.32, 0.0))
            if not fill_tris:
                break
            remap_fill = {}
            for j, cen in enumerate(fill_c):
                extra_w.append(np.array([cen]))
                remap_fill[-(j + 1)] = len(V) + sum(len(e) for e in extra_w) - 1
            for f in fill_tris:
                Fw.append(tuple(remap_fill.get(v, v) for v in f))
                cw.append(painter(pal_w)['tire'])
        Vw = np.vstack([V] + extra_w) if extra_w else V
        used = np.unique(np.array(Fw))
        remap = {v: i for i, v in enumerate(used)}
        Fw = np.array([[remap[v] for v in f] for f in Fw])
        wheel_model = (tf_roda(Vw[used]), Fw, np.array(cw), pal_w)
        print(f"  roda {len(Fw)} tri, arestas de borda {boundary_count(Fw)}")
        return (Vbody, np.array(Fbody), np.array(cbody), pal), wheel_model
    return (Vg, F, classes, pal), None

def export_ts(models):
    def b64(arr): return base64.b64encode(arr.tobytes()).decode()
    out = []
    out.append('// Estruturas geradas (Hunyuan3D, só-forma), build 22: barraca,')
    out.append('// palmeira, carro (+ roda separada), pedestre e guarda-sol')
    out.append('// na malha ORIGINAL completa (~10.000 tri cada, sem redução;')
    out.append('// só soldar/deduplicar coincidente e despike/Taubin leve),')
    out.append('// cor das referências e transformados pra metros do jogo')
    out.append('// (origem no chão, frente +z). Pipeline em tools/prop-model/.')
    out.append('// Posições quantizadas Int16 (escala 1000 = mm), índices')
    out.append('// Uint16 e classe Uint8 por face em base64, embutidos no')
    out.append('// bundle (sem fetch nem loader de GLB).')
    out.append('export interface PropModelData {')
    out.append('  tris: number; vertsB64: string; indexB64: string; classB64: string;')
    out.append('  palette: { name: string; color: number }[];')
    out.append('  bbox: { min: [number, number, number]; max: [number, number, number] };')
    out.append('}')
    out.append('export const PROP_MODELS: Record<string, PropModelData> = {')
    for name, (V, F, classes, pal) in models.items():
        q = np.round(V * 1000).astype('<i2')
        assert np.abs(V).max() < 32, name
        pal_s = ', '.join("{ name: '%s', color: 0x%06x }" % (n, c) for n, c in pal)
        mn = ', '.join(f'{v:.3f}' for v in V.min(0))
        mx = ', '.join(f'{v:.3f}' for v in V.max(0))
        out.append(f"  '{name}': {{ tris: {len(F)},")
        out.append(f"    vertsB64: '{b64(q)}',")
        out.append(f"    indexB64: '{b64(F.astype('<u2'))}',")
        out.append(f"    classB64: '{b64(classes.astype(np.uint8))}',")
        out.append(f"    palette: [{pal_s}],")
        out.append(f"    bbox: {{ min: [{mn}], max: [{mx}] }} }},")
    out.append('};')
    path = os.path.join(ROOT, 'src/world/propModelData.ts')
    open(path, 'w').write('\n'.join(out) + '\n')
    print('escrito src/world/propModelData.ts')

def preview(models):
    # Render pintado frente/lado/3-4/cima de cada estrutura (escala do
    # jogo) pra conferência visual; não entra no bundle.
    sys.path.insert(0, '/tmp')
    try:
        from zrender import render
    except ImportError:
        print('preview pulado (sem /tmp/zrender.py)'); return
    from PIL import Image, ImageDraw
    names = list(models)
    views = ['front', 'right', '34', 'top']
    S = 380
    sheet = Image.new('RGB', (S * len(views), S * len(names) + 28), (255, 255, 255))
    dr = ImageDraw.Draw(sheet)
    for j, v in enumerate(views): dr.text((j * S + 8, 8), v, fill=(0, 0, 0))
    for i, name in enumerate(names):
        V, F, classes, pal = models[name]
        colors = np.array([[(c >> 16) & 255, (c >> 8) & 255, c & 255]
                           for _, c in pal], float)[classes]
        for j, v in enumerate(views):
            sheet.paste(render(V, F, colors=colors, view=v, size=S), (j * S, 28 + i * S))
        dr.text((8, 28 + i * S + 8), f'{name} {len(F)} tri', fill=(200, 0, 0))
    path = '/tmp/estruturas-build22-preview.png'
    sheet.save(path)
    print('preview', path)

if __name__ == '__main__':
    names = sys.argv[1:] or list(MODELS)
    models = {}
    for name in names:
        model, wheel = build_model(name)
        models[name] = model
        if wheel: models['carro-roda'] = wheel
    if set(names) == set(MODELS):
        export_ts(models)
        preview(models)
    else:
        preview(models)
