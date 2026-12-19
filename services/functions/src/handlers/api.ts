import { Logger } from '@aws-lambda-powertools/logger';
import type { HealthResponse } from '@ouroboros/contracts';
import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
  Context,
} from 'aws-lambda';
import { json, problem } from '../http.js';

const logger = new Logger({ serviceName: 'ouroboros-api' });
const STAGE = process.env.STAGE ?? 'local';

type Route = (event: APIGatewayProxyEventV2) => Promise<APIGatewayProxyStructuredResultV2>;

/** Route table keyed by API Gateway HTTP API `routeKey` ("METHOD /path"). Phase 2 adds trip routes. */
const routes: Record<string, Route> = {
  'GET /api/health': async () => {
    const body: HealthResponse = {
      status: 'ok',
      service: 'ouroboros-api',
      stage: STAGE,
      time: new Date().toISOString(),
    };
    return json(200, body);
  },
};

export async function handler(
  event: APIGatewayProxyEventV2,
  context: Context,
): Promise<APIGatewayProxyStructuredResultV2> {
  logger.addContext(context);
  const route = routes[event.routeKey];
  if (!route) {
    logger.info('route not found', { routeKey: event.routeKey });
    return problem(404, 'Not found', `No route for ${event.routeKey}`);
  }
  try {
    return await route(event);
  } catch (error) {
    logger.error('unhandled error', { routeKey: event.routeKey, error: error as Error });
    return problem(500, 'Internal error', 'Something went wrong on our side. Please try again.');
  }
}
