import type { IncomingMessage, ServerResponse } from 'node:http';
import { fetchSportBetSuggestions, fetchTableTennisBetSuggestions, type SportKey } from '../src/liveData.js';

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const parsedUrl = new URL(req.url ?? '/', 'http://localhost');
  const sport = parsedUrl.searchParams.get('sport');
  const refresh = parsedUrl.searchParams.get('refresh') === '1';

  if (sport === 'table-tennis') {
    try {
      const result = await fetchTableTennisBetSuggestions(refresh);
      sendJson(res, 200, result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to generate Table Tennis EV suggestions.';
      sendJson(res, 502, { error: message });
    }
    return;
  }

  if (sport !== 'football' && sport !== 'basketball') {
    sendJson(res, 400, { error: 'Invalid sport parameter. Use football, basketball, or table-tennis.' });
    return;
  }

  try {
    const result = await fetchSportBetSuggestions(sport as SportKey, refresh);
    sendJson(res, 200, result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to generate bet suggestions.';
    sendJson(res, 502, { error: message });
  }
}
