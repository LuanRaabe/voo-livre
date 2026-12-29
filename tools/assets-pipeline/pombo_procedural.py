#!/usr/bin/env python3
"""Pombo urbano procedural estilizado (build 81, Freebuff; build 84
ajusta proporções/cores pra referência do Luan e gera o parceiro;
build 85 sobe o nível de definição dos polígonos pro da ilustração
de asas abertas por cima; build 86 refaz o contorno/silhueta da
asa — longa, leque de primárias aberto, ponta em dedos — antes
de detalhar, na ordem do Luan; build 87 corrige corpo e asas
guiado pela folha de poses de referência
(referencias/pombo-referencia-poses.png.b64: pousado frente/lado,
voo batendo, planeio por cima, asa dobrada, ciscando, dormindo)
— corpo longo em gota, cabeça pequena, asa-remo de corda larga
e envergadura ~1,4x o comprimento, cauda em leque de verdade;
build 90 refaz o CONTORNO de corpo/cabeça (feedback do Luan na
build 89: "o contorno não está correto, ainda falha o corpo e
cabeça") — linha central do corpo de ~43° pra ~28° (dorso em
rampa rasa, peito vertical, barriga plana), cabeça redonda e
baixa fundida no pescoço grosso (antes era um cone comprido no
fim de um tubo), bico curto apontando pra baixo, olhos dentro
da silhueta e cauda longa integrada ao dorso.

Base declarada: gerador do Freebuff (PR freebuff/pombo-procedural).
Build 84: paleta azul-acinzentada clara da referência, faixa
iridescente rosa/teal no peito/pescoço (frente e lados, dorso
limpo), barras de asa mais escuras, corpo mais rechonchudo,
cauda curta em leque, olho maior — e a variante PARCEIRO
marrom/caramelo do mesmo gerador (assets/parceiro.glb), pro
parceiro da História não ser só o pombo cinza.
Build 85 (definição): malha ~3x mais densa com faceta plana por
triângulo e variação de tom por faceta (o mosaico da ilustração,
sem virar massinha), anéis com jitter espelhado pra triangulação
orgânica, penas com quilha central separadas em leque (10
primárias, 7 secundárias, 2 fileiras de coberteiras por asa),
cauda de 11 penas com faixa escura e ponta clara, barras de asa
em arco e iridescência em manchas por faceta. LOD mantido como
estava (~1,2k tri) pros bots/distância.

Modelo 3D gerado por código para o Voo Livre:
- corpo robusto e peito cheio em loft de anéis elípticos;
- cabeça pequena com bochechas, olhos escuros e bico rosado com cere;
- pescoço/peito com faixa iridescente (rosa, teal e verde) na
  frente e nos lados, dorso limpo, em cor por vértice;
- asas em V no repouso (referencial do rig atual) com painel curvado,
  duas barras escuras, primárias, secundárias e coberteiras individuais;
- cauda em leque de penas individuais com faixa escura na ponta;
- pernas e pés vermelhos, três dedos pra frente e um pra trás, garras.

Sem textura, sem imagem, sem UV e sem atlas: toda a cor vai em
COLOR_0 por vértice (RGB linear, com AO assado junto), um único
material PBR branco. Rig de 9 ossos com os mesmos nomes/pivôs do
pombo do jogo (generatedModel.ts), pesos suaves nas juntas.

Saídas:
- assets/pombo.glb e assets/pombo-lod.glb;
- referencias/pombo.glb.gz.b64 e referencias/pombo-lod.glb.gz.b64;
- métricas em src/assets/assetMetrics.ts.
Uso: python3 tools/assets-pipeline/pombo_procedural.py
"""
import base64
import gzip
import json
import math
import struct
from pathlib import Path

import numpy as np

from organic import BIRD_PARENTS, mat_inverse_bind, top4_weights

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'assets'
REFS = ROOT / 'referencias'

BONES = ['body', 'head', 'wingRInner', 'wingROuter', 'wingLInner',
         'wingLOuter', 'tail', 'legR', 'legL']
PIVOTS = {
    'body': [0, 0, 0], 'head': [0, 0.23, 0.46],
    'wingRInner': [0.3, 0.02, 0.28],
    'wingROuter': [0.624, 0.427, 0.29],
    'wingLInner': [-0.3, 0.02, 0.28],
    'wingLOuter': [-0.624, 0.427, 0.29],
    'tail': [0, -0.52, -0.22],
    'legR': [0.13, -0.62, 0.16], 'legL': [-0.13, -0.62, 0.16],
}

# Referencial da malha, igual ao das aves do jogo: +x lateral, +y cima,
# +z frente; a coluna é inclinada e a dorsal é perpendicular.
SPINE = np.array([0, 0.72, 0.69])
SPINE = SPINE / np.linalg.norm(SPINE)
DORSAL = np.array([0, 0.69, -0.72])
DORSAL = DORSAL / np.linalg.norm(DORSAL)
LATERAL = np.array([1.0, 0, 0])

# Paleta sRGB (direção de arte) -> convertida pra linear no COLOR_0.
PALETTE_HEX = {
    # Referência do Luan (build 84): azul-acinzentado claro e fofo,
    # peito rosa/teal iridescente, barras de asa azul-marinho.
    'body': 0xb8cbdd, 'back': 0xa5bad0, 'side': 0xc6d6e4,
    'belly': 0xe6edf3, 'head': 0xb4c7da, 'cheek': 0xd8e4ee,
    'neckGreen': 0x2e9e77, 'neckTeal': 0x2fa3a0, 'neckPurple': 0xe04a9a,
    'wing': 0xa4b8cc, 'wingUnder': 0xd3dee8,
    'bar': 0x24344d, 'primary': 0x5d718c, 'primaryTip': 0x2c3a50,
    'primaryUnder': 0x8496ad, 'covert': 0x8fa6bd,
    'tail': 0x9db2c8, 'tailBand': 0x2c3a50,
    'beak': 0xd79aa4, 'beakLow': 0xc4838f, 'cere': 0xf6eef0,
    'eye': 0x14161c, 'glint': 0xe8f4ff,
    'leg': 0xc93a3f, 'claw': 0x7c4a50,
}

# Parceiro da História (build 84): mesmo gerador, paleta
# marrom/caramelo da referência — pescoço marrom escuro, barriga
# creme, barras de asa marrom-escuras.
PALETTE_PARCEIRO_HEX = {
    'body': 0xc08a5e, 'back': 0xa87448, 'side': 0xcb9a6d,
    'belly': 0xecd9bd, 'head': 0xbd875a, 'cheek': 0xdcb287,
    'neckGreen': 0x7c4c2c, 'neckTeal': 0x9a6a3e, 'neckPurple': 0xb98356,
    'wing': 0xb98356, 'wingUnder': 0xe3c9a4,
    'bar': 0x6e4526, 'primary': 0x8a5f38, 'primaryTip': 0x5d3c22,
    'primaryUnder': 0xc49a6e, 'covert': 0xa97648,
    'tail': 0xb07a4c, 'tailBand': 0x654023,
    'beak': 0xc98d84, 'beakLow': 0xb2766c, 'cere': 0xf2e4d4,
    'eye': 0x1c1410, 'glint': 0xfff2e0,
    'leg': 0xb84a42, 'claw': 0x6e4038,
}

