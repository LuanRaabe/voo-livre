"""Folha de frames-chave das animações do pombo/parceiro (build 88).

Replica a cinemática nova de src/birds/animation.ts
(wingCycleAngles: leque abrindo/fechando, torção das primárias,
varredura do ciclo) e de generatedModel.ts (ordem das rotações),
renderizando os frames-chave de cada animação ao lado da folha
de poses de referência (referencias/pombo-referencia-poses).

Uso: python3 tools/assets-pipeline/preview_animacoes_pombo.py
Saída: /tmp/preview-animacoes-pombo.png +
referencias/preview-animacoes-pombo.png.b64 (versionado).
"""
import base64
import io
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from preview_pombo import SKY, INK, PIGEON_FOLD, wing_matrix, axis_matrix, \
    quat_of, euler_yxz
from preview_pombo_procedural import parse_color_glb, render, render_dorsal

ROOT = Path(__file__).resolve().parents[2]
SPINE = [0, 0.72, 0.69]
DORSAL = [0, 0.69, -0.72]


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def wing_cycle(phase, env=1.0, glide_v=0.23):
    """Réplica de wingCycleAngles (animation.ts, build 88)."""
    blend = smooth(min(env, 1.0))
    sin, cos = math.sin(phase), math.cos(phase)
    wave = sin + 0.10 * math.sin(2 * phase + 0.5)
    amp = 0.78 * env
    inner = glide_v + (wave * amp - glide_v) * blend
    lag = math.sin(phase - 0.55) + 0.13 * math.sin(2 * phase - 0.6)
    outer = (glide_v + 0.10) + (wave * amp * 0.72 + lag * 0.46 * env
                                - glide_v - 0.10) * blend
    fan_cycle = (0.5 - 0.5 * cos) ** 1.35
    fan = 0.85 + (0.18 + 0.82 * fan_cycle - 0.85) * blend
    twist = 0.10 + (-0.46 * cos * min(env, 1.15) - 0.10) * blend
    sweep = 0.05 + (-0.17 * cos * min(env, 1.15) - 0.05) * blend
    return inner, outer, fan, twist, sweep


def head_bob(walk_phase):
    """Réplica de pigeonHeadBob (animation.ts, build 88)."""
    u = (walk_phase / math.pi) % 1.0
    if u < 0.58:
        return 1 + (-0.72 - 1) * smooth(u / 0.58)
    if u < 0.8:
        return -0.72 + (1 + 0.72) * smooth((u - 0.58) / 0.22)
    return 1.0


def wing_mats(side, inner, outer, fan, twist, sweep):
    """Ordem de rotações do generatedModel.ts (build 88)."""
    flight = wing_matrix(side, [1, 0.02, -0.05], DORSAL, side > 0)
    span_i = axis_matrix(SPINE, math.degrees(side * inner))[:3, :3] \
        @ np.array([side, 0, 0], dtype=float)
    inner_m = (axis_matrix(DORSAL, math.degrees(side * sweep))
               @ axis_matrix(SPINE, math.degrees(side * inner))
               @ axis_matrix(span_i, math.degrees(side * twist))
               @ flight)
    span_o = axis_matrix(SPINE, math.degrees(side * outer))[:3, :3] \
        @ np.array([side, 0, 0], dtype=float)
    outer_world = (axis_matrix(DORSAL, math.degrees(side * sweep * 1.25))
                   @ axis_matrix(SPINE, math.degrees(side * outer))
                   @ axis_matrix(span_o, math.degrees(side * twist * 1.35))
                   @ axis_matrix(DORSAL,
                                 math.degrees(side * (fan - 0.45) * 0.22))
                   @ flight)
    return inner_m, np.linalg.inv(inner_m) @ outer_world


