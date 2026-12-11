import {
  computeBasketballModel,
  computeFootballHalves,
  computeFootballPoisson,
  computeLiveBasketballModel,
  computeLiveFootballPoisson,
  computePlayerProp,
  computeTableTennisModel,
  computeTableTennisSingleSetMarkets,
  estimateFootballLambdas,
  estimateTableTennisPointProb,
  evaluateBetBuilder,
  evaluateFootballCorrelatedSlip,
  evaluateMarketGroup,
  parseBasketballRemainingMinutes,
  type BetBuilderLeg,
  type FootballLegKey,
  type LiveBasketballModelResult,
  type MarketEvaluation,
  type NbaPropMarket,
  type PlayerPropResult,
  type TableTennisModelResult,
  type TableTennisSingleSetResult,
} from './math.js';
import type {
  BasketballSafeAltPick,
  EnrichedLiveGame,
  FootballSafeFarmPick,
  GlobalFootballTeamResult,
  LeagueLiveResponse,
  LiveGamesAggregatedResponse,
  LiveMatch,
  LiveTeamStats,
  NbaPlayerGameLogEntry,
  NbaPlayerSearchResult,
  NbaPlayerSeasonStats,
  NbaPropSuggestion,
  NbaRosterPlayer,
  NbaTeamPropGroup,
  SportBetSuggestion,
  SportKey,
  TableTennisBetSuggestion,
  TableTennisLiveResponse,
  TableTennisMatch,
  TableTennisSet2FarmPick,
} from './liveData.js';

type ActiveTab = SportKey | 'table-tennis' | 'nba-props';
type FootballMode = 'avg' | 'xg';
type FootballMarketTab = 'ft' | '1h' | '2h' | 'htft';

let activeTab: ActiveTab = 'football';
let footballMode: FootballMode = 'avg';
let footballMarketTab: FootballMarketTab = 'ft';
let lastFootballLambdas: { lambdaHome: number; lambdaAway: number } = { lambdaHome: 1.9, lambdaAway: 0.9 };
let selectedFootballMatch: LiveMatch | null = null;
let footballAutoRefreshTimer: number | null = null;
let basketballLiveMode = false;
let selectedBasketballMatch: LiveMatch | null = null;
let basketballAutoRefreshTimer: number | null = null;
let lastBasketballModel: LiveBasketballModelResult | null = null;
let bbQuickPickNextSide: 'home' | 'away' = 'home';
let selectedBbHandicapSide: 'home' | 'away' | null = null;
let selectedBbTotalSide: 'over' | 'under' | null = null;

// Table Tennis state
let ttLiveData: TableTennisLiveResponse | null = null;
let selectedTtMatch: TableTennisMatch | null = null;
let ttLiveMode = false;
let ttAutoRefreshTimer: number | null = null;
let selectedTtHandicapSide: 'p1' | 'p2' | null = null;
let selectedTtTotalSide: 'over' | 'under' | null = null;
let ttMarketScope: 'match' | number = 'match';
let ttPicksFilter: 'all' | 'live' | 'upcoming' | 'ev' = 'all';
let ttFarmFilter: 'all' | 'safe' | 'value' | 'set1-live' | 'u195' | 'late-sets' | 'dip-snipe' | 'ev-now' = 'all';
let ttFarmStrictFilter = true;
let ttFarmAutoScanTimer: number | null = null;
let ttFarmPingEnabled = true;
const ttFarmSeenIds = new Set<string>();
let ttFarmNewIds = new Set<string>();
let ttLeagueFilter: 'all' | 'high-stability' | 'tt-cup' | 'liga-pro' | 'setka' | 'wtt' | 'tt-elite' = 'all';
const TT_BUILDER_STORAGE_KEY = 'sports_prob_calc_tt_builder_v1';
const TT_LADDER_STORAGE_KEY = 'sports_prob_calc_tt_farm_ladder_v1';
const TT_JOURNAL_STORAGE_KEY = 'sports_prob_calc_tt_farm_journal_v1';

interface TtFarmJournalEntry {
  id: string;
  ts: string;
  league: string;
  strategy: string;
  tier: 'safe' | 'value';
  pickLabel: string;
  odds: number;
  stake: number;
  result: 'won' | 'lost';
  pnl: number;
}
let ttFarmJournal: TtFarmJournalEntry[] = [];

interface TtMatchSnap {
  setsP1: number;
  setsP2: number;
  p1: number;
  p2: number;
  p1Win: number | null;
  p2Win: number | null;
  totalLine: number | null;
}
const ttPrevMatchSnapshots = new Map<string, TtMatchSnap>();
const ttMomentumAlerts = new Map<string, string>();

interface TtFarmLadderState {
  baseStake: number;
  avgOdds: number;
  targetSteps: number;
  stopLossLimit: number;
  currentStep: number;
  lossesToday: number;
  winsToday: number;
  sessionPnl: number;
}
let ttLadderState: TtFarmLadderState = {
  baseStake: 500,
  avgOdds: 1.3,
  targetSteps: 4,
  stopLossLimit: 2,
  currentStep: 1,
  lossesToday: 0,
  winsToday: 0,
  sessionPnl: 0,
};
let ttBuilderLegs: BetBuilderLeg[] = [];
let lastTtSnapshot: {
  scopePrefix: string;
  p1Name: string;
  p2Name: string;
  p1WinProb: number;
  p2WinProb: number;
  ptsHcLine: number;
  p1HcProb: number;
  p2HcProb: number;
  totalLine: number;
  overProb: number;
  underProb: number;
} | null = null;

interface BasketballAdvancePick {
  id: string;
  league: string;
  matchup: string;
  pickLabel: string;
  modelProb: number;
  bookOdds: number | null;
  createdAt: string;
}

const BB_ADVANCE_PICKS_KEY = 'sports_prob_calc_bb_advance_picks_v1';
let bbAdvancePicks: BasketballAdvancePick[] = [];
let footballSlipLegs: Array<{ key: FootballLegKey; label: string }> = [];
let globalSearchTimer: number | null = null;

const liveState: Record<SportKey, { data: LeagueLiveResponse | null; selectedMatchId: string | null }> = {
  football: { data: null, selectedMatchId: null },
  basketball: { data: null, selectedMatchId: null },
};

type LiveBoardViewMode = 'cards' | 'pills';
type LiveBoardFilterMode = 'all' | 'live';
const liveBoardState: Record<
  SportKey,
  {
    view: LiveBoardViewMode;
    filter: LiveBoardFilterMode;
    mergedMatches: LiveMatch[] | null;
    autoTimer: number | null;
  }
> = {
  football: { view: 'cards', filter: 'all', mergedMatches: null, autoTimer: null },
  basketball: { view: 'cards', filter: 'all', mergedMatches: null, autoTimer: null },
};

const enrichedAutoTimer: Record<SportKey, number | null> = {
  football: null,
  basketball: null,
};
const enrichedActiveSelection: Record<SportKey, { league: string; eventId: string } | null> = {
  football: null,
  basketball: null,
};

type PicksFilterMode = 'all' | 'live' | 'upcoming' | 'ev';
const sportPicksState: Record<SportKey, { picks: SportBetSuggestion[]; filter: PicksFilterMode; loaded: boolean }> = {
  football: { picks: [], filter: 'all', loaded: false },
  basketball: { picks: [], filter: 'all', loaded: false },
};

let nbaTeamsCache: LiveTeamStats[] = [];
let nbaMatchesCache: LiveMatch[] = [];
let selectedPropMatchId: string | null = null;
let selectedPropMatch: LiveMatch | null = null;
let currentGameMarketModel: {
  awayName: string;
  homeName: string;
  spreadLine: number;
  totalLine: number;
  awayWin: number;
  homeWin: number;
  awaySpread: number;
  homeSpread: number;
  overTotal: number;
  underTotal: number;
} | null = null;
let currentNbaPlayerStats: NbaPlayerSeasonStats | null = null;
let currentNbaPlayerMeta: Partial<NbaRosterPlayer> | null = null;
const nbaRosterPlayersById = new Map<string, NbaRosterPlayer>();
let nbaPlayerSearchTimer: number | null = null;
let nbaSearchResultsCache: NbaPlayerSearchResult[] = [];
let nbaSearchHighlightIdx = -1;
let propChartWindow: 10 | 5 = 10;
let propChartSplit: 'all' | 'home' | 'away' = 'all';
let propSuggestionsCache: NbaPropSuggestion[] = [];
let propSuggestionsByTeamCache: NbaTeamPropGroup[] = [];
let propSortMode: 'edge' | 'hit' | 'l5' = 'edge';
let lastPropResult: PlayerPropResult | null = null;
let builderLegs: BetBuilderLeg[] = [];

function getInput(id: string): HTMLInputElement {
  const el = document.getElementById(id);
  if (!(el instanceof HTMLInputElement)) {
    throw new Error(`Missing input #${id}`);
  }
  return el;
}

function getSelect(id: string): HTMLSelectElement {
  const el = document.getElementById(id);
  if (!(el instanceof HTMLSelectElement)) {
    throw new Error(`Missing select #${id}`);
  }
  return el;
}

function getEl(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el;
}

function readNum(id: string): number | null {
  const raw = getInput(id).value.trim();
  if (raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function fmtPct(p: number | null): string {
  if (p === null) return '—';
  return `${(p * 100).toFixed(1)}%`;
}

function fmtSignedPct(p: number | null): string {
  if (p === null) return '—';
  const sign = p > 0 ? '+' : '';
  return `${sign}${(p * 100).toFixed(1)}%`;
}

function fmtOdds(o: number | null): string {
  if (o === null) return '—';
  return o.toFixed(2);
}

function fmtStake(s: number | null): string {
  if (s === null) return '—';
  if (s <= 0) return '0.00';
  return s.toFixed(2);
}

function renderRows(tbody: HTMLElement, rows: MarketEvaluation[]): void {
  tbody.innerHTML = '';
  for (const r of rows) {
    const tr = document.createElement('tr');
    const edgeClass = r.edge === null ? '' : r.edge > 0 ? 'pos' : r.edge < 0 ? 'neg' : '';
    const evClass = r.ev === null ? '' : r.ev > 0 ? 'pos' : r.ev < 0 ? 'neg' : '';

    tr.innerHTML = `
      <td>${r.label}</td>
      <td>${fmtOdds(r.odds)}</td>
      <td>${fmtPct(r.impliedProb)}</td>
      <td>${fmtPct(r.fairProb)}</td>
      <td>${fmtPct(r.modelProb)}</td>
      <td class="${edgeClass}">${fmtSignedPct(r.edge)}</td>
      <td class="${evClass}">${fmtSignedPct(r.ev)}</td>
      <td class="${r.suggestedStake && r.suggestedStake > 0 ? 'pos' : ''}">${fmtStake(r.suggestedStake)}</td>
    `;
    tbody.appendChild(tr);
  }
}

function getBankrollSettings(): { bankroll: number; kellyMultiplier: number } {
  const bankroll = readNum('bankroll') ?? 0;
  const kellyMultiplier = Number(getSelect('kelly-multiplier').value) || 0.25;
  return { bankroll, kellyMultiplier };
}

function findTeam(sport: SportKey, teamId: string): LiveTeamStats | undefined {
  return liveState[sport].data?.teams.find((t) => t.id === teamId);
}

function applyFootballTeams(homeId: string, awayId: string): void {
  const home = findTeam('football', homeId);
  const away = findTeam('football', awayId);
  const leagueAvg = liveState.football.data?.leagueAvgScored;

  if (home) {
    getInput('fb-home-scored').value = home.avgScored.toFixed(2);
    getInput('fb-home-conceded').value = home.avgAllowed.toFixed(2);
  }
  if (away) {
    getInput('fb-away-scored').value = away.avgScored.toFixed(2);
    getInput('fb-away-conceded').value = away.avgAllowed.toFixed(2);
  }
  if (leagueAvg && leagueAvg > 0) {
    getInput('fb-league-avg').value = leagueAvg.toFixed(2);
  }
  if (footballMode === 'xg' && home && away) {
    const est = estimateFootballLambdas({
      homeScored: home.avgScored,
      homeConceded: home.avgAllowed,
      awayScored: away.avgScored,
      awayConceded: away.avgAllowed,
      leagueAvgGoals: leagueAvg ?? 1.35,
    });
    getInput('fb-lambda-home').value = est.lambdaHome.toFixed(2);
    getInput('fb-lambda-away').value = est.lambdaAway.toFixed(2);
  }
  updateFootball();
}

function applyBasketballTeams(homeId: string, awayId: string): void {
  const home = findTeam('basketball', homeId);
  const away = findTeam('basketball', awayId);

  if (home) {
    getInput('bb-home-scored').value = home.avgScored.toFixed(1);
    getInput('bb-home-allowed').value = home.avgAllowed.toFixed(1);
  }
  if (away) {
    getInput('bb-away-scored').value = away.avgScored.toFixed(1);
    getInput('bb-away-allowed').value = away.avgAllowed.toFixed(1);
  }
  updateBasketball();
}

function autoPairBasketballOpponent(changedSide: 'home' | 'away'): void {
  const homeSel = getSelect('bb-home-team');
  const awaySel = getSelect('bb-away-team');
  const pickedId = changedSide === 'home' ? homeSel.value : awaySel.value;
  const pickedTeam = findTeam('basketball', pickedId);
  const pickedNorm = (pickedTeam?.name ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

  const pool: LiveMatch[] = [
    ...(liveBoardState.basketball.mergedMatches ?? []),
    ...(liveState.basketball.data?.matches ?? []),
  ];

  const isTeamInSide = (teamId: string, teamName: string): boolean => {
    if (pickedId && teamId === pickedId) return true;
    const n = teamName.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!pickedNorm || !n) return false;
    return n === pickedNorm || (n.length >= 5 && pickedNorm.includes(n)) || (pickedNorm.length >= 5 && n.includes(pickedNorm));
  };

  const matched = pool.find(
    (m) => isTeamInSide(m.homeTeamId, m.homeTeamName) || isTeamInSide(m.awayTeamId, m.awayTeamName),
  );

  if (matched) {
    const { homeId, awayId } = ensureMatchTeamsInState('basketball', matched);
    const pickedIsMatchHome = isTeamInSide(matched.homeTeamId, matched.homeTeamName);
    if (changedSide === 'home') {
      homeSel.value = pickedIsMatchHome ? homeId : awayId;
      awaySel.value = pickedIsMatchHome ? awayId : homeId;
    } else {
      awaySel.value = pickedIsMatchHome ? homeId : awayId;
      homeSel.value = pickedIsMatchHome ? awayId : homeId;
    }
    liveState.basketball.selectedMatchId = matched.id;
    const targetLeague = matched.leagueKey || getSelect('bb-league').value;
    if (matched.odds?.homeDecimal) getInput('bb-odds-home').value = matched.odds.homeDecimal.toFixed(2);
    if (matched.odds?.awayDecimal) getInput('bb-odds-away').value = matched.odds.awayDecimal.toFixed(2);
    if (matched.odds?.overUnderLine) getInput('bb-total-line').value = String(matched.odds.overUnderLine);
    if (matched.odds?.homeSpread !== null && matched.odds?.homeSpread !== undefined) {
      getInput('bb-spread-line').value = String(matched.odds.homeSpread);
    }
    syncBasketballLiveMatch(matched, targetLeague);
    applyBasketballTeams(homeSel.value, awaySel.value);
    if (liveState.basketball.data) {
      renderMatchStrip('basketball', liveBoardState.basketball.mergedMatches ?? liveState.basketball.data.matches);
    }
    void loadEnrichedLiveGame('basketball', targetLeague, matched.id);
    return;
  }

  // Fallback when the picked team has no live/scheduled match today: just prevent home === away
  liveState.basketball.selectedMatchId = null;
  selectedBasketballMatch = null;
  enrichedRequestToken.basketball += 1;
  enrichedActiveSelection.basketball = null;
  getEl('bb-enriched-game-card').classList.add('hidden');
  setBasketballLiveMode(false);
  if (homeSel.value && homeSel.value === awaySel.value) {
    const alt = (liveState.basketball.data?.teams ?? []).find((t) => t.id !== pickedId);
    if (alt) {
      if (changedSide === 'home') awaySel.value = alt.id;
      else homeSel.value = alt.id;
    }
  }
  applyBasketballTeams(homeSel.value, awaySel.value);
  if (liveState.basketball.data) {
    renderMatchStrip('basketball', liveBoardState.basketball.mergedMatches ?? liveState.basketball.data.matches);
  }
}

function populateTeamSelect(
  select: HTMLSelectElement,
  teams: LiveTeamStats[],
  placeholder: string,
  unit: string,
  filterQuery = '',
): void {
  const previous = select.value;
  const q = filterQuery.trim().toLowerCase();
  const filtered = q
    ? teams.filter((t) => t.name.toLowerCase().includes(q) || t.shortName.toLowerCase().includes(q) || t.id === previous)
    : teams;

  select.innerHTML = '';
  const defaultOpt = document.createElement('option');
  defaultOpt.value = '';
  defaultOpt.textContent = q ? `${placeholder} (${filtered.length} matches)` : placeholder;
  select.appendChild(defaultOpt);

  for (const t of filtered) {
    const opt = document.createElement('option');
    opt.value = t.id;
    opt.textContent = `${t.name} (${t.record} • ${t.avgScored} ${unit} / ${t.avgAllowed} allowed)`;
    select.appendChild(opt);
  }

  if (previous && filtered.some((t) => t.id === previous)) {
    select.value = previous;
  }
}

function applyTeamFilter(sport: SportKey): void {
  const data = liveState[sport].data;
  if (!data) return;
  const prefix = sport === 'football' ? 'fb' : 'bb';
  const query = getInput(`${prefix}-team-filter`).value;
  const unit = sport === 'football' ? 'GF' : 'PPG';
  populateTeamSelect(getSelect(`${prefix}-home-team`), data.teams, 'Select Home Team...', unit, query);
  populateTeamSelect(getSelect(`${prefix}-away-team`), data.teams, 'Select Away Team...', unit, query);
}

function formatSourceBadgeLabel(src: string): string {
  switch (src) {
    case '1xbet':
      return '1xBet';
    case 'nba-cdn':
      return 'NBA CDN';
    case 'api-sports':
      return 'API-Sports';
    case 'odds-api':
      return 'Odds API';
    case 'sportapi':
      return 'SportAPI';
    default:
      return 'ESPN';
  }
}

function ensureMatchTeamsInState(
  sport: SportKey,
  m: LiveMatch,
): { homeId: string; awayId: string } {
  const prefix = sport === 'football' ? 'fb' : 'bb';
  const homeSel = getSelect(`${prefix}-home-team`);
  const awaySel = getSelect(`${prefix}-away-team`);
  const data = liveState[sport].data;
  const teams = data?.teams ?? [];

  const normName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const findExisting = (id: string, name: string): LiveTeamStats | undefined => {
    const byId = teams.find((t) => t.id === id);
    if (byId) return byId;
    const n = normName(name);
    if (!n) return undefined;
    return teams.find((t) => {
      const tn = normName(t.name);
      const sn = normName(t.shortName);
      return tn === n || sn === n || (tn.length >= 4 && n.includes(tn)) || (n.length >= 4 && tn.includes(n));
    });
  };

  let homeTeam = findExisting(m.homeTeamId, m.homeTeamName);
  let awayTeam = findExisting(m.awayTeamId, m.awayTeamName);

  const ensureOption = (sel: HTMLSelectElement, team: LiveTeamStats): void => {
    if (!Array.from(sel.options).some((o) => o.value === team.id)) {
      const opt = document.createElement('option');
      opt.value = team.id;
      const unit = sport === 'football' ? 'GF' : 'PPG';
      opt.textContent = `${team.name} (${team.record} • ${team.avgScored} ${unit} / ${team.avgAllowed} allowed)`;
      sel.appendChild(opt);
    }
  };

  if (!homeTeam || !awayTeam) {
    if (sport === 'basketball') {
      const totalEst =
        m.odds?.overUnderLine && m.odds.overUnderLine >= 90 && m.odds.overUnderLine <= 265
          ? m.odds.overUnderLine
          : 175;
      const spreadEst =
        m.odds?.homeSpread !== null && m.odds?.homeSpread !== undefined && Math.abs(m.odds.homeSpread) <= 35
          ? m.odds.homeSpread
          : 0;
      const homeExp = Number(Math.max(50, (totalEst - spreadEst) / 2).toFixed(1));
      const awayExp = Number(Math.max(50, (totalEst + spreadEst) / 2).toFixed(1));

      if (!homeTeam) {
        homeTeam = {
          id: m.homeTeamId,
          name: m.homeTeamName,
          shortName: m.homeTeamName.slice(0, 14),
          record: m.homeRecord || m.leagueLabel || 'LIVE',
          gamesPlayed: 10,
          avgScored: homeExp,
          avgAllowed: awayExp,
        };
        if (data) data.teams.push(homeTeam);
      }
      if (!awayTeam) {
        awayTeam = {
          id: m.awayTeamId,
          name: m.awayTeamName,
          shortName: m.awayTeamName.slice(0, 14),
          record: m.awayRecord || m.leagueLabel || 'LIVE',
          gamesPlayed: 10,
          avgScored: awayExp,
          avgAllowed: homeExp,
        };
        if (data) data.teams.push(awayTeam);
      }
    } else {
      const totalEst =
        m.odds?.overUnderLine && m.odds.overUnderLine >= 1.2 && m.odds.overUnderLine <= 5.5
          ? m.odds.overUnderLine
          : 2.55;
      let homeShare = 0.54;
      if (m.odds?.homeDecimal && m.odds?.awayDecimal && m.odds.homeDecimal > 1.01 && m.odds.awayDecimal > 1.01) {
        const pH = 1 / m.odds.homeDecimal;
        const pA = 1 / m.odds.awayDecimal;
        homeShare = Math.max(0.28, Math.min(0.75, pH / (pH + pA)));
      }
      const homeExp = Number(Math.max(0.55, totalEst * homeShare).toFixed(2));
      const awayExp = Number(Math.max(0.45, totalEst * (1 - homeShare)).toFixed(2));

      if (!homeTeam) {
        homeTeam = {
          id: m.homeTeamId,
          name: m.homeTeamName,
          shortName: m.homeTeamName.slice(0, 14),
          record: m.homeRecord || m.leagueLabel || 'LIVE',
          gamesPlayed: 10,
          avgScored: homeExp,
          avgAllowed: awayExp,
        };
        if (data) data.teams.push(homeTeam);
      }
      if (!awayTeam) {
        awayTeam = {
          id: m.awayTeamId,
          name: m.awayTeamName,
          shortName: m.awayTeamName.slice(0, 14),
          record: m.awayRecord || m.leagueLabel || 'LIVE',
          gamesPlayed: 10,
          avgScored: awayExp,
          avgAllowed: homeExp,
        };
        if (data) data.teams.push(awayTeam);
      }
    }
  }

  ensureOption(homeSel, homeTeam);
  ensureOption(awaySel, awayTeam);
  homeSel.value = homeTeam.id;
  awaySel.value = awayTeam.id;

  return { homeId: homeTeam.id, awayId: awayTeam.id };
}

function selectLiveMatch(
  sport: SportKey,
  m: LiveMatch,
  allMatches: LiveMatch[],
  mode: 'inspect' | 'load' = 'inspect',
): void {
  const prefix = sport === 'football' ? 'fb' : 'bb';
  const targetLeague = m.leagueKey || getSelect(`${prefix}-league`).value;
  liveState[sport].selectedMatchId = m.id;
  const { homeId, awayId } = ensureMatchTeamsInState(sport, m);

  if (sport === 'football') {
    selectedFootballMatch = m;
    if (m.odds?.homeDecimal) getInput('fb-odds-1').value = m.odds.homeDecimal.toFixed(2);
    if (m.odds?.drawDecimal) getInput('fb-odds-x').value = m.odds.drawDecimal.toFixed(2);
    if (m.odds?.awayDecimal) getInput('fb-odds-2').value = m.odds.awayDecimal.toFixed(2);
    applyFootballTeams(homeId, awayId);
  } else {
    if (m.odds?.homeDecimal) getInput('bb-odds-home').value = m.odds.homeDecimal.toFixed(2);
    if (m.odds?.awayDecimal) getInput('bb-odds-away').value = m.odds.awayDecimal.toFixed(2);
    if (m.odds?.overUnderLine) getInput('bb-total-line').value = String(m.odds.overUnderLine);
    if (m.odds?.homeSpread !== null && m.odds?.homeSpread !== undefined) {
      getInput('bb-spread-line').value = String(m.odds.homeSpread);
    }
    syncBasketballLiveMatch(m, targetLeague);
    applyBasketballTeams(homeId, awayId);
  }
  renderMatchStrip(sport, allMatches);
  void loadEnrichedLiveGame(sport, targetLeague, m.id);
  if (mode === 'inspect') {
    getEl(`${prefix}-enriched-game-card`).scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } else if (mode === 'load') {
    const modelTarget = sport === 'football' ? 'fb-expected-goals' : 'bb-proj-score';
    getEl(modelTarget).scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

function renderMatchStrip(sport: SportKey, matches: LiveMatch[]): void {
  const prefix = sport === 'football' ? 'fb' : 'bb';
  const container = getEl(`${prefix}-live-matches`);
  const board = liveBoardState[sport];
  container.innerHTML = '';
  container.className = board.view === 'pills' ? 'live-game-board compact-pills' : 'live-game-board';

  const liveCount = matches.filter((m) => m.state === 'in').length;
  const liveFilterBtn = document.getElementById(`${prefix}-matches-filter-live`);
  if (liveFilterBtn) {
    liveFilterBtn.textContent = `Live Now (${liveCount})`;
  }

  const filtered = board.filter === 'live' ? matches.filter((m) => m.state === 'in') : matches;

  if (filtered.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'match-empty';
    empty.textContent =
      board.filter === 'live'
        ? 'No live games right now in this view — switch to "All" or click "Merge Multi-Source".'
        : 'No scheduled or live matches right now — pick any two teams above.';
    container.appendChild(empty);
    return;
  }

  if (board.view === 'pills') {
    for (const m of filtered.slice(0, 24)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'match-pill';
      if (liveState[sport].selectedMatchId === m.id) {
        btn.classList.add('active');
      }

      const scorePart =
        sport === 'football'
          ? m.state === 'pre'
            ? `${m.homeTeamName} vs ${m.awayTeamName}`
            : `${m.homeTeamName} ${m.homeScore} – ${m.awayScore} ${m.awayTeamName}`
          : m.state === 'pre'
            ? `${m.awayTeamName} @ ${m.homeTeamName}`
            : `${m.awayTeamName} ${m.awayScore} – ${m.homeScore} ${m.homeTeamName}`;
      const stateClass = m.state === 'in' ? 'match-state live' : 'match-state';
      const stateLabel = m.state === 'in' ? `LIVE • ${m.statusText}` : m.statusText;

      const labelSpan = document.createElement('span');
      labelSpan.textContent = scorePart;

      const stateSpan = document.createElement('span');
      stateSpan.className = stateClass;
      stateSpan.textContent = stateLabel;

      btn.appendChild(labelSpan);
      btn.appendChild(stateSpan);
      btn.addEventListener('click', () => selectLiveMatch(sport, m, matches, 'load'));
      container.appendChild(btn);
    }
    return;
  }

  // Larger Live Game Cards view
  const isNcaaMenLeague = (lg: string | undefined): boolean => lg === 'mens-college-basketball';
  for (const m of filtered.slice(0, 18)) {
    const card = document.createElement('article');
    card.className = `live-game-card${m.state === 'in' ? ' is-live' : ''}${liveState[sport].selectedMatchId === m.id ? ' active' : ''}`;

    const statusBadgeClass = m.state === 'in' ? 'live' : '';
    const statusBadgeLabel = m.state === 'in' ? 'LIVE' : m.state === 'post' ? 'FINAL' : 'UPCOMING';
    const sources = m.sources && m.sources.length > 0 ? m.sources : ['espn'];
    const sourcesHtml = sources
      .map(
        (src) =>
          `<span class="live-source-tag src-${escEnrichedHtml(src)}">${escEnrichedHtml(formatSourceBadgeLabel(src))}</span>`,
      )
      .join('');

    const leagueName = m.leagueLabel || liveState[sport].data?.leagueName || getSelect(`${prefix}-league`).value.toUpperCase();
    const cleanClock =
      m.leagueLabel && m.statusText.startsWith(`${m.leagueLabel} • `)
        ? m.statusText.slice(m.leagueLabel.length + 3)
        : m.statusText.includes(' • ')
          ? m.statusText.split(' • ').slice(-1)[0]
          : m.statusText;
    const scoreDisplay = m.state === 'pre' ? 'vs' : `${m.homeScore || '0'} – ${m.awayScore || '0'}`;
    const homeLogoHtml = m.homeLogo
      ? `<img class="live-card-logo" src="${escEnrichedHtml(m.homeLogo)}" alt="" loading="lazy" />`
      : '';
    const awayLogoHtml = m.awayLogo
      ? `<img class="live-card-logo" src="${escEnrichedHtml(m.awayLogo)}" alt="" loading="lazy" />`
      : '';

    let periodsHtml = '';
    if (m.periodScores && (m.periodScores.home.length > 0 || m.periodScores.away.length > 0)) {
      const count = Math.max(m.periodScores.home.length, m.periodScores.away.length);
      const chips: string[] = [];
      for (let i = 0; i < count; i++) {
        const lbl =
          sport === 'football' || isNcaaMenLeague(m.leagueKey)
            ? i < 2
              ? `${i + 1}H`
              : `OT${i - 1}`
            : i < 4
              ? `Q${i + 1}`
              : `OT${i - 3}`;
        chips.push(`<span class="live-card-period-chip">${lbl} ${m.periodScores.home[i] ?? 0}–${m.periodScores.away[i] ?? 0}</span>`);
      }
      periodsHtml = `<div class="live-card-periods">${chips.join('')}</div>`;
    }

    let quickStatsHtml = '';
    if (m.quickStats && m.quickStats.length > 0) {
      quickStatsHtml = `<div class="live-card-stats">${m.quickStats
        .slice(0, 4)
        .map(
          (qs) =>
            `<span class="live-card-stat-chip">${escEnrichedHtml(qs.label)}: <strong>${escEnrichedHtml(qs.home)}–${escEnrichedHtml(qs.away)}</strong></span>`,
        )
        .join('')}</div>`;
    }

    const leaderHtml = m.topLeader
      ? `<div class="live-card-leader">★ ${escEnrichedHtml(m.topLeader)}</div>`
      : '';

    let oddsHtml = '';
    if (m.odds) {
      const oddPills: string[] = [];
      if (m.odds.homeDecimal) oddPills.push(`<span class="live-card-odd-pill">1<strong>${m.odds.homeDecimal.toFixed(2)}</strong></span>`);
      if (m.odds.drawDecimal) oddPills.push(`<span class="live-card-odd-pill">X<strong>${m.odds.drawDecimal.toFixed(2)}</strong></span>`);
      if (m.odds.awayDecimal) oddPills.push(`<span class="live-card-odd-pill">2<strong>${m.odds.awayDecimal.toFixed(2)}</strong></span>`);
      if (m.odds.homeSpread !== null && m.odds.homeSpread !== undefined) {
        const sign = m.odds.homeSpread > 0 ? '+' : '';
        oddPills.push(`<span class="live-card-odd-pill">HC<strong>${sign}${m.odds.homeSpread}</strong></span>`);
      }
      if (m.odds.overUnderLine) {
        oddPills.push(`<span class="live-card-odd-pill">O/U<strong>${m.odds.overUnderLine}</strong></span>`);
      }
      if (oddPills.length > 0) {
        oddsHtml = `<div class="live-card-odds">${oddPills.join('')}</div>`;
      }
    }

    const oneXBetBtnHtml = m.oneXBetUrl
      ? `<a class="btn ghost small" href="${escEnrichedHtml(m.oneXBetUrl)}" target="_blank" rel="noopener noreferrer" data-action="1xbet">1xBet Live ↗</a>`
      : '';

    card.innerHTML = `
      <div class="live-card-top">
        <div class="live-card-top-left">
          <span class="enriched-status-pill ${statusBadgeClass}">${statusBadgeLabel}</span>
          <span class="live-card-league" title="${escEnrichedHtml(leagueName)}">${escEnrichedHtml(leagueName)}</span>
        </div>
        <div class="live-card-sources">${sourcesHtml}</div>
      </div>
      <div class="live-card-scoreboard">
        <div class="live-card-team home">
          ${homeLogoHtml}
          <div style="min-width:0;">
            <div class="live-card-team-name">${escEnrichedHtml(m.homeTeamName)}</div>
            <div class="live-card-team-rec">${escEnrichedHtml(m.homeRecord || 'Home')}</div>
          </div>
        </div>
        <div class="live-card-score-col">
          <div class="live-card-score">${escEnrichedHtml(scoreDisplay)}</div>
          <div class="live-card-clock${m.state === 'in' ? ' live' : ''}" title="${escEnrichedHtml(m.statusText)}">${escEnrichedHtml(cleanClock)}</div>
        </div>
        <div class="live-card-team away">
          <div style="min-width:0;">
            <div class="live-card-team-name">${escEnrichedHtml(m.awayTeamName)}</div>
            <div class="live-card-team-rec">${escEnrichedHtml(m.awayRecord || 'Away')}</div>
          </div>
          ${awayLogoHtml}
        </div>
      </div>
      ${periodsHtml}
      ${quickStatsHtml}
      ${leaderHtml}
      ${oddsHtml}
      <div class="live-card-actions">
        <button class="btn small" type="button" data-action="inspect">Match Center</button>
        <button class="btn ghost small" type="button" data-action="load">Load Model</button>
        ${oneXBetBtnHtml}
      </div>
    `;

    card.addEventListener('click', (ev) => {
      const target = ev.target as HTMLElement | null;
      if (target?.closest('a[data-action="1xbet"]')) return;
      const isLoad = Boolean(target?.closest('button[data-action="load"]'));
      selectLiveMatch(sport, m, matches, isLoad ? 'load' : 'inspect');
    });

    container.appendChild(card);
  }
}

async function loadMergedLiveGames(sport: SportKey, forceRefresh = false): Promise<void> {
  const prefix = sport === 'football' ? 'fb' : 'bb';
  const statusEl = getEl(`${prefix}-live-status`);
  const errorEl = getEl(`${prefix}-live-error`);
  const league = getSelect(`${prefix}-league`).value;
  const queryLeague = league === '1xbet-all' ? 'all' : league;

  statusEl.textContent = 'Merging multi-source live feeds...';
  errorEl.classList.add('hidden');
  errorEl.textContent = '';

  try {
    const url = `/api/live-games?sport=${encodeURIComponent(sport)}&league=${encodeURIComponent(queryLeague)}${forceRefresh ? '&refresh=1' : ''}`;
    const res = await fetch(url);
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      throw new Error(`Request failed (${res.status})`);
    }
    const payload = (await res.json()) as LiveGamesAggregatedResponse & { error?: string };
    if (!res.ok) throw new Error(payload.error || `Request failed (${res.status})`);

    liveBoardState[sport].mergedMatches = payload.matches;
    const providersText = payload.providersUsed.map(formatSourceBadgeLabel).join(' + ') || 'ESPN';
    const timeStr = new Date(payload.updatedAt).toLocaleTimeString('en-US', {
      timeZone: 'Asia/Manila',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    statusEl.textContent = `Merged (${providersText}) • ${payload.liveCount} live / ${payload.totalCount} total • ${timeStr} PHT`;
    renderMatchStrip(sport, payload.matches);
  } catch (err) {
    statusEl.textContent = 'Multi-source merge unavailable';
    errorEl.textContent = err instanceof Error ? err.message : 'Unable to load multi-source live games.';
    errorEl.classList.remove('hidden');
  }
}

function setLiveBoardAutoRefresh(sport: SportKey, enabled: boolean): void {
  const prefix = sport === 'football' ? 'fb' : 'bb';
  const state = liveBoardState[sport];
  if (state.autoTimer !== null) {
    window.clearInterval(state.autoTimer);
    state.autoTimer = null;
  }
  const btn = document.getElementById(`${prefix}-board-auto-refresh`);
  if (btn) {
    btn.textContent = enabled ? 'Auto 30s: ON' : 'Auto 30s: OFF';
    btn.classList.toggle('active', enabled);
  }
  if (enabled) {
    state.autoTimer = window.setInterval(() => {
      if (document.hidden || activeTab !== sport) return;
      if (state.mergedMatches) {
        void loadMergedLiveGames(sport, true);
      } else {
        void loadLiveLeague(sport, true);
      }
    }, 30_000);
  }
}

async function loadLiveLeague(sport: SportKey, forceRefresh = false): Promise<void> {
  const prefix = sport === 'football' ? 'fb' : 'bb';
  const league = getSelect(`${prefix}-league`).value;
  const statusEl = getEl(`${prefix}-live-status`);
  const errorEl = getEl(`${prefix}-live-error`);
  liveBoardState[sport].mergedMatches = null;

  statusEl.textContent = 'Loading live data...';
  errorEl.classList.add('hidden');
  errorEl.textContent = '';

  try {
    const url = `/api/live?sport=${encodeURIComponent(sport)}&league=${encodeURIComponent(league)}${forceRefresh ? '&refresh=1' : ''}`;
    const res = await fetch(url);
    const payload = (await res.json()) as LeagueLiveResponse & { error?: string };
    if (!res.ok) {
      throw new Error(payload.error || `Request failed (${res.status})`);
    }

    const prevMatchId = liveState[sport].selectedMatchId;
    liveState[sport].data = payload;
    liveState[sport].selectedMatchId = prevMatchId;

    getInput(`${prefix}-team-filter`).value = '';
    applyTeamFilter(sport);

    if (sport === 'football') {
      const updatedMatch =
        (prevMatchId ? payload.matches.find((m) => m.id === prevMatchId) : null) ??
        payload.matches.find((m) => m.state === 'in') ??
        payload.matches[0] ??
        null;

      if (updatedMatch) {
        liveState.football.selectedMatchId = updatedMatch.id;
        selectedFootballMatch = updatedMatch;
        getSelect('fb-home-team').value = updatedMatch.homeTeamId;
        getSelect('fb-away-team').value = updatedMatch.awayTeamId;
        if (updatedMatch.odds?.homeDecimal) getInput('fb-odds-1').value = updatedMatch.odds.homeDecimal.toFixed(2);
        if (updatedMatch.odds?.drawDecimal) getInput('fb-odds-x').value = updatedMatch.odds.drawDecimal.toFixed(2);
        if (updatedMatch.odds?.awayDecimal) getInput('fb-odds-2').value = updatedMatch.odds.awayDecimal.toFixed(2);
        applyFootballTeams(updatedMatch.homeTeamId, updatedMatch.awayTeamId);
        void loadEnrichedLiveGame('football', league, updatedMatch.id, forceRefresh);
      } else {
        selectedFootballMatch = null;
        liveState.football.selectedMatchId = null;
        getEl('fb-enriched-game-card').classList.add('hidden');
        updateFootball();
      }
    } else {
      // League-calibrated defaults (48-min NBA/PBA vs 40-min KBL/JBL/EuroLeague/NBL)
      if (league === 'pba') {
        getInput('bb-hca').value = '1.0';
        getInput('bb-margin-std').value = '11.0';
        getInput('bb-total-std').value = '16.5';
        getInput('bb-total-line').value = '196.5';
      } else if (league === 'kbl' || league === 'jbl' || league === 'euroleague') {
        getInput('bb-hca').value = '2.5';
        getInput('bb-margin-std').value = '10.0';
        getInput('bb-total-std').value = '14.5';
        getInput('bb-total-line').value = league === 'kbl' ? '159.5' : '162.5';
      } else if (league === 'nbl') {
        getInput('bb-hca').value = '2.5';
        getInput('bb-margin-std').value = '10.5';
        getInput('bb-total-std').value = '15.5';
        getInput('bb-total-line').value = '184.5';
      } else if (league === 'nba') {
        getInput('bb-hca').value = '3.0';
        getInput('bb-margin-std').value = '11.5';
        getInput('bb-total-std').value = '18.0';
      }

      const updatedMatch =
        (prevMatchId ? payload.matches.find((m) => m.id === prevMatchId) : null) ??
        payload.matches.find((m) => m.state === 'in') ??
        payload.matches[0] ??
        null;
      if (updatedMatch) {
        liveState.basketball.selectedMatchId = updatedMatch.id;
        getSelect('bb-home-team').value = updatedMatch.homeTeamId;
        getSelect('bb-away-team').value = updatedMatch.awayTeamId;
        if (updatedMatch.odds?.overUnderLine) {
          getInput('bb-total-line').value = String(updatedMatch.odds.overUnderLine);
        }
        if (updatedMatch.odds?.homeSpread !== null && updatedMatch.odds?.homeSpread !== undefined) {
          getInput('bb-spread-line').value = String(updatedMatch.odds.homeSpread);
        }
        syncBasketballLiveMatch(updatedMatch, league);
        applyBasketballTeams(updatedMatch.homeTeamId, updatedMatch.awayTeamId);
        void loadEnrichedLiveGame('basketball', league, updatedMatch.id, forceRefresh);
      } else {
        liveState.basketball.selectedMatchId = null;
        syncBasketballLiveMatch(null, league);
        getEl('bb-enriched-game-card').classList.add('hidden');
        if (payload.teams.length >= 2) {
          getSelect('bb-home-team').value = payload.teams[0].id;
          getSelect('bb-away-team').value = payload.teams[1].id;
          applyBasketballTeams(payload.teams[0].id, payload.teams[1].id);
        }
      }
    }

    renderMatchStrip(sport, payload.matches);
    if (sport === 'basketball') {
      renderBasketballQuickTeams(payload.teams);
    }

    const timeStr = new Date(payload.updatedAt).toLocaleTimeString('en-US', {
      timeZone: 'Asia/Manila',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    statusEl.textContent = `${payload.teams.length} teams • ${timeStr} PHT`;
  } catch (err) {
    renderMatchStrip(sport, []);
    statusEl.textContent = 'Live data unavailable';
    errorEl.textContent =
      err instanceof Error
        ? `Could not load live data (${err.message}). You can still enter stats manually below.`
        : 'Could not load live data. You can still enter stats manually below.';
    errorEl.classList.remove('hidden');
  }
}

const enrichedRequestToken: Record<SportKey, number> = { football: 0, basketball: 0 };

function escEnrichedHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderEnrichedStatRow(label: string, pair: [number, number], suffix = ''): string {
  const [h, a] = pair;
  const total = Math.max(0.0001, h + a);
  const homePct = Math.round((h / total) * 100);
  const awayPct = 100 - homePct;
  const fmtVal = (v: number): string => (Number.isInteger(v) ? String(v) : v.toFixed(1));
  return `
    <div class="enriched-stat-row">
      <div class="enriched-stat-head">
        <strong>${fmtVal(h)}${suffix}</strong>
        <span class="enriched-stat-label">${escEnrichedHtml(label)}</span>
        <strong>${fmtVal(a)}${suffix}</strong>
      </div>
      <div class="enriched-stat-bar">
        <div class="enriched-stat-bar-home" style="width:${homePct}%"></div>
        <div class="enriched-stat-bar-away" style="width:${awayPct}%"></div>
      </div>
    </div>
  `;
}

const liveVideoUrls: Record<'football' | 'basketball' | 'table-tennis', string> = {
  football: '',
  basketball: '',
  'table-tennis': '',
};
const liveVideoOpen: Record<'football' | 'basketball' | 'table-tennis', boolean> = {
  football: false,
  basketball: false,
  'table-tennis': false,
};

function parseEmbeddableVideo(rawUrl: string): { kind: 'iframe' | 'video'; src: string } | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    // Direct video / HLS stream
    if (/\.(m3u8|mp4|webm)(\?|$)/i.test(u.pathname + u.search)) {
      return { kind: 'video', src: u.toString() };
    }
    // YouTube / YouTube Live
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be') {
      let vidId = '';
      if (host === 'youtu.be') {
        vidId = u.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
      } else if (u.pathname.startsWith('/live/')) {
        vidId = u.pathname.slice('/live/'.length).split('/')[0] ?? '';
      } else if (u.pathname.startsWith('/embed/')) {
        vidId = u.pathname.slice('/embed/'.length).split('/')[0] ?? '';
      } else {
        vidId = u.searchParams.get('v') ?? '';
      }
      if (/^[A-Za-z0-9_-]{6,20}$/.test(vidId)) {
        return {
          kind: 'iframe',
          src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(vidId)}?autoplay=1&mute=1&rel=0`,
        };
      }
    }
    // Twitch channel
    if (host === 'twitch.tv') {
      const channel = u.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
      if (/^[A-Za-z0-9_]{2,30}$/.test(channel)) {
        const parentHost = window.location.hostname || 'localhost';
        return {
          kind: 'iframe',
          src: `https://player.twitch.tv/?channel=${encodeURIComponent(channel)}&parent=${encodeURIComponent(parentHost)}&muted=true`,
        };
      }
    }
  } catch {
    return null;
  }
  return null;
}

function build2DTrackerSvg(params: {
  kind: 'football' | 'basketball' | 'table-tennis';
  homeName: string;
  awayName: string;
  homeScore: string | number;
  awayScore: string | number;
  attackSide: 'home' | 'away' | 'center';
  momentumPct?: number;
  statusLabel: string;
}): string {
  const ballX = params.attackSide === 'home' ? 355 : params.attackSide === 'away' ? 125 : 240;
  const momPct = Math.max(15, Math.min(85, params.momentumPct ?? 50));
  if (params.kind === 'football') {
    return `
      <svg class="live-tracker-svg" viewBox="0 0 480 175" role="img" aria-label="Live football pitch tracker">
        <rect x="0" y="0" width="480" height="175" rx="8" fill="#0d4a28" />
        <rect x="14" y="14" width="452" height="147" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="2" />
        <line x1="240" y1="14" x2="240" y2="161" stroke="rgba(255,255,255,0.45)" stroke-width="1.5" />
        <circle cx="240" cy="87.5" r="26" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="1.5" />
        <rect x="14" y="46" width="54" height="83" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="1.5" />
        <rect x="412" y="46" width="54" height="83" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="1.5" />
        <rect x="14" y="14" width="${Math.round(4.52 * momPct)}" height="147" fill="rgba(56,189,248,0.12)" />
        <circle class="tracker-ball-pulse" cx="${ballX}" cy="87.5" r="8" fill="#ffffff" stroke="#0f172a" stroke-width="2" />
        <text x="24" y="34" fill="#7dd3fc" font-size="11" font-weight="700">${escEnrichedHtml(params.homeName.slice(0, 18))} (${params.homeScore})</text>
        <text x="456" y="34" fill="#fde68a" font-size="11" font-weight="700" text-anchor="end">${escEnrichedHtml(params.awayName.slice(0, 18))} (${params.awayScore})</text>
        <text x="240" y="152" fill="#e2e8f0" font-size="10" font-weight="700" text-anchor="middle">${escEnrichedHtml(params.statusLabel)}</text>
      </svg>
    `;
  }
  if (params.kind === 'basketball') {
    return `
      <svg class="live-tracker-svg" viewBox="0 0 480 175" role="img" aria-label="Live basketball court tracker">
        <rect x="0" y="0" width="480" height="175" rx="8" fill="#6b4423" />
        <rect x="14" y="14" width="452" height="147" fill="#8b5a2b" stroke="rgba(255,255,255,0.65)" stroke-width="2" />
        <line x1="240" y1="14" x2="240" y2="161" stroke="rgba(255,255,255,0.5)" stroke-width="1.5" />
        <circle cx="240" cy="87.5" r="24" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="1.5" />
        <rect x="14" y="54" width="76" height="67" fill="rgba(56,189,248,0.22)" stroke="rgba(255,255,255,0.6)" stroke-width="1.5" />
        <rect x="390" y="54" width="76" height="67" fill="rgba(245,158,11,0.22)" stroke="rgba(255,255,255,0.6)" stroke-width="1.5" />
        <circle class="tracker-ball-pulse" cx="${ballX}" cy="87.5" r="8" fill="#f97316" stroke="#111827" stroke-width="2" />
        <text x="24" y="34" fill="#ffffff" font-size="11" font-weight="700">${escEnrichedHtml(params.homeName.slice(0, 18))}: ${params.homeScore}</text>
        <text x="456" y="34" fill="#fde68a" font-size="11" font-weight="700" text-anchor="end">${escEnrichedHtml(params.awayName.slice(0, 18))}: ${params.awayScore}</text>
        <text x="240" y="152" fill="#f8fafc" font-size="10" font-weight="700" text-anchor="middle">${escEnrichedHtml(params.statusLabel)}</text>
      </svg>
    `;
  }
  return `
    <svg class="live-tracker-svg" viewBox="0 0 480 175" role="img" aria-label="Live table tennis table tracker">
      <rect x="0" y="0" width="480" height="175" rx="8" fill="#0b1f3a" />
      <rect x="24" y="20" width="432" height="135" rx="4" fill="#134e8a" stroke="#ffffff" stroke-width="2.5" />
      <line x1="24" y1="87.5" x2="456" y2="87.5" stroke="rgba(255,255,255,0.55)" stroke-width="1.5" />
      <line x1="240" y1="14" x2="240" y2="161" stroke="#e2e8f0" stroke-width="3" stroke-dasharray="5 3" />
      <circle class="tracker-ball-pulse" cx="${ballX}" cy="78" r="7" fill="#fb923c" stroke="#ffffff" stroke-width="1.5" />
      <text x="36" y="42" fill="#86efac" font-size="11" font-weight="700">${escEnrichedHtml(params.homeName.slice(0, 18))} (${params.homeScore})</text>
      <text x="444" y="42" fill="#fde68a" font-size="11" font-weight="700" text-anchor="end">${escEnrichedHtml(params.awayName.slice(0, 18))} (${params.awayScore})</text>
      <text x="240" y="146" fill="#f8fafc" font-size="10" font-weight="700" text-anchor="middle">${escEnrichedHtml(params.statusLabel)}</text>
    </svg>
  `;
}

let floatingDockSize: 'sm' | 'md' | 'lg' = 'md';

function pinFloatingVideo(title: string, rawUrl: string): void {
  const dock = getEl('floating-video-dock');
  const titleEl = getEl('floating-video-title');
  const bodyEl = getEl('floating-video-body');
  const pipBtn = getEl('floating-video-pip');
  const parsed = parseEmbeddableVideo(rawUrl);
  if (!parsed) return;
  titleEl.textContent = `▶ ${title}`;
  if (parsed.kind === 'iframe') {
    bodyEl.innerHTML = `<div class="live-video-frame-wrap"><iframe src="${escEnrichedHtml(parsed.src)}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe></div>`;
    pipBtn.classList.add('hidden');
  } else {
    bodyEl.innerHTML = `<div class="live-video-frame-wrap"><video id="floating-native-video" src="${escEnrichedHtml(parsed.src)}" controls autoplay muted playsinline style="position:absolute;inset:0;width:100%;height:100%;"></video></div>`;
    pipBtn.classList.toggle('hidden', !('pictureInPictureEnabled' in document));
  }
  dock.classList.remove('hidden', 'minimized');
}

function pinFloatingTracker(title: string, trackerSvgHtml: string, caption: string): void {
  const dock = getEl('floating-video-dock');
  const titleEl = getEl('floating-video-title');
  const bodyEl = getEl('floating-video-body');
  const pipBtn = getEl('floating-video-pip');
  titleEl.textContent = `Live PiP • ${title}`;
  bodyEl.innerHTML = `
    <div style="padding:0.55rem;">
      ${trackerSvgHtml}
      <div class="live-tracker-caption" style="margin-top:0.35rem;"><span>${escEnrichedHtml(caption)}</span></div>
    </div>
  `;
  pipBtn.classList.add('hidden');
  dock.classList.remove('hidden', 'minimized');
}

function initFloatingDockControls(): void {
  const dock = getEl('floating-video-dock');
  const dragHandle = getEl('floating-video-drag');
  const sizeBtn = getEl('floating-video-size');
  const minBtn = getEl('floating-video-min');
  const pipBtn = getEl('floating-video-pip');
  const closeBtn = getEl('floating-video-close');

  sizeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    floatingDockSize = floatingDockSize === 'md' ? 'lg' : floatingDockSize === 'lg' ? 'sm' : 'md';
    dock.classList.toggle('size-sm', floatingDockSize === 'sm');
    dock.classList.toggle('size-lg', floatingDockSize === 'lg');
    sizeBtn.textContent = floatingDockSize === 'sm' ? 'S' : floatingDockSize === 'lg' ? 'L' : 'M';
  });

  minBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isMin = dock.classList.toggle('minimized');
    minBtn.textContent = isMin ? '+' : '—';
  });

  pipBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const vid = document.getElementById('floating-native-video') as HTMLVideoElement | null;
    if (vid && typeof vid.requestPictureInPicture === 'function') {
      void vid.requestPictureInPicture().catch(() => {});
    }
  });

  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    dock.classList.add('hidden');
    getEl('floating-video-body').innerHTML = '';
  });

  // Draggable dock header (pointer events work on both mouse and touch)
  let dragging = false;
  let offsetX = 0;
  let offsetY = 0;

  dragHandle.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('button')) return;
    dragging = true;
    const rect = dock.getBoundingClientRect();
    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;
    dock.style.right = 'auto';
    dock.style.bottom = 'auto';
    dock.style.left = `${rect.left}px`;
    dock.style.top = `${rect.top}px`;
    dragHandle.setPointerCapture(e.pointerId);
  });

  dragHandle.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const maxLeft = Math.max(0, window.innerWidth - dock.offsetWidth);
    const maxTop = Math.max(0, window.innerHeight - 40);
    const nextLeft = Math.max(0, Math.min(maxLeft, e.clientX - offsetX));
    const nextTop = Math.max(0, Math.min(maxTop, e.clientY - offsetY));
    dock.style.left = `${nextLeft}px`;
    dock.style.top = `${nextTop}px`;
  });

  dragHandle.addEventListener('pointerup', () => {
    dragging = false;
  });
}

function openPopoutStreamWindow(url: string): void {
  window.open(url, 'sports_live_stream_popout', 'width=520,height=340,resizable=yes,scrollbars=yes');
}

async function loadProvidersStatus(): Promise<void> {
  const strip = document.getElementById('providers-status-strip');
  if (!strip) return;
  try {
    const res = await fetch('/api/providers');
    if (!res.ok) return;
    const d = (await res.json()) as {
      espn: { active: boolean };
      oneXBetGlobal?: { active: boolean };
      nbaCdn?: { active: boolean };
      oneXBetTableTennis: { active: boolean };
      apiSports: { active: boolean };
      oddsApi: { active: boolean };
      sportApi: { active: boolean };
    };
    const chip = (label: string, on: boolean): string =>
      `<span class="provider-chip${on ? ' on' : ''}">${on ? '● ' : '○ '}${label}</span>`;
    strip.innerHTML = [
      chip('ESPN Free (Active)', d.espn.active),
      chip('1xBet Global Free (Active)', d.oneXBetGlobal?.active ?? true),
      chip('NBA Live CDN Free (Active)', d.nbaCdn?.active ?? true),
      chip('1xBet TT Free (Active)', d.oneXBetTableTennis.active),
      chip(d.apiSports.active ? 'API-Sports (Active)' : 'API-Sports (Add Free Key)', d.apiSports.active),
      chip(d.oddsApi.active ? 'The Odds API (Active)' : 'The Odds API (Add Free Key)', d.oddsApi.active),
      chip(d.sportApi.active ? 'SportAPI (Active)' : 'SportAPI (Add Free Key)', d.sportApi.active),
    ].join('');
  } catch {
    // Ignore status strip error
  }
}

function buildLiveMediaPanelHtml(params: {
  kind: 'football' | 'basketball' | 'table-tennis';
  prefix: string;
  homeName: string;
  awayName: string;
  homeScore: string | number;
  awayScore: string | number;
  statusLabel: string;
  attackSide: 'home' | 'away' | 'center';
  momentumPct?: number;
  espnGameId?: string;
  espnSportSlug?: string;
  oneXBetDirectUrl?: string;
  latestPlay?: string;
}): string {
  const ytQuery = encodeURIComponent(`${params.homeName} vs ${params.awayName} live`);
  const ytLiveUrl = `https://www.youtube.com/results?search_query=${ytQuery}&sp=EgJAAQ%253D%253D`;
  const oneXBetPath =
    params.kind === 'table-tennis' ? 'table-tennis' : params.kind === 'basketball' ? 'basketball' : 'football';
  const oneXBetUrl = params.oneXBetDirectUrl || `https://1xbet-ph-mobi.com/en/live/${oneXBetPath}`;
  const espnUrl =
    params.espnGameId && params.espnSportSlug
      ? `https://www.espn.com/${params.espnSportSlug}/game/_/gameId/${encodeURIComponent(params.espnGameId)}`
      : null;

  const isOpen = liveVideoOpen[params.kind];
  const savedUrl = liveVideoUrls[params.kind];
  const parsed = savedUrl ? parseEmbeddableVideo(savedUrl) : null;

  const playerInner = parsed
    ? parsed.kind === 'iframe'
      ? `<div class="live-video-frame-wrap"><iframe src="${escEnrichedHtml(parsed.src)}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe></div>`
      : `<div class="live-video-frame-wrap"><video src="${escEnrichedHtml(parsed.src)}" controls autoplay muted playsinline style="position:absolute;inset:0;width:100%;height:100%;"></video></div>`
    : `<p class="match-empty" style="margin:0;">Paste any live YouTube, Twitch, or direct .m3u8/.mp4 stream URL above to watch live right here while tracking odds — or use the 1-click Watch Live buttons.</p>`;

  const freePresets =
    params.kind === 'table-tennis'
      ? [{ label: 'WTT Official YouTube Live', url: 'https://www.youtube.com/@WTTGlobal/live' }]
      : params.kind === 'basketball'
        ? [
            { label: 'FIBA Official Live', url: 'https://www.youtube.com/@FIBA/live' },
            { label: 'B.League (JBL) Official', url: 'https://www.youtube.com/@BLEAGUE/live' },
            { label: 'PBA Official', url: 'https://www.youtube.com/@PBAConnect/live' },
            { label: 'NBA Official', url: 'https://www.youtube.com/@NBA/live' },
          ]
        : [
            { label: 'UEFA / Football Live', url: 'https://www.youtube.com/results?search_query=live+football+match+official&sp=EgJAAQ%253D%253D' },
          ];

  const presetsHtml = freePresets
    .map(
      (pr) =>
        `<a class="watch-link-btn" href="${pr.url}" target="_blank" rel="noopener noreferrer">${escEnrichedHtml(pr.label)}</a>`,
    )
    .join('');

  return `
    <div class="live-media-panel">
      <div class="live-media-toolbar">
        <div class="live-watch-links">
          <a class="watch-link-btn yt" href="${ytLiveUrl}" target="_blank" rel="noopener noreferrer">▶ YouTube Live</a>
          ${espnUrl ? `<a class="watch-link-btn" href="${espnUrl}" target="_blank" rel="noopener noreferrer">ESPN Gamecast</a>` : ''}
          <a class="watch-link-btn" href="${oneXBetUrl}" target="_blank" rel="noopener noreferrer">1xBet PH Live</a>
          <button id="${params.prefix}-popout-1xbet" class="btn ghost small" type="button">Pop-Out 1xBet</button>
          <button id="${params.prefix}-pin-tracker" class="btn ghost small" type="button">Float Tracker PiP</button>
          <button id="${params.prefix}-popout-yt" class="btn ghost small" type="button">Pop-Out YouTube</button>
        </div>
        <button id="${params.prefix}-toggle-video" class="btn secondary small" type="button">${isOpen ? 'Hide Video Player' : '▶ Open Live Video Player'}</button>
      </div>
      <div class="live-tracker-wrap">
        ${build2DTrackerSvg(params)}
        <div class="live-tracker-caption">
          <span>2D Live Match Tracker</span>
          <span>${escEnrichedHtml(params.latestPlay || params.statusLabel)}</span>
        </div>
      </div>
      <div id="${params.prefix}-video-box" class="live-video-box${isOpen ? '' : ' hidden'}">
        <div class="free-stream-presets">
          <span class="free-stream-presets-label">Free Official Channels:</span>
          ${presetsHtml}
        </div>
        <div class="live-video-input-row">
          <input id="${params.prefix}-video-url" type="url" value="${escEnrichedHtml(savedUrl)}" placeholder="Paste YouTube Live, Twitch, or .m3u8/.mp4 stream URL..." />
          <button id="${params.prefix}-load-video" class="btn primary small" type="button">Load Stream</button>
          ${parsed ? `<button id="${params.prefix}-pin-video" class="btn secondary small" type="button">Pin Floating</button>` : ''}
          <button id="${params.prefix}-clear-video" class="btn ghost small" type="button">Clear</button>
        </div>
        ${playerInner}
      </div>
    </div>
  `;
}

function bindLiveMediaPanelEvents(
  kind: 'football' | 'basketball' | 'table-tennis',
  prefix: string,
  rerender: () => void,
  matchTitle = 'Live Stream',
  popoutUrl?: string,
  oneXBetDirectUrl?: string,
): void {
  document.getElementById(`${prefix}-toggle-video`)?.addEventListener('click', () => {
    liveVideoOpen[kind] = !liveVideoOpen[kind];
    rerender();
  });
  document.getElementById(`${prefix}-load-video`)?.addEventListener('click', () => {
    const inp = document.getElementById(`${prefix}-video-url`) as HTMLInputElement | null;
    if (!inp) return;
    liveVideoUrls[kind] = inp.value.trim();
    liveVideoOpen[kind] = true;
    rerender();
  });
  document.getElementById(`${prefix}-pin-video`)?.addEventListener('click', () => {
    if (liveVideoUrls[kind]) {
      pinFloatingVideo(matchTitle, liveVideoUrls[kind]);
    }
  });
  document.getElementById(`${prefix}-pin-tracker`)?.addEventListener('click', () => {
    const trackerSvg = document.getElementById(`${prefix}-pin-tracker`)
      ?.closest('.live-media-panel')
      ?.querySelector('.live-tracker-svg')?.outerHTML;
    const caption =
      document.getElementById(`${prefix}-pin-tracker`)
        ?.closest('.live-media-panel')
        ?.querySelector('.live-tracker-caption span:last-child')?.textContent ?? '';
    if (trackerSvg) {
      pinFloatingTracker(matchTitle, trackerSvg, caption);
    }
  });
  document.getElementById(`${prefix}-popout-1xbet`)?.addEventListener('click', () => {
    const path = kind === 'table-tennis' ? 'table-tennis' : kind === 'basketball' ? 'basketball' : 'football';
    openPopoutStreamWindow(oneXBetDirectUrl || `https://1xbet-ph-mobi.com/en/live/${path}`);
  });
  document.getElementById(`${prefix}-popout-yt`)?.addEventListener('click', () => {
    openPopoutStreamWindow(
      popoutUrl || `https://www.youtube.com/results?search_query=${encodeURIComponent(`${matchTitle} live`)}&sp=EgJAAQ%253D%253D`,
    );
  });
  document.getElementById(`${prefix}-clear-video`)?.addEventListener('click', () => {
    liveVideoUrls[kind] = '';
    rerender();
  });
}

function renderEnrichedLiveGame(sport: SportKey, game: EnrichedLiveGame): void {
  const prefix = sport === 'football' ? 'fb' : 'bb';
  const card = getEl(`${prefix}-enriched-game-card`);

  const statusClass =
    game.status === 'live' ? 'live' : game.status === 'halftime' ? 'halftime' : '';
  const sourcePills = game.sources
    .map((s) => `<span class="enriched-source-pill">${escEnrichedHtml(s)}</span>`)
    .join('');

  const isNcaaMen = game.league === 'mens-college-basketball';
  const periodCount = Math.max(game.home.periodScores.length, game.away.periodScores.length);
  let periodsHtml = '';
  if (periodCount > 0) {
    const chips: string[] = [];
    for (let i = 0; i < periodCount; i++) {
      const label =
        sport === 'football' || isNcaaMen
          ? i < 2
            ? `${i + 1}H`
            : `OT${i - 1}`
          : i < 4
            ? `Q${i + 1}`
            : `OT${i - 3}`;
      const hs = game.home.periodScores[i] ?? 0;
      const as = game.away.periodScores[i] ?? 0;
      chips.push(`<span class="enriched-period-chip">${label}: ${hs}–${as}</span>`);
    }
    periodsHtml = `<div class="enriched-periods">${chips.join('')}</div>`;
  }

  const statRows: string[] = [];
  if (game.stats) {
    if (game.stats.possession) statRows.push(renderEnrichedStatRow('Possession', game.stats.possession, '%'));
    if (game.stats.totalShots) statRows.push(renderEnrichedStatRow('Total Shots', game.stats.totalShots));
    if (game.stats.shotsOnTarget) statRows.push(renderEnrichedStatRow('Shots on Target', game.stats.shotsOnTarget));
    if (game.stats.corners) statRows.push(renderEnrichedStatRow('Corners', game.stats.corners));
    if (game.stats.liveXg) statRows.push(renderEnrichedStatRow('Live xG', game.stats.liveXg));
    if (game.stats.yellowCards) statRows.push(renderEnrichedStatRow('Yellow Cards', game.stats.yellowCards));
    if (game.stats.redCards) statRows.push(renderEnrichedStatRow('Red Cards', game.stats.redCards));
    if (game.stats.fgPct) statRows.push(renderEnrichedStatRow('FG %', game.stats.fgPct, '%'));
    if (game.stats.threePct) statRows.push(renderEnrichedStatRow('3PT %', game.stats.threePct, '%'));
    if (game.stats.ftPct) statRows.push(renderEnrichedStatRow('FT %', game.stats.ftPct, '%'));
    if (game.stats.rebounds) statRows.push(renderEnrichedStatRow('Rebounds', game.stats.rebounds));
    if (game.stats.assists) statRows.push(renderEnrichedStatRow('Assists', game.stats.assists));
    if (game.stats.steals) statRows.push(renderEnrichedStatRow('Steals', game.stats.steals));
    if (game.stats.blocks) statRows.push(renderEnrichedStatRow('Blocks', game.stats.blocks));
    if (game.stats.turnovers) statRows.push(renderEnrichedStatRow('Turnovers', game.stats.turnovers));
    if (game.stats.fouls) statRows.push(renderEnrichedStatRow('Fouls', game.stats.fouls));
  }

  const statsPanelHtml =
    statRows.length > 0
      ? `<div class="enriched-subpanel">
           <h3 class="enriched-subpanel-title">Live Team Stats</h3>
           ${statRows.join('')}
         </div>`
      : '';

  const eventsPanelHtml =
    game.recentEvents && game.recentEvents.length > 0
      ? `<div class="enriched-subpanel">
           <h3 class="enriched-subpanel-title">Recent Events</h3>
           <div class="enriched-events-list">
             ${game.recentEvents
               .map(
                 (ev) => `
               <div class="enriched-event-item ${ev.team === 'away' ? 'away' : 'home'}">
                 <span class="enriched-event-time">${escEnrichedHtml(ev.time || '—')}</span>
                 <span>${escEnrichedHtml(ev.text)}</span>
               </div>`,
               )
               .join('')}
           </div>
         </div>`
      : '';

  let playersPanelHtml = '';
  if (game.playerStats && (game.playerStats.home.length > 0 || game.playerStats.away.length > 0)) {
    const renderTeamPlayers = (teamName: string, list: typeof game.playerStats.home, sideClass: string): string => {
      if (list.length === 0) return '';
      return `
        <div class="enriched-player-group">
          <div class="enriched-player-team ${sideClass}">${escEnrichedHtml(teamName)}</div>
          ${list
            .map(
              (p) => `
            <div class="enriched-player-row">
              <span class="enriched-player-name">${escEnrichedHtml(p.name)}${p.position ? ` <small>${escEnrichedHtml(p.position)}</small>` : ''}</span>
              <span class="enriched-player-stat">${escEnrichedHtml(p.statLine)}</span>
            </div>`,
            )
            .join('')}
        </div>
      `;
    };
    playersPanelHtml = `
      <div class="enriched-subpanel">
        <h3 class="enriched-subpanel-title">Live Player Box Score</h3>
        <div class="enriched-players-grid">
          ${renderTeamPlayers(game.home.name, game.playerStats.home, 'home')}
          ${renderTeamPlayers(game.away.name, game.playerStats.away, 'away')}
        </div>
      </div>
    `;
  }

  let oddsPanelHtml = '';
  if (game.liveOdds) {
    const o = game.liveOdds;
    const evTag = (prob: number | null, decOdds: number | undefined): string => {
      if (prob === null || !decOdds || decOdds <= 1.01) return '';
      const ev = prob * decOdds - 1;
      if (ev <= 0.015) return '';
      return `<em class="enriched-ev-tag">+EV +${(ev * 100).toFixed(1)}%</em>`;
    };
    const bbModel = sport === 'basketball' ? lastBasketballModel : null;
    const pills: string[] = [];
    if (o.homeML !== undefined) {
      pills.push(
        `<div class="enriched-odds-pill"><span>${escEnrichedHtml(game.home.name)} ML</span><strong>${o.homeML.toFixed(2)}</strong>${evTag(bbModel?.homeWin ?? null, o.homeML)}</div>`,
      );
    }
    if (o.draw !== undefined) {
      pills.push(`<div class="enriched-odds-pill"><span>Draw</span><strong>${o.draw.toFixed(2)}</strong></div>`);
    }
    if (o.awayML !== undefined) {
      pills.push(
        `<div class="enriched-odds-pill"><span>${escEnrichedHtml(game.away.name)} ML</span><strong>${o.awayML.toFixed(2)}</strong>${evTag(bbModel?.awayWin ?? null, o.awayML)}</div>`,
      );
    }
    if (o.spread) {
      const sign = o.spread.line > 0 ? '+' : '';
      pills.push(
        `<div class="enriched-odds-pill"><span>Home ${sign}${o.spread.line}</span><strong>${o.spread.home.toFixed(2)} / ${o.spread.away.toFixed(2)}</strong>${evTag(bbModel?.homeSpreadCover ?? null, o.spread.home)}</div>`,
      );
    }
    if (o.total) {
      pills.push(
        `<div class="enriched-odds-pill"><span>O/U ${o.total.line}</span><strong>${o.total.over.toFixed(2)} / ${o.total.under.toFixed(2)}</strong>${evTag(bbModel?.overTotal ?? null, o.total.over)}</div>`,
      );
    }
    oddsPanelHtml = `
      <div class="enriched-subpanel">
        <div class="enriched-subpanel-title">
          <span>Live Odds (${escEnrichedHtml(o.bookmaker)})</span>
          <button id="${prefix}-apply-enriched-odds" class="btn ghost small" type="button">Apply to Model</button>
        </div>
        <div class="enriched-odds-grid">${pills.join('')}</div>
      </div>
    `;
  }

  const homeLogoHtml = game.home.logo
    ? `<img class="enriched-team-logo" src="${escEnrichedHtml(game.home.logo)}" alt="${escEnrichedHtml(game.home.name)}" loading="lazy" />`
    : '';
  const awayLogoHtml = game.away.logo
    ? `<img class="enriched-team-logo" src="${escEnrichedHtml(game.away.logo)}" alt="${escEnrichedHtml(game.away.name)}" loading="lazy" />`
    : '';

  const bodyGridHtml =
    statsPanelHtml || playersPanelHtml || eventsPanelHtml || oddsPanelHtml
      ? `<div class="enriched-body-grid">${statsPanelHtml}${playersPanelHtml}${eventsPanelHtml}${oddsPanelHtml}</div>`
      : `<p class="match-empty" style="margin:0;">Detailed live stats and play-by-play will appear once kickoff/tip-off begins.</p>`;

  const latestEv = game.recentEvents?.[0];
  const espnSportSlug =
    sport === 'football'
      ? 'soccer'
      : game.league === 'mens-college-basketball'
        ? 'mens-college-basketball'
        : game.league === 'womens-college-basketball'
          ? 'womens-college-basketball'
          : game.league === 'wnba'
            ? 'wnba'
            : 'nba';
  const mediaPanelHtml = buildLiveMediaPanelHtml({
    kind: sport,
    prefix: `${prefix}-enr`,
    homeName: game.home.name,
    awayName: game.away.name,
    homeScore: game.home.score,
    awayScore: game.away.score,
    statusLabel: `${game.status.toUpperCase()} • ${game.clock}`,
    attackSide: latestEv ? latestEv.team : 'center',
    momentumPct: game.stats?.possession?.[0] ?? 50,
    espnGameId: /^\d+$/.test(game.id) ? game.id : undefined,
    espnSportSlug,
    oneXBetDirectUrl: game.oneXBetUrl,
    latestPlay: latestEv ? `${latestEv.time ? `${latestEv.time} — ` : ''}${latestEv.text}` : undefined,
  });

  const winProbHtml = game.winProb
    ? `<div class="enriched-winprob">
         <div class="enriched-winprob-head">
           <span>${escEnrichedHtml(game.home.name)} ${game.winProb.home.toFixed(1)}%</span>
           <span>Live Win Probability</span>
           <span>${game.winProb.away.toFixed(1)}% ${escEnrichedHtml(game.away.name)}</span>
         </div>
         <div class="enriched-winprob-bar">
           <div class="enriched-winprob-home" style="width:${Math.max(2, Math.min(98, game.winProb.home))}%"></div>
           <div class="enriched-winprob-away" style="width:${Math.max(2, Math.min(98, game.winProb.away))}%"></div>
         </div>
       </div>`
    : '';

  const isAutoOn = enrichedAutoTimer[sport] !== null;

  card.innerHTML = `
    <div class="enriched-header">
      <div class="enriched-badges">
        <span class="enriched-status-pill ${statusClass}">${escEnrichedHtml(game.status)}</span>
        <span class="badge">${escEnrichedHtml(game.league.toUpperCase())}</span>
        ${sourcePills}
      </div>
      <div class="live-board-controls">
        <button id="${prefix}-auto-enriched" class="btn ghost small${isAutoOn ? ' active' : ''}" type="button">${isAutoOn ? 'Auto 20s: ON' : 'Auto 20s: OFF'}</button>
        <button id="${prefix}-refresh-enriched" class="btn ghost small" type="button">Refresh Match Center</button>
      </div>
    </div>
    <div class="enriched-scoreboard">
      <div class="enriched-team home">
        ${homeLogoHtml}
        <div style="min-width:0;">
          <div class="enriched-team-name">${escEnrichedHtml(game.home.name)}</div>
          ${game.home.record ? `<div class="enriched-team-record">${escEnrichedHtml(game.home.record)} • Home</div>` : '<div class="enriched-team-record">Home</div>'}
        </div>
      </div>
      <div class="enriched-score-center">
        <div class="enriched-score-num">${game.status === 'scheduled' ? 'vs' : `${game.home.score} – ${game.away.score}`}</div>
        <div class="enriched-clock">${escEnrichedHtml(game.clock)}</div>
        ${periodsHtml}
      </div>
      <div class="enriched-team away">
        <div style="min-width:0;">
          <div class="enriched-team-name">${escEnrichedHtml(game.away.name)}</div>
          ${game.away.record ? `<div class="enriched-team-record">${escEnrichedHtml(game.away.record)} • Away</div>` : '<div class="enriched-team-record">Away</div>'}
        </div>
        ${awayLogoHtml}
      </div>
    </div>
    ${winProbHtml}
    ${bodyGridHtml}
    ${mediaPanelHtml}
  `;

  card.classList.remove('hidden');

  bindLiveMediaPanelEvents(
    sport,
    `${prefix}-enr`,
    () => renderEnrichedLiveGame(sport, game),
    `${game.home.name} vs ${game.away.name}`,
    undefined,
    game.oneXBetUrl,
  );

  const refreshBtn = document.getElementById(`${prefix}-refresh-enriched`);
  refreshBtn?.addEventListener('click', () => {
    const sel = enrichedActiveSelection[sport];
    const targetLeague = sel?.league || getSelect(`${prefix}-league`).value;
    const targetId = sel?.eventId || game.id;
    void loadEnrichedLiveGame(sport, targetLeague, targetId, true);
  });

  const autoBtn = document.getElementById(`${prefix}-auto-enriched`);
  autoBtn?.addEventListener('click', () => {
    if (enrichedAutoTimer[sport] !== null) {
      window.clearInterval(enrichedAutoTimer[sport]!);
      enrichedAutoTimer[sport] = null;
      autoBtn.textContent = 'Auto 20s: OFF';
      autoBtn.classList.remove('active');
    } else {
      autoBtn.textContent = 'Auto 20s: ON';
      autoBtn.classList.add('active');
      enrichedAutoTimer[sport] = window.setInterval(() => {
        if (document.hidden || activeTab !== sport) return;
        const sel = enrichedActiveSelection[sport];
        if (!sel) return;
        void loadEnrichedLiveGame(sport, sel.league, sel.eventId, true);
      }, 20_000);
    }
  });

  const applyOddsBtn = document.getElementById(`${prefix}-apply-enriched-odds`);
  applyOddsBtn?.addEventListener('click', () => {
    const o = game.liveOdds;
    if (!o) return;
    if (sport === 'football') {
      if (o.homeML !== undefined) getInput('fb-odds-1').value = o.homeML.toFixed(2);
      if (o.draw !== undefined) getInput('fb-odds-x').value = o.draw.toFixed(2);
      if (o.awayML !== undefined) getInput('fb-odds-2').value = o.awayML.toFixed(2);
      updateFootball();
    } else {
      if (o.homeML !== undefined) getInput('bb-odds-home').value = o.homeML.toFixed(2);
      if (o.awayML !== undefined) getInput('bb-odds-away').value = o.awayML.toFixed(2);
      if (o.spread) {
        getInput('bb-spread-line').value = String(o.spread.line);
        getInput('bb-odds-spread-home').value = o.spread.home.toFixed(2);
        getInput('bb-odds-spread-away').value = o.spread.away.toFixed(2);
      }
      if (o.total) {
        getInput('bb-total-line').value = String(o.total.line);
        getInput('bb-odds-over').value = o.total.over.toFixed(2);
        getInput('bb-odds-under').value = o.total.under.toFixed(2);
      }
      updateBasketball();
    }
  });
}

async function loadEnrichedLiveGame(
  sport: SportKey,
  league: string,
  eventId: string,
  forceRefresh = false,
): Promise<void> {
  const prefix = sport === 'football' ? 'fb' : 'bb';
  const card = getEl(`${prefix}-enriched-game-card`);
  const reqId = ++enrichedRequestToken[sport];
  enrichedActiveSelection[sport] = { league, eventId };

  card.classList.remove('hidden');
  card.innerHTML = `<span class="match-empty">Loading live match stats, events &amp; odds...</span>`;

  try {
    const url = `/api/live/enriched?sport=${encodeURIComponent(sport)}&league=${encodeURIComponent(league)}&eventId=${encodeURIComponent(eventId)}${forceRefresh ? '&refresh=1' : ''}`;
    const res = await fetch(url);
    const payload = (await res.json()) as EnrichedLiveGame & { error?: string };
    if (reqId !== enrichedRequestToken[sport]) return;
    if (!res.ok) throw new Error(payload.error || `Request failed (${res.status})`);
    renderEnrichedLiveGame(sport, payload);

    // Sync fresh live score, clock, and live spread/total odds into Basketball live handicap model
    if (sport === 'basketball' && (payload.status === 'live' || payload.status === 'halftime')) {
      const parsed = parseBasketballRemainingMinutes(payload.clock, 'in', payload.league);
      getInput('bb-live-home-score').value = String(payload.home.score);
      getInput('bb-live-away-score').value = String(payload.away.score);
      getInput('bb-live-rem-min').value = parsed.remainingMinutes.toFixed(1);
      if (payload.liveOdds?.spread) {
        getInput('bb-spread-line').value = String(payload.liveOdds.spread.line);
        getInput('bb-odds-spread-home').value = payload.liveOdds.spread.home.toFixed(2);
        getInput('bb-odds-spread-away').value = payload.liveOdds.spread.away.toFixed(2);
      }
      if (payload.liveOdds?.total) {
        getInput('bb-total-line').value = String(payload.liveOdds.total.line);
        getInput('bb-odds-over').value = payload.liveOdds.total.over.toFixed(2);
        getInput('bb-odds-under').value = payload.liveOdds.total.under.toFixed(2);
      }
      if (payload.liveOdds?.homeML !== undefined) {
        getInput('bb-odds-home').value = payload.liveOdds.homeML.toFixed(2);
      }
      if (payload.liveOdds?.awayML !== undefined) {
        getInput('bb-odds-away').value = payload.liveOdds.awayML.toFixed(2);
      }
      setBasketballLiveMode(true);
      updateBasketball();
    }
  } catch (err) {
    if (reqId !== enrichedRequestToken[sport]) return;
    card.innerHTML = `<span class="match-empty">Enriched match center unavailable (${escEnrichedHtml(err instanceof Error ? err.message : 'error')}).</span>`;
  }
}

function updateFootball(): void {
  const errorEl = getEl('fb-error');
  errorEl.classList.add('hidden');
  errorEl.textContent = '';

  let lambdaHome: number;
  let lambdaAway: number;

  if (footballMode === 'avg') {
    const homeScored = readNum('fb-home-scored');
    const homeConceded = readNum('fb-home-conceded');
    const awayScored = readNum('fb-away-scored');
    const awayConceded = readNum('fb-away-conceded');
    const leagueAvg = readNum('fb-league-avg');

    if (
      homeScored === null ||
      homeConceded === null ||
      awayScored === null ||
      awayConceded === null ||
      leagueAvg === null ||
      leagueAvg <= 0
    ) {
      errorEl.textContent = 'Enter valid non-negative team goal averages and a positive league average.';
      errorEl.classList.remove('hidden');
      return;
    }

    const est = estimateFootballLambdas({
      homeScored,
      homeConceded,
      awayScored,
      awayConceded,
      leagueAvgGoals: leagueAvg,
    });
    lambdaHome = est.lambdaHome;
    lambdaAway = est.lambdaAway;
  } else {
    const lh = readNum('fb-lambda-home');
    const la = readNum('fb-lambda-away');
    if (lh === null || la === null || lh <= 0 || la <= 0) {
      errorEl.textContent = 'Expected goals (λ) must be positive numbers.';
      errorEl.classList.remove('hidden');
      return;
    }
    lambdaHome = lh;
    lambdaAway = la;
  }

  const isLiveInPlay =
    selectedFootballMatch !== null &&
    selectedFootballMatch.state === 'in' &&
    selectedFootballMatch.liveMinute !== null;

  const model = isLiveInPlay
    ? computeLiveFootballPoisson(
        lambdaHome,
        lambdaAway,
        Number(selectedFootballMatch!.homeScore) || 0,
        Number(selectedFootballMatch!.awayScore) || 0,
        selectedFootballMatch!.liveMinute ?? 0,
      )
    : computeFootballPoisson(lambdaHome, lambdaAway);
  const { bankroll, kellyMultiplier } = getBankrollSettings();

  const main1x2 = evaluateMarketGroup(
    [
      { label: 'Home Win (1)', modelProb: model.homeWin, odds: readNum('fb-odds-1') },
      { label: 'Draw (X)', modelProb: model.draw, odds: readNum('fb-odds-x') },
      { label: 'Away Win (2)', modelProb: model.awayWin, odds: readNum('fb-odds-2') },
    ],
    bankroll,
    kellyMultiplier,
  );

  const overUnder = evaluateMarketGroup(
    [
      { label: 'Over 2.5 Goals', modelProb: model.over25, odds: readNum('fb-odds-o25') },
      { label: 'Under 2.5 Goals', modelProb: model.under25, odds: readNum('fb-odds-u25') },
    ],
    bankroll,
    kellyMultiplier,
  );

  const btts = evaluateMarketGroup(
    [
      { label: 'BTTS Yes', modelProb: model.bttsYes, odds: readNum('fb-odds-btts-yes') },
      { label: 'BTTS No', modelProb: model.bttsNo, odds: readNum('fb-odds-btts-no') },
    ],
    bankroll,
    kellyMultiplier,
  );

  getEl('fb-expected-goals').textContent = isLiveInPlay
    ? `Live Rem xG: ${(model as ReturnType<typeof computeLiveFootballPoisson>).remainingLambdaHome.toFixed(2)} – ${(model as ReturnType<typeof computeLiveFootballPoisson>).remainingLambdaAway.toFixed(2)}`
    : `${model.lambdaHome.toFixed(2)} – ${model.lambdaAway.toFixed(2)}`;
  getEl('fb-1x2-summary').textContent = `${fmtPct(model.homeWin)} / ${fmtPct(model.draw)} / ${fmtPct(model.awayWin)}`;
  getEl('fb-totals-summary').textContent = `${fmtPct(model.over25)} / ${fmtPct(model.bttsYes)}`;
  getEl('fb-overround').textContent =
    main1x2.overround !== null ? `1X2 Margin: ${(main1x2.overround * 100).toFixed(2)}%` : '1X2 Margin: —';

  const bannerEl = getEl('fb-live-match-banner');
  const scorePill = getEl('fb-banner-score');
  const clockEl = getEl('fb-banner-clock');
  if (selectedFootballMatch) {
    getEl('fb-banner-teams').textContent = `${selectedFootballMatch.homeTeamName} vs ${selectedFootballMatch.awayTeamName}`;
    if (selectedFootballMatch.state !== 'pre') {
      scorePill.textContent = `${selectedFootballMatch.homeScore} – ${selectedFootballMatch.awayScore}`;
      scorePill.classList.remove('hidden');
    } else {
      scorePill.classList.add('hidden');
    }
    clockEl.textContent =
      selectedFootballMatch.state === 'in'
        ? `LIVE • ${selectedFootballMatch.statusText}`
        : selectedFootballMatch.statusText;
    clockEl.classList.toggle('live', selectedFootballMatch.state === 'in');
    bannerEl.classList.remove('hidden');
  } else {
    bannerEl.classList.add('hidden');
  }

  const scorelinesEl = getEl('fb-scorelines');
  scorelinesEl.innerHTML = '';
  for (const s of model.topScorelines) {
    const div = document.createElement('div');
    div.className = 'scoreline-pill';
    div.innerHTML = `<strong>${s.homeGoals} – ${s.awayGoals}</strong><span>${fmtPct(s.probability)}</span>`;
    scorelinesEl.appendChild(div);
  }

  lastFootballLambdas = { lambdaHome: model.lambdaHome, lambdaAway: model.lambdaAway };
  renderFootballMarketBoard(model.lambdaHome, model.lambdaAway);
  updateFootballSlip();

  renderRows(getEl('fb-table-body'), [...main1x2.rows, ...overUnder.rows, ...btts.rows]);
}

function toggleFootballSlipLeg(key: FootballLegKey, label: string): void {
  const exists = footballSlipLegs.some((l) => l.key === key);
  if (exists) {
    footballSlipLegs = footballSlipLegs.filter((l) => l.key !== key);
  } else {
    footballSlipLegs.push({ key, label });
  }
  renderFootballMarketBoard(lastFootballLambdas.lambdaHome, lastFootballLambdas.lambdaAway);
  updateFootballSlip();
}

function renderFootballMarketBoard(lambdaHome: number, lambdaAway: number): void {
  const boardEl = getEl('fb-market-board');
  const halfScoresWrap = getEl('fb-half-scorelines-wrap');
  const halfScoresTitle = getEl('fb-half-scorelines-title');
  const halfScoresEl = getEl('fb-half-scorelines');

  const ft = computeFootballPoisson(lambdaHome, lambdaAway);
  const halves = computeFootballHalves(lambdaHome, lambdaAway);

  const selectedKeys = new Set(footballSlipLegs.map((l) => l.key));
  boardEl.innerHTML = '';

  const addGroup = (
    title: string,
    cols: 2 | 3,
    items: Array<{ key: FootballLegKey; label: string; prob: number }>,
  ): void => {
    const group = document.createElement('div');
    const heading = document.createElement('div');
    heading.className = 'mkt-group-title';
    heading.textContent = title;
    group.appendChild(heading);

    const grid = document.createElement('div');
    grid.className = cols === 2 ? 'mkt-btn-grid two-col' : 'mkt-btn-grid';
    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = selectedKeys.has(item.key) ? 'mkt-btn selected' : 'mkt-btn';
      const fairOdds = item.prob > 0.001 ? (1 / item.prob).toFixed(2) : '—';
      btn.innerHTML = `
        <span>${item.label}</span>
        <span class="mkt-btn-odds">
          <strong>${fairOdds}</strong>
          <small>${fmtPct(item.prob)}</small>
        </span>
      `;
      btn.addEventListener('click', () => toggleFootballSlipLeg(item.key, item.label));
      grid.appendChild(btn);
    }
    group.appendChild(grid);
    boardEl.appendChild(group);
  };

  if (footballMarketTab === 'ft') {
    halfScoresWrap.classList.add('hidden');
    const isLive =
      selectedFootballMatch !== null &&
      selectedFootballMatch.state === 'in' &&
      selectedFootballMatch.liveMinute !== null;
    const liveFt = isLive
      ? computeLiveFootballPoisson(
          lambdaHome,
          lambdaAway,
          Number(selectedFootballMatch!.homeScore) || 0,
          Number(selectedFootballMatch!.awayScore) || 0,
          selectedFootballMatch!.liveMinute ?? 0,
        )
      : null;

    const homeLabel = selectedFootballMatch ? `${selectedFootballMatch.homeTeamName} (1)` : 'Home Win (1)';
    const awayLabel = selectedFootballMatch ? `${selectedFootballMatch.awayTeamName} (2)` : 'Away Win (2)';

    addGroup(isLive ? `LIVE 1X2 Full Time (${selectedFootballMatch!.statusText})` : '1X2 Full Time', 3, [
      { key: 'ft_1', label: homeLabel, prob: liveFt ? liveFt.homeWin : ft.homeWin },
      { key: 'ft_x', label: 'Draw (X)', prob: liveFt ? liveFt.draw : ft.draw },
      { key: 'ft_2', label: awayLabel, prob: liveFt ? liveFt.awayWin : ft.awayWin },
    ]);
    addGroup('Double Chance', 3, [
      { key: 'dc_1x', label: '1X (Home/Draw)', prob: liveFt ? liveFt.doubleChance.homeOrDraw : halves.doubleChance.homeOrDraw },
      { key: 'dc_12', label: '12 (No Draw)', prob: liveFt ? liveFt.doubleChance.homeOrAway : halves.doubleChance.homeOrAway },
      { key: 'dc_x2', label: 'X2 (Draw/Away)', prob: liveFt ? liveFt.doubleChance.drawOrAway : halves.doubleChance.drawOrAway },
    ]);
    const o15 = liveFt
      ? liveFt.over15
      : evaluateFootballCorrelatedSlip({
          lambdaHome,
          lambdaAway,
          legKeys: ['ft_o15'],
          offeredOdds: null,
          bankroll: 0,
          kellyMultiplier: 0.25,
        }).correlatedProb;
    const o35 = liveFt
      ? liveFt.over35
      : evaluateFootballCorrelatedSlip({
          lambdaHome,
          lambdaAway,
          legKeys: ['ft_o35'],
          offeredOdds: null,
          bankroll: 0,
          kellyMultiplier: 0.25,
        }).correlatedProb;
    addGroup('Total Goals & BTTS', 2, [
      { key: 'ft_o15', label: 'Over 1.5 Goals', prob: o15 },
      { key: 'ft_u15', label: 'Under 1.5 Goals', prob: 1 - o15 },
      { key: 'ft_o25', label: 'Over 2.5 Goals', prob: liveFt ? liveFt.over25 : ft.over25 },
      { key: 'ft_u25', label: 'Under 2.5 Goals', prob: liveFt ? liveFt.under25 : ft.under25 },
      { key: 'ft_o35', label: 'Over 3.5 Goals', prob: o35 },
      { key: 'ft_u35', label: 'Under 3.5 Goals', prob: 1 - o35 },
      { key: 'ft_btts_yes', label: 'BTTS Yes', prob: liveFt ? liveFt.bttsYes : ft.bttsYes },
      { key: 'ft_btts_no', label: 'BTTS No', prob: liveFt ? liveFt.bttsNo : ft.bttsNo },
    ]);

    // Team Totals: Total 1 (Home Team) & Total 2 (Away Team) — 1.5, 2.5, 3.5
    const curHomeGoals = isLive ? Number(selectedFootballMatch!.homeScore) || 0 : 0;
    const curAwayGoals = isLive ? Number(selectedFootballMatch!.awayScore) || 0 : 0;
    const remFrac = isLive ? Math.max(0, (90 - Math.min(90, selectedFootballMatch!.liveMinute ?? 0)) / 90) : 1;
    const remHomeLam = Math.max(0.001, lambdaHome * remFrac);
    const remAwayLam = Math.max(0.001, lambdaAway * remFrac);

    const poissonOver = (cur: number, remLam: number, line: number): number => {
      if (cur > line) return 1;
      const maxNeed = Math.floor(line - cur);
      let cdf = 0;
      let term = Math.exp(-remLam);
      for (let k = 0; k <= maxNeed; k += 1) {
        if (k > 0) term = (term * remLam) / k;
        cdf += term;
      }
      return Math.max(0, Math.min(1, 1 - cdf));
    };

    const renderTeamTotalGroup = (title: string, prefixName: string, cur: number, remLam: number): void => {
      const group = document.createElement('div');
      const heading = document.createElement('div');
      heading.className = 'mkt-group-title';
      heading.textContent = title;
      group.appendChild(heading);

      const grid = document.createElement('div');
      grid.className = 'mkt-btn-grid two-col';
      for (const line of [1.5, 2.5, 3.5]) {
        const pOver = poissonOver(cur, remLam, line);
        const pUnder = 1 - pOver;
        for (const side of [
          { lbl: `${prefixName} Over ${line}`, prob: pOver },
          { lbl: `${prefixName} Under ${line}`, prob: pUnder },
        ]) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'mkt-btn';
          const fair = side.prob > 0.001 ? (1 / side.prob).toFixed(2) : '—';
          btn.innerHTML = `
            <span>${side.lbl}</span>
            <span class="mkt-btn-odds">
              <strong>${fair}</strong>
              <small>${fmtPct(side.prob)}</small>
            </span>
          `;
          grid.appendChild(btn);
        }
      }
      group.appendChild(grid);
      boardEl.appendChild(group);
    };

    const homeShort = selectedFootballMatch?.homeTeamName || 'Team 1';
    const awayShort = selectedFootballMatch?.awayTeamName || 'Team 2';
    renderTeamTotalGroup(`Total 1 — ${homeShort} Goals (1.5 – 3.5)`, 'Total 1', curHomeGoals, remHomeLam);
    renderTeamTotalGroup(`Total 2 — ${awayShort} Goals (1.5 – 3.5)`, 'Total 2', curAwayGoals, remAwayLam);

    // Exact Poisson Score Matrix (0..8 x 0..8) for Asian Handicap & Correlated Combos
    const pois = (lam: number, maxG = 8): number[] => {
      const arr: number[] = [];
      let term = Math.exp(-lam);
      for (let k = 0; k <= maxG; k += 1) {
        if (k > 0) term = (term * lam) / k;
        arr.push(term);
      }
      return arr;
    };
    const phArr = pois(remHomeLam, 8);
    const paArr = pois(remAwayLam, 8);
    const scoreCells: Array<{ h: number; a: number; p: number }> = [];
    let mass = 0;
    for (let dh = 0; dh <= 8; dh += 1) {
      for (let da = 0; da <= 8; da += 1) {
        const p = phArr[dh] * paArr[da];
        mass += p;
        scoreCells.push({ h: curHomeGoals + dh, a: curAwayGoals + da, p });
      }
    }
    const normM = mass > 0 ? mass : 1;
    for (const c of scoreCells) c.p /= normM;

    const evalAhSingle = (line: number): { homeEff: number; awayEff: number } => {
      let hWin = 0;
      let aWin = 0;
      for (const c of scoreCells) {
        const diff = c.h - c.a + line;
        if (diff > 0.001) hWin += c.p;
        else if (diff < -0.001) aWin += c.p;
      }
      const denom = hWin + aWin;
      return denom > 0.001 ? { homeEff: hWin / denom, awayEff: aWin / denom } : { homeEff: 0.5, awayEff: 0.5 };
    };

    const evalAh = (line: number): { homeEff: number; awayEff: number } => {
      const frac = Math.abs(line * 4) % 2;
      if (frac === 1) {
        const lo = evalAhSingle(line - 0.25);
        const hi = evalAhSingle(line + 0.25);
        return { homeEff: (lo.homeEff + hi.homeEff) / 2, awayEff: (lo.awayEff + hi.awayEff) / 2 };
      }
      return evalAhSingle(line);
    };

    const ahGroup = document.createElement('div');
    const ahHead = document.createElement('div');
    ahHead.className = 'mkt-group-title';
    ahHead.textContent = 'Asian Handicap Ladder (Exact Poisson — Ex-Push Fair Odds)';
    ahGroup.appendChild(ahHead);
    const ahGrid = document.createElement('div');
    ahGrid.className = 'mkt-btn-grid two-col';
    for (const line of [-1.5, -1.0, -0.75, -0.5, -0.25, 0.25, 0.5, 1.0, 1.5]) {
      const { homeEff, awayEff } = evalAh(line);
      const hLbl = line > 0 ? `+${line}` : `${line}`;
      const aVal = -line;
      const aLbl = aVal > 0 ? `+${aVal}` : `${aVal}`;
      for (const side of [
        { lbl: `${homeShort} AH ${hLbl}`, prob: homeEff },
        { lbl: `${awayShort} AH ${aLbl}`, prob: awayEff },
      ]) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mkt-btn';
        const fair = side.prob > 0.005 ? (1 / side.prob).toFixed(2) : '—';
        btn.innerHTML = `<span>${side.lbl}</span><span class="mkt-btn-odds"><strong>${fair}</strong><small>${fmtPct(side.prob)}</small></span>`;
        ahGrid.appendChild(btn);
      }
    }
    ahGroup.appendChild(ahGrid);
    boardEl.appendChild(ahGroup);

    // Correlated Result + Total / BTTS Combos (Exact Bivariate Poisson)
    const sumCells = (pred: (h: number, a: number) => boolean): number =>
      scoreCells.reduce((acc, c) => (pred(c.h, c.a) ? acc + c.p : acc), 0);

    const comboItems = [
      { lbl: `1X & Under 3.5`, prob: sumCells((h, a) => h >= a && h + a <= 3) },
      { lbl: `X2 & Under 3.5`, prob: sumCells((h, a) => a >= h && h + a <= 3) },
      { lbl: `1X & Over 1.5`, prob: sumCells((h, a) => h >= a && h + a >= 2) },
      { lbl: `X2 & Over 1.5`, prob: sumCells((h, a) => a >= h && h + a >= 2) },
      { lbl: `${homeShort} & Over 1.5`, prob: sumCells((h, a) => h > a && h + a >= 2) },
      { lbl: `${awayShort} & Over 1.5`, prob: sumCells((h, a) => a > h && h + a >= 2) },
      { lbl: `BTTS & Over 2.5`, prob: sumCells((h, a) => h >= 1 && a >= 1 && h + a >= 3) },
      { lbl: `1X & BTTS Yes`, prob: sumCells((h, a) => h >= a && h >= 1 && a >= 1) },
    ];
    const comboGroup = document.createElement('div');
    const comboHead = document.createElement('div');
    comboHead.className = 'mkt-group-title';
    comboHead.textContent = 'Correlated Result + Total & BTTS Combos (Exact Poisson)';
    comboGroup.appendChild(comboHead);
    const comboGrid = document.createElement('div');
    comboGrid.className = 'mkt-btn-grid two-col';
    for (const item of comboItems) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mkt-btn';
      const fair = item.prob > 0.005 ? (1 / item.prob).toFixed(2) : '—';
      btn.innerHTML = `<span>${item.lbl}</span><span class="mkt-btn-odds"><strong>${fair}</strong><small>${fmtPct(item.prob)}</small></span>`;
      comboGrid.appendChild(btn);
    }
    comboGroup.appendChild(comboGrid);
    boardEl.appendChild(comboGroup);
  } else if (footballMarketTab === '1h') {
    const h1 = halves.firstHalf;
    addGroup(`1st Half 1X2 (xG: ${h1.lambdaHome.toFixed(2)} – ${h1.lambdaAway.toFixed(2)})`, 3, [
      { key: 'h1_1', label: '1H Home (1)', prob: h1.homeWin },
      { key: 'h1_x', label: '1H Draw (X)', prob: h1.draw },
      { key: 'h1_2', label: '1H Away (2)', prob: h1.awayWin },
    ]);
    addGroup('1st Half Total Goals & BTTS', 2, [
      { key: 'h1_o05', label: '1H Over 0.5', prob: h1.over05 },
      { key: 'h1_u05', label: '1H Under 0.5', prob: h1.under05 },
      { key: 'h1_o15', label: '1H Over 1.5', prob: h1.over15 },
      { key: 'h1_u15', label: '1H Under 1.5', prob: h1.under15 },
      { key: 'h1_btts_yes', label: '1H BTTS Yes', prob: h1.bttsYes },
      { key: 'h1_btts_no', label: '1H BTTS No', prob: h1.bttsNo },
    ]);
    halfScoresTitle.textContent = 'Most Likely 1st Half Scorelines';
    halfScoresEl.innerHTML = h1.topScorelines
      .map((s) => `<div class="scoreline-pill"><strong>${s.homeGoals} – ${s.awayGoals}</strong><span>${fmtPct(s.probability)}</span></div>`)
      .join('');
    halfScoresWrap.classList.remove('hidden');
  } else if (footballMarketTab === '2h') {
    const h2 = halves.secondHalf;
    addGroup(`2nd Half 1X2 (xG: ${h2.lambdaHome.toFixed(2)} – ${h2.lambdaAway.toFixed(2)})`, 3, [
      { key: 'h2_1', label: '2H Home (1)', prob: h2.homeWin },
      { key: 'h2_x', label: '2H Draw (X)', prob: h2.draw },
      { key: 'h2_2', label: '2H Away (2)', prob: h2.awayWin },
    ]);
    addGroup('2nd Half Total Goals & BTTS', 2, [
      { key: 'h2_o05', label: '2H Over 0.5', prob: h2.over05 },
      { key: 'h2_u05', label: '2H Under 0.5', prob: h2.under05 },
      { key: 'h2_o15', label: '2H Over 1.5', prob: h2.over15 },
      { key: 'h2_u15', label: '2H Under 1.5', prob: h2.under15 },
      { key: 'h2_btts_yes', label: '2H BTTS Yes', prob: h2.bttsYes },
      { key: 'h2_btts_no', label: '2H BTTS No', prob: h2.bttsNo },
    ]);
    halfScoresTitle.textContent = 'Most Likely 2nd Half Scorelines';
    halfScoresEl.innerHTML = h2.topScorelines
      .map((s) => `<div class="scoreline-pill"><strong>${s.homeGoals} – ${s.awayGoals}</strong><span>${fmtPct(s.probability)}</span></div>`)
      .join('');
    halfScoresWrap.classList.remove('hidden');
  } else {
    halfScoresWrap.classList.add('hidden');
    addGroup('Half-Time / Full-Time (Exact Correlated)', 3, [
      { key: 'htft_11', label: 'HT/FT 1/1', prob: halves.htft['1/1'] },
      { key: 'htft_x1', label: 'HT/FT X/1', prob: halves.htft['X/1'] },
      { key: 'htft_xx', label: 'HT/FT X/X', prob: halves.htft['X/X'] },
      { key: 'htft_x2', label: 'HT/FT X/2', prob: halves.htft['X/2'] },
      { key: 'htft_22', label: 'HT/FT 2/2', prob: halves.htft['2/2'] },
    ]);
  }
}

function updateFootballSlip(): void {
  const listEl = getEl('fb-slip-legs');
  listEl.innerHTML = '';

  if (footballSlipLegs.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'match-empty';
    empty.textContent = 'Click any market above (Full Time, 1st Half, 2nd Half, or HT/FT) to build a correlated 1xBet slip.';
    listEl.appendChild(empty);
    getEl('fb-slip-prob').textContent = '—';
    getEl('fb-slip-fair').textContent = '—';
    getEl('fb-slip-ev-stake').textContent = '—';
    getEl('fb-slip-corr-badge').textContent = 'Add 2+ legs to measure correlation';
    return;
  }

  for (const leg of footballSlipLegs) {
    const row = document.createElement('div');
    row.className = 'builder-leg';
    const labelSpan = document.createElement('span');
    labelSpan.textContent = leg.label;

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'builder-remove';
    removeBtn.textContent = 'Remove';
    removeBtn.addEventListener('click', () => toggleFootballSlipLeg(leg.key, leg.label));

    row.appendChild(labelSpan);
    row.appendChild(removeBtn);
    listEl.appendChild(row);
  }

  const { bankroll, kellyMultiplier } = getBankrollSettings();
  const res = evaluateFootballCorrelatedSlip({
    lambdaHome: lastFootballLambdas.lambdaHome,
    lambdaAway: lastFootballLambdas.lambdaAway,
    legKeys: footballSlipLegs.map((l) => l.key),
    offeredOdds: readNum('fb-slip-odds'),
    bankroll,
    kellyMultiplier,
  });

  getEl('fb-slip-prob').textContent = `${fmtPct(res.correlatedProb)} (${res.legCount} ${res.legCount === 1 ? 'leg' : 'legs'})`;
  getEl('fb-slip-fair').textContent = fmtOdds(res.fairCombinedOdds);

  const corrEl = getEl('fb-slip-corr-badge');
  if (res.legCount >= 2) {
    const liftSign = res.correlationLift > 0 ? '+' : '';
    corrEl.textContent = `Joint ${fmtPct(res.correlatedProb)} vs Indep ${fmtPct(res.independentProb)} (${liftSign}${(res.correlationLift * 100).toFixed(1)}%)`;
  } else {
    corrEl.textContent = 'Add another leg to see same-game correlation';
  }

  const evStakeEl = getEl('fb-slip-ev-stake');
  evStakeEl.textContent = `${fmtSignedPct(res.ev)} / ${fmtStake(res.suggestedStake)}`;
  evStakeEl.classList.toggle('pos', res.ev !== null && res.ev > 0);
  evStakeEl.classList.toggle('neg', res.ev !== null && res.ev < 0);
}

function switchFootballMarketTab(tab: FootballMarketTab): void {
  footballMarketTab = tab;
  const map: Array<{ key: FootballMarketTab; id: string }> = [
    { key: 'ft', id: 'fb-mkt-ft' },
    { key: '1h', id: 'fb-mkt-1h' },
    { key: '2h', id: 'fb-mkt-2h' },
    { key: 'htft', id: 'fb-mkt-htft' },
  ];
  for (const m of map) {
    const active = m.key === tab;
    getEl(m.id).classList.toggle('active', active);
    getEl(m.id).setAttribute('aria-selected', String(active));
  }
  renderFootballMarketBoard(lastFootballLambdas.lambdaHome, lastFootballLambdas.lambdaAway);
}

async function runGlobalFootballSearch(query: string): Promise<void> {
  const wrap = getEl('fb-global-search-results');
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    wrap.classList.add('hidden');
    wrap.innerHTML = '';
    return;
  }

  wrap.classList.remove('hidden');
  wrap.innerHTML = '<span class="match-empty">Searching all 28 football leagues...</span>';

  try {
    const res = await fetch(`/api/football/search?q=${encodeURIComponent(trimmed)}`);
    const payload = (await res.json()) as { teams?: GlobalFootballTeamResult[]; error?: string };
    if (!res.ok || !payload.teams) throw new Error(payload.error || 'Search failed');

    wrap.innerHTML = '';
    if (payload.teams.length === 0) {
      wrap.innerHTML = '<span class="match-empty">No matching teams found across the 28 leagues.</span>';
      return;
    }

    for (const t of payload.teams) {
      const row = document.createElement('div');
      row.className = 'global-team-row';

      const info = document.createElement('div');
      info.innerHTML = `<strong>${t.name}</strong><span class="global-team-meta">${t.leagueName} • ${t.record} • ${t.avgScored} GF / ${t.avgAllowed} GA</span>`;

      const actions = document.createElement('div');
      actions.className = 'global-team-actions';

      const injectFbOption = (selId: string, team: GlobalFootballTeamResult): void => {
        const sel = getSelect(selId);
        if (!Array.from(sel.options).some((o) => o.value === team.id)) {
          const opt = document.createElement('option');
          opt.value = team.id;
          opt.textContent = `${team.name} (${team.record} • ${team.avgScored} GF / ${team.avgAllowed} allowed)`;
          sel.appendChild(opt);
        }
        sel.value = team.id;
        if (liveState.football.data && !liveState.football.data.teams.some((x) => x.id === team.id)) {
          liveState.football.data.teams.push(team);
        }
      };

      const loadModelBtn = document.createElement('button');
      loadModelBtn.type = 'button';
      loadModelBtn.className = 'btn small';
      loadModelBtn.textContent = 'Load Model';
      loadModelBtn.addEventListener('click', () => {
        const pool: LiveMatch[] = [
          ...(liveBoardState.football.mergedMatches ?? []),
          ...(liveState.football.data?.matches ?? []),
        ];
        const tn = t.name.toLowerCase().replace(/[^a-z0-9]/g, '');
        const matched = pool.find((m) => {
          const hn = m.homeTeamName.toLowerCase().replace(/[^a-z0-9]/g, '');
          const an = m.awayTeamName.toLowerCase().replace(/[^a-z0-9]/g, '');
          return (
            m.homeTeamId === t.id ||
            m.awayTeamId === t.id ||
            hn === tn ||
            an === tn ||
            (tn.length >= 4 && (hn.includes(tn) || an.includes(tn)))
          );
        });
        if (matched) {
          selectLiveMatch('football', matched, pool, 'load');
          wrap.classList.add('hidden');
          return;
        }
        injectFbOption('fb-home-team', t);
        getInput('fb-home-scored').value = t.avgScored.toFixed(2);
        getInput('fb-home-conceded').value = t.avgAllowed.toFixed(2);
        getInput('fb-league-avg').value = t.leagueAvgScored.toFixed(2);
        getEl('fb-live-status').textContent = `Loaded: ${t.name} (${t.leagueName})`;
        updateFootball();
        wrap.classList.add('hidden');
        getEl('fb-expected-goals').scrollIntoView({ behavior: 'smooth', block: 'center' });
      });

      const homeBtn = document.createElement('button');
      homeBtn.type = 'button';
      homeBtn.className = 'btn secondary small';
      homeBtn.textContent = 'Set Home';
      homeBtn.addEventListener('click', () => {
        injectFbOption('fb-home-team', t);
        getInput('fb-home-scored').value = t.avgScored.toFixed(2);
        getInput('fb-home-conceded').value = t.avgAllowed.toFixed(2);
        getInput('fb-league-avg').value = t.leagueAvgScored.toFixed(2);
        getEl('fb-live-status').textContent = `Home: ${t.name} (${t.leagueName})`;
        updateFootball();
      });

      const awayBtn = document.createElement('button');
      awayBtn.type = 'button';
      awayBtn.className = 'btn ghost small';
      awayBtn.textContent = 'Set Away';
      awayBtn.addEventListener('click', () => {
        injectFbOption('fb-away-team', t);
        getInput('fb-away-scored').value = t.avgScored.toFixed(2);
        getInput('fb-away-conceded').value = t.avgAllowed.toFixed(2);
        getEl('fb-live-status').textContent = `Away: ${t.name} (${t.leagueName})`;
        updateFootball();
      });

      actions.appendChild(loadModelBtn);
      actions.appendChild(homeBtn);
      actions.appendChild(awayBtn);
      row.appendChild(info);
      row.appendChild(actions);
      wrap.appendChild(row);
    }
  } catch (err) {
    wrap.innerHTML = `<span class="match-empty">Global search unavailable (${err instanceof Error ? err.message : 'error'}).</span>`;
  }
}

function setBasketballLiveMode(live: boolean): void {
  basketballLiveMode = live;
  getEl('bb-mode-live').classList.toggle('active', live);
  getEl('bb-mode-live').setAttribute('aria-pressed', String(live));
  getEl('bb-mode-pre').classList.toggle('active', !live);
  getEl('bb-mode-pre').setAttribute('aria-pressed', String(!live));
  getEl('bb-live-inputs').classList.toggle('hidden', !live);
}

function getBasketballTeamNames(): { homeName: string; awayName: string } {
  if (selectedBasketballMatch) {
    return {
      homeName: selectedBasketballMatch.homeTeamName,
      awayName: selectedBasketballMatch.awayTeamName,
    };
  }
  const homeSel = getSelect('bb-home-team');
  const awaySel = getSelect('bb-away-team');
  const homeOpt = homeSel.options[homeSel.selectedIndex]?.textContent?.trim() ?? '';
  const awayOpt = awaySel.options[awaySel.selectedIndex]?.textContent?.trim() ?? '';
  const clean = (txt: string, fallback: string): string => {
    if (!txt || txt.startsWith('Select ')) return fallback;
    return txt.split(' (')[0].trim() || fallback;
  };
  return {
    homeName: clean(homeOpt, 'Home'),
    awayName: clean(awayOpt, 'Away'),
  };
}

function setBasketballAutoRefresh(enabled: boolean): void {
  const bbAutoBtn = getEl('bb-auto-refresh');
  if (basketballAutoRefreshTimer !== null) {
    window.clearInterval(basketballAutoRefreshTimer);
    basketballAutoRefreshTimer = null;
  }
  if (enabled) {
    bbAutoBtn.classList.add('active');
    bbAutoBtn.setAttribute('aria-pressed', 'true');
    bbAutoBtn.textContent = 'Live Auto-Update 15s: ON';
    basketballAutoRefreshTimer = window.setInterval(() => {
      if (activeTab === 'basketball') {
        void loadLiveLeague('basketball', true);
      }
    }, 15_000);
  } else {
    bbAutoBtn.classList.remove('active');
    bbAutoBtn.setAttribute('aria-pressed', 'false');
    bbAutoBtn.textContent = 'Live Auto-Update 15s: OFF';
  }
}

function syncBasketballLiveMatch(match: LiveMatch | null, league: string): void {
  selectedBasketballMatch = match;
  if (match && match.state === 'in') {
    const parsed = parseBasketballRemainingMinutes(match.statusText, 'in', league);
    const homePts = Number.parseInt(match.homeScore, 10);
    const awayPts = Number.parseInt(match.awayScore, 10);
    getInput('bb-live-home-score').value = Number.isFinite(homePts) ? String(homePts) : '0';
    getInput('bb-live-away-score').value = Number.isFinite(awayPts) ? String(awayPts) : '0';
    getInput('bb-live-rem-min').value = parsed.remainingMinutes.toFixed(1);
    setBasketballLiveMode(true);
    if (basketballAutoRefreshTimer === null) {
      setBasketballAutoRefresh(true);
    }
  } else {
    setBasketballLiveMode(false);
  }
}

function renderBasketballHandicapBoard(model: LiveBasketballModelResult): void {
  const board = getEl('bb-handicap-board');
  const currentSpread = readNum('bb-spread-line');
  const currentTotal = readNum('bb-total-line');
  const { homeName, awayName } = getBasketballTeamNames();
  board.innerHTML = '';

  const hcSection = document.createElement('div');
  hcSection.className = 'bb-hc-section';

  const hcTitle = document.createElement('div');
  hcTitle.className = 'mkt-group-title';
  hcTitle.textContent = model.isLive
    ? `Live Points Handicap (${model.remainingMinutes.toFixed(1)}m left • Click any line to evaluate)`
    : 'Points Handicap (Click any line to evaluate)';
  hcSection.appendChild(hcTitle);

  const teamHeaders = document.createElement('div');
  teamHeaders.className = 'bb-hc-team-headers';
  teamHeaders.innerHTML = `
    <span class="bb-hc-team-label">${escEnrichedHtml(homeName)}</span>
    <span class="bb-hc-team-label">${escEnrichedHtml(awayName)}</span>
  `;
  hcSection.appendChild(teamHeaders);

  const hcRows = document.createElement('div');
  hcRows.className = 'bb-hc-rows';
  for (const row of model.handicapLadder) {
    const rowEl = document.createElement('div');
    rowEl.className = 'bb-hc-row';

    const lineMatches = currentSpread !== null && Math.abs(currentSpread - row.homeLine) < 0.01;
    const isHomeSelected = lineMatches && selectedBbHandicapSide === 'home';
    const isAwaySelected = lineMatches && selectedBbHandicapSide === 'away';
    const homeSign = row.homeLine > 0 ? '+' : '';
    const awayLine = -row.homeLine;
    const awaySign = awayLine > 0 ? '+' : '';

    const homeBtn = document.createElement('button');
    homeBtn.type = 'button';
    homeBtn.className = `bb-hc-pill${isHomeSelected ? ' selected' : ''}`;
    homeBtn.innerHTML = `
      <span class="bb-hc-line">(${homeSign}${row.homeLine.toFixed(1)})</span>
      <span class="bb-hc-right">
        <span class="bb-hc-prob">${fmtPct(row.homeCoverProb)}</span>
        <span class="bb-hc-odds">${fmtOdds(row.homeFairOdds)}</span>
      </span>
    `;
    homeBtn.addEventListener('click', () => {
      selectedBbHandicapSide = 'home';
      getInput('bb-spread-line').value = row.homeLine.toFixed(1);
      updateBasketball();
    });

    const awayBtn = document.createElement('button');
    awayBtn.type = 'button';
    awayBtn.className = `bb-hc-pill${isAwaySelected ? ' selected' : ''}`;
    awayBtn.innerHTML = `
      <span class="bb-hc-line">(${awaySign}${awayLine.toFixed(1)})</span>
      <span class="bb-hc-right">
        <span class="bb-hc-prob">${fmtPct(row.awayCoverProb)}</span>
        <span class="bb-hc-odds">${fmtOdds(row.awayFairOdds)}</span>
      </span>
    `;
    awayBtn.addEventListener('click', () => {
      selectedBbHandicapSide = 'away';
      getInput('bb-spread-line').value = row.homeLine.toFixed(1);
      updateBasketball();
    });

    rowEl.appendChild(homeBtn);
    rowEl.appendChild(awayBtn);
    hcRows.appendChild(rowEl);
  }
  hcSection.appendChild(hcRows);
  board.appendChild(hcSection);

  const totSection = document.createElement('div');
  totSection.className = 'bb-hc-section';
  totSection.style.marginTop = '0.75rem';
  const totTitle = document.createElement('div');
  totTitle.className = 'mkt-group-title';
  totTitle.textContent = model.isLive ? 'Live Total Points (Over / Under)' : 'Total Points (Over / Under)';
  totSection.appendChild(totTitle);

  const totRows = document.createElement('div');
  totRows.className = 'bb-hc-rows';
  for (const row of model.totalLadder) {
    const rowEl = document.createElement('div');
    rowEl.className = 'bb-hc-row';
    const totalMatches = currentTotal !== null && Math.abs(currentTotal - row.line) < 0.01;
    const isOverSelected = totalMatches && selectedBbTotalSide === 'over';
    const isUnderSelected = totalMatches && selectedBbTotalSide === 'under';

    const overBtn = document.createElement('button');
    overBtn.type = 'button';
    overBtn.className = `bb-hc-pill${isOverSelected ? ' selected' : ''}`;
    overBtn.innerHTML = `
      <span class="bb-hc-line">Over (${row.line.toFixed(1)})</span>
      <span class="bb-hc-right">
        <span class="bb-hc-prob">${fmtPct(row.overProb)}</span>
        <span class="bb-hc-odds">${fmtOdds(row.overFairOdds)}</span>
      </span>
    `;
    overBtn.addEventListener('click', () => {
      selectedBbTotalSide = 'over';
      getInput('bb-total-line').value = row.line.toFixed(1);
      updateBasketball();
    });

    const underBtn = document.createElement('button');
    underBtn.type = 'button';
    underBtn.className = `bb-hc-pill${isUnderSelected ? ' selected' : ''}`;
    underBtn.innerHTML = `
      <span class="bb-hc-line">Under (${row.line.toFixed(1)})</span>
      <span class="bb-hc-right">
        <span class="bb-hc-prob">${fmtPct(row.underProb)}</span>
        <span class="bb-hc-odds">${fmtOdds(row.underFairOdds)}</span>
      </span>
    `;
    underBtn.addEventListener('click', () => {
      selectedBbTotalSide = 'under';
      getInput('bb-total-line').value = row.line.toFixed(1);
      updateBasketball();
    });

    rowEl.appendChild(overBtn);
    rowEl.appendChild(underBtn);
    totRows.appendChild(rowEl);
  }
  totSection.appendChild(totRows);
  board.appendChild(totSection);
}

function updateBasketball(): void {
  const errorEl = getEl('bb-error');
  errorEl.classList.add('hidden');
  errorEl.textContent = '';

  const homeScored = readNum('bb-home-scored');
  const homeAllowed = readNum('bb-home-allowed');
  const awayScored = readNum('bb-away-scored');
  const awayAllowed = readNum('bb-away-allowed');
  const hca = readNum('bb-hca') ?? 0;
  const marginStd = readNum('bb-margin-std');
  const totalStd = readNum('bb-total-std');
  const spreadLine = readNum('bb-spread-line') ?? 0;
  const totalLine = readNum('bb-total-line') ?? 220.5;

  if (
    homeScored === null ||
    homeAllowed === null ||
    awayScored === null ||
    awayAllowed === null ||
    marginStd === null ||
    totalStd === null ||
    marginStd <= 0 ||
    totalStd <= 0
  ) {
    errorEl.textContent = 'Enter valid team scoring/allowed averages and positive standard deviations.';
    errorEl.classList.remove('hidden');
    return;
  }

  const league = getSelect('bb-league').value;
  const totalMinutes = league === 'nba' || league === 'nba-development' || league === 'pba' ? 48 : 40;
  const liveHomeScore = readNum('bb-live-home-score') ?? 0;
  const liveAwayScore = readNum('bb-live-away-score') ?? 0;
  const remMin = readNum('bb-live-rem-min') ?? totalMinutes;

  const model = computeLiveBasketballModel({
    homeScored,
    homeAllowed,
    awayScored,
    awayAllowed,
    homeCourtAdvantage: hca,
    marginStdDev: marginStd,
    totalStdDev: totalStd,
    homeSpreadLine: spreadLine,
    totalPointsLine: totalLine,
    currentHomeScore: liveHomeScore,
    currentAwayScore: liveAwayScore,
    remainingMinutes: basketballLiveMode ? remMin : totalMinutes,
    totalMinutes,
    isLive: basketballLiveMode,
  });

  const { bankroll, kellyMultiplier } = getBankrollSettings();

  const { homeName, awayName } = getBasketballTeamNames();
  const livePrefix = model.isLive ? 'Live ' : '';

  const moneyline = evaluateMarketGroup(
    [
      { label: `${livePrefix}${homeName} (ML)`, modelProb: model.homeWin, odds: readNum('bb-odds-home') },
      { label: `${livePrefix}${awayName} (ML)`, modelProb: model.awayWin, odds: readNum('bb-odds-away') },
    ],
    bankroll,
    kellyMultiplier,
  );

  const spreadLabelHome = spreadLine >= 0 ? `+${spreadLine}` : `${spreadLine}`;
  const spreadLabelAway = -spreadLine >= 0 ? `+${-spreadLine}` : `${-spreadLine}`;

  const spread = evaluateMarketGroup(
    [
      { label: `${livePrefix}${homeName} (${spreadLabelHome})`, modelProb: model.homeSpreadCover, odds: readNum('bb-odds-spread-home') },
      { label: `${livePrefix}${awayName} (${spreadLabelAway})`, modelProb: model.awaySpreadCover, odds: readNum('bb-odds-spread-away') },
    ],
    bankroll,
    kellyMultiplier,
  );

  const total = evaluateMarketGroup(
    [
      { label: `${model.isLive ? 'Live ' : ''}Over ${totalLine}`, modelProb: model.overTotal, odds: readNum('bb-odds-over') },
      { label: `${model.isLive ? 'Live ' : ''}Under ${totalLine}`, modelProb: model.underTotal, odds: readNum('bb-odds-under') },
    ],
    bankroll,
    kellyMultiplier,
  );

  getEl('bb-proj-score').textContent = `${model.expectedHomePoints.toFixed(1)} – ${model.expectedAwayPoints.toFixed(1)}`;
  const marginSign = model.expectedMargin > 0 ? '+' : '';
  getEl('bb-proj-margin').textContent = `Home ${marginSign}${model.expectedMargin.toFixed(1)} pts`;
  getEl('bb-proj-total').textContent = `${model.expectedTotal.toFixed(1)} pts`;
  getEl('bb-overround').textContent =
    moneyline.overround !== null ? `ML Margin: ${(moneyline.overround * 100).toFixed(2)}%` : 'ML Margin: —';

  getEl('bb-live-std-badge').textContent = model.isLive
    ? `LIVE • ${model.remainingMinutes.toFixed(1)}m left • σ=${model.liveMarginStd.toFixed(1)}`
    : 'Pre-Game';

  const bannerEl = getEl('bb-live-match-banner');
  const scorePill = getEl('bb-banner-score');
  const clockEl = getEl('bb-banner-clock');
  if (selectedBasketballMatch) {
    getEl('bb-banner-teams').textContent = `${selectedBasketballMatch.awayTeamName} @ ${selectedBasketballMatch.homeTeamName}`;
    if (selectedBasketballMatch.state !== 'pre' || model.isLive) {
      scorePill.textContent = model.isLive
        ? `${liveHomeScore} – ${liveAwayScore} (H–A)`
        : `${selectedBasketballMatch.homeScore} – ${selectedBasketballMatch.awayScore}`;
      scorePill.classList.remove('hidden');
    } else {
      scorePill.classList.add('hidden');
    }
    clockEl.textContent =
      selectedBasketballMatch.state === 'in'
        ? `LIVE • ${selectedBasketballMatch.statusText}`
        : selectedBasketballMatch.statusText;
    clockEl.classList.toggle('live', selectedBasketballMatch.state === 'in' || model.isLive);
    bannerEl.classList.remove('hidden');
  } else if (model.isLive) {
    getEl('bb-banner-teams').textContent = 'Live In-Play Handicap Mode';
    scorePill.textContent = `${liveHomeScore} – ${liveAwayScore} (H–A)`;
    scorePill.classList.remove('hidden');
    clockEl.textContent = `LIVE • ${model.remainingMinutes.toFixed(1)} min remaining`;
    clockEl.classList.add('live');
    bannerEl.classList.remove('hidden');
  } else {
    bannerEl.classList.add('hidden');
  }

  renderBasketballHandicapBoard(model);
  lastBasketballModel = model;

  // Keep 1-click Advance Pick button labels synced with current team names & lines
  getEl('btn-bb-pick-home-ml').textContent = `+ ${homeName} ML`;
  getEl('btn-bb-pick-away-ml').textContent = `+ ${awayName} ML`;
  getEl('btn-bb-pick-home-sp').textContent = `+ ${homeName} (${spreadLabelHome})`;
  getEl('btn-bb-pick-away-sp').textContent = `+ ${awayName} (${spreadLabelAway})`;
  getEl('btn-bb-pick-over').textContent = `+ Over ${totalLine}`;
  getEl('btn-bb-pick-under').textContent = `+ Under ${totalLine}`;

  renderRows(getEl('bb-table-body'), [...moneyline.rows, ...spread.rows, ...total.rows]);
  renderBasketballAdvancePicks();
}

function loadSavedBasketballAdvancePicks(): void {
  try {
    const raw = window.localStorage.getItem(BB_ADVANCE_PICKS_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      bbAdvancePicks = parsed.filter(
        (p): p is BasketballAdvancePick =>
          Boolean(p && typeof p === 'object' && typeof (p as BasketballAdvancePick).pickLabel === 'string'),
      );
    }
  } catch {
    bbAdvancePicks = [];
  }
}

function saveBasketballAdvancePicks(): void {
  try {
    window.localStorage.setItem(BB_ADVANCE_PICKS_KEY, JSON.stringify(bbAdvancePicks));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function renderBasketballQuickTeams(teams: LiveTeamStats[]): void {
  const wrap = getEl('bb-quick-teams-wrap');
  const container = getEl('bb-quick-teams');
  const hint = getEl('bb-quick-teams-hint');
  if (teams.length === 0) {
    wrap.classList.add('hidden');
    container.innerHTML = '';
    return;
  }

  wrap.classList.remove('hidden');
  const homeId = getSelect('bb-home-team').value;
  const awayId = getSelect('bb-away-team').value;
  hint.textContent =
    bbQuickPickNextSide === 'home'
      ? 'Advance Matchup Picker — click any team to set HOME (green), then click another for AWAY (amber):'
      : 'Advance Matchup Picker — now click a second team to set AWAY (amber):';

  container.innerHTML = '';
  for (const t of teams) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bb-team-chip';
    let tag = '';
    if (t.id === homeId) {
      btn.classList.add('is-home');
      tag = ' • HOME';
    } else if (t.id === awayId) {
      btn.classList.add('is-away');
      tag = ' • AWAY';
    }
    btn.textContent = `${t.shortName || t.name}${tag}`;
    btn.title = `${t.name} (${t.avgScored} PPG / ${t.avgAllowed} allowed)`;
    btn.addEventListener('click', () => {
      if (bbQuickPickNextSide === 'home') {
        getSelect('bb-home-team').value = t.id;
        autoPairBasketballOpponent('home');
        bbQuickPickNextSide = 'away';
      } else {
        if (getSelect('bb-home-team').value === t.id) {
          bbQuickPickNextSide = 'away';
          return;
        }
        getSelect('bb-away-team').value = t.id;
        autoPairBasketballOpponent('away');
        bbQuickPickNextSide = 'home';
      }
      renderBasketballQuickTeams(teams);
    });
    container.appendChild(btn);
  }
}

function addBasketballAdvancePick(kind: 'home_ml' | 'away_ml' | 'home_sp' | 'away_sp' | 'over' | 'under'): void {
  if (!lastBasketballModel) return;
  const league = getSelect('bb-league').value.toUpperCase();
  const { homeName, awayName } = getBasketballTeamNames();
  const spreadLine = readNum('bb-spread-line') ?? 0;
  const totalLine = readNum('bb-total-line') ?? 220.5;
  const spreadLabelHome = spreadLine >= 0 ? `+${spreadLine}` : `${spreadLine}`;
  const spreadLabelAway = -spreadLine >= 0 ? `+${-spreadLine}` : `${-spreadLine}`;

  let pickLabel = '';
  let modelProb = 0.5;
  let bookOdds: number | null = null;

  if (kind === 'home_ml') {
    pickLabel = `${homeName} ML`;
    modelProb = lastBasketballModel.homeWin;
    bookOdds = readNum('bb-odds-home');
  } else if (kind === 'away_ml') {
    pickLabel = `${awayName} ML`;
    modelProb = lastBasketballModel.awayWin;
    bookOdds = readNum('bb-odds-away');
  } else if (kind === 'home_sp') {
    pickLabel = `${homeName} (${spreadLabelHome})`;
    modelProb = lastBasketballModel.homeSpreadCover;
    bookOdds = readNum('bb-odds-spread-home');
  } else if (kind === 'away_sp') {
    pickLabel = `${awayName} (${spreadLabelAway})`;
    modelProb = lastBasketballModel.awaySpreadCover;
    bookOdds = readNum('bb-odds-spread-away');
  } else if (kind === 'over') {
    pickLabel = `Over ${totalLine} Pts`;
    modelProb = lastBasketballModel.overTotal;
    bookOdds = readNum('bb-odds-over');
  } else {
    pickLabel = `Under ${totalLine} Pts`;
    modelProb = lastBasketballModel.underTotal;
    bookOdds = readNum('bb-odds-under');
  }

  const matchup = `${homeName} vs ${awayName}`;
  const dedupIdx = bbAdvancePicks.findIndex((p) => p.league === league && p.matchup === matchup && p.pickLabel === pickLabel);
  const entry: BasketballAdvancePick = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    league,
    matchup,
    pickLabel,
    modelProb,
    bookOdds: bookOdds !== null && bookOdds > 1.01 ? bookOdds : null,
    createdAt: new Date().toISOString(),
  };
  if (dedupIdx >= 0) {
    bbAdvancePicks[dedupIdx] = entry;
  } else {
    bbAdvancePicks.push(entry);
  }
  saveBasketballAdvancePicks();
  renderBasketballAdvancePicks();
}

function renderBasketballAdvancePicks(): void {
  const listEl = getEl('bb-advance-picks-list');
  listEl.innerHTML = '';

  if (bbAdvancePicks.length === 0) {
    listEl.innerHTML =
      '<span class="match-empty">No advance picks saved yet — pick any league (e.g. KBL, PBA, NBA), select 2 teams, and click a "+ Pick" button above.</span>';
    getEl('bb-slip-prob').textContent = '—';
    getEl('bb-slip-odds').textContent = '—';
    getEl('bb-slip-ev').textContent = '—';
    return;
  }

  let combinedProb = 1;
  let combinedOdds = 1;
  let allHaveOdds = true;

  for (const p of bbAdvancePicks) {
    combinedProb *= Math.max(0.001, Math.min(0.999, p.modelProb));
    if (p.bookOdds && p.bookOdds > 1.01) {
      combinedOdds *= p.bookOdds;
    } else {
      allHaveOdds = false;
    }
    const fair = p.modelProb > 0.001 ? 1 / p.modelProb : null;

    const row = document.createElement('div');
    row.className = 'builder-leg-item';
    row.innerHTML = `
      <div>
        <strong>[${escEnrichedHtml(p.league)}] ${escEnrichedHtml(p.pickLabel)}</strong>
        <span class="leg-meta">${escEnrichedHtml(p.matchup)} • Model ${fmtPct(p.modelProb)} (Fair ${fmtOdds(fair)})${p.bookOdds ? ` • Odds ${p.bookOdds.toFixed(2)}` : ''}</span>
      </div>
    `;
    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.className = 'btn ghost small';
    rmBtn.textContent = 'Remove';
    rmBtn.addEventListener('click', () => {
      bbAdvancePicks = bbAdvancePicks.filter((x) => x.id !== p.id);
      saveBasketballAdvancePicks();
      renderBasketballAdvancePicks();
    });
    row.appendChild(rmBtn);
    listEl.appendChild(row);
  }

  const fairCombined = combinedProb > 0.0001 ? 1 / combinedProb : null;
  getEl('bb-slip-prob').textContent = `${fmtPct(combinedProb)} (${bbAdvancePicks.length} ${bbAdvancePicks.length === 1 ? 'pick' : 'picks'})`;
  getEl('bb-slip-odds').textContent = allHaveOdds
    ? `${fmtOdds(fairCombined)} / ${combinedOdds.toFixed(2)}`
    : `${fmtOdds(fairCombined)} / —`;

  const evEl = getEl('bb-slip-ev');
  if (allHaveOdds) {
    const ev = combinedProb * combinedOdds - 1;
    const { bankroll, kellyMultiplier } = getBankrollSettings();
    const b = combinedOdds - 1;
    const fullKelly = b > 0 ? Math.max(0, (b * combinedProb - (1 - combinedProb)) / b) : 0;
    const stake = bankroll > 0 ? Math.min(1, fullKelly * kellyMultiplier) * bankroll : 0;
    evEl.textContent = `${fmtSignedPct(ev)} / ${fmtStake(stake)}`;
    evEl.classList.toggle('pos', ev > 0);
    evEl.classList.toggle('neg', ev < 0);
  } else {
    evEl.textContent = '—';
    evEl.classList.remove('pos', 'neg');
  }
}

function setTableTennisLiveMode(live: boolean): void {
  ttLiveMode = live;
  getEl('tt-mode-live').classList.toggle('active', live);
  getEl('tt-mode-live').setAttribute('aria-pressed', String(live));
  getEl('tt-mode-pre').classList.toggle('active', !live);
  getEl('tt-mode-pre').setAttribute('aria-pressed', String(!live));
  getEl('tt-live-inputs').classList.toggle('hidden', !live);
}

function setTableTennisAutoRefresh(enabled: boolean): void {
  const btn = getEl('tt-auto-refresh');
  if (ttAutoRefreshTimer !== null) {
    window.clearInterval(ttAutoRefreshTimer);
    ttAutoRefreshTimer = null;
  }
  if (enabled) {
    btn.classList.add('active');
    btn.setAttribute('aria-pressed', 'true');
    btn.textContent = 'Live Auto-Update 15s: ON';
    ttAutoRefreshTimer = window.setInterval(() => {
      if (activeTab === 'table-tennis') {
        void loadTableTennisFeed(true);
      }
    }, 15_000);
  } else {
    btn.classList.remove('active');
    btn.setAttribute('aria-pressed', 'false');
    btn.textContent = 'Live Auto-Update 15s: OFF';
  }
}

function applyTableTennisMatch(m: TableTennisMatch): void {
  selectedTtMatch = m;
  getInput('tt-p1-name').value = m.player1;
  getInput('tt-p2-name').value = m.player2;
  getSelect('tt-best-of').value = String(m.bestOf);

  if (m.odds.p1Win) getInput('tt-odds-p1').value = m.odds.p1Win.toFixed(2);
  if (m.odds.p2Win) getInput('tt-odds-p2').value = m.odds.p2Win.toFixed(2);
  if (ttMarketScope === 'match') {
    if (m.odds.handicapLine !== null) getInput('tt-pts-hc-line').value = String(m.odds.handicapLine);
    if (m.odds.totalLine !== null) getInput('tt-total-line').value = String(m.odds.totalLine);
  }
  if (m.odds.p1HandicapOdds) getInput('tt-odds-pts-p1').value = m.odds.p1HandicapOdds.toFixed(2);
  if (m.odds.p2HandicapOdds) getInput('tt-odds-pts-p2').value = m.odds.p2HandicapOdds.toFixed(2);
  if (m.odds.overOdds) getInput('tt-odds-over').value = m.odds.overOdds.toFixed(2);
  if (m.odds.underOdds) getInput('tt-odds-under').value = m.odds.underOdds.toFixed(2);

  // Calibrate baseline ELO from pre-match/live odds if available so model aligns sensibly
  if (m.odds.p1Win && m.odds.p2Win && m.state === 'pre') {
    const imp1 = 1 / m.odds.p1Win;
    const imp2 = 1 / m.odds.p2Win;
    const fairP1 = imp1 / (imp1 + imp2);
    const impliedDiff = Math.round(Math.log10(fairP1 / Math.max(0.05, 1 - fairP1)) * 420);
    getInput('tt-p1-elo').value = String(Math.max(300, Math.min(2500, 650 + Math.round(impliedDiff / 2))));
    getInput('tt-p2-elo').value = String(Math.max(300, Math.min(2500, 650 - Math.round(impliedDiff / 2))));
  }

  if (m.state === 'live') {
    getInput('tt-live-s1').value = String(m.setsP1);
    getInput('tt-live-s2').value = String(m.setsP2);
    getInput('tt-live-p1').value = String(m.currentSetP1);
    getInput('tt-live-p2').value = String(m.currentSetP2);
    setTableTennisLiveMode(true);
    if (ttAutoRefreshTimer === null) {
      setTableTennisAutoRefresh(true);
    }
  } else {
    setTableTennisLiveMode(false);
  }
  renderTableTennisMatches();
  updateTableTennis();
}

function matchesTtLeagueFilter(leagueName: string): boolean {
  if (ttLeagueFilter === 'all') return true;
  const lg = leagueName.toLowerCase();
  if (ttLeagueFilter === 'high-stability') {
    return (
      lg.includes('wtt') ||
      lg.includes('star contender') ||
      lg.includes('champions') ||
      lg.includes('liga pro') ||
      lg.includes('czech')
    );
  }
  if (ttLeagueFilter === 'tt-cup') return lg.includes('tt cup') || lg.includes('tt-cup');
  if (ttLeagueFilter === 'liga-pro') return lg.includes('liga pro') || lg.includes('czech');
  if (ttLeagueFilter === 'setka') return lg.includes('setka');
  if (ttLeagueFilter === 'tt-elite') return lg.includes('elite');
  if (ttLeagueFilter === 'wtt') return lg.includes('wtt') || lg.includes('star contender') || lg.includes('champions');
  return true;
}

function playTtFarmPing(): void {
  if (!ttFarmPingEnabled) return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.11);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.23);
  } catch {
    // Ignore autoplay/browser audio restrictions
  }
}

function detectTableTennisMomentumAlerts(matches: TableTennisMatch[]): void {
  for (const m of matches) {
    if (m.state !== 'live') continue;
    const prev = ttPrevMatchSnapshots.get(m.id);
    if (prev && prev.setsP1 === m.setsP1 && prev.setsP2 === m.setsP2) {
      const d1 = m.currentSetP1 - prev.p1;
      const d2 = m.currentSetP2 - prev.p2;
      const net = d1 - d2;
      const oddsBarelyMoved =
        prev.p1Win !== null &&
        m.odds.p1Win !== null &&
        Math.abs(m.odds.p1Win - prev.p1Win) < 0.03;

      if (d1 >= 3 && d2 === 0) {
        ttMomentumAlerts.set(m.id, oddsBarelyMoved ? `⚡ P1 ${d1}–0 RUN • LAG +EV` : `⚡ P1 ${d1}–0 RUN`);
      } else if (d2 >= 3 && d1 === 0) {
        ttMomentumAlerts.set(m.id, oddsBarelyMoved ? `⚡ P2 ${d2}–0 RUN • LAG +EV` : `⚡ P2 ${d2}–0 RUN`);
      } else if (Math.abs(net) >= 2 && oddsBarelyMoved) {
        ttMomentumAlerts.set(m.id, `⚡ ${net > 0 ? 'P1' : 'P2'} SURGE • STALE LINE`);
      }
    }
    ttPrevMatchSnapshots.set(m.id, {
      setsP1: m.setsP1,
      setsP2: m.setsP2,
      p1: m.currentSetP1,
      p2: m.currentSetP2,
      p1Win: m.odds.p1Win,
      p2Win: m.odds.p2Win,
      totalLine: m.odds.totalLine,
    });
  }
}

function loadTtFarmLadder(): void {
  try {
    const raw = window.localStorage.getItem(TT_LADDER_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<TtFarmLadderState>;
    ttLadderState = { ...ttLadderState, ...parsed };
  } catch {
    // Ignore storage errors
  }
}

function saveTtFarmLadder(): void {
  try {
    window.localStorage.setItem(TT_LADDER_STORAGE_KEY, JSON.stringify(ttLadderState));
  } catch {
    // Ignore storage errors
  }
}

function loadTtFarmJournal(): void {
  try {
    const raw = window.localStorage.getItem(TT_JOURNAL_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) ttFarmJournal = parsed as TtFarmJournalEntry[];
  } catch {
    ttFarmJournal = [];
  }
}

function saveTtFarmJournal(): void {
  try {
    window.localStorage.setItem(TT_JOURNAL_STORAGE_KEY, JSON.stringify(ttFarmJournal.slice(0, 120)));
  } catch {
    // Ignore storage errors
  }
}

function logTtFarmPick(p: TableTennisSet2FarmPick, result: 'won' | 'lost'): void {
  const stake = Math.max(10, ttLadderState.baseStake);
  const odds = Math.max(1.05, p.targetMinOdds || p.fairOdds || 1.3);
  const pnl = result === 'won' ? stake * (odds - 1) : -stake;
  ttFarmJournal.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ts: new Date().toISOString(),
    league: p.league,
    strategy: p.momentumTag || p.strategyTag,
    tier: p.tier,
    pickLabel: `${p.player1} vs ${p.player2} • ${p.pickLabel}`,
    odds,
    stake,
    result,
    pnl,
  });
  saveTtFarmJournal();
  renderTtFarmJournal();
}

function renderTtFarmJournal(): void {
  const sumEl = document.getElementById('tt-journal-summary');
  const bdEl = document.getElementById('tt-journal-breakdown');
  const listEl = document.getElementById('tt-journal-list');
  if (!sumEl || !bdEl || !listEl) return;

  const total = ttFarmJournal.length;
  const wins = ttFarmJournal.filter((e) => e.result === 'won').length;
  const totalStaked = ttFarmJournal.reduce((a, e) => a + e.stake, 0);
  const totalPnl = ttFarmJournal.reduce((a, e) => a + e.pnl, 0);
  const wr = total > 0 ? (wins / total) * 100 : 0;
  const roi = totalStaked > 0 ? (totalPnl / totalStaked) * 100 : 0;
  const pnlSign = totalPnl >= 0 ? '+' : '';

  sumEl.textContent =
    total > 0
      ? `${total} picks (${wins}W–${total - wins}L) • ${wr.toFixed(0)}% WR • ROI ${roi >= 0 ? '+' : ''}${roi.toFixed(1)}% • ${pnlSign}₱${Math.round(totalPnl).toLocaleString()}`
      : '0 picks logged • Click ✓ Won / ✕ Lost on any Farmville card';

  bdEl.innerHTML = '';
  if (total > 0) {
    const byGroup = new Map<string, { w: number; n: number; pnl: number }>();
    for (const e of ttFarmJournal) {
      for (const key of [e.league, e.strategy]) {
        const cur = byGroup.get(key) ?? { w: 0, n: 0, pnl: 0 };
        cur.n += 1;
        if (e.result === 'won') cur.w += 1;
        cur.pnl += e.pnl;
        byGroup.set(key, cur);
      }
    }
    const sorted = Array.from(byGroup.entries()).sort((a, b) => b[1].n - a[1].n).slice(0, 8);
    for (const [label, st] of sorted) {
      const chip = document.createElement('span');
      chip.className = `tt-journal-chip${st.pnl > 0 ? ' pos' : st.pnl < 0 ? ' neg' : ''}`;
      chip.textContent = `${label}: ${st.w}/${st.n} (${st.pnl >= 0 ? '+' : ''}₱${Math.round(st.pnl)})`;
      bdEl.appendChild(chip);
    }
  }

  listEl.innerHTML = '';
  if (total === 0) {
    listEl.innerHTML = '<span class="match-empty">No Farmville picks logged yet.</span>';
    return;
  }
  for (const e of ttFarmJournal.slice(0, 12)) {
    const row = document.createElement('div');
    row.className = `tt-journal-row ${e.result === 'won' ? 'is-won' : 'is-lost'}`;
    const pnlTxt = `${e.pnl >= 0 ? '+' : ''}₱${Math.round(e.pnl)}`;
    row.innerHTML = `<span><strong>${e.result === 'won' ? '✓' : '✕'}</strong> ${e.pickLabel} <span class="muted-text">(${e.league} • @${e.odds.toFixed(2)})</span></span><strong class="${e.pnl >= 0 ? 'pos' : 'neg'}">${pnlTxt}</strong>`;
    listEl.appendChild(row);
  }
}

function getTopSafeNonVolatileFarmPicks(maxLegs: number): TableTennisSet2FarmPick[] {
  const rankCircuit = (c?: TableTennisSet2FarmPick['circuitTier']): number =>
    c === 'HIGH' ? 0 : c === 'MED' ? 1 : 2;
  const pool = (ttLiveData?.set2FarmPicks ?? [])
    .filter(
      (p) =>
        p.tier === 'safe' &&
        p.circuitTier !== 'VOLATILE' &&
        p.modelProb >= 0.76 &&
        matchesTtLeagueFilter(p.league) &&
        (!ttFarmStrictFilter || (!p.isCoinFlip && !p.isTiltRisk)),
    )
    .sort((a, b) => {
      // Strictly prioritize LIVE-VERIFIED (proven live table action) picks first
      const aLv = a.liveVerified ? 0 : 1;
      const bLv = b.liveVerified ? 0 : 1;
      if (aLv !== bLv) return aLv - bLv;
      const cr = rankCircuit(a.circuitTier) - rankCircuit(b.circuitTier);
      if (cr !== 0) return cr;
      const aEv = a.isPlusEvNow ? 0 : 1;
      const bEv = b.isPlusEvNow ? 0 : 1;
      if (aEv !== bEv) return aEv - bEv;
      return b.modelProb - a.modelProb;
    });
  const chosen: TableTennisSet2FarmPick[] = [];
  const usedMatches = new Set<string>();
  for (const p of pool) {
    if (usedMatches.has(p.matchId)) continue;
    usedMatches.add(p.matchId);
    chosen.push(p);
    if (chosen.length >= maxLegs) break;
  }
  return chosen;
}

function loadBestSafeFarmPicks(maxLegs: number): void {
  if (ttLadderState.lossesToday >= ttLadderState.stopLossLimit) {
    const guardEl = document.getElementById('tt-ladder-guard-msg');
    if (guardEl) {
      guardEl.textContent = `Stop-loss limit (${ttLadderState.stopLossLimit} losses) reached — take a break or reset the ladder to paper-trade.`;
      guardEl.classList.remove('hidden');
      guardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    return;
  }
  const chosen = getTopSafeNonVolatileFarmPicks(maxLegs);
  if (chosen.length === 0) return;

  ttBuilderLegs = chosen.map((p) => ({
    id: `${Date.now()}-farm${maxLegs}-${p.matchId}`,
    label: `${p.player1} vs ${p.player2} • ${p.pickLabel}`,
    modelProb: p.modelProb,
    singleOdds: p.liveBookOdds && p.liveBookOdds >= p.targetMinOdds ? p.liveBookOdds : p.targetMinOdds,
  }));
  saveTtBuilderLegs();
  const combOdds = ttBuilderLegs.reduce((acc, leg) => acc * (leg.singleOdds || 1), 1);
  getInput('tt-builder-offered-odds').value = combOdds.toFixed(2);
  updateTableTennisBuilder();
  const calcGrid = document.getElementById('tt-calculator-grid');
  if (calcGrid?.classList.contains('hidden')) {
    getSelect('tt-section-select').value = 'all';
    applyTableTennisSectionView('all');
  }
  getEl('tt-builder-legs-list').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function loadBestSafeFarmDouble(): void {
  loadBestSafeFarmPicks(2);
}

function renderTopSafeFarmSpotlight(): void {
  const boxEl = document.getElementById('tt-farm-top-safe-box');
  const metaEl = document.getElementById('tt-farm-top-safe-meta');
  const listEl = document.getElementById('tt-farm-top-safe-list');
  const loadBtn = document.getElementById('tt-farm-top-safe-load') as HTMLButtonElement | null;
  if (!boxEl || !metaEl || !listEl) return;

  const topPicks = getTopSafeNonVolatileFarmPicks(4);
  listEl.innerHTML = '';
  if (topPicks.length === 0) {
    metaEl.textContent = '0 non-volatile safe picks right now';
    if (loadBtn) loadBtn.disabled = true;
    listEl.innerHTML =
      '<span class="match-empty">No HIGH/MED stability 70%+ safe picks right now — click Refresh Farm or switch circuit filter.</span>';
    return;
  }

  const combProb = topPicks.reduce((acc, p) => acc * p.modelProb, 1);
  const combFair = 1 / combProb;
  const combTarget = topPicks.reduce(
    (acc, p) => acc * (p.liveBookOdds && p.liveBookOdds >= p.targetMinOdds ? p.liveBookOdds : p.targetMinOdds),
    1,
  );
  const stopHit = ttLadderState.lossesToday >= ttLadderState.stopLossLimit;
  metaEl.textContent = stopHit
    ? `STOP-LOSS ACTIVE (${ttLadderState.lossesToday}/${ttLadderState.stopLossLimit} losses) — Take a break`
    : `${topPicks.length} legs • Comb Hit ${fmtPct(combProb)} (Singles have lower variance) • Fair ${combFair.toFixed(2)} • Take ≥${combTarget.toFixed(2)}`;
  if (loadBtn) {
    loadBtn.disabled = stopHit;
    loadBtn.textContent = stopHit ? 'Stop-Loss Locked' : `+ Load ${topPicks.length} Picks to Slip`;
  }

  topPicks.forEach((p, idx) => {
    const item = document.createElement('div');
    item.style.cssText =
      'padding:0.55rem 0.65rem; border-radius:8px; background:rgba(16,185,129,0.08); border:1px solid rgba(52,211,153,0.28); display:flex; flex-direction:column; gap:0.25rem;';
    const targetSetNum = p.targetSet ?? 2;
    item.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:0.35rem; font-size:0.74rem;">
        <span style="color:#6ee7b7; font-weight:700;">#${idx + 1} SAFE • ${p.circuitTier || 'HIGH'}${p.liveVerified ? ' • LIVE VERIFIED' : ''}</span>
        <span style="opacity:0.85;">${p.league}</span>
      </div>
      <div style="font-size:0.82rem; font-weight:600;">${p.player1} vs ${p.player2}</div>
      <div style="font-size:0.84rem; color:#f8fafc; font-weight:700;">${p.pickLabel}</div>
      <div style="display:flex; gap:0.5rem; flex-wrap:wrap; font-size:0.75rem;">
        <span class="pos">Hit ${fmtPct(p.modelProb)}</span>
        <span>Fair ${p.fairOdds.toFixed(2)}</span>
        <span class="pos">Take ≥${p.targetMinOdds.toFixed(2)}</span>
        ${p.isPlusEvNow && p.liveBookOdds ? `<span class="pos">1xBet ${p.liveBookOdds.toFixed(2)} (+EV)</span>` : ''}
      </div>
      <div style="display:flex; gap:0.35rem; margin-top:0.2rem;">
        <button type="button" class="btn ghost small top-safe-add-btn">+ Slip</button>
        <button type="button" class="btn secondary small top-safe-load-btn">Load Set ${targetSetNum}</button>
      </div>
    `;
    item.querySelector<HTMLButtonElement>('.top-safe-add-btn')?.addEventListener('click', (ev) => {
      const b = ev.currentTarget as HTMLButtonElement;
      addTableTennisBuilderLeg(`${p.player1} vs ${p.player2} • ${p.pickLabel}`, p.modelProb);
      b.textContent = 'Added ✓';
      setTimeout(() => {
        b.textContent = '+ Slip';
      }, 1100);
    });
    item.querySelector<HTMLButtonElement>('.top-safe-load-btn')?.addEventListener('click', () => {
      const match = ttLiveData?.matches.find((m) => m.id === p.matchId);
      if (match) {
        applyTableTennisMatch(match);
        ttMarketScope = targetSetNum;
        getSelect('tt-strength-mode').value = 'direct';
        getEl('tt-elo-fields').classList.add('hidden');
        getEl('tt-direct-fields').classList.remove('hidden');
        getInput('tt-p1-point-pct').value = (p.p1PointProb * 100).toFixed(1);
        updateTableTennis();
        document.getElementById('tt-handicap-board')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
    listEl.appendChild(item);
  });
}

function renderTtFarmLadder(): void {
  const trackEl = document.getElementById('tt-ladder-track');
  const statusEl = document.getElementById('tt-ladder-status');
  const guardEl = document.getElementById('tt-ladder-guard-msg');
  if (!trackEl || !statusEl || !guardEl) return;

  const base = Math.max(10, ttLadderState.baseStake);
  const odds = Math.max(1.05, ttLadderState.avgOdds);
  const steps = Math.max(2, Math.min(8, Math.round(ttLadderState.targetSteps)));
  const curStep = Math.max(1, Math.min(steps, ttLadderState.currentStep));

  const pnlSign = ttLadderState.sessionPnl >= 0 ? '+' : '';
  statusEl.textContent = `Step ${curStep} / ${steps} • W ${ttLadderState.winsToday} / L ${ttLadderState.lossesToday} • P&L ${pnlSign}₱${Math.round(ttLadderState.sessionPnl).toLocaleString()}`;

  if (ttLadderState.lossesToday >= ttLadderState.stopLossLimit) {
    guardEl.textContent = `Stop-Loss Guard Triggered (${ttLadderState.lossesToday}/${ttLadderState.stopLossLimit} losses) — pause farming or click Reset All to start a fresh session.`;
    guardEl.classList.remove('hidden');
  } else {
    guardEl.classList.add('hidden');
  }

  trackEl.innerHTML = '';
  let stake = base;
  for (let i = 1; i <= steps; i += 1) {
    const payout = stake * odds;
    const div = document.createElement('div');
    div.className = `tt-ladder-step${i === curStep ? ' is-active' : i < curStep ? ' is-done' : ''}`;
    div.innerHTML = `<strong>Step ${i}${i < curStep ? ' ✓' : i === curStep ? ' • NOW' : ''}</strong><div>₱${Math.round(stake).toLocaleString()} → ₱${Math.round(payout).toLocaleString()}</div>`;
    trackEl.appendChild(div);
    stake = payout;
  }
}

function renderTtCrunchScalper(p1PointProb: number, p1Name: string, p2Name: string, p1Pts: number, p2Pts: number, isLive: boolean): void {
  const gridEl = document.getElementById('tt-scalper-grid');
  const badgeEl = document.getElementById('tt-scalper-badge');
  if (!gridEl || !badgeEl) return;

  const isCrunchLive = isLive && Math.max(p1Pts, p2Pts) >= 7 && Math.abs(p1Pts - p2Pts) <= 3;
  const evalP1 = isCrunchLive ? p1Pts : 8;
  const evalP2 = isCrunchLive ? p2Pts : 8;
  const isSetPoint = Math.max(evalP1, evalP2) >= 10 && Math.abs(evalP1 - evalP2) === 1;
  const isDeuce = evalP1 >= 10 && evalP1 === evalP2;

  badgeEl.textContent = isCrunchLive
    ? `${isDeuce ? 'LIVE DEUCE' : isSetPoint ? 'LIVE SET POINT' : 'LIVE CRUNCH'} • ${evalP1}–${evalP2}`
    : `Preview Mode (${evalP1}–${evalP2}) • Click Sim or switch Live`;

  const setModel = computeTableTennisSingleSetMarkets({
    p1PointProb,
    setNumber: 1,
    pointHandicapLine: -1.5,
    totalPointsLine: 20.5,
    isLive: true,
    completedSets: 0,
    currentSetP1Pts: evalP1,
    currentSetP2Pts: evalP2,
  });

  const pills: Array<{ title: string; prob: number; legLabel: string }> = [
    { title: `${p1Name} Set Win`, prob: setModel.p1SetWin, legLabel: `Crunch (${evalP1}–${evalP2}) ${p1Name} Set Win` },
    { title: `${p2Name} Set Win`, prob: setModel.p2SetWin, legLabel: `Crunch (${evalP1}–${evalP2}) ${p2Name} Set Win` },
  ];

  for (const totLine of [20.5, 21.5, 22.5]) {
    const row = setModel.totalPointsLadder.find((r) => Math.abs(r.line - totLine) < 0.01);
    if (!row) continue;
    pills.push({
      title: `Over ${totLine} Pts`,
      prob: row.overProb,
      legLabel: `Crunch (${evalP1}–${evalP2}) Set Over ${totLine}`,
    });
    pills.push({
      title: `Under ${totLine} Pts`,
      prob: row.underProb,
      legLabel: `Crunch (${evalP1}–${evalP2}) Set Under ${totLine}`,
    });
  }

  gridEl.innerHTML = '';
  for (const item of pills) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tt-scalper-pill';
    const fair = item.prob > 0.005 ? (1 / item.prob).toFixed(2) : '—';
    btn.innerHTML = `<strong>${item.title}</strong><span>${fmtPct(item.prob)} • Fair ${fair} • + Slip</span>`;
    btn.addEventListener('click', () => {
      addTableTennisBuilderLeg(item.legLabel, item.prob);
    });
    gridEl.appendChild(btn);
  }
}

function renderTableTennisPicks(): void {
  const listEl = document.getElementById('tt-picks-list');
  const statusEl = document.getElementById('tt-picks-status');
  if (!listEl || !statusEl) return;

  const allPicks: TableTennisBetSuggestion[] = (ttLiveData?.suggestions ?? []).filter((p) =>
    matchesTtLeagueFilter(p.league),
  );
  const evCount = allPicks.filter((p) => p.ev !== null && p.ev > 0).length;
  const liveCount = allPicks.filter((p) => p.state === 'live').length;
  statusEl.textContent =
    allPicks.length > 0
      ? `${allPicks.length} scanned • ${evCount} +EV • ${liveCount} live`
      : 'No Table Tennis EV picks yet';

  const filtered = allPicks.filter((p) => {
    if (ttPicksFilter === 'live') return p.state === 'live';
    if (ttPicksFilter === 'upcoming') return p.state === 'pre';
    if (ttPicksFilter === 'ev') return p.ev !== null && p.ev > 0;
    return true;
  });

  listEl.innerHTML = '';
  if (filtered.length === 0) {
    const emptyMsg =
      ttPicksFilter === 'live'
        ? 'No LIVE Table Tennis matches right now — switch to "Upcoming" or "All".'
        : ttPicksFilter === 'ev'
          ? 'No positive +EV Table Tennis edges right now — switch to "All" to see top model leans.'
          : 'No Table Tennis matches found right now.';
    listEl.innerHTML = `<span class="match-empty">${emptyMsg}</span>`;
    return;
  }

  for (const p of filtered.slice(0, 12)) {
    const card = document.createElement('div');
    card.className = p.state === 'live' ? 'pick-card is-live' : 'pick-card';

    const verdictClass =
      p.verdict === 'LIVE VALUE' ? 'live-val' : p.verdict === 'VALUE BET' ? 'val-bet' : 'lean';
    const scoreBadge =
      p.state === 'live'
        ? `<span class="pick-score-badge">${p.setsP1}–${p.setsP2} (${p.currentSetP1}–${p.currentSetP2})</span>`
        : '';
    const oddsHtml = p.bookOdds ? `<span>Odds ${p.bookOdds.toFixed(2)}</span>` : '';
    const evHtml =
      p.ev !== null
        ? `<span class="${p.ev > 0 ? 'pos' : ''}">EV ${fmtSignedPct(p.ev)}</span>`
        : `<span class="pos">Lean ${fmtPct(p.modelProb)}</span>`;
    const kellyHtml = p.kellyPct > 0 ? `<span>Kelly ${p.kellyPct.toFixed(1)}%</span>` : '';
    const lagAlert = ttMomentumAlerts.get(p.matchId);
    const lagHtml = lagAlert ? `<span class="tt-lag-pill">${lagAlert}</span>` : '';
    const timeText = p.state === 'live' ? `LIVE • ${p.statusText}` : p.statusText;

    card.innerHTML = `
      <div class="pick-card-top">
        <span class="pick-league-pill">${p.league}${lagHtml}</span>
        <span class="pick-verdict-pill ${verdictClass}">${p.verdict}</span>
      </div>
      <div class="pick-matchup">
        <span>${p.player1} vs ${p.player2}</span>
        ${scoreBadge}
      </div>
      <div class="pick-rec-box">
        <span class="pick-rec-label">${p.pickLabel}</span>
        <span class="pick-rec-market">${p.marketGroup}</span>
      </div>
      <div class="pick-metrics">
        <span>Model ${fmtPct(p.modelProb)}</span>
        <span>Fair ${p.fairOdds.toFixed(2)}</span>
        ${oddsHtml}
        ${evHtml}
        ${kellyHtml}
      </div>
      <p class="pick-summary">${p.summary}</p>
      <div class="pick-card-foot">
        <span class="pick-time ${p.state === 'live' ? 'live' : ''}">${timeText}</span>
        <button type="button" class="btn secondary small pick-load-btn">Load Match</button>
      </div>
    `;

    const loadBtn = card.querySelector<HTMLButtonElement>('.pick-load-btn');
    loadBtn?.addEventListener('click', () => {
      const match = ttLiveData?.matches.find((m) => m.id === p.matchId);
      if (match) {
        applyTableTennisMatch(match);
        getSelect('tt-strength-mode').value = 'direct';
        getEl('tt-elo-fields').classList.add('hidden');
        getEl('tt-direct-fields').classList.remove('hidden');
        getInput('tt-p1-point-pct').value = (p.p1PointProb * 100).toFixed(1);
        updateTableTennis();
        const calcGrid = document.getElementById('tt-calculator-grid');
        if (calcGrid?.classList.contains('hidden')) {
          getSelect('tt-section-select').value = 'all';
          applyTableTennisSectionView('all');
        }
        document.getElementById('tt-handicap-board')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });

    listEl.appendChild(card);
  }
}

function renderTableTennisSet2Farm(): void {
  const listEl = document.getElementById('tt-farm-list');
  const statusEl = document.getElementById('tt-farm-status');
  if (!listEl || !statusEl) return;

  const leagueScoped: TableTennisSet2FarmPick[] = (ttLiveData?.set2FarmPicks ?? []).filter((p) =>
    matchesTtLeagueFilter(p.league),
  );
  const hiddenByStrict = leagueScoped.filter((p) => p.isCoinFlip || p.isTiltRisk).length;
  const allFarm = ttFarmStrictFilter
    ? leagueScoped.filter((p) => !p.isCoinFlip && !p.isTiltRisk)
    : leagueScoped;
  const safeCount = allFarm.filter((p) => p.tier === 'safe').length;
  const valCount = allFarm.filter((p) => p.tier === 'value').length;
  const set1Count = allFarm.filter((p) => p.window === 'set1-live').length;
  const lateCount = allFarm.filter((p) => p.window === 'set3-live' || p.window === 'set4-live').length;
  const dipCount = allFarm.filter((p) => p.momentumTag === 'EARLY DIP SNIPE').length;
  const evNowCount = allFarm.filter((p) => p.isPlusEvNow).length;
  const strictSuffix = ttFarmStrictFilter && hiddenByStrict > 0 ? ` • ${hiddenByStrict} coin-flip/tilt hidden` : '';
  statusEl.textContent =
    allFarm.length > 0
      ? `${safeCount} Safe • ${valCount} Value • ${lateCount} S3/S4 • ${dipCount} Dip • ${evNowCount} +EV Now${strictSuffix}`
      : hiddenByStrict > 0
        ? `0 clean spots (${hiddenByStrict} coin-flip/tilt hidden — toggle filter to view)`
        : 'No Farm spots yet';

  // Detect brand-new high-priority spots (for 15s Auto-Scan highlight & optional ping)
  const hadPrior = ttFarmSeenIds.size > 0;
  const newlyDetected = new Set<string>();
  let shouldPing = false;
  for (const p of allFarm) {
    if (!ttFarmSeenIds.has(p.id)) {
      ttFarmSeenIds.add(p.id);
      if (hadPrior) {
        newlyDetected.add(p.id);
        if (p.momentumTag === 'EARLY DIP SNIPE' || p.window === 'set1-live' || p.isPlusEvNow) {
          shouldPing = true;
        }
      }
    }
  }
  if (newlyDetected.size > 0) {
    ttFarmNewIds = newlyDetected;
    if (shouldPing && ttFarmAutoScanTimer !== null) {
      playTtFarmPing();
    }
  }

  const rawFiltered = allFarm
    .filter((p) => {
      if (ttFarmFilter === 'safe') return p.tier === 'safe' && p.circuitTier !== 'VOLATILE';
      if (ttFarmFilter === 'value') return p.tier === 'value';
      if (ttFarmFilter === 'set1-live') return p.window === 'set1-live' && p.circuitTier !== 'VOLATILE';
      if (ttFarmFilter === 'u195') return p.pickLabel.includes('Under 19.5');
      if (ttFarmFilter === 'late-sets') return p.window === 'set3-live' || p.window === 'set4-live';
      if (ttFarmFilter === 'dip-snipe') return p.momentumTag === 'EARLY DIP SNIPE';
      if (ttFarmFilter === 'ev-now') return Boolean(p.isPlusEvNow);
      return true;
    })
    .sort((a, b) => {
      const rank = (c?: TableTennisSet2FarmPick['circuitTier']): number =>
        c === 'HIGH' ? 0 : c === 'MED' ? 1 : 2;
      const cr = rank(a.circuitTier) - rank(b.circuitTier);
      if (cr !== 0) return cr;
      const aLv = a.liveVerified ? 0 : 1;
      const bLv = b.liveVerified ? 0 : 1;
      if (aLv !== bLv) return aLv - bLv;
      return b.modelProb - a.modelProb;
    });

  // Deduplicate to 1 best pick per match on the main board to prevent conflicting bets on the same game
  const seenMatches = new Set<string>();
  const filtered = rawFiltered.filter((p) => {
    if (seenMatches.has(p.matchId)) return false;
    seenMatches.add(p.matchId);
    return true;
  });

  renderTopSafeFarmSpotlight();

  listEl.innerHTML = '';
  if (filtered.length === 0) {
    const emptyMsg =
      ttFarmFilter === 'set1-live'
        ? 'No matches currently in Set 1 — switch to "All Farm" or "Safe (70%+)" to see other live & upcoming spots.'
        : ttFarmFilter === 'u195'
          ? 'No Set 2 Under 19.5 spots pass Set 1 live-action checks right now (needs clean S1 win ≤18 pts by market favorite).'
          : ttFarmFilter === 'late-sets'
          ? 'No Set 3 / Set 4 live spots right now (2–0 Sweep, 1–1 Tight Over, or 0–2 Bounce-Back).'
          : ttFarmFilter === 'dip-snipe'
            ? 'No Early Dip Snipe (favorite down 2–4 pts early) spots right now — enable Auto-Scan 15s to catch them live.'
            : ttFarmFilter === 'ev-now'
              ? 'No live 1xBet odds currently above target minimum — watch "All Farm" for Target ≥ odds.'
              : 'No matching Table Tennis Farmville spots right now — click Refresh Farm.';
    listEl.innerHTML = `<span class="match-empty">${emptyMsg}</span>`;
    return;
  }

  for (const p of filtered.slice(0, 16)) {
    const card = document.createElement('div');
    const isNew = ttFarmNewIds.has(p.id);
    card.className = p.state === 'live' ? 'pick-card is-live' : 'pick-card';
    if (p.isPlusEvNow || isNew) {
      card.style.boxShadow = p.isPlusEvNow
        ? '0 0 0 1px rgba(52, 211, 153, 0.55)'
        : '0 0 0 1px rgba(96, 165, 250, 0.5)';
    }

    const targetSetNum = p.targetSet ?? 2;
    const tierLabel = p.isPlusEvNow
      ? '+EV NOW'
      : p.momentumTag === 'EARLY DIP SNIPE'
        ? 'DIP SNIPE'
        : p.tier === 'safe'
          ? 'SAFE FARM'
          : 'VALUE FARM';
    const tierClass = p.isPlusEvNow || p.tier === 'safe' ? 'val-bet' : 'live-val';
    const windowLabel =
      p.window === 'set1-live'
        ? `SET 1 LIVE (${p.currentSetP1}–${p.currentSetP2}) → SET ${targetSetNum}`
        : p.window === 'set2-live'
          ? `SET 2 LIVE (${p.currentSetP1}–${p.currentSetP2})`
          : p.window === 'set3-live'
            ? `SET 3 LIVE (${p.currentSetP1}–${p.currentSetP2})`
            : p.window === 'set4-live'
              ? `SET 4 LIVE (${p.currentSetP1}–${p.currentSetP2})`
              : `ADVANCE SET 2 • ${p.statusText}`;
    const scoreBadge =
      p.state === 'live'
        ? `<span class="pick-score-badge">S ${p.setsP1}–${p.setsP2} (${p.currentSetP1}–${p.currentSetP2})</span>`
        : '';
    const momHtml = p.momentumTag ? `<span class="tt-momentum-pill">${p.momentumTag}</span>` : '';
    const circuitHtml = p.circuitTier
      ? `<span class="tt-momentum-pill" style="opacity:0.85;">${p.circuitTier}</span>`
      : '';
    const liveVerHtml = p.liveVerified
      ? `<span class="tt-momentum-pill" style="background:rgba(16,185,129,0.22); color:#6ee7b7; border-color:rgba(52,211,153,0.45);">LIVE VERIFIED</span>`
      : '';
    const newHtml = isNew ? `<span class="tt-lag-pill">NEW</span>` : '';
    const lagAlert = ttMomentumAlerts.get(p.matchId);
    const lagHtml = lagAlert ? `<span class="tt-lag-pill">${lagAlert}</span>` : '';
    const liveOddsMetric =
      p.liveBookOdds && p.liveBookOdds > 1.01
        ? `<span class="${p.isPlusEvNow ? 'pos' : ''}">1xBet ${p.liveBookOdds.toFixed(2)}${
            p.liveEv !== null && p.liveEv !== undefined ? ` (${p.liveEv >= 0 ? '+' : ''}${(p.liveEv * 100).toFixed(1)}% EV)` : ''
          }</span>`
        : '';
    const tablePtsMetric =
      p.livePtsTotal && p.livePtsTotal > 0 && p.livePtsWon !== undefined
        ? `<span>Table ${p.livePtsWon}/${p.livePtsTotal} pts (${Math.round((p.livePtsWon / p.livePtsTotal) * 100)}%)</span>`
        : '';
    const u195Badge = p.under195Action
      ? `<span class="${p.under195Action.verdict === 'WORTH IT' ? 'pos' : ''}" title="${p.under195Action.reason}">S2 U19.5: ${p.under195Action.verdict} (${Math.round(p.under195Action.prob * 100)}%)</span>`
      : '';

    card.innerHTML = `
      <div class="pick-card-top">
        <span class="pick-league-pill">${p.league} • ${p.strategyTag}${circuitHtml}${liveVerHtml}${momHtml}${newHtml}${lagHtml}</span>
        <span class="pick-verdict-pill ${tierClass}">${tierLabel}</span>
      </div>
      <div class="pick-matchup">
        <span>${p.player1} vs ${p.player2}</span>
        ${scoreBadge}
      </div>
      <div class="pick-rec-box">
        <span class="pick-rec-label">${p.pickLabel}</span>
        <span class="pick-rec-market">${p.marketGroup}</span>
      </div>
      <div class="pick-metrics">
        <span class="pos">Hit ${fmtPct(p.modelProb)}</span>
        <span>Fair ${p.fairOdds.toFixed(2)}</span>
        <span class="pos">Take ≥${p.targetMinOdds.toFixed(2)}</span>
        ${tablePtsMetric}
        ${u195Badge}
        ${liveOddsMetric}
        <span>S${targetSetNum} Proj ${p.expectedSet2Total.toFixed(1)} pts</span>
      </div>
      <p class="pick-summary">${p.summary}</p>
      <div class="pick-card-foot">
        <span class="pick-time ${p.state === 'live' ? 'live' : ''}">${windowLabel}</span>
        <div style="display:flex; gap:0.35rem; flex-wrap:wrap;">
          <button type="button" class="btn ghost small farm-log-win-btn" title="Log as Won in Farmville ROI Journal">✓ Won</button>
          <button type="button" class="btn ghost small farm-log-loss-btn" title="Log as Lost in Farmville ROI Journal">✕ Lost</button>
          <button type="button" class="btn ghost small farm-add-slip-btn">+ Add to Slip</button>
          <button type="button" class="btn secondary small farm-load-set2-btn">Load Set ${targetSetNum}</button>
        </div>
      </div>
    `;

    const logWinBtn = card.querySelector<HTMLButtonElement>('.farm-log-win-btn');
    logWinBtn?.addEventListener('click', () => {
      logTtFarmPick(p, 'won');
      logWinBtn.textContent = 'Logged ✓';
      setTimeout(() => {
        logWinBtn.textContent = '✓ Won';
      }, 1200);
    });
    const logLossBtn = card.querySelector<HTMLButtonElement>('.farm-log-loss-btn');
    logLossBtn?.addEventListener('click', () => {
      logTtFarmPick(p, 'lost');
      logLossBtn.textContent = 'Logged';
      setTimeout(() => {
        logLossBtn.textContent = '✕ Lost';
      }, 1200);
    });

    const addSlipBtn = card.querySelector<HTMLButtonElement>('.farm-add-slip-btn');
    addSlipBtn?.addEventListener('click', () => {
      addTableTennisBuilderLeg(`${p.player1} vs ${p.player2} • ${p.pickLabel}`, p.modelProb);
      addSlipBtn.textContent = 'Added ✓';
      setTimeout(() => {
        addSlipBtn.textContent = '+ Add to Slip';
      }, 1200);
    });

    const loadSet2Btn = card.querySelector<HTMLButtonElement>('.farm-load-set2-btn');
    loadSet2Btn?.addEventListener('click', () => {
      const match = ttLiveData?.matches.find((m) => m.id === p.matchId);
      if (match) {
        applyTableTennisMatch(match);
        ttMarketScope = p.targetSet ?? 2;
        getSelect('tt-strength-mode').value = 'direct';
        getEl('tt-elo-fields').classList.add('hidden');
        getEl('tt-direct-fields').classList.remove('hidden');
        getInput('tt-p1-point-pct').value = (p.p1PointProb * 100).toFixed(1);
        getInput('tt-total-line').value = p.pickLabel.includes('19.5') ? '19.5' : '18.5';
        updateTableTennis();
        const calcGrid = document.getElementById('tt-calculator-grid');
        if (calcGrid?.classList.contains('hidden')) {
          getSelect('tt-section-select').value = 'all';
          applyTableTennisSectionView('all');
        }
        document.getElementById('tt-handicap-board')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });

    listEl.appendChild(card);
  }
}

function setTtCardCollapsed(bodyId: string, btnId: string, collapsed: boolean): void {
  const body = document.getElementById(bodyId);
  const btn = document.getElementById(btnId);
  if (!body || !btn) return;
  body.classList.toggle('hidden', collapsed);
  btn.setAttribute('aria-expanded', String(!collapsed));
  btn.textContent = collapsed ? '▸ Show' : '▾ Hide';
}

function applyTableTennisSectionView(view: string): void {
  const evCard = document.getElementById('tt-ev-card');
  const farmCard = document.getElementById('tt-farmville-card');
  const matchesCard = document.getElementById('tt-matches-card');
  const calcGrid = document.getElementById('tt-calculator-grid');

  if (view === 'ev') {
    evCard?.classList.remove('hidden');
    farmCard?.classList.add('hidden');
    matchesCard?.classList.add('hidden');
    calcGrid?.classList.add('hidden');
    setTtCardCollapsed('tt-ev-body', 'tt-ev-toggle', false);
  } else if (view === 'farmville') {
    evCard?.classList.add('hidden');
    farmCard?.classList.remove('hidden');
    matchesCard?.classList.add('hidden');
    calcGrid?.classList.add('hidden');
    setTtCardCollapsed('tt-farm-body', 'tt-farm-toggle', false);
  } else if (view === 'matches') {
    evCard?.classList.add('hidden');
    farmCard?.classList.add('hidden');
    matchesCard?.classList.remove('hidden');
    calcGrid?.classList.remove('hidden');
    setTtCardCollapsed('tt-matches-body', 'tt-matches-toggle', false);
  } else if (view === 'calculator') {
    evCard?.classList.add('hidden');
    farmCard?.classList.add('hidden');
    matchesCard?.classList.add('hidden');
    calcGrid?.classList.remove('hidden');
  } else {
    evCard?.classList.remove('hidden');
    farmCard?.classList.remove('hidden');
    matchesCard?.classList.remove('hidden');
    calcGrid?.classList.remove('hidden');
  }
}

function renderTableTennisMatches(): void {
  const container = getEl('tt-live-matches');
  container.innerHTML = '';
  const list = (ttLiveData?.matches ?? []).filter((m) => matchesTtLeagueFilter(m.league));
  const suggestionByMatch = new Map<string, TableTennisBetSuggestion>();
  for (const s of ttLiveData?.suggestions ?? []) {
    suggestionByMatch.set(s.matchId, s);
  }
  if (list.length === 0) {
    container.innerHTML = '<span class="match-empty">No 1xBet Table Tennis matches loaded — enter players and odds manually below.</span>';
    return;
  }

  for (const m of list.slice(0, 16)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'match-pill';
    if (selectedTtMatch?.id === m.id) btn.classList.add('active');

    const title =
      m.state === 'live'
        ? `${m.player1} ${m.setsP1}–${m.setsP2} ${m.player2}`
        : `${m.player1} vs ${m.player2}`;
    const evPick = suggestionByMatch.get(m.id);
    const evSuffix = evPick && evPick.ev !== null && evPick.ev > 0 ? ` • EV ${fmtSignedPct(evPick.ev)}` : '';
    const lagAlert = ttMomentumAlerts.get(m.id);
    const lagSuffix = lagAlert ? ` • ${lagAlert}` : '';
    const stateLabel =
      (m.state === 'live' ? `LIVE • ${m.statusText}` : `${m.league} • ${m.statusText}`) + evSuffix + lagSuffix;

    const labelSpan = document.createElement('span');
    labelSpan.textContent = title;
    const stateSpan = document.createElement('span');
    stateSpan.className = m.state === 'live' ? 'match-state live' : 'match-state';
    stateSpan.textContent = stateLabel;

    btn.appendChild(labelSpan);
    btn.appendChild(stateSpan);
    btn.addEventListener('click', () => applyTableTennisMatch(m));
    container.appendChild(btn);
  }
}

async function loadTableTennisFeed(forceRefresh = false): Promise<void> {
  const statusEl = getEl('tt-live-status');
  const noticeEl = getEl('tt-live-notice');
  statusEl.textContent = 'Loading 1xBet Table Tennis...';

  try {
    const res = await fetch(`/api/table-tennis${forceRefresh ? '?refresh=1' : ''}`);
    const payload = (await res.json()) as TableTennisLiveResponse & { error?: string };
    if (!res.ok) throw new Error(payload.error || `Request failed (${res.status})`);
    detectTableTennisMomentumAlerts(payload.matches);
    ttLiveData = payload;

    const timeStr = new Date(payload.updatedAt).toLocaleTimeString('en-US', {
      timeZone: 'Asia/Manila',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    statusEl.textContent =
      payload.source === '1xbet'
        ? `1xBet Live (${payload.liveCount} live / ${payload.matches.length} total) • ${timeStr} PHT`
        : `Preset Mode (${payload.matches.length} matchups) • ${timeStr} PHT`;

    if (payload.notice) {
      noticeEl.textContent = payload.notice;
      noticeEl.classList.remove('hidden');
    } else {
      noticeEl.classList.add('hidden');
    }

    const prevId = selectedTtMatch?.id;
    const refreshedMatch =
      (prevId ? payload.matches.find((m) => m.id === prevId) : null) ??
      payload.matches.find((m) => m.state === 'live') ??
      payload.matches[0] ??
      null;

    if (refreshedMatch && (prevId === refreshedMatch.id || !selectedTtMatch)) {
      applyTableTennisMatch(refreshedMatch);
    } else {
      renderTableTennisMatches();
    }
    renderTableTennisPicks();
    renderTableTennisSet2Farm();
  } catch (err) {
    statusEl.textContent = '1xBet feed unavailable';
    noticeEl.textContent = err instanceof Error ? err.message : 'Unable to fetch 1xBet Table Tennis feed.';
    noticeEl.classList.remove('hidden');
  }
}

function renderTableTennisHandicapBoard(
  model: TableTennisModelResult,
  singleSet: TableTennisSingleSetResult | null,
  p1Name: string,
  p2Name: string,
): void {
  const board = getEl('tt-handicap-board');
  const curPtsHc = readNum('tt-pts-hc-line');
  const curTot = readNum('tt-total-line');
  board.innerHTML = '';

  const scopeLabel = singleSet
    ? `Set ${singleSet.setNumber} (${singleSet.mode === 'live' ? 'LIVE' : singleSet.mode === 'completed' ? 'Completed' : 'Advance'})`
    : model.isLive
      ? 'Live Full Match'
      : 'Full Match';

  // If viewing a specific set (e.g. Advance Set 2), show Set Winner (W1 / W2) 2-column row at top
  if (singleSet) {
    const winSection = document.createElement('div');
    winSection.className = 'bb-hc-section';
    winSection.style.marginBottom = '0.75rem';
    const winTitle = document.createElement('div');
    winTitle.className = 'mkt-group-title';
    winTitle.textContent = `${scopeLabel} — Set Winner (Exact 11-pt DP)`;
    winSection.appendChild(winTitle);

    const winHeaders = document.createElement('div');
    winHeaders.className = 'bb-hc-team-headers';
    winHeaders.innerHTML = `
      <span class="bb-hc-team-label">${escEnrichedHtml(p1Name)}</span>
      <span class="bb-hc-team-label">${escEnrichedHtml(p2Name)}</span>
    `;
    winSection.appendChild(winHeaders);

    const p1Fair = singleSet.p1SetWin > 0.005 ? 1 / singleSet.p1SetWin : null;
    const p2Fair = singleSet.p2SetWin > 0.005 ? 1 / singleSet.p2SetWin : null;
    const winRow = document.createElement('div');
    winRow.className = 'bb-hc-row';

    const w1Btn = document.createElement('button');
    w1Btn.type = 'button';
    w1Btn.className = 'bb-hc-pill';
    w1Btn.title = 'Click to add Set Winner to Parlay Slip';
    w1Btn.innerHTML = `
      <span class="bb-hc-line">Set ${singleSet.setNumber} W1 (+ Slip)</span>
      <span class="bb-hc-right">
        <span class="bb-hc-prob">${fmtPct(singleSet.p1SetWin)}</span>
        <span class="bb-hc-odds">${fmtOdds(p1Fair)}</span>
      </span>
    `;
    w1Btn.addEventListener('click', () => {
      addTableTennisBuilderLeg(`Set ${singleSet.setNumber} ${p1Name} W1`, singleSet.p1SetWin);
    });

    const w2Btn = document.createElement('button');
    w2Btn.type = 'button';
    w2Btn.className = 'bb-hc-pill';
    w2Btn.title = 'Click to add Set Winner to Parlay Slip';
    w2Btn.innerHTML = `
      <span class="bb-hc-line">Set ${singleSet.setNumber} W2 (+ Slip)</span>
      <span class="bb-hc-right">
        <span class="bb-hc-prob">${fmtPct(singleSet.p2SetWin)}</span>
        <span class="bb-hc-odds">${fmtOdds(p2Fair)}</span>
      </span>
    `;
    w2Btn.addEventListener('click', () => {
      addTableTennisBuilderLeg(`Set ${singleSet.setNumber} ${p2Name} W2`, singleSet.p2SetWin);
    });

    winRow.appendChild(w1Btn);
    winRow.appendChild(w2Btn);
    winSection.appendChild(winRow);
    board.appendChild(winSection);
  }

  const hcLadder = singleSet ? singleSet.pointHandicapLadder : model.pointHandicapLadder;
  const totLadder = singleSet ? singleSet.totalPointsLadder : model.totalPointsLadder;

  const p1Prob = singleSet ? singleSet.p1SetWin : model.p1MatchWin;
  const p2Prob = singleSet ? singleSet.p2SetWin : model.p2MatchWin;
  const p1IsLiyamado = p1Prob >= p2Prob;
  const p1BookOdds = readNum('tt-odds-p1');
  const p2BookOdds = readNum('tt-odds-p2');
  const p1HeavyFav = p1IsLiyamado && ((p1BookOdds !== null && p1BookOdds <= 1.3) || (p1Prob > 0 && 1 / p1Prob <= 1.3));
  const p2HeavyFav = !p1IsLiyamado && ((p2BookOdds !== null && p2BookOdds <= 1.3) || (p2Prob > 0 && 1 / p2Prob <= 1.3));
  const p1Badge = p1IsLiyamado
    ? ` <span class="tt-fav-badge">${p1HeavyFav ? 'LIYAMADO ≤1.30' : 'LIYAMADO'}</span>`
    : '';
  const p2Badge = !p1IsLiyamado
    ? ` <span class="tt-fav-badge">${p2HeavyFav ? 'LIYAMADO ≤1.30' : 'LIYAMADO'}</span>`
    : '';

  const hcSection = document.createElement('div');
  hcSection.className = 'bb-hc-section';
  const hcTitle = document.createElement('div');
  hcTitle.className = 'mkt-group-title';
  hcTitle.textContent = `${scopeLabel} — Points Handicap (Includes Positive + Lines for Liyamado)`;
  hcSection.appendChild(hcTitle);

  const headers = document.createElement('div');
  headers.className = 'bb-hc-team-headers';
  headers.innerHTML = `
    <span class="bb-hc-team-label">${escEnrichedHtml(p1Name)}${p1Badge}</span>
    <span class="bb-hc-team-label">${escEnrichedHtml(p2Name)}${p2Badge}</span>
  `;
  hcSection.appendChild(headers);

  const hcRows = document.createElement('div');
  hcRows.className = 'bb-hc-rows';
  for (const row of hcLadder) {
    const rowEl = document.createElement('div');
    rowEl.className = 'bb-hc-row';
    const matches = curPtsHc !== null && Math.abs(curPtsHc - row.p1Line) < 0.01;
    const p1Sel = matches && selectedTtHandicapSide === 'p1';
    const p2Sel = matches && selectedTtHandicapSide === 'p2';
    const s1 = row.p1Line > 0 ? '+' : '';
    const p2Line = -row.p1Line;
    const s2 = p2Line > 0 ? '+' : '';
    const p1SafeTag = p1IsLiyamado && row.p1Line > 0 ? '<span class="tt-safe-tag">+FAV</span>' : '';
    const p2SafeTag = !p1IsLiyamado && p2Line > 0 ? '<span class="tt-safe-tag">+FAV</span>' : '';

    const scopeTag = singleSet ? `Set ${singleSet.setNumber}` : 'Match';
    const b1Label = `${scopeTag} ${p1Name} (${s1}${row.p1Line.toFixed(1)})`;
    const b2Label = `${scopeTag} ${p2Name} (${s2}${p2Line.toFixed(1)})`;
    const b1InSlip = ttBuilderLegs.some((l) => l.label === b1Label);
    const b2InSlip = ttBuilderLegs.some((l) => l.label === b2Label);

    const b1 = document.createElement('button');
    b1.type = 'button';
    b1.className = `bb-hc-pill${p1Sel || b1InSlip ? ' selected' : ''}`;
    b1.innerHTML = `
      <span class="bb-hc-line">(${s1}${row.p1Line.toFixed(1)}) ${p1SafeTag}</span>
      <span class="bb-hc-right">
        <span class="bb-hc-prob">${fmtPct(row.p1CoverProb)}</span>
        <span class="bb-hc-odds">${fmtOdds(row.p1FairOdds)}</span>
      </span>
    `;
    b1.addEventListener('click', () => {
      selectedTtHandicapSide = 'p1';
      getInput('tt-pts-hc-line').value = row.p1Line.toFixed(1);
      toggleTableTennisBuilderLeg(b1Label, row.p1CoverProb);
      updateTableTennis();
    });

    const b2 = document.createElement('button');
    b2.type = 'button';
    b2.className = `bb-hc-pill${p2Sel || b2InSlip ? ' selected' : ''}`;
    b2.innerHTML = `
      <span class="bb-hc-line">(${s2}${p2Line.toFixed(1)}) ${p2SafeTag}</span>
      <span class="bb-hc-right">
        <span class="bb-hc-prob">${fmtPct(row.p2CoverProb)}</span>
        <span class="bb-hc-odds">${fmtOdds(row.p2FairOdds)}</span>
      </span>
    `;
    b2.addEventListener('click', () => {
      selectedTtHandicapSide = 'p2';
      getInput('tt-pts-hc-line').value = row.p1Line.toFixed(1);
      toggleTableTennisBuilderLeg(b2Label, row.p2CoverProb);
      updateTableTennis();
    });

    rowEl.appendChild(b1);
    rowEl.appendChild(b2);
    hcRows.appendChild(rowEl);
  }
  hcSection.appendChild(hcRows);
  board.appendChild(hcSection);

  const totSection = document.createElement('div');
  totSection.className = 'bb-hc-section';
  totSection.style.marginTop = '0.75rem';
  const totTitle = document.createElement('div');
  totTitle.className = 'mkt-group-title';
  totTitle.textContent = `${scopeLabel} — Total Points (Over / Under)`;
  totSection.appendChild(totTitle);

  const totRows = document.createElement('div');
  totRows.className = 'bb-hc-rows';
  for (const row of totLadder) {
    const rowEl = document.createElement('div');
    rowEl.className = 'bb-hc-row';
    const matches = curTot !== null && Math.abs(curTot - row.line) < 0.01;
    const oSel = matches && selectedTtTotalSide === 'over';
    const uSel = matches && selectedTtTotalSide === 'under';

    const scopeTag = singleSet ? `Set ${singleSet.setNumber}` : 'Match';
    const overLabel = `${scopeTag} Over ${row.line.toFixed(1)} Pts`;
    const underLabel = `${scopeTag} Under ${row.line.toFixed(1)} Pts`;
    const overInSlip = ttBuilderLegs.some((l) => l.label === overLabel);
    const underInSlip = ttBuilderLegs.some((l) => l.label === underLabel);

    const ob = document.createElement('button');
    ob.type = 'button';
    ob.className = `bb-hc-pill${oSel || overInSlip ? ' selected' : ''}`;
    ob.innerHTML = `
      <span class="bb-hc-line">Over (${row.line.toFixed(1)})</span>
      <span class="bb-hc-right">
        <span class="bb-hc-prob">${fmtPct(row.overProb)}</span>
        <span class="bb-hc-odds">${fmtOdds(row.overFairOdds)}</span>
      </span>
    `;
    ob.addEventListener('click', () => {
      selectedTtTotalSide = 'over';
      getInput('tt-total-line').value = row.line.toFixed(1);
      toggleTableTennisBuilderLeg(overLabel, row.overProb);
      updateTableTennis();
    });

    const ub = document.createElement('button');
    ub.type = 'button';
    ub.className = `bb-hc-pill${uSel || underInSlip ? ' selected' : ''}`;
    ub.innerHTML = `
      <span class="bb-hc-line">Under (${row.line.toFixed(1)})</span>
      <span class="bb-hc-right">
        <span class="bb-hc-prob">${fmtPct(row.underProb)}</span>
        <span class="bb-hc-odds">${fmtOdds(row.underFairOdds)}</span>
      </span>
    `;
    ub.addEventListener('click', () => {
      selectedTtTotalSide = 'under';
      getInput('tt-total-line').value = row.line.toFixed(1);
      toggleTableTennisBuilderLeg(underLabel, row.underProb);
      updateTableTennis();
    });

    rowEl.appendChild(ob);
    rowEl.appendChild(ub);
    totRows.appendChild(rowEl);
  }
  totSection.appendChild(totRows);
  board.appendChild(totSection);
}

function updateTableTennis(): void {
  const errorEl = getEl('tt-error');
  errorEl.classList.add('hidden');
  errorEl.textContent = '';

  const p1Name = getInput('tt-p1-name').value.trim() || 'Player 1';
  const p2Name = getInput('tt-p2-name').value.trim() || 'Player 2';
  const bestOf: 5 | 7 = getSelect('tt-best-of').value === '7' ? 7 : 5;
  const strengthMode = getSelect('tt-strength-mode').value;
  const s1 = readNum('tt-live-s1') ?? 0;
  const s2 = readNum('tt-live-s2') ?? 0;
  const p1Pts = readNum('tt-live-p1') ?? 0;
  const p2Pts = readNum('tt-live-p2') ?? 0;

  // Hide & disable finished sets (e.g., when match is in Set 3, Set 1 & Set 2 disappear)
  const completedSets = ttLiveMode ? Math.max(0, Math.floor(s1) + Math.floor(s2)) : 0;
  const setsToWin = Math.ceil(bestOf / 2);
  const matchFinished = ttLiveMode && (Math.floor(s1) >= setsToWin || Math.floor(s2) >= setsToWin);
  const currentSetNum = completedSets + 1;

  if (typeof ttMarketScope === 'number') {
    if (matchFinished || ttMarketScope > bestOf) {
      ttMarketScope = 'match';
    } else if (ttLiveMode && ttMarketScope <= completedSets) {
      ttMarketScope = currentSetNum <= bestOf ? currentSetNum : 'match';
    }
  }

  document.querySelectorAll<HTMLButtonElement>('#tt-scope-tabs button[data-tt-scope]').forEach((btn) => {
    const sc = btn.dataset.ttScope ?? 'match';
    if (sc === 'match') {
      const active = ttMarketScope === 'match';
      btn.classList.remove('hidden');
      btn.disabled = false;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
      return;
    }
    const setNum = Number(sc);
    const isFinishedSet = ttLiveMode && setNum <= completedSets;
    const shouldHide = setNum > bestOf || matchFinished || isFinishedSet;
    btn.classList.toggle('hidden', shouldHide);
    btn.disabled = shouldHide;
    btn.textContent = ttLiveMode && setNum === currentSetNum ? `Set ${setNum} (Live)` : `Set ${setNum}`;
    const active = !shouldHide && ttMarketScope === setNum;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  const setHcLine = readNum('tt-set-hc-line') ?? -1.5;
  let ptsHcLine = readNum('tt-pts-hc-line') ?? -2.5;
  let totalLine = readNum('tt-total-line') ?? (typeof ttMarketScope === 'number' ? 18.5 : 74.5);

  // Guard against Full Match totals/handicaps leaking into Single Set (Advance/Live) evaluation
  if (typeof ttMarketScope === 'number') {
    if (totalLine > 28) {
      totalLine = 18.5;
      getInput('tt-total-line').value = '18.5';
    }
    if (Math.abs(ptsHcLine) > 6.5) {
      ptsHcLine = ptsHcLine < 0 ? -2.5 : 2.5;
      getInput('tt-pts-hc-line').value = String(ptsHcLine);
    }
  } else if (totalLine <= 28) {
    totalLine = bestOf === 7 ? 98.5 : 74.5;
    getInput('tt-total-line').value = String(totalLine);
  }

  let p1PointProb = 0.5;
  if (strengthMode === 'direct') {
    const pct = readNum('tt-p1-point-pct');
    if (pct === null || pct < 15 || pct > 85) {
      errorEl.textContent = 'Enter a valid Player 1 point win % between 15 and 85.';
      errorEl.classList.remove('hidden');
      return;
    }
    p1PointProb = estimateTableTennisPointProb({ directPointProb: pct / 100 });
  } else {
    const elo1 = readNum('tt-p1-elo');
    const elo2 = readNum('tt-p2-elo');
    if (elo1 === null || elo2 === null) {
      errorEl.textContent = 'Enter valid Player 1 and Player 2 ratings (ELO).';
      errorEl.classList.remove('hidden');
      return;
    }
    p1PointProb = estimateTableTennisPointProb({ p1Rating: elo1, p2Rating: elo2 });
  }

  const model = computeTableTennisModel({
    p1PointProb,
    bestOf,
    setHandicapLine: setHcLine,
    pointHandicapLine: ptsHcLine,
    totalPointsLine: totalLine,
    isLive: ttLiveMode,
    currentP1Sets: s1,
    currentP2Sets: s2,
    currentSetP1Pts: p1Pts,
    currentSetP2Pts: p2Pts,
  });

  const singleSet =
    typeof ttMarketScope === 'number'
      ? computeTableTennisSingleSetMarkets({
          p1PointProb,
          setNumber: ttMarketScope,
          pointHandicapLine: ptsHcLine,
          totalPointsLine: totalLine,
          isLive: ttLiveMode,
          completedSets: s1 + s2,
          currentSetP1Pts: p1Pts,
          currentSetP2Pts: p2Pts,
        })
      : null;

  const { bankroll, kellyMultiplier } = getBankrollSettings();
  const livePre = singleSet
    ? `Set ${singleSet.setNumber} (${singleSet.mode === 'live' ? 'Live' : 'Advance'}) `
    : model.isLive
      ? 'Live '
      : '';

  const ml = evaluateMarketGroup(
    [
      { label: `${livePre}${p1Name} (W1)`, modelProb: singleSet ? singleSet.p1SetWin : model.p1MatchWin, odds: readNum('tt-odds-p1') },
      { label: `${livePre}${p2Name} (W2)`, modelProb: singleSet ? singleSet.p2SetWin : model.p2MatchWin, odds: readNum('tt-odds-p2') },
    ],
    bankroll,
    kellyMultiplier,
  );

  const sHc1 = setHcLine >= 0 ? `+${setHcLine}` : `${setHcLine}`;
  const sHc2 = -setHcLine >= 0 ? `+${-setHcLine}` : `${-setHcLine}`;
  const setHc = singleSet
    ? { overround: null, rows: [] as MarketEvaluation[] }
    : evaluateMarketGroup(
        [
          { label: `${livePre}${p1Name} Sets (${sHc1})`, modelProb: model.p1SetHandicapCover, odds: readNum('tt-odds-set-p1') },
          { label: `${livePre}${p2Name} Sets (${sHc2})`, modelProb: model.p2SetHandicapCover, odds: readNum('tt-odds-set-p2') },
        ],
        bankroll,
        kellyMultiplier,
      );

  const pHc1 = ptsHcLine >= 0 ? `+${ptsHcLine}` : `${ptsHcLine}`;
  const pHc2 = -ptsHcLine >= 0 ? `+${-ptsHcLine}` : `${-ptsHcLine}`;
  const ptsHc = evaluateMarketGroup(
    [
      {
        label: `${livePre}${p1Name} Pts (${pHc1})`,
        modelProb: singleSet ? singleSet.p1PointHandicapCover : model.p1PointHandicapCover,
        odds: readNum('tt-odds-pts-p1'),
      },
      {
        label: `${livePre}${p2Name} Pts (${pHc2})`,
        modelProb: singleSet ? singleSet.p2PointHandicapCover : model.p2PointHandicapCover,
        odds: readNum('tt-odds-pts-p2'),
      },
    ],
    bankroll,
    kellyMultiplier,
  );

  const tot = evaluateMarketGroup(
    [
      {
        label: `${livePre}Over ${totalLine} Pts`,
        modelProb: singleSet ? singleSet.overTotalPoints : model.overTotalPoints,
        odds: readNum('tt-odds-over'),
      },
      {
        label: `${livePre}Under ${totalLine} Pts`,
        modelProb: singleSet ? singleSet.underTotalPoints : model.underTotalPoints,
        odds: readNum('tt-odds-under'),
      },
    ],
    bankroll,
    kellyMultiplier,
  );

  getEl('tt-match-win').textContent = `${fmtPct(model.p1MatchWin)} / ${fmtPct(model.p2MatchWin)}`;
  getEl('tt-set-win').textContent = model.isLive
    ? `${fmtPct(model.p1SetWinProb)} / Cur ${fmtPct(model.p1CurrentSetWinProb)}`
    : `${fmtPct(model.p1SetWinProb)} (Pt ${fmtPct(model.p1PointProb)})`;
  const mgnSign = model.expectedPointMargin > 0 ? '+' : '';
  getEl('tt-proj-pts').textContent = `${model.expectedTotalPoints.toFixed(1)} pts (P1 ${mgnSign}${model.expectedPointMargin.toFixed(1)})`;
  getEl('tt-overround').textContent =
    ml.overround !== null ? `W1/W2 Margin: ${(ml.overround * 100).toFixed(2)}%` : 'W1/W2 Margin: —';
  getEl('tt-live-badge').textContent = model.isLive
    ? `LIVE • Sets ${s1}–${s2} (${p1Pts}–${p2Pts})`
    : `Bo${bestOf} • Pre-Game`;

  const banner = getEl('tt-live-match-banner');
  const scorePill = getEl('tt-banner-score');
  const clockEl = getEl('tt-banner-clock');
  if (model.isLive || selectedTtMatch) {
    getEl('tt-banner-players').textContent = `${p1Name} vs ${p2Name}`;
    if (model.isLive) {
      scorePill.textContent = `Sets ${s1}–${s2} • Cur ${p1Pts}–${p2Pts}`;
      scorePill.classList.remove('hidden');
      clockEl.textContent = selectedTtMatch?.state === 'live' ? `LIVE • ${selectedTtMatch.league}` : 'LIVE IN-PLAY';
      clockEl.classList.add('live');
    } else {
      scorePill.classList.add('hidden');
      clockEl.textContent = selectedTtMatch ? `${selectedTtMatch.league} • ${selectedTtMatch.statusText}` : 'Pre-Game';
      clockEl.classList.remove('live');
    }
    banner.classList.remove('hidden');
  } else {
    banner.classList.add('hidden');
  }

  const scoresEl = getEl('tt-set-scores');
  scoresEl.innerHTML = '';
  for (const s of model.setScoreProbs.slice(0, 6)) {
    const div = document.createElement('div');
    div.className = 'scoreline-pill';
    div.innerHTML = `<strong>${s.p1Sets} – ${s.p2Sets}</strong><span>${fmtPct(s.probability)}</span>`;
    scoresEl.appendChild(div);
  }

  const ttMediaHost = document.getElementById('tt-media-host');
  if (ttMediaHost) {
    const ttDirectUrl = selectedTtMatch?.directUrl;
    ttMediaHost.innerHTML = buildLiveMediaPanelHtml({
      kind: 'table-tennis',
      prefix: 'tt-med',
      homeName: p1Name,
      awayName: p2Name,
      homeScore: model.isLive ? `${s1} (${p1Pts})` : '0',
      awayScore: model.isLive ? `${s2} (${p2Pts})` : '0',
      statusLabel: model.isLive ? `LIVE • Sets ${s1}–${s2} • Cur ${p1Pts}–${p2Pts}` : `Best of ${bestOf} • Pre-Game`,
      attackSide: model.isLive ? (p1Pts >= p2Pts ? 'home' : 'away') : 'center',
      oneXBetDirectUrl: ttDirectUrl,
      latestPlay: singleSet
        ? `Viewing Set ${singleSet.setNumber} (${singleSet.mode === 'live' ? 'Live' : 'Advance'})`
        : `Projected ${model.expectedTotalPoints.toFixed(1)} total pts`,
    });
    bindLiveMediaPanelEvents(
      'table-tennis',
      'tt-med',
      () => updateTableTennis(),
      `${p1Name} vs ${p2Name}`,
      undefined,
      ttDirectUrl,
    );
  }

  renderTableTennisHandicapBoard(model, singleSet, p1Name, p2Name);
  renderTtCrunchScalper(p1PointProb, p1Name, p2Name, p1Pts, p2Pts, model.isLive);

  const scopePrefix = singleSet ? `Set ${singleSet.setNumber}` : 'Match';
  const p1WinProb = singleSet ? singleSet.p1SetWin : model.p1MatchWin;
  const p2WinProb = singleSet ? singleSet.p2SetWin : model.p2MatchWin;
  const p1HcProb = singleSet ? singleSet.p1PointHandicapCover : model.p1PointHandicapCover;
  const p2HcProb = singleSet ? singleSet.p2PointHandicapCover : model.p2PointHandicapCover;
  const overProb = singleSet ? singleSet.overTotalPoints : model.overTotalPoints;
  const underProb = singleSet ? singleSet.underTotalPoints : model.underTotalPoints;

  lastTtSnapshot = {
    scopePrefix,
    p1Name,
    p2Name,
    p1WinProb,
    p2WinProb,
    ptsHcLine,
    p1HcProb,
    p2HcProb,
    totalLine,
    overProb,
    underProb,
  };

  getEl('btn-tt-add-p1-win').textContent = `+ ${scopePrefix} ${p1Name} W1`;
  getEl('btn-tt-add-p2-win').textContent = `+ ${scopePrefix} ${p2Name} W2`;
  getEl('btn-tt-add-p1-hc').textContent = `+ ${scopePrefix} ${p1Name} (${pHc1})`;
  getEl('btn-tt-add-p2-hc').textContent = `+ ${scopePrefix} ${p2Name} (${pHc2})`;
  getEl('btn-tt-add-over').textContent = `+ ${scopePrefix} Over ${totalLine}`;
  getEl('btn-tt-add-under').textContent = `+ ${scopePrefix} Under ${totalLine}`;

  renderRows(getEl('tt-table-body'), [...ml.rows, ...setHc.rows, ...ptsHc.rows, ...tot.rows]);
  updateTableTennisBuilder();
}

function loadSavedTtBuilderLegs(): void {
  try {
    const raw = window.localStorage.getItem(TT_BUILDER_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      ttBuilderLegs = parsed.filter(
        (l): l is BetBuilderLeg =>
          Boolean(l && typeof l === 'object' && typeof (l as BetBuilderLeg).label === 'string' && typeof (l as BetBuilderLeg).modelProb === 'number'),
      );
    }
  } catch {
    ttBuilderLegs = [];
  }
}

function saveTtBuilderLegs(): void {
  try {
    window.localStorage.setItem(TT_BUILDER_STORAGE_KEY, JSON.stringify(ttBuilderLegs));
  } catch {
    // Ignore storage errors
  }
}

function toggleTableTennisBuilderLeg(label: string, modelProb: number): void {
  const existing = ttBuilderLegs.findIndex((l) => l.label === label);
  if (existing >= 0) {
    ttBuilderLegs.splice(existing, 1);
  } else {
    ttBuilderLegs.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      label,
      modelProb,
      singleOdds: null,
    });
  }
  saveTtBuilderLegs();
  updateTableTennisBuilder();
}

function addTableTennisBuilderLeg(label: string, modelProb: number): void {
  const existing = ttBuilderLegs.findIndex((l) => l.label === label);
  const leg: BetBuilderLeg = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    label,
    modelProb,
    singleOdds: null,
  };
  if (existing >= 0) {
    ttBuilderLegs[existing] = leg;
  } else {
    ttBuilderLegs.push(leg);
  }
  saveTtBuilderLegs();
  updateTableTennisBuilder();
}

function updateTableTennisBuilder(): void {
  const listEl = getEl('tt-builder-legs-list');
  listEl.innerHTML = '';

  if (ttBuilderLegs.length === 0) {
    listEl.innerHTML =
      '<span class="match-empty">No legs in slip yet — click any "+ Pick" button above (Full Match or Set 2 Advance) to build a Table Tennis parlay.</span>';
  } else {
    ttBuilderLegs.forEach((leg, idx) => {
      const row = document.createElement('div');
      row.className = 'builder-leg-item';
      const labelSpan = document.createElement('span');
      labelSpan.textContent = leg.label;

      const right = document.createElement('div');
      right.className = 'builder-leg-right';
      const probSpan = document.createElement('span');
      probSpan.className = 'muted-text';
      probSpan.textContent = `Model ${fmtPct(leg.modelProb)}`;

      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'btn ghost small';
      rmBtn.textContent = 'Remove';
      rmBtn.addEventListener('click', () => {
        ttBuilderLegs.splice(idx, 1);
        saveTtBuilderLegs();
        updateTableTennisBuilder();
      });

      right.appendChild(probSpan);
      right.appendChild(rmBtn);
      row.appendChild(labelSpan);
      row.appendChild(right);
      listEl.appendChild(row);
    });
  }

  const offeredOdds = readNum('tt-builder-offered-odds');
  const corr = Number(getSelect('tt-builder-correlation').value) || 0;
  const { bankroll, kellyMultiplier } = getBankrollSettings();

  const res = evaluateBetBuilder({
    legs: ttBuilderLegs,
    offeredOdds,
    correlationAdjust: corr,
    bankroll,
    kellyMultiplier,
  });

  if (res.legCount === 0) {
    getEl('tt-builder-model-prob').textContent = '—';
    getEl('tt-builder-fair-odds').textContent = '—';
    const evEl = getEl('tt-builder-ev-stake');
    evEl.textContent = '—';
    evEl.classList.remove('pos', 'neg');
    return;
  }

  getEl('tt-builder-model-prob').textContent = `${fmtPct(res.adjustedProb)} (${res.legCount} ${res.legCount === 1 ? 'leg' : 'legs'})`;
  getEl('tt-builder-fair-odds').textContent = fmtOdds(res.fairCombinedOdds);

  const evEl = getEl('tt-builder-ev-stake');
  evEl.textContent = `${fmtSignedPct(res.ev)} / ${fmtStake(res.suggestedStake)}`;
  evEl.classList.toggle('pos', res.ev !== null && res.ev > 0);
  evEl.classList.toggle('neg', res.ev !== null && res.ev < 0);
}

function updateActive(): void {
  if (activeTab === 'football') {
    updateFootball();
  } else if (activeTab === 'basketball') {
    updateBasketball();
  } else if (activeTab === 'table-tennis') {
    updateTableTennis();
  } else {
    updateNbaProp();
    updateBetBuilder();
  }
}

const ACTIVE_TAB_STORAGE_KEY = 'sports_prob_calc_active_tab_v1';
const UI_PREFS_STORAGE_KEY = 'sports_prob_calc_ui_prefs_v1';

function saveUiPref(key: string, value: string): void {
  try {
    const raw = window.localStorage.getItem(UI_PREFS_STORAGE_KEY);
    const prefs = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    prefs[key] = value;
    window.localStorage.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

function loadUiPrefs(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(UI_PREFS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function switchTab(tab: ActiveTab): void {
  activeTab = tab;
  try {
    window.localStorage.setItem(ACTIVE_TAB_STORAGE_KEY, tab);
    if (window.location.hash !== `#${tab}`) {
      window.history.replaceState(null, '', `#${tab}`);
    }
  } catch {
    // Ignore storage/history errors
  }
  const tabs: Array<{ key: ActiveTab; btnId: string; panelId: string }> = [
    { key: 'football', btnId: 'tab-football', panelId: 'panel-football' },
    { key: 'basketball', btnId: 'tab-basketball', panelId: 'panel-basketball' },
    { key: 'table-tennis', btnId: 'tab-table-tennis', panelId: 'panel-table-tennis' },
    { key: 'nba-props', btnId: 'tab-nba-props', panelId: 'panel-nba-props' },
  ];
  for (const t of tabs) {
    const isActive = t.key === tab;
    getEl(t.btnId).classList.toggle('active', isActive);
    getEl(t.btnId).setAttribute('aria-selected', String(isActive));
    getEl(t.panelId).classList.toggle('hidden', !isActive);
  }
  updateActive();
  if (tab === 'football' || tab === 'basketball') {
    if (!liveState[tab].data) {
      void loadLiveLeague(tab);
    }
    if (!sportPicksState[tab].loaded) {
      void loadSportPicks(tab);
    }
  } else if (tab === 'table-tennis') {
    if (!ttLiveData) {
      void loadTableTennisFeed();
    }
  } else if (tab === 'nba-props' && nbaTeamsCache.length === 0) {
    void loadNbaPropTeams();
  }
}

async function loadPickIntoCalculator(pick: SportBetSuggestion): Promise<void> {
  const prefix = pick.sport === 'football' ? 'fb' : 'bb';
  const leagueSel = getSelect(`${prefix}-league`);
  if (leagueSel.value !== pick.league && Array.from(leagueSel.options).some((o) => o.value === pick.league)) {
    leagueSel.value = pick.league;
  }

  if (!liveState[pick.sport].data || liveState[pick.sport].data?.league !== pick.league) {
    await loadLiveLeague(pick.sport);
  }

  liveState[pick.sport].selectedMatchId = pick.matchId;
  const data = liveState[pick.sport].data;
  const match = data?.matches.find((m) => m.id === pick.matchId) ?? null;

  let resolvedHomeId = pick.homeTeamId;
  let resolvedAwayId = pick.awayTeamId;
  if (match) {
    const resolved = ensureMatchTeamsInState(pick.sport, match);
    resolvedHomeId = resolved.homeId;
    resolvedAwayId = resolved.awayId;
  } else {
    getSelect(`${prefix}-home-team`).value = pick.homeTeamId;
    getSelect(`${prefix}-away-team`).value = pick.awayTeamId;
  }

  if (pick.sport === 'football') {
    selectedFootballMatch = match;
    if (match?.odds?.homeDecimal) getInput('fb-odds-1').value = match.odds.homeDecimal.toFixed(2);
    if (match?.odds?.drawDecimal) getInput('fb-odds-x').value = match.odds.drawDecimal.toFixed(2);
    if (match?.odds?.awayDecimal) getInput('fb-odds-2').value = match.odds.awayDecimal.toFixed(2);
    applyFootballTeams(resolvedHomeId, resolvedAwayId);
  } else {
    if (match?.odds?.homeDecimal) getInput('bb-odds-home').value = match.odds.homeDecimal.toFixed(2);
    if (match?.odds?.awayDecimal) getInput('bb-odds-away').value = match.odds.awayDecimal.toFixed(2);
    if (pick.spreadLine !== null && pick.spreadLine !== undefined) {
      getInput('bb-spread-line').value = pick.spreadLine.toFixed(1);
    }
    if (pick.totalLine !== null && pick.totalLine !== undefined) {
      getInput('bb-total-line').value = pick.totalLine.toFixed(1);
    }
    if (match) syncBasketballLiveMatch(match, pick.league);
    applyBasketballTeams(resolvedHomeId, resolvedAwayId);
  }

  if (data) {
    renderMatchStrip(pick.sport, data.matches);
  }

  const enrichedLeague = match?.leagueKey || pick.league || getSelect(`${prefix}-league`).value;
  if (pick.matchId) {
    void loadEnrichedLiveGame(pick.sport, enrichedLeague, pick.matchId);
  }

  const targetId = pick.sport === 'football' ? 'fb-expected-goals' : 'bb-proj-score';
  getEl(targetId).scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function renderSportPicks(sport: SportKey): void {
  const prefix = sport === 'football' ? 'fb' : 'bb';
  const listEl = getEl(`${prefix}-picks-list`);
  const state = sportPicksState[sport];
  const filtered = state.picks.filter((p) => {
    if (sport === 'football' && !matchesFbLeagueFilter(p.league, p.leagueName)) return false;
    if (state.filter === 'live') return p.state === 'in';
    if (state.filter === 'upcoming') return p.state === 'pre';
    if (state.filter === 'ev') return p.ev !== null && p.ev > 0;
    return true;
  });

  listEl.innerHTML = '';
  if (filtered.length === 0) {
    const emptyMsg =
      state.filter === 'live'
        ? `No LIVE ${sport} matches with active standings data right now — switch to "Top Events" or "All".`
        : state.filter === 'ev'
          ? `No live +EV bookmaker odds matched right now — switch to "All" to see top model leans.`
          : `No live or scheduled ${sport} matches found across scanned leagues right now.`;
    listEl.innerHTML = `<span class="match-empty">${emptyMsg}</span>`;
    return;
  }

  for (const p of filtered.slice(0, 12)) {
    const card = document.createElement('div');
    card.className = p.state === 'in' ? 'pick-card is-live' : 'pick-card';

    const verdictClass =
      p.verdict === 'LIVE VALUE' ? 'live-val' : p.verdict === 'VALUE BET' ? 'val-bet' : 'lean';
    const matchupTitle =
      sport === 'football'
        ? `${p.homeTeamName} vs ${p.awayTeamName}`
        : `${p.awayTeamName} @ ${p.homeTeamName}`;
    const scoreBadge =
      p.state === 'in'
        ? `<span class="pick-score-badge">${sport === 'football' ? `${p.homeScore}–${p.awayScore}` : `${p.awayScore}–${p.homeScore}`}</span>`
        : '';
    const oddsHtml = p.bookOdds ? `<span>Odds ${p.bookOdds.toFixed(2)}</span>` : '';
    const evHtml =
      p.ev !== null
        ? `<span class="${p.ev > 0 ? 'pos' : ''}">EV ${fmtSignedPct(p.ev)}</span>`
        : `<span class="pos">Lean ${fmtPct(p.modelProb)}</span>`;
    const timeText = p.state === 'in' ? `LIVE • ${p.statusText}` : p.statusText;

    card.innerHTML = `
      <div class="pick-card-top">
        <span class="pick-league-pill">${p.leagueName}</span>
        <span class="pick-verdict-pill ${verdictClass}">${p.verdict}</span>
      </div>
      <div class="pick-matchup">
        <span>${matchupTitle}</span>
        ${scoreBadge}
      </div>
      <div class="pick-rec-box">
        <span class="pick-rec-label">${p.pickLabel}</span>
        <span class="pick-rec-market">${p.marketGroup}</span>
      </div>
      <div class="pick-metrics">
        <span>Model ${fmtPct(p.modelProb)}</span>
        <span>Fair ${p.fairOdds.toFixed(2)}</span>
        ${oddsHtml}
        ${evHtml}
      </div>
      <p class="pick-summary">${p.summary}</p>
      <div class="pick-card-foot">
        <span class="pick-time ${p.state === 'in' ? 'live' : ''}">${timeText}</span>
        <button type="button" class="btn secondary small pick-load-btn">Load Match</button>
      </div>
    `;

    const loadBtn = card.querySelector<HTMLButtonElement>('.pick-load-btn');
    loadBtn?.addEventListener('click', () => {
      void loadPickIntoCalculator(p);
    });

    listEl.appendChild(card);
  }
}

let bbSafeAltPicks: BasketballSafeAltPick[] = [];
let bbSafeAltFilter: 'all' | 'spread' | 'total' | 'live' = 'all';
let fbSafeFarmPicks: FootballSafeFarmPick[] = [];
let fbSafeFarmFilter: 'all' | 'dc' | 'total' | 'pressure' = 'all';
let fbLeagueFilter = 'all';

function matchesFbLeagueFilter(leagueKey: string, leagueName: string): boolean {
  if (fbLeagueFilter === 'all') return true;
  if (fbLeagueFilter === 'uefa') return leagueKey.includes('uefa') || /champions|europa/i.test(leagueName);
  return leagueKey === fbLeagueFilter;
}

function renderFootballSafeFarmPicks(): void {
  const listEl = document.getElementById('fb-safe-list');
  const statusEl = document.getElementById('fb-safe-status');
  if (!listEl || !statusEl) return;

  const scoped = fbSafeFarmPicks.filter((p) => matchesFbLeagueFilter(p.league, p.leagueName));
  const filtered = scoped.filter((p) => {
    if (fbSafeFarmFilter === 'dc') return p.category === 'dc';
    if (fbSafeFarmFilter === 'total') return p.category === 'total';
    if (fbSafeFarmFilter === 'pressure') return p.category === 'pressure';
    return true;
  });

  const presCount = scoped.filter((p) => p.category === 'pressure').length;
  statusEl.textContent =
    scoped.length > 0
      ? `${scoped.length} safe spots • ${presCount} Live Pressure`
      : 'No Safe Football spots right now';

  listEl.innerHTML = '';
  if (filtered.length === 0) {
    listEl.innerHTML = '<span class="match-empty">No matching Safe Football Farm spots right now — switch filter or refresh.</span>';
    return;
  }

  for (const p of filtered.slice(0, 12)) {
    const card = document.createElement('div');
    card.className = p.state === 'in' ? 'pick-card is-live' : 'pick-card';
    const scoreBadge =
      p.state === 'in' ? `<span class="pick-score-badge">${p.homeScore}–${p.awayScore}</span>` : '';
    const isPres = p.category === 'pressure';
    const timeText = p.state === 'in' ? `LIVE • ${p.statusText}` : p.statusText;

    card.innerHTML = `
      <div class="pick-card-top">
        <span class="pick-league-pill">${p.leagueName} • ${p.strategyTag}</span>
        <span class="pick-verdict-pill ${isPres ? 'live-val' : 'val-bet'}">${isPres ? 'LIVE PRESSURE' : 'SAFE FARM'}</span>
      </div>
      <div class="pick-matchup">
        <span>${p.homeTeamName} vs ${p.awayTeamName}</span>
        ${scoreBadge}
      </div>
      <div class="pick-rec-box">
        <span class="pick-rec-label">${p.pickLabel}</span>
        <span class="pick-rec-market">xG ${p.expectedTotalXg.toFixed(2)}</span>
      </div>
      <div class="pick-metrics">
        <span class="pos">Hit ${fmtPct(p.modelProb)}</span>
        <span>Fair ${p.fairOdds.toFixed(2)}</span>
        <span class="pos">Take ≥${p.targetMinOdds.toFixed(2)}</span>
      </div>
      <p class="pick-summary">${p.summary}</p>
      <div class="pick-card-foot">
        <span class="pick-time ${p.state === 'in' ? 'live' : ''}">${timeText}</span>
        <button type="button" class="btn secondary small fb-safe-load-btn">Load Match</button>
      </div>
    `;

    card.querySelector<HTMLButtonElement>('.fb-safe-load-btn')?.addEventListener('click', () => {
      void loadPickIntoCalculator({
        id: p.id,
        sport: 'football',
        league: p.league,
        leagueName: p.leagueName,
        matchId: p.matchId,
        homeTeamId: p.homeTeamId,
        homeTeamName: p.homeTeamName,
        awayTeamId: p.awayTeamId,
        awayTeamName: p.awayTeamName,
        homeScore: p.homeScore,
        awayScore: p.awayScore,
        state: p.state,
        statusText: p.statusText,
        liveMinute: p.liveMinute,
        pickLabel: p.pickLabel,
        marketGroup: p.strategyTag,
        modelProb: p.modelProb,
        fairOdds: p.fairOdds,
        bookOdds: p.targetMinOdds,
        ev: 0.03,
        edge: 0.03,
        verdict: 'VALUE BET',
        summary: p.summary,
      });
    });

    listEl.appendChild(card);
  }
}

function renderBasketballSafeAltPicks(): void {
  const listEl = document.getElementById('bb-safe-list');
  const statusEl = document.getElementById('bb-safe-status');
  if (!listEl || !statusEl) return;

  const filtered = bbSafeAltPicks.filter((p) => {
    if (bbSafeAltFilter === 'spread') return p.category === 'spread';
    if (bbSafeAltFilter === 'total') return p.category === 'total';
    if (bbSafeAltFilter === 'live') return p.state === 'in';
    return true;
  });

  const spCount = bbSafeAltPicks.filter((p) => p.category === 'spread').length;
  const totCount = bbSafeAltPicks.filter((p) => p.category === 'total').length;
  statusEl.textContent =
    bbSafeAltPicks.length > 0
      ? `${bbSafeAltPicks.length} safe spots • ${spCount} Spread • ${totCount} Total`
      : 'No 68%–76% Safe Alt spots right now';

  listEl.innerHTML = '';
  if (filtered.length === 0) {
    listEl.innerHTML = '<span class="match-empty">No matching Safe Alt Basketball picks right now — switch filter or refresh.</span>';
    return;
  }

  for (const p of filtered.slice(0, 12)) {
    const card = document.createElement('div');
    card.className = p.state === 'in' ? 'pick-card is-live' : 'pick-card';
    const scoreBadge =
      p.state === 'in' ? `<span class="pick-score-badge">${p.awayScore}–${p.homeScore}</span>` : '';
    const timeText = p.state === 'in' ? `LIVE • ${p.statusText}` : p.statusText;
    const isCold = p.strategyTag === 'COLD Q1 LIVE OVER';

    card.innerHTML = `
      <div class="pick-card-top">
        <span class="pick-league-pill">${p.leagueName} • ${p.strategyTag}</span>
        <span class="pick-verdict-pill ${isCold ? 'live-val' : 'val-bet'}">${isCold ? 'LIVE +EV' : 'SAFE FARM'}</span>
      </div>
      <div class="pick-matchup">
        <span>${p.awayTeamName} @ ${p.homeTeamName}</span>
        ${scoreBadge}
      </div>
      <div class="pick-rec-box">
        <span class="pick-rec-label">${p.pickLabel}</span>
        <span class="pick-rec-market">${p.category === 'spread' ? 'Alt Spread' : 'Alt Total'}</span>
      </div>
      <div class="pick-metrics">
        <span class="pos">Hit ${fmtPct(p.modelProb)}</span>
        <span>Fair ${p.fairOdds.toFixed(2)}</span>
        <span class="pos">Take ≥${p.targetMinOdds.toFixed(2)}</span>
        <span>Proj ${p.expectedAway}–${p.expectedHome}</span>
      </div>
      <p class="pick-summary">${p.summary}</p>
      <div class="pick-card-foot">
        <span class="pick-time ${p.state === 'in' ? 'live' : ''}">${timeText}</span>
        <button type="button" class="btn secondary small bb-safe-load-btn">Load Alt Line</button>
      </div>
    `;

    card.querySelector<HTMLButtonElement>('.bb-safe-load-btn')?.addEventListener('click', () => {
      void loadPickIntoCalculator({
        id: p.id,
        sport: 'basketball',
        league: p.league,
        leagueName: p.leagueName,
        matchId: p.matchId,
        homeTeamId: p.homeTeamId,
        homeTeamName: p.homeTeamName,
        awayTeamId: p.awayTeamId,
        awayTeamName: p.awayTeamName,
        homeScore: p.homeScore,
        awayScore: p.awayScore,
        state: p.state,
        statusText: p.statusText,
        liveMinute: null,
        pickLabel: p.pickLabel,
        marketGroup: p.category === 'spread' ? 'Spread' : 'Total',
        modelProb: p.modelProb,
        fairOdds: p.fairOdds,
        bookOdds: p.targetMinOdds,
        ev: 0.03,
        edge: 0.03,
        verdict: 'VALUE BET',
        summary: p.summary,
        spreadLine: p.category === 'spread' ? p.altLine : null,
        totalLine: p.category === 'total' ? p.altLine : null,
      });
    });

    listEl.appendChild(card);
  }
}

async function loadSportPicks(sport: SportKey, forceRefresh = false): Promise<void> {
  const prefix = sport === 'football' ? 'fb' : 'bb';
  const statusEl = getEl(`${prefix}-picks-status`);
  const listEl = getEl(`${prefix}-picks-list`);
  statusEl.textContent = `Scanning ${sport} leagues...`;
  if (!sportPicksState[sport].loaded || forceRefresh) {
    listEl.innerHTML = `<span class="match-empty">Scanning live &amp; upcoming ${sport} matches across top leagues...</span>`;
  }

  try {
    const res = await fetch(`/api/suggestions?sport=${encodeURIComponent(sport)}${forceRefresh ? '&refresh=1' : ''}`);
    const payload = (await res.json()) as {
      picks?: SportBetSuggestion[];
      safeAltPicks?: BasketballSafeAltPick[];
      footballSafePicks?: FootballSafeFarmPick[];
      liveCount?: number;
      leaguesScanned?: number;
      error?: string;
    };
    if (!res.ok || !payload.picks) {
      throw new Error(payload.error || `Request failed (${res.status})`);
    }
    sportPicksState[sport].picks = payload.picks;
    sportPicksState[sport].loaded = true;
    const liveCount = payload.liveCount ?? payload.picks.filter((p) => p.state === 'in').length;
    statusEl.textContent = `${liveCount} live • ${payload.picks.length} picks (${payload.leaguesScanned ?? 0} leagues)`;
    renderSportPicks(sport);
    if (sport === 'basketball') {
      bbSafeAltPicks = payload.safeAltPicks ?? [];
      renderBasketballSafeAltPicks();
    } else if (sport === 'football') {
      fbSafeFarmPicks = payload.footballSafePicks ?? [];
      renderFootballSafeFarmPicks();
    }
  } catch (err) {
    statusEl.textContent = 'Picks unavailable';
    listEl.innerHTML = `<span class="match-empty">Could not load ${sport} picks (${err instanceof Error ? err.message : 'error'}).</span>`;
  }
}

const PROP_MARKET_LABELS: Record<NbaPropMarket, string> = {
  pts: 'PTS',
  reb: 'REB',
  ast: 'AST',
  threes: '3PM',
  pa: 'PTS+AST',
  pr: 'PTS+REB',
  ra: 'REB+AST',
  pra: 'PRA',
  stl: 'STL',
  blk: 'BLK',
  sb: 'STL+BLK',
  to: 'TO',
};

const PROP_MARKET_FULL_NAMES: Record<NbaPropMarket, string> = {
  pts: 'Points',
  reb: 'Rebounds',
  ast: 'Assists',
  threes: 'Threes',
  pa: 'Points + Assists',
  pr: 'Points + Rebounds',
  ra: 'Rebounds + Assists',
  pra: 'Points + Rebounds + Assists',
  stl: 'Steals',
  blk: 'Blocks',
  sb: 'Stl+Blk',
  to: 'Turnovers',
};

function selectBestMarketForPlayer(stats: NbaPlayerSeasonStats): NbaPropMarket {
  const games = stats.recentGames;
  if (games.length < 3) return 'pts';

  const markets: Array<{ key: NbaPropMarket; avg: number; minThreshold: number }> = [
    { key: 'pts', avg: stats.pts, minThreshold: 6 },
    { key: 'reb', avg: stats.reb, minThreshold: 3.5 },
    { key: 'ast', avg: stats.ast, minThreshold: 3.0 },
    { key: 'pra', avg: stats.pra, minThreshold: 12 },
    { key: 'threes', avg: stats.threesAvg, minThreshold: 1.2 },
  ];

  let bestMarket: NbaPropMarket = 'pts';
  let bestScore = -Infinity;

  for (const m of markets) {
    if (m.avg < m.minThreshold) continue;
    const line = Math.max(0.5, Math.floor(m.avg) - 0.5);
    const vals = games.map((g) => getGameStatForMarket(g, m.key));
    const last5 = vals.slice(-5);
    const l10Hit = vals.filter((v) => v > line).length / vals.length;
    const l5Avg = last5.reduce((a, b) => a + b, 0) / last5.length;
    const formBoost = (l5Avg - line) / Math.max(1, line);
    const score = l10Hit * 0.7 + formBoost * 0.3;
    if (score > bestScore) {
      bestScore = score;
      bestMarket = m.key;
    }
  }
  return bestMarket;
}

function renderProjectionAnalysisCard(res: PlayerPropResult): void {
  const card = getEl('prop-projection-card');
  const playerName = getInput('prop-player-name').value.trim() || 'Player';
  const market = getSelect('prop-market').value as NbaPropMarket;
  const line = readNum('prop-line') ?? 0;
  const seasonAvg = readNum('prop-season-avg') ?? res.projectedMean;
  const unitName = PROP_MARKET_FULL_NAMES[market].toLowerCase();

  // Compute blended projection using L5, L10, and minutes-adjusted season mean
  const games = currentNbaPlayerStats?.recentGames ?? [];
  let displayProjection = res.projectedMean;
  let analysisHtml = '';

  if (games.length > 0) {
    const vals = games.map((g) => getGameStatForMarket(g, market));
    const l10Avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    const last5 = vals.slice(-5);
    const l5Avg = last5.reduce((a, b) => a + b, 0) / last5.length;
    const hits = vals.filter((v) => v > line).length;
    const minVal = Math.min(...vals);
    const maxVal = Math.max(...vals);
    const recentMinAvg = games.slice(-5).reduce((a, g) => a + g.min, 0) / Math.max(1, Math.min(5, games.length));

    displayProjection = Number((res.projectedMean * 0.45 + l10Avg * 0.3 + l5Avg * 0.25).toFixed(1));
    const diff = displayProjection - line;
    const lean = diff >= 0 ? `Over ${line}` : `Under ${line}`;
    const diffLabel = `${Math.abs(diff).toFixed(1)} ${diff >= 0 ? 'above' : 'below'} the 1xBet line`;

    let matchupContext = '';
    if (selectedPropMatch) {
      const selectedTeamId = getSelect('prop-nba-team').value;
      const oppId =
        selectedTeamId === selectedPropMatch.homeTeamId ? selectedPropMatch.awayTeamId : selectedPropMatch.homeTeamId;
      const oppTeam = nbaTeamsCache.find((t) => t.id === oppId);
      if (oppTeam) {
        matchupContext = ` ${oppTeam.name} allows ${oppTeam.avgAllowed.toFixed(1)} points/game (${oppTeam.record}).`;
      }
    }

    analysisHtml = `Model projects ${playerName} at ${displayProjection.toFixed(1)} ${unitName} — ${diffLabel}, leaning ${lean}. Recent form: ${l5Avg.toFixed(1)} over the last ${last5.length}, ${l10Avg.toFixed(1)} over the last ${vals.length} vs a ${seasonAvg.toFixed(1)} season average. Cleared ${line} in ${hits} of his last ${vals.length} games (range ${minVal}–${maxVal}), logging ${recentMinAvg.toFixed(1)} minutes/game recently.${matchupContext}`;
  } else {
    const diff = displayProjection - line;
    const lean = diff >= 0 ? `Over ${line}` : `Under ${line}`;
    analysisHtml = `Model projects ${playerName} at ${displayProjection.toFixed(1)} ${unitName} vs the ${line} line (leaning ${lean}, ${fmtPct(diff >= 0 ? res.overProb : res.underProb)} probability). Select a live NBA player above to unlock L5/L10 form and opponent matchup analysis.`;
  }

  getEl('proj-matchup-line').textContent = selectedPropMatch
    ? `${selectedPropMatch.awayTeamName} @ ${selectedPropMatch.homeTeamName}`
    : `${playerName} • Single Prop Projection`;
  getEl('proj-kickoff').textContent = selectedPropMatch ? selectedPropMatch.statusText : 'Live Model';
  getEl('proj-market-name').textContent = PROP_MARKET_FULL_NAMES[market];

  const bigNum = getEl('proj-big-num');
  bigNum.textContent = displayProjection.toFixed(1);
  bigNum.style.color = displayProjection >= line ? '#4ade80' : '#f87171';
  getEl('proj-big-unit').textContent = unitName;
  getEl('proj-book-line').textContent = line.toFixed(1);
  getEl('proj-analysis-text').textContent = analysisHtml;

  card.classList.remove('hidden');
}

function applyPlayerStatToMarket(): void {
  if (!currentNbaPlayerStats) return;
  const market = getSelect('prop-market').value as NbaPropMarket;
  const s = currentNbaPlayerStats;
  let avg = s.pts;
  if (market === 'reb') avg = s.reb;
  else if (market === 'ast') avg = s.ast;
  else if (market === 'pra') avg = s.pra;
  else if (market === 'pr') avg = s.pr;
  else if (market === 'pa') avg = s.pa;
  else if (market === 'ra') avg = s.ra;
  else if (market === 'stl') avg = s.stl;
  else if (market === 'blk') avg = s.blk;
  else if (market === 'sb') avg = s.sb;
  else if (market === 'to') avg = s.to;
  else if (market === 'threes') avg = s.threesAvg > 0 ? s.threesAvg : Number(Math.max(0.5, (s.pts * (s.threePct / 100)) / 4.2).toFixed(1));

  getInput('prop-season-avg').value = Math.max(0.1, avg).toFixed(1);
  getInput('prop-line').value = Math.max(0.5, Math.floor(avg) - 0.5).toFixed(1);
  if (s.min > 0) {
    getInput('prop-season-min').value = s.min.toFixed(1);
    getInput('prop-expected-min').value = s.min.toFixed(1);
  }
  updateNbaProp();
}

function getGameStatForMarket(g: NbaPlayerGameLogEntry, market: NbaPropMarket): number {
  switch (market) {
    case 'pts':
      return g.pts;
    case 'reb':
      return g.reb;
    case 'ast':
      return g.ast;
    case 'pra':
      return g.pra;
    case 'pr':
      return g.pr;
    case 'pa':
      return g.pa;
    case 'ra':
      return g.ra;
    case 'threes':
      return g.threes;
    case 'stl':
      return g.stl;
    case 'blk':
      return g.blk;
    case 'sb':
      return g.sb;
    case 'to':
      return g.to;
  }
}

function nbaHeadshotFallbackUrl(athleteId: string): string {
  return `https://a.espncdn.com/combiner/i?img=/i/headshots/nba/players/full/${encodeURIComponent(athleteId)}.png&w=320&h=232`;
}

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'NBA';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

function syncPropLabMarketTabs(activeMarket: NbaPropMarket): void {
  const tabs = document.querySelectorAll<HTMLButtonElement>('#prop-lab-market-tabs .prop-lab-market-tab');
  tabs.forEach((btn) => {
    const isMatch = btn.dataset.market === activeMarket;
    btn.classList.toggle('active', isMatch);
    btn.setAttribute('aria-pressed', String(isMatch));
  });
}

function renderPropLabHeader(): void {
  const market = getSelect('prop-market').value as NbaPropMarket;
  syncPropLabMarketTabs(market);

  const nameEl = getEl('prop-lab-player-name');
  const vitalsEl = getEl('prop-lab-vitals');
  const matchupEl = getEl('prop-lab-matchup-meta');
  const injuryEl = getEl('prop-lab-injury-badge');
  const headshotEl = document.getElementById('prop-lab-headshot') as HTMLImageElement | null;
  const fallbackEl = getEl('prop-lab-avatar-fallback');
  const teamLogoEl = document.getElementById('prop-lab-team-logo') as HTMLImageElement | null;
  const statStripEl = getEl('prop-lab-stat-strip');
  const hrPctEl = getEl('prop-lab-hitrate-pct');
  const hrFracEl = getEl('prop-lab-hitrate-frac');
  const hrSubEl = getEl('prop-lab-hitrate-sub');

  const stats = currentNbaPlayerStats;
  const meta = currentNbaPlayerMeta;
  const playerName =
    stats?.name || meta?.name || getInput('prop-player-name').value.trim() || 'Search or Pick a Player';

  nameEl.textContent = playerName;

  const injury = meta?.injuryStatus ?? null;
  if (injury) {
    injuryEl.textContent = injury;
    injuryEl.classList.remove('hidden');
  } else {
    injuryEl.classList.add('hidden');
  }

  // Portrait headshot & fallback
  const athleteId = stats?.athleteId || meta?.id || '';
  const headshotUrl = stats?.headshot || meta?.headshot || (athleteId ? nbaHeadshotFallbackUrl(athleteId) : '');
  fallbackEl.textContent = initialsFromName(playerName);
  if (headshotEl && headshotUrl) {
    if (headshotEl.src !== headshotUrl) {
      headshotEl.onload = () => {
        headshotEl.classList.remove('hidden');
        fallbackEl.classList.add('hidden');
      };
      headshotEl.onerror = () => {
        headshotEl.classList.add('hidden');
        fallbackEl.classList.remove('hidden');
      };
      headshotEl.src = headshotUrl;
      headshotEl.alt = playerName;
    } else if (headshotEl.complete && headshotEl.naturalWidth > 0) {
      headshotEl.classList.remove('hidden');
      fallbackEl.classList.add('hidden');
    }
  } else if (headshotEl) {
    headshotEl.classList.add('hidden');
    fallbackEl.classList.remove('hidden');
  }

  // Team logo badge
  const teamLogo = stats?.teamLogo || meta?.teamLogo || '';
  if (teamLogoEl && teamLogo) {
    teamLogoEl.src = teamLogo;
    teamLogoEl.classList.remove('hidden');
    teamLogoEl.onerror = () => teamLogoEl.classList.add('hidden');
  } else if (teamLogoEl) {
    teamLogoEl.classList.add('hidden');
  }

  // Vitals row: Position • Height • Age • Jersey
  const pos = stats?.position || meta?.position || '';
  const height = stats?.displayHeight || meta?.displayHeight || '';
  const age = stats?.age ?? meta?.age ?? null;
  const jersey = meta?.jersey ? `#${meta.jersey}` : '';
  const vitalsParts = [pos, height, age ? `${age} yrs` : '', jersey].filter(Boolean);
  if (vitalsParts.length > 0) {
    vitalsEl.textContent = vitalsParts.join('  •  ');
  } else if (stats) {
    vitalsEl.textContent = `${stats.gp} GP  •  ${stats.fgPct.toFixed(1)}% FG  •  ${stats.threePct.toFixed(1)}% 3P`;
  } else {
    vitalsEl.textContent = 'Type a name above or select a live NBA game to load headshot, vitals & L10 trends';
  }

  // Matchup meta
  const teamAbbr = stats?.teamAbbr || meta?.teamAbbr || '';
  const teamName = stats?.teamName || meta?.teamName || '';
  if (selectedPropMatch) {
    matchupEl.textContent = `${selectedPropMatch.awayTeamName} @ ${selectedPropMatch.homeTeamName} • ${selectedPropMatch.statusText}`;
    matchupEl.classList.remove('hidden');
  } else if (teamName || teamAbbr) {
    matchupEl.textContent = teamAbbr && teamName ? `${teamAbbr} • ${teamName}` : teamName || teamAbbr;
    matchupEl.classList.remove('hidden');
  } else {
    matchupEl.classList.add('hidden');
  }

  // Stat Strip (PTS, AST, REB, 3PM, MIN | STL, BLK, TO) with L10-vs-Season delta pills
  if (!stats) {
    statStripEl.innerHTML = '';
    hrPctEl.textContent = '—';
    hrPctEl.style.color = '#94a3b8';
    hrFracEl.textContent = '';
    hrSubEl.textContent = 'Select player for L10';
    return;
  }

  const games = stats.recentGames ?? [];
  const safeNum = (v: unknown, fb = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fb);
  const avgOf = (fn: (g: NbaPlayerGameLogEntry) => unknown, fallback: number): number => {
    const fb = safeNum(fallback, 0);
    if (games.length === 0) return fb;
    const valid = games.map((g) => fn(g)).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    if (valid.length === 0) return fb;
    return valid.reduce((acc, v) => acc + v, 0) / valid.length;
  };

  const sPts = safeNum(stats.pts);
  const sAst = safeNum(stats.ast);
  const sReb = safeNum(stats.reb);
  const s3pm = safeNum(stats.threesAvg);
  const sMin = safeNum(stats.min);
  const sStl = safeNum(stats.stl);
  const sBlk = safeNum(stats.blk);
  const sTo = safeNum(stats.to);

  const statCols: Array<{
    label: string;
    market: NbaPropMarket | null;
    val: number;
    delta: number;
    secondary?: boolean;
    divider?: boolean;
  }> = [
    { label: 'PTS', market: 'pts', val: avgOf((g) => g.pts, sPts), delta: avgOf((g) => g.pts, sPts) - sPts },
    { label: 'AST', market: 'ast', val: avgOf((g) => g.ast, sAst), delta: avgOf((g) => g.ast, sAst) - sAst },
    { label: 'REB', market: 'reb', val: avgOf((g) => g.reb, sReb), delta: avgOf((g) => g.reb, sReb) - sReb },
    {
      label: '3PM',
      market: 'threes',
      val: avgOf((g) => g.threes, s3pm),
      delta: avgOf((g) => g.threes, s3pm) - s3pm,
    },
    { label: 'MIN', market: null, val: avgOf((g) => g.min, sMin), delta: avgOf((g) => g.min, sMin) - sMin },
    {
      label: 'STL',
      market: 'stl',
      val: avgOf((g) => g.stl, sStl),
      delta: avgOf((g) => g.stl, sStl) - sStl,
      secondary: true,
      divider: true,
    },
    {
      label: 'BLK',
      market: 'blk',
      val: avgOf((g) => g.blk, sBlk),
      delta: avgOf((g) => g.blk, sBlk) - sBlk,
      secondary: true,
    },
    {
      label: 'TO',
      market: 'to',
      val: avgOf((g) => g.to, sTo),
      delta: avgOf((g) => g.to, sTo) - sTo,
      secondary: true,
    },
  ];

  statStripEl.innerHTML = '';
  for (const col of statCols) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'prop-lab-stat-col';
    if (col.market && col.market === market) btn.classList.add('active');
    if (col.secondary) btn.classList.add('secondary');
    if (col.divider) btn.classList.add('divider');

    const roundedDelta = Number(col.delta.toFixed(1));
    const deltaClass = roundedDelta > 0 ? 'up' : roundedDelta < 0 ? 'down' : 'flat';
    const arrow = roundedDelta > 0 ? '▲' : roundedDelta < 0 ? '▼' : '•';

    btn.innerHTML = `
      <span class="prop-lab-stat-lbl">${col.label}</span>
      <span class="prop-lab-stat-val">${col.val.toFixed(1)}</span>
      <span class="prop-lab-delta-pill ${deltaClass}" title="L${games.length || 10} avg vs Season avg"><span>${arrow}</span><span>${Math.abs(roundedDelta).toFixed(1)}</span></span>
    `;
    if (col.market) {
      const mKey = col.market;
      btn.addEventListener('click', () => {
        getSelect('prop-market').value = mKey;
        applyPlayerStatToMarket();
      });
    } else {
      btn.style.cursor = 'default';
    }
    statStripEl.appendChild(btn);
  }

  // Hit rate summary box
  const line = readNum('prop-line') ?? 0;
  const windowGames = propChartWindow === 5 ? games.slice(-5) : games.slice(-10);
  if (windowGames.length > 0) {
    const vals = windowGames.map((g) => getGameStatForMarket(g, market));
    const hits = vals.filter((v) => v > line).length;
    const pct = (hits / windowGames.length) * 100;
    const avgVal = vals.reduce((a, b) => a + b, 0) / vals.length;
    hrPctEl.textContent = `${pct.toFixed(1)}%`;
    hrPctEl.style.color = pct >= 60 ? '#16d34f' : pct >= 50 ? '#fbbf24' : '#ed2024';
    hrFracEl.textContent = `(${hits}/${windowGames.length})`;
    hrSubEl.textContent = `${windowGames.length} games • Avg ${avgVal.toFixed(1)} ${PROP_MARKET_FULL_NAMES[market]}`;
  } else {
    hrPctEl.textContent = '—';
    hrPctEl.style.color = '#94a3b8';
    hrFracEl.textContent = '';
    hrSubEl.textContent = `Season Avg ${(readNum('prop-season-avg') ?? 0).toFixed(1)} ${PROP_MARKET_LABELS[market]}`;
  }
}

function closeNbaSearchDropdown(): void {
  const box = getEl('nba-player-search-results');
  box.classList.add('hidden');
  getInput('nba-player-search').setAttribute('aria-expanded', 'false');
  nbaSearchHighlightIdx = -1;
}

function selectNbaSearchPlayer(p: NbaPlayerSearchResult): void {
  closeNbaSearchDropdown();
  getInput('nba-player-search').value = p.name;
  getEl('nba-player-search-clear').classList.remove('hidden');
  currentNbaPlayerMeta = p;
  nbaRosterPlayersById.set(p.id, p);

  const teamSel = getSelect('prop-nba-team');
  if (p.teamId && Array.from(teamSel.options).some((o) => o.value === p.teamId)) {
    teamSel.value = p.teamId;
  }

  // If player is in one of today's live games, link that matchup context automatically
  const liveMatch = nbaMatchesCache.find((m) => m.homeTeamId === p.teamId || m.awayTeamId === p.teamId);
  if (liveMatch) {
    selectedPropMatchId = liveMatch.id;
    selectedPropMatch = liveMatch;
    updatePropGameMarkets(true);
    renderPropMatchStrip();
  }

  void loadNbaPlayer(p.id, p.name, p);
}

function renderNbaSearchDropdown(players: NbaPlayerSearchResult[], query: string): void {
  const box = getEl('nba-player-search-results');
  const input = getInput('nba-player-search');
  nbaSearchResultsCache = players;
  nbaSearchHighlightIdx = -1;
  box.innerHTML = '';

  if (players.length === 0) {
    box.innerHTML = `<div class="nba-search-status-msg">No NBA players found matching "${query}".</div>`;
    box.classList.remove('hidden');
    input.setAttribute('aria-expanded', 'true');
    return;
  }

  players.forEach((p, idx) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'nba-search-item';
    item.setAttribute('role', 'option');
    item.dataset.idx = String(idx);

    const vitals = [p.position, p.displayHeight, p.age ? `${p.age} yrs` : '', p.jersey ? `#${p.jersey}` : '']
      .filter(Boolean)
      .join(' • ');
    const injBadge = p.injuryStatus ? `<span class="prop-lab-injury-badge">${p.injuryStatus}</span>` : '';

    item.innerHTML = `
      <div class="nba-search-item-left">
        <div class="nba-search-avatar-wrap">
          <img class="nba-search-avatar" src="${p.headshot}" alt="${p.name}" loading="lazy" />
          ${p.teamLogo ? `<img class="nba-search-team-badge" src="${p.teamLogo}" alt="" aria-hidden="true" loading="lazy" />` : ''}
        </div>
        <div style="min-width: 0;">
          <div class="nba-search-name">${p.name}</div>
          <div class="nba-search-sub">${vitals || p.teamName}</div>
        </div>
      </div>
      <div class="nba-search-item-right">
        ${injBadge}
        <span class="nba-search-team-pill">${p.teamAbbr}</span>
      </div>
    `;

    item.addEventListener('click', () => selectNbaSearchPlayer(p));
    box.appendChild(item);
  });

  box.classList.remove('hidden');
  input.setAttribute('aria-expanded', 'true');
}

async function runGlobalNbaPlayerSearch(query: string): Promise<void> {
  const trimmed = query.trim();
  const clearBtn = getEl('nba-player-search-clear');
  clearBtn.classList.toggle('hidden', trimmed.length === 0);

  if (trimmed.length < 2) {
    closeNbaSearchDropdown();
    return;
  }

  const box = getEl('nba-player-search-results');
  box.innerHTML = '<div class="nba-search-status-msg">Searching all 30 NBA rosters...</div>';
  box.classList.remove('hidden');
  getInput('nba-player-search').setAttribute('aria-expanded', 'true');

  try {
    const res = await fetch(`/api/nba/search?q=${encodeURIComponent(trimmed)}`);
    const rawText = await res.text();
    let payload: { players?: NbaPlayerSearchResult[]; error?: string } = {};
    try {
      payload = JSON.parse(rawText) as { players?: NbaPlayerSearchResult[]; error?: string };
    } catch {
      if (res.status === 404) {
        throw new Error('Server needs restart to enable /api/nba/search');
      }
      throw new Error(`Invalid server response (${res.status})`);
    }
    if (!res.ok || !payload.players) throw new Error(payload.error || 'Search failed');
    // Ignore stale response if user kept typing
    if (getInput('nba-player-search').value.trim() !== trimmed) return;
    renderNbaSearchDropdown(payload.players, trimmed);
  } catch (err) {
    box.innerHTML = `<div class="nba-search-status-msg">Search unavailable (${err instanceof Error ? err.message : 'error'}).</div>`;
  }
}

function renderPlayerPropChart(): void {
  const container = getEl('prop-chart-container');
  const banner = getEl('prop-hitrate-banner');
  const titleEl = getEl('prop-chart-title');
  const subtitleEl = getEl('prop-chart-subtitle');

  const gamesAll = currentNbaPlayerStats?.recentGames ?? [];
  const market = getSelect('prop-market').value as NbaPropMarket;
  const line = readNum('prop-line') ?? 0;
  const playerName = getInput('prop-player-name').value.trim() || 'Player';
  const mktLabel = PROP_MARKET_LABELS[market];

  if (gamesAll.length === 0) {
    banner.classList.add('hidden');
    titleEl.textContent = 'Player Game Log & Hit Rate';
    subtitleEl.textContent = 'Select a live NBA player to view their L10 bar chart & minutes trend';
    container.innerHTML =
      '<span class="match-empty">Pick a live player above (or click "Graph" on any suggested prop below) to render their green/red hit-rate bar chart.</span>';
    return;
  }

  const splitFiltered =
    propChartSplit === 'home'
      ? gamesAll.filter((g) => g.isHome === true)
      : propChartSplit === 'away'
        ? gamesAll.filter((g) => g.isHome === false)
        : gamesAll;
  const effectivePool = splitFiltered.length > 0 ? splitFiltered : gamesAll;
  const games = propChartWindow === 5 ? effectivePool.slice(-5) : effectivePool.slice(-10);

  // Back-to-Back (0-day rest) fatigue check from latest game log date
  const b2bBadge = document.getElementById('prop-b2b-badge');
  const latestGame = gamesAll[gamesAll.length - 1];
  const hoursSinceLast = latestGame?.date ? (Date.now() - new Date(latestGame.date).getTime()) / 3_600_000 : 999;
  const isB2b = Number.isFinite(hoursSinceLast) && hoursSinceLast >= 12 && hoursSinceLast <= 36;
  if (b2bBadge) {
    b2bBadge.classList.toggle('hidden', !isB2b);
  }

  const values = games.map((g) => getGameStatForMarket(g, market));
  const hits = values.filter((v) => v > line).length;
  const hitPct = (hits / values.length) * 100;
  const avgVal = values.reduce((a, b) => a + b, 0) / values.length;

  const last5Vals = effectivePool.slice(-5).map((g) => getGameStatForMarket(g, market));
  const l5Hits = last5Vals.filter((v) => v > line).length;
  const l5Pct = last5Vals.length > 0 ? (l5Hits / last5Vals.length) * 100 : 0;

  const splitNote = propChartSplit === 'home' ? 'Home' : propChartSplit === 'away' ? 'Away' : 'All';
  titleEl.textContent = `${playerName} • ${mktLabel} Line ${line} (${splitNote})`;
  subtitleEl.textContent = `Last ${games.length} ${splitNote.toLowerCase()} games • Green = Over ${line}, Red = Under ${line}, Blue line = Minutes${isB2b ? ' • Back-to-Back (0d rest)' : ''}`;

  const pctEl = getEl('prop-hitrate-pct');
  pctEl.textContent = `${hitPct.toFixed(1)}%`;
  pctEl.style.color = hitPct >= 60 ? '#4ade80' : hitPct >= 50 ? '#fbbf24' : '#f87171';
  getEl('prop-hitrate-detail').textContent = `(${hits}/${games.length} L${games.length}) • Avg ${avgVal.toFixed(1)} ${mktLabel} • L5: ${l5Pct.toFixed(0)}% (${l5Hits}/${last5Vals.length})`;
  banner.classList.remove('hidden');

  const W = 640;
  const H = 225;
  const padL = 44;
  const padR = 16;
  const padT = 26;
  const padB = 46;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxVal = Math.max(line * 1.25, ...values, 1);
  const maxMin = Math.max(40, ...games.map((g) => g.min));
  const step = plotW / games.length;
  const barW = Math.min(38, step * 0.62);

  const yForVal = (v: number): number => padT + plotH - (v / maxVal) * plotH;
  const yForMin = (m: number): number => padT + plotH * 0.72 - (m / maxMin) * (plotH * 0.62);
  const lineY = Math.max(padT, Math.min(padT + plotH, yForVal(line)));

  const barsSvg: string[] = [];
  const minPoints: string[] = [];
  const minDotsSvg: string[] = [];

  games.forEach((g, idx) => {
    const v = values[idx];
    const cx = padL + idx * step + step / 2;
    const x = cx - barW / 2;
    const y = yForVal(v);
    const h = Math.max(4, padT + plotH - y);
    const fill = v > line ? '#22c55e' : '#ef4444';

    barsSvg.push(`
      <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="${fill}" fill-opacity="0.9" />
      <text x="${cx.toFixed(1)}" y="${Math.max(y + 15, padT + plotH - 6).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-size="11" font-weight="700">${v}</text>
      <text x="${cx.toFixed(1)}" y="${(padT + plotH + 16).toFixed(1)}" text-anchor="middle" fill="#e2e8f0" font-size="10" font-weight="600">${g.opponent}</text>
      <text x="${cx.toFixed(1)}" y="${(padT + plotH + 30).toFixed(1)}" text-anchor="middle" fill="#94a3b8" font-size="9.5">${g.date}</text>
    `);

    const my = yForMin(g.min);
    minPoints.push(`${cx.toFixed(1)},${my.toFixed(1)}`);
    minDotsSvg.push(`
      <circle cx="${cx.toFixed(1)}" cy="${my.toFixed(1)}" r="3.2" fill="#0f172a" stroke="#38bdf8" stroke-width="2" />
      <text x="${cx.toFixed(1)}" y="${(my - 7).toFixed(1)}" text-anchor="middle" fill="#7dd3fc" font-size="9.5">${g.min}'</text>
    `);
  });

  container.innerHTML = `
    <svg class="prop-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${playerName} ${mktLabel} hit rate chart">
      <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#334155" stroke-width="1" />
      ${barsSvg.join('')}
      <line x1="${padL}" y1="${lineY.toFixed(1)}" x2="${W - padR}" y2="${lineY.toFixed(1)}" stroke="#f8fafc" stroke-width="1.5" stroke-dasharray="5,4" />
      <rect x="4" y="${(lineY - 10).toFixed(1)}" width="36" height="20" rx="4" fill="#f8fafc" />
      <text x="22" y="${(lineY + 4).toFixed(1)}" text-anchor="middle" fill="#0f172a" font-size="10.5" font-weight="700">${line}</text>
      <polyline points="${minPoints.join(' ')}" fill="none" stroke="#38bdf8" stroke-width="1.8" />
      ${minDotsSvg.join('')}
    </svg>
  `;
}

function sortPropArray(arr: NbaPropSuggestion[]): NbaPropSuggestion[] {
  const copy = arr.slice();
  if (propSortMode === 'hit') {
    copy.sort((a, b) => b.l10HitRate - a.l10HitRate || b.edge - a.edge);
  } else if (propSortMode === 'l5') {
    copy.sort((a, b) => b.l5HitRate - a.l5HitRate || b.l10HitRate - a.l10HitRate);
  } else {
    copy.sort((a, b) => b.edge - a.edge || b.l10HitRate - a.l10HitRate);
  }
  return copy;
}

function getSortedSuggestions(): NbaPropSuggestion[] {
  return sortPropArray(propSuggestionsCache);
}

function renderPropSuggestions(): void {
  const listEl = getEl('prop-suggestions-list');
  listEl.innerHTML = '';

  // Build team groups: use server byTeam or fallback-group from propSuggestionsCache
  let groups: NbaTeamPropGroup[] = propSuggestionsByTeamCache;
  if (groups.length === 0 && propSuggestionsCache.length > 0) {
    const teamOrder: string[] = [];
    for (const s of propSuggestionsCache) {
      if (!teamOrder.includes(s.teamId)) teamOrder.push(s.teamId);
    }
    groups = teamOrder.map((tid) => {
      const seen = new Set<string>();
      const players: NbaPropSuggestion[] = [];
      for (const s of getSortedSuggestions()) {
        if (s.teamId !== tid || seen.has(s.athleteId)) continue;
        seen.add(s.athleteId);
        players.push(s);
        if (players.length >= 5) break;
      }
      const first = players[0];
      return {
        teamId: tid,
        teamName: first?.teamName || nbaTeamsCache.find((t) => t.id === tid)?.name || `Team ${tid}`,
        teamAbbr: first?.teamAbbr || '',
        teamLogo: first?.teamLogo || '',
        players,
      };
    });
  }

  if (groups.length === 0) {
    listEl.innerHTML =
      '<span class="match-empty">Click any live NBA game above (or select an NBA team) to auto-generate 3–5 top player prop picks for each team.</span>';
    return;
  }

  for (const grp of groups) {
    const col = document.createElement('div');
    col.className = 'team-prop-col';

    const teamDisplay = grp.teamName || nbaTeamsCache.find((t) => t.id === grp.teamId)?.name || `Team ${grp.teamId}`;
    const logoHtml = grp.teamLogo
      ? `<img class="team-prop-col-logo" src="${grp.teamLogo}" alt="" aria-hidden="true" loading="lazy" />`
      : '';

    const head = document.createElement('div');
    head.className = 'team-prop-col-head';
    head.innerHTML = `
      <div class="team-prop-col-title">
        ${logoHtml}
        <strong>${teamDisplay}</strong>
      </div>
      <span class="badge">${grp.players.length} players</span>
    `;
    col.appendChild(head);

    const sortedPlayers = sortPropArray(grp.players).filter((s) => isPlayerOn1xBetProps(s));
    if (sortedPlayers.length === 0) continue;
    for (const s of sortedPlayers) {
      const card = document.createElement('div');
      card.className = 'team-prop-player-card';

      const headshot = s.headshot || nbaHeadshotFallbackUrl(s.athleteId);
      const posMeta = [s.position, s.jersey ? `#${s.jersey}` : ''].filter(Boolean).join(' • ');
      const verdict = s.verdict || (s.edge >= 0.12 ? 'STRONG BET' : s.edge >= 0.04 ? 'VALUE PROP' : 'SOLID LEAN');
      const verdictClass = verdict === 'STRONG BET' ? 'val-bet' : verdict === 'VALUE PROP' ? 'live-val' : 'lean';
      const fairOdds = s.fairOdds ?? (s.modelProb > 0 ? Number((1 / s.modelProb).toFixed(2)) : 1.9);
      const edgeClass = s.edge > 0 ? 'pos' : 'neg';
      const oneXBetPropsUrl = getOneXBetNbaPropsUrl(s.teamId, s.teamName);
      const ctx = getNbaOpponentContext(s.teamId);
      const ctxBadgesHtml = [
        ctx.defTag ? `<span class="nba-matchup-pill ${ctx.defClass}">${ctx.defTag}</span>` : '',
        ctx.blowoutRisk ? `<span class="nba-matchup-pill blowout">BLOWOUT RISK</span>` : '',
      ]
        .filter(Boolean)
        .join(' ');
      const bookOddsHtml =
        s.bookOdds && s.bookOdds > 1.01
          ? `<span>1xBet @${s.bookOdds.toFixed(2)}</span>${s.ev !== null && s.ev !== undefined ? `<span class="${s.ev > 0 ? 'pos' : 'neg'}">EV ${fmtSignedPct(s.ev)}</span>` : ''}`
          : '';

      card.innerHTML = `
        <div class="team-prop-player-top">
          <div class="team-prop-player-left">
            <img class="team-prop-avatar" src="${headshot}" alt="${s.playerName}" loading="lazy" />
            <div style="min-width: 0;">
              <div class="team-prop-name">${s.playerName}${posMeta ? ` <span class="nba-search-sub">(${posMeta})</span>` : ''}</div>
              <div class="team-prop-pick">${s.side} ${s.bookLine ?? s.line} ${s.marketLabel} ${ctxBadgesHtml}</div>
            </div>
          </div>
          <span class="pick-verdict-pill ${verdictClass}">${verdict}</span>
        </div>
        <div class="team-prop-foot">
          <div class="suggestion-metrics">
            <span class="${edgeClass}">Edge ${fmtSignedPct(s.edge)}</span>
            <span>Hit ${(s.l10HitRate * 100).toFixed(0)}% (${s.l10Hits}/${s.l10Total})</span>
            <span>L5 ${(s.l5HitRate * 100).toFixed(0)}% (${s.l5Hits}/${s.l5Total})</span>
            <span>Avg ${s.l10Avg}</span>
            <span>Fair ${fairOdds.toFixed(2)}</span>
            ${bookOddsHtml}
          </div>
          <div class="suggestion-btns">
            <button type="button" class="btn ghost small btn-prop-lab">Prop Lab</button>
            <button type="button" class="btn secondary small btn-prop-add">+ Add</button>
            <a class="btn ghost small" href="${oneXBetPropsUrl}" target="_blank" rel="noopener noreferrer">1xBet Props ↗</a>
          </div>
        </div>
      `;

      const labBtn = card.querySelector<HTMLButtonElement>('.btn-prop-lab');
      labBtn?.addEventListener('click', () => {
        getInput('prop-player-name').value = s.playerName;
        getSelect('prop-market').value = s.market;
        getInput('prop-season-avg').value = s.seasonAvg.toFixed(1);
        getInput('prop-line').value = s.line.toFixed(1);
        currentNbaPlayerMeta = nbaRosterPlayersById.get(s.athleteId) ?? {
          id: s.athleteId,
          name: s.playerName,
          headshot,
          position: s.position,
          jersey: s.jersey,
          teamId: s.teamId,
          teamName: s.teamName,
          teamAbbr: s.teamAbbr,
          teamLogo: s.teamLogo,
        };
        currentNbaPlayerStats = {
          athleteId: s.athleteId,
          name: s.playerName,
          headshot: currentNbaPlayerMeta.headshot,
          teamAbbr: currentNbaPlayerMeta.teamAbbr,
          teamName: currentNbaPlayerMeta.teamName,
          teamLogo: currentNbaPlayerMeta.teamLogo,
          position: currentNbaPlayerMeta.position,
          displayHeight: currentNbaPlayerMeta.displayHeight,
          age: currentNbaPlayerMeta.age,
          gp: s.l10Total,
          min: s.recentGames.reduce((a, g) => a + g.min, 0) / Math.max(1, s.recentGames.length),
          pts: s.recentGames.reduce((a, g) => a + g.pts, 0) / Math.max(1, s.recentGames.length),
          reb: s.recentGames.reduce((a, g) => a + g.reb, 0) / Math.max(1, s.recentGames.length),
          ast: s.recentGames.reduce((a, g) => a + g.ast, 0) / Math.max(1, s.recentGames.length),
          stl: s.recentGames.reduce((a, g) => a + g.stl, 0) / Math.max(1, s.recentGames.length),
          blk: s.recentGames.reduce((a, g) => a + g.blk, 0) / Math.max(1, s.recentGames.length),
          to: s.recentGames.reduce((a, g) => a + g.to, 0) / Math.max(1, s.recentGames.length),
          fgPct: 0,
          threePct: 0,
          pra: s.recentGames.reduce((a, g) => a + g.pra, 0) / Math.max(1, s.recentGames.length),
          pr: s.recentGames.reduce((a, g) => a + g.pr, 0) / Math.max(1, s.recentGames.length),
          pa: s.recentGames.reduce((a, g) => a + g.pa, 0) / Math.max(1, s.recentGames.length),
          ra: s.recentGames.reduce((a, g) => a + g.ra, 0) / Math.max(1, s.recentGames.length),
          sb: s.recentGames.reduce((a, g) => a + g.sb, 0) / Math.max(1, s.recentGames.length),
          threesAvg: s.recentGames.reduce((a, g) => a + g.threes, 0) / Math.max(1, s.recentGames.length),
          recentGames: s.recentGames,
        };
        updateNbaProp();
        getEl('prop-lab').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });

      const addBtn = card.querySelector<HTMLButtonElement>('.btn-prop-add');
      addBtn?.addEventListener('click', () => {
        builderLegs.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          label: `${s.playerName} ${s.side} ${s.line} ${s.marketLabel}`,
          modelProb: s.modelProb,
          singleOdds: fairOdds,
        });
        if (builderLegs.every((l) => l.singleOdds && l.singleOdds > 1)) {
          const prod = builderLegs.reduce((acc, l) => acc * (l.singleOdds as number), 1);
          getInput('builder-offered-odds').value = prod.toFixed(2);
        }
        updateBetBuilder();
      });

      col.appendChild(card);
    }

  listEl.appendChild(col);
  }
  syncStatraPropsStudio();
}

// ============================================================================
// Statra / Real-Style 3-Column Player Props & PRA Builder Studio
// ============================================================================

type StatraStatKey = 'pts' | 'threes' | 'ast' | 'reb' | 'pa' | 'pr' | 'ra' | 'pra';
type StatraMarketKey = 'milestones' | StatraStatKey;

const STATRA_MARKET_TITLES: Record<StatraMarketKey, string> = {
  milestones: 'Player Props',
  pts: 'How many player points?',
  threes: 'How many player three pointers?',
  ast: 'How many player assists?',
  reb: 'How many player rebounds?',
  pra: 'How many player points + assists + rebounds?',
  pa: 'How many player points + assists?',
  pr: 'How many player points + rebounds?',
  ra: 'How many player assists + rebounds?',
};

const STATRA_STAT_LABELS: Record<StatraStatKey, string> = {
  pts: 'Points',
  threes: 'Three pointers',
  ast: 'Assists',
  reb: 'Rebounds',
  pa: 'Pts + Ast',
  pr: 'Pts + Reb',
  ra: 'Ast + Reb',
  pra: 'Pts + Reb + Ast',
};

let statraActiveTab: 'popular' | 'game' | 'players' = 'popular';
let statraMarket: StatraMarketKey = 'pra';
let statraMilestoneStat: StatraStatKey = 'pts';
let statraTeamFilter: 'all' | 'away' | 'home' = 'all';
let statraSelectedPlayerId: string | null = null;
let statraDirection: 'Over' | 'Under' = 'Over';
let statraSelectedLine: number | null = null;
let statraLastSelection: {
  player: NbaPropSuggestion;
  statKey: StatraStatKey;
  label: string;
  line: number;
  side: 'Over' | 'Under';
  modelProb: number;
  fairOdds: number;
  l10Hits: number;
  l10Total: number;
  avg: number;
} | null = null;

function getNbaOpponentContext(teamId?: string | null): {
  oppName: string | null;
  paceMult: number;
  defTag: string | null;
  defClass: 'green' | 'tough' | '';
  blowoutRisk: boolean;
} {
  if (!teamId) return { oppName: null, paceMult: 1, defTag: null, defClass: '', blowoutRisk: false };
  const match =
    (selectedPropMatch && (selectedPropMatch.homeTeamId === teamId || selectedPropMatch.awayTeamId === teamId)
      ? selectedPropMatch
      : null) ?? nbaMatchesCache.find((m) => m.homeTeamId === teamId || m.awayTeamId === teamId);
  if (!match) return { oppName: null, paceMult: 1, defTag: null, defClass: '', blowoutRisk: false };

  const oppId = match.homeTeamId === teamId ? match.awayTeamId : match.homeTeamId;
  const oppName = match.homeTeamId === teamId ? match.awayTeamName : match.homeTeamName;
  const oppTeam = nbaTeamsCache.find((t) => t.id === oppId);
  const leagueAvg =
    nbaTeamsCache.length > 0
      ? nbaTeamsCache.reduce((a, t) => a + t.avgAllowed, 0) / nbaTeamsCache.length
      : 113.5;

  const blowoutRisk =
    match.odds?.homeSpread !== null &&
    match.odds?.homeSpread !== undefined &&
    Math.abs(match.odds.homeSpread) >= 11.5;

  if (!oppTeam || leagueAvg <= 0) {
    return { oppName, paceMult: 1, defTag: null, defClass: '', blowoutRisk };
  }

  const ratio = oppTeam.avgAllowed / leagueAvg;
  const paceMult = Math.max(0.93, Math.min(1.07, ratio));
  const diffPct = (paceMult - 1) * 100;
  let defTag: string | null = null;
  let defClass: 'green' | 'tough' | '' = '';
  if (diffPct >= 2.2) {
    defTag = `GREEN MATCHUP (+${diffPct.toFixed(1)}%)`;
    defClass = 'green';
  } else if (diffPct <= -2.2) {
    defTag = `TOUGH DEF (${diffPct.toFixed(1)}%)`;
    defClass = 'tough';
  }
  return { oppName, paceMult, defTag, defClass, blowoutRisk };
}

function renderPropAltLadder(
  market: NbaPropMarket,
  seasonAvg: number,
  seasonMin: number | null,
  expectedMin: number | null,
  customStd: number | null,
): void {
  const ladderEl = document.getElementById('prop-alt-ladder');
  const badgesEl = document.getElementById('prop-matchup-badges');
  if (!ladderEl) return;

  const teamId = currentNbaPlayerMeta?.teamId ?? currentNbaPlayerStats?.teamId;
  const ctx = getNbaOpponentContext(teamId);
  if (badgesEl) {
    badgesEl.innerHTML = [
      ctx.defTag ? `<span class="nba-matchup-pill ${ctx.defClass}">${ctx.defTag}</span>` : '',
      ctx.blowoutRisk ? `<span class="nba-matchup-pill blowout">BLOWOUT RISK</span>` : '',
    ]
      .filter(Boolean)
      .join('');
  }

  const adjAvg = Number((seasonAvg * ctx.paceMult).toFixed(2));
  let milestones: number[];
  if (market === 'threes' || market === 'stl' || market === 'blk' || market === 'sb' || market === 'to') {
    milestones = [1, 2, 3, 4, 5];
  } else if (market === 'reb' || market === 'ast') {
    const start = Math.max(2, Math.floor(adjAvg) - 2);
    milestones = [start, start + 2, start + 4, start + 6, start + 8];
  } else if (market === 'pra') {
    const base = Math.max(15, Math.round(adjAvg / 5) * 5);
    milestones = [base - 5, base, base + 5, base + 10, base + 15].filter((n) => n >= 5);
  } else {
    const base = Math.max(10, Math.round(adjAvg / 5) * 5);
    milestones = [base - 2, base, base + 5, base + 10, base + 15].filter((n) => n >= 4);
  }

  const playerName = getInput('prop-player-name').value.trim() || 'Player';
  const mktLabel = getSelect('prop-market').selectedOptions[0]?.textContent?.split(' (')[0] || market.toUpperCase();
  const games = currentNbaPlayerStats?.recentGames ?? [];

  ladderEl.innerHTML = '';
  for (const mVal of milestones) {
    const line = mVal - 0.5;
    const r = computePlayerProp({
      market,
      seasonAvg: adjAvg,
      line,
      seasonMinutes: seasonMin,
      expectedMinutes: expectedMin,
      stdDev: customStd,
    });
    const prob = r.overProb;
    const fair = prob > 0.005 ? (1 / prob).toFixed(2) : '—';
    const hits = games.filter((g) => getGameStatForMarket(g, market) >= mVal).length;
    const hitTxt = games.length > 0 ? ` • L${games.length} ${hits}/${games.length}` : '';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'prop-alt-pill';
    btn.innerHTML = `<strong>${mVal}+ ${mktLabel}</strong><span>${fmtPct(prob)} • Fair ${fair}${hitTxt}</span>`;
    btn.addEventListener('click', () => {
      builderLegs.push({
        id: `${Date.now()}-alt-${market}-${mVal}`,
        label: `${playerName} ${mVal}+ ${mktLabel}`,
        modelProb: prob,
        singleOdds: prob > 0.005 ? Number((1 / prob).toFixed(2)) : null,
      });
      updateBetBuilder();
    });
    ladderEl.appendChild(btn);
  }
}

function isPlayerOn1xBetProps(s: NbaPropSuggestion): boolean {
  if (s.l10Total < 3) return false;
  const games = s.recentGames;
  const avgMin = games.length > 0 ? games.reduce((acc, g) => acc + g.min, 0) / games.length : 0;
  const avgPts = games.length > 0 ? games.reduce((acc, g) => acc + g.pts, 0) / games.length : 0;
  const avgPra = games.length > 0 ? games.reduce((acc, g) => acc + g.pra, 0) / games.length : 0;
  if (avgMin < 24 || (avgPts < 10.5 && avgPra < 18)) return false;
  const hasAny1xBetNbaLink = nbaMatchesCache.some((m) => Boolean(m.oneXBetUrl));
  if (hasAny1xBetNbaLink) {
    const url = getOneXBetNbaPropsUrl(s.teamId, s.teamName);
    if (url === 'https://1xbet-ph-mobi.com/en/line/basketball/13589-nba') {
      return false;
    }
  }
  return true;
}

function getOneXBetNbaPropsUrl(teamId?: string | null, teamName?: string | null): string {
  const fallback = 'https://1xbet-ph-mobi.com/en/line/basketball/13589-nba';
  const norm = (s?: string | null) => (s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const targetNorm = norm(teamName);

  const matchInvolves = (m: LiveMatch): boolean => {
    if (teamId && (m.homeTeamId === teamId || m.awayTeamId === teamId)) return true;
    if (targetNorm.length >= 4) {
      const h = norm(m.homeTeamName);
      const a = norm(m.awayTeamName);
      if (h.includes(targetNorm) || targetNorm.includes(h) || a.includes(targetNorm) || targetNorm.includes(a)) {
        return true;
      }
    }
    return false;
  };

  if (selectedPropMatch?.oneXBetUrl && ((!teamId && !teamName) || matchInvolves(selectedPropMatch))) {
    return selectedPropMatch.oneXBetUrl;
  }
  const byTeam = nbaMatchesCache.find((m) => m.oneXBetUrl && matchInvolves(m));
  if (byTeam?.oneXBetUrl) return byTeam.oneXBetUrl;
  if (selectedPropMatch?.oneXBetUrl) return selectedPropMatch.oneXBetUrl;
  return fallback;
}

function getStatraGameStatVal(g: NbaPropSuggestion['recentGames'][number], stat: StatraStatKey): number {
  switch (stat) {
    case 'pts':
      return g.pts;
    case 'threes':
      return g.threes;
    case 'ast':
      return g.ast;
    case 'reb':
      return g.reb;
    case 'pa':
      return g.pa;
    case 'pr':
      return g.pr;
    case 'ra':
      return g.ra;
    case 'pra':
      return g.pra;
  }
}

function getStatraPlayersPool(): {
  awayTeamName: string;
  homeTeamName: string;
  players: Array<NbaPropSuggestion & { sideKey: 'away' | 'home' }>;
} {
  const groups = propSuggestionsByTeamCache;
  const awayGrp = groups[0];
  const homeGrp = groups[1];
  const awayTeamName = awayGrp?.teamName || 'Away Team';
  const homeTeamName = homeGrp?.teamName || 'Home Team';

  const seen = new Set<string>();
  const players: Array<NbaPropSuggestion & { sideKey: 'away' | 'home' }> = [];

  for (const [idx, grp] of [awayGrp, homeGrp].entries()) {
    if (!grp) continue;
    const sideKey: 'away' | 'home' = idx === 0 ? 'away' : 'home';
    for (const p of grp.players) {
      if (seen.has(p.athleteId) || !isPlayerOn1xBetProps(p)) continue;
      seen.add(p.athleteId);
      players.push({ ...p, sideKey });
    }
  }

  // Fallback to flat propSuggestionsCache if grouped cache is empty
  if (players.length === 0) {
    for (const p of propSuggestionsCache) {
      if (seen.has(p.athleteId)) continue;
      seen.add(p.athleteId);
      players.push({ ...p, sideKey: 'home' });
    }
  }

  return { awayTeamName, homeTeamName, players };
}

function buildStatraLineOptions(
  player: NbaPropSuggestion,
  statKey: StatraStatKey,
  isMilestone: boolean,
  side: 'Over' | 'Under',
): Array<{
  display: string;
  line: number;
  modelProb: number;
  fairOdds: number;
  l10Hits: number;
  l10Total: number;
  avg: number;
}> {
  const games = player.recentGames ?? [];
  const vals = games.map((g) => getStatraGameStatVal(g, statKey));
  const avg = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : player.seasonAvg;
  const baseHalf = Math.max(0.5, Math.floor(avg) + 0.5);

  let rawLines: number[];
  if (isMilestone) {
    if (statKey === 'threes') {
      rawLines = [1, 2, 3, 4, 5].map((n) => n - 0.5);
    } else if (statKey === 'ast' || statKey === 'reb') {
      const start = Math.max(2, Math.floor(avg) - 2);
      rawLines = [start, start + 2, start + 4, start + 6, start + 8].map((n) => n - 0.5);
    } else if (statKey === 'pra') {
      const base = Math.max(15, Math.round(avg / 5) * 5);
      rawLines = [base - 5, base, base + 5, base + 10, base + 15].filter((n) => n >= 5).map((n) => n - 0.5);
    } else {
      const base = Math.max(10, Math.round(avg / 5) * 5);
      rawLines = [base - 2, base, base + 5, base + 10, base + 15].filter((n) => n >= 4).map((n) => n - 0.5);
    }
  } else {
    const step = statKey === 'threes' ? 1 : statKey === 'pra' || statKey === 'pts' ? 1 : 1;
    rawLines = [baseHalf - step * 2, baseHalf - step, baseHalf, baseHalf + step, baseHalf + step * 2].filter(
      (l) => l >= 0.5,
    );
  }

  return rawLines.map((line) => {
    const res = computePlayerProp({
      seasonAvg: avg,
      seasonMinutes: 32,
      expectedMinutes: 32,
      line,
      market: statKey as NbaPropMarket,
    });
    const prob = side === 'Over' ? res.overProb : res.underProb;
    const fairOdds = prob > 0.01 ? Number((1 / prob).toFixed(2)) : 99;
    const l10Hits = vals.filter((v) => (side === 'Over' ? v > line : v < line)).length;
    const display = isMilestone ? `${Math.ceil(line)}+` : line.toFixed(1);
    return {
      display,
      line,
      modelProb: prob,
      fairOdds,
      l10Hits,
      l10Total: vals.length,
      avg,
    };
  });
}

function openStatraPicker(market: StatraMarketKey): void {
  statraMarket = market;
  statraSelectedLine = null;
  document.getElementById('statra-hub-view')?.classList.add('hidden');
  document.getElementById('statra-picker-view')?.classList.remove('hidden');
  renderStatraPicker();
}

function closeStatraPicker(): void {
  document.getElementById('statra-picker-view')?.classList.add('hidden');
  document.getElementById('statra-hub-view')?.classList.remove('hidden');
}

function renderStatraPicker(): void {
  const titleEl = document.getElementById('statra-picker-title');
  const colPlayers = document.getElementById('statra-col-players');
  const colMid = document.getElementById('statra-col-mid');
  const colLines = document.getElementById('statra-col-lines');
  const previewEl = document.getElementById('statra-selection-preview');
  const segAway = document.getElementById('statra-seg-away');
  const segHome = document.getElementById('statra-seg-home');
  if (!titleEl || !colPlayers || !colMid || !colLines || !previewEl) return;

  titleEl.textContent = STATRA_MARKET_TITLES[statraMarket];
  const { awayTeamName, homeTeamName, players } = getStatraPlayersPool();
  if (segAway) segAway.textContent = awayTeamName;
  if (segHome) segHome.textContent = homeTeamName;

  const filteredPlayers = players.filter((p) => {
    if (statraTeamFilter === 'away') return p.sideKey === 'away';
    if (statraTeamFilter === 'home') return p.sideKey === 'home';
    return true;
  });

  if (filteredPlayers.length === 0) {
    colPlayers.innerHTML = '<span class="match-empty">Pick an NBA game above to load players.</span>';
    colMid.innerHTML = '';
    colLines.innerHTML = '';
    previewEl.textContent = 'Select a live or upcoming NBA game above to unlock 3-column player props.';
    statraLastSelection = null;
    return;
  }

  if (!statraSelectedPlayerId || !filteredPlayers.some((p) => p.athleteId === statraSelectedPlayerId)) {
    statraSelectedPlayerId = filteredPlayers[0].athleteId;
  }
  const activePlayer = filteredPlayers.find((p) => p.athleteId === statraSelectedPlayerId) ?? filteredPlayers[0];

  // Column 1: Players
  colPlayers.innerHTML = '';
  for (const p of filteredPlayers) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `statra-pill${p.athleteId === activePlayer.athleteId ? ' active' : ''}`;
    const abbr = p.teamAbbr ? ` (${p.teamAbbr})` : '';
    btn.innerHTML = `${p.playerName}${abbr}`;
    btn.addEventListener('click', () => {
      statraSelectedPlayerId = p.athleteId;
      statraSelectedLine = null;
      renderStatraPicker();
    });
    colPlayers.appendChild(btn);
  }

  // Column 2: Milestone stat list OR Over/Under direction
  const isMilestone = statraMarket === 'milestones';
  const activeStatKey: StatraStatKey = statraMarket === 'milestones' ? statraMilestoneStat : statraMarket;
  const activeSide: 'Over' | 'Under' = isMilestone ? 'Over' : statraDirection;

  colMid.innerHTML = '';
  if (isMilestone) {
    const statOrder: StatraStatKey[] = ['pts', 'threes', 'ast', 'reb', 'pa', 'pr', 'ra', 'pra'];
    for (const sk of statOrder) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `statra-pill${sk === statraMilestoneStat ? ' active' : ''}`;
      btn.textContent = STATRA_STAT_LABELS[sk];
      btn.addEventListener('click', () => {
        statraMilestoneStat = sk;
        statraSelectedLine = null;
        renderStatraPicker();
      });
      colMid.appendChild(btn);
    }
  } else {
    for (const dir of ['Over', 'Under'] as const) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `statra-pill${dir === statraDirection ? ' active' : ''}`;
      btn.textContent = dir;
      btn.addEventListener('click', () => {
        statraDirection = dir;
        renderStatraPicker();
      });
      colMid.appendChild(btn);
    }
  }

  // Column 3: Lines + Model % + Fair Odds + L10 Hit Rate
  const lineOpts = buildStatraLineOptions(activePlayer, activeStatKey, isMilestone, activeSide);
  if (statraSelectedLine === null || !lineOpts.some((o) => Math.abs(o.line - statraSelectedLine!) < 0.01)) {
    const midIdx = isMilestone ? 1 : Math.floor(lineOpts.length / 2);
    statraSelectedLine = lineOpts[Math.min(midIdx, lineOpts.length - 1)]?.line ?? null;
  }

  colLines.innerHTML = '';
  for (const opt of lineOpts) {
    const isSel = statraSelectedLine !== null && Math.abs(opt.line - statraSelectedLine) < 0.01;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `statra-pill${isSel ? ' active' : ''}`;
    const hitText = opt.l10Total > 0 ? ` • L10 ${opt.l10Hits}/${opt.l10Total}` : '';
    btn.innerHTML = `${opt.display}<span class="statra-pill-sub">${fmtPct(opt.modelProb)} • Fair ${opt.fairOdds.toFixed(2)}${hitText}</span>`;
    btn.addEventListener('click', () => {
      statraSelectedLine = opt.line;
      renderStatraPicker();
    });
    colLines.appendChild(btn);

    if (isSel) {
      const label = isMilestone
        ? `${activePlayer.playerName} ${opt.display} ${STATRA_STAT_LABELS[activeStatKey]}`
        : `${activePlayer.playerName} ${activeSide} ${opt.display} ${STATRA_STAT_LABELS[activeStatKey]}`;
      statraLastSelection = {
        player: activePlayer,
        statKey: activeStatKey,
        label,
        line: opt.line,
        side: activeSide,
        modelProb: opt.modelProb,
        fairOdds: opt.fairOdds,
        l10Hits: opt.l10Hits,
        l10Total: opt.l10Total,
        avg: opt.avg,
      };
      previewEl.innerHTML = `<strong>${label}</strong> • Model <strong>${fmtPct(opt.modelProb)}</strong> • Fair <strong>${opt.fairOdds.toFixed(2)}</strong> • L10 Avg <strong>${opt.avg.toFixed(1)}</strong>`;
      const statraLink = document.getElementById('statra-1xbet-link') as HTMLAnchorElement | null;
      if (statraLink) {
        statraLink.href = getOneXBetNbaPropsUrl(activePlayer.teamId, activePlayer.teamName);
      }
    }
  }
}

function syncStatraPropsStudio(): void {
  const badge = document.getElementById('statra-status-badge');
  const { awayTeamName, homeTeamName, players } = getStatraPlayersPool();
  const propLab1xLink = document.getElementById('prop-lab-1xbet-link') as HTMLAnchorElement | null;
  if (propLab1xLink) {
    propLab1xLink.href = getOneXBetNbaPropsUrl(currentNbaPlayerMeta?.teamId, currentNbaPlayerMeta?.teamName);
  }
  if (badge) {
    badge.textContent =
      players.length > 0
        ? `${awayTeamName} @ ${homeTeamName} • ${players.length} players ready`
        : 'ESPN + NBA CDN Live • Pick a game above';
  }

  // Update Quick Game Lines in Hub View
  const mlAway = document.getElementById('statra-ml-away');
  const mlHome = document.getElementById('statra-ml-home');
  const spAway = document.getElementById('statra-sp-away');
  const spHome = document.getElementById('statra-sp-home');
  const totOver = document.getElementById('statra-tot-over');
  const totUnder = document.getElementById('statra-tot-under');
  if (mlAway) mlAway.textContent = awayTeamName;
  if (mlHome) mlHome.textContent = homeTeamName;
  if (spAway) spAway.textContent = `${awayTeamName} +4.5`;
  if (spHome) spHome.textContent = `${homeTeamName} -4.5`;
  if (totOver) totOver.textContent = 'Over 225.5';
  if (totUnder) totUnder.textContent = 'Under 225.5';

  // If picker view is currently open, refresh it
  if (!document.getElementById('statra-picker-view')?.classList.contains('hidden')) {
    renderStatraPicker();
  }
}

function loadSuggestedSlip(legCount: 3 | 4): void {
  const sorted = getSortedSuggestions();
  if (sorted.length === 0) return;

  // Pick top 3 or 4 legs from distinct players
  const chosen: NbaPropSuggestion[] = [];
  const usedPlayers = new Set<string>();
  for (const s of sorted) {
    if (usedPlayers.has(s.athleteId)) continue;
    usedPlayers.add(s.athleteId);
    chosen.push(s);
    if (chosen.length >= legCount) break;
  }

  builderLegs = chosen.map((s) => ({
    id: `${Date.now()}-${s.athleteId}-${s.market}`,
    label: `${s.playerName} ${s.side} ${s.line} ${s.marketLabel}`,
    modelProb: s.modelProb,
    singleOdds: s.modelProb > 0 ? Number((1 / s.modelProb).toFixed(2)) : 1.9,
  }));

  const prod = builderLegs.reduce((acc, l) => acc * (l.singleOdds ?? 1.9), 1);
  getInput('builder-offered-odds').value = prod.toFixed(2);
  updateBetBuilder();

  // Also display the #1 suggested player's graph immediately
  if (chosen[0]) {
    const top = chosen[0];
    getInput('prop-player-name').value = top.playerName;
    getSelect('prop-market').value = top.market;
    getInput('prop-season-avg').value = top.seasonAvg.toFixed(1);
    getInput('prop-line').value = top.line.toFixed(1);
    currentNbaPlayerMeta = nbaRosterPlayersById.get(top.athleteId) ?? {
      id: top.athleteId,
      name: top.playerName,
      headshot: nbaHeadshotFallbackUrl(top.athleteId),
    };
    currentNbaPlayerStats = {
      athleteId: top.athleteId,
      name: top.playerName,
      headshot: currentNbaPlayerMeta.headshot,
      teamAbbr: currentNbaPlayerMeta.teamAbbr,
      teamName: currentNbaPlayerMeta.teamName,
      teamLogo: currentNbaPlayerMeta.teamLogo,
      position: currentNbaPlayerMeta.position,
      displayHeight: currentNbaPlayerMeta.displayHeight,
      age: currentNbaPlayerMeta.age,
      gp: top.l10Total,
      min: top.recentGames.reduce((a, g) => a + g.min, 0) / Math.max(1, top.recentGames.length),
      pts: top.recentGames.reduce((a, g) => a + g.pts, 0) / Math.max(1, top.recentGames.length),
      reb: top.recentGames.reduce((a, g) => a + g.reb, 0) / Math.max(1, top.recentGames.length),
      ast: top.recentGames.reduce((a, g) => a + g.ast, 0) / Math.max(1, top.recentGames.length),
      stl: top.recentGames.reduce((a, g) => a + g.stl, 0) / Math.max(1, top.recentGames.length),
      blk: top.recentGames.reduce((a, g) => a + g.blk, 0) / Math.max(1, top.recentGames.length),
      to: top.recentGames.reduce((a, g) => a + g.to, 0) / Math.max(1, top.recentGames.length),
      fgPct: 0,
      threePct: 0,
      pra: top.recentGames.reduce((a, g) => a + g.pra, 0) / Math.max(1, top.recentGames.length),
      pr: top.recentGames.reduce((a, g) => a + g.pr, 0) / Math.max(1, top.recentGames.length),
      pa: top.recentGames.reduce((a, g) => a + g.pa, 0) / Math.max(1, top.recentGames.length),
      ra: top.recentGames.reduce((a, g) => a + g.ra, 0) / Math.max(1, top.recentGames.length),
      sb: top.recentGames.reduce((a, g) => a + g.sb, 0) / Math.max(1, top.recentGames.length),
      threesAvg: top.recentGames.reduce((a, g) => a + g.threes, 0) / Math.max(1, top.recentGames.length),
      recentGames: top.recentGames,
    };
    updateNbaProp();
  }
}

async function loadNbaPropSuggestions(teamIds: string[]): Promise<void> {
  const statusEl = getEl('prop-suggestions-status');
  const listEl = getEl('prop-suggestions-list');
  if (teamIds.length === 0) return;

  statusEl.textContent = 'Scanning player L10 logs...';
  listEl.innerHTML = '<span class="match-empty">Loading live L10/L5 player game logs to rank top props...</span>';

  try {
    const res = await fetch(`/api/nba/suggestions?teamIds=${encodeURIComponent(teamIds.join(','))}`);
    const payload = (await res.json()) as {
      suggestions?: NbaPropSuggestion[];
      byTeam?: NbaTeamPropGroup[];
      error?: string;
    };
    if (!res.ok || !payload.suggestions) throw new Error(payload.error || 'Failed to load suggestions');

    propSuggestionsCache = payload.suggestions;
    propSuggestionsByTeamCache = Array.isArray(payload.byTeam) ? payload.byTeam : [];
    const totalPlayers = propSuggestionsByTeamCache.reduce((acc, g) => acc + g.players.length, 0);
    statusEl.textContent =
      propSuggestionsByTeamCache.length > 0
        ? `${totalPlayers} players across ${propSuggestionsByTeamCache.length} ${propSuggestionsByTeamCache.length === 1 ? 'team' : 'teams'}`
        : `${propSuggestionsCache.length} ranked props ready`;
    renderPropSuggestions();
  } catch (err) {
    statusEl.textContent = 'Suggestions unavailable';
    listEl.innerHTML = `<span class="match-empty">Could not load suggestions (${err instanceof Error ? err.message : 'error'}).</span>`;
  }
}

function updatePropGameMarkets(autoSetLines = false): void {
  const wrap = getEl('prop-game-markets');
  if (!selectedPropMatch) {
    wrap.classList.add('hidden');
    currentGameMarketModel = null;
    return;
  }

  const homeTeam = nbaTeamsCache.find((t) => t.id === selectedPropMatch?.homeTeamId);
  const awayTeam = nbaTeamsCache.find((t) => t.id === selectedPropMatch?.awayTeamId);
  if (!homeTeam || !awayTeam) {
    wrap.classList.add('hidden');
    currentGameMarketModel = null;
    return;
  }

  const baseModel = computeBasketballModel({
    homeScored: homeTeam.avgScored,
    homeAllowed: homeTeam.avgAllowed,
    awayScored: awayTeam.avgScored,
    awayAllowed: awayTeam.avgAllowed,
    homeCourtAdvantage: 3.0,
    marginStdDev: 11.5,
    totalStdDev: 18.0,
    homeSpreadLine: 0,
    totalPointsLine: 225.5,
  });

  if (autoSetLines) {
    const defaultSpread = -(Math.round(baseModel.expectedMargin * 2) / 2);
    const defaultTotal = Math.round(baseModel.expectedTotal) + 0.5;
    getInput('gm-spread-line').value = defaultSpread.toFixed(1);
    getInput('gm-total-line').value = defaultTotal.toFixed(1);
  }

  const spreadLine = readNum('gm-spread-line') ?? 0;
  const totalLine = readNum('gm-total-line') ?? 225.5;

  const model = computeBasketballModel({
    homeScored: homeTeam.avgScored,
    homeAllowed: homeTeam.avgAllowed,
    awayScored: awayTeam.avgScored,
    awayAllowed: awayTeam.avgAllowed,
    homeCourtAdvantage: 3.0,
    marginStdDev: 11.5,
    totalStdDev: 18.0,
    homeSpreadLine: spreadLine,
    totalPointsLine: totalLine,
  });

  const awayName = awayTeam.shortName || awayTeam.name;
  const homeName = homeTeam.shortName || homeTeam.name;
  const homeSpLabel = spreadLine >= 0 ? `+${spreadLine}` : `${spreadLine}`;
  const awaySpVal = -spreadLine;
  const awaySpLabel = awaySpVal >= 0 ? `+${awaySpVal}` : `${awaySpVal}`;

  currentGameMarketModel = {
    awayName,
    homeName,
    spreadLine,
    totalLine,
    awayWin: model.awayWin,
    homeWin: model.homeWin,
    awaySpread: model.awaySpreadCover,
    homeSpread: model.homeSpreadCover,
    overTotal: model.overTotal,
    underTotal: model.underTotal,
  };

  getEl('btn-gm-away-ml').innerHTML = `${awayName}<span>${fmtPct(model.awayWin)}</span>`;
  getEl('btn-gm-home-ml').innerHTML = `${homeName}<span>${fmtPct(model.homeWin)}</span>`;
  getEl('btn-gm-away-sp').innerHTML = `${awayName} ${awaySpLabel}<span>${fmtPct(model.awaySpreadCover)}</span>`;
  getEl('btn-gm-home-sp').innerHTML = `${homeName} ${homeSpLabel}<span>${fmtPct(model.homeSpreadCover)}</span>`;
  getEl('btn-gm-over').innerHTML = `Over ${totalLine}<span>${fmtPct(model.overTotal)}</span>`;
  getEl('btn-gm-under').innerHTML = `Under ${totalLine}<span>${fmtPct(model.underTotal)}</span>`;

  wrap.classList.remove('hidden');
}

function addGameMarketLeg(label: string, modelProb: number): void {
  const fairOdds = modelProb > 0 ? Number((1 / modelProb).toFixed(2)) : null;
  builderLegs.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    label,
    modelProb,
    singleOdds: fairOdds,
  });
  if (builderLegs.every((l) => l.singleOdds && l.singleOdds > 1)) {
    const prod = builderLegs.reduce((acc, l) => acc * (l.singleOdds as number), 1);
    getInput('builder-offered-odds').value = prod.toFixed(2);
  }
  updateBetBuilder();
}

function syncPlayerNameDropdown(groups: Array<{ label: string; players: NbaRosterPlayer[] }>): void {
  const select = getSelect('prop-player-select');
  select.innerHTML = '';

  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = 'Pick live player...';
  select.appendChild(placeholder);

  for (const g of groups) {
    const optgroup = document.createElement('optgroup');
    optgroup.label = g.label;
    for (const p of g.players) {
      const opt = document.createElement('option');
      opt.value = p.id;
      const inj = p.injuryStatus ? ` [${p.injuryStatus}]` : '';
      const pos = p.position ? ` (${p.position})` : '';
      opt.textContent = `${p.name}${pos}${inj}`;
      opt.dataset.playerName = p.name;
      optgroup.appendChild(opt);
    }
    select.appendChild(optgroup);
  }

  const customOpt = document.createElement('option');
  customOpt.value = '__custom__';
  customOpt.textContent = 'Custom player name...';
  select.appendChild(customOpt);
}

async function loadMatchupRosters(match: LiveMatch): Promise<void> {
  const statusEl = getEl('prop-live-status');
  statusEl.textContent = `Loading ${match.shortName} rosters...`;
  try {
    const [awayRes, homeRes] = await Promise.all([
      fetch(`/api/nba/roster?teamId=${encodeURIComponent(match.awayTeamId)}`).then((r) => r.json()),
      fetch(`/api/nba/roster?teamId=${encodeURIComponent(match.homeTeamId)}`).then((r) => r.json()),
    ]);
    const awayPlayers: NbaRosterPlayer[] = Array.isArray(awayRes.players) ? awayRes.players : [];
    const homePlayers: NbaRosterPlayer[] = Array.isArray(homeRes.players) ? homeRes.players : [];
    for (const p of [...awayPlayers, ...homePlayers]) {
      nbaRosterPlayersById.set(p.id, p);
    }

    syncPlayerNameDropdown([
      { label: `Away: ${match.awayTeamName}`, players: awayPlayers },
      { label: `Home: ${match.homeTeamName}`, players: homePlayers },
    ]);
    statusEl.textContent = `${match.shortName} • ${awayPlayers.length + homePlayers.length} live players ready`;
  } catch {
    // Fallback handled by individual team roster load
  }
}

function renderPropMatchStrip(): void {
  const container = getEl('prop-live-matches');
  container.innerHTML = '';

  if (nbaMatchesCache.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'match-empty';
    empty.textContent = 'No live or scheduled NBA games right now — pick any team below.';
    container.appendChild(empty);
    return;
  }

  for (const m of nbaMatchesCache.slice(0, 15)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'match-pill';
    if (selectedPropMatchId === m.id) {
      btn.classList.add('active');
    }

    const scorePart =
      m.state === 'pre'
        ? `${m.awayTeamName} @ ${m.homeTeamName}`
        : `${m.awayTeamName} ${m.awayScore} – ${m.homeScore} ${m.homeTeamName}`;
    const stateClass = m.state === 'in' ? 'match-state live' : 'match-state';
    const stateLabel = m.state === 'in' ? `LIVE • ${m.statusText}` : m.statusText;

    const labelSpan = document.createElement('span');
    labelSpan.textContent = scorePart;

    const stateSpan = document.createElement('span');
    stateSpan.className = stateClass;
    stateSpan.textContent = stateLabel;

    btn.appendChild(labelSpan);
    btn.appendChild(stateSpan);

    btn.addEventListener('click', () => {
      selectedPropMatchId = m.id;
      selectedPropMatch = m;
      const switchWrap = getEl('prop-matchup-switch');
      const awayBtn = getEl('prop-pick-away');
      const homeBtn = getEl('prop-pick-home');
      awayBtn.textContent = `Away: ${m.awayTeamName}`;
      homeBtn.textContent = `Home: ${m.homeTeamName}`;
      awayBtn.classList.remove('active');
      homeBtn.classList.add('active');
      switchWrap.classList.remove('hidden');

      getSelect('prop-nba-team').value = m.homeTeamId;
      updatePropGameMarkets(true);
      void loadNbaRoster(m.homeTeamId);
      void loadMatchupRosters(m);
      void loadNbaPropSuggestions([m.awayTeamId, m.homeTeamId]);
      renderPropMatchStrip();
    });

    container.appendChild(btn);
  }
}

async function loadNbaPropTeams(forceRefresh = false): Promise<void> {
  const statusEl = getEl('prop-live-status');
  const errorEl = getEl('prop-live-error');
  statusEl.textContent = 'Loading live NBA data...';
  errorEl.classList.add('hidden');

  try {
    const url = `/api/live?sport=basketball&league=nba${forceRefresh ? '&refresh=1' : ''}`;
    const res = await fetch(url);
    const payload = (await res.json()) as LeagueLiveResponse & { error?: string };
    if (!res.ok) throw new Error(payload.error || `Request failed (${res.status})`);

    nbaTeamsCache = payload.teams;
    nbaMatchesCache = payload.matches;

    const teamSel = getSelect('prop-nba-team');
    const prevTeam = teamSel.value;
    teamSel.innerHTML = '<option value="">Select NBA Team...</option>';
    for (const t of nbaTeamsCache) {
      const opt = document.createElement('option');
      opt.value = t.id;
      opt.textContent = `${t.name} (${t.record})`;
      teamSel.appendChild(opt);
    }
    if (prevTeam && nbaTeamsCache.some((t) => t.id === prevTeam)) {
      teamSel.value = prevTeam;
    }

    renderPropMatchStrip();
    const timeStr = new Date(payload.updatedAt).toLocaleTimeString('en-US', {
      timeZone: 'Asia/Manila',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    statusEl.textContent = `${nbaMatchesCache.length} games • ${nbaTeamsCache.length} teams • ${timeStr} PHT`;

    // Auto-select the first live or upcoming NBA game so 3-5 player picks per team load immediately
    if (!selectedPropMatch && nbaMatchesCache.length > 0) {
      const firstMatch = nbaMatchesCache.find((m) => m.state === 'in') ?? nbaMatchesCache.find((m) => m.state === 'pre') ?? nbaMatchesCache[0];
      if (firstMatch) {
        selectedPropMatchId = firstMatch.id;
        selectedPropMatch = firstMatch;
        const switchWrap = getEl('prop-matchup-switch');
        const awayBtn = getEl('prop-pick-away');
        const homeBtn = getEl('prop-pick-home');
        awayBtn.textContent = `Away: ${firstMatch.awayTeamName}`;
        homeBtn.textContent = `Home: ${firstMatch.homeTeamName}`;
        awayBtn.classList.remove('active');
        homeBtn.classList.add('active');
        switchWrap.classList.remove('hidden');

        getSelect('prop-nba-team').value = firstMatch.homeTeamId;
        updatePropGameMarkets(true);
        void loadNbaRoster(firstMatch.homeTeamId);
        void loadMatchupRosters(firstMatch);
        void loadNbaPropSuggestions([firstMatch.awayTeamId, firstMatch.homeTeamId]);
        renderPropMatchStrip();
      }
    }
  } catch (err) {
    statusEl.textContent = 'Live NBA data unavailable';
    errorEl.textContent = err instanceof Error ? err.message : 'Unable to load NBA live data.';
    errorEl.classList.remove('hidden');
  }
}

async function loadNbaRoster(teamId: string): Promise<void> {
  const playerSel = getSelect('prop-nba-player');
  const statusEl = getEl('prop-live-status');
  const errorEl = getEl('prop-live-error');
  errorEl.classList.add('hidden');
  getEl('prop-player-stats-strip').classList.add('hidden');
  currentNbaPlayerStats = null;

  if (!teamId) {
    playerSel.disabled = true;
    playerSel.innerHTML = '<option value="">Select Team first...</option>';
    return;
  }

  playerSel.disabled = true;
  playerSel.innerHTML = '<option value="">Loading roster...</option>';
  statusEl.textContent = 'Loading roster...';

  try {
    const res = await fetch(`/api/nba/roster?teamId=${encodeURIComponent(teamId)}`);
    const payload = (await res.json()) as { players?: NbaRosterPlayer[]; error?: string };
    if (!res.ok || !payload.players) throw new Error(payload.error || `Request failed (${res.status})`);

    playerSel.innerHTML = '<option value="">Select Active Player...</option>';
    for (const p of payload.players) {
      nbaRosterPlayersById.set(p.id, p);
      const opt = document.createElement('option');
      opt.value = p.id;
      const inj = p.injuryStatus ? ` [${p.injuryStatus}]` : '';
      const pos = p.position ? ` (${p.position})` : '';
      opt.textContent = `${p.name}${pos}${inj}`;
      opt.dataset.playerName = p.name;
      playerSel.appendChild(opt);
    }
    playerSel.disabled = false;
    statusEl.textContent = `${payload.players.length} players loaded`;
    if (!selectedPropMatch) {
      const teamName = nbaTeamsCache.find((t) => t.id === teamId)?.name ?? 'Selected Team';
      syncPlayerNameDropdown([{ label: teamName, players: payload.players }]);
    }
  } catch (err) {
    statusEl.textContent = 'Roster unavailable';
    errorEl.textContent = err instanceof Error ? err.message : 'Unable to load roster.';
    errorEl.classList.remove('hidden');
  }
}

async function loadNbaPlayer(
  athleteId: string,
  playerName: string,
  metaOverride?: Partial<NbaRosterPlayer>,
): Promise<void> {
  const statusEl = getEl('prop-live-status');
  const errorEl = getEl('prop-live-error');
  const stripEl = getEl('prop-player-stats-strip');
  errorEl.classList.add('hidden');

  if (!athleteId) {
    stripEl.classList.add('hidden');
    currentNbaPlayerStats = null;
    currentNbaPlayerMeta = null;
    renderPropLabHeader();
    return;
  }

  currentNbaPlayerMeta = metaOverride ?? nbaRosterPlayersById.get(athleteId) ?? {
    id: athleteId,
    name: playerName,
    headshot: nbaHeadshotFallbackUrl(athleteId),
  };
  getInput('prop-player-name').value = playerName;
  statusEl.textContent = `Loading ${playerName} stats...`;
  renderPropLabHeader();

  try {
    const res = await fetch(`/api/nba/player?athleteId=${encodeURIComponent(athleteId)}`);
    const stats = (await res.json()) as NbaPlayerSeasonStats & { error?: string };
    if (!res.ok) throw new Error(stats.error || `Request failed (${res.status})`);

    currentNbaPlayerStats = stats;
    stripEl.innerHTML = `
      <span class="stat-chip">GP<strong>${stats.gp}</strong></span>
      <span class="stat-chip">MIN<strong>${stats.min.toFixed(1)}</strong></span>
      <span class="stat-chip">PTS<strong>${stats.pts.toFixed(1)}</strong></span>
      <span class="stat-chip">REB<strong>${stats.reb.toFixed(1)}</strong></span>
      <span class="stat-chip">AST<strong>${stats.ast.toFixed(1)}</strong></span>
      <span class="stat-chip">PRA<strong>${stats.pra.toFixed(1)}</strong></span>
      <span class="stat-chip">FG%<strong>${stats.fgPct.toFixed(1)}%</strong></span>
      <span class="stat-chip">3P%<strong>${stats.threePct.toFixed(1)}%</strong></span>
    `;
    stripEl.classList.remove('hidden');
    const bestMkt = selectBestMarketForPlayer(stats);
    getSelect('prop-market').value = bestMkt;
    statusEl.textContent = `${playerName} • Auto-selected ${PROP_MARKET_FULL_NAMES[bestMkt]}`;
    applyPlayerStatToMarket();
  } catch (err) {
    stripEl.classList.add('hidden');
    statusEl.textContent = 'Player stats unavailable';
    errorEl.textContent =
      err instanceof Error
        ? `${err.message} You can still enter the player's average manually below.`
        : 'Unable to load player stats.';
    errorEl.classList.remove('hidden');
  }
}

function updateNbaProp(): void {
  const propLab1xLink = document.getElementById('prop-lab-1xbet-link') as HTMLAnchorElement | null;
  if (propLab1xLink) {
    propLab1xLink.href = getOneXBetNbaPropsUrl(
      currentNbaPlayerMeta?.teamId,
      currentNbaPlayerMeta?.teamName ?? currentNbaPlayerStats?.teamName,
    );
  }
  const errorEl = getEl('prop-error');
  errorEl.classList.add('hidden');
  errorEl.textContent = '';

  const market = getSelect('prop-market').value as NbaPropMarket;
  const seasonAvg = readNum('prop-season-avg');
  const line = readNum('prop-line');
  const seasonMin = readNum('prop-season-min');
  const expectedMin = readNum('prop-expected-min');
  const customStd = readNum('prop-std-dev');

  if (seasonAvg === null || seasonAvg <= 0 || line === null || line < 0) {
    errorEl.textContent = 'Enter a positive season average and a valid prop line.';
    errorEl.classList.remove('hidden');
    lastPropResult = null;
    return;
  }

  const res = computePlayerProp({
    market,
    seasonAvg,
    line,
    seasonMinutes: seasonMin,
    expectedMinutes: expectedMin,
    stdDev: customStd,
  });
  lastPropResult = res;

  const { bankroll, kellyMultiplier } = getBankrollSettings();
  const label = PROP_MARKET_LABELS[market];
  const group = evaluateMarketGroup(
    [
      { label: `Over ${line} ${label}`, modelProb: res.overProb, odds: readNum('prop-odds-over') },
      { label: `Under ${line} ${label}`, modelProb: res.underProb, odds: readNum('prop-odds-under') },
    ],
    bankroll,
    kellyMultiplier,
  );

  getEl('prop-proj-mean').textContent = `${res.projectedMean.toFixed(1)} (±${res.stdDev.toFixed(1)})`;
  getEl('prop-ou-summary').textContent = `${fmtPct(res.overProb)} / ${fmtPct(res.underProb)}`;
  getEl('prop-fair-odds').textContent = `${fmtOdds(res.fairOddsOver)} / ${fmtOdds(res.fairOddsUnder)}`;
  getEl('prop-overround').textContent =
    group.overround !== null ? `Margin: ${(group.overround * 100).toFixed(2)}%` : 'Margin: —';

  renderRows(getEl('prop-table-body'), group.rows);
  renderPropAltLadder(market, seasonAvg, seasonMin, expectedMin, customStd);
  renderProjectionAnalysisCard(res);
  renderPlayerPropChart();
  renderPropLabHeader();
}

function addCurrentPropToBuilder(side: 'Over' | 'Under'): void {
  updateNbaProp();
  if (!lastPropResult) return;

  const playerName = getInput('prop-player-name').value.trim() || 'Player';
  const market = getSelect('prop-market').value as NbaPropMarket;
  const line = readNum('prop-line') ?? 0;
  const singleOdds = side === 'Over' ? readNum('prop-odds-over') : readNum('prop-odds-under');
  const modelProb = side === 'Over' ? lastPropResult.overProb : lastPropResult.underProb;

  const leg: BetBuilderLeg = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    label: `${playerName} ${side} ${line} ${PROP_MARKET_LABELS[market]}`,
    modelProb,
    singleOdds,
  };
  builderLegs.push(leg);

  // Auto-suggest combined odds from product of valid single odds
  if (builderLegs.every((l) => l.singleOdds && l.singleOdds > 1)) {
    const prod = builderLegs.reduce((acc, l) => acc * (l.singleOdds as number), 1);
    getInput('builder-offered-odds').value = prod.toFixed(2);
  }

  updateBetBuilder();
}

function updateBetBuilder(): void {
  const listEl = getEl('builder-legs-list');
  listEl.innerHTML = '';

  if (builderLegs.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'match-empty';
    empty.textContent = 'No legs added yet — pick a player prop on the left and click "+ Add Over" or "+ Add Under".';
    listEl.appendChild(empty);
  } else {
    for (const leg of builderLegs) {
      const row = document.createElement('div');
      row.className = 'builder-leg';

      const nameSpan = document.createElement('span');
      nameSpan.textContent = leg.label;

      const meta = document.createElement('div');
      meta.className = 'builder-leg-meta';

      const probSpan = document.createElement('span');
      probSpan.textContent = `Model ${fmtPct(leg.modelProb)}`;

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'builder-remove';
      removeBtn.textContent = 'Remove';
      removeBtn.addEventListener('click', () => {
        builderLegs = builderLegs.filter((l) => l.id !== leg.id);
        updateBetBuilder();
      });

      meta.appendChild(probSpan);
      meta.appendChild(removeBtn);
      row.appendChild(nameSpan);
      row.appendChild(meta);
      listEl.appendChild(row);
    }
  }

  const { bankroll, kellyMultiplier } = getBankrollSettings();
  const offeredOdds = readNum('builder-offered-odds');
  const correlationAdjust = Number(getSelect('builder-correlation').value) || 0;

  const evalRes = evaluateBetBuilder({
    legs: builderLegs,
    offeredOdds,
    bankroll,
    kellyMultiplier,
    correlationAdjust,
  });

  if (evalRes.legCount === 0) {
    getEl('builder-model-prob').textContent = '—';
    getEl('builder-fair-odds').textContent = '—';
    getEl('builder-ev-stake').textContent = '—';
    return;
  }

  getEl('builder-model-prob').textContent = `${fmtPct(evalRes.adjustedProb)} (${evalRes.legCount} ${evalRes.legCount === 1 ? 'leg' : 'legs'})`;
  getEl('builder-fair-odds').textContent = fmtOdds(evalRes.fairCombinedOdds);
  const evStakeEl = getEl('builder-ev-stake');
  evStakeEl.textContent = `${fmtSignedPct(evalRes.ev)} / ${fmtStake(evalRes.suggestedStake)}`;
  evStakeEl.classList.toggle('pos', evalRes.ev !== null && evalRes.ev > 0);
  evStakeEl.classList.toggle('neg', evalRes.ev !== null && evalRes.ev < 0);
}

function switchFootballMode(mode: FootballMode): void {
  footballMode = mode;
  const isAvg = mode === 'avg';
  getEl('fb-mode-avg').classList.toggle('active', isAvg);
  getEl('fb-mode-avg').setAttribute('aria-pressed', String(isAvg));
  getEl('fb-mode-xg').classList.toggle('active', !isAvg);
  getEl('fb-mode-xg').setAttribute('aria-pressed', String(!isAvg));
  getEl('fb-avg-fields').classList.toggle('hidden', !isAvg);
  getEl('fb-xg-fields').classList.toggle('hidden', isAvg);
  updateFootball();
}

function loadSample(): void {
  if (activeTab === 'football') {
    getInput('fb-home-scored').value = '1.85';
    getInput('fb-home-conceded').value = '0.95';
    getInput('fb-away-scored').value = '1.25';
    getInput('fb-away-conceded').value = '1.40';
    getInput('fb-league-avg').value = '1.35';
    getInput('fb-lambda-home').value = '1.90';
    getInput('fb-lambda-away').value = '0.90';
    getInput('fb-odds-1').value = '1.78';
    getInput('fb-odds-x').value = '3.80';
    getInput('fb-odds-2').value = '4.60';
    getInput('fb-odds-o25').value = '1.85';
    getInput('fb-odds-u25').value = '2.02';
    getInput('fb-odds-btts-yes').value = '1.92';
    getInput('fb-odds-btts-no').value = '1.90';
  } else if (activeTab === 'basketball') {
    getInput('bb-home-scored').value = '116.5';
    getInput('bb-home-allowed').value = '110.0';
    getInput('bb-away-scored').value = '112.0';
    getInput('bb-away-allowed').value = '114.5';
    getInput('bb-hca').value = '3.0';
    getInput('bb-margin-std').value = '11.5';
    getInput('bb-total-std').value = '18.0';
    getInput('bb-odds-home').value = '1.48';
    getInput('bb-odds-away').value = '2.75';
    getInput('bb-spread-line').value = '-5.5';
    getInput('bb-odds-spread-home').value = '1.91';
    getInput('bb-odds-spread-away').value = '1.91';
    getInput('bb-total-line').value = '226.5';
    getInput('bb-odds-over').value = '1.92';
    getInput('bb-odds-under').value = '1.90';
  } else {
    getInput('prop-player-name').value = 'Sample Star';
    getSelect('prop-market').value = 'pts';
    getInput('prop-season-avg').value = '26.5';
    getInput('prop-line').value = '25.5';
    getInput('prop-season-min').value = '35.0';
    getInput('prop-expected-min').value = '36.0';
    getInput('prop-std-dev').value = '';
    getInput('prop-odds-over').value = '1.87';
    getInput('prop-odds-under').value = '1.93';
  }
  updateActive();
}

function clearOdds(): void {
  const ids =
    activeTab === 'football'
      ? ['fb-odds-1', 'fb-odds-x', 'fb-odds-2', 'fb-odds-o25', 'fb-odds-u25', 'fb-odds-btts-yes', 'fb-odds-btts-no']
      : activeTab === 'basketball'
        ? ['bb-odds-home', 'bb-odds-away', 'bb-odds-spread-home', 'bb-odds-spread-away', 'bb-odds-over', 'bb-odds-under']
        : ['prop-odds-over', 'prop-odds-under', 'builder-offered-odds'];
  for (const id of ids) {
    getInput(id).value = '';
  }
  updateActive();
}

if (typeof document !== 'undefined') {
document.addEventListener('DOMContentLoaded', () => {
  getEl('tab-football').addEventListener('click', () => switchTab('football'));
  getEl('tab-basketball').addEventListener('click', () => switchTab('basketball'));
  getEl('tab-table-tennis').addEventListener('click', () => switchTab('table-tennis'));
  getEl('tab-nba-props').addEventListener('click', () => switchTab('nba-props'));
  getEl('fb-mode-avg').addEventListener('click', () => switchFootballMode('avg'));
  getEl('fb-mode-xg').addEventListener('click', () => switchFootballMode('xg'));
  getEl('btn-sample').addEventListener('click', loadSample);
  getEl('btn-reset').addEventListener('click', clearOdds);

  getSelect('fb-league').addEventListener('change', () => void loadLiveLeague('football'));
  getSelect('bb-league').addEventListener('change', () => void loadLiveLeague('basketball'));
  getInput('fb-team-filter').addEventListener('input', () => {
    applyTeamFilter('football');
    if (globalSearchTimer !== null) window.clearTimeout(globalSearchTimer);
    globalSearchTimer = window.setTimeout(() => {
      void runGlobalFootballSearch(getInput('fb-team-filter').value);
    }, 250);
  });
  getInput('bb-team-filter').addEventListener('input', () => applyTeamFilter('basketball'));
  getEl('fb-mkt-ft').addEventListener('click', () => switchFootballMarketTab('ft'));
  getEl('fb-mkt-1h').addEventListener('click', () => switchFootballMarketTab('1h'));
  getEl('fb-mkt-2h').addEventListener('click', () => switchFootballMarketTab('2h'));
  getEl('fb-mkt-htft').addEventListener('click', () => switchFootballMarketTab('htft'));
  getEl('fb-auto-refresh').addEventListener('click', () => {
    const btn = getEl('fb-auto-refresh');
    if (footballAutoRefreshTimer !== null) {
      window.clearInterval(footballAutoRefreshTimer);
      footballAutoRefreshTimer = null;
      btn.classList.remove('active');
      btn.setAttribute('aria-pressed', 'false');
      btn.textContent = 'Auto-Refresh 30s: OFF';
    } else {
      btn.classList.add('active');
      btn.setAttribute('aria-pressed', 'true');
      btn.textContent = 'Auto-Refresh 30s: ON';
      void loadLiveLeague('football', true);
      footballAutoRefreshTimer = window.setInterval(() => {
        if (activeTab === 'football') void loadLiveLeague('football', true);
      }, 30_000);
    }
  });
  getEl('btn-clear-fb-slip').addEventListener('click', () => {
    footballSlipLegs = [];
    getInput('fb-slip-odds').value = '';
    renderFootballMarketBoard(lastFootballLambdas.lambdaHome, lastFootballLambdas.lambdaAway);
    updateFootballSlip();
  });
  getInput('fb-slip-odds').addEventListener('input', updateFootballSlip);
  getEl('fb-refresh-live').addEventListener('click', () => void loadLiveLeague('football', true));
  getEl('bb-refresh-live').addEventListener('click', () => void loadLiveLeague('basketball', true));

  getEl('prop-refresh-live').addEventListener('click', () => void loadNbaPropTeams(true));

  // Global NBA Player Search
  const nbaSearchInput = getInput('nba-player-search');
  const nbaSearchClear = getEl('nba-player-search-clear');
  nbaSearchInput.addEventListener('input', () => {
    const val = nbaSearchInput.value;
    nbaSearchClear.classList.toggle('hidden', val.trim().length === 0);
    if (nbaPlayerSearchTimer !== null) window.clearTimeout(nbaPlayerSearchTimer);
    nbaPlayerSearchTimer = window.setTimeout(() => {
      void runGlobalNbaPlayerSearch(val);
    }, 220);
  });
  nbaSearchInput.addEventListener('focus', () => {
    if (nbaSearchInput.value.trim().length >= 2 && nbaSearchResultsCache.length > 0) {
      getEl('nba-player-search-results').classList.remove('hidden');
      nbaSearchInput.setAttribute('aria-expanded', 'true');
    }
  });
  nbaSearchInput.addEventListener('keydown', (ev) => {
    const box = getEl('nba-player-search-results');
    if (box.classList.contains('hidden')) return;
    const items = box.querySelectorAll<HTMLButtonElement>('.nba-search-item');
    if (ev.key === 'Escape') {
      closeNbaSearchDropdown();
      return;
    }
    if (items.length === 0) return;
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      nbaSearchHighlightIdx = (nbaSearchHighlightIdx + 1) % items.length;
      items.forEach((el, i) => el.classList.toggle('active', i === nbaSearchHighlightIdx));
      items[nbaSearchHighlightIdx]?.scrollIntoView({ block: 'nearest' });
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      nbaSearchHighlightIdx = (nbaSearchHighlightIdx - 1 + items.length) % items.length;
      items.forEach((el, i) => el.classList.toggle('active', i === nbaSearchHighlightIdx));
      items[nbaSearchHighlightIdx]?.scrollIntoView({ block: 'nearest' });
    } else if (ev.key === 'Enter' && nbaSearchHighlightIdx >= 0) {
      ev.preventDefault();
      const chosen = nbaSearchResultsCache[nbaSearchHighlightIdx];
      if (chosen) selectNbaSearchPlayer(chosen);
    }
  });
  nbaSearchClear.addEventListener('click', () => {
    nbaSearchInput.value = '';
    nbaSearchClear.classList.add('hidden');
    closeNbaSearchDropdown();
    nbaSearchInput.focus();
  });
  document.addEventListener('click', (ev) => {
    const wrap = document.getElementById('nba-player-search-wrap');
    if (wrap && ev.target instanceof Node && !wrap.contains(ev.target)) {
      closeNbaSearchDropdown();
    }
  });

  // Prop Lab Market Tabs & Scroll Buttons
  const propMarketTrack = getEl('prop-lab-market-tabs');
  propMarketTrack.querySelectorAll<HTMLButtonElement>('.prop-lab-market-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mkt = btn.dataset.market as NbaPropMarket | undefined;
      if (!mkt) return;
      getSelect('prop-market').value = mkt;
      if (currentNbaPlayerStats) {
        applyPlayerStatToMarket();
      } else {
        updateNbaProp();
      }
    });
  });
  getEl('prop-lab-scroll-left').addEventListener('click', () => {
    propMarketTrack.scrollBy({ left: -220, behavior: 'smooth' });
  });
  getEl('prop-lab-scroll-right').addEventListener('click', () => {
    propMarketTrack.scrollBy({ left: 220, behavior: 'smooth' });
  });
  getEl('prop-pick-away').addEventListener('click', () => {
    if (!selectedPropMatch) return;
    getEl('prop-pick-away').classList.add('active');
    getEl('prop-pick-home').classList.remove('active');
    getSelect('prop-nba-team').value = selectedPropMatch.awayTeamId;
    void loadNbaRoster(selectedPropMatch.awayTeamId);
  });
  getEl('prop-pick-home').addEventListener('click', () => {
    if (!selectedPropMatch) return;
    getEl('prop-pick-home').classList.add('active');
    getEl('prop-pick-away').classList.remove('active');
    getSelect('prop-nba-team').value = selectedPropMatch.homeTeamId;
    void loadNbaRoster(selectedPropMatch.homeTeamId);
  });
  getSelect('prop-nba-team').addEventListener('change', () => {
    const tid = getSelect('prop-nba-team').value;
    void loadNbaRoster(tid);
    if (tid) void loadNbaPropSuggestions([tid]);
  });
  getEl('chart-window-l10').addEventListener('click', () => {
    propChartWindow = 10;
    getEl('chart-window-l10').classList.add('active');
    getEl('chart-window-l10').setAttribute('aria-pressed', 'true');
    getEl('chart-window-l5').classList.remove('active');
    getEl('chart-window-l5').setAttribute('aria-pressed', 'false');
    renderPlayerPropChart();
    renderPropLabHeader();
  });
  getEl('chart-window-l5').addEventListener('click', () => {
    propChartWindow = 5;
    getEl('chart-window-l5').classList.add('active');
    getEl('chart-window-l5').setAttribute('aria-pressed', 'true');
    getEl('chart-window-l10').classList.remove('active');
    getEl('chart-window-l10').setAttribute('aria-pressed', 'false');
    renderPlayerPropChart();
    renderPropLabHeader();
  });

  // Home / Away split filter chips on L10 Chart
  const splitMap: Array<{ id: string; mode: 'all' | 'home' | 'away' }> = [
    { id: 'chart-split-all', mode: 'all' },
    { id: 'chart-split-home', mode: 'home' },
    { id: 'chart-split-away', mode: 'away' },
  ];
  for (const sp of splitMap) {
    document.getElementById(sp.id)?.addEventListener('click', () => {
      propChartSplit = sp.mode;
      for (const other of splitMap) {
        const el = document.getElementById(other.id);
        const active = other.mode === sp.mode;
        el?.classList.toggle('active', active);
        el?.setAttribute('aria-pressed', String(active));
      }
      renderPlayerPropChart();
    });
  }

  // Quick Minutes-Bump buttons (-4m, -2m, Base, +2m, +4m)
  document.querySelectorAll<HTMLButtonElement>('[data-min-bump]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const delta = Number(btn.dataset.minBump || 0);
      const baseMin = readNum('prop-season-min') ?? 32;
      const nextMin = Math.max(8, Math.min(46, Number((baseMin + delta).toFixed(1))));
      getInput('prop-expected-min').value = String(nextMin);
      document.querySelectorAll<HTMLButtonElement>('[data-min-bump]').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      updateNbaProp();
    });
  });
  const setPropSort = (mode: 'edge' | 'hit' | 'l5'): void => {
    propSortMode = mode;
    getEl('sort-prop-edge').classList.toggle('active', mode === 'edge');
    getEl('sort-prop-hit').classList.toggle('active', mode === 'hit');
    getEl('sort-prop-l5').classList.toggle('active', mode === 'l5');
    renderPropSuggestions();
  };
  getEl('sort-prop-edge').addEventListener('click', () => setPropSort('edge'));
  getEl('sort-prop-hit').addEventListener('click', () => setPropSort('hit'));
  getEl('sort-prop-l5').addEventListener('click', () => setPropSort('l5'));
  getEl('btn-suggest-3leg').addEventListener('click', () => loadSuggestedSlip(3));
  getEl('btn-suggest-4leg').addEventListener('click', () => loadSuggestedSlip(4));
  getSelect('prop-nba-player').addEventListener('change', () => {
    const sel = getSelect('prop-nba-player');
    const opt = sel.options[sel.selectedIndex];
    const name = opt?.dataset.playerName || opt?.textContent || 'Player';
    const propSel = getSelect('prop-player-select');
    if (Array.from(propSel.options).some((o) => o.value === sel.value)) {
      propSel.value = sel.value;
    }
    void loadNbaPlayer(sel.value, name);
  });
  getSelect('prop-player-select').addEventListener('change', () => {
    const sel = getSelect('prop-player-select');
    const nameInput = getInput('prop-player-name');
    if (sel.value === '__custom__') {
      nameInput.classList.remove('hidden');
      nameInput.focus();
      return;
    }
    if (!sel.value) return;
    const opt = sel.options[sel.selectedIndex];
    const name = opt?.dataset.playerName || opt?.textContent || 'Player';
    nameInput.value = name;
    void loadNbaPlayer(sel.value, name);
  });
  getInput('gm-spread-line').addEventListener('input', () => updatePropGameMarkets(false));
  getInput('gm-total-line').addEventListener('input', () => updatePropGameMarkets(false));
  getEl('btn-gm-away-ml').addEventListener('click', () => {
    if (!currentGameMarketModel) return;
    addGameMarketLeg(`${currentGameMarketModel.awayName} ML`, currentGameMarketModel.awayWin);
  });
  getEl('btn-gm-home-ml').addEventListener('click', () => {
    if (!currentGameMarketModel) return;
    addGameMarketLeg(`${currentGameMarketModel.homeName} ML`, currentGameMarketModel.homeWin);
  });
  getEl('btn-gm-away-sp').addEventListener('click', () => {
    if (!currentGameMarketModel) return;
    const s = -currentGameMarketModel.spreadLine;
    addGameMarketLeg(`${currentGameMarketModel.awayName} ${s >= 0 ? '+' : ''}${s}`, currentGameMarketModel.awaySpread);
  });
  getEl('btn-gm-home-sp').addEventListener('click', () => {
    if (!currentGameMarketModel) return;
    const s = currentGameMarketModel.spreadLine;
    addGameMarketLeg(`${currentGameMarketModel.homeName} ${s >= 0 ? '+' : ''}${s}`, currentGameMarketModel.homeSpread);
  });
  getEl('btn-gm-over').addEventListener('click', () => {
    if (!currentGameMarketModel) return;
    addGameMarketLeg(`Over ${currentGameMarketModel.totalLine} Pts`, currentGameMarketModel.overTotal);
  });
  getEl('btn-gm-under').addEventListener('click', () => {
    if (!currentGameMarketModel) return;
    addGameMarketLeg(`Under ${currentGameMarketModel.totalLine} Pts`, currentGameMarketModel.underTotal);
  });
  getSelect('prop-market').addEventListener('change', () => {
    if (currentNbaPlayerStats) {
      applyPlayerStatToMarket();
    } else {
      updateNbaProp();
    }
  });
  getSelect('builder-correlation').addEventListener('change', updateBetBuilder);
  getEl('btn-add-over').addEventListener('click', () => addCurrentPropToBuilder('Over'));
  getEl('btn-add-under').addEventListener('click', () => addCurrentPropToBuilder('Under'));
  getEl('btn-clear-builder').addEventListener('click', () => {
    builderLegs = [];
    getInput('builder-offered-odds').value = '';
    updateBetBuilder();
  });

  const syncFootballManualSelection = (): void => {
    const homeId = getSelect('fb-home-team').value;
    const awayId = getSelect('fb-away-team').value;
    const pool = [
      ...(liveBoardState.football.mergedMatches ?? []),
      ...(liveState.football.data?.matches ?? []),
    ];
    const matched =
      pool.find(
        (m) =>
          (m.homeTeamId === homeId && m.awayTeamId === awayId) ||
          (m.homeTeamId === awayId && m.awayTeamId === homeId),
      ) ?? null;
    if (matched) {
      liveState.football.selectedMatchId = matched.id;
      selectedFootballMatch = matched;
      applyFootballTeams(homeId, awayId);
      if (liveState.football.data) renderMatchStrip('football', liveState.football.data.matches);
      void loadEnrichedLiveGame('football', matched.leagueKey || getSelect('fb-league').value, matched.id);
    } else {
      liveState.football.selectedMatchId = null;
      selectedFootballMatch = null;
      enrichedRequestToken.football += 1;
      enrichedActiveSelection.football = null;
      getEl('fb-enriched-game-card').classList.add('hidden');
      applyFootballTeams(homeId, awayId);
      if (liveState.football.data) renderMatchStrip('football', liveState.football.data.matches);
    }
  };

  getSelect('fb-home-team').addEventListener('change', syncFootballManualSelection);
  getSelect('fb-away-team').addEventListener('change', syncFootballManualSelection);

  getSelect('bb-home-team').addEventListener('change', () => {
    autoPairBasketballOpponent('home');
    if (liveState.basketball.data) {
      renderBasketballQuickTeams(liveState.basketball.data.teams);
    }
  });
  getSelect('bb-away-team').addEventListener('change', () => {
    autoPairBasketballOpponent('away');
    if (liveState.basketball.data) {
      renderBasketballQuickTeams(liveState.basketball.data.teams);
    }
  });

  getEl('bb-swap-teams').addEventListener('click', () => {
    const homeSel = getSelect('bb-home-team');
    const awaySel = getSelect('bb-away-team');
    const prevHome = homeSel.value;
    homeSel.value = awaySel.value;
    awaySel.value = prevHome;
    liveState.basketball.selectedMatchId = null;
    selectedBasketballMatch = null;
    applyBasketballTeams(homeSel.value, awaySel.value);
    if (liveState.basketball.data) renderBasketballQuickTeams(liveState.basketball.data.teams);
  });

  getEl('btn-bb-pick-home-ml').addEventListener('click', () => addBasketballAdvancePick('home_ml'));
  getEl('btn-bb-pick-away-ml').addEventListener('click', () => addBasketballAdvancePick('away_ml'));
  getEl('btn-bb-pick-home-sp').addEventListener('click', () => addBasketballAdvancePick('home_sp'));
  getEl('btn-bb-pick-away-sp').addEventListener('click', () => addBasketballAdvancePick('away_sp'));
  getEl('btn-bb-pick-over').addEventListener('click', () => addBasketballAdvancePick('over'));
  getEl('btn-bb-pick-under').addEventListener('click', () => addBasketballAdvancePick('under'));
  getEl('btn-clear-bb-picks').addEventListener('click', () => {
    bbAdvancePicks = [];
    saveBasketballAdvancePicks();
    renderBasketballAdvancePicks();
  });

  loadSavedBasketballAdvancePicks();

  getEl('bb-mode-pre').addEventListener('click', () => {
    setBasketballLiveMode(false);
    updateBasketball();
  });
  getEl('bb-mode-live').addEventListener('click', () => {
    setBasketballLiveMode(true);
    updateBasketball();
  });

  const bbAutoBtn = getEl('bb-auto-refresh');
  bbAutoBtn.addEventListener('click', () => {
    const next = basketballAutoRefreshTimer === null;
    setBasketballAutoRefresh(next);
    if (next) {
      void loadLiveLeague('basketball', true);
    }
  });

  document.querySelectorAll('input, #kelly-multiplier').forEach((el) => {
    el.addEventListener('input', updateActive);
    el.addEventListener('change', updateActive);
  });

  const bindSportPicksControls = (sport: SportKey): void => {
    const prefix = sport === 'football' ? 'fb' : 'bb';
    const modes: Array<{ id: string; mode: PicksFilterMode }> = [
      { id: `${prefix}-picks-all`, mode: 'all' },
      { id: `${prefix}-picks-live`, mode: 'live' },
      { id: `${prefix}-picks-upcoming`, mode: 'upcoming' },
      { id: `${prefix}-picks-ev`, mode: 'ev' },
    ];
    for (const m of modes) {
      getEl(m.id).addEventListener('click', () => {
        sportPicksState[sport].filter = m.mode;
        for (const other of modes) {
          const isAct = other.mode === m.mode;
          getEl(other.id).classList.toggle('active', isAct);
          getEl(other.id).setAttribute('aria-pressed', String(isAct));
        }
        renderSportPicks(sport);
      });
    }
    getEl(`${prefix}-picks-refresh`).addEventListener('click', () => void loadSportPicks(sport, true));
  };
  bindSportPicksControls('football');
  bindSportPicksControls('basketball');

  const bindLiveBoardControls = (sport: SportKey): void => {
    const prefix = sport === 'football' ? 'fb' : 'bb';
    const currentMatches = (): LiveMatch[] =>
      liveBoardState[sport].mergedMatches ?? liveState[sport].data?.matches ?? [];

    const setFilter = (mode: LiveBoardFilterMode): void => {
      liveBoardState[sport].filter = mode;
      const allBtn = document.getElementById(`${prefix}-matches-filter-all`);
      const liveBtn = document.getElementById(`${prefix}-matches-filter-live`);
      allBtn?.classList.toggle('active', mode === 'all');
      allBtn?.setAttribute('aria-pressed', String(mode === 'all'));
      liveBtn?.classList.toggle('active', mode === 'live');
      liveBtn?.setAttribute('aria-pressed', String(mode === 'live'));
      renderMatchStrip(sport, currentMatches());
    };

    const setView = (view: LiveBoardViewMode): void => {
      liveBoardState[sport].view = view;
      const cardsBtn = document.getElementById(`${prefix}-matches-view-cards`);
      const pillsBtn = document.getElementById(`${prefix}-matches-view-pills`);
      cardsBtn?.classList.toggle('active', view === 'cards');
      cardsBtn?.setAttribute('aria-pressed', String(view === 'cards'));
      pillsBtn?.classList.toggle('active', view === 'pills');
      pillsBtn?.setAttribute('aria-pressed', String(view === 'pills'));
      renderMatchStrip(sport, currentMatches());
    };

    document.getElementById(`${prefix}-matches-filter-all`)?.addEventListener('click', () => setFilter('all'));
    document.getElementById(`${prefix}-matches-filter-live`)?.addEventListener('click', () => setFilter('live'));
    document.getElementById(`${prefix}-matches-view-cards`)?.addEventListener('click', () => setView('cards'));
    document.getElementById(`${prefix}-matches-view-pills`)?.addEventListener('click', () => setView('pills'));
    document.getElementById(`${prefix}-merge-live-games`)?.addEventListener('click', () => {
      void loadMergedLiveGames(sport, true);
    });
    document.getElementById(`${prefix}-board-auto-refresh`)?.addEventListener('click', () => {
      const next = liveBoardState[sport].autoTimer === null;
      setLiveBoardAutoRefresh(sport, next);
      if (next) {
        if (liveBoardState[sport].mergedMatches) {
          void loadMergedLiveGames(sport, true);
        } else {
          void loadLiveLeague(sport, true);
        }
      }
    });
  };
  bindLiveBoardControls('football');
  bindLiveBoardControls('basketball');

  updateFootball();
  updateBasketball();
  updateTableTennis();
  updateNbaProp();
  updateBetBuilder();

  // Table Tennis event bindings
  getEl('tt-refresh-live').addEventListener('click', () => void loadTableTennisFeed(true));
  getEl('tt-picks-refresh').addEventListener('click', () => void loadTableTennisFeed(true));
  const ttPickFilters: Array<{ id: string; mode: 'all' | 'live' | 'upcoming' | 'ev' }> = [
    { id: 'tt-picks-all', mode: 'all' },
    { id: 'tt-picks-live', mode: 'live' },
    { id: 'tt-picks-upcoming', mode: 'upcoming' },
    { id: 'tt-picks-ev', mode: 'ev' },
  ];
  for (const item of ttPickFilters) {
    getEl(item.id).addEventListener('click', () => {
      ttPicksFilter = item.mode;
      for (const other of ttPickFilters) {
        const active = other.mode === item.mode;
        getEl(other.id).classList.toggle('active', active);
        getEl(other.id).setAttribute('aria-pressed', String(active));
      }
      renderTableTennisPicks();
    });
  }
  getEl('tt-farm-refresh').addEventListener('click', () => void loadTableTennisFeed(true));
  const ttFarmFilters: Array<{
    id: string;
    mode: 'all' | 'safe' | 'value' | 'set1-live' | 'u195' | 'late-sets' | 'dip-snipe' | 'ev-now';
  }> = [
    { id: 'tt-farm-all', mode: 'all' },
    { id: 'tt-farm-safe', mode: 'safe' },
    { id: 'tt-farm-value', mode: 'value' },
    { id: 'tt-farm-set1', mode: 'set1-live' },
    { id: 'tt-farm-u195', mode: 'u195' },
    { id: 'tt-farm-late', mode: 'late-sets' },
    { id: 'tt-farm-dip', mode: 'dip-snipe' },
    { id: 'tt-farm-evnow', mode: 'ev-now' },
  ];
  for (const item of ttFarmFilters) {
    document.getElementById(item.id)?.addEventListener('click', () => {
      ttFarmFilter = item.mode;
      for (const other of ttFarmFilters) {
        const el = document.getElementById(other.id);
        if (!el) continue;
        const active = other.mode === item.mode;
        el.classList.toggle('active', active);
        el.setAttribute('aria-pressed', String(active));
      }
      renderTableTennisSet2Farm();
    });
  }

  // Table Tennis Farm 15s Auto-Scan & Ping Alert toggles
  document.getElementById('tt-farm-autoscan')?.addEventListener('click', (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    if (ttFarmAutoScanTimer !== null) {
      window.clearInterval(ttFarmAutoScanTimer);
      ttFarmAutoScanTimer = null;
      btn.classList.remove('active');
      btn.setAttribute('aria-pressed', 'false');
      btn.textContent = 'Auto-Scan 15s: OFF';
    } else {
      btn.classList.add('active');
      btn.setAttribute('aria-pressed', 'true');
      btn.textContent = 'Auto-Scan 15s: ON';
      void loadTableTennisFeed(true);
      ttFarmAutoScanTimer = window.setInterval(() => {
        if (!document.hidden && !getEl('panel-table-tennis').classList.contains('hidden')) {
          void loadTableTennisFeed(true);
        }
      }, 15_000);
    }
  });

  document.getElementById('tt-farm-ping')?.addEventListener('click', (ev) => {
    ttFarmPingEnabled = !ttFarmPingEnabled;
    const btn = ev.currentTarget as HTMLButtonElement;
    btn.classList.toggle('active', ttFarmPingEnabled);
    btn.setAttribute('aria-pressed', String(ttFarmPingEnabled));
    btn.textContent = ttFarmPingEnabled ? 'Ping: ON' : 'Ping: OFF';
    if (ttFarmPingEnabled) playTtFarmPing();
  });
  getSelect('tt-section-select').addEventListener('change', (ev) => {
    const val = (ev.target as HTMLSelectElement).value;
    applyTableTennisSectionView(val);
  });
  const bindTtToggle = (bodyId: string, btnId: string): void => {
    const btn = document.getElementById(btnId);
    btn?.addEventListener('click', () => {
      const body = document.getElementById(bodyId);
      if (!body) return;
      const willCollapse = !body.classList.contains('hidden');
      setTtCardCollapsed(bodyId, btnId, willCollapse);
    });
  };
  bindTtToggle('tt-ev-body', 'tt-ev-toggle');
  bindTtToggle('tt-farm-body', 'tt-farm-toggle');
  bindTtToggle('tt-matches-body', 'tt-matches-toggle');

  // Table Tennis League / Circuit Filter chips (synced across main bar & Farm bar)
  document.querySelectorAll<HTMLButtonElement>('[data-tt-league]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ttLeagueFilter = (btn.dataset.ttLeague || 'all') as typeof ttLeagueFilter;
      document.querySelectorAll<HTMLButtonElement>('[data-tt-league]').forEach((b) => {
        const active = (b.dataset.ttLeague || 'all') === ttLeagueFilter;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      renderTableTennisPicks();
      renderTableTennisSet2Farm();
      renderTableTennisMatches();
    });
  });

  // Table Tennis Farmville Compounding Ladder bindings
  loadTtFarmLadder();
  const ladderStakeEl = document.getElementById('tt-ladder-stake') as HTMLInputElement | null;
  const ladderOddsEl = document.getElementById('tt-ladder-odds') as HTMLInputElement | null;
  const ladderStepsEl = document.getElementById('tt-ladder-steps') as HTMLInputElement | null;
  const ladderStopEl = document.getElementById('tt-ladder-stoploss') as HTMLInputElement | null;
  if (ladderStakeEl) ladderStakeEl.value = String(ttLadderState.baseStake);
  if (ladderOddsEl) ladderOddsEl.value = String(ttLadderState.avgOdds);
  if (ladderStepsEl) ladderStepsEl.value = String(ttLadderState.targetSteps);
  if (ladderStopEl) ladderStopEl.value = String(ttLadderState.stopLossLimit);
  renderTtFarmLadder();

  const syncLadderInputs = (): void => {
    ttLadderState.baseStake = Math.max(10, Number(ladderStakeEl?.value) || 500);
    ttLadderState.avgOdds = Math.max(1.05, Number(ladderOddsEl?.value) || 1.3);
    ttLadderState.targetSteps = Math.max(2, Math.min(8, Number(ladderStepsEl?.value) || 4));
    ttLadderState.stopLossLimit = Math.max(1, Number(ladderStopEl?.value) || 2);
    saveTtFarmLadder();
    renderTtFarmLadder();
  };
  ladderStakeEl?.addEventListener('input', syncLadderInputs);
  ladderOddsEl?.addEventListener('input', syncLadderInputs);
  ladderStepsEl?.addEventListener('input', syncLadderInputs);
  ladderStopEl?.addEventListener('input', syncLadderInputs);

  document.getElementById('tt-ladder-win')?.addEventListener('click', () => {
    const curStake = ttLadderState.baseStake * Math.pow(ttLadderState.avgOdds, ttLadderState.currentStep - 1);
    const profit = curStake * (ttLadderState.avgOdds - 1);
    ttLadderState.winsToday += 1;
    ttLadderState.sessionPnl += profit;
    if (ttLadderState.currentStep >= ttLadderState.targetSteps) {
      ttLadderState.currentStep = 1; // Completed ladder cycle, bank profit and restart
    } else {
      ttLadderState.currentStep += 1;
    }
    saveTtFarmLadder();
    renderTtFarmLadder();
  });

  document.getElementById('tt-ladder-loss')?.addEventListener('click', () => {
    ttLadderState.lossesToday += 1;
    ttLadderState.sessionPnl -= ttLadderState.baseStake;
    ttLadderState.currentStep = 1;
    saveTtFarmLadder();
    renderTtFarmLadder();
  });

  document.getElementById('tt-ladder-reset')?.addEventListener('click', () => {
    ttLadderState.currentStep = 1;
    ttLadderState.winsToday = 0;
    ttLadderState.lossesToday = 0;
    ttLadderState.sessionPnl = 0;
    saveTtFarmLadder();
    renderTtFarmLadder();
  });

  // Table Tennis Crunch-Time Scalper Simulator buttons
  document.querySelectorAll<HTMLButtonElement>('[data-tt-sim]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [aStr, bStr] = (btn.dataset.ttSim || '8:8').split(':');
      setTableTennisLiveMode(true);
      getInput('tt-live-p1').value = aStr;
      getInput('tt-live-p2').value = bStr;
      updateTableTennis();
    });
  });

  // Table Tennis Farmville Strict Filter (Coin-Flip & Tilt Auto-Filter), Best 2-Leg Double & ROI Journal
  document.getElementById('tt-farm-strict')?.addEventListener('click', (ev) => {
    ttFarmStrictFilter = !ttFarmStrictFilter;
    const btn = ev.currentTarget as HTMLButtonElement;
    btn.classList.toggle('active', ttFarmStrictFilter);
    btn.setAttribute('aria-pressed', String(ttFarmStrictFilter));
    btn.textContent = ttFarmStrictFilter ? 'No Coin-Flips / Tilt: ON' : 'No Coin-Flips / Tilt: OFF';
    renderTableTennisSet2Farm();
  });

  document.getElementById('tt-farm-best-double')?.addEventListener('click', () => {
    loadBestSafeFarmDouble();
  });

  document.getElementById('tt-farm-best-quad')?.addEventListener('click', () => {
    loadBestSafeFarmPicks(4);
  });

  document.getElementById('tt-farm-top-safe-load')?.addEventListener('click', () => {
    loadBestSafeFarmPicks(4);
  });

  loadTtFarmJournal();
  renderTtFarmJournal();
  document.getElementById('tt-journal-toggle')?.addEventListener('click', (ev) => {
    const listEl = document.getElementById('tt-journal-list');
    const btn = ev.currentTarget as HTMLButtonElement;
    if (!listEl) return;
    const willShow = listEl.classList.contains('hidden');
    listEl.classList.toggle('hidden', !willShow);
    btn.setAttribute('aria-expanded', String(willShow));
    btn.textContent = willShow ? '▾ Hide Log' : '▸ Show Log';
  });
  document.getElementById('tt-journal-clear')?.addEventListener('click', () => {
    ttFarmJournal = [];
    saveTtFarmJournal();
    renderTtFarmJournal();
  });

  // Universal Hide/Show toggles + Section View Dropdowns across ALL tabs (Football, Basketball, NBA Props, Table Tennis)
  const applyPanelSectionView = (
    mapping: Record<string, string[]>,
    selected: string,
  ): void => {
    const allIds = new Set<string>();
    for (const ids of Object.values(mapping)) {
      for (const id of ids) allIds.add(id);
    }
    const visibleIds = new Set(selected === 'all' ? Array.from(allIds) : mapping[selected] ?? Array.from(allIds));
    for (const id of allIds) {
      const el = document.getElementById(id);
      if (!el) continue;
      el.classList.toggle('hidden', !visibleIds.has(id));
      if (visibleIds.has(id) && selected !== 'all') {
        el.classList.remove('is-collapsed');
        const toggleBtn = el.querySelector<HTMLButtonElement>(':scope > .card-header .card-collapse-btn');
        if (toggleBtn) {
          toggleBtn.textContent = '▾ Hide';
          toggleBtn.setAttribute('aria-expanded', 'true');
        }
      }
    }
  };

  document.getElementById('fb-section-select')?.addEventListener('change', (ev) => {
    const val = (ev.target as HTMLSelectElement).value;
    applyPanelSectionView(
      {
        picks: ['fb-picks-card'],
        'safe-farm': ['fb-safe-farm-card'],
        matches: ['fb-selector-card'],
        calculator: ['fb-calculator-grid'],
      },
      val,
    );
  });

  // Football 1-click League Filter chips
  document.querySelectorAll<HTMLButtonElement>('[data-fb-league-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      fbLeagueFilter = btn.dataset.fbLeagueFilter || 'all';
      document.querySelectorAll<HTMLButtonElement>('[data-fb-league-filter]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      renderSportPicks('football');
      renderFootballSafeFarmPicks();
    });
  });

  // Safe Football Farm filter chips + Best 2-Leg Safe Double
  const fbSafeFilters: Array<{ id: string; mode: 'all' | 'dc' | 'total' | 'pressure' }> = [
    { id: 'fb-safe-all', mode: 'all' },
    { id: 'fb-safe-dc', mode: 'dc' },
    { id: 'fb-safe-total', mode: 'total' },
    { id: 'fb-safe-pressure', mode: 'pressure' },
  ];
  for (const item of fbSafeFilters) {
    document.getElementById(item.id)?.addEventListener('click', () => {
      fbSafeFarmFilter = item.mode;
      for (const other of fbSafeFilters) {
        const el = document.getElementById(other.id);
        const active = other.mode === item.mode;
        el?.classList.toggle('active', active);
        el?.setAttribute('aria-pressed', String(active));
      }
      renderFootballSafeFarmPicks();
    });
  }

  document.getElementById('fb-safe-double')?.addEventListener('click', () => {
    const banner = document.getElementById('fb-safe-double-banner');
    const scoped = fbSafeFarmPicks.filter((p) => matchesFbLeagueFilter(p.league, p.leagueName));
    const chosen: FootballSafeFarmPick[] = [];
    const usedMatches = new Set<string>();
    for (const p of scoped) {
      if (usedMatches.has(p.matchId)) continue;
      usedMatches.add(p.matchId);
      chosen.push(p);
      if (chosen.length >= 2) break;
    }
    if (!banner || chosen.length === 0) return;
    const combProb = chosen.reduce((a, p) => a * p.modelProb, 1);
    const combFair = combProb > 0.01 ? (1 / combProb).toFixed(2) : '—';
    const combTarget = chosen.reduce((a, p) => a * p.targetMinOdds, 1).toFixed(2);
    const legsTxt = chosen.map((p) => `${p.homeTeamName} vs ${p.awayTeamName}: ${p.pickLabel} (${fmtPct(p.modelProb)})`).join(' + ');
    banner.innerHTML = `<strong>Best 2-Leg Safe Football Double:</strong> ${legsTxt} • Combined <strong>${fmtPct(combProb)}</strong> (Fair ${combFair}, Take ≥${combTarget})`;
    banner.classList.remove('hidden');
  });

  document.getElementById('bb-section-select')?.addEventListener('change', (ev) => {
    const val = (ev.target as HTMLSelectElement).value;
    applyPanelSectionView(
      {
        picks: ['bb-picks-card'],
        'safe-alt': ['bb-safe-farm-card'],
        matches: ['bb-selector-card'],
        calculator: ['bb-calculator-grid'],
      },
      val,
    );
  });

  // Safe Basketball / NBA Alt Farm filter chips + Best 2-Leg Safe Double
  const bbSafeFilters: Array<{ id: string; mode: 'all' | 'spread' | 'total' | 'live' }> = [
    { id: 'bb-safe-all', mode: 'all' },
    { id: 'bb-safe-spread', mode: 'spread' },
    { id: 'bb-safe-total', mode: 'total' },
    { id: 'bb-safe-live', mode: 'live' },
  ];
  for (const item of bbSafeFilters) {
    document.getElementById(item.id)?.addEventListener('click', () => {
      bbSafeAltFilter = item.mode;
      for (const other of bbSafeFilters) {
        const el = document.getElementById(other.id);
        const active = other.mode === item.mode;
        el?.classList.toggle('active', active);
        el?.setAttribute('aria-pressed', String(active));
      }
      renderBasketballSafeAltPicks();
    });
  }

  document.getElementById('bb-safe-double')?.addEventListener('click', () => {
    const chosen: BasketballSafeAltPick[] = [];
    const usedMatches = new Set<string>();
    for (const p of bbSafeAltPicks) {
      if (usedMatches.has(p.matchId)) continue;
      usedMatches.add(p.matchId);
      chosen.push(p);
      if (chosen.length >= 2) break;
    }
    if (chosen.length === 0) return;
    for (const p of chosen) {
      bbAdvancePicks.unshift({
        id: `${Date.now()}-bbsafe-${p.matchId}-${p.category}`,
        league: p.leagueName,
        matchup: `${p.awayTeamName} @ ${p.homeTeamName}`,
        pickLabel: `${p.pickLabel} (Take ≥${p.targetMinOdds.toFixed(2)})`,
        modelProb: p.modelProb,
        bookOdds: p.targetMinOdds,
        createdAt: new Date().toISOString(),
      });
    }
    saveBasketballAdvancePicks();
    renderBasketballAdvancePicks();
    document.getElementById('bb-advance-picks-list')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  document.getElementById('nba-section-select')?.addEventListener('change', (ev) => {
    const val = (ev.target as HTMLSelectElement).value;
    applyPanelSectionView(
      {
        selector: ['nba-selector-card'],
        calculator: ['nba-calculator-grid'],
        statra: ['statra-props-studio'],
      },
      val,
    );
  });

  // Inject ▾ Hide / ▸ Show toggle button on every collapsible .card across all 4 tabs
  document.querySelectorAll<HTMLElement>('.sport-panel .card').forEach((card) => {
    if (card.dataset.noCollapse === '1') return;
    const header = card.querySelector<HTMLElement>(':scope > .card-header');
    if (!header) return;
    if (header.querySelector('#tt-ev-toggle, #tt-farm-toggle, #tt-matches-toggle, .card-collapse-btn')) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn ghost small card-collapse-btn';
    btn.textContent = '▾ Hide';
    btn.setAttribute('aria-expanded', 'true');
    btn.addEventListener('click', () => {
      const collapsed = card.classList.toggle('is-collapsed');
      btn.textContent = collapsed ? '▸ Show' : '▾ Hide';
      btn.setAttribute('aria-expanded', String(!collapsed));
    });

    const toolbar = header.querySelector<HTMLElement>(':scope > .live-toolbar');
    if (toolbar) {
      toolbar.appendChild(btn);
    } else {
      header.appendChild(btn);
    }
  });

  // Wire Collapse All / Expand All buttons on every tab
  const setAllCardsInPanel = (panelId: string, collapse: boolean): void => {
    const panel = document.getElementById(panelId);
    if (!panel) return;
    panel.querySelectorAll<HTMLElement>('.card').forEach((card) => {
      if (card.dataset.noCollapse === '1') return;
      const btn = card.querySelector<HTMLButtonElement>(':scope > .card-header .card-collapse-btn');
      if (btn) {
        card.classList.toggle('is-collapsed', collapse);
        btn.textContent = collapse ? '▸ Show' : '▾ Hide';
        btn.setAttribute('aria-expanded', String(!collapse));
      }
    });
    if (panelId === 'panel-table-tennis') {
      setTtCardCollapsed('tt-ev-body', 'tt-ev-toggle', collapse);
      setTtCardCollapsed('tt-farm-body', 'tt-farm-toggle', collapse);
      setTtCardCollapsed('tt-matches-body', 'tt-matches-toggle', collapse);
    }
  };

  document.querySelectorAll<HTMLButtonElement>('[data-collapse-all]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.collapseAll) setAllCardsInPanel(btn.dataset.collapseAll, true);
    });
  });
  document.querySelectorAll<HTMLButtonElement>('[data-expand-all]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.expandAll) setAllCardsInPanel(btn.dataset.expandAll, false);
    });
  });

  // Statra / Real-Style Player Props Studio bindings
  document.querySelectorAll<HTMLButtonElement>('[data-statra-tab]').forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      const next = (tabBtn.dataset.statraTab || 'popular') as 'popular' | 'game' | 'players';
      statraActiveTab = next;
      document.querySelectorAll<HTMLButtonElement>('[data-statra-tab]').forEach((b) => {
        const active = b.dataset.statraTab === next;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
      });
      if (next === 'players') {
        openStatraPicker(statraMarket);
      } else {
        closeStatraPicker();
        document.getElementById('statra-game-lines')?.classList.toggle('hidden', false);
        document.getElementById('statra-market-grid')?.classList.toggle('hidden', next === 'game');
      }
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-statra-market]').forEach((tile) => {
    tile.addEventListener('click', () => {
      const mk = (tile.dataset.statraMarket || 'pra') as StatraMarketKey;
      openStatraPicker(mk);
    });
  });

  document.getElementById('statra-picker-close')?.addEventListener('click', () => {
    closeStatraPicker();
  });

  document.querySelectorAll<HTMLButtonElement>('#statra-team-seg .statra-seg-btn').forEach((segBtn) => {
    segBtn.addEventListener('click', () => {
      statraTeamFilter = (segBtn.dataset.teamFilter || 'all') as 'all' | 'away' | 'home';
      document.querySelectorAll<HTMLButtonElement>('#statra-team-seg .statra-seg-btn').forEach((b) => {
        b.classList.toggle('active', b === segBtn);
      });
      renderStatraPicker();
    });
  });

  document.getElementById('statra-add-selection')?.addEventListener('click', () => {
    if (!statraLastSelection) return;
    const sel = statraLastSelection;
    builderLegs.push({
      id: `${Date.now()}-statra-${sel.player.athleteId}-${sel.statKey}`,
      label: sel.label,
      modelProb: sel.modelProb,
      singleOdds: sel.fairOdds,
    });
    updateBetBuilder();

    // Also sync Prop Lab & L10 Chart to this player + stat + line
    getInput('prop-player-name').value = sel.player.playerName;
    getSelect('prop-market').value = sel.statKey;
    getInput('prop-season-avg').value = sel.avg.toFixed(1);
    getInput('prop-line').value = sel.line.toFixed(1);
    updateNbaProp();

    const cta = document.getElementById('statra-add-selection');
    if (cta) {
      cta.textContent = `Added "${sel.label}" to Bet Builder ✓`;
      setTimeout(() => {
        cta.textContent = 'Add Selection';
      }, 1500);
    }
  });

  const bindStatraQuickGameBtn = (id: string, prob: number): void => {
    document.getElementById(id)?.addEventListener('click', (ev) => {
      const label = (ev.currentTarget as HTMLElement).textContent?.trim();
      if (!label) return;
      builderLegs.push({
        id: `${Date.now()}-statra-game-${id}`,
        label,
        modelProb: prob,
        singleOdds: Number((1 / prob).toFixed(2)),
      });
      updateBetBuilder();
    });
  };
  bindStatraQuickGameBtn('statra-ml-away', 0.48);
  bindStatraQuickGameBtn('statra-ml-home', 0.55);
  bindStatraQuickGameBtn('statra-sp-away', 0.52);
  bindStatraQuickGameBtn('statra-sp-home', 0.52);
  bindStatraQuickGameBtn('statra-tot-over', 0.52);
  bindStatraQuickGameBtn('statra-tot-under', 0.52);
  getEl('tt-mode-pre').addEventListener('click', () => {
    setTableTennisLiveMode(false);
    updateTableTennis();
  });
  getEl('tt-mode-live').addEventListener('click', () => {
    setTableTennisLiveMode(true);
    updateTableTennis();
  });
  getEl('tt-auto-refresh').addEventListener('click', () => {
    const next = ttAutoRefreshTimer === null;
    setTableTennisAutoRefresh(next);
    if (next) void loadTableTennisFeed(true);
  });
  getEl('tt-swap-players').addEventListener('click', () => {
    const n1 = getInput('tt-p1-name').value;
    getInput('tt-p1-name').value = getInput('tt-p2-name').value;
    getInput('tt-p2-name').value = n1;
    const e1 = getInput('tt-p1-elo').value;
    getInput('tt-p1-elo').value = getInput('tt-p2-elo').value;
    getInput('tt-p2-elo').value = e1;
    const o1 = getInput('tt-odds-p1').value;
    getInput('tt-odds-p1').value = getInput('tt-odds-p2').value;
    getInput('tt-odds-p2').value = o1;
    selectedTtMatch = null;
    updateTableTennis();
  });
  getSelect('tt-strength-mode').addEventListener('change', () => {
    const isDirect = getSelect('tt-strength-mode').value === 'direct';
    getEl('tt-elo-fields').classList.toggle('hidden', isDirect);
    getEl('tt-direct-fields').classList.toggle('hidden', !isDirect);
    updateTableTennis();
  });
  getSelect('tt-best-of').addEventListener('change', updateTableTennis);
  getSelect('tt-builder-correlation').addEventListener('change', updateTableTennisBuilder);
  getEl('btn-clear-tt-builder').addEventListener('click', () => {
    ttBuilderLegs = [];
    getInput('tt-builder-offered-odds').value = '';
    saveTtBuilderLegs();
    updateTableTennisBuilder();
  });
  getEl('btn-tt-add-p1-win').addEventListener('click', () => {
    if (!lastTtSnapshot) return;
    addTableTennisBuilderLeg(`${lastTtSnapshot.scopePrefix} ${lastTtSnapshot.p1Name} W1`, lastTtSnapshot.p1WinProb);
  });
  getEl('btn-tt-add-p2-win').addEventListener('click', () => {
    if (!lastTtSnapshot) return;
    addTableTennisBuilderLeg(`${lastTtSnapshot.scopePrefix} ${lastTtSnapshot.p2Name} W2`, lastTtSnapshot.p2WinProb);
  });
  getEl('btn-tt-add-p1-hc').addEventListener('click', () => {
    if (!lastTtSnapshot) return;
    const s = lastTtSnapshot.ptsHcLine >= 0 ? `+${lastTtSnapshot.ptsHcLine}` : `${lastTtSnapshot.ptsHcLine}`;
    addTableTennisBuilderLeg(`${lastTtSnapshot.scopePrefix} ${lastTtSnapshot.p1Name} (${s})`, lastTtSnapshot.p1HcProb);
  });
  getEl('btn-tt-add-p2-hc').addEventListener('click', () => {
    if (!lastTtSnapshot) return;
    const v = -lastTtSnapshot.ptsHcLine;
    const s = v >= 0 ? `+${v}` : `${v}`;
    addTableTennisBuilderLeg(`${lastTtSnapshot.scopePrefix} ${lastTtSnapshot.p2Name} (${s})`, lastTtSnapshot.p2HcProb);
  });
  getEl('btn-tt-add-over').addEventListener('click', () => {
    if (!lastTtSnapshot) return;
    addTableTennisBuilderLeg(`${lastTtSnapshot.scopePrefix} Over ${lastTtSnapshot.totalLine} Pts`, lastTtSnapshot.overProb);
  });
  getEl('btn-tt-add-under').addEventListener('click', () => {
    if (!lastTtSnapshot) return;
    addTableTennisBuilderLeg(`${lastTtSnapshot.scopePrefix} Under ${lastTtSnapshot.totalLine} Pts`, lastTtSnapshot.underProb);
  });
  loadSavedTtBuilderLegs();
  updateTableTennisBuilder();

  document.querySelectorAll<HTMLButtonElement>('#tt-scope-tabs button[data-tt-scope]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.disabled || btn.classList.contains('hidden')) return;
      const raw = btn.dataset.ttScope ?? 'match';
      const nextScope: 'match' | number = raw === 'match' ? 'match' : Number(raw);
      const wasMatch = ttMarketScope === 'match';
      ttMarketScope = nextScope;
      selectedTtHandicapSide = null;
      selectedTtTotalSide = null;

      document.querySelectorAll<HTMLButtonElement>('#tt-scope-tabs button[data-tt-scope]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', String(active));
      });

      // Auto-adjust Total Points input between Full Match (~74.5) and Single Set (~18.5)
      const curTot = readNum('tt-total-line');
      if (typeof nextScope === 'number' && wasMatch && (curTot === null || curTot > 30)) {
        getInput('tt-total-line').value = '18.5';
        getInput('tt-pts-hc-line').value = '-2.5';
      } else if (nextScope === 'match' && !wasMatch && (curTot === null || curTot <= 30)) {
        getInput('tt-total-line').value = getSelect('tt-best-of').value === '7' ? '98.5' : '74.5';
      }
      updateTableTennis();
    });
  });

  initFloatingDockControls();
  void loadProvidersStatus();

  // Persist league & section dropdown selections across page reloads
  const persistSelectIds = [
    'fb-league',
    'bb-league',
    'fb-section-select',
    'bb-section-select',
    'nba-section-select',
    'tt-section-select',
  ];
  const savedPrefs = loadUiPrefs();
  for (const id of persistSelectIds) {
    const sel = document.getElementById(id) as HTMLSelectElement | null;
    if (!sel) continue;
    const savedVal = savedPrefs[id];
    if (savedVal && Array.from(sel.options).some((o) => o.value === savedVal)) {
      sel.value = savedVal;
      if (id.endsWith('-section-select')) {
        sel.dispatchEvent(new Event('change'));
      }
    }
    sel.addEventListener('change', () => saveUiPref(id, sel.value));
  }

  // Restore last active tab (URL hash takes priority, then localStorage, default 'football')
  const validTabs: ActiveTab[] = ['football', 'basketball', 'nba-props', 'table-tennis'];
  const hashTab = window.location.hash.replace(/^#/, '') as ActiveTab;
  let savedTab: ActiveTab = 'football';
  try {
    const lsTab = window.localStorage.getItem(ACTIVE_TAB_STORAGE_KEY) as ActiveTab | null;
    if (lsTab && validTabs.includes(lsTab)) savedTab = lsTab;
  } catch {
    // Ignore storage errors
  }
  const initialTab: ActiveTab = validTabs.includes(hashTab) ? hashTab : savedTab;
  switchTab(initialTab);
});
}
