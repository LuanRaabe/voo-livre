// Materiais do terreno: água e espuma em shader leve. Build 34:
// fachada/loja/telhado desenhados em CanvasTexture e os materiais
// dos props procedurais foram apagados — todo modelo vem do GLB
// (atlas de paleta), debug e jogo na mesma fonte.
// Água estilizada: gradiente por distância da praia (z do mundo),
// duas camadas de ondinhas andando e glint do sol em faixas.
// Sem reflexão real — só shader barato com fog manual via chunks.
function waterMaterial(): any {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { uTime: { value: 0 }, uDeep: { value: new THREE.Color(0x166b9e) },
        uShallow: { value: new THREE.Color(0x45b8c4) }, uSun: { value: new THREE.Color(0xfff3d6) },
        // Linha da praia em z de mundo (build 64): vem do manifest
        // via Materials.setShoreZ; -576 é o valor da Orla antiga.
        // uIslandR > 0 = ilha cercada de mar (PR #46): gradiente
        // radial a partir do raio da costa.
        uShoreZ: { value: -576 }, uIslandR: { value: 0 } },
    ]),
    fog: true,
    vertexShader: `
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTime; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSun;
      uniform float uShoreZ; uniform float uIslandR;
      varying vec3 vWorld;
      #include <fog_pars_fragment>
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        // raso perto da areia, fundo mar adentro: praia reta usa
        // a linha do manifest; ilha usa a distância radial à costa
        float depth = uIslandR > 0.0
          ? clamp((length(vWorld.xz) - uIslandR) / 420.0, 0.0, 1.0)
          : clamp((uShoreZ - vWorld.z) / 420.0, 0.0, 1.0);
        vec3 col = mix(uShallow, uDeep, depth);
        vec2 p = vWorld.xz;
        float w1 = sin(p.x * 0.16 + uTime * 1.15 + sin(p.y * 0.21 + uTime * 0.7) * 1.6);
        float w2 = sin(p.y * 0.34 - uTime * 1.5 + sin(p.x * 0.09 - uTime * 0.5) * 2.2);
        float crest = smoothstep(0.72, 0.98, w1 * 0.5 + w2 * 0.5);
        col += vec3(0.55, 0.75, 0.8) * crest * 0.35;
        // glint: faixas de brilho do sol tremulando
        float glint = smoothstep(0.965, 1.0, sin(p.x * 0.85 + p.y * 2.6 + uTime * 2.6 + w1 * 3.0));
        col += uSun * glint * (0.35 + depth * 0.55);
        float sparkle = step(0.997, hash(floor(p * 1.6) + floor(uTime * 2.0)));
        col += uSun * sparkle * 0.5;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

// Espuma na beira da areia: faixas que avançam e recuam (alpha animado).
function foamMaterial(): any {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { uTime: { value: 0 } },
    ]),
    fog: true, transparent: true, depthWrite: false,
    vertexShader: `
      varying vec3 vWorld; varying vec2 vUv;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vWorld; varying vec2 vUv;
      #include <fog_pars_fragment>
      void main() {
        float wave = sin(uTime * 0.9 + vWorld.x * 0.05) * 0.5 + 0.5;
        float edge = smoothstep(0.0, 0.35 + wave * 0.4, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
        float lace = 0.55 + 0.45 * sin(vWorld.x * 0.9 + sin(vWorld.z * 2.2 + uTime * 1.7) * 2.0);
        float a = edge * lace * 0.85;
        gl_FragColor = vec4(vec3(0.98, 1.0, 1.0), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

export class Materials {
  water: any; foam: any;
  constructor() {
    this.water = waterMaterial();
    this.foam = foamMaterial();
  }
  setTime(t: number) {
    this.water.uniforms.uTime.value = t;
    this.foam.uniforms.uTime.value = t;
  }
  setShoreZ(z: number, islandR = 0) {
    this.water.uniforms.uShoreZ.value = z;
    this.water.uniforms.uIslandR.value = islandR;
  }
}
export const CELL_COLORS: Record<string, string> = {
  C: '#b8ab90', V: '#4c5257', S: '#d8cfc0', X: '#f2f2f2', P: '#5da75f',
  A: '#ecd9a8', I: '#9c6b47', M: '#3596bd', E: '#dfae7c',
};
