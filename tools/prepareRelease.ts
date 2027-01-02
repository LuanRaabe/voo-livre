import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

export type ReleaseBump = 'patch' | 'minor' | 'major';

export function nextSemver(version: string, bump: ReleaseBump): string {
  if (!['patch', 'minor', 'major'].includes(bump))
    throw new Error(`invalid release bump: ${bump}`);
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(version);
  if (!match) throw new Error(`invalid current SemVer: ${version}`);
  const [, majorText, minorText, patchText] = match;
  const major = Number(majorText);
  const minor = Number(minorText);
  const patch = Number(patchText);

  if (bump === 'major') return `${major + 1}.0.0`;
  if (bump === 'minor') return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

export function replacePinnedTestVersion(content: string, current: string, next: string): string {
  return content.replaceAll(current, next);
}

export function prepareReleaseFiles(
  packageContent: string,
  versionContent: string,
  changelogContent: string,
  bump: ReleaseBump,
  date: string,
  previousReleaseVersion?: string,
): { packageContent: string; versionContent: string; changelogContent: string; nextVersion: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
    throw new Error(`invalid release date: ${date}`);
  const packageJson = JSON.parse(packageContent) as { version?: unknown; [key: string]: unknown };
  if (typeof packageJson.version !== 'string')
    throw new Error('package.json must contain a SemVer version');
  const currentVersion = packageJson.version;
  const nextVersion = nextSemver(currentVersion, bump);
  if (previousReleaseVersion && !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(previousReleaseVersion))
    throw new Error(`invalid previous release version: ${previousReleaseVersion}`);
  const versionLine = /^export const VERSION = '([^']+)';$/m.exec(versionContent);
  if (versionLine?.[1] !== currentVersion)
    throw new Error('package.json version does not match src/core/version.ts');

  const unreleased = /^## \[Não publicado\]\s*$/m.exec(changelogContent);
  if (!unreleased) throw new Error('CHANGELOG.md is missing ## [Não publicado]');
  const notesStart = unreleased.index + unreleased[0].length;
  const nextHeading = changelogContent.indexOf('\n## [', notesStart);
  const notes = changelogContent.slice(notesStart, nextHeading < 0 ? undefined : nextHeading).trim();
  if (!notes) throw new Error('CHANGELOG.md has no notes under ## [Não publicado]');
  if (changelogContent.includes(`## [${nextVersion}]`))
    throw new Error(`CHANGELOG.md already contains version ${nextVersion}`);

  packageJson.version = nextVersion;
  const nextPackageContent = `${JSON.stringify(packageJson, null, 2)}\n`;
  const nextVersionContent = versionContent.replace(
    versionLine[0],
    `export const VERSION = '${nextVersion}';`,
  );
  const prefix = changelogContent.slice(0, unreleased.index);
  const history = nextHeading < 0 ? '' : changelogContent.slice(nextHeading + 1);
  let nextChangelogContent =
    `${prefix}## [Não publicado]\n\n## [${nextVersion}] - ${date}\n\n${notes}\n\n${history}`;
  const compareRef = `[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v${nextVersion}...HEAD`;
  const releaseRef = `[${nextVersion}]: https://github.com/LuanRaabe/voo-livre/compare/v${previousReleaseVersion ?? currentVersion}...v${nextVersion}`;
  nextChangelogContent = nextChangelogContent.replace(
    /^\[Não publicado\]:.*$/m,
    `${compareRef}\n${releaseRef}`,
  );
  if (!nextChangelogContent.includes(releaseRef))
    throw new Error('CHANGELOG.md is missing the [Não publicado] comparison link');

  return {
    packageContent: nextPackageContent,
    versionContent: nextVersionContent,
    changelogContent: nextChangelogContent,
    nextVersion,
  };
}

if (import.meta.main) {
  const bump = process.argv[2] as ReleaseBump;
  if (!['patch', 'minor', 'major'].includes(bump))
    throw new Error('usage: bun tools/prepareRelease.ts <patch|minor|major> [YYYY-MM-DD] [previous-release-version]');
  const date = process.argv[3] ?? new Date().toISOString().slice(0, 10);
  const previousReleaseVersion = process.argv[4];
  if (previousReleaseVersion && !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(previousReleaseVersion))
    throw new Error(`invalid previous release version: ${previousReleaseVersion}`);
  const prepared = prepareReleaseFiles(
    readFileSync('package.json', 'utf8'),
    readFileSync('src/core/version.ts', 'utf8'),
    readFileSync('CHANGELOG.md', 'utf8'),
    bump,
    date,
    previousReleaseVersion,
  );
  const currentVersion = JSON.parse(readFileSync('package.json', 'utf8')).version as string;

  writeFileSync('package.json', prepared.packageContent);
  writeFileSync('src/core/version.ts', prepared.versionContent);
  writeFileSync('CHANGELOG.md', prepared.changelogContent);
  writeFileSync('.release-target', `${prepared.nextVersion}\n`);
  for (const name of readdirSync('tests')) {
    if (!/^build.*\.test\.ts$/.test(name)) continue;
    const path = `tests/${name}`;
    const content = readFileSync(path, 'utf8');
    let updated = replacePinnedTestVersion(content, currentVersion, prepared.nextVersion);
    updated = updated.replace(
      /\[Não publicado\]: https:\/\/github\.com\/LuanRaabe\/voo-livre\/compare\/v[^ ]+\.\.\.HEAD/g,
      `[Não publicado]: https://github.com/LuanRaabe/voo-livre/compare/v${prepared.nextVersion}...HEAD`,
    );
    writeFileSync(path, updated);
  }
  console.log(prepared.nextVersion);
}
