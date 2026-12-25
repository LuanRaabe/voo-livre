#!/usr/bin/env python3
"""Gera só os GLBs LOD da build 32 (props + kit de prédio do anel
externo) e atualiza src/assets/assetMetrics.ts sem tocar nos
assets aprovados das builds 30-31. Os builders são os mesmos de
props.py com lod=True (mesmo atlas/variantes/silhueta); o pipeline
completo (build_assets.py) também os gera.

Uso: python3 tools/assets-pipeline/build_lods.py
"""
import json
import re
from pathlib import Path

import props
from build_assets import (ASSETS, BEFORE, build_predio_glb,
                          glb_unique_counts, mesh_preview_data,
                          render_preview)
from glblib import static_glb

ROOT = Path(__file__).resolve().parents[2]

LOD_BUILDERS = [
    ('barraca-lod', props.build_barraca, 600),
    ('palmeira-lod', props.build_palmeira, 400),
    ('guarda-sol-lod', props.build_guarda_sol, 400),
    ('arvore-lod', props.build_arvore, 500),
    ('banco-lod', props.build_banco, 300),
    ('poste-lod', props.build_poste, 450),
]


def main():
    metrics = {}
    previews = []
    for name, builder, budget in LOD_BUILDERS:
        mesh, atlas = builder(lod=True)
        info = static_glb(ASSETS / f'{name}.glb', name, mesh, atlas,
                          extras={'budget': budget, 'lod': True})
        info['budget'] = budget
        metrics[name] = info
        previews.append((name, *mesh_preview_data(mesh, atlas)))
        print(name, info)

    # prédio LOD: mesmo kit empilhado (terreo/andar/andar2/topo)
    build_predio_glb('predio-lod', True, 1100, metrics, previews)

    for name, info in metrics.items():
        base = name.replace('-lod', '')
        info['beforeTris'] = BEFORE.get(base, {}).get('tris', 0)
        info['beforeChars'] = BEFORE.get(base, {}).get('embeddedChars', 0)
        unique_tris, unique_primitives = glb_unique_counts(
            ASSETS / f'{name}.glb')
        info['uniqueTris'] = unique_tris
        info['uniquePrimitives'] = unique_primitives

    # Atualiza assetMetrics.ts preservando as entradas existentes.
    ts_path = ROOT / 'src/assets/assetMetrics.ts'
    ts = ts_path.read_text()
    m = re.search(r'ASSET_METRICS[^=]*= (\{.*\});\s*$', ts, re.S)
    assert m, 'assetMetrics.ts não reconhecido'
    existing = json.loads(m.group(1))
    existing.update(metrics)
    header = ts[:m.start(1)]
    ts_path.write_text(header + json.dumps(existing, indent=2) + ';\n')
    print('assetMetrics.ts atualizado:', sorted(metrics))

    out = render_preview(previews,
                         ROOT / 'referencias/preview-build32-lods.png')
    print('preview', out)


if __name__ == '__main__':
    main()
