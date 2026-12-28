"""Folha de prova do correio construído (build 71): correio novo
(peças retas, como os prédios) x barraquinha de feira no mesmo
ângulo e na mesma altura de tela, antes (Hunyuan, build 70) x
depois, fachadas e o atlas de paleta embutido no GLB.
Rasterizador sem GPU que amostra a textura por pixel via UV,
como o preview_criaturas.

Uso: python3 tools/assets-pipeline/preview_correio.py [antes.glb]
Saída: /tmp/preview-correio-construido.png +
referencias/preview-correio-construido.png.b64 (versionado).
"""
import base64
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from preview_criaturas import parse_glb, render_cell, font

ROOT = Path(__file__).resolve().parents[2]
SKY = (168, 220, 245)
INK = (23, 48, 66)


def draw_model(img, draw, cell, name, path=None, yaw=-32, pitch=16):
    m = parse_glb(name, path)
    pos, tris = m['pos'], m['tris']
    h = pos[:, 1].max() - pos[:, 1].min()
    w = max(pos[:, 0].max() - pos[:, 0].min(),
            pos[:, 2].max() - pos[:, 2].min())
    cw, ch = cell[2] - cell[0], cell[3] - cell[1]
    scale = min((ch - 70) / h, (cw - 50) / (w * 1.3))
    light = np.array([0.45, 0.8, 0.4])
    light = light / np.linalg.norm(light)
    k = 0.58 + 0.42 * np.maximum(0, m['normals'] @ light)
    colors = np.full((len(pos), 3), 255.0) * m['ao'] * k[:, None]
    render_cell(img, draw, cell, pos, tris, colors, scale,
                yaw_deg=yaw, pitch_deg=pitch, uv=m['uv'],
                atlas=m['atlas'], smooth=True)
    return m


def main():
    antes = sys.argv[1] if len(sys.argv) > 1 else None
    W, H = 1800, 1350
    img = Image.new('RGB', (W, H), SKY)
    draw = ImageDraw.Draw(img)
    f_title, f_label = font(30), font(22)
    draw.text((28, 18), 'Correio dos pombos — construído por peças '
              '(build 71)', fill=INK, font=f_title)
    # linha 1: correio x barraquinha, mesmo ângulo/altura de tela
    draw.text((28, 62), 'correio novo (peças retas)', fill=INK,
              font=f_label)
    draw.text((628, 62), 'barraquinha de feira (referência)',
              fill=INK, font=f_label)
    m = draw_model(img, draw, (0, 90, 600, 640), 'correio')
    draw_model(img, draw, (600, 90, 1200, 640), 'barraca')
    # atlas embutido
    draw.text((1228, 62), 'atlas de paleta embutido no GLB', fill=INK, font=f_label)
    atlas = m['atlas'].resize((540, 540), Image.NEAREST)
    img.paste(atlas, (1230, 95))
    # linha 2: antes x depois + fachadas
    y0 = 660
    if antes:
        draw.text((28, y0), 'antes (Hunyuan, build 70)', fill=INK,
                  font=f_label)
        draw_model(img, draw, (0, y0 + 28, 450, H - 10),
                   'correio-antes', antes)
    draw.text((478, y0), 'depois — frente', fill=INK, font=f_label)
    draw_model(img, draw, (450, y0 + 28, 900, H - 10), 'correio',
               yaw=0, pitch=8)
    draw.text((928, y0), 'depois — lateral das caixas', fill=INK,
              font=f_label)
    draw_model(img, draw, (900, y0 + 28, 1350, H - 10), 'correio',
               yaw=-90, pitch=8)
    draw.text((1378, y0), 'depois — fundos', fill=INK, font=f_label)
    draw_model(img, draw, (1350, y0 + 28, 1800, H - 10), 'correio',
               yaw=180, pitch=8)
    out = Path('/tmp/preview-correio-construido.png')
    img.save(out)
    b64 = base64.b64encode(out.read_bytes()).decode()
    (ROOT / 'referencias' / 'preview-correio-construido.png.b64') \
        .write_text(b64)
    print(out, out.stat().st_size)


if __name__ == '__main__':
    main()
