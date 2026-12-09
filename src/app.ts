import {
  computeBasketballModel,
  computeFootballPoisson,
  computePlayerProp,
  estimateFootballLambdas,
  evaluateBetBuilder,
  evaluateMarketGroup,
  type BetBuilderLeg,
  type MarketEvaluation,
  type NbaPropMarket,
  type PlayerPropResult,
} from './math.js';
import type {
  LeagueLiveResponse,
  LiveMatch,
  LiveTeamStats,
  NbaPlayerSeasonStats,
  NbaRosterPlayer,
  SportKey,
} from './liveData.js';

type ActiveTab = SportKey | 'nba-props';
type FootballMode = 'avg' | 'xg';

let activeTab: ActiveTab = 'football';
let footballMode: FootballMode = 'avg';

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

    const scorePart = m.state === 'pre' ? m.shortName : `${m.awayTeamName} ${m.awayScore} – ${m.homeScore} ${m.homeTeamName}`;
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

    liveState[sport].data = payload;
    liveState[sport].selectedMatchId = null;

    getInput(`${prefix}-team-filter`).value = '';
    applyTeamFilter(sport);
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

  const model = computeFootballPoisson(lambdaHome, lambdaAway);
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

  getEl('fb-expected-goals').textContent = `${model.lambdaHome.toFixed(2)} – ${model.lambdaAway.toFixed(2)}`;
  getEl('fb-1x2-summary').textContent = `${fmtPct(model.homeWin)} / ${fmtPct(model.draw)} / ${fmtPct(model.awayWin)}`;
  getEl('fb-totals-summary').textContent = `${fmtPct(model.over25)} / ${fmtPct(model.bttsYes)}`;
  getEl('fb-overround').textContent =
    main1x2.overround !== null ? `1X2 Margin: ${(main1x2.overround * 100).toFixed(2)}%` : '1X2 Margin: —';

  const scorelinesEl = getEl('fb-scorelines');
  scorelinesEl.innerHTML = '';
  for (const s of model.topScorelines) {
    const div = document.createElement('div');
    div.className = 'scoreline-pill';
    div.innerHTML = `<strong>${s.homeGoals} – ${s.awayGoals}</strong><span>${fmtPct(s.probability)}</span>`;
    scorelinesEl.appendChild(div);
  }

  renderRows(getEl('fb-table-body'), [...main1x2.rows, ...overUnder.rows, ...btts.rows]);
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
  else if (market === 'threes') avg = Number(Math.max(0.5, (s.pts * (s.threePct / 100)) / 4.2).toFixed(1));

  getInput('prop-season-avg').value = avg.toFixed(1);
  getInput('prop-line').value = (Math.floor(avg) + 0.5).toFixed(1);
  if (s.min > 0) {
    getInput('prop-season-min').value = s.min.toFixed(1);
    getInput('prop-expected-min').value = s.min.toFixed(1);
  }
  updateNbaProp();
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

    const scorePart = m.state === 'pre' ? m.shortName : `${m.awayTeamName} ${m.awayScore} – ${m.homeScore} ${m.homeTeamName}`;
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
    statusEl.textContent = `${playerName} • Live season averages`;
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
  getInput('fb-team-filter').addEventListener('input', () => applyTeamFilter('football'));
  getInput('bb-team-filter').addEventListener('input', () => applyTeamFilter('basketball'));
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
    void loadNbaRoster(getSelect('prop-nba-team').value);
  });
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
    applyFootballTeams(getSelect('fb-home-team').value, getSelect('fb-away-team').value);
    if (liveState.football.data) renderMatchStrip('football', liveState.football.data.matches);
  });
  getSelect('fb-away-team').addEventListener('change', () => {
    liveState.football.selectedMatchId = null;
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
