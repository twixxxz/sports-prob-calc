import {
  computeBasketballModel,
  computeFootballPoisson,
  computeLiveBasketballModel,
  computeLiveFootballPoisson,
  computeTableTennisModel,
  computeTableTennisSingleSetMarkets,
  estimateFootballLambdas,
  expectedValue,
  kellyStakeFraction,
  noVigProbabilities,
  parseBasketballRemainingMinutes,
} from './math.js';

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
  homeSpread: number | null;
}

export type LiveProviderSource = 'espn' | 'sportapi' | 'api-sports' | 'odds-api' | '1xbet' | 'nba-cdn';

export interface LiveMatchQuickStat {
  label: string;
  home: string;
  away: string;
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
  leagueKey?: string;
  leagueLabel?: string;
  sources?: LiveProviderSource[];
  homeLogo?: string;
  awayLogo?: string;
  homeRecord?: string;
  awayRecord?: string;
  periodScores?: { home: number[]; away: number[] };
  quickStats?: LiveMatchQuickStat[];
  topLeader?: string;
  oneXBetUrl?: string;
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

export const ALLOWED_LEAGUES: Record<
  SportKey,
  Record<string, { espnSport: string; label: string; provider?: 'espn' | 'api-sports' | '1xbet'; apiSportsLeagueId?: number }>
> = {
  football: {
    '1xbet-all': { espnSport: 'soccer', label: '1xBet All Live & Upcoming (Global)', provider: '1xbet' },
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
    '1xbet-all': { espnSport: 'basketball', label: '1xBet All Live & Upcoming (Global)', provider: '1xbet' },
    nba: { espnSport: 'basketball', label: 'NBA' },
    pba: { espnSport: 'basketball', label: 'PBA (Philippines)', provider: 'api-sports', apiSportsLeagueId: 147 },
    kbl: { espnSport: 'basketball', label: 'KBL (Korea)', provider: 'api-sports', apiSportsLeagueId: 65 },
    jbl: { espnSport: 'basketball', label: 'B.League / JBL (Japan)', provider: 'api-sports', apiSportsLeagueId: 52 },
    nbl: { espnSport: 'basketball', label: 'NBL (Australia)' },
    euroleague: { espnSport: 'basketball', label: 'EuroLeague' },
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
        spread?: number;
        homeTeamOdds?: { moneyLine?: number };
        awayTeamOdds?: { moneyLine?: number };
        drawOdds?: { moneyLine?: number };
      }>;
      competitors?: Array<{
        homeAway?: string;
        score?: string;
        linescores?: Array<{ value?: number; displayValue?: string }>;
        records?: Array<{ summary?: string }>;
        leaders?: Array<{
          shortDisplayName?: string;
          name?: string;
          leaders?: Array<{
            displayValue?: string;
            athlete?: { shortName?: string; displayName?: string };
          }>;
        }>;
        team?: {
          id?: string;
          displayName?: string;
          shortDisplayName?: string;
          logo?: string;
          logos?: Array<{ href?: string }>;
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
          homeSpread: typeof rawOdds.spread === 'number' && Number.isFinite(rawOdds.spread) ? rawOdds.spread : null,
        }
      : null;

    const extractLinescores = (c: typeof home): number[] =>
      Array.isArray(c.linescores)
        ? c.linescores
            .map((ls) => (typeof ls.value === 'number' ? ls.value : Number(ls.displayValue ?? NaN)))
            .filter((n) => Number.isFinite(n))
        : [];
    const homePeriods = extractLinescores(home);
    const awayPeriods = extractLinescores(away);
    const periodScores =
      homePeriods.length > 0 || awayPeriods.length > 0
        ? { home: homePeriods, away: awayPeriods }
        : undefined;

    const pickLeaderSummary = (c: typeof home): string | null => {
      const ptsGroup =
        c.leaders?.find((g) => (g.name ?? '').toLowerCase() === 'points') ??
        c.leaders?.[0];
      const top = ptsGroup?.leaders?.[0];
      const athlete = top?.athlete?.shortName || top?.athlete?.displayName;
      if (!athlete || !top?.displayValue) return null;
      const metric = ptsGroup?.shortDisplayName || 'PTS';
      return `${athlete} (${top.displayValue} ${metric})`;
    };
    const leaderParts = [pickLeaderSummary(home), pickLeaderSummary(away)].filter((v): v is string => Boolean(v));
    const topLeader = leaderParts.length > 0 ? leaderParts.join(' • ') : undefined;

    const homeLogo = home.team.logo || home.team.logos?.[0]?.href || undefined;
    const awayLogo = away.team.logo || away.team.logos?.[0]?.href || undefined;
    const homeRecord = home.records?.[0]?.summary || undefined;
    const awayRecord = away.records?.[0]?.summary || undefined;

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
      sources: ['espn'],
      ...(homeLogo ? { homeLogo } : {}),
      ...(awayLogo ? { awayLogo } : {}),
      ...(homeRecord ? { homeRecord } : {}),
      ...(awayRecord ? { awayRecord } : {}),
      ...(periodScores ? { periodScores } : {}),
      ...(topLeader ? { topLeader } : {}),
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

  if (sport === 'football' && leagueMeta.provider === '1xbet') {
    const data = await fetch1xBetFootballLeagueData(forceRefresh);
    cache.set(cacheKey, { expiresAt: now + 25_000, data });
    return data;
  }

  if (sport === 'basketball' && leagueMeta.provider === '1xbet') {
    const data = await fetch1xBetBasketballLeagueData(forceRefresh);
    cache.set(cacheKey, { expiresAt: now + 25_000, data });
    return data;
  }

  if (sport === 'basketball' && leagueMeta.provider === 'api-sports') {
    const data = await fetchAsianBasketballLeagueData(
      league,
      leagueMeta.label,
      leagueMeta.apiSportsLeagueId ?? 0,
    );
    cache.set(cacheKey, { expiresAt: now + CACHE_TTL_MS, data });
    return data;
  }

  const standingsPath = `/apis/v2/sports/${leagueMeta.espnSport}/${league}/standings`;
  const scoreboardPath = `/apis/site/v2/sports/${leagueMeta.espnSport}/${league}/scoreboard`;

  try {
    const [standingsJson, scoreboardJson] = await Promise.all([
      fetchEspnJson<EspnStandingsPayload>(standingsPath),
      fetchEspnJson<EspnScoreboardPayload>(scoreboardPath).catch(() => ({ events: [] }) as EspnScoreboardPayload),
    ]);

    const { teams, leagueAvgScored } = parseEspnStandings(standingsJson, sport);
    const matches = parseEspnScoreboard(scoreboardJson).map((m) => ({
      ...m,
      leagueKey: league,
      leagueLabel: leagueMeta.label,
    }));

    // Attach exact 1xBet PH match deep-links (e.g. /en/line/basketball/13589-nba/<id>-<slug>) for NBA games
    if (sport === 'basketball' && league === 'nba' && matches.length > 0) {
      try {
        const dirItems = await fetchOneXBetSportDirectory('basketball');
        if (dirItems.length > 0) {
          for (const m of matches) {
            const hit = dirItems.find(
              (it) =>
                (teamWordsMatch(m.homeTeamName, it.o1) && teamWordsMatch(m.awayTeamName, it.o2)) ||
                (teamWordsMatch(m.homeTeamName, it.o2) && teamWordsMatch(m.awayTeamName, it.o1)),
            );
            if (hit) {
              m.oneXBetUrl = hit.url;
            }
          }
        }
      } catch {
        // Optional 1xBet link enrichment
      }
    }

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

export function nbaHeadshotUrl(athleteId: string): string {
  return `https://a.espncdn.com/combiner/i?img=/i/headshots/nba/players/full/${encodeURIComponent(athleteId)}.png&w=320&h=232`;
}

export function nbaTeamLogoUrl(teamAbbr: string | undefined): string {
  if (!teamAbbr) return '';
  const slug = teamAbbr.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!slug) return '';
  return `https://a.espncdn.com/combiner/i?img=/i/teamlogos/nba/500/${slug}.png&w=96&h=96`;
}

export interface NbaRosterPlayer {
  id: string;
  name: string;
  position: string;
  jersey: string;
  injuryStatus: string | null;
  headshot: string;
  displayHeight: string;
  age: number | null;
  teamId?: string;
  teamAbbr?: string;
  teamName?: string;
  teamLogo?: string;
}

export interface NbaPlayerSearchResult extends NbaRosterPlayer {
  teamId: string;
  teamAbbr: string;
  teamName: string;
  teamLogo: string;
}

export interface NbaPlayerGameLogEntry {
  eventId: string;
  date: string;
  opponent: string;
  isHome?: boolean;
  min: number;
  pts: number;
  reb: number;
  ast: number;
  threes: number;
  stl: number;
  blk: number;
  to: number;
  pra: number;
  pr: number;
  pa: number;
  ra: number;
  sb: number;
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
  to: number;
  fgPct: number;
  threePct: number;
  pra: number;
  pr: number;
  pa: number;
  ra: number;
  sb: number;
  threesAvg: number;
  recentGames: NbaPlayerGameLogEntry[];
  name?: string;
  position?: string;
  displayHeight?: string;
  age?: number | null;
  headshot?: string;
  teamId?: string;
  teamAbbr?: string;
  teamName?: string;
  teamLogo?: string;
}

export interface NbaPropSuggestion {
  athleteId: string;
  playerName: string;
  teamId: string;
  teamName?: string;
  teamAbbr?: string;
  teamLogo?: string;
  headshot?: string;
  position?: string;
  jersey?: string;
  injuryStatus?: string | null;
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
  fairOdds?: number;
  bookLine?: number | null;
  bookOdds?: number | null;
  ev?: number | null;
  edge: number;
  verdict?: 'STRONG BET' | 'VALUE PROP' | 'SOLID LEAN';
  recentGames: NbaPlayerGameLogEntry[];
}

export interface NbaTeamPropGroup {
  teamId: string;
  teamName: string;
  teamAbbr: string;
  teamLogo: string;
  players: NbaPropSuggestion[];
}

interface EspnRosterPayload {
  team?: {
    id?: string;
    abbreviation?: string;
    displayName?: string;
    logo?: string;
    logos?: Array<{ href?: string }>;
  };
  athletes?: Array<{
    id?: string;
    displayName?: string;
    jersey?: string;
    displayHeight?: string;
    age?: number;
    headshot?: { href?: string };
    position?: { abbreviation?: string };
    injuries?: Array<{ status?: string }>;
  }>;
}

interface EspnAthleteOverviewPayload {
  athlete?: {
    id?: string;
    displayName?: string;
    displayHeight?: string;
    age?: number;
    position?: { abbreviation?: string };
    headshot?: { href?: string };
    team?: {
      id?: string;
      abbreviation?: string;
      displayName?: string;
      logos?: Array<{ href?: string }>;
    };
  };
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
      atVs?: string;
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
  const iStl = idxOf('STL');
  const iBlk = idxOf('BLK');
  const iTo = idxOf('TO');

  const entries: NbaPlayerGameLogEntry[] = [];
  for (const ev of rawEvents) {
    if (!ev.eventId || !Array.isArray(ev.stats)) continue;
    const min = iMin >= 0 ? Number(ev.stats[iMin]) || 0 : 0;
    const pts = iPts >= 0 ? Number(ev.stats[iPts]) || 0 : 0;
    const reb = iReb >= 0 ? Number(ev.stats[iReb]) || 0 : 0;
    const ast = iAst >= 0 ? Number(ev.stats[iAst]) || 0 : 0;
    const stl = iStl >= 0 ? Number(ev.stats[iStl]) || 0 : 0;
    const blk = iBlk >= 0 ? Number(ev.stats[iBlk]) || 0 : 0;
    const to = iTo >= 0 ? Number(ev.stats[iTo]) || 0 : 0;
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
      isHome: meta?.atVs ? meta.atVs.trim() !== '@' : undefined,
      min,
      pts,
      reb,
      ast,
      threes,
      stl,
      blk,
      to,
      pra: pts + reb + ast,
      pr: pts + reb,
      pa: pts + ast,
      ra: reb + ast,
      sb: stl + blk,
    });
    if (entries.length >= limit) break;
  }

  // Return chronological order (oldest -> newest left-to-right for chart)
  return entries.reverse();
}

export function parseEspnNbaRoster(payload: EspnRosterPayload): NbaRosterPlayer[] {
  if (!Array.isArray(payload.athletes)) return [];
  const teamId = payload.team?.id ? String(payload.team.id) : undefined;
  const teamAbbr = payload.team?.abbreviation ?? undefined;
  const teamName = payload.team?.displayName ?? undefined;
  const teamLogo =
    payload.team?.logo || payload.team?.logos?.[0]?.href || (teamAbbr ? nbaTeamLogoUrl(teamAbbr) : undefined);

  const players: NbaRosterPlayer[] = [];
  for (const a of payload.athletes) {
    if (!a.id || !a.displayName) continue;
    const id = String(a.id);
    const injuryStatus = a.injuries?.[0]?.status ?? null;
    players.push({
      id,
      name: a.displayName,
      position: a.position?.abbreviation ?? '',
      jersey: a.jersey ?? '',
      injuryStatus,
      headshot: a.headshot?.href || nbaHeadshotUrl(id),
      displayHeight: a.displayHeight ?? '',
      age: typeof a.age === 'number' && Number.isFinite(a.age) ? a.age : null,
      teamId,
      teamAbbr,
      teamName,
      teamLogo,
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
  const to = getNum('TO');
  const fgPct = getNum('FG%');
  const threePct = getNum('3P%');

  const ath = payload.athlete;
  const teamAbbr = ath?.team?.abbreviation ?? undefined;
  const teamLogo = ath?.team?.logos?.[0]?.href || (teamAbbr ? nbaTeamLogoUrl(teamAbbr) : undefined);

  return {
    athleteId,
    gp,
    min,
    pts,
    reb,
    ast,
    stl,
    blk,
    to,
    fgPct,
    threePct,
    pra: Number((pts + reb + ast).toFixed(1)),
    pr: Number((pts + reb).toFixed(1)),
    pa: Number((pts + ast).toFixed(1)),
    ra: Number((reb + ast).toFixed(1)),
    sb: Number((stl + blk).toFixed(1)),
    threesAvg: 0,
    recentGames: [],
    name: ath?.displayName,
    position: ath?.position?.abbreviation,
    displayHeight: ath?.displayHeight,
    age: typeof ath?.age === 'number' && Number.isFinite(ath.age) ? ath.age : null,
    headshot: ath?.headshot?.href || nbaHeadshotUrl(athleteId),
    teamId: ath?.team?.id ? String(ath.team.id) : undefined,
    teamAbbr,
    teamName: ath?.team?.displayName,
    teamLogo,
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
      if (stats.to === 0) {
        const avgTo = recentGames.reduce((acc, g) => acc + g.to, 0) / recentGames.length;
        stats.to = Number(avgTo.toFixed(1));
      }
    }
  }

  // Enrich vitals from cached NBA directory if overview didn't include athlete profile
  if (!stats.displayHeight || !stats.teamAbbr) {
    const dirMatch = allNbaPlayersCache?.players.find((p) => p.id === athleteId);
    if (dirMatch) {
      stats.name = stats.name || dirMatch.name;
      stats.position = stats.position || dirMatch.position;
      stats.displayHeight = stats.displayHeight || dirMatch.displayHeight;
      stats.age = stats.age ?? dirMatch.age;
      stats.headshot = stats.headshot || dirMatch.headshot;
      stats.teamId = stats.teamId || dirMatch.teamId;
      stats.teamAbbr = stats.teamAbbr || dirMatch.teamAbbr;
      stats.teamName = stats.teamName || dirMatch.teamName;
      stats.teamLogo = stats.teamLogo || dirMatch.teamLogo;
    }
  }

  playerCache.set(athleteId, { expiresAt: now + 300_000, stats });
  return stats;
}

let allNbaPlayersCache: { expiresAt: number; players: NbaPlayerSearchResult[] } | null = null;

export async function searchAllNbaPlayers(query: string): Promise<NbaPlayerSearchResult[]> {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];

  const now = Date.now();
  if (!allNbaPlayersCache || allNbaPlayersCache.expiresAt <= now) {
    const leagueData = await fetchLeagueLiveData('basketball', 'nba');
    const teams = leagueData.teams;
    const settled = await mapInBatches(teams, 6, 80, async (team) => {
      const roster = await fetchNbaRoster(team.id);
      return roster.map((p): NbaPlayerSearchResult => {
        const abbr = p.teamAbbr || team.shortName.slice(0, 3).toUpperCase();
        return {
          ...p,
          teamId: p.teamId || team.id,
          teamAbbr: abbr,
          teamName: p.teamName || team.name,
          teamLogo: p.teamLogo || nbaTeamLogoUrl(abbr),
        };
      });
    });

    const combined: NbaPlayerSearchResult[] = [];
    for (const r of settled) {
      if (r.status === 'fulfilled') {
        combined.push(...r.value);
      }
    }
    if (combined.length > 0) {
      allNbaPlayersCache = { expiresAt: now + 900_000, players: combined };
    }
  }

  const matches = (allNbaPlayersCache?.players ?? []).filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      p.teamName.toLowerCase().includes(q) ||
      p.teamAbbr.toLowerCase().includes(q),
  );

  matches.sort((a, b) => {
    const aName = a.name.toLowerCase();
    const bName = b.name.toLowerCase();
    const aStarts = aName.startsWith(q) ? 0 : aName.split(/\s+/).some((w) => w.startsWith(q)) ? 1 : 2;
    const bStarts = bName.startsWith(q) ? 0 : bName.split(/\s+/).some((w) => w.startsWith(q)) ? 1 : 2;
    if (aStarts !== bStarts) return aStarts - bStarts;
    return a.name.localeCompare(b.name);
  });

  return matches.slice(0, 20);
}

const suggestionsCache = new Map<string, { expiresAt: number; suggestions: NbaPropSuggestion[] }>();

export function buildSuggestionsFromPlayer(
  player: {
    id: string;
    name: string;
    teamId: string;
    teamName?: string;
    teamAbbr?: string;
    teamLogo?: string;
    headshot?: string;
    position?: string;
    jersey?: string;
    injuryStatus?: string | null;
  },
  stats: NbaPlayerSeasonStats,
): NbaPropSuggestion[] {
  const games = stats.recentGames;
  if (games.length < 3 || stats.min < 24) return [];
  if (player.injuryStatus && /\b(out|doubtful|injured|suspended|inactive)\b/i.test(player.injuryStatus)) {
    return [];
  }
  if (stats.pts < 10.5 && stats.pra < 18) return [];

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

    const fairOdds = Number((1 / blendedProb).toFixed(2));
    const verdict: NbaPropSuggestion['verdict'] =
      edge >= 0.12 && l10HitRate >= 0.7 ? 'STRONG BET' : edge >= 0.04 ? 'VALUE PROP' : 'SOLID LEAN';

    out.push({
      athleteId: player.id,
      playerName: player.name,
      teamId: player.teamId,
      teamName: player.teamName ?? stats.teamName,
      teamAbbr: player.teamAbbr ?? stats.teamAbbr,
      teamLogo: player.teamLogo ?? stats.teamLogo,
      headshot: player.headshot ?? stats.headshot ?? nbaHeadshotUrl(player.id),
      position: player.position ?? stats.position,
      jersey: player.jersey,
      injuryStatus: player.injuryStatus ?? null,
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
      fairOdds,
      edge,
      verdict,
      recentGames: games,
    });
  }

  return out;
}

export function groupPropSuggestionsByTeam(
  suggestions: NbaPropSuggestion[],
  teamIds: string[],
  maxPerTeam = 5,
): NbaTeamPropGroup[] {
  const groups: NbaTeamPropGroup[] = [];
  for (const teamId of teamIds) {
    const teamPicks = suggestions
      .filter((s) => s.teamId === teamId)
      .sort((a, b) => b.edge - a.edge || b.l10HitRate - a.l10HitRate);

    const distinctPlayers: NbaPropSuggestion[] = [];
    const seen = new Set<string>();
    for (const pick of teamPicks) {
      if (seen.has(pick.athleteId)) continue;
      seen.add(pick.athleteId);
      distinctPlayers.push(pick);
      if (distinctPlayers.length >= maxPerTeam) break;
    }

    const first = distinctPlayers[0];
    if (distinctPlayers.length > 0) {
      groups.push({
        teamId,
        teamName: first.teamName || `Team ${teamId}`,
        teamAbbr: first.teamAbbr || '',
        teamLogo: first.teamLogo || '',
        players: distinctPlayers,
      });
    }
  }
  return groups;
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
      // Skip players marked Out; scan up to 12 active players per team so we reliably find 3-5 top rotation bets per team
      return players
        .filter((p) => !(p.injuryStatus ?? '').toLowerCase().includes('out'))
        .slice(0, 12)
        .map((p) => ({ ...p, teamId }));
    }),
  );

  const pool = rosters.flat();
  const settled = await mapInBatches(pool, 6, 60, async (p) => {
    const stats = await fetchNbaPlayerStats(p.id);
    return buildSuggestionsFromPlayer(
      {
        id: p.id,
        name: p.name,
        teamId: p.teamId,
        teamName: p.teamName,
        teamAbbr: p.teamAbbr,
        teamLogo: p.teamLogo,
        headshot: p.headshot,
        position: p.position,
        jersey: p.jersey,
        injuryStatus: p.injuryStatus,
      },
      stats,
    );
  });

  const all: NbaPropSuggestion[] = [];
  for (const r of settled) {
    if (r.status === 'fulfilled') {
      all.push(...r.value);
    }
  }

  // If 1xBet has active player prop markets posted for this NBA matchup, filter strictly to those listed players
  // and attach real 1xBet lines + decimal odds + EV% when available
  let filtered = all;
  try {
    const teamNames = Array.from(new Set(all.map((s) => s.teamName).filter((n): n is string => Boolean(n))));
    if (teamNames.length > 0) {
      const oneXData = await fetchOneXBetNbaPropData(teamNames);
      if (oneXData.names.size >= 3) {
        const matched = all.filter((s) => matchesOneXBetPropPlayerName(s.playerName, oneXData.names));
        if (matched.length >= 3) {
          filtered = matched;
        }
      }
      if (oneXData.linesByPlayer.size > 0) {
        for (const s of filtered) {
          const plLines = findOneXBetPlayerLines(s.playerName, oneXData.linesByPlayer);
          const matchLine = plLines?.find((l) => l.market === s.market);
          if (matchLine) {
            const bookOdds = s.side === 'Over' ? matchLine.overOdds : matchLine.underOdds;
            if (bookOdds && bookOdds > 1.01) {
              s.bookLine = matchLine.line;
              s.bookOdds = bookOdds;
              s.ev = expectedValue(s.modelProb, bookOdds);
            }
          }
        }
      }
    }
  } catch {
    // Fall back to starter-tier rotation filter cleanly
  }

  filtered.sort((a, b) => {
    const aEv = a.ev ?? -1;
    const bEv = b.ev ?? -1;
    if ((aEv > 0) !== (bEv > 0)) return aEv > 0 ? -1 : 1;
    return b.edge - a.edge || b.l10HitRate - a.l10HitRate;
  });
  const top = filtered.slice(0, 48);
  suggestionsCache.set(cacheKey, { expiresAt: now + 300_000, suggestions: top });
  return top;
}

interface OneXBetNbaPropLine {
  market: 'pts' | 'reb' | 'ast' | 'threes' | 'pra';
  line: number;
  overOdds: number | null;
  underOdds: number | null;
}

interface OneXBetNbaPropCacheEntry {
  expiresAt: number;
  names: Set<string>;
  linesByPlayer: Map<string, OneXBetNbaPropLine[]>;
}

const oneXBetNbaPropPlayersCache = new Map<string, OneXBetNbaPropCacheEntry>();

function normalizePropNameToken(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(jr|sr|ii|iii|iv)\b/g, '')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesOneXBetPropPlayerName(playerName: string, listedTokens: Set<string>): boolean {
  const norm = normalizePropNameToken(playerName);
  if (!norm) return false;
  if (listedTokens.has(norm)) return true;
  const parts = norm.split(' ');
  const last = parts[parts.length - 1] ?? '';
  if (last.length >= 4 && listedTokens.has(last)) return true;
  for (const token of listedTokens) {
    if (token.includes(norm) || (last.length >= 4 && token.split(' ').includes(last))) {
      return true;
    }
  }
  return false;
}

function findOneXBetPlayerLines(
  playerName: string,
  linesByPlayer: Map<string, OneXBetNbaPropLine[]>,
): OneXBetNbaPropLine[] | undefined {
  const norm = normalizePropNameToken(playerName);
  if (!norm) return undefined;
  const direct = linesByPlayer.get(norm);
  if (direct) return direct;
  const parts = norm.split(' ');
  const last = parts[parts.length - 1] ?? '';
  if (last.length >= 4) {
    for (const [k, v] of linesByPlayer.entries()) {
      if (k.split(' ').includes(last)) return v;
    }
  }
  return undefined;
}

function detectOneXBetNbaPropMarket(title: string): 'pts' | 'reb' | 'ast' | 'threes' | 'pra' | null {
  const t = title.toLowerCase();
  if (/points\s*\+\s*rebounds\s*\+\s*assists|\bpra\b/.test(t)) return 'pra';
  if (/3-point|three.?point|3pt|3pm/.test(t)) return 'threes';
  if (/rebound/.test(t)) return 'reb';
  if (/assist/.test(t)) return 'ast';
  if (/point/.test(t)) return 'pts';
  return null;
}

