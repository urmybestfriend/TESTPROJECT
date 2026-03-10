import type { WebSocket } from 'ws';
import type { NotificationPayload, Signal, Execution } from '../types';

export class NotificationService {
  private clients = new Set<WebSocket>();

  register(client: WebSocket): void {
    this.clients.add(client);
    client.on('close', () => this.clients.delete(client));
  }

  broadcast(payload: NotificationPayload): void {
    const message = JSON.stringify(payload);
    for (const client of this.clients) {
      if (client.readyState === 1) {
        try {
          client.send(message);
        } catch {
          this.clients.delete(client);
        }
      }
    }
  }

  notifySignalReceived(signal: Signal): void {
    this.broadcast({
      type: 'signal_received',
      timestamp: Date.now(),
      data: signal,
    });
  }

  notifyExecutionStateChange(execution: Execution): void {
    this.broadcast({
      type: 'execution_state_change',
      timestamp: Date.now(),
      data: execution,
    });
  }

  getClientCount(): number {
    return this.clients.size;
  }
}

export const notificationService = new NotificationService();
