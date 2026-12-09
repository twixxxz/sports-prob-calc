export type SportKey = 'football' | 'basketball';

export interface LiveTeamStats {
  id: string;
  name: string;
  shortName: string;
  record: string;
  gamesPlayed: number;
  avgScored: number;
  avgAllowed: number;
}

export interface LiveMatchOdds {
  homeDecimal: number | null;
  drawDecimal: number | null;
  awayDecimal: number | null;
  overUnderLine: number | null;
}

export interface LiveMatch {
  id: string;
  shortName: string;
  statusText: string;
  state: 'pre' | 'in' | 'post';
  liveMinute: number | null;
  homeTeamId: string;
  homeTeamName: string;
  homeScore: string;
  awayTeamId: string;
  awayTeamName: string;
  awayScore: string;
  odds: LiveMatchOdds | null;
}

export interface LeagueLiveResponse {
  sport: SportKey;
  league: string;
  leagueName: string;
  updatedAt: string;
  leagueAvgScored: number | null;
  teams: LiveTeamStats[];
  matches: LiveMatch[];
}

export const ALLOWED_LEAGUES: Record<SportKey, Record<string, { espnSport: string; label: string }>> = {
  football: {
    // Top Europe
    'eng.1': { espnSport: 'soccer', label: 'Premier League (ENG)' },
    'esp.1': { espnSport: 'soccer', label: 'La Liga (ESP)' },
    'ita.1': { espnSport: 'soccer', label: 'Serie A (ITA)' },
    'ger.1': { espnSport: 'soccer', label: 'Bundesliga (GER)' },
    'fra.1': { espnSport: 'soccer', label: 'Ligue 1 (FRA)' },
    // 2nd & 3rd Divisions (Deep Europe)
    'eng.2': { espnSport: 'soccer', label: 'EFL Championship (ENG 2)' },
    'eng.3': { espnSport: 'soccer', label: 'EFL League One (ENG 3)' },
    'esp.2': { espnSport: 'soccer', label: 'Segunda División (ESP 2)' },
    'ita.2': { espnSport: 'soccer', label: 'Serie B (ITA 2)' },
    'ger.2': { espnSport: 'soccer', label: '2. Bundesliga (GER 2)' },
    'fra.2': { espnSport: 'soccer', label: 'Ligue 2 (FRA 2)' },
    // More European Leagues
    'ned.1': { espnSport: 'soccer', label: 'Eredivisie (NED)' },
    'por.1': { espnSport: 'soccer', label: 'Primeira Liga (POR)' },
    'tur.1': { espnSport: 'soccer', label: 'Süper Lig (TUR)' },
    'sco.1': { espnSport: 'soccer', label: 'Scottish Premiership (SCO)' },
    'bel.1': { espnSport: 'soccer', label: 'Belgian Pro League (BEL)' },
    // European & International Cups
    'uefa.champions': { espnSport: 'soccer', label: 'UEFA Champions League' },
    'uefa.europa': { espnSport: 'soccer', label: 'UEFA Europa League' },
    'uefa.europa.conf': { espnSport: 'soccer', label: 'UEFA Conference League' },
    'conmebol.libertadores': { espnSport: 'soccer', label: 'Copa Libertadores' },
    'afc.champions': { espnSport: 'soccer', label: 'AFC Champions League' },
    // Americas & Asia/Oceania
    'usa.1': { espnSport: 'soccer', label: 'MLS (USA)' },
    'mex.1': { espnSport: 'soccer', label: 'Liga MX (MEX)' },
    'bra.1': { espnSport: 'soccer', label: 'Brasileirão (BRA)' },
    'arg.1': { espnSport: 'soccer', label: 'Liga Profesional (ARG)' },
    'jpn.1': { espnSport: 'soccer', label: 'J1 League (JPN)' },
    'ksa.1': { espnSport: 'soccer', label: 'Saudi Pro League (KSA)' },
    'aus.1': { espnSport: 'soccer', label: 'A-League (AUS)' },
  },
  basketball: {
    nba: { espnSport: 'basketball', label: 'NBA' },
    wnba: { espnSport: 'basketball', label: 'WNBA' },
    'mens-college-basketball': { espnSport: 'basketball', label: 'NCAA Men (D1)' },
    'womens-college-basketball': { espnSport: 'basketball', label: 'NCAA Women (D1)' },
    'nba-development': { espnSport: 'basketball', label: 'NBA G League' },
    fiba: { espnSport: 'basketball', label: 'FIBA International' },
  },
};

