// Gerado por tools/assets-pipeline/build_assets.py (build 30) — não editar na mão.
// Métricas antes/depois de cada asset migrado pro pipeline
// do carro (GLB + atlas de paleta + AO assado), pro debug.
export interface AssetMetrics {
  tris: number; bytes: number; drawCalls: number;
  budget?: number; variantBandRows: number;
  beforeTris: number; beforeChars: number;
  verts?: number; before?: number; clips?: string[];
}
export const ASSET_METRICS: Record<string, AssetMetrics> = {
  "barraca": {
    "tris": 1594,
    "bytes": 58856,
    "verts": 2921,
    "drawCalls": 1,
    "variantBandRows": 2,
    "budget": 1600,
    "beforeTris": 17086,
    "beforeChars": 224504
  },
  "palmeira": {
    "tris": 748,
    "bytes": 19436,
    "verts": 779,
    "drawCalls": 1,
    "variantBandRows": 1,
    "budget": 1200,
    "beforeTris": 10000,
    "beforeChars": 132824
  },
  "guarda-sol": {
    "tris": 435,
    "bytes": 14820,
    "verts": 607,
    "drawCalls": 1,
    "variantBandRows": 2,
    "budget": 1200,
    "beforeTris": 10078,
    "beforeChars": 129240
  },
  "arvore": {
    "tris": 1076,
    "bytes": 22172,
    "verts": 823,
    "drawCalls": 1,
    "variantBandRows": 3,
    "budget": 1200,
    "beforeTris": 0,
    "beforeChars": 0
  },
  "banco": {
    "tris": 300,
    "bytes": 13548,
    "verts": 580,
    "drawCalls": 1,
    "variantBandRows": 2,
    "budget": 800,
    "beforeTris": 0,
    "beforeChars": 0
  },
  "poste": {
    "tris": 616,
    "bytes": 15984,
    "verts": 617,
    "drawCalls": 1,
    "variantBandRows": 1,
    "budget": 800,
    "beforeTris": 0,
    "beforeChars": 0
  },
  "pizza": {
    "tris": 1228,
    "bytes": 32796,
    "verts": 1436,
    "drawCalls": 1,
    "variantBandRows": 1,
    "budget": 1300,
    "beforeTris": 0,
    "beforeChars": 0
  },
  "comida-praia": {
    "tris": 484,
    "bytes": 17932,
    "verts": 785,
    "drawCalls": 1,
    "variantBandRows": 1,
    "budget": 800,
    "beforeTris": 0,
    "beforeChars": 0
  },
  "pier": {
    "tris": 534,
    "bytes": 20812,
    "drawCalls": 2,
    "budget": 800,
    "variantBandRows": 1,
    "beforeTris": 0,
    "beforeChars": 0
  },
  "predio": {
    "tris": 2093,
    "bytes": 79152,
    "drawCalls": 4,
    "budget": 2400,
    "variantBandRows": 2,
    "beforeTris": 0,
    "beforeChars": 0
  },
  "pombo": {
    "tris": 2869,
    "before": 10539,
    "verts": 1210,
    "drawCalls": 1,
    "variantBandRows": 0,
    "bytes": 58220,
    "budget": 3500,
    "beforeTris": 10539,
    "beforeChars": 190044
  },
  "pombo-lod": {
    "tris": 911,
    "before": 10539,
    "verts": 329,
    "drawCalls": 1,
    "variantBandRows": 0,
    "bytes": 19880,
    "budget": 1200,
    "beforeTris": 10539,
    "beforeChars": 190044
  },
  "corvo": {
    "tris": 2826,
    "before": 10667,
    "verts": 959,
    "drawCalls": 1,
    "variantBandRows": 0,
    "bytes": 50084,
    "budget": 3500,
    "beforeTris": 10667,
    "beforeChars": 183144
  },
  "corvo-lod": {
    "tris": 903,
    "before": 10667,
    "verts": 267,
    "drawCalls": 1,
    "variantBandRows": 0,
    "bytes": 17756,
    "budget": 1200,
    "beforeTris": 10667,
    "beforeChars": 183144
  },
  "gaivota": {
    "tris": 2848,
    "before": 10541,
    "verts": 1091,
    "drawCalls": 1,
    "variantBandRows": 0,
    "bytes": 54432,
    "budget": 3500,
    "beforeTris": 10541,
    "beforeChars": 194708
  },
  "gaivota-lod": {
    "tris": 875,
    "before": 10541,
    "verts": 301,
    "drawCalls": 1,
    "variantBandRows": 0,
    "bytes": 18768,
    "budget": 1200,
    "beforeTris": 10541,
    "beforeChars": 194708
  },
  "pedestre": {
    "tris": 2338,
    "before": 10000,
    "verts": 2658,
    "drawCalls": 1,
    "variantBandRows": 10,
    "clips": [
      "Walk",
      "Walk_Female",
      "Jog",
      "Idle_A",
      "Idle_Subtle",
      "Idle_TalkingPhone",
      "Sitting_Idle",
      "Rest Pose"
    ],
    "bytes": 210596,
    "budget": 2500,
    "beforeTris": 10000,
    "beforeChars": 0
  },
  "carro": {
    "tris": 3464,
    "bytes": 64008,
    "drawCalls": 5,
    "budget": 3500,
    "variantBandRows": 2,
    "beforeTris": 10570,
    "beforeChars": 130216
  }
};
