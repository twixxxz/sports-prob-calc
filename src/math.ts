export interface MarketEvaluation {
  label: string;
  odds: number | null;
  impliedProb: number | null;
  fairProb: number | null;
  modelProb: number;
  edge: number | null;
  ev: number | null;
  kellyFraction: number | null;
  suggestedStake: number | null;
}

export interface ScorelineProb {
  homeGoals: number;
  awayGoals: number;
  probability: number;
}

export interface FootballModelResult {
  lambdaHome: number;
  lambdaAway: number;
  homeWin: number;
  draw: number;
  awayWin: number;
  over25: number;
  under25: number;
  bttsYes: number;
  bttsNo: number;
  topScorelines: ScorelineProb[];
}

export interface BasketballModelResult {
  expectedHomePoints: number;
  expectedAwayPoints: number;
  expectedMargin: number;
  expectedTotal: number;
  homeWin: number;
  awayWin: number;
  homeSpreadCover: number;
  awaySpreadCover: number;
  overTotal: number;
  underTotal: number;
}

export type NbaPropMarket = 'pts' | 'reb' | 'ast' | 'pra' | 'pr' | 'pa' | 'threes';

export interface PlayerPropResult {
  projectedMean: number;
  stdDev: number;
  overProb: number;
  underProb: number;
  fairOddsOver: number | null;
  fairOddsUnder: number | null;
}

export interface BetBuilderLeg {
  id: string;
  label: string;
  modelProb: number;
  singleOdds: number | null;
}

export interface BetBuilderResult {
  legCount: number;
  independentProb: number;
  adjustedProb: number;
  fairCombinedOdds: number | null;
  impliedProb: number | null;
  edge: number | null;
  ev: number | null;
  kellyFraction: number | null;
  suggestedStake: number | null;
}

/**
 * Convert decimal odds (> 1.0) to raw implied probability in [0, 1].
 */
export function impliedProbability(decimalOdds: number): number | null {
  if (!Number.isFinite(decimalOdds) || decimalOdds <= 1) {
    return null;
  }
  return 1 / decimalOdds;
}

/**
 * Calculate bookmaker overround (margin) for a complete set of decimal odds.
 * Returns null if any odd is invalid (<= 1).
 */
export function calculateOverround(oddsList: number[]): number | null {
  if (oddsList.length === 0) return null;
  let sum = 0;
  for (const odd of oddsList) {
    const p = impliedProbability(odd);
    if (p === null) return null;
    sum += p;
  }
  return sum - 1;
}

/**
 * Remove bookmaker vig proportionally to produce fair no-vig probabilities summing to 1.
 */
export function noVigProbabilities(oddsList: number[]): (number | null)[] {
  const implied = oddsList.map(impliedProbability);
  if (implied.some((p) => p === null)) {
    return oddsList.map(() => null);
  }
  const total = (implied as number[]).reduce((acc, p) => acc + p, 0);
  if (total <= 0) {
    return oddsList.map(() => null);
  }
  return (implied as number[]).map((p) => p / total);
}

/**
 * Expected Value (ROI per 1 unit staked): p * odds - 1.
 */
export function expectedValue(modelProb: number, decimalOdds: number): number | null {
  if (!Number.isFinite(modelProb) || modelProb < 0 || modelProb > 1) return null;
  if (!Number.isFinite(decimalOdds) || decimalOdds <= 1) return null;
  return modelProb * decimalOdds - 1;
}

/**
 * Full Kelly fraction for decimal odds, clamped to >= 0.
 * f* = (b*p - q) / b where b = odds - 1, q = 1 - p.
 */
export function kellyStakeFraction(
  modelProb: number,
  decimalOdds: number,
  multiplier = 0.25,
): number | null {
  if (!Number.isFinite(modelProb) || modelProb < 0 || modelProb > 1) return null;
  if (!Number.isFinite(decimalOdds) || decimalOdds <= 1) return null;
  if (!Number.isFinite(multiplier) || multiplier < 0) return null;
  const b = decimalOdds - 1;
  const q = 1 - modelProb;
  const fullKelly = (b * modelProb - q) / b;
  if (fullKelly <= 0) return 0;
  return Math.min(1, fullKelly * multiplier);
}