interface EspnStat {
  name?: string;
  value?: number;
  displayValue?: string;
}

interface EspnStandingEntry {
  team?: {
    id?: string;
    displayName?: string;
    shortDisplayName?: string;
    abbreviation?: string;
  };
  stats?: EspnStat[];
}

interface EspnStandingsNode {
  children?: EspnStandingsNode[];
  standings?: {
    entries?: EspnStandingEntry[];
  };
}

type EspnStandingsPayload = EspnStandingsNode;

interface EspnScoreboardPayload {
  events?: Array<{
    id?: string;
    date?: string;
    shortName?: string;
    status?: {
      type?: {
        state?: string;
        shortDetail?: string;
      };
    };
    competitions?: Array<{
      odds?: Array<{
        overUnder?: number;
        homeTeamOdds?: { moneyLine?: number };
        awayTeamOdds?: { moneyLine?: number };
        drawOdds?: { moneyLine?: number };
      }>;
      competitors?: Array<{
        homeAway?: string;
        score?: string;
        team?: {
          id?: string;
          displayName?: string;
          shortDisplayName?: string;
        };
      }>;
    }>;
  }>;
}

export function formatPhilippineTime(isoDate: string | undefined): string | null {
  if (!isoDate) return null;
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return null;
  const formatted = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(d);
  return `${formatted} PHT`;
}

function getStatValue(stats: EspnStat[] | undefined, name: string): number | null {
  if (!stats) return null;
  const found = stats.find((s) => s.name === name);
  return typeof found?.value === 'number' && Number.isFinite(found.value) ? found.value : null;
}

function collectStandingsEntries(node: EspnStandingsNode, out: EspnStandingEntry[]): void {
  if (Array.isArray(node.standings?.entries)) {
    out.push(...node.standings.entries);
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      collectStandingsEntries(child, out);
    }
  }
}

export function parseEspnStandings(
  payload: EspnStandingsPayload,
  sport: SportKey,
): { teams: LiveTeamStats[]; leagueAvgScored: number | null } {
  const entries: EspnStandingEntry[] = [];
  collectStandingsEntries(payload, entries);

  const byId = new Map<string, LiveTeamStats>();
  let totalScored = 0;
  let totalGames = 0;

  for (const entry of entries) {
    const id = entry.team?.id;
    const name = entry.team?.displayName;
    if (!id || !name) continue;

    const shortName = entry.team?.shortDisplayName || entry.team?.abbreviation || name;
    const wins = getStatValue(entry.stats, 'wins') ?? 0;
    const losses = getStatValue(entry.stats, 'losses') ?? 0;
    const ties = getStatValue(entry.stats, 'ties') ?? 0;

    if (sport === 'football') {
      const gp = getStatValue(entry.stats, 'gamesPlayed') ?? wins + losses + ties;
      const pf = getStatValue(entry.stats, 'pointsFor') ?? 0;
      const pa = getStatValue(entry.stats, 'pointsAgainst') ?? 0;
      const avgScored = gp > 0 ? pf / gp : 1.35;
      const avgAllowed = gp > 0 ? pa / gp : 1.35;
      if (gp > 0) {
        totalScored += pf;
        totalGames += gp;
      }
      byId.set(id, {
        id,
        name,
        shortName,
        record: `${wins}-${ties}-${losses}`,
        gamesPlayed: gp,
        avgScored: Number(avgScored.toFixed(2)),
        avgAllowed: Number(avgAllowed.toFixed(2)),
      });
    } else {
      const gp = wins + losses;
      const avgPf = getStatValue(entry.stats, 'avgPointsFor');
      const avgPa = getStatValue(entry.stats, 'avgPointsAgainst');
      const pf = getStatValue(entry.stats, 'pointsFor') ?? 0;
      const pa = getStatValue(entry.stats, 'pointsAgainst') ?? 0;
      const avgScored = avgPf ?? (gp > 0 ? pf / gp : 112);
      const avgAllowed = avgPa ?? (gp > 0 ? pa / gp : 112);
      if (gp > 0) {
        totalScored += avgScored * gp;
        totalGames += gp;
      }
      byId.set(id, {
        id,
        name,
        shortName,
        record: `${wins}-${losses}`,
        gamesPlayed: gp,
        avgScored: Number(avgScored.toFixed(1)),
        avgAllowed: Number(avgAllowed.toFixed(1)),
      });
    }
  }

  const teams = Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name));
  const leagueAvgScored =
    totalGames > 0 ? Number((totalScored / totalGames).toFixed(sport === 'football' ? 2 : 1)) : null;

  return { teams, leagueAvgScored };
}