def flight_pose(phase, env=1.0, fan_floor=0.0, head_pitch=-0.16,
                leg_deg=90, tail_pitch=0.0):
    inner, outer, fan, twist, sweep = wing_cycle(phase, env)
    fan = max(fan, fan_floor)
    rot = {}
    for side, names in ((1, ('wingRInner', 'wingROuter')),
                        (-1, ('wingLInner', 'wingLOuter'))):
        im, om = wing_mats(side, inner, outer, fan, twist, sweep)
        rot[names[0]] = [('q', quat_of(im))]
        rot[names[1]] = [('q', quat_of(om))]
    rot['head'] = [('q', quat_of(euler_yxz(0, head_pitch, 0)))]
    rot['legR'] = [('q', quat_of(axis_matrix([1, 0, 0], leg_deg)))]
    rot['legL'] = [('q', quat_of(axis_matrix([1, 0, 0], leg_deg)))]
    if tail_pitch:
        rot['tail'] = [('q', quat_of(axis_matrix([1, 0, 0],
                                                 math.degrees(tail_pitch))))]
    return rot


def fold_pose(head_yaw=0.0, head_pitch=0.02, head_roll=0.0,
              head_off=(0, 0, 0), leg_r=0.0, leg_l=0.0,
              tail_pitch=0.0, lift_side=0):
    from preview_pombo import wing_pose
    rot = {}
    for side, names in ((1, ('wingRInner', 'wingROuter')),
                        (-1, ('wingLInner', 'wingLOuter'))):
        if lift_side == side:  # coçar sob a asa: asa levantada (qUp)
            inner = wing_matrix(side, [0.40, 0.88, 0.10],
                                [0.10, 0.30, 0.95], side > 0)
            outer_w = wing_matrix(side, [0.26, 0.93, 0.02],
                                  [0.08, 0.30, 0.95], side > 0)
            rot[names[0]] = [('q', quat_of(inner))]
            rot[names[1]] = [('q', quat_of(np.linalg.inv(inner) @ outer_w))]
        else:
            im, om = wing_pose(side, 'fold', fold=PIGEON_FOLD)
            rot[names[0]] = [('q', quat_of(im))]
            rot[names[1]] = [('q', quat_of(om))]
    m = euler_yxz(head_yaw, head_pitch, head_roll)
    m[:3, 3] = head_off
    rot['head'] = [('m', m)]
    rot['legR'] = [('q', quat_of(axis_matrix([1, 0, 0], leg_r)))]
    rot['legL'] = [('q', quat_of(axis_matrix([1, 0, 0], leg_l)))]
    if tail_pitch:
        rot['tail'] = [('q', quat_of(axis_matrix([1, 0, 0],
                                                 math.degrees(tail_pitch))))]
    return rot


