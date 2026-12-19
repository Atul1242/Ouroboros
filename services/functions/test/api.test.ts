import { HealthResponseSchema, ProblemDetailsSchema } from '@ouroboros/contracts';
import type { APIGatewayProxyEventV2, Context } from 'aws-lambda';
import { describe, expect, it } from 'vitest';
import { handler } from '../src/handlers/api.js';

const context = { functionName: 'api', awsRequestId: 'test' } as Context;

function event(routeKey: string): APIGatewayProxyEventV2 {
  const [method = 'GET', rawPath = '/'] = routeKey.split(' ');
  return {
    version: '2.0',
    routeKey,
    rawPath,
    rawQueryString: '',
    headers: {},
    isBase64Encoded: false,
    requestContext: {
      accountId: '000000000000',
      apiId: 'test',
      domainName: 'test.local',
      domainPrefix: 'test',
      http: {
        method,
        path: rawPath,
        protocol: 'HTTP/1.1',
        sourceIp: '127.0.0.1',
        userAgent: 'vitest',
      },
      requestId: 'r1',
      routeKey,
      stage: '$default',
      time: '19/Dec/2026:10:00:00 +0000',
      timeEpoch: 0,
    },
  };
}

describe('api handler', () => {
  it('GET /health returns a body matching the contract', async () => {
    const res = await handler(event('GET /api/health'), context);
    expect(res.statusCode).toBe(200);
    const body = HealthResponseSchema.parse(JSON.parse(res.body ?? ''));
    expect(body.service).toBe('ouroboros-api');
  });

  it('unknown routes return an RFC 7807 problem', async () => {
    const res = await handler(event('GET /nope'), context);
    expect(res.statusCode).toBe(404);
    expect(res.headers?.['content-type']).toContain('application/problem+json');
    const body = ProblemDetailsSchema.parse(JSON.parse(res.body ?? ''));
    expect(body.status).toBe(404);
  });
});
