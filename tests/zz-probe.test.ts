import { expect, test } from 'bun:test';
import { generateCity } from '../src/world/generator';
import { Collision } from '../src/world/collision';

test('probe', () => {
  const out: string[] = [];
  for (const [p, seed] of [['centro', 'centro-01'], ['orla', 'fortaleza-01']] as const) {
    const { manifest } = generateCity(p, seed);
    const counts: Record<string, number> = {};
    for (const c of manifest.cells) counts[c] = (counts[c] ?? 0) + 1;
    const grid = new Collision(manifest);
    const cw = grid.street.crosswalks;
    const kinds: Record<string, number> = {};
    for (const c of cw) kinds[c.kind + '/' + c.segments.length + '/' + c.roadAxis] =
      (kinds[c.kind + '/' + c.segments.length + '/' + c.roadAxis] ?? 0) + 1;
    const shapes = grid.street.clusters.map(c =>
      (c.maxX - c.minX + 1) + 'x' + (c.maxZ - c.minZ + 1));
    const shapeCounts: Record<string, number> = {};
    for (const s of shapes) shapeCounts[s] = (shapeCounts[s] ?? 0) + 1;
    out.push(p + ' cells=' + JSON.stringify(counts) +
      ' cw=' + cw.length + ' ' + JSON.stringify(kinds) +
      ' clusters=' + grid.street.clusters.length + ' ' +
      JSON.stringify(shapeCounts));
  }
  expect(out.join(' | ')).toBe('show-me');
});
