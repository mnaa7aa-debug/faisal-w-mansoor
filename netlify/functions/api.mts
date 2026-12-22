import { handleMeals, handleScan } from '../../server/handlers.ts';

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export default async (req: Request): Promise<Response> => {
  const url = new URL(req.url);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  const clientIp =
    req.headers.get('x-nf-client-connection-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown';

  if (pathname === '/api/health' && req.method === 'GET') {
    return jsonResponse(200, { ok: true });
  }

  if (pathname === '/api/meals') {
    if (req.method !== 'POST') {
      return jsonResponse(405, { error: 'Method not allowed.' });
    }
    const rawBody = await req.json().catch(() => undefined);
    const result = await handleMeals(rawBody, clientIp);
    return jsonResponse(result.status, result.body);
  }

  if (pathname === '/api/scan') {
    if (req.method !== 'POST') {
      return jsonResponse(405, { error: 'Method not allowed.' });
    }
    const rawBody = await req.json().catch(() => undefined);
    const result = await handleScan(rawBody, clientIp);
    return jsonResponse(result.status, result.body);
  }

  return jsonResponse(404, { error: 'API route not found.' });
};

export const config = {
  path: '/api/*',
};
