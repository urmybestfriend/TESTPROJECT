import { Router, type Request, type Response } from 'express';
import { store } from '../store';
import { notificationService } from '../websocket/notificationService';
import { validateSignalPayload } from '../validation';

const router = Router();

router.post('/', (req: Request, res: Response) => {
  const result = validateSignalPayload(req.body);
  if ('code' in result) {
    res.status(400).json({ error: result });
    return;
  }
  try {
    const signal = store.createSignal(result);
    notificationService.notifySignalReceived(signal);
    res.status(201).json(signal);
  } catch (err) {
    console.error('[POST /signals]', err);
    res.status(500).json({ code: 'INTERNAL_ERROR', message: 'Internal server error' });
  }
});

router.get('/', (req: Request, res: Response) => {
  const limit = Math.min(100, Math.max(1, Number(req.query?.limit) || 50));
  const signals = store.listSignals(limit);
  res.json({ signals, count: signals.length });
});

router.get('/:id', (req: Request, res: Response) => {
  const signal = store.getSignal(req.params.id);
  if (!signal) {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Signal not found' });
    return;
  }
  res.json(signal);
});

export default router;
