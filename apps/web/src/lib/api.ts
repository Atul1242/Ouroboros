import { HealthResponseSchema, type HealthResponse } from '@ouroboros/contracts';

/**
 * The app always calls same-origin `/api/...` (ADR-010):
 * - production: CloudFront routes /api/* to API Gateway
 * - dev: Vite proxies /api to VITE_API_PROXY_TARGET (apps/web/.env.local)
 */
export const API_PREFIX = '/api';

/** False in plain local dev with no backend configured, so we don't show a scary "unreachable". */
export const API_AVAILABLE: boolean =
  import.meta.env.PROD || Boolean(import.meta.env.VITE_API_PROXY_TARGET);

/** Every response is validated against the shared contract, so drift fails loudly. */
export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const res = await fetch(`${API_PREFIX}/health`, { signal: signal ?? null });
  if (!res.ok) throw new Error(`Health check failed: ${res.status}`);
  return HealthResponseSchema.parse(await res.json());
}
