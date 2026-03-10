# Signal → Notification → One-Click Trade Flow

A reliability-focused fullstack demo for a real-time execution flow: **signal ingestion**, **WebSocket notifications**, and **trade execution** with idempotency, duplicate prevention, and failure/retry handling.

## Architecture

```
                    ┌─────────────────┐
                    │  POST /signals  │
                    └────────┬────────┘
                             │
                             ▼
              ┌──────────────────────────────┐
              │  In-memory store (signals)    │
              │  + broadcast to WebSocket     │
              └──────────────────────────────┘
                             │
         ┌───────────────────┼───────────────────┐
         │                   │                   │
         ▼                   ▼                   ▼
   [WS clients]        POST /trades/execute   GET /trades/:id
   get notifications   (Idempotency-Key)     poll status
         │                   │
         │                   ▼
         │         ┌─────────────────────┐
         │         │  Idempotency check   │
         │         │  Duplicate → 200     │
         │         │  New → create exec   │
         │         └──────────┬───────────┘
         │                    │
         │                    ▼
         │         received → pending → success | failed
         │                    │
         └────────────────────┼────────────────────
                              │
                    [WS: execution_state_change]
```

- **Signal ingestion**: `POST /signals` accepts a signal (symbol, side, quantity, etc.), persists it, and broadcasts `signal_received` to all WebSocket clients.
- **Notifications**: WebSocket at `/ws`; message types: `signal_received`, `execution_state_change`.
- **Trade execution**: `POST /trades/execute` with header `Idempotency-Key`. First request creates an execution (state `received`), processes async to `pending` then `success` or `failed`, and notifies over WebSocket. Replayed requests with the same key get `200` and the original response (duplicate prevention).
- **Execution states**: `received` → `pending` → `success` | `failed`.
- **Retry**: `POST /trades/:id/retry` for executions in state `failed`; resets to `received` and re-runs processing.

## Persistence (in-memory)

- **Signals**: `Map<id, Signal>`.
- **Executions**: `Map<id, Execution>` with `state`, `payload`, `result`/`error`, timestamps.
- **Idempotency**: `Map<idempotencyKey, { executionId, response, createdAt }>` with 24h TTL; expired entries are pruned on next lookup (and can be pruned in bulk). A per-key in-flight promise ensures concurrent requests with the same key create only one execution and all get the same result.

All state is in process memory; restart clears data.

## Run

```bash
npm install
npm run build
npm start
```

Development with reload:

```bash
npm run dev
```

- HTTP API: `http://localhost:3000`
- WebSocket: `ws://localhost:3000/ws`

## API

| Method | Path | Description |
|--------|------|-------------|
| POST | `/signals` | Ingest signal (body: `symbol`, `side`, `quantity`, optional `price`, `metadata`). |
| GET | `/signals` | List signals (query: `limit`). |
| GET | `/signals/:id` | Get one signal. |
| POST | `/trades/execute` | Execute trade; requires header `Idempotency-Key`. Body: `symbol`, `side`, `quantity`, optional `price`, `signalId`. |
| GET | `/trades` | List executions (query: `limit`). |
| GET | `/trades/:id` | Get execution status. |
| POST | `/trades/:id/retry` | Retry a failed execution. |
| GET | `/health` | Health check; includes WebSocket client count. |

## Failure handling

- **Missing or invalid Idempotency-Key**: `400` with structured error `{ code, message }`. Key must be 1–128 chars, alphanumeric, hyphen, or underscore.
- **Duplicate key**: `200` with the stored execution (no new execution). Concurrent requests with the same key are serialized via a per-key lock so only one execution is ever created.
- **Validation errors** (e.g. missing symbol/quantity): `400` with `{ code: 'VALIDATION_ERROR', message, details? }`.
- **Execution**: Simulated 10% failure rate; failed executions have `state: 'failed'` and `error`; use `POST /trades/:id/retry` to retry. Retry clears `result`/`error` and re-runs the state machine.
- **Retry**: Only allowed when `state === 'failed'`; otherwise `409` with `code: 'INVALID_STATE'`.
- **Not found**: `404` with `{ code: 'NOT_FOUND', message }`. Internal errors: `500` with `{ code: 'INTERNAL_ERROR', message }`.

## Assumptions and limits

- Single process; no distributed lock. Idempotency is process-local.
- In-memory only; no durable DB. Not for production as-is.
- WebSocket is best-effort broadcast; no persistence of notifications.
- Load test script uses `fetch` (Node 18+); run with server up.

## Load test

```bash
# Server must be running (e.g. npm run dev)
npm run load-test
```

Optional env: `BASE_URL`, `LOAD_TEST_N` (default 200), see `scripts/load-test.ts`. Summary prints request counts, duplicate handling, and latency percentiles (p50, p95, p99). See `LOAD_TEST_NOTE.md` for sample results.