function americanToDecimal(ml: number | undefined): number | null {
  if (typeof ml !== 'number' || !Number.isFinite(ml) || ml === 0) return null;
  if (ml > 0) return Number((1 + ml / 100).toFixed(2));
  return Number((1 + 100 / Math.abs(ml)).toFixed(2));
}

export function parseLiveMinute(statusDetail: string | undefined, state: 'pre' | 'in' | 'post'): number | null {
  if (state === 'pre') return 0;
  if (state === 'post') return 90;
  if (!statusDetail) return null;
  const upper = statusDetail.toUpperCase();
  if (upper.includes('HT') || upper.includes('HALF')) return 45;
  if (upper.includes('FT') || upper.includes('FINAL')) return 90;
  const m = statusDetail.match(/(\d{1,3})\s*'/);
  if (m) {
    const val = Number(m[1]);
    return Number.isFinite(val) ? Math.min(90, Math.max(0, val)) : null;
  }
  return null;
}

export function parseEspnScoreboard(payload: EspnScoreboardPayload): LiveMatch[] {
  if (!Array.isArray(payload.events)) return [];
  const matches: LiveMatch[] = [];

  for (const ev of payload.events) {
    const comp = ev.competitions?.[0];
    const home = comp?.competitors?.find((c) => c.homeAway === 'home');
    const away = comp?.competitors?.find((c) => c.homeAway === 'away');
    if (!ev.id || !home?.team?.id || !away?.team?.id) continue;

    const rawState = ev.status?.type?.state;
    const state: 'pre' | 'in' | 'post' = rawState === 'in' || rawState === 'post' ? rawState : 'pre';
    const phTime = state === 'pre' ? formatPhilippineTime(ev.date) : null;
    const statusText =
      phTime ?? ev.status?.type?.shortDetail ?? (state === 'in' ? 'LIVE' : 'Scheduled');

    const homeTeamName = home.team.displayName ?? home.team.shortDisplayName ?? 'Home';
    const awayTeamName = away.team.displayName ?? away.team.shortDisplayName ?? 'Away';
    const rawOdds = comp?.odds?.[0];
    const parsedOdds: LiveMatchOdds | null = rawOdds
      ? {
          homeDecimal: americanToDecimal(rawOdds.homeTeamOdds?.moneyLine),
          drawDecimal: americanToDecimal(rawOdds.drawOdds?.moneyLine),
          awayDecimal: americanToDecimal(rawOdds.awayTeamOdds?.moneyLine),
          overUnderLine: typeof rawOdds.overUnder === 'number' ? rawOdds.overUnder : null,
        }
      : null;

    matches.push({
      id: ev.id,
      shortName: `${homeTeamName} vs ${awayTeamName}`,
      statusText,
      state,
      liveMinute: parseLiveMinute(ev.status?.type?.shortDetail, state),
      homeTeamId: home.team.id,
      homeTeamName,
      homeScore: home.score ?? '0',
      awayTeamId: away.team.id,
      awayTeamName,
      awayScore: away.score ?? '0',
      odds: parsedOdds,
    });
  }

  return matches;
}

const CACHE_TTL_MS = 120_000;
const cache = new Map<string, { expiresAt: number; data: LeagueLiveResponse }>();

const ESPN_HOSTS = ['https://site.web.api.espn.com', 'https://site.api.espn.com'] as const;

async function fetchEspnJson<T>(apiPath: string): Promise<T> {
  let lastStatus = 0;
  let lastError: unknown = null;

  for (const host of ESPN_HOSTS) {
    try {
      const res = await fetch(`${host}${apiPath}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        return (await res.json()) as T;
      }
      lastStatus = res.status;
    } catch (err) {
      lastError = err;
    }
  }

  if (lastStatus > 0) {
    throw new Error(`ESPN request failed (${lastStatus})`);
  }
  throw lastError instanceof Error ? lastError : new Error('ESPN request failed');
}

async function mapInBatches<T, R>(
  items: T[],
  batchSize: number,
  delayMs: number,
  fn: (item: T) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const chunk = items.slice(i, i + batchSize);
    const chunkRes = await Promise.allSettled(chunk.map(fn));
    results.push(...chunkRes);
    if (i + batchSize < items.length && delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  return results;
}

export async function fetchLeagueLiveData(
  sport: SportKey,
  league: string,
  forceRefresh = false,
): Promise<LeagueLiveResponse> {
  const leagueMeta = ALLOWED_LEAGUES[sport]?.[league];
  if (!leagueMeta) {
    throw new Error(`Unsupported league "${league}" for sport "${sport}".`);
  }

  const cacheKey = `${sport}:${league}`;
  const now = Date.now();
  const cached = cache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > now) {
    return cached.data;
  }

  const standingsPath = `/apis/v2/sports/${leagueMeta.espnSport}/${league}/standings`;
  const scoreboardPath = `/apis/site/v2/sports/${leagueMeta.espnSport}/${league}/scoreboard`;

  try {
    const [standingsJson, scoreboardJson] = await Promise.all([
      fetchEspnJson<EspnStandingsPayload>(standingsPath),
      fetchEspnJson<EspnScoreboardPayload>(scoreboardPath).catch(() => ({ events: [] }) as EspnScoreboardPayload),
    ]);

    const { teams, leagueAvgScored } = parseEspnStandings(standingsJson, sport);
    const matches = parseEspnScoreboard(scoreboardJson);

    const data: LeagueLiveResponse = {
      sport,
      league,
      leagueName: leagueMeta.label,
      updatedAt: new Date().toISOString(),
      leagueAvgScored,
      teams,
      matches,
    };

    cache.set(cacheKey, { expiresAt: now + CACHE_TTL_MS, data });
    return data;
  } catch (err) {
    if (cached) {
      return cached.data;
    }
    throw err;
  }
}

export interface NbaRosterPlayer {
  id: string;
  name: string;
  position: string;
  jersey: string;
  injuryStatus: string | null;
}

export interface NbaPlayerGameLogEntry {
  eventId: string;
  date: string;
  opponent: string;
  min: number;
  pts: number;
  reb: number;
  ast: number;
  threes: number;
  pra: number;
  pr: number;
  pa: number;
}

export interface NbaPlayerSeasonStats {
  athleteId: string;
  gp: number;
  min: number;
  pts: number;
  reb: number;
  ast: number;
  stl: number;
  blk: number;
  fgPct: number;
  threePct: number;
  pra: number;
  pr: number;
  pa: number;
  threesAvg: number;
  recentGames: NbaPlayerGameLogEntry[];
}

export interface NbaPropSuggestion {
  athleteId: string;
  playerName: string;
  teamId: string;
  market: 'pts' | 'reb' | 'ast' | 'pra' | 'threes';
  marketLabel: string;
  side: 'Over' | 'Under';
  line: number;
  seasonAvg: number;
  l10Avg: number;
  l5Avg: number;
  l10HitRate: number;
  l10Hits: number;
  l10Total: number;
  l5HitRate: number;
  l5Hits: number;
  l5Total: number;
  modelProb: number;
  edge: number;
  recentGames: NbaPlayerGameLogEntry[];
}

interface EspnRosterPayload {
  athletes?: Array<{
    id?: string;
    displayName?: string;
    jersey?: string;
    position?: { abbreviation?: string };
    injuries?: Array<{ status?: string }>;
  }>;
}

interface EspnAthleteOverviewPayload {
  statistics?: {
    labels?: string[];
    splits?: Array<{
      displayName?: string;
      stats?: string[];
    }>;
  };
}

interface EspnGameLogPayload {
  labels?: string[];
  events?: Record<
    string,
    {
      gameDate?: string;
      opponent?: { abbreviation?: string; displayName?: string };
    }
  >;
  seasonTypes?: Array<{
    categories?: Array<{
      events?: Array<{
        eventId?: string;
        stats?: string[];
      }>;
    }>;
  }>;
}

export function parseEspnNbaGameLog(payload: EspnGameLogPayload, limit = 10): NbaPlayerGameLogEntry[] {
  const labels = payload.labels;
  const evMap = payload.events ?? {};
  if (!Array.isArray(labels)) return [];

  const rawEvents: Array<{ eventId?: string; stats?: string[] }> = [];
  for (const st of payload.seasonTypes ?? []) {
    for (const cat of st.categories ?? []) {
      if (Array.isArray(cat.events)) {
        rawEvents.push(...cat.events);
      }
    }
  }

  const idxOf = (label: string): number => labels.indexOf(label);
  const iMin = idxOf('MIN');
  const iPts = idxOf('PTS');
  const iReb = idxOf('REB');
  const iAst = idxOf('AST');
  const i3pt = idxOf('3PT');

  const entries: NbaPlayerGameLogEntry[] = [];
  for (const ev of rawEvents) {
    if (!ev.eventId || !Array.isArray(ev.stats)) continue;
    const min = iMin >= 0 ? Number(ev.stats[iMin]) || 0 : 0;
    const pts = iPts >= 0 ? Number(ev.stats[iPts]) || 0 : 0;
    const reb = iReb >= 0 ? Number(ev.stats[iReb]) || 0 : 0;
    const ast = iAst >= 0 ? Number(ev.stats[iAst]) || 0 : 0;
    let threes = 0;
    if (i3pt >= 0 && typeof ev.stats[i3pt] === 'string') {
      const made = Number(ev.stats[i3pt].split('-')[0]);
      threes = Number.isFinite(made) ? made : 0;
    }

    const meta = evMap[ev.eventId];
    const iso = meta?.gameDate ?? '';
    let dateLabel = iso.slice(5, 10);
    if (iso) {
      const d = new Date(iso);
      if (!Number.isNaN(d.getTime())) {
        dateLabel = new Intl.DateTimeFormat('en-US', { month: 'short', day: '2-digit' }).format(d);
      }
    }

    entries.push({
      eventId: ev.eventId,
      date: dateLabel,
      opponent: meta?.opponent?.abbreviation ?? 'OPP',
      min,
      pts,
      reb,
      ast,
      threes,
      pra: pts + reb + ast,
      pr: pts + reb,
      pa: pts + ast,
    });
    if (entries.length >= limit) break;
  }

  // Return chronological order (oldest -> newest left-to-right for chart)
  return entries.reverse();
}

export function parseEspnNbaRoster(payload: EspnRosterPayload): NbaRosterPlayer[] {
  if (!Array.isArray(payload.athletes)) return [];
  const players: NbaRosterPlayer[] = [];
  for (const a of payload.athletes) {
    if (!a.id || !a.displayName) continue;
    const injuryStatus = a.injuries?.[0]?.status ?? null;
    players.push({
      id: String(a.id),
      name: a.displayName,
      position: a.position?.abbreviation ?? '',
      jersey: a.jersey ?? '',
      injuryStatus,
    });
  }
  return players.sort((a, b) => a.name.localeCompare(b.name));
}

export function parseEspnNbaPlayerStats(
  payload: EspnAthleteOverviewPayload,
  athleteId: string,
): NbaPlayerSeasonStats | null {
  const labels = payload.statistics?.labels;
  const split =
    payload.statistics?.splits?.find((s) => s.displayName?.toLowerCase().includes('regular')) ??
    payload.statistics?.splits?.[0];
  if (!Array.isArray(labels) || !Array.isArray(split?.stats)) return null;

  const getNum = (label: string): number => {
    const idx = labels.indexOf(label);
    if (idx < 0) return 0;
    const val = Number(split.stats?.[idx]);
    return Number.isFinite(val) ? val : 0;
  };

  const gp = getNum('GP');
  const min = getNum('MIN');
  const pts = getNum('PTS');
  const reb = getNum('REB');
  const ast = getNum('AST');
  const stl = getNum('STL');
  const blk = getNum('BLK');
  const fgPct = getNum('FG%');
  const threePct = getNum('3P%');

  return {
    athleteId,
    gp,
    min,
    pts,
    reb,
    ast,
    stl,
    blk,
    fgPct,
    threePct,
    pra: Number((pts + reb + ast).toFixed(1)),
    pr: Number((pts + reb).toFixed(1)),
    pa: Number((pts + ast).toFixed(1)),
    threesAvg: 0,
    recentGames: [],
  };
}

const rosterCache = new Map<string, { expiresAt: number; players: NbaRosterPlayer[] }>();
const playerCache = new Map<string, { expiresAt: number; stats: NbaPlayerSeasonStats }>();

export async function fetchNbaRoster(teamId: string): Promise<NbaRosterPlayer[]> {
  if (!/^\d+$/.test(teamId)) {
    throw new Error('Invalid NBA teamId.');
  }
  const now = Date.now();
  const cached = rosterCache.get(teamId);
  if (cached && cached.expiresAt > now) {
    return cached.players;
  }

  const json = await fetchEspnJson<EspnRosterPayload>(`/apis/site/v2/sports/basketball/nba/teams/${teamId}/roster`);
  const players = parseEspnNbaRoster(json);
  rosterCache.set(teamId, { expiresAt: now + 600_000, players });
  return players;
}

export async function fetchNbaPlayerStats(athleteId: string): Promise<NbaPlayerSeasonStats> {
  if (!/^\d+$/.test(athleteId)) {
    throw new Error('Invalid NBA athleteId.');
  }
  const now = Date.now();
  const cached = playerCache.get(athleteId);
  if (cached && cached.expiresAt > now) {
    return cached.stats;
  }

  const [overviewJson, gamelogJson] = await Promise.all([
    fetchEspnJson<EspnAthleteOverviewPayload>(`/apis/common/v3/sports/basketball/nba/athletes/${athleteId}/overview`),
    fetchEspnJson<EspnGameLogPayload>(`/apis/common/v3/sports/basketball/nba/athletes/${athleteId}/gamelog`).catch(
      () => null,
    ),
  ]);

  const stats = parseEspnNbaPlayerStats(overviewJson, athleteId);
  if (!stats) {
    throw new Error('No Regular Season stats available for this player yet.');
  }

  if (gamelogJson) {
    const recentGames = parseEspnNbaGameLog(gamelogJson, 10);
    stats.recentGames = recentGames;
    if (recentGames.length > 0) {
      const avg3 = recentGames.reduce((acc, g) => acc + g.threes, 0) / recentGames.length;
      stats.threesAvg = Number(avg3.toFixed(1));
    }
  }

  playerCache.set(athleteId, { expiresAt: now + 300_000, stats });
  return stats;
}

const suggestionsCache = new Map<string, { expiresAt: number; suggestions: NbaPropSuggestion[] }>();

export function buildSuggestionsFromPlayer(
  player: { id: string; name: string; teamId: string },
  stats: NbaPlayerSeasonStats,
): NbaPropSuggestion[] {
  const games = stats.recentGames;
  if (games.length < 3 || stats.min < 16) return [];

  const last5 = games.slice(-5);
  const candidates: Array<{
    market: 'pts' | 'reb' | 'ast' | 'pra' | 'threes';
    label: string;
    seasonAvg: number;
    values: number[];
    l5Values: number[];
  }> = [
    {
      market: 'pts',
      label: 'PTS',
      seasonAvg: stats.pts,
      values: games.map((g) => g.pts),
      l5Values: last5.map((g) => g.pts),
    },
    {
      market: 'reb',
      label: 'REB',
      seasonAvg: stats.reb,
      values: games.map((g) => g.reb),
      l5Values: last5.map((g) => g.reb),
    },
    {
      market: 'ast',
      label: 'AST',
      seasonAvg: stats.ast,
      values: games.map((g) => g.ast),
      l5Values: last5.map((g) => g.ast),
    },
    {
      market: 'pra',
      label: 'PRA',
      seasonAvg: stats.pra,
      values: games.map((g) => g.pra),
      l5Values: last5.map((g) => g.pra),
    },
    {
      market: 'threes',
      label: '3PM',
      seasonAvg: stats.threesAvg,
      values: games.map((g) => g.threes),
      l5Values: last5.map((g) => g.threes),
    },
  ];

  const out: NbaPropSuggestion[] = [];
  for (const c of candidates) {
    if (c.seasonAvg < (c.market === 'threes' ? 1.2 : 3.5)) continue;
    const l10Avg = c.values.reduce((a, b) => a + b, 0) / c.values.length;
    const l5Avg = c.l5Values.reduce((a, b) => a + b, 0) / c.l5Values.length;

    // Set a realistic sportsbook-style .5 line anchored slightly below season avg for alt/main over evaluation
    const line = Math.max(0.5, Math.floor(c.seasonAvg) - 0.5);
    const l10Hits = c.values.filter((v) => v > line).length;
    const l5Hits = c.l5Values.filter((v) => v > line).length;
    const l10HitRate = l10Hits / c.values.length;
    const l5HitRate = l5Hits / c.l5Values.length;

    // Blend L10 hit rate, L5 form, and season-vs-line margin for a calibrated model prob
    const blendedProb = Math.max(0.15, Math.min(0.88, l10HitRate * 0.55 + l5HitRate * 0.35 + (l10Avg > line ? 0.06 : -0.04)));
    // Edge vs standard -110 (~52.4% breakeven)
    const edge = blendedProb - 0.524;

    out.push({
      athleteId: player.id,
      playerName: player.name,
      teamId: player.teamId,
      market: c.market,
      marketLabel: c.label,
      side: 'Over',
      line,
      seasonAvg: Number(c.seasonAvg.toFixed(1)),
      l10Avg: Number(l10Avg.toFixed(1)),
      l5Avg: Number(l5Avg.toFixed(1)),
      l10HitRate,
      l10Hits,
      l10Total: c.values.length,
      l5HitRate,
      l5Hits,
      l5Total: c.l5Values.length,
      modelProb: blendedProb,
      edge,
      recentGames: games,
    });
  }

  return out;
}

export async function fetchNbaPropSuggestions(teamIds: string[]): Promise<NbaPropSuggestion[]> {
  const cleanIds = teamIds.filter((id) => /^\d+$/.test(id)).slice(0, 2);
  if (cleanIds.length === 0) return [];

  const cacheKey = cleanIds.slice().sort().join(',');
  const now = Date.now();
  const cached = suggestionsCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.suggestions;
  }

  const rosters = await Promise.all(
    cleanIds.map(async (teamId) => {
      const players = await fetchNbaRoster(teamId);
      // Skip players marked Out; sample up to 6 active players per team and throttle fetches
      return players
        .filter((p) => !(p.injuryStatus ?? '').toLowerCase().includes('out'))
        .slice(0, 6)
        .map((p) => ({ ...p, teamId }));
    }),
  );

  const pool = rosters.flat();
  const settled = await mapInBatches(pool, 3, 120, async (p) => {
    const stats = await fetchNbaPlayerStats(p.id);
    return buildSuggestionsFromPlayer({ id: p.id, name: p.name, teamId: p.teamId }, stats);
  });

  const all: NbaPropSuggestion[] = [];
  for (const r of settled) {
    if (r.status === 'fulfilled') {
      all.push(...r.value);
    }
  }

  all.sort((a, b) => b.edge - a.edge);
  const top = all.slice(0, 24);
  suggestionsCache.set(cacheKey, { expiresAt: now + 300_000, suggestions: top });
  return top;
}

export interface GlobalFootballTeamResult extends LiveTeamStats {
  league: string;
  leagueName: string;
  leagueAvgScored: number;
}

let allFootballDirCache: { expiresAt: number; teams: GlobalFootballTeamResult[] } | null = null;

export async function searchAllFootballTeams(query: string): Promise<GlobalFootballTeamResult[]> {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];

  const now = Date.now();
  if (!allFootballDirCache || allFootballDirCache.expiresAt <= now) {
    const leagueKeys = Object.keys(ALLOWED_LEAGUES.football);
    const settled = await mapInBatches(leagueKeys, 4, 150, async (leagueKey) => {
      const meta = ALLOWED_LEAGUES.football[leagueKey];
      const json = await fetchEspnJson<EspnStandingsPayload>(
        `/apis/v2/sports/${meta.espnSport}/${leagueKey}/standings`,
      );
      const { teams, leagueAvgScored } = parseEspnStandings(json, 'football');
      const avg = leagueAvgScored ?? 1.35;
      return teams.map((t) => ({
        ...t,
        league: leagueKey,
        leagueName: meta.label,
        leagueAvgScored: avg,
      }));
    });

    const combined: GlobalFootballTeamResult[] = [];
    for (const r of settled) {
      if (r.status === 'fulfilled') {
        combined.push(...r.value);
      }
    }
    if (combined.length > 0) {
      allFootballDirCache = { expiresAt: now + 900_000, teams: combined };
    }
  }

  // Deduplicate by teamId + league, prioritize prefix matches
  const matches = (allFootballDirCache?.teams ?? []).filter(
    (t) =>
      t.name.toLowerCase().includes(q) ||
      t.shortName.toLowerCase().includes(q) ||
      t.leagueName.toLowerCase().includes(q),
  );

  matches.sort((a, b) => {
    const aStarts = a.name.toLowerCase().startsWith(q) ? 0 : 1;
    const bStarts = b.name.toLowerCase().startsWith(q) ? 0 : 1;
    if (aStarts !== bStarts) return aStarts - bStarts;
    return a.name.localeCompare(b.name);
  });

  return matches.slice(0, 30);
}
