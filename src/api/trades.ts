import { Router, type Request, type Response } from 'express';
import { store } from '../store';
import { processExecution } from '../services/tradeExecutionService';
import { validateIdempotencyKey, validateTradePayload } from '../validation';
import type { TradePayload } from '../types';

const IDEMPOTENCY_HEADER = 'idempotency-key';

const router = Router();

router.post('/execute', async (req: Request, res: Response) => {
  const rawKey = req.header(IDEMPOTENCY_HEADER);
  const keyError = validateIdempotencyKey(rawKey ?? '');
  if (keyError) {
    res.status(400).json({ error: keyError });
    return;
  }
  const idempotencyKey = (rawKey as string).trim();

  const payloadResult = validateTradePayload(req.body);
  if ('code' in payloadResult) {
    res.status(400).json({ error: payloadResult });
    return;
  }
  const payload: TradePayload = payloadResult;

  try {
    const { execution, isNew } = await store.createExecutionWithIdempotency(
      idempotencyKey,
      payload,
      payload.signalId
    );

    if (isNew) {
      processExecution(execution.id).catch((err) => {
        console.error('[processExecution]', execution.id, err);
      });
      res.status(202).json(execution);
    } else {
      res.status(200).json(execution);
    }
  } catch (err) {
    console.error('[POST /trades/execute]', err);
    res.status(500).json({
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    });
  }
});

router.get('/', (req: Request, res: Response) => {
  const limit = Math.min(100, Math.max(1, Number(req.query?.limit) || 50));
  const executions = store.listExecutions(limit);
  res.json({ executions, count: executions.length });
});

router.get('/:id', (req: Request, res: Response) => {
  const execution = store.getExecution(req.params.id);
  if (!execution) {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Execution not found' });
    return;
  }
  res.json(execution);
});

/** Retry a failed execution (idempotent: only retries when state is 'failed') */
router.post('/:id/retry', async (req: Request, res: Response) => {
  const execution = store.getExecution(req.params.id);
  if (!execution) {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Execution not found' });
    return;
  }
  if (execution.state !== 'failed') {
    res.status(409).json({
      code: 'INVALID_STATE',
      message: 'Only failed executions can be retried',
      details: { currentState: execution.state, execution },
    });
    return;
  }
  const updated = store.resetExecutionForRetry(execution.id);
  if (updated) {
    processExecution(execution.id).catch((err) => {
      console.error('[processExecution retry]', execution.id, err);
    });
    res.status(202).json(updated);
  } else {
    res.status(500).json({ code: 'INTERNAL_ERROR', message: 'Internal server error' });
  }
});

export default router;
