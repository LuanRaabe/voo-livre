"""Folha de frames-chave da build 89 (skill threejs-animation).

Mostra o que a passada mudou: os ciclos do pombo/parceiro viraram
AnimationClips (batida, planeio, pousado, caminhada, dormir)
tocados por um AnimationMixer com crossfade entre estados. Os
frames aqui são os blends do crossfade — canais interpolados
entre os dois clips como o mixer faz (peso w de 0 a 1) — mais o
gráfico de pesos de uma transição batida -> planeio -> batida.

Replica wing_cycle de preview_animacoes_pombo.py (build 88),
que replica wingCycleAngles de src/birds/animation.ts; os clips
de src/birds/poseClips.ts amostram a mesma matemática.

Uso: python3 tools/assets-pipeline/preview_animacoes_pombo_build89.py
Saída: /tmp/preview-animacoes-pombo-build89.png +
referencias/preview-animacoes-pombo-build89.png.b64 (versionado).
"""
import base64
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from preview_animacoes_pombo import (
    fold_pose, head_bob, smooth, wing_cycle, wing_mats)
from preview_pombo import INK, SKY, axis_matrix, euler_yxz, quat_of
from preview_pombo_procedural import parse_color_glb, render

ROOT = Path(__file__).resolve().parents[2]
PLANEIO = (0.23, 0.33, 0.85, 0.10, 0.05)  # inner/outer/fan/twist/sweep


def blend_pose(phase, w_planeio, leg_deg=105):
    """Crossfade batida -> planeio: canais misturados pelo peso,
    igual ao PropertyMixer do three (soma dos pesos = 1)."""
    batida = wing_cycle(phase, 1.0)
    inner, outer, fan, twist, sweep = (
        b + (p - b) * w_planeio for b, p in zip(batida, PLANEIO))
    rot = {}
    for side, names in ((1, ('wingRInner', 'wingROuter')),
                        (-1, ('wingLInner', 'wingLOuter'))):
        im, om = wing_mats(side, inner, outer, fan, twist, sweep)
        rot[names[0]] = [('q', quat_of(im))]
        rot[names[1]] = [('q', quat_of(om))]
    rot['head'] = [('q', quat_of(euler_yxz(0, -0.16, 0)))]
    rot['legR'] = [('q', quat_of(axis_matrix([1, 0, 0], leg_deg)))]
    rot['legL'] = [('q', quat_of(axis_matrix([1, 0, 0], leg_deg)))]
    return rot


