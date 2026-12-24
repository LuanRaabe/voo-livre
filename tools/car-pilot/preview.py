#!/usr/bin/env python3
"""Preview comparativo build 27: referência × carro atual (Hunyuan
embutido, decodificado de propModelData.ts) × carro piloto (GLB +
atlas, malha refeita em loft arredondado), em 3/4, frente, lateral
e traseira 3/4, renderizado por software com a mesma câmera/luz.
Saída: referencias/preview-build27-carro-piloto.png
Uso: python3 tools/car-pilot/preview.py
"""
import base64
import io
import json
import math
import re
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
CELL_W, CELL_H = 660, 470
HEADER, FOOTER = 64, 92


def srgb_to_lin(c):
    return (np.asarray(c, dtype=np.float64) / 255.0) ** 2.2


def shade(hexcolor, f):
    return tuple(min(255, round(((hexcolor >> s) & 255) * f))
                 for s in (16, 8, 0))


# ---------------------------------------------------------- carro atual
def load_current():
    src = (ROOT / 'src/world/propModelData.ts').read_text()

    def model(name):
        i = src.index(f"'{name}':")
        chunk = src[i:src.index('bbox:', i)]
        fields = {}
        for field in ('vertsB64', 'indexB64', 'classB64'):
            fields[field] = re.search(field + r": '([^']+)'", chunk).group(1)
        palette = [(n, int(c, 16)) for n, c in re.findall(
            r"\{ name: '([^']+)', color: 0x([0-9a-f]+) \}", chunk)]
        verts = np.frombuffer(base64.b64decode(fields['vertsB64']),
                              dtype='<i2').astype(np.float64).reshape(-1, 3) / 1000
        index = np.frombuffer(base64.b64decode(fields['indexB64']),
                              dtype='<u2').astype(np.int64).reshape(-1, 3)
        classes = np.frombuffer(base64.b64decode(fields['classB64']),
                                dtype=np.uint8)
        return verts, index, classes, palette

    tris = []  # (pts, cores/AO, uv ou None, normais por vértice)

    def crease_normals(verts, index):
        face_n = np.cross(verts[index[:, 1]] - verts[index[:, 0]],
                          verts[index[:, 2]] - verts[index[:, 0]])
        vert_faces = {}
        for t, tri in enumerate(index):
            for v in tri:
                vert_faces.setdefault(int(v), []).append(t)
        crease = math.cos(math.radians(52))
        out = np.zeros((len(index), 3, 3))
        for t, tri in enumerate(index):
            fn = face_n[t] / (np.linalg.norm(face_n[t]) or 1)
            for k, v in enumerate(tri):
                acc = np.zeros(3)
                for t2 in vert_faces[int(v)]:
                    g = face_n[t2]
                    gl = np.linalg.norm(g) or 1
                    if g @ fn / gl > crease:
                        acc += g
                out[t, k] = acc / (np.linalg.norm(acc) or 1)
        return out
    verts, index, classes, palette = model('carro')
    overrides = {'body': 0xC24B42, 'bodyDark': None, 'mirror': 0xC24B42}
    colors = []
    for name, color in palette:
        if name == 'bodyDark':
            color = int('%02x%02x%02x' % shade(0xC24B42, 0.82), 16)
        elif name in overrides and overrides[name] is not None:
            color = overrides[name]
        colors.append(srgb_to_lin([(color >> 16) & 255, (color >> 8) & 255,
                                   color & 255]))
    normals = crease_normals(verts, index)
    for t, tri in enumerate(index):
        tris.append((verts[tri], np.tile(colors[classes[t]], (3, 1)), None,
                     normals[t]))
    wv, wi, wc, wp = model('carro-roda')
    wcolors = [srgb_to_lin([(c >> 16) & 255, (c >> 8) & 255, c & 255])
               for _n, c in wp]
    for sx in (-0.95, 0.95):
        for wz in (-1.34, 1.34):
            placed = wv.copy()
            if sx < 0:
                placed[:, 0] *= -1
                placed[:, 2] *= -1
            placed += [sx, 0.37, wz]
            wn = crease_normals(wv, wi)
            if sx < 0:
                wn = wn * [-1, 1, -1]
            for t, tri in enumerate(wi):
                tris.append((placed[tri],
                             np.tile(wcolors[wc[t]], (3, 1)), None, wn[t]))
    return tris, None


