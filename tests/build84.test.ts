// Build 84: pombo e parceiro nas cores da referência do Luan,
// sobre o gerador procedural do Freebuff (build 81, base
// declarada). Pombo azul-acinzentado com mancha rosa/teal no
// peito; parceiro marrom/caramelo com asset próprio.
import { describe, expect, test } from 'bun:test';
import { readFileSync, existsSync } from 'fs';
import { BUILD_NUMBER, VERSION } from '../src/core/version';
import { ASSET_NAMES } from '../src/assets/glbAssets';
import { ASSET_METRICS } from '../src/assets/assetMetrics';
import { PARTNER_CONFIG, PIGEON_CONFIG } from '../src/birds/pigeonModel';
import { DEBUG_MODELS } from '../src/debug/catalog';

const src = (f: string) => readFileSync(f, 'utf8');

describe('pombo + parceiro da referência (build 84)', () => {
  test('versão', () => {
    expect(BUILD_NUMBER).toBe(85);
    expect(VERSION).toBe('1.40.0');
    expect(JSON.parse(src('package.json')).version).toBe('1.40.0');
    const changelog = src('CHANGELOG.md');
    expect(changelog).toContain('## [1.39.0] - 2026-12-29');
    expect(changelog).toContain('Build 84 — pombo e parceiro');
    expect(changelog).toContain('Base declarada: o gerador procedural do Freebuff');
  });

  test('gerador: paleta da referência e parceiro caramelo', () => {
    const gen = src('tools/assets-pipeline/pombo_procedural.py');
    // Pombo azul-acinzentado claro, rosa/teal, barra azul-marinho.
    expect(gen).toContain("'body': 0xb8cbdd");
    expect(gen).toContain("'neckPurple': 0xe04a9a"); // build 85: rosa mais saturado
    expect(gen).toContain("'bar': 0x24344d");
    // Parceiro marrom/caramelo do mesmo gerador.
    expect(gen).toContain('PALETTE_PARCEIRO_HEX');
    expect(gen).toContain("'body': 0xc08a5e");
    expect(gen).toContain("metrics['parceiro']");
    expect(gen).toContain("metrics['parceiro-lod']");
  });

  test('assets do parceiro registrados e restauráveis', () => {
    expect(ASSET_NAMES).toContain('parceiro');
    expect(ASSET_NAMES).toContain('parceiro-lod');
    expect(ASSET_METRICS['parceiro'].tris).toBeGreaterThan(2000);
    expect(ASSET_METRICS['parceiro-lod'].tris).toBeLessThan(1500);
    expect(existsSync('referencias/parceiro.glb.gz.b64')).toBe(true);
    expect(existsSync('referencias/parceiro-lod.glb.gz.b64')).toBe(true);
    // Mesmo orçamento do pombo (mesma malha, outra paleta).
    expect(ASSET_METRICS['parceiro'].tris)
      .toBe(ASSET_METRICS['pombo'].tris);
  });

  test('parceiro usa asset próprio no jogo e no debug', () => {
    expect(PARTNER_CONFIG.asset).toBe('parceiro');
    expect(PARTNER_CONFIG.kind).toBe('parceiro-procedural');
    expect(PARTNER_CONFIG.pivots).toEqual(PIGEON_CONFIG.pivots);
    expect(src('src/gameplay/partner.ts')).toContain('parceiro: true');
    const dbg = DEBUG_MODELS.find(m => m.id === 'ave-parceiro');
    expect(dbg?.assetId).toBe('parceiro');
    expect(dbg?.group).toBe('Personagens');
  });
});
