import type { Execution, ExecutionResult, TradePayload } from '../types';
import { store } from '../store';
import { notificationService } from '../websocket/notificationService';

const SIMULATED_FAILURE_RATE = 0.1; // 10% random failure for testing
const PENDING_DELAY_MS = 50; // Simulate async processing

/**
 * Simulates trade execution with optional failure.
 * In production this would call an exchange API.
 */
function simulateExecution(payload: TradePayload): {
  success: boolean;
  result?: ExecutionResult;
  error?: string;
} {
  const fail = Math.random() < SIMULATED_FAILURE_RATE;
  if (fail) {
    return {
      success: false,
      error: 'SIMULATED_EXCHANGE_ERROR',
    };
  }
  return {
    success: true,
    result: {
      filledQuantity: payload.quantity,
      averagePrice: payload.price ?? 0,
      orderId: `ord_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    },
  };
}

/**
 * Process execution: move to pending, then success/failed and notify.
 */
export async function processExecution(executionId: string): Promise<Execution | undefined> {
  const ex = store.getExecution(executionId);
  if (!ex || ex.state !== 'received') return ex;

  // received → pending
  store.updateExecutionState(executionId, 'pending');
  const updated = store.getExecution(executionId);
  if (updated) notificationService.notifyExecutionStateChange(updated);

  await new Promise((r) => setTimeout(r, PENDING_DELAY_MS));

  const { success, result, error } = simulateExecution(ex.payload);
  const finalState = success ? 'success' : 'failed';
  store.updateExecutionState(executionId, finalState, result, error);
  const final = store.getExecution(executionId);
  if (final) notificationService.notifyExecutionStateChange(final);

  return final;
}
