"""Folhas de prova das construções dos distritos (build 75):
1) debug — cada construção em 3/4 + variantes de cor/telhado;
2) distritos — cenas compostas (rua residencial, comercial/
feira, industrial, Ilha do Farol) com os mesmos GLBs do jogo.
Rasterizador sem GPU do preview_criaturas (amostra o atlas por
pixel via UV, como o jogo/debug).

Uso: python3 tools/assets-pipeline/preview_construcoes.py
Saída: /tmp/folha-construcoes-debug-build75.png +
/tmp/folha-construcoes-distritos-build75.png e os .b64
versionados em referencias/.
"""
import base64
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from preview_criaturas import parse_glb, render_cell, font

ROOT = Path(__file__).resolve().parents[2]
SKY = (168, 220, 245)
INK = (23, 48, 66)
BAND = 5 / 16  # faixa de variantes (5 linhas) das construções

_cache = {}


def model(name):
    if name not in _cache:
        _cache[name] = parse_glb(name)
    return _cache[name]


def shifted_uv(m, variant):
    uv = m['uv'].copy()
    if variant:
        uv[uv[:, 1] < BAND, 0] += variant / 16
    return uv


def colors_of(m, normals=None):
    light = np.array([0.45, 0.8, 0.4])
    light = light / np.linalg.norm(light)
    n = m['normals'] if normals is None else normals
    k = 0.58 + 0.42 * np.maximum(0, n @ light)
    return np.full((len(m['pos']), 3), 255.0) * m['ao'] * k[:, None]


def draw_one(img, draw, cell, name, variant=0, yaw=-32, pitch=16,
             scale=None):
    m = model(name)
    pos = m['pos']
    h = pos[:, 1].max() - pos[:, 1].min()
    w = max(pos[:, 0].max() - pos[:, 0].min(),
            pos[:, 2].max() - pos[:, 2].min())
    cw, ch = cell[2] - cell[0], cell[3] - cell[1]
    if scale is None:
        scale = min((ch - 64) / h, (cw - 44) / (w * 1.25))
    render_cell(img, draw, cell, pos, m['tris'], colors_of(m), scale,
                yaw_deg=yaw, pitch_deg=pitch, uv=shifted_uv(m, variant),
                atlas=m['atlas'], smooth=True)
    return scale


def draw_scene(img, draw, cell, placements, ground, road,
               yaw=-30, pitch=17):
    """placements: (nome, variante, x, z, escala, ry_graus) em
    coordenadas de cena (metros). Desenha do fundo pra frente;
    pontos fictícios nos extremos da cena fixam o centro que o
    render_cell usa, pra composição não se desfazer."""
    x0, y0, x1, y1 = cell
    # chão + rua (trapézio em perspectiva simples)
    horizon = y0 + (y1 - y0) * 0.30
    draw.rectangle([x0, horizon, x1, y1], fill=ground)
    draw.polygon([(x0 + (x1 - x0) * 0.16, y1),
                  (x0 + (x1 - x0) * 0.84, y1),
                  (x0 + (x1 - x0) * 0.64, horizon + 30),
                  (x0 + (x1 - x0) * 0.36, horizon + 30)], fill=road)
    # extremos da cena (com margem) pros pontos fictícios
    xs = [p[2] for p in placements]
    zs = [p[3] for p in placements]
    lo = np.array([min(xs) - 11, 0, min(zs) - 9])
    hi = np.array([max(xs) + 11, 0, max(zs) + 11])
    span_x = hi[0] - lo[0]
    scale = (x1 - x0 - 30) / (span_x * 1.02)
    # fundo primeiro: z menor (longe) desenha antes
    for name, variant, px, pz, s, ry in sorted(
            placements, key=lambda p: p[3]):
        m = model(name)
        a = math.radians(ry)
        rot = np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0],
                        [-math.sin(a), 0, math.cos(a)]])
        pos = (m['pos'] * s) @ rot.T + np.array([px, 0, pz])
        normals = m['normals'] @ rot.T
        # pontos fictícios degenerados nos extremos da cena
        pos2 = np.vstack([pos, lo, hi])
        tris2 = np.vstack([m['tris'],
                           [[len(pos), len(pos), len(pos)],
                            [len(pos) + 1] * 3]])
        cols = np.vstack([colors_of(m, normals),
                          [[255, 255, 255]] * 2])
        uv = np.vstack([shifted_uv(m, variant), [[0, 0]] * 2])
        render_cell(img, draw, cell, pos2, tris2, cols, scale,
                    yaw_deg=yaw, pitch_deg=pitch, ground=False,
                    uv=uv, atlas=m['atlas'], smooth=True)