# ---------------------------------------------------------- carro piloto
def load_pilot(path=None):
    data = (path or ROOT / 'assets/carro-piloto.glb').read_bytes()
    json_len = struct.unpack_from('<I', data, 12)[0]
    gltf = json.loads(data[20:20 + json_len])
    bin_off = 20 + json_len + 8
    bin_data = data[bin_off:]

    def accessor(idx):
        acc = gltf['accessors'][idx]
        view = gltf['bufferViews'][acc['bufferView']]
        comp = {5120: 'i1', 5121: 'u1', 5122: 'i2', 5123: 'u2'}[acc['componentType']]
        ncomp = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[acc['type']]
        arr = np.frombuffer(
            bin_data, dtype=np.dtype(comp),
            count=acc['count'] * ncomp,
            offset=view.get('byteOffset', 0)).astype(np.float64)
        arr = arr.reshape(acc['count'], ncomp)
        if acc.get('normalized'):
            arr /= 127 if comp == 'i1' else (255 if comp == 'u1' else 65535)
        return arr

    image_view = gltf['bufferViews'][gltf['images'][0]['bufferView']]
    png = bin_data[image_view.get('byteOffset', 0):
                   image_view.get('byteOffset', 0) + image_view['byteLength']]
    atlas = np.asarray(Image.open(io.BytesIO(png)).convert('RGB'),
                       dtype=np.float64)
    atlas_lin = (atlas / 255.0) ** 2.2

    tris = []
    for node in gltf['nodes']:
        if 'mesh' not in node:
            continue
        prim = gltf['meshes'][node['mesh']]['primitives'][0]
        pos = accessor(prim['attributes']['POSITION']) * 0.001
        nor = accessor(prim['attributes']['NORMAL'])
        uv = accessor(prim['attributes']['TEXCOORD_0'])
        ao = accessor(prim['attributes']['COLOR_0'])[:, :1]
        index = accessor(prim['indices']).astype(np.int64).reshape(-1, 3)
        scale = node.get('scale', [1, 1, 1])[0] / 0.001
        pos = pos * scale
        if 'rotation' in node:  # roda esquerda: giro Y de 180°
            pos[:, 0] *= -1
            pos[:, 2] *= -1
            nor = nor * [-1, 1, -1]
        pos = pos + node.get('translation', [0, 0, 0])
        for tri in index:
            tris.append((pos[tri], ao[tri], uv[tri], nor[tri]))
    return tris, atlas_lin


# ---------------------------------------------------------- render
SUN = np.array([0.45, 0.8, 0.4])
SUN /= np.linalg.norm(SUN)
FILL = np.array([-0.6, 0.35, -0.7])
FILL /= np.linalg.norm(FILL)


