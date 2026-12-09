import type { IncomingMessage, ServerResponse } from 'node:http';
import { fetchNbaRoster } from '../../src/liveData.js';

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const parsedUrl = new URL(req.url ?? '/', 'http://localhost');
  const teamId = parsedUrl.searchParams.get('teamId') ?? '';

  if (!/^\d+$/.test(teamId)) {
    sendJson(res, 400, { error: 'Invalid teamId parameter.' });
    return;
  }

  try {
    const players = await fetchNbaRoster(teamId);
    sendJson(res, 200, { teamId, players });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to fetch NBA roster.';
    sendJson(res, 502, { error: message });
  }
}
