/**
 * Load simulation: 100–300 requests to signals + trade execution.
 * Tests idempotency (duplicate keys), success/failure distribution, latency.
 *
 * Run: npm run load-test
 * Ensure server is running: npm run dev
 */

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const TOTAL_REQUESTS = Number(process.env.LOAD_TEST_N) || 200;
const DUPLICATE_RATE = 0.2; // 20% of trade requests use duplicate idempotency keys

interface Stats {
  signals: { ok: number; err: number; latencies: number[] };
  trades: { ok: number; duplicate: number; err: number; latencies: number[] };
}

async function fetchJson(
  url: string,
  opts: RequestInit = {}
): Promise<{ ok: boolean; status: number; data?: unknown; latencyMs: number }> {
  const start = Date.now();
  try {
    const res = await fetch(url, opts);
    const data = res.ok ? await res.json().catch(() => ({})) : undefined;
    return { ok: res.ok, status: res.status, data, latencyMs: Date.now() - start };
  } catch (e) {
    return { ok: false, status: 0, latencyMs: Date.now() - start };
  }
}

function percentile(arr: number[], p: number): number {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const i = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, i)];
}

async function run(): Promise<void> {
  const stats: Stats = {
    signals: { ok: 0, err: 0, latencies: [] },
    trades: { ok: 0, duplicate: 0, err: 0, latencies: [] },
  };

  const idempotencyKeys: string[] = [];

  console.log(`Load test: ${TOTAL_REQUESTS} requests (signals + trades), base=${BASE}\n`);

  for (let i = 0; i < TOTAL_REQUESTS; i++) {
    const key = `load-test-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 10)}`;
    idempotencyKeys.push(key);

    const signalRes = await fetchJson(`${BASE}/signals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        symbol: 'BTC',
        side: i % 2 === 0 ? 'buy' : 'sell',
        quantity: 0.001 + (i % 10) * 0.001,
        price: 40000 + (i % 100),
      }),
    });
    if (signalRes.ok) {
      stats.signals.ok++;
      stats.signals.latencies.push(signalRes.latencyMs);
    } else {
      stats.signals.err++;
    }

    const useDuplicateKey = i > 0 && Math.random() < DUPLICATE_RATE;
    const tradeKey = useDuplicateKey ? idempotencyKeys[i - 1]! : key;

    const tradeRes = await fetchJson(`${BASE}/trades/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': tradeKey,
      },
      body: JSON.stringify({
        symbol: 'BTC',
        side: i % 2 === 0 ? 'buy' : 'sell',
        quantity: 0.001,
        signalId: (signalRes.data as { id?: string })?.id,
      }),
    });

    if (tradeRes.ok) {
      const isDuplicate = tradeRes.status === 200 && useDuplicateKey;
      if (isDuplicate) stats.trades.duplicate++;
      else stats.trades.ok++;
      stats.trades.latencies.push(tradeRes.latencyMs);
    } else {
      stats.trades.err++;
    }
  }

  console.log('--- Signals ---');
  console.log(`OK: ${stats.signals.ok}, Errors: ${stats.signals.err}`);
  if (stats.signals.latencies.length) {
    console.log(
      `Latency (ms): p50=${percentile(stats.signals.latencies, 50).toFixed(0)}, p95=${percentile(stats.signals.latencies, 95).toFixed(0)}, p99=${percentile(stats.signals.latencies, 99).toFixed(0)}`
    );
  }

  console.log('\n--- Trades (execute) ---');
  console.log(`OK (new): ${stats.trades.ok}, Duplicates (reused key): ${stats.trades.duplicate}, Errors: ${stats.trades.err}`);
  if (stats.trades.latencies.length) {
    console.log(
      `Latency (ms): p50=${percentile(stats.trades.latencies, 50).toFixed(0)}, p95=${percentile(stats.trades.latencies, 95).toFixed(0)}, p99=${percentile(stats.trades.latencies, 99).toFixed(0)}`
    );
  }

  console.log('\n--- Summary ---');
  console.log(`Total signal requests: ${TOTAL_REQUESTS}`);
  console.log(`Total trade requests: ${TOTAL_REQUESTS} (incl. ~${Math.round(TOTAL_REQUESTS * DUPLICATE_RATE)} duplicate key sends)`);
  console.log(`Duplicate responses returned correctly: ${stats.trades.duplicate}`);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
