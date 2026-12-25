#!/usr/bin/env python3
"""Piloto de pipeline profissional no CARRO (build 29).

Rota de modelagem (build 27, forma refeita após o "é um cubo" da
build 26): loft único de seções transversais arredondadas ao longo
do comprimento — capô inclinado, para-brisa, teto curvo e tampa
hatch íngreme na mesma superfície contínua, laterais com ombro/
tumblehome, caixas de roda recortadas de verdade e vidros/faróis
como patches que acompanham a curvatura. Fiel à referência
(carro-referencia-34.png: hatch compacto vermelho vivo, vidros
escuros, faróis claros, calota branca) e às medidas do carro
atual (4,30 m, teto ~1,56 m, rodas em z=±1,34, raio 0,34). Nada
de decimação do Hunyuan: cada faixa, janela e farol é geometria
ou região de textura nítida.

Pipeline provado aqui:
- UV + atlas de paleta 256x256 compartilhado, 1 material.
  Linha 0 = 8 cores de carroceria, linha 1 = tons escuros das
  mesmas cores (mesma coluna), resto = cores fixas e regiões de
  detalhe (farol, placa, grade, calota, lanterna, gradiente de
  vidro). Variante de cor = deslocar o U dos vértices de pintura
  pra outra coluna do atlas, sem novo modelo/material.
- AO assado em COLOR_0 (escurece saia, caixas de roda, base).
- Saída .glb real (asset separado do bundle), geometria
  quantizada (KHR_mesh_quantization: posição int16 em mm,
  normal int8, UV uint16, cor uint8). Meshopt/Draco não estão
  disponíveis no ambiente (sem rede/pacote), então o GLB sai
  limpo e quantizado; a compressão fica pra migração completa.
- Rodas como nós separados (mesma malha), girando no debug.

Build 29: retrovisores refeitos (o elipsoide alongado da build 27
lia como orelha espetada) — carcaça em loft de anéis arredondados
larga e baixa (17,6 × 11,6 cm, frente afunilada), base triangular
preta na coluna A, haste curta na altura da cintura dos vidros e
espelho claro com moldura preta voltado pra trás, simétrico e com
a cor da carroceria acompanhando a variante do atlas.

Saídas: assets/carro-piloto.glb, src/debug/carPilotMetrics.ts,
referencias/carro-piloto-atlas.png. Uso: python3 tools/car-pilot/build_car.py
"""
import json
import math
import struct
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]

# ---------------------------------------------------------------- atlas
ATLAS = 256
CELL = 32
# Cores de carroceria: a primeira é o vermelho vivo da referência
# (0xe83224, o da paleta build 24); as outras são as CAR_COLORS do jogo.
BODY_COLORS = [0xE83224, 0xE8E4DA, 0x4A6FA5, 0xD9A441,
               0x3F8F83, 0x707880, 0x2B2E33, 0xC97B4A]
FIXED = {  # linha 2 do atlas
    'glass': (0, 0x1F2C3D), 'glassLight': (1, 0x3D5A78),
    'trim': (2, 0x26292E), 'tire': (3, 0x1E2023),
    'hub': (4, 0xC7CCD1), 'hubDark': (5, 0x8A929C),
    'tail': (6, 0xB01E28), 'amber': (7, 0xE8862E),
}
# Regiões de detalhe (x0, y0, x1, y1) em pixels do atlas.
REGIONS = {
    'headlight': (0, 96, 64, 128),
    'plate': (64, 96, 128, 128),
    'grille': (128, 96, 192, 128),
    'hubcap': (192, 96, 256, 160),
    'taillight': (0, 128, 64, 160),
    'glassGrad': (64, 128, 96, 192),
    'mirror': (96, 128, 160, 160),
}


def shade(hexcolor, f):
    r = min(255, round(((hexcolor >> 16) & 255) * f))
    g = min(255, round(((hexcolor >> 8) & 255) * f))
    b = min(255, round((hexcolor & 255) * f))
    return (r << 16) | (g << 8) | b


def rgb(hexcolor):
    return ((hexcolor >> 16) & 255, (hexcolor >> 8) & 255, hexcolor & 255)


def cell_uv(col, row):
    """UV do centro da célula (cor sólida, sem sangrar no mip)."""
    return ((col + 0.5) * CELL / ATLAS, (row + 0.5) * CELL / ATLAS)


def region_uv(name, u, v):
    x0, y0, x1, y1 = REGIONS[name]
    return ((x0 + u * (x1 - x0)) / ATLAS, (y0 + v * (y1 - y0)) / ATLAS)