/**
 * Poisson PMF: P(X = k) = (lambda^k * e^-lambda) / k!
 */
export function poissonPmf(k: number, lambda: number): number {
  if (k < 0 || !Number.isInteger(k) || !Number.isFinite(lambda) || lambda < 0) {
    return 0;
  }
  if (lambda === 0) return k === 0 ? 1 : 0;
  let logFact = 0;
  for (let i = 2; i <= k; i++) {
    logFact += Math.log(i);
  }
  return Math.exp(k * Math.log(lambda) - lambda - logFact);
}

/**
 * Estimate expected goals (lambda) from team home/away averages and league average.
 */
export function estimateFootballLambdas(params: {
  homeScored: number;
  homeConceded: number;
  awayScored: number;
  awayConceded: number;
  leagueAvgGoals: number;
}): { lambdaHome: number; lambdaAway: number } {
  const safeLeague = Math.max(0.2, params.leagueAvgGoals);
  const homeAttack = Math.max(0, params.homeScored) / safeLeague;
  const awayDefense = Math.max(0, params.awayConceded) / safeLeague;
  const awayAttack = Math.max(0, params.awayScored) / safeLeague;
  const homeDefense = Math.max(0, params.homeConceded) / safeLeague;

  const lambdaHome = Math.max(0.05, Math.min(8, homeAttack * awayDefense * safeLeague));
  const lambdaAway = Math.max(0.05, Math.min(8, awayAttack * homeDefense * safeLeague));
  return { lambdaHome, lambdaAway };
}

/**
 * Compute Football match outcome, Over/Under 2.5, BTTS, and top scorelines using independent Poisson.
 */
export function computeFootballPoisson(
  lambdaHome: number,
  lambdaAway: number,
  maxGoals = 10,
): FootballModelResult {
  const homeProbs: number[] = [];
  const awayProbs: number[] = [];
  for (let g = 0; g <= maxGoals; g++) {
    homeProbs.push(poissonPmf(g, lambdaHome));
    awayProbs.push(poissonPmf(g, lambdaAway));
  }

  let homeWin = 0;
  let draw = 0;
  let awayWin = 0;
  let over25 = 0;
  let bttsYes = 0;
  let totalGridMass = 0;
  const scorelines: ScorelineProb[] = [];

  for (let h = 0; h <= maxGoals; h++) {
    for (let a = 0; a <= maxGoals; a++) {
      const p = homeProbs[h] * awayProbs[a];
      totalGridMass += p;
      if (h > a) homeWin += p;
      else if (h === a) draw += p;
      else awayWin += p;

      if (h + a >= 3) over25 += p;
      if (h >= 1 && a >= 1) bttsYes += p;
      scorelines.push({ homeGoals: h, awayGoals: a, probability: p });
    }
  }

  // Normalize tiny truncation tail beyond maxGoals
  const norm = totalGridMass > 0 ? totalGridMass : 1;
  homeWin /= norm;
  draw /= norm;
  awayWin /= norm;
  over25 /= norm;
  bttsYes /= norm;

  scorelines.sort((a, b) => b.probability - a.probability);
  const topScorelines = scorelines.slice(0, 6).map((s) => ({
    ...s,
    probability: s.probability / norm,
  }));

  return {
    lambdaHome,
    lambdaAway,
    homeWin,
    draw,
    awayWin,
    over25,
    under25: Math.max(0, 1 - over25),
    bttsYes,
    bttsNo: Math.max(0, 1 - bttsYes),
    topScorelines,
  };
}

/**
 * Standard normal CDF approximation (Abramowitz & Stegun 7.1.26, max error < 1.5e-7).
 */
