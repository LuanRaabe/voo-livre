// Build 69: catálogo do debug reorganizado em grupos por
// assunto (Personagens, História, Cidade e props, Natureza,
// Comidas, Cena e efeitos, LODs por último), Dona Cida e neto
// com entrada própria e busca sem acento casando nome/grupo/id.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import {
  DEBUG_GROUPS, DEBUG_MODELS, modelMatchesSearch, normalizeSearch,
} from '../src/debug/catalog';

const src = (f: string) => readFileSync(f, 'utf8');
const byId = (id: string) => DEBUG_MODELS.find(m => m.id === id)!;
const idsIn = (group: string) =>
  DEBUG_MODELS.filter(m => m.group === group).map(m => m.id);

describe('catálogo do debug por assunto (build 69)', () => {
  test('grupos na ordem combinada, contíguos, LODs por último', () => {
    expect([...DEBUG_GROUPS]).toEqual([
      'Personagens', 'História', 'Cidade e props', 'Natureza',
      'Comidas', 'Cena e efeitos', 'LODs',
    ]);
    // A sequência de grupos da lista é exatamente a ordem acima,
    // sem grupo repetido depois de sair dele (cabeçalho único).
    const seen: string[] = [];
    for (const m of DEBUG_MODELS)
      if (seen[seen.length - 1] !== m.group) seen.push(m.group);
    expect(seen).toEqual([...DEBUG_GROUPS]);
    // Todo modelo está num grupo conhecido e todo LOD mora no
    // grupo final (nenhum LOD escondido no meio da lista).
    for (const m of DEBUG_MODELS) {
      expect(DEBUG_GROUPS).toContain(m.group as never);
      expect(!!m.lod, m.id).toBe(m.group === 'LODs');
    }
  });

  test('cada grupo tem os modelos certos, na ordem certa', () => {
    expect(idsIn('Personagens')).toEqual([
      // ave-pombo-novo entra na build 72; build 87 põe o
      // Hunyuan anterior ao lado de cada ave pra comparar.
      'ave-pombo', 'ave-pombo-hunyuan', 'ave-pombo-novo',
      'ave-corvo', 'ave-corvo-hunyuan',
      'ave-gaivota', 'ave-gaivota-hunyuan',
      'galinha', 'dragao', 'dragao-hunyuan', 'pedestre', 'olhos',
    ]);
    // farol e construções dos distritos entram na build 75.
    expect(idsIn('História')).toEqual([
      'correio', 'carta', 'farol', 'dona-cida', 'neto',
    ]);
    expect(idsIn('Cidade e props')).toEqual([
      'predio', 'casa', 'sobrado', 'loja', 'mercado', 'galpao',
      'fabrica', 'barraca', 'guarda-sol', 'banco', 'poste',
      'lixeira', 'pier', 'guarda-corpo', 'carro',
    ]);
    expect(idsIn('Natureza')).toEqual(['arvore', 'palmeira', 'arbusto']);
    expect(idsIn('Comidas')).toEqual([
      'comida-pizza', 'comida-fritas', 'comida-fruta',
      'comida-peixe', 'comida-resto', 'comida-pipoca',
    ]);
    expect(idsIn('Cena e efeitos')).toEqual(['nuvem', 'coco']);
    expect(idsIn('LODs')).toEqual([
      'ave-pombo-lod', 'ave-pombo-hunyuan-lod',
      'ave-corvo-lod', 'ave-corvo-hunyuan-lod',
      'ave-gaivota-lod', 'ave-gaivota-hunyuan-lod',
      'galinha-lod', 'dragao-lod', 'dragao-hunyuan-lod',
      'predio-lod', 'casa-lod',
      'sobrado-lod', 'loja-lod', 'mercado-lod', 'galpao-lod',
      'fabrica-lod', 'barraca-lod',
      'guarda-sol-lod', 'banco-lod', 'poste-lod', 'arvore-lod',
      'palmeira-lod',
    ]);
    // Nenhum modelo ficou fora da tabela de ordem.
    expect(DEBUG_MODELS.length).toBe(65); // build 87: +6 Hunyuan pra comparar
  });

  test('Dona Cida e neto: pedestre com roupa/escala/clip do mundo', () => {
    const cida = byId('dona-cida');
    expect(cida.kind).toBe('pedestrian');
    expect(cida.sourceId).toBe('pedestre');
    expect(cida.stageScale).toBe(0.94);
    expect(cida.variants.map(v => v.id)).toEqual(['4']);
    expect(cida.animations.map(a => a.id)).toContain('Idle_Subtle');
    const neto = byId('neto');
    expect(neto.kind).toBe('pedestrian');
    expect(neto.sourceId).toBe('pedestre');
    expect(neto.stageScale).toBe(0.68);
    expect(neto.variants.map(v => v.id)).toEqual(['3']);
    expect(neto.animations.map(a => a.id)).toContain('Idle_A');
    // A fonte é a mesma do mundo (storyAssets), sem divergir.
    const world = src('src/gameplay/storyAssets.ts');
    expect(world).toContain('4, 0.94');
    expect(world).toContain('3, 0.68');
  });

  test('busca casa nome, grupo e id, ignorando acento', () => {
    expect(normalizeSearch('História Árvore')).toBe('historia arvore');
    const hits = (q: string) => DEBUG_MODELS
      .filter(m => modelMatchesSearch(m, q)).map(m => m.id);
    // Grupo inteiro pelo nome do grupo, sem acento.
    expect(hits('historia')).toEqual(idsIn('História'));
    expect(hits('HISTÓRIA')).toEqual(idsIn('História'));
    expect(hits('natureza')).toEqual(idsIn('Natureza'));
    expect(hits('lods')).toEqual(idsIn('LODs'));
    // Nome sem acento acha o modelo acentuado (e o LOD dele).
    expect(hits('arvore')).toEqual(['arvore', 'arvore-lod']);
    expect(hits('predio')).toEqual(['predio', 'predio-lod']);
    // Id exato também casa.
    expect(hits('ave-pombo-lod')).toEqual(['ave-pombo-lod']);
    expect(hits('dona-cida')).toEqual(['dona-cida']);
    // Busca vazia mostra tudo; sem casamento, nada.
    expect(hits('').length).toBe(DEBUG_MODELS.length);
    expect(hits('xyzzy')).toEqual([]);
  });

  test('viewer esconde cabeçalho de grupo vazio (lista e select)', () => {
    const viewer = src('src/debug/modelViewer.ts');
    expect(viewer).toContain("h.dataset.group = group");
    expect(viewer).toContain("optgroup.dataset.group = group");
    expect(viewer).toContain('visibleGroups');
    expect(viewer).toContain('modelMatchesSearch');
    expect(viewer).toContain('m.stageScale');
  });

  test('versão build 69 / v1.30.4', () => {
    const version = src('src/core/version.ts');
    expect(version).toContain("VERSION = '1.44.0'");
    expect(version).toContain('BUILD_NUMBER = 91');
    expect(JSON.parse(src('package.json')).version).toBe('1.44.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.32.1] - 2026-12-28');
    expect(changelog).toContain('Build 71');
    expect(changelog).toContain(
      '[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.41.0...HEAD');
  });
});
