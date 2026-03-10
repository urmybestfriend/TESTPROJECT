import type { ApiError } from '../types';

/** Idempotency key: 1–128 chars, alphanumeric, hyphen, underscore */
const IDEMPOTENCY_KEY_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export function validateIdempotencyKey(key: string): ApiError | null {
  if (!key || typeof key !== 'string') {
    return { code: 'MISSING_IDEMPOTENCY_KEY', message: 'Idempotency-Key header is required' };
  }
  const trimmed = key.trim();
  if (!trimmed) {
    return { code: 'MISSING_IDEMPOTENCY_KEY', message: 'Idempotency-Key header cannot be empty' };
  }
  if (!IDEMPOTENCY_KEY_REGEX.test(trimmed)) {
    return {
      code: 'INVALID_IDEMPOTENCY_KEY',
      message: 'Idempotency-Key must be 1–128 characters, alphanumeric, hyphen, or underscore',
    };
  }
  return null;
}

export function validateTradePayload(body: unknown): { symbol: string; side: 'buy' | 'sell'; quantity: number; price?: number; signalId?: string } | ApiError {
  if (!body || typeof body !== 'object') {
    return { code: 'VALIDATION_ERROR', message: 'Request body must be a JSON object' };
  }
  const b = body as Record<string, unknown>;
  const symbol = typeof b.symbol === 'string' ? b.symbol.trim().toUpperCase() : '';
  const side = b.side === 'sell' ? 'sell' : 'buy';
  const quantity = Number(b.quantity);
  const price = typeof b.price === 'number' && Number.isFinite(b.price) ? b.price : undefined;
  const signalId = typeof b.signalId === 'string' ? b.signalId.trim() || undefined : undefined;

  if (!symbol) {
    return { code: 'VALIDATION_ERROR', message: 'symbol is required and must be a non-empty string', details: { field: 'symbol' } };
  }
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return { code: 'VALIDATION_ERROR', message: 'quantity is required and must be a positive number', details: { field: 'quantity' } };
  }
  return { symbol, side, quantity, price, signalId };
}

export function validateSignalPayload(body: unknown): { symbol: string; side: 'buy' | 'sell'; quantity: number; price?: number; metadata?: Record<string, unknown> } | ApiError {
  if (!body || typeof body !== 'object') {
    return { code: 'VALIDATION_ERROR', message: 'Request body must be a JSON object' };
  }
  const b = body as Record<string, unknown>;
  const symbol = typeof b.symbol === 'string' ? b.symbol.trim().toUpperCase() || 'UNKNOWN' : 'UNKNOWN';
  const side = b.side === 'sell' ? 'sell' : 'buy';
  const quantity = Number(b.quantity);
  const price = typeof b.price === 'number' && Number.isFinite(b.price) ? b.price : undefined;
  const metadata = b.metadata && typeof b.metadata === 'object' && !Array.isArray(b.metadata)
    ? (b.metadata as Record<string, unknown>)
    : undefined;

  if (!Number.isFinite(quantity) || quantity <= 0) {
    return { code: 'VALIDATION_ERROR', message: 'quantity is required and must be a positive number', details: { field: 'quantity' } };
  }
  return { symbol, side, quantity, price, metadata };
}
