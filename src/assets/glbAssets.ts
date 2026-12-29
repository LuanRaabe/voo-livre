// Assets GLB (build 30): todos os modelos migrados pro pipeline
// do carro — .glb real fora do bundle, atlas de paleta 256² com
// 1 material, AO assado em COLOR_0, variantes por coluna do atlas.
// Carregados uma vez no boot (preloadAssets) via GLTFLoader; o
// jogo/debug só constroem modelos depois do preload, então as
// fábricas seguem síncronas como antes.
import { ASSET_METRICS } from './assetMetrics';
export { ASSET_METRICS };

export const ASSET_NAMES = [
  'barraca', 'palmeira', 'guarda-sol', 'arvore', 'banco', 'poste',
  'predio', 'pier', 'pizza', 'comida-praia',
  'pombo', 'corvo', 'gaivota', 'pombo-lod', 'corvo-lod', 'gaivota-lod',
  // Build 52: criaturas novas (só debug, pra aprovação visual).
  'galinha', 'galinha-lod', 'dragao', 'dragao-lod',
  'pedestre', 'carro',
  // Build 32: LODs do mundo (anel externo dos chunks) — mesmo
  // builder/atlas dos originais, detalhe cortado (props.py lod=True).
  'barraca-lod', 'palmeira-lod', 'guarda-sol-lod', 'arvore-lod',
  'banco-lod', 'poste-lod', 'predio-lod',
  // Build 34: últimos procedurais viram GLB (fonte única).
  'lixeira', 'arbusto', 'peixe', 'fruta', 'pipoca', 'resto',
  'nuvem', 'olhos',
  // Build 68: assets da história (correio — construído por peças
  // na build 71 — e carta da referência com textura assada).
  'correio', 'carta',
  // Build 72: pombo construído por peças, SÓ no debug pra
  // comparar com o atual (jogo segue com 'pombo' até aprovação).
  'pombo-novo',
  // Build 84: parceiro caramelo da História (mesmo gerador
  // procedural do pombo, paleta marrom da referência).
  'parceiro', 'parceiro-lod',
  // Build 75: construções dos distritos da ilha, construídas por
  // peças como o correio (tools/assets-pipeline/construcoes.py):
  // casas/sobrados do residencial, lojas/mercado do comercial,
  // galpões/fábricas do industrial e o farol da Ilha do Farol.
  // LOD do mesmo builder pros anéis externos; farol é único.
  'casa', 'sobrado', 'loja', 'mercado', 'galpao', 'fabrica',
  'casa-lod', 'sobrado-lod', 'loja-lod', 'mercado-lod',
  'galpao-lod', 'fabrica-lod', 'farol',
] as const;
export type AssetName = typeof ASSET_NAMES[number];

const FILES: Record<string, string> =
  typeof __ASSET_FILES__ !== 'undefined' ? __ASSET_FILES__ : {};

interface LoadedAsset { scene: any; animations: any[]; }
const cache = new Map<string, LoadedAsset>();
let preloadPromise: Promise<void> | null = null;
export let assetsReady = false;
export let assetsError = '';

// Build 63 (skills threejs-materials/geometry): todo GLB nasce
// doubleSided no pipeline, inclusive sólido fechado — desenhar as
// costas é fill rate jogado fora onde a tela está cheia de prédio.
// Sólidos fechados viram FrontSide no load; lado duplo fica só
// onde a superfície é fina de verdade (asa das aves/criaturas,
// copa de árvore/palmeira, lona da barraca, copa do guarda-sol,
// corpo do pedestre com roupa sobreposta).
export const FRONTSIDE_ASSETS = new Set([
  'predio', 'predio-lod', 'carro', 'banco', 'banco-lod', 'poste',
  'poste-lod', 'lixeira', 'arbusto', 'pier', 'pizza', 'pipoca',
  'comida-praia', 'peixe', 'fruta', 'resto', 'nuvem', 'olhos',
  'correio', 'carta',
]);

