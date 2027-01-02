import { CHUNK_SIZE, chunksPerSide } from '../config';

export function chunkIndexAtWorld(value: number): number {
  return Math.floor(value / CHUNK_SIZE + chunksPerSide() / 2);
}

export function chunkKeyAtWorld(x: number, z: number): string {
  return `${chunkIndexAtWorld(x)},${chunkIndexAtWorld(z)}`;
}
