// Materiais low-poly bonitos: fachadas/lojas/telhados desenhados em
// CanvasTexture compartilhada (nunca geometria por janela), água e
// espuma em shader leve. Poucas texturas, cache por classe+variante —
// instancing continua mandando nos draw calls.
function canvas(w: number, h: number) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return { c, g: c.getContext('2d')! };
}
// RNG determinístico pequeno pras texturas (mesma cara a cada load).
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

// Fachada: 3 janelas x 4 andares por tile. Varanda com guarda-corpo,
// ar-condicionado, vidro variado (reflexo azulado / escuro / aceso),
// cortina, pilastra entre vãos e faixa de laje entre andares.
function facadeTexture(variant: number): any {
  const { c, g } = canvas(256, 256);
  const rnd = lcg(1234 + variant * 777);
  g.fillStyle = '#f4efe6'; g.fillRect(0, 0, 256, 256);
  // textura de parede: manchas suaves
  for (let i = 0; i < 260; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(120,100,80,.05)' : 'rgba(255,255,255,.16)';
    g.fillRect(rnd() * 256, rnd() * 256, 6 + rnd() * 22, 4 + rnd() * 12);
  }
  const cols = 3, rows = 4, cw = 256 / cols, ch = 256 / rows;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const ox = x * cw, oy = y * ch;
    // pilastra + faixa de laje
    g.fillStyle = 'rgba(90,75,60,.14)'; g.fillRect(ox, oy, 3, ch);
    g.fillStyle = 'rgba(90,75,60,.20)'; g.fillRect(ox, oy + ch - 3, cw, 3);
    g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(ox, oy + ch - 5, cw, 2);
    const wx = ox + cw * 0.24, wy = oy + ch * 0.16, ww = cw * 0.52, wh = ch * 0.52;
    const balcony = rnd() < (variant ? 0.3 : 0.45); // varanda 3D instanciada entra por cima
    // moldura
    g.fillStyle = '#fdfaf3'; g.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
    g.fillStyle = 'rgba(60,50,40,.35)'; g.fillRect(wx - 3, wy + wh + 3, ww + 6, 3);
    // vidro
    const kind = rnd();
    const grad = g.createLinearGradient(wx, wy, wx + ww, wy + wh);
    if (kind < 0.14) { grad.addColorStop(0, '#f5d9a0'); grad.addColorStop(1, '#e0aa62'); }
    else if (kind < 0.55) { grad.addColorStop(0, '#bcd9ea'); grad.addColorStop(0.55, '#74a3bd'); grad.addColorStop(1, '#456a82'); }
    else { grad.addColorStop(0, '#4a6076'); grad.addColorStop(1, '#26384a'); }
    g.fillStyle = grad; g.fillRect(wx, wy, ww, wh);
    // reflexo diagonal + caixilho + cortina
    g.fillStyle = 'rgba(255,255,255,.38)';
    g.beginPath(); g.moveTo(wx + ww * 0.12, wy + wh); g.lineTo(wx + ww * 0.5, wy);
    g.lineTo(wx + ww * 0.72, wy); g.lineTo(wx + ww * 0.34, wy + wh); g.fill();
    if (rnd() < 0.4) { g.fillStyle = 'rgba(250,246,235,.75)'; g.fillRect(wx, wy, ww * (0.3 + rnd() * 0.3), wh); }
    g.fillStyle = 'rgba(253,250,243,.9)';
    g.fillRect(wx + ww / 2 - 1.5, wy, 3, wh); g.fillRect(wx, wy + wh * 0.42, ww, 2.5);
    if (balcony) {
      const bx = ox + cw * 0.1, bw = cw * 0.8, by = oy + ch * 0.74;
      g.fillStyle = 'rgba(70,58,45,.28)'; g.fillRect(bx, by + 10, bw, 4); // sombra da laje
      g.fillStyle = '#e9e1d2'; g.fillRect(bx, by + 6, bw, 5);            // laje da varanda
      g.strokeStyle = 'rgba(70,80,92,.85)'; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(bx, by - 8); g.lineTo(bx + bw, by - 8); g.stroke();
      g.lineWidth = 1;
      for (let i = 0; i <= 8; i++) {
        g.beginPath(); g.moveTo(bx + (bw / 8) * i, by - 8); g.lineTo(bx + (bw / 8) * i, by + 6); g.stroke();
      }
      if (rnd() < 0.5) { // plantinha na varanda
        g.fillStyle = '#4e8f52';
        g.beginPath(); g.arc(bx + bw * (0.2 + rnd() * 0.6), by - 4, 5, 0, 7); g.fill();
      }
    }
    if (rnd() < 0.3) { // ar-condicionado pintado (o 3D é instanciado)
      const ax = ox + cw * 0.8, ay = oy + ch * 0.3;
      g.fillStyle = 'rgba(60,50,40,.3)'; g.fillRect(ax + 2, ay + 12, 15, 3);
      g.fillStyle = '#dfe5ea'; g.fillRect(ax, ay, 15, 13);
      g.fillStyle = '#9fb2c0';
      for (let i = 0; i < 3; i++) g.fillRect(ax + 2, ay + 3 + i * 3.4, 11, 1.6);
    }
  }
  // AO fake na base do tile (escurece perto do chão quando repeat=1)
  const ao = g.createLinearGradient(0, 256 - 42, 0, 256);
  ao.addColorStop(0, 'rgba(50,40,30,0)'); ao.addColorStop(1, 'rgba(50,40,30,.30)');
  g.fillStyle = ao; g.fillRect(0, 256 - 42, 256, 42);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// Térreo comercial: placa, toldo listrado, vitrine com reflexo, porta.
