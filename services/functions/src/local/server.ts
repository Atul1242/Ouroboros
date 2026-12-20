/**
 * LOCAL MODE server (ADR-014): `npm run local:api` → http://localhost:3001
 * Runs the real api/evaluator/notifier handlers in one Node process, with in-process
 * stand-ins for EventBridge Scheduler, the event bus and SNS (see ./runtime.ts).
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { APIGatewayProxyEventV2, EventBridgeEvent } from 'aws-lambda';

process.env.LOCAL_MODE = '1';
process.env.STAGE ??= 'local';
process.env.TABLE_NAME ??= 'ouroboros-local-main';
process.env.APP_URL ??= 'http://localhost:5173';
process.env.POWERTOOLS_LOG_LEVEL ??= 'WARN';

const PORT = Number(process.env.PORT ?? 3001);

// Same route templates as the API Gateway routes in infra/lib/backend-stack.ts.
const ROUTES: [string, string][] = [
  ['GET', '/api/health'],
  ['GET', '/api/catalog/trains'],
  ['GET', '/api/catalog/trains/{trainNo}'],
  ['GET', '/api/scenarios'],
  ['POST', '/api/trips'],
  ['GET', '/api/trips/{tripId}'],
  ['DELETE', '/api/trips/{tripId}'],
  ['POST', '/api/trips/{tripId}/subscribers'],
  ['POST', '/api/trips/{tripId}/replay'],
  ['POST', '/api/trips/{tripId}/evaluate'],
];

function match(method: string, path: string) {
  for (const [m, template] of ROUTES) {
    if (m !== method) continue;
    const t = template.split('/');
    const p = path.split('/');
    if (t.length !== p.length) continue;
    const params: Record<string, string> = {};
    const ok = t.every((seg, i) => {
      const value = p[i] ?? '';
      if (seg.startsWith('{')) {
        params[seg.slice(1, -1)] = decodeURIComponent(value);
        return value.length > 0;
      }
      return seg === value;
    });
    if (ok) return { routeKey: `${m} ${template}`, params };
  }
  return undefined;
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

async function main() {
  // Import after env is set so adapters see LOCAL_MODE.
  const [
    { handler: api },
    { handler: evaluator },
    { handler: notifier },
    { handler: reconciler },
    runtime,
  ] = await Promise.all([
    import('../handlers/api.js'),
    import('../handlers/evaluator.js'),
    import('../handlers/notifier.js'),
    import('../handlers/reconciler.js'),
    import('./runtime.js'),
  ]);

  runtime.registerLocalHooks({
    evaluate: (payload) => evaluator(payload),
    notify: (detail) =>
      notifier({ detail } as unknown as EventBridgeEvent<'ConnectionRiskChanged', unknown>),
  });

  // The 5-minute EventBridge rule, locally every minute.
  setInterval(() => {
    reconciler().catch((error: unknown) => process.stderr.write(`[reconciler] ${String(error)}\n`));
  }, 60_000).unref();

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
      const method = (req.method ?? 'GET').toUpperCase();

      if (method === 'GET' && url.pathname === '/api/dev/outbox') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(runtime.outbox));
        return;
      }

      const route = match(method, url.pathname);
      const headers: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string') headers[k.toLowerCase()] = v;
      }
      const body = method === 'GET' || method === 'DELETE' ? undefined : await readBody(req);
      const event = {
        version: '2.0',
        routeKey: route?.routeKey ?? `${method} ${url.pathname}`,
        rawPath: url.pathname,
        rawQueryString: url.search.slice(1),
        headers,
        queryStringParameters: Object.fromEntries(url.searchParams),
        pathParameters: route?.params,
        body,
        isBase64Encoded: false,
        requestContext: { http: { method, path: url.pathname } },
      } as unknown as APIGatewayProxyEventV2;

      const result = await api(event);
      res.writeHead(result.statusCode ?? 200, (result.headers ?? {}) as Record<string, string>);
      res.end(result.body ?? '');
    } catch (error) {
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ title: 'Local server error', detail: String(error) }));
    }
  });

  server.listen(PORT, () => {
    process.stdout.write(
      `\n🐍 Ouroboros local API on http://localhost:${PORT}  (LOCAL_MODE: in-process Scheduler, event bus and email outbox)\n` +
        `   Web: set VITE_API_PROXY_TARGET=http://localhost:${PORT} in apps/web/.env.local, then npm run dev\n\n`,
    );
  });
}

void main();