async function fetchOneXBetNbaPropData(teamNames: string[]): Promise<{
  names: Set<string>;
  linesByPlayer: Map<string, OneXBetNbaPropLine[]>;
}> {
  const names = new Set<string>();
  const linesByPlayer = new Map<string, OneXBetNbaPropLine[]>();
  const dirItems = await fetchOneXBetSportDirectory('basketball');
  if (dirItems.length === 0) return { names, linesByPlayer };

  const hit = dirItems.find((it) => {
    const matchesCount = teamNames.filter(
      (tn) => teamWordsMatch(tn, it.o1) || teamWordsMatch(tn, it.o2),
    ).length;
    return teamNames.length >= 2 ? matchesCount >= 2 : matchesCount >= 1;
  });
  if (!hit) return { names, linesByPlayer };

  const urlMatch = hit.url.match(/\/(live|line)\/basketball\/[^/]+\/(\d+)-/i);
  if (!urlMatch) return { names, linesByPlayer };
  const feedType = urlMatch[1].toLowerCase() === 'live' ? 'LiveFeed' : 'LineFeed';
  const eventId = urlMatch[2];
  const cacheKey = `${feedType}:${eventId}`;
  const now = Date.now();
  const cached = oneXBetNbaPropPlayersCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return { names: cached.names, linesByPlayer: cached.linesByPlayer };
  }

  const customBase = process.env.ONEXBET_BASE_URL?.trim().replace(/\/+$/, '');
  const hosts = customBase ? [customBase, ...ONEXBET_MIRRORS] : [...ONEXBET_MIRRORS];

  for (const host of hosts) {
    try {
      const res = await fetch(
        `${host}/${feedType}/GetGameZip?id=${eventId}&lng=en&isSubGames=true&GroupEvents=true`,
        {
          headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(4500),
        },
      );
      if (!res.ok) continue;
      const json = (await res.json()) as {
        Value?: {
          GE?: Array<{ E?: Array<Array<{ PL?: { N?: string }; C?: number; P?: number; T?: number }>> }>;
          SG?: Array<{
            PN?: string;
            TG?: string;
            GE?: Array<{ E?: Array<Array<{ PL?: { N?: string }; C?: number; P?: number; T?: number }>> }>;
          }>;
        };
      };
      const collectGe = (
        geList?: Array<{ E?: Array<Array<{ PL?: { N?: string }; C?: number; P?: number; T?: number }>> }>,
        marketHint: 'pts' | 'reb' | 'ast' | 'threes' | 'pra' | null = null,
      ): void => {
        for (const grp of geList ?? []) {
          for (const row of grp.E ?? []) {
            for (const item of row ?? []) {
              const plName = item?.PL?.N?.trim();
              if (!plName || plName.length < 3) continue;
              const tok = normalizePropNameToken(plName);
              if (!tok) continue;
              names.add(tok);
              const parts = tok.split(' ');
              const last = parts[parts.length - 1];
              if (last && last.length >= 4) names.add(last);

              if (marketHint && typeof item.P === 'number' && typeof item.C === 'number' && item.C > 1.01) {
                const list = linesByPlayer.get(tok) ?? [];
                let existing = list.find((x) => x.market === marketHint && Math.abs(x.line - item.P!) < 0.01);
                if (!existing) {
                  existing = { market: marketHint, line: item.P, overOdds: null, underOdds: null };
                  list.push(existing);
                  linesByPlayer.set(tok, list);
                }
                if (item.T === 9) existing.overOdds = item.C;
                else if (item.T === 10) existing.underOdds = item.C;
              }
            }
          }
        }
      };
      collectGe(json.Value?.GE, null);
      for (const sg of json.Value?.SG ?? []) {
        const hint = detectOneXBetNbaPropMarket(`${sg.PN ?? ''} ${sg.TG ?? ''}`);
        collectGe(sg.GE, hint);
      }
      if (names.size > 0) {
        oneXBetNbaPropPlayersCache.set(cacheKey, { expiresAt: now + 60_000, names, linesByPlayer });
        return { names, linesByPlayer };
      }
    } catch {
      // Try next mirror
    }
  }
  return { names, linesByPlayer };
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
    const leagueKeys = Object.keys(ALLOWED_LEAGUES.football).filter(
      (k) => !ALLOWED_LEAGUES.football[k].provider || ALLOWED_LEAGUES.football[k].provider === 'espn',
    );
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

  // Also include live & upcoming 1xBet Global Football teams so international clubs are always searchable
  const oneXTeams: GlobalFootballTeamResult[] = [];
  try {
    const oneXData = await fetchLeagueLiveData('football', '1xbet-all', false);
    const avg = oneXData.leagueAvgScored ?? 1.35;
    for (const t of oneXData.teams) {
      oneXTeams.push({
        ...t,
        league: '1xbet-all',
        leagueName: t.record && t.record !== '1xBet' ? `1xBet • ${t.record}` : '1xBet Global Football',
        leagueAvgScored: avg,
      });
    }
  } catch {
    // Non-critical: ESPN directory still works
  }

  // Deduplicate by normalized team name + league, prioritize prefix matches
  const seenKey = new Set<string>();
  const combinedPool: GlobalFootballTeamResult[] = [];
  for (const t of [...(allFootballDirCache?.teams ?? []), ...oneXTeams]) {
    const key = `${t.name.toLowerCase().replace(/[^a-z0-9]/g, '')}:${t.league}`;
    if (seenKey.has(key)) continue;
    seenKey.add(key);
    combinedPool.push(t);
  }

  const matches = combinedPool.filter(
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

export interface SportBetSuggestion {
  id: string;
  sport: SportKey;
  league: string;
  leagueName: string;
  matchId: string;
  homeTeamId: string;
  homeTeamName: string;
  awayTeamId: string;
  awayTeamName: string;
  homeScore: string;
  awayScore: string;
  state: 'pre' | 'in';
  statusText: string;
  liveMinute: number | null;
  pickLabel: string;
  marketGroup: string;
  modelProb: number;
  fairOdds: number;
  bookOdds: number | null;
  ev: number | null;
  edge: number;
  verdict: 'LIVE VALUE' | 'VALUE BET' | 'STRONG LEAN';
  summary: string;
  spreadLine?: number | null;
  totalLine?: number | null;
}

const TOP_FOOTBALL_SCAN_LEAGUES = [
  '1xbet-all',
  'eng.1',
  'esp.1',
  'ita.1',
  'ger.1',
  'fra.1',
  'uefa.champions',
  'uefa.europa',
  'uefa.europa.conf',
  'eng.2',
  'ned.1',
  'por.1',
  'usa.1',
  'bra.1',
  'ksa.1',
] as const;

const TOP_BASKETBALL_SCAN_LEAGUES = [
  '1xbet-all',
  'nba',
  'pba',
  'kbl',
  'jbl',
  'nbl',
  'euroleague',
  'wnba',
  'mens-college-basketball',
  'womens-college-basketball',
  'nba-development',
  'fiba',
] as const;

export function buildFootballMatchSuggestions(data: LeagueLiveResponse): SportBetSuggestion[] {
  const teamMap = new Map<string, LiveTeamStats>();
  for (const t of data.teams) {
    teamMap.set(t.id, t);
  }
  const leagueAvg = data.leagueAvgScored ?? 1.35;
  const out: SportBetSuggestion[] = [];

  for (const m of data.matches) {
    if (m.state === 'post') continue;
    const home = teamMap.get(m.homeTeamId);
    const away = teamMap.get(m.awayTeamId);
    if (!home || !away) continue;

    const est = estimateFootballLambdas({
      homeScored: home.avgScored,
      homeConceded: home.avgAllowed,
      awayScored: away.avgScored,
      awayConceded: away.avgAllowed,
      leagueAvgGoals: leagueAvg,
    });

    const isLive = m.state === 'in';
    const curHome = Number(m.homeScore) || 0;
    const curAway = Number(m.awayScore) || 0;
    const minute = m.liveMinute ?? 0;

    const model = isLive
      ? computeLiveFootballPoisson(est.lambdaHome, est.lambdaAway, curHome, curAway, minute)
      : computeFootballPoisson(est.lambdaHome, est.lambdaAway);

    const candidates: Array<{
      pickLabel: string;
      marketGroup: string;
      prob: number;
      bookOdds: number | null;
    }> = [
      { pickLabel: `${home.shortName} Win (1)`, marketGroup: '1X2', prob: model.homeWin, bookOdds: m.odds?.homeDecimal ?? null },
      { pickLabel: 'Draw (X)', marketGroup: '1X2', prob: model.draw, bookOdds: m.odds?.drawDecimal ?? null },
      { pickLabel: `${away.shortName} Win (2)`, marketGroup: '1X2', prob: model.awayWin, bookOdds: m.odds?.awayDecimal ?? null },
      { pickLabel: 'Over 2.5 Goals', marketGroup: 'Totals', prob: model.over25, bookOdds: null },
      { pickLabel: 'Under 2.5 Goals', marketGroup: 'Totals', prob: model.under25, bookOdds: null },
      { pickLabel: 'BTTS Yes', marketGroup: 'BTTS', prob: model.bttsYes, bookOdds: null },
      { pickLabel: 'BTTS No', marketGroup: 'BTTS', prob: model.bttsNo, bookOdds: null },
      { pickLabel: `${home.shortName} or Draw (1X)`, marketGroup: 'Double Chance', prob: Math.min(0.98, model.homeWin + model.draw), bookOdds: null },
      { pickLabel: `${away.shortName} or Draw (X2)`, marketGroup: 'Double Chance', prob: Math.min(0.98, model.awayWin + model.draw), bookOdds: null },
    ];

    // Score each candidate: prioritize real +EV when live/book odds exist, otherwise strongest model conviction
    let best: {
      pickLabel: string;
      marketGroup: string;
      prob: number;
      bookOdds: number | null;
      ev: number | null;
      edge: number;
      score: number;
    } | null = null;

    for (const c of candidates) {
      if (c.prob < 0.28 || c.prob > 0.94) continue;
      const ev = c.bookOdds && c.bookOdds > 1.01 ? expectedValue(c.prob, c.bookOdds) : null;
      // Only prefer 1X/X2 when no +EV 1X2 exists and prob is high (>= 72%)
      if (c.marketGroup === 'Double Chance' && c.prob < 0.72) continue;

      const edge = ev !== null ? ev : c.prob - 0.55;
      // Boost genuine +EV bets over raw probability leans
      const score = ev !== null && ev > 0.02 ? 1.0 + ev * 2.5 + (isLive ? 0.18 : 0) : c.prob + (isLive ? 0.08 : 0);

      if (!best || score > best.score) {
        best = {
          pickLabel: c.pickLabel,
          marketGroup: c.marketGroup,
          prob: c.prob,
          bookOdds: c.bookOdds,
          ev,
          edge,
          score,
        };
      }
    }

    if (!best) continue;
    const verdict: SportBetSuggestion['verdict'] =
      isLive && ((best.ev !== null && best.ev > 0.02) || best.prob >= 0.62)
        ? 'LIVE VALUE'
        : best.ev !== null && best.ev > 0.02
          ? 'VALUE BET'
          : 'STRONG LEAN';

    const expTotal = (est.lambdaHome + est.lambdaAway).toFixed(2);
    const liveNote = isLive ? `Live ${m.statusText} (${curHome}–${curAway}) • ` : '';
    const summary = `${liveNote}xG ${est.lambdaHome.toFixed(2)}–${est.lambdaAway.toFixed(2)} (Total ${expTotal}) • ${home.shortName} (${home.record}) vs ${away.shortName} (${away.record})`;

    out.push({
      id: `${data.league}-${m.id}-${best.marketGroup}`,
      sport: 'football',
      league: data.league,
      leagueName: data.leagueName,
      matchId: m.id,
      homeTeamId: m.homeTeamId,
      homeTeamName: m.homeTeamName,
      awayTeamId: m.awayTeamId,
      awayTeamName: m.awayTeamName,
      homeScore: m.homeScore,
      awayScore: m.awayScore,
      state: isLive ? 'in' : 'pre',
      statusText: m.statusText,
      liveMinute: m.liveMinute,
      pickLabel: best.pickLabel,
      marketGroup: best.marketGroup,
      modelProb: best.prob,
      fairOdds: Number((1 / best.prob).toFixed(2)),
      bookOdds: best.bookOdds,
      ev: best.ev,
      edge: best.edge,
      verdict,
      summary,
    });
  }

  return out;
}

export function buildBasketballMatchSuggestions(data: LeagueLiveResponse): SportBetSuggestion[] {
  const teamMap = new Map<string, LiveTeamStats>();
  for (const t of data.teams) {
    teamMap.set(t.id, t);
  }
  const out: SportBetSuggestion[] = [];

  for (const m of data.matches) {
    if (m.state === 'post') continue;
    const home = teamMap.get(m.homeTeamId);
    const away = teamMap.get(m.awayTeamId);
    if (!home || !away) continue;

    const isLive = m.state === 'in';
    const parsedClock = parseBasketballRemainingMinutes(m.statusText, m.state, data.league);
    const curHome = Number.parseInt(m.homeScore, 10) || 0;
    const curAway = Number.parseInt(m.awayScore, 10) || 0;

    const base = isLive
      ? computeLiveBasketballModel({
          homeScored: home.avgScored,
          homeAllowed: home.avgAllowed,
          awayScored: away.avgScored,
          awayAllowed: away.avgAllowed,
          homeCourtAdvantage: 3.0,
          marginStdDev: 11.5,
          totalStdDev: 18.0,
          homeSpreadLine: 0,
          totalPointsLine: 225.5,
          currentHomeScore: curHome,
          currentAwayScore: curAway,
          remainingMinutes: parsedClock.remainingMinutes,
          totalMinutes: parsedClock.totalMinutes,
          isLive: true,
        })
      : computeBasketballModel({
          homeScored: home.avgScored,
          homeAllowed: home.avgAllowed,
          awayScored: away.avgScored,
          awayAllowed: away.avgAllowed,
          homeCourtAdvantage: 3.0,
          marginStdDev: 11.5,
          totalStdDev: 18.0,
          homeSpreadLine: 0,
          totalPointsLine: 225.5,
        });

    const spreadLine = m.odds?.homeSpread ?? -(Math.round(base.expectedMargin * 2) / 2);
    const totalLine = m.odds?.overUnderLine ?? Math.round(base.expectedTotal) + 0.5;

    const model = isLive
      ? computeLiveBasketballModel({
          homeScored: home.avgScored,
          homeAllowed: home.avgAllowed,
          awayScored: away.avgScored,
          awayAllowed: away.avgAllowed,
          homeCourtAdvantage: 3.0,
          marginStdDev: 11.5,
          totalStdDev: 18.0,
          homeSpreadLine: spreadLine,
          totalPointsLine: totalLine,
          currentHomeScore: curHome,
          currentAwayScore: curAway,
          remainingMinutes: parsedClock.remainingMinutes,
          totalMinutes: parsedClock.totalMinutes,
          isLive: true,
        })
      : computeBasketballModel({
          homeScored: home.avgScored,
          homeAllowed: home.avgAllowed,
          awayScored: away.avgScored,
          awayAllowed: away.avgAllowed,
          homeCourtAdvantage: 3.0,
          marginStdDev: 11.5,
          totalStdDev: 18.0,
          homeSpreadLine: spreadLine,
          totalPointsLine: totalLine,
        });

    const homeSpLabel = spreadLine >= 0 ? `+${spreadLine}` : `${spreadLine}`;
    const awaySpVal = -spreadLine;
    const awaySpLabel = awaySpVal >= 0 ? `+${awaySpVal}` : `${awaySpVal}`;

    const candidates: Array<{
      pickLabel: string;
      marketGroup: string;
      prob: number;
      bookOdds: number | null;
    }> = [
      { pickLabel: `${home.shortName} ML`, marketGroup: 'Moneyline', prob: model.homeWin, bookOdds: m.odds?.homeDecimal ?? null },
      { pickLabel: `${away.shortName} ML`, marketGroup: 'Moneyline', prob: model.awayWin, bookOdds: m.odds?.awayDecimal ?? null },
      { pickLabel: `${home.shortName} ${homeSpLabel}`, marketGroup: 'Spread', prob: model.homeSpreadCover, bookOdds: m.odds?.homeSpread !== null && m.odds?.homeSpread !== undefined ? 1.91 : null },
      { pickLabel: `${away.shortName} ${awaySpLabel}`, marketGroup: 'Spread', prob: model.awaySpreadCover, bookOdds: m.odds?.homeSpread !== null && m.odds?.homeSpread !== undefined ? 1.91 : null },
      { pickLabel: `Over ${totalLine} Pts`, marketGroup: 'Total', prob: model.overTotal, bookOdds: m.odds?.overUnderLine ? 1.91 : null },
      { pickLabel: `Under ${totalLine} Pts`, marketGroup: 'Total', prob: model.underTotal, bookOdds: m.odds?.overUnderLine ? 1.91 : null },
    ];

    let best: {
      pickLabel: string;
      marketGroup: string;
      prob: number;
      bookOdds: number | null;
      ev: number | null;
      edge: number;
      score: number;
    } | null = null;

    for (const c of candidates) {
      if (c.prob < 0.35 || c.prob > 0.94) continue;
      const ev = c.bookOdds && c.bookOdds > 1.01 ? expectedValue(c.prob, c.bookOdds) : null;
      const edge = ev !== null ? ev : c.prob - 0.524;
      const score = ev !== null && ev > 0.02 ? 1.0 + ev * 2.5 + (isLive ? 0.18 : 0) : c.prob + (isLive ? 0.08 : 0);
      if (!best || score > best.score) {
        best = {
          pickLabel: c.pickLabel,
          marketGroup: c.marketGroup,
          prob: c.prob,
          bookOdds: c.bookOdds,
          ev,
          edge,
          score,
        };
      }
    }

    if (!best) continue;
    const verdict: SportBetSuggestion['verdict'] =
      isLive && ((best.ev !== null && best.ev > 0.02) || best.prob >= 0.6)
        ? 'LIVE VALUE'
        : best.ev !== null && best.ev > 0.02
          ? 'VALUE BET'
          : 'STRONG LEAN';

    const liveNote = isLive ? `Live ${m.statusText} (${m.awayScore}–${m.homeScore}) • ` : '';
    const summary = `${liveNote}Proj ${model.expectedAwayPoints.toFixed(1)}–${model.expectedHomePoints.toFixed(1)} (Total ${model.expectedTotal.toFixed(1)}) • ${away.shortName} (${away.record}) @ ${home.shortName} (${home.record})`;

    out.push({
      id: `${data.league}-${m.id}-${best.marketGroup}`,
      sport: 'basketball',
      league: data.league,
      leagueName: data.leagueName,
      matchId: m.id,
      homeTeamId: m.homeTeamId,
      homeTeamName: m.homeTeamName,
      awayTeamId: m.awayTeamId,
      awayTeamName: m.awayTeamName,
      homeScore: m.homeScore,
      awayScore: m.awayScore,
      state: isLive ? 'in' : 'pre',
      statusText: m.statusText,
      liveMinute: m.liveMinute,
      pickLabel: best.pickLabel,
      marketGroup: best.marketGroup,
      modelProb: best.prob,
      fairOdds: Number((1 / best.prob).toFixed(2)),
      bookOdds: best.bookOdds,
      ev: best.ev,
      edge: best.edge,
      verdict,
      summary,
      spreadLine,
      totalLine,
    });
  }

  return out;
}

export interface BasketballSafeAltPick {
  id: string;
  league: string;
  leagueName: string;
  matchId: string;
  homeTeamId: string;
  homeTeamName: string;
  awayTeamId: string;
  awayTeamName: string;
  homeScore: string;
  awayScore: string;
  state: 'pre' | 'in';
  statusText: string;
  category: 'spread' | 'total';
  strategyTag: 'FAV ALT BUY-DOWN' | 'DOG +CUSHION' | 'SAFE ALT OVER' | 'SAFE ALT UNDER' | 'COLD Q1 LIVE OVER';
  pickLabel: string;
  altLine: number;
  modelProb: number;
  fairOdds: number;
  targetMinOdds: number;
  expectedHome: number;
  expectedAway: number;
  expectedTotal: number;
  summary: string;
}

export function buildBasketballSafeAltPicks(data: LeagueLiveResponse): BasketballSafeAltPick[] {
  const teamMap = new Map(data.teams.map((t) => [t.id, t]));
  const out: BasketballSafeAltPick[] = [];
  const totalGameMinutes = data.league === 'nba' || data.league === 'pba' ? 48 : 40;

  for (const m of data.matches) {
    if (m.state === 'post') continue;
    const home = teamMap.get(m.homeTeamId);
    const away = teamMap.get(m.awayTeamId);
    if (!home || !away) continue;

    const isLive = m.state === 'in';
    const curHome = isLive ? Number(m.homeScore) || 0 : 0;
    const curAway = isLive ? Number(m.awayScore) || 0 : 0;
    const parsedRem = isLive ? parseBasketballRemainingMinutes(m.statusText, m.state, data.league) : null;
    const remMin = isLive ? (parsedRem?.remainingMinutes ?? totalGameMinutes * 0.5) : totalGameMinutes;
    const isEarlyGame = isLive && remMin >= totalGameMinutes * 0.52;

    const evalAt = (spLine: number, totLine: number) =>
      isLive
        ? computeLiveBasketballModel({
            homeScored: home.avgScored,
            homeAllowed: home.avgAllowed,
            awayScored: away.avgScored,
            awayAllowed: away.avgAllowed,
            homeCourtAdvantage: 3.0,
            homeSpreadLine: spLine,
            totalPointsLine: totLine,
            marginStdDev: 11.5,
            totalStdDev: 18.0,
            currentHomeScore: curHome,
            currentAwayScore: curAway,
            remainingMinutes: remMin,
            totalMinutes: parsedRem?.totalMinutes ?? totalGameMinutes,
            isLive: true,
          })
        : computeBasketballModel({
            homeScored: home.avgScored,
            homeAllowed: home.avgAllowed,
            awayScored: away.avgScored,
            awayAllowed: away.avgAllowed,
            homeCourtAdvantage: 3.0,
            homeSpreadLine: spLine,
            totalPointsLine: totLine,
            marginStdDev: 11.5,
            totalStdDev: 18.0,
          });

    const base = evalAt(0, Math.round(home.avgScored + away.avgScored) + 0.5);
    const expMargin = base.expectedHomePoints - base.expectedAwayPoints; // positive = Home fav
    const expTotal = base.expectedTotal;
    const favIsHome = expMargin >= 0;
    const favName = favIsHome ? home.shortName : away.shortName;
    const dogName = favIsHome ? away.shortName : home.shortName;
    const absMargin = Math.abs(expMargin);

    // 1) SAFE ALT SPREAD (target 68%–77% hit rate, sweet spot 73% -> Fair ~1.37)
    const spreadCands: Array<{
      strategyTag: 'FAV ALT BUY-DOWN' | 'DOG +CUSHION';
      pickLabel: string;
      altLine: number;
      prob: number;
    }> = [];

    if (absMargin >= 4.5) {
      // Favorite Alt Buy-Down: dynamically buy 5–9 pts of safety off projected margin + key lines
      const favLineSet = new Set<number>([-4.5, -3.5, -2.5, -1.5, 1.5]);
      for (const cushion of [5, 6, 7, 8, 9]) {
        favLineSet.add(Math.floor(-absMargin + cushion) + 0.5);
      }
      for (const favAlt of favLineSet) {
        const homeSp = favIsHome ? favAlt : -favAlt;
        const r = evalAt(homeSp, expTotal);
        const prob = favIsHome ? r.homeSpreadCover : r.awaySpreadCover;
        if (prob >= 0.68 && prob <= 0.78) {
          const lbl = favAlt >= 0 ? `+${favAlt}` : `${favAlt}`;
          spreadCands.push({
            strategyTag: 'FAV ALT BUY-DOWN',
            pickLabel: `${favName} ${lbl} (Alt Spread)`,
            altLine: homeSp,
            prob,
          });
        }
      }
    }

    // Underdog Cushion (+6.5, +8.5, +10.5, +12.5)
    for (const dogAlt of [6.5, 8.5, 10.5, 12.5]) {
      const homeSp = favIsHome ? -dogAlt : dogAlt;
      const r = evalAt(homeSp, expTotal);
      const prob = favIsHome ? r.awaySpreadCover : r.homeSpreadCover;
      if (prob >= 0.68 && prob <= 0.77) {
        spreadCands.push({
          strategyTag: 'DOG +CUSHION',
          pickLabel: `${dogName} +${dogAlt} (Alt Cushion)`,
          altLine: homeSp,
          prob,
        });
      }
    }

    spreadCands.sort((a, b) => Math.abs(a.prob - 0.73) - Math.abs(b.prob - 0.73));
    const bestSpread = spreadCands[0] ?? null;

    if (bestSpread) {
      const fairOdds = Number((1 / bestSpread.prob).toFixed(2));
      const targetMinOdds = Number((fairOdds * 1.03).toFixed(2));
      const liveNote = isLive ? `Live ${m.statusText} (${m.awayScore}–${m.homeScore}) • ` : '';
      out.push({
        id: `bb-safe-sp-${data.league}-${m.id}`,
        league: data.league,
        leagueName: data.leagueName,
        matchId: m.id,
        homeTeamId: m.homeTeamId,
        homeTeamName: m.homeTeamName,
        awayTeamId: m.awayTeamId,
        awayTeamName: m.awayTeamName,
        homeScore: m.homeScore,
        awayScore: m.awayScore,
        state: isLive ? 'in' : 'pre',
        statusText: m.statusText,
        category: 'spread',
        strategyTag: bestSpread.strategyTag,
        pickLabel: bestSpread.pickLabel,
        altLine: bestSpread.altLine,
        modelProb: bestSpread.prob,
        fairOdds,
        targetMinOdds,
        expectedHome: Number(base.expectedHomePoints.toFixed(1)),
        expectedAway: Number(base.expectedAwayPoints.toFixed(1)),
        expectedTotal: Number(expTotal.toFixed(1)),
        summary: `${liveNote}Proj ${base.expectedAwayPoints.toFixed(1)}–${base.expectedHomePoints.toFixed(1)} • Take at ≥${targetMinOdds.toFixed(2)} for +EV`,
      });
    }

    // 2) SAFE ALT TOTAL (buy 6–10 pts cushion off main/projected total; target 68%–77%)
    const mainTot = m.odds?.overUnderLine ?? Math.round(expTotal) + 0.5;
    const isColdQ1 =
      isEarlyGame && curHome + curAway < mainTot * (1 - remMin / totalGameMinutes) - 6;

    const totCands: Array<{
      strategyTag: 'SAFE ALT OVER' | 'SAFE ALT UNDER' | 'COLD Q1 LIVE OVER';
      pickLabel: string;
      altLine: number;
      prob: number;
    }> = [];

    for (const offset of [-10, -8, -6]) {
      const line = Math.floor(mainTot + offset) + 0.5;
      if (line < 80) continue;
      const r = evalAt(0, line);
      if (r.overTotal >= 0.68 && r.overTotal <= 0.77) {
        totCands.push({
          strategyTag: isColdQ1 ? 'COLD Q1 LIVE OVER' : 'SAFE ALT OVER',
          pickLabel: `Alt Over ${line} Pts`,
          altLine: line,
          prob: r.overTotal,
        });
      }
    }
    for (const offset of [6, 8, 10]) {
      const line = Math.floor(mainTot + offset) + 0.5;
      const r = evalAt(0, line);
      if (r.underTotal >= 0.68 && r.underTotal <= 0.77) {
        totCands.push({
          strategyTag: 'SAFE ALT UNDER',
          pickLabel: `Alt Under ${line} Pts`,
          altLine: line,
          prob: r.underTotal,
        });
      }
    }

    totCands.sort((a, b) => {
      const aCold = a.strategyTag === 'COLD Q1 LIVE OVER' ? 0 : 1;
      const bCold = b.strategyTag === 'COLD Q1 LIVE OVER' ? 0 : 1;
      if (aCold !== bCold) return aCold - bCold;
      return Math.abs(a.prob - 0.725) - Math.abs(b.prob - 0.725);
    });
    const bestTot = totCands[0] ?? null;

    if (bestTot) {
      const fairOdds = Number((1 / bestTot.prob).toFixed(2));
      const targetMinOdds = Number((fairOdds * 1.03).toFixed(2));
      const liveNote = isLive ? `Live ${m.statusText} (${m.awayScore}–${m.homeScore}) • ` : '';
      out.push({
        id: `bb-safe-tot-${data.league}-${m.id}`,
        league: data.league,
        leagueName: data.leagueName,
        matchId: m.id,
        homeTeamId: m.homeTeamId,
        homeTeamName: m.homeTeamName,
        awayTeamId: m.awayTeamId,
        awayTeamName: m.awayTeamName,
        homeScore: m.homeScore,
        awayScore: m.awayScore,
        state: isLive ? 'in' : 'pre',
        statusText: m.statusText,
        category: 'total',
        strategyTag: bestTot.strategyTag,
        pickLabel: bestTot.pickLabel,
        altLine: bestTot.altLine,
        modelProb: bestTot.prob,
        fairOdds,
        targetMinOdds,
        expectedHome: Number(base.expectedHomePoints.toFixed(1)),
        expectedAway: Number(base.expectedAwayPoints.toFixed(1)),
        expectedTotal: Number(expTotal.toFixed(1)),
        summary: `${liveNote}Proj Total ${expTotal.toFixed(1)} (Main ${mainTot}) • Take at ≥${targetMinOdds.toFixed(2)} for +EV`,
      });
    }
  }

  return out;
}

export interface FootballSafeFarmPick {
  id: string;
  league: string;
  leagueName: string;
  matchId: string;
  homeTeamId: string;
  homeTeamName: string;
  awayTeamId: string;
  awayTeamName: string;
  homeScore: string;
  awayScore: string;
  state: 'pre' | 'in';
  statusText: string;
  liveMinute: number | null;
  category: 'dc' | 'total' | 'pressure';
  strategyTag: 'DOUBLE CHANCE' | 'DRAW NO BET' | 'SAFE OVER 1.5' | 'SAFE UNDER 3.5' | 'TEAM TOTAL O0.5' | '0–0 LIVE PRESSURE' | 'LATE GOAL PRESSURE';
  pickLabel: string;
  modelProb: number;
  fairOdds: number;
  targetMinOdds: number;
  expectedTotalXg: number;
  summary: string;
}

export function buildFootballSafeFarmPicks(data: LeagueLiveResponse): FootballSafeFarmPick[] {
  const teamMap = new Map(data.teams.map((t) => [t.id, t]));
  const leagueAvg = data.leagueAvgScored ?? 1.35;
  const out: FootballSafeFarmPick[] = [];

  for (const m of data.matches) {
    if (m.state === 'post') continue;
    const home = teamMap.get(m.homeTeamId);
    const away = teamMap.get(m.awayTeamId);
    if (!home || !away) continue;

    const est = estimateFootballLambdas({
      homeScored: home.avgScored,
      homeConceded: home.avgAllowed,
      awayScored: away.avgScored,
      awayConceded: away.avgAllowed,
      leagueAvgGoals: leagueAvg,
    });
    const totalXg = est.lambdaHome + est.lambdaAway;
    const isLive = m.state === 'in' && m.liveMinute !== null;
    const curHome = isLive ? Number(m.homeScore) || 0 : 0;
    const curAway = isLive ? Number(m.awayScore) || 0 : 0;
    const minute = isLive ? (m.liveMinute ?? 0) : 0;

    const ft = computeFootballPoisson(est.lambdaHome, est.lambdaAway);
    const liveFt = isLive
      ? computeLiveFootballPoisson(est.lambdaHome, est.lambdaAway, curHome, curAway, minute)
      : null;

    const remFrac = isLive ? Math.max(0.05, (90 - Math.min(89, minute)) / 90) : 1;
    const remHomeLam = est.lambdaHome * remFrac;
    const remAwayLam = est.lambdaAway * remFrac;

    const pHome = liveFt ? liveFt.homeWin : ft.homeWin;
    const pDraw = liveFt ? liveFt.draw : ft.draw;
    const pAway = liveFt ? liveFt.awayWin : ft.awayWin;
    const p1X = pHome + pDraw;
    const pX2 = pAway + pDraw;
    const pO15 = liveFt ? liveFt.over15 : 1 - (Math.exp(-totalXg) * (1 + totalXg));
    const pU35 = liveFt
      ? 1 - liveFt.over35
      : Math.exp(-totalXg) * (1 + totalXg + (totalXg * totalXg) / 2 + (totalXg * totalXg * totalXg) / 6);
    const pHomeScores = curHome >= 1 ? 1 : 1 - Math.exp(-remHomeLam);
    const pAwayScores = curAway >= 1 ? 1 : 1 - Math.exp(-remAwayLam);
    const dnbHome = pHome + pAway > 0.01 ? pHome / (pHome + pAway) : 0.5;
    const dnbAway = 1 - dnbHome;

    const cands: Array<{
      category: FootballSafeFarmPick['category'];
      strategyTag: FootballSafeFarmPick['strategyTag'];
      pickLabel: string;
      prob: number;
    }> = [];

    // Live 0-0 HT / Late-Goal Pressure Detector
    if (isLive && minute >= 28 && minute <= 74 && curHome + curAway === 0 && totalXg >= 2.55) {
      const pOver05 = 1 - Math.exp(-(remHomeLam + remAwayLam));
      if (pOver05 >= 0.65 && pOver05 <= 0.88) {
        cands.push({
          category: 'pressure',
          strategyTag: minute <= 50 ? '0–0 LIVE PRESSURE' : 'LATE GOAL PRESSURE',
          pickLabel: `Live Over 0.5 Goals (${minute}')`,
          prob: pOver05,
        });
      }
    }

    if (pHome >= 0.68 && pHome <= 0.84) {
      cands.push({ category: 'dc', strategyTag: 'DOUBLE CHANCE', pickLabel: `${home.shortName} Win (1)`, prob: pHome });
    }
    if (pAway >= 0.68 && pAway <= 0.84) {
      cands.push({ category: 'dc', strategyTag: 'DOUBLE CHANCE', pickLabel: `${away.shortName} Win (2)`, prob: pAway });
    }
    if (p1X >= 0.7 && p1X <= 0.84) {
      cands.push({ category: 'dc', strategyTag: 'DOUBLE CHANCE', pickLabel: `${home.shortName} or Draw (1X)`, prob: p1X });
    }
    if (pX2 >= 0.7 && pX2 <= 0.84) {
      cands.push({ category: 'dc', strategyTag: 'DOUBLE CHANCE', pickLabel: `${away.shortName} or Draw (X2)`, prob: pX2 });
    }
    if (dnbHome >= 0.68 && dnbHome <= 0.8) {
      cands.push({ category: 'dc', strategyTag: 'DRAW NO BET', pickLabel: `${home.shortName} DNB (1)`, prob: dnbHome });
    }
    if (dnbAway >= 0.68 && dnbAway <= 0.8) {
      cands.push({ category: 'dc', strategyTag: 'DRAW NO BET', pickLabel: `${away.shortName} DNB (2)`, prob: dnbAway });
    }
    if (pO15 >= 0.7 && pO15 <= 0.83 && !(isLive && curHome + curAway >= 2)) {
      cands.push({ category: 'total', strategyTag: 'SAFE OVER 1.5', pickLabel: 'Over 1.5 Goals', prob: pO15 });
    }
    if (pU35 >= 0.7 && pU35 <= 0.83) {
      cands.push({ category: 'total', strategyTag: 'SAFE UNDER 3.5', pickLabel: 'Under 3.5 Goals', prob: pU35 });
    }
    if (!isLive && pHomeScores >= 0.72 && pHomeScores <= 0.84) {
      cands.push({ category: 'total', strategyTag: 'TEAM TOTAL O0.5', pickLabel: `${home.shortName} Over 0.5 Goals`, prob: pHomeScores });
    }
    if (!isLive && pAwayScores >= 0.72 && pAwayScores <= 0.84) {
      cands.push({ category: 'total', strategyTag: 'TEAM TOTAL O0.5', pickLabel: `${away.shortName} Over 0.5 Goals`, prob: pAwayScores });
    }

    if (cands.length === 0) continue;
    cands.sort((a, b) => {
      const aPres = a.category === 'pressure' ? 0 : 1;
      const bPres = b.category === 'pressure' ? 0 : 1;
      if (aPres !== bPres) return aPres - bPres;
      return Math.abs(a.prob - 0.76) - Math.abs(b.prob - 0.76);
    });
    const best = cands[0];
    const fairOdds = Number((1 / best.prob).toFixed(2));
    const targetMinOdds = Number((fairOdds * 1.03).toFixed(2));
    const liveNote = isLive ? `Live ${m.statusText} (${curHome}–${curAway}) • ` : '';

    out.push({
      id: `fb-safe-${data.league}-${m.id}`,
      league: data.league,
      leagueName: data.leagueName,
      matchId: m.id,
      homeTeamId: m.homeTeamId,
      homeTeamName: m.homeTeamName,
      awayTeamId: m.awayTeamId,
      awayTeamName: m.awayTeamName,
      homeScore: m.homeScore,
      awayScore: m.awayScore,
      state: isLive ? 'in' : 'pre',
      statusText: m.statusText,
      liveMinute: m.liveMinute,
      category: best.category,
      strategyTag: best.strategyTag,
      pickLabel: best.pickLabel,
      modelProb: best.prob,
      fairOdds,
      targetMinOdds,
      expectedTotalXg: Number(totalXg.toFixed(2)),
      summary: `${liveNote}xG ${est.lambdaHome.toFixed(2)}–${est.lambdaAway.toFixed(2)} (Total ${totalXg.toFixed(2)}) • Take at ≥${targetMinOdds.toFixed(2)} for +EV`,
    });
  }

  return out;
}

const sportSuggestionsCache = new Map<
  SportKey,
  {
    expiresAt: number;
    updatedAt: string;
    picks: SportBetSuggestion[];
    safeAltPicks?: BasketballSafeAltPick[];
    footballSafePicks?: FootballSafeFarmPick[];
  }
>();

export async function fetchSportBetSuggestions(
  sport: SportKey,
  forceRefresh = false,
): Promise<{
  sport: SportKey;
  updatedAt: string;
  leaguesScanned: number;
  liveCount: number;
  picks: SportBetSuggestion[];
  safeAltPicks?: BasketballSafeAltPick[];
  footballSafePicks?: FootballSafeFarmPick[];
}> {
  const now = Date.now();
  const cached = sportSuggestionsCache.get(sport);
  const leagueKeys = sport === 'football' ? [...TOP_FOOTBALL_SCAN_LEAGUES] : [...TOP_BASKETBALL_SCAN_LEAGUES];

  if (!forceRefresh && cached && cached.expiresAt > now) {
    return {
      sport,
      updatedAt: cached.updatedAt,
      leaguesScanned: leagueKeys.length,
      liveCount: cached.picks.filter((p) => p.state === 'in').length,
      picks: cached.picks,
      ...(cached.safeAltPicks ? { safeAltPicks: cached.safeAltPicks } : {}),
      ...(cached.footballSafePicks ? { footballSafePicks: cached.footballSafePicks } : {}),
    };
  }

  const settled = await mapInBatches(leagueKeys, 5, 60, async (league) => {
    const data = await fetchLeagueLiveData(sport, league, forceRefresh);
    return {
      picks: sport === 'football' ? buildFootballMatchSuggestions(data) : buildBasketballMatchSuggestions(data),
      safeAlt: sport === 'basketball' ? buildBasketballSafeAltPicks(data) : [],
      fbSafe: sport === 'football' ? buildFootballSafeFarmPicks(data) : [],
    };
  });

  const picks: SportBetSuggestion[] = [];
  const safeAltAll: BasketballSafeAltPick[] = [];
  const fbSafeAll: FootballSafeFarmPick[] = [];
  for (const r of settled) {
    if (r.status === 'fulfilled') {
      picks.push(...r.value.picks);
      safeAltAll.push(...r.value.safeAlt);
      fbSafeAll.push(...r.value.fbSafe);
    }
  }

  // Sort: LIVE first, then +EV picks descending, then highest model probability
  picks.sort((a, b) => {
    if (a.state !== b.state) return a.state === 'in' ? -1 : 1;
    const aHasEv = a.ev !== null && a.ev > 0 ? 1 : 0;
    const bHasEv = b.ev !== null && b.ev > 0 ? 1 : 0;
    if (aHasEv !== bHasEv) return bHasEv - aHasEv;
    if (a.ev !== null && b.ev !== null && Math.abs(b.ev - a.ev) > 0.005) return b.ev - a.ev;
    return b.modelProb - a.modelProb;
  });

  safeAltAll.sort((a, b) => {
    const aNba = a.league === 'nba' ? 0 : 1;
    const bNba = b.league === 'nba' ? 0 : 1;
    if (a.state !== b.state) return a.state === 'in' ? -1 : 1;
    const aCold = a.strategyTag === 'COLD Q1 LIVE OVER' ? 0 : 1;
    const bCold = b.strategyTag === 'COLD Q1 LIVE OVER' ? 0 : 1;
    if (aCold !== bCold) return aCold - bCold;
    if (aNba !== bNba) return aNba - bNba;
    return Math.abs(a.modelProb - 0.73) - Math.abs(b.modelProb - 0.73);
  });

  fbSafeAll.sort((a, b) => {
    const aPres = a.category === 'pressure' ? 0 : 1;
    const bPres = b.category === 'pressure' ? 0 : 1;
    if (aPres !== bPres) return aPres - bPres;
    if (a.state !== b.state) return a.state === 'in' ? -1 : 1;
    return Math.abs(a.modelProb - 0.76) - Math.abs(b.modelProb - 0.76);
  });

  const top = picks.slice(0, 24);
  const topSafeAlt = sport === 'basketball' ? safeAltAll.slice(0, 24) : undefined;
  const topFbSafe = sport === 'football' ? fbSafeAll.slice(0, 24) : undefined;
  const updatedAt = new Date().toISOString();
  sportSuggestionsCache.set(sport, {
    expiresAt: now + 60_000,
    updatedAt,
    picks: top,
    ...(topSafeAlt ? { safeAltPicks: topSafeAlt } : {}),
    ...(topFbSafe ? { footballSafePicks: topFbSafe } : {}),
  });

  return {
    sport,
    updatedAt,
    leaguesScanned: leagueKeys.length,
    liveCount: top.filter((p) => p.state === 'in').length,
    picks: top,
    ...(topSafeAlt ? { safeAltPicks: topSafeAlt } : {}),
    ...(topFbSafe ? { footballSafePicks: topFbSafe } : {}),
  };
}

// ============================================================================
// Enriched Live Game (ESPN Summary + optional API-Sports / The Odds API hooks)
// ============================================================================

export interface TeamLiveState {
  id?: string;
  name: string;
  logo: string;
  score: number;
  periodScores: number[];
  record: string;
}

export interface EnrichedLiveGameStats {
  // Football
  possession?: [number, number];
  totalShots?: [number, number];
  shotsOnTarget?: [number, number];
  corners?: [number, number];
  liveXg?: [number, number];
  yellowCards?: [number, number];
  redCards?: [number, number];
  // Basketball
  fgPct?: [number, number];
  threePct?: [number, number];
  ftPct?: [number, number];
  rebounds?: [number, number];
  assists?: [number, number];
  steals?: [number, number];
  blocks?: [number, number];
  turnovers?: [number, number];
  fouls?: [number, number];
}

export interface EnrichedLiveGameEvent {
  time: string;
  team: 'home' | 'away';
  text: string;
}

export interface EnrichedLiveOdds {
  bookmaker: string;
  homeML?: number;
  awayML?: number;
  draw?: number;
  spread?: { line: number; home: number; away: number };
  total?: { line: number; over: number; under: number };
}

export interface EnrichedPlayerStatLine {
  name: string;
  position?: string;
  min?: string;
  pts?: number;
  reb?: number;
  ast?: number;
  statLine: string;
}

export interface EnrichedLiveGame {
  id: string;
  sport: 'football' | 'basketball';
  league: string;
  status: 'live' | 'halftime' | 'scheduled' | 'final';
  clock: string;
  home: TeamLiveState;
  away: TeamLiveState;
  sources: LiveProviderSource[];
  stats?: EnrichedLiveGameStats;
  winProb?: { home: number; away: number };
  playerStats?: {
    home: EnrichedPlayerStatLine[];
    away: EnrichedPlayerStatLine[];
  };
  recentEvents?: EnrichedLiveGameEvent[];
  liveOdds?: EnrichedLiveOdds;
  oneXBetUrl?: string;
}

interface EspnSummaryCompetitor {
  id?: string;
  homeAway?: string;
  score?: string;
  linescores?: Array<{ displayValue?: string; value?: number }>;
  record?: Array<{ summary?: string }>;
  team?: {
    id?: string;
    displayName?: string;
    shortDisplayName?: string;
    abbreviation?: string;
    logos?: Array<{ href?: string }>;
    logo?: string;
  };
}

interface EspnSummaryBoxTeam {
  homeAway?: string;
  team?: { id?: string };
  statistics?: Array<{
    name?: string;
    label?: string;
    displayValue?: string;
  }>;
}

interface EspnSummaryBoxPlayersTeam {
  team?: { id?: string };
  statistics?: Array<{
    names?: string[];
    labels?: string[];
    athletes?: Array<{
      athlete?: {
        displayName?: string;
        shortName?: string;
        position?: { abbreviation?: string };
      };
      stats?: string[];
    }>;
  }>;
}

interface EspnSummaryPayload {
  header?: {
    id?: string;
    competitions?: Array<{
      date?: string;
      status?: {
        type?: {
          state?: string;
          name?: string;
          shortDetail?: string;
          detail?: string;
        };
      };
      competitors?: EspnSummaryCompetitor[];
    }>;
  };
  boxscore?: {
    teams?: EspnSummaryBoxTeam[];
    players?: EspnSummaryBoxPlayersTeam[];
  };
  winprobability?: Array<{
    homeWinPercentage?: number;
  }>;
  keyEvents?: Array<{
    clock?: { displayValue?: string };
    team?: { id?: string };
    text?: string;
    shortText?: string;
    type?: { text?: string };
  }>;
  plays?: Array<{
    clock?: { displayValue?: string };
    period?: { number?: number; displayValue?: string };
    team?: { id?: string };
    text?: string;
    scoringPlay?: boolean;
  }>;
  pickcenter?: Array<{
    provider?: { name?: string };
    spread?: number;
    overUnder?: number;
    overOdds?: number;
    underOdds?: number;
    homeTeamOdds?: { moneyLine?: number; spreadOdds?: number };
    awayTeamOdds?: { moneyLine?: number; spreadOdds?: number };
    drawOdds?: { moneyLine?: number };
  }>;
}

function parseNumericStat(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/%/g, '').trim();
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function extractTeamStat(team: EspnSummaryBoxTeam | undefined, candidateNames: string[]): number | null {
  const stats = team?.statistics;
  if (!Array.isArray(stats)) return null;
  const lowerCandidates = candidateNames.map((c) => c.toLowerCase());
  const match = stats.find((s) => {
    const n = (s.name ?? '').toLowerCase();
    const l = (s.label ?? '').toLowerCase();
    return lowerCandidates.includes(n) || lowerCandidates.includes(l);
  });
  return parseNumericStat(match?.displayValue);
}

function pairStat(
  homeTeam: EspnSummaryBoxTeam | undefined,
  awayTeam: EspnSummaryBoxTeam | undefined,
  candidateNames: string[],
): [number, number] | undefined {
  const h = extractTeamStat(homeTeam, candidateNames);
  const a = extractTeamStat(awayTeam, candidateNames);
  if (h === null || a === null) return undefined;
  return [h, a];
}

function buildTeamLiveState(comp: EspnSummaryCompetitor | undefined): TeamLiveState {
  const scoreNum = Number(comp?.score ?? 0);
  const periodScores = Array.isArray(comp?.linescores)
    ? comp.linescores
        .map((ls) => (typeof ls.value === 'number' ? ls.value : Number(ls.displayValue ?? NaN)))
        .filter((n) => Number.isFinite(n))
    : [];

  return {
    id: comp?.team?.id ?? comp?.id,
    name: comp?.team?.displayName ?? comp?.team?.shortDisplayName ?? 'Unknown',
    logo: comp?.team?.logos?.[0]?.href ?? comp?.team?.logo ?? '',
    score: Number.isFinite(scoreNum) ? scoreNum : 0,
    periodScores,
    record: comp?.record?.[0]?.summary ?? '',
  };
}

export function parseEspnSummaryToEnrichedGame(
  payload: EspnSummaryPayload,
  sport: SportKey,
  league: string,
  eventId: string,
): EnrichedLiveGame {
  const comp = payload.header?.competitions?.[0];
  const competitors = comp?.competitors ?? [];
  const homeComp = competitors.find((c) => c.homeAway === 'home') ?? competitors[0];
  const awayComp = competitors.find((c) => c.homeAway === 'away') ?? competitors[1];

  const home = buildTeamLiveState(homeComp);
  const away = buildTeamLiveState(awayComp);

  const rawState = comp?.status?.type?.state ?? 'pre';
  const rawName = (comp?.status?.type?.name ?? '').toUpperCase();
  const shortDetail = comp?.status?.type?.shortDetail ?? comp?.status?.type?.detail ?? '';
  const upperDetail = shortDetail.toUpperCase();

  let status: EnrichedLiveGame['status'] = 'scheduled';
  if (rawState === 'post' || rawName.includes('FINAL')) {
    status = 'final';
  } else if (
    rawName.includes('HALFTIME') ||
    upperDetail === 'HT' ||
    upperDetail.includes('HALFTIME')
  ) {
    status = 'halftime';
  } else if (rawState === 'in') {
    status = 'live';
  }

  const clock =
    status === 'scheduled'
      ? formatPhilippineTime(comp?.date) ?? (shortDetail || 'Scheduled')
      : shortDetail || (status === 'halftime' ? 'HT' : status === 'final' ? 'Final' : 'LIVE');

  // Boxscore team stats
  const boxTeams = payload.boxscore?.teams ?? [];
  const homeBox =
    boxTeams.find((t) => t.homeAway === 'home') ??
    (home.id ? boxTeams.find((t) => t.team?.id === home.id) : undefined) ??
    boxTeams[0];
  const awayBox =
    boxTeams.find((t) => t.homeAway === 'away') ??
    (away.id ? boxTeams.find((t) => t.team?.id === away.id) : undefined) ??
    boxTeams[1];

  const stats: EnrichedLiveGameStats = {};
  if (sport === 'football') {
    const possession = pairStat(homeBox, awayBox, ['possessionPct', 'possession']);
    const totalShots = pairStat(homeBox, awayBox, ['totalShots', 'shots', 'shotsSummary']);
    const shotsOnTarget = pairStat(homeBox, awayBox, ['shotsOnTarget', 'shots on goal', 'on target']);
    const corners = pairStat(homeBox, awayBox, ['wonCorners', 'corners']);
    const liveXg = pairStat(homeBox, awayBox, ['expectedGoals', 'xg']);
    const fouls = pairStat(homeBox, awayBox, ['foulsCommitted', 'fouls']);
    const yellowCards = pairStat(homeBox, awayBox, ['yellowCards', 'yellow cards']);
    const redCards = pairStat(homeBox, awayBox, ['redCards', 'red cards']);
    if (possession) stats.possession = possession;
    if (totalShots) stats.totalShots = totalShots;
    if (shotsOnTarget) stats.shotsOnTarget = shotsOnTarget;
    if (corners) stats.corners = corners;
    if (liveXg) stats.liveXg = liveXg;
    if (fouls) stats.fouls = fouls;
    if (yellowCards) stats.yellowCards = yellowCards;
    if (redCards) stats.redCards = redCards;
  } else {
    const fgPct = pairStat(homeBox, awayBox, ['fieldGoalPct', 'fg%']);
    const threePct = pairStat(homeBox, awayBox, ['threePointFieldGoalPct', '3p%', '3pt%']);
    const ftPct = pairStat(homeBox, awayBox, ['freeThrowPct', 'ft%']);
    const rebounds = pairStat(homeBox, awayBox, ['totalRebounds', 'rebounds']);
    const assists = pairStat(homeBox, awayBox, ['assists', 'ast']);
    const steals = pairStat(homeBox, awayBox, ['steals', 'stl']);
    const blocks = pairStat(homeBox, awayBox, ['blocks', 'blk']);
    const turnovers = pairStat(homeBox, awayBox, ['turnovers', 'to']);
    const fouls = pairStat(homeBox, awayBox, ['fouls', 'personal fouls']);
    if (fgPct) stats.fgPct = fgPct;
    if (threePct) stats.threePct = threePct;
    if (ftPct) stats.ftPct = ftPct;
    if (rebounds) stats.rebounds = rebounds;
    if (assists) stats.assists = assists;
    if (steals) stats.steals = steals;
    if (blocks) stats.blocks = blocks;
    if (turnovers) stats.turnovers = turnovers;
    if (fouls) stats.fouls = fouls;
  }

  // Extract live player box score leaders (works for NCAA Men/Women, NBA, WNBA, Football)
  const extractPlayerLeaders = (boxEntry: EspnSummaryBoxPlayersTeam | undefined): EnrichedPlayerStatLine[] => {
    const statBlock = boxEntry?.statistics?.[0];
    const athletes = statBlock?.athletes ?? [];
    if (athletes.length === 0) return [];
    const labels = (statBlock?.labels ?? statBlock?.names ?? []).map((l) => l.toUpperCase());
    const idxOf = (keys: string[]): number => labels.findIndex((l) => keys.includes(l));
    const minIdx = idxOf(['MIN']);
    const ptsIdx = idxOf(['PTS']);
    const rebIdx = idxOf(['REB']);
    const astIdx = idxOf(['AST']);

    const parsed: EnrichedPlayerStatLine[] = [];
    for (const row of athletes) {
      const name = (row.athlete?.shortName || row.athlete?.displayName || '').trim();
      const s = row.stats ?? [];
      if (!name || s.length === 0) continue;
      const min = minIdx >= 0 ? s[minIdx] : undefined;
      const pts = ptsIdx >= 0 ? parseNumericStat(s[ptsIdx]) ?? 0 : undefined;
      const reb = rebIdx >= 0 ? parseNumericStat(s[rebIdx]) ?? 0 : undefined;
      const ast = astIdx >= 0 ? parseNumericStat(s[astIdx]) ?? 0 : undefined;
      const statLine =
        pts !== undefined
          ? `${pts} PTS${reb !== undefined ? ` • ${reb} REB` : ''}${ast !== undefined ? ` • ${ast} AST` : ''}${min ? ` (${min}m)` : ''}`
          : s.slice(0, 4).join(' / ');
      parsed.push({
        name,
        position: row.athlete?.position?.abbreviation,
        min,
        pts,
        reb,
        ast,
        statLine,
      });
    }
    parsed.sort((a, b) => (b.pts ?? 0) - (a.pts ?? 0));
    return parsed.slice(0, 5);
  };

  const boxPlayers = payload.boxscore?.players ?? [];
  const homePlayersBox =
    (home.id ? boxPlayers.find((bp) => bp.team?.id === home.id) : undefined) ?? boxPlayers[1] ?? boxPlayers[0];
  const awayPlayersBox =
    (away.id ? boxPlayers.find((bp) => bp.team?.id === away.id) : undefined) ?? boxPlayers[0];
  const homeLeaders = extractPlayerLeaders(homePlayersBox);
  const awayLeaders = extractPlayerLeaders(awayPlayersBox);
  const playerStats =
    homeLeaders.length > 0 || awayLeaders.length > 0
      ? { home: homeLeaders, away: awayLeaders }
      : undefined;

  // Recent events (most recent first, capped to 10)
  const isNcaaMen = league === 'mens-college-basketball';
  const recentEvents: EnrichedLiveGameEvent[] = [];
  if (sport === 'football' && Array.isArray(payload.keyEvents) && payload.keyEvents.length > 0) {
    const recent = payload.keyEvents.slice(-10).reverse();
    for (const ev of recent) {
      const text = (ev.shortText || ev.text || ev.type?.text || '').trim();
      if (!text) continue;
      const teamSide: 'home' | 'away' = ev.team?.id && ev.team.id === away.id ? 'away' : 'home';
      recentEvents.push({
        time: ev.clock?.displayValue ?? '',
        team: teamSide,
        text,
      });
    }
  } else if (Array.isArray(payload.plays) && payload.plays.length > 0) {
    const keyPlayRegex = /rebound|free throw|makes|misses|jumper|layup|dunk|three point|3-pt|hook|tip shot|steal|block/i;
    const keyPlays = payload.plays.filter((p) => p.text && (p.scoringPlay || keyPlayRegex.test(p.text)));
    const sourcePlays = keyPlays.length >= 3 ? keyPlays : payload.plays.filter((p) => p.text);
    const recent = sourcePlays.slice(-14).reverse();
    for (const p of recent) {
      const rawText = (p.text ?? '').trim();
      if (!rawText) continue;
      let tag = '';
      if (/free throw/i.test(rawText)) {
        tag = /makes/i.test(rawText) ? '[FT MADE] ' : '[FT] ';
      } else if (/rebound/i.test(rawText)) {
        tag = /offensive rebound/i.test(rawText) ? '[OREB] ' : '[REB] ';
      } else if (/three point|3-pt|3pt/i.test(rawText)) {
        tag = /makes/i.test(rawText) ? '[3PT MADE] ' : '[3PT MISS] ';
      } else if (p.scoringPlay || /makes/i.test(rawText)) {
        tag = '[SHOT MADE] ';
      } else if (/misses/i.test(rawText)) {
        tag = '[SHOT MISS] ';
      }
      const text = `${tag}${rawText}`;
      const pNum = p.period?.number;
      const periodPrefix = pNum
        ? isNcaaMen
          ? pNum <= 2
            ? `${pNum}H `
            : `OT${pNum - 2} `
          : pNum <= 4
            ? `Q${pNum} `
            : `OT${pNum - 4} `
        : '';
      const clockStr = p.clock?.displayValue ? `${periodPrefix}${p.clock.displayValue}` : periodPrefix.trim();
      const teamSide: 'home' | 'away' = p.team?.id && p.team.id === away.id ? 'away' : 'home';
      recentEvents.push({
        time: clockStr,
        team: teamSide,
        text,
      });
    }
  }

  // Live odds from ESPN pickcenter
  let liveOdds: EnrichedLiveOdds | undefined;
  const pc = payload.pickcenter?.[0];
  if (pc) {
    const homeML = americanToDecimal(pc.homeTeamOdds?.moneyLine) ?? undefined;
    const awayML = americanToDecimal(pc.awayTeamOdds?.moneyLine) ?? undefined;
    const draw = americanToDecimal(pc.drawOdds?.moneyLine) ?? undefined;

    const spreadHomeOdds = americanToDecimal(pc.homeTeamOdds?.spreadOdds) ?? 1.91;
    const spreadAwayOdds = americanToDecimal(pc.awayTeamOdds?.spreadOdds) ?? 1.91;
    const spread =
      typeof pc.spread === 'number' && Number.isFinite(pc.spread)
        ? { line: pc.spread, home: spreadHomeOdds, away: spreadAwayOdds }
        : undefined;

    const overDec = americanToDecimal(pc.overOdds) ?? 1.91;
    const underDec = americanToDecimal(pc.underOdds) ?? 1.91;
    const total =
      typeof pc.overUnder === 'number' && Number.isFinite(pc.overUnder)
        ? { line: pc.overUnder, over: overDec, under: underDec }
        : undefined;

    if (homeML || awayML || draw || spread || total) {
      liveOdds = {
        bookmaker: pc.provider?.name ?? 'ESPN Bet',
        ...(homeML !== undefined ? { homeML } : {}),
        ...(awayML !== undefined ? { awayML } : {}),
        ...(draw !== undefined ? { draw } : {}),
        ...(spread ? { spread } : {}),
        ...(total ? { total } : {}),
      };
    }
  }

  let winProb: { home: number; away: number } | undefined;
  if (Array.isArray(payload.winprobability) && payload.winprobability.length > 0) {
    const latestWp = payload.winprobability[payload.winprobability.length - 1];
    const hWp = latestWp?.homeWinPercentage;
    if (typeof hWp === 'number' && Number.isFinite(hWp) && hWp >= 0 && hWp <= 1) {
      const homePct = Math.round(hWp * 1000) / 10;
      winProb = { home: homePct, away: Math.round((100 - homePct) * 10) / 10 };
    }
  }

  return {
    id: payload.header?.id ?? eventId,
    sport,
    league,
    status,
    clock,
    home,
    away,
    sources: ['espn'],
    ...(Object.keys(stats).length > 0 ? { stats } : {}),
    ...(winProb ? { winProb } : {}),
    ...(playerStats ? { playerStats } : {}),
    ...(recentEvents.length > 0 ? { recentEvents } : {}),
    ...(liveOdds ? { liveOdds } : {}),
  };
}

function normalizeTeamToken(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function teamsRoughlyMatch(a: string, b: string): boolean {
  const na = normalizeTeamToken(a);
  const nb = normalizeTeamToken(b);
  if (!na || !nb) return false;
  return na === nb || na.includes(nb) || nb.includes(na);
}

const ODDS_API_SPORT_MAP: Record<string, string> = {
  'eng.1': 'soccer_epl',
  'esp.1': 'soccer_spain_la_liga',
  'ita.1': 'soccer_italy_serie_a',
  'ger.1': 'soccer_germany_bundesliga',
  'fra.1': 'soccer_france_ligue_one',
  'ned.1': 'soccer_netherlands_eredivisie',
  'por.1': 'soccer_portugal_primeira_liga',
  'tur.1': 'soccer_turkey_super_league',
  'usa.1': 'soccer_usa_mls',
  'mex.1': 'soccer_mexico_ligamx',
  'bra.1': 'soccer_brazil_campeonato',
  'uefa.champions': 'soccer_uefa_champs_league',
  'uefa.europa': 'soccer_uefa_europa_league',
  nba: 'basketball_nba',
  wnba: 'basketball_wnba',
  'mens-college-basketball': 'basketball_ncaab',
  'womens-college-basketball': 'basketball_wncaab',
  euroleague: 'basketball_euroleague',
  nbl: 'basketball_nbl',
};

/**
 * Optional SportAPI hook (free 1,000 req/day via RapidAPI sportapi7 / SPORTAPI_KEY):
 * merges broader football & basketball live stats and incidents when configured.
 */
async function enrichWithSportApi(game: EnrichedLiveGame, apiKey: string): Promise<void> {
  if (game.status === 'scheduled') return;
  const host = (process.env.SPORTAPI_HOST?.trim() || 'sportapi7.p.rapidapi.com').replace(/^https?:\/\//, '');
  const sportPath = game.sport === 'football' ? 'football' : 'basketball';
  try {
    const res = await fetch(`https://${host}/api/v1/sport/${sportPath}/events/live`, {
      headers: {
        'x-rapidapi-key': apiKey,
        'x-rapidapi-host': host,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return;
    const json = (await res.json()) as {
      events?: Array<{
        id?: number;
        homeTeam?: { name?: string };
        awayTeam?: { name?: string };
      }>;
    };
    const match = json.events?.find(
      (ev) =>
        teamsRoughlyMatch(ev.homeTeam?.name ?? '', game.home.name) &&
        teamsRoughlyMatch(ev.awayTeam?.name ?? '', game.away.name),
    );
    const matchId = match?.id;
    if (!matchId) return;

    const statsRes = await fetch(`https://${host}/api/v1/event/${matchId}/statistics`, {
      headers: {
        'x-rapidapi-key': apiKey,
        'x-rapidapi-host': host,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(5000),
    });
    if (!statsRes.ok) return;
    const statsJson = (await statsRes.json()) as {
      statistics?: Array<{
        period?: string;
        groups?: Array<{
          statisticsItems?: Array<{ name?: string; home?: string; away?: string }>;
        }>;
      }>;
    };
    const allItems =
      statsJson.statistics
        ?.find((s) => (s.period ?? '').toUpperCase() === 'ALL')
        ?.groups?.flatMap((g) => g.statisticsItems ?? []) ?? [];

    const findPair = (names: string[]): [number, number] | undefined => {
      const lower = names.map((n) => n.toLowerCase());
      const item = allItems.find((i) => lower.includes((i.name ?? '').toLowerCase()));
      if (!item) return undefined;
      const h = parseNumericStat(item.home);
      const a = parseNumericStat(item.away);
      return h !== null && a !== null ? [h, a] : undefined;
    };

    const nextStats: EnrichedLiveGameStats = { ...(game.stats ?? {}) };
    let merged = false;
    if (game.sport === 'football') {
      const xg = findPair(['Expected goals', 'xG']);
      const poss = findPair(['Ball possession']);
      const sot = findPair(['Shots on target']);
      const cor = findPair(['Corner kicks']);
      if (xg) {
        nextStats.liveXg = xg;
        merged = true;
      }
      if (!nextStats.possession && poss) {
        nextStats.possession = poss;
        merged = true;
      }
      if (!nextStats.shotsOnTarget && sot) {
        nextStats.shotsOnTarget = sot;
        merged = true;
      }
      if (!nextStats.corners && cor) {
        nextStats.corners = cor;
        merged = true;
      }
    } else {
      const fg = findPair(['Field goals %', 'Field goal %']);
      const tp = findPair(['3 pointers %', 'Three point %']);
      const reb = findPair(['Rebounds', 'Total rebounds']);
      const tov = findPair(['Turnovers']);
      const fls = findPair(['Fouls', 'Personal fouls']);
      if (!nextStats.fgPct && fg) {
        nextStats.fgPct = fg;
        merged = true;
      }
      if (!nextStats.threePct && tp) {
        nextStats.threePct = tp;
        merged = true;
      }
      if (!nextStats.rebounds && reb) {
        nextStats.rebounds = reb;
        merged = true;
      }
      if (!nextStats.turnovers && tov) {
        nextStats.turnovers = tov;
        merged = true;
      }
      if (!nextStats.fouls && fls) {
        nextStats.fouls = fls;
        merged = true;
      }
    }
    if (merged) {
      game.stats = nextStats;
      if (!game.sources.includes('sportapi')) game.sources.push('sportapi');
    }
  } catch {
    // Optional enrichment hook: fail silently so ESPN data still renders
  }
}

interface NbaCdnTeamRaw {
  teamId?: number;
  teamName?: string;
  teamCity?: string;
  teamTricode?: string;
  wins?: number;
  losses?: number;
  score?: number;
  periods?: Array<{ period?: number; score?: number }>;
}

interface NbaCdnLeaderRaw {
  name?: string;
  position?: string;
  points?: number;
  rebounds?: number;
  assists?: number;
}

export interface NbaCdnScoreboardPayload {
  scoreboard?: {
    games?: Array<{
      gameId?: string;
      gameStatus?: number; // 1 = scheduled, 2 = live, 3 = final
      gameStatusText?: string;
      gameTimeUTC?: string;
      homeTeam?: NbaCdnTeamRaw;
      awayTeam?: NbaCdnTeamRaw;
      gameLeaders?: {
        homeLeaders?: NbaCdnLeaderRaw;
        awayLeaders?: NbaCdnLeaderRaw;
      };
    }>;
  };
}

export interface NbaCdnGameSummary {
  gameId: string;
  state: 'pre' | 'in' | 'post';
  statusText: string;
  homeName: string;
  awayName: string;
  homeScore: number;
  awayScore: number;
  homeRecord: string;
  awayRecord: string;
  homePeriods: number[];
  awayPeriods: number[];
  homeLeader?: EnrichedPlayerStatLine;
  awayLeader?: EnrichedPlayerStatLine;
}

export function parseNbaCdnScoreboard(payload: NbaCdnScoreboardPayload): NbaCdnGameSummary[] {
  const games = payload.scoreboard?.games;
  if (!Array.isArray(games)) return [];
  const out: NbaCdnGameSummary[] = [];

  for (const g of games) {
    const gameId = (g.gameId ?? '').trim();
    const ht = g.homeTeam;
    const at = g.awayTeam;
    const homeName = `${ht?.teamCity ?? ''} ${ht?.teamName ?? ''}`.trim();
    const awayName = `${at?.teamCity ?? ''} ${at?.teamName ?? ''}`.trim();
    if (!gameId || !homeName || !awayName) continue;

    const state: 'pre' | 'in' | 'post' = g.gameStatus === 2 ? 'in' : g.gameStatus === 3 ? 'post' : 'pre';
    const phTime = state === 'pre' ? formatPhilippineTime(g.gameTimeUTC) : null;
    const statusText = (phTime ?? g.gameStatusText?.trim() ?? (state === 'in' ? 'LIVE' : 'Scheduled')).trim();

    const mapPeriods = (t: NbaCdnTeamRaw | undefined): number[] =>
      Array.isArray(t?.periods)
        ? t.periods
            .map((p) => Number(p.score ?? NaN))
            .filter((n) => Number.isFinite(n))
        : [];

    const mapLeader = (l: NbaCdnLeaderRaw | undefined): EnrichedPlayerStatLine | undefined => {
      const name = (l?.name ?? '').trim();
      if (!name) return undefined;
      const pts = typeof l?.points === 'number' ? l.points : 0;
      const reb = typeof l?.rebounds === 'number' ? l.rebounds : 0;
      const ast = typeof l?.assists === 'number' ? l.assists : 0;
      if (pts === 0 && reb === 0 && ast === 0) return undefined;
      return {
        name,
        position: l?.position || undefined,
        pts,
        reb,
        ast,
        statLine: `${pts} PTS • ${reb} REB • ${ast} AST`,
      };
    };

    out.push({
      gameId,
      state,
      statusText,
      homeName,
      awayName,
      homeScore: Number(ht?.score ?? 0),
      awayScore: Number(at?.score ?? 0),
      homeRecord: typeof ht?.wins === 'number' && typeof ht?.losses === 'number' ? `${ht.wins}-${ht.losses}` : '',
      awayRecord: typeof at?.wins === 'number' && typeof at?.losses === 'number' ? `${at.wins}-${at.losses}` : '',
      homePeriods: mapPeriods(ht),
      awayPeriods: mapPeriods(at),
      homeLeader: mapLeader(g.gameLeaders?.homeLeaders),
      awayLeader: mapLeader(g.gameLeaders?.awayLeaders),
    });
  }
  return out;
}

let nbaCdnCache: { expiresAt: number; games: NbaCdnGameSummary[] } | null = null;

async function fetchNbaCdnScoreboard(forceRefresh = false): Promise<NbaCdnGameSummary[]> {
  const now = Date.now();
  if (!forceRefresh && nbaCdnCache && nbaCdnCache.expiresAt > now) {
    return nbaCdnCache.games;
  }
  try {
    const res = await fetch('https://cdn.nba.com/static/json/liveData/scoreboard/todaysScoreboard_00.json', {
      headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return nbaCdnCache?.games ?? [];
    const payload = (await res.json()) as NbaCdnScoreboardPayload;
    const games = parseNbaCdnScoreboard(payload);
    nbaCdnCache = { expiresAt: now + 20_000, games };
    return games;
  } catch {
    return nbaCdnCache?.games ?? [];
  }
}

async function enrichWithNbaCdn(game: EnrichedLiveGame): Promise<void> {
  if (game.sport !== 'basketball') return;
  try {
    const games = await fetchNbaCdnScoreboard(false);
    const match = games.find(
      (g) => teamsRoughlyMatch(g.homeName, game.home.name) && teamsRoughlyMatch(g.awayName, game.away.name),
    );
    if (!match) return;

    if (game.home.periodScores.length === 0 && match.homePeriods.length > 0) {
      game.home.periodScores = match.homePeriods;
    }
    if (game.away.periodScores.length === 0 && match.awayPeriods.length > 0) {
      game.away.periodScores = match.awayPeriods;
    }
    if (!game.home.record && match.homeRecord) game.home.record = match.homeRecord;
    if (!game.away.record && match.awayRecord) game.away.record = match.awayRecord;

    if (!game.playerStats && (match.homeLeader || match.awayLeader)) {
      game.playerStats = {
        home: match.homeLeader ? [match.homeLeader] : [],
        away: match.awayLeader ? [match.awayLeader] : [],
      };
    }
    if (!game.sources.includes('nba-cdn')) game.sources.push('nba-cdn');
  } catch {
    // Optional enrichment hook: fail silently
  }
}

async function enrichWithApiSports(game: EnrichedLiveGame, apiKey: string): Promise<void> {
  if (game.status === 'scheduled') return;
  try {
    if (game.sport === 'basketball') {
      const todayIso = new Date().toISOString().slice(0, 10);
      const res = await fetch(`https://v1.basketball.api-sports.io/games?date=${todayIso}`, {
        headers: { 'x-apisports-key': apiKey, Accept: 'application/json' },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        response?: Array<{
          teams?: { home?: { name?: string; logo?: string }; away?: { name?: string; logo?: string } };
          scores?: {
            home?: { quarter_1?: number | null; quarter_2?: number | null; quarter_3?: number | null; quarter_4?: number | null; over_time?: number | null };
            away?: { quarter_1?: number | null; quarter_2?: number | null; quarter_3?: number | null; quarter_4?: number | null; over_time?: number | null };
          };
        }>;
      };
      const match = json.response?.find(
        (g) =>
          teamsRoughlyMatch(g.teams?.home?.name ?? '', game.home.name) &&
          teamsRoughlyMatch(g.teams?.away?.name ?? '', game.away.name),
      );
      if (!match) return;
      const qList = (s: NonNullable<NonNullable<typeof match.scores>['home']> | undefined): number[] =>
        [s?.quarter_1, s?.quarter_2, s?.quarter_3, s?.quarter_4, s?.over_time].filter(
          (v): v is number => typeof v === 'number' && Number.isFinite(v),
        );
      const hp = qList(match.scores?.home);
      const ap = qList(match.scores?.away);
      if (game.home.periodScores.length === 0 && hp.length > 0) game.home.periodScores = hp;
      if (game.away.periodScores.length === 0 && ap.length > 0) game.away.periodScores = ap;
      if (!game.home.logo && match.teams?.home?.logo) game.home.logo = match.teams.home.logo;
      if (!game.away.logo && match.teams?.away?.logo) game.away.logo = match.teams.away.logo;
      if (!game.sources.includes('api-sports')) game.sources.push('api-sports');
      return;
    }

    const res = await fetch('https://v3.football.api-sports.io/fixtures?live=all', {
      headers: { 'x-apisports-key': apiKey, Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return;
    const json = (await res.json()) as {
      response?: Array<{
        fixture?: { id?: number };
        teams?: { home?: { name?: string; logo?: string }; away?: { name?: string; logo?: string } };
      }>;
    };
    const match = json.response?.find(
      (f) =>
        teamsRoughlyMatch(f.teams?.home?.name ?? '', game.home.name) &&
        teamsRoughlyMatch(f.teams?.away?.name ?? '', game.away.name),
    );
    const fixtureId = match?.fixture?.id;
    if (!fixtureId) return;
    if (!game.home.logo && match?.teams?.home?.logo) game.home.logo = match.teams.home.logo;
    if (!game.away.logo && match?.teams?.away?.logo) game.away.logo = match.teams.away.logo;

    const statsRes = await fetch(
      `https://v3.football.api-sports.io/fixtures/statistics?fixture=${encodeURIComponent(String(fixtureId))}`,
      {
        headers: { 'x-apisports-key': apiKey, Accept: 'application/json' },
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!statsRes.ok) return;
    const statsJson = (await statsRes.json()) as {
      response?: Array<{ statistics?: Array<{ type?: string; value?: string | number | null }> }>;
    };
    const homeStats = statsJson.response?.[0]?.statistics ?? [];
    const awayStats = statsJson.response?.[1]?.statistics ?? [];
    const getVal = (list: typeof homeStats, typeName: string): number | null => {
      const found = list.find((s) => (s.type ?? '').toLowerCase() === typeName.toLowerCase());
      if (found?.value === null || found?.value === undefined) return null;
      return parseNumericStat(String(found.value));
    };

    const nextStats: EnrichedLiveGameStats = { ...(game.stats ?? {}) };
    const xgH = getVal(homeStats, 'expected_goals');
    const xgA = getVal(awayStats, 'expected_goals');
    if (xgH !== null && xgA !== null) nextStats.liveXg = [xgH, xgA];
    const possH = getVal(homeStats, 'Ball Possession');
    const possA = getVal(awayStats, 'Ball Possession');
    if (!nextStats.possession && possH !== null && possA !== null) nextStats.possession = [possH, possA];
    const shotsH = getVal(homeStats, 'Total Shots');
    const shotsA = getVal(awayStats, 'Total Shots');
    if (!nextStats.totalShots && shotsH !== null && shotsA !== null) nextStats.totalShots = [shotsH, shotsA];
    const sotH = getVal(homeStats, 'Shots on Goal');
    const sotA = getVal(awayStats, 'Shots on Goal');
    if (!nextStats.shotsOnTarget && sotH !== null && sotA !== null) nextStats.shotsOnTarget = [sotH, sotA];
    const corH = getVal(homeStats, 'Corner Kicks');
    const corA = getVal(awayStats, 'Corner Kicks');
    if (!nextStats.corners && corH !== null && corA !== null) nextStats.corners = [corH, corA];
    const ycH = getVal(homeStats, 'Yellow Cards');
    const ycA = getVal(awayStats, 'Yellow Cards');
    if (!nextStats.yellowCards && ycH !== null && ycA !== null) nextStats.yellowCards = [ycH, ycA];
    const rcH = getVal(homeStats, 'Red Cards');
    const rcA = getVal(awayStats, 'Red Cards');
    if (!nextStats.redCards && rcH !== null && rcA !== null) nextStats.redCards = [rcH, rcA];

    if (Object.keys(nextStats).length > 0) {
      game.stats = nextStats;
      if (!game.sources.includes('api-sports')) game.sources.push('api-sports');
    }
  } catch {
    // Optional enrichment hook: fail silently so primary data still renders
  }
}

async function enrichWithOddsApi(game: EnrichedLiveGame, apiKey: string): Promise<void> {
  const oddsSport = ODDS_API_SPORT_MAP[game.league];
  if (!oddsSport) return;
  try {
    const url = `https://api.the-odds-api.com/v4/sports/${encodeURIComponent(oddsSport)}/odds/?apiKey=${encodeURIComponent(apiKey)}&regions=eu,us&markets=h2h,spreads,totals&oddsFormat=decimal`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return;
    const events = (await res.json()) as Array<{
      home_team?: string;
      away_team?: string;
      bookmakers?: Array<{
        title?: string;
        markets?: Array<{
          key?: string;
          outcomes?: Array<{ name?: string; price?: number; point?: number }>;
        }>;
      }>;
    }>;
    const match = events.find(
      (e) =>
        teamsRoughlyMatch(e.home_team ?? '', game.home.name) &&
        teamsRoughlyMatch(e.away_team ?? '', game.away.name),
    );
    const book = match?.bookmakers?.[0];
    if (!book?.markets) return;

    const h2h = book.markets.find((m) => m.key === 'h2h')?.outcomes ?? [];
    const spreads = book.markets.find((m) => m.key === 'spreads')?.outcomes ?? [];
    const totals = book.markets.find((m) => m.key === 'totals')?.outcomes ?? [];

    const homeML = h2h.find((o) => teamsRoughlyMatch(o.name ?? '', game.home.name))?.price;
    const awayML = h2h.find((o) => teamsRoughlyMatch(o.name ?? '', game.away.name))?.price;
    const draw = h2h.find((o) => (o.name ?? '').toLowerCase() === 'draw')?.price;

    const homeSp = spreads.find((o) => teamsRoughlyMatch(o.name ?? '', game.home.name));
    const awaySp = spreads.find((o) => teamsRoughlyMatch(o.name ?? '', game.away.name));
    const overTot = totals.find((o) => (o.name ?? '').toLowerCase() === 'over');
    const underTot = totals.find((o) => (o.name ?? '').toLowerCase() === 'under');

    game.liveOdds = {
      bookmaker: book.title ?? 'The Odds API',
      ...(typeof homeML === 'number' ? { homeML } : {}),
      ...(typeof awayML === 'number' ? { awayML } : {}),
      ...(typeof draw === 'number' ? { draw } : {}),
      ...(typeof homeSp?.point === 'number' && typeof homeSp.price === 'number' && typeof awaySp?.price === 'number'
        ? { spread: { line: homeSp.point, home: homeSp.price, away: awaySp.price } }
        : {}),
      ...(typeof overTot?.point === 'number' && typeof overTot.price === 'number' && typeof underTot?.price === 'number'
        ? { total: { line: overTot.point, over: overTot.price, under: underTot.price } }
        : {}),
    };
    if (!game.sources.includes('odds-api')) game.sources.push('odds-api');
  } catch {
    // Optional enrichment hook: fail silently so ESPN data still renders
  }
}

async function runSecondaryEnrichmentHooks(enriched: EnrichedLiveGame, include1xBetLink: boolean): Promise<void> {
  const sportApiKey = process.env.SPORTAPI_KEY?.trim();
  const apiSportsKey = process.env.API_SPORTS_KEY?.trim();
  const oddsApiKey = process.env.ODDS_API_KEY?.trim();
  const hooks: Promise<void>[] = [];
  if (include1xBetLink) hooks.push(enrichWith1xBetDirectUrl(enriched));
  if (enriched.sport === 'basketball') hooks.push(enrichWithNbaCdn(enriched));
  if (sportApiKey) hooks.push(enrichWithSportApi(enriched, sportApiKey));
  if (apiSportsKey) hooks.push(enrichWithApiSports(enriched, apiSportsKey));
  if (oddsApiKey) hooks.push(enrichWithOddsApi(enriched, oddsApiKey));
  if (hooks.length > 0) {
    await Promise.allSettled(hooks);
  }
}

const enrichedGameCache = new Map<string, { expiresAt: number; data: EnrichedLiveGame }>();

export async function fetchEnrichedLiveGame(
  sport: SportKey,
  league: string,
  eventId: string,
  forceRefresh = false,
): Promise<EnrichedLiveGame> {
  const leagueMeta = ALLOWED_LEAGUES[sport]?.[league];
  if (!leagueMeta) {
    throw new Error(`Unsupported league "${league}" for sport "${sport}".`);
  }
  if (!/^\d+$/.test(eventId)) {
    throw new Error('Invalid eventId parameter.');
  }

  const cacheKey = `${sport}:${league}:${eventId}`;
  const now = Date.now();
  const cached = enrichedGameCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > now) {
    return cached.data;
  }

  if (sport === 'football' && leagueMeta.provider === '1xbet') {
    const enriched = await fetch1xBetFootballEnrichedGame(eventId, forceRefresh);
    await runSecondaryEnrichmentHooks(enriched, false);
    const ttlMs = enriched.status === 'live' ? 15_000 : 60_000;
    enrichedGameCache.set(cacheKey, { expiresAt: now + ttlMs, data: enriched });
    return enriched;
  }

  if (sport === 'basketball' && leagueMeta.provider === '1xbet') {
    const enriched = await fetch1xBetBasketballEnrichedGame(eventId, forceRefresh);
    await runSecondaryEnrichmentHooks(enriched, false);
    const ttlMs = enriched.status === 'live' ? 15_000 : 60_000;
    enrichedGameCache.set(cacheKey, { expiresAt: now + ttlMs, data: enriched });
    return enriched;
  }

  if (sport === 'basketball' && leagueMeta.provider === 'api-sports') {
    const apiSportsKey = process.env.API_SPORTS_KEY?.trim();
    if (oneXBetBasketballEventMap.has(eventId) || !apiSportsKey) {
      try {
        const enriched = await fetch1xBetBasketballEnrichedGame(eventId, forceRefresh);
        enriched.league = league;
        await runSecondaryEnrichmentHooks(enriched, false);
        const ttlMs = enriched.status === 'live' ? 15_000 : 60_000;
        enrichedGameCache.set(cacheKey, { expiresAt: now + ttlMs, data: enriched });
        return enriched;
      } catch (err) {
        if (!apiSportsKey) {
          throw err instanceof Error ? err : new Error(`Live match center for ${leagueMeta.label} requires API_SPORTS_KEY or an active 1xBet event.`);
        }
      }
    }
    const enriched = await fetchApiSportsBasketballEnrichedGame(league, eventId, apiSportsKey!);
    const ttlMs = enriched.status === 'live' ? 20_000 : 90_000;
    enrichedGameCache.set(cacheKey, { expiresAt: now + ttlMs, data: enriched });
    return enriched;
  }

  const summaryPath = `/apis/site/v2/sports/${leagueMeta.espnSport}/${league}/summary?event=${encodeURIComponent(eventId)}`;
  try {
    const payload = await fetchEspnJson<EspnSummaryPayload>(summaryPath);
    const enriched = parseEspnSummaryToEnrichedGame(payload, sport, league, eventId);
    await runSecondaryEnrichmentHooks(enriched, true);

    const ttlMs = enriched.status === 'live' ? 20_000 : 90_000;
    enrichedGameCache.set(cacheKey, { expiresAt: now + ttlMs, data: enriched });
    return enriched;
  } catch (err) {
    if (cached) return cached.data;
    throw err;
  }
}

export interface LiveGamesAggregatedResponse {
  sport: SportKey;
  updatedAt: string;
  liveCount: number;
  totalCount: number;
  providersUsed: LiveProviderSource[];
  matches: LiveMatch[];
}

/**
 * Pure multi-provider deduplication and merging helper:
 * merges overlapping games from ESPN, 1xBet Global, NBA Live CDN, and keyed feeds
 * while preserving exact 1xBet deep links, live odds, logos, period splits, and quick stats.
 */
export function mergeMultiProviderLiveMatches(batches: LiveMatch[][]): LiveMatch[] {
  const merged: LiveMatch[] = [];

  for (const batch of batches) {
    for (const incoming of batch) {
      const existing = merged.find(
        (m) =>
          teamsRoughlyMatch(m.homeTeamName, incoming.homeTeamName) &&
          teamsRoughlyMatch(m.awayTeamName, incoming.awayTeamName),
      );

      if (!existing) {
        merged.push({
          ...incoming,
          sources: incoming.sources ? [...incoming.sources] : undefined,
          quickStats: incoming.quickStats ? [...incoming.quickStats] : undefined,
        });
        continue;
      }

      const combinedSources = new Set<LiveProviderSource>([
        ...(existing.sources ?? []),
        ...(incoming.sources ?? []),
      ]);
      if (combinedSources.size > 0) {
        existing.sources = Array.from(combinedSources);
      }

      if (existing.state !== 'in' && incoming.state === 'in') {
        existing.state = 'in';
        existing.statusText = incoming.statusText;
        existing.homeScore = incoming.homeScore;
        existing.awayScore = incoming.awayScore;
        existing.liveMinute = incoming.liveMinute ?? existing.liveMinute;
      }
      if (!existing.homeLogo && incoming.homeLogo) existing.homeLogo = incoming.homeLogo;
      if (!existing.awayLogo && incoming.awayLogo) existing.awayLogo = incoming.awayLogo;
      if (!existing.homeRecord && incoming.homeRecord) existing.homeRecord = incoming.homeRecord;
      if (!existing.awayRecord && incoming.awayRecord) existing.awayRecord = incoming.awayRecord;
      if (!existing.leagueLabel && incoming.leagueLabel) existing.leagueLabel = incoming.leagueLabel;
      if (!existing.oneXBetUrl && incoming.oneXBetUrl) existing.oneXBetUrl = incoming.oneXBetUrl;
      if (!existing.topLeader && incoming.topLeader) existing.topLeader = incoming.topLeader;

      if (
        incoming.periodScores &&
        (!existing.periodScores ||
          incoming.periodScores.home.length > existing.periodScores.home.length)
      ) {
        existing.periodScores = incoming.periodScores;
      }

      if (incoming.quickStats && incoming.quickStats.length > 0) {
        const current = existing.quickStats ?? [];
        const seenLabels = new Set(current.map((q) => q.label.toLowerCase()));
        for (const q of incoming.quickStats) {
          if (!seenLabels.has(q.label.toLowerCase())) {
            current.push(q);
            seenLabels.add(q.label.toLowerCase());
          }
        }
        existing.quickStats = current.slice(0, 6);
      }

      if (incoming.odds) {
        if (!existing.odds) {
          existing.odds = { ...incoming.odds };
        } else {
          existing.odds = {
            homeDecimal: existing.odds.homeDecimal ?? incoming.odds.homeDecimal,
            drawDecimal: existing.odds.drawDecimal ?? incoming.odds.drawDecimal,
            awayDecimal: existing.odds.awayDecimal ?? incoming.odds.awayDecimal,
            overUnderLine: existing.odds.overUnderLine ?? incoming.odds.overUnderLine,
            homeSpread: existing.odds.homeSpread ?? incoming.odds.homeSpread,
          };
        }
      }
    }
  }

  const rank = (s: LiveMatch['state']): number => (s === 'in' ? 0 : s === 'pre' ? 1 : 2);
  merged.sort((a, b) => {
    const rDiff = rank(a.state) - rank(b.state);
    if (rDiff !== 0) return rDiff;
    const srcDiff = (b.sources?.length ?? 0) - (a.sources?.length ?? 0);
    if (srcDiff !== 0) return srcDiff;
    return (b.quickStats?.length ?? 0) - (a.quickStats?.length ?? 0);
  });
  return merged;
}

const aggregatedLiveGamesCache = new Map<string, { expiresAt: number; data: LiveGamesAggregatedResponse }>();

export async function fetchAggregatedLiveGames(
  sport: SportKey,
  league?: string,
  liveOnly = false,
  forceRefresh = false,
): Promise<LiveGamesAggregatedResponse> {
  const normalizedLeague = league && league in ALLOWED_LEAGUES[sport] ? league : 'all';
  const cacheKey = `${sport}:${normalizedLeague}:${liveOnly ? 'live' : 'all'}`;
  const now = Date.now();
  const cached = aggregatedLiveGamesCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > now) {
    return cached.data;
  }

  const batches: LiveMatch[][] = [];

  if (normalizedLeague !== 'all' && normalizedLeague !== '1xbet-all') {
    const [primaryRes, oneXBetRes, nbaCdnRes] = await Promise.allSettled([
      fetchLeagueLiveData(sport, normalizedLeague, forceRefresh),
      fetchLeagueLiveData(sport, '1xbet-all', false),
      sport === 'basketball' && normalizedLeague === 'nba' ? fetchNbaCdnScoreboard(forceRefresh) : Promise.resolve([]),
    ]);
    if (primaryRes.status === 'fulfilled') {
      const lgLabel = ALLOWED_LEAGUES[sport][normalizedLeague]?.label ?? normalizedLeague;
      batches.push(
        primaryRes.value.matches.map((m) => ({
          ...m,
          leagueKey: m.leagueKey ?? normalizedLeague,
          leagueLabel: m.leagueLabel ?? lgLabel,
          sources: m.sources ?? ['espn'],
        })),
      );
    }
    if (nbaCdnRes.status === 'fulfilled' && nbaCdnRes.value.length > 0) {
      batches.push(
        nbaCdnRes.value.map((g) => ({
          id: g.gameId,
          shortName: `${g.awayName} @ ${g.homeName}`,
          statusText: g.statusText,
          state: g.state,
          liveMinute: null,
          homeTeamId: `nbacdn-${g.gameId}-h`,
          homeTeamName: g.homeName,
          homeScore: g.state === 'pre' ? '' : String(g.homeScore),
          awayTeamId: `nbacdn-${g.gameId}-a`,
          awayTeamName: g.awayName,
          awayScore: g.state === 'pre' ? '' : String(g.awayScore),
          odds: null,
          leagueKey: 'nba',
          leagueLabel: 'NBA',
          sources: ['nba-cdn'],
          homeRecord: g.homeRecord || undefined,
          awayRecord: g.awayRecord || undefined,
          periodScores:
            g.homePeriods.length > 0 || g.awayPeriods.length > 0
              ? { home: g.homePeriods, away: g.awayPeriods }
              : undefined,
          topLeader: [
            g.homeLeader ? `${g.homeLeader.name} (${g.homeLeader.pts ?? 0}p/${g.homeLeader.reb ?? 0}r/${g.homeLeader.ast ?? 0}a)` : '',
            g.awayLeader ? `${g.awayLeader.name} (${g.awayLeader.pts ?? 0}p/${g.awayLeader.reb ?? 0}r/${g.awayLeader.ast ?? 0}a)` : '',
          ]
            .filter(Boolean)
            .join(' • ') || undefined,
        })),
      );
    }
    if (oneXBetRes.status === 'fulfilled' && batches.length > 0) {
      // Only merge matching 1xBet entries into the selected league so we don't pollute a single-league view
      const primary = batches[0];
      const matching1xBet = oneXBetRes.value.matches.filter((xm) =>
        primary.some(
          (pm) =>
            teamsRoughlyMatch(pm.homeTeamName, xm.homeTeamName) &&
            teamsRoughlyMatch(pm.awayTeamName, xm.awayTeamName),
        ),
      );
      if (matching1xBet.length > 0) batches.push(matching1xBet);
    }
  } else {
    const espnLeagues =
      sport === 'football'
        ? (['eng.1', 'esp.1', 'ita.1', 'ger.1', 'fra.1', 'uefa.champions', 'uefa.europa', 'usa.1', 'bra.1'] as const)
        : (['nba', 'mens-college-basketball', 'womens-college-basketball', 'euroleague', 'nbl', 'wnba', 'nba-development'] as const);

    const [oneXBetRes, espnResults, nbaCdnRes] = await Promise.all([
      fetchLeagueLiveData(sport, '1xbet-all', forceRefresh).catch(() => null),
      Promise.allSettled(
        espnLeagues.map(async (lg) => ({
          lg,
          data: await fetchLeagueLiveData(sport, lg, false),
        })),
      ),
      sport === 'basketball' ? fetchNbaCdnScoreboard(forceRefresh) : Promise.resolve([]),
    ]);

    for (const r of espnResults) {
      if (r.status !== 'fulfilled') continue;
      const { lg, data } = r.value;
      const lgLabel = ALLOWED_LEAGUES[sport][lg]?.label ?? data.leagueName;
      batches.push(
        data.matches.map((m) => ({
          ...m,
          leagueKey: lg,
          leagueLabel: lgLabel,
          sources: m.sources ?? ['espn'],
        })),
      );
    }

    if (nbaCdnRes.length > 0) {
      batches.push(
        nbaCdnRes.map((g) => ({
          id: g.gameId,
          shortName: `${g.awayName} @ ${g.homeName}`,
          statusText: g.statusText,
          state: g.state,
          liveMinute: null,
          homeTeamId: `nbacdn-${g.gameId}-h`,
          homeTeamName: g.homeName,
          homeScore: g.state === 'pre' ? '' : String(g.homeScore),
          awayTeamId: `nbacdn-${g.gameId}-a`,
          awayTeamName: g.awayName,
          awayScore: g.state === 'pre' ? '' : String(g.awayScore),
          odds: null,
          leagueKey: 'nba',
          leagueLabel: 'NBA',
          sources: ['nba-cdn'],
          homeRecord: g.homeRecord || undefined,
          awayRecord: g.awayRecord || undefined,
          periodScores:
            g.homePeriods.length > 0 || g.awayPeriods.length > 0
              ? { home: g.homePeriods, away: g.awayPeriods }
              : undefined,
          topLeader: [
            g.homeLeader ? `${g.homeLeader.name} (${g.homeLeader.pts ?? 0}p/${g.homeLeader.reb ?? 0}r/${g.homeLeader.ast ?? 0}a)` : '',
            g.awayLeader ? `${g.awayLeader.name} (${g.awayLeader.pts ?? 0}p/${g.awayLeader.reb ?? 0}r/${g.awayLeader.ast ?? 0}a)` : '',
          ]
            .filter(Boolean)
            .join(' • ') || undefined,
        })),
      );
    }

    if (oneXBetRes && oneXBetRes.matches.length > 0) {
      batches.push(oneXBetRes.matches);
    }
  }

  let matches = mergeMultiProviderLiveMatches(batches);
  if (liveOnly) {
    matches = matches.filter((m) => m.state === 'in');
  }

  const providersSet = new Set<LiveProviderSource>();
  for (const m of matches) {
    for (const s of m.sources ?? []) providersSet.add(s);
  }

  const response: LiveGamesAggregatedResponse = {
    sport,
    updatedAt: new Date().toISOString(),
    liveCount: matches.filter((m) => m.state === 'in').length,
    totalCount: matches.length,
    providersUsed: Array.from(providersSet),
    matches,
  };

  aggregatedLiveGamesCache.set(cacheKey, { expiresAt: now + 20_000, data: response });
  return response;
}

// ============================================================================
// Asian / Local Basketball Leagues (PBA, KBL, Japan B.League / JBL)
// Built-in team baselines + live API-Sports Basketball integration when
// API_SPORTS_KEY is configured.
// ============================================================================

const ASIAN_BASKETBALL_TEAMS: Record<string, LiveTeamStats[]> = {
  pba: [
    { id: 'pba-gsm', name: 'Barangay Ginebra San Miguel', shortName: 'Ginebra', record: 'PBA', gamesPlayed: 11, avgScored: 101.4, avgAllowed: 94.8 },
    { id: 'pba-smb', name: 'San Miguel Beermen', shortName: 'San Miguel', record: 'PBA', gamesPlayed: 11, avgScored: 105.2, avgAllowed: 97.5 },
    { id: 'pba-tnt', name: 'TNT Tropang Giga', shortName: 'TNT', record: 'PBA', gamesPlayed: 11, avgScored: 100.8, avgAllowed: 93.2 },
    { id: 'pba-mer', name: 'Meralco Bolts', shortName: 'Meralco', record: 'PBA', gamesPlayed: 11, avgScored: 96.4, avgAllowed: 92.6 },
    { id: 'pba-mag', name: 'Magnolia Chicken Timplados Hotshots', shortName: 'Magnolia', record: 'PBA', gamesPlayed: 11, avgScored: 97.8, avgAllowed: 93.9 },
    { id: 'pba-ros', name: 'Rain or Shine Elasto Painters', shortName: 'Rain or Shine', record: 'PBA', gamesPlayed: 11, avgScored: 103.5, avgAllowed: 101.2 },
    { id: 'pba-con', name: 'Converge FiberXers', shortName: 'Converge', record: 'PBA', gamesPlayed: 11, avgScored: 101.9, avgAllowed: 100.4 },
    { id: 'pba-nlex', name: 'NLEX Road Warriors', shortName: 'NLEX', record: 'PBA', gamesPlayed: 11, avgScored: 98.2, avgAllowed: 98.7 },
    { id: 'pba-np', name: 'NorthPort Batang Pier', shortName: 'NorthPort', record: 'PBA', gamesPlayed: 11, avgScored: 99.6, avgAllowed: 101.5 },
    { id: 'pba-phx', name: 'Phoenix Fuel Masters', shortName: 'Phoenix', record: 'PBA', gamesPlayed: 11, avgScored: 95.3, avgAllowed: 100.8 },
    { id: 'pba-bw', name: 'Blackwater Bossing', shortName: 'Blackwater', record: 'PBA', gamesPlayed: 11, avgScored: 93.1, avgAllowed: 102.4 },
    { id: 'pba-tf', name: 'Terrafirma Dyip', shortName: 'Terrafirma', record: 'PBA', gamesPlayed: 11, avgScored: 91.8, avgAllowed: 104.2 },
  ],
  kbl: [
    { id: 'kbl-sk', name: 'Seoul SK Knights', shortName: 'Seoul SK', record: 'KBL', gamesPlayed: 20, avgScored: 82.4, avgAllowed: 76.1 },
    { id: 'kbl-lg', name: 'Changwon LG Sakers', shortName: 'Changwon LG', record: 'KBL', gamesPlayed: 20, avgScored: 80.8, avgAllowed: 75.5 },
    { id: 'kbl-mob', name: 'Ulsan Hyundai Mobis Phoebus', shortName: 'Hyundai Mobis', record: 'KBL', gamesPlayed: 20, avgScored: 81.9, avgAllowed: 78.2 },
    { id: 'kbl-db', name: 'Wonju DB Promy', shortName: 'Wonju DB', record: 'KBL', gamesPlayed: 20, avgScored: 83.2, avgAllowed: 79.4 },
    { id: 'kbl-kt', name: 'Suwon KT Sonicboom', shortName: 'Suwon KT', record: 'KBL', gamesPlayed: 20, avgScored: 79.7, avgAllowed: 77.9 },
    { id: 'kbl-kcc', name: 'Busan KCC Egis', shortName: 'Busan KCC', record: 'KBL', gamesPlayed: 20, avgScored: 81.5, avgAllowed: 80.3 },
    { id: 'kbl-kogas', name: 'Daegu KOGAS Pegasus', shortName: 'Daegu KOGAS', record: 'KBL', gamesPlayed: 20, avgScored: 78.9, avgAllowed: 78.4 },
    { id: 'kbl-jkj', name: 'Anyang Jung Kwan Jang Red Boosters', shortName: 'Anyang JKJ', record: 'KBL', gamesPlayed: 20, avgScored: 77.6, avgAllowed: 80.1 },
    { id: 'kbl-sono', name: 'Goyang Sono Skygunners', shortName: 'Goyang Sono', record: 'KBL', gamesPlayed: 20, avgScored: 76.8, avgAllowed: 81.2 },
    { id: 'kbl-sam', name: 'Seoul Samsung Thunders', shortName: 'Seoul Samsung', record: 'KBL', gamesPlayed: 20, avgScored: 75.4, avgAllowed: 82.6 },
  ],
  jbl: [
    { id: 'jbl-ryu', name: 'Ryukyu Golden Kings', shortName: 'Ryukyu', record: 'B1', gamesPlayed: 20, avgScored: 83.1, avgAllowed: 75.8 },
    { id: 'jbl-alv', name: 'Alvark Tokyo', shortName: 'Alvark Tokyo', record: 'B1', gamesPlayed: 20, avgScored: 82.5, avgAllowed: 74.9 },
    { id: 'jbl-uts', name: 'Utsunomiya Brex', shortName: 'Utsunomiya', record: 'B1', gamesPlayed: 20, avgScored: 83.8, avgAllowed: 76.2 },
    { id: 'jbl-chi', name: 'Chiba Jets', shortName: 'Chiba Jets', record: 'B1', gamesPlayed: 20, avgScored: 85.4, avgAllowed: 78.6 },
    { id: 'jbl-san', name: 'San-en NeoPhoenix', shortName: 'San-en', record: 'B1', gamesPlayed: 20, avgScored: 86.2, avgAllowed: 79.4 },
    { id: 'jbl-nag', name: 'Nagoya Diamond Dolphins', shortName: 'Nagoya DD', record: 'B1', gamesPlayed: 20, avgScored: 82.9, avgAllowed: 78.5 },
    { id: 'jbl-hir', name: 'Hiroshima Dragonflies', shortName: 'Hiroshima', record: 'B1', gamesPlayed: 20, avgScored: 81.3, avgAllowed: 77.9 },
    { id: 'jbl-shi', name: 'Shimane Susanoo Magic', shortName: 'Shimane', record: 'B1', gamesPlayed: 20, avgScored: 82.1, avgAllowed: 78.8 },
    { id: 'jbl-mik', name: 'SeaHorses Mikawa', shortName: 'Mikawa', record: 'B1', gamesPlayed: 20, avgScored: 80.7, avgAllowed: 78.2 },
    { id: 'jbl-gun', name: 'Gunma Crane Thunders', shortName: 'Gunma', record: 'B1', gamesPlayed: 20, avgScored: 81.0, avgAllowed: 79.1 },
    { id: 'jbl-kaw', name: 'Kawasaki Brave Thunders', shortName: 'Kawasaki', record: 'B1', gamesPlayed: 20, avgScored: 79.8, avgAllowed: 80.4 },
    { id: 'jbl-yok', name: 'Yokohama B-Corsairs', shortName: 'Yokohama BC', record: 'B1', gamesPlayed: 20, avgScored: 78.5, avgAllowed: 81.2 },
    { id: 'jbl-osa', name: 'Osaka Evessa', shortName: 'Osaka Evessa', record: 'B1', gamesPlayed: 20, avgScored: 79.2, avgAllowed: 81.7 },
    { id: 'jbl-aki', name: 'Akita Northern Happinets', shortName: 'Akita', record: 'B1', gamesPlayed: 20, avgScored: 76.9, avgAllowed: 80.6 },
  ],
};

interface ApiSportsBasketballGame {
  id?: number;
  date?: string;
  status?: { long?: string; short?: string; timer?: string | null };
  teams?: {
    home?: { id?: number; name?: string; logo?: string };
    away?: { id?: number; name?: string; logo?: string };
  };
  scores?: {
    home?: {
      quarter_1?: number | null;
      quarter_2?: number | null;
      quarter_3?: number | null;
      quarter_4?: number | null;
      over_time?: number | null;
      total?: number | null;
    };
    away?: {
      quarter_1?: number | null;
      quarter_2?: number | null;
      quarter_3?: number | null;
      quarter_4?: number | null;
      over_time?: number | null;
      total?: number | null;
    };
  };
}

export function parseApiSportsBasketballGames(games: ApiSportsBasketballGame[]): LiveMatch[] {
  const matches: LiveMatch[] = [];
  for (const g of games) {
    const id = g.id ? String(g.id) : '';
    const homeId = g.teams?.home?.id ? String(g.teams.home.id) : '';
    const awayId = g.teams?.away?.id ? String(g.teams.away.id) : '';
    const homeName = g.teams?.home?.name ?? '';
    const awayName = g.teams?.away?.name ?? '';
    if (!id || !homeId || !awayId || !homeName || !awayName) continue;

    const shortSt = (g.status?.short ?? 'NS').toUpperCase();
    const isLive = ['Q1', 'Q2', 'Q3', 'Q4', 'OT', 'BT', 'HT'].includes(shortSt);
    const isPost = ['FT', 'AOT', 'POST', 'CANC'].includes(shortSt);
    const state: 'pre' | 'in' | 'post' = isLive ? 'in' : isPost ? 'post' : 'pre';

    const phTime = state === 'pre' ? formatPhilippineTime(g.date) : null;
    const statusText =
      state === 'in'
        ? `${shortSt}${g.status?.timer ? ` ${g.status.timer}'` : ''}`
        : phTime ?? g.status?.long ?? shortSt;

    matches.push({
      id,
      shortName: `${awayName} @ ${homeName}`,
      statusText,
      state,
      liveMinute: null,
      homeTeamId: homeId,
      homeTeamName: homeName,
      homeScore: String(g.scores?.home?.total ?? 0),
      awayTeamId: awayId,
      awayTeamName: awayName,
      awayScore: String(g.scores?.away?.total ?? 0),
      odds: null,
    });
  }
  return matches;
}

export function parseApiSportsBasketballEnrichedGame(
  g: ApiSportsBasketballGame,
  league: string,
): EnrichedLiveGame {
  const shortSt = (g.status?.short ?? 'NS').toUpperCase();
  let status: EnrichedLiveGame['status'] = 'scheduled';
  if (['FT', 'AOT'].includes(shortSt)) status = 'final';
  else if (shortSt === 'HT') status = 'halftime';
  else if (['Q1', 'Q2', 'Q3', 'Q4', 'OT', 'BT'].includes(shortSt)) status = 'live';

  const clock =
    status === 'scheduled'
      ? formatPhilippineTime(g.date) ?? (g.status?.long ?? 'Scheduled')
      : `${shortSt}${g.status?.timer ? ` ${g.status.timer}'` : ''}`;

  const collectQuarters = (s: NonNullable<ApiSportsBasketballGame['scores']>['home']): number[] =>
    [s?.quarter_1, s?.quarter_2, s?.quarter_3, s?.quarter_4, s?.over_time].filter(
      (n): n is number => typeof n === 'number' && Number.isFinite(n),
    );

  return {
    id: String(g.id ?? ''),
    sport: 'basketball',
    league,
    status,
    clock,
    home: {
      id: g.teams?.home?.id ? String(g.teams.home.id) : undefined,
      name: g.teams?.home?.name ?? 'Home',
      logo: g.teams?.home?.logo ?? '',
      score: g.scores?.home?.total ?? 0,
      periodScores: collectQuarters(g.scores?.home),
      record: '',
    },
    away: {
      id: g.teams?.away?.id ? String(g.teams.away.id) : undefined,
      name: g.teams?.away?.name ?? 'Away',
      logo: g.teams?.away?.logo ?? '',
      score: g.scores?.away?.total ?? 0,
      periodScores: collectQuarters(g.scores?.away),
      record: '',
    },
    sources: ['api-sports'],
  };
}

async function fetchApiSportsBasketballEnrichedGame(
  league: string,
  eventId: string,
  apiKey: string,
): Promise<EnrichedLiveGame> {
  const res = await fetch(`https://v1.basketball.api-sports.io/games?id=${encodeURIComponent(eventId)}`, {
    headers: { 'x-apisports-key': apiKey, Accept: 'application/json' },
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw new Error(`API-Sports Basketball request failed (${res.status})`);
  const json = (await res.json()) as { response?: ApiSportsBasketballGame[] };
  const game = json.response?.[0];
  if (!game) throw new Error('Game not found on API-Sports Basketball.');
  return parseApiSportsBasketballEnrichedGame(game, league);
}

function getManilaDateIso(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

export function matchesAsianBasketballLeague(
  league: string,
  subLeagueName: string,
  homeName: string,
  awayName: string,
): boolean {
  const lg = subLeagueName.toLowerCase();
  const baseTeams = ASIAN_BASKETBALL_TEAMS[league] ?? [];
  const teamMatch =
    baseTeams.length > 0 &&
    (baseTeams.some((t) => teamsRoughlyMatch(t.name, homeName) || teamsRoughlyMatch(t.shortName, homeName)) ||
      baseTeams.some((t) => teamsRoughlyMatch(t.name, awayName) || teamsRoughlyMatch(t.shortName, awayName)));

  if (league === 'pba') {
    if (/\bpba\b|philippine\s+basketball\s+association|philippines\.?\s*pba/i.test(lg)) return true;
    return teamMatch;
  }
  if (league === 'kbl') {
    if (/(?<!w)\bkbl\b|korean?\s+basketball\s+league|(?:south\s+)?korea\.?\s*kbl/i.test(lg)) return true;
    return teamMatch;
  }
  if (league === 'jbl') {
    if (/\bb\.?\s*league\b|\bjbl\b|japan\.?\s*(?:b\.?\s*league|b1|b2|jbl)/i.test(lg)) return true;
    return teamMatch;
  }
  return false;
}

async function fetchAsianBasketballLeagueData(
  league: string,
  leagueName: string,
  apiSportsLeagueId: number,
): Promise<LeagueLiveResponse> {
  const baseTeams = (ASIAN_BASKETBALL_TEAMS[league] ?? []).map((t) => ({ ...t }));
  const teamById = new Map<string, LiveTeamStats>();
  for (const t of baseTeams) teamById.set(t.id, t);

  const defaultPpg = league === 'pba' ? 98.5 : 80.5;
  const matches: LiveMatch[] = [];
  const apiKey = process.env.API_SPORTS_KEY?.trim();

  const resolveOrRegisterTeam = (tid: string, tname: string, fallbackStats?: LiveTeamStats): string => {
    const matchedBase = baseTeams.find(
      (b) => teamsRoughlyMatch(b.name, tname) || teamsRoughlyMatch(b.shortName, tname),
    );
    if (matchedBase) return matchedBase.id;
    if (!teamById.has(tid)) {
      teamById.set(tid, {
        id: tid,
        name: tname,
        shortName: fallbackStats?.shortName ?? tname.slice(0, 16),
        record: fallbackStats?.record ?? league.toUpperCase(),
        gamesPlayed: fallbackStats?.gamesPlayed ?? 15,
        avgScored: fallbackStats?.avgScored ?? defaultPpg,
        avgAllowed: fallbackStats?.avgAllowed ?? defaultPpg,
      });
    }
    return tid;
  };

  if (apiKey && apiSportsLeagueId > 0) {
    try {
      const todayPht = getManilaDateIso();
      const res = await fetch(
        `https://v1.basketball.api-sports.io/games?league=${apiSportsLeagueId}&date=${todayPht}`,
        {
          headers: { 'x-apisports-key': apiKey, Accept: 'application/json' },
          signal: AbortSignal.timeout(7000),
        },
      );
      if (res.ok) {
        const json = (await res.json()) as { response?: ApiSportsBasketballGame[] };
        const parsed = parseApiSportsBasketballGames(json.response ?? []);
        for (const m of parsed) {
          const homeId = resolveOrRegisterTeam(m.homeTeamId, m.homeTeamName);
          const awayId = resolveOrRegisterTeam(m.awayTeamId, m.awayTeamName);
          matches.push({
            ...m,
            homeTeamId: homeId,
            awayTeamId: awayId,
            leagueKey: league,
            leagueLabel: leagueName,
            sources: ['api-sports'],
          });
        }
      }
    } catch {
      // Fall back to 1xBet + curated baseline teams cleanly
    }
  }

  // Pull live & upcoming PBA / KBL / B.League games from 1xBet global basketball feed (free, no key needed)
  try {
    const oneXData = await fetchLeagueLiveData('basketball', '1xbet-all', false);
    const oneXTeamsById = new Map(oneXData.teams.map((t) => [t.id, t]));
    for (const m of oneXData.matches) {
      const subLeague =
        oneXBetBasketballEventMap.get(m.id)?.leagueName ??
        m.leagueLabel ??
        m.statusText.split('•')[0]?.trim() ??
        '';
      if (!matchesAsianBasketballLeague(league, subLeague, m.homeTeamName, m.awayTeamName)) {
        continue;
      }
      const alreadyExists = matches.some(
        (existing) =>
          teamsRoughlyMatch(existing.homeTeamName, m.homeTeamName) &&
          teamsRoughlyMatch(existing.awayTeamName, m.awayTeamName),
      );
      if (alreadyExists) continue;

      const homeId = resolveOrRegisterTeam(m.homeTeamId, m.homeTeamName, oneXTeamsById.get(m.homeTeamId));
      const awayId = resolveOrRegisterTeam(m.awayTeamId, m.awayTeamName, oneXTeamsById.get(m.awayTeamId));
      matches.push({
        ...m,
        homeTeamId: homeId,
        awayTeamId: awayId,
        leagueKey: league,
        leagueLabel: subLeague || leagueName,
        sources: m.sources?.length ? m.sources : ['1xbet'],
      });
    }
  } catch {
    // 1xBet optional fallback: never break curated team selector
  }

  matches.sort((a, b) => {
    const rank = (s: LiveMatch['state']) => (s === 'in' ? 0 : s === 'pre' ? 1 : 2);
    return rank(a.state) - rank(b.state);
  });

  const teams = Array.from(teamById.values()).sort((a, b) => a.name.localeCompare(b.name));
  const avgScored =
    teams.length > 0
      ? Number((teams.reduce((sum, t) => sum + t.avgScored, 0) / teams.length).toFixed(1))
      : defaultPpg;

  return {
    sport: 'basketball',
    league,
    leagueName,
    updatedAt: new Date().toISOString(),
    leagueAvgScored: avgScored,
    teams,
    matches,
  };
}

// ============================================================================
// Table Tennis (1xBet LiveFeed & LineFeed API — sports=10)
// ============================================================================

export interface TableTennisSetScore {
  set: number;
  p1: number;
  p2: number;
}

export interface TableTennisOdds {
  p1Win: number | null;
  p2Win: number | null;
  handicapLine: number | null;
  p1HandicapOdds: number | null;
  p2HandicapOdds: number | null;
  totalLine: number | null;
  overOdds: number | null;
  underOdds: number | null;
}

export interface TableTennisMatch {
  id: string;
  leagueId?: string;
  league: string;
  directUrl?: string;
  state: 'live' | 'pre';
  statusText: string;
  startTimePht: string | null;
  player1: string;
  player2: string;
  bestOf: 5 | 7;
  setsP1: number;
  setsP2: number;
  currentSetP1: number;
  currentSetP2: number;
  setScores: TableTennisSetScore[];
  odds: TableTennisOdds;
  source: '1xbet' | 'preset';
}

export interface TableTennisBetSuggestion {
  id: string;
  matchId: string;
  league: string;
  player1: string;
  player2: string;
  state: 'live' | 'pre';
  statusText: string;
  setsP1: number;
  setsP2: number;
  currentSetP1: number;
  currentSetP2: number;
  bestOf: 5 | 7;
  pickLabel: string;
  marketGroup: 'Match Winner' | 'Points Handicap' | 'Total Points';
  modelProb: number;
  fairOdds: number;
  bookOdds: number | null;
  ev: number | null;
  kellyPct: number;
  verdict: 'LIVE VALUE' | 'VALUE BET' | 'STRONG LEAN';
  summary: string;
  p1PointProb: number;
  directUrl?: string;
}

export interface TableTennisSet2FarmPick {
  id: string;
  matchId: string;
  league: string;
  player1: string;
  player2: string;
  favoriteName: string;
  state: 'live' | 'pre';
  window: 'set1-live' | 'set2-live' | 'set3-live' | 'set4-live' | 'pre';
  targetSet?: number;
  statusText: string;
  setsP1: number;
  setsP2: number;
  currentSetP1: number;
  currentSetP2: number;
  set1Score: string | null;
  tier: 'safe' | 'value';
  strategyTag: string;
  momentumTag?:
    | 'DOMINANCE CARRYOVER'
    | 'LIYAMADO BOUNCE-BACK'
    | 'SET 1 DOMINANCE'
    | '2-0 SWEEP CARRYOVER'
    | '1-1 TIGHT OVER'
    | '0-2 BOUNCE-BACK'
    | 'EARLY DIP SNIPE'
    | 'S1 ACTION → U19.5'
    | null;
  circuitTier?: 'HIGH' | 'MED' | 'VOLATILE';
  isCoinFlip?: boolean;
  isTiltRisk?: boolean;
  under195Action?: {
    prob: number;
    fairOdds: number;
    verdict: 'WORTH IT' | 'LEAN' | 'SKIP';
    reason: string;
  };
  pickLabel: string;
  marketGroup:
    | 'Set 2 Safety HC'
    | 'Set 2 Winner'
    | 'Set 2 Handicap'
    | 'Set 2 Total'
    | 'Set 3 Safety HC'
    | 'Set 3 Winner'
    | 'Set 3 Total'
    | 'Set 4 Safety HC'
    | 'Set 4 Winner'
    | 'Set 4 Total'
    | 'Early Dip Snipe';
  modelProb: number;
  fairOdds: number;
  targetMinOdds: number;
  liveBookOdds?: number | null;
  liveEv?: number | null;
  isPlusEvNow?: boolean;
  liveVerified?: boolean;
  livePtsWon?: number;
  livePtsTotal?: number;
  expectedSet2Total: number;
  expectedSet2Margin: number;
  p1PointProb: number;
  summary: string;
  directUrl?: string;
}

export interface TableTennisLiveResponse {
  updatedAt: string;
  source: '1xbet' | 'fallback';
  mirrorUsed: string | null;
  notice: string | null;
  liveCount: number;
  matches: TableTennisMatch[];
  suggestions?: TableTennisBetSuggestion[];
  set2FarmPicks?: TableTennisSet2FarmPick[];
}

interface OneXBetEventRaw {
  I?: number;
  LI?: number;
  L?: string;
  LE?: string;
  O1?: string;
  O1E?: string;
  O2?: string;
  O2E?: string;
  S?: number;
  SC?: {
    CP?: number;
    CPS?: string;
    TS?: number;
    SLS?: string;
    FS?: { S1?: number; S2?: number };
    PS?: Array<{ Key?: number; Value?: { S1?: number; S2?: number; NF?: string } }>;
    ST?: Array<{ Key?: number; Value?: Array<{ ID?: number; S1?: string; S2?: string; N?: string }> }>;
  };
  E?: Array<{
    T?: number;
    C?: number;
    P?: number;
    G?: number;
  }>;
}

interface OneXBetFeedPayload {
  Success?: boolean;
  Value?: OneXBetEventRaw[];
}

function slugify1xBet(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function parse1xBetTableTennisFeed(
  payload: OneXBetFeedPayload,
  state: 'live' | 'pre',
): TableTennisMatch[] {
  const list = Array.isArray(payload.Value) ? payload.Value : [];
  const out: TableTennisMatch[] = [];

  for (const ev of list) {
    const id = ev.I !== undefined ? String(ev.I) : '';
    const p1 = (ev.O1E || ev.O1 || '').trim();
    const p2 = (ev.O2E || ev.O2 || '').trim();
    if (!id || !p1 || !p2) continue;

    const league = (ev.LE || ev.L || 'Table Tennis').trim();
    const upperLeague = league.toUpperCase();
    const bestOf: 5 | 7 =
      upperLeague.includes('WTT') || upperLeague.includes('OLYMPIC') || upperLeague.includes('WORLD CHAMPIONSHIP')
        ? 7
        : 5;

    const setsP1 = Number(ev.SC?.FS?.S1 ?? 0) || 0;
    const setsP2 = Number(ev.SC?.FS?.S2 ?? 0) || 0;
    const rawPs = Array.isArray(ev.SC?.PS) ? ev.SC.PS : [];
    const setScores: TableTennisSetScore[] = rawPs.map((ps, idx) => ({
      set: ps.Key ?? idx + 1,
      p1: Number(ps.Value?.S1 ?? 0) || 0,
      p2: Number(ps.Value?.S2 ?? 0) || 0,
    }));

    const activeSet = setScores.length > 0 ? setScores[setScores.length - 1] : null;
    const currentSetP1 = state === 'live' && activeSet ? activeSet.p1 : 0;
    const currentSetP2 = state === 'live' && activeSet ? activeSet.p2 : 0;

    const startTimePht =
      typeof ev.S === 'number' && ev.S > 0 ? formatPhilippineTime(new Date(ev.S * 1000).toISOString()) : null;
    const currentSetNum = ev.SC?.CP ?? (setScores.length > 0 ? setScores.length : 1);
    const statusText =
      state === 'live'
        ? `Set ${currentSetNum} • ${currentSetP1}–${currentSetP2}`
        : startTimePht ?? 'Scheduled';

    const oddsArr = Array.isArray(ev.E) ? ev.E : [];
    const findOdd = (t: number): { c: number | null; p: number | null } => {
      const m = oddsArr.find((o) => o.T === t && typeof o.C === 'number' && o.C > 1.01);
      return {
        c: m?.C ? Number(m.C.toFixed(2)) : null,
        p: typeof m?.P === 'number' && Number.isFinite(m.P) ? m.P : null,
      };
    };

    const p1Win = findOdd(1).c;
    const p2Win = findOdd(3).c;
    const hc1 = findOdd(7);
    const hc2 = findOdd(8);
    const totOver = findOdd(9);
    const totUnder = findOdd(10);

    const leagueId = ev.LI !== undefined ? String(ev.LI) : undefined;
    const feedSegment = state === 'live' ? 'live' : 'line';
    const leagueSlug = slugify1xBet(league);
    const matchSlug = slugify1xBet(`${p1} ${p2}`);
    const directUrl =
      leagueId && leagueSlug && matchSlug
        ? `https://1xbet-ph-mobi.com/en/${feedSegment}/table-tennis/${leagueId}-${leagueSlug}/${id}-${matchSlug}`
        : `https://1xbet-ph-mobi.com/en/${feedSegment}/table-tennis`;

    out.push({
      id,
      leagueId,
      league,
      directUrl,
      state,
      statusText,
      startTimePht,
      player1: p1,
      player2: p2,
      bestOf,
      setsP1,
      setsP2,
      currentSetP1,
      currentSetP2,
      setScores,
      odds: {
        p1Win,
        p2Win,
        handicapLine: hc1.p ?? (hc2.p !== null ? -hc2.p : null),
        p1HandicapOdds: hc1.c,
        p2HandicapOdds: hc2.c,
        totalLine: totOver.p ?? totUnder.p,
        overOdds: totOver.c,
        underOdds: totUnder.c,
      },
      source: '1xbet',
    });
  }

  return out;
}

const ONEXBET_MIRRORS = [
  'https://1xbet-ph-mobi.com/service-api',
  'https://1xbet.com/service-api',
  'https://1xbet.com',
  'https://melbet.com',
  'https://22bet.com',
] as const;

const TABLE_TENNIS_PRESETS: TableTennisMatch[] = [
  {
    id: 'preset-tt-1',
    league: 'TT Cup (Best of 5)',
    state: 'pre',
    statusText: 'Preset Matchup • Ready to Analyze',
    startTimePht: null,
    player1: 'Kolesnikov, D.',
    player2: 'Petrov, M.',
    bestOf: 5,
    setsP1: 0,
    setsP2: 0,
    currentSetP1: 0,
    currentSetP2: 0,
    setScores: [],
    odds: { p1Win: 1.72, p2Win: 2.08, handicapLine: -2.5, p1HandicapOdds: 1.88, p2HandicapOdds: 1.88, totalLine: 74.5, overOdds: 1.87, underOdds: 1.87 },
    source: 'preset',
  },
  {
    id: 'preset-tt-2',
    league: 'Czech Liga Pro (Best of 5)',
    state: 'pre',
    statusText: 'Preset Matchup • Ready to Analyze',
    startTimePht: null,
    player1: 'Novak, J.',
    player2: 'Svoboda, P.',
    bestOf: 5,
    setsP1: 0,
    setsP2: 0,
    currentSetP1: 0,
    currentSetP2: 0,
    setScores: [],
    odds: { p1Win: 1.55, p2Win: 2.38, handicapLine: -4.5, p1HandicapOdds: 1.90, p2HandicapOdds: 1.85, totalLine: 73.5, overOdds: 1.88, underOdds: 1.86 },
    source: 'preset',
  },
  {
    id: 'preset-tt-3',
    league: 'Setka Cup (Best of 5)',
    state: 'pre',
    statusText: 'Preset Matchup • Ready to Analyze',
    startTimePht: null,
    player1: 'Sydorenko, A.',
    player2: 'Kovalenko, V.',
    bestOf: 5,
    setsP1: 0,
    setsP2: 0,
    currentSetP1: 0,
    currentSetP2: 0,
    setScores: [],
    odds: { p1Win: 1.85, p2Win: 1.90, handicapLine: -1.5, p1HandicapOdds: 1.91, p2HandicapOdds: 1.85, totalLine: 75.5, overOdds: 1.85, underOdds: 1.90 },
    source: 'preset',
  },
  {
    id: 'preset-tt-4',
    league: 'WTT Star Contender (Best of 7)',
    state: 'pre',
    statusText: 'Preset Matchup • Ready to Analyze',
    startTimePht: null,
    player1: 'Fan Zhendong',
    player2: 'Harimoto, T.',
    bestOf: 7,
    setsP1: 0,
    setsP2: 0,
    currentSetP1: 0,
    currentSetP2: 0,
    setScores: [],
    odds: { p1Win: 1.42, p2Win: 2.75, handicapLine: -6.5, p1HandicapOdds: 1.90, p2HandicapOdds: 1.86, totalLine: 98.5, overOdds: 1.87, underOdds: 1.87 },
    source: 'preset',
  },
];

function inferTableTennisPointProbFromMatchOdds(
  p1WinOdds: number | null,
  p2WinOdds: number | null,
  bestOf: 5 | 7,
  liveState?: { setsP1: number; setsP2: number; currentSetP1: number; currentSetP2: number } | null,
): number {
  if (!p1WinOdds || !p2WinOdds || p1WinOdds <= 1.01 || p2WinOdds <= 1.01) return 0.5;
  const nv = noVigProbabilities([p1WinOdds, p2WinOdds]);
  const targetWin = nv[0] ?? 0.5;
  if (!Number.isFinite(targetWin)) return 0.5;
  const clampedTarget = Math.max(0.05, Math.min(0.95, targetWin));

  let lo = 0.28;
  let hi = 0.72;
  for (let i = 0; i < 16; i += 1) {
    const mid = (lo + hi) / 2;
    const res = computeTableTennisModel({
      p1PointProb: mid,
      bestOf,
      setHandicapLine: -1.5,
      pointHandicapLine: -1.5,
      totalPointsLine: 74.5,
      isLive: Boolean(liveState),
      currentP1Sets: liveState?.setsP1 ?? 0,
      currentP2Sets: liveState?.setsP2 ?? 0,
      currentSetP1Pts: liveState?.currentSetP1 ?? 0,
      currentSetP2Pts: liveState?.currentSetP2 ?? 0,
    });
    if (res.p1MatchWin < clampedTarget) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export function buildTableTennisSuggestions(matches: TableTennisMatch[]): TableTennisBetSuggestion[] {
  const out: TableTennisBetSuggestion[] = [];

  for (const m of matches) {
    const isLive = m.state === 'live';
    const completedP1 = m.setScores.reduce((acc, s) => acc + s.p1, 0);
    const completedP2 = m.setScores.reduce((acc, s) => acc + s.p2, 0);
    const totalPtsPlayed = completedP1 + completedP2 + (isLive ? m.currentSetP1 + m.currentSetP2 : 0);
    const p1PtsWon = completedP1 + (isLive ? m.currentSetP1 : 0);

    // Condition market-implied skill on actual live score so a 1-0 lead doesn't inflate skill
    const oddsPrior = inferTableTennisPointProbFromMatchOdds(
      m.odds.p1Win,
      m.odds.p2Win,
      m.bestOf,
      isLive
        ? {
            setsP1: m.setsP1,
            setsP2: m.setsP2,
            currentSetP1: m.currentSetP1,
            currentSetP2: m.currentSetP2,
          }
        : null,
    );
    const priorWeight = 28;
    const rawPost =
      totalPtsPlayed > 0
        ? (oddsPrior * priorWeight + p1PtsWon) / (priorWeight + totalPtsPlayed)
        : oddsPrior;
    const p1PointProb = Math.max(0.32, Math.min(0.68, 0.5 + (rawPost - 0.5) * 0.85));

    const pointHandicapLine = m.odds.handicapLine ?? -2.5;
    const totalPointsLine = m.odds.totalLine ?? (m.bestOf === 7 ? 98.5 : 74.5);

    const model = computeTableTennisModel({
      p1PointProb,
      bestOf: m.bestOf,
      setHandicapLine: -1.5,
      pointHandicapLine,
      totalPointsLine,
      isLive,
      currentP1Sets: m.setsP1,
      currentP2Sets: m.setsP2,
      currentSetP1Pts: m.currentSetP1,
      currentSetP2Pts: m.currentSetP2,
      completedPointsTotal: completedP1 + completedP2,
      completedPointMargin: completedP1 - completedP2,
    });

    const p1HcLabel = pointHandicapLine >= 0 ? `+${pointHandicapLine}` : `${pointHandicapLine}`;
    const p2HcVal = -pointHandicapLine;
    const p2HcLabel = p2HcVal >= 0 ? `+${p2HcVal}` : `${p2HcVal}`;

    const candidates: Array<{
      pickLabel: string;
      marketGroup: TableTennisBetSuggestion['marketGroup'];
      prob: number;
      bookOdds: number | null;
    }> = [
      { pickLabel: `${m.player1} W1`, marketGroup: 'Match Winner', prob: model.p1MatchWin, bookOdds: m.odds.p1Win },
      { pickLabel: `${m.player2} W2`, marketGroup: 'Match Winner', prob: model.p2MatchWin, bookOdds: m.odds.p2Win },
      {
        pickLabel: `${m.player1} (${p1HcLabel} Pts)`,
        marketGroup: 'Points Handicap',
        prob: model.p1PointHandicapCover,
        bookOdds: m.odds.handicapLine !== null ? m.odds.p1HandicapOdds : null,
      },
      {
        pickLabel: `${m.player2} (${p2HcLabel} Pts)`,
        marketGroup: 'Points Handicap',
        prob: model.p2PointHandicapCover,
        bookOdds: m.odds.handicapLine !== null ? m.odds.p2HandicapOdds : null,
      },
      {
        pickLabel: `Over ${totalPointsLine} Pts`,
        marketGroup: 'Total Points',
        prob: model.overTotalPoints,
        bookOdds: m.odds.totalLine !== null ? m.odds.overOdds : null,
      },
      {
        pickLabel: `Under ${totalPointsLine} Pts`,
        marketGroup: 'Total Points',
        prob: model.underTotalPoints,
        bookOdds: m.odds.totalLine !== null ? m.odds.underOdds : null,
      },
    ];

    let best: {
      pickLabel: string;
      marketGroup: TableTennisBetSuggestion['marketGroup'];
      prob: number;
      bookOdds: number | null;
      ev: number | null;
      kellyPct: number;
      score: number;
    } | null = null;

    for (const c of candidates) {
      if (c.prob < 0.25 || c.prob > 0.95) continue;
      const hasOdds = typeof c.bookOdds === 'number' && Number.isFinite(c.bookOdds) && c.bookOdds > 1.01;
      const ev = hasOdds ? expectedValue(c.prob, c.bookOdds!) : null;
      const kellyPct = hasOdds ? (kellyStakeFraction(c.prob, c.bookOdds!, 0.25) ?? 0) * 100 : 0;
      const score =
        ev !== null && ev > 0.015
          ? 1.5 + ev * 3 + (isLive ? 0.2 : 0)
          : ev !== null
            ? 0.6 + ev + c.prob * 0.4 + (isLive ? 0.1 : 0)
            : c.prob * 0.8 + (isLive ? 0.08 : 0);

      if (!best || score > best.score) {
        best = {
          pickLabel: c.pickLabel,
          marketGroup: c.marketGroup,
          prob: c.prob,
          bookOdds: hasOdds ? c.bookOdds! : null,
          ev,
          kellyPct: Number(kellyPct.toFixed(1)),
          score,
        };
      }
    }

    if (!best) continue;
    const verdict: TableTennisBetSuggestion['verdict'] =
      isLive && ((best.ev !== null && best.ev > 0.02) || best.prob >= 0.65)
        ? 'LIVE VALUE'
        : best.ev !== null && best.ev > 0.02
          ? 'VALUE BET'
          : 'STRONG LEAN';

    const scoreNote = isLive ? `Live Sets ${m.setsP1}–${m.setsP2} (Cur ${m.currentSetP1}–${m.currentSetP2}) • ` : `Bo${m.bestOf} • `;
    const summary = `${scoreNote}Est. P1 pt ${(p1PointProb * 100).toFixed(1)}% • Proj ${model.expectedTotalPoints.toFixed(1)} total pts (${model.expectedPointMargin >= 0 ? '+' : ''}${model.expectedPointMargin.toFixed(1)} margin)`;

    out.push({
      id: `tt-${m.id}-${best.marketGroup.toLowerCase().replace(/\s+/g, '-')}`,
      matchId: m.id,
      league: m.league,
      player1: m.player1,
      player2: m.player2,
      state: m.state,
      statusText: m.statusText,
      setsP1: m.setsP1,
      setsP2: m.setsP2,
      currentSetP1: m.currentSetP1,
      currentSetP2: m.currentSetP2,
      bestOf: m.bestOf,
      pickLabel: best.pickLabel,
      marketGroup: best.marketGroup,
      modelProb: best.prob,
      fairOdds: Number((1 / best.prob).toFixed(2)),
      bookOdds: best.bookOdds,
      ev: best.ev,
      kellyPct: best.kellyPct,
      verdict,
      summary,
      p1PointProb: Number(p1PointProb.toFixed(4)),
      directUrl: m.directUrl,
    });
  }

  out.sort((a, b) => {
    const aPos = a.ev !== null && a.ev > 0 ? 1 : 0;
    const bPos = b.ev !== null && b.ev > 0 ? 1 : 0;
    if (aPos !== bPos) return bPos - aPos;
    const aEv = a.ev ?? -1;
    const bEv = b.ev ?? -1;
    if (Math.abs(aEv - bEv) > 0.005) return bEv - aEv;
    if (a.state !== b.state) return a.state === 'live' ? -1 : 1;
    return b.modelProb - a.modelProb;
  });

  return out;
}

function classifyTableTennisCircuit(leagueName: string): 'HIGH' | 'MED' | 'VOLATILE' {
  const lg = leagueName.toLowerCase();
  if (lg.includes('wtt') || lg.includes('star contender') || lg.includes('champions') || lg.includes('czech') || lg.includes('liga pro')) {
    return 'HIGH';
  }
  if (lg.includes('tt cup') || lg.includes('tt-cup')) {
    return 'MED';
  }
  return 'VOLATILE';
}

export function buildTableTennisSet2FarmPicks(
  matches: TableTennisMatch[],
  options?: { includeLaterSets?: boolean },
): TableTennisSet2FarmPick[] {
  const includeLaterSets = options?.includeLaterSets ?? false;
  const out: TableTennisSet2FarmPick[] = [];

  for (const m of matches) {
    const isLive = m.state === 'live';
    const completedSets = isLive ? m.setsP1 + m.setsP2 : 0;
    const maxSets = m.bestOf ?? 5;
    const setsToWin = Math.ceil(maxSets / 2);
    if (isLive && (m.setsP1 >= setsToWin || m.setsP2 >= setsToWin)) continue;
    // Skip matches where Set 2 is already finished unless extended Set 3/4 scanning is enabled
    if (isLive && completedSets >= 2 && !includeLaterSets) continue;
    if (isLive && completedSets >= 4) continue;

    const circuitTier = classifyTableTennisCircuit(m.league);
    const completedP1 = m.setScores.reduce((acc, s) => acc + s.p1, 0);
    const completedP2 = m.setScores.reduce((acc, s) => acc + s.p2, 0);
    const totalPtsPlayed = completedP1 + completedP2 + (isLive ? m.currentSetP1 + m.currentSetP2 : 0);
    const p1PtsWon = completedP1 + (isLive ? m.currentSetP1 : 0);

    // Solve true per-point skill conditioned on live set & point score (eliminates live-score double-counting)
    const oddsPrior = inferTableTennisPointProbFromMatchOdds(
      m.odds.p1Win,
      m.odds.p2Win,
      m.bestOf,
      isLive
        ? {
            setsP1: m.setsP1,
            setsP2: m.setsP2,
            currentSetP1: m.currentSetP1,
            currentSetP2: m.currentSetP2,
          }
        : null,
    );
    const rawPost =
      totalPtsPlayed > 0
        ? (oddsPrior * 28 + p1PtsWon) / (28 + totalPtsPlayed)
        : oddsPrior;
    // Conservative 0.85 serve-streak dispersion shrinkage prevents i.i.d. overconfidence on single sets
    const p1PointProb = Math.max(0.32, Math.min(0.68, 0.5 + (rawPost - 0.5) * 0.85));

    const favIsP1 = p1PointProb >= 0.5;
    const favName = favIsP1 ? m.player1 : m.player2;
    const preFavIsP1 = oddsPrior >= 0.5;
    const hasPreFavorite = Math.abs(oddsPrior - 0.5) >= 0.015;
    const favPtsWon = favIsP1 ? p1PtsWon : totalPtsPlayed - p1PtsWon;
    const favLivePtRate = totalPtsPlayed > 0 ? favPtsWon / totalPtsPlayed : 0.5;
    const favCurPts = favIsP1 ? m.currentSetP1 : m.currentSetP2;
    const dogCurPts = favIsP1 ? m.currentSetP2 : m.currentSetP1;
    const isCollapsingNow = isLive && dogCurPts - favCurPts >= 3;
    const marketAgreesWithFav = Math.abs(oddsPrior - 0.5) < 0.01 || favIsP1 === preFavIsP1;
    // Live-action verification: favorite must be winning live points, agreeing with sharp live market, and not collapsing
    const liveVerified =
      isLive &&
      totalPtsPlayed >= 8 &&
      favLivePtRate >= 0.53 &&
      marketAgreesWithFav &&
      !isCollapsingNow &&
      Math.abs(p1PointProb - 0.5) >= 0.022;
    const safeLiveEligible = !isLive
      ? Math.abs(oddsPrior - 0.5) >= 0.025
      : !isCollapsingNow &&
        marketAgreesWithFav &&
        (totalPtsPlayed < 6 ? Math.abs(oddsPrior - 0.5) >= 0.025 : favLivePtRate >= 0.51);
    const set1Obj = m.setScores.find((s) => s.set === 1);
    const set1Score = set1Obj ? `${set1Obj.p1}–${set1Obj.p2}` : null;

    // Only match single-set lines (never compare full-match Bo5 ML odds against single-set probabilities)
    const matchLiveBookOdds = (
      kind: 'fav-ml' | 'fav-hc' | 'over' | 'under',
      favLine?: number,
    ): number | null => {
      if (kind === 'fav-ml') {
        return null;
      }
      if (kind === 'fav-hc' && m.odds.handicapLine !== null && Math.abs(m.odds.handicapLine) <= 5.5) {
        const expectedP1Line = favIsP1 ? (favLine ?? 0) : -(favLine ?? 0);
        if (Math.abs(m.odds.handicapLine - expectedP1Line) <= 0.5 && m.odds.totalLine !== null && m.odds.totalLine <= 22.5) {
          return favIsP1 ? m.odds.p1HandicapOdds : m.odds.p2HandicapOdds;
        }
      }
      if (kind === 'over' && m.odds.overOdds && m.odds.totalLine !== null && m.odds.totalLine <= 22.5) {
        return m.odds.overOdds;
      }
      if (kind === 'under' && m.odds.underOdds && m.odds.totalLine !== null && m.odds.totalLine <= 22.5) {
        return m.odds.underOdds;
      }
      return null;
    };

    const makeOddsMeta = (prob: number, targetMult: number, liveBookOdds: number | null) => {
      const fairOdds = Number((1 / prob).toFixed(2));
      const targetMinOdds = Number((fairOdds * targetMult).toFixed(2));
      const liveEv = liveBookOdds && liveBookOdds > 1.01 ? Number((prob * liveBookOdds - 1).toFixed(4)) : null;
      const isPlusEvNow = liveBookOdds !== null && liveBookOdds >= targetMinOdds;
      return { fairOdds, targetMinOdds, liveBookOdds, liveEv, isPlusEvNow };
    };

    // A) EARLY DIP SNIPE (Live Set 1–4): Clear favorite falls behind early (2–4 pts down, opponent <= 6 pts)
    if (includeLaterSets && isLive && (Math.abs(p1PointProb - 0.5) >= 0.022 || Math.abs(oddsPrior - 0.5) >= 0.03)) {
      const favCur = favIsP1 ? m.currentSetP1 : m.currentSetP2;
      const dogCur = favIsP1 ? m.currentSetP2 : m.currentSetP1;
      const deficit = dogCur - favCur;
      const curSetNum = completedSets + 1;
      if (deficit >= 2 && deficit <= 4 && dogCur >= 3 && dogCur <= 6 && curSetNum <= 4) {
        const dipSet = computeTableTennisSingleSetMarkets({
          p1PointProb,
          setNumber: curSetNum,
          pointHandicapLine: favIsP1 ? 2.5 : -2.5,
          totalPointsLine: 18.5,
          isLive: true,
          completedSets,
          currentSetP1Pts: m.currentSetP1,
          currentSetP2Pts: m.currentSetP2,
        });
        const favWinProb = favIsP1 ? dipSet.p1SetWin : dipSet.p2SetWin;
        const getDipHc = (favLine: number): number | null => {
          const p1Line = favIsP1 ? favLine : -favLine;
          const row = dipSet.pointHandicapLadder.find((r) => Math.abs(r.p1Line - p1Line) < 0.01);
          return row ? (favIsP1 ? row.p1CoverProb : row.p2CoverProb) : null;
        };
        const hcProb25 = getDipHc(2.5);
        const hcProb35 = getDipHc(3.5);
        const dipChoice =
          hcProb25 !== null && hcProb25 >= 0.52
            ? { label: `Set ${curSetNum}: ${favName} +2.5 Pts`, prob: hcProb25, line: 2.5, isHc: true }
            : hcProb35 !== null && hcProb35 >= 0.58
              ? { label: `Set ${curSetNum}: ${favName} +3.5 Pts`, prob: hcProb35, line: 3.5, isHc: true }
              : favWinProb >= 0.42
                ? { label: `Set ${curSetNum}: ${favName} Winner`, prob: favWinProb, line: 0, isHc: false }
                : null;
        if (dipChoice) {
          const liveBookOdds = dipChoice.isHc ? matchLiveBookOdds('fav-hc', dipChoice.line) : matchLiveBookOdds('fav-ml');
          const om = makeOddsMeta(dipChoice.prob, 1.03, liveBookOdds);
          const dipWindow: TableTennisSet2FarmPick['window'] =
            curSetNum === 1 ? 'set1-live' : curSetNum === 2 ? 'set2-live' : curSetNum === 3 ? 'set3-live' : 'set4-live';
          out.push({
            id: `tt-farm-dip-${m.id}-s${curSetNum}`,
            matchId: m.id,
            league: m.league,
            player1: m.player1,
            player2: m.player2,
            favoriteName: favName,
            state: 'live',
            window: dipWindow,
            targetSet: curSetNum,
            statusText: m.statusText,
            setsP1: m.setsP1,
            setsP2: m.setsP2,
            currentSetP1: m.currentSetP1,
            currentSetP2: m.currentSetP2,
            set1Score,
            tier: dipChoice.prob >= 0.68 ? 'safe' : 'value',
            strategyTag: 'EARLY DIP SNIPE',
            momentumTag: 'EARLY DIP SNIPE',
            circuitTier,
            isCoinFlip: false,
            isTiltRisk: false,
            pickLabel: dipChoice.label,
            marketGroup: 'Early Dip Snipe',
            modelProb: dipChoice.prob,
            fairOdds: om.fairOdds,
            targetMinOdds: om.targetMinOdds,
            liveBookOdds: om.liveBookOdds,
            liveEv: om.liveEv,
            isPlusEvNow: om.isPlusEvNow,
            expectedSet2Total: Number(dipSet.expectedTotalPoints.toFixed(1)),
            expectedSet2Margin: Number(dipSet.expectedMargin.toFixed(1)),
            p1PointProb: Number(p1PointProb.toFixed(4)),
            summary: `Set ${curSetNum} Early Dip (${m.currentSetP1}–${m.currentSetP2}): ${favName} down ${deficit} early — 1xBet live line overreacts • Take ≥${om.targetMinOdds.toFixed(2)}`,
            directUrl: m.directUrl,
          });
        }
      }
    }

    // B) EXTENDED SET 3 & SET 4 LIVE FARM (completedSets === 2 or 3)
    if (isLive && completedSets >= 2) {
      const targetSet = completedSets + 1; // 3 or 4
      const lateWindow: TableTennisSet2FarmPick['window'] = targetSet === 3 ? 'set3-live' : 'set4-live';
      const lateMkt = computeTableTennisSingleSetMarkets({
        p1PointProb,
        setNumber: targetSet,
        pointHandicapLine: favIsP1 ? 2.5 : -2.5,
        totalPointsLine: 18.5,
        isLive: true,
        completedSets,
        currentSetP1Pts: m.currentSetP1,
        currentSetP2Pts: m.currentSetP2,
      });
      const getLateHcProb = (favLine: number): number | null => {
        const p1Line = favIsP1 ? favLine : -favLine;
        const row = lateMkt.pointHandicapLadder.find((r) => Math.abs(r.p1Line - p1Line) < 0.01);
        return row ? (favIsP1 ? row.p1CoverProb : row.p2CoverProb) : null;
      };
      const favLateWin = favIsP1 ? lateMkt.p1SetWin : lateMkt.p2SetWin;

      const ptDiffFav = favIsP1 ? completedP1 - completedP2 : completedP2 - completedP1;
      const favSets = favIsP1 ? m.setsP1 : m.setsP2;
      const dogSets = favIsP1 ? m.setsP2 : m.setsP1;
      const isTwoZeroSweep = favSets === 2 && dogSets === 0 && ptDiffFav >= 5;
      const isOneOneTight =
        m.setsP1 === 1 &&
        m.setsP2 === 1 &&
        m.setScores.length >= 2 &&
        m.setScores.slice(0, 2).every((s) => s.p1 + s.p2 >= 19);
      const preFavSets = preFavIsP1 ? m.setsP1 : m.setsP2;
      const preDogSets = preFavIsP1 ? m.setsP2 : m.setsP1;
      const isZeroTwoBounce =
        hasPreFavorite &&
        Math.abs(oddsPrior - 0.5) >= 0.035 &&
        preFavSets === 0 &&
        preDogSets === 2 &&
        m.setScores.length >= 2 &&
        m.setScores.slice(0, 2).every((s) => Math.abs(s.p1 - s.p2) <= 3);

      // 1) 2-0 Sweep Carryover or Set 3/4 Safe Safety HC (require non-volatile + live-action confirmation)
      if ((isTwoZeroSweep || (favSets > dogSets && ptDiffFav >= 4)) && circuitTier !== 'VOLATILE' && safeLiveEligible) {
        const p35 = getLateHcProb(3.5);
        const p25 = getLateHcProb(2.5);
        const p15 = getLateHcProb(1.5);
        const prob =
          p35 !== null && p35 >= 0.78 && p35 <= 0.92
            ? p35
            : p25 !== null && p25 >= 0.76 && p25 <= 0.92
              ? p25
              : p15 !== null && p15 >= 0.76
                ? p15
                : favLateWin;
        if (prob >= 0.76 && prob <= 0.92) {
          const isMl = prob === favLateWin;
          const lineUsed = prob === p35 ? 3.5 : prob === p25 ? 2.5 : 1.5;
          const liveBookOdds = isMl ? matchLiveBookOdds('fav-ml') : matchLiveBookOdds('fav-hc', lineUsed);
          const om = makeOddsMeta(prob, 1.03, liveBookOdds);
          out.push({
            id: `tt-farm-late-safe-${m.id}-s${targetSet}`,
            matchId: m.id,
            league: m.league,
            player1: m.player1,
            player2: m.player2,
            favoriteName: favName,
            state: 'live',
            window: lateWindow,
            targetSet,
            statusText: m.statusText,
            setsP1: m.setsP1,
            setsP2: m.setsP2,
            currentSetP1: m.currentSetP1,
            currentSetP2: m.currentSetP2,
            set1Score,
            tier: 'safe',
            strategyTag: isTwoZeroSweep ? `2–0 SWEEP S${targetSet}` : `SET ${targetSet} SAFETY`,
            momentumTag: isTwoZeroSweep ? '2-0 SWEEP CARRYOVER' : 'DOMINANCE CARRYOVER',
            circuitTier,
            isCoinFlip: false,
            isTiltRisk: false,
            pickLabel: isMl ? `Set ${targetSet}: ${favName} Winner` : `Set ${targetSet}: ${favName} +${lineUsed} Pts`,
            marketGroup: targetSet === 3 ? (isMl ? 'Set 3 Winner' : 'Set 3 Safety HC') : isMl ? 'Set 4 Winner' : 'Set 4 Safety HC',
            modelProb: prob,
            fairOdds: om.fairOdds,
            targetMinOdds: om.targetMinOdds,
            liveBookOdds: om.liveBookOdds,
            liveEv: om.liveEv,
            isPlusEvNow: om.isPlusEvNow,
            liveVerified,
            livePtsWon: favPtsWon,
            livePtsTotal: totalPtsPlayed,
            expectedSet2Total: Number(lateMkt.expectedTotalPoints.toFixed(1)),
            expectedSet2Margin: Number(lateMkt.expectedMargin.toFixed(1)),
            p1PointProb: Number(p1PointProb.toFixed(4)),
            summary: `Set ${targetSet} Live (${m.setsP1}–${m.setsP2}, pt diff +${ptDiffFav}): ${favName} rolling • Take ≥${om.targetMinOdds.toFixed(2)}`,
            directUrl: m.directUrl,
          });
        }
      }

      // 2) 1-1 Tight Split -> Set 3 Over 17.5 / 18.5 Pts
      if (isOneOneTight) {
        const ovRow =
          lateMkt.totalPointsLadder.find((r) => Math.abs(r.line - 17.5) < 0.01 && r.overProb >= 0.62) ??
          lateMkt.totalPointsLadder.find((r) => Math.abs(r.line - 18.5) < 0.01 && r.overProb >= 0.54);
        if (ovRow) {
          const liveBookOdds = matchLiveBookOdds('over');
          const om = makeOddsMeta(ovRow.overProb, 1.03, liveBookOdds);
          out.push({
            id: `tt-farm-late-ov-${m.id}-s${targetSet}`,
            matchId: m.id,
            league: m.league,
            player1: m.player1,
            player2: m.player2,
            favoriteName: favName,
            state: 'live',
            window: lateWindow,
            targetSet,
            statusText: m.statusText,
            setsP1: m.setsP1,
            setsP2: m.setsP2,
            currentSetP1: m.currentSetP1,
            currentSetP2: m.currentSetP2,
            set1Score,
            tier: ovRow.overProb >= 0.68 ? 'safe' : 'value',
            strategyTag: '1–1 TIGHT SET 3 OVER',
            momentumTag: '1-1 TIGHT OVER',
            circuitTier,
            isCoinFlip: false,
            isTiltRisk: false,
            pickLabel: `Set ${targetSet}: Over ${ovRow.line} Pts`,
            marketGroup: targetSet === 3 ? 'Set 3 Total' : 'Set 4 Total',
            modelProb: ovRow.overProb,
            fairOdds: om.fairOdds,
            targetMinOdds: om.targetMinOdds,
            liveBookOdds: om.liveBookOdds,
            liveEv: om.liveEv,
            isPlusEvNow: om.isPlusEvNow,
            expectedSet2Total: Number(lateMkt.expectedTotalPoints.toFixed(1)),
            expectedSet2Margin: Number(lateMkt.expectedMargin.toFixed(1)),
            p1PointProb: Number(p1PointProb.toFixed(4)),
            summary: `1–1 tight split (both sets 19+ pts) • Proj Set ${targetSet} ${lateMkt.expectedTotalPoints.toFixed(1)} pts • Take ≥${om.targetMinOdds.toFixed(2)}`,
            directUrl: m.directUrl,
          });
        }
      }

      // 3) 0-2 Close-Sets Pre-Fav Bounce-Back (Set 3 Value)
      if (isZeroTwoBounce) {
        const preFavName = preFavIsP1 ? m.player1 : m.player2;
        const preFavWin = preFavIsP1 ? lateMkt.p1SetWin : lateMkt.p2SetWin;
        if (preFavWin >= 0.48) {
          const liveBookOdds = preFavIsP1 ? m.odds.p1Win : m.odds.p2Win;
          const om = makeOddsMeta(preFavWin, 1.04, liveBookOdds);
          out.push({
            id: `tt-farm-late-bounce-${m.id}-s${targetSet}`,
            matchId: m.id,
            league: m.league,
            player1: m.player1,
            player2: m.player2,
            favoriteName: preFavName,
            state: 'live',
            window: lateWindow,
            targetSet,
            statusText: m.statusText,
            setsP1: m.setsP1,
            setsP2: m.setsP2,
            currentSetP1: m.currentSetP1,
            currentSetP2: m.currentSetP2,
            set1Score,
            tier: 'value',
            strategyTag: '0–2 FAV BOUNCE-BACK',
            momentumTag: '0-2 BOUNCE-BACK',
            circuitTier,
            isCoinFlip: false,
            isTiltRisk: false,
            pickLabel: `Set ${targetSet}: ${preFavName} Winner`,
            marketGroup: targetSet === 3 ? 'Set 3 Winner' : 'Set 4 Winner',
            modelProb: preFavWin,
            fairOdds: om.fairOdds,
            targetMinOdds: om.targetMinOdds,
            liveBookOdds: om.liveBookOdds,
            liveEv: om.liveEv,
            isPlusEvNow: om.isPlusEvNow,
            expectedSet2Total: Number(lateMkt.expectedTotalPoints.toFixed(1)),
            expectedSet2Margin: Number(lateMkt.expectedMargin.toFixed(1)),
            p1PointProb: Number(p1PointProb.toFixed(4)),
            summary: `Pre-match favorite ${preFavName} down 0–2 in close sets (≤3 pts each) — inflated live Set ${targetSet} price • Take ≥${om.targetMinOdds.toFixed(2)}`,
            directUrl: m.directUrl,
          });
        }
      }
      continue;
    }

    const window: TableTennisSet2FarmPick['window'] = !isLive
      ? 'pre'
      : completedSets === 0
        ? 'set1-live'
        : 'set2-live';

    // Detect Set 1 Momentum & LIYAMADO Bounce-Back patterns for 2nd Set Farmville
    let momentumTag: TableTennisSet2FarmPick['momentumTag'] = null;
    const isCoinFlip = window === 'pre' && !hasPreFavorite;
    let isTiltRisk = false;
    if (set1Obj) {
      const favS1 = favIsP1 ? set1Obj.p1 : set1Obj.p2;
      const dogS1 = favIsP1 ? set1Obj.p2 : set1Obj.p1;
      const preFavS1 = preFavIsP1 ? set1Obj.p1 : set1Obj.p2;
      const preDogS1 = preFavIsP1 ? set1Obj.p2 : set1Obj.p1;
      if (hasPreFavorite && preFavS1 < preDogS1 && preDogS1 - preFavS1 >= 6) {
        isTiltRisk = true;
      }
      if (favS1 > dogS1 && favS1 - dogS1 >= 4) {
        momentumTag = 'DOMINANCE CARRYOVER';
      } else if (hasPreFavorite && preFavS1 < preDogS1 && preDogS1 - preFavS1 <= 3) {
        momentumTag = 'LIYAMADO BOUNCE-BACK';
      }
    } else if (window === 'set1-live') {
      const favCur = favIsP1 ? m.currentSetP1 : m.currentSetP2;
      const dogCur = favIsP1 ? m.currentSetP2 : m.currentSetP1;
      if (favCur - dogCur >= 4) {
        momentumTag = 'SET 1 DOMINANCE';
      }
    }

    const set2 = computeTableTennisSingleSetMarkets({
      p1PointProb,
      setNumber: 2,
      pointHandicapLine: favIsP1 ? 2.5 : -2.5,
      totalPointsLine: 18.5,
      isLive,
      completedSets,
      currentSetP1Pts: m.currentSetP1,
      currentSetP2Pts: m.currentSetP2,
    });

    const getFavHcProb = (favLine: number): number | null => {
      // Ladder row.p1Line is from P1 perspective
      const p1Line = favIsP1 ? favLine : -favLine;
      const row = set2.pointHandicapLadder.find((r) => Math.abs(r.p1Line - p1Line) < 0.01);
      if (!row) return null;
      return favIsP1 ? row.p1CoverProb : row.p2CoverProb;
    };

    const favSet2Win = favIsP1 ? set2.p1SetWin : set2.p2SetWin;

    // Evaluate Set 1 Winner live action for Set 2 Under 19.5 Pts (only when Set 1 is finished)
    let under195Action: TableTennisSet2FarmPick['under195Action'] = undefined;
    if (window === 'set2-live' && set1Obj) {
      const s1WinnerIsP1 = set1Obj.p1 > set1Obj.p2;
      const s1WinnerName = s1WinnerIsP1 ? m.player1 : m.player2;
      const s1Margin = Math.abs(set1Obj.p1 - set1Obj.p2);
      const s1Total = set1Obj.p1 + set1Obj.p2;
      const s1WinnerIsMarketFav = s1WinnerIsP1 === preFavIsP1 && Math.abs(oddsPrior - 0.5) >= 0.015;
      const s1WinCur = s1WinnerIsP1 ? m.currentSetP1 : m.currentSetP2;
      const s1LoseCur = s1WinnerIsP1 ? m.currentSetP2 : m.currentSetP1;
      const u195Row = set2.totalPointsLadder.find((r) => Math.abs(r.line - 19.5) < 0.01);
      const u195Prob = u195Row ? u195Row.underProb : 0;
      const u195Fair = u195Prob > 0.01 ? Number((1 / u195Prob).toFixed(2)) : 9.99;

      if (s1Total >= 20) {
        under195Action = {
          prob: u195Prob,
          fairOdds: u195Fair,
          verdict: 'SKIP',
          reason: `S1 went ${set1Score} (${s1Total} pts) — tight matchup, high deuce risk`,
        };
      } else if (!s1WinnerIsMarketFav) {
        under195Action = {
          prob: u195Prob,
          fairOdds: u195Fair,
          verdict: 'SKIP',
          reason: `S1 winner ${s1WinnerName} is not the market favorite — bounce-back/long Set 2 risk`,
        };
      } else if (s1LoseCur - s1WinCur >= 2) {
        under195Action = {
          prob: u195Prob,
          fairOdds: u195Fair,
          verdict: 'SKIP',
          reason: `${s1WinnerName} trailing ${m.currentSetP1}–${m.currentSetP2} in Set 2 — extended set risk`,
        };
      } else if (s1Margin >= 4 && u195Prob >= 0.62 && circuitTier !== 'VOLATILE') {
        under195Action = {
          prob: u195Prob,
          fairOdds: u195Fair,
          verdict: 'WORTH IT',
          reason: `${s1WinnerName} controlled S1 ${set1Score} (+${s1Margin}) & agrees with market • S2 U19.5 ${(u195Prob * 100).toFixed(0)}%`,
        };
      } else if (s1Margin >= 3 && u195Prob >= 0.58) {
        under195Action = {
          prob: u195Prob,
          fairOdds: u195Fair,
          verdict: 'LEAN',
          reason: `${s1WinnerName} won S1 ${set1Score} (+${s1Margin}) cleanly • S2 U19.5 ${(u195Prob * 100).toFixed(0)}%`,
        };
      } else {
        under195Action = {
          prob: u195Prob,
          fairOdds: u195Fair,
          verdict: 'SKIP',
          reason: `S2 U19.5 model ${(u195Prob * 100).toFixed(0)}% below 58% value threshold`,
        };
      }

      if (under195Action.verdict === 'WORTH IT' || under195Action.verdict === 'LEAN') {
        const liveUnderOdds =
          m.odds.totalLine !== null && Math.abs(m.odds.totalLine - 19.5) <= 0.5 ? m.odds.underOdds : null;
        const om = makeOddsMeta(u195Prob, 1.03, liveUnderOdds);
        out.push({
          id: `tt-farm-u195-${m.id}`,
          matchId: m.id,
          league: m.league,
          player1: m.player1,
          player2: m.player2,
          favoriteName: s1WinnerName,
          state: 'live',
          window: 'set2-live',
          targetSet: 2,
          statusText: m.statusText,
          setsP1: m.setsP1,
          setsP2: m.setsP2,
          currentSetP1: m.currentSetP1,
          currentSetP2: m.currentSetP2,
          set1Score,
          tier: under195Action.verdict === 'WORTH IT' && u195Prob >= 0.7 ? 'safe' : 'value',
          strategyTag: under195Action.verdict === 'WORTH IT' ? 'S1 ACTION → U19.5 WORTH IT' : 'S1 ACTION → U19.5 LEAN',
          momentumTag: 'S1 ACTION → U19.5',
          circuitTier,
          isCoinFlip: false,
          isTiltRisk: false,
          under195Action,
          pickLabel: 'Set 2: Under 19.5 Pts',
          marketGroup: 'Set 2 Total',
          modelProb: u195Prob,
          fairOdds: om.fairOdds,
          targetMinOdds: om.targetMinOdds,
          liveBookOdds: om.liveBookOdds,
          liveEv: om.liveEv,
          isPlusEvNow: om.isPlusEvNow,
          liveVerified: under195Action.verdict === 'WORTH IT',
          livePtsWon: favPtsWon,
          livePtsTotal: totalPtsPlayed,
          expectedSet2Total: Number(set2.expectedTotalPoints.toFixed(1)),
          expectedSet2Margin: Number(set2.expectedMargin.toFixed(1)),
          p1PointProb: Number(p1PointProb.toFixed(4)),
          summary: `${under195Action.reason} • Take ≥${om.targetMinOdds.toFixed(2)} for +EV`,
          directUrl: m.directUrl,
        });
      }
    }

    // 1) SAFE FARM candidate (strictly non-volatile, live-action verified, high-cushion +3.5/+2.5 targeting 76%-90% calibrated hit rate)
    const safeCandidates: Array<{
      pickLabel: string;
      marketGroup: TableTennisSet2FarmPick['marketGroup'];
      strategyTag: string;
      prob: number;
    }> = [];

    if (circuitTier !== 'VOLATILE' && safeLiveEligible && !isTiltRisk && !isCoinFlip) {
      for (const safetyLine of [3.5, 2.5, 1.5]) {
        const prob = getFavHcProb(safetyLine);
        if (prob !== null && prob >= 0.76 && prob <= 0.92) {
          safeCandidates.push({
            pickLabel: `Set 2: ${favName} +${safetyLine} Pts`,
            marketGroup: 'Set 2 Safety HC',
            strategyTag: `LIYAMADO +${safetyLine} SAFETY`,
            prob,
          });
        }
      }
      if (favSet2Win >= 0.74 && favSet2Win <= 0.9) {
        safeCandidates.push({
          pickLabel: `Set 2: ${favName} Winner`,
          marketGroup: 'Set 2 Winner',
          strategyTag: 'LIYAMADO SET 2 ML',
          prob: favSet2Win,
        });
      }
    }

    // Prefer calibrated hit rate closest to 83% sweet spot (true 80%+ safety for 2-leg & 3-4-leg accas)
    safeCandidates.sort((a, b) => Math.abs(a.prob - 0.83) - Math.abs(b.prob - 0.83));
    const bestSafe = safeCandidates[0] ?? null;

    if (bestSafe) {
      const liveBookOdds =
        bestSafe.marketGroup === 'Set 2 Winner'
          ? matchLiveBookOdds('fav-ml')
          : matchLiveBookOdds('fav-hc', bestSafe.pickLabel.includes('+3.5') ? 3.5 : bestSafe.pickLabel.includes('+1.5') ? 1.5 : 2.5);
      const om = makeOddsMeta(bestSafe.prob, 1.03, liveBookOdds);
      const winNote =
        window === 'set1-live'
          ? `Set 1 Live (${m.currentSetP1}–${m.currentSetP2}) → Advance Set 2 • `
          : window === 'set2-live'
            ? `Set 2 Live (${m.currentSetP1}–${m.currentSetP2}${set1Score ? `, S1 ${set1Score}` : ''}) • `
            : 'Pre-Game Advance Set 2 • ';
      out.push({
        id: `tt-farm-safe-${m.id}`,
        matchId: m.id,
        league: m.league,
        player1: m.player1,
        player2: m.player2,
        favoriteName: favName,
        state: m.state,
        window,
        targetSet: 2,
        statusText: m.statusText,
        setsP1: m.setsP1,
        setsP2: m.setsP2,
        currentSetP1: m.currentSetP1,
        currentSetP2: m.currentSetP2,
        set1Score,
        tier: 'safe',
        strategyTag: bestSafe.strategyTag,
        momentumTag,
        circuitTier,
        isCoinFlip,
        isTiltRisk,
        under195Action,
        pickLabel: bestSafe.pickLabel,
        marketGroup: bestSafe.marketGroup,
        modelProb: bestSafe.prob,
        fairOdds: om.fairOdds,
        targetMinOdds: om.targetMinOdds,
        liveBookOdds: om.liveBookOdds,
        liveEv: om.liveEv,
        isPlusEvNow: om.isPlusEvNow,
        liveVerified,
        livePtsWon: favPtsWon,
        livePtsTotal: totalPtsPlayed,
        expectedSet2Total: Number(set2.expectedTotalPoints.toFixed(1)),
        expectedSet2Margin: Number(set2.expectedMargin.toFixed(1)),
        p1PointProb: Number(p1PointProb.toFixed(4)),
        summary: `${winNote}LIYAMADO ${favName} • Take at ≥${om.targetMinOdds.toFixed(2)} odds for +EV • Proj Set 2 total ${set2.expectedTotalPoints.toFixed(1)} pts`,
        directUrl: m.directUrl,
      });
    }

    // 2) VALUE FARM candidate (fair odds 1.55–2.15, hit rate 48%–66%: Set 2 Winner, -1.5/-2.5 HC, or O/U)
    const valueCandidates: Array<{
      pickLabel: string;
      marketGroup: TableTennisSet2FarmPick['marketGroup'];
      strategyTag: string;
      prob: number;
    }> = [];

    if (favSet2Win >= 0.52 && favSet2Win <= 0.66) {
      valueCandidates.push({
        pickLabel: `Set 2: ${favName} Winner`,
        marketGroup: 'Set 2 Winner',
        strategyTag: 'SET 2 WINNER VALUE',
        prob: favSet2Win,
      });
    }
    for (const negLine of [-1.5, -2.5]) {
      const prob = getFavHcProb(negLine);
      if (prob !== null && prob >= 0.48 && prob <= 0.65) {
        valueCandidates.push({
          pickLabel: `Set 2: ${favName} ${negLine} Pts`,
          marketGroup: 'Set 2 Handicap',
          strategyTag: `LIYAMADO ${negLine} VALUE`,
          prob,
        });
      }
    }
    for (const totRow of set2.totalPointsLadder) {
      if (totRow.line >= 17.5 && totRow.line <= 19.5) {
        if (totRow.overProb >= 0.54 && totRow.overProb <= 0.66) {
          valueCandidates.push({
            pickLabel: `Set 2: Over ${totRow.line} Pts`,
            marketGroup: 'Set 2 Total',
            strategyTag: 'SET 2 TOTAL VALUE',
            prob: totRow.overProb,
          });
        }
        if (totRow.underProb >= 0.54 && totRow.underProb <= 0.66) {
          valueCandidates.push({
            pickLabel: `Set 2: Under ${totRow.line} Pts`,
            marketGroup: 'Set 2 Total',
            strategyTag: 'SET 2 TOTAL VALUE',
            prob: totRow.underProb,
          });
        }
      }
    }

    valueCandidates.sort((a, b) => b.prob - a.prob);
    const bestValue = valueCandidates[0] ?? null;

    if (bestValue) {
      const liveBookOdds =
        bestValue.marketGroup === 'Set 2 Winner'
          ? matchLiveBookOdds('fav-ml')
          : bestValue.marketGroup === 'Set 2 Total'
            ? matchLiveBookOdds(bestValue.pickLabel.includes('Over') ? 'over' : 'under')
            : matchLiveBookOdds('fav-hc', bestValue.pickLabel.includes('-2.5') ? -2.5 : -1.5);
      const om = makeOddsMeta(bestValue.prob, 1.04, liveBookOdds);
      const winNote =
        window === 'set1-live'
          ? `Set 1 Live (${m.currentSetP1}–${m.currentSetP2}) → Advance Set 2 • `
          : window === 'set2-live'
            ? `Set 2 Live (${m.currentSetP1}–${m.currentSetP2}${set1Score ? `, S1 ${set1Score}` : ''}) • `
            : 'Pre-Game Advance Set 2 • ';
      out.push({
        id: `tt-farm-val-${m.id}`,
        matchId: m.id,
        league: m.league,
        player1: m.player1,
        player2: m.player2,
        favoriteName: favName,
        state: m.state,
        window,
        targetSet: 2,
        statusText: m.statusText,
        setsP1: m.setsP1,
        setsP2: m.setsP2,
        currentSetP1: m.currentSetP1,
        currentSetP2: m.currentSetP2,
        set1Score,
        tier: 'value',
        strategyTag: bestValue.strategyTag,
        momentumTag,
        circuitTier,
        isCoinFlip,
        isTiltRisk,
        pickLabel: bestValue.pickLabel,
        marketGroup: bestValue.marketGroup,
        modelProb: bestValue.prob,
        fairOdds: om.fairOdds,
        targetMinOdds: om.targetMinOdds,
        liveBookOdds: om.liveBookOdds,
        liveEv: om.liveEv,
        isPlusEvNow: om.isPlusEvNow,
        liveVerified,
        livePtsWon: favPtsWon,
        livePtsTotal: totalPtsPlayed,
        expectedSet2Total: Number(set2.expectedTotalPoints.toFixed(1)),
        expectedSet2Margin: Number(set2.expectedMargin.toFixed(1)),
        p1PointProb: Number(p1PointProb.toFixed(4)),
        summary: `${winNote}LIYAMADO ${favName} • Take at ≥${om.targetMinOdds.toFixed(2)} odds for +EV • Proj Set 2 total ${set2.expectedTotalPoints.toFixed(1)} pts`,
        directUrl: m.directUrl,
      });
    }
  }

  const circuitRank = (c?: TableTennisSet2FarmPick['circuitTier']): number =>
    c === 'HIGH' ? 0 : c === 'MED' ? 1 : 2;

  const windowRank = (w: TableTennisSet2FarmPick['window']): number =>
    w === 'set1-live' ? 0 : w === 'set2-live' ? 1 : w === 'set3-live' ? 2 : w === 'set4-live' ? 3 : 4;

  out.sort((a, b) => {
    // Always keep VOLATILE picks strictly at the bottom; HIGH -> MED -> VOLATILE first
    const cr = circuitRank(a.circuitTier) - circuitRank(b.circuitTier);
    if (cr !== 0) return cr;
    // Prioritize LIVE-VERIFIED Safe Farm picks (backed by real table action) first
    const aLv = a.liveVerified ? 0 : 1;
    const bLv = b.liveVerified ? 0 : 1;
    if (aLv !== bLv) return aLv - bLv;
    if (a.tier !== b.tier) return a.tier === 'safe' ? -1 : 1;
    const aEv = a.isPlusEvNow ? 0 : 1;
    const bEv = b.isPlusEvNow ? 0 : 1;
    if (aEv !== bEv) return aEv - bEv;
    const aDip = a.momentumTag === 'EARLY DIP SNIPE' ? 0 : 1;
    const bDip = b.momentumTag === 'EARLY DIP SNIPE' ? 0 : 1;
    if (aDip !== bDip) return aDip - bDip;
    const wr = windowRank(a.window) - windowRank(b.window);
    if (wr !== 0) return wr;
    return b.modelProb - a.modelProb;
  });

  return out;
}

export async function fetchTableTennisBetSuggestions(forceRefresh = false): Promise<{
  sport: 'table-tennis';
  updatedAt: string;
  picks: TableTennisBetSuggestion[];
}> {
  const feed = await fetchTableTennisLiveData(forceRefresh);
  return {
    sport: 'table-tennis',
    updatedAt: feed.updatedAt,
    picks: feed.suggestions ?? buildTableTennisSuggestions(feed.matches),
  };
}

let tableTennisCache: { expiresAt: number; data: TableTennisLiveResponse } | null = null;

export async function fetchTableTennisLiveData(forceRefresh = false): Promise<TableTennisLiveResponse> {
  const now = Date.now();
  if (!forceRefresh && tableTennisCache && tableTennisCache.expiresAt > now) {
    return tableTennisCache.data;
  }

  const customBase = process.env.ONEXBET_BASE_URL?.trim().replace(/\/+$/, '');
  const hosts = customBase ? [customBase, ...ONEXBET_MIRRORS] : [...ONEXBET_MIRRORS];

  for (const host of hosts) {
    try {
      const [liveRes, preRes] = await Promise.allSettled([
        fetch(`${host}/LiveFeed/Get1x2_VZip?sports=10&count=30&lng=en&mode=4`, {
          headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(5500),
        }),
        fetch(`${host}/LineFeed/Get1x2_VZip?sports=10&count=30&lng=en&mode=4`, {
          headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(5500),
        }),
      ]);

      const matches: TableTennisMatch[] = [];
      let gotAnyOk = false;

      if (liveRes.status === 'fulfilled' && liveRes.value.ok) {
        const json = (await liveRes.value.json()) as OneXBetFeedPayload;
        matches.push(...parse1xBetTableTennisFeed(json, 'live'));
        gotAnyOk = true;
      }
      if (preRes.status === 'fulfilled' && preRes.value.ok) {
        const json = (await preRes.value.json()) as OneXBetFeedPayload;
        matches.push(...parse1xBetTableTennisFeed(json, 'pre'));
        gotAnyOk = true;
      }

      if (gotAnyOk && matches.length > 0) {
        const liveCount = matches.filter((m) => m.state === 'live').length;
        const limited = matches.slice(0, 40);
        const data: TableTennisLiveResponse = {
          updatedAt: new Date().toISOString(),
          source: '1xbet',
          mirrorUsed: host,
          notice: null,
          liveCount,
          matches: limited,
          suggestions: buildTableTennisSuggestions(limited),
          set2FarmPicks: buildTableTennisSet2FarmPicks(limited, { includeLaterSets: true }),
        };
        tableTennisCache = { expiresAt: now + 15_000, data };
        return data;
      }
    } catch {
      // Try next 1xBet mirror
    }
  }

  // Graceful fallback when local ISP blocks 1xBet domains
  const fallback: TableTennisLiveResponse = {
    updatedAt: new Date().toISOString(),
    source: 'fallback',
    mirrorUsed: null,
    notice:
      'Direct 1xBet feed blocked on this network (set ONEXBET_BASE_URL or use Vercel deployment). Preset matchups loaded — enter any live score & 1xBet odds below.',
    liveCount: 0,
    matches: TABLE_TENNIS_PRESETS,
    suggestions: buildTableTennisSuggestions(TABLE_TENNIS_PRESETS),
    set2FarmPicks: buildTableTennisSet2FarmPicks(TABLE_TENNIS_PRESETS, { includeLaterSets: true }),
  };
  tableTennisCache = { expiresAt: now + 30_000, data: fallback };
  return fallback;
}

// ============================================================================
// 1xBet Direct Match URL Resolver (Football sports=1, Basketball sports=3)
// ============================================================================

interface OneXBetDirectoryItem {
  url: string;
  o1: string;
  o2: string;
}

const oneXBetDirCache = new Map<SportKey, { expiresAt: number; items: OneXBetDirectoryItem[] }>();

function expandTeamAliases(name: string): string[] {
  const base = name.toLowerCase();
  const variants = [base];
  const aliasMap: Array<[RegExp, string]> = [
    [/\bbyu\b/g, 'brigham young'],
    [/\blsu\b/g, 'louisiana state'],
    [/\bucla\b/g, 'california los angeles'],
    [/\busc\b/g, 'southern california'],
    [/\bsmu\b/g, 'southern methodist'],
    [/\btcu\b/g, 'texas christian'],
    [/\buconn\b/g, 'connecticut'],
    [/\bunc\b/g, 'north carolina'],
    [/\bunlv\b/g, 'nevada las vegas'],
    [/\butep\b/g, 'texas el paso'],
    [/\bst\.\b/g, 'state'],
  ];
  let expanded = base;
  for (const [rx, rep] of aliasMap) {
    expanded = expanded.replace(rx, rep);
  }
  if (expanded !== base) variants.push(expanded);
  return variants;
}

function teamWordsMatch(espnName: string, oneXName: string): boolean {
  const ox = oneXName.toLowerCase().replace(/[^a-z0-9\s]/g, ' ');
  for (const variant of expandTeamAliases(espnName)) {
    if (teamsRoughlyMatch(variant, oneXName)) return true;
    const words = variant
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !['the', 'and', 'university', 'college', 'club', 'fc'].includes(w));
    if (words.length > 0 && words.every((w) => ox.includes(w))) return true;
    if (words.length >= 2 && words.filter((w) => ox.includes(w)).length >= 2) return true;
  }
  return false;
}

async function fetchOneXBetSportDirectory(sport: SportKey): Promise<OneXBetDirectoryItem[]> {
  const now = Date.now();
  const cached = oneXBetDirCache.get(sport);
  if (cached && cached.expiresAt > now) return cached.items;

  const sportId = sport === 'basketball' ? 3 : 1;
  const sportSlug = sport === 'basketball' ? 'basketball' : 'football';
  const customBase = process.env.ONEXBET_BASE_URL?.trim().replace(/\/+$/, '');
  const hosts = customBase ? [customBase, ...ONEXBET_MIRRORS] : [...ONEXBET_MIRRORS];

  for (const host of hosts) {
    try {
      const [liveRes, preRes] = await Promise.allSettled([
        fetch(`${host}/LiveFeed/Get1x2_VZip?sports=${sportId}&count=100&lng=en&mode=4`, {
          headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(4500),
        }),
        fetch(`${host}/LineFeed/Get1x2_VZip?sports=${sportId}&count=100&lng=en&mode=4`, {
          headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(4500),
        }),
      ]);

      const items: OneXBetDirectoryItem[] = [];
      const parseBatch = (payload: OneXBetFeedPayload, feedSegment: 'live' | 'line'): void => {
        const list = Array.isArray(payload.Value) ? payload.Value : [];
        for (const ev of list) {
          const id = ev.I !== undefined ? String(ev.I) : '';
          const li = ev.LI !== undefined ? String(ev.LI) : '';
          const o1 = (ev.O1E || ev.O1 || '').trim();
          const o2 = (ev.O2E || ev.O2 || '').trim();
          const league = (ev.LE || ev.L || '').trim();
          if (!id || !li || !o1 || !o2 || !league) continue;
          const leagueSlug = slugify1xBet(league);
          const matchSlug = slugify1xBet(`${o1} ${o2}`);
          if (!leagueSlug || !matchSlug) continue;
          items.push({
            o1,
            o2,
            url: `https://1xbet-ph-mobi.com/en/${feedSegment}/${sportSlug}/${li}-${leagueSlug}/${id}-${matchSlug}`,
          });
        }
      };

      if (liveRes.status === 'fulfilled' && liveRes.value.ok) {
        parseBatch((await liveRes.value.json()) as OneXBetFeedPayload, 'live');
      }
      if (preRes.status === 'fulfilled' && preRes.value.ok) {
        parseBatch((await preRes.value.json()) as OneXBetFeedPayload, 'line');
      }

      if (items.length > 0) {
        oneXBetDirCache.set(sport, { expiresAt: now + 30_000, items });
        return items;
      }
    } catch {
      // Try next mirror
    }
  }
  return cached?.items ?? [];
}

async function enrichWith1xBetDirectUrl(game: EnrichedLiveGame): Promise<void> {
  try {
    const items = await fetchOneXBetSportDirectory(game.sport);
    const hit = items.find(
      (it) =>
        (teamWordsMatch(game.home.name, it.o1) && teamWordsMatch(game.away.name, it.o2)) ||
        (teamWordsMatch(game.home.name, it.o2) && teamWordsMatch(game.away.name, it.o1)),
    );
    if (hit) {
      game.oneXBetUrl = hit.url;
    }
  } catch {
    // Non-critical enrichment
  }
}

// ============================================================================
// 1xBet All Global Basketball (Live + Upcoming: CDBL, Liga A, IPBL, NBA, etc.)
// ============================================================================

interface Cached1xBetBasketballEvent {
  raw: OneXBetEventRaw;
  state: 'live' | 'pre';
  leagueName: string;
  directUrl: string;
}

const oneXBetBasketballEventMap = new Map<string, Cached1xBetBasketballEvent>();
const oneXBetFallbackEspnLeagueMap = new Map<string, string>();

function extract1xBetBasketballOdds(ev: OneXBetEventRaw): {
  homeDecimal: number | null;
  awayDecimal: number | null;
  homeSpread: number | null;
  homeSpreadOdds: number | null;
  awaySpreadOdds: number | null;
  overUnderLine: number | null;
  overOdds: number | null;
  underOdds: number | null;
} {
  const oddsArr = Array.isArray(ev.E) ? ev.E : [];
  const findOdd = (t: number): { c: number | null; p: number | null } => {
    const m = oddsArr.find((o) => o.T === t && typeof o.C === 'number' && o.C > 1.01);
    return {
      c: m?.C ? Number(m.C.toFixed(2)) : null,
      p: typeof m?.P === 'number' && Number.isFinite(m.P) ? m.P : null,
    };
  };
  // Basketball 2-way ML (incl. OT) is T=401/402; fallback to 3-way T=1/3
  const w1 = findOdd(401).c ?? findOdd(1).c;
  const w2 = findOdd(402).c ?? findOdd(3).c;
  const hc1 = findOdd(7);
  const hc2 = findOdd(8);
  const ov = findOdd(9);
  const un = findOdd(10);

  return {
    homeDecimal: w1,
    awayDecimal: w2,
    homeSpread: hc1.p ?? (hc2.p !== null ? -hc2.p : null),
    homeSpreadOdds: hc1.c,
    awaySpreadOdds: hc2.c,
    overUnderLine: ov.p ?? un.p,
    overOdds: ov.c,
    underOdds: un.c,
  };
}

function build1xBetBasketballDirectUrl(ev: OneXBetEventRaw, state: 'live' | 'pre'): string {
  const id = ev.I !== undefined ? String(ev.I) : '';
  const li = ev.LI !== undefined ? String(ev.LI) : '';
  const o1 = (ev.O1E || ev.O1 || '').trim();
  const o2 = (ev.O2E || ev.O2 || '').trim();
  const league = (ev.LE || ev.L || '').trim();
  const feedSegment = state === 'live' ? 'live' : 'line';
  const leagueSlug = slugify1xBet(league);
  const matchSlug = slugify1xBet(`${o1} ${o2}`);
  if (id && li && leagueSlug && matchSlug) {
    return `https://1xbet-ph-mobi.com/en/${feedSegment}/basketball/${li}-${leagueSlug}/${id}-${matchSlug}`;
  }
  return `https://1xbet-ph-mobi.com/en/${feedSegment}/basketball`;
}

export async function fetch1xBetBasketballLeagueData(_forceRefresh = false): Promise<LeagueLiveResponse> {
  const customBase = process.env.ONEXBET_BASE_URL?.trim().replace(/\/+$/, '');
  const hosts = customBase ? [customBase, ...ONEXBET_MIRRORS] : [...ONEXBET_MIRRORS];

  for (const host of hosts) {
    try {
      const [liveRes, preRes] = await Promise.allSettled([
        fetch(`${host}/LiveFeed/Get1x2_VZip?sports=3&count=150&lng=en&mode=4&country=146&getEmpty=true`, {
          headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(5500),
        }),
        fetch(`${host}/LineFeed/Get1x2_VZip?sports=3&count=250&lng=en&mode=4&country=146`, {
          headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(5500),
        }),
      ]);

      const rawBatches: Array<{ ev: OneXBetEventRaw; state: 'live' | 'pre' }> = [];
      if (liveRes.status === 'fulfilled' && liveRes.value.ok) {
        const payload = (await liveRes.value.json()) as OneXBetFeedPayload;
        for (const ev of Array.isArray(payload.Value) ? payload.Value : []) {
          rawBatches.push({ ev, state: 'live' });
        }
      }
      if (preRes.status === 'fulfilled' && preRes.value.ok) {
        const payload = (await preRes.value.json()) as OneXBetFeedPayload;
        for (const ev of Array.isArray(payload.Value) ? payload.Value : []) {
          rawBatches.push({ ev, state: 'pre' });
        }
      }

      if (rawBatches.length === 0) continue;

      const seenIds = new Set<string>();
      const matches: LiveMatch[] = [];
      const teamMap = new Map<string, LiveTeamStats>();
      const allTotals: number[] = [];

      for (const { ev, state } of rawBatches) {
        const id = ev.I !== undefined ? String(ev.I) : '';
        const homeName = (ev.O1E || ev.O1 || '').trim();
        const awayName = (ev.O2E || ev.O2 || '').trim();
        if (!id || !homeName || !awayName || seenIds.has(id)) continue;
        seenIds.add(id);

        const subLeague = (ev.LE || ev.L || 'Basketball').trim();
        const directUrl = build1xBetBasketballDirectUrl(ev, state);
        oneXBetBasketballEventMap.set(id, { raw: ev, state, leagueName: subLeague, directUrl });

        const odds = extract1xBetBasketballOdds(ev);
        const hScore = ev.SC?.FS?.S1 ?? 0;
        const aScore = ev.SC?.FS?.S2 ?? 0;
        const elapsedMin = typeof ev.SC?.TS === 'number' && ev.SC.TS > 0 ? Math.floor(ev.SC.TS / 60) : null;
        const periodLabel = ev.SC?.CPS || (ev.SC?.CP ? `Q${ev.SC.CP}` : 'Live');
        const startPht =
          typeof ev.S === 'number' && ev.S > 0 ? formatPhilippineTime(new Date(ev.S * 1000).toISOString()) : 'Scheduled';

        const statusText =
          state === 'live'
            ? `${subLeague} • ${periodLabel}${elapsedMin !== null ? ` (${elapsedMin}m)` : ''}`
            : `${subLeague} • ${startPht}`;

        const homeId = `1xb-${id}-h`;
        const awayId = `1xb-${id}-a`;

        // Infer realistic PPG baselines from 1xBet total & spread so the model works immediately
        const totalEst = odds.overUnderLine && odds.overUnderLine >= 80 && odds.overUnderLine <= 260 ? odds.overUnderLine : 168;
        allTotals.push(totalEst);
        const spreadEst = odds.homeSpread !== null && Math.abs(odds.homeSpread) <= 35 ? odds.homeSpread : 0;
        const homeExp = Number(Math.max(45, (totalEst - spreadEst) / 2).toFixed(1));
        const awayExp = Number(Math.max(45, (totalEst + spreadEst) / 2).toFixed(1));

        if (!teamMap.has(homeId)) {
          teamMap.set(homeId, {
            id: homeId,
            name: homeName,
            shortName: homeName.slice(0, 14),
            gamesPlayed: 10,
            avgScored: homeExp,
            avgAllowed: awayExp,
            record: subLeague,
          });
        }
        if (!teamMap.has(awayId)) {
          teamMap.set(awayId, {
            id: awayId,
            name: awayName,
            shortName: awayName.slice(0, 14),
            gamesPlayed: 10,
            avgScored: awayExp,
            avgAllowed: homeExp,
            record: subLeague,
          });
        }

        const psList = Array.isArray(ev.SC?.PS) ? ev.SC.PS : [];
        const periodScores =
          psList.length > 0
            ? {
                home: psList.map((p) => Number(p.Value?.S1 ?? 0)),
                away: psList.map((p) => Number(p.Value?.S2 ?? 0)),
              }
            : undefined;
        const quickStats: LiveMatchQuickStat[] = [];
        for (const row of ev.SC?.ST?.[0]?.Value ?? []) {
          const lbl = (row.N || '').trim();
          const s1 = String(row.S1 ?? '').trim();
          const s2 = String(row.S2 ?? '').trim();
          if (!lbl || !s1 || !s2) continue;
          if (/foul|3-pointer|2-pointer|free throw|rebound/i.test(lbl)) {
            quickStats.push({ label: lbl, home: s1, away: s2 });
          }
          if (quickStats.length >= 4) break;
        }

        matches.push({
          id,
          shortName: `${awayName} @ ${homeName}`,
          statusText,
          state: state === 'live' ? 'in' : 'pre',
          liveMinute: elapsedMin,
          homeTeamId: homeId,
          homeTeamName: homeName,
          homeScore: state === 'live' ? String(hScore) : '',
          awayTeamId: awayId,
          awayTeamName: awayName,
          awayScore: state === 'live' ? String(aScore) : '',
          odds:
            odds.homeDecimal || odds.awayDecimal || odds.overUnderLine || odds.homeSpread !== null
              ? {
                  homeDecimal: odds.homeDecimal,
                  drawDecimal: null,
                  awayDecimal: odds.awayDecimal,
                  overUnderLine: odds.overUnderLine,
                  homeSpread: odds.homeSpread,
                }
              : null,
          leagueKey: '1xbet-all',
          leagueLabel: subLeague,
          sources: ['1xbet'],
          ...(periodScores ? { periodScores } : {}),
          ...(quickStats.length > 0 ? { quickStats } : {}),
          oneXBetUrl: directUrl,
        });
      }

      const avgPpg =
        allTotals.length > 0
          ? Number((allTotals.reduce((a, b) => a + b, 0) / allTotals.length / 2).toFixed(1))
          : 84.0;

      return {
        sport: 'basketball',
        league: '1xbet-all',
        leagueName: '1xBet All Live & Upcoming (Global)',
        updatedAt: new Date().toISOString(),
        leagueAvgScored: avgPpg,
        teams: Array.from(teamMap.values()),
        matches,
      };
    } catch {
      // Try next mirror
    }
  }

  // If 1xBet mirrors are blocked by local network/firewall, aggregate all ESPN Basketball leagues so the user still gets 30+ games
  const espnLeagues = [
    'nba',
    'mens-college-basketball',
    'womens-college-basketball',
    'nbl',
    'euroleague',
    'wnba',
    'nba-development',
    'fiba',
  ] as const;

  const settled = await Promise.allSettled(espnLeagues.map((lg) => fetchLeagueLiveData('basketball', lg, false)));
  const combinedMatches: LiveMatch[] = [];
  const combinedTeams = new Map<string, LiveTeamStats>();
  const seenMatchIds = new Set<string>();

  for (let i = 0; i < settled.length; i++) {
    const res = settled[i];
    const lg = espnLeagues[i];
    if (res.status !== 'fulfilled') continue;
    const d = res.value;
    for (const t of d.teams) {
      if (!combinedTeams.has(t.id)) combinedTeams.set(t.id, t);
    }
    for (const m of d.matches) {
      if (seenMatchIds.has(m.id)) continue;
      seenMatchIds.add(m.id);
      oneXBetFallbackEspnLeagueMap.set(m.id, lg);
      combinedMatches.push({
        ...m,
        leagueKey: lg,
        leagueLabel: d.leagueName,
        sources: m.sources ?? ['espn'],
        statusText: `${d.leagueName} • ${m.statusText}`,
      });
    }
  }

  combinedMatches.sort((a, b) => {
    const rank = (s: string) => (s === 'in' ? 0 : s === 'pre' ? 1 : 2);
    return rank(a.state) - rank(b.state);
  });

  return {
    sport: 'basketball',
    league: '1xbet-all',
    leagueName: 'All Global Basketball (ESPN Fallback — 1xBet blocked on local network)',
    updatedAt: new Date().toISOString(),
    leagueAvgScored: 88.0,
    teams: Array.from(combinedTeams.values()),
    matches: combinedMatches,
  };
}

async function fetch1xBetBasketballEnrichedGame(eventId: string, forceRefresh = false): Promise<EnrichedLiveGame> {
  const espnLg = oneXBetFallbackEspnLeagueMap.get(eventId);
  if (espnLg && !oneXBetBasketballEventMap.has(eventId)) {
    return fetchEnrichedLiveGame('basketball', espnLg, eventId, forceRefresh);
  }
  if (forceRefresh || !oneXBetBasketballEventMap.has(eventId)) {
    await fetch1xBetBasketballLeagueData(true);
  }
  const espnLgAfter = oneXBetFallbackEspnLeagueMap.get(eventId);
  if (espnLgAfter && !oneXBetBasketballEventMap.has(eventId)) {
    return fetchEnrichedLiveGame('basketball', espnLgAfter, eventId, forceRefresh);
  }
  const entry = oneXBetBasketballEventMap.get(eventId);
  if (!entry) {
    throw new Error(`1xBet Basketball match ${eventId} not found in current live/upcoming feed.`);
  }
  const { raw: ev, state, leagueName, directUrl } = entry;
  const homeName = (ev.O1E || ev.O1 || 'Home').trim();
  const awayName = (ev.O2E || ev.O2 || 'Away').trim();
  const hScore = ev.SC?.FS?.S1 ?? 0;
  const aScore = ev.SC?.FS?.S2 ?? 0;

  const psList = Array.isArray(ev.SC?.PS) ? ev.SC.PS : [];
  const homeLinescores = psList.map((p) => Number(p.Value?.S1 ?? 0));
  const awayLinescores = psList.map((p) => Number(p.Value?.S2 ?? 0));

  const elapsedMin = typeof ev.SC?.TS === 'number' && ev.SC.TS > 0 ? Math.floor(ev.SC.TS / 60) : null;
  const periodLabel = ev.SC?.CPS || (ev.SC?.CP ? `Q${ev.SC.CP}` : 'Live');
  const startPht =
    (typeof ev.S === 'number' && ev.S > 0 ? formatPhilippineTime(new Date(ev.S * 1000).toISOString()) : null) ??
    'Scheduled';
  const clock =
    state === 'live'
      ? `${periodLabel}${elapsedMin !== null ? ` • ${elapsedMin}m` : ''}`
      : startPht;

  // Parse live box stats from SC.ST (Fouls, 2-pointers, 3-pointers, Free throws)
  const stats: EnrichedLiveGameStats = {};
  const recentEvents: EnrichedLiveGameEvent[] = [];
  const statRows = ev.SC?.ST?.[0]?.Value ?? [];
  for (const row of statRows) {
    const label = (row.N || '').toLowerCase();
    const s1 = Number(row.S1);
    const s2 = Number(row.S2);
    if (!Number.isFinite(s1) || !Number.isFinite(s2)) continue;
    if (label.includes('foul')) {
      stats.fouls = [s1, s2];
    } else if (label.includes('3-pointer')) {
      recentEvents.push({ time: periodLabel, team: s1 >= s2 ? 'home' : 'away', text: `3-Pointers Made: ${homeName} ${s1} – ${s2} ${awayName}` });
    } else if (label.includes('2-pointer')) {
      recentEvents.push({ time: periodLabel, team: s1 >= s2 ? 'home' : 'away', text: `2-Pointers Made: ${homeName} ${s1} – ${s2} ${awayName}` });
    } else if (label.includes('free throw')) {
      recentEvents.push({ time: periodLabel, team: s1 >= s2 ? 'home' : 'away', text: `Free Throws Made: ${homeName} ${s1} – ${s2} ${awayName}` });
    }
  }

  const odds = extract1xBetBasketballOdds(ev);
  const liveOdds: EnrichedLiveOdds | undefined =
    odds.homeDecimal || odds.awayDecimal || odds.overUnderLine || odds.homeSpread !== null
      ? {
          bookmaker: '1xBet PH Live',
          homeML: odds.homeDecimal ?? undefined,
          awayML: odds.awayDecimal ?? undefined,
          spread:
            odds.homeSpread !== null && odds.homeSpreadOdds && odds.awaySpreadOdds
              ? { line: odds.homeSpread, home: odds.homeSpreadOdds, away: odds.awaySpreadOdds }
              : undefined,
          total:
            odds.overUnderLine !== null && odds.overOdds && odds.underOdds
              ? { line: odds.overUnderLine, over: odds.overOdds, under: odds.underOdds }
              : undefined,
        }
      : undefined;

  return {
    id: eventId,
    sport: 'basketball',
    league: leagueName,
    status: state === 'live' ? 'live' : 'scheduled',
    clock,
    home: {
      id: `1xb-${eventId}-h`,
      name: homeName,
      logo: '',
      score: hScore,
      periodScores: homeLinescores,
      record: leagueName,
    },
    away: {
      id: `1xb-${eventId}-a`,
      name: awayName,
      logo: '',
      score: aScore,
      periodScores: awayLinescores,
      record: leagueName,
    },
    sources: ['1xbet'],
    stats: Object.keys(stats).length > 0 ? stats : undefined,
    recentEvents: recentEvents.length > 0 ? recentEvents : undefined,
    liveOdds,
    oneXBetUrl: directUrl,
  };
}

// ============================================================================
// 1xBet All Global Football (Live + Line: All Global Leagues + ESPN Fallback)
// ============================================================================

const oneXBetFootballEventMap = new Map<string, Cached1xBetBasketballEvent>();
const oneXBetFootballFallbackEspnLeagueMap = new Map<string, string>();

function extract1xBetFootballOdds(ev: OneXBetEventRaw): {
  homeDecimal: number | null;
  drawDecimal: number | null;
  awayDecimal: number | null;
  homeSpread: number | null;
  homeSpreadOdds: number | null;
  awaySpreadOdds: number | null;
  overUnderLine: number | null;
  overOdds: number | null;
  underOdds: number | null;
} {
  const oddsArr = Array.isArray(ev.E) ? ev.E : [];
  const findOdd = (t: number): { c: number | null; p: number | null } => {
    const m = oddsArr.find((o) => o.T === t && typeof o.C === 'number' && o.C > 1.01);
    return {
      c: m?.C ? Number(m.C.toFixed(2)) : null,
      p: typeof m?.P === 'number' && Number.isFinite(m.P) ? m.P : null,
    };
  };
  const w1 = findOdd(1).c;
  const x = findOdd(2).c;
  const w2 = findOdd(3).c;
  const hc1 = findOdd(7);
  const hc2 = findOdd(8);
  const ov = findOdd(9);
  const un = findOdd(10);

  return {
    homeDecimal: w1,
    drawDecimal: x,
    awayDecimal: w2,
    homeSpread: hc1.p ?? (hc2.p !== null ? -hc2.p : null),
    homeSpreadOdds: hc1.c,
    awaySpreadOdds: hc2.c,
    overUnderLine: ov.p ?? un.p,
    overOdds: ov.c,
    underOdds: un.c,
  };
}

function build1xBetFootballDirectUrl(ev: OneXBetEventRaw, state: 'live' | 'pre'): string {
  const id = ev.I !== undefined ? String(ev.I) : '';
  const li = ev.LI !== undefined ? String(ev.LI) : '';
  const o1 = (ev.O1E || ev.O1 || '').trim();
  const o2 = (ev.O2E || ev.O2 || '').trim();
  const league = (ev.LE || ev.L || '').trim();
  const feedSegment = state === 'live' ? 'live' : 'line';
  const leagueSlug = slugify1xBet(league);
  const matchSlug = slugify1xBet(`${o1} ${o2}`);
  if (id && li && leagueSlug && matchSlug) {
    return `https://1xbet-ph-mobi.com/en/${feedSegment}/football/${li}-${leagueSlug}/${id}-${matchSlug}`;
  }
  return `https://1xbet-ph-mobi.com/en/${feedSegment}/football`;
}

export async function fetch1xBetFootballLeagueData(_forceRefresh = false): Promise<LeagueLiveResponse> {
  const customBase = process.env.ONEXBET_BASE_URL?.trim().replace(/\/+$/, '');
  const hosts = customBase ? [customBase, ...ONEXBET_MIRRORS] : [...ONEXBET_MIRRORS];

  for (const host of hosts) {
    try {
      const [liveRes, preRes] = await Promise.allSettled([
        fetch(`${host}/LiveFeed/Get1x2_VZip?sports=1&count=150&lng=en&mode=4&country=146&getEmpty=true`, {
          headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(5500),
        }),
        fetch(`${host}/LineFeed/Get1x2_VZip?sports=1&count=150&lng=en&mode=4&country=146`, {
          headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
          signal: AbortSignal.timeout(5500),
        }),
      ]);

      const rawBatches: Array<{ ev: OneXBetEventRaw; state: 'live' | 'pre' }> = [];
      if (liveRes.status === 'fulfilled' && liveRes.value.ok) {
        const payload = (await liveRes.value.json()) as OneXBetFeedPayload;
        for (const ev of Array.isArray(payload.Value) ? payload.Value : []) {
          rawBatches.push({ ev, state: 'live' });
        }
      }
      if (preRes.status === 'fulfilled' && preRes.value.ok) {
        const payload = (await preRes.value.json()) as OneXBetFeedPayload;
        for (const ev of Array.isArray(payload.Value) ? payload.Value : []) {
          rawBatches.push({ ev, state: 'pre' });
        }
      }

      if (rawBatches.length === 0) continue;

      const seenIds = new Set<string>();
      const matches: LiveMatch[] = [];
      const teamMap = new Map<string, LiveTeamStats>();

      for (const { ev, state } of rawBatches) {
        const id = ev.I !== undefined ? String(ev.I) : '';
        const homeName = (ev.O1E || ev.O1 || '').trim();
        const awayName = (ev.O2E || ev.O2 || '').trim();
        if (!id || !homeName || !awayName || seenIds.has(id)) continue;
        seenIds.add(id);

        const subLeague = (ev.LE || ev.L || 'Football').trim();
        const directUrl = build1xBetFootballDirectUrl(ev, state);
        oneXBetFootballEventMap.set(id, { raw: ev, state, leagueName: subLeague, directUrl });

        const odds = extract1xBetFootballOdds(ev);
        const hScore = ev.SC?.FS?.S1 ?? 0;
        const aScore = ev.SC?.FS?.S2 ?? 0;
        const elapsedMin = typeof ev.SC?.TS === 'number' && ev.SC.TS > 0 ? Math.min(120, Math.floor(ev.SC.TS / 60)) : null;
        const periodLabel = ev.SC?.CPS || (ev.SC?.CP === 2 ? '2nd half' : '1st half');
        const startPht =
          (typeof ev.S === 'number' && ev.S > 0 ? formatPhilippineTime(new Date(ev.S * 1000).toISOString()) : null) ??
          'Scheduled';

        const statusText =
          state === 'live'
            ? `${subLeague} • ${periodLabel}${elapsedMin !== null ? ` (${elapsedMin}')` : ''}`
            : `${subLeague} • ${startPht}`;

        const homeId = `1xf-${id}-h`;
        const awayId = `1xf-${id}-a`;

        // Infer realistic Poisson goals/game baselines from 1xBet total line & 1X2 odds
        const totalGoals = odds.overUnderLine && odds.overUnderLine >= 1.5 && odds.overUnderLine <= 5.5 ? odds.overUnderLine : 2.6;
        let homeShare = 0.53;
        if (odds.homeDecimal && odds.awayDecimal && odds.homeDecimal > 1.01 && odds.awayDecimal > 1.01) {
          const pH = 1 / odds.homeDecimal;
          const pA = 1 / odds.awayDecimal;
          homeShare = Math.max(0.22, Math.min(0.78, pH / (pH + pA)));
        }
        const homeXg = Number(Math.max(0.45, totalGoals * homeShare).toFixed(2));
        const awayXg = Number(Math.max(0.45, totalGoals * (1 - homeShare)).toFixed(2));

        if (!teamMap.has(homeId)) {
          teamMap.set(homeId, {
            id: homeId,
            name: homeName,
            shortName: homeName.slice(0, 14),
            gamesPlayed: 10,
            avgScored: homeXg,
            avgAllowed: awayXg,
            record: subLeague,
          });
        }
        if (!teamMap.has(awayId)) {
          teamMap.set(awayId, {
            id: awayId,
            name: awayName,
            shortName: awayName.slice(0, 14),
            gamesPlayed: 10,
            avgScored: awayXg,
            avgAllowed: homeXg,
            record: subLeague,
          });
        }

        const psList = Array.isArray(ev.SC?.PS) ? ev.SC.PS : [];
        const periodScores =
          psList.length > 0
            ? {
                home: psList.map((p) => Number(p.Value?.S1 ?? 0)),
                away: psList.map((p) => Number(p.Value?.S2 ?? 0)),
              }
            : undefined;
        const quickStats: LiveMatchQuickStat[] = [];
        for (const row of ev.SC?.ST?.[0]?.Value ?? []) {
          const lbl = (row.N || '').trim();
          const s1 = String(row.S1 ?? '').trim();
          const s2 = String(row.S2 ?? '').trim();
          if (!lbl || !s1 || !s2) continue;
          if (/possession|shot|corner|card|attack/i.test(lbl)) {
            quickStats.push({ label: lbl, home: s1, away: s2 });
          }
          if (quickStats.length >= 4) break;
        }

        matches.push({
          id,
          shortName: `${homeName} vs ${awayName}`,
          statusText,
          state: state === 'live' ? 'in' : 'pre',
          liveMinute: elapsedMin,
          homeTeamId: homeId,
          homeTeamName: homeName,
          homeScore: state === 'live' ? String(hScore) : '',
          awayTeamId: awayId,
          awayTeamName: awayName,
          awayScore: state === 'live' ? String(aScore) : '',
          odds:
            odds.homeDecimal || odds.drawDecimal || odds.awayDecimal || odds.overUnderLine
              ? {
                  homeDecimal: odds.homeDecimal,
                  drawDecimal: odds.drawDecimal,
                  awayDecimal: odds.awayDecimal,
                  overUnderLine: odds.overUnderLine,
                  homeSpread: odds.homeSpread,
                }
              : null,
          leagueKey: '1xbet-all',
          leagueLabel: subLeague,
          sources: ['1xbet'],
          ...(periodScores ? { periodScores } : {}),
          ...(quickStats.length > 0 ? { quickStats } : {}),
          oneXBetUrl: directUrl,
        });
      }

      return {
        sport: 'football',
        league: '1xbet-all',
        leagueName: '1xBet All Live & Upcoming Football (Global)',
        updatedAt: new Date().toISOString(),
        leagueAvgScored: 1.35,
        teams: Array.from(teamMap.values()),
        matches,
      };
    } catch {
      // Try next mirror
    }
  }

  // Fallback when 1xBet is blocked by local firewall: aggregate all major ESPN Football leagues
  const espnLeagues = [
    'eng.1',
    'esp.1',
    'ita.1',
    'ger.1',
    'fra.1',
    'uefa.champions',
    'uefa.europa',
    'uefa.europa.conf',
    'eng.2',
    'ned.1',
    'por.1',
    'usa.1',
    'mex.1',
    'bra.1',
    'arg.1',
    'jpn.1',
    'ksa.1',
    'aus.1',
  ] as const;

  const settled = await mapInBatches([...espnLeagues], 6, 40, async (lg) => ({
    lg,
    data: await fetchLeagueLiveData('football', lg, false),
  }));

  const combinedMatches: LiveMatch[] = [];
  const combinedTeams = new Map<string, LiveTeamStats>();
  const seenMatchIds = new Set<string>();

  for (const r of settled) {
    if (r.status !== 'fulfilled') continue;
    const { lg, data: d } = r.value;
    for (const t of d.teams) {
      if (!combinedTeams.has(t.id)) combinedTeams.set(t.id, t);
    }
    for (const m of d.matches) {
      if (seenMatchIds.has(m.id)) continue;
      seenMatchIds.add(m.id);
      oneXBetFootballFallbackEspnLeagueMap.set(m.id, lg);
      combinedMatches.push({
        ...m,
        leagueKey: lg,
        leagueLabel: d.leagueName,
        sources: m.sources ?? ['espn'],
        statusText: `${d.leagueName} • ${m.statusText}`,
      });
    }
  }

  combinedMatches.sort((a, b) => {
    const rank = (s: string) => (s === 'in' ? 0 : s === 'pre' ? 1 : 2);
    return rank(a.state) - rank(b.state);
  });

  return {
    sport: 'football',
    league: '1xbet-all',
    leagueName: 'All Global Football (ESPN Fallback — 1xBet blocked on local network)',
    updatedAt: new Date().toISOString(),
    leagueAvgScored: 1.35,
    teams: Array.from(combinedTeams.values()),
    matches: combinedMatches,
  };
}

async function fetch1xBetFootballEnrichedGame(eventId: string, forceRefresh = false): Promise<EnrichedLiveGame> {
  const espnLg = oneXBetFootballFallbackEspnLeagueMap.get(eventId);
  if (espnLg && !oneXBetFootballEventMap.has(eventId)) {
    return fetchEnrichedLiveGame('football', espnLg, eventId, forceRefresh);
  }
  if (forceRefresh || !oneXBetFootballEventMap.has(eventId)) {
    await fetch1xBetFootballLeagueData(true);
  }
  const espnLgAfter = oneXBetFootballFallbackEspnLeagueMap.get(eventId);
  if (espnLgAfter && !oneXBetFootballEventMap.has(eventId)) {
    return fetchEnrichedLiveGame('football', espnLgAfter, eventId, forceRefresh);
  }
  const entry = oneXBetFootballEventMap.get(eventId);
  if (!entry) {
    throw new Error(`1xBet Football match ${eventId} not found in current live/upcoming feed.`);
  }
  const { raw: ev, state, leagueName, directUrl } = entry;
  const homeName = (ev.O1E || ev.O1 || 'Home').trim();
  const awayName = (ev.O2E || ev.O2 || 'Away').trim();
  const hScore = ev.SC?.FS?.S1 ?? 0;
  const aScore = ev.SC?.FS?.S2 ?? 0;

  const psList = Array.isArray(ev.SC?.PS) ? ev.SC.PS : [];
  const homePeriods = psList.map((p) => Number(p.Value?.S1 ?? 0));
  const awayPeriods = psList.map((p) => Number(p.Value?.S2 ?? 0));

  const elapsedMin = typeof ev.SC?.TS === 'number' && ev.SC.TS > 0 ? Math.min(120, Math.floor(ev.SC.TS / 60)) : null;
  const periodLabel = ev.SC?.CPS || (ev.SC?.CP === 2 ? '2nd half' : '1st half');
  const startPht =
    (typeof ev.S === 'number' && ev.S > 0 ? formatPhilippineTime(new Date(ev.S * 1000).toISOString()) : null) ??
    'Scheduled';
  const clock =
    state === 'live'
      ? `${periodLabel}${elapsedMin !== null ? ` • ${elapsedMin}'` : ''}`
      : startPht;

  const stats: EnrichedLiveGameStats = {};
  const recentEvents: EnrichedLiveGameEvent[] = [];
  const statRows = ev.SC?.ST?.[0]?.Value ?? [];
  for (const row of statRows) {
    const label = (row.N || '').toLowerCase();
    const s1 = Number(row.S1);
    const s2 = Number(row.S2);
    if (!Number.isFinite(s1) || !Number.isFinite(s2)) continue;
    if (label.includes('possession')) {
      stats.possession = [s1, s2];
    } else if (label.includes('shots on target') || label.includes('on target')) {
      stats.shotsOnTarget = [s1, s2];
    } else if (label.includes('corner')) {
      stats.corners = [s1, s2];
    } else if (label.includes('red card')) {
      stats.redCards = [s1, s2];
    } else if (label.includes('yellow') || label.includes('attack')) {
      recentEvents.push({ time: periodLabel, team: s1 >= s2 ? 'home' : 'away', text: `${row.N}: ${homeName} ${s1} – ${s2} ${awayName}` });
    }
  }

  const odds = extract1xBetFootballOdds(ev);
  const liveOdds: EnrichedLiveOdds | undefined =
    odds.homeDecimal || odds.drawDecimal || odds.awayDecimal || odds.overUnderLine
      ? {
          bookmaker: '1xBet PH Live',
          homeML: odds.homeDecimal ?? undefined,
          draw: odds.drawDecimal ?? undefined,
          awayML: odds.awayDecimal ?? undefined,
          spread:
            odds.homeSpread !== null && odds.homeSpreadOdds && odds.awaySpreadOdds
              ? { line: odds.homeSpread, home: odds.homeSpreadOdds, away: odds.awaySpreadOdds }
              : undefined,
          total:
            odds.overUnderLine !== null && odds.overOdds && odds.underOdds
              ? { line: odds.overUnderLine, over: odds.overOdds, under: odds.underOdds }
              : undefined,
        }
      : undefined;

  return {
    id: eventId,
    sport: 'football',
    league: leagueName,
    status: state === 'live' ? 'live' : 'scheduled',
    clock,
    home: {
      id: `1xf-${eventId}-h`,
      name: homeName,
      logo: '',
      score: hScore,
      periodScores: homePeriods,
      record: leagueName,
    },
    away: {
      id: `1xf-${eventId}-a`,
      name: awayName,
      logo: '',
      score: aScore,
      periodScores: awayPeriods,
      record: leagueName,
    },
    sources: ['1xbet'],
    stats: Object.keys(stats).length > 0 ? stats : undefined,
    recentEvents: recentEvents.length > 0 ? recentEvents : undefined,
    liveOdds,
    oneXBetUrl: directUrl,
  };
}
