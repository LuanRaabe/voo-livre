#!/usr/bin/env python3
"""Preview build 29: retrovisores do carro piloto, antes × depois,
com close em frente, 3/4, lateral e traseira 3/4 (face do espelho),
renderizado por software com a mesma câmera/luz do preview.py.
Saída: referencias/preview-build29-retrovisores.png
Uso: python3 tools/car-pilot/preview_mirrors.py [glb-antes]
     (padrão: /tmp/carro-piloto-antes.glb, cópia da build 28)
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).parent))
from preview import load_pilot, render  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
CELL_W, CELL_H = 560, 430
HEADER, REF_BAND, FOOTER = 64, 300, 76
MIRROR = (1.02, 1.02, 0.92)  # retrovisor direito


def main():
    antes_path = Path(sys.argv[1]) if len(sys.argv) > 1 \
        else Path('/tmp/carro-piloto-antes.glb')
    antes, atlas_antes = load_pilot(antes_path)
    depois, atlas = load_pilot()
    views = [
        ('frente', 0, 7, 3.4, (0, 0.92, 0.55), True),
        ('3/4 close', 40, 15, 1.75, MIRROR, False),
        ('lateral close', 90, 8, 1.75, MIRROR, False),
        ('traseira 3/4 · espelho', 142, 15, 1.75, MIRROR, False),
    ]
    sheet = Image.new('RGB', (CELL_W * 2, HEADER + REF_BAND
                              + CELL_H * len(views) + FOOTER), (23, 48, 66))
    d = ImageDraw.Draw(sheet)
    font_path = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
    font = ImageFont.truetype(font_path, 26)
    font_small = ImageFont.truetype(font_path, 19)
    d.text((CELL_W / 2, HEADER / 2), 'ANTES · build 28',
           font=font, fill=(255, 255, 255), anchor='mm')
    d.text((CELL_W * 1.5, HEADER / 2), 'DEPOIS · build 29',
           font=font, fill=(255, 210, 63), anchor='mm')
    # Referência: crop no retrovisor + notas do que mudou.
    ref = Image.open(ROOT / 'referencias/carro-referencia-34.png').convert('RGB')
    w, h = ref.size
    crop = ref.crop((int(w * 0.47), int(h * 0.40),
                     int(w * 0.66), int(h * 0.58)))
    crop.thumbnail((CELL_W - 60, REF_BAND - 64))
    sheet.paste(crop, ((CELL_W - crop.width) // 2,
                       HEADER + 40 + (REF_BAND - 52 - crop.height) // 2))
    d.text((CELL_W / 2, HEADER + 22), 'REFERÊNCIA · retrovisor',
           font=font_small, fill=(255, 255, 255), anchor='mm')
    notes = [
        'Antes: elipsoide alongado (24 cm de',
        'profundidade, alto e estreito) flutuando',
        'sobre a coluna A — lia como orelha.',
        '',
        'Depois: carcaça larga e baixa (17,6 ×',
        '11,6 cm) em loft de anéis arredondados,',
        'frente afunilada, base triangular preta',
        'na porta/coluna A, haste curta na altura',
        'da cintura dos vidros, moldura preta e',
        'espelho claro voltado pra trás.',
        'Cor da carcaça = variante do atlas.',
    ]
    for i, line in enumerate(notes):
        d.text((CELL_W + 40, HEADER + 30 + i * 24), line,
               font=font_small, fill=(255, 255, 255))
    for row, (name, az, el, dist, target, ground) in enumerate(views):
        y = HEADER + REF_BAND + row * CELL_H
        kw = dict(dist=dist, target=target, size=(CELL_W, CELL_H),
                  ground=ground)
        sheet.paste(render(antes, atlas_antes, az, el, **kw), (0, y))
        sheet.paste(render(depois, atlas, az, el, **kw), (CELL_W, y))
        d.rectangle([14, y + 12, 14 + 300, y + 48], fill=(23, 48, 66))
        d.text((164, y + 30), name, font=font_small,
               fill=(255, 255, 255), anchor='mm')
    d.text((CELL_W, HEADER + REF_BAND + CELL_H * len(views) + 26),
           'Piloto só no debug · jogo inalterado · rodas girando',
           font=font_small, fill=(255, 255, 255), anchor='mm')
    out = ROOT / 'referencias/preview-build29-retrovisores.png'
    sheet.save(out)
    print('escrito', out, sheet.size)


if __name__ == '__main__':
    main()
