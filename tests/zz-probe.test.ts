import { expect, test } from 'bun:test';
import { generateCity } from '../src/world/generator';
import { Collision } from '../src/world/collision';
import { worldToCell } from '../src/world/street';

test('probe', () => {
  const out: string[] = [];
  for (const [p, seed] of [['centro', 'centro-01'], ['orla', 'fortaleza-01']] as const) {
    const { manifest } = generateCity(p, seed);
    const grid = new Collision(manifest);
    let entry = 0, stopLines = 0;
    for (const cw of grid.street.crosswalks) {
      stopLines += cw.stopLines.length;
      if (cw.kind !== 'intersection' || cw.segments.length !== 1) continue;
      for (const dir of [1, -1] as const) {
        const line = cw.stopLines.find(l => l.dir === dir);
        if (!line) continue;
        const axis = cw.roadAxis;
        const along = axis === 'z'
          ? (dir > 0 ? cw.rect.maxZ + 1 : cw.rect.minZ - 1)
          : (dir > 0 ? cw.rect.maxX + 1 : cw.rect.minX - 1);
        const cx = axis === 'z' ? worldToCell(cw.center.x) : worldToCell(along);
        const cz = axis === 'z' ? worldToCell(along) : worldToCell(cw.center.z);
        const info = grid.street.infoAtCell(cx, cz);
        if (info?.intersection && info.clusterId >= 0) entry++;
      }
    }
    let badV = 0; const badShapes: Record<string, number> = {};
    for (const c of grid.street.clusters)
      for (let z = c.minZ; z <= c.maxZ; z++) for (let x = c.minX; x <= c.maxX; x++) {
        const info = grid.street.infoAtCell(x, z)!;
        if (info.char === 'V' && !info.intersection) {
          badV++;
          const s = (c.maxX - c.minX + 1) + 'x' + (c.maxZ - c.minZ + 1);
          badShapes[s] = (badShapes[s] ?? 0) + 1;
        }
      }
    const sample = grid.street.crosswalks.find(c => c.kind === 'intersection' && c.segments.length === 1);
    out.push(p + ' entry=' + entry + ' stopLines=' + stopLines +
      ' badV=' + badV + ' ' + JSON.stringify(badShapes) +
      ' sample=' + JSON.stringify(sample && {
        axis: sample.roadAxis, center: sample.center, rect: sample.rect,
        seg: sample.segments[0], lines: sample.stopLines.map(l => l.dir),
      }));
  }
  expect(out.join(' | ')).toBe('show-me');
});
