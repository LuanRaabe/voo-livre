#!/usr/bin/env python3
"""Construções dos distritos da ilha (build 75).

Casas/sobrados do residencial, lojas/mercado do comercial,
galpões/fábricas do industrial e o farol da Ilha do Farol —
construídos por peças retas com canto vivo, do mesmo jeito que
o correio (build 71) e os prédios: atlas de paleta 256² com
variantes por coluna (parede/telhado/detalhe mudam juntos),
AO assado em COLOR_0, 1 material, GLB estático quantizado
(glblib.static_glb). Nada de superfície ondulada de massinha.
Regra do Luan: construção é APENAS polígono — forma e cor por
geometria/atlas de paleta (célula sólida), nada de textura
pintada nem detalhe desenhado fingindo volume; placa, ícone,
veneziana, portão e toldo são peças de geometria.

Cada construção tem o modelo completo (anel do jogador) e o
LOD do mesmo builder (lod=True: sem nervura de telha, veneziana
sem ripa, miudeza fora) pros anéis externos do chunk — igual
ao kit de prédio. O farol é único (autoral na ilha), sem LOD.

Medidas nominais (largura × profundidade × altura, frente +z,
origem no chão) casadas com src/world/props.ts
(CONSTRUCTION_DIMS): o runtime escala a instância pra footprint
do lote e pra altura h do JSON; a colisão (corpo + degraus do
telhado) lê as mesmas medidas.
Uso: python3 tools/assets-pipeline/construcoes.py
"""
import math

from glblib import Atlas, Mesh, rot_matrix, shade, static_glb
from historia import ASSETS, update_metrics

# nome -> (largura, profundidade, altura, beiral) nominais.
# Beiral = altura onde o telhado começa (corpo sólido até aí;
# acima, a colisão sobe em degraus até a cumeeira = altura).
DIMS = {
    'casa': (11.5, 10.5, 6.0, 3.95),
    'sobrado': (11.5, 10.5, 9.4, 7.15),
    'loja': (12.5, 10.5, 8.2, 7.0),
    'mercado': (17.0, 13.0, 9.6, 6.6),
    'galpao': (17.0, 13.5, 9.8, 6.7),
    'fabrica': (17.0, 13.5, 16.8, 7.4),
    'farol': (14.2, 12.9, 24.9, 18.8),
}
BUDGETS = {
    'casa': 1750, 'casa-lod': 700,
    'sobrado': 1950, 'sobrado-lod': 750,
    'loja': 2250, 'loja-lod': 850,
    'mercado': 2850, 'mercado-lod': 800,
    'galpao': 1750, 'galpao-lod': 700,
    'fabrica': 2550, 'fabrica-lod': 1250,
    'farol': 2450,
}

FIXED = [
    ('cream', 0xfcf0d6), ('creamDark', 0xe8dcc4),
    ('glass', 0x2e6e8e), ('glassDark', 0x1d4e66),
    ('glassWarm', 0xc47b3a), ('stone', 0xd8cdbc),
    ('stoneDark', 0xb0a28c), ('wood', 0xc48a4e),
    ('woodDark', 0x96683a), ('white', 0xfffcf4),
    ('dark', 0x22333c), ('gold', 0xf0b43c),
    ('plant', 0x4e9e57), ('plantDark', 0x35704a),
    ('terra', 0xe87434), ('parcel', 0xc9a06b),
    ('red', 0xd64541), ('yellow', 0xf2c14e),
    ('teal', 0x128291), ('blue', 0x2a7ab8),
    ('metal', 0x9fb4bc), ('metalDark', 0x70868f),
]


def rows_from(combos):
    """Combos (parede, telhado, detalhe) -> linhas da faixa de
    variantes: parede, parede sombreada, telhado, telhado
    sombreado, detalhe. A coluna troca o conjunto inteiro."""
    walls = [c[0] for c in combos]
    roofs = [c[1] for c in combos]
    details = [c[2] for c in combos]
    return [walls, [shade(c, 0.87) for c in walls],
            roofs, [shade(c, 0.85) for c in roofs], details]