def _srgb_to_linear_channel(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def _hex_linear(h):
    return np.array([_srgb_to_linear_channel((h >> 16) & 255),
                     _srgb_to_linear_channel((h >> 8) & 255),
                     _srgb_to_linear_channel(h & 255)], dtype=float)


PAL = {name: _hex_linear(h) for name, h in PALETTE_HEX.items()}


def _n(v):
    v = np.array(v, dtype=float)
    return v / np.linalg.norm(v)


def _rot(axis, deg):
    a = _n(axis)
    t = math.radians(deg)
    c, s = math.cos(t), math.sin(t)

    def apply(v):
        v = np.array(v, dtype=float)
        return v * c + np.cross(a, v) * s + a * (a @ v) * (1 - c)
    return apply


def _mix(a, b, t):
    t = max(0.0, min(1.0, t))
    ca = PAL[a] if isinstance(a, str) else np.array(a, dtype=float)
    cb = PAL[b] if isinstance(b, str) else np.array(b, dtype=float)
    return ca * (1 - t) + cb * t


def _resolve(color):
    return PAL[color] if isinstance(color, str) else np.array(color, dtype=float)


def _noise(*keys):
    """Ruído determinístico [0,1) por chaves inteiras (build 85):
    jitter de faceta/cor estável entre gerações e paletas."""
    h = 2166136261
    for k in keys:
        h = ((h ^ (int(k) & 0xFFFFFFFF)) * 16777619) & 0xFFFFFFFF
    h ^= h >> 13
    h = (h * 0x5BD1E995) & 0xFFFFFFFF
    h ^= h >> 15
    return (h & 0xFFFFFF) / 0x1000000


def _gradient(colors, f):
    """Cor interpolada entre paradas igualmente espaçadas."""
    if len(colors) == 1:
        return _resolve(colors[0])
    x = max(0.0, min(1.0, f)) * (len(colors) - 1)
    i = min(int(x), len(colors) - 2)
    return _mix(colors[i], colors[i + 1], x - i)


def _shade(color, k):
    return np.clip(_resolve(color) * k, 0.0, 1.0)


class ColorPieces:
    """Acumula peças com cor por vértice, pesos de skin e AO."""

    def __init__(self):
        self.verts = []
        self.weights = []
        self.colors = []
        self.aos = []
        self.tris = []  # (a, b, c, color_override | None)

    def vert(self, p, weights, color='body', ao=1.0):
        self.verts.append(np.array(p, dtype=float))
        self.weights.append(dict(weights))
        self.colors.append(color if not isinstance(color, str) else PAL[color])
        self.aos.append(float(ao))
        return len(self.verts) - 1

    def tri(self, a, b, c, color=None):
        if a == b or b == c or a == c:
            return
        self.tris.append((a, b, c, None if color is None else _resolve(color)))

    def quad(self, a, b, c, d, color=None):
        self.tri(a, b, c, color)
        self.tri(a, c, d, color)

    def loft(self, rings, color_fn=None, cap_start=None, cap_end=None):
        idx = []
        for ring in rings:
            row = []
            for entry in ring:
                p, w, ao = entry[0], entry[1], entry[2]
                col = entry[3] if len(entry) > 3 else 'body'
                row.append(self.vert(p, w, col, ao))
            idx.append(row)
        n = len(rings[0])
        for seg in range(len(rings) - 1):
            for j in range(n):
                j1 = (j + 1) % n
                color = color_fn(seg, j) if color_fn else None
                # Build 85: diagonal alternada — triangulação
                # orgânica da ilustração, sem grade de lathe.
                if (seg + j) % 2:
                    self.tri(idx[seg][j], idx[seg][j1],
                             idx[seg + 1][j], color)
                    self.tri(idx[seg][j1], idx[seg + 1][j1],
                             idx[seg + 1][j], color)
                else:
                    self.quad(idx[seg][j], idx[seg][j1],
                              idx[seg + 1][j1], idx[seg + 1][j],
                              color)
        for ring_i, cap, flip in ((0, cap_start, True),
                                  (-1, cap_end, False)):
            if cap is None:
                continue
            ring = rings[ring_i]
            center = np.mean([e[0] for e in ring], axis=0)
            weights = {}
            for entry in ring:
                for bone, value in entry[1].items():
                    weights[bone] = weights.get(bone, 0) + value / n
            ao = float(np.mean([e[2] for e in ring]))
            c = self.vert(center, weights, cap, ao)
            for j in range(n):
                j1 = (j + 1) % n
                if flip:
                    self.tri(c, idx[ring_i][j1], idx[ring_i][j], cap)
                else:
                    self.tri(c, idx[ring_i][j], idx[ring_i][j1], cap)
        return idx

    def finish(self, crease_deg=10, facet_jitter=0.055):
        # Build 85: crease baixo = faceta plana definida por
        # triângulo (nível da ilustração); facet_jitter varia o
        # tom de cada faceta (mosaico), determinístico pelo
        # centroide pra pombo e parceiro casarem.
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
            total = sum(w.values()) or 1.0
            for bone, value in w.items():
                full[i, BONES.index(bone)] += value / total
        joints, weights = top4_weights(full)
        positions, normals, colors = [], [], []
        joint_list, weight_list, index = [], [], []
        seen = {}
        for fi, (a, b, c, color_override) in enumerate(self.tris):
            centroid = (verts[a] + verts[b] + verts[c]) / 3.0
            # Espelha x no hash: faceta esquerda/direita com o
            # mesmo tom (simetria da ilustração).
            keys = [int(round(abs(centroid[0]) * 400)),
                    int(round(centroid[1] * 400)),
                    int(round(centroid[2] * 400))]
            facet_tone = np.array([
                1.0 + round((_noise(keys[0], keys[1], keys[2], ch)
                             - 0.5) * 2 * facet_jitter / 0.02) * 0.02
                for ch in range(3)])
            for vi in (a, b, c):
                acc = np.zeros(3)
                for fj in touching[vi]:
                    if fn_unit[fi] @ fn_unit[fj] >= cos_min:
                        acc += fn[fj]
                ln = np.linalg.norm(acc)
                normal = acc / ln if ln > 1e-12 else fn_unit[fi]
                base = (self.colors[vi] if color_override is None
                        else color_override)
                rgb = np.clip(base * self.aos[vi] * facet_tone, 0.0, 1.0)
                key = (vi, tuple(np.round(rgb, 4)),
                       tuple(np.round(normal, 3)))
                ci = seen.get(key)
                if ci is None:
                    ci = len(positions)
                    seen[key] = ci
                    positions.append(tuple(verts[vi]))
                    normals.append(tuple(normal))
                    colors.append(tuple(rgb))
                    joint_list.append(tuple(int(j) for j in joints[vi]))
                    weight_list.append(tuple(float(x) for x in weights[vi]))
                index.append(ci)
        return (positions, normals, colors, index,
                joint_list, weight_list)


class ColorGlbWriter:
    """GLB de 1 material PBR com cores por vértice e sem textura/UV."""

    def __init__(self, generator='voo-livre pombo procedural (build 81)',
                 material_name='pombo-procedural'):
        self.generator = generator
        self.material_name = material_name
        self.chunks = []
        self.buffer_views = []
        self.accessors = []
        self.offset = 0
        self.nodes = []
        self.skins = []

    def add_view(self, data, target=None):
        pad = (-self.offset) % 4
        if pad:
            self.chunks.append(b'\x00' * pad)
            self.offset += pad
        view = {'buffer': 0, 'byteOffset': self.offset,
                'byteLength': len(data)}
        if target:
            view['target'] = target
        self.buffer_views.append(view)
        self.chunks.append(data)
        self.offset += len(data)
        return len(self.buffer_views) - 1

    def add_accessor(self, view, comp_type, count, acc_type,
                     normalized=False, minmax=None):
        acc = {'bufferView': view, 'componentType': comp_type,
               'count': count, 'type': acc_type}
        if normalized:
            acc['normalized'] = True
        if minmax:
            acc['min'], acc['max'] = minmax
        self.accessors.append(acc)
        return len(self.accessors) - 1

    def add_node(self, name, mesh=None, translation=None, children=None,
                 skin=None):
        node = {'name': name}
        if mesh is not None:
            node['mesh'] = mesh
        if translation:
            node['translation'] = list(translation)
        if children:
            node['children'] = list(children)
        if skin is not None:
            node['skin'] = skin
        self.nodes.append(node)
        return len(self.nodes) - 1

    def write(self, path, name, positions, normals, colors, index,
              joints, weights, extras):
        n = len(positions)
        pos = np.array(positions, dtype='<f4')
        pos_bytes = pos.tobytes()
        mins = [float(pos[:, i].min()) for i in range(3)]
        maxs = [float(pos[:, i].max()) for i in range(3)]
        nor = np.round(np.clip(np.array(normals), -1, 1)
                       * 127).astype(np.int8).tobytes()
        col = np.round(np.clip(np.array(colors), 0, 1) * 255).astype(np.uint8)
        col_bytes = col.tobytes()
        if n > 65535 or max(index) > 65535:
            idx_bytes = np.array(index, dtype='<u4').tobytes()
            idx_comp = 5125
        else:
            idx_bytes = np.array(index, dtype='<u2').tobytes()
            idx_comp = 5123
        jdata = np.array(joints, dtype=np.uint8).tobytes()
        wfloat = np.array(weights, dtype=float)
        wb = np.zeros_like(wfloat)
        for i in range(len(wfloat)):
            row = wfloat[i]
            row = np.clip(row, 0, 1)
            s = row.sum()
            if s <= 0:
                wb[i] = [255, 0, 0, 0]
                continue
            row = row / s
            q = np.floor(row * 255).astype(int)
            rest = 255 - int(q.sum())
            if rest > 0:
                q[int(np.argmax(row - q / 255.0))] += rest
            wb[i] = q
        wdata = wb.astype(np.uint8).tobytes()

        v_pos = self.add_view(pos_bytes, 34962)
        v_nor = self.add_view(nor, 34962)
        v_col = self.add_view(col_bytes, 34962)
        v_j = self.add_view(jdata, 34962)
        v_w = self.add_view(wdata, 34962)
        v_i = self.add_view(idx_bytes, 34963)
        attrs = {
            'POSITION': self.add_accessor(v_pos, 5126, n, 'VEC3',
                                          minmax=(mins, maxs)),
            'NORMAL': self.add_accessor(v_nor, 5120, n, 'VEC3',
                                        normalized=True),
            'COLOR_0': self.add_accessor(v_col, 5121, n, 'VEC3',
                                         normalized=True),
        }
        attrs['JOINTS_0'] = self.add_accessor(v_j, 5121, n, 'VEC4')
        attrs['WEIGHTS_0'] = self.add_accessor(v_w, 5121, n, 'VEC4',
                                               normalized=True)
        idx_acc = self.add_accessor(v_i, idx_comp, len(index), 'SCALAR')
        tris = len(index) // 3
        meshes = [{'name': name, 'primitives': [
            {'attributes': attrs, 'indices': idx_acc, 'material': 0,
             'mode': 4}]}]

        parents = [BIRD_PARENTS[b] for b in BONES]
        local = []
        for i, bone in enumerate(BONES):
            if parents[i] >= 0 and 'Outer' in bone:
                local.append([PIVOTS[bone][j] - PIVOTS[BONES[parents[i]]][j]
                              for j in range(3)])
            else:
                local.append(list(PIVOTS[bone]))
        bone_nodes = [self.add_node(bone, translation=local[i])
                      for i, bone in enumerate(BONES)]
        for i, bone in enumerate(BONES):
            if parents[i] >= 0:
                self.nodes[bone_nodes[parents[i]]].setdefault(
                    'children', []).append(bone_nodes[i])
        ibm, _world = mat_inverse_bind(local, parents)
        ibm_view = self.add_view(ibm.astype('<f4').tobytes())
        ibm_acc = self.add_accessor(ibm_view, 5126, len(BONES), 'MAT4')
        self.skins.append({'name': name + '-skin',
                           'joints': bone_nodes,
                           'inverseBindMatrices': ibm_acc,
                           'skeleton': bone_nodes[0]})
        mesh_node = self.add_node(name, mesh=0, skin=0,
                                  children=[bone_nodes[0]])
        gltf = {
            'asset': {'version': '2.0', 'generator': self.generator},
            'extensionsUsed': ['KHR_mesh_quantization'],
            'scene': 0,
            'scenes': [{'nodes': [mesh_node]}],
            'nodes': self.nodes,
            'meshes': meshes,
            'materials': [{
                'name': self.material_name,
                'pbrMetallicRoughness': {
                    'baseColorFactor': [1.0, 1.0, 1.0, 1.0],
                    'metallicFactor': 0.0, 'roughnessFactor': 0.7},
                'doubleSided': True,
            }],
            'skins': self.skins,
            'bufferViews': self.buffer_views,
            'accessors': self.accessors,
            'buffers': [{'byteLength': self.offset}],
            'extras': dict(extras, tris=tris, drawCalls=1,
                           vertexColors=True, textures=False,
                           images=False, uvs=False, atlas=None,
                           bones=BONES, variantBandRows=0),
        }
        json_bytes = json.dumps(gltf, separators=(',', ':')).encode()
        json_bytes += b' ' * ((-len(json_bytes)) % 4)
        bin_bytes = b''.join(self.chunks)
        bin_bytes += b'\x00' * ((-len(bin_bytes)) % 4)
        total = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, total))
            f.write(struct.pack('<II', len(json_bytes), 0x4E4F534A))
            f.write(json_bytes)
            f.write(struct.pack('<II', len(bin_bytes), 0x004E4942))
            f.write(bin_bytes)
        return total, tris


