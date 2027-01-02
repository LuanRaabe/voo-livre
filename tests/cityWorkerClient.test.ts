import { describe, expect, test } from 'bun:test';
import { CityWorkerClient, type GenerateCityRequest, type WorkerPort } from '../src/world/cityWorkerClient';
import type { ChunkData, CityManifest } from '../src/world/cityTypes';

const manifest: CityManifest = {
  schemaVersion: 2,
  legend: {},
  id: 'test',
  pattern: 'orla',
  name: 'Test',
  seed: 'test-01',
  cellSize: 4,
  size: 0,
  chunkCells: 32,
  spawn: { x: 0, y: 0, z: 0, heading: 0 },
  cells: '',
  pois: [],
  sky: '#000',
  fog: '#000',
  sun: '#000',
  ground: '#000',
};
const chunks: ChunkData[] = [{
  chunk: [0, 0],
  cells: '',
  buildings: [],
  props: [],
  food: [],
  perches: [],
}];

class FakeWorker implements WorkerPort {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessageerror: (() => void) | null = null;
  request: GenerateCityRequest | null = null;
  terminated = false;

  postMessage(message: GenerateCityRequest): void {
    this.request = message;
  }

  terminate(): void {
    this.terminated = true;
  }

  respond(data: unknown): void {
    this.onmessage?.({ data });
  }
}

describe('CityWorkerClient', () => {
  test('correlaciona o pedido e devolve manifest e chunks', async () => {
    const worker = new FakeWorker();
    const client = new CityWorkerClient(() => worker);
    const pending = client.generate('orla', 'test-01');

    expect(worker.request).toEqual({ id: 1, patternId: 'orla', seed: 'test-01' });
    worker.respond({ id: 1, ok: true, manifest, chunks });
    await expect(pending).resolves.toEqual({ manifest, chunks });
    expect(worker.terminated).toBe(false);
  });

  test('erro do worker rejeita os pedidos pendentes e desativa o worker', async () => {
    const worker = new FakeWorker();
    const client = new CityWorkerClient(() => worker);
    const pending = client.generate('orla', 'test-01');

    worker.onerror?.();
    await expect(pending).rejects.toThrow('Worker de geração indisponível');
    expect(worker.terminated).toBe(true);
    await expect(client.generate('orla', 'test-02')).rejects.toThrow('indisponível');
  });

  test('timeout encerra o worker em vez de deixar o carregamento pendurado', async () => {
    const worker = new FakeWorker();
    const client = new CityWorkerClient(() => worker, 1);

    await expect(client.generate('orla', 'test-01')).rejects.toThrow('Tempo esgotado');
    expect(worker.terminated).toBe(true);
  });
});
