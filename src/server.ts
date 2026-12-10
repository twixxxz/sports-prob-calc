import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALLOWED_LEAGUES,
  fetchAggregatedLiveGames,
  fetchEnrichedLiveGame,
  fetchLeagueLiveData,
  fetchNbaPlayerStats,
  fetchNbaPropSuggestions,
  fetchNbaRoster,
  fetchSportBetSuggestions,
  fetchTableTennisBetSuggestions,
  fetchTableTennisLiveData,
  groupPropSuggestionsByTeam,
  searchAllFootballTeams,
  searchAllNbaPlayers,
  type SportKey,
} from './liveData.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const publicDir = path.join(rootDir, 'public');
const distDir = path.join(rootDir, 'dist');

const PORT = Number(process.env.PORT ?? 4173);
const HOST = process.env.HOST ?? '0.0.0.0';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

function resolveSafePath(baseDir: string, reqPath: string): string | null {
  const cleaned = path.normalize(reqPath).replace(/^(\.\.(\/|\\|$))+/, '');
  const fullPath = path.join(baseDir, cleaned);
  if (!fullPath.startsWith(baseDir)) return null;
  return fullPath;
}

function sendJson(res: http.ServerResponse, status: number, body: unknown, cacheHeader?: string): void {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  };
  if (cacheHeader) {
    headers['Cache-Control'] = cacheHeader;
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`);
  const urlPath = parsedUrl.pathname;

  if (urlPath === '/healthz') {
    sendJson(res, 200, { status: 'ok' });
    return;
  }

  if (urlPath === '/api/providers') {
    sendJson(res, 200, {
      espn: { active: true, tier: 'free-no-key' },
      oneXBetGlobal: { active: true, tier: 'free-no-key' },
      nbaCdn: { active: true, tier: 'free-no-key' },
      oneXBetTableTennis: { active: true, tier: 'free-no-key' },
      realApp: { active: Boolean(process.env.REAL_API_KEY?.trim()), tier: 'no-public-api (ESPN+NBA CDN active)' },
      apiSports: { active: Boolean(process.env.API_SPORTS_KEY?.trim()), tier: 'free-100/day' },
      oddsApi: { active: Boolean(process.env.ODDS_API_KEY?.trim()), tier: 'free-500/mo' },
      sportApi: { active: Boolean(process.env.SPORTAPI_KEY?.trim()), tier: 'free-1000/day' },
    });
    return;
  }

  if (urlPath === '/api/live-games') {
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
    return;
  }

  if (urlPath === '/api/table-tennis') {
    const refresh = parsedUrl.searchParams.get('refresh') === '1';
    try {
      const data = await fetchTableTennisLiveData(refresh);
      sendJson(res, 200, data);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to fetch Table Tennis data.';
      sendJson(res, 502, { error: message });
    }
    return;
  }

  if (urlPath === '/api/live/enriched') {
    const sport = parsedUrl.searchParams.get('sport') as SportKey | null;
    const league = parsedUrl.searchParams.get('league') ?? '';
    const eventId = parsedUrl.searchParams.get('eventId') ?? '';
    const refresh = parsedUrl.searchParams.get('refresh') === '1';

    if (!sport || !(sport in ALLOWED_LEAGUES) || !(league in ALLOWED_LEAGUES[sport])) {
      sendJson(res, 400, { error: 'Invalid sport or league parameter.' });
      return;
    }
    if (!/^\d+$/.test(eventId)) {
      sendJson(res, 400, { error: 'Invalid eventId parameter.' });
      return;
    }

    try {
      const data = await fetchEnrichedLiveGame(sport, league, eventId, refresh);
      const cacheHeader = refresh ? 'no-store' : 'public, s-maxage=15, stale-while-revalidate=30';
      sendJson(res, 200, data, cacheHeader);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to fetch enriched live game data.';
      sendJson(res, 502, { error: message });
    }
    return;
  }

  if (urlPath === '/api/live') {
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
    return;
  }

  if (urlPath === '/api/suggestions') {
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
    return;
  }

  if (urlPath === '/api/football/search') {
    const q = parsedUrl.searchParams.get('q') ?? '';
    if (q.trim().length < 2) {
      sendJson(res, 200, { query: q, teams: [] });
      return;
    }
    try {
      const teams = await searchAllFootballTeams(q);
      sendJson(res, 200, { query: q, teams });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to search football teams.';
      sendJson(res, 502, { error: message });
    }
    return;
  }

  if (urlPath === '/api/nba/roster') {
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
    return;
  }

  if (urlPath === '/api/nba/suggestions') {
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
    return;
  }

  if (urlPath === '/api/nba/search') {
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
    return;
  }

  if (urlPath === '/api/nba/player') {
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
    return;
  }

  let targetFile: string | null = null;
  if (urlPath === '/' || urlPath === '/index.html') {
    targetFile = path.join(publicDir, 'index.html');
  } else if (urlPath.startsWith('/dist/')) {
    targetFile = resolveSafePath(distDir, urlPath.slice('/dist/'.length));
  } else {
    targetFile = resolveSafePath(publicDir, urlPath.replace(/^\/+/, ''));
  }

  if (!targetFile || !fs.existsSync(targetFile) || !fs.statSync(targetFile).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  const ext = path.extname(targetFile);
  res.writeHead(200, {
    'Content-Type': MIME[ext] ?? 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  fs.createReadStream(targetFile).pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`Sports Probability Calculator running at http://${HOST}:${PORT}`);
});
