#!/usr/bin/env python3
"""Pedestre refeito do zero (build 39, ossos refeitos na build 40).

Luan rejeitou o pedestre das builds 30-38: "não está com textura
sobre, está com os polígonos pintados... as animações empurram a
barriga dele e levantam os pés deixando ele na ponta dos pés".
Diagnóstico: a pintura era classe por face (fronteira
cabelo/pele/roupa em zig-zague de triângulos) e o rig do afk.ai
tinha coluna comprimida (pelvis y=0,03, pescoço y=0,15 num corpo
de y -1..1) e quadril desconectado da coxa (thigh y=-0,48), então
os clips empurravam a barriga e o pé não plantava.

Build 39, tudo nosso a partir do base original
referencias/pedestre-hunyuan-34.glb (10.000 tri, braços
abaixados, sem UV/rig/textura):
- malha decimada ~2,3k tri com partição por parte do corpo e
  suavização Taubin (sem espinhos, silhueta do base);
- UV cilíndrico próprio por parte (cabeça, tronco, bermuda,
  braços, pernas) e textura PINTADA sobre a superfície: rosto
  (olhos, sobrancelha, boca, blush), cabelo com linha suave,
  camisa com emblema/gola/costura, bermuda com bolso/cadarço,
  pele, chinelo com tira. Fronteira é curva desenhada na
  textura, não aresta de triângulo;
- 12 roupas = 12 tiles 512² numa textura 2048×1536 (grade 4×3);
  o runtime desloca o UV pro tile da variante
  (applyVariantUV + variantGrid nas métricas);
- esqueleto próprio de 19 ossos encaixado no corpo chibi,
  pesos por região (cabeça rígida, barriga no tronco sem
  pelvis/coxa, sola inteira em foot/toe);
- clips autorais (Walk, Walk_Female, Jog, Idle_A, Idle_Subtle,
  Idle_TalkingPhone, Sitting_Idle, Rest Pose em T): marcha com
  sola plana em contato (calcanhar→ponta), tronco ereto,
  grounding calculado por FK e assado na pelvis, velocidade
  natural medida do pé em contato pra cadência da rua.

Build 40 (Luan: "com braços abertos ele parece uma pipa pq
parte do braço ficou pra trás"): a classificação por limiar
de |x| cortava o braço no comprimento (metade interna do
antebraço/mão = "tronco", peso de coluna) e os pesos
gaussianos vazavam entre ossos vizinhos (antebraço 0,43 no
braço, upperarm na lateral da camisa = membrana). Agora a
parte do corpo sai da menor distância com sinal a cápsulas/
elipsoides, o peso anda pelo eixo de cada membro com
transição estreita na junta, tronco não tem peso de braço e
braço não tem peso de coluna; a folha de fusão braço×corpo é
cortada, podada e os buracos tampados por parte. Textura,
12 roupas, clips e marcha da build 39 mantidos (grounding
re-assado com os pesos novos, sola plana medida igual).
"""
import json
import math
import struct
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from glblib import GlbWriter, rgb, shade
from organic import cluster_decimate, decimate_to, smooth_normals, top4_weights

ROOT = Path(__file__).resolve().parents[2]
BASE_GLB = ROOT / 'referencias' / 'pedestre-hunyuan-34.glb'

# Escala do jogo (pedestrianModel.ts): modelo y -0,998..0,989.
PED_SCALE = 1.73 / 1.987 * 0.95
SOLE_Y = -0.998

VARIANTS = [
    dict(shirt=0x2ea84f, shorts=0x2470c8, skin=0xe0a878, hair=0x3a2618, flipflop=0x1f6fd0),
    dict(shirt=0xd95f4b, shorts=0x3a465e, skin=0xf1c27d, hair=0x111111, flipflop=0xd95f4b),
    dict(shirt=0x5b7fa6, shorts=0xe8e2d4, skin=0x8d5524, hair=0x111111, flipflop=0x5b7fa6),
    dict(shirt=0xe3b34c, shorts=0x3f8f83, skin=0xc68642, hair=0x4a3220, flipflop=0xe3b34c),
    dict(shirt=0x3f8f83, shorts=0x5a4a3a, skin=0xffdbac, hair=0x8a6844, flipflop=0x3f8f83),
    dict(shirt=0xe08a4c, shorts=0x2470c8, skin=0xe0ac69, hair=0x2b2118, flipflop=0xe08a4c),
    dict(shirt=0x8a7bb8, shorts=0x3a465e, skin=0xf1c27d, hair=0xd9d9d9, flipflop=0x8a7bb8),
    dict(shirt=0xc96f8a, shorts=0x707880, skin=0xc68642, hair=0x111111, flipflop=0xc96f8a),
    dict(shirt=0x2ea84f, shorts=0xe3b34c, skin=0x8d5524, hair=0x111111, flipflop=0x2ea84f),
    dict(shirt=0xf2f0e8, shorts=0xd95f4b, skin=0xe0a878, hair=0x4a3220, flipflop=0xd95f4b),
    dict(shirt=0x4aa88f, shorts=0x3a465e, skin=0xffdbac, hair=0x2b2118, flipflop=0x4aa88f),
    dict(shirt=0xdd7a52, shorts=0x3f8f83, skin=0x8d5524, hair=0x111111, flipflop=0xdd7a52),
]

# ---------------------------------------------------------------- malha
def load_glb(path):
    d = Path(path).read_bytes()
    ln = struct.unpack('<I', d[12:16])[0]
    gltf = json.loads(d[20:20 + ln])
    off = 20 + ln
    bl = struct.unpack('<I', d[off:off + 4])[0]
    return gltf, d[off + 8:off + 8 + bl]


def read_acc(gltf, bin_, i):
    a = gltf['accessors'][i]
    v = gltf['bufferViews'][a['bufferView']]
    dt = {5126: '<f4', 5123: '<u2', 5125: '<u4', 5121: 'u1',
          5122: '<i2', 5120: 'i1'}[a['componentType']]
    n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4,
         'MAT4': 16}[a['type']]
    arr = np.frombuffer(bin_, dtype=dt, count=a['count'] * n,
                        offset=v.get('byteOffset', 0)
                        + a.get('byteOffset', 0)).reshape(-1, n)
    if a.get('normalized'):
        div = {5121: 255, 5120: 127, 5123: 65535, 5122: 32767}[
            a['componentType']]
        arr = arr.astype(float) / div
    return arr


# Regiões do corpo (pose do base: frente +z, esquerda +x).
REGIONS = ['head', 'torso', 'shorts', 'arm_l', 'arm_r', 'leg_l', 'leg_r']


def _ellipsoid_sd(p, center, radii):
    """Distância com sinal aproximada a um elipsoide (negativo
    dentro). Superfície da própria parte ≈ 0; parte vizinha,
    separada pelo vão do base, fica positiva."""
    q = (np.array(p, dtype=float) - np.array(center)) / np.array(radii)
    return (np.linalg.norm(q) - 1.0) * min(radii)


def _capsule_sd(p, chain, radii):
    """Distância com sinal à cápsula de uma cadeia de juntas
    (ombro→cotovelo→pulso→ponta, quadril→joelho→tornozelo→ponta)."""
    p = np.array(p, dtype=float)
    best = 1e9
    for (a, b), r in zip(zip(chain, chain[1:]), radii):
        a, b = np.array(a, dtype=float), np.array(b, dtype=float)
        ab = b - a
        t = float(np.clip((p - a) @ ab / max(ab @ ab, 1e-9), 0, 1))
        best = min(best, float(np.linalg.norm(p - (a + t * ab))) - r)
    return best


def _arm_chain(side):
    s = 1 if side == 'l' else -1
    # ponta dos dedos curva pra frente (+z) no base: sem o
    # último segmento a frente dos dedos caía na bermuda e
    # virava tira azul pendurada ao lado do corpo (build 40)
    return [(s * 0.33, 0.10, -0.01), (s * 0.46, -0.20, 0.0),
            (s * 0.50, -0.46, 0.03), (s * 0.51, -0.60, 0.06),
            (s * 0.46, -0.66, 0.16)]


def _leg_chain(side):
    s = 1 if side == 'l' else -1
    return [(s * 0.17, -0.40, 0.0), (s * 0.19, -0.70, 0.01),
            (s * 0.20, -0.90, 0.02), (s * 0.20, -0.97, 0.26)]


def region_of(p):
    """Parte do corpo pela menor distância com sinal às formas
    implícitas (elipsoides do tronco/cabeça/bermuda, cápsulas dos
    membros). Build 40: a classificação antiga por limiar de |x|
    cortava o braço no comprimento — a metade interna do
    antebraço/mão virava "tronco", ganhava peso de coluna e
    ficava pra trás com o braço aberto (a "pipa" do Luan).
    Pela cápsula, o braço inteiro é braço e a lateral da camisa
    inteira é tronco; a fronteira cai no vão entre os dois."""
    scores = {
        # viés da cabeça: fronteira cabeça×tronco tem que cair
        # no pescoço, não atravessar o queixo em zig-zague de
        # triângulos com textura/normal de cada lado (build 40)
        'head': _ellipsoid_sd(p, (0.0, 0.60, 0.0),
                              (0.40, 0.42, 0.40)) - 0.05,
        'torso': _ellipsoid_sd(p, (0.0, -0.08, 0.0), (0.39, 0.32, 0.26)),
        'shorts': _ellipsoid_sd(p, (0.0, -0.52, 0.0), (0.40, 0.17, 0.23)),
        'arm_l': _capsule_sd(p, _arm_chain('l'), (0.115, 0.095, 0.09, 0.08)),
        'arm_r': _capsule_sd(p, _arm_chain('r'), (0.115, 0.095, 0.09, 0.08)),
        'leg_l': _capsule_sd(p, _leg_chain('l'), (0.145, 0.11, 0.10)),
        'leg_r': _capsule_sd(p, _leg_chain('r'), (0.145, 0.11, 0.10)),
    }
    return min(scores, key=scores.get)


