# Carro piloto — pipeline profissional (build 29)

Piloto de um modelo só, lado a lado com o atual no menu de debug
("Carro (piloto)"), sem trocar o carro do jogo. A build 26 provou
o pipeline mas a forma foi rejeitada ("é um cubo": sedã de
laterais planas e teto chato). A build 27 refez a malha mantendo
o pipeline: **loft único de seções transversais arredondadas** ao
longo do comprimento — capô inclinado, para-brisa, teto curvo e
tampa hatch íngreme na mesma superfície contínua, laterais com
ombro/tumblehome, caixas de roda recortadas de verdade (vértices
dentro do círculo da roda afundam formando a caixa, com friso
pintado por cima) e vidros/faróis como patches que acompanham a
curvatura do loft. Fiel à referência
`referencias/carro-referencia-34.png` e às medidas do carro atual
(4,30 m, teto ~1,56 m, rodas z=±1,34). Nada de decimação do
Hunyuan. A build 29 refez os retrovisores (o elipsoide alongado
da 27 lia como orelha espetada): carcaça larga e baixa
(17,6 × 11,6 cm) em loft de anéis arredondados com frente
afunilada, base triangular preta na porta/coluna A, haste curta
na altura da cintura dos vidros, moldura preta e espelho claro
(região própria do atlas) voltado pra trás — simétrico, com a
cor da carcaça acompanhando a variante.

O que o piloto prova:

- **UV + atlas de paleta 256×256 compartilhado, 1 material.**
  Linha 0 = 8 cores de carroceria, linha 1 = tons escuros das
  mesmas cores (mesma coluna), resto = cores fixas e regiões de
  detalhe nítidas (farol, placa Mercosul, grade, calota,
  lanterna, gradiente de vidro com moldura assada na borda).
  Variante de cor desloca o U dos vértices de pintura pra outra
  coluna do atlas — sem novo modelo nem material.
- **AO assado em `COLOR_0`** (saia, caixas de roda e base mais
  escuros), multiplicando o atlas.
- **`.glb` real fora do bundle**, carregado via `GLTFLoader`
  (`src/debug/carPilot.ts`), geometria quantizada
  (`KHR_mesh_quantization`: posição int16 em mm, normal int8,
  UV uint16, cor uint8). Meshopt/Draco não estão disponíveis no
  ambiente (sem rede/pacote); a compressão fica pra migração
  completa, se o piloto for aprovado.
- **Rodas como nós separados** (mesma malha), girando pela
  distância igual ao carro atual.

Métricas (geradas em `src/debug/carPilotMetrics.ts`): piloto
3.464 tri · 5 draw calls · GLB de ~63 KB; atual 10.570 tri ·
5 draw calls · 130.216 caracteres base64 embutidos no bundle.
A forma arredondada custou mais triângulos que a caixa da build
26 (1.668 tri / 31 KB) — declarado, ainda ~1/3 do atual.

## Regenerar

```sh
python3 tools/car-pilot/build_car.py   # GLB + métricas + atlas PNG
python3 tools/car-pilot/preview.py     # referência × atual × piloto
python3 tools/car-pilot/preview_mirrors.py  # retrovisores antes × depois
bun test tests/carPilot.test.ts
```

Saídas: `assets/carro-piloto.glb` (o build publica com hash no
nome), `src/debug/carPilotMetrics.ts`,
`referencias/carro-piloto-atlas.png`,
`referencias/preview-build27-carro-piloto.png` e
`referencias/preview-build29-retrovisores.png` (o "antes" vem de
uma cópia do GLB da build 28 passada como argumento).
