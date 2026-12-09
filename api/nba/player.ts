import type { IncomingMessage, ServerResponse } from 'node:http';
import { fetchNbaPlayerStats } from '../../src/liveData.js';

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const parsedUrl = new URL(req.url ?? '/', 'http://localhost');
  const athleteId = parsedUrl.searchParams.get('athleteId') ?? '';

  if (!/^\d+$/.test(athleteId)) {
    sendJson(res, 400, { error: 'Invalid athleteId parameter.' });
    return;
  }

  try {
    const stats = await fetchNbaPlayerStats(athleteId);
    sendJson(res, 200, stats);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to fetch NBA player stats.';
    sendJson(res, 502, { error: message });
  }
}