def _majority_labels(labels, tris, rounds=2):
    """Limpeza dos rótulos de parte na malha original: vértice
    isolado de outra parte (ruído da distância implícita dentro
    da mão/bermuda) vira a parte dos vizinhos. Sem isso, o corte
    das pontes separava ilhas (fragmento azul flutuando ao lado
    da bermuda) e a fronteira serrilhava a lateral da camisa."""
    from collections import Counter
    adj = [set() for _ in range(len(labels))]
    for a, b, c in tris:
        adj[a].update((b, c)); adj[b].update((a, c)); adj[c].update((a, b))
    labels = list(labels)
    for _ in range(rounds):
        out = []
        for i, nb in enumerate(adj):
            votes = Counter(labels[j] for j in nb)
            votes[labels[i]] += 2
            out.append(votes.most_common(1)[0][0])
        labels = out
    return labels


def build_mesh(target=2300):
    gltf, bin_ = load_glb(BASE_GLB)
    prim = gltf['meshes'][0]['primitives'][0]
    verts = read_acc(gltf, bin_, prim['attributes']['POSITION']).astype(float)
    tris = read_acc(gltf, bin_, prim['indices']).ravel().reshape(-1, 3)
    tris = tris.astype(np.int64)
    labels = _majority_labels([region_of(p) for p in verts], tris)
    partition = np.array([REGIONS.index(r) for r in labels])
    nv, nt, _attrs, inverse, _src = decimate_to(
        verts, tris, target, {}, partition=partition)
    # rótulo do vértice decimado = maioria do cluster original
    from collections import Counter
    regs = []
    for ci in range(len(nv)):
        members = [labels[j] for j in np.flatnonzero(inverse == ci)]
        regs.append(Counter(members).most_common(1)[0][0]
                    if members else region_of(nv[ci]))
    # Taubin: tira espinho da decimação sem encolher a silhueta.
    adj = [set() for _ in range(len(nv))]
    for a, b, c in nt:
        adj[a].update((b, c)); adj[b].update((a, c)); adj[c].update((a, b))
    adj = [np.array(sorted(s)) for s in adj]
    for _ in range(6):
        for lam in (0.45, -0.47):
            delta = np.zeros_like(nv)
            for i, nb in enumerate(adj):
                if len(nb):
                    delta[i] = nv[nb].mean(axis=0) - nv[i]
            nv = nv + lam * delta
    # sola plana de volta no chão do base, topo da cabeça idem
    nv[:, 1] = np.where(nv[:, 1] < -0.985, SOLE_Y, nv[:, 1])
    # corta triângulos-ponte da fusão do Hunyuan (mão encostada na
    # bermuda, coxa na coxa): sem isso o skinning vira membrana
    # quando o braço levanta. O buraco fica escondido no contato.
    keep = []
    for tri in nt:
        rs = {regs[vi] for vi in tri}
        arm = any(r.startswith('arm') for r in rs)
        leg = any(r.startswith('leg') for r in rs)
        if arm and (leg or 'shorts' in rs or 'head' in rs):
            continue
        # braço×tronco só é superfície contínua na axila/ombro
        # (y > -0,06); abaixo disso é ponte da fusão mão/antebraço
        # encostado na lateral da camisa — corta, senão vira a
        # membrana da pipa quando o braço abre (build 40)
        if arm and 'torso' in rs and nv[tri].mean(axis=0)[1] < -0.06:
            continue
        if 'leg_l' in rs and 'leg_r' in rs:
            continue
        keep.append(tri)
    dropped = len(nt) - len(keep)
    # poda o resto da folha de fusão: triângulo pendurado por uma
    # borda só (>=2 arestas livres) é tira solta entre braço e
    # corpo, não superfície de nenhuma parte. Repete até sumir,
    # porque podar expõe a próxima fileira da tira.
    peeled = 0
    while True:
        from collections import Counter as _C
        counts = _C()
        for tri in keep:
            for a, b in ((tri[0], tri[1]), (tri[1], tri[2]),
                         (tri[2], tri[0])):
                counts[tuple(sorted((int(a), int(b))))] += 1
        def free_edges(tri):
            return sum(1 for a, b in ((tri[0], tri[1]),
                       (tri[1], tri[2]), (tri[2], tri[0]))
                       if counts[tuple(sorted((int(a), int(b))))] == 1)
        # cabeça/perna fora da poda: ela comia o queixo e a
        # tampa em leque facetava a mandíbula (build 40)
        def peelable(t):
            from collections import Counter as _CC
            region = _CC(regs[v] for v in t).most_common(1)[0][0]
            return region.startswith('arm') or region in (
                'torso', 'shorts')
        survivors = [t for t in keep
                     if free_edges(t) < 2 or not peelable(t)]
        if len(survivors) == len(keep):
            break
        peeled += len(keep) - len(survivors)
        keep = survivors
    # ilhas desconectadas pelo corte (fragmento de bermuda/mão
    # que só se ligava pela ponte) saem inteiras: fragmento
    # flutuando é pior que o buraquinho no contato
    keep = np.array(keep)
    parent = list(range(len(nv)))
    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    for a, b, c in keep:
        parent[find(b)] = find(a)
        parent[find(c)] = find(a)
    from collections import defaultdict
    comp = defaultdict(int)
    for tri in keep:
        comp[find(tri[0])] += 1
    main = max(comp, key=comp.get)
    islands = sum(v for k, v in comp.items() if k != main)
    keep = np.array([t for t in keep if find(t[0]) == main])
    # fecha os buracos que o corte abriu (a folha de fusão era a
    # única superfície entre braço e corpo; cortada, sobra fenda
    # na parte interna do braço, na lateral da camisa e na
    # bermuda). Tampa em leque por parte e faixa de altura: o
    # centróide entra como vértice da parte, então peso e UV da
    # tampa seguem a parte (braço gira com o braço, lateral fica
    # no tronco) — sem membrana e sem fenda visível.
    from collections import Counter as _Counter
    edge_count = _Counter()
    edge_dir = {}
    edge_region = {}
    for tri in keep:
        region = _Counter(regs[vi] for vi in tri).most_common(1)[0][0]
        for a, b in ((tri[0], tri[1]), (tri[1], tri[2]),
                     (tri[2], tri[0])):
            key = tuple(sorted((int(a), int(b))))
            edge_count[key] += 1
            edge_dir[key] = (int(a), int(b))
            edge_region[key] = region
    groups = {}
    for key, count in edge_count.items():
        if count != 1:
            continue
        a, b = edge_dir[key]
        region = edge_region[key]
        band = int(math.floor(((nv[a][1] + nv[b][1]) / 2) / 0.18))
        groups.setdefault((region, band), []).append((a, b))
    # cada componente conexa de bordas ganha sua tampa: juntar
    # bordas soltas (frente e costas da bermuda) num centróide só
    # criava uma tira pendurada ao lado do corpo
    split_groups = []
    for (region, _band), edges in sorted(groups.items()):
        by_vertex = {}
        for ei, (a, b) in enumerate(edges):
            by_vertex.setdefault(a, []).append(ei)
            by_vertex.setdefault(b, []).append(ei)
        seen = set()
        for ei in range(len(edges)):
            if ei in seen:
                continue
            stack, comp = [ei], []
            while stack:
                u = stack.pop()
                if u in seen:
                    continue
                seen.add(u)
                comp.append(edges[u])
                for v in edges[u]:
                    stack.extend(by_vertex.get(v, []))
            split_groups.append((region, comp))
    cap_tris = []
    nv_list = [row for row in nv]
    for region, edges in split_groups:
        if len(edges) < 3 or region == 'head':
            continue
        pts = np.array([nv[v] for e in edges for v in e])
        center = pts.mean(axis=0)
        if center[1] > 0.10:
            continue  # pescoço/queixo: buraco escondido sob a
            # mandíbula; tampa ali facetava o queixo (build 40)
        if region.startswith('arm'):
            side = 1 if region == 'arm_l' else -1
            axis = np.array([side * 0.47, center[1], 0.02])
            center = center + (axis - center) * 0.25
        elif region.startswith('leg'):
            side = 1 if region == 'leg_l' else -1
            axis = np.array([side * 0.19, center[1], 0.01])
            center = center + (axis - center) * 0.25
        else:  # tronco/bermuda/cabeça: tampa um pouco pra dentro
            center = center * np.array([0.88, 1.0, 0.88])
        ci = len(nv_list)
        nv_list.append(center)
        regs.append(region)
        for a, b in edges:
            cap_tris.append([ci, b, a])
    if cap_tris:
        nv = np.array(nv_list)
        keep = np.vstack([keep, np.array(cap_tris)])
    print(f'pedestre: {dropped} triângulos-ponte cortados, '
          f'{peeled} de tira podados, '
          f'{islands} triângulos-ilha removidos, '
          f'{len(cap_tris)} triângulos de tampa nos buracos')
    return verts, tris, nv, keep, regs


