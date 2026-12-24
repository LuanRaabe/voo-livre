// Carro piloto do pipeline profissional (build 29): GLB real
// carregado via GLTFLoader como asset separado do bundle, com
// atlas de paleta 256², 1 material e AO em COLOR_0. Só aparece
// no menu de debug, ao lado do carro atual, aguardando o veredito
// do Luan — o jogo segue com o carro Hunyuan embutido.
// Modelo gerado por tools/car-pilot/build_car.py (loft de
// seções arredondadas; a forma da build 26 foi refeita depois
// do "é um cubo"; retrovisores refeitos na build 29); métricas
// em carPilotMetrics.ts (gerado junto).
import { CAR_PILOT_METRICS, CURRENT_CAR_METRICS } from './carPilotMetrics';
export { CAR_PILOT_METRICS, CURRENT_CAR_METRICS };

const FILE = typeof __CAR_PILOT_FILE__ !== 'undefined'
  ? __CAR_PILOT_FILE__ : 'carro-piloto.glb';

let cache: Promise<any> | null = null;

// Carrega e parseia o GLB uma vez; instâncias são clones.
export function loadCarPilot(): Promise<any> {
  if (!cache) {
    cache = fetch('assets/' + FILE)
      .then(r => {
        if (!r.ok) throw new Error('GLB do piloto: HTTP ' + r.status);
        return r.arrayBuffer();
      })
      .then(buf => new Promise((resolve, reject) => {
        new THREE.GLTFLoader().parse(buf, '', (gltf: any) => {
          const scene = gltf.scene;
          scene.traverse((o: any) => {
            if (!o.isMesh) return;
            o.castShadow = true;
            o.receiveShadow = true;
            // Geometria/material do cache: o dispose do palco não
            // pode matar o que a próxima abertura reusa.
            o.geometry.userData.shared = true;
            if (o.material) o.material.userData.shared = true;
          });
          resolve(scene);
        }, reject);
      }));
    // Falha de rede não fica cacheada pra sempre.
    cache.catch(() => { cache = null; });
  }
  return cache;
}

// Instância pro palco: clones compartilham rodas/material; a
// carroceria ganha geometria própria pra deslocar o UV da pintura
// por variante sem afetar o cache.
export function cloneCarPilot(scene: any): any {
  const group = scene.clone(true);
  group.traverse((o: any) => {
    if (o.isMesh && o.name === 'carroceria') {
      o.geometry = o.geometry.clone();
      o.geometry.userData.shared = false;
    }
    if (o.name && o.name.startsWith('roda-')) o.rotation.order = 'YXZ';
  });
  group.userData.pilotVariant = 0;
  return group;
}

// Variante de cor = trocar de coluna no atlas: desloca o U dos
// vértices de pintura (linhas 0–1 do atlas: cor + tom escuro).
// UV é uint16 normalizado (quantização), então o deslocamento é
// direto no array: uma coluna = 65535/8.
export function applyCarPilotColor(group: any, variant: number) {
  const current = group.userData.pilotVariant || 0;
  if (variant === current) return;
  const shift = Math.round(variant * 65535 / 8) -
    Math.round(current * 65535 / 8);
  group.traverse((o: any) => {
    if (!o.isMesh || o.name !== 'carroceria') return;
    const uv = o.geometry.attributes.uv;
    const arr = uv.array as Uint16Array;
    for (let i = 0; i < uv.count; i++)
      if (arr[i * 2 + 1] < 16384) arr[i * 2] += shift; // linhas 0–1
    uv.needsUpdate = true;
  });
  group.userData.pilotVariant = variant;
}

// Rodas separadas girando pela distância (mesma conta do carro
// atual; esquerda espelhada gira ao contrário no referencial dela).
// traverse, não children: a cena do GLB tem um nó raiz
// 'carro-piloto' e as rodas são netas do grupo — olhar só os
// filhos diretos não achava roda nenhuma (build 27: "as rodas
// não se movem").
export function spinCarPilotWheels(group: any, spin: number) {
  group.traverse((child: any) => {
    if (!child.name || !child.name.startsWith('roda-')) return;
    const side = child.name.includes('-esq-') ? -1 : 1;
    child.rotation.set(side > 0 ? spin : -spin,
      side > 0 ? 0 : Math.PI, 0);
  });
}
