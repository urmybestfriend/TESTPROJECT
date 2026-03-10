import express from 'express';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import { notificationService } from './websocket/notificationService';
import signalsRouter from './api/signals';
import tradesRouter from './api/trades';

const PORT = Number(process.env.PORT) || 3000;

const app = express();
app.use(express.json());

app.use('/signals', signalsRouter);
app.use('/trades', tradesRouter);

app.get('/', (_req, res) => {
  res.json({
    name: 'signal-trade-flow',
    description: 'Signal → Notification → One-click Trade API',
    docs: 'See README.md',
    endpoints: {
      health: 'GET /health',
      signals: 'GET|POST /signals',
      trades: 'GET /trades, POST /trades/execute, GET /trades/:id, POST /trades/:id/retry',
      websocket: 'ws://localhost:' + (process.env.PORT || 3000) + '/ws',
    },
  });
});

app.get('/health', (_req, res) => {
  res.json({ ok: true, wsClients: notificationService.getClientCount() });
});

const httpServer = createServer(app);

const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
wss.on('connection', (ws) => {
  notificationService.register(ws);
  ws.send(JSON.stringify({ type: 'connected', timestamp: Date.now() }));
});

httpServer.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
  console.log(`WebSocket: ws://localhost:${PORT}/ws`);
});