# ---------------------------------------------------------------- esqueleto
# (nome, pai, posição da junta no modelo). Repouso = pose do base,
# rotações locais identidade: pitch é rotação em X (positivo =
# topo pra frente / ponta do pé pra baixo), yaw em Y, roll em Z.
BONES = [
    ('pelvis', -1, (0.0, -0.34, 0.0)),
    ('spine', 0, (0.0, -0.12, 0.0)),
    ('chest', 1, (0.0, 0.08, 0.0)),
    ('neck', 2, (0.0, 0.20, 0.0)),
    ('head', 3, (0.0, 0.30, 0.0)),
    ('upperarm_l', 2, (0.33, 0.10, -0.01)),
    ('forearm_l', 5, (0.46, -0.20, 0.0)),
    ('hand_l', 6, (0.50, -0.46, 0.03)),
    ('upperarm_r', 2, (-0.33, 0.10, -0.01)),
    ('forearm_r', 8, (-0.46, -0.20, 0.0)),
    ('hand_r', 9, (-0.50, -0.46, 0.03)),
    ('thigh_l', 0, (0.17, -0.40, 0.0)),
    ('calf_l', 11, (0.19, -0.70, 0.01)),
    ('foot_l', 12, (0.20, -0.90, 0.02)),
    ('toe_l', 13, (0.20, -0.96, 0.17)),
    ('thigh_r', 0, (-0.17, -0.40, 0.0)),
    ('calf_r', 15, (-0.19, -0.70, 0.01)),
    ('foot_r', 16, (-0.20, -0.90, 0.02)),
    ('toe_r', 17, (-0.20, -0.96, 0.17)),
]
BONE_IDX = {b[0]: i for i, b in enumerate(BONES)}
def _sstep(a, b, x):
    """Smoothstep 0..1 de a pra b (a>b inverte, pra faixas que
    descem, ex.: barra da bermuda)."""
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def _axial(p, chain):
    """Comprimento de arco do ponto projetado na cadeia de
    juntas + comprimentos acumulados de cada segmento. É a
    coordenada que manda no peso do membro: quem está antes do
    cotovelo é braço, depois é antebraço — sem o vazamento
    gaussiano da build 39, em que o antebraço pesava 0,43 no
    braço porque os segmentos descem colados no repouso."""
    p = np.array(p, dtype=float)
    best = (1e18, 0.0)
    cum = [0.0]
    for a, b in zip(chain, chain[1:]):
        a, b = np.array(a, dtype=float), np.array(b, dtype=float)
        ab = b - a
        seg = float(np.linalg.norm(ab))
        t = float(np.clip((p - a) @ ab / max(ab @ ab, 1e-9), 0, 1))
        d = float(np.linalg.norm(p - (a + t * ab)))
        if d < best[0]:
            best = (d, cum[-1] + t * seg)
        cum.append(cum[-1] + seg)
    return best[1], cum


def build_weights(pos, tris=None, regs=None):
    """Pesos por parte do corpo (build 40).

    Fronteira limpa entre partes: braço só tem ossos do braço
    (+ um respiro de chest no topo interno do ombro), tronco só
    tem coluna (nada de upperarm na lateral da camisa — era a
    membrana da pipa), perna só tem ossos da perna, bermuda
    mistura na coxa só na barra. Dentro de cada membro, o peso
    anda pelo eixo da cadeia com transição estreita (±5 cm de
    modelo) centrada na junta: cotovelo, pulso, joelho e
    tornozelo dobram sem arrastar o segmento vizinho.
    """
    n, nb = len(pos), len(BONES)
    bi = BONE_IDX
    w = np.zeros((n, nb))
    if regs is None:
        regs = [region_of(p) for p in pos]
    for i, p in enumerate(pos):
        x, y, z = p
        reg = regs[i]
        if reg == 'head':
            if y > 0.30:                    # cabeça rígida
                w[i, bi['head']] = 1.0
            else:                           # pescoço/queixo
                f = _sstep(0.16, 0.32, y)
                w[i, bi['head']] = f
                w[i, bi['neck']] = (1 - f) * 0.8
                w[i, bi['chest']] = (1 - f) * 0.2
        elif reg.startswith('arm'):
            side = reg[-1]
            s, cum = _axial(p, _arm_chain(side))
            elbow, wrist = cum[1], cum[2]
            f = _sstep(elbow - 0.055, elbow + 0.055, s)
            g = _sstep(wrist - 0.05, wrist + 0.05, s)
            # respiro do ombro: só no topo interno (perto do
            # tronco); a capa do ombro/manga acompanha o braço
            chest = (0.45 * (1 - _sstep(0.30, 0.42, abs(x)))
                     * (1 - _sstep(0.04, 0.12, s)))
            w[i, bi['chest']] = chest
            w[i, bi[f'upperarm_{side}']] = (1 - chest) * (1 - f)
            w[i, bi[f'forearm_{side}']] = (1 - chest) * f * (1 - g)
            w[i, bi[f'hand_{side}']] = (1 - chest) * f * g
        elif reg.startswith('leg'):
            side = reg[-1]
            s, cum = _axial(p, _leg_chain(side))
            knee, ankle = cum[1], cum[2]
            f = _sstep(knee - 0.055, knee + 0.055, s)
            if y < -0.88:
                # pé inteiro (sola inclusa): só foot/toe, sem
                # calf arrastando o calcanhar pra ponta do pé
                foot_part = 1.0
                w[i, bi[f'thigh_{side}']] = 0.0
                w[i, bi[f'calf_{side}']] = 0.0
            else:
                g = _sstep(ankle - 0.045, ankle + 0.045, s)
                w[i, bi[f'thigh_{side}']] = 1 - f
                w[i, bi[f'calf_{side}']] = f * (1 - g)
                foot_part = f * g
            toe = _sstep(0.13, 0.20, z)
            w[i, bi[f'foot_{side}']] = foot_part * (1 - toe)
            w[i, bi[f'toe_{side}']] = foot_part * toe
        elif reg == 'shorts':
            # barra da perna da bermuda acompanha um pouco a
            # coxa; cós e centro ficam na pelvis
            thigh = (0.80 * _sstep(-0.44, -0.62, y)
                     * _sstep(0.06, 0.18, abs(x)))
            side = 'l' if x > 0 else 'r'
            w[i, bi[f'thigh_{side}']] = thigh
            w[i, bi['pelvis']] = 1 - thigh
        else:                               # tronco: só coluna
            f1 = _sstep(-0.42, -0.30, y)    # pelvis -> spine
            f2 = _sstep(-0.16, -0.02, y)    # spine -> chest
            # chest -> neck só no centro (ombro é chest/braço)
            central = 1 - _sstep(0.14, 0.30, abs(x))
            f3 = _sstep(0.10, 0.20, y) * central
            w[i, bi['pelvis']] = 1 - f1
            w[i, bi['spine']] = f1 * (1 - f2)
            w[i, bi['chest']] = f1 * f2 * (1 - f3)
            w[i, bi['neck']] = f1 * f2 * f3
    if tris is not None:
        # suavização leve SÓ dentro da mesma parte: tira o
        # serrilhado da classificação sem atravessar a fronteira
        # braço×tronco (atravessar era metade do defeito)
        adj = [[] for _ in range(n)]
        for a, b, c in tris:
            for u, v in ((a, b), (b, c), (c, a)):
                if regs[u] == regs[v]:
                    adj[u].append(v)
                    adj[v].append(u)
        for _ in range(2):
            avg = w.copy()
            for i, nb_ in enumerate(adj):
                if nb_:
                    avg[i] = w[nb_].mean(axis=0)
            w = 0.75 * w + 0.25 * avg
        # máscaras duras de volta depois da suavização
        for i, p in enumerate(pos):
            x, y, z = p
            if y > 0.30 and regs[i] == 'head':
                w[i, :] = 0
                w[i, bi['head']] = 1.0
            if y < -0.88 and regs[i].startswith('leg'):
                # pé inteiro só foot/toe: a suavização não pode
                # trazer calf de volta pra sola (ponta de pé)
                w[i, bi['thigh_l']] = 0
                w[i, bi['thigh_r']] = 0
                w[i, bi['calf_l']] = 0
                w[i, bi['calf_r']] = 0
            if z > 0.10 and -0.34 < y < 0.20 and regs[i] == 'torso':
                # barriga: nunca pelvis/coxa (era o empurrão)
                w[i, bi['pelvis']] = 0
                w[i, bi['thigh_l']] = 0
                w[i, bi['thigh_r']] = 0
            if w[i].sum() <= 0:
                w[i, bi['spine']] = 1.0
    w /= np.maximum(w.sum(axis=1, keepdims=True), 1e-9)
    return w


# ---------------------------------------------------------------- UV
# Tile 512² por variante; retângulos por parte com gutter de 8px
# (continuação periódica pintada) pra mip não sangrar entre partes.
TILE = 512
GRID = (4, 3)                      # 12 variantes
RECTS = {                          # x, y, w, h no tile
    'head': (8, 8, 240, 248),
    'torso': (264, 8, 240, 248),
    'shorts': (264, 272, 240, 112),
    'arm_l': (8, 272, 112, 232),
    'arm_r': (136, 272, 112, 232),
    'leg_l': (264, 400, 112, 104),
    'leg_r': (392, 400, 112, 104),
}
GUTTER = 8


def _arm_center(side, y):
    s = 1 if side == 'l' else -1
    pts = [(0.16, 0.30, -0.01), (-0.20, 0.46, 0.0),
           (-0.46, 0.50, 0.03), (-0.70, 0.51, 0.04)]
    for (y0, x0, z0), (y1, x1, z1) in zip(pts, pts[1:]):
        if y1 <= y <= y0:
            t = (y - y0) / (y1 - y0)
            return s * (x0 + t * (x1 - x0)), z0 + t * (z1 - z0)
    return s * pts[-1][1], pts[-1][2]


def region_frac(region, p):
    """(fu, fv) 0..1 dentro do retângulo da parte; fu=0,5 é a
    frente (+z), costura atrás. fv=0 é o topo da parte."""
    x, y, z = p
    if region == 'head':
        fu = 0.5 + math.atan2(x, z + 0.01) / (2 * math.pi)
        fv = (1.02 - y) / 0.86
    elif region == 'torso':
        fu = 0.5 + math.atan2(x, z) / (2 * math.pi)
        fv = (0.22 - y) / 0.66
    elif region == 'shorts':
        fu = 0.5 + math.atan2(x, z) / (2 * math.pi)
        fv = (-0.38 - y) / 0.30
    elif region.startswith('arm'):
        cx, cz = _arm_center(region[-1], y)
        fu = 0.5 + math.atan2(x - cx, z - cz) / (2 * math.pi)
        fv = (0.16 - y) / 0.86
    else:  # leg
        cx = 0.19 if region == 'leg_l' else -0.19
        fu = 0.5 + math.atan2(x - cx, z - 0.02) / (2 * math.pi)
        fv = (-0.58 - y) / 0.44
    return fu, min(1.02, max(-0.02, fv))


