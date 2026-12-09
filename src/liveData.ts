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

export interface LiveMatch {
  id: string;
  shortName: string;
  statusText: string;
  state: 'pre' | 'in' | 'post';
  homeTeamId: string;
  homeTeamName: string;
  homeScore: string;
  awayTeamId: string;
  awayTeamName: string;
  awayScore: string;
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
    shortName?: string;
    status?: {
      type?: {
        state?: string;
        shortDetail?: string;
      };
    };
    competitions?: Array<{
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

    matches.push({
      id: ev.id,
      shortName: ev.shortName ?? `${away.team.shortDisplayName ?? 'Away'} @ ${home.team.shortDisplayName ?? 'Home'}`,
      statusText: ev.status?.type?.shortDetail ?? (state === 'in' ? 'LIVE' : 'Scheduled'),
      state,
      homeTeamId: home.team.id,
      homeTeamName: home.team.displayName ?? home.team.shortDisplayName ?? 'Home',
      homeScore: home.score ?? '0',
      awayTeamId: away.team.id,
      awayTeamName: away.team.displayName ?? away.team.shortDisplayName ?? 'Away',
      awayScore: away.score ?? '0',
    });
  }

  return matches;
}

const CACHE_TTL_MS = 60_000;
const cache = new Map<string, { expiresAt: number; data: LeagueLiveResponse }>();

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

  const standingsUrl = `https://site.api.espn.com/apis/v2/sports/${leagueMeta.espnSport}/${league}/standings`;
  const scoreboardUrl = `https://site.api.espn.com/apis/site/v2/sports/${leagueMeta.espnSport}/${league}/scoreboard`;

  const [standingsRes, scoreboardRes] = await Promise.all([
    fetch(standingsUrl, { signal: AbortSignal.timeout(8000) }),
    fetch(scoreboardUrl, { signal: AbortSignal.timeout(8000) }),
  ]);

  if (!standingsRes.ok) {
    throw new Error(`Standings request failed (${standingsRes.status})`);
  }

  const standingsJson = (await standingsRes.json()) as EspnStandingsPayload;
  const scoreboardJson = scoreboardRes.ok
    ? ((await scoreboardRes.json()) as EspnScoreboardPayload)
    : { events: [] };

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
}
