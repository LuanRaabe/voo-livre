#!/usr/bin/env python3
"""Pombo procedural low-poly fofo (build 81, alternativa).

Modelo 3D gerado por código para o Voo Livre, próximo da referência
low-poly de pombinhos rechonchudos:
- corpo redondo e peito cheio em loft de anéis elípticos, com twist
  alternado entre anéis e facetas triangulares (normais quase planas
  e leve variação de cor por triângulo, o look de origami);
- cabeça grande e fofa, bochechas claras com blush, olhos FECHADOS
  sorrindo (arcos escuros embutidos na malha), bico curto rosado e
  cere pequena;
- peito/pescoço iridescente pastel: rosa, lilás, azul, teal e toques
  de menta em faixas geométricas sobre o azul-acinzentado;
- barriga creme-clara, asas cheias com coberteiras claras, duas
  barras escuras, primárias, secundárias e penas em camadas;
- cauda em leque azul-acinzentada com faixa escura;
- pernas e pés rosados, três dedos pra frente e um pra trás, garras.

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

# Paleta sRGB pastel da referência low-poly -> linear no COLOR_0.
PALETTE_HEX = {
    'body': 0xb2cbec, 'back': 0x95b0d5, 'side': 0xc2d7f0,
    'belly': 0xfbf5f0, 'bellyWarm': 0xf1e8e8,
    'head': 0xd3e1f4, 'face': 0xf6f7fc, 'cheek': 0xfaeef6,
    'blush': 0xeeaecb,
    # Peito/pescoço iridescente pastel (rosa, lilás, azul, teal, menta).
    'breastPink': 0xff9ecb, 'breastRose': 0xf47fb2,
    'breastLilac': 0xc79cf5, 'breastViolet': 0xac86ee,
    'breastBlue': 0x8fb6f2, 'breastTeal': 0x7fdedf,
    'breastMint': 0x8eeac4,
    # Asas.
    'wing': 0xaec7e5, 'wingLight': 0xd5e1f1, 'wingUnder': 0xe8eef6,
    'bar': 0x536c8f, 'secondary': 0x8aa5c9,
    'primary': 0x7994b9, 'primaryTip': 0x516688,
    'primaryUnder': 0x9bb2d0, 'covert': 0xc1d3e7,
    # Cauda.
    'tail': 0x9db8d7, 'tailLight': 0xc0d2e7, 'tailBand': 0x506686,
    # Bico, olhos e pés.
    'beak': 0xf0b3ba, 'beakLow': 0xd9949e, 'cere': 0xfaf0ec,
    'eye': 0x343a4a,
    'leg': 0xee9ba0, 'legDark': 0xcb7c87, 'claw': 0x9a6a76,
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


def _clamp(x, a=0.0, b=1.0):
    return max(a, min(b, x))


def _rot(axis, deg):
    a = _n(axis)
    t = math.radians(deg)
    c, s = math.cos(t), math.sin(t)

    def apply(v):
        v = np.array(v, dtype=float)
        return v * c + np.cross(a, v) * s + a * (a @ v) * (1 - c)
    return apply


def _mix(a, b, t):
    t = _clamp(t)
    ca = PAL[a] if isinstance(a, str) else np.array(a, dtype=float)
    cb = PAL[b] if isinstance(b, str) else np.array(b, dtype=float)
    return ca * (1 - t) + cb * t


def _resolve(color):
    return PAL[color] if isinstance(color, str) else np.array(color, dtype=float)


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

    def finish(self, crease_deg=20, facet=0.06):
        """Normais quase planas (low-poly) e leve variação de cor por
        triângulo, para o relevo facetado de origami."""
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
            ca = (verts[a] + verts[b] + verts[c]) / 3.0
            seed = math.sin(fi * 12.9898 + ca[0] * 43.11 +
                            ca[1] * 57.37 + ca[2] * 29.71) * 43758.5453
            h = (seed - math.floor(seed)) * 2.0 - 1.0
            factor = 1.0 + facet * h
            warm = 0.035 * math.sin(fi * 7.31 + ca[1] * 5.3)
            for vi in (a, b, c):
                acc = np.zeros(3)
                for fj in touching[vi]:
                    if fn_unit[fi] @ fn_unit[fj] >= cos_min:
                        acc += fn[fj]
                ln = np.linalg.norm(acc)
                normal = acc / ln if ln > 1e-12 else fn_unit[fi]
                base = (self.colors[vi] if color_override is None
                        else color_override)
                rgb = np.clip(base * self.aos[vi] * factor, 0.0, 1.0)
                rgb = np.clip(rgb * np.array([1.0 + warm, 1.0, 1.0 - warm]),
                              0.0, 1.0)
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

    def __init__(self, generator='voo-livre pombo procedural low-poly (build 81)',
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
        nor = np.array(normals, dtype='<f4').tobytes()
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
            'NORMAL': self.add_accessor(v_nor, 5126, n, 'VEC3'),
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
            'scene': 0,
            'scenes': [{'nodes': [mesh_node]}],
            'nodes': self.nodes,
            'meshes': meshes,
            'materials': [{
                'name': self.material_name,
                'pbrMetallicRoughness': {
                    'baseColorFactor': [1.0, 1.0, 1.0, 1.0],
                    'metallicFactor': 0.0, 'roughnessFactor': 0.78},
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
                  ao_fn=None, color_fn=None, phase=0.0):
    ring = []
    for j in range(seg):
        t = j / seg * 2 * math.pi + phase
        p = (np.array(center, dtype=float)
             + axis_u * (ru * math.cos(t))
             + axis_v * (rv * math.sin(t)))
        ao = ao_fn(t) if ao_fn else 1.0
        col = color_fn(t) if color_fn else 'body'
        ring.append((p, weights, ao, col))
    return ring


# ---------------------------------------------------------------------
# Corpo, pescoço e cabeça
# ---------------------------------------------------------------------
def _body_color(t, k=0.0):
    s = math.sin(t)
    if s >= -0.15:
        base = _mix('side', 'back', (s + 0.15) / 1.15)
    else:
        base = _mix('side', 'belly', (-s - 0.15) / 0.62)
    # Peito iridescente pastel no terço da frente, do lado ventral.
    if k > 0.50:
        kk = _clamp((k - 0.50) / 0.42)
        front = _clamp((0.46 - s) / 0.88)
        w = kk * front
        if s < -0.80:
            w *= _clamp((s + 1.0) / 0.20)
        if w > 0.0:
            shard = 0.5 + 0.5 * math.sin(t * 2.3 + k * 5.4)
            if kk < 0.42:
                ir = _mix('breastBlue', 'breastTeal', shard * 0.65)
            elif kk < 0.78:
                ir = _mix('breastLilac', 'breastPink',
                          (kk - 0.42) / 0.36 * (0.55 + 0.45 * shard))
            else:
                ir = _mix('breastPink', 'breastRose', shard * 0.65)
            center_front = _clamp((-s - 0.05) / 0.55)
            ir = _mix(ir, 'breastPink' if kk > 0.55 else 'breastLilac',
                      center_front * 0.35)
            if shard > 0.84 and kk < 0.72:
                ir = _mix(ir, 'breastMint', (shard - 0.84) * 2.4)
            base = _mix(base, ir, _clamp(w * 1.12))
    return base


def _body_ao(t):
    return 0.88 + 0.12 * (0.5 + 0.5 * math.sin(t))


def build_body(p, lod=False):
    seg = 8 if lod else 14
    # (centro y,z), raio lateral, raio dorso-ventre: pombo gordinho,
    # barriga redonda, peito cheio e traseiro curto.
    profile = [
        ((-0.43, -0.36), 0.08, 0.09),
        ((-0.45, -0.27), 0.23, 0.25),
        ((-0.41, -0.13), 0.36, 0.39),
        ((-0.32, 0.03), 0.45, 0.48),
        ((-0.19, 0.18), 0.49, 0.52),
        ((-0.04, 0.31), 0.48, 0.50),
        ((0.09, 0.40), 0.43, 0.45),
        ((0.20, 0.46), 0.36, 0.38),
        ((0.29, 0.49), 0.29, 0.31),
        ((0.35, 0.50), 0.23, 0.24),
    ]
    if lod:
        profile = [profile[i] for i in (0, 2, 4, 5, 7, 9)]
    rings = []
    for i, ((y, z), rx, rp) in enumerate(profile):
        k = i / max(1, len(profile) - 1)
        weights = {'body': 1.0}
        if i == len(profile) - 1:
            weights = {'body': 0.65, 'head': 0.35}
        phase = 0.0 if lod else (math.pi / seg * 0.55 * (i % 2))
        rings.append(_ellipse_ring(
            (0, y, z), LATERAL, rx, DORSAL, rp, weights, seg,
            ao_fn=_body_ao,
            color_fn=lambda t, k=k: _body_color(t, k),
            phase=phase))
    p.loft(rings, cap_start='back', cap_end='body')


def _neck_color(t, k):
    s = math.sin(t)
    base = _mix('head', 'body', (1 - k) * 0.55)
    ventral = _clamp((0.34 - s) / 0.95)
    if ventral > 0.12:
        shard = 0.5 + 0.5 * math.sin(t * 2.6 + k * 7.0)
        if k < 0.30:
            ir = _mix('breastMint', 'breastTeal', shard * 0.7)
        elif k < 0.55:
            ir = _mix('breastTeal', 'breastLilac', (k - 0.30) / 0.25)
        elif k < 0.82:
            ir = _mix('breastLilac', 'breastPink', (k - 0.55) / 0.27)
        else:
            ir = _mix('breastPink', 'breastRose', shard * 0.55)
        if shard > 0.85 and k < 0.72:
            ir = _mix(ir, 'breastMint', (shard - 0.85) * 2.8)
        base = _mix(base, ir, _clamp(ventral * 1.12))
    return base


def build_neck_band(p, lod=False):
    seg = 8 if lod else 14
    # Pescoço curto e gordinho, quase engolido pela cabeça grande.
    profile = [
        ((0.12, 0.395), 0.385, 0.405, {'body': 0.9, 'head': 0.1}),
        ((0.18, 0.435), 0.345, 0.365, {'body': 0.65, 'head': 0.35}),
        ((0.24, 0.465), 0.315, 0.330, {'body': 0.3, 'head': 0.7}),
        ((0.29, 0.485), 0.290, 0.300, {'body': 0.1, 'head': 0.9}),
        ((0.33, 0.495), 0.270, 0.275, {'head': 1.0}),
    ]
    if lod:
        profile = [profile[i] for i in (0, 2, 4)]
    rings = []
    for i, ((y, z), rx, rp, w) in enumerate(profile):
        k = i / max(1, len(profile) - 1)
        phase = 0.0 if lod else (math.pi / seg * 0.55 * (i % 2))
        rings.append(_ellipse_ring(
            (0, y, z), LATERAL, rx, DORSAL, rp, w, seg,
            ao_fn=_body_ao,
            color_fn=lambda t, k=k: _neck_color(t, k),
            phase=phase))
    p.loft(rings)


HEAD_AXIS = _n([0, 0.88, 0.47])
HEAD_FACE = _n([0, -0.47, 0.88])
HEAD_CENTER = np.array([0, 0.41, 0.48])


def _head_color(t, k):
    s = math.sin(t)
    c = math.cos(t)
    base = _mix('head', 'back', _clamp((-s + 0.10) / 1.0) * 0.45)
    front = _clamp((s - 0.05) / 0.85)
    base = _mix(base, 'face', front * 0.78)
    # Bochecha clara e blush rosinha nas laterais da frente.
    if 0.08 < k < 0.62:
        side_w = (abs(c) ** 1.4) * _clamp((s - 0.18) / 0.55)
        base = _mix(base, 'cheek', side_w * 0.65)
        blush = side_w * _clamp(1 - abs(k - 0.30) / 0.30)
        base = _mix(base, 'blush', blush * 0.42)
    return base


def build_head(p, lod=False):
    seg = 10 if lod else 16
    profile = [
        (-0.24, 0.10, 0.10), (-0.18, 0.21, 0.20),
        (-0.10, 0.285, 0.265), (-0.01, 0.315, 0.295),
        (0.08, 0.315, 0.290), (0.16, 0.290, 0.265),
        (0.23, 0.245, 0.220), (0.29, 0.180, 0.160),
        (0.335, 0.100, 0.090), (0.36, 0.040, 0.035),
        (0.37, 0.004, 0.004),
    ]
    if lod:
        profile = [profile[i] for i in (0, 2, 4, 6, 8, 10)]
    rings = []
    for i, (h, rx, rf) in enumerate(profile):
        k = i / max(1, len(profile) - 1)
        weights = {'head': 1.0}
        if i == 0:
            weights = {'head': 0.75, 'body': 0.25}
        phase = 0.0 if lod else (math.pi / seg * 0.55 * (i % 2))
        rings.append(_ellipse_ring(
            HEAD_CENTER + HEAD_AXIS * h, LATERAL, rx, HEAD_FACE, rf,
            weights, seg,
            ao_fn=lambda t: 0.94 + 0.06 * (0.5 + 0.5 * math.sin(t)),
            color_fn=lambda t, k=k: _head_color(t, k),
            phase=phase))
    p.loft(rings, cap_start='head', cap_end='head')

    # Bico curto e arredondado, rosado, com ponta suavemente pra baixo.
    def beak(base, tip, r0, name, seg_f, segs):
        direction = _n(np.array(tip) - np.array(base))
        up = _n(np.cross(direction, LATERAL))
        rings_b = []
        for f in segs:
            if f == 0.0:
                r = r0
            elif f < 0.6:
                r = r0 * 0.92
            elif f < 0.9:
                r = r0 * 0.60
            else:
                r = 0.006
            c = np.array(base) + (np.array(tip) - np.array(base)) * f
            rings_b.append(_ellipse_ring(
                c, LATERAL, r, up, r * 0.85, {'head': 1.0}, seg_f,
                color_fn=lambda t: name))
        p.loft(rings_b, cap_start=name)

    if lod:
        beak((0, 0.402, 0.755), (0, 0.378, 0.875), 0.060, 'beak', 6,
             (0.0, 0.55, 0.85, 1.0))
        beak((0, 0.356, 0.745), (0, 0.346, 0.825), 0.038, 'beakLow', 4,
             (0.0, 0.6, 1.0))
    else:
        beak((0, 0.402, 0.755), (0, 0.378, 0.878), 0.062, 'beak', 10,
             (0.0, 0.32, 0.62, 0.85, 1.0))
        beak((0, 0.356, 0.745), (0, 0.346, 0.828), 0.040, 'beakLow', 8,
             (0.0, 0.5, 0.85, 1.0))

    # Cere pequena, clara, na base do bico superior.
    cere_center = np.array([0, 0.437, 0.772])
    c_axis = _n([0, 0.30, 0.95])
    c_side = _n([0, 0.95, -0.30])
    cere_prof = [(-0.040, 0.015), (-0.015, 0.048), (0.015, 0.052),
                 (0.040, 0.032), (0.055, 0.006)]
    if lod:
        cere_prof = [cere_prof[i] for i in (0, 2, 4)]
    rings_c = [_ellipse_ring(cere_center + c_axis * h, LATERAL,
                             r * 1.15, c_side, r * 0.70, {'head': 1.0},
                             6 if lod else 10,
                             color_fn=lambda t: 'cere')
               for h, r in cere_prof]
    p.loft(rings_c, cap_start='cere')

    # Olhos FECHADOS e sorridentes: arcos escuros embutidos na malha,
    # sem esfera de olho aberto (visual fofo da referência).
    for side in (-1, 1):
        build_closed_eye(p, side, lod)


def build_closed_eye(p, side, lod=False):
    n = _n([side * 0.78, 0.28, 0.56])
    center = np.array([side * 0.279, 0.446, 0.638]) + n * 0.016
    up = np.array([0.0, 1.0, 0.0])
    u = _n(np.cross(n, up))
    v = _n(np.cross(u, n))
    if v[1] < 0:
        v = -v
        u = -u
    nseg = 2 if lod else 4
    length = 0.088 if lod else 0.080
    arc_h = 0.038 if lod else 0.034
    drop = 0.022
    half_w = 0.014 if lod else 0.012
    front, back = [], []
    for i in range(nseg + 1):
        s = -1.0 + 2.0 * i / nseg
        cp = (center + u * (s * length)
              + v * (arc_h * (1.0 - s * s) - drop))
        front.append([p.vert(cp + v * half_w + n * 0.006, {'head': 1.0},
                             'eye', 1.0),
                      p.vert(cp - v * half_w + n * 0.006, {'head': 1.0},
                             'eye', 1.0)])
        back.append([p.vert(cp + v * half_w - n * 0.010, {'head': 1.0},
                            'eye', 0.9),
                     p.vert(cp - v * half_w - n * 0.010, {'head': 1.0},
                            'eye', 0.9)])
    for i in range(nseg):
        # face de fora e de trás do arco
        p.quad(front[i][0], front[i][1], front[i + 1][1], front[i + 1][0],
               'eye')
        p.quad(back[i][1], back[i][0], back[i + 1][0], back[i + 1][1],
               'eye')
        # bordas superior/inferior (dão volume ao traço)
        p.quad(front[i][0], back[i][0], back[i + 1][0], front[i + 1][0],
               'eye')
        p.quad(back[i][1], front[i][1], front[i + 1][1], back[i + 1][1],
               'eye')
    # tampas das pontas
    p.quad(front[0][0], front[0][1], back[0][1], back[0][0], 'eye')
    p.quad(front[nseg][1], front[nseg][0], back[nseg][0],
           back[nseg][1], 'eye')


# ---------------------------------------------------------------------
# Penas, asas, cauda e pernas
# ---------------------------------------------------------------------
def _feather(p, base, direction, width_axis, length, width, thickness,
             colors_top, colors_bottom, weights_fn, ao=1.0, lod=False,
             curve=0.0, tip_color=None):
    direction = _n(direction)
    width_axis = _n(width_axis)
    normal = _n(np.cross(direction, width_axis))
    if lod:
        profile = [(0.0, 0.70), (0.55, 0.95), (1.0, 0.22)]
    else:
        profile = [(0.0, 0.55), (0.32, 1.0), (0.70, 0.92), (1.0, 0.22)]
    top, bottom = [], []
    for f, wf in profile:
        c = (np.array(base, dtype=float) + direction * (length * f)
             + normal * (curve * math.sin(math.pi * f)))
        half = width / 2 * wf
        t = thickness / 2 * (1 - 0.55 * f)
        w = weights_fn(f)
        top.append([p.vert(c - width_axis * half + normal * t, w,
                           colors_top[0], ao),
                    p.vert(c + width_axis * half + normal * t, w,
                           colors_top[0], ao)])
        bottom.append([
            p.vert(c - width_axis * half - normal * t, w,
                   colors_bottom[0], ao * 0.82),
            p.vert(c + width_axis * half - normal * t, w,
                   colors_bottom[0], ao * 0.82)])
    nseg = len(profile) - 1
    for seg_i in range(nseg):
        ct = _resolve(colors_top[min(seg_i, len(colors_top) - 1)])
        cb = _resolve(colors_bottom[min(seg_i, len(colors_bottom) - 1)])
        p.quad(top[seg_i][0], top[seg_i][1], top[seg_i + 1][1],
               top[seg_i + 1][0], ct)
        p.quad(bottom[seg_i][1], bottom[seg_i][0],
               bottom[seg_i + 1][0], bottom[seg_i + 1][1], cb)
        p.quad(bottom[seg_i][0], top[seg_i][0], top[seg_i + 1][0],
               bottom[seg_i + 1][0], ct)
        p.quad(top[seg_i][1], bottom[seg_i][1], bottom[seg_i + 1][1],
               top[seg_i + 1][1], cb)
    tc = tip_color or colors_top[-1]
    p.quad(top[-1][0], top[-1][1], bottom[-1][1], bottom[-1][0], tc)


def build_wing(p, side, lod=False):
    inner = 'wingRInner' if side > 0 else 'wingLInner'
    outer = 'wingROuter' if side > 0 else 'wingLOuter'
    span_dir = _n([side * 0.62, 0.78, 0.02])
    shoulder = np.array([side * 0.26, -0.02, 0.26])
    chord_dir = -SPINE
    normal = _n(np.cross(span_dir, chord_dir))
    if normal @ DORSAL < 0:
        normal = -normal
    if lod:
        stations = [
            (0.0, 0.68, 0.060), (0.28, 0.64, 0.052),
            (0.53, 0.55, 0.044), (0.80, 0.43, 0.034),
            (1.0, 0.30, 0.024), (1.14, 0.14, 0.015),
        ]
        fracs = [0.0, 0.5, 1.0]
    else:
        stations = [
            (0.0, 0.68, 0.060), (0.14, 0.67, 0.058),
            (0.28, 0.64, 0.055), (0.42, 0.60, 0.052),
            (0.53, 0.56, 0.048), (0.64, 0.52, 0.044),
            (0.74, 0.47, 0.040), (0.85, 0.41, 0.035),
            (0.94, 0.34, 0.030), (1.02, 0.27, 0.024),
            (1.09, 0.20, 0.019), (1.15, 0.12, 0.014),
        ]
        fracs = [0.0, 0.22, 0.46, 0.72, 1.0]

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
        sweep = 0.09 * (length / 1.15) ** 2
        return shoulder + span_dir * length + np.array([0, 0, -sweep])

    top, bottom = [], []
    for length, chord, thick in stations:
        center = center_at(length)
        leading = center + SPINE * (chord * 0.38)
        w = weights_at(length)
        t_row, b_row = [], []
        for f in fracs:
            point = (leading + chord_dir * (chord * f)
                     + normal * 0.035)
            camber = math.sin(math.pi * f) * 0.024
            col_top = ('wingLight' if f < 0.20 else
                       'secondary' if f > 0.78 else 'wing')
            t_row.append(p.vert(
                point + normal * (thick / 2 + camber), w, col_top, 1.0))
            b_row.append(p.vert(
                point - normal * (thick / 2 * (1 - 0.5 * f)), w,
                'wingUnder', 0.80))
        top.append(t_row)
        bottom.append(b_row)

    def panel_color(l0, l1, f_mid):
        lm = (l0 + l1) / 2.0
        if (0.42 <= lm <= 0.53) or (0.74 <= lm <= 0.85):
            if 0.04 < f_mid < 0.94:
                return 'bar'
        if f_mid < 0.18:
            return 'wingLight'
        if f_mid > 0.78:
            return 'primary' if side > 0 else 'secondary'
        return 'wing'

    for seg_i in range(len(stations) - 1):
        l0, l1 = stations[seg_i][0], stations[seg_i + 1][0]
        for j in range(len(fracs) - 1):
            f_mid = (fracs[j] + fracs[j + 1]) / 2.0
            ctop = panel_color(l0, l1, f_mid)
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
            p.quad(*quad, 'wingLight' if j == 0 else 'secondary')
    tip = [top[-1][0], top[-1][-1], bottom[-1][-1], bottom[-1][0]]
    if side < 0:
        tip = tip[::-1]
    p.quad(*tip, 'primaryTip')

    # Primárias individuais em leque na borda de fuga externa.
    n_prim = 3 if lod else 8
    for i in range(n_prim):
        t_i = i / max(1, n_prim - 1)
        length = 0.58 + t_i * 0.56
        chord = 0.62 - t_i * 0.30
        center = center_at(length)
        base = (center + SPINE * (chord * 0.36)
                + chord_dir * (chord * 0.80) + normal * 0.035)
        angle = 62 - t_i * 50
        direction = _rot(normal, side * angle)(chord_dir)
        width_axis = _n(np.cross(normal, direction))
        wf = (({inner: 0.35, outer: 0.65} if i == 0
               else {outer: 1.0}) if lod or i > 0
              else {inner: 0.35, outer: 0.65})
        _feather(
            p, base, direction, width_axis,
            0.40 - t_i * 0.05, 0.115, 0.016,
            ['primary', 'primary', 'primaryTip'],
            ['primaryUnder', 'primaryUnder', 'primaryTip'],
            lambda f, wf=wf: {outer: wf.get(outer, 0.0),
                              inner: wf.get(inner, 0.0)}
            if wf else {outer: 1.0},
            ao=0.98, lod=lod, curve=0.020,
            tip_color='primaryTip')

    # Secundárias arredondadas no segmento interno.
    n_sec = 2 if lod else 6
    for i in range(n_sec):
        t_i = i / max(1, n_sec - 1)
        length = 0.14 + t_i * 0.42
        chord = 0.64 - t_i * 0.06
        center = center_at(length)
        base = (center + SPINE * (chord * 0.36)
                + chord_dir * (chord * 0.84) + normal * 0.035)
        direction = _rot(normal, side * 46)(chord_dir)
        width_axis = _n(np.cross(normal, direction))
        _feather(p, base, direction, width_axis, 0.27, 0.13, 0.016,
                 ['covert', 'secondary', 'primary'],
                 ['primaryUnder', 'primaryUnder', 'primaryUnder'],
                 lambda f: {inner: 1.0}, ao=0.98, lod=lod, curve=0.014,
                 tip_color='primary')

    # Coberteiras claras em camadas sobre o dorso da asa.
    n_cov = 2 if lod else 6
    for i in range(n_cov):
        t_i = i / max(1, n_cov - 1)
        length = 0.10 + t_i * 0.54
        chord = 0.56 - t_i * 0.08
        center = center_at(length)
        base = (center + SPINE * (chord * 0.40)
                + chord_dir * (chord * 0.22) + normal * 0.060)
        direction = _rot(normal, side * 30)(chord_dir)
        width_axis = _n(np.cross(normal, direction))
        _feather(p, base, direction, width_axis, 0.23, 0.115, 0.012,
                 ['wingLight', 'covert', 'wing'],
                 ['covert', 'covert', 'wingUnder'],
                 lambda f: {inner: 1.0}, ao=1.0, lod=lod, curve=0.012,
                 tip_color='wing')


def build_tail(p, lod=False):
    base = np.array([0, -0.47, -0.29])
    tail_dir = _n([0, -0.70, -0.71])
    n_feathers = 5 if lod else 7
    half = n_feathers // 2
    for i in range(-half, half + 1):
        direction = _rot(DORSAL, i * (13 if n_feathers > 5 else 16))(tail_dir)
        width_axis = _n(np.cross(direction, DORSAL))
        length = 0.58 - abs(i) * 0.035
        start = (base + LATERAL * (i * 0.062)
                 + DORSAL * (-0.012 * abs(i)))
        _feather(
            p, start, direction, width_axis, length, 0.135, 0.021,
            ['tail', 'tailLight', 'tailBand'],
            ['tail', 'tail', 'tailBand'],
            lambda f: {'body': 0.35 * (1 - f),
                       'tail': 0.65 + 0.35 * f},
            ao=0.95, lod=lod, curve=0.016, tip_color='tailBand')


def build_leg(p, side, lod=False):
    leg = 'legR' if side > 0 else 'legL'
    x = side * 0.13
    seg_t = 6 if lod else 10
    thigh_profile = [((-0.50, 0.18), 0.09, {'body': 0.7, leg: 0.3}),
                     ((-0.60, 0.165), 0.075, {'body': 0.3, leg: 0.7}),
                     ((-0.68, 0.16), 0.055, {leg: 1.0})]
    if lod:
        thigh_profile = [thigh_profile[0], thigh_profile[2]]
    rings = [_ellipse_ring((x, y, z), LATERAL, r,
                           np.array([0, 0, 1.0]), r * 1.15, w, seg_t,
                           ao_fn=lambda t: 0.9,
                           color_fn=lambda t: _body_color(t, 0.35))
             for (y, z), r, w in thigh_profile]
    p.loft(rings, cap_end='belly')
    rings = [_ellipse_ring((x, y, z), LATERAL, r,
                           np.array([0, 0, 1.0]), r, {leg: 1.0},
                           6 if lod else 8,
                           color_fn=lambda t: 'leg')
             for (y, z), r in [((-0.66, 0.16), 0.032),
                               ((-0.76, 0.17), 0.028)]]
    p.loft(rings, color_fn=lambda seg_i, j: 'leg')
    foot = np.array([x, -0.762, 0.17])
    toes = ((-38, 0.120), (0, 0.135), (38, 0.120), (180, 0.070))
    for angle, length in toes:
        direction = _rot([0, 1, 0], angle)(np.array([0, -0.10, 1.0]))
        width_axis = _n(np.cross(direction, [0, 1, 0]))
        _feather(p, foot, direction, width_axis, length,
                 0.060 if not lod else 0.070, 0.032,
                 ['leg', 'leg', 'leg'], ['leg', 'leg', 'legDark'],
                 lambda f: {leg: 1.0}, ao=0.96, lod=lod,
                 tip_color='claw' if angle != 180 else 'legDark')
        if angle != 180 and not lod:
            tip = foot + _n(direction) * length
            claw_dir = _rot([0, 1, 0], angle)(
                np.array([0, -0.35, 1.0]))
            _feather(p, tip, claw_dir, width_axis, 0.042, 0.026,
                     0.020, ['claw', 'claw', 'claw'],
                     ['claw', 'claw', 'claw'],
                     lambda f: {leg: 1.0}, ao=0.96, lod=True,
                     tip_color='claw')


def build_mesh(lod=False):
    p = ColorPieces()
    build_body(p, lod)
    build_neck_band(p, lod)
    build_head(p, lod)
    build_wing(p, -1, lod)
    build_wing(p, 1, lod)
    build_tail(p, lod)
    build_leg(p, -1, lod)
    build_leg(p, 1, lod)
    return p.finish(crease_deg=18 if not lod else 22, facet=0.045)


def export_glb(name, lod, out_path, refs_path):
    positions, normals, colors, index, joints, weights = build_mesh(lod)
    writer = ColorGlbWriter(
        generator='voo-livre pombo procedural low-poly (build 81)',
        material_name='pombo-procedural')
    extras = {
        'build': 81,
        'budget': 1300 if lod else 4200,
        'origem': 'procedural low-poly fofo (loft facetado, olhos '
                  'fechados, peito iridescente pastel, penas em camadas) '
                  'com cores por vértice, sem textura/UV; rig de 9 ossos',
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
        'budget': 1300 if lod else 4200,
        'beforeTris': 10539,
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
    print(json.dumps(metrics, indent=2))
    from historia import update_metrics
    update_metrics(metrics)


if __name__ == '__main__':
    main()