def _ellipse_ring(center, axis_u, ru, axis_v, rv, weights, seg,
                  ao_fn=None, color_fn=None, jitter=0.0, seed=0,
                  ventral=1.0, dorsal=1.0):
    ring = []
    for j in range(seg):
        t = j / seg * 2 * math.pi
        # Build 85: raio com jitter determinístico espelhado
        # (j e seg-j iguais) — facetas irregulares sem perder a
        # simetria nem a silhueta.
        k = 1.0
        if jitter:
            k += (_noise(seed, min(j, seg - j)) - 0.5) * 2 * jitter
        # Build 87: peito/barriga mais fundos que o dorso
        # (sin(t) < 0 é o lado ventral) — dorso liso em rampa,
        # peito cheio, como na pose de lado da referência.
        sv = math.sin(t)
        rv_eff = rv * (ventral if sv < 0 else dorsal)
        p = (np.array(center, dtype=float)
             + axis_u * (ru * k * math.cos(t))
             + axis_v * (rv_eff * k * sv))
        ao = ao_fn(t) if ao_fn else 1.0
        col = color_fn(t) if color_fn else 'body'
        ring.append((p, weights, ao, col))
    return ring


def _body_color(t):
    s = math.sin(t)
    if s < -0.35:
        return _mix('side', 'belly', (-s - 0.35) / 0.65)
    if s < 0.30:
        return _mix('side', 'back', (s + 0.35) / 0.65)
    return _mix('back', 'covert', (s - 0.30) / 0.70 * 0.65)


