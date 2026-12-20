import { handleDemoRequest } from './demoApi';

/** True in the GitHub Pages build (VITE_DEMO_MODE=true): the API runs inside the browser. */
export const IS_DEMO: boolean = import.meta.env.VITE_DEMO_MODE === 'true';

function headersOf(init?: RequestInit): Record<string, string> {
  const out: Record<string, string> = {};
  new Headers(init?.headers).forEach((value, key) => {
    out[key.toLowerCase()] = value;
  });
  return out;
}

/** Routes same-origin /api/* fetches to the in-browser demo API; everything else is untouched. */
export function installDemoApi(): void {
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(raw, window.location.href);
    if (url.origin !== window.location.origin || !url.pathname.includes('/api/')) {
      return realFetch(input, init);
    }
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    const body = typeof init?.body === 'string' ? init.body : undefined;
    // A tiny delay so the UI behaves like it does against a real network.
    await new Promise((resolve) => setTimeout(resolve, 60));
    const res = handleDemoRequest(method, url, body, headersOf(init));
    if (res.status === 204 || res.body === undefined)
      return new Response(null, { status: res.status });
    const type = res.status >= 400 ? 'application/problem+json' : 'application/json';
    return new Response(JSON.stringify(res.body), {
      status: res.status,
      headers: { 'content-type': type },
    });
  };
}
