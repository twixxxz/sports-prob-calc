import {
  computeBasketballModel,
  computeFootballHalves,
  computeFootballPoisson,
  computeLiveFootballPoisson,
  computePlayerProp,
  estimateFootballLambdas,
  evaluateBetBuilder,
  evaluateFootballCorrelatedSlip,
  evaluateMarketGroup,
  type BetBuilderLeg,
  type FootballLegKey,
  type MarketEvaluation,
  type NbaPropMarket,
  type PlayerPropResult,
} from './math.js';
import type {
  GlobalFootballTeamResult,
  LeagueLiveResponse,
  LiveMatch,
  LiveTeamStats,
  NbaPlayerGameLogEntry,
  NbaPlayerSeasonStats,
  NbaPropSuggestion,
  NbaRosterPlayer,
  SportKey,
} from './liveData.js';

type ActiveTab = SportKey | 'nba-props';
type FootballMode = 'avg' | 'xg';
type FootballMarketTab = 'ft' | '1h' | '2h' | 'htft';

let activeTab: ActiveTab = 'football';
let footballMode: FootballMode = 'avg';
let footballMarketTab: FootballMarketTab = 'ft';
let lastFootballLambdas: { lambdaHome: number; lambdaAway: number } = { lambdaHome: 1.9, lambdaAway: 0.9 };
let selectedFootballMatch: LiveMatch | null = null;
let footballAutoRefreshTimer: number | null = null;
let footballSlipLegs: Array<{ key: FootballLegKey; label: string }> = [];
let globalSearchTimer: number | null = null;