def build_uv(pos, tris, regs=None):
    """UV por canto (duplica vértice na costura e na fronteira de
    parte). Devolve pos/normais/índice expandidos por canto."""
    normals = smooth_normals(pos, tris)
    # solda normais de vértices coincidentes da partição por
    # parte (cabeça×tronco no queixo, braço×tronco no ombro):
    # sem isso cada lado da fronteira sombreia com a própria
    # normal e a mandíbula vira leque de triângulos (build 40)
    from collections import defaultdict as _dd
    _groups = _dd(list)
    for _i, _p in enumerate(pos):
        _groups[tuple(np.round(_p / 0.015).astype(int))].append(_i)
    for _idxs in _groups.values():
        if len(_idxs) > 1:
            _avg = normals[_idxs].mean(axis=0)
            _ln = np.linalg.norm(_avg)
            if _ln > 1e-9:
                normals[_idxs] = _avg / _ln
    corner_map = {}
    out_pos, out_nor, out_uv, out_src, index = [], [], [], [], []
    for tri in tris:
        if regs is not None:
            from collections import Counter
            region = Counter(regs[vi] for vi in tri).most_common(1)[0][0]
        else:
            region = region_of(pos[tri].mean(axis=0))
        fracs = [region_frac(region, pos[vi]) for vi in tri]
        # desenrola fu perto da média do triângulo (costura atrás)
        mean_fu = sum(f[0] for f in fracs) / 3
        rx, ry, rw, rh = RECTS[region]
        for k, vi in enumerate(tri):
            fu, fv = fracs[k]
            while fu - mean_fu > 0.5:
                fu -= 1
            while fu - mean_fu < -0.5:
                fu += 1
            u = (rx + fu * rw) / (TILE * GRID[0])
            v = (ry + fv * rh) / (TILE * GRID[1])
            key = (int(vi), round(u, 5), round(v, 5))
            ci = corner_map.get(key)
            if ci is None:
                ci = len(out_pos)
                corner_map[key] = ci
                out_pos.append(pos[vi])
                out_nor.append(normals[vi])
                out_uv.append((u, v))
                out_src.append(int(vi))
            index.append(ci)
    return (np.array(out_pos), np.array(out_nor), out_uv,
            np.array(out_src), index)


# ---------------------------------------------------------------- textura
SS = 2  # supersampling da pintura


def _mix(c1, c2, t):
    return tuple(round(a + (b - a) * t) for a, b in zip(c1, c2))


def _grad(draw_img, top, bottom, side_dark=0.0):
    """Gradiente vertical + escurecimento nas laterais (fu 0/1)."""
    w, h = draw_img.size
    t = np.linspace(0, 1, h)[:, None, None]
    base = np.array(top) * (1 - t) + np.array(bottom) * t
    fu = np.linspace(0, 1, w)[None, :, None]
    k = 1 - side_dark * (np.abs(fu - 0.5) * 2) ** 2
    arr = np.clip(base * k, 0, 255).astype(np.uint8)
    draw_img.paste(Image.fromarray(np.broadcast_to(
        arr, (h, w, 3)).copy()), (0, 0))


def _noise(img, amount, seed=7):
    rng = np.random.default_rng(seed)
    arr = np.asarray(img).astype(float)
    n = rng.normal(0, amount, arr.shape[:2])[..., None]
    # trama de tecido: listras finas horizontais/verticais
    yy, xx = np.mgrid[0:arr.shape[0], 0:arr.shape[1]]
    weave = ((xx % 4 < 2) * 2 - 1 + (yy % 4 < 2) * 2 - 1) * amount * 0.35
    arr = np.clip(arr + n + weave[..., None], 0, 255)
    return Image.fromarray(arr.astype(np.uint8))


def _stitch(draw, pts, color, width=2, dash=7):
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        length = math.hypot(x1 - x0, y1 - y0)
        steps = max(1, int(length / dash))
        for s in range(steps):
            if s % 2:
                continue
            t0, t1 = s / steps, (s + 0.7) / steps
            draw.line([(x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0),
                       (x0 + (x1 - x0) * t1, y0 + (y1 - y0) * t1)],
                      fill=color, width=width)


def _paint_head(pal, w, h):
    """Cabeça desenrolada: fu 0,5 = rosto. Cabelo com linha suave,
    rosto pintado sobre a geometria (olho/boca já têm relevo)."""
    skin, hair = rgb(pal['skin']), rgb(pal['hair'])
    img = Image.new('RGB', (w, h), skin)
    _grad(img, _mix(skin, (255, 255, 255), 0.10),
          _mix(skin, (0, 0, 0), 0.16), side_dark=0.10)
    d = ImageDraw.Draw(img, 'RGBA')
    # cabelo: fronteira curva — franja na frente, costeletas,
    # nuca baixa atrás (fu 0/1)
    def hairline(fu):
        # fv da linha do cabelo por fu (0 atrás, 0,5 frente)
        a = abs(fu - 0.5) * 2            # 0 frente, 1 atrás
        front = 0.34 + 0.05 * math.sin((fu - 0.5) * 9)  # franja varrida
        side = 0.58
        back = 0.80
        if a < 0.45:
            return front + (side - front) * (a / 0.45) ** 1.6
        return side + (back - side) * ((a - 0.45) / 0.55) ** 1.3
    pts = [(fu * w, hairline(fu) * h) for fu in
           [i / 60 for i in range(61)]]
    d.polygon([(0, 0), (w, 0)] + pts[::-1], fill=hair + (255,))
    # mechas: traços curvos seguindo a varredura
    rng = np.random.default_rng(3)
    for i in range(46):
        fu = rng.uniform(0, 1)
        fv0 = rng.uniform(0.02, 0.30)
        ln = rng.uniform(0.10, 0.30)
        tone = _mix(hair, (255, 255, 255), rng.uniform(0.05, 0.30))
        if rng.random() < 0.4:
            tone = _mix(hair, (0, 0, 0), 0.35)
        x0, y0 = fu * w, fv0 * h
        d.arc([x0 - 0.16 * w, y0, x0 + 0.16 * w, y0 + ln * h],
              start=200, end=330, fill=tone + (110,), width=max(2, SS * 2))
    # brilho no topo
    d.ellipse([0.30 * w, 0.02 * h, 0.72 * w, 0.20 * h],
              fill=_mix(hair, (255, 255, 255), 0.16) + (70,))
    # orelhas: pele sobre o relevo (fu 0,25/0,75, y≈0,42)
    for fu in (0.25, 0.75):
        cx, cy = fu * w, 0.70 * h
        d.ellipse([cx - 0.045 * w, cy - 0.075 * h,
                   cx + 0.045 * w, cy + 0.075 * h],
                  fill=_mix(skin, (0, 0, 0), 0.05) + (255,))
        d.arc([cx - 0.028 * w, cy - 0.045 * h,
               cx + 0.028 * w, cy + 0.045 * h], 90, 320,
              fill=_mix(skin, (0, 0, 0), 0.30) + (255,), width=SS * 2)
    # sobrancelhas
    brow = _mix(hair, (0, 0, 0), 0.15)
    for s in (-1, 1):
        cx = (0.5 + s * 0.068) * w
        cy = 0.565 * h
        d.rounded_rectangle([cx - 0.052 * w, cy - 0.016 * h,
                             cx + 0.052 * w, cy + 0.016 * h],
                            radius=0.016 * h, fill=brow + (255,))
    # olhos ovais com brilho
    for s in (-1, 1):
        cx = (0.5 + s * 0.068) * w
        cy = 0.635 * h
        d.ellipse([cx - 0.026 * w, cy - 0.042 * h,
                   cx + 0.026 * w, cy + 0.042 * h],
                  fill=(38, 26, 20, 255))
        d.ellipse([cx - 0.010 * w, cy - 0.030 * h,
                   cx + 0.008 * w, cy - 0.008 * h],
                  fill=(255, 255, 255, 235))
    # nariz: sombra suave sob a ponta do relevo
    d.ellipse([0.478 * w, 0.700 * h, 0.522 * w, 0.745 * h],
              fill=_mix(skin, (0, 0, 0), 0.18) + (120,))
    # blush
    for s in (-1, 1):
        cx = (0.5 + s * 0.115) * w
        d.ellipse([cx - 0.045 * w, 0.685 * h, cx + 0.045 * w, 0.760 * h],
                  fill=(240, 130, 110, 70))
    # boca: sorriso com dentes
    mx0, mx1, my = 0.445 * w, 0.555 * w, 0.790 * h
    d.pieslice([mx0, my - 0.055 * h, mx1, my + 0.075 * h], 15, 165,
               fill=(120, 55, 45, 255))
    d.pieslice([mx0 + 0.008 * w, my - 0.048 * h,
                mx1 - 0.008 * w, my + 0.030 * h], 15, 165,
               fill=(255, 252, 245, 255))
    d.arc([mx0, my - 0.055 * h, mx1, my + 0.075 * h], 15, 165,
          fill=(90, 40, 32, 255), width=SS * 2)
    # sombra sob o queixo
    d.rectangle([0, 0.94 * h, w, h],
                fill=_mix(skin, (0, 0, 0), 0.28) + (160,))
    return img.filter(ImageFilter.GaussianBlur(SS * 0.6))


