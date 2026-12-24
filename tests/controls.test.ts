// Regressões de controle/física de chão (feedback do Luan, 23/12):
// esquerda/direita invertidos, frente/trás no chão, teleporte em prédio.
import { describe, expect, test } from 'bun:test';
import { stepFlight, newFlight } from '../src/birds/flight';
import { stepGround, classifySurfaceContact, STAND_HEIGHT } from '../src/birds/ground';
import { walkAxis } from '../src/core/input';
import { speciesById } from '../src/birds/species';

// forward=(sin h, cos h); direita da câmera=(-cos h, sin h).
const forwardDotRight = (h0: number, h1: number) =>
  Math.sin(h1) * -Math.cos(h0) + Math.cos(h1) * Math.sin(h0);

describe('guinada em voo', () => {
  test('turn=+1 (D / joystick pra direita) gira pra direita da tela e inclina pra direita', () => {
    const sp = speciesById('pombo');
    const s = newFlight(0, 50, 0, 0); s.speed = sp.cruise;
    for (let i = 0; i < 60; i++)
      stepFlight(s, { turn: 1, pitch: 0, flap: true, dive: false }, sp, 1 / 60, 100);
    expect(forwardDotRight(0, s.heading)).toBeGreaterThan(0.3);
    expect(s.bank).toBeGreaterThan(0.5); // bank positivo = inclina pra direita
  });
  test('turn=-1 gira pra esquerda da tela', () => {
    const sp = speciesById('pombo');
    const s = newFlight(0, 50, 0, 0); s.speed = sp.cruise;
    for (let i = 0; i < 60; i++)
      stepFlight(s, { turn: -1, pitch: 0, flap: true, dive: false }, sp, 1 / 60, 100);
    expect(forwardDotRight(0, s.heading)).toBeLessThan(-0.3);
    expect(s.bank).toBeLessThan(-0.5);
  });
});

describe('andar no chão', () => {
  test('joystick pra cima anda pra frente, pra baixo é ré; W frente, S ré', () => {
    expect(walkAxis(-1, false, false)).toBe(1);  // joystick pra cima
    expect(walkAxis(1, false, false)).toBe(-1);  // joystick pra baixo
    expect(walkAxis(0, true, false)).toBe(1);    // W
    expect(walkAxis(0, false, true)).toBe(-1);   // S
    expect(walkAxis(0, false, false)).toBe(0);
  });
  test('virar no chão: direita gira pra direita da tela', () => {
    const flat = { surfaceAt: () => 0 };
    const s = newFlight(0, STAND_HEIGHT, 0, 0);
    for (let i = 0; i < 30; i++) stepGround(s, 'landed', 1, 0, flat, 1 / 60);
    expect(forwardDotRight(0, s.heading)).toBeGreaterThan(0.3);
  });
  test('encostar no prédio andando bloqueia (não teleporta pro telhado)', () => {
    // Prédio de 30m ocupando x > 5.
    const city = { surfaceAt: (x: number) => (x > 5 ? 30 : 0) };
    const s = newFlight(3, STAND_HEIGHT, 0, Math.PI / 2); // rumo +X, pro prédio
    let mode: 'landed' | 'falling' = 'landed';
    for (let i = 0; i < 180; i++) mode = stepGround(s, mode, 0, 1, city, 1 / 60);
    expect(mode).toBe('landed');
    expect(s.x).toBeLessThan(5);              // parou na parede
    expect(s.x).toBeGreaterThan(4);           // mas chegou perto dela
    expect(s.y).toBeCloseTo(STAND_HEIGHT, 5); // continua no chão
  });
  test('desliza ao longo da parede em vez de travar', () => {
    const city = { surfaceAt: (x: number) => (x > 5 ? 30 : 0) };
    const s = newFlight(4.4, STAND_HEIGHT, 0, Math.PI / 4); // diagonal rumo à parede
    let mode: 'landed' | 'falling' = 'landed';
    for (let i = 0; i < 120; i++) mode = stepGround(s, mode, 0, 1, city, 1 / 60);
    expect(s.x).toBeLessThan(5);
    expect(s.z).toBeGreaterThan(2); // seguiu andando ao longo da parede
    expect(s.y).toBeCloseTo(STAND_HEIGHT, 5);
  });
  test('degrau pequeno sobe andando', () => {
    const step = { surfaceAt: (x: number) => (x > 2 ? 0.4 : 0) };
    const s = newFlight(0, STAND_HEIGHT, 0, Math.PI / 2);
    let mode: 'landed' | 'falling' = 'landed';
    for (let i = 0; i < 180; i++) mode = stepGround(s, mode, 0, 1, step, 1 / 60);
    expect(mode).toBe('landed');
    expect(s.x).toBeGreaterThan(2);
    expect(s.y).toBeCloseTo(0.4 + STAND_HEIGHT, 2);
  });
  test('cair do telhado é queda gradual com gravidade, sem teleporte', () => {
    // Telhado de 30m em x < 0, chão em x >= 0.
    const city = { surfaceAt: (x: number) => (x < 0 ? 30 : 0) };
    const s = newFlight(-1, 30 + STAND_HEIGHT, 0, Math.PI / 2); // anda rumo à borda
    let mode: 'landed' | 'falling' = 'landed';
    const ys: number[] = [];
    for (let i = 0; i < 600 && !(mode === 'landed' && s.x > 0); i++) {
      mode = stepGround(s, mode, 0, 1, city, 1 / 60);
      ys.push(s.y);
    }
    expect(mode).toBe('landed');
    expect(s.y).toBeCloseTo(STAND_HEIGHT, 5); // pousou no chão
    // Passou por alturas intermediárias (não saltou de 30 pra 0 num frame).
    expect(ys.some(y => y > 5 && y < 25)).toBe(true);
    const maxDropPerFrame = Math.max(...ys.slice(1).map((y, i) => ys[i] - y));
    expect(maxDropPerFrame).toBeLessThan(1); // queda progressiva frame a frame
  });
});

