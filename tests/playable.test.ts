// Personagens jogáveis (build 56): galinha e dragãozinho na
// escolha de personagens, com física própria declarada em
// species.ts — galinha de voo curto e esforçado (empuxo fraco,
// cansa rápido, plana mal), dragão de voo forte e planeio
// longo. Mesma física de empuxo na direção do bico das aves.
import { describe, expect, test } from 'bun:test';
import { SPECIES, speciesById } from '../src/birds/species';
import { newFlight, stepFlight, flapThrust } from '../src/birds/flight';
import { stepGround, STAND_HEIGHT } from '../src/birds/ground';
import { creaturePose } from '../src/birds/creatureModel';
import { parseSaveData, exportSaveJson, importSaveJson }
  from '../src/core/save';

const fly = (id: string, pitchIn: number, flap: boolean,
             secs: number, speed?: number) => {
  const sp = speciesById(id);
  const s = newFlight(0, 200, 0, 0);
  s.speed = speed ?? sp.cruise;
  for (let i = 0; i < 60 * secs; i++)
    stepFlight(s, { turn: 0, pitch: pitchIn, flap, dive: false },
               sp, 1 / 60, 100);
  return s;
};

describe('galinha e dragão jogáveis (build 56)', () => {
  test('elenco de 5 personagens com parâmetros próprios', () => {
    expect(SPECIES.map(s => s.id)).toEqual(
      ['pombo', 'corvo', 'gaivota', 'galinha', 'dragao', 'morcego', 'gato']);
    const galinha = speciesById('galinha');
    const dragao = speciesById('dragao');
    const pombo = speciesById('pombo');
    const gaivota = speciesById('gaivota');
    expect(galinha.kind).toBe('criatura');
    expect(dragao.kind).toBe('criatura');
    // Galinha: empuxo mais fraco, dreno maior, pior planeio.
    expect(galinha.flapPower).toBeLessThan(pombo.flapPower);
    expect(galinha.staminaDrain).toBeGreaterThan(pombo.staminaDrain);
    expect(galinha.sink).toBeGreaterThan(pombo.sink);
    expect(galinha.cruise).toBeLessThan(pombo.cruise);
    expect(galinha.flapHz).toBeGreaterThan(pombo.flapHz);
    // Dragão: empuxo mais forte e planeio mais longo que todos.
    for (const sp of SPECIES)
      if (sp.id !== 'dragao') {
        expect(dragao.flapPower).toBeGreaterThan(sp.flapPower);
        expect(dragao.sink).toBeLessThan(sp.sink);
      }
    expect(dragao.wingspan * dragao.scale)
      .toBeGreaterThan(gaivota.wingspan * gaivota.scale);
    // Dietas: galinha adora pipoca; dragão come de tudo/peixe.
    expect(galinha.diet).toContain('pipoca');
    expect(dragao.diet).toContain('peixe');
    expect(dragao.diet.length).toBe(6);
    expect(galinha.waterLanding).toBe(false);
    expect(dragao.waterLanding).toBe(true); // PR #46: dragão nada
  });

  test('empuxo na direção do bico: galinha fraco, dragão forte', () => {
    for (const id of ['galinha', 'dragao']) {
      const sp = speciesById(id);
      expect(flapThrust(sp, -0.55, 1)).toBeGreaterThan(
        flapThrust(sp, 0, 1));
      expect(flapThrust(sp, 0, 1)).toBeGreaterThan(
        flapThrust(sp, 0.55, 1));
    }
    expect(flapThrust(speciesById('galinha'), 0, 1))
      .toBeLessThan(flapThrust(speciesById('pombo'), 0, 1));
    expect(flapThrust(speciesById('dragao'), 0, 1))
      .toBeGreaterThan(flapThrust(speciesById('corvo'), 0, 1));
  });

  test('decolagem: os dois sobem do pulo sem afundar de volta', () => {
    for (const id of ['galinha', 'dragao']) {
      const sp = speciesById(id);
      const s = newFlight(0, 1, 0, 0);
      s.speed = sp.cruise * 0.72; s.pitch = 0.38;
      let minY = s.y;
      for (let i = 0; i < 60 * 4; i++) {
        stepFlight(s, { turn: 0, pitch: 1, flap: true, dive: false },
                   sp, 1 / 60, 100);
        minY = Math.min(minY, s.y);
      }
      expect(minY, id).toBeGreaterThan(0.5);
      // Galinha sobe pouco e esforçada; dragão dispara.
      expect(s.y, id).toBeGreaterThan(id === 'galinha' ? 3.5 : 15);
      expect(s.speed, id).toBeGreaterThan(3.5);
    }
  });

  test('planeio: galinha desce rápido, dragão plana longe', () => {
    const galinha = fly('galinha', 0, false, 6);
    const pombo = fly('pombo', 0, false, 6);
    const dragao = fly('dragao', 0, false, 6);
    expect(galinha.y).toBeLessThan(pombo.y - 2);
    expect(dragao.y).toBeGreaterThan(pombo.y + 1);
    // Batendo em nível, dragão acelera muito; galinha, pouco.
    const galinhaFlap = fly('galinha', 0, true, 3);
    const dragaoFlap = fly('dragao', 0, true, 3);
    expect(dragaoFlap.speed).toBeGreaterThan(28);
    expect(galinhaFlap.speed).toBeLessThan(18);
    expect(Math.abs(galinhaFlap.y - 200)).toBeLessThan(3);
  });

  test('chão: galinha rebola devagar, dragão anda de quatro', () => {
    const flat = { surfaceAt: () => 0 };
    for (const [id, expected] of [['galinha', 2.3], ['dragao', 3.0],
                                  ['pombo', 3.4]] as const) {
      const sp = speciesById(id);
      const s = newFlight(0, STAND_HEIGHT, 0, 0);
      let mode: 'landed' | 'falling' = 'landed';
      for (let i = 0; i < 60; i++)
        mode = stepGround(s, mode, 0, 1, flat, 1 / 60, sp.walkSpeed);
      expect(mode, id).toBe('landed');
      expect(s.z, id).toBeCloseTo(expected, 1);
    }
  });

  test('pose da galinha: envelope liga a batida frenética', () => {
    const maxWing = (flapAmount: number) => {
      let max = -Infinity;
      for (let i = 0; i <= 240; i++)
        max = Math.max(max,
          creaturePose('galinha', 'bater-asas', i / 60, flapAmount)
            .bones.wingRInner.rz);
      return max;
    };
    expect(maxWing(1)).toBeGreaterThan(1.1);   // esforço total
    expect(maxWing(0)).toBeLessThan(0.55);     // planeio em V
    expect(maxWing(0.5)).toBeGreaterThan(maxWing(0));
    expect(maxWing(0.5)).toBeLessThan(maxWing(1));
  });

  test('save guarda a escolha galinha/dragão (export/import)', () => {
    for (const id of ['galinha', 'dragao']) {
      const data = parseSaveData(JSON.stringify({
        version: 1, birdId: id, cityKey: 'orla:fortaleza-01',
        progress: {},
      }));
      expect(data.livre.birdId).toBe(id);
      expect(SPECIES.some(s => s.id === data.livre.birdId)).toBe(true);
      const round = importSaveJson(exportSaveJson(data));
      expect(round?.livre.birdId).toBe(id);
    }
  });
});
