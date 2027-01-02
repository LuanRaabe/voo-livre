import { describe, expect, test } from 'bun:test';
import { nextSemver, prepareReleaseFiles, replacePinnedTestVersion } from '../tools/prepareRelease';

const changelog = `# Changelog

## [Não publicado]

Build changes.

## [1.50.0] - 2025-01-01

Previous release.

[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.50.0...HEAD
`;

const currentChangelog = `# Changelog

## [Não publicado]

**Build 110 — Worker efetivo e arquitetura alinhada.**

## [1.51.0] - 2026-01-01

Fase 5 concluída.

[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v1.41.0...HEAD
`;

describe('release preparation', () => {
  test('bumps SemVer according to the selected release type', () => {
    expect(nextSemver('1.51.0', 'patch')).toBe('1.51.1');
    expect(nextSemver('1.51.0', 'minor')).toBe('1.52.0');
    expect(nextSemver('1.51.0', 'major')).toBe('2.0.0');
    expect(() => nextSemver('1.51', 'patch')).toThrow('invalid current SemVer');
  });

  test('moves unreleased notes under the new version and updates comparison refs', () => {
    const prepared = prepareReleaseFiles(
      '{"name":"voo-livre","version":"1.51.0"}\n',
      "export const VERSION = '1.51.0';\nexport const BUILD_NUMBER = 110;\n",
      changelog,
      'minor',
      '2026-03-20',
      '1.28.0',
    );

    expect(prepared.nextVersion).toBe('1.52.0');
    expect(JSON.parse(prepared.packageContent).version).toBe('1.52.0');
    expect(prepared.versionContent).toContain("VERSION = '1.52.0'");
    expect(prepared.versionContent).toContain('BUILD_NUMBER = 110');
    expect(prepared.changelogContent).toContain('## [1.52.0] - 2026-03-20');
    expect(prepared.changelogContent).toContain('[1.52.0]: https://github.com/LuanRaabe/voo-livre/compare/v1.28.0...v1.52.0');
    expect(prepared.changelogContent).toContain('## [Não publicado]\n\n## [1.52.0]');
  });

  test('updates only test fixtures pinned to the previous SemVer', () => {
    expect(replacePinnedTestVersion("VERSION = '1.51.0';", '1.51.0', '1.52.0'))
      .toBe("VERSION = '1.52.0';");
  });

  test('prepares a changelog fixture with unreleased notes from the latest published tag', () => {
    const prepared = prepareReleaseFiles(
      '{"name":"voo-livre","version":"1.51.0"}\n',
      "export const VERSION = '1.51.0';\nexport const BUILD_NUMBER = 110;\n",
      currentChangelog,
      'minor',
      '2026-03-20',
      '1.28.0',
    );

    expect(prepared.nextVersion).toBe('1.52.0');
    expect(prepared.changelogContent).toContain('Build 110');
    expect(prepared.changelogContent).toContain('## [1.52.0] - 2026-03-20');
    expect(prepared.changelogContent).toContain('compare/v1.28.0...v1.52.0');
    expect(prepared.changelogContent).toContain('## [Não publicado]\n\n## [1.52.0]');
  });
});