def _paint_torso(pal, w, h):
    shirt = rgb(pal['shirt'])
    img = Image.new('RGB', (w, h), shirt)
    _grad(img, _mix(shirt, (255, 255, 255), 0.12),
          _mix(shirt, (0, 0, 0), 0.14), side_dark=0.16)
    img = _noise(img, 5, seed=11)
    d = ImageDraw.Draw(img, 'RGBA')
    dark = _mix(shirt, (0, 0, 0), 0.30)
    # pescoço de pele acima da gola (frente e nuca)
    skin = rgb(pal['skin'])
    for fu in (0.5, 0.0, 1.0):
        d.ellipse([(fu - 0.17) * w, -0.06 * h, (fu + 0.17) * w,
                   0.16 * h], fill=_mix(skin, (0, 0, 0), 0.12) + (255,))
    # gola careca na frente
    d.arc([0.40 * w, -0.10 * h, 0.60 * w, 0.16 * h], 20, 160,
          fill=dark + (255,), width=SS * 7)
    d.arc([0.40 * w, -0.10 * h, 0.60 * w, 0.16 * h], 20, 160,
          fill=_mix(shirt, (255, 255, 255), 0.18) + (255,), width=SS * 2)
    # emblema: losango + círculo (camisa verde = bandeira)
    cx, cy = 0.5 * w, 0.52 * h
    ew, eh = 0.20 * w, 0.27 * h
    if pal['shirt'] == 0x2ea84f:
        dia, circ = (247, 209, 23), (36, 86, 166)
    else:
        dia = _mix(shirt, (255, 255, 255), 0.75)
        circ = _mix(shirt, (0, 0, 0), 0.35)
    d.polygon([(cx, cy - eh), (cx + ew, cy), (cx, cy + eh),
               (cx - ew, cy)], fill=dia + (255,))
    r = 0.115 * w
    d.ellipse([cx - r, cy - r * 0.98, cx + r, cy + r * 0.98],
              fill=circ + (255,))
    # faixa branca curva + estrelas do emblema
    d.arc([cx - r * 1.15, cy - r * 0.55, cx + r * 1.15, cy + r * 0.75],
          200, 340, fill=(255, 255, 255, 230), width=SS * 4)
    rng = np.random.default_rng(5)
    for _ in range(14):
        a, rr = rng.uniform(0, 2 * math.pi), rng.uniform(0.15, 0.8) * r
        sx, sy = cx + rr * math.cos(a), cy + rr * math.sin(a) * 1.1
        d.ellipse([sx - SS, sy - SS, sx + SS, sy + SS],
                  fill=(255, 255, 255, 220))
    # costuras laterais + barra com pesponto
    for fu in (0.25, 0.75):
        _stitch(d, [(fu * w, 0.06 * h), (fu * w, 0.94 * h)],
                dark + (160,), width=SS * 2)
    d.rectangle([0, 0.925 * h, w, h], fill=dark + (110,))
    _stitch(d, [(0, 0.945 * h), (w, 0.945 * h)],
            _mix(shirt, (255, 255, 255), 0.45) + (200,), width=SS * 2)
    # sombra sob o peito / dobra da barriga
    d.ellipse([0.30 * w, 0.78 * h, 0.70 * w, 0.92 * h],
              fill=_mix(shirt, (0, 0, 0), 0.20) + (60,))
    return img


def _paint_shorts(pal, w, h):
    shorts = rgb(pal['shorts'])
    img = Image.new('RGB', (w, h), shorts)
    _grad(img, _mix(shorts, (255, 255, 255), 0.10),
          _mix(shorts, (0, 0, 0), 0.16), side_dark=0.16)
    img = _noise(img, 5, seed=13)
    d = ImageDraw.Draw(img, 'RGBA')
    dark = _mix(shorts, (0, 0, 0), 0.32)
    # barra da camisa sobre o cós (esconde a fronteira de região)
    shirt = rgb(pal['shirt'])
    d.rectangle([0, 0, w, 0.10 * h],
                fill=_mix(shirt, (0, 0, 0), 0.16) + (255,))
    # cós + cadarço na frente
    d.rectangle([0, 0.10 * h, w, 0.20 * h], fill=dark + (120,))
    _stitch(d, [(0, 0.20 * h), (w, 0.20 * h)],
            _mix(shorts, (255, 255, 255), 0.4) + (190,), width=SS * 2)
    for s in (-1, 1):
        x0 = (0.5 + s * 0.018) * w
        d.line([(x0, 0.10 * h), ((0.5 + s * 0.045) * w, 0.34 * h)],
               fill=(245, 242, 235, 255), width=SS * 3)
        d.ellipse([x0 - SS * 2, 0.08 * h, x0 + SS * 2, 0.13 * h],
                  fill=(60, 60, 66, 255))
    # bolsos frontais (curva pespontada)
    for s in (-1, 1):
        cx = (0.5 + s * 0.16) * w
        d.arc([cx - 0.085 * w, 0.14 * h, cx + 0.085 * w, 0.62 * h],
              300 if s > 0 else 120, 60 if s > 0 else 240,
              fill=dark + (200,), width=SS * 2)
    # costura central + sombra entre as pernas
    _stitch(d, [(0.5 * w, 0.18 * h), (0.5 * w, 0.72 * h)],
            dark + (170,), width=SS * 2)
    d.polygon([(0.44 * w, h), (0.56 * w, h), (0.5 * w, 0.66 * h)],
              fill=_mix(shorts, (0, 0, 0), 0.35) + (150,))
    # barras das pernas
    d.rectangle([0, 0.88 * h, w, h], fill=dark + (110,))
    _stitch(d, [(0, 0.90 * h), (w, 0.90 * h)],
            _mix(shorts, (255, 255, 255), 0.4) + (190,), width=SS * 2)
    return img


def _paint_arm(pal, w, h):
    skin, shirt = rgb(pal['skin']), rgb(pal['shirt'])
    img = Image.new('RGB', (w, h), skin)
    _grad(img, _mix(skin, (255, 255, 255), 0.08),
          _mix(skin, (0, 0, 0), 0.14), side_dark=0.18)
    d = ImageDraw.Draw(img, 'RGBA')
    # manga da camisa no topo (fv<0,34) com barra
    sleeve = Image.new('RGB', (w, int(0.40 * h)), shirt)
    _grad(sleeve, _mix(shirt, (255, 255, 255), 0.10),
          _mix(shirt, (0, 0, 0), 0.18), side_dark=0.18)
    img.paste(_noise(sleeve, 5, seed=17), (0, 0))
    d = ImageDraw.Draw(img, 'RGBA')
    dark = _mix(shirt, (0, 0, 0), 0.30)
    d.rectangle([0, 0.355 * h, w, 0.40 * h], fill=dark + (130,))
    _stitch(d, [(0, 0.375 * h), (w, 0.375 * h)],
            _mix(shirt, (255, 255, 255), 0.45) + (200,), width=SS * 2)
    # sombra do cotovelo + dedos na frente da mão
    d.ellipse([0.25 * w, 0.52 * h, 0.75 * w, 0.60 * h],
              fill=_mix(skin, (0, 0, 0), 0.16) + (70,))
    for fu in (0.40, 0.50, 0.60):
        d.line([(fu * w, 0.88 * h), (fu * w, 0.985 * h)],
               fill=_mix(skin, (0, 0, 0), 0.32) + (180,), width=SS * 2)
    return img


def _paint_leg(pal, w, h):
    skin, shorts = rgb(pal['skin']), rgb(pal['shorts'])
    flip = rgb(pal['flipflop'])
    img = Image.new('RGB', (w, h), skin)
    _grad(img, _mix(skin, (255, 255, 255), 0.06),
          _mix(skin, (0, 0, 0), 0.15), side_dark=0.18)
    d = ImageDraw.Draw(img, 'RGBA')
    # barra da bermuda no topo
    top = Image.new('RGB', (w, int(0.22 * h)), shorts)
    _grad(top, _mix(shorts, (255, 255, 255), 0.06),
          _mix(shorts, (0, 0, 0), 0.20), side_dark=0.18)
    img.paste(_noise(top, 5, seed=19), (0, 0))
    d = ImageDraw.Draw(img, 'RGBA')
    dark = _mix(shorts, (0, 0, 0), 0.32)
    d.rectangle([0, 0.175 * h, w, 0.22 * h], fill=dark + (130,))
    _stitch(d, [(0, 0.195 * h), (w, 0.195 * h)],
            _mix(shorts, (255, 255, 255), 0.4) + (190,), width=SS * 2)
    # joelho + tornozelo sombreados
    d.ellipse([0.28 * w, 0.30 * h, 0.72 * w, 0.44 * h],
              fill=_mix(skin, (0, 0, 0), 0.12) + (60,))
    # chinelo: sola na base, tiras diagonais sobre o pé
    d.rectangle([0, 0.925 * h, w, h], fill=flip + (255,))
    d.rectangle([0, 0.925 * h, w, 0.945 * h],
                fill=_mix(flip, (255, 255, 255), 0.25) + (255,))
    for s in (-1, 1):
        d.line([(0.5 * w, 0.80 * h), ((0.5 + s * 0.30) * w, 0.93 * h)],
               fill=flip + (255,), width=SS * 6)
        d.line([(0.5 * w, 0.80 * h), ((0.5 + s * 0.30) * w, 0.93 * h)],
               fill=_mix(flip, (255, 255, 255), 0.30) + (255,),
               width=SS * 2)
    d.ellipse([0.47 * w, 0.775 * h, 0.53 * w, 0.825 * h],
              fill=_mix(flip, (0, 0, 0), 0.2) + (255,))
    # dedos na frente
    for fu in (0.42, 0.50, 0.58):
        d.line([(fu * w, 0.875 * h), (fu * w, 0.925 * h)],
               fill=_mix(skin, (0, 0, 0), 0.30) + (170,), width=SS * 2)
    return img


PAINTERS = {'head': _paint_head, 'torso': _paint_torso,
            'shorts': _paint_shorts, 'arm_l': _paint_arm,
            'arm_r': _paint_arm, 'leg_l': _paint_leg, 'leg_r': _paint_leg}


