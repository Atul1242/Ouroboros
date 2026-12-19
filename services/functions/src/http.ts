import type { ProblemDetails } from '@ouroboros/contracts';
import type { APIGatewayProxyStructuredResultV2 } from 'aws-lambda';

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' } as const;

export function json(statusCode: number, body: unknown): APIGatewayProxyStructuredResultV2 {
  return { statusCode, headers: JSON_HEADERS, body: JSON.stringify(body) };
}

export function problem(
  status: number,
  title: string,
  detail?: string,
  errors?: ProblemDetails['errors'],
): APIGatewayProxyStructuredResultV2 {
  const body: ProblemDetails = {
    type: `https://ouroboros.app/problems/${status}`,
    title,
    status,
    ...(detail === undefined ? {} : { detail }),
    ...(errors === undefined ? {} : { errors }),
  };
  return {
    statusCode: status,
    headers: { 'content-type': 'application/problem+json; charset=utf-8' },
    body: JSON.stringify(body),
  };
}
