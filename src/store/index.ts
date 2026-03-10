import { v4 as uuidv4 } from 'uuid';
import type {
  Signal,
  Execution,
  ExecutionState,
  IdempotencyRecord,
  TradePayload,
  ExecutionResult,
} from '../types';

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000; // 24h

/** In-memory persistence: signals, executions, idempotency keys. */
export class Store {
  private signals = new Map<string, Signal>();
  private executions = new Map<string, Execution>();
  private idempotency = new Map<string, IdempotencyRecord>();
  /** Per-key lock: concurrent requests with same idempotency key get same execution. */
  private idempotencyInFlight = new Map<string, Promise<Execution>>();

  // --- Signals ---
  createSignal(data: Omit<Signal, 'id' | 'createdAt'>): Signal {
    const id = uuidv4();
    const signal: Signal = {
      ...data,
      id,
      createdAt: Date.now(),
    };
    this.signals.set(id, signal);
    return signal;
  }

  getSignal(id: string): Signal | undefined {
    return this.signals.get(id);
  }

  listSignals(limit = 100): Signal[] {
    return Array.from(this.signals.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit);
  }

  // --- Executions ---
  createExecution(
    idempotencyKey: string,
    payload: TradePayload,
    signalId?: string
  ): Execution {
    const id = uuidv4();
    const now = Date.now();
    const execution: Execution = {
      id,
      idempotencyKey,
      signalId,
      state: 'received',
      payload,
      createdAt: now,
      updatedAt: now,
    };
    this.executions.set(id, execution);
    return execution;
  }

  getExecution(id: string): Execution | undefined {
    return this.executions.get(id);
  }

  getExecutionByIdempotencyKey(key: string): Execution | undefined {
    const record = this.idempotency.get(key);
    return record?.response;
  }

  updateExecutionState(
    id: string,
    state: ExecutionState,
    result?: ExecutionResult,
    error?: string
  ): Execution | undefined {
    const ex = this.executions.get(id);
    if (!ex) return undefined;
    ex.state = state;
    ex.updatedAt = Date.now();
    if (result !== undefined) ex.result = result;
    if (error !== undefined) ex.error = error;
    return ex;
  }

  /** Reset execution to received and clear result/error for retry. */
  resetExecutionForRetry(id: string): Execution | undefined {
    const ex = this.executions.get(id);
    if (!ex) return undefined;
    ex.state = 'received';
    ex.updatedAt = Date.now();
    ex.result = undefined;
    ex.error = undefined;
    return ex;
  }

  listExecutions(limit = 100): Execution[] {
    return Array.from(this.executions.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit);
  }

  // --- Idempotency ---
  setIdempotency(key: string, execution: Execution): void {
    this.idempotency.set(key, {
      executionId: execution.id,
      response: { ...execution },
      createdAt: Date.now(),
    });
  }

  /**
   * Create execution under idempotency key; concurrent same-key requests
   * await the same creation and get the same execution (no duplicate executions).
   * @returns execution and whether it was newly created (true) or already existed (duplicate).
   */
  async createExecutionWithIdempotency(
    idempotencyKey: string,
    payload: TradePayload,
    signalId?: string
  ): Promise<{ execution: Execution; isNew: boolean }> {
    const existing = this.getIdempotency(idempotencyKey);
    if (existing) return { execution: existing.response, isNew: false };

    let inFlight = this.idempotencyInFlight.get(idempotencyKey);
    if (!inFlight) {
      inFlight = (async () => {
        const execution = this.createExecution(idempotencyKey, payload, signalId);
        this.setIdempotency(idempotencyKey, execution);
        return execution;
      })();
      this.idempotencyInFlight.set(idempotencyKey, inFlight);
      inFlight.finally(() => this.idempotencyInFlight.delete(idempotencyKey));
      const execution = await inFlight;
      return { execution, isNew: true };
    }
    const execution = await inFlight;
    return { execution, isNew: false };
  }

  getIdempotency(key: string): IdempotencyRecord | undefined {
    const record = this.idempotency.get(key);
    if (!record) return undefined;
    if (Date.now() - record.createdAt > IDEMPOTENCY_TTL_MS) {
      this.idempotency.delete(key);
      return undefined;
    }
    return record;
  }

  hasIdempotencyKey(key: string): boolean {
    return this.getIdempotency(key) !== undefined;
  }

  /** Optional: prune expired idempotency entries (call periodically) */
  pruneExpiredIdempotency(): number {
    const now = Date.now();
    let removed = 0;
    for (const [key, record] of this.idempotency.entries()) {
      if (now - record.createdAt > IDEMPOTENCY_TTL_MS) {
        this.idempotency.delete(key);
        removed++;
      }
    }
    return removed;
  }
}

export const store = new Store();
