import type { IncomingMessage, ServerResponse } from 'node:http';
import { ALLOWED_LEAGUES, fetchAggregatedLiveGames, type SportKey } from '../src/liveData.js';

function sendJson(res: ServerResponse, status: number, body: unknown, cacheHeader?: string): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (cacheHeader) {
    res.setHeader('Cache-Control', cacheHeader);
  }
  res.end(JSON.stringify(body));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const parsedUrl = new URL(req.url ?? '/', 'http://localhost');
  const sport = parsedUrl.searchParams.get('sport') as SportKey | null;
  const league = parsedUrl.searchParams.get('league') ?? undefined;
  const liveOnly = parsedUrl.searchParams.get('liveOnly') === '1';
  const refresh = parsedUrl.searchParams.get('refresh') === '1';

  if (!sport || (sport !== 'football' && sport !== 'basketball')) {
    sendJson(res, 400, { error: 'Invalid sport parameter. Use football or basketball.' });
    return;
  }
  if (league && league !== 'all' && !(league in ALLOWED_LEAGUES[sport])) {
    sendJson(res, 400, { error: 'Invalid league parameter.' });
    return;
  }

  try {
    const data = await fetchAggregatedLiveGames(sport, league, liveOnly, refresh);
    const cacheHeader = refresh ? 'no-store' : 'public, s-maxage=15, stale-while-revalidate=30';
    sendJson(res, 200, data, cacheHeader);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to fetch aggregated live games.';
    sendJson(res, 502, { error: message });
  }
}