// Build 63 (skill threejs-materials): prop instanciado do mundo
// não precisa de PBR — roughness 0,62/metalness 0 é quase um
// Lambert com specular fraco, mas o fragmento Standard é o mais
// caro do three. Os instanciados viram MeshLambertMaterial (mesmo
// atlas, mesmo COLOR_0, mesmo aVariant); heróis de perto (aves,
// pedestre, carro, comidas no chão) seguem Standard.
export const LAMBERT_ASSETS = new Set([
  'predio', 'predio-lod', 'arvore', 'arvore-lod', 'palmeira',
  'palmeira-lod', 'guarda-sol', 'guarda-sol-lod', 'barraca',
  'barraca-lod', 'banco', 'banco-lod', 'poste', 'poste-lod',
  'lixeira', 'arbusto', 'pier', 'nuvem',
  'casa', 'sobrado', 'loja', 'mercado', 'galpao', 'fabrica',
  'casa-lod', 'sobrado-lod', 'loja-lod', 'mercado-lod',
  'galpao-lod', 'fabrica-lod',
]);

function loadOne(name: string): Promise<void> {
  const file = FILES[name] || (name + '.glb');
  return fetch('assets/' + file)
    .then(r => {
      if (!r.ok) throw new Error(name + ': HTTP ' + r.status);
      return r.arrayBuffer();
    })
    .then(buf => new Promise<void>((resolve, reject) => {
      new THREE.GLTFLoader().parse(buf, '', (gltf: any) => {
        gltf.scene.traverse((o: any) => {
          if (!o.isMesh) return;
          o.castShadow = true;
          o.receiveShadow = true;
          // Paridade de cor debug × jogo (build 33): o UV de cada
          // face é um ponto no centro da célula do atlas-paleta.
          // Com mipmaps, só os quads de borda entre faces pedem
          // mip alto (derivada enorme) e amostram a média das
          // células vizinhas — toda borda de face sujava de cor
          // errada, e de longe/no celular a face tem poucos px,
          // então a borda dominava e "a textura não parecia a
          // mesma" do debug de perto. Sem mip, a cor da célula
          // sai pura em qualquer distância. (Os GLBs já declaram
          // minFilter Linear desde a build 33; aqui é garantia
          // pra qualquer GLB antigo/regenerado.)
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const mat of mats) {
            if (!mat) continue;
            if (FRONTSIDE_ASSETS.has(name)) mat.side = THREE.FrontSide;
            if (!mat.map) continue;
            // Build 63 (skill threejs-textures): o pedestre ocupa
            // poucos px na tela, mas a textura 2048×1536 custa
            // ~16,8 MB de GPU com mips. Redesenha pra metade em
            // cada eixo no load (tiles de 256² efetivos): GPU cai
            // 4× sem tocar no GLB nem no UV por grade de variantes.
            if (name === 'pedestre' && mat.map.image &&
                !mat.userData.downscaled) {
              mat.userData.downscaled = true;
              const img = mat.map.image;
              const c = document.createElement('canvas');
              c.width = Math.max(1, img.width >> 1);
              c.height = Math.max(1, img.height >> 1);
              c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
              const small = new THREE.CanvasTexture(c);
              small.colorSpace = mat.map.colorSpace;
              small.flipY = mat.map.flipY;
              small.wrapS = mat.map.wrapS; small.wrapT = mat.map.wrapT;
              mat.map = small;
              mat.needsUpdate = true;
              continue;
            }
            // Pedestre (builds 39-40), criaturas (build 55) e a
            // carta têm textura pintada contínua com UV por
            // charts: mip é o certo pra eles, não o ponto de
            // paleta dos outros (o correio entrou pra paleta na
            // build 71, junto com prédio/barraca).
            if (name === 'pedestre' || name.startsWith('galinha')
                || name.startsWith('dragao')
                || name === 'carta') continue;
            mat.map.minFilter = THREE.LinearFilter;
            mat.map.generateMipmaps = false;
            mat.map.needsUpdate = true;
          }
          // Geometria/material do cache: dispose de chunk/palco
          // não pode matar o que a próxima instância reusa.
          o.geometry.userData.shared = true;
          if (o.material) o.material.userData.shared = true;
        });
        cache.set(name, { scene: gltf.scene, animations: gltf.animations || [] });
        resolve();
      }, reject);
    }));
}