class Bld:
    """Acumula peças de uma construção (mesmo vocabulário do
    correio: caixa, painel de fachada, janela, toldo, telhado)."""

    def __init__(self, combos, lod=False, ao_top=7.0):
        self.lod = lod
        self.atlas = Atlas(rows_from(combos) if combos else [])
        for name, color in FIXED:
            self.atlas.color(name, color)
        self.fixed = {n: self.atlas.uv_fixed(n) for n in self.atlas.fixed}
        self.var = [self.atlas.uv_variant(r)
                    for r in range(self.atlas.band)]
        self.m = Mesh(ao_base=0.66, ao_top=ao_top)
        self.wx = self.wz = 0.0  # meia-largura/profundidade da parede

    def U(self, name):
        if name in self.fixed:
            return self.fixed[name]
        return self.var[{'wall': 0, 'wallDark': 1, 'roof': 2,
                         'roofDark': 3, 'detail': 4}[name]]

    def B(self, center, size, name, **kw):
        self.m.box(center, size, self.U(name), **kw)

    # ---- fachada (parede em x ±wx, z ±wz, frente +z) ----
    def fbox(self, face, u, y, out, w, h, depth, name):
        if face == 'front':
            self.B((u, y, self.wz + out), (w, h, depth), name)
        elif face == 'back':
            self.B((u, y, -self.wz - out), (w, h, depth), name)
        elif face == 'right':
            self.B((self.wx + out, y, u), (depth, h, w), name)
        else:
            self.B((-self.wx - out, y, u), (depth, h, w), name)

    def fpanel(self, face, u, y, out, w, h, name):
        hw, hh = w / 2, h / 2
        if face == 'front':
            pts = [(u - hw, y - hh, self.wz + out),
                   (u + hw, y - hh, self.wz + out),
                   (u + hw, y + hh, self.wz + out),
                   (u - hw, y + hh, self.wz + out)]
            outv = (0, 0, 1)
        elif face == 'back':
            pts = [(u + hw, y - hh, -self.wz - out),
                   (u - hw, y - hh, -self.wz - out),
                   (u - hw, y + hh, -self.wz - out),
                   (u + hw, y + hh, -self.wz - out)]
            outv = (0, 0, -1)
        elif face == 'right':
            pts = [(self.wx + out, y - hh, u + hw),
                   (self.wx + out, y - hh, u - hw),
                   (self.wx + out, y + hh, u - hw),
                   (self.wx + out, y + hh, u + hw)]
            outv = (1, 0, 0)
        else:
            pts = [(-self.wx - out, y - hh, u - hw),
                   (-self.wx - out, y - hh, u + hw),
                   (-self.wx - out, y + hh, u + hw),
                   (-self.wx - out, y + hh, u - hw)]
            outv = (-1, 0, 0)
        self.m.panel(pts, self.U(name), outv)

    def window(self, face, u, y, w=1.15, h=1.35, shutters=True,
               glass='glass'):
        """Janela com moldura creme, vidro, caixilhos, peitoril e
        venezianas na cor do detalhe (como as do correio)."""
        if self.lod:
            self.fpanel(face, u, y, 0.06, w + 0.26, h + 0.26, 'cream')
        else:
            self.fbox(face, u, y, 0.04, w + 0.26, h + 0.26, 0.14,
                      'cream')
        self.fpanel(face, u, y, 0.12, w, h, glass)
        if not self.lod:
            self.fpanel(face, u, y, 0.14, 0.07, h, 'detail')
            self.fpanel(face, u, y, 0.14, w, 0.07, 'detail')
        self.fbox(face, u, y - h / 2 - 0.17, 0.10, w + 0.4, 0.11,
                  0.26, 'cream')
        if not shutters:
            return
        for s in (-1, 1):
            su = u + s * (w / 2 + 0.36)
            if self.lod:
                self.fpanel(face, su, y, 0.08, 0.46, h + 0.1,
                            'detail')
            else:
                self.fbox(face, su, y, 0.06, 0.46, h + 0.1, 0.1,
                          'detail')
            if not self.lod:
                for i in range(5):
                    self.fpanel(face, su,
                                y - h / 2 + 0.18 + i * (h - 0.3) / 4,
                                0.12, 0.36, 0.045, 'dark')

    def door(self, face, u, y0=0.5, w=1.15, h=2.3, name='detail'):
        """Porta com moldura, almofadas, maçaneta e degrau."""
        y = y0 + h / 2
        self.fbox(face, u, y, 0.04, w + 0.3, h + 0.24, 0.16, 'cream')
        self.fbox(face, u, y, 0.10, w, h, 0.12, name)
        if not self.lod:
            for du in (-w / 4, w / 4):
                for dy in (-h / 4, h / 4):
                    self.fpanel(face, u + du, y + dy, 0.17,
                                w * 0.32, h * 0.34, 'dark')
            kx = u + w / 2 - 0.16
            if face == 'front':
                self.m.sphere((kx, y, self.wz + 0.2), (0.07,) * 3,
                              self.U('gold'), seg=7, rings=4)
        self.fbox(face, u, y0 - 0.18, 0.28, w + 0.7, 0.22, 0.62,
                  'stone')

    def awning(self, u, y, w, name='detail', out=0.85):
        """Toldo listrado inclinado na frente (listra = geometria,
        borda ondulada de cilindros), como o do correio/barraca."""
        n = max(3, round(w / (1.4 if self.lod else 0.95)))
        sw = w / n
        for i in range(n):
            x = u - w / 2 + sw * (i + 0.5)
            color = name if i % 2 == 0 else 'white'
            self.m.box((x, y, self.wz + out / 2), (sw + 0.01, 0.07, out),
                       self.U(color), rot=rot_matrix(rx=34),
                       ao_extra=1.0)
            if not self.lod:
                self.m.cylinder(
                    (x, y - out * 0.30, self.wz + out * 0.92),
                    0.14, 0.14, sw, self.U(color), seg=6,
                    rot=rot_matrix(rz=90), ao_extra=0.95)
        for sx in (-1, 1):
            x = u + sx * (w / 2 - 0.08)
            self.m.tube([(x, y - 0.75, self.wz + 0.05),
                         (x, y - out * 0.28, self.wz + out * 0.9)],
                        [0.035, 0.035], self.U('dark'), seg=6)

    def sign(self, u, y, w, h, icon):
        """Placa da fachada: fundo na cor do detalhe, miolo creme
        e ícone de geometria (sacola, peixe, caixa, relógio)."""
        self.B((u, y, self.wz + 0.16), (w, h, 0.3), 'detail')
        self.B((u, y, self.wz + 0.30), (w - 0.34, h - 0.34, 0.12),
               'cream')
        z = self.wz + 0.40
        if self.lod:
            self.B((u, y, z), (w * 0.5, h * 0.34, 0.08), 'detail')
            return
        if icon == 'sacola':
            self.B((u, y - 0.1, z), (0.95, 0.95, 0.12), 'detail')
            self.m.tube([(u - 0.26, y + 0.32, z), (u - 0.26, y + 0.58, z),
                         (u + 0.26, y + 0.58, z), (u + 0.26, y + 0.32, z)],
                        [0.05] * 4, self.U('detail'), seg=6)
            self.B((u - 1.5, y, z), (1.7, 0.2, 0.08), 'detail')
            self.B((u + 1.5, y, z), (1.7, 0.2, 0.08), 'detail')
        elif icon == 'peixe':
            self.m.sphere((u - 0.25, y, z), (0.85, 0.42, 0.09),
                          self.U('blue'), seg=10, rings=6)
            self.m.panel([(u + 0.45, y, z), (u + 1.15, y + 0.48, z),
                          (u + 1.15, y - 0.48, z)], self.U('blue'),
                         (0, 0, 1))
            self.m.sphere((u - 0.72, y + 0.13, z + 0.07), (0.09,) * 3,
                          self.U('white'), seg=7, rings=4)
            for fx in (-1.9, 1.95):
                self.m.sphere((u + fx, y, z), (0.34, 0.34, 0.09),
                              self.U('red'), seg=9, rings=6)
                self.B((u + fx, y + 0.42, z), (0.09, 0.22, 0.08),
                       'plantDark')
        elif icon == 'caixa':
            self.B((u, y - 0.05, z), (1.05, 0.85, 0.1), 'parcel')
            self.B((u, y + 0.42, z + 0.02), (1.18, 0.16, 0.1),
                   'woodDark')
            self.B((u, y - 0.05, z + 0.06), (0.14, 0.85, 0.06),
                   'woodDark')
            self.B((u - 1.35, y, z), (1.2, 0.16, 0.08), 'detail')
            self.B((u + 1.35, y, z), (1.2, 0.16, 0.08), 'detail')

    def gable(self, w, d, eave, ridge, wall_w=None, ribs=True,
              trim='cream'):
        """Telhado de duas águas (cumeeira ao longo de x) em 3
        faixas com degrau, como a saia de telhas do correio:
        beiral, nervuras, espigões e triângulos da empena."""
        hw, hd = w / 2, d / 2
        bands = 2 if self.lod else 3
        for s in (1, -1):
            for i in range(bands):
                t0, t1 = i / bands, (i + 1) / bands
                z0, z1 = s * hd * (1 - t0), s * hd * (1 - t1)
                y0 = eave + (ridge - eave) * t0 + (0.07 if i else 0)
                y1 = eave + (ridge - eave) * t1
                name = 'roof' if i % 2 == 0 else 'roofDark'
                self.m.quad(
                    [(-hw, y0, z0), (hw, y0, z0), (hw, y1, z1),
                     (-hw, y1, z1)],
                    [self.U(name)] * 4, (0, 0.55, s),
                    [self.m.ao_at(p, 1.0) for p in
                     [(-hw, y0, z0), (hw, y0, z0), (hw, y1, z1),
                      (-hw, y1, z1)]])
            # beiral com friso
            self.B((0, eave - 0.06, s * (hd - 0.05)),
                   (w + 0.06, 0.16, 0.24), trim)
            if ribs and not self.lod:
                n = max(6, round(w / 0.95))
                for i in range(n + 1):
                    x = -hw + 0.3 + i * (w - 0.6) / n
                    self.m.panel(
                        [(x - 0.05, eave + 0.04, s * (hd + 0.015)),
                         (x + 0.05, eave + 0.04, s * (hd + 0.015)),
                         (x + 0.05, ridge - 0.06, s * 0.06),
                         (x - 0.05, ridge - 0.06, s * 0.06)],
                        self.U('roofDark'), (0, 0.55, s))
        # empenas (triângulo da parede sob o telhado)
        gx = (wall_w or w) / 2
        for s in (1, -1):
            self.m.panel(
                [(s * gx, eave - 0.35, -self.wz),
                 (s * gx, eave - 0.35, self.wz),
                 (s * gx, ridge - 0.12, 0)],
                self.U('wall'), (s, 0, 0))
            if not self.lod:  # espigões da empena
                for sz in (1, -1):
                    self.m.tube(
                        [(s * hw, eave, sz * hd), (s * hw, ridge, 0)],
                        [0.085, 0.075], self.U('roofDark'), seg=6)
        # cumeeira
        self.B((0, ridge + 0.03, 0), (w + 0.12, 0.17, 0.36),
               'roofDark')

    def base(self, w, d):
        self.B((0, 0.25, 0), (w, 0.5, d), 'stone')
        self.B((0, 0.54, 0), (w + 0.12, 0.14, d + 0.12), 'stoneDark')

    def corner_pilasters(self, y0, y1, name='cream'):
        for sx in (-1, 1):
            for sz in (-1, 1):
                self.B((sx * (self.wx - 0.08), (y0 + y1) / 2,
                        sz * (self.wz - 0.08)),
                       (0.36, y1 - y0, 0.36), name)

    def water_tank(self, x, y, z, r=0.85):
        """Caixa-d'água azul sobre o telhado (leitura de cima)."""
        self.m.cylinder((x, y + 0.55, z), r, r * 0.92, 1.1,
                        self.U('blue'), seg=8 if self.lod else 11)
        self.m.cone((x, y + 1.32, z), r * 1.04, 0.45,
                    self.U('dark'), seg=8 if self.lod else 11)

    def antenna(self, x, y, z):
        if self.lod:
            return
        self.m.tube([(x, y, z), (x, y + 2.1, z)], [0.035, 0.025],
                    self.U('metalDark'), seg=5)
        for i, dy in enumerate((1.55, 1.85, 2.1)):
            self.B((x, y + dy, z), (1.15 - i * 0.28, 0.045, 0.045),
                   'metalDark')

    def bush(self, x, z, s=1.0):
        self.m.sphere((x, 0.45 * s, z), (0.55 * s, 0.45 * s, 0.55 * s),
                      self.U('plantDark'), seg=6, rings=4)
        if not self.lod:
            self.m.sphere((x + 0.3 * s, 0.62 * s, z + 0.18 * s),
                          (0.36 * s, 0.3 * s, 0.36 * s),
                          self.U('plant'), seg=6, rings=4)

    def crates(self, x, z, n=3):
        for i in range(n):
            cx = x + (i % 2) * 0.85
            cy = 0.42 + (i // 2) * 0.8
            self.B((cx, cy, z), (0.8, 0.8, 0.8),
                   'parcel' if i % 2 == 0 else 'wood')
            if not self.lod:
                self.B((cx, cy + 0.41, z), (0.86, 0.07, 0.86),
                       'woodDark')


# Combos de cor (parede, telhado, detalhe) por tipo — a coluna
# do atlas troca o conjunto; nomes no catálogo do debug.
CASA_COMBOS = [
    (0x5b9bd5, 0xd6642a, 0x128291),   # azul (sobrado da Dona Cida)
    (0xf2c14e, 0xc4532e, 0x2e7d5b),   # amarela
    (0xf0a6b8, 0x8a5a3b, 0x128291),   # rosa
    (0x7fc9b4, 0xd6642a, 0x2a6f9e),   # verde-água
    (0xf6e3c0, 0x5b7fa6, 0xc0392b),   # creme, telha azul
    (0xb8a6dd, 0x6e5a8e, 0xd9a441),   # lavanda
]
LOJA_COMBOS = [
    (0xf6e3c0, 0xc4532e, 0xd64541),   # vermelha
    (0xdff0e8, 0x8a5a3b, 0x128291),   # verde-azulada
    (0xfdeec9, 0x5b7fa6, 0xe08a2e),   # laranja
    (0xe8f0fa, 0xd6642a, 0x2a6f9e),   # azul
    (0xfbe3e8, 0x6e5a8e, 0xc94f7c),   # rosa
    (0xeaf3d8, 0xc4532e, 0x4e9e57),   # verde
]
MERCADO_COMBOS = [
    (0xf2c14e, 0xc4532e, 0x128291),
    (0xf6e3c0, 0x2e7d5b, 0xd64541),
    (0xdff0e8, 0xd6642a, 0xe08a2e),
    (0xfbe3e8, 0x5b7fa6, 0x2a6f9e),
    (0xeaf3d8, 0x8a5a3b, 0x4e9e57),
    (0xfdeec9, 0x6e5a8e, 0xc94f7c),
]
GALPAO_COMBOS = [
    (0xb8c4c9, 0x70868f, 0x2a7ab8),   # cinza-azulado
    (0xc9bfa8, 0x8a7a5f, 0xd6642a),   # areia
    (0xaebfb4, 0x5f7a6a, 0xe08a2e),   # verde-cinza
    (0xc4b8c9, 0x7a6a8a, 0x128291),   # lilás-cinza
    (0xbcc9d4, 0x5b7fa6, 0xd64541),   # azul-cinza
    (0xd0c4b0, 0x96683a, 0x2e7d5b),   # bege
]
FABRICA_COMBOS = [
    (0xc46a4a, 0x5f4a3f, 0xf2c14e),   # tijolo
    (0xd8cdbc, 0x70868f, 0xd64541),   # concreto
    (0xb85c48, 0x4a5a66, 0x128291),   # tijolo escuro
    (0xe0d0b0, 0x8a5a3b, 0x2a6f9e),   # areia
    (0xc98a6a, 0x5f7a6a, 0xf6e3c0),   # terracota claro
    (0xa8b0b4, 0x54626e, 0xe08a2e),   # cinza industrial
]


def build_casa(lod=False):
    """Casa térrea do bairro: varanda com rede, venezianas,
    telhado de telha, caixa-d'água e antena (leitura de cima)."""
    b = Bld(CASA_COMBOS, lod=lod, ao_top=5.0)
    b.wx, b.wz = 5.0, 4.4
    b.base(10.6, 9.4)
    b.B((0, 2.1, 0), (10.0, 3.2, 8.8), 'wall')
    b.B((0, 3.62, 0), (10.3, 0.2, 9.1), 'cream')
    b.corner_pilasters(0.5, 3.7)
    # frente: janela larga + porta; varanda cobrindo os dois
    b.window('front', -2.7, 2.25, w=1.7, h=1.5)
    b.door('front', 2.9)
    # varanda: laje, pilares de madeira, telhadinho, guarda-corpo
    b.B((0, 0.62, 4.85), (9.6, 0.24, 0.95), 'stone')
    for px in (-4.5, -1.5, 1.5, 4.5):
        b.B((px, 2.05, 5.12), (0.2, 2.9, 0.2), 'woodDark')
    b.m.box((0, 3.62, 4.82), (10.1, 0.12, 1.35), b.U('roof'),
            rot=rot_matrix(rx=17), ao_extra=1.0)
    if not lod:
        for i in range(9):  # nervuras do telhadinho
            x = -4.4 + i * 1.1
            b.m.box((x, 3.66, 4.82), (0.09, 0.06, 1.3),
                    b.U('roofDark'), rot=rot_matrix(rx=17))
    b.B((-2.7, 1.12, 5.14), (5.6, 0.1, 0.09), 'wood')
    if not lod:
        for i in range(9):
            b.B((-5.2 + i * 0.62, 0.9, 5.14), (0.07, 0.5, 0.07),
                'wood')
    # rede de dormir entre pilares (o charme da varanda)
    if not lod:
        pts = []
        for i in range(7):
            t = i / 6
            pts.append((-4.4 + t * 2.8,
                        1.85 - math.sin(t * math.pi) * 0.42, 4.95))
        for i in range(6):
            x0, y0, z0 = pts[i]
            x1, y1, z1 = pts[i + 1]
            b.m.panel([(x0, y0, z0 - 0.34), (x1, y1, z1 - 0.34),
                       (x1, y1, z1 + 0.34), (x0, y0, z0 + 0.34)],
                      b.U('detail'), (0, 1, 0))
    # laterais e fundos
    b.window('right', -1.2, 2.25)
    b.window('right', 2.2, 2.25, w=0.95, h=1.15)
    b.window('left', 0.6, 2.25)
    b.window('back', -2.6, 2.25)
    b.window('back', 2.6, 2.25, w=0.95, h=1.15)
    b.door('back', 0.2, w=0.95, h=2.1)
    # telhado + caixa-d'água + antena
    b.gable(11.5, 10.5, 3.95, 6.0, wall_w=10.0)
    b.water_tank(-3.4, 4.85, -2.6, r=0.8)
    b.antenna(3.6, 5.2, -1.8)
    b.bush(-4.9, 4.9, 1.0)
    b.bush(4.95, 4.85, 0.85)
    return b


def build_sobrado(lod=False):
    """Sobrado de dois andares: garagem no térreo, varanda no
    andar de cima, telha e caixa-d'água — o do bairro (e o
    azul da Dona Cida é a variante 0)."""
    b = Bld(CASA_COMBOS, lod=lod, ao_top=7.5)
    b.wx, b.wz = 5.0, 4.4
    b.base(10.6, 9.4)
    b.B((0, 3.7, 0), (10.0, 6.4, 8.8), 'wall')
    b.B((0, 3.72, 0), (10.3, 0.2, 9.1), 'cream')   # faixa entre andares
    b.B((0, 6.82, 0), (10.3, 0.2, 9.1), 'cream')
    b.corner_pilasters(0.5, 6.9)
    # térreo: portão de garagem + porta + janela
    b.fbox('front', -2.9, 1.85, 0.05, 3.3, 2.7, 0.16, 'cream')
    b.fpanel('front', -2.9, 1.82, 0.14, 3.0, 2.5, 'detail')
    if not lod:
        for i in range(6):
            b.fpanel('front', -2.9, 0.85 + i * 0.4, 0.16, 3.0,
                     0.07, 'dark')
        b.fpanel('front', -2.9, 1.82, 0.16, 0.09, 2.5, 'dark')
    b.door('front', 1.3)
    b.window('front', 3.6, 2.2, w=1.05, h=1.25)
    # andar de cima: varanda com porta-janela + janela
    b.window('front', 3.3, 5.35, w=1.5, h=1.5)
    b.fbox('front', -1.9, 5.15, 0.05, 1.5, 2.5, 0.16, 'cream')
    b.fpanel('front', -1.9, 5.12, 0.14, 1.24, 2.3, 'glass')
    b.B((-1.9, 3.92, 4.88), (4.6, 0.2, 1.0), 'stone')  # laje varanda
    b.B((-1.9, 4.82, 5.3), (4.6, 0.09, 0.08), 'detail')
    for sx in (-1, 1):
        b.B((-1.9 + sx * 2.26, 4.82, 4.9), (0.08, 0.09, 0.85),
            'detail')
    if not lod:
        for i in range(10):
            b.B((-4.0 + i * 0.47, 4.42, 5.3), (0.06, 0.78, 0.06),
                'detail')
        for px in (-3.9, 0.1):  # mãos-francesas da laje
            b.B((px, 3.55, 4.72), (0.14, 0.8, 0.14), 'wallDark',
                rot=rot_matrix(rx=40))
    # laterais e fundos (dois andares de janela)
    for face, us in (('right', (-1.6, 2.0)), ('left', (-0.4,)),
                     ('back', (-2.7, 2.7))):
        for u in us:
            b.window(face, u, 2.2, w=1.0, h=1.2)
            b.window(face, u, 5.35, w=1.0, h=1.2)
    b.door('back', 0.3, w=0.95, h=2.1)
    b.gable(11.5, 10.5, 7.15, 9.4, wall_w=10.0)
    b.water_tank(3.3, 8.15, -2.5, r=0.85)
    b.antenna(-3.7, 8.4, -1.6)
    b.bush(4.9, 4.9, 0.9)
    return b


def build_loja(lod=False):
    """Loja do comercial: vitrine com mercadoria, toldo listrado,
    placa com sacola, andar de cima com janelas e telhado atrás
    da platibanda (de cima lê telha, não laje cinza)."""
    b = Bld(LOJA_COMBOS, lod=lod, ao_top=7.0)
    b.wx, b.wz = 5.6, 4.6
    b.base(11.9, 9.9)
    b.B((0, 3.7, 0), (11.2, 6.6, 9.2), 'wall')
    b.B((0, 4.05, 0), (11.5, 0.22, 9.5), 'cream')
    b.corner_pilasters(0.4, 7.0)
    # vitrine larga (esquerda) com prateleira de produtos
    b.fbox('front', -2.3, 2.0, 0.05, 5.9, 3.1, 0.18, 'detail')
    b.fpanel('front', -2.3, 2.05, 0.15, 5.5, 2.75, 'glass')
    b.fpanel('front', -2.3, 1.15, 0.17, 5.5, 0.95, 'glassWarm')
    if not lod:
        for mx in (-4.4, -2.3, -0.2):
            b.fpanel('front', mx, 2.05, 0.19, 0.1, 2.75, 'dark')
        for i, px in enumerate((-4.5, -3.6, -2.5, -1.4, -0.4)):
            b.B((px, 0.95, 4.95), (0.62, 0.55, 0.5),
                ['red', 'yellow', 'teal', 'parcel', 'plant'][i])
    b.B((-2.3, 0.62, 4.95), (6.1, 0.14, 0.7), 'wood')  # balcão
    # porta de vidro (direita) + janela lateral da loja
    b.fbox('front', 3.4, 1.95, 0.05, 1.7, 3.1, 0.18, 'detail')
    b.fpanel('front', 3.4, 2.0, 0.15, 1.35, 2.8, 'glass')
    b.fpanel('front', 3.4, 2.0, 0.18, 0.08, 2.8, 'dark')
    b.window('front', 5.0, 2.3, w=0.8, h=1.6, shutters=False)
    b.awning(0.4, 3.85, 10.6)
    # placa + platibanda
    b.B((0, 7.55, 4.62), (11.7, 1.3, 0.45), 'wallDark')
    b.sign(0, 7.55, 7.6, 1.15, 'sacola')
    # andar de cima
    for u in (-3.9, -1.3, 1.3, 3.9):
        b.window('front', u, 5.6, w=1.15, h=1.4)
    for face, us in (('right', (-1.8, 1.8)), ('left', (-1.8, 1.8)),
                     ('back', (-3.2, 0.0, 3.2))):
        for u in us:
            b.window(face, u, 5.6, w=1.0, h=1.25)
            b.window(face, u, 2.4, w=1.0, h=1.25, shutters=False)
    b.door('back', 4.2, w=1.0, h=2.2)
    # telhado atrás da platibanda + caixa-d'água + ar-condicionado
    b.gable(12.5, 10.5, 7.0, 8.2, wall_w=11.2)
    b.water_tank(-4.2, 7.5, -2.8, r=0.8)
    if not lod:
        b.fbox('right', 3.4, 4.6, 0.28, 0.95, 0.7, 0.5, 'metal')
        b.crates(4.9, 5.0, n=3)
        b.bush(-5.5, 4.95, 0.8)
    return b


def build_mercado(lod=False):
    """Mercado do comercial/feira: entrada larga, bancas de fruta
    na vitrine, placa com peixe, toldo comprido e telhado alto
    com lanternim — o galpão bonito do bairro."""
    b = Bld(MERCADO_COMBOS, lod=lod, ao_top=8.0)
    b.wx, b.wz = 8.0, 5.9
    b.base(16.7, 12.5)
    b.B((0, 3.55, 0), (16.0, 6.3, 11.8), 'wall')
    b.B((0, 6.55, 0), (16.4, 0.3, 12.2), 'cream')
    b.corner_pilasters(0.4, 6.7)
    # entrada central recuada (vão escuro + portas de vidro)
    b.fbox('front', 0, 2.15, 0.04, 5.2, 3.9, 0.2, 'dark')
    for du in (-1.55, 0.0, 1.55):
        b.fpanel('front', du, 2.05, 0.16, 1.35, 3.5, 'glass')
        b.fpanel('front', du, 2.05, 0.19, 0.08, 3.5, 'detail')
    b.B((0, 4.35, 6.05), (5.8, 0.35, 0.5), 'detail')
    # vitrines laterais com bancas de fruta
    for s in (-1, 1):
        u = s * 5.6
        b.fbox('front', u, 2.2, 0.05, 4.3, 3.2, 0.18, 'detail')
        b.fpanel('front', u, 2.35, 0.15, 3.95, 2.6, 'glass')
        b.B((u, 0.95, 6.25), (4.2, 0.16, 0.75), 'wood')
        if not lod:
            for i in range(6):
                fx = u - 1.65 + i * 0.66
                b.m.sphere((fx, 1.28, 6.25), (0.27, 0.24, 0.27),
                           b.U(['red', 'yellow', 'plant', 'terra',
                                'yellow', 'red'][i]),
                           seg=6, rings=3)
            for mx in (-1.3, 0.0, 1.3):
                b.fpanel('front', u + mx, 2.35, 0.18, 0.09, 2.6,
                         'dark')
    b.awning(0, 4.85, 15.6, out=1.0)
    # placa grande + janelas altas
    b.sign(0, 5.95, 9.2, 1.35, 'peixe')
    for u in (-6.9, -4.6, 4.6, 6.9):
        b.window('front', u, 5.85, w=1.0, h=1.05, shutters=False)
    for face, us in (('right', (-3.4, 0.0, 3.4)),
                     ('left', (-3.4, 0.0, 3.4)),
                     ('back', (-5.5, -2.0, 2.0, 5.5))):
        for u in us:
            b.window(face, u, 4.6, w=1.25, h=1.5, shutters=False)
    b.door('back', 0.0, w=1.6, h=2.6)
    # telhado alto com lanternim na cumeeira
    b.gable(17.0, 13.0, 6.6, 9.6, wall_w=16.0)
    b.B((0, 9.35, 0), (9.5, 0.75, 1.7), 'glass')
    b.B((0, 9.85, 0), (10.0, 0.22, 2.2), 'roofDark')
    if not lod:
        for i in range(7):
            b.B((-4.2 + i * 1.4, 9.35, 0.88), (0.09, 0.75, 0.06),
                'dark')
            b.B((-4.2 + i * 1.4, 9.35, -0.88), (0.09, 0.75, 0.06),
                'dark')
        b.crates(-7.3, 6.3, n=4)
        b.crates(6.6, 6.3, n=3)
        for bx in (-3.4, 3.4):  # barris na entrada
            b.m.cylinder((bx, 0.55, 6.35), 0.42, 0.38, 1.1,
                         b.U('wood'), seg=9)
    return b


def build_galpao(lod=False):
    """Galpão do industrial: parede metálica com faixas, portão
    de enrolar, janelas altas, telhado de duas águas com
    ventiladores e caixa-d'água — onde o gato mora."""
    b = Bld(GALPAO_COMBOS, lod=lod, ao_top=8.0)
    b.wx, b.wz = 8.1, 6.2
    b.base(16.9, 13.1)
    b.B((0, 3.7, 0), (16.2, 6.6, 12.4), 'wall')
    # faixas horizontais da chapa metálica
    for y in (1.9, 3.6, 5.3):
        b.B((0, y, 0), (16.32, 0.14, 12.52), 'wallDark')
    b.B((0, 6.85, 0), (16.5, 0.3, 12.7), 'metalDark')
    b.corner_pilasters(0.4, 7.0, name='metalDark')
    # portão de enrolar (frente, esquerda)
    b.fbox('front', -3.6, 2.35, 0.05, 5.6, 4.3, 0.18, 'metalDark')
    b.fpanel('front', -3.6, 2.3, 0.15, 5.2, 4.0, 'detail')
    if not lod:
        for i in range(9):
            b.fpanel('front', -3.6, 0.65 + i * 0.42, 0.17, 5.2,
                     0.07, 'dark')
    b.B((-3.6, 0.32, 6.55), (6.0, 0.24, 0.8), 'stone')  # rampa
    # porta pessoal + janelas altas
    b.door('front', 2.2, w=1.05, h=2.3)
    for u in (4.6, 6.8):
        b.window('front', u, 4.9, w=1.5, h=1.1, shutters=False)
    b.window('front', -3.6, 5.6, w=3.4, h=0.95, shutters=False)
    b.sign(3.2, 6.2, 6.6, 1.1, 'caixa')
    for face, us in (('right', (-3.6, 0.0, 3.6)),
                     ('left', (-3.6, 0.0, 3.6)),
                     ('back', (-5.5, 0.0, 5.5))):
        for u in us:
            b.window(face, u, 4.9, w=1.7, h=1.15, shutters=False)
    # telhado metálico + ventiladores + caixa-d'água
    b.gable(17.0, 13.5, 6.7, 9.8, wall_w=16.2, ribs=True,
            trim='metalDark')
    for vx in (-4.5, 0.0, 4.5):
        b.m.cylinder((vx, 10.05, 0), 0.55, 0.62, 0.55,
                     b.U('metal'), seg=8 if lod else 11)
        b.m.cone((vx, 10.5, 0), 0.72, 0.4, b.U('metalDark'),
                 seg=8 if lod else 11)
    b.water_tank(6.9, 7.6, -4.6, r=0.95)
    if not lod:
        b.crates(6.4, 6.6, n=4)
        b.crates(-7.6, 6.6, n=3)
        # palete com sacos ao lado do portão
        b.B((0.2, 0.18, 6.6), (1.7, 0.16, 1.2), 'wood')
        for i in range(3):
            b.m.sphere((-0.3 + i * 0.5, 0.55, 6.6),
                       (0.34, 0.3, 0.42), b.U('parcel'),
                       seg=8, rings=5)
    return b


def build_fabrica(lod=False):
    """Fábrica do industrial: tijolo com janelas em arco, relógio
    na fachada, chaminé com faixas e fumacinha, tanque lateral
    — a silhueta que lê de longe no distrito."""
    b = Bld(FABRICA_COMBOS, lod=lod, ao_top=9.0)
    b.wx, b.wz = 8.1, 6.2
    b.base(16.9, 13.1)
    b.B((0, 3.9, 0), (16.2, 7.0, 12.4), 'wall')
    b.B((0, 7.25, 0), (16.5, 0.35, 12.7), 'cream')
    b.corner_pilasters(0.4, 7.4, name='cream')
    # pilastras de tijolo entre as janelas
    for px in (-5.4, -1.8, 1.8, 5.4):
        b.B((px, 3.9, 6.24), (0.55, 7.0, 0.16), 'wallDark')
        b.B((px, 3.9, -6.24), (0.55, 7.0, 0.16), 'wallDark')

    def arch_window(face, u, y, w=1.5, h=2.6):
        b.fbox(face, u, y, 0.04, w + 0.3, h, 0.16, 'cream')
        b.fpanel(face, u, y - 0.12, 0.13, w, h - 0.35, 'glass')
        # arco: meio-cilindro deitado na fachada
        if face == 'front':
            aseg = 7 if lod else 10
            b.m.cylinder((u, y + h / 2 - 0.32, 6.33), w / 2 + 0.15,
                         w / 2 + 0.15, 0.16, b.U('cream'), seg=aseg,
                         rot=rot_matrix(rx=90))
            b.m.cylinder((u, y + h / 2 - 0.32, 6.38), w / 2, w / 2,
                         0.14, b.U('glass'), seg=aseg,
                         rot=rot_matrix(rx=90))
        if not lod:
            b.fpanel(face, u, y - 0.12, 0.16, 0.08, h - 0.35, 'dark')
            b.fpanel(face, u, y - 0.12, 0.16, w, 0.08, 'dark')

    for u in (-7.0, -3.6, 3.6, 7.0):
        arch_window('front', u, 4.6)
    for face, us in (('right', (-3.6, 0.0, 3.6)),
                     ('left', (-3.6, 0.0, 3.6)),
                     ('back', (-5.5, -1.9, 1.9, 5.5))):
        for u in us:
            b.window(face, u, 4.6, w=1.4, h=2.2, shutters=False)
    # portão em arco + relógio acima
    b.fbox('front', 0, 2.2, 0.05, 3.6, 3.8, 0.2, 'cream')
    b.fpanel('front', 0, 2.05, 0.16, 3.1, 3.5, 'metalDark')
    b.m.cylinder((0, 3.82, 6.34), 1.8, 1.8, 0.2, b.U('cream'),
                 seg=12, rot=rot_matrix(rx=90))
    b.m.cylinder((0, 3.82, 6.40), 1.55, 1.55, 0.18,
                 b.U('metalDark'), seg=12, rot=rot_matrix(rx=90))
    if not lod:
        for i in range(7):
            b.fpanel('front', 0, 0.7 + i * 0.48, 0.19, 3.1, 0.07,
                     'dark')
    # relógio da fábrica
    b.m.cylinder((0, 6.35, 6.38), 0.85, 0.85, 0.22, b.U('cream'),
                 seg=14, rot=rot_matrix(rx=90))
    b.m.cylinder((0, 6.35, 6.46), 0.68, 0.68, 0.16, b.U('white'),
                 seg=14, rot=rot_matrix(rx=90))
    if not lod:
        b.B((0, 6.62, 6.58), (0.09, 0.52, 0.05), 'dark')
        b.B((0.2, 6.35, 6.58), (0.42, 0.09, 0.05), 'dark')
    # telhado + lanternim
    b.gable(17.0, 13.5, 7.4, 10.0, wall_w=16.2)
    b.B((0, 9.8, 0), (8.5, 0.7, 1.6), 'glass')
    b.B((0, 10.28, 0), (9.0, 0.2, 2.1), 'roofDark')
    # chaminé de tijolo nos fundos (direita) com faixas e fumaça
    cx, cz = 6.7, -4.4
    b.B((cx, 1.0, cz), (2.6, 2.0, 2.6), 'stone')
    seg = 10 if lod else 14
    y = 2.0
    for i in range(5):
        hseg = 2.75
        r0 = 1.05 - i * 0.09
        r1 = 1.05 - (i + 1) * 0.09
        name = 'wall' if i % 2 == 0 else 'cream'
        b.m.cylinder((cx, y + hseg / 2, cz), r0, r1, hseg,
                     b.U(name), seg=seg)
        y += hseg
    b.m.cylinder((cx, y + 0.22, cz), 0.72, 0.82, 0.45,
                 b.U('dark'), seg=seg)
    if not lod:  # fumacinha fofa (estática, leitura de longe)
        for i, (dx, dy, r) in enumerate(((0.3, 0.9, 0.55),
                                         (0.85, 1.6, 0.75),
                                         (1.6, 2.3, 0.95))):
            b.m.sphere((cx + dx, y + dy, cz), (r, r * 0.78, r),
                       b.U('white'), seg=9, rings=6)
    # silo vertical nos fundos (esquerda), saindo pelo telhado
    tx, tz = -6.7, -4.4
    b.m.cylinder((tx, 3.9, tz), 1.55, 1.55, 7.8, b.U('metal'),
                 seg=10 if lod else 14)
    b.m.cylinder((tx, 6.9, tz), 1.58, 1.58, 0.55, b.U('detail'),
                 seg=10 if lod else 14)
    b.m.cone((tx, 8.35, tz), 1.68, 1.1, b.U('metalDark'),
             seg=10 if lod else 14)
    if not lod:
        b.crates(6.6, 6.6, n=3)
        b.crates(-7.4, 6.6, n=4)
    return b


def build_farol():
    """Farol da Ilha do Farol: torre listrada vermelho/branco,
    galeria pousável, sala da lâmpada acesa, cúpula e a casinha
    do faroleiro ao lado. Origem no centro da torre, frente +z
    (porta); a casinha fica em +x."""
    b = Bld([], ao_top=12.0)
    # cores próprias (sem faixa de variantes: farol é único)
    for name, color in [('farolRed', 0xd64541),
                        ('farolRedDark', 0xb23a36),
                        ('lamp', 0xffd98a)]:
        b.atlas.color(name, color)
        b.fixed[name] = b.atlas.uv_fixed(name)
    m = b.m
    # base de pedra octogonal + caminho
    m.cylinder((0, 0.5, 0), 4.3, 4.0, 1.0, b.U('stone'), seg=8)
    m.cylinder((0, 1.08, 0), 3.5, 3.3, 0.25, b.U('stoneDark'), seg=8)
    for i in range(4):
        b.B((0, 0.09, 4.6 + i * 1.15), (1.5, 0.18, 0.95), 'stone')
    # torre afunilada em faixas
    y = 1.2
    bands = [('white', 3.6), ('farolRed', 3.4), ('white', 3.4),
             ('farolRed', 3.4), ('white', 3.2)]
    total = sum(h for _, h in bands)
    for name, hseg in bands:
        t0 = (y - 1.2) / total
        t1 = (y + hseg - 1.2) / total
        r0 = 2.75 - 0.85 * t0
        r1 = 2.75 - 0.85 * t1
        m.cylinder((0, y + hseg / 2, 0), r0, r1, hseg, b.U(name),
                   seg=14)
        y += hseg
    # porta em arco + janelinhas subindo em espiral
    b.B((0, 2.25, 2.62), (1.35, 2.5, 0.35), 'cream')
    b.B((0, 2.18, 2.74), (1.02, 2.3, 0.3), 'teal')
    m.cylinder((0, 3.42, 2.72), 0.68, 0.68, 0.35, b.U('cream'),
               seg=10, rot=rot_matrix(rx=90))
    m.cylinder((0, 3.42, 2.82), 0.51, 0.51, 0.3, b.U('teal'),
               seg=10, rot=rot_matrix(rx=90))
    b.B((0, 0.62, 3.15), (1.9, 0.28, 0.9), 'stone')
    for i, wy in enumerate((6.4, 10.2, 14.0, 17.2)):
        a = math.radians(50 + i * 95)
        r = 2.75 - 0.85 * ((wy - 1.2) / total)
        wx, wz = math.sin(a) * (r + 0.02), math.cos(a) * (r + 0.02)
        b.B((wx, wy, wz), (0.72, 1.05, 0.72), 'cream',
            rot=rot_matrix(ry=math.degrees(a)))
        b.B((wx * 1.03, wy, wz * 1.03), (0.5, 0.82, 0.5), 'glass',
            rot=rot_matrix(ry=math.degrees(a)))
    # galeria pousável com guarda-corpo
    gy = y  # 18.2
    m.cylinder((0, gy + 0.22, 0), 3.05, 2.85, 0.45, b.U('dark'),
               seg=14)
    m.cylinder((0, gy + 0.52, 0), 3.0, 3.0, 0.16, b.U('stone'),
               seg=14)
    for i in range(14):
        a = i / 14 * 2 * math.pi
        b.B((math.sin(a) * 2.88, gy + 1.05, math.cos(a) * 2.88),
            (0.09, 0.95, 0.09), 'dark')
    ring = [(math.sin(i / 28 * 2 * math.pi) * 2.88, gy + 1.52,
             math.cos(i / 28 * 2 * math.pi) * 2.88) for i in range(29)]
    m.tube(ring, [0.055] * 29, b.U('dark'), seg=6, cap_end=False)
    # sala da lâmpada: vidro, montantes, lâmpada acesa, cúpula
    ly = gy + 0.6
    m.cylinder((0, ly + 0.3, 0), 1.95, 1.95, 0.6, b.U('farolRed'),
               seg=14)
    m.cylinder((0, ly + 1.65, 0), 1.62, 1.62, 2.1, b.U('lamp'),
               seg=14)
    for i in range(8):
        a = i / 8 * 2 * math.pi
        b.B((math.sin(a) * 1.66, ly + 1.65, math.cos(a) * 1.66),
            (0.13, 2.2, 0.13), 'dark')
    m.cylinder((0, ly + 2.85, 0), 2.05, 1.9, 0.35, b.U('dark'),
               seg=14)
    m.cone((0, ly + 4.05, 0), 2.0, 2.1, b.U('farolRed'), seg=14)
    m.sphere((0, ly + 5.2, 0), (0.3, 0.3, 0.3), b.U('gold'),
             seg=9, rings=6)
    m.tube([(0, ly + 5.35, 0), (0, ly + 6.1, 0)], [0.035, 0.02],
           b.U('dark'), seg=5)
    # casinha do faroleiro (+x): parede branca, telha vermelha
    hx, hz = 6.4, 0.6
    b.wx, b.wz = 2.9, 2.5
    b.B((hx, 0.25, hz), (6.3, 0.5, 5.5), 'stone')
    b.B((hx, 2.0, hz), (5.8, 3.0, 5.0), 'white')
    b.B((hx, 3.55, hz), (6.05, 0.2, 5.25), 'cream')
    # telhado da casinha (gable manual deslocado, cor fixa)
    hw, hd, eave, ridge = 3.4, 3.1, 3.65, 5.6
    for s in (1, -1):
        for i in range(3):
            t0, t1 = i / 3, (i + 1) / 3
            z0, z1 = hz + s * hd * (1 - t0), hz + s * hd * (1 - t1)
            y0 = eave + (ridge - eave) * t0 + (0.06 if i else 0)
            y1 = eave + (ridge - eave) * t1
            name = 'farolRed' if i % 2 == 0 else 'farolRedDark'
            pts = [(hx - hw, y0, z0), (hx + hw, y0, z0),
                   (hx + hw, y1, z1), (hx - hw, y1, z1)]
            m.quad(pts, [b.U(name)] * 4, (0, 0.55, s),
                   [m.ao_at(p, 1.0) for p in pts])
        b.B((hx, eave - 0.06, hz + s * (hd - 0.05)),
            (hw * 2 + 0.06, 0.16, 0.24), 'cream')
    for s in (1, -1):
        m.panel([(hx + s * 2.9, eave - 0.3, hz - 2.5),
                 (hx + s * 2.9, eave - 0.3, hz + 2.5),
                 (hx + s * 2.9, ridge - 0.1, hz)],
                b.U('white'), (s, 0, 0))
    b.B((hx, ridge + 0.03, hz), (hw * 2 + 0.12, 0.17, 0.36),
        'farolRedDark')
    # porta/janelas da casinha (frente +z)
    b.B((hx - 1.5, 1.75, hz + 2.52), (1.15, 2.3, 0.18), 'cream')
    b.B((hx - 1.5, 1.72, hz + 2.62), (0.88, 2.1, 0.14), 'teal')
    b.B((hx + 1.5, 2.2, hz + 2.52), (1.35, 1.35, 0.18), 'cream')
    b.B((hx + 1.5, 2.2, hz + 2.62), (1.08, 1.08, 0.14), 'glass')
    for s in (-1, 1):
        b.B((hx + 1.5 + s * 0.95, 2.2, hz + 2.55), (0.42, 1.3, 0.12),
            'farolRed')
    b.B((hx + 2.92, 2.2, hz), (0.18, 1.2, 1.2), 'cream')
    b.B((hx + 3.02, 2.2, hz), (0.14, 0.95, 0.95), 'glass')
    # chaminézinha + arbustos + cerca de pedra
    b.B((hx + 2.0, 5.0, hz - 1.2), (0.55, 1.5, 0.55), 'stone')
    b.B((hx + 2.0, 5.82, hz - 1.2), (0.75, 0.18, 0.75), 'stoneDark')
    b.bush(hx - 3.3, hz + 2.6, 0.95)
    b.bush(-3.6, 3.4, 0.9)
    b.bush(3.8, -3.2, 0.8)
    return b


BUILDERS = {
    'casa': build_casa, 'sobrado': build_sobrado,
    'loja': build_loja, 'mercado': build_mercado,
    'galpao': build_galpao, 'fabrica': build_fabrica,
}


def emit(name, b, budget):
    metrics = static_glb(
        ASSETS / f'{name}.glb', name, b.m, b.atlas,
        extras={'build': 75,
                'origem': 'construído por peças retas (pipeline do '
                          'correio/prédio): atlas de paleta + AO'})
    metrics['beforeTris'] = 0
    metrics['beforeChars'] = 0
    metrics['budget'] = budget
    metrics['uniqueTris'] = metrics['tris']
    metrics['uniquePrimitives'] = 1
    print(name, metrics['tris'], 'tri,', metrics['bytes'], 'bytes,',
          'band', metrics['variantBandRows'])
    return metrics


if __name__ == '__main__':
    entries = {}
    for name, fn in BUILDERS.items():
        entries[name] = emit(name, fn(lod=False), BUDGETS[name])
        entries[name + '-lod'] = emit(name + '-lod', fn(lod=True),
                                      BUDGETS[name + '-lod'])
    entries['farol'] = emit('farol', build_farol(), BUDGETS['farol'])
    update_metrics(entries)
