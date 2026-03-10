/** Execution state machine: received → pending → success | failed */
export type ExecutionState = 'received' | 'pending' | 'success' | 'failed';

export interface Signal {
  id: string;
  symbol: string;
  side: 'buy' | 'sell';
  quantity: number;
  price?: number;
  metadata?: Record<string, unknown>;
  createdAt: number;
}

export interface Execution {
  id: string;
  idempotencyKey: string;
  signalId?: string;
  state: ExecutionState;
  payload: TradePayload;
  result?: ExecutionResult;
  error?: string;
  createdAt: number;
  updatedAt: number;
}

export interface TradePayload {
  symbol: string;
  side: 'buy' | 'sell';
  quantity: number;
  price?: number;
  signalId?: string;
}

export interface ExecutionResult {
  filledQuantity: number;
  averagePrice?: number;
  orderId?: string;
}

export interface IdempotencyRecord {
  executionId: string;
  response: Execution;
  createdAt: number;
}

/** WebSocket notification payloads */
export type NotificationType = 'signal_received' | 'execution_state_change';

export interface NotificationPayload {
  type: NotificationType;
  timestamp: number;
  data: Signal | Execution;
}

/** Structured API error for client handling */
export interface ApiError {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}