def main():
    model = parse_color_glb(ROOT / 'assets/pombo.glb')
    parceiro = parse_color_glb(ROOT / 'assets/parceiro.glb')
    W, H = 1760, 1760
    img = Image.new('RGB', (W, H), SKY)
    draw = ImageDraw.Draw(img)
    try:
        f_title = ImageFont.truetype(
            '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 30)
        f_small = ImageFont.truetype(
            '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 19)
    except Exception:
        f_title = f_small = ImageFont.load_default()
    draw.text((24, 14), 'Build 89 — skill threejs-animation: clips + '
              'mixer + crossfade (pombo/parceiro)',
              fill=INK, font=f_title)
    draw.text((24, 56), 'clips: batida · planeio · pousado · caminhada · '
              'dormir (LoopOnce+clamp) — amostrados da build 88',
              fill=INK, font=f_small)
    draw.text((24, 84), 'crossfade batida<->planeio 0,3 s · voo<->chão '
              '0,35 s · pousado<->caminhada 0,25 s · dormir 1,2/0,55 s',
              fill=INK, font=f_small)

    cells = []
    for r in range(3):
        for c in range(4):
            x0, y0 = 16 + c * 436, 124 + r * 410
            cells.append((x0, y0, x0 + 424, y0 + 398))
    labels = [
        'crossfade: batida (peso 1,0)', 'crossfade: peso planeio 0,33',
        'crossfade: peso planeio 0,66', 'crossfade: planeio (peso 1,0)',
        'parceiro: batida (mesmo clip)', 'parceiro: crossfade 0,5',
        'caminhada: cabeça segurada', 'caminhada: impulso',
        'dormir: entrando (sleepAmt 0,5)', 'dormir: clamp segurando',
        'acordar: crossfade de saída', 'pousado: respiração (clip)',
    ]

    # Linha 1: crossfade batida -> planeio em quatro pesos.
    for i, w in enumerate([0.0, 0.33, 0.66, 1.0]):
        render(img, draw, cells[i], model,
               blend_pose(math.pi * 0.85, w),
               yaw=-24, pitch=12, body_pitch=34, lift=0.42, scale=158)
    # Linha 2: parceiro compartilha os clips; caminhada sincronizada.
    render(img, draw, cells[4], parceiro, blend_pose(math.pi, 0.0),
           yaw=-24, pitch=12, body_pitch=34, lift=0.42, scale=158)
    render(img, draw, cells[5], parceiro, blend_pose(math.pi, 0.5),
           yaw=-24, pitch=12, body_pitch=34, lift=0.42, scale=158)
    for i, wp in enumerate([math.pi * 0.55, math.pi * 0.85]):
        bob = head_bob(wp)
        render(img, draw, cells[6 + i], model,
               fold_pose(head_off=(0, 0.02, bob * 0.15),
                         leg_r=math.degrees(math.sin(wp) * 0.62),
                         leg_l=math.degrees(math.sin(wp + math.pi) * 0.62)),
               yaw=90, pitch=4, lift=0.55, scale=205, tail_scale=0.62)
    # Linha 3: dormir (one-shot com clamp) e acordar.
    for i, amt in enumerate([0.5, 1.0, 0.45]):
        render(img, draw, cells[8 + i], model,
               fold_pose(head_yaw=1.25 * amt,
                         head_pitch=0.02 + 0.56 * amt,
                         head_roll=0.45 * amt,
                         head_off=(0.07 * amt, -0.22 * amt, -0.26 * amt),
                         tail_pitch=-0.18 * amt),
               yaw=-55, pitch=10, body_pitch=8 * amt, lift=0.50,
               scale=205, tail_scale=0.62)
    render(img, draw, cells[11], model, fold_pose(),
           yaw=-30, pitch=8, lift=0.55, scale=205, tail_scale=0.62)

    for cell, label in zip(cells, labels):
        draw.text((cell[0] + 10, cell[1] + 4), label, fill=INK,
                  font=f_small)

    # Gráfico de pesos: batida -> planeio -> batida (crossFadeTo).
    gx0, gy0, gx1, gy1 = 60, 1400, W - 60, 1680
    draw.rectangle([gx0, gy0, gx1, gy1], outline=INK, width=2)
    draw.text((gx0 + 12, gy0 + 8), 'pesos do mixer: batida (azul) × '
              'planeio (verde) — crossfade de 0,3 s, soma = 1',
              fill=INK, font=f_small)

    def weight_batida(t):
        if t < 1.0:
            return 1.0
        if t < 1.3:
            return 1.0 - smooth((t - 1.0) / 0.3)
        if t < 2.2:
            return 0.0
        if t < 2.5:
            return smooth((t - 2.2) / 0.3)
        return 1.0

    for name, fn, color in (
            ('batida', weight_batida, (38, 92, 168)),
            ('planeio', lambda t: 1 - weight_batida(t), (46, 140, 72))):
        pts = []
        for px in range(gx0 + 20, gx1 - 20):
            t = (px - gx0 - 20) / (gx1 - gx0 - 40) * 3.2
            y = gy1 - 30 - fn(t) * (gy1 - gy0 - 90)
            pts.append((px, y))
        draw.line(pts, fill=color, width=4)
    for t, label in ((0.5, 'batendo'), (1.65, 'planando'),
                     (2.85, 'batendo')):
        px = gx0 + 20 + t / 3.2 * (gx1 - gx0 - 40)
        draw.text((px - 40, gy1 - 26), label, fill=INK, font=f_small)

    out = Path('/tmp/preview-animacoes-pombo-build89.png')
    img.save(out)
    (ROOT / 'referencias/preview-animacoes-pombo-build89.png.b64') \
        .write_text(base64.b64encode(out.read_bytes()).decode())
    print(out, out.stat().st_size)


if __name__ == '__main__':
    main()