// Preload de todos os GLBs em paralelo. Falha de um asset não
// trava o jogo: o erro fica registrado e a fábrica daquele modelo
// cai num placeholder visível (nunca tela preta).
export function preloadAssets(
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  if (!preloadPromise) {
    // Build 65 (skill threejs-loaders): progresso real do boot —
    // conta cada GLB que assenta (sucesso ou falha) e avisa o
    // menu, em vez de o primeiro acesso ficar sem sinal.
    let done = 0;
    const total = ASSET_NAMES.length;
    preloadPromise = Promise.all(ASSET_NAMES.map(name =>
      loadOne(name).catch(err => {
        assetsError += name + ' ';
        console.error('asset GLB falhou:', name, err);
      }).then(() => { done++; onProgress?.(done, total); })))
      .then(() => { assetsReady = true; });
  }
  return preloadPromise;
}

export function assetLoaded(name: string): boolean {
  return cache.has(name);
}
export function assetAnimations(name: string): any[] {
  return cache.get(name)?.animations || [];
}

function placeholder(name: string): any {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0xd95f4b, roughness: 1 }));
  mesh.name = name + '-placeholder';
  mesh.position.y = 0.5;
  const g = new THREE.Group();
  g.add(mesh);
  return g;
}

// Clone de cena (props estáticos, comida, prédio...). SkeletonUtils
// quando há skin (pedestre/aves), clone comum no resto.
export function cloneAsset(name: string): any {
  const loaded = cache.get(name);
  if (!loaded) return placeholder(name);
  let hasSkin = false;
  loaded.scene.traverse((o: any) => { if (o.isSkinnedMesh) hasSkin = true; });
  const clone = hasSkin && THREE.SkeletonUtils
    ? THREE.SkeletonUtils.clone(loaded.scene)
    : loaded.scene.clone(true);
  return clone;
}

// Variante de cor = deslocar o UV no atlas. Dois esquemas:
// faixa de variantes (linhas 0..band-1, grade 16×16; carro tem
// grade própria de 8 colunas — ver applyCarColor em cars.ts) e
// grade de tiles (variantGrid: pedestre builds 39-40, 12 texturas
// pintadas 512² em grade 4×3; o UV nasce no tile 0 e desloca
// inteiro pro tile da variante).
// A geometria clonada é própria da instância (não compartilhada).
export function applyVariantUV(root: any, name: string, variant: number) {
  if (!variant) return;
  const grid = ASSET_METRICS[name]?.variantGrid;
  const band = ASSET_METRICS[name]?.variantBandRows || 0;
  if (!grid && !band) return;
  const vLimit = band / 16;
  root.traverse((o: any) => {
    if (!o.isMesh || o.userData.variantApplied) return;
    o.geometry = o.geometry.clone();
    o.geometry.userData.shared = false;
    const uv = o.geometry.attributes.uv;
    if (!uv) return;
    const arr = uv.array;
    const isU16 = arr instanceof Uint16Array;
    const scale = isU16 ? 65535 : 1;
    if (grid) {
      const du = Math.round((variant % grid[0]) / grid[0] * scale);
      const dv = Math.round(Math.floor(variant / grid[0]) / grid[1] * scale);
      for (let i = 0; i < uv.count; i++) {
        arr[i * 2] += du;
        arr[i * 2 + 1] += dv;
      }
    } else {
      const shift = Math.round(variant / 16 * scale);
      const limit = vLimit * scale;
      for (let i = 0; i < uv.count; i++)
        if (arr[i * 2 + 1] < limit) arr[i * 2] += shift;
    }
    uv.needsUpdate = true;
    o.userData.variantApplied = variant;
  });
}

