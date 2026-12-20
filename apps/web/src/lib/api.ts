import {
  CreateTripResponseSchema,
  HealthResponseSchema,
  ProblemDetailsSchema,
  ScenarioSummarySchema,
  TrainDetailSchema,
  TrainSummarySchema,
  TripViewResponseSchema,
  type CreateTripRequestInput,
  type CreateTripResponse,
  type HealthResponse,
  type ProblemDetails,
  type ReplayActionRequest,
  type ScenarioSummary,
  type TrainDetail,
  type TrainSummary,
  type TripViewResponse,
} from '@ouroboros/contracts';

/**
 * The app always calls same-origin `/api/...` (ADR-010):
 * - production: CloudFront routes /api/* to API Gateway
 * - dev: Vite proxies /api to VITE_API_PROXY_TARGET (apps/web/.env.local)
 */
export const API_PREFIX = '/api';

/** False in plain local dev with no backend configured, so we don't show a scary "unreachable". */
export const API_AVAILABLE: boolean =
  import.meta.env.PROD || Boolean(import.meta.env.VITE_API_PROXY_TARGET);

/** A non-2xx answer, carrying the server's ProblemDetails when it sent one. */
export class ApiError extends Error {
  readonly status: number;
  readonly problem: ProblemDetails | null;

  constructor(status: number, problem: ProblemDetails | null, fallback: string) {
    super(problem?.detail ?? problem?.title ?? fallback);
    this.name = 'ApiError';
    this.status = status;
    this.problem = problem;
  }

  /** Field errors keyed by their dotted path, e.g. "legs.1.from". */
  get fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const e of this.problem?.errors ?? []) out[e.path] = e.message;
    return out;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'DELETE';
  body?: unknown;
  editToken?: string | undefined;
  signal?: AbortSignal | undefined;
}

/** Every response is validated against the shared contract, so drift fails loudly. */
interface Parser<T> {
  parse(data: unknown): T;
}

async function request<T>(path: string, schema: Parser<T>, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (opts.editToken) headers['x-edit-token'] = opts.editToken;

  let res: Response;
  try {
    res = await fetch(`${API_PREFIX}${path}`, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body === undefined ? null : JSON.stringify(opts.body),
      signal: opts.signal ?? null,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError(0, null, 'network');
  }

  if (!res.ok) {
    let problem: ProblemDetails | null = null;
    try {
      const parsed = ProblemDetailsSchema.safeParse(await res.json());
      if (parsed.success) problem = parsed.data;
    } catch {
      // body was not JSON
    }
    throw new ApiError(res.status, problem, `Request failed (${res.status})`);
  }

  if (res.status === 204) return schema.parse(undefined);
  return schema.parse(await res.json());
}

const enc = encodeURIComponent;

export function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return request('/health', HealthResponseSchema, { signal });
}

export function listScenarios(signal?: AbortSignal): Promise<ScenarioSummary[]> {
  return request('/scenarios', ScenarioSummarySchema.array(), { signal });
}

export function searchTrains(q: string, signal?: AbortSignal): Promise<TrainSummary[]> {
  return request(`/catalog/trains?q=${enc(q)}`, TrainSummarySchema.array(), { signal });
}

export function getTrain(trainNo: string, signal?: AbortSignal): Promise<TrainDetail> {
  return request(`/catalog/trains/${enc(trainNo)}`, TrainDetailSchema, { signal });
}

export function createTrip(body: CreateTripRequestInput): Promise<CreateTripResponse> {
  return request('/trips', CreateTripResponseSchema, { method: 'POST', body });
}

export function getTrip(
  tripId: string,
  viewToken: string,
  signal?: AbortSignal,
): Promise<TripViewResponse> {
  return request(`/trips/${enc(tripId)}?t=${enc(viewToken)}`, TripViewResponseSchema, {
    signal,
  });
}

export function replayAction(
  tripId: string,
  editToken: string,
  body: ReplayActionRequest,
): Promise<TripViewResponse> {
  return request(`/trips/${enc(tripId)}/replay`, TripViewResponseSchema, {
    method: 'POST',
    body,
    editToken,
  });
}

export function evaluateTrip(tripId: string, editToken: string): Promise<TripViewResponse> {
  return request(`/trips/${enc(tripId)}/evaluate`, TripViewResponseSchema, {
    method: 'POST',
    editToken,
  });
}

export async function stopTrip(tripId: string, editToken: string): Promise<void> {
  await request(
    `/trips/${enc(tripId)}`,
    { parse: () => undefined },
    { method: 'DELETE', editToken },
  );
}
