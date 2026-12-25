# Carro (gerador do modelo oficial)

`build_car.py` gera o hatch low-poly oficial do jogo (`carro`),
com loft único de seções transversais arredondadas (capô inclinado,
para-brisa, teto curvo e tampa hatch contínuos), caixas de roda
recortadas, retrovisores arredondados, **UV + atlas de paleta 256×256
compartilhado (1 material)**, **AO assado em `COLOR_0`** e nós de roda
separados (mesma malha instanciada 4×, girando pela distância).

Aprovado no piloto das builds 27–29 e integrado como carro oficial
nas builds seguintes. Os antigos scripts de preview lado a lado
(`preview.py` e `preview_mirrors.py`, que liam o base64 legado de
`propModelData.ts`) foram removidos na faxina da build 34.

## Regenerar o GLB

```sh
python3 tools/car-pilot/build_car.py
```

Saída principal: `assets/carro.glb` (carregado pelo jogo e pelo menu
de debug via `src/assets/glbAssets.ts`). Depois de regenerar, rode:

```sh
bun run build
bun test tests/assets.test.ts
```