// Build 35 — causa raiz do "píer bugado" (e de todo prop
// instanciado): a geometria quantizada do GLB guarda posição em
// Int16 (mm) e normal em Int8 normalizado. Assar a escala 0,001
// do nó com applyMatrix4 escreve de volta no MESMO typed array:
// 2,07 m vira 2, 1,83 vira 1, -0,85 vira 0 — o deck virava
// tábuas de 1 m em escada e o guarda-corpo uma parede de 1 m
// dentro do deck. No debug o clone preserva a escala do nó e
// renderiza certo; por isso debug lindo × jogo deformado.
// Antes de assar, posição/normal viram Float32 (desquantizando
// o normalizado); UV/COLOR seguem quantizados (shader lê).
export function dequantizedFloatArray(array: ArrayLike<number>,
                                      normalized: boolean): Float32Array {
  const out = new Float32Array(array.length);
  let div = 1;
  if (normalized) {
    if (array instanceof Int8Array) div = 127;
    else if (array instanceof Uint8Array) div = 255;
    else if (array instanceof Int16Array) div = 32767;
    else if (array instanceof Uint16Array) div = 65535;
  }
  for (let i = 0; i < array.length; i++) out[i] = array[i] / div;
  return out;
}

const geoCache = new Map<string, any>();
// Geometria instanciável de um asset estático (chunks): extrai a
// malha principal já com a escala do nó (0,001) assada e a variante
// aplicada. Cacheada e compartilhada entre chunks.
export function assetGeometry(name: string, variant = 0, meshName = ''): any {
  const key = name + '|' + variant + '|' + meshName;
  const cached = geoCache.get(key);
  if (cached) return cached;
  const loaded = cache.get(name);
  if (!loaded) {
    // Sem cachear: se chamarem antes do preload terminar, o
    // placeholder não pode ficar grudado pra sessão inteira
    // (build 36: roda do carro usa este caminho).
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);
    geo.userData.shared = true;
    return geo;
  }
  let mesh: any = null;
  loaded.scene.traverse((o: any) => {
    if (o.isMesh && (!meshName || o.name === meshName) && !mesh) mesh = o;
  });
  if (!mesh) { // nó inexistente: placeholder visível, nunca crash
    console.error('assetGeometry: nó não encontrado', name, meshName);
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);
    geo.userData.shared = true;
    geoCache.set(key, geo);
    return geo;
  }
  const geo = mesh.geometry.clone();
  for (const attrName of ['position', 'normal']) {
    const attr = geo.attributes[attrName];
    if (attr && !(attr.array instanceof Float32Array))
      geo.setAttribute(attrName, new THREE.BufferAttribute(
        dequantizedFloatArray(attr.array, !!attr.normalized),
        attr.itemSize));
  }
  loaded.scene.updateMatrixWorld(true);
  // Assa escala/rotação do nó, NÃO a translação: módulo de kit
  // (terreo/andar/topo do prédio) tem origem própria — a posição
  // no kit montado do debug (andar a 3,6 m, topo a 10 m) não pode
  // vazar pra instância do mundo (build 32: topo flutuando).
  const pos = new THREE.Vector3(), quat = new THREE.Quaternion(),
    scl = new THREE.Vector3();
  mesh.matrixWorld.decompose(pos, quat, scl);
  geo.applyMatrix4(new THREE.Matrix4().compose(
    new THREE.Vector3(0, 0, 0), quat, scl));
  geo.userData.shared = true;
  if (variant) {
    const holder = new THREE.Mesh(geo);
    const g = new THREE.Group(); g.add(holder);
    applyVariantUV(g, name, variant);
    holder.geometry.userData.shared = true;
    geoCache.set(key, holder.geometry);
    return holder.geometry;
  }
  geoCache.set(key, geo);
  return geo;
}

export function assetMaterial(name: string): any {
  const loaded = cache.get(name);
  let mat: any = null;
  if (loaded) loaded.scene.traverse((o: any) => {
    if (!mat && o.isMesh) mat = o.material;
  });
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({ color: 0x9fb2bf, roughness: 1 });
    mat.userData.shared = true;
  }
  return mat;
}

// Instância pronta de prop estático com variante (debug/comida).
export function assetMesh(name: string, variant = 0): any {
  const group = cloneAsset(name);
  applyVariantUV(group, name, variant);
  group.name = name;
  return group;
}

// ---------- variante por instância (build 32) ----------
// O mundo instancia cada asset 1× por chunk (1 draw call) com a
// variante de cada instância num atributo aVariant: o shader
// desloca o U dos vértices da faixa de variantes do atlas, igual
// ao applyVariantUV, sem geometria separada por variante.
const variantMatCache = new Map<string, any>();

