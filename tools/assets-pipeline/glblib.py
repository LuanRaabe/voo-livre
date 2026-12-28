#!/usr/bin/env python3
"""Biblioteca do pipeline de assets (build 31) — mesmo caminho do
carro piloto (builds 26-29): forma limpa fiel à referência, UV +
atlas de paleta 256² compartilhado (1 material), AO assado em
COLOR_0, .glb real fora do bundle via GLTFLoader, variantes por
coluna do atlas, orçamento de triângulos declarado.

Atlas: grade 16×16 de células de 16 px. Linhas iniciais são a
faixa de variantes (coluna = variante; deslocar U troca a cor de
todas as classes da faixa de uma vez). Cores fixas ocupam células
abaixo da faixa. Regiões de detalhe (placa, janela, emblema...)
são blocos de células pintados no atlas.
"""
import json
import math
import struct
from io import BytesIO

from PIL import Image, ImageDraw

ATLAS = 256
GRID = 16
CELL = ATLAS // GRID


def shade(hexcolor, f):
    return (min(255, round(((hexcolor >> 16) & 255) * f)) << 16
            | min(255, round(((hexcolor >> 8) & 255) * f)) << 8
            | min(255, round((hexcolor & 255) * f)))


def rgb(hexcolor):
    return ((hexcolor >> 16) & 255, (hexcolor >> 8) & 255, hexcolor & 255)


