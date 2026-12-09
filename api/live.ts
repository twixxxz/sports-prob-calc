import type { IncomingMessage, ServerResponse } from 'node:http';
import { ALLOWED_LEAGUES, fetchLeagueLiveData, type SportKey } from '../src/liveData.js';

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const parsedUrl = new URL(req.url ?? '/', 'http://localhost');
  const sport = parsedUrl.searchParams.get('sport') as SportKey | null;
  const league = parsedUrl.searchParams.get('league') ?? '';
  const refresh = parsedUrl.searchParams.get('refresh') === '1';

  if (!sport || !(sport in ALLOWED_LEAGUES) || !(league in ALLOWED_LEAGUES[sport])) {
    sendJson(res, 400, { error: 'Invalid sport or league parameter.' });
    return;
  }

  try {
    const data = await fetchLeagueLiveData(sport, league, refresh);
    sendJson(res, 200, data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to fetch live sports data.';
    sendJson(res, 502, { error: message });
  }
}
