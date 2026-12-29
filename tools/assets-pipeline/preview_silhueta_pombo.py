"""Silhueta chapada lado/frente/cima do pombo pousado (build 90):
antes (GLB salvo em /tmp/pombo-antes) x depois (assets/pombo.glb),
com os recortes da folha de referência ao lado, mesma escala.
Uso: python3 tools/assets-pipeline/preview_silhueta_pombo.py [saida.png]
"""
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).parent))
from preview_pombo import PIGEON_FOLD, pose
from preview_pombo_procedural import parse_color_glb, pose_positions

ROOT = Path(__file__).resolve().parents[2]
SKY = (168, 205, 235)
INK = (23, 48, 66)
SIL = (30, 42, 56)


def landed_positions(model):
    pos = pose_positions(model, pose('fold', fold=PIGEON_FOLD))
    # cauda estreita pousado (generatedModel: 0,52 + spread*0,58)
    ti = model['names'].index('tail')
    w = np.where(model['joints'] == ti, model['weights'], 0).sum(axis=1)
    pos[:, 0] *= (1 - w * (1 - 0.58))
    # pitchGroup pousado: rotation.x = 0,10 rad
    c, s = math.cos(0.10), math.sin(0.10)
    r = np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
    return pos @ r.T


def draw_sil(draw, box, model, view, scale=300):
    pos = landed_positions(model)
    if view == 'lado':      # z -> x (bico pra direita), y -> y
        pts2 = np.stack([pos[:, 2], pos[:, 1]], axis=1)
    elif view == 'frente':  # x -> x, y -> y
        pts2 = np.stack([pos[:, 0], pos[:, 1]], axis=1)
    else:                   # cima: x -> x, z -> y (bico pra cima)
        pts2 = np.stack([pos[:, 0], pos[:, 2]], axis=1)
    cx = (box[0] + box[2]) / 2
    cy = (box[1] + box[3]) / 2
    # centra pelo bbox pra comparar forma, não posição
    mid = (pts2.max(axis=0) + pts2.min(axis=0)) / 2
    sx = cx + (pts2[:, 0] - mid[0]) * scale
    sy = cy - (pts2[:, 1] - mid[1]) * scale
    for a, b, c in model['tris']:
        draw.polygon([(sx[a], sy[a]), (sx[b], sy[b]), (sx[c], sy[c])],
                     fill=SIL)
    w = pts2[:, 0].max() - pts2[:, 0].min()
    h = pts2[:, 1].max() - pts2[:, 1].min()
    return w, h


def main():
    antes = parse_color_glb('/tmp/pombo-antes/pombo.glb')
    depois = parse_color_glb(ROOT / 'assets/pombo.glb')
    parceiro = parse_color_glb(ROOT / 'assets/parceiro.glb')
    ref_path = ROOT / 'referencias' / 'pombo-referencia-poses.png'
    if ref_path.exists():
        ref = Image.open(ref_path)
    else:  # originals vivem em .b64 no repo
        import base64
        import io
        raw = base64.b64decode(
            (ROOT / 'referencias'
             / 'pombo-referencia-poses.png.b64').read_text())
        ref = Image.open(io.BytesIO(raw))
    W, H = 1800, 1250
    img = Image.new('RGB', (W, H), SKY)
    draw = ImageDraw.Draw(img)
    try:
        f_t = ImageFont.truetype(
            '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 30)
        f_s = ImageFont.truetype(
            '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 20)
    except Exception:
        f_t = f_s = ImageFont.load_default()
    draw.text((24, 14), 'Build 90 — contorno corpo/cabeça: '
              'referência × antes (89) × depois, silhueta chapada',
              fill=INK, font=f_t)
    cols = ['referência', 'antes (build 89)', 'depois (build 90)']
    rows = [('lado', 'pousado lado'), ('frente', 'pousado frente'),
            ('cima', 'por cima (pousado)')]
    cw, chh = 588, 386
    for ci, label in enumerate(cols):
        draw.text((24 + ci * cw, 56), label, fill=INK, font=f_s)
    # recortes da referência (folha 1600x1600): frente, lado, cima
    crops = {'frente': (150, 170, 490, 600), 'lado': (600, 170, 1030, 600),
             'cima': (0, 660, 560, 1140)}
    for ri, (view, label) in enumerate(rows):
        y0 = 92 + ri * chh
        draw.text((24, y0), label, fill=INK, font=f_s)
        if ref is not None:
            crop = ref.crop(crops[view])
            crop.thumbnail((cw - 40, chh - 40))
            img.paste(crop, (24 + (cw - crop.width) // 2,
                             y0 + 26 + (chh - 40 - crop.height) // 2))
        for ci, model in ((1, antes), (2, depois)):
            box = (24 + ci * cw, y0 + 26, 24 + (ci + 1) * cw - 16,
                   y0 + chh - 8)
            scale = 235 if view == 'lado' else 215
            w, h = draw_sil(draw, box, model, view, scale)
            draw.text((box[0] + 6, box[3] - 26),
                      f'{w:.2f} x {h:.2f} (larg/alt {w / h:.2f})',
                      fill=INK, font=f_s)
    out = Path(sys.argv[1] if len(sys.argv) > 1
               else '/tmp/silhueta-pombo-build90.png')
    img.save(out)
    print(out, out.stat().st_size)
    # parceiro herda a mesma geometria: confere que gerou igual
    pa = landed_positions(parceiro)
    de = landed_positions(depois)
    print('parceiro bbox', np.round(pa.max(axis=0) - pa.min(axis=0), 3),
          'pombo bbox', np.round(de.max(axis=0) - de.min(axis=0), 3))


if __name__ == '__main__':
    main()