function shopTexture(variant: number): any {
  const { c, g } = canvas(256, 96);
  const rnd = lcg(987 + variant * 331);
  g.fillStyle = '#efe7da'; g.fillRect(0, 0, 256, 96);
  g.fillStyle = '#fbf7ee'; g.fillRect(0, 0, 256, 20); // placa (tintida pela instância)
  g.fillStyle = 'rgba(70,60,50,.55)';
  let sx = 14;
  while (sx < 210) { const w = 12 + rnd() * 30; g.fillRect(sx, 7, w, 7); sx += w + 10; } // "letras"
  // toldo listrado
  for (let x = 0; x < 256; x += 32) {
    g.fillStyle = (x / 32) % 2 ? '#f6f1e6' : '#c9c2b4';
    g.beginPath(); g.moveTo(x, 20); g.lineTo(x + 32, 20); g.lineTo(x + 28, 38); g.lineTo(x + 4, 38); g.fill();
  }
  g.fillStyle = 'rgba(60,50,40,.35)'; g.fillRect(0, 38, 256, 4);
  // vitrine
  const grad = g.createLinearGradient(0, 42, 0, 92);
  grad.addColorStop(0, '#a9c9dc'); grad.addColorStop(0.6, '#64869c'); grad.addColorStop(1, '#3d5a6e');
  g.fillStyle = grad; g.fillRect(10, 42, 168, 50);
  g.fillStyle = 'rgba(255,255,255,.4)';
  g.beginPath(); g.moveTo(30, 92); g.lineTo(80, 42); g.lineTo(105, 42); g.lineTo(55, 92); g.fill();
  g.fillStyle = 'rgba(255,230,180,.5)'; g.fillRect(14, 72, 160, 14); // interior aceso
  g.fillStyle = '#fdfaf3';
  for (let x = 10; x <= 178; x += 42) g.fillRect(x - 2, 42, 4, 50);
  g.fillRect(8, 40, 172, 4);
  // porta
  g.fillStyle = '#4a5a6a'; g.fillRect(196, 42, 44, 50);
  g.fillStyle = '#8fb8d4'; g.fillRect(201, 47, 34, 26);
  g.fillStyle = '#e8eef2'; g.fillRect(230, 72, 6, 3);
  const ao = g.createLinearGradient(0, 74, 0, 96);
  ao.addColorStop(0, 'rgba(50,40,30,0)'); ao.addColorStop(1, 'rgba(50,40,30,.4)');
  g.fillStyle = ao; g.fillRect(0, 74, 256, 22);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// Telhado visto de cima: laje com brita, junta, caixa de escada desenhada
// e borda escura (o parapeito 3D entra como geometria instanciada).
function roofTexture(): any {
  const { c, g } = canvas(128, 128);
  const rnd = lcg(555);
  g.fillStyle = '#cfc8bc'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(100,90,75,.18)' : 'rgba(255,255,255,.2)';
    g.fillRect(rnd() * 128, rnd() * 128, 2, 2);
  }
  g.strokeStyle = 'rgba(90,80,65,.4)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(64, 0); g.lineTo(64, 128); g.moveTo(0, 64); g.lineTo(128, 64); g.stroke();
  g.fillStyle = 'rgba(120,108,90,.55)'; g.fillRect(14, 14, 34, 26); // casa de máquinas
  g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(14, 14, 34, 4);
  g.fillStyle = 'rgba(70,60,48,.5)'; g.fillRect(0, 0, 128, 5); g.fillRect(0, 123, 128, 5);
  g.fillRect(0, 0, 5, 128); g.fillRect(123, 0, 5, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// Água estilizada: gradiente por distância da praia (z do mundo),
// duas camadas de ondinhas andando e glint do sol em faixas.
// Sem reflexão real — só shader barato com fog manual via chunks.
function waterMaterial(): any {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { uTime: { value: 0 }, uDeep: { value: new THREE.Color(0x166b9e) },
        uShallow: { value: new THREE.Color(0x45b8c4) }, uSun: { value: new THREE.Color(0xfff3d6) } },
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
      varying vec3 vWorld;
      #include <fog_pars_fragment>
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        // raso perto da areia (z ~ -576 na Orla), fundo mar adentro
        float depth = clamp((-576.0 - vWorld.z) / 420.0, 0.0, 1.0);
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

const std = (opts: any) => {
  const { roughness, metalness, ...rest } = opts;
  return new THREE.MeshLambertMaterial(rest);
};

export class Materials {
  building: any[][]; shop: any[]; roof: any; trim: any;
  trunk: any; leaf: any; palmLeaf: any; bush: any;
  umbrella: any; umbrellaPole: any; lamp: any; lampHead: any;
  stall: any; stallRoof: any; waterTank: any; bench: any;
  trash: any; rail: any; deck: any;
  water: any; foam: any;
  constructor() {
    // [classe de altura][variante] — variante alterna por chunk, então
    // quarteirões vizinhos não repetem o mesmo padrão de janela.
    const repeats: [number, number][] = [[1, 1], [1, 2], [1, 4]];
    this.building = repeats.map(([rx, ry]) => [0, 1].map(v => {
      const t = facadeTexture(v); t.repeat.set(rx, ry);
      return std({ map: t, roughness: 0.95 });
    }));
    this.shop = [0, 1].map(v => std({ map: shopTexture(v), roughness: 0.9 }));
    this.roof = std({ map: roofTexture(), roughness: 0.98 });
    this.trim = std({ color: 0xffffff, roughness: 0.95 });
    this.trunk = std({ color: 0x7d5a3c, flatShading: true });
    this.leaf = std({ color: 0xffffff, flatShading: true, roughness: 1 });
    this.palmLeaf = std({ color: 0xffffff, flatShading: true, roughness: 1, side: THREE.DoubleSide });
    this.bush = std({ color: 0xffffff, flatShading: true, roughness: 1 });
    this.umbrella = std({ color: 0xffffff, flatShading: true, side: THREE.DoubleSide });
    this.umbrellaPole = std({ color: 0xf2ead8 });
    this.lamp = std({ color: 0x46525e, roughness: 0.6, metalness: 0.35 });
    this.lampHead = std({ color: 0xfff6d8, emissive: 0xffedb5, emissiveIntensity: 0.55 });
    this.stall = std({ color: 0xffffff, roughness: 0.9 });
    this.stallRoof = std({ color: 0xffffff, flatShading: true, side: THREE.DoubleSide });
    this.waterTank = std({ color: 0x3a7ca8, roughness: 0.55 });
    this.bench = std({ color: 0xffffff, roughness: 0.9 });
    this.trash = std({ color: 0x3f8f83, roughness: 0.7 });
    this.rail = std({ color: 0xe8eef2, roughness: 0.5, metalness: 0.3 });
    this.deck = std({ color: 0x9c6b47, roughness: 0.95 });
    this.water = waterMaterial();
    this.foam = foamMaterial();
  }
  setTime(t: number) {
    this.water.uniforms.uTime.value = t;
    this.foam.uniforms.uTime.value = t;
  }
}
export const CELL_COLORS: Record<string, string> = {
  C: '#b8ab90', V: '#4c5257', S: '#d8cfc0', X: '#f2f2f2', P: '#5da75f',
  A: '#ecd9a8', I: '#9c6b47', M: '#3596bd', E: '#dfae7c',
};