def build_atlas():
    img = Image.new('RGB', (ATLAS, ATLAS), (40, 44, 50))
    d = ImageDraw.Draw(img)
    for col, color in enumerate(BODY_COLORS):
        d.rectangle([col * CELL, 0, (col + 1) * CELL - 1, CELL - 1],
                    fill=rgb(color))
        d.rectangle([col * CELL, CELL, (col + 1) * CELL - 1, 2 * CELL - 1],
                    fill=rgb(shade(color, 0.76)))
    for col, color in FIXED.values():
        d.rectangle([col * CELL, 2 * CELL, (col + 1) * CELL - 1, 3 * CELL - 1],
                    fill=rgb(color))
    font_path = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
    try:
        font_plate = ImageFont.truetype(font_path, 13)
        font_small = ImageFont.truetype(font_path, 8)
    except OSError:
        font_plate = font_small = ImageFont.load_default()

    # Farol: lente clara com dois refletores e filete âmbar.
    x0, y0, x1, y1 = REGIONS['headlight']
    d.rectangle([x0, y0, x1 - 1, y1 - 1], fill=(196, 222, 238))
    for yy in range(y0, y1):
        k = (yy - y0) / (y1 - y0)
        d.line([x0, yy, x1 - 1, yy],
               fill=(int(225 - 60 * k), int(240 - 45 * k), int(250 - 30 * k)))
    for cx, r in [(x0 + 20, 10), (x0 + 45, 8)]:
        d.ellipse([cx - r, y0 + 16 - r, cx + r, y0 + 16 + r],
                  fill=(240, 248, 252), outline=(120, 155, 180), width=2)
        d.ellipse([cx - 3, y0 + 13, cx + 3, y0 + 19], fill=(150, 185, 210))
    d.rectangle([x0, y1 - 6, x1 - 1, y1 - 1], fill=rgb(0xE8862E))
    d.rectangle([x0, y0, x1 - 1, y1 - 1], outline=(90, 110, 130), width=2)

    # Placa Mercosul: faixa azul, texto nítido.
    x0, y0, x1, y1 = REGIONS['plate']
    d.rectangle([x0, y0, x1 - 1, y1 - 1], fill=(245, 246, 248))
    d.rectangle([x0, y0, x1 - 1, y0 + 8], fill=(20, 70, 160))
    d.text(((x0 + x1) / 2, y0 + 4), 'BRASIL', font=font_small,
           fill=(255, 255, 255), anchor='mm')
    d.text(((x0 + x1) / 2, y0 + 20), 'VOO·2026', font=font_plate,
           fill=(25, 28, 34), anchor='mm')
    d.rectangle([x0, y0, x1 - 1, y1 - 1], outline=(60, 64, 72), width=2)

    # Grade: ripas horizontais escuras com filete cromado.
    x0, y0, x1, y1 = REGIONS['grille']
    d.rectangle([x0, y0, x1 - 1, y1 - 1], fill=(24, 26, 30))
    for i in range(3):
        yy = y0 + 6 + i * 9
        d.rectangle([x0 + 3, yy, x1 - 4, yy + 4], fill=(52, 56, 64))
    d.rectangle([x0, y0, x1 - 1, y0 + 2], fill=(190, 198, 206))

    # Calota: disco claro, 5 raios, miolo e porcas.
    x0, y0, x1, y1 = REGIONS['hubcap']
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    d.rectangle([x0, y0, x1 - 1, y1 - 1], fill=rgb(0x1E2023))
    d.ellipse([cx - 30, cy - 30, cx + 30, cy + 30], fill=(226, 230, 234),
              outline=(150, 158, 166), width=2)
    for i in range(5):
        a = -math.pi / 2 + i * 2 * math.pi / 5
        px, py = cx + 19 * math.cos(a), cy + 19 * math.sin(a)
        d.ellipse([px - 8, py - 8, px + 8, py + 8], fill=(176, 184, 192))
        d.ellipse([px - 3, py - 3, px + 3, py + 3], fill=(110, 118, 128))
    d.ellipse([cx - 8, cy - 8, cx + 8, cy + 8], fill=(240, 243, 246),
              outline=(150, 158, 166), width=1)

    # Lanterna: segmentos vermelhos com ré clara.
    x0, y0, x1, y1 = REGIONS['taillight']
    d.rectangle([x0, y0, x1 - 1, y1 - 1], fill=(150, 22, 30))
    for i in range(3):
        xx = x0 + 4 + i * 20
        d.rectangle([xx, y0 + 4, xx + 15, y1 - 12], fill=(205, 38, 48))
    d.rectangle([x0 + 4, y1 - 9, x1 - 5, y1 - 4], fill=(235, 238, 240))
    d.rectangle([x0, y0, x1 - 1, y1 - 1], outline=(90, 14, 20), width=2)

    # Gradiente de vidro (claro em cima, escuro embaixo).
    x0, y0, x1, y1 = REGIONS['glassGrad']
    top, bot = (86, 116, 145), (26, 38, 54)
    for yy in range(y0, y1):
        k = (yy - y0) / (y1 - y0)
        d.line([x0, yy, x1 - 1, yy],
               fill=tuple(int(top[c] + (bot[c] - top[c]) * k) for c in range(3)))
    d.rectangle([x0, y0, x1 - 1, y1 - 1], outline=(18, 24, 32), width=3)

    # Espelho do retrovisor: prata-azulado claro com brilho diagonal
    # (face clara voltada pra trás, build 29).
    x0, y0, x1, y1 = REGIONS['mirror']
    top, bot = (214, 232, 242), (138, 168, 194)
    for yy in range(y0, y1):
        k = (yy - y0) / (y1 - y0)
        d.line([x0, yy, x1 - 1, yy],
               fill=tuple(int(top[c] + (bot[c] - top[c]) * k) for c in range(3)))
    for i in range(14):  # faixa de brilho
        xx = x0 + 10 + i
        d.line([xx, y1 - 1, xx + 22, y0], fill=(238, 247, 252))
    d.rectangle([x0, y0, x1 - 1, y1 - 1], outline=(52, 66, 80), width=2)
    return img


# ---------------------------------------------------------------- geometria
WHEEL_Z = 1.34
WHEEL_Y = 0.355
WHEEL_R = 0.34


def ao_at(p, extra=1.0):
    """AO assado: escurece parte baixa e caixas de roda."""
    x, y, z = p
    k = 0.70 + 0.30 * max(0.0, min(1.0, (y - 0.15) / 0.45))
    for wz in (-WHEEL_Z, WHEEL_Z):
        dist = math.hypot(y - WHEEL_Y, z - wz)
        if dist < 0.55 and abs(x) > 0.5:
            k *= 0.62 + 0.38 * dist / 0.55
    return max(0.35, min(1.0, k * extra))


class Mesh:
    """Acumula triângulos (pos, uv, ao) e fecha com normais de quina."""

    def __init__(self):
        self.tris = []

    def tri(self, pts, uvs, aos=None):
        if aos is None:
            aos = [ao_at(p) for p in pts]
        self.tris.append((pts, uvs, aos))

    def quad(self, pts, uvs, outward=None, aos=None):
        # pts em ordem ao redor; corrige o sentido pela normal desejada.
        if outward is not None:
            n = face_normal(pts[0], pts[1], pts[2])
            if sum(n[i] * outward[i] for i in range(3)) < 0:
                pts = [pts[0], pts[3], pts[2], pts[1]]
                uvs = [uvs[0], uvs[3], uvs[2], uvs[1]]
                if aos:
                    aos = [aos[0], aos[3], aos[2], aos[1]]
        self.tri([pts[0], pts[1], pts[2]], [uvs[0], uvs[1], uvs[2]],
                 None if aos is None else aos[:3])
        self.tri([pts[0], pts[2], pts[3]], [uvs[0], uvs[2], uvs[3]],
                 None if aos is None else [aos[0], aos[2], aos[3]])

    def panel(self, pts, cell, outward, aos=None):
        """Polígono plano (fan) numa cor sólida do atlas."""
        uv = cell_uv(*cell)
        n = face_normal(pts[0], pts[1], pts[2])
        if sum(n[i] * outward[i] for i in range(3)) < 0:
            pts = pts[::-1]
            if aos:
                aos = aos[::-1]
        for i in range(1, len(pts) - 1):
            idx = [0, i, i + 1]
            self.tri([pts[j] for j in idx], [uv] * 3,
                     None if aos is None else [aos[j] for j in idx])

    def box(self, center, size, cell, rot=None, ao_extra=1.0):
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
            ((1, 0, 0), [(1, -1, -1), (1, -1, 1), (1, 1, 1), (1, 1, -1)]),
            ((-1, 0, 0), [(-1, -1, 1), (-1, -1, -1), (-1, 1, -1), (-1, 1, 1)]),
            ((0, 1, 0), [(-1, 1, -1), (1, 1, -1), (1, 1, 1), (-1, 1, 1)]),
            ((0, -1, 0), [(-1, -1, 1), (1, -1, 1), (1, -1, -1), (-1, -1, -1)]),
            ((0, 0, 1), [(-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)]),
            ((0, 0, -1), [(1, -1, -1), (-1, -1, -1), (-1, 1, -1), (1, 1, -1)]),
        ]
        uv = cell_uv(*cell)
        for outward, keys in faces:
            pts = [corners[k] for k in keys]
            self.quad(pts, [uv] * 4, outward,
                      [ao_at(p, ao_extra) for p in pts])

    def finish(self):
        """Deduplica cantos; normal = média das faces do mesmo lado
        da quina (>55° quebra, igual ao pipeline atual)."""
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
        crease = math.cos(math.radians(55))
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


