// Iluminação, céu (dome com gradiente), nuvens GLB e ambiente de
// horizonte/cidade (mar aberto e chão base). Build 44: saiu o anel de
// prédios gigantes de fundo (predio-lod) — a silhueta distante já
// fecha o horizonte, e a névoa esconde o chão vazio além do mundo.
import type { Materials } from './materials';
import type { CityManifest } from './cityTypes';
import { finishInstanced } from '../assets/glbAssets';
import { CONFIG } from '../config';
import { silhouetteColor } from './farCity';

export const CLOUD_GROUPS = 64;
// Caixa de reciclagem das nuvens ao redor do jogador (build 64).
export const CLOUD_BOX = 2400;

// Linha da praia derivada do manifest (build 64): borda sul da
// última fileira de células de mar (M), em metros de mundo —
// pra mapa de praia reta. Ilha cercada de mar (História e Modo
// Livre, PR #46) não tem linha: shorelineZ é null e quem manda
// é o raio da costa (islandSeaRadius). Sem mar, null também.
export function shorelineZ(manifest: CityManifest): number | null {
  const { cells, size, cellSize } = manifest;
  if (!cells || cells.length !== size * size) return null;
  if (islandSeaRadius(manifest) !== null) return null;
  for (let gz = size - 1; gz >= 0; gz--) {
    if (cells.slice(gz * size, (gz + 1) * size).includes('M'))
      return (gz + 1 - size / 2) * cellSize;
  }
  return null;
}

// Ilha cercada de mar: M nas quatro bordas do mapa. Retorna o
// raio aproximado da costa (m de mundo) pro gradiente raso/
// fundo do shader ser radial; mapa sem mar em volta, null.
export function islandSeaRadius(manifest: CityManifest): number | null {
  const { cells, size, cellSize } = manifest;
  if (!cells || cells.length !== size * size) return null;
  const rowHasSea = (gz: number) =>
    cells.slice(gz * size, (gz + 1) * size).includes('M');
  let colWest = false, colEast = false;
  for (let gz = 0; gz < size; gz++) {
    if (cells[gz * size] === 'M') colWest = true;
    if (cells[gz * size + size - 1] === 'M') colEast = true;
  }
  if (!rowHasSea(0) || !rowHasSea(size - 1) || !colWest || !colEast)
    return null;
  return size * cellSize * 0.30;
}

// Enrola uma coordenada pra caixa de nuvens centrada no jogador.
export function wrapCloudCoord(base: number, center: number): number {
  const half = CLOUD_BOX / 2;
  let rel = (base - center) % CLOUD_BOX;
  if (rel > half) rel -= CLOUD_BOX;
  if (rel < -half) rel += CLOUD_BOX;
  return center + rel;
}

export class CloudLayer {
  private inst: any = null;
  private count = CLOUD_GROUPS;
  private base: { x: number; y: number; z: number; s: number; ry: number }[] = [];

  constructor(private scene: any) {}

  build(): void {
    const cloudGeo = new THREE.DodecahedronGeometry(1.0, 1);
    cloudGeo.scale(1.9, 0.55, 1.35);
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0,
      transparent: true,
      opacity: 0.94,
    });
    const inst = new THREE.InstancedMesh(cloudGeo, cloudMat, CLOUD_GROUPS);
    inst.material.transparent = true;
    inst.material.opacity = 0.94;
    if (inst.material.emissive) {
      inst.material.emissive.setHex(0xcfe2ee);
      inst.material.emissiveIntensity = 0.35;
    }
    this.base = [];
    for (let i = 0; i < CLOUD_GROUPS; i++) {
      this.base.push({
        x: (Math.random() - 0.5) * 2300,
        y: 155 + Math.random() * 95,
        z: (Math.random() - 0.5) * 2300,
        s: 20 + Math.random() * 30,
        ry: Math.random() * 3,
      });
    }
    this.inst = inst;
    this.place(0, 0, 0);
    finishInstanced(inst, new Array(CLOUD_GROUPS).fill(0));
    inst.frustumCulled = false;
    inst.count = this.count;
    this.scene.add(inst);
  }

  private place(envTime: number, px: number, pz: number): void {
    if (!this.inst) return;
    const d = new THREE.Object3D();
    const drift = envTime * 2.4;
    for (let i = 0; i < this.base.length; i++) {
      const b = this.base[i];
      // Build 63: nuvem recicla ao redor do jogador — num mapa de
      // vários km, a caixa fixa na origem deixava as bordas com
      // céu limpo. A deriva segue a mesma; só o centro anda junto.
      d.position.set(wrapCloudCoord(b.x + drift, px), b.y,
        wrapCloudCoord(b.z, pz));
      d.scale.setScalar(b.s);
      d.rotation.y = b.ry;
      d.updateMatrix();
      this.inst.setMatrixAt(i, d.matrix);
    }
    this.inst.instanceMatrix.needsUpdate = true;
  }

  setScale(cloudScale: number): void {
    this.count = Math.max(8, Math.floor(CLOUD_GROUPS * cloudScale));
    if (this.inst) this.inst.count = this.count;
  }

  update(envTime: number, px = 0, pz = 0): void {
    this.place(envTime, px, pz);
  }
}

