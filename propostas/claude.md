# Proposta Claude (recebida de Luan em 2026-12-23)

# Jogo de voo com pássaros: proposta de arquitetura

## Visão geral
Jogo de navegador inspirado em Fly Like a Bird, com 3 pássaros de características próprias e 2 cidades.

**Stack:** Three.js, TypeScript e esbuild, sem framework.

## Estrutura de pastas

```
public/              # index.html, models/, textures/, sounds/
src/
  main.ts            # inicia tudo
  core/
    Game.ts          # loop e estados (menu, voando, pausa)
    Input.ts         # teclado, mouse, touch
    Assets.ts        # carrega GLTF, texturas e sons
  birds/
    Bird.ts          # modelo e animação
    FlightModel.ts   # física do voo
    configs.ts       # os 3 pássaros
  world/
    City.ts          # monta a cidade a partir da config
    configs.ts       # as 2 cidades
    collision.ts
  camera/
    FollowCamera.ts
  ui/
    hud.ts
    menu.ts          # HTML/CSS por cima do canvas
```

## Princípio central
Pássaros e cidades são **dados**, separados da lógica. Há uma só classe `Bird` e uma só classe `City`.

```ts
export interface BirdConfig {
  id: string;
  name: string;
  model: string;
  maxSpeed: number;
  turnRate: number; // agilidade
  lift: number;     // sustentação
  stamina: number;
}

export interface CityConfig {
  id: string;
  name: string;
  map: string;
  skyColor: number;
  fogDensity: number;
  spawn: { x: number; y: number; z: number };
}
```

## Pássaros (sugestão)

| Pássaro | Ponto forte | Ponto fraco |
|---|---|---|
| Falcão | Velocidade | Pouca agilidade |
| Beija-flor | Agilidade | Cansa rápido |
| Urubu | Planeio | Lento |

## Decisões técnicas
- **Loop:** input → FlightModel → colisão → câmera → render, usando delta time.
- **Colisão:** caixas (`Box3`) nos prédios, sem biblioteca de física.
- **Memória:** ao trocar de cidade, chamar `dispose()` em geometrias, materiais e texturas.

## Build

```bash
npm i three
npm i -D typescript esbuild @types/three
```

```json
"scripts": {
  "dev": "esbuild src/main.ts --bundle --outfile=public/bundle.js --sourcemap --watch --servedir=public",
  "typecheck": "tsc --noEmit",
  "build": "tsc --noEmit && esbuild src/main.ts --bundle --minify --outfile=public/bundle.js"
}
```

O esbuild não checa tipos, por isso o `tsc --noEmit`.

## Etapas
1. Cena básica com um cubo voando e câmera seguindo.
2. Cidade de blocos com colisão.
3. Ajuste da sensação de voo.
4. Modelos 3D e os 3 pássaros.
5. Segunda cidade.
6. Menu, HUD e som.