def render(tris, atlas, az_deg, el_deg, dist=7.4, target=(0, 0.72, 0),
           size=(CELL_W, CELL_H), ground=True):
    width, height = size
    img = np.zeros((height, width, 3))
    for y in range(height):
        k = y / height
        img[y, :] = srgb_to_lin([233 - 26 * k, 239 - 22 * k, 243 - 18 * k])
    zbuf = np.full((height, width), np.inf)
    az, el = math.radians(az_deg), math.radians(el_deg)
    target = np.array(target, dtype=np.float64)
    cam = target + dist * np.array([math.sin(az) * math.cos(el),
                                    math.sin(el),
                                    math.cos(az) * math.cos(el)])
    fwd = target - cam
    fwd /= np.linalg.norm(fwd)
    right = np.cross(fwd, [0, 1, 0])
    right /= np.linalg.norm(right)
    up = np.cross(right, fwd)
    focal = height / 2 / math.tan(math.radians(19))

    def project(p):
        d = p - cam
        z = d @ fwd
        return np.array([width / 2 + (d @ right) / z * focal,
                         height / 2 - (d @ up) / z * focal, z])

    # Chão + grade de 1 m.
    ground = []
    for gx in range(-6, 6) if ground else []:
        for gz in range(-6, 6):
            quad = [np.array([gx, 0, gz], float), np.array([gx + 1, 0, gz], float),
                    np.array([gx + 1, 0, gz + 1], float),
                    np.array([gx, 0, gz + 1], float)]
            shade_v = 0.92 if (gx + gz) % 2 else 1.0
            ground.append((quad[:3], shade_v))
            ground.append(([quad[0], quad[2], quad[3]], shade_v))
    all_tris = [(pts, np.tile(srgb_to_lin([205, 214, 222]) * s, (3, 1)), None,
                 np.tile([0.0, 1.0, 0.0], (3, 1)))
                for pts, s in ground] + tris

    for pts, colors, uv, vnormals in all_tris:
        pts = np.asarray(pts, dtype=np.float64)
        normal = np.cross(pts[1] - pts[0], pts[2] - pts[0])
        nl = np.linalg.norm(normal)
        if nl < 1e-9:
            continue
        normal /= nl
        center = pts.mean(axis=0)
        flip = -1.0 if normal @ (cam - center) < 0 else 1.0
        vn = np.asarray(vnormals, dtype=np.float64) * flip
        hemi = 0.40 + 0.24 * (vn[:, 1] * 0.5 + 0.5)
        vlight = (hemi + np.maximum(0, vn @ SUN) * 0.78 +
                  np.maximum(0, vn @ FILL) * 0.26)
        proj = np.array([project(p) for p in pts])
        if (proj[:, 2] <= 0.1).any():
            continue
        min_x = max(0, int(proj[:, 0].min()))
        max_x = min(width - 1, int(proj[:, 0].max()) + 1)
        min_y = max(0, int(proj[:, 1].min()))
        max_y = min(height - 1, int(proj[:, 1].max()) + 1)
        if min_x > max_x or min_y > max_y:
            continue
        ys, xs = np.mgrid[min_y:max_y + 1, min_x:max_x + 1]
        a, b, c = proj
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9:
            continue
        w0 = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / den
        w1 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / den
        w2 = 1 - w0 - w1
        inside = (w0 >= 0) & (w1 >= 0) & (w2 >= 0)
        if not inside.any():
            continue
        z = w0 * a[2] + w1 * b[2] + w2 * c[2]
        region = zbuf[min_y:max_y + 1, min_x:max_x + 1]
        mask = inside & (z < region)
        if not mask.any():
            continue
        region[mask] = z[mask]
        if uv is not None and atlas is not None:
            u = w0 * uv[0, 0] + w1 * uv[1, 0] + w2 * uv[2, 0]
            v = w0 * uv[0, 1] + w1 * uv[1, 1] + w2 * uv[2, 1]
            px = np.clip((u * atlas.shape[1]).astype(int), 0, atlas.shape[1] - 1)
            py = np.clip((v * atlas.shape[0]).astype(int), 0, atlas.shape[0] - 1)
            base = atlas[py, px] * (w0[..., None] * colors[0] +
                                     w1[..., None] * colors[1] +
                                     w2[..., None] * colors[2])
        else:
            base = (w0[..., None] * colors[0] + w1[..., None] * colors[1] +
                    w2[..., None] * colors[2])
        out = img[min_y:max_y + 1, min_x:max_x + 1]
        light = w0 * vlight[0] + w1 * vlight[1] + w2 * vlight[2]
        out[mask] = base[mask] * light[mask][:, None]
    return Image.fromarray(
        np.clip(img ** (1 / 2.2) * 255, 0, 255).astype(np.uint8))