// Build 65 (skills threejs-lighting/materials): environment leve
// pros heróis PBR (carro, aves, pedestre) respirarem — PMREM de
// uma ceninha própria (céu, chão quente, sol), sem RoomEnvironment
// de addon no bundle. Intensidade baixa no main pra não lavar a
// paleta; quando os props virarem Lambert (PR das skills 1/3),
// o custo fica só nos heróis mesmo.
export function createHeroEnvironment(renderer: any): any {
  const envScene = new THREE.Scene();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(50, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0x9fd4f2, side: THREE.BackSide }));
  envScene.add(sky);
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(50, 24),
    new THREE.MeshBasicMaterial({ color: 0xb59a72 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -8;
  envScene.add(ground);
  const sunBall = new THREE.Mesh(
    new THREE.SphereGeometry(6, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0xfff3d6 }));
  sunBall.position.set(23, 40, 19);
  envScene.add(sunBall);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(envScene, 0.04).texture;
  pmrem.dispose();
  return tex;
}

export function createLightingAndSky(scene: any) {
  // Luz do jogo = luz do debug (build 33, paridade de cor): mesmo
  // hemisférico 1,0 e uma fill sem sombra levantando o lado
  // oposto ao sol (debug usa 0,55; aqui 0,45 pra não achatar a
  // cena). Sem a fill, costas de ave/prédio liam azul-marinho
  // dessaturado no jogo e coloridas no palco.
  // Build 61: céu do hemisfério e fill eram azulados demais
  // (0xd8f0ff/0xbfe0f5) — fachada na sombra dos vizinhos só
  // recebe essa luz e lia cinza-azulada igual em todo prédio,
  // qualquer que fosse a cor da variante (capturas do Luan).
  // Céu quase neutro + chão mais quente: a sombra continua fria
  // em relação ao sol, mas o matiz da fachada sobrevive.
  const hemi = new THREE.HemisphereLight(0xe8f2f7, 0xb59a72, 1.0); scene.add(hemi);
  const SUN_DIR = new THREE.Vector3(0.46, 0.8, 0.38).normalize();
  const sun = new THREE.DirectionalLight(0xfff3d6, 2.7);
  sun.castShadow = true;
  // Shadow camera apertada (build 33): 280 m de vão e faixa de
  // profundidade 340–780 (antes 320 m e 120–980). O texel cai de
  // 31 pra 27 cm a 1024 e a precisão de profundidade dobra — era
  // isso que desenhava as faixas onduladas de shadow acne nas
  // fachadas e sujava as janelas no jogo. normalBias de 1,6 m
  // (5 texels, sombra deslocada/vazando) pra 0,55 (~2 texels).
  sun.shadow.camera.left = -140; sun.shadow.camera.right = 140;
  sun.shadow.camera.top = 140; sun.shadow.camera.bottom = -140;
  sun.shadow.camera.near = 340; sun.shadow.camera.far = 780;
  sun.shadow.bias = -0.00015; sun.shadow.normalBias = 0.55;
  scene.add(sun); scene.add(sun.target);
  const fill = new THREE.DirectionalLight(0xd6e6ee, 0.45);
  fill.position.set(-55, 38, -45);
  scene.add(fill); scene.add(fill.target);

  // Céu: dome com gradiente + brilho ao redor do sol (shader simples).
  const skyUniforms = {
    uTop: { value: new THREE.Color(0x2f8fd8) },
    uHorizon: { value: new THREE.Color(0xbfe6f7) },
    uSunDir: { value: SUN_DIR.clone() },
    uSunColor: { value: new THREE.Color(0xfff3d6) },
  };
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(1900, 24, 14),
    new THREE.ShaderMaterial({
      uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uTop; uniform vec3 uHorizon;
        uniform vec3 uSunDir; uniform vec3 uSunColor; varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y, -0.08, 1.0);
          vec3 col = mix(uHorizon, uTop, pow(max(h, 0.0), 0.55));
          float s = max(dot(normalize(vDir), uSunDir), 0.0);
          float s2 = s * s; float s8 = s2 * s2 * s2 * s2;
          col += uSunColor * (smoothstep(0.9992, 0.99975, s) * 1.5 + s8 * s8 * 0.3 + s2 * s2 * 0.1);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
  skyDome.renderOrder = -10; skyDome.frustumCulled = false;
  scene.add(skyDome);

  return { hemi, sun, fill, SUN_DIR, skyUniforms, skyDome };
}

export function applyQualitySettings(
  renderer: any, sun: any, clouds: CloudLayer,
  q: { pixelRatio: number; shadowSize: number; cloudScale: number },
): void {
  renderer.setPixelRatio(q.pixelRatio);
  if (q.shadowSize === 0) { sun.castShadow = false; }
  else {
    sun.castShadow = true;
    if (sun.shadow.mapSize.x !== q.shadowSize) {
      sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
  }
  clouds.setScale(q.cloudScale);
}

export class WorldEnvironment {
  private group: any = null;

  constructor(private deps: { scene: any; mats: Materials; skyUniforms: any; sun: any }) {}

  rebuild(manifest: CityManifest): void {
    const { scene, mats, skyUniforms, sun } = this.deps;
    if (this.group) {
      scene.remove(this.group);
      this.group.traverse((o: any) => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); if (o.material && o.material !== mats.water && !o.material.userData.shared) o.material.dispose(); });
    }
    const envGroup = new THREE.Group();
    this.group = envGroup;
    const fogColor = new THREE.Color(manifest.fog);
    scene.background = fogColor;
    scene.fog = new THREE.Fog(fogColor, CONFIG.fogNear, CONFIG.fogFar);
    sun.color = new THREE.Color(manifest.sun);
    skyUniforms.uHorizon.value.copy(fogColor);
    skyUniforms.uTop.value.set(manifest.sky).offsetHSL(0.02, 0.28, -0.25);
    skyUniforms.uSunColor.value.set(manifest.sun);
    mats.water.uniforms.uSun.value.set(manifest.sun);
    // Build 63 (relatório 3D das skills, item 9): água/mar/chão
    // base escalam pelo tamanho do mundo e a linha da praia vem
    // do manifest — antes o shader tinha o z da Orla cravado, o
    // mar aberto só existia pra Orla e o plano-base de 4.600 m era
    // menor que um mapa grande.
    const worldSize = manifest.size * manifest.cellSize;
    const span = Math.max(4600, worldSize * 1.7);
    // Chão base além do mundo: cinza da silhueta (não grama/areia), pra
    // dentro da névoa ler como horizonte e não como campo vazio.
    const base = new THREE.Mesh(new THREE.PlaneGeometry(span, span),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(silhouetteColor(manifest.fog)), fog: true }));
    base.rotation.x = -Math.PI / 2; base.position.y = -0.55; envGroup.add(base);
    const shoreZ = shorelineZ(manifest);
    const islandR = islandSeaRadius(manifest);
    if (islandR !== null) {
      // Ilha: mar aberto em volta de tudo (plano inteiro sob a
      // ilha, gradiente radial a partir da costa).
      mats.setShoreZ(0, islandR);
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(span, span), mats.water);
      sea.rotation.x = -Math.PI / 2; sea.position.y = -0.28; envGroup.add(sea);
    } else if (shoreZ !== null) {
      mats.setShoreZ(shoreZ);
      // Mar aberto além dos chunks, mesmo shader da água da praia.
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(span, 2500), mats.water);
      sea.rotation.x = -Math.PI / 2; sea.position.set(0, -0.28, shoreZ - 1220); envGroup.add(sea);
    }
    scene.add(envGroup);

  }
}