const liveState: Record<SportKey, { data: LeagueLiveResponse | null; selectedMatchId: string | null }> = {
  football: { data: null, selectedMatchId: null },
  basketball: { data: null, selectedMatchId: null },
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
let propChartWindow: 10 | 5 = 10;
let propSuggestionsCache: NbaPropSuggestion[] = [];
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

function renderMatchStrip(sport: SportKey, matches: LiveMatch[]): void {
  const prefix = sport === 'football' ? 'fb' : 'bb';
  const container = getEl(`${prefix}-live-matches`);
  container.innerHTML = '';

  if (matches.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'match-empty';
    empty.textContent = 'No scheduled or live matches right now — pick any two teams above.';
    container.appendChild(empty);
    return;
  }

  for (const m of matches.slice(0, 12)) {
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

    btn.addEventListener('click', () => {
      liveState[sport].selectedMatchId = m.id;
      const homeSel = getSelect(`${prefix}-home-team`);
      const awaySel = getSelect(`${prefix}-away-team`);
      homeSel.value = m.homeTeamId;
      awaySel.value = m.awayTeamId;
      if (sport === 'football') {
        selectedFootballMatch = m;
        if (m.odds?.homeDecimal) getInput('fb-odds-1').value = m.odds.homeDecimal.toFixed(2);
        if (m.odds?.drawDecimal) getInput('fb-odds-x').value = m.odds.drawDecimal.toFixed(2);
        if (m.odds?.awayDecimal) getInput('fb-odds-2').value = m.odds.awayDecimal.toFixed(2);
        applyFootballTeams(m.homeTeamId, m.awayTeamId);
      } else {
        applyBasketballTeams(m.homeTeamId, m.awayTeamId);
      }
      renderMatchStrip(sport, matches);
    });

    container.appendChild(btn);
  }
}

async function loadLiveLeague(sport: SportKey, forceRefresh = false): Promise<void> {
  const prefix = sport === 'football' ? 'fb' : 'bb';
  const league = getSelect(`${prefix}-league`).value;
  const statusEl = getEl(`${prefix}-live-status`);
  const errorEl = getEl(`${prefix}-live-error`);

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
      } else {
        selectedFootballMatch = null;
        liveState.football.selectedMatchId = null;
        updateFootball();
      }
    }

    renderMatchStrip(sport, payload.matches);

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

      const homeBtn = document.createElement('button');
      homeBtn.type = 'button';
      homeBtn.className = 'btn secondary small';
      homeBtn.textContent = 'Set Home';
      homeBtn.addEventListener('click', () => {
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
        getInput('fb-away-scored').value = t.avgScored.toFixed(2);
        getInput('fb-away-conceded').value = t.avgAllowed.toFixed(2);
        getEl('fb-live-status').textContent = `Away: ${t.name} (${t.leagueName})`;
        updateFootball();
      });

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

  const model = computeBasketballModel({
    homeScored,
    homeAllowed,
    awayScored,
    awayAllowed,
    homeCourtAdvantage: hca,
    marginStdDev: marginStd,
    totalStdDev: totalStd,
    homeSpreadLine: spreadLine,
    totalPointsLine: totalLine,
  });

  const { bankroll, kellyMultiplier } = getBankrollSettings();

  const moneyline = evaluateMarketGroup(
    [
      { label: 'Home Win (ML)', modelProb: model.homeWin, odds: readNum('bb-odds-home') },
      { label: 'Away Win (ML)', modelProb: model.awayWin, odds: readNum('bb-odds-away') },
    ],
    bankroll,
    kellyMultiplier,
  );

  const spreadLabelHome = spreadLine >= 0 ? `+${spreadLine}` : `${spreadLine}`;
  const spreadLabelAway = -spreadLine >= 0 ? `+${-spreadLine}` : `${-spreadLine}`;

  const spread = evaluateMarketGroup(
    [
      { label: `Home ${spreadLabelHome}`, modelProb: model.homeSpreadCover, odds: readNum('bb-odds-spread-home') },
      { label: `Away ${spreadLabelAway}`, modelProb: model.awaySpreadCover, odds: readNum('bb-odds-spread-away') },
    ],
    bankroll,
    kellyMultiplier,
  );

  const total = evaluateMarketGroup(
    [
      { label: `Over ${totalLine}`, modelProb: model.overTotal, odds: readNum('bb-odds-over') },
      { label: `Under ${totalLine}`, modelProb: model.underTotal, odds: readNum('bb-odds-under') },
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

  renderRows(getEl('bb-table-body'), [...moneyline.rows, ...spread.rows, ...total.rows]);
}

function updateActive(): void {
  if (activeTab === 'football') {
    updateFootball();
  } else if (activeTab === 'basketball') {
    updateBasketball();
  } else {
    updateNbaProp();
    updateBetBuilder();
  }
}

function switchTab(tab: ActiveTab): void {
  activeTab = tab;
  const tabs: Array<{ key: ActiveTab; btnId: string; panelId: string }> = [
    { key: 'football', btnId: 'tab-football', panelId: 'panel-football' },
    { key: 'basketball', btnId: 'tab-basketball', panelId: 'panel-basketball' },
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
  } else if (tab === 'nba-props' && nbaTeamsCache.length === 0) {
    void loadNbaPropTeams();
  }
}

const PROP_MARKET_LABELS: Record<NbaPropMarket, string> = {
  pts: 'PTS',
  reb: 'REB',
  ast: 'AST',
  pra: 'PRA',
  pr: 'PTS+REB',
  pa: 'PTS+AST',
  threes: '3PM',
};

const PROP_MARKET_FULL_NAMES: Record<NbaPropMarket, string> = {
  pts: 'Points',
  reb: 'Rebounds',
  ast: 'Assists',
  pra: 'PTS + REB + AST',
  pr: 'PTS + REB',
  pa: 'PTS + AST',
  threes: '3-Pointers Made',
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
  else if (market === 'threes') avg = s.threesAvg > 0 ? s.threesAvg : Number(Math.max(0.5, (s.pts * (s.threePct / 100)) / 4.2).toFixed(1));

  getInput('prop-season-avg').value = avg.toFixed(1);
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
    case 'threes':
      return g.threes;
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

  const games = propChartWindow === 5 ? gamesAll.slice(-5) : gamesAll.slice(-10);
  const values = games.map((g) => getGameStatForMarket(g, market));
  const hits = values.filter((v) => v > line).length;
  const hitPct = (hits / values.length) * 100;
  const avgVal = values.reduce((a, b) => a + b, 0) / values.length;

  const last5Vals = gamesAll.slice(-5).map((g) => getGameStatForMarket(g, market));
  const l5Hits = last5Vals.filter((v) => v > line).length;
  const l5Pct = last5Vals.length > 0 ? (l5Hits / last5Vals.length) * 100 : 0;

  titleEl.textContent = `${playerName} • ${mktLabel} Line ${line}`;
  subtitleEl.textContent = `Last ${games.length} games (chronological) • Green = Over ${line}, Red = Under ${line}, Blue line = Minutes`;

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

function getSortedSuggestions(): NbaPropSuggestion[] {
  const copy = propSuggestionsCache.slice();
  if (propSortMode === 'hit') {
    copy.sort((a, b) => b.l10HitRate - a.l10HitRate || b.edge - a.edge);
  } else if (propSortMode === 'l5') {
    copy.sort((a, b) => b.l5HitRate - a.l5HitRate || b.l10HitRate - a.l10HitRate);
  } else {
    copy.sort((a, b) => b.edge - a.edge || b.l10HitRate - a.l10HitRate);
  }
  return copy;
}

function renderPropSuggestions(): void {
  const listEl = getEl('prop-suggestions-list');
  const sorted = getSortedSuggestions();
  listEl.innerHTML = '';

  if (sorted.length === 0) {
    listEl.innerHTML =
      '<span class="match-empty">Click any live NBA game above (or select an NBA team) to auto-generate top 3–4 leg player prop picks.</span>';
    return;
  }

  for (const s of sorted.slice(0, 12)) {
    const row = document.createElement('div');
    row.className = 'suggestion-row';

    const left = document.createElement('div');
    const edgeClass = s.edge > 0 ? 'pos' : 'neg';
    left.innerHTML = `
      <div><strong>${s.playerName}</strong> — ${s.side} ${s.line} ${s.marketLabel}</div>
      <div class="suggestion-metrics">
        <span class="${edgeClass}">Edge ${fmtSignedPct(s.edge)}</span>
        <span>Hit ${(s.l10HitRate * 100).toFixed(0)}% (${s.l10Hits}/${s.l10Total})</span>
        <span>L5 ${(s.l5HitRate * 100).toFixed(0)}% (${s.l5Hits}/${s.l5Total})</span>
        <span>Avg ${s.l10Avg}</span>
      </div>
    `;

    const btns = document.createElement('div');
    btns.className = 'suggestion-btns';

    const graphBtn = document.createElement('button');
    graphBtn.type = 'button';
    graphBtn.className = 'btn ghost small';
    graphBtn.textContent = 'Graph';
    graphBtn.addEventListener('click', () => {
      getInput('prop-player-name').value = s.playerName;
      getSelect('prop-market').value = s.market;
      getInput('prop-season-avg').value = s.seasonAvg.toFixed(1);
      getInput('prop-line').value = s.line.toFixed(1);
      currentNbaPlayerStats = {
        athleteId: s.athleteId,
        gp: s.l10Total,
        min: s.recentGames.reduce((a, g) => a + g.min, 0) / Math.max(1, s.recentGames.length),
        pts: s.seasonAvg,
        reb: s.seasonAvg,
        ast: s.seasonAvg,
        stl: 0,
        blk: 0,
        fgPct: 0,
        threePct: 0,
        pra: s.seasonAvg,
        pr: s.seasonAvg,
        pa: s.seasonAvg,
        threesAvg: s.seasonAvg,
        recentGames: s.recentGames,
      };
      updateNbaProp();
      getEl('prop-chart-title').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'btn secondary small';
    addBtn.textContent = '+ Add';
    addBtn.addEventListener('click', () => {
      const fairOdds = s.modelProb > 0 ? Number((1 / s.modelProb).toFixed(2)) : 1.9;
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

    btns.appendChild(graphBtn);
    btns.appendChild(addBtn);
    row.appendChild(left);
    row.appendChild(btns);
    listEl.appendChild(row);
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
    currentNbaPlayerStats = {
      athleteId: top.athleteId,
      gp: top.l10Total,
      min: top.recentGames.reduce((a, g) => a + g.min, 0) / Math.max(1, top.recentGames.length),
      pts: top.seasonAvg,
      reb: top.seasonAvg,
      ast: top.seasonAvg,
      stl: 0,
      blk: 0,
      fgPct: 0,
      threePct: 0,
      pra: top.seasonAvg,
      pr: top.seasonAvg,
      pa: top.seasonAvg,
      threesAvg: top.seasonAvg,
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
    const payload = (await res.json()) as { suggestions?: NbaPropSuggestion[]; error?: string };
    if (!res.ok || !payload.suggestions) throw new Error(payload.error || 'Failed to load suggestions');

    propSuggestionsCache = payload.suggestions;
    statusEl.textContent = `${propSuggestionsCache.length} ranked props ready`;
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

async function loadNbaPlayer(athleteId: string, playerName: string): Promise<void> {
  const statusEl = getEl('prop-live-status');
  const errorEl = getEl('prop-live-error');
  const stripEl = getEl('prop-player-stats-strip');
  errorEl.classList.add('hidden');

  if (!athleteId) {
    stripEl.classList.add('hidden');
    currentNbaPlayerStats = null;
    return;
  }

  getInput('prop-player-name').value = playerName;
  statusEl.textContent = `Loading ${playerName} stats...`;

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
  renderProjectionAnalysisCard(res);
  renderPlayerPropChart();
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

document.addEventListener('DOMContentLoaded', () => {
  getEl('tab-football').addEventListener('click', () => switchTab('football'));
  getEl('tab-basketball').addEventListener('click', () => switchTab('basketball'));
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
  });
  getEl('chart-window-l5').addEventListener('click', () => {
    propChartWindow = 5;
    getEl('chart-window-l5').classList.add('active');
    getEl('chart-window-l5').setAttribute('aria-pressed', 'true');
    getEl('chart-window-l10').classList.remove('active');
    getEl('chart-window-l10').setAttribute('aria-pressed', 'false');
    renderPlayerPropChart();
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

  getSelect('fb-home-team').addEventListener('change', () => {
    liveState.football.selectedMatchId = null;
    selectedFootballMatch = null;
    applyFootballTeams(getSelect('fb-home-team').value, getSelect('fb-away-team').value);
    if (liveState.football.data) renderMatchStrip('football', liveState.football.data.matches);
  });
  getSelect('fb-away-team').addEventListener('change', () => {
    liveState.football.selectedMatchId = null;
    selectedFootballMatch = null;
    applyFootballTeams(getSelect('fb-home-team').value, getSelect('fb-away-team').value);
    if (liveState.football.data) renderMatchStrip('football', liveState.football.data.matches);
  });

  getSelect('bb-home-team').addEventListener('change', () => {
    liveState.basketball.selectedMatchId = null;
    applyBasketballTeams(getSelect('bb-home-team').value, getSelect('bb-away-team').value);
    if (liveState.basketball.data) renderMatchStrip('basketball', liveState.basketball.data.matches);
  });
  getSelect('bb-away-team').addEventListener('change', () => {
    liveState.basketball.selectedMatchId = null;
    applyBasketballTeams(getSelect('bb-home-team').value, getSelect('bb-away-team').value);
    if (liveState.basketball.data) renderMatchStrip('basketball', liveState.basketball.data.matches);
  });

  document.querySelectorAll('input, #kelly-multiplier').forEach((el) => {
    el.addEventListener('input', updateActive);
    el.addEventListener('change', updateActive);
  });

  updateFootball();
  updateBasketball();
  updateNbaProp();
  updateBetBuilder();
  void loadLiveLeague('football');
});
