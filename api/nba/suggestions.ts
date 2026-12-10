import type { IncomingMessage, ServerResponse } from 'node:http';
import { fetchNbaPropSuggestions, groupPropSuggestionsByTeam } from '../../src/liveData.js';

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const parsedUrl = new URL(req.url ?? '/', 'http://localhost');
  const rawIds = (parsedUrl.searchParams.get('teamIds') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^\d+$/.test(s));

  if (rawIds.length === 0) {
    sendJson(res, 400, { error: 'Provide at least one numeric teamId in teamIds.' });
    return;
  }

  try {
    const suggestions = await fetchNbaPropSuggestions(rawIds);
    const byTeam = groupPropSuggestionsByTeam(suggestions, rawIds, 5);
    sendJson(res, 200, { teamIds: rawIds, suggestions, byTeam });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to generate NBA prop suggestions.';
    sendJson(res, 502, { error: message });
  }
}