def paint_tile(pal):
    tile = Image.new('RGB', (TILE, TILE), (52, 58, 64))
    for region, (rx, ry, rw, rh) in RECTS.items():
        art = PAINTERS[region](pal, rw * SS, rh * SS)
        art = art.resize((rw, rh), Image.LANCZOS)
        # gutter: continuação periódica nas laterais (costura/mip)
        tile.paste(art.crop((rw - GUTTER, 0, rw, rh)), (rx - GUTTER, ry))
        tile.paste(art.crop((0, 0, GUTTER, rh)), (rx + rw, ry))
        tile.paste(art.crop((0, 0, rw, GUTTER)), (rx, ry - GUTTER))
        tile.paste(art.crop((0, rh - GUTTER, rw, rh)), (rx, ry + rh))
        tile.paste(art, (rx, ry))
    return tile


def paint_atlas():
    atlas = Image.new('RGB', (TILE * GRID[0], TILE * GRID[1]),
                      (52, 58, 64))
    for i, pal in enumerate(VARIANTS):
        atlas.paste(paint_tile(pal),
                    ((i % GRID[0]) * TILE, (i // GRID[0]) * TILE))
    buf = BytesIO()
    atlas.quantize(colors=256, method=Image.MEDIANCUT,
                   dither=Image.NONE).save(buf, 'PNG', optimize=True)
    return buf.getvalue(), atlas


# ---------------------------------------------------------------- clips
def _q_axis(axis, deg):
    a = math.radians(deg) / 2
    q = [0.0, 0.0, 0.0, math.cos(a)]
    q[axis] = math.sin(a)
    return np.array(q)


def _qmul(a, b):
    x1, y1, z1, w1 = a
    x2, y2, z2, w2 = b
    return np.array([w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2,
                     w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2,
                     w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2,
                     w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2])


def _euler_q(pitch=0.0, yaw=0.0, roll=0.0):
    """Graus. Ordem YXZ: yaw ∘ pitch ∘ roll."""
    q = _q_axis(1, yaw)
    q = _qmul(q, _q_axis(0, pitch))
    q = _qmul(q, _q_axis(2, roll))
    return q / np.linalg.norm(q)


def _quat_mat(q):
    x, y, z, w = q
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w),
         2 * (x * z + y * w), 0],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z),
         2 * (y * z - x * w), 0],
        [2 * (x * z - y * w), 2 * (y * z + x * w),
         1 - 2 * (x * x + y * y), 0],
        [0, 0, 0, 1]], dtype=float)


def fk(pose):
    """pose: {osso: quat} + pose['_pelvis_pos'] opcional.
    Devolve matrizes de mundo por osso (espaço do modelo)."""
    world = []
    for i, (name, parent, joint) in enumerate(BONES):
        m = _quat_mat(pose.get(name, np.array([0, 0, 0, 1.0])))
        if parent < 0:
            m[:3, 3] = pose.get('_pelvis_pos', np.array(joint))
        else:
            m[:3, 3] = np.array(joint) - np.array(BONES[parent][2])
            m = world[parent] @ m
        world.append(m)
    return world


def skin_points(pos, joints, weights, world):
    """Pontos deformados (pos/joints/weights por canto)."""
    ibm = []
    for name, _p, joint in BONES:
        m = np.eye(4)
        m[:3, 3] = -np.array(joint)
        ibm.append(m)
    sm = np.array([world[i] @ ibm[i] for i in range(len(BONES))])
    ph = np.hstack([pos, np.ones((len(pos), 1))])
    out = np.zeros((len(pos), 3))
    for k in range(4):
        out += weights[:, k:k + 1] * np.einsum(
            'nij,nj->ni', sm[joints[:, k]], ph)[:, :3]
    return out


def _catmull(keys, p):
    """Interpolação periódica suave; keys = [(fase, valor), ...]
    ordenadas, última fase < 1 (fecha o ciclo na primeira)."""
    n = len(keys)
    p = p % 1.0
    i = 0
    while i < n and keys[i][0] <= p:
        i += 1
    i1 = i % n
    i0 = (i - 1) % n
    im = (i - 2) % n
    i2 = (i + 1) % n
    def phase(j, base):
        ph = keys[j][0]
        while ph < base - 0.5:
            ph += 1
        while ph > base + 0.5:
            ph -= 1
        return ph
    p0 = phase(i0, p)
    p1 = phase(i1, p)
    t = (p - p0) / max(p1 - p0, 1e-9)
    v_m, v0, v1, v2 = keys[im][1], keys[i0][1], keys[i1][1], keys[i2][1]
    return 0.5 * ((2 * v0) + (-v_m + v1) * t
                  + (2 * v_m - 5 * v0 + 4 * v1 - v2) * t * t
                  + (-v_m + 3 * v0 - 3 * v1 + v2) * t * t * t)


# Perfil de uma perna por fase do ciclo (0 = toque do calcanhar).
# thigh: negativo = perna pra frente. calf: positivo = joelho
# dobra (canela pra trás). foot: pitch do pé NO MUNDO (0 = sola
# plana; negativo = ponta pra cima no toque; positivo = rolamento
# de saída). O pitch local do foot compensa thigh+calf+pelvis,
# então a sola fica plana em contato — nada de ponta de pé.
GAIT = {
    'Walk': dict(
        dur=1.08, stance=0.62, trunk=3.0, bob=0.012, sway=0.018,
        arm=20, elbow=16, hip_roll=4.0, hip_yaw=5.0,
        thigh=[(0.00, -31), (0.16, -17), (0.31, -1), (0.47, 17),
                (0.62, 30), (0.75, 9), (0.88, -19)],
        calf=[(0.00, 7), (0.16, 12), (0.31, 5), (0.47, 13),
              (0.62, 30), (0.75, 56), (0.88, 30)],
        foot=[(0.00, -13), (0.10, 0), (0.40, 0), (0.52, 10),
              (0.62, 36), (0.72, 12), (0.85, -6)],
    ),
    'Walk_Female': dict(
        dur=1.0, stance=0.62, trunk=2.0, bob=0.014, sway=0.024,
        arm=15, elbow=22, hip_roll=5.0, hip_yaw=6.0,
        thigh=[(0.00, -24), (0.16, -13), (0.31, -1), (0.47, 13),
                (0.62, 23), (0.75, 7), (0.88, -14)],
        calf=[(0.00, 7), (0.16, 12), (0.31, 5), (0.47, 13),
              (0.62, 28), (0.75, 50), (0.88, 24)],
        foot=[(0.00, -12), (0.10, 0), (0.40, 0), (0.52, 10),
              (0.62, 34), (0.72, 13), (0.85, -3)],
    ),
    'Jog': dict(
        dur=0.72, stance=0.40, trunk=9.0, bob=0.030, sway=0.012,
        arm=30, elbow=58, hip_roll=3.0, hip_yaw=6.0,
        thigh=[(0.00, -34), (0.12, -16), (0.24, 6), (0.40, 34),
                (0.58, 18), (0.78, -22), (0.92, -33)],
        calf=[(0.00, 22), (0.12, 34), (0.24, 26), (0.40, 46),
              (0.58, 82), (0.78, 60), (0.92, 30)],
        foot=[(0.00, 16), (0.10, 2), (0.22, 4), (0.40, 42),
              (0.55, 20), (0.75, 2), (0.92, 10)],
    ),
}


def gait_pose(g, p):
    """Pose de marcha na fase p (0..1), sem grounding (pelvis na
    posição de repouso + sway/bob; grounding entra depois)."""
    pose = {}
    s1 = math.sin(2 * math.pi * p)
    s2 = math.sin(4 * math.pi * p)
    pelvis_pitch = g['trunk'] * 0.35
    pose['pelvis'] = _euler_q(pitch=pelvis_pitch,
                              yaw=g['hip_yaw'] * s1,
                              roll=g['hip_roll'] * s1)
    pose['_pelvis_pos'] = np.array([
        g['sway'] * s1, BONES[0][2][1] - abs(s2) * g['bob'] * 0.4, 0.0])
    # tronco ereto: spine/chest somam o resto da inclinação e
    # contra-giram o quadril; cabeça estabiliza
    pose['spine'] = _euler_q(pitch=g['trunk'] * 0.35,
                             yaw=-g['hip_yaw'] * 0.7 * s1)
    pose['chest'] = _euler_q(pitch=g['trunk'] * 0.30,
                             yaw=-g['hip_yaw'] * 0.8 * s1,
                             roll=-g['hip_roll'] * 0.5 * s1)
    pose['neck'] = _euler_q(pitch=-g['trunk'] * 0.45)
    pose['head'] = _euler_q(pitch=-g['trunk'] * 0.35 + 1.5 * s2,
                            yaw=3.0 * math.sin(2 * math.pi * p + 0.6))
    for side, phase in (('l', p), ('r', p + 0.5)):
        thigh = _catmull(g['thigh'], phase)
        calf = _catmull(g['calf'], phase)
        foot_world = _catmull(g['foot'], phase)
        pose[f'thigh_{side}'] = _euler_q(pitch=thigh)
        pose[f'calf_{side}'] = _euler_q(pitch=calf)
        # sola plana em contato: compensa a cadeia inteira
        pose[f'foot_{side}'] = _euler_q(
            pitch=foot_world - pelvis_pitch - thigh - calf)
        toe = max(0.0, foot_world - 8) * 0.55
        pose[f'toe_{side}'] = _euler_q(pitch=-toe)
        # braço oposto à perna do mesmo lado
        arm_phase = phase + 0.5
        swing = -g['arm'] * math.sin(2 * math.pi * arm_phase)
        roll = 7 if side == 'l' else -7
        pose[f'upperarm_{side}'] = _euler_q(pitch=swing, roll=roll)
        elbow = -(g['elbow'] + 9 * max(0.0, math.sin(
            2 * math.pi * arm_phase)))
        pose[f'forearm_{side}'] = _euler_q(pitch=elbow)
        pose[f'hand_{side}'] = _euler_q(pitch=elbow * 0.25)
    return pose


