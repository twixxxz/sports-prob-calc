import type { IncomingMessage, ServerResponse } from 'node:http';
import { searchAllNbaPlayers } from '../../src/liveData.js';

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const parsedUrl = new URL(req.url ?? '/', 'http://localhost');
  const q = parsedUrl.searchParams.get('q') ?? '';

  if (q.trim().length < 2) {
    sendJson(res, 200, { query: q, players: [] });
    return;
  }

  try {
    const players = await searchAllNbaPlayers(q);
    sendJson(res, 200, { query: q, players });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to search NBA players.';
    sendJson(res, 502, { error: message });
  }
}