def folha_debug():
    W, H = 1920, 1780
    img = Image.new('RGB', (W, H), SKY)
    draw = ImageDraw.Draw(img)
    f_title, f_label, f_small = font(32), font(23), font(19)
    draw.text((28, 18), 'Construções dos distritos — debug '
              '(build 75)', fill=INK, font=f_title)
    draw.text((28, 58), 'construídas por peças como o correio: '
              'atlas de paleta + AO, variantes de cor/telhado',
              fill=INK, font=f_small)
    items = [
        ('casa', 'Casa (residencial)'),
        ('sobrado', 'Sobrado (residencial)'),
        ('loja', 'Loja (comercial)'),
        ('mercado', 'Mercado (comercial/feira)'),
        ('galpao', 'Galpão (industrial)'),
        ('fabrica', 'Fábrica (industrial)'),
        ('farol', 'Farol (Ilha do Farol)'),
    ]
    # grade 4x2 de modelos grandes
    cw, ch = W // 4, 520
    for i, (name, label) in enumerate(items):
        cx, cy = (i % 4) * cw, 96 + (i // 4) * ch
        draw.text((cx + 18, cy + 6), label, fill=INK, font=f_label)
        draw_one(img, draw, (cx, cy + 34, cx + cw, cy + ch), name)
    # variantes: casa/sobrado/loja/galpao nas 6 cores
    vy = 96 + 2 * ch + 8
    draw.text((28, vy), 'variantes (coluna do atlas: parede + '
              'telhado + detalhe)', fill=INK, font=f_label)
    rows = [('casa', 'casa'), ('loja', 'loja'), ('galpao', 'galpão')]
    rh = (H - vy - 44) // len(rows)
    for r, (name, label) in enumerate(rows):
        ry = vy + 40 + r * rh
        draw.text((28, ry + rh // 2 - 12), label, fill=INK,
                  font=f_small)
        for v in range(6):
            cx = 130 + v * ((W - 150) // 6)
            draw_one(img, draw,
                     (cx, ry, cx + (W - 150) // 6, ry + rh),
                     name, variant=v, yaw=-26, pitch=14)
    return img


def folha_distritos():
    W, H = 1920, 1320
    img = Image.new('RGB', (W, H), SKY)
    draw = ImageDraw.Draw(img)
    f_title, f_label = font(32), font(24)
    draw.text((28, 18), 'Construções nos distritos da ilha '
              '(build 75)', fill=INK, font=f_title)
    cw, ch = W // 2, (H - 80) // 2
    scenes = [
        ('Bairro residencial — casas e sobrados', (110, 175, 105),
         (84, 90, 96), [
             ('sobrado', 0, -19, -6, 1.0, 0),
             ('casa', 1, -6.5, -7, 1.0, 0),
             ('sobrado', 3, 6, -6, 1.0, 0),
             ('casa', 2, 18, -7, 1.0, 0),
             ('casa', 4, -11, 9, 1.0, 180),
             ('sobrado', 5, 0, 10, 1.0, 180),
             ('casa', 0, 11, 9, 1.0, 180),
         ]),
        ('Comercial / feira — lojas e mercado', (214, 178, 128),
         (84, 90, 96), [
             ('loja', 0, -19, -5, 1.0, 0),
             ('mercado', 1, -3, -7, 1.0, 0),
             ('loja', 3, 13, -5, 1.0, 0),
             ('barraca', 0, -13, 7, 1.0, 0),
             ('barraca', 1, -7, 8, 1.0, 0),
             ('loja', 5, 2, 9, 1.0, 180),
             ('barraca', 2, 10, 7, 1.0, 180),
             ('barraca', 3, 16, 8, 1.0, 180),
         ]),
        ('Industrial — galpões e fábricas (o gato mora aqui)',
         (168, 168, 160), (76, 82, 88), [
             ('galpao', 0, -20, -8, 1.0, 0),
             ('fabrica', 0, 0, -10, 1.0, 0),
             ('galpao', 4, 20, -8, 1.0, 0),
             ('fabrica', 3, -10, 10, 1.0, 180),
             ('galpao', 1, 9, 11, 1.0, 180),
         ]),
        ('Ilha do Farol', (120, 185, 110), (238, 217, 164), [
             ('farol', 0, -4, -2, 1.0, -18),
             ('palmeira', 0, 12, 4, 1.1, 0),
             ('palmeira', 1, -16, 6, 1.0, 40),
             ('arvore', 0, 16, -6, 1.2, 0),
         ]),
    ]
    for i, (label, ground, road, placements) in enumerate(scenes):
        cx, cy = (i % 2) * cw, 72 + (i // 2) * ch
        draw.text((cx + 18, cy + 8), label, fill=INK, font=f_label)
        draw_scene(img, draw, (cx + 8, cy + 42, cx + cw - 8, cy + ch),
                   placements, ground, road)
    return img


def save(img, name):
    out = Path('/tmp') / name
    img.save(out)
    b64 = base64.b64encode(out.read_bytes()).decode()
    (ROOT / 'referencias' / (name + '.b64')).write_text(b64)
    print(out, out.stat().st_size)


if __name__ == '__main__':
    save(folha_debug(), 'folha-construcoes-debug-build75.png')
    save(folha_distritos(), 'folha-construcoes-distritos-build75.png')