def pos_key(p):
    return tuple(round(v, 4) for v in p)


def face_normal(a, b, c):
    ux, uy, uz = (b[i] - a[i] for i in range(3))
    vx, vy, vz = (c[i] - a[i] for i in range(3))
    n = (uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
    length = math.hypot(*n) or 1.0
    return tuple(v / length for v in n)


def rot_x(deg):
    a = math.radians(deg)
    return lambda p: [p[0], p[1] * math.cos(a) - p[2] * math.sin(a),
                      p[1] * math.sin(a) + p[2] * math.cos(a)]


def rot_z(deg):
    a = math.radians(deg)
    return lambda p: [p[0] * math.cos(a) - p[1] * math.sin(a),
                      p[0] * math.sin(a) + p[1] * math.cos(a), p[2]]


# Células usadas na construção (coluna 0 = vermelho; variante desloca o U).
BODY = (0, 0)
BODY_DARK = (0, 1)
GLASS = (FIXED['glass'][0], 2)
GLASS_LIGHT = (FIXED['glassLight'][0], 2)
TRIM = (FIXED['trim'][0], 2)
TIRE = (FIXED['tire'][0], 2)
TAIL = (FIXED['tail'][0], 2)
AMBER = (FIXED['amber'][0], 2)


# ---------------------------------------------------------------- forma
# Build 27: a forma da build 26 foi rejeitada ("é um cubo": sedã de
# laterais planas, teto chato, traseira vertical). A malha nova é um
# LOFT ÚNICO de seções transversais arredondadas ao longo do
# comprimento: capô inclinado, para-brisa, teto curvo e tampa hatch
# são a mesma superfície contínua (a altura/largura do topo de cada
# estação desenha a silhueta), as laterais têm ombro e tumblehome, e
# as caixas de roda são recortadas de verdade (os vértices dentro do
# círculo da roda afundam pra dentro, formando a caixa; o arco
# pintado por cima é o friso da caixa). Vidros/faróis são patches
# que acompanham a curvatura do loft, deslocados ~1,4 cm pra fora.
# Estações de controle: (z, meia-largura, yBaixo, yOmbro, yTopo,
# meia-largura do topo). Frente em +z.
STATIONS = [
    (2.16, .780, .360, .620, .760, .580),
    (2.10, .890, .270, .680, .830, .720),
    (2.00, .945, .225, .750, .890, .790),
    (1.86, .970, .210, .810, .935, .830),
    (1.68, .980, .210, .850, .965, .850),
    (1.48, .980, .210, .875, .990, .855),
    (1.30, .975, .210, .895, 1.010, .850),
    (1.12, .965, .210, .925, 1.090, .825),
    (0.94, .955, .210, .955, 1.220, .790),
    (0.76, .950, .210, .980, 1.350, .750),
    (0.58, .950, .210, .995, 1.455, .720),
    (0.42, .950, .210, 1.005, 1.515, .705),
    (0.20, .950, .210, 1.010, 1.545, .695),
    (-0.10, .950, .210, 1.015, 1.560, .690),
    (-0.45, .955, .210, 1.015, 1.565, .690),
    (-0.80, .965, .210, 1.010, 1.560, .695),
    (-1.05, .975, .210, 1.005, 1.555, .705),
    (-1.22, .985, .210, 1.000, 1.530, .720),
    (-1.38, .985, .210, .990, 1.460, .745),
    (-1.54, .985, .215, .975, 1.345, .775),
    (-1.70, .980, .225, .955, 1.210, .805),
    (-1.85, .970, .245, .925, 1.060, .825),
    (-1.98, .950, .275, .885, 0.985, .815),
    (-2.08, .920, .310, .845, 0.940, .785),
    (-2.16, .850, .375, .785, 0.905, .720),
]


def _catmull(p0, p1, p2, p3, t):
    t2, t3 = t * t, t * t * t
    return 0.5 * ((2 * p1) + (-p0 + p2) * t +
                  (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
                  (-p0 + 3 * p1 - 3 * p2 + p3) * t3)


def station_at(z):
    """Estação interpolada (Catmull-Rom entre controles)."""
    st = STATIONS
    if z >= st[0][0]:
        return st[0]
    if z <= st[-1][0]:
        return st[-1]
    i = 0
    while st[i + 1][0] > z:
        i += 1
    t = (st[i][0] - z) / (st[i][0] - st[i + 1][0])
    a = st[max(0, i - 1)]
    b, c = st[i], st[i + 1]
    d = st[min(len(st) - 1, i + 2)]
    vals = [_catmull(a[k], b[k], c[k], d[k], t) for k in range(1, 6)]
    # Sem overshoot: largura/topo dentro do envelope dos controles.
    vals[0] = max(0.5, min(0.995, vals[0]))
    vals[4] = max(0.4, min(vals[0] - 0.05, vals[4]))
    return (z, *vals)


def half_profile(st):
    """Meia-seção arredondada (x, y) do centro do topo ao centro do
    assoalho: coroa, ombro/tumblehome, lateral com tuck, saia."""
    _z, w, yb, belt, yt, tw = st
    c = yt - belt
    return [
        (0.0, yt),
        (0.50 * tw, yt - 0.012),
        (0.84 * tw, yt - 0.040 - 0.040 * c),
        (tw + 0.18 * (w - tw), yt - 0.060 - 0.080 * c),
        (tw + 0.62 * (w - tw), belt + 0.30 * c),
        (w, belt - 0.020),
        (0.998 * w, belt - 0.160),
        (0.985 * w, (belt + yb) / 2),
        (0.960 * w, yb + 0.170),
        (0.905 * w, yb + 0.055),
        (0.760 * w, yb + 0.005),
        (0.420 * w, yb - 0.015),
        (0.0, yb - 0.025),
    ]


def profile_at(st, s):
    """Ponto da meia-seção em s ∈ [0, 12] (Catmull-Rom nos pontos)."""
    pts = half_profile(st)
    s = max(0.0, min(12.0, s))
    i = min(11, int(s))
    t = s - i
    a = pts[max(0, i - 1)]
    b, c = pts[i], pts[i + 1]
    d = pts[min(12, i + 2)]
    return (_catmull(a[0], b[0], c[0], d[0], t),
            _catmull(a[1], b[1], c[1], d[1], t))


def surface_point(z, s, side, offset=0.0, dz=0.0):
    """Ponto do loft (s da meia-seção) deslocado pra fora."""
    st = station_at(z)
    x, y = profile_at(st, s)
    if offset:
        dx, dy = x, y - 0.62
        length = math.hypot(dx, dy) or 1.0
        x += offset * dx / length
        y += offset * dy / length
    return (side * x, y, z + dz)


def side_x(z, y):
    """x da lateral do loft numa altura y (pra patches de porta)."""
    pts = half_profile(station_at(z))
    for i in range(len(pts) - 1):
        (x0, y0), (x1, y1) = pts[i], pts[i + 1]
        if y1 <= y <= y0:
            t = 0.0 if y0 == y1 else (y - y0) / (y1 - y0)
            return x0 + t * (x1 - x0)
    return pts[-1][0] if y < pts[-1][1] else pts[0][0]


def grid_patch(m, rows, uvs, outward, aos=None):
    """Grade de pontos (linhas × colunas) como quads orientados."""
    for r in range(len(rows) - 1):
        for c in range(len(rows[0]) - 1):
            pts = [rows[r][c], rows[r][c + 1],
                   rows[r + 1][c + 1], rows[r + 1][c]]
            puv = [uvs[r][c], uvs[r][c + 1],
                   uvs[r + 1][c + 1], uvs[r + 1][c]]
            pao = None
            if aos is not None:
                pao = [aos[r][c], aos[r][c + 1],
                       aos[r + 1][c + 1], aos[r + 1][c]]
            m.quad(pts, puv, outward, pao)


def ellipsoid(m, center, radii, cell, rot_deg=0.0, seg=8, rings=5):
    """Elipsoide low-poly (retrovisor, antena) — nada de caixa."""
    cx, cy, cz = center
    rx, ry, rz = radii
    rot = rot_x(rot_deg) if rot_deg else (lambda p: p)
    uv = cell_uv(*cell)
    rows = []
    for ri in range(rings + 1):
        phi = -math.pi / 2 + math.pi * ri / rings
        row = []
        for si in range(seg):
            theta = 2 * math.pi * si / seg
            p = rot([rx * math.cos(phi) * math.cos(theta),
                     ry * math.sin(phi),
                     rz * math.cos(phi) * math.sin(theta)])
            row.append((cx + p[0], cy + p[1], cz + p[2]))
        rows.append(row)
    for ri in range(rings):
        for si in range(seg):
            sj = (si + 1) % seg
            pts = [rows[ri][si], rows[ri][sj],
                   rows[ri + 1][sj], rows[ri + 1][si]]
            outward = tuple(pts[0][k] - center[k] for k in range(3))
            m.quad(pts, [uv] * 4, outward)


def _spow(v, e=0.68):
    """Potência com sinal: superelipse (retângulo arredondado)."""
    return math.copysign(abs(v) ** e, v)


def build_mirror(m, side):
    """Retrovisor externo (build 29), fiel à referência: base
    triangular preta no canto da porta/coluna A, haste curta na
    altura da cintura dos vidros e carcaça pintada larga e baixa
    (loft de anéis arredondados, frente afunilada, ponta externa
    levemente caída), com moldura preta e espelho claro atrás.
    A carcaça usa a célula BODY: acompanha a variante do atlas."""
    uv_body, uv_trim = cell_uv(*BODY), cell_uv(*TRIM)
    # Base triangular (vela) abraçando a lateral na coluna A.
    sail = [(0.985, 0.940), (0.870, 0.952), (0.882, 1.032), (0.955, 1.022)]
    inner = [(side * (side_x(z, y) - 0.030), y, z) for z, y in sail]
    outer = [(side * (side_x(z, y) + 0.014), y, z) for z, y in sail]
    m.panel(outer, TRIM, (side, 0, 0), [0.82] * 4)
    cz_c = sum(z for z, _y in sail) / 4
    cy_c = sum(y for _z, y in sail) / 4
    for i in range(4):
        j = (i + 1) % 4
        mz = (sail[i][0] + sail[j][0]) / 2 - cz_c
        my = (sail[i][1] + sail[j][1]) / 2 - cy_c
        m.quad([inner[i], inner[j], outer[j], outer[i]], [uv_trim] * 4,
               (0, my, mz), [0.82] * 4)
    # Haste curta: loft afunilado da base até dentro da carcaça.
    arm_cy, arm_cz, seg = 1.008, 0.940, 6
    arm_rings = []
    for x_abs, half_h, half_d in [(0.905, 0.024, 0.034),
                                  (0.955, 0.021, 0.030),
                                  (0.995, 0.019, 0.027)]:
        ring = []
        for si in range(seg):
            th = 2 * math.pi * si / seg
            ring.append((side * x_abs,
                         arm_cy + half_h * _spow(math.sin(th)),
                         arm_cz + half_d * _spow(math.cos(th))))
        arm_rings.append(ring)
    for ri in range(len(arm_rings) - 1):
        for si in range(seg):
            sj = (si + 1) % seg
            pts = [arm_rings[ri][si], arm_rings[ri][sj],
                   arm_rings[ri + 1][sj], arm_rings[ri + 1][si]]
            cen = tuple(sum(q[k] for q in pts) / 4 for k in range(3))
            m.quad(pts, [uv_trim] * 4, (0, cen[1] - arm_cy, cen[2] - arm_cz),
                   [0.85] * 4)
    # Carcaça: anéis superelípticos ao longo de z (frente afunilada,
    # traseira quase plana pra receber o espelho).
    cx, cy, cz = 1.048, 1.028, 0.922
    hx, hy, seg = 0.088, 0.058, 10
    # (dz, escala x, escala y, queda do centro: frente mais baixa)
    rings_def = [(0.056, 0.50, 0.58, -0.010), (0.040, 0.86, 0.88, -0.006),
                 (0.002, 1.00, 1.00, 0.0), (-0.046, 0.91, 0.89, 0.002)]

    def ring_pt(dz, sx, sy, si, dy=0.0):
        th = 2 * math.pi * si / seg
        c, s = math.cos(th), math.sin(th)
        xl = hx * sx * _spow(c)
        # Expoente menor no y: topo/base mais planos, cantos redondos.
        yl = hy * sy * _spow(s, 0.55) * (1 - 0.10 * max(0.0, c)) \
            - 0.007 * max(0.0, c) * sy
        return (side * (cx + xl), cy + dy + yl, cz + dz), xl, yl

    rings = [[ring_pt(dz, sx, sy, si, dy)[0] for si in range(seg)]
             for dz, sx, sy, dy in rings_def]
    for ri in range(len(rings) - 1):
        for si in range(seg):
            sj = (si + 1) % seg
            pts = [rings[ri][si], rings[ri][sj],
                   rings[ri + 1][sj], rings[ri + 1][si]]
            cen = tuple(sum(q[k] for q in pts) / 4 for k in range(3))
            m.quad(pts, [uv_body] * 4,
                   (cen[0] - side * cx, cen[1] - cy, 0), [0.96] * 4)
    # Tampa dianteira em cúpula suave.
    nose = (side * cx, cy - 0.012, cz + 0.066)
    for si in range(seg):
        sj = (si + 1) % seg
        tri = [nose, rings[0][si], rings[0][sj]]
        if side < 0:
            tri = [nose, rings[0][sj], rings[0][si]]
        m.tri(tri, [uv_body] * 3, [0.96] * 3)
    # Moldura preta + espelho claro voltado pra trás.
    glass_ring = [ring_pt(-0.050, 0.80, 0.78, si, 0.002) for si in range(seg)]
    for si in range(seg):
        sj = (si + 1) % seg
        pts = [rings[-1][si], rings[-1][sj],
               glass_ring[sj][0], glass_ring[si][0]]
        cen = tuple(sum(q[k] for q in pts) / 4 for k in range(3))
        m.quad(pts, [uv_trim] * 4,
               (cen[0] - side * cx, cen[1] - cy, -0.05), [0.9] * 4)
    center = (side * cx, cy, cz - 0.051)
    uv_c = region_uv('mirror', 0.5, 0.5)
    for si in range(seg):
        sj = (si + 1) % seg
        pts, uvs = [center], [uv_c]
        for k in (si, sj):
            p, xl, yl = glass_ring[k]
            pts.append(p)
            uvs.append(region_uv('mirror', (xl / hx + 1) / 2,
                                 1 - (yl / hy + 1) / 2))
        if side > 0:  # normal pra trás (-z) nos dois lados
            pts = [pts[0], pts[2], pts[1]]
            uvs = [uvs[0], uvs[2], uvs[1]]
        m.tri(pts, uvs, [1.0] * 3)



def build_body():
    m = Mesh()
    # --- loft principal ---
    # Amostragem em z: mais densa perto das rodas (recorte do arco),
    # das rampas de vidro e das pontas arredondadas.
    zs = []
    z = 2.16
    while z > -2.16:
        zs.append(round(z, 4))
        near_wheel = min(abs(z - WHEEL_Z), abs(z + WHEEL_Z)) < 0.58
        slope = (0.15 < z < 1.15) or (-1.95 < z < -1.05)
        step = 0.11 if near_wheel else 0.16 if slope else 0.20
        if abs(z) > 1.92:
            step = min(step, 0.10)
        z -= step
    zs.append(-2.16)

    def ring(z):
        """Anel completo (24 pts): direita topo→assoalho, esquerda
        assoalho→topo. Dentro do círculo da roda, afunda (caixa)."""
        st = station_at(z)
        half = half_profile(st)
        pts = [(x, y, z) for x, y in half]
        pts += [(-x, y, z) for x, y in reversed(half[1:-1])]
        out, sunk = [], []
        for (x, y, zz) in pts:
            is_sunk = False
            if abs(x) > 0.55:
                for wz in (-WHEEL_Z, WHEEL_Z):
                    dist = math.hypot(y - WHEEL_Y, zz - wz)
                    if dist < 0.445:
                        depth = 0.66 + 0.09 * (dist / 0.445)
                        x = math.copysign(min(abs(x), depth), x)
                        is_sunk = True
            out.append((x, y, zz))
            sunk.append(is_sunk)
        return out, sunk

    rings = [ring(z) for z in zs]
    n_ring = len(rings[0][0])
    for si in range(len(zs) - 1):
        (ring0, sunk0), (ring1, sunk1) = rings[si], rings[si + 1]
        for seg in range(n_ring):
            sj = (seg + 1) % n_ring
            s_seg = seg if seg < 12 else 23 - seg
            pts_c = [ring0[seg], ring0[sj], ring1[sj], ring1[seg]]
            cen = tuple(sum(q[k] for q in pts_c) / 4 for k in range(3))
            in_arch = min(math.hypot(cen[1] - WHEEL_Y, cen[2] - wz)
                          for wz in (-WHEEL_Z, WHEEL_Z)) < 0.44
            if in_arch and (sunk0[seg] or sunk0[sj] or sunk1[seg] or sunk1[sj]):
                cell = TRIM  # parede da caixa de roda
            elif s_seg >= 10:
                cell = TRIM  # assoalho
            elif s_seg == 9:
                cell = BODY_DARK
            else:
                cell = BODY
            uv = cell_uv(*cell)
            m.quad(pts_c, [uv] * 4)

    # Tampas em cúpula (anel encolhido + centro avançado): frente e
    # traseira arredondadas, sem face plana de caixa.
    for (ring_pts, _sunk), direction in [(rings[0], 1), (rings[-1], -1)]:
        z0 = ring_pts[0][2]
        uv = cell_uv(*BODY)
        dome = [(x * 0.76, 0.62 + (y - 0.62) * 0.76,
                 z0 + direction * 0.040) for (x, y, _z) in ring_pts]
        center = (0.0, 0.62, z0 + direction * 0.062)
        outward = (0, 0, direction)
        for i in range(n_ring):
            j = (i + 1) % n_ring
            m.quad([ring_pts[i], ring_pts[j], dome[j], dome[i]],
                   [uv] * 4, outward)
            m.tri([center, dome[i], dome[j]] if direction > 0
                  else [center, dome[j], dome[i]], [uv] * 3)

    # --- vidros acompanhando a curva ---
    # Para-brisa e vidro traseiro: grade sobre a coroa do loft
    # (s até 2,6 = borda do teto; o resto é pilar/header pintado).
    def crown_glass(z_rows, dz, outward):
        rows, uvs, aos = [], [], []
        for ri, zz in enumerate(z_rows):
            row, urow, arow = [], [], []
            for ci in range(5):
                u = -1 + ci / 2
                side = 1 if u >= 0 else -1
                row.append(surface_point(zz, abs(u) * 2.6, side,
                                         offset=0.014, dz=dz))
                urow.append(region_uv('glassGrad', (u + 1) / 2,
                                      ri / (len(z_rows) - 1)))
                arow.append(0.97)
            rows.append(row)
            uvs.append(urow)
            aos.append(arow)
        grid_patch(m, rows, uvs, outward, aos)

    crown_glass([1.26, 1.10, 0.94, 0.78, 0.62], 0.012, (0, 0.6, 0.8))
    crown_glass([-1.84, -1.72, -1.60, -1.48, -1.36, -1.26],
                -0.012, (0, 0.6, -0.8))

    # Laterais: janela dianteira/traseira em grade (s do ombro ao
    # teto), pilar B preto; pilares A/C são a própria carroceria.
    def side_glass(side, z_bot, z_top, s_top, cols=5):
        rows, uvs, aos = [], [], []
        for ri in range(3):
            v = ri / 2  # 0 = cintura, 1 = teto
            row, urow, arow = [], [], []
            for ci in range(cols):
                u = ci / (cols - 1)
                zb = z_bot[0] + u * (z_bot[1] - z_bot[0])
                zt = z_top[0] + u * (z_top[1] - z_top[0])
                zz = zb + v * (zt - zb)
                s = 4.85 + v * ((s_top[0] + u * (s_top[1] - s_top[0])) - 4.85)
                row.append(surface_point(zz, s, side, offset=0.014))
                urow.append(region_uv('glassGrad', u, 1 - v))
                arow.append(0.97)
            rows.append(row)
            uvs.append(urow)
            aos.append(arow)
        grid_patch(m, rows, uvs, (side, 0.25, 0), aos)

    for side in (-1, 1):
        side_glass(side, (0.98, -0.14), (0.58, -0.14), (3.50, 3.12))
        side_glass(side, (-0.26, -1.30), (-0.26, -1.12), (3.12, 3.38))
        # Pilar B.
        rows = [[surface_point(zz, s, side, offset=0.015)
                 for zz in (-0.14, -0.26)]
                for s in (4.85, 4.0, 3.12)]
        uv = cell_uv(*TRIM)
        grid_patch(m, rows, [[uv] * 2 for _ in rows], (side, 0.25, 0),
                   [[0.85] * 2 for _ in rows])

    # --- faróis e lanternas grandes sobre a cúpula ---
    def face_lamp(side, region, direction):
        # Grade sobre a cúpula: recua no topo e no canto externo,
        # acompanhando o arredondamento da frente/traseira.
        if direction > 0:
            rows_def = [(0.575, 2.205), (0.680, 2.195), (0.800, 2.115)]
            cols_def = [(0.34, 0.0), (0.54, 0.012), (0.72, 0.045), (0.87, 0.145)]
        else:
            rows_def = [(0.720, -2.205), (0.815, -2.195), (0.900, -2.120)]
            cols_def = [(0.40, 0.0), (0.58, 0.012), (0.73, 0.045), (0.84, 0.105)]
        rows, uvs = [], []
        for ri, (y, z_base) in enumerate(rows_def):
            row, urow = [], []
            for ci, (x, recede) in enumerate(cols_def):
                row.append((side * x, y, z_base - direction * recede))
                u = ci / (len(cols_def) - 1)
                if (side < 0) == (direction > 0):
                    u = 1 - u
                urow.append(region_uv(region, u, 1 - ri / 2))
            rows.append(row)
            uvs.append(urow)
        grid_patch(m, rows, uvs, (side * 0.35, 0.1, direction),
                   [[0.97] * len(cols_def) for _ in rows])

    for side in (-1, 1):
        face_lamp(side, 'headlight', 1)
        face_lamp(side, 'taillight', -1)

    # --- frente: grade, placa, entradas (sobre a cúpula) ---
    def front_patch(x_range, y_range, region_or_cell, direction=1,
                    cols=5, rows_n=3, ao=0.92):
        rows, uvs = [], []
        for ri in range(rows_n):
            y = y_range[0] + (y_range[1] - y_range[0]) * ri / (rows_n - 1)
            row, urow = [], []
            for ci in range(cols):
                x = x_range[0] + (x_range[1] - x_range[0]) * ci / (cols - 1)
                # A cúpula recua nas bordas; o patch acompanha.
                z = direction * (2.228 - 0.10 * (x / 0.95) ** 2
                                 - 0.05 * ((y - 0.62) / 0.45) ** 2)
                row.append((x, y, z))
                if region_or_cell in REGIONS:
                    u = ci / (cols - 1)
                    if direction < 0:
                        u = 1 - u
                    urow.append(region_uv(region_or_cell, u,
                                          1 - ri / (rows_n - 1)))
                else:
                    urow.append(cell_uv(*region_or_cell))
            rows.append(row)
            uvs.append(urow)
        grid_patch(m, rows, uvs, (0, 0, direction),
                   [[ao] * cols for _ in rows])

    front_patch((-0.44, 0.44), (0.475, 0.620), 'grille')
    front_patch((-0.27, 0.27), (0.330, 0.450), 'plate', ao=0.95)
    front_patch((-0.27, 0.27), (0.520, 0.650), 'plate', direction=-1, ao=0.95)
    front_patch((-0.68, 0.68), (0.365, 0.455), TRIM, direction=-1, ao=0.65)
    for side in (-1, 1):  # entradas dos faróis de neblina
        front_patch((side * 0.54, side * 0.78), (0.380, 0.500),
                    TRIM, cols=3, rows_n=2, ao=0.70)

    # --- detalhes laterais sobre a curva ---
    def side_patch(side, z_range, y_range, cell, cols=7, rows_n=2,
                   taper=False, offset=0.010):
        rows, uvs = [], []
        uv = cell_uv(*cell)
        for ri in range(rows_n):
            row = []
            for ci in range(cols):
                u = ci / (cols - 1)
                zz = z_range[0] + u * (z_range[1] - z_range[0])
                y_mid = (y_range[0] + y_range[1]) / 2
                half_h = (y_range[1] - y_range[0]) / 2
                if taper:
                    half_h *= 0.25 + 0.75 * math.sin(math.pi * min(1, max(0, u))) ** 0.5 \
                        if 0 < u < 1 else 0.25
                y = y_mid + (2 * ri / (rows_n - 1) - 1) * half_h
                row.append((side * (side_x(zz, y) + offset), y, zz))
            rows.append(row)
            uvs.append([uv] * cols)
        grid_patch(m, rows, uvs, (side, 0, 0))

    for side in (-1, 1):
        # Moldura inferior da porta + vinco (referência).
        side_patch(side, (0.82, -0.78), (0.450, 0.535), BODY_DARK,
                   cols=6, taper=True)
        side_patch(side, (0.84, -0.80), (0.638, 0.663), BODY_DARK, cols=6)
        # Saia preta entre as caixas de roda.
        side_patch(side, (0.84, -0.84), (0.225, 0.305), TRIM, cols=6)
        # Vãos de porta verticais acompanhando a lateral.
        side_patch(side, (0.908, 0.892), (0.36, 0.98), TRIM, cols=2, rows_n=4)
        side_patch(side, (-0.192, -0.208), (0.36, 0.98), TRIM, cols=2, rows_n=4)
        side_patch(side, (-1.172, -1.188), (0.84, 0.97), TRIM, cols=2, rows_n=3)
        # Maçanetas (patch afunilado, sem caixa).
        side_patch(side, (0.06, -0.12), (0.885, 0.925), BODY_DARK,
                   cols=4, taper=True, offset=0.016)
        side_patch(side, (-0.94, -1.10), (0.885, 0.925), BODY_DARK,
                   cols=4, taper=True, offset=0.016)
        # Pisca lateral âmbar.
        side_patch(side, (1.16, 1.05), (0.815, 0.865), AMBER, cols=3)
        build_mirror(m, side)
        # Friso da caixa de roda: arco pintado sobre o recorte.
        for wz in (-WHEEL_Z, WHEEL_Z):
            rows, uvs, aos = [], [], []
            uv = cell_uv(*BODY)
            for (radius, x_off, ao) in [(0.435, 0.905, 0.62),
                                        (0.478, 0.988, 0.92),
                                        (0.535, 0.962, 1.0)]:
                row = []
                for i in range(13):
                    a = math.radians(-3 + 186 * i / 12)
                    row.append((side * x_off,
                                WHEEL_Y + radius * math.sin(a),
                                wz + radius * math.cos(a)))
                rows.append(row)
                uvs.append([uv] * 13)
                aos.append([ao] * 13)
            grid_patch(m, rows, uvs, (side, 0.3, 0), aos)

    # Antena shark-fin e lábio do aerofólio na tampa hatch.
    ellipsoid(m, (0, 1.575, -1.04), (0.016, 0.052, 0.085), TRIM,
              rot_deg=-18, seg=6, rings=4)
    rows, uvs = [], []
    uv = cell_uv(*BODY)
    for (zz, dy) in [(-1.18, 0.012), (-1.34, -0.010)]:
        row = []
        for ci in range(5):
            u = -1 + ci / 2
            side = 1 if u >= 0 else -1
            p = surface_point(zz, abs(u) * 2.4, side, offset=0.010)
            row.append((p[0], p[1] + dy, p[2]))
        rows.append(row)
        uvs.append([uv] * 5)
    grid_patch(m, rows, uvs, (0, 0.8, -0.6))
    return m


def build_wheel():
    """Roda em torno da origem, eixo x, calota pra +x."""
    m = Mesh()
    seg = 14
    # Perfil do pneu (x, raio): banda + ombros + parede lateral.
    profile = [(-.105, .285), (-.115, .330), (-.075, .348),
               (.075, .348), (.115, .330), (.105, .285), (.112, .212)]
    uv_tire = cell_uv(*TIRE)
    for pi in range(len(profile) - 1):
        x0, r0 = profile[pi]
        x1, r1 = profile[pi + 1]
        for i in range(seg):
            a0 = 2 * math.pi * i / seg
            a1 = 2 * math.pi * (i + 1) / seg
            pts = [(x0, r0 * math.sin(a0), r0 * math.cos(a0)),
                   (x0, r0 * math.sin(a1), r0 * math.cos(a1)),
                   (x1, r1 * math.sin(a1), r1 * math.cos(a1)),
                   (x1, r1 * math.sin(a0), r1 * math.cos(a0))]
            outward = face_normal(pts[0], pts[1], pts[2])
            radial = (0, math.sin((a0 + a1) / 2), math.cos((a0 + a1) / 2))
            if sum(outward[j] * radial[j] for j in range(3)) < 0 and pi < 5:
                pts = [pts[0], pts[3], pts[2], pts[1]]
            ao = 0.85 if pi >= 5 else 0.95
            m.quad(pts, [uv_tire] * 4, None, [ao] * 4)
    # Calota com textura (UV circular na região do atlas).
    center = (.118, 0.0, 0.0)
    for i in range(seg):
        a0 = 2 * math.pi * i / seg
        a1 = 2 * math.pi * (i + 1) / seg
        p0 = (.112, .212 * math.sin(a0), .212 * math.cos(a0))
        p1 = (.112, .212 * math.sin(a1), .212 * math.cos(a1))
        uv0 = region_uv('hubcap', .5 + .5 * math.cos(a0), .5 - .5 * math.sin(a0))
        uv1 = region_uv('hubcap', .5 + .5 * math.cos(a1), .5 - .5 * math.sin(a1))
        tri = [center, p0, p1]
        uvs = [region_uv('hubcap', .5, .5), uv0, uv1]
        if face_normal(*tri)[0] < 0:
            tri = [center, p1, p0]
            uvs = [uvs[0], uvs[2], uvs[1]]
        m.tri(tri, uvs, [0.98] * 3)
    # Tampa interna escura.
    center_in = (-.105, 0.0, 0.0)
    for i in range(seg):
        a0 = 2 * math.pi * i / seg
        a1 = 2 * math.pi * (i + 1) / seg
        p0 = (-.105, .285 * math.sin(a0), .285 * math.cos(a0))
        p1 = (-.105, .285 * math.sin(a1), .285 * math.cos(a1))
        tri = [center_in, p0, p1]
        if face_normal(*tri)[0] > 0:
            tri = [center_in, p1, p0]
        m.tri(tri, [uv_tire] * 3, [0.5] * 3)
    return m


# ---------------------------------------------------------------- GLB
def quantize_mesh(mesh):
    positions, normals, uvs, colors, index = mesh.finish()
    pos = b''.join(struct.pack('<3h', *(round(v * 1000) for v in p))
                   for p in positions)
    nor = b''.join(struct.pack('<3b', *(max(-127, min(127, round(v * 127)))
                                       for v in n)) for n in normals)
    uv = b''.join(struct.pack('<2H', *(max(0, min(65535, round(v * 65535)))
                                       for v in t)) for t in uvs)
    # COLOR_0 vec3: o AO repetido nos 3 canais (multiplica o atlas).
    col = b''.join(bytes([max(0, min(255, round(c * 255)))] * 3)
                   for c in colors)
    idx = struct.pack('<%dH' % len(index), *index)
    mins = [min(p[i] * 1000 for p in positions) for i in range(3)]
    maxs = [max(p[i] * 1000 for p in positions) for i in range(3)]
    return {
        'buffers': [pos, nor, uv, col, idx],
        'tris': len(index) // 3, 'verts': len(positions),
        'posMin': [round(v) for v in mins], 'posMax': [round(v) for v in maxs],
    }


def write_glb(path, atlas_png, body, wheel):
    chunks = []          # (bytes, target ou None)
    buffer_views = []
    accessors = []
    offset = 0

    def add_view(data, target=None):
        nonlocal offset
        pad = (-offset) % 4
        if pad:
            chunks.append(b'\x00' * pad)
            offset += pad
        view = {'buffer': 0, 'byteOffset': offset, 'byteLength': len(data)}
        if target:
            view['target'] = target
        buffer_views.append(view)
        chunks.append(data)
        offset += len(data)
        return len(buffer_views) - 1

    def add_accessor(view, comp_type, count, acc_type, normalized=False,
                     minmax=None):
        acc = {'bufferView': view, 'componentType': comp_type,
               'count': count, 'type': acc_type}
        if normalized:
            acc['normalized'] = True
        if minmax:
            acc['min'], acc['max'] = minmax
        accessors.append(acc)
        return len(accessors) - 1

    meshes = []
    for name, q in [('carroceria', body), ('roda', wheel)]:
        views = [add_view(q['buffers'][i], 34962 if i < 4 else 34963)
                 for i in range(5)]
        attrs = {
            'POSITION': add_accessor(views[0], 5122, q['verts'], 'VEC3',
                                     minmax=(q['posMin'], q['posMax'])),
            'NORMAL': add_accessor(views[1], 5120, q['verts'], 'VEC3', True),
            'TEXCOORD_0': add_accessor(views[2], 5123, q['verts'], 'VEC2', True),
            'COLOR_0': add_accessor(views[3], 5121, q['verts'], 'VEC3', True),
        }
        idx_acc = add_accessor(views[4], 5123, q['tris'] * 3, 'SCALAR')
        meshes.append({'name': name, 'primitives': [
            {'attributes': attrs, 'indices': idx_acc, 'material': 0,
             'mode': 4}]})
    image_view = add_view(atlas_png)

    wheel_nodes = []
    for side_name, sx in [('dir', 1), ('esq', -1)]:
        for pos_name, wz in [('frente', WHEEL_Z), ('tras', -WHEEL_Z)]:
            node = {'name': f'roda-{side_name}-{pos_name}', 'mesh': 1,
                    'translation': [sx * 0.86, WHEEL_Y, wz],
                    'scale': [0.001, 0.001, 0.001]}
            if sx < 0:  # calota pra fora também do lado esquerdo
                node['rotation'] = [0, 1, 0, 0]
            wheel_nodes.append(node)
    nodes = [{'name': 'carro-piloto', 'children': [1, 2, 3, 4, 5]},
             {'name': 'carroceria', 'mesh': 0, 'scale': [0.001] * 3},
             *wheel_nodes]
    total_tris = body['tris'] + wheel['tris'] * 4
    gltf = {
        'asset': {'version': '2.0',
                  'generator': 'voo-livre tools/car-pilot (build 29)'},
        'extensionsUsed': ['KHR_mesh_quantization'],
        'extensionsRequired': ['KHR_mesh_quantization'],
        'scene': 0,
        'scenes': [{'nodes': [0]}],
        'nodes': nodes,
        'meshes': meshes,
        'materials': [{
            'name': 'atlas-paleta',
            'pbrMetallicRoughness': {
                'baseColorTexture': {'index': 0},
                'metallicFactor': 0.0, 'roughnessFactor': 0.52},
            'doubleSided': True,
        }],
        'textures': [{'source': 0, 'sampler': 0}],
        'images': [{'name': 'atlas-paleta-256', 'mimeType': 'image/png',
                    'bufferView': image_view}],
        # minFilter Linear sem mipmaps (build 33): UV pontual de
        # paleta + mip = média das células vizinhas nas bordas
        # das faces; sem mip a cor sai pura (ver glblib.py).
        'samplers': [{'magFilter': 9729, 'minFilter': 9729,
                      'wrapS': 33071, 'wrapT': 33071}],
        'bufferViews': buffer_views,
        'accessors': accessors,
        'buffers': [{'byteLength': offset}],
        'extras': {'build': 29, 'tris': total_tris, 'drawCalls': 5,
                   'atlas': '256x256 paleta compartilhada',
                   'ao': 'COLOR_0 assado por vértice'},
    }
    json_bytes = json.dumps(gltf, separators=(',', ':')).encode()
    json_bytes += b' ' * ((-len(json_bytes)) % 4)
    bin_bytes = b''.join(chunks)
    bin_bytes += b'\x00' * ((-len(bin_bytes)) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))
        f.write(struct.pack('<II', len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack('<II', len(bin_bytes), 0x004E4942))
        f.write(bin_bytes)
    return total, total_tris


def main():
    atlas = build_atlas()
    buf = BytesIO()
    atlas.save(buf, 'PNG', optimize=True)
    atlas_png = buf.getvalue()
    atlas.save(ROOT / 'referencias' / 'carro-piloto-atlas.png')
    body = quantize_mesh(build_body())
    wheel = quantize_mesh(build_wheel())
    out = ROOT / 'assets' / 'carro-piloto.glb'
    out.parent.mkdir(exist_ok=True)
    size, total_tris = write_glb(out, atlas_png, body, wheel)
    metrics = {
        'tris': total_tris, 'bodyTris': body['tris'],
        'wheelTris': wheel['tris'], 'verts': body['verts'] + wheel['verts'] * 4,
        'drawCalls': 5, 'bytes': size, 'atlasBytes': len(atlas_png),
        'atlasSize': ATLAS,
    }
    ts = ('// Gerado por tools/car-pilot/build_car.py (build 29) — não editar\n'
          '// na mão. Métricas do carro piloto GLB pra comparação no debug.\n'
          'export const CAR_PILOT_METRICS = '
          + json.dumps(metrics, indent=2) + ';\n'
          '// Carro atual (Hunyuan embutido): 9.058 tri de carroceria +\n'
          '// 4 rodas de 378 tri; 130.216 caracteres base64 no bundle\n'
          '// (carro 125.128 + roda 5.088, medido em propModelData.ts).\n'
          'export const CURRENT_CAR_METRICS = {\n'
          '  tris: 9058 + 378 * 4, drawCalls: 5, embeddedChars: 130216,\n'
          '};\n')
    (ROOT / 'src' / 'debug' / 'carPilotMetrics.ts').write_text(ts)
    print(json.dumps(metrics, indent=2))
    print('escrito', out)


if __name__ == '__main__':
    main()
