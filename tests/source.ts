import { readFileSync } from 'node:fs';

export function readProjectSource(path: string): string {
  return readFileSync(path, 'utf8');
}
