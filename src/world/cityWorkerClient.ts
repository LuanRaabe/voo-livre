import type { ChunkData, CityManifest } from './cityTypes';

export interface GenerateCityRequest {
  id: number;
  patternId: string;
  seed: string;
}

export interface GenerateCityResponse {
  id: number;
  ok: boolean;
  manifest?: CityManifest;
  chunks?: ChunkData[];
  error?: string;
}

export interface WorkerPort {
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: (() => void) | null;
  onmessageerror: (() => void) | null;
  postMessage(message: GenerateCityRequest): void;
  terminate(): void;
}

interface PendingRequest {
  resolve: (result: { manifest: CityManifest; chunks: ChunkData[] }) => void;
  reject: (error: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
}

function isResponse(value: unknown): value is GenerateCityResponse {
  if (!value || typeof value !== 'object') return false;
  const response = value as Partial<GenerateCityResponse>;
  return Number.isInteger(response.id) && typeof response.ok === 'boolean';
}

export class CityWorkerClient {
  private worker: WorkerPort | null = null;
  private disabled = false;
  private sequence = 0;
  private pending = new Map<number, PendingRequest>();

  constructor(
    private readonly createWorker: () => WorkerPort,
    private readonly timeoutMs = 15_000,
  ) {}

  generate(patternId: string, seed: string): Promise<{ manifest: CityManifest; chunks: ChunkData[] }> {
    if (this.disabled) return Promise.reject(new Error('Worker de geração indisponível'));

    try {
      this.worker ??= this.createWorker();
    } catch (error) {
      this.disable();
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }

    const worker = this.worker;
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        this.disable();
        reject(new Error('Tempo esgotado ao gerar cidade no Worker'));
      }, this.timeoutMs);
      this.pending.set(id, { resolve, reject, timeout });
      worker.onmessage = event => this.handleMessage(event.data);
      worker.onerror = () => this.disable();
      worker.onmessageerror = () => this.disable();
      try {
        worker.postMessage({ id, patternId, seed });
      } catch (error) {
        clearTimeout(timeout);
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  dispose(): void {
    this.disable();
  }

  private handleMessage(data: unknown): void {
    if (!isResponse(data)) {
      this.disable();
      return;
    }
    const pending = this.pending.get(data.id);
    if (!pending) return;
    clearTimeout(pending.timeout);
    this.pending.delete(data.id);
    if (data.ok && data.manifest && Array.isArray(data.chunks)) {
      pending.resolve({ manifest: data.manifest, chunks: data.chunks });
    } else {
      pending.reject(new Error(data.error || 'Resposta inválida do Worker de geração'));
    }
  }

  private disable(): void {
    this.disabled = true;
    const worker = this.worker;
    if (worker) {
      worker.onmessage = null;
      worker.onerror = null;
      worker.onmessageerror = null;
    }
    worker?.terminate();
    this.worker = null;
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timeout);
      pending.reject(new Error('Worker de geração indisponível'));
    }
    this.pending.clear();
  }
}