def _body_ao(t):
    return 0.86 + 0.14 * (0.5 + 0.5 * math.sin(t))


def _subdivide(profile, lerp):
    """Insere o ponto médio entre cada par do perfil (build 85:
    anéis mais densos sem mudar a silhueta)."""
    out = [profile[0]]
    for a, b in zip(profile, profile[1:]):
        out.append(lerp(a, b))
        out.append(b)
    return out


def build_body(p, lod=False):
    seg = 10 if lod else 32
    # (centro y,z), raio lateral, raio dorso-ventre. Build 90
    # (contorno corpo/cabeça): linha central rasa (~28°, antes
    # ~43° — o pombo pousado parecia decolando), dorso em rampa
    # longa até a cauda, peito VERTICAL na frente (z ~0,72 do
    # alto da barriga até a garganta) e barriga plana em
    # y ~-0,55 sobre as pernas, como no pousado de lado da
    # referência. Comprimento bico->cauda ~1,9, altura ~1,5.
    profile = [
        ((-0.38, -0.54), 0.07, 0.10),
        ((-0.37, -0.42), 0.18, 0.23),
        ((-0.33, -0.26), 0.27, 0.33),
        ((-0.28, -0.08), 0.325, 0.39),
        ((-0.21, 0.10), 0.34, 0.415),
        ((-0.12, 0.26), 0.325, 0.40),
        ((-0.02, 0.39), 0.29, 0.355),
        ((0.07, 0.48), 0.24, 0.29),
        ((0.15, 0.54), 0.185, 0.22),
        ((0.21, 0.57), 0.155, 0.175),
    ]
    if lod:
        profile = [profile[i] for i in (0, 1, 3, 4, 5, 7, 9)]
    else:
        profile = _subdivide(profile, lambda a, b: (
            ((a[0][0] + b[0][0]) / 2, (a[0][1] + b[0][1]) / 2),
            (a[1] + b[1]) / 2, (a[2] + b[2]) / 2))
    rings = []
    for i, ((y, z), rx, rp) in enumerate(profile):
        weights = {'body': 1.0}
        if i >= len(profile) - 2 and not lod:
            weights = {'body': 0.8, 'head': 0.2}
        if i == len(profile) - 1:
            weights = {'body': 0.6, 'head': 0.4}
        rings.append(_ellipse_ring(
            (0, y, z), LATERAL, rx, DORSAL, rp, weights, seg,
            ao_fn=_body_ao, color_fn=_body_color,
            jitter=0.0 if lod else 0.016, seed=100 + i,
            ventral=1.26, dorsal=0.90))

    def color(seg_i, j):
        # Cor por faceta (não interpolada): mosaico da ilustração.
        return _body_color((j + 0.5) / seg * 2 * math.pi)
    p.loft(rings, color_fn=color, cap_start='back', cap_end='body')