def idle_pose(kind, p):
    """Idles autorais: respiração, peso trocando de pé, cabeça
    olhando; TalkingPhone com a mão na orelha."""
    pose = {}
    t = 2 * math.pi * p
    breath = math.sin(t * 2)
    if kind == 'Sitting_Idle':
        pose['_pelvis_pos'] = np.array([0.0, -0.58, -0.06])
        pose['pelvis'] = _euler_q(pitch=-4)
        pose['spine'] = _euler_q(pitch=5 + 1.2 * breath)
        pose['chest'] = _euler_q(pitch=3)
        pose['head'] = _euler_q(pitch=-4, yaw=14 * math.sin(t))
        for side in 'lr':
            pose[f'thigh_{side}'] = _euler_q(pitch=-84)
            pose[f'calf_{side}'] = _euler_q(pitch=82)
            pose[f'foot_{side}'] = _euler_q(pitch=6)
            roll = 10 if side == 'l' else -10
            pose[f'upperarm_{side}'] = _euler_q(pitch=-14, roll=roll)
            pose[f'forearm_{side}'] = _euler_q(pitch=-38)
        return pose
    sway = 0.020 * math.sin(t) if kind != 'Idle_Subtle' else 0.008 * math.sin(t)
    pose['_pelvis_pos'] = np.array(
        [sway, BONES[0][2][1] - 0.006 + 0.004 * breath, 0.0])
    pose['pelvis'] = _euler_q(roll=2.5 * math.sin(t))
    pose['spine'] = _euler_q(pitch=1.5 + 0.8 * breath)
    pose['chest'] = _euler_q(pitch=1.0 + 1.1 * breath,
                             yaw=3.0 * math.sin(t * 0.5))
    look = 18 * math.sin(t * 0.5 + 1.0) if kind == 'Idle_A' else \
        8 * math.sin(t * 0.5)
    pose['neck'] = _euler_q(yaw=look * 0.4)
    pose['head'] = _euler_q(pitch=-1.5 + 2.0 * math.sin(t * 2 + 0.5),
                            yaw=look)
    for side in 'lr':
        # joelho mole, sola plana (compensa pelvis+thigh+calf)
        thigh, calf = -2.0, 4.0
        pose[f'thigh_{side}'] = _euler_q(pitch=thigh)
        pose[f'calf_{side}'] = _euler_q(pitch=calf)
        pose[f'foot_{side}'] = _euler_q(pitch=-(thigh + calf))
        roll = 7 if side == 'l' else -7
        if kind == 'Idle_TalkingPhone' and side == 'r':
            # mão direita na orelha
            pose[f'upperarm_{side}'] = _euler_q(pitch=-45, roll=-70)
            pose[f'forearm_{side}'] = _euler_q(pitch=-130)
            pose[f'hand_{side}'] = _euler_q(pitch=-18)
        elif kind == 'Idle_TalkingPhone':
            gest = -24 - 14 * math.sin(t * 3)
            pose[f'upperarm_{side}'] = _euler_q(pitch=gest, roll=roll)
            pose[f'forearm_{side}'] = _euler_q(
                pitch=-42 - 16 * math.sin(t * 3 + 0.8))
        else:
            pose[f'upperarm_{side}'] = _euler_q(
                pitch=2.5 * math.sin(t + (0 if side == 'l' else math.pi)),
                roll=roll)
            pose[f'forearm_{side}'] = _euler_q(pitch=-10 - 2 * breath)
    if kind == 'Idle_TalkingPhone':
        pose['head'] = _euler_q(pitch=3, yaw=-10, roll=-7)
    return pose


def rest_pose():
    """T-pose de verdade: braços na horizontal, pernas retas."""
    pose = {'_pelvis_pos': np.array(BONES[0][2], dtype=float)}
    for side in 'lr':
        s = 1 if side == 'l' else -1
        # braço do base desce inclinado ~24°; gira até horizontal
        pose[f'upperarm_{side}'] = _euler_q(roll=s * 75)
        pose[f'forearm_{side}'] = _euler_q(roll=s * 5)
        pose[f'hand_{side}'] = _euler_q()
        pose[f'thigh_{side}'] = _euler_q()
        pose[f'calf_{side}'] = _euler_q()
        pose[f'foot_{side}'] = _euler_q()
        pose[f'toe_{side}'] = _euler_q()
    return pose


CLIP_DEFS = [
    ('Walk', 1.08), ('Walk_Female', 1.0), ('Jog', 0.72),
    ('Idle_A', 3.2), ('Idle_Subtle', 2.6), ('Idle_TalkingPhone', 2.9),
    ('Sitting_Idle', 2.1), ('Rest Pose', 0.4167),
]
FPS = 30


def clip_poses(name, dur):
    n = max(2, int(round(dur * FPS)))
    poses = []
    for i in range(n + 1):
        p = i / n
        if name in GAIT:
            poses.append(gait_pose(GAIT[name], p))
        elif name == 'Rest Pose':
            poses.append(rest_pose())
        else:
            poses.append(idle_pose(name, p))
    return poses


def ground_poses(name, poses, pos, joints, weights):
    """Assa o grounding na pelvis: sola em contato no chão
    (modelo y=SOLE_Y); no Jog o voo interpola entre contatos
    com um arco — sem penetrar nem flutuar em contato."""
    if name in ('Sitting_Idle', 'Rest Pose'):
        return poses
    # grounding pelo pé EM CONTATO (o pé em balanço não empurra
    # a pelvis pra cima e faz o pé de apoio flutuar)
    stance = GAIT[name]['stance'] if name in GAIT else 1.0
    n0 = len(poses) - 1
    req = []
    for i, pose in enumerate(poses):
        world = fk(pose)
        out = skin_points(pos, joints, weights, world)
        cands = []
        for side, sign in (('l', 1), ('r', -1)):
            phase = ((i / n0) + (0 if side == 'l' else 0.5)) % 1.0
            if phase < stance or name not in GAIT:
                m = (pos[:, 1] < -0.94) & (pos[:, 0] * sign > 0)
                cands.append((abs(phase - stance * 0.45),
                              out[m, 1].min()))
        # apoio principal no chão, sem o outro pé penetrar >1cm
        mins = [min(min(cands)[1], min(c[1] for c in cands) + 0.012)] \
            if cands else []
        if not mins:  # voo do Jog: referência é a sola mais baixa
            m = pos[:, 1] < -0.94
            mins = [out[m, 1].min()]
        req.append(SOLE_Y + 0.002 - min(mins))
    req = np.array(req)
    n = len(poses) - 1
    if name == 'Jog':
        stance = GAIT['Jog']['stance']
        contact = np.array([
            (i / n) % 0.5 < stance for i in range(n + 1)])
        off = req.copy()
        idx = np.arange(n + 1)
        good = contact
        off = np.interp(idx, idx[good], req[good])
        # arco de voo entre contatos
        for i in range(n + 1):
            if not contact[i]:
                # distância até o contato mais próximo
                d = min(abs(i - j) for j in idx[good])
                span = max(1, int((0.5 - stance) * n))
                off[i] += 0.045 * math.sin(math.pi * min(1, d / span))
    else:
        off = req
    # suaviza circular (sem tirar o pé do chão: volta ao req
    # se a suavização penetrar mais de 2mm de modelo)
    core = off[:n].copy()
    for _ in range(2):
        core = (np.roll(core, 1) + 2 * core + np.roll(core, -1)) / 4
    off = np.append(core, core[0])
    if name != 'Jog':
        off = np.maximum(off, req - 0.004)
    for pose, o in zip(poses, off):
        pose['_pelvis_pos'] = pose['_pelvis_pos'] + np.array([0, o, 0])
    return poses


def measure_clip(name, dur, poses, pos, joints, weights):
    """Métricas da marcha: sola em contato, calcanhar/ponta,
    inclinação do tronco, barriga, velocidade natural."""
    sole_l = (pos[:, 1] < -0.94) & (pos[:, 0] > 0)
    sole_r = (pos[:, 1] < -0.94) & (pos[:, 0] < 0)
    heel = pos[:, 1] < -0.94
    belly = (pos[:, 2] > 0.16) & (pos[:, 1] > -0.30) & (pos[:, 1] < 0.05)
    rows = []
    for pose in poses[:-1]:
        world = fk(pose)
        out = skin_points(pos, joints, weights, world)
        pelvis = world[0][:3, 3]
        chest = world[BONE_IDX['chest']][:3, 3]
        head = world[BONE_IDX['head']][:3, 3]
        trunk_vec = head - pelvis
        trunk_pitch = math.degrees(math.atan2(trunk_vec[2],
                                              trunk_vec[1]))
        rows.append(dict(
            sole_l=out[sole_l, 1].min(), sole_r=out[sole_r, 1].min(),
            foot_l_z=world[BONE_IDX['foot_l']][2, 3],
            foot_r_z=world[BONE_IDX['foot_r']][2, 3],
            trunk=trunk_pitch,
            belly_z=float(out[belly, 2].max() - pelvis[2]),
            pelvis_y=float(pelvis[1]),
        ))
    n = len(rows)
    stance = GAIT[name]['stance'] if name in GAIT else 1.0
    contact_sole, heel_lift, speeds = [], [], []
    for side in 'lr':
        for i, r in enumerate(rows):
            phase = ((i / n) + (0 if side == 'l' else 0.5)) % 1.0
            if phase < stance:
                contact_sole.append((r[f'sole_{side}'] - SOLE_Y)
                                    * PED_SCALE * 100)
            # velocidade do pé em contato (m/s de mundo)
            if 0.08 < phase < stance - 0.08:
                z0 = rows[i - 1][f'foot_{side}_z']
                z1 = rows[(i + 1) % n][f'foot_{side}_z']
                speeds.append(abs(z1 - z0) * PED_SCALE
                              / (2 * dur / n))
    return dict(
        sole_contact_cm=[round(float(np.min(contact_sole)), 2),
                         round(float(np.max(contact_sole)), 2)],
        trunk_pitch_deg=[round(float(min(r['trunk'] for r in rows)), 1),
                         round(float(max(r['trunk'] for r in rows)), 1)],
        belly_z_cm=[round(float(min(r['belly_z'] for r in rows))
                          * PED_SCALE * 100, 1),
                    round(float(max(r['belly_z'] for r in rows))
                          * PED_SCALE * 100, 1)],
        natural_speed=round(float(np.median(speeds)), 3) if speeds else None,
    )


