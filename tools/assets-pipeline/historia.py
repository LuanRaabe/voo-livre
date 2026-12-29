#!/usr/bin/env python3
"""Assets do Modo História (builds 68/71): correio + carta.

Correio (build 71): construído por peças retas com canto vivo,
do mesmo jeito que os prédios e a barraquinha de feira — caixa
do sobrado amarelo, telhado terracota em faixas, terraço
pousável com mureta, pombal de madeira, placa com envelope,
toldo listrado, porta em arco, vitrine, caixas de correio
azuis e faixa de buraquinhos, tudo geometria no atlas de
paleta 256² com AO assado (glblib, pipeline do carro/prédio).
Substitui o GLB do Hunyuan das builds 68/70, cuja superfície
ondulada lia como massinha de modelar; o original cru segue em
referencias/correio-hunyuan.glb.gz.b64 e a referência visual em
referencias/correio-referencia.png.

Carta: envelope construído limpo da referência
(referencias/carta-referencia.png) — corpo fofinho, aba, lacre
vermelho e barbante — com textura contínua assada no GLB (UV
por projeção em caixa, mipmaps, atlas dilatado).

Saídas: assets/correio.glb + assets/carta.glb e as métricas em
src/assets/assetMetrics.ts (só as entradas dos dois; o resto do
arquivo segue do build_assets.py).
Uso: python3 tools/assets-pipeline/historia.py
"""
import json
import math
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image

from glblib import Atlas, GlbWriter, Mesh, rot_matrix, static_glb
from meshclean import vertex_normals

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / 'assets'
REFS = ROOT / 'referencias'


# ---------- textura assada por projeção em caixa ----------
# 6 charts (frente/trás/esquerda/direita/topo/base) em grade 3x2.
CHARTS = [(0, 0), (1, 0), (2, 0), (0, 1), (1, 1), (2, 1)]


def _chart_of(normal):
    axis = int(np.argmax(np.abs(normal)))
    sign = 0 if normal[axis] >= 0 else 1
    return axis * 2 + sign  # 0:+x 1:-x 2:+y 3:-y 4:+z 5:-z


def _project(chart, p, lo, span):
    """Posição 3D -> (u,v) dentro do chart, pela caixa do modelo."""
    q = (p - lo) / span
    if chart == 0:    # +x: u=z invertido, v=y
        return 1 - q[2], q[1]
    if chart == 1:    # -x
        return q[2], q[1]
    if chart == 2:    # +y (topo): u=x, v=z
        return q[0], q[2]
    if chart == 3:    # -y
        return q[0], 1 - q[2]
    if chart == 4:    # +z (frente)
        return q[0], q[1]
    return 1 - q[0], q[1]  # -z