def build_neck_band(p, lod=False):
    seg = 10 if lod else 32
    profile = [
        # Build 90: colar curto e grosso acompanhando o novo
        # peito vertical — começa no alto do peito e funde na
        # cabeça baixa, sem o tubo diagonal comprido que
        # separava cabeça e corpo na build 89.
        # +0,012 de folga pro jitter não furar o corpo.
        ((-0.01, 0.395), 0.295, 0.35, {'body': 1.0}),
        ((0.05, 0.465), 0.26, 0.315, {'body': 0.9, 'head': 0.1}),
        ((0.12, 0.52), 0.225, 0.27, {'body': 0.7, 'head': 0.3}),
        ((0.18, 0.565), 0.19, 0.23, {'body': 0.4, 'head': 0.6}),
        ((0.23, 0.59), 0.17, 0.195, {'body': 0.15, 'head': 0.85}),
        ((0.28, 0.61), 0.15, 0.17, {'head': 1.0}),
    ]
    if lod:
        profile = [profile[i] for i in (0, 2, 4, 5)]

    def lerp_neck(a, b):
        w = {k: (a[3].get(k, 0) + b[3].get(k, 0)) / 2
             for k in set(a[3]) | set(b[3])}
        return (((a[0][0] + b[0][0]) / 2, (a[0][1] + b[0][1]) / 2),
                (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, w)
    if not lod:
        profile = _subdivide(profile, lerp_neck)
    rings = [_ellipse_ring((0, y, z), LATERAL, rx, DORSAL, rp, w, seg,
                           ao_fn=_body_ao,
                           jitter=0.0 if lod else 0.008, seed=300 + i,
                           ventral=1.26, dorsal=0.90)
             for i, ((y, z), rx, rp, w) in enumerate(profile)]
    nseg = len(rings) - 1

    def color(seg_i, j):
        t = (j + 0.5) / seg * 2 * math.pi
        # Referência (build 84): iridescência no peito/pescoço da
        # frente e dos lados (rosa embaixo, teal/verde em cima),
        # dorso limpo azul-acinzentado — sem anel de cachecol.
        # sin(t) > 0 é dorso (DORSAL), < 0 é frente do peito.
        k = seg_i / max(1, nseg - 1)
        # Build 87 (frente da referência): rosa no baixo do
        # colar, teal no meio, verde em cima junto à cabeça.
        if k < 0.45:
            c = _mix('neckPurple', 'neckTeal', (k / 0.45) ** 2)
        else:
            c = _mix('neckTeal', 'neckGreen', (k - 0.45) / 0.55)
        c = _mix(c, 'side', 0.10)
        # Build 85: iridescência em manchas por faceta (rosa,
        # teal e verde quebrados, como na ilustração), espelhada.
        patch = _noise(700 + seg_i // 2, min(j, seg - j) // 2)
        if patch > 0.62:
            c = _mix(c, 'neckGreen', (patch - 0.62) * 1.6)
        elif patch < 0.30:
            c = _mix(c, 'neckPurple', (0.30 - patch) * 1.4)
        sheen = 0.5 + 0.5 * math.sin(t * 2 + seg_i * 1.7)
        if sheen > 0.7:
            c = _mix(c, 'neckGreen' if k > 0.6 else 'neckPurple',
                     (sheen - 0.7) * 0.7)
        front = max(0.0, min(1.0, (0.35 - math.sin(t)) / 0.9))
        # De cima (ilustração) a mancha abraça o pescoço: dorso
        # ganha cor no alto, sem virar anel de cachecol embaixo.
        dorsal = 0.60 + 0.40 * max(0.0, (k - 0.45) / 0.55)
        return _mix('back', c, max(dorsal, 0.30 + 0.70 * front))
    p.loft(rings, color_fn=color)


def _sphere(p, center, radius, color, weights, seg=8, rings=4,
            glint_dir=None, ao=1.0):
    cx, cy, cz = center

    def pt(theta, phi):
        return (cx + radius * math.sin(phi) * math.cos(theta),
                cy + radius * math.cos(phi),
                cz + radius * math.sin(phi) * math.sin(theta))
    grid = []
    for j in range(rings + 1):
        phi = j / rings * math.pi
        row = []
        for i in range(seg):
            theta = i / seg * 2 * math.pi
            row.append(p.vert(pt(theta, phi), weights, color, ao))
        grid.append(row)
    for j in range(rings):
        for i in range(seg):
            i1 = (i + 1) % seg
            pts = [pt(i / seg * 2 * math.pi, j / rings * math.pi),
                   pt(i1 / seg * 2 * math.pi, j / rings * math.pi),
                   pt(i1 / seg * 2 * math.pi, (j + 1) / rings * math.pi),
                   pt(i / seg * 2 * math.pi, (j + 1) / rings * math.pi)]
            mid = np.mean(pts, axis=0)
            out = _n(mid - np.array([cx, cy, cz]))
            c = color
            if glint_dir is not None and np.dot(out, glint_dir) > 0.90:
                c = 'glint'
            if np.dot(out, np.array([0, -0.2, 1.0])) < -0.2:
                c = _mix(color, 'body', 0.35)
            p.quad(grid[j][i], grid[j][i1],
                   grid[j + 1][i1], grid[j + 1][i],
                   c)
    # tampas dos polos
    top = p.vert((cx, cy + radius, cz), weights, color, ao)
    bot = p.vert((cx, cy - radius, cz), weights, color, ao)
    for i in range(seg):
        i1 = (i + 1) % seg
        p.tri(top, grid[0][i], grid[0][i1], color)
        p.tri(bot, grid[rings][i1], grid[rings][i], color)


def build_head(p, lod=False):
    seg = 10 if lod else 26
    axis = _n([0, 0.86, 0.51])
    face = _n([0, -0.51, 0.86])
    center = np.array([0, 0.38, 0.58])
    # Build 90 (contorno): cabeça REDONDA e baixa, fundida no
    # pescoço grosso — crânio quase esférico (comprimento
    # ~0,49 x largura 0,35; antes era um cone de 0,53 com a
    # ponta no bico), testa caindo íngreme pro bico curto e
    # nuca cheia descendo pro dorso sem degrau. Coroa só um
    # pouco acima da linha do dorso, como na referência.
    profile = [
        (-0.24, 0.10, 0.095), (-0.16, 0.145, 0.135),
        (-0.07, 0.168, 0.155), (0.02, 0.175, 0.162),
        (0.10, 0.168, 0.155), (0.16, 0.148, 0.138),
        (0.205, 0.112, 0.105), (0.235, 0.062, 0.06),
        (0.25, 0.008, 0.008),
    ]
    if lod:
        profile = [profile[i] for i in (0, 2, 3, 5, 6, 8)]
    else:
        profile = _subdivide(profile, lambda a, b: (
            (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2))
    rings = []
    for i, (h, rx, rf) in enumerate(profile):
        weights = {'head': 1.0}
        if i == 0:
            weights = {'head': 0.7, 'body': 0.3}

        def col(t, i=i):
            s = math.sin(t)
            if s > 0.30 and i < 9:
                return _mix('head', 'cheek', (s - 0.30) / 0.70)
            return _mix('head', 'back', max(0.0, 0.20 - s) * 0.6)
        rings.append(_ellipse_ring(
            center + axis * h, LATERAL, rx, face, rf, weights, seg,
            ao_fn=lambda t: 0.94 + 0.06 * (0.5 + 0.5 * math.sin(t)),
            color_fn=col, jitter=0.0 if lod else 0.014,
            seed=500 + i))

    def color(seg_i, j):
        t = (j + 0.5) / seg * 2 * math.pi
        if math.sin(t) > 0.25 and seg_i < (len(rings) - 2):
            return _mix('head', 'cheek', 0.75)
        if seg_i >= len(rings) - 2:
            return 'head'
        return _mix('head', 'back', 0.25)
    p.loft(rings, color_fn=color, cap_start='head', cap_end='head')

    # Bico curto rosado, ponta pra baixo (build 90: base mais
    # baixa e grossa, ponta abaixo da linha do olho — antes
    # saía reto da ponta do cone da cabeça).
    def beak(base, tip, r0, name, seg_f, segs=(0.0, 0.45, 0.8, 1.0)):
        direction = _n(np.array(tip) - np.array(base))
        side = LATERAL
        up = _n(np.cross(direction, side))
        rings_b = []
        for f in segs:
            r = r0 * (1.0 - 0.94 * f)
            if f == 0.0:
                r = r0
            elif f == 0.45:
                r = r0 * 0.78
            elif f == 0.8:
                r = r0 * 0.45
            elif f == 1.0:
                r = 0.008
            c = np.array(base) + (np.array(tip) - np.array(base)) * f
            rings_b.append(_ellipse_ring(
                c, side, r, up, r * 0.82, {'head': 1.0}, seg_f,
                color_fn=lambda t: name))
        p.loft(rings_b, cap_start=name)
    if lod:
        profile_segs = (0.0, 0.55, 1.0)
        beak((0, 0.36, 0.71), (0, 0.285, 0.865), 0.058, 'beak', 8,
             profile_segs)
        beak((0, 0.315, 0.71), (0, 0.275, 0.845), 0.042, 'beakLow', 6,
             (0.0, 0.6, 1.0))
    else:
        beak((0, 0.36, 0.71), (0, 0.285, 0.865), 0.058, 'beak', 16)
        beak((0, 0.315, 0.71), (0, 0.275, 0.845), 0.042, 'beakLow', 12)
    # Cere branca na base do bico de cima.
    cere_center = np.array([0, 0.40, 0.725])
    c_axis = np.array([0, 0.35, 0.94])
    c_side = np.array([0, 0.94, -0.35])
    cere_prof = [(-0.045, 0.015), (-0.02, 0.047), (0.015, 0.053),
                 (0.045, 0.034), (0.065, 0.006)]
    if lod:
        cere_prof = [cere_prof[i] for i in (0, 2, 4)]
    rings_c = [_ellipse_ring(cere_center + c_axis * h, LATERAL, r * 1.15,
                             c_side, r * 0.72, {'head': 1.0},
                             8 if lod else 18, color_fn=lambda t: 'cere')
               for h, r in cere_prof]
    p.loft(rings_c, cap_start='cere')

    # Olhos escuros embutidos na cabeça (build 90: centros
    # recuados pra dentro da silhueta — antes saltavam como
    # caroços nas laterais da cabeça na vista de frente).
    for side in (-1, 1):
        eye_center = np.array([side * 0.145, 0.46, 0.635])
        glint = _n([
            side * 0.62 + side * 0.5, 0.45, 0.95 - side * 0.25])
        _sphere(p, eye_center, 0.044, 'eye', {'head': 1.0},
                seg=6 if lod else 12, rings=3 if lod else 7,
                glint_dir=glint, ao=1.0)


def _feather(p, base, direction, width_axis, length, width, thickness,
             colors_top, colors_bottom, weights_fn, ao=1.0, lod=False,
             curve=0.0, tip_color=None):
    """Pena individual. Build 85: seção com quilha central (3
    colunas em cima/embaixo), 6 segmentos ao longo do comprimento
    e cor em gradiente por segmento — cada metade da pena vira
    facetas próprias, como as penas separadas da ilustração.
    LOD mantém a seção simples de 2 colunas."""
    direction = _n(direction)
    width_axis = _n(width_axis)
    normal = _n(np.cross(direction, width_axis))
    if lod:
        profile = [(0.0, 0.65), (0.55, 0.95), (1.0, 0.22)]
        cols = (-1.0, 1.0)
    else:
        # Build 87: ponta arredondada (dedo de pena da
        # referência), não espeto.
        profile = [(0.0, 0.50), (0.20, 0.88), (0.42, 1.0),
                   (0.66, 0.97), (0.86, 0.82), (1.0, 0.34)]
        cols = (-1.0, 0.0, 1.0)
    top, bottom = [], []
    for f, wf in profile:
        c = (np.array(base, dtype=float) + direction * (length * f)
             + normal * (curve * math.sin(math.pi * f)))
        half = width / 2 * wf
        t = thickness / 2 * (1 - 0.55 * f)
        keel = thickness * 0.85 * (1 - 0.6 * f) if not lod else 0.0
        w = weights_fn(f)
        t_row, b_row = [], []
        for cx in cols:
            lift = keel if cx == 0.0 else 0.0
            t_row.append(p.vert(
                c + width_axis * (half * cx) + normal * (t + lift),
                w, colors_top[0], ao))
            b_row.append(p.vert(
                c + width_axis * (half * cx) - normal * (t + lift * 0.4),
                w, colors_bottom[0], ao * 0.82))
        top.append(t_row)
        bottom.append(b_row)
    nseg = len(profile) - 1
    ncol = len(cols) - 1
    for seg_i in range(nseg):
        f_mid = (profile[seg_i][0] + profile[seg_i + 1][0]) / 2
        ct = _gradient(colors_top, f_mid)
        cb = _gradient(colors_bottom, f_mid)
        for j in range(ncol):
            # Metade esquerda um tom abaixo, direita acima: a
            # quilha lê como dobra mesmo com luz chapada.
            k_top = 0.93 if j == 0 and ncol > 1 else 1.04
            k_bot = 1.0 if j == 0 and ncol > 1 else 0.94
            p.quad(top[seg_i][j], top[seg_i][j + 1],
                   top[seg_i + 1][j + 1], top[seg_i + 1][j],
                   _shade(ct, k_top))
            p.quad(bottom[seg_i][j + 1], bottom[seg_i][j],
                   bottom[seg_i + 1][j], bottom[seg_i + 1][j + 1],
                   _shade(cb, k_bot))
        p.quad(bottom[seg_i][0], top[seg_i][0], top[seg_i + 1][0],
               bottom[seg_i + 1][0], _shade(ct, 0.88))
        p.quad(top[seg_i][-1], bottom[seg_i][-1],
               bottom[seg_i + 1][-1], top[seg_i + 1][-1],
               _shade(cb, 0.88))
    tc = colors_top[-1] if tip_color is None else tip_color
    for j in range(ncol):
        p.quad(top[-1][j], top[-1][j + 1],
               bottom[-1][j + 1], bottom[-1][j], tc)


def build_wing(p, side, lod=False):
    inner = 'wingRInner' if side > 0 else 'wingLInner'
    outer = 'wingROuter' if side > 0 else 'wingLOuter'
    span_dir = _n([side * 0.62, 0.78, 0.02])
    shoulder = np.array([side * 0.26, -0.02, 0.26])
    # Build 85: corda na convenção do rig (como as aves do
    # Hunyuan): no repouso a asa é um V no plano frontal, corda
    # subindo pra dentro e normal pra frente. Antes a corda ia
    # ao longo da coluna e, no voo, as penas serrilhavam a
    # borda de ataque em vez da de fuga.
    chord_dir = _n([-side * 0.55, 0.83, 0.05])
    normal = _n(np.cross(span_dir, chord_dir))
    # Dorso da asa pra frente (+z) dos dois lados; o sinal do
    # giro das penas compensa o espelho.
    if normal[2] < 0:
        normal = -normal
    # Build 87 (poses de referência, planeio por cima): a asa
    # do pombo é um REMO — corda larga que se mantém até perto
    # da ponta arredondada, envergadura ~1,4x o comprimento do
    # corpo. A build 86 alongou demais (2,0x) e afinou a corda
    # até virar asa de avião; aqui o painel encurta ~20% e a
    # corda engorda, com a borda de fuga desenhada pelas penas
    # largas em leque. Dobrada, o painel vira a concha oval
    # lisa sobre o corpo da pose de lado.
    if lod:
        stations = [
            (0.0, 0.74, 0.055), (0.24, 0.72, 0.048),
            (0.48, 0.66, 0.040), (0.70, 0.55, 0.030),
            (0.88, 0.38, 0.020), (1.00, 0.16, 0.014),
        ]
        fracs = [0.0, 0.5, 1.0]
    else:
        # Estações interpoladas e 9 frações de corda — painel
        # facetado embaixo das fileiras de penas (build 85).
        controls = [
            (0.0, 0.82, 0.055), (0.14, 0.81, 0.052),
            (0.28, 0.78, 0.048), (0.42, 0.73, 0.044),
            (0.54, 0.66, 0.040), (0.65, 0.57, 0.034),
            (0.75, 0.46, 0.029), (0.84, 0.34, 0.024),
            (0.92, 0.22, 0.019), (0.98, 0.11, 0.014),
        ]
        stations = []
        for a, b in zip(controls, controls[1:]):
            stations.append(a)
            stations.append(tuple((x + y) / 2 for x, y in zip(a, b)))
        stations.append(controls[-1])
        fracs = [0.0, 0.12, 0.24, 0.36, 0.48, 0.60, 0.72, 0.84, 0.93, 1.0]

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
        # Enflechamento suave: a ponta varre pra trás e a
        # borda de ataque lê convexa, como no planeio.
        sweep = 0.13 * (length / 0.98) ** 2
        return shoulder + span_dir * length + chord_dir * sweep

    top, bottom = [], []
    for si, (length, chord, thick) in enumerate(stations):
        center = center_at(length)
        leading = center - chord_dir * (chord * 0.38)
        w = weights_at(length)
        t_row, b_row = [], []
        for fj, f in enumerate(fracs):
            point = (leading + chord_dir * (chord * f)
                     + normal * 0.035)
            camber = math.sin(math.pi * f) * 0.022
            # Relevo de faceta no painel (espelhado entre asas).
            relief = 0.0 if lod else (
                _noise(900 + si, fj) - 0.5) * 0.009
            t_row.append(p.vert(
                point + normal * (thick / 2 + camber + relief), w,
                'wing', 1.0))
            b_row.append(p.vert(
                point - normal * (thick / 2 * (1 - 0.5 * f)), w,
                'wingUnder', 0.80))
        top.append(t_row)
        bottom.append(b_row)

    def top_color(seg_i, j=0):
        # Build 85: cor por célula — borda de ataque clara,
        # escurece pra ponta e as duas barras viram arcos
        # atravessando a corda (como na ilustração por cima).
        length = (stations[seg_i][0] + stations[seg_i + 1][0]) / 2
        f = (fracs[j] + fracs[j + 1]) / 2 if j + 1 < len(fracs) else 1.0
        if not lod and length < 0.66:
            for arc in (0.54, 0.78):
                center_f = arc - 0.06 * (length / 0.98)
                if abs(f - center_f) < 0.045:
                    return 'bar'
        if lod and ((0.44 <= length <= 0.52)
                    or (0.66 <= length <= 0.74)):
            return 'bar'
        # Build 87: dorso da asa claro como na referência
        # (concha cinza-clara dobrada; quem escurece são as
        # barras e as pontas das primárias).
        c = _mix('side', 'wing', min(1.0, 0.30 + f * 1.8))
        c = _mix(c, 'covert', 0.10 + max(0.0, (f - 0.35) / 0.65) * 0.40)
        c = _mix(c, 'primary', max(0.0, (length - 0.60) / 0.38) * 0.35)
        return c

    for seg_i in range(len(stations) - 1):
        ctop = top_color(seg_i)
        for j in range(len(fracs) - 1):
            ctop = top_color(seg_i, j)
            if side > 0:
                p.quad(top[seg_i][j + 1], top[seg_i][j],
                       top[seg_i + 1][j], top[seg_i + 1][j + 1], ctop)
                p.quad(bottom[seg_i][j], bottom[seg_i][j + 1],
                       bottom[seg_i + 1][j + 1], bottom[seg_i + 1][j],
                       'wingUnder')
            else:
                p.quad(top[seg_i][j], top[seg_i][j + 1],
                       top[seg_i + 1][j + 1], top[seg_i + 1][j], ctop)
                p.quad(bottom[seg_i][j + 1], bottom[seg_i][j],
                       bottom[seg_i + 1][j], bottom[seg_i + 1][j + 1],
                       'wingUnder')
        for j, flip in ((0, False), (len(fracs) - 1, True)):
            quad = [top[seg_i][j], bottom[seg_i][j],
                    bottom[seg_i + 1][j], top[seg_i + 1][j]]
            if (side > 0) != flip:
                quad = quad[::-1]
            p.quad(*quad, top_color(seg_i, 0) if j == 0 else 'wing')
    tip = [top[-1][0], top[-1][-1], bottom[-1][-1], bottom[-1][0]]
    if side < 0:
        tip = tip[::-1]
    p.quad(*tip, 'primaryTip')

    # Primárias individuais em leque na borda de fuga externa.
    # Build 87 (referência): penas LARGAS e mais curtas, em
    # leque de dedos arredondados sobrepostos na borda de
    # fuga — não espetos longos abrindo pra envergadura.
    # Dobradas, elas deitam ao longo da cauda (concha oval).
    n_prim = 3 if lod else 10
    for i in range(n_prim):
        t_i = i / max(1, n_prim - 1)
        length = 0.45 + t_i * 0.48
        chord = 0.72 - t_i * 0.48
        center = center_at(length)
        base = (center - chord_dir * (chord * 0.38)
                + chord_dir * (chord * 0.62)
                + normal * (0.040 - t_i * 0.016))
        angle = 4 + t_i * 38
        direction = _rot(normal, -side * angle)(chord_dir)
        width_axis = _n(np.cross(normal, direction))
        wf = ({inner: 0.35, outer: 0.65} if i == 0
              else {outer: 1.0})
        _feather(
            p, base, direction, width_axis,
            0.32 + t_i * 0.16, 0.135, 0.016,
            ['wing', 'covert', 'primary', 'primaryTip',
             'primaryTip'],
            ['primaryUnder', 'primaryUnder', 'primary',
             'primaryTip'],
            lambda f, wf=wf: {outer: wf.get(outer, 0.0),
                              inner: wf.get(inner, 0.0)},
            ao=0.98, lod=lod, curve=0.018,
            tip_color='primaryTip')

    # Secundárias no segmento interno: largas, fechando a
    # borda de fuga interna até o corpo (build 87).
    n_sec = 2 if lod else 7
    for i in range(n_sec):
        t_i = i / max(1, n_sec - 1)
        length = 0.10 + t_i * 0.38
        chord = 0.80 - t_i * 0.12
        center = center_at(length)
        base = (center - chord_dir * (chord * 0.38)
                + chord_dir * (chord * 0.72) + normal * 0.035)
        direction = _rot(normal, -side * (4 + t_i * 12))(chord_dir)
        width_axis = _n(np.cross(normal, direction))
        _feather(p, base, direction, width_axis,
                 0.36 - t_i * 0.02, 0.14, 0.016,
                 ['side', 'wing', 'covert', 'covert'],
                 ['primaryUnder', 'primaryUnder', 'primaryUnder'],
                 lambda f: {inner: 1.0}, ao=0.98, lod=lod, curve=0.012,
                 tip_color='primary')

    # Coberteiras sobre o dorso da asa. Build 85: duas fileiras
    # escalonadas (maiores e médias) com ponta mais escura —
    # o efeito de escama da ilustração.
    cov_rows = [(1, 0.25, 0.22, 0.12, 0.055)] if lod else [
        (7, 0.50, 0.30, 0.13, 0.060),   # maiores, sobre as penas de voo
        (7, 0.27, 0.24, 0.125, 0.070),  # médias, perto da borda de ataque
    ]
    for row, (n_cov, chord_f, cov_len, cov_w, lift) in enumerate(cov_rows):
        for i in range(n_cov):
            t_i = i / max(1, n_cov - 1)
            length = 0.10 + row * 0.045 + t_i * 0.56
            chord = 0.76 - t_i * 0.26
            center = center_at(length)
            base = (center - chord_dir * (chord * 0.38)
                    + chord_dir * (chord * chord_f) + normal * lift)
            direction = _rot(normal, -side * (6 + t_i * 10))(chord_dir)
            width_axis = _n(np.cross(normal, direction))
            _feather(p, base, direction, width_axis, cov_len, cov_w,
                     0.010,
                     ['side', 'wing', 'wing', 'covert'],
                     ['covert', 'covert', 'wingUnder'],
                     lambda f: {inner: 1.0}, ao=1.0, lod=lod,
                     curve=0.010, tip_color='covert')


def build_tail(p, lod=False):
    # Build 90: cauda longa saindo do fim do dorso em rampa,
    # ponta perto do chão pousado — antes era um palito curto
    # espetado embaixo da asa dobrada.
    base = np.array([0, -0.34, -0.46])
    tail_dir = _n([0, -0.42, -0.91])
    # Build 85: 11 penas em leque largo, faixa escura perto da
    # ponta e pontinha clara depois dela (ilustração por cima).
    n_feathers = 5 if lod else 11
    half = n_feathers // 2
    tip_light = _mix('tail', 'belly', 0.55)
    for i in range(-half, half + 1):
        # Build 87: leque de verdade (~1/3 da envergadura no
        # planeio, penas largas sobrepostas). O sinal do giro
        # era o contrário — as penas cruzavam pra dentro e a
        # cauda virava um espeto estreito (builds 85/86).
        step = 12 if lod else 6.0
        direction = _rot(DORSAL, -i * step)(tail_dir)
        width_axis = _n(np.cross(direction, DORSAL))
        length = (0.56 if lod else 0.62) + abs(i) * (0.0 if lod else 0.004)
        start = (base + LATERAL * (i * (0.060 if lod else 0.050))
                 + DORSAL * (-0.003 * abs(i)))
        stops = (['tail', 'tail', 'tailBand'] if lod else
                 ['tail', 'tail', 'tail', 'tail', 'tail',
                  'tailBand', 'tailBand', tip_light])
        _feather(
            p, start, direction, width_axis, length,
            0.17 if lod else 0.18, 0.05,
            stops, stops,
            lambda f: {'body': 0.35 * (1 - f),
                       'tail': 0.65 + 0.35 * f},
            ao=0.95, lod=lod, curve=0.014,
            tip_color='tailBand' if lod else tip_light)


def build_leg(p, side, lod=False):
    leg = 'legR' if side > 0 else 'legL'
    x = side * 0.11
    seg_t = 6 if lod else 10
    thigh_profile = [((-0.50, 0.18), 0.09, {'body': 0.7, leg: 0.3}),
                     ((-0.60, 0.165), 0.075, {'body': 0.3, leg: 0.7}),
                     ((-0.68, 0.16), 0.055, {leg: 1.0})]
    if lod:
        thigh_profile = [thigh_profile[0], thigh_profile[2]]
    rings = [_ellipse_ring((x, y, z), LATERAL, r,
                           np.array([0, 0, 1.0]), r * 1.15, w, seg_t,
                           ao_fn=lambda t: 0.9,
                           color_fn=lambda t: _body_color(t))
             for (y, z), r, w in thigh_profile]
    p.loft(rings, cap_end='belly')
    rings = [_ellipse_ring((x, y, z), LATERAL, r,
                           np.array([0, 0, 1.0]), r, {leg: 1.0},
                           6 if lod else 8,
                           color_fn=lambda t: 'leg')
             for (y, z), r in [((-0.66, 0.16), 0.034),
                               ((-0.76, 0.17), 0.030)]]
    p.loft(rings, color_fn=lambda seg_i, j: 'leg')
    foot = np.array([x, -0.762, 0.17])
    toes = ((-38, 0.125), (0, 0.14), (38, 0.125), (180, 0.072))
    for angle, length in toes:
        direction = _rot([0, 1, 0], angle)(np.array([0, -0.10, 1.0]))
        width_axis = _n(np.cross(direction, [0, 1, 0]))
        _feather(p, foot, direction, width_axis, length,
                 0.060 if not lod else 0.070, 0.032,
                 ['leg', 'leg', 'leg'], ['leg', 'leg', 'claw'],
                 lambda f: {leg: 1.0}, ao=0.96, lod=lod,
                 tip_color='claw' if angle != 180 else 'leg')
        if angle != 180 and not lod:
            tip = foot + _n(direction) * length
            claw_dir = _rot([0, 1, 0], angle)(
                np.array([0, -0.35, 1.0]))
            _feather(p, tip, claw_dir, width_axis, 0.042, 0.026,
                     0.020, ['claw', 'claw', 'claw'],
                     ['claw', 'claw', 'claw'],
                     lambda f: {leg: 1.0}, ao=0.96, lod=True,
                     tip_color='claw')


def build_mesh(lod=False, palette=None):
    global PAL
    if palette is not None:
        PAL = {name: _hex_linear(h) for name, h in palette.items()}
    p = ColorPieces()
    build_body(p, lod)
    build_neck_band(p, lod)
    build_head(p, lod)
    build_wing(p, -1, lod)
    build_wing(p, 1, lod)
    build_tail(p, lod)
    build_leg(p, -1, lod)
    build_leg(p, 1, lod)
    # LOD: faceta mais suave e menos mosaico (distância/bots).
    if lod:
        return p.finish(crease_deg=30, facet_jitter=0.0)
    return p.finish(crease_deg=10, facet_jitter=0.10)


def export_glb(name, lod, out_path, refs_path, palette=None):
    positions, normals, colors, index, joints, weights = build_mesh(
        lod, palette or PALETTE_HEX)
    writer = ColorGlbWriter(
        generator='voo-livre pombo procedural (build 90)',
        material_name='pombo-procedural')
    extras = {
        'build': 90,
        'budget': 1200 if lod else 11000,
        'origem': 'procedural estilizado (loft de anéis, penas '
                  'individuais, cauda em leque) com cores por vértice, '
                  'sem textura/UV; rig de 9 ossos do pombo',
        'lod': lod,
    }
    size, tris = writer.write(
        out_path, name, positions, normals, colors, index,
        joints, weights, extras)
    encoded = base64.b64encode(
        gzip.compress(out_path.read_bytes(), mtime=0)).decode()
    refs_path.write_text(encoded)
    return {
        'tris': tris, 'verts': len(positions), 'drawCalls': 1,
        'variantBandRows': 0, 'bytes': size,
        'budget': 1200 if lod else 11000,
        'beforeTris': 3362,
        'beforeChars': 190044,
        'uniqueTris': tris, 'uniquePrimitives': 1,
    }


def main():
    ASSETS.mkdir(exist_ok=True)
    REFS.mkdir(exist_ok=True)
    metrics = {}
    metrics['pombo'] = export_glb(
        'pombo', False, ASSETS / 'pombo.glb',
        REFS / 'pombo.glb.gz.b64')
    metrics['pombo-lod'] = export_glb(
        'pombo-lod', True, ASSETS / 'pombo-lod.glb',
        REFS / 'pombo-lod.glb.gz.b64')
    # Parceiro caramelo (build 84): mesmo gerador, outra paleta.
    metrics['parceiro'] = export_glb(
        'parceiro', False, ASSETS / 'parceiro.glb',
        REFS / 'parceiro.glb.gz.b64', PALETTE_PARCEIRO_HEX)
    metrics['parceiro-lod'] = export_glb(
        'parceiro-lod', True, ASSETS / 'parceiro-lod.glb',
        REFS / 'parceiro-lod.glb.gz.b64', PALETTE_PARCEIRO_HEX)
    print(json.dumps(metrics, indent=2))
    from historia import update_metrics
    update_metrics(metrics)


if __name__ == '__main__':
    main()