// Build 65 (skills threejs-shaders/game-feel): vento nas copas.
// Árvore e palmeira instanciadas balançam por shader — fase pela
// posição da instância, amplitude crescendo com a altura do
// vértice (tronco fica, copa mexe). Um uniform de tempo
// compartilhado, atualizado 1× por frame pelo main.
export const WIND_ASSETS = new Set([
  'arvore', 'arvore-lod', 'palmeira', 'palmeira-lod',
]);
const windTimeUniform = { value: 0 };
export function setWindTime(t: number): void {
  windTimeUniform.value = t;
}

export function variantInstancedMaterial(name: string): any {
  const cached = variantMatCache.get(name);
  if (cached) return cached;
  const band = (ASSET_METRICS[name]?.variantBandRows || 0) / 16;
  const wind = WIND_ASSETS.has(name);
  const base = assetMaterial(name);
  // Lambert pros props do mundo (build 64): mesmo mapa/AO/lado,
  // sem o custo do fragmento PBR. O aVariant entra igual abaixo
  // (o chunk uv_vertex existe nos dois materiais).
  const mat = LAMBERT_ASSETS.has(name)
    ? new THREE.MeshLambertMaterial({
        map: base.map || null,
        vertexColors: !!base.vertexColors,
        side: base.side,
        transparent: !!base.transparent,
        opacity: base.opacity ?? 1,
        alphaTest: base.alphaTest || 0,
        emissive: base.emissive ? base.emissive.clone() : 0x000000,
        emissiveIntensity: base.emissiveIntensity ?? 1,
      })
    : base.clone();
  mat.userData.shared = true;
  mat.onBeforeCompile = (shader: any) => {
    shader.uniforms.uWindTime = windTimeUniform;
    shader.vertexShader =
      'attribute float aVariant;\nuniform float uWindTime;\n' +
      shader.vertexShader
        .replace('#include <uv_vertex>',
          '#include <uv_vertex>\n' +
          '#ifdef USE_MAP\n' +
          `  if (uv.y < ${band.toFixed(4)}) vMapUv.x += aVariant * 0.0625;\n` +
          '#endif')
        .replace('#include <begin_vertex>',
          '#include <begin_vertex>\n' + (wind
            ? '#ifdef USE_INSTANCING\n' +
              '  float windPhase = instanceMatrix[3][0] * 0.35 + instanceMatrix[3][2] * 0.27;\n' +
              '  float windK = smoothstep(1.8, 5.5, position.y);\n' +
              '  transformed.x += sin(uWindTime * 1.7 + windPhase) * 0.14 * windK;\n' +
              '  transformed.z += cos(uWindTime * 1.3 + windPhase * 1.3) * 0.10 * windK;\n' +
              '#endif\n'
            : ''));
  };
  mat.customProgramCacheKey = () =>
    'voo-variant-' + (LAMBERT_ASSETS.has(name) ? 'lambert-' : '') + band + (wind ? '-wind' : '');
  variantMatCache.set(name, mat);
  return mat;
}

// InstancedMesh de asset com variante por instância. A geometria é
// clonada (o atributo aVariant é da instância/chunk; dispose do
// chunk libera). Quem chama preenche matrizes/cores/variantes e
// fecha com finishInstanced().
export function instancedAssetMesh(name: string, count: number,
                                   meshName = ''): any {
  const geo = assetGeometry(name, 0, meshName).clone();
  geo.userData.shared = false;
  const mesh = new THREE.InstancedMesh(
    geo, variantInstancedMaterial(name), count);
  mesh.name = meshName ? `${name}:${meshName}` : name;
  return mesh;
}

export function finishInstanced(mesh: any, variants: number[]) {
  mesh.geometry.setAttribute('aVariant',
    new THREE.InstancedBufferAttribute(new Float32Array(variants), 1));
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  // Esfera envolvente das instâncias: frustum culling certo por
  // chunk (sem isto o three usa a esfera da geometria na origem).
  if (mesh.computeBoundingSphere) mesh.computeBoundingSphere();
}
