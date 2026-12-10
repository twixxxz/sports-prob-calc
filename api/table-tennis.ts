import type { IncomingMessage, ServerResponse } from 'node:http';
import { fetchTableTennisLiveData } from '../src/liveData.js';

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const parsedUrl = new URL(req.url ?? '/', 'http://localhost');
  const refresh = parsedUrl.searchParams.get('refresh') === '1';

  try {
    const data = await fetchTableTennisLiveData(refresh);
    sendJson(res, 200, data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to fetch Table Tennis data.';
    sendJson(res, 502, { error: message });
  }
}