def main():
    model = parse_color_glb(ROOT / 'assets/pombo.glb')
    parceiro = parse_color_glb(ROOT / 'assets/parceiro.glb')
    W, H = 1760, 2020
    img = Image.new('RGB', (W, H), SKY)
    draw = ImageDraw.Draw(img)
    try:
        f_title = ImageFont.truetype(
            '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 30)
        f_small = ImageFont.truetype(
            '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 19)
    except Exception:
        f_title = f_small = ImageFont.load_default()
    draw.text((24, 14), 'Build 88 — animações do pombo: frames-chave '
              '× poses de referência', fill=INK, font=f_title)
    # Faixa da referência (folha de poses gerada na build 87).
    ref_b64 = (ROOT / 'referencias/pombo-referencia-poses.png.b64') \
        .read_text()
    ref = Image.open(io.BytesIO(base64.b64decode(ref_b64))).convert('RGB')
    ref.thumbnail((760, 300))
    img.paste(ref, (24, 56))
    draw.text((800, 64), 'referência: pousado frente/lado, voo batendo,',
              fill=INK, font=f_small)
    draw.text((800, 90), 'planeio por cima, asa dobrada, ciscando, dormindo',
              fill=INK, font=f_small)
    draw.text((800, 128), 'batida: descida abre o leque e prona; subida',
              fill=INK, font=f_small)
    draw.text((800, 154), 'fecha o leque, flexiona e supina (recuperação)',
              fill=INK, font=f_small)

    cells = []
    for r in range(4):
        for c in range(4):
            x0, y0 = 16 + c * 436, 372 + r * 410
            cells.append((x0, y0, x0 + 424, y0 + 398))
    labels = [
        'batida: topo (leque fechando)', 'batida: descida (leque abrindo)',
        'batida: fundo (leque total)', 'batida: subida (recuperação)',
        'planeio em V por cima', 'flare de pouso (freio)',
        'parceiro: descida da batida', 'planeio de lado',
        'andar: cabeça segurada', 'andar: impulso da cabeça',
        'ciscar: golpe no chão', 'ciscar: volta lenta',
        'dormindo: cabeça recolhida', 'idle: olhar sacádico',
        'idle: coçar sob a asa', 'idle: coçar as costas',
    ]
    for cell, label in zip(cells, labels):
        draw.text((cell[0] + 10, cell[1] + 4), label, fill=INK,
                  font=f_small)

    # Linha 1: ciclo da batida (fases do wingCycleAngles).
    for i, phase in enumerate([math.pi / 2, math.pi, 3 * math.pi / 2, 0.0]):
        render(img, draw, cells[i], model, flight_pose(phase, leg_deg=105),
               yaw=-24, pitch=12, body_pitch=34, lift=0.42, scale=158)
    # Linha 2: planeio / flare / parceiro.
    render_dorsal(img, draw, cells[4], model,
                  flight_pose(0.0, env=0.0, leg_deg=120), scale=118)
    render(img, draw, cells[5], model,
           flight_pose(math.pi * 0.85, env=1.18, fan_floor=1.0,
                       head_pitch=0.35, leg_deg=-25, tail_pitch=-0.38),
           yaw=-35, pitch=8, body_pitch=44, lift=0.40, scale=158,
           tail_scale=1.10)
    render(img, draw, cells[6], parceiro,
           flight_pose(math.pi, leg_deg=105),
           yaw=-24, pitch=12, body_pitch=34, lift=0.42, scale=158)
    render(img, draw, cells[7], model,
           flight_pose(0.0, env=0.0, leg_deg=120),
           yaw=90, pitch=6, body_pitch=34, lift=0.45, scale=175,
           tail_scale=1.02)
    # Linha 3: andar (balanço segurar-impulsionar) e ciscar.
    for i, wp in enumerate([math.pi * 0.55, math.pi * 0.85]):
        bob = head_bob(wp)
        render(img, draw, cells[8 + i], model,
               fold_pose(head_off=(0, 0.02, bob * 0.15),
                         leg_r=math.degrees(math.sin(wp) * 0.62),
                         leg_l=math.degrees(math.sin(wp + math.pi) * 0.62)),
               yaw=90, pitch=4, lift=0.55, scale=205, tail_scale=0.62)
    render(img, draw, cells[10], model,
           fold_pose(head_pitch=1.05, head_off=(0, -0.58, 0.10),
                     tail_pitch=0.42),
           yaw=90, pitch=4, body_pitch=-18, lift=0.66, scale=205,
           tail_scale=0.62)
    render(img, draw, cells[11], model,
           fold_pose(head_pitch=0.45, head_off=(0, -0.20, 0.05),
                     tail_pitch=0.2),
           yaw=90, pitch=4, body_pitch=-7, lift=0.58, scale=205,
           tail_scale=0.62)
    # Linha 4: dormir / idle.
    render(img, draw, cells[12], model,
           fold_pose(head_yaw=1.25, head_pitch=0.58, head_roll=0.45,
                     head_off=(0.07, -0.22, -0.26), tail_pitch=-0.18),
           yaw=-55, pitch=10, body_pitch=8, lift=0.50, scale=205,
           tail_scale=0.62)
    render(img, draw, cells[13], model,
           fold_pose(head_yaw=1.12, head_roll=0.34),
           yaw=0, pitch=6, lift=0.55, scale=205, tail_scale=0.62)
    render(img, draw, cells[14], model,
           fold_pose(head_yaw=1.35, head_pitch=0.58, head_roll=0.65,
                     head_off=(0, -0.18, -0.13), lift_side=1),
           yaw=-30, pitch=8, lift=0.55, scale=195, tail_scale=0.62)
    render(img, draw, cells[15], model,
           fold_pose(head_yaw=1.95, head_pitch=0.62, head_roll=0.5,
                     head_off=(0, -0.10, -0.21)),
           yaw=90, pitch=6, lift=0.55, scale=205, tail_scale=0.62)

    out = Path('/tmp/preview-animacoes-pombo.png')
    img.save(out)
    (ROOT / 'referencias/preview-animacoes-pombo.png.b64').write_text(
        base64.b64encode(out.read_bytes()).decode())
    print(out, out.stat().st_size)


if __name__ == '__main__':
    main()