export function normalCdf(z: number): number {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const erf = 1 - (((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t) * Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

/**
 * Compute Basketball moneyline, spread cover, and total Over/Under probabilities
 * using Normal distribution approximations for game margin and total points.
 */
export function computeBasketballModel(params: {
  homeScored: number;
  homeAllowed: number;
  awayScored: number;
  awayAllowed: number;
  homeCourtAdvantage: number;
  marginStdDev: number;
  totalStdDev: number;
  homeSpreadLine: number; // e.g., -4.5 means home must win by 5+ (margin + spread > 0)
  totalPointsLine: number; // e.g., 220.5
}): BasketballModelResult {
  const expectedHomePoints = (params.homeScored + params.awayAllowed) / 2 + params.homeCourtAdvantage / 2;
  const expectedAwayPoints = (params.awayScored + params.homeAllowed) / 2 - params.homeCourtAdvantage / 2;
  const expectedMargin = expectedHomePoints - expectedAwayPoints;
  const expectedTotal = expectedHomePoints + expectedAwayPoints;

  const safeMarginStd = Math.max(1, params.marginStdDev);
  const safeTotalStd = Math.max(1, params.totalStdDev);

  // P(Margin > 0)
  const homeWin = 1 - normalCdf((0 - expectedMargin) / safeMarginStd);
  const awayWin = 1 - homeWin;

  // Home covers spread S if Margin + S > 0 => Margin > -S
  const coverThreshold = -params.homeSpreadLine;
  const homeSpreadCover = 1 - normalCdf((coverThreshold - expectedMargin) / safeMarginStd);
  const awaySpreadCover = 1 - homeSpreadCover;

  // P(Total > line)
  const overTotal = 1 - normalCdf((params.totalPointsLine - expectedTotal) / safeTotalStd);
  const underTotal = 1 - overTotal;

  return {
    expectedHomePoints,
    expectedAwayPoints,
    expectedMargin,
    expectedTotal,
    homeWin,
    awayWin,
    homeSpreadCover,
    awaySpreadCover,
    overTotal,
    underTotal,
  };
}

/**
 * Evaluate a set of mutually exclusive market outcomes against bookmaker decimal odds.
 */
export function evaluateMarketGroup(
  outcomes: { label: string; modelProb: number; odds: number | null }[],
  bankroll: number,
  kellyMultiplier: number,
): { overround: number | null; rows: MarketEvaluation[] } {
  const validOdds = outcomes.every((o) => o.odds !== null && o.odds > 1);
  const oddsArray = validOdds ? outcomes.map((o) => o.odds as number) : [];
  const overround = validOdds ? calculateOverround(oddsArray) : null;
  const fairProbs = validOdds ? noVigProbabilities(oddsArray) : outcomes.map(() => null);

  const safeBankroll = Number.isFinite(bankroll) && bankroll > 0 ? bankroll : 0;

  const rows: MarketEvaluation[] = outcomes.map((o, idx) => {
    const imp = o.odds !== null ? impliedProbability(o.odds) : null;
    const fair = fairProbs[idx] ?? null;
    const ev = o.odds !== null ? expectedValue(o.modelProb, o.odds) : null;
    const edge = fair !== null ? o.modelProb - fair : null;
    const kelly = o.odds !== null ? kellyStakeFraction(o.modelProb, o.odds, kellyMultiplier) : null;
    const suggestedStake = kelly !== null && safeBankroll > 0 ? kelly * safeBankroll : null;

    return {
      label: o.label,
      odds: o.odds,
      impliedProb: imp,
      fairProb: fair,
      modelProb: o.modelProb,
      edge,
      ev,
      kellyFraction: kelly,
      suggestedStake,
    };
  });

  return { overround, rows };
}

/**
 * Default empirical NBA single-game standard deviation by stat type.
 */
export function defaultNbaPropStdDev(market: NbaPropMarket, projectedMean: number): number {
  const mean = Math.max(0.5, projectedMean);
  switch (market) {
    case 'pts':
      return Number(Math.max(3.5, mean * 0.32).toFixed(2));
    case 'reb':
      return Number(Math.max(1.8, mean * 0.42).toFixed(2));
    case 'ast':
      return Number(Math.max(1.5, mean * 0.45).toFixed(2));
    case 'pra':
      return Number(Math.max(4.5, mean * 0.28).toFixed(2));
    case 'pr':
      return Number(Math.max(4.0, mean * 0.3).toFixed(2));
    case 'pa':
      return Number(Math.max(4.0, mean * 0.3).toFixed(2));
    case 'threes':
      return Number(Math.sqrt(mean).toFixed(2));
  }
}

/**
 * Compute Over/Under probabilities for an NBA player prop.
 * Uses Poisson for 3PM (discrete low counts) and Normal approximation for PTS/REB/AST/combos.
 */
export function computePlayerProp(params: {
  market: NbaPropMarket;
  seasonAvg: number;
  line: number;
  seasonMinutes?: number | null;
  expectedMinutes?: number | null;
  stdDev?: number | null;
}): PlayerPropResult {
  const minutesFactor =
    params.seasonMinutes && params.seasonMinutes > 0 && params.expectedMinutes && params.expectedMinutes > 0
      ? Math.max(0.25, Math.min(1.8, params.expectedMinutes / params.seasonMinutes))
      : 1;

  const projectedMean = Math.max(0.05, params.seasonAvg * minutesFactor);
  const stdDev =
    params.stdDev && params.stdDev > 0 ? params.stdDev : defaultNbaPropStdDev(params.market, projectedMean);

  let overProb: number;
  if (params.market === 'threes') {
    // P(X > line) = 1 - P(X <= floor(line))
    const cutoff = Math.floor(params.line);
    let underOrEqual = 0;
    for (let k = 0; k <= Math.max(0, cutoff); k++) {
      underOrEqual += poissonPmf(k, projectedMean);
    }
    overProb = cutoff < 0 ? 1 : Math.max(0.001, Math.min(0.999, 1 - underOrEqual));
  } else {
    overProb = Math.max(0.001, Math.min(0.999, 1 - normalCdf((params.line - projectedMean) / Math.max(0.5, stdDev))));
  }

  const underProb = Math.max(0.001, Math.min(0.999, 1 - overProb));

  return {
    projectedMean,
    stdDev,
    overProb,
    underProb,
    fairOddsOver: overProb > 0 ? 1 / overProb : null,
    fairOddsUnder: underProb > 0 ? 1 / underProb : null,
  };
}

/**
 * Evaluate a multi-leg NBA Bet Builder / Same-Game Parlay slip.
 * correlationAdjust is a relative multiplier tweak (e.g., 0 = independent, +0.05 = +5% correlated boost, -0.05 = -5%).
 */
export function evaluateBetBuilder(params: {
  legs: BetBuilderLeg[];
  offeredOdds: number | null;
  bankroll: number;
  kellyMultiplier: number;
  correlationAdjust?: number;
}): BetBuilderResult {
  if (params.legs.length === 0) {
    return {
      legCount: 0,
      independentProb: 0,
      adjustedProb: 0,
      fairCombinedOdds: null,
      impliedProb: params.offeredOdds ? impliedProbability(params.offeredOdds) : null,
      edge: null,
      ev: null,
      kellyFraction: null,
      suggestedStake: null,
    };
  }

  let independentProb = 1;
  for (const leg of params.legs) {
    independentProb *= Math.max(0.001, Math.min(0.999, leg.modelProb));
  }

  const corr = Number.isFinite(params.correlationAdjust) ? (params.correlationAdjust as number) : 0;
  const adjustedProb =
    params.legs.length > 1
      ? Math.max(0.0005, Math.min(0.999, independentProb * (1 + corr)))
      : independentProb;

  const fairCombinedOdds = adjustedProb > 0 ? 1 / adjustedProb : null;
  const imp = params.offeredOdds !== null ? impliedProbability(params.offeredOdds) : null;
  const ev = params.offeredOdds !== null ? expectedValue(adjustedProb, params.offeredOdds) : null;
  const edge = imp !== null ? adjustedProb - imp : null;
  const kelly =
    params.offeredOdds !== null ? kellyStakeFraction(adjustedProb, params.offeredOdds, params.kellyMultiplier) : null;
  const safeBankroll = Number.isFinite(params.bankroll) && params.bankroll > 0 ? params.bankroll : 0;
  const suggestedStake = kelly !== null && safeBankroll > 0 ? kelly * safeBankroll : null;

  return {
    legCount: params.legs.length,
    independentProb,
    adjustedProb,
    fairCombinedOdds,
    impliedProb: imp,
    edge,
    ev,
    kellyFraction: kelly,
    suggestedStake,
  };
}
