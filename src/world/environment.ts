// Iluminação, céu (dome com gradiente), nuvens GLB e ambiente de
// horizonte/cidade (mar aberto, chão base e skyline em predio-lod).
import type { Materials } from './materials';
import type { CityManifest } from './cityTypes';
import { instancedAssetMesh, finishInstanced } from '../assets/glbAssets';
import { CONFIG } from '../config';

export const CLOUD_GROUPS = 64;

export class CloudLayer {
  private inst: any = null;
  private count = CLOUD_GROUPS;

  constructor(private scene: any) {}

  build(): void {
    const inst = instancedAssetMesh('nuvem', CLOUD_GROUPS);
    inst.material.transparent = true;
    inst.material.opacity = 0.94;
    if (inst.material.emissive) {
      inst.material.emissive.setHex(0xcfe2ee);
      inst.material.emissiveIntensity = 0.35;
    }
    const d = new THREE.Object3D();
    for (let i = 0; i < CLOUD_GROUPS; i++) {
      const base = 20 + Math.random() * 30;
      d.position.set((Math.random() - 0.5) * 2300,
        155 + Math.random() * 95, (Math.random() - 0.5) * 2300);
      d.scale.setScalar(base);
      d.rotation.y = Math.random() * 3;
      d.updateMatrix();
      inst.setMatrixAt(i, d.matrix);
    }
    finishInstanced(inst, new Array(CLOUD_GROUPS).fill(0));
    inst.frustumCulled = false;
    inst.count = this.count;
    this.scene.add(inst);
    this.inst = inst;
  }

  setScale(cloudScale: number): void {
    this.count = Math.max(8, Math.floor(CLOUD_GROUPS * cloudScale));
    if (this.inst) this.inst.count = this.count;
  }

  update(envTime: number): void {
    if (this.inst) this.inst.position.x = ((envTime * 2.4 + 1200) % 2400) - 1200;
  }
}

export function createLightingAndSky(scene: any) {
  // Luz do jogo = luz do debug (build 33, paridade de cor): mesmo
  // hemisférico 1,0 e uma fill fria sem sombra levantando o lado
  // oposto ao sol (debug usa 0,55; aqui 0,45 pra não achatar a
  // cena). Sem a fill, costas de ave/prédio liam azul-marinho
  // dessaturado no jogo e coloridas no palco.
  const hemi = new THREE.HemisphereLight(0xd8f0ff, 0xa08a68, 1.0); scene.add(hemi);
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
  const fill = new THREE.DirectionalLight(0xbfe0f5, 0.45);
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
    const base = new THREE.Mesh(new THREE.PlaneGeometry(4600, 4600),
      new THREE.MeshLambertMaterial({ color: manifest.pattern === 'orla' ? 0xe6d3a3 : 0x7d9b6a }));
    base.rotation.x = -Math.PI / 2; base.position.y = -0.55; envGroup.add(base);
    if (manifest.pattern === 'orla') {
      // Mar aberto além dos chunks, mesmo shader da água da praia.
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(4600, 2500), mats.water);
      sea.rotation.x = -Math.PI / 2; sea.position.set(0, -0.28, -576 - 1220); envGroup.add(sea);
    }
    // Skyline distante pra fechar o horizonte: módulo "andar" do
    // kit predio-lod instanciado (build 34 — era caixa colorida por
    // instância, segunda implementação de prédio).
    {
      const count = 110;
      const inst = instancedAssetMesh('predio-lod', count, 'andar');
      const d = new THREE.Object3D();
      const variants: number[] = [];
      let placed = 0, guard = 0;
      while (placed < count && guard++ < 800) {
        const a = Math.random() * Math.PI * 2;
        const x = Math.cos(a), z = Math.sin(a);
        if (manifest.pattern === 'orla' && z < -0.32) continue; // lado do mar fica aberto
        const r = 1000 + Math.random() * 260;
        const w = 46 + Math.random() * 70, h = 42 + Math.random() * 105;
        d.position.set(x * r, 0, z * r);
        // módulo andar: 8,24 × 3,2 × 8,6 m nominais
        d.scale.set(w / 8.24, h / 3.2, w / 8.6);
        d.rotation.y = a; d.updateMatrix();
        inst.setMatrixAt(placed, d.matrix);
        variants.push(Math.floor(Math.random() * 6));
        placed++;
      }
      inst.count = placed;
      finishInstanced(inst, variants);
      envGroup.add(inst);
    }
    scene.add(envGroup);

  }
}