def main():
    current, _ = load_current()
    pilot, atlas = load_pilot()
    views = [('3/4', 38, 17), ('frente', 0, 9), ('lateral', 90, 7),
             ('traseira 3/4', 142, 17)]
    ref_band = 460
    sheet = Image.new('RGB', (CELL_W * 2,
                              HEADER + ref_band + CELL_H * len(views) + FOOTER),
                      (23, 48, 66))
    d = ImageDraw.Draw(sheet)
    font_path = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
    font = ImageFont.truetype(font_path, 26)
    font_small = ImageFont.truetype(font_path, 19)
    d.text((CELL_W / 2, HEADER / 2), 'ATUAL · Hunyuan embutido',
           font=font, fill=(255, 255, 255), anchor='mm')
    d.text((CELL_W * 1.5, HEADER / 2), 'PILOTO · GLB + atlas (build 27)',
           font=font, fill=(255, 210, 63), anchor='mm')
    # Referência no topo, ao lado dos números do piloto.
    ref = Image.open(ROOT / 'referencias/carro-referencia-34.png').convert('RGB')
    bbox = Image.eval(ref.convert('L'), lambda v: 255 if v < 245 else 0).getbbox()
    ref = ref.crop(bbox)
    ref.thumbnail((CELL_W - 40, ref_band - 70))
    sheet.paste(ref, ((CELL_W - ref.width) // 2,
                      HEADER + 44 + (ref_band - 60 - ref.height) // 2))
    d.text((CELL_W / 2, HEADER + 24), 'REFERÊNCIA',
           font=font_small, fill=(255, 255, 255), anchor='mm')
    metrics = json.loads(re.search(
        r'CAR_PILOT_METRICS = (\{.*?\});',
        (ROOT / 'src/debug/carPilotMetrics.ts').read_text(), re.S).group(1))
    notes = [
        'Forma refeita (build 27): loft único de',
        'seções arredondadas — capô inclinado,',
        'teto curvo, tampa hatch íngreme, ombro',
        'lateral e caixas de roda recortadas.',
        '',
        f"Piloto: {metrics['tris']:,} tri · {metrics['drawCalls']} draws".replace(',', '.'),
        f"GLB {metrics['bytes'] / 1024:.0f} KB fora do bundle",
        'Atlas paleta 256² · 1 material · AO assado',
        'Rodas separadas girando · variante =',
        'coluna do atlas',
        '',
        'Atual: 10.570 tri · 130 mil caracteres',
        'base64 embutidos no bundle',
    ]
    for i, line in enumerate(notes):
        d.text((CELL_W + 48, HEADER + 52 + i * 32), line,
               font=font_small, fill=(255, 255, 255))
    for row, (name, az, el) in enumerate(views):
        y = HEADER + ref_band + row * CELL_H
        sheet.paste(render(current, None, az, el), (0, y))
        sheet.paste(render(pilot, atlas, az, el), (CELL_W, y))
        d.rectangle([14, y + 12, 14 + 170, y + 48], fill=(23, 48, 66))
        d.text((99, y + 30), name, font=font_small,
               fill=(255, 255, 255), anchor='mm')
    footer = (f"Atual: 10.570 tri · 5 draws · 130 mil caracteres no bundle"
              f"    |    Piloto: {metrics['tris']:,} tri · "
              f"{metrics['drawCalls']} draws · GLB "
              f"{metrics['bytes'] / 1024:.0f} KB · atlas 256² · 1 material"
              ).replace(',', '.')
    lines = footer.split('    |    ')
    for i, line in enumerate(lines):
        d.text((CELL_W, HEADER + ref_band + CELL_H * len(views) + 26 + i * 34),
               line, font=font_small, fill=(255, 255, 255), anchor='mm')
    out = ROOT / 'referencias/preview-build27-carro-piloto.png'
    sheet.save(out)
    print('escrito', out, sheet.size)


if __name__ == '__main__':
    main()
