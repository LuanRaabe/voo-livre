// Bundle UMD-like de runtime: expõe window.THREE com o core do npm
// + GLTFLoader e SkeletonUtils (addons ESM oficiais do pacote three).
// Gerado por tools/build.ts — não depende mais de three.min.js externo.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';

window.THREE = Object.assign({}, THREE, {
  GLTFLoader,
  SkeletonUtils: { clone: skeletonClone },
});