def face_normal(a, b, c):
    ux, uy, uz = (b[i] - a[i] for i in range(3))
    vx, vy, vz = (c[i] - a[i] for i in range(3))
    n = (uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
    length = math.hypot(*n) or 1.0
    return tuple(v / length for v in n)


def pos_key(p):
    return tuple(round(v, 4) for v in p)


class Atlas:
    """Atlas de paleta: faixa de variantes + cores fixas + regiões."""

    def __init__(self, variant_rows):
        # variant_rows: lista de listas de cores (uma por classe
        # repintável; coluna = variante). Ex.: [[stripe...],[dark...]]
        self.variant_rows = variant_rows
        self.band = len(variant_rows)
        self.fixed = {}          # nome -> (col, row)
        self.regions = {}        # nome -> (x0,y0,x1,y1) px
        self._next = self.band * GRID
        self.img = Image.new('RGB', (ATLAS, ATLAS), (52, 58, 64))
        self.draw = ImageDraw.Draw(self.img)
        for row, colors in enumerate(variant_rows):
            for col, color in enumerate(colors):
                self._cell(col, row, color)

    def _cell(self, col, row, color):
        self.draw.rectangle(
            [col * CELL, row * CELL, (col + 1) * CELL - 1, (row + 1) * CELL - 1],
            fill=rgb(color) if isinstance(color, int) else color)

    def color(self, name, hexcolor):
        """Registra cor fixa e devolve a célula (col,row)."""
        if name in self.fixed:
            return self.fixed[name]
        idx = self._next
        self._next += 1
        col, row = idx % GRID, idx // GRID
        assert row < GRID, 'atlas cheio: ' + name
        self._cell(col, row, hexcolor)
        self.fixed[name] = (col, row)
        return (col, row)

    def region(self, name, cols, rows):
        """Reserva bloco cols×rows de células pra detalhe pintado."""
        # alinha no início da próxima linha livre
        row = (self._next + GRID - 1) // GRID
        assert row + rows <= GRID, 'atlas cheio (região): ' + name
        self._next = (row + rows) * GRID
        rect = (0, row * CELL, cols * CELL, (row + rows) * CELL)
        self.regions[name] = rect
        return rect

    def uv_cell(self, col, row):
        return ((col + 0.5) / GRID, (row + 0.5) / GRID)

    def uv_variant(self, row):
        """UV da variante 0 numa classe da faixa (runtime desloca U)."""
        return self.uv_cell(0, row)

    def uv_fixed(self, name):
        return self.uv_cell(*self.fixed[name])

    def uv_region(self, name, u, v):
        x0, y0, x1, y1 = self.regions[name]
        return ((x0 + u * (x1 - x0)) / ATLAS, (y0 + v * (y1 - y0)) / ATLAS)

    def png(self):
        buf = BytesIO()
        self.img.save(buf, 'PNG', optimize=True)
        return buf.getvalue()


def rot_matrix(rx=0.0, ry=0.0, rz=0.0):
    """Rotação Euler XYZ (graus) como função ponto->ponto."""
    ax, ay, az = (math.radians(a) for a in (rx, ry, rz))
    cx, sx = math.cos(ax), math.sin(ax)
    cy, sy = math.cos(ay), math.sin(ay)
    cz, sz = math.cos(az), math.sin(az)

    def apply(p):
        x, y, z = p
        y, z = y * cx - z * sx, y * sx + z * cx
        x, z = x * cy + z * sy, -x * sy + z * cy
        x, y = x * cz - y * sz, x * sz + y * cz
        return (x, y, z)
    return apply


class Mesh:
    """Acumula triângulos (pos, uv, ao) e fecha com normais de quina."""

    def __init__(self, ao_base=0.62, ao_top=1.6):
        self.tris = []
        self.ao_base = ao_base    # AO no chão
        self.ao_top = ao_top      # altura onde o AO chega a 1

    def ao_at(self, p, extra=1.0):
        k = self.ao_base + (1 - self.ao_base) * max(
            0.0, min(1.0, p[1] / self.ao_top)) if self.ao_top > 0 else 1.0
        return max(0.3, min(1.0, k * extra))

    def tri(self, pts, uvs, aos=None):
        if aos is None:
            aos = [self.ao_at(p) for p in pts]
        self.tris.append((list(pts), list(uvs), list(aos)))

    def quad(self, pts, uvs, outward=None, aos=None):
        if outward is not None:
            n = face_normal(pts[0], pts[1], pts[2])
            if sum(n[i] * outward[i] for i in range(3)) < 0:
                pts = [pts[0], pts[3], pts[2], pts[1]]
                uvs = [uvs[0], uvs[3], uvs[2], uvs[1]]
                if aos:
                    aos = [aos[0], aos[3], aos[2], aos[1]]
        self.tri(pts[:3], uvs[:3], None if aos is None else aos[:3])
        self.tri([pts[0], pts[2], pts[3]], [uvs[0], uvs[2], uvs[3]],
                 None if aos is None else [aos[0], aos[2], aos[3]])

    def panel(self, pts, uv, outward, aos=None):
        n = face_normal(pts[0], pts[1], pts[2])
        if sum(n[i] * outward[i] for i in range(3)) < 0:
            pts = pts[::-1]
            if aos:
                aos = aos[::-1]
        for i in range(1, len(pts) - 1):
            idx = [0, i, i + 1]
            self.tri([pts[j] for j in idx], [uv] * 3,
                     None if aos is None else [aos[j] for j in idx])

    # ---------- primitivas limpas ----------
    def box(self, center, size, uv, rot=None, ao_extra=1.0, uv_top=None,
            uv_side=None):
        cx, cy, cz = center
        hx, hy, hz = (s / 2 for s in size)
        corners = {}
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    p = [sx * hx, sy * hy, sz * hz]
                    if rot:
                        p = rot(p)
                    corners[(sx, sy, sz)] = (cx + p[0], cy + p[1], cz + p[2])
        faces = [
            ((1, 0, 0), [(1, -1, -1), (1, -1, 1), (1, 1, 1), (1, 1, -1)], uv_side or uv),
            ((-1, 0, 0), [(-1, -1, 1), (-1, -1, -1), (-1, 1, -1), (-1, 1, 1)], uv_side or uv),
            ((0, 1, 0), [(-1, 1, -1), (1, 1, -1), (1, 1, 1), (-1, 1, 1)], uv_top or uv),
            ((0, -1, 0), [(-1, -1, 1), (1, -1, 1), (1, -1, -1), (-1, -1, -1)], uv),
            ((0, 0, 1), [(-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)], uv_side or uv),
            ((0, 0, -1), [(1, -1, -1), (-1, -1, -1), (-1, 1, -1), (1, 1, -1)], uv_side or uv),
        ]
        for outward, keys, fuv in faces:
            pts = [corners[k] for k in keys]
            out = rot(outward) if rot else outward
            self.quad(pts, [fuv] * 4, out,
                      [self.ao_at(p, ao_extra) for p in pts])

    def cylinder(self, center, r_bottom, r_top, height, uv, seg=10,
                 rot=None, cap_top=True, cap_bottom=False, ao_extra=1.0,
                 uv_cap=None):
        cx, cy, cz = center

        def pt(r, y, a):
            p = [r * math.cos(a), y, r * math.sin(a)]
            if rot:
                p = rot(p)
            return (cx + p[0], cy + p[1], cz + p[2])
        for i in range(seg):
            a0 = i / seg * 2 * math.pi
            a1 = (i + 1) / seg * 2 * math.pi
            pts = [pt(r_bottom, -height / 2, a0), pt(r_bottom, -height / 2, a1),
                   pt(r_top, height / 2, a1), pt(r_top, height / 2, a0)]
            mid = (a0 + a1) / 2
            out = [math.cos(mid), 0, math.sin(mid)]
            if rot:
                out = rot(out)
            self.quad(pts, [uv] * 4, out,
                      [self.ao_at(p, ao_extra) for p in pts])
        if cap_top:
            c = pt(0, height / 2, 0)
            for i in range(seg):
                a0 = i / seg * 2 * math.pi
                a1 = (i + 1) / seg * 2 * math.pi
                pts = [c, pt(r_top, height / 2, a0), pt(r_top, height / 2, a1)]
                out = rot([0, 1, 0]) if rot else [0, 1, 0]
                if sum(face_normal(*pts)[j] * out[j] for j in range(3)) < 0:
                    pts = [pts[0], pts[2], pts[1]]
                self.tri(pts, [uv_cap or uv] * 3,
                         [self.ao_at(p, ao_extra) for p in pts])
        if cap_bottom:
            c = pt(0, -height / 2, 0)
            for i in range(seg):
                a0 = i / seg * 2 * math.pi
                a1 = (i + 1) / seg * 2 * math.pi
                pts = [c, pt(r_bottom, -height / 2, a1),
                       pt(r_bottom, -height / 2, a0)]
                out = rot([0, -1, 0]) if rot else [0, -1, 0]
                if sum(face_normal(*pts)[j] * out[j] for j in range(3)) < 0:
                    pts = [pts[0], pts[2], pts[1]]
                self.tri(pts, [uv_cap or uv] * 3,
                         [self.ao_at(p, ao_extra) for p in pts])

    def cone(self, center, radius, height, uv, seg=10, rot=None,
             ao_extra=1.0):
        self.cylinder(center, radius, 0.001, height, uv, seg=seg, rot=rot,
                      cap_top=False, ao_extra=ao_extra)

    def sphere(self, center, radii, uv, seg=9, rings=6, rot=None,
               ao_extra=1.0, uv_fn=None):
        cx, cy, cz = center
        rx, ry, rz = radii

        def pt(theta, phi):
            p = [rx * math.sin(phi) * math.cos(theta),
                 ry * math.cos(phi),
                 rz * math.sin(phi) * math.sin(theta)]
            if rot:
                p = rot(p)
            return (cx + p[0], cy + p[1], cz + p[2])
        for j in range(rings):
            phi0 = j / rings * math.pi
            phi1 = (j + 1) / rings * math.pi
            for i in range(seg):
                t0 = i / seg * 2 * math.pi
                t1 = (i + 1) / seg * 2 * math.pi
                pts = [pt(t0, phi0), pt(t1, phi0), pt(t1, phi1), pt(t0, phi1)]
                uvs = [uv_fn(t, p) if uv_fn else uv
                       for t, p in [(t0, phi0), (t1, phi0), (t1, phi1), (t0, phi1)]]
                mid = pt((t0 + t1) / 2, (phi0 + phi1) / 2)
                out = [mid[0] - cx, mid[1] - cy, mid[2] - cz]
                if math.hypot(*out) < 1e-6:
                    out = [0, 1, 0]
                self.quad(pts, uvs, out,
                          [self.ao_at(p, ao_extra) for p in pts])

    def tube(self, points, radii, uv, seg=8, ao_extra=1.0, cap_end=True):
        """Tubo ao longo de uma curva (tronco, haste, braço de poste)."""
        rings = []
        for i, (p, r) in enumerate(zip(points, radii)):
            if i == 0:
                tangent = [points[1][j] - p[j] for j in range(3)]
            elif i == len(points) - 1:
                tangent = [p[j] - points[i - 1][j] for j in range(3)]
            else:
                tangent = [points[i + 1][j] - points[i - 1][j]
                           for j in range(3)]
            tl = math.hypot(*tangent) or 1
            tangent = [v / tl for v in tangent]
            up = [0, 1, 0] if abs(tangent[1]) < 0.9 else [1, 0, 0]
            side = [tangent[1] * up[2] - tangent[2] * up[1],
                    tangent[2] * up[0] - tangent[0] * up[2],
                    tangent[0] * up[1] - tangent[1] * up[0]]
            sl = math.hypot(*side) or 1
            side = [v / sl for v in side]
            upv = [side[1] * tangent[2] - side[2] * tangent[1],
                   side[2] * tangent[0] - side[0] * tangent[2],
                   side[0] * tangent[1] - side[1] * tangent[0]]
            ring = []
            for k in range(seg):
                a = k / seg * 2 * math.pi
                d = [side[j] * math.cos(a) + upv[j] * math.sin(a)
                     for j in range(3)]
                ring.append(tuple(p[j] + d[j] * r for j in range(3)))
            rings.append(ring)
        for i in range(len(rings) - 1):
            for k in range(seg):
                k1 = (k + 1) % seg
                pts = [rings[i][k], rings[i][k1],
                       rings[i + 1][k1], rings[i + 1][k]]
                mid = [(pts[0][j] + pts[2][j]) / 2 for j in range(3)]
                axis = [(points[i][j] + points[i + 1][j]) / 2
                        for j in range(3)]
                out = [mid[j] - axis[j] for j in range(3)]
                self.quad(pts, [uv] * 4, out,
                          [self.ao_at(p, ao_extra) for p in pts])
        if cap_end:
            c = tuple(points[-1])
            for k in range(seg):
                k1 = (k + 1) % seg
                pts = [c, rings[-1][k], rings[-1][k1]]
                self.tri(pts, [uv] * 3,
                         [self.ao_at(p, ao_extra) for p in pts])

    def finish(self, crease_deg=55):
        face_normals = []
        vert_faces = {}
        for ti, (pts, _uvs, _aos) in enumerate(self.tris):
            a, b, c = pts
            ux, uy, uz = (b[i] - a[i] for i in range(3))
            vx, vy, vz = (c[i] - a[i] for i in range(3))
            n = (uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
            face_normals.append(n)
            for p in pts:
                vert_faces.setdefault(pos_key(p), []).append(ti)
        crease = math.cos(math.radians(crease_deg))
        corners = {}
        positions, normals, uvs, colors, index = [], [], [], [], []
        for ti, (pts, puvs, aos) in enumerate(self.tris):
            fn = face_normals[ti]
            fl = math.hypot(*fn) or 1.0
            fu = tuple(v / fl for v in fn)
            for k in range(3):
                p = pts[k]
                nx = ny = nz = 0.0
                for t2 in vert_faces[pos_key(p)]:
                    g = face_normals[t2]
                    gl = math.hypot(*g) or 1.0
                    if sum(g[i] * fu[i] for i in range(3)) / gl > crease:
                        nx, ny, nz = nx + g[0], ny + g[1], nz + g[2]
                nl = math.hypot(nx, ny, nz) or 1.0
                normal = (nx / nl, ny / nl, nz / nl)
                key = (pos_key(p),
                       (round(puvs[k][0], 5), round(puvs[k][1], 5)),
                       round(aos[k], 3),
                       tuple(round(v, 3) for v in normal))
                ci = corners.get(key)
                if ci is None:
                    ci = len(positions)
                    corners[key] = ci
                    positions.append(p)
                    normals.append(normal)
                    uvs.append(puvs[k])
                    colors.append(aos[k])
                index.append(ci)
        return positions, normals, uvs, colors, index


class GlbWriter:
    """GLB com 1 material/atlas; malhas estáticas quantizadas
    (posição int16 em mm + escala 0,001 no nó, como o carro) e
    malhas com skin em float (escala no nó quebraria o bind)."""

    def __init__(self, atlas_png, generator='voo-livre assets-pipeline (build 31)',
                 min_filter=9729, material_name='atlas-paleta',
                 texture_name='atlas-paleta-256'):
        self.atlas_png = atlas_png
        # 9729 Linear sem mip (UV pontual de paleta); 9987 com mip
        # só pra textura contínua (pedestre build 38, criaturas 55).
        self.min_filter = min_filter
        self.generator = generator
        self.material_name = material_name
        self.texture_name = texture_name
        self.chunks = []
        self.buffer_views = []
        self.accessors = []
        self.offset = 0
        self.meshes = []
        self.nodes = []
        self.skins = []
        self.animations = []
        self.extras = {}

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

    def add_mesh(self, name, positions, normals, uvs, colors, index,
                 joints=None, weights=None, quantized=True):
        """colors: AO escalar por vértice. joints/weights: lista de
        4-tuplas por vértice (skin). Devolve (mesh_idx, tris)."""
        n = len(positions)
        if quantized:
            pos = b''.join(struct.pack(
                '<3h', *(max(-32767, min(32767, round(v * 1000)))
                         for v in p)) for p in positions)
            pos_acc_type, pos_comp = 'VEC3', 5122
            mins = [round(min(p[i] for p in positions) * 1000)
                    for i in range(3)]
            maxs = [round(max(p[i] for p in positions) * 1000)
                    for i in range(3)]
        else:
            pos = b''.join(struct.pack('<3f', *p) for p in positions)
            pos_acc_type, pos_comp = 'VEC3', 5126
            mins = [min(p[i] for p in positions) for i in range(3)]
            maxs = [max(p[i] for p in positions) for i in range(3)]
        nor = b''.join(struct.pack(
            '<3b', *(max(-127, min(127, round(v * 127))) for v in nv))
            for nv in normals)
        uv = b''.join(struct.pack(
            '<2H', *(max(0, min(65535, round(v * 65535))) for v in t))
            for t in uvs)
        # colors: AO escalar ou tupla RGB (AO × tint, build 38)
        col = b''.join(bytes(
            [max(0, min(255, round(v * 255))) for v in
             (c if isinstance(c, (tuple, list)) else (c, c, c))])
            for c in colors)
        if n > 65535 or max(index) > 65535:
            idx = struct.pack('<%dI' % len(index), *index)
            idx_comp = 5125
        else:
            idx = struct.pack('<%dH' % len(index), *index)
            idx_comp = 5123
        views = [self.add_view(d, 34962) for d in (pos, nor, uv, col)]
        attrs = {
            'POSITION': self.add_accessor(views[0], pos_comp, n,
                                          pos_acc_type,
                                          minmax=(mins, maxs)),
            'NORMAL': self.add_accessor(views[1], 5120, n, 'VEC3', True),
            'TEXCOORD_0': self.add_accessor(views[2], 5123, n, 'VEC2', True),
            'COLOR_0': self.add_accessor(views[3], 5121, n, 'VEC3', True),
        }
        if joints is not None:
            jdata = b''.join(bytes(j) for j in joints)
            wdata = b''.join(bytes(
                max(0, min(255, round(w * 255))) for w in ws)
                for ws in weights)
            attrs['JOINTS_0'] = self.add_accessor(
                self.add_view(jdata, 34962), 5121, n, 'VEC4')
            attrs['WEIGHTS_0'] = self.add_accessor(
                self.add_view(wdata, 34962), 5121, n, 'VEC4', True)
        idx_acc = self.add_accessor(self.add_view(idx, 34963), idx_comp,
                                    len(index), 'SCALAR')
        self.meshes.append({'name': name, 'primitives': [
            {'attributes': attrs, 'indices': idx_acc, 'material': 0,
             'mode': 4}]})
        return len(self.meshes) - 1, len(index) // 3

    def add_node(self, name, mesh=None, translation=None, rotation=None,
                 scale=None, children=None, skin=None):
        node = {'name': name}
        if mesh is not None:
            node['mesh'] = mesh
        if translation:
            node['translation'] = list(translation)
        if rotation:
            node['rotation'] = list(rotation)
        if scale:
            node['scale'] = list(scale)
        if children:
            node['children'] = list(children)
        if skin is not None:
            node['skin'] = skin
        self.nodes.append(node)
        return len(self.nodes) - 1

    def write(self, path, root_nodes):
        image_view = self.add_view(self.atlas_png)
        gltf = {
            'asset': {'version': '2.0', 'generator': self.generator},
            'extensionsUsed': ['KHR_mesh_quantization'],
            'extensionsRequired': ['KHR_mesh_quantization'],
            'scene': 0,
            'scenes': [{'nodes': root_nodes}],
            'nodes': self.nodes,
            'meshes': self.meshes,
            'materials': [{
                'name': self.material_name,
                'pbrMetallicRoughness': {
                    'baseColorTexture': {'index': 0},
                    'metallicFactor': 0.0, 'roughnessFactor': 0.62},
                'doubleSided': True,
            }],
            'textures': [{'source': 0, 'sampler': 0}],
            'images': [{'name': self.texture_name, 'mimeType': 'image/png',
                        'bufferView': image_view}],
            # minFilter Linear SEM mipmaps (build 33): o UV de
            # cada face é um ponto no centro da célula da paleta,
            # então a derivada dentro da face é zero (mip 0) e só
            # os quads de borda pedem mip alto — amostravam a
            # média das células vizinhas e sujavam toda borda de
            # face no jogo (de longe/no celular, a face tem poucos
            # px e a borda domina). Sem mip, a cor da célula sai
            # pura em qualquer distância, igual ao debug de perto.
            'samplers': [{'magFilter': 9729, 'minFilter': self.min_filter,
                          'wrapS': 33071, 'wrapT': 33071}],
            'bufferViews': self.buffer_views,
            'accessors': self.accessors,
            'buffers': [{'byteLength': self.offset}],
            'extras': self.extras,
        }
        if self.skins:
            gltf['skins'] = self.skins
        if self.animations:
            gltf['animations'] = self.animations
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
        return total


def static_glb(path, name, mesh, atlas, extras=None, crease_deg=55):
    """GLB de um modelo estático: nó raiz + malha quantizada."""
    positions, normals, uvs, colors, index = mesh.finish(crease_deg)
    w = GlbWriter(atlas.png())
    mesh_idx, tris = w.add_mesh(name, positions, normals, uvs, colors, index)
    node = w.add_node(name, mesh=mesh_idx, scale=[0.001] * 3)
    w.extras = {'build': 31, 'tris': tris, 'drawCalls': 1,
                'atlas': '256x256 paleta compartilhada',
                'ao': 'COLOR_0 assado por vértice',
                'variantBandRows': atlas.band}
    if extras:
        w.extras.update(extras)
    size = w.write(path, [node])
    return {'tris': tris, 'bytes': size, 'verts': len(positions),
            'drawCalls': 1, 'variantBandRows': atlas.band}