def bake_texture(verts, faces, normals, color_fn, tile=512, parts=None,
                 background=(246, 196, 83)):
    """Rasteriza as faces no atlas e pinta cada texel pela posição
    3D interpolada. Devolve (png, uvs por canto de face)."""
    lo = verts.min(axis=0)
    span = np.maximum(verts.max(axis=0) - lo, 1e-6)
    W, H = tile * 3, tile * 2
    img = np.zeros((H, W, 3), dtype=np.uint8)
    img[:] = background
    # Profundidade por texel ao longo do eixo do chart: quem está
    # na frente pinta por cima (o lacre não vaza pro verso da
    # carta, a placa não é apagada pela parede de trás).
    depth_buf = np.full((H, W), -1e9)
    pad = 6  # respiro do chart pra mip não vazar cor do vizinho
    corner_uv = np.zeros((len(faces), 3, 2))
    face_normals = np.cross(verts[faces[:, 1]] - verts[faces[:, 0]],
                            verts[faces[:, 2]] - verts[faces[:, 0]])
    for fi, face in enumerate(faces):
        chart = _chart_of(face_normals[fi])
        cx, cy = CHARTS[chart % 6] if chart < 6 else (0, 0)
        # ordem dos charts na grade: +z,-z,+x / -x,+y,-y
        order = {4: (0, 0), 5: (1, 0), 0: (2, 0),
                 1: (0, 1), 2: (1, 1), 3: (2, 1)}
        cx, cy = order[chart]
        pts = []
        for k in range(3):
            u, v = _project(chart, verts[face[k]], lo, span)
            px = cx * tile + pad + u * (tile - 2 * pad)
            py = cy * tile + pad + (1 - v) * (tile - 2 * pad)
            pts.append((px, py))
            corner_uv[fi, k] = (px / W, py / H)
        axis_vec = np.zeros(3)
        axis_vec[chart // 2] = 1 if chart % 2 == 0 else -1
        _raster(img, depth_buf, pts, verts, face, normals,
                color_fn, parts[fi] if parts is not None else 0,
                axis_vec)
    _dilate(img, depth_buf > -1e8, rounds=28)
    buf = BytesIO()
    Image.fromarray(img).save(buf, 'PNG', optimize=True)
    return buf.getvalue(), corner_uv


def _dilate(img, painted, rounds=28):
    """Espalha a cor pintada pro fundo vazio do atlas: sem isso
    o mipmap mistura o fundo (amarelo) nas bordas de cada
    região e a textura ganha franja borrada de longe."""
    filled = painted.copy()
    for _ in range(rounds):
        if filled.all():
            break
        grown = filled.copy()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            src = np.roll(filled, (dy, dx), axis=(0, 1))
            take = src & ~grown
            img[take] = np.roll(img, (dy, dx), axis=(0, 1))[take]
            grown |= src
        filled = grown


def _raster(img, depth_buf, pts, verts, face, normals, color_fn,
            part, axis_vec):
    H, W = img.shape[:2]
    (x0, y0), (x1, y1), (x2, y2) = pts
    minx = max(0, int(math.floor(min(x0, x1, x2))))
    maxx = min(W - 1, int(math.ceil(max(x0, x1, x2))))
    miny = max(0, int(math.floor(min(y0, y1, y2))))
    maxy = min(H - 1, int(math.ceil(max(y0, y1, y2))))
    if maxx < minx or maxy < miny:
        return
    den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
    if abs(den) < 1e-9:
        return
    xs, ys = np.meshgrid(np.arange(minx, maxx + 1) + 0.5,
                         np.arange(miny, maxy + 1) + 0.5)
    w0 = ((y1 - y2) * (xs - x2) + (x2 - x1) * (ys - y2)) / den
    w1 = ((y2 - y0) * (xs - x2) + (x0 - x2) * (ys - y2)) / den
    w2 = 1 - w0 - w1
    inside = (w0 >= -0.02) & (w1 >= -0.02) & (w2 >= -0.02)
    if not inside.any():
        return
    pos = (w0[..., None] * verts[face[0]] + w1[..., None] * verts[face[1]]
           + w2[..., None] * verts[face[2]])
    nrm = (w0[..., None] * normals[face[0]]
           + w1[..., None] * normals[face[1]]
           + w2[..., None] * normals[face[2]])
    colors = color_fn(pos, nrm, part)
    depth = pos @ axis_vec
    sub = img[miny:maxy + 1, minx:maxx + 1]
    dsub = depth_buf[miny:maxy + 1, minx:maxx + 1]
    paint = inside & (depth >= dsub - 1e-4)
    sub[paint] = colors[paint]
    dsub[paint] = np.maximum(dsub[paint], depth[paint])


def _corner_normals(verts, faces, crease_deg=None):
    """Normal por canto de face. Com vinco (crease_deg), faces
    vizinhas com diedro maior que o ângulo não suavizam entre
    si: parede/telhado/placa sombreiam chapados e nítidos,
    como os props construídos (barraca), sem o borrão de luz
    da normal suave em tudo."""
    fn = np.cross(verts[faces[:, 1]] - verts[faces[:, 0]],
                  verts[faces[:, 2]] - verts[faces[:, 0]])
    if crease_deg is None:
        vn = vertex_normals(verts, faces)
        return vn[faces]
    fn_unit = fn / np.maximum(
        np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    cos_min = math.cos(math.radians(crease_deg))
    # faces que tocam cada vértice
    touching = [[] for _ in range(len(verts))]
    for fi, face in enumerate(faces):
        for vi in face:
            touching[int(vi)].append(fi)
    out = np.zeros((len(faces), 3, 3))
    for fi, face in enumerate(faces):
        for k, vi in enumerate(face):
            acc = np.zeros(3)
            for fj in touching[int(vi)]:
                if fn_unit[fi] @ fn_unit[fj] >= cos_min:
                    acc += fn[fj]
            ln = np.linalg.norm(acc)
            out[fi, k] = acc / ln if ln > 1e-12 else fn_unit[fi]
    return out


def write_glb(path, name, verts, faces, corner_uv, texture_png,
              ao, extras, crease_deg=None):
    """GLB estático 1 material, textura contínua com mipmaps,
    posição quantizada em mm (mesmo caminho dos props)."""
    # vértices por canto (UV por face pede split nas bordas de
    # chart e de vinco)
    positions, normals, uvs, colors, index = [], [], [], [], []
    cnormals = _corner_normals(verts, faces, crease_deg)
    seen = {}
    for fi, face in enumerate(faces):
        for k in range(3):
            vi = int(face[k])
            uv = tuple(np.round(corner_uv[fi, k], 4))
            nrm = tuple(np.round(cnormals[fi, k], 3))
            key = (vi, uv, nrm)
            if key not in seen:
                seen[key] = len(positions)
                positions.append(tuple(verts[vi]))
                normals.append(nrm)
                uvs.append(uv)
                colors.append(float(ao[vi]))
            index.append(seen[key])
    w = GlbWriter(texture_png, generator='voo-livre historia (build 68)',
                  min_filter=9987, material_name='textura-historia',
                  texture_name=name + '-textura')
    mesh_idx, tris = w.add_mesh(name, positions, normals, uvs, colors,
                                index)
    node = w.add_node(name, mesh=mesh_idx, scale=[0.001] * 3)
    w.extras = {**extras, 'tris': tris, 'drawCalls': 1}
    size = w.write(path, [node])
    return {'tris': tris, 'bytes': size, 'verts': len(positions),
            'drawCalls': 1, 'variantBandRows': 0,
            'uniqueTris': tris, 'uniquePrimitives': 1}


# ---------- correio dos pombos (build 71: construído) ----------
# Refeito do mesmo jeito que os prédios e a barraquinha: peças
# retas com canto vivo montadas por código (caixa do sobrado,
# telhado de telhas em faixas, terraço pousável com mureta,
# pombal de madeira, placa com envelope, toldo listrado, porta
# em arco, vitrine, caixas de correio azuis, faixa de
# buraquinhos), UV pontual no atlas de paleta 256², AO assado
# em COLOR_0, 1 material — o pipeline do carro/prédio
# (glblib.static_glb). O GLB do Hunyuan (builds 68/70) tinha a
# superfície ondulada de massinha de modelar: parede, telhado e
# mureta numa massa contínua sem aresta viva, e a luz escorregava
# na ondulação. O original cru segue em
# referencias/correio-hunyuan.glb.gz.b64; a identidade visual é a
# da referência (amarelo/terracota/verde-azulado).
# Medidas casadas com a colisão (src/gameplay/storyAssets.ts):
# caixa 7,7 × 9,61 × 7,5 m, frente +z, origem no chão, laje do
# terraço pousável a 7,9 m, pombal no canto dos fundos à
# esquerda (x -3,1..-1,0, z -2,8..-1,1) com topo a 9,61 m.


def build_correio():
    atlas = Atlas([])
    for name, color in [
            ('wall', 0xf6c453), ('wallDark', 0xe8ae3e),
            ('cream', 0xfcf0d6), ('creamDark', 0xe8dcc4),
            ('terra', 0xe87434), ('terraLight', 0xf08a4b),
            ('terraDark', 0xd6642a), ('teal', 0x128291),
            ('tealDark', 0x0c606e), ('glass', 0x265466),
            ('glassWarm', 0x986036), ('stone', 0xd8cdbc),
            ('stoneDark', 0xb8ab96), ('wood', 0xc48a4e),
            ('woodDark', 0x9a6a3e), ('blue', 0x1874a8),
            ('blueDark', 0x125a84), ('dark', 0x18343c),
            ('white', 0xfffcf4), ('gold', 0xf0b43c),
            ('parcel', 0xc9a06b), ('signLine', 0x7fb3ba)]:
        atlas.color(name, color)
    uv = {n: atlas.uv_fixed(n) for n in atlas.fixed}
    m = Mesh(ao_base=0.72, ao_top=7.0)

    def B(center, size, name, **kw):
        m.box(center, size, uv[name], **kw)

    # Parede do sobrado: x ±3,4, z ±3,1 (frente +z).
    WALL_X, WALL_Z = 3.4, 3.1

    def facade_box(face, u, y, out, w, h, depth, name):
        """Caixa presa numa fachada: u ao longo dela, out pra fora
        da parede (centro da caixa a `out` da face)."""
        if face == 'front':
            B((u, y, WALL_Z + out), (w, h, depth), name)
        elif face == 'back':
            B((u, y, -WALL_Z - out), (w, h, depth), name)
        elif face == 'right':
            B((WALL_X + out, y, u), (depth, h, w), name)
        else:  # left
            B((-WALL_X - out, y, u), (depth, h, w), name)

    def facade_panel(face, u, y, out, w, h, name):
        """Painel plano na fachada (detalhe fino sem virar caixa:
        caixilho, veneziana, etiqueta — 2 tri em vez de 12)."""
        hw, hh = w / 2, h / 2
        if face == 'front':
            pts = [(u - hw, y - hh, WALL_Z + out), (u + hw, y - hh, WALL_Z + out),
                   (u + hw, y + hh, WALL_Z + out), (u - hw, y + hh, WALL_Z + out)]
            outv = (0, 0, 1)
        elif face == 'back':
            pts = [(u + hw, y - hh, -WALL_Z - out), (u - hw, y - hh, -WALL_Z - out),
                   (u - hw, y + hh, -WALL_Z - out), (u + hw, y + hh, -WALL_Z - out)]
            outv = (0, 0, -1)
        elif face == 'right':
            pts = [(WALL_X + out, y - hh, u + hw), (WALL_X + out, y - hh, u - hw),
                   (WALL_X + out, y + hh, u - hw), (WALL_X + out, y + hh, u + hw)]
            outv = (1, 0, 0)
        else:
            pts = [(-WALL_X - out, y - hh, u - hw), (-WALL_X - out, y - hh, u + hw),
                   (-WALL_X - out, y + hh, u + hw), (-WALL_X - out, y + hh, u - hw)]
            outv = (-1, 0, 0)
        m.panel(pts, uv[name], outv)

    def window(face, u, y, w=1.15, h=1.35, shutters=True):
        """Janela com moldura creme, vidro, caixilhos e venezianas
        verde-azuladas — tudo peça, nada pintado."""
        facade_box(face, u, y, 0.04, w + 0.26, h + 0.26, 0.14, 'cream')
        facade_panel(face, u, y, 0.12, w, h, 'glass')
        facade_panel(face, u, y, 0.14, 0.07, h, 'tealDark')
        facade_panel(face, u, y, 0.14, w, 0.07, 'tealDark')
        facade_box(face, u, y - h / 2 - 0.17, 0.10, w + 0.4, 0.11,
                   0.26, 'cream')
        if not shutters:
            return
        for s in (-1, 1):
            su = u + s * (w / 2 + 0.36)
            facade_box(face, su, y, 0.06, 0.46, h + 0.1, 0.1, 'teal')
            for i in range(5):
                facade_panel(face, su, y - h / 2 + 0.18 + i * (h - 0.3) / 4,
                             0.12, 0.36, 0.045, 'tealDark')

    # ---- base de pedra + caixa do sobrado ----
    B((0, 0.25, 0), (7.6, 0.5, 7.3), 'stone')
    B((0, 0.54, 0), (7.7, 0.14, 7.5), 'stoneDark')
    B((0, 3.15, 0), (6.8, 5.2, 6.2), 'wall', uv_side=uv['wall'])
    # faixa entre andares + pilastras de canto (quina marcada)
    B((0, 3.68, 0), (6.95, 0.18, 6.35), 'cream')
    for sx in (-1, 1):
        for sz in (-1, 1):
            B((sx * 3.32, 3.15, sz * 3.02), (0.34, 5.2, 0.34), 'cream')

    # ---- janelas das fachadas ----
    window('front', -1.75, 4.9)                    # sobrado, frente
    window('right', -0.5, 4.9)
    window('right', -2.0, 2.0, w=0.9, h=1.1)
    window('left', 0.4, 4.9)
    window('left', -1.4, 2.0, w=0.9, h=1.1)
    window('back', -1.7, 4.9)
    window('back', 1.7, 4.9)
    window('back', -1.7, 2.0, w=0.95, h=1.15)
    window('back', 1.7, 2.0, w=0.95, h=1.15)

    # ---- vitrine + toldo listrado (frente, esquerda) ----
    facade_box('front', -1.6, 1.85, 0.05, 3.14, 2.24, 0.16, 'teal')
    facade_panel('front', -1.6, 1.85, 0.14, 2.9, 2.0, 'glass')
    facade_panel('front', -1.6, 1.32, 0.16, 2.9, 0.95, 'glassWarm')
    for mx in (-2.55, -1.6, -0.65):
        facade_panel('front', mx, 1.85, 0.18, 0.09, 2.0, 'tealDark')
    facade_panel('front', -1.6, 2.32, 0.18, 2.9, 0.09, 'tealDark')
    B((-1.6, 0.78, 3.34), (3.35, 0.14, 0.58), 'wood')   # balcão
    for i, (px, pw) in enumerate([(-2.5, 0.42), (-2.05, 0.34),
                                  (-0.85, 0.46)]):       # pacotes
        B((px, 1.02, 3.30), (pw, 0.34, 0.34),
          'parcel' if i % 2 == 0 else 'creamDark')
    # toldo: listras de geometria inclinadas + borda ondulada,
    # como o telhado da barraquinha
    for i in range(8):
        x = -3.16 + i * 0.445
        name = 'teal' if i % 2 == 0 else 'white'
        m.box((x, 3.38, 3.42), (0.455, 0.07, 0.88), uv[name],
              rot=rot_matrix(rx=38), ao_extra=1.0)
        m.cylinder((x, 3.10, 3.71), 0.155, 0.155, 0.445, uv[name],
                   seg=7, rot=rot_matrix(rz=90), ao_extra=0.95)
    for sx in (-3.2, 0.0):  # hastes do toldo
        m.tube([(sx, 2.75, 3.12), (sx, 3.12, 3.68)], [0.035, 0.035],
               uv['tealDark'], seg=6)

    # ---- porta em arco (frente, direita) + degraus ----
    B((1.55, 1.82, 3.16), (1.52, 2.64, 0.18), 'cream')
    m.cylinder((1.55, 3.14, 3.16), 0.76, 0.76, 0.18, uv['cream'],
               seg=10, rot=rot_matrix(rx=90))
    B((1.55, 1.80, 3.24), (1.16, 2.6, 0.14), 'teal')
    m.cylinder((1.55, 3.10, 3.24), 0.58, 0.58, 0.14, uv['teal'],
               seg=10, rot=rot_matrix(rx=90))
    m.cylinder((1.55, 3.10, 3.30), 0.46, 0.46, 0.06, uv['glass'],
               seg=10, rot=rot_matrix(rx=90))          # bandeira
    B((1.55, 2.98, 3.32), (1.16, 0.1, 0.06), 'tealDark')
    for px in (1.28, 1.82):                            # almofadas
        for py in (2.35, 1.25):
            facade_panel('front', px, py, 0.22, 0.38, 0.85, 'tealDark')
            facade_panel('front', px, py, 0.24, 0.28, 0.72, 'teal')
    m.sphere((1.10, 1.78, 3.38), (0.09, 0.09, 0.09), uv['gold'],
             seg=8, rings=5)
    B((1.55, 0.40, 3.44), (1.95, 0.24, 0.6), 'stone')  # degraus
    B((1.55, 0.14, 3.52), (2.25, 0.28, 0.46), 'stoneDark')

    # ---- placa com envelope (sobre a porta) ----
    B((1.45, 4.72, 3.22), (2.9, 1.5, 0.24), 'teal')
    B((1.45, 4.72, 3.36), (2.62, 1.24, 0.1), 'cream')
    for sx in (-1, 1):  # cantos arredondados da placa
        for sy in (-1, 1):
            m.cylinder((1.45 + sx * 1.32, 4.72 + sy * 0.62, 3.22),
                       0.19, 0.19, 0.24, uv['teal'], seg=8,
                       rot=rot_matrix(rx=90))
            m.cylinder((1.45 + sx * 1.18, 4.72 + sy * 0.49, 3.36),
                       0.15, 0.15, 0.1, uv['cream'], seg=8,
                       rot=rot_matrix(rx=90))
    B((1.45, 4.72, 3.44), (1.58, 0.98, 0.08), 'white')  # envelope
    m.panel([(0.68, 5.19, 3.49), (2.22, 5.19, 3.49),
             (1.45, 4.70, 3.49)], uv['creamDark'], (0, 0, 1))
    for s in (-1, 1):  # vincos da aba
        m.box((1.45 + s * 0.385, 4.945, 3.50), (0.92, 0.045, 0.03),
              uv['signLine'], rot=rot_matrix(rz=-s * 32))

    # ---- caixas de correio azuis (lateral direita) ----
    B((3.52, 0.94, 1.55), (0.34, 0.1, 2.75), 'wood')   # prateleira
    for i, cz in enumerate((0.72, 1.55, 2.38)):
        B((3.58, 1.52, cz), (0.36, 1.06, 0.68), 'blue')
        m.cylinder((3.58, 2.05, cz), 0.34, 0.34, 0.36, uv['blueDark'],
                   seg=8, rot=rot_matrix(rz=90))       # tampa curva
        facade_panel('right', cz, 1.86, 0.37, 0.44, 0.07, 'dark')
        facade_panel('right', cz, 1.58, 0.37, 0.3, 0.2, 'white')
        m.sphere((3.79, 1.28, cz), (0.05, 0.05, 0.05), uv['gold'],
                 seg=7, rings=4)

    # ---- faixa creme de buraquinhos sob o beiral ----
    B((0, 6.05, 0), (7.0, 0.62, 6.4), 'cream')

    def hole(face, u, y=6.05, r=0.195):
        """Buraquinho de pombo: aro de madeira + fundo escuro."""
        if face in ('front', 'back'):
            z = 3.2 if face == 'front' else -3.2
            s = 1 if face == 'front' else -1
            m.cylinder((u, y, z + s * 0.03), r, r, 0.1, uv['wood'],
                       seg=8, rot=rot_matrix(rx=90))
            m.cylinder((u, y, z + s * 0.07), r * 0.72, r * 0.72, 0.08,
                       uv['dark'], seg=8, rot=rot_matrix(rx=90))
        else:
            x = 3.5 if face == 'right' else -3.5
            s = 1 if face == 'right' else -1
            m.cylinder((x + s * 0.03, y, u), r, r, 0.1, uv['wood'],
                       seg=8, rot=rot_matrix(rz=90))
            m.cylinder((x + s * 0.07, y, u), r * 0.72, r * 0.72, 0.08,
                       uv['dark'], seg=8, rot=rot_matrix(rz=90))

    for u in (-2.5, -1.5, -0.5, 0.5, 1.5, 2.5):
        hole('front', u)
        hole('back', u)
    for u in (-2.0, -1.0, 0.0, 1.0, 2.0):
        hole('right', u)
        hole('left', u)
    for sx in (-1, 1):  # mãos-francesas sob o beiral
        B((sx * 3.18, 5.98, 3.28), (0.3, 0.62, 0.42), 'woodDark')
        B((sx * 3.18, 5.98, -3.28), (0.3, 0.62, 0.42), 'woodDark')

    # ---- telhado de telhas: saia em 3 faixas com degrau ----
    def frustum(y0, y1, hw0, hd0, hw1, hd1, name):
        quads = [
            ([(-hw0, y0, hd0), (hw0, y0, hd0), (hw1, y1, hd1),
              (-hw1, y1, hd1)], (0, 0.4, 1)),
            ([(hw0, y0, -hd0), (-hw0, y0, -hd0), (-hw1, y1, -hd1),
              (hw1, y1, -hd1)], (0, 0.4, -1)),
            ([(hw0, y0, hd0), (hw0, y0, -hd0), (hw1, y1, -hd1),
              (hw1, y1, hd1)], (1, 0.4, 0)),
            ([(-hw0, y0, -hd0), (-hw0, y0, hd0), (-hw1, y1, hd1),
              (-hw1, y1, -hd1)], (-1, 0.4, 0)),
        ]
        for pts, out in quads:
            m.quad(pts, [uv[name]] * 4, out,
                   [m.ao_at(p, 1.0) for p in pts])

    B((0, 6.38, 0), (7.7, 0.14, 7.5), 'terraDark')     # beiral
    frustum(6.42, 6.72, 3.82, 3.72, 3.66, 3.56, 'terra')
    frustum(6.72, 7.00, 3.70, 3.60, 3.56, 3.46, 'terraLight')
    frustum(7.00, 7.26, 3.60, 3.50, 3.48, 3.38, 'terra')
    # nervuras das telhas (frente/fundos/laterais)
    for i in range(13):
        u = -3.0 + i * 0.5
        for s in (1, -1):
            m.panel([(u - 0.05, 6.44, s * 3.75), (u + 0.05, 6.44, s * 3.75),
                     (u + 0.05, 7.24, s * 3.42), (u - 0.05, 7.24, s * 3.42)],
                    uv['terraDark'], (0, 0.4, s))
    for i in range(11):
        u = -2.5 + i * 0.5
        for s in (1, -1):
            m.panel([(s * 3.85, 6.44, u - 0.05), (s * 3.85, 6.44, u + 0.05),
                     (s * 3.52, 7.24, u + 0.05), (s * 3.52, 7.24, u - 0.05)],
                    uv['terraDark'], (s, 0.4, 0))
    for sx in (-1, 1):  # espigões dos cantos
        for sz in (-1, 1):
            m.tube([(sx * 3.80, 6.44, sz * 3.70),
                    (sx * 3.50, 7.24, sz * 3.40)],
                   [0.09, 0.08], uv['terraDark'], seg=6)

    # ---- platibanda + terraço pousável com mureta ----
    B((0, 7.24, 0), (7.25, 0.16, 7.05), 'cream')
    B((0, 7.56, 0), (7.1, 0.68, 6.9), 'terra')
    B((0, 7.84, 0), (6.55, 0.12, 6.35), 'terraLight')  # laje 7,9
    for sz in (-1, 1):  # mureta
        B((0, 8.08, sz * 3.32), (7.1, 0.36, 0.26), 'terraDark')
        B((0, 8.29, sz * 3.32), (7.2, 0.08, 0.36), 'cream')
    for sx in (-1, 1):
        B((sx * 3.42, 8.08, 0), (0.26, 0.36, 6.4), 'terraDark')
        B((sx * 3.42, 8.29, 0), (0.36, 0.08, 6.5), 'cream')

    # ---- pombal de madeira no terraço (fundos, esquerda) ----
    px, pz = -2.05, -1.95
    B((px, 8.52, pz), (2.1, 1.24, 1.7), 'wood')
    for sx in (-1, 1):
        for sz in (-1, 1):
            B((px + sx * 1.0, 8.52, pz + sz * 0.8), (0.16, 1.24, 0.16),
              'woodDark')
    B((px, 7.96, pz), (2.3, 0.12, 1.9), 'woodDark')    # base
    for hx in (px - 0.62, px, px + 0.62):              # bocas frontais
        m.cylinder((hx, 8.72, pz + 0.87), 0.19, 0.19, 0.1, uv['woodDark'],
                   seg=8, rot=rot_matrix(rx=90))
        m.cylinder((hx, 8.72, pz + 0.92), 0.14, 0.14, 0.08, uv['dark'],
                   seg=8, rot=rot_matrix(rx=90))
        m.cylinder((hx, 8.42, pz + 1.02), 0.035, 0.035, 0.34,
                   uv['woodDark'], seg=6, rot=rot_matrix(rx=90))
    for hz in (pz - 0.4, pz + 0.4):                    # bocas laterais
        m.cylinder((px - 1.07, 8.72, hz), 0.19, 0.19, 0.1,
                   uv['woodDark'], seg=8, rot=rot_matrix(rz=90))
        m.cylinder((px - 1.12, 8.72, hz), 0.14, 0.14, 0.08, uv['dark'],
                   seg=8, rot=rot_matrix(rz=90))
    # telhadinho de duas águas (topo 9,61)
    for s in (-1, 1):
        m.box((px, 9.36, pz + s * 0.44), (2.45, 0.1, 1.18),
              uv['woodDark'], rot=rot_matrix(rx=s * 30))
        m.panel([(px + s * 1.05, 9.14, pz - 0.85),
                 (px + s * 1.05, 9.14, pz + 0.85),
                 (px + s * 1.05, 9.58, pz)], uv['wood'], (s, 0, 0))
    B((px, 9.60, pz), (2.5, 0.09, 0.18), 'terraDark')  # cumeeira

    metrics = static_glb(
        ASSETS / 'correio.glb', 'correio', m, atlas,
        extras={'build': 71,
                'origem': 'construído por peças retas (pipeline do '
                          'prédio/barraca): atlas de paleta + AO',
                'antesTri': 10000, 'alturaM': 9.61})
    metrics['beforeTris'] = 10000
    metrics['beforeChars'] = 0
    metrics['budget'] = 4500
    metrics['uniqueTris'] = metrics['tris']
    metrics['uniquePrimitives'] = 1
    print('correio', metrics)
    return metrics


VERDE_AZUL = (18, 130, 145)  # borda/listras da carta


# ---------- carta / envelope ----------
def _rounded_box(w, h, d, r, seg=3):
    """Caixa fofinha (envelope) centrada na origem, frente +z."""
    verts, faces = [], []

    def add_grid(axis, sign):
        # grade no plano perpendicular a `axis`, empurrada pra fora
        others = [i for i in range(3) if i != axis]
        sizes = [w, h, d]
        base = len(verts)
        n = seg * 2 + 1
        for j in range(n):
            for i in range(n):
                p = [0.0, 0.0, 0.0]
                for k, ax in enumerate(others):
                    t = i / (n - 1) if k == 0 else j / (n - 1)
                    p[ax] = (t - 0.5) * (sizes[ax] - 2 * r)
                p[axis] = sign * (sizes[axis] / 2 - r)
                # empurra o canto arredondado pra fora da esfera
                q = np.array(p)
                core = np.clip(q, [-w / 2 + r, -h / 2 + r, -d / 2 + r],
                               [w / 2 - r, h / 2 - r, d / 2 - r])
                delta = q - core
                ln = np.linalg.norm(delta)
                if ln > 1e-9:
                    q = core + delta / ln * r
                verts.append(tuple(q))
        for j in range(n - 1):
            for i in range(n - 1):
                a = base + j * n + i
                b, c, e = a + 1, a + n, a + n + 1
                tris = [(a, b, e), (a, e, c)] if sign > 0 else \
                    [(a, e, b), (a, c, e)]
                if axis == 1:
                    tris = [(t[0], t[2], t[1]) for t in tris]
                faces.extend(tris)

    for axis in range(3):
        for sign in (1, -1):
            add_grid(axis, sign)
    return np.array(verts), np.array(faces)


def _disc(center, radius, thick, seg=18):
    """Lacre: disco achatado virado pra +z."""
    verts, faces = [], []
    cx, cy, cz = center
    for zz in (cz, cz + thick):
        verts.append((cx, cy, zz))
        for i in range(seg):
            a = i / seg * 2 * math.pi
            rr = radius * (1 + 0.06 * math.sin(a * 5))
            verts.append((cx + rr * math.cos(a), cy + rr * math.sin(a), zz))
    ring = seg + 1
    for i in range(seg):
        j = (i + 1) % seg
        faces.append((ring, ring + 1 + i, ring + 1 + j))      # frente
        faces.append((0, 1 + j, 1 + i))                        # trás
        faces.append((1 + i, ring + 1 + i, ring + 1 + j))      # borda
        faces.append((1 + i, ring + 1 + j, 1 + j))
    return np.array(verts), np.array(faces)


def _torus(center, radius, tube, seg=24, ring_seg=8, tilt=0.5):
    """Barbante: argola inclinada sobre o envelope."""
    verts, faces = [], []
    for i in range(seg):
        a = i / seg * 2 * math.pi
        c = np.array([center[0] + radius * math.cos(a),
                      center[1] + radius * math.sin(a) * math.cos(tilt),
                      center[2] + radius * math.sin(a) * math.sin(tilt)])
        for j in range(ring_seg):
            b = j / ring_seg * 2 * math.pi
            off = np.array([math.cos(a) * math.cos(b),
                            math.sin(a) * math.cos(b), math.sin(b)]) * tube
            verts.append(tuple(c + off))
    for i in range(seg):
        for j in range(ring_seg):
            a = i * ring_seg + j
            b = ((i + 1) % seg) * ring_seg + j
            c = ((i + 1) % seg) * ring_seg + (j + 1) % ring_seg
            e = i * ring_seg + (j + 1) % ring_seg
            faces.extend([(a, b, c), (a, c, e)])
    return np.array(verts), np.array(faces)


def carta_color(pos, nrm, part):
    x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]
    out = np.zeros(pos.shape, dtype=np.uint8)
    out[:] = (250, 238, 214)                       # papel creme
    front = nrm[..., 2] > 0.4
    # borda verde-azulada + listras de carta aérea nas beiradas
    edge = (np.abs(x) > 0.145) | (np.abs(y) > 0.095)
    stripe = (np.floor((x + y + 0.4) / 0.035) % 2 == 0)
    out[edge & stripe] = (232, 84, 64)
    out[edge & ~stripe] = VERDE_AZUL
    border = front & ((np.abs(np.abs(x) - 0.138) < 0.006)
                      | (np.abs(np.abs(y) - 0.088) < 0.006))
    out[border] = VERDE_AZUL
    # aba do envelope (V da frente) e vincos laterais
    flap_line = front & (np.abs(y - (0.105 - 0.62 * np.abs(x))) < 0.007) \
        & (y > -0.02)
    out[flap_line] = (214, 190, 152)
    crease = front & (np.abs(np.abs(x) * 0.62 + y + 0.105) < 0.006) \
        & (y < 0.0)
    out[crease] = (226, 205, 168)
    if part == 1:      # lacre
        out[:] = (226, 62, 48)
        out[np.hypot(x, y + 0.01) < 0.026] = (240, 84, 64)
    if part == 2:      # barbante
        out[:] = (150, 104, 62)
    return out


def build_carta():
    body_v, body_f = _rounded_box(0.34, 0.24, 0.055, 0.024, seg=4)
    seal_v, seal_f = _disc((0.0, -0.01, 0.024), 0.042, 0.014)
    string_v, string_f = _torus((0.07, 0.03, 0.045), 0.085, 0.006)
    verts = np.vstack([body_v, seal_v, string_v])
    faces, parts = [], []
    offset = 0
    for fv, part in ((body_f, 0), (seal_f, 1), (string_f, 2)):
        faces.append(fv + offset)
        parts.extend([part] * len(fv))
        offset += len(body_v) if part == 0 else len(seal_v)
    faces = np.vstack(faces)
    parts = np.array(parts)
    normals = vertex_normals(verts, faces)
    texture, corner_uv = bake_texture(
        verts, faces, normals, carta_color, tile=256, parts=parts,
        background=(250, 238, 214))
    ao = np.full(len(verts), 0.96)
    metrics = write_glb(
        ASSETS / 'carta.glb', 'carta', verts, faces, corner_uv,
        texture, ao,
        {'build': 68, 'origem': 'construída da referência + textura assada',
         'tamanhoM': [0.34, 0.24, 0.055]})
    metrics['beforeTris'] = 0
    metrics['beforeChars'] = 0
    metrics['budget'] = 1300
    print('carta', metrics)
    return metrics


def update_metrics(entries):
    """Atualiza só as entradas novas em assetMetrics.ts."""
    path = ROOT / 'src' / 'assets' / 'assetMetrics.ts'
    text = path.read_text()
    head, rest = text.split('= {', 1)
    body = rest.rsplit('};', 1)[0]
    data = json.loads('{' + body + '}')
    data.update(entries)
    path.write_text(
        head + '= ' + json.dumps(data, indent=2, ensure_ascii=False)
        + ';\n')
    print('assetMetrics atualizado:', ', '.join(entries))


if __name__ == '__main__':
    update_metrics({'correio': build_correio(), 'carta': build_carta()})