describe('superfície que aparece em volta (chunk carregou / entrada lateral)', () => {
  const city = { surfaceAt: (x: number) => (x > 5 ? 30 : 0) }; // prédio de 30m em x > 5

  test('contato em voo: vindo de cima pousa, entrando pela lateral é parede', () => {
    // Descendo sobre o telhado de 30m: pés acima dele no frame anterior.
    expect(classifySurfaceContact(30.6, 30.2, 30)).toBe('land');
    // Voando rente ao chão e entrando na footprint abaixo do telhado.
    expect(classifySurfaceContact(2, 2, 30)).toBe('wall');
    // Chunk carregou com ele já dentro, bem abaixo do telhado.
    expect(classifySurfaceContact(10, 9.8, 30)).toBe('wall');
    // Pouso normal no chão e ainda no ar.
    expect(classifySurfaceContact(0.65, 0.2, 0)).toBe('land');
    expect(classifySurfaceContact(40, 39, 30)).toBe('none');
  });

  test('pousado dentro da footprint: empurrado pra fora na horizontal, sem subir', () => {
    const s = newFlight(10, STAND_HEIGHT, 0, 0); // chunk carregou com ele dentro
    let mode: 'landed' | 'falling' = 'landed';
    let maxY = s.y;
    for (let i = 0; i < 300 && s.x > 5; i++) {
      mode = stepGround(s, mode, 0, 0, city, 1 / 60);
      maxY = Math.max(maxY, s.y);
    }
    expect(s.x).toBeLessThanOrEqual(5);       // saiu do prédio
    expect(maxY).toBeCloseTo(STAND_HEIGHT, 5); // nunca subiu pro telhado
    expect(mode).toBe('landed');
  });

  test('caindo dentro da footprint: não pousa no telhado acima, sai e pousa no chão', () => {
    const s = newFlight(10, 12, 0, 0); s.vy = -4; // caindo dentro do prédio de 30m
    let mode: 'landed' | 'falling' = 'falling';
    let prevY = s.y, maxRise = 0;
    for (let i = 0; i < 600 && mode !== 'landed'; i++) {
      mode = stepGround(s, mode, 0, 0, city, 1 / 60);
      maxRise = Math.max(maxRise, s.y - prevY);
      prevY = s.y;
    }
    expect(mode).toBe('landed');
    expect(s.x).toBeLessThanOrEqual(5);        // pousou fora do prédio
    expect(s.y).toBeCloseTo(STAND_HEIGHT, 5);  // no chão, não no telhado
    expect(maxRise).toBeLessThan(0.01);        // altura nunca saltou pra cima
  });
});
