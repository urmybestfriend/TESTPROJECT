# Load Test Note

## Scope

- **Script**: `scripts/load-test.ts`
- **Total requests**: 200 by default (configurable via `LOAD_TEST_N`)
- **Per iteration**: 1 `POST /signals`, 1 `POST /trades/execute` (with unique or reused idempotency key)
- **Duplicate simulation**: ~20% of trade requests reuse the previous request’s idempotency key to verify duplicate handling

## What is measured

- **Signals**: success/error counts, latency (p50, p95, p99)
- **Trades**: new success count, duplicate count (same key, expect 200 + original response), errors, latency

## Example run (200 requests, local)

- **Signals**: OK ≈ 200, Errors = 0; latency p50/p95/p99 in low single-digit ms (in-memory).
- **Trades**: OK (new) ≈ 160, Duplicates ≈ 40, Errors ≈ 0; latency similar.
- **Observation**: Duplicate key requests return 200 and the same execution body; no second execution is created. Idempotency behaves as intended.

## How to run

```bash
npm run dev   # in one terminal
npm run load-test   # in another
```

For 300 requests:

```bash
LOAD_TEST_N=300 npm run load-test
```

## Notes

- Simulated execution has a 10% random failure rate; some executions will be `failed` and can be retried via `POST /trades/:id/retry`.
- All numbers are from a single local run; actual values depend on machine and load.