def measure_old_walk(path):
    """Mesmas métricas no GLB anterior (build 38), clip Walk,
    pra folha de prova antes/depois."""
    gltf, bin_ = load_glb(path)
    prim = gltf['meshes'][0]['primitives'][0]
    pos = read_acc(gltf, bin_, prim['attributes']['POSITION']).astype(float)
    joints = read_acc(gltf, bin_, prim['attributes']['JOINTS_0']).astype(int)
    weights = read_acc(gltf, bin_, prim['attributes']['WEIGHTS_0']).astype(float)
    weights = weights / np.maximum(weights.sum(axis=1, keepdims=True), 1e-9)
    skin_joints = gltf['skins'][0]['joints']
    ibm = read_acc(gltf, bin_, gltf['skins'][0]['inverseBindMatrices'])
    ibm = [m.reshape(4, 4).T for m in ibm]
    names = [gltf['nodes'][j].get('name') for j in skin_joints]
    parent = {}
    for i, node in enumerate(gltf['nodes']):
        for c in node.get('children', []):
            parent[c] = i
    anim = next(a for a in gltf['animations'] if a['name'] == 'Walk')
    channels = {}
    dur = 0
    for ch in anim['channels']:
        s = anim['samplers'][ch['sampler']]
        times = read_acc(gltf, bin_, s['input']).ravel()
        vals = read_acc(gltf, bin_, s['output'])
        channels[(ch['target']['node'], ch['target']['path'])] = (times, vals)
        dur = max(dur, float(times[-1]))
    def sample(node, path, t, default):
        if (node, path) not in channels:
            return default
        times, vals = channels[(node, path)]
        i = int(np.searchsorted(times, t)) - 1
        i = max(0, min(i, len(times) - 2))
        u = (t - times[i]) / max(times[i + 1] - times[i], 1e-9)
        return vals[i] * (1 - u) + vals[i + 1] * u
    sole = pos[:, 1] < -0.94
    belly = (pos[:, 2] > 0.16) & (pos[:, 1] > -0.30) & (pos[:, 1] < 0.05)
    rows = []
    for k in range(48):
        t = dur * k / 48
        world = {}
        def W(i):
            if i in world:
                return world[i]
            node = gltf['nodes'][i]
            q = sample(i, 'rotation', t,
                       np.array(node.get('rotation', [0, 0, 0, 1.]),
                                dtype=float))
            q = q / np.linalg.norm(q)
            m = _quat_mat(q)
            m[:3, 3] = sample(i, 'translation', t,
                              np.array(node.get('translation', [0, 0, 0]),
                                       dtype=float))
            if i in parent:
                m = W(parent[i]) @ m
            world[i] = m
            return m
        sm = np.array([W(skin_joints[j]) @ ibm[j]
                       for j in range(len(skin_joints))])
        ph = np.hstack([pos, np.ones((len(pos), 1))])
        out = np.zeros((len(pos), 3))
        for kk in range(4):
            out += weights[:, kk:kk + 1] * np.einsum(
                'nij,nj->ni', sm[joints[:, kk]], ph)[:, :3]
        pelvis = W(skin_joints[names.index('pelvis')])[:3, 3]
        head = W(skin_joints[names.index('head')])[:3, 3]
        trunk = math.degrees(math.atan2(head[2] - pelvis[2],
                                        head[1] - pelvis[1]))
        rows.append(dict(sole=out[sole, 1].min(), trunk=trunk,
                         belly=float(out[belly, 2].max() - pelvis[2])))
    return dict(
        # +10,5 cm: offset que o runtime da build 38 somava
        sole_min_cm=round(float(min(r['sole'] for r in rows) - SOLE_Y)
                          * PED_SCALE * 100 + 10.5, 2),
        sole_max_cm=round(float(max(r['sole'] for r in rows) - SOLE_Y)
                          * PED_SCALE * 100 + 10.5, 2),
        trunk_pitch_deg=[round(float(min(r['trunk'] for r in rows)), 1),
                         round(float(max(r['trunk'] for r in rows)), 1)],
        belly_z_cm=[round(float(min(r['belly'] for r in rows))
                          * PED_SCALE * 100, 1),
                    round(float(max(r['belly'] for r in rows))
                          * PED_SCALE * 100, 1)],
    )


# ---------------------------------------------------------------- montagem
def build_pedestrian(target=2300):
    _bv, _bt, pos, tris, regs = build_mesh(target)
    full_w = build_weights(pos, tris, regs)
    cpos, cnor, cuv, src, index = build_uv(pos, tris, regs)
    joints, weights = top4_weights(full_w[src])
    # AO suave por vértice (a textura é quem pinta; AO só assenta)
    ao = np.clip(0.86 + 0.14 * (cpos[:, 1] + 1.0) / 2.0, 0.80, 1.0)
    atlas_png, _atlas = paint_atlas()
    w = GlbWriter(atlas_png,
                  generator='voo-livre assets-pipeline (build 40)',
                  min_filter=9987)  # textura pintada: mip ligado
    mesh_idx, tris_out = w.add_mesh(
        'pedestre', [tuple(p) for p in cpos],
        [tuple(p) for p in cnor], cuv,
        [float(a) for a in ao], index,
        joints=[tuple(int(j) for j in row) for row in joints],
        weights=[tuple(float(x) for x in row) for row in weights],
        quantized=False)
    bone_nodes = []
    for name, parent, joint in BONES:
        if parent < 0:
            bone_nodes.append(w.add_node(name, translation=list(joint)))
        else:
            off = (np.array(joint) - np.array(BONES[parent][2])).tolist()
            bone_nodes.append(w.add_node(name, translation=off))
    for i, (_name, parent, _joint) in enumerate(BONES):
        if parent >= 0:
            w.nodes[bone_nodes[parent]].setdefault(
                'children', []).append(bone_nodes[i])
    ibm = []
    for _name, _parent, joint in BONES:
        m = np.eye(4)
        m[:3, 3] = -np.array(joint)
        ibm.append(m.T.flatten())
    ibm_acc = w.add_accessor(
        w.add_view(np.array(ibm).astype('<f4').tobytes()),
        5126, len(BONES), 'MAT4')
    w.skins.append({'name': 'pedestre-skin', 'joints': bone_nodes,
                    'inverseBindMatrices': ibm_acc,
                    'skeleton': bone_nodes[0]})
    mesh_node = w.add_node('pedestre', mesh=mesh_idx, skin=0,
                           children=[bone_nodes[0]])
    # clips autorais com grounding assado
    natural_speed = {}
    measures = {}
    for name, dur in CLIP_DEFS:
        poses = clip_poses(name, dur)
        poses = ground_poses(name, poses, cpos, joints, weights)
        if name in GAIT:
            measures[name] = measure_clip(name, dur, poses,
                                          cpos, joints, weights)
            natural_speed[name] = measures[name]['natural_speed']
        n = len(poses) - 1
        times = np.linspace(0, dur, n + 1).astype('<f4')
        samplers, channels = [], []
        def add_channel(node, path, values, acc_type):
            t_acc = w.add_accessor(
                w.add_view(times.tobytes()), 5126, len(times),
                'SCALAR', minmax=([0.0], [float(dur)]))
            v_acc = w.add_accessor(
                w.add_view(np.array(values, dtype='<f4').tobytes()),
                5126, len(values), acc_type)
            samplers.append({'input': t_acc, 'output': v_acc,
                             'interpolation': 'LINEAR'})
            channels.append({'sampler': len(samplers) - 1,
                             'target': {'node': node, 'path': path}})
        for i, (bname, _parent, _joint) in enumerate(BONES):
            quats = [pose.get(bname, np.array([0, 0, 0, 1.0]))
                     for pose in poses]
            # continuidade de sinal pro slerp do runtime
            for k in range(1, len(quats)):
                if np.dot(quats[k], quats[k - 1]) < 0:
                    quats[k] = -quats[k]
            if np.allclose(quats, quats[0]) and name != 'Rest Pose':
                continue
            add_channel(bone_nodes[i], 'rotation', quats, 'VEC4')
        pelvis_pos = [pose['_pelvis_pos'] for pose in poses]
        add_channel(bone_nodes[0], 'translation', pelvis_pos, 'VEC3')
        w.animations.append({'name': name, 'samplers': samplers,
                             'channels': channels})
    print('pedestre velocidade natural (m/s):', natural_speed)
    print('pedestre medidas:', json.dumps(measures))
    w.extras = {
        'build': 40, 'tris': tris_out, 'drawCalls': 1,
        'atlas': '2048x1536, 12 tiles 512x512 pintados (grade 4x3), '
                 'UV cilíndrico por parte do corpo',
        'ao': 'COLOR_0 AO suave por vértice',
        'variantBandRows': 0, 'variantGrid': list(GRID),
        'clips': [c[0] for c in CLIP_DEFS],
        'naturalSpeed': natural_speed,
        'measures': measures,
        'gait': 'clips autorais: sola plana em contato, tronco '
                'ereto, grounding assado na pelvis',
        'route': f'base Hunyuan 10000 -> {tris_out} tri, esqueleto '
                 'próprio de 19 ossos, pesos axiais por parte do '
                 'corpo (fronteira limpa braço×tronco), textura '
                 'pintada sobre a superfície (build 39), ossos/pesos refeitos (build 40)',
    }
    info = {'tris': tris_out, 'before': 10000, 'verts': len(cpos),
            'drawCalls': 1, 'variantBandRows': 0,
            'variantGrid': list(GRID),
            'clips': [c[0] for c in CLIP_DEFS]}
    return w, mesh_node, info
