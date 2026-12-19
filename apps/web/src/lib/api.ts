import { HealthResponseSchema, type HealthResponse } from '@ouroboros/contracts';

/** Base URL of the HTTP API (from .env: VITE_API_BASE_URL). Empty → API features disabled. */
export const API_BASE_URL: string = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

/** Every response is validated against the shared contract, so drift fails loudly. */
export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE_URL}/health`, { signal: signal ?? null });
  if (!res.ok) throw new Error(`Health check failed: ${res.status}`);
  return HealthResponseSchema.parse(await res.json());
}
