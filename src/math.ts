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

export interface FootballHalfSummary {
  lambdaHome: number;
  lambdaAway: number;
  homeWin: number;
  draw: number;
  awayWin: number;
  over05: number;
  under05: number;
  over15: number;
  under15: number;
  bttsYes: number;
  bttsNo: number;
  topScorelines: ScorelineProb[];
}

export interface FootballHalvesAndCorrelated {
  firstHalf: FootballHalfSummary;
  secondHalf: FootballHalfSummary;
  doubleChance: {
    homeOrDraw: number;
    homeOrAway: number;
    drawOrAway: number;
  };
  htft: {
    '1/1': number;
    '1/X': number;
    '1/2': number;
    'X/1': number;
    'X/X': number;
    'X/2': number;
    '2/1': number;
    '2/X': number;
    '2/2': number;
  };
}

export type FootballLegKey =
  | 'ft_1'
  | 'ft_x'
  | 'ft_2'
  | 'dc_1x'
  | 'dc_12'
  | 'dc_x2'
  | 'ft_o15'
  | 'ft_u15'
  | 'ft_o25'
  | 'ft_u25'
  | 'ft_o35'
  | 'ft_u35'
  | 'ft_btts_yes'
  | 'ft_btts_no'
  | 'h1_1'
  | 'h1_x'
  | 'h1_2'
  | 'h1_o05'
  | 'h1_u05'
  | 'h1_o15'
  | 'h1_u15'
  | 'h1_btts_yes'
  | 'h1_btts_no'
  | 'h2_1'
  | 'h2_x'
  | 'h2_2'
  | 'h2_o05'
  | 'h2_u05'
  | 'h2_o15'
  | 'h2_u15'
  | 'h2_btts_yes'
  | 'h2_btts_no'
  | 'htft_11'
  | 'htft_x1'
  | 'htft_xx'
  | 'htft_x2'
  | 'htft_22';

export interface FootballCorrelatedSlipResult {
  legCount: number;
  correlatedProb: number;
  independentProb: number;
  correlationLift: number;
  fairCombinedOdds: number | null;
  impliedProb: number | null;
  edge: number | null;
  ev: number | null;
  kellyFraction: number | null;
  suggestedStake: number | null;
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

export type NbaPropMarket =
  | 'pts'
  | 'reb'
  | 'ast'
  | 'threes'
  | 'pa'
  | 'pr'
  | 'ra'
  | 'pra'
  | 'stl'
  | 'blk'
  | 'sb'
  | 'to';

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
 * Live in-play Football Poisson model conditioned on current score and elapsed minute (0..90).
 */
export function computeLiveFootballPoisson(
  preMatchLambdaHome: number,
  preMatchLambdaAway: number,
  liveHomeScore: number,
  liveAwayScore: number,
  minute: number,
  maxRemGoals = 8,
): FootballModelResult & {
  remainingLambdaHome: number;
  remainingLambdaAway: number;
  over15: number;
  over35: number;
  doubleChance: { homeOrDraw: number; homeOrAway: number; drawOrAway: number };
} {
  const clampedMin = Math.max(0, Math.min(90, minute));
  const remainingFraction = clampedMin >= 90 ? 0 : Math.max(0.02, (90 - clampedMin) / 90);
  const remH = preMatchLambdaHome * remainingFraction;
  const remA = preMatchLambdaAway * remainingFraction;

  const hp = Array.from({ length: maxRemGoals + 1 }, (_, g) => poissonPmf(g, remH));
  const ap = Array.from({ length: maxRemGoals + 1 }, (_, g) => poissonPmf(g, remA));

  let homeWin = 0;
  let draw = 0;
  let awayWin = 0;
  let over15 = 0;
  let over25 = 0;
  let over35 = 0;
  let bttsYes = 0;
  let totalMass = 0;
  const scorelines: ScorelineProb[] = [];

  for (let dh = 0; dh <= maxRemGoals; dh++) {
    for (let da = 0; da <= maxRemGoals; da++) {
      const p = hp[dh] * ap[da];
      totalMass += p;
      const fh = liveHomeScore + dh;
      const fa = liveAwayScore + da;
      if (fh > fa) homeWin += p;
      else if (fh === fa) draw += p;
      else awayWin += p;

      if (fh + fa >= 2) over15 += p;
      if (fh + fa >= 3) over25 += p;
      if (fh + fa >= 4) over35 += p;
      if (fh >= 1 && fa >= 1) bttsYes += p;
      scorelines.push({ homeGoals: fh, awayGoals: fa, probability: p });
    }
  }

  const norm = totalMass > 0 ? totalMass : 1;
  homeWin /= norm;
  draw /= norm;
  awayWin /= norm;
  over15 /= norm;
  over25 /= norm;
  over35 /= norm;
  bttsYes /= norm;

  scorelines.sort((a, b) => b.probability - a.probability);

  return {
    lambdaHome: preMatchLambdaHome,
    lambdaAway: preMatchLambdaAway,
    remainingLambdaHome: remH,
    remainingLambdaAway: remA,
    homeWin,
    draw,
    awayWin,
    over15,
    over25,
    under25: Math.max(0, 1 - over25),
    over35,
    bttsYes,
    bttsNo: Math.max(0, 1 - bttsYes),
    doubleChance: {
      homeOrDraw: homeWin + draw,
      homeOrAway: homeWin + awayWin,
      drawOrAway: draw + awayWin,
    },
    topScorelines: scorelines.slice(0, 6).map((s) => ({ ...s, probability: s.probability / norm })),
  };
}

function computeSingleHalfPoisson(lambdaHome: number, lambdaAway: number, maxGoals = 6): FootballHalfSummary {
  const hp: number[] = [];
  const ap: number[] = [];
  for (let g = 0; g <= maxGoals; g++) {
    hp.push(poissonPmf(g, lambdaHome));
    ap.push(poissonPmf(g, lambdaAway));
  }

  let homeWin = 0;
  let draw = 0;
  let awayWin = 0;
  let over05 = 0;
  let over15 = 0;
  let bttsYes = 0;
  let totalMass = 0;
  const scorelines: ScorelineProb[] = [];

  for (let h = 0; h <= maxGoals; h++) {
    for (let a = 0; a <= maxGoals; a++) {
      const p = hp[h] * ap[a];
      totalMass += p;
      if (h > a) homeWin += p;
      else if (h === a) draw += p;
      else awayWin += p;
      if (h + a >= 1) over05 += p;
      if (h + a >= 2) over15 += p;
      if (h >= 1 && a >= 1) bttsYes += p;
      scorelines.push({ homeGoals: h, awayGoals: a, probability: p });
    }
  }

  const norm = totalMass > 0 ? totalMass : 1;
  homeWin /= norm;
  draw /= norm;
  awayWin /= norm;
  over05 /= norm;
  over15 /= norm;
  bttsYes /= norm;
  scorelines.sort((a, b) => b.probability - a.probability);

  return {
    lambdaHome,
    lambdaAway,
    homeWin,
    draw,
    awayWin,
    over05,
    under05: Math.max(0, 1 - over05),
    over15,
    under15: Math.max(0, 1 - over15),
    bttsYes,
    bttsNo: Math.max(0, 1 - bttsYes),
    topScorelines: scorelines.slice(0, 4).map((s) => ({ ...s, probability: s.probability / norm })),
  };
}

function footballLegSatisfied(key: FootballLegKey, h1: number, a1: number, h2: number, a2: number): boolean {
  const hf = h1 + h2;
  const af = a1 + a2;
  switch (key) {
    case 'ft_1':
      return hf > af;
    case 'ft_x':
      return hf === af;
    case 'ft_2':
      return hf < af;
    case 'dc_1x':
      return hf >= af;
    case 'dc_12':
      return hf !== af;
    case 'dc_x2':
      return hf <= af;
    case 'ft_o15':
      return hf + af >= 2;
    case 'ft_u15':
      return hf + af <= 1;
    case 'ft_o25':
      return hf + af >= 3;
    case 'ft_u25':
      return hf + af <= 2;
    case 'ft_o35':
      return hf + af >= 4;
    case 'ft_u35':
      return hf + af <= 3;
    case 'ft_btts_yes':
      return hf >= 1 && af >= 1;
    case 'ft_btts_no':
      return hf === 0 || af === 0;
    case 'h1_1':
      return h1 > a1;
    case 'h1_x':
      return h1 === a1;
    case 'h1_2':
      return h1 < a1;
    case 'h1_o05':
      return h1 + a1 >= 1;
    case 'h1_u05':
      return h1 + a1 === 0;
    case 'h1_o15':
      return h1 + a1 >= 2;
    case 'h1_u15':
      return h1 + a1 <= 1;
    case 'h1_btts_yes':
      return h1 >= 1 && a1 >= 1;
    case 'h1_btts_no':
      return h1 === 0 || a1 === 0;
    case 'h2_1':
      return h2 > a2;
    case 'h2_x':
      return h2 === a2;
    case 'h2_2':
      return h2 < a2;
    case 'h2_o05':
      return h2 + a2 >= 1;
    case 'h2_u05':
      return h2 + a2 === 0;
    case 'h2_o15':
      return h2 + a2 >= 2;
    case 'h2_u15':
      return h2 + a2 <= 1;
    case 'h2_btts_yes':
      return h2 >= 1 && a2 >= 1;
    case 'h2_btts_no':
      return h2 === 0 || a2 === 0;
    case 'htft_11':
      return h1 > a1 && hf > af;
    case 'htft_x1':
      return h1 === a1 && hf > af;
    case 'htft_xx':
      return h1 === a1 && hf === af;
    case 'htft_x2':
      return h1 === a1 && hf < af;
    case 'htft_22':
      return h1 < a1 && hf < af;
  }
}

/**
 * Compute 1st Half (45% of goals), 2nd Half (55% of goals), Double Chance, and exact correlated HT/FT.
 */
export function computeFootballHalves(
  lambdaHome: number,
  lambdaAway: number,
  firstHalfShare = 0.45,
): FootballHalvesAndCorrelated {
  const lh1 = Math.max(0.02, lambdaHome * firstHalfShare);
  const la1 = Math.max(0.02, lambdaAway * firstHalfShare);
  const lh2 = Math.max(0.02, lambdaHome * (1 - firstHalfShare));
  const la2 = Math.max(0.02, lambdaAway * (1 - firstHalfShare));

  const firstHalf = computeSingleHalfPoisson(lh1, la1, 6);
  const secondHalf = computeSingleHalfPoisson(lh2, la2, 6);

  const maxG = 5;
  const pH1 = Array.from({ length: maxG + 1 }, (_, g) => poissonPmf(g, lh1));
  const pA1 = Array.from({ length: maxG + 1 }, (_, g) => poissonPmf(g, la1));
  const pH2 = Array.from({ length: maxG + 1 }, (_, g) => poissonPmf(g, lh2));
  const pA2 = Array.from({ length: maxG + 1 }, (_, g) => poissonPmf(g, la2));

  const htft = {
    '1/1': 0,
    '1/X': 0,
    '1/2': 0,
    'X/1': 0,
    'X/X': 0,
    'X/2': 0,
    '2/1': 0,
    '2/X': 0,
    '2/2': 0,
  };
  let ftHome = 0;
  let ftDraw = 0;
  let ftAway = 0;
  let mass = 0;

  for (let h1 = 0; h1 <= maxG; h1++) {
    for (let a1 = 0; a1 <= maxG; a1++) {
      const p1 = pH1[h1] * pA1[a1];
      const htKey = h1 > a1 ? '1' : h1 === a1 ? 'X' : '2';
      for (let h2 = 0; h2 <= maxG; h2++) {
        for (let a2 = 0; a2 <= maxG; a2++) {
          const p = p1 * pH2[h2] * pA2[a2];
          mass += p;
          const hf = h1 + h2;
          const af = a1 + a2;
          const ftKey = hf > af ? '1' : hf === af ? 'X' : '2';
          if (ftKey === '1') ftHome += p;
          else if (ftKey === 'X') ftDraw += p;
          else ftAway += p;
          htft[`${htKey}/${ftKey}` as keyof typeof htft] += p;
        }
      }
    }
  }

  const norm = mass > 0 ? mass : 1;
  for (const k of Object.keys(htft) as Array<keyof typeof htft>) {
    htft[k] /= norm;
  }
  ftHome /= norm;
  ftDraw /= norm;
  ftAway /= norm;

  return {
    firstHalf,
    secondHalf,
    doubleChance: {
      homeOrDraw: ftHome + ftDraw,
      homeOrAway: ftHome + ftAway,
      drawOrAway: ftDraw + ftAway,
    },
    htft,
  };
}

/**
 * Evaluate a same-game Football Bet Builder slip with exact joint correlation over the (1H x 2H) score grid.
 */
export function evaluateFootballCorrelatedSlip(params: {
  lambdaHome: number;
  lambdaAway: number;
  legKeys: FootballLegKey[];
  offeredOdds: number | null;
  bankroll: number;
  kellyMultiplier: number;
  firstHalfShare?: number;
}): FootballCorrelatedSlipResult {
  if (params.legKeys.length === 0) {
    return {
      legCount: 0,
      correlatedProb: 0,
      independentProb: 0,
      correlationLift: 0,
      fairCombinedOdds: null,
      impliedProb: params.offeredOdds ? impliedProbability(params.offeredOdds) : null,
      edge: null,
      ev: null,
      kellyFraction: null,
      suggestedStake: null,
    };
  }

  const share = params.firstHalfShare ?? 0.45;
  const lh1 = Math.max(0.02, params.lambdaHome * share);
  const la1 = Math.max(0.02, params.lambdaAway * share);
  const lh2 = Math.max(0.02, params.lambdaHome * (1 - share));
  const la2 = Math.max(0.02, params.lambdaAway * (1 - share));

  const maxG = 5;
  const pH1 = Array.from({ length: maxG + 1 }, (_, g) => poissonPmf(g, lh1));
  const pA1 = Array.from({ length: maxG + 1 }, (_, g) => poissonPmf(g, la1));
  const pH2 = Array.from({ length: maxG + 1 }, (_, g) => poissonPmf(g, lh2));
  const pA2 = Array.from({ length: maxG + 1 }, (_, g) => poissonPmf(g, la2));

  const legMarginals = new Array<number>(params.legKeys.length).fill(0);
  let joint = 0;
  let mass = 0;

  for (let h1 = 0; h1 <= maxG; h1++) {
    for (let a1 = 0; a1 <= maxG; a1++) {
      const p1 = pH1[h1] * pA1[a1];
      for (let h2 = 0; h2 <= maxG; h2++) {
        for (let a2 = 0; a2 <= maxG; a2++) {
          const p = p1 * pH2[h2] * pA2[a2];
          mass += p;
          let allHit = true;
          for (let i = 0; i < params.legKeys.length; i++) {
            if (footballLegSatisfied(params.legKeys[i], h1, a1, h2, a2)) {
              legMarginals[i] += p;
            } else {
              allHit = false;
            }
          }
          if (allHit) joint += p;
        }
      }
    }
  }

  const norm = mass > 0 ? mass : 1;
  const correlatedProb = Math.max(0, Math.min(1, joint / norm));
  let independentProb = 1;
  for (const m of legMarginals) {
    independentProb *= Math.max(0, Math.min(1, m / norm));
  }

  const correlationLift = independentProb > 0 ? (correlatedProb - independentProb) / independentProb : 0;
  const fairCombinedOdds = correlatedProb > 0.0001 ? 1 / correlatedProb : null;
  const imp = params.offeredOdds !== null ? impliedProbability(params.offeredOdds) : null;
  const ev = params.offeredOdds !== null ? expectedValue(correlatedProb, params.offeredOdds) : null;
  const edge = imp !== null ? correlatedProb - imp : null;
  const kelly =
    params.offeredOdds !== null ? kellyStakeFraction(correlatedProb, params.offeredOdds, params.kellyMultiplier) : null;
  const safeBankroll = Number.isFinite(params.bankroll) && params.bankroll > 0 ? params.bankroll : 0;
  const suggestedStake = kelly !== null && safeBankroll > 0 ? kelly * safeBankroll : null;

  return {
    legCount: params.legKeys.length,
    correlatedProb,
    independentProb,
    correlationLift,
    fairCombinedOdds,
    impliedProb: imp,
    edge,
    ev,
    kellyFraction: kelly,
    suggestedStake,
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

export interface BasketballHandicapRow {
  homeLine: number;
  homeCoverProb: number;
  awayCoverProb: number;
  homeFairOdds: number | null;
  awayFairOdds: number | null;
}

export interface BasketballTotalRow {
  line: number;
  overProb: number;
  underProb: number;
  overFairOdds: number | null;
  underFairOdds: number | null;
}

export interface LiveBasketballModelResult extends BasketballModelResult {
  isLive: boolean;
  remainingMinutes: number;
  totalMinutes: number;
  remainingHomePoints: number;
  remainingAwayPoints: number;
  liveMarginStd: number;
  liveTotalStd: number;
  handicapLadder: BasketballHandicapRow[];
  totalLadder: BasketballTotalRow[];
}

/**
 * Parse ESPN-style basketball live clock/status (e.g. "8:25 - 4th", "Halftime", "Q3 4:12", "OT 2:10")
 * into remaining regulation minutes and total game length.
 */
export function parseBasketballRemainingMinutes(
  statusText: string | undefined,
  state: 'pre' | 'in' | 'post',
  league = 'nba',
): { remainingMinutes: number; totalMinutes: number } {
  const isNcaaMen = league === 'mens-college-basketball';
  const is48Min = league === 'nba' || league === 'nba-development' || league === 'pba';
  const totalMinutes = is48Min ? 48 : 40;
  const periodLen = isNcaaMen ? 20 : is48Min ? 12 : 10;
  const totalPeriods = isNcaaMen ? 2 : 4;

  if (state === 'pre') return { remainingMinutes: totalMinutes, totalMinutes };
  if (state === 'post') return { remainingMinutes: 0, totalMinutes };
  if (!statusText) return { remainingMinutes: totalMinutes / 2, totalMinutes };

  const upper = statusText.toUpperCase();
  if (upper.includes('FINAL')) return { remainingMinutes: 0, totalMinutes };
  if (upper.includes('HALF') || upper === 'HT') {
    return { remainingMinutes: totalMinutes / 2, totalMinutes };
  }

  // Parse clock like "8:25" or "42.3"
  let clockMinutes: number | null = null;
  const mmss = statusText.match(/(\d{1,2}):(\d{2})/);
  if (mmss) {
    clockMinutes = Number(mmss[1]) + Number(mmss[2]) / 60;
  } else {
    const secs = statusText.match(/\b(\d{1,2}(?:\.\d+)?)\s*(?:s|sec)?\b/i);
    if (secs && !upper.includes('1ST') && !upper.includes('2ND') && !upper.includes('3RD') && !upper.includes('4TH')) {
      const val = Number(secs[1]);
      if (Number.isFinite(val) && val <= 60) clockMinutes = val / 60;
    }
  }

  if (upper.includes('OT')) {
    const rem = clockMinutes !== null ? Math.min(5, Math.max(0.1, clockMinutes)) : 2.5;
    return { remainingMinutes: Number(rem.toFixed(2)), totalMinutes };
  }

  // Detect period number (1st/2nd/3rd/4th or Q1/Q2/Q3/Q4)
  let period: number | null = null;
  const qMatch = upper.match(/\bQ([1-4])\b/) ?? upper.match(/\b([1-4])(?:ST|ND|RD|TH)\b/);
  if (qMatch) {
    period = Number(qMatch[1]);
  }

  if (period !== null) {
    const clampedPeriod = Math.min(totalPeriods, Math.max(1, period));
    if (upper.includes('END OF')) {
      const rem = (totalPeriods - clampedPeriod) * periodLen;
      return { remainingMinutes: Number(Math.max(0, rem).toFixed(2)), totalMinutes };
    }
    const inPeriod = clockMinutes !== null ? Math.min(periodLen, Math.max(0, clockMinutes)) : periodLen / 2;
    const rem = (totalPeriods - clampedPeriod) * periodLen + inPeriod;
    return { remainingMinutes: Number(Math.max(0, Math.min(totalMinutes, rem)).toFixed(2)), totalMinutes };
  }

  return { remainingMinutes: totalMinutes / 2, totalMinutes };
}

function roundToHalf(n: number): number {
  return Math.floor(n) + 0.5;
}

/**
 * Compute live in-play Basketball moneyline, points handicap (spread), total points,
 * and clickable live handicap & totals ladders conditioned on current score and remaining minutes.
 */
export function computeLiveBasketballModel(params: {
  homeScored: number;
  homeAllowed: number;
  awayScored: number;
  awayAllowed: number;
  homeCourtAdvantage: number;
  marginStdDev: number;
  totalStdDev: number;
  homeSpreadLine: number;
  totalPointsLine: number;
  currentHomeScore: number;
  currentAwayScore: number;
  remainingMinutes: number;
  totalMinutes?: number;
  isLive?: boolean;
}): LiveBasketballModelResult {
  const totalMinutes = Math.max(10, params.totalMinutes ?? 48);
  const remMin = Math.max(0, Math.min(totalMinutes, params.remainingMinutes));
  const f = remMin / totalMinutes;

  const preHome = (params.homeScored + params.awayAllowed) / 2 + params.homeCourtAdvantage / 2;
  const preAway = (params.awayScored + params.homeAllowed) / 2 - params.homeCourtAdvantage / 2;

  const remainingHomePoints = preHome * f;
  const remainingAwayPoints = preAway * f;

  const isLive = params.isLive ?? remMin < totalMinutes;
  const expectedHomePoints = isLive ? params.currentHomeScore + remainingHomePoints : preHome;
  const expectedAwayPoints = isLive ? params.currentAwayScore + remainingAwayPoints : preAway;
  const expectedMargin = expectedHomePoints - expectedAwayPoints;
  const expectedTotal = expectedHomePoints + expectedAwayPoints;

  const baseMarginStd = Math.max(1, params.marginStdDev);
  const baseTotalStd = Math.max(1, params.totalStdDev);
  const liveMarginStd = isLive ? (f <= 0 ? 0.5 : Math.max(1.25, baseMarginStd * Math.sqrt(f))) : baseMarginStd;
  const liveTotalStd = isLive ? (f <= 0 ? 0.5 : Math.max(1.75, baseTotalStd * Math.sqrt(f))) : baseTotalStd;

  const homeWin = 1 - normalCdf((0 - expectedMargin) / liveMarginStd);
  const awayWin = 1 - homeWin;

  const coverThreshold = -params.homeSpreadLine;
  const homeSpreadCover = 1 - normalCdf((coverThreshold - expectedMargin) / liveMarginStd);
  const awaySpreadCover = 1 - homeSpreadCover;

  const overTotal = 1 - normalCdf((params.totalPointsLine - expectedTotal) / liveTotalStd);
  const underTotal = 1 - overTotal;

  // Build 7-line Live Points Handicap Ladder in 1-point steps centered around -expectedMargin
  const centerLine = roundToHalf(-expectedMargin);
  const offsets = [-3, -2, -1, 0, 1, 2, 3];
  const handicapLadder: BasketballHandicapRow[] = offsets.map((delta) => {
    const homeLine = Number((centerLine + delta).toFixed(1));
    const pHome = 1 - normalCdf((-homeLine - expectedMargin) / liveMarginStd);
    const pAway = 1 - pHome;
    return {
      homeLine,
      homeCoverProb: pHome,
      awayCoverProb: pAway,
      homeFairOdds: pHome > 0.005 ? 1 / pHome : null,
      awayFairOdds: pAway > 0.005 ? 1 / pAway : null,
    };
  });

  // Build 5-line Live Totals Ladder centered around expectedTotal
  const centerTotal = Math.max(40.5, roundToHalf(expectedTotal));
  const totalOffsets = [-6, -3, 0, 3, 6];
  const totalLadder: BasketballTotalRow[] = totalOffsets.map((delta) => {
    const line = Number((centerTotal + delta).toFixed(1));
    const pOver = 1 - normalCdf((line - expectedTotal) / liveTotalStd);
    const pUnder = 1 - pOver;
    return {
      line,
      overProb: pOver,
      underProb: pUnder,
      overFairOdds: pOver > 0.005 ? 1 / pOver : null,
      underFairOdds: pUnder > 0.005 ? 1 / pUnder : null,
    };
  });

  return {
    isLive,
    remainingMinutes: remMin,
    totalMinutes,
    remainingHomePoints,
    remainingAwayPoints,
    liveMarginStd,
    liveTotalStd,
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
    handicapLadder,
    totalLadder,
  };
}

// ============================================================================
// Table Tennis (Exact 11-Point Win-by-2 Set DP + Best-of-5 / Best-of-7 Match Model)
// ============================================================================

export interface TableTennisSetScoreProb {
  p1Sets: number;
  p2Sets: number;
  probability: number;
}

export interface TableTennisHandicapRow {
  p1Line: number;
  p1CoverProb: number;
  p2CoverProb: number;
  p1FairOdds: number | null;
  p2FairOdds: number | null;
}

export interface TableTennisTotalRow {
  line: number;
  overProb: number;
  underProb: number;
  overFairOdds: number | null;
  underFairOdds: number | null;
}

export interface TableTennisModelResult {
  isLive: boolean;
  bestOf: 5 | 7;
  p1PointProb: number;
  p1SetWinProb: number;
  p1CurrentSetWinProb: number;
  p1MatchWin: number;
  p2MatchWin: number;
  expectedTotalSets: number;
  expectedTotalPoints: number;
  expectedPointMargin: number;
  p1SetHandicapCover: number;
  p2SetHandicapCover: number;
  p1PointHandicapCover: number;
  p2PointHandicapCover: number;
  overTotalPoints: number;
  underTotalPoints: number;
  setScoreProbs: TableTennisSetScoreProb[];
  pointHandicapLadder: TableTennisHandicapRow[];
  totalPointsLadder: TableTennisTotalRow[];
}

/**
 * Exact probability, expected remaining points, and expected remaining point margin
 * for a Table Tennis set (first to 11, win by 2) from score (s1, s2).
 */
export function computeTableTennisSetDP(
  p1PointProb: number,
  s1 = 0,
  s2 = 0,
): { p1Win: number; expRemPoints: number; expRemMargin: number } {
  const p = Math.max(0.05, Math.min(0.95, p1PointProb));
  const q = 1 - p;

  // Already finished?
  if (s1 >= 11 && s1 - s2 >= 2) return { p1Win: 1, expRemPoints: 0, expRemMargin: 0 };
  if (s2 >= 11 && s2 - s1 >= 2) return { p1Win: 0, expRemPoints: 0, expRemMargin: 0 };

  // At deuce (10-10 or higher tied):
  // P(win from deuce) = p^2 / (p^2 + q^2)
  // Expected remaining points from deuce = 2 / (p^2 + q^2)
  const denom = p * p + q * q;
  const deuceWin = (p * p) / denom;
  const deuceExpRemPts = 2 / denom;
  const deuceExpRemMargin = 2 * deuceWin - 2 * (1 - deuceWin); // +2 if p1 wins, -2 if p2 wins

  // If already in extended deuce (s1 >= 10 && s2 >= 10)
  if (s1 >= 10 && s2 >= 10) {
    const diff = s1 - s2;
    if (diff === 0) return { p1Win: deuceWin, expRemPoints: deuceExpRemPts, expRemMargin: deuceExpRemMargin };
    if (diff === 1) {
      // P1 advantage: wins immediately with prob p (+1 pt, +1 margin), else back to deuce (+1 pt, -1 margin)
      return {
        p1Win: p + q * deuceWin,
        expRemPoints: 1 + q * deuceExpRemPts,
        expRemMargin: p * 1 + q * (-1 + deuceExpRemMargin),
      };
    }
    if (diff === -1) {
      // P2 advantage
      return {
        p1Win: p * deuceWin,
        expRemPoints: 1 + p * deuceExpRemPts,
        expRemMargin: p * (1 + deuceExpRemMargin) + q * -1,
      };
    }
  }

  const winMemo = new Map<string, number>();
  const ptsMemo = new Map<string, number>();
  const mgnMemo = new Map<string, number>();

  const solve = (a: number, b: number): { w: number; pts: number; mgn: number } => {
    if (a >= 11 && a - b >= 2) return { w: 1, pts: 0, mgn: 0 };
    if (b >= 11 && b - a >= 2) return { w: 0, pts: 0, mgn: 0 };
    if (a >= 10 && b >= 10) {
      return { w: deuceWin, pts: deuceExpRemPts, mgn: deuceExpRemMargin };
    }
    const key = `${a}:${b}`;
    const cachedW = winMemo.get(key);
    if (cachedW !== undefined) {
      return { w: cachedW, pts: ptsMemo.get(key)!, mgn: mgnMemo.get(key)! };
    }
    const r1 = solve(a + 1, b);
    const r2 = solve(a, b + 1);
    const w = p * r1.w + q * r2.w;
    const pts = 1 + p * r1.pts + q * r2.pts;
    const mgn = p * (1 + r1.mgn) + q * (-1 + r2.mgn);
    winMemo.set(key, w);
    ptsMemo.set(key, pts);
    mgnMemo.set(key, mgn);
    return { w, pts, mgn };
  };

  const res = solve(Math.max(0, s1), Math.max(0, s2));
  return { p1Win: res.w, expRemPoints: res.pts, expRemMargin: res.mgn };
}

/**
 * Estimate Player 1's per-point win probability from ELO/rating difference or recent win rates.
 */
export function estimateTableTennisPointProb(params: {
  p1Rating?: number | null;
  p2Rating?: number | null;
  p1WinRatePct?: number | null;
  p2WinRatePct?: number | null;
  directPointProb?: number | null;
}): number {
  if (typeof params.directPointProb === 'number' && Number.isFinite(params.directPointProb)) {
    return Math.max(0.15, Math.min(0.85, params.directPointProb));
  }
  // Rating/ELO-based point probability: ~100 ELO ≈ +3.5% per-point edge (~64% Bo5 match win)
  if (
    typeof params.p1Rating === 'number' &&
    typeof params.p2Rating === 'number' &&
    Number.isFinite(params.p1Rating) &&
    Number.isFinite(params.p2Rating)
  ) {
    const diff = params.p1Rating - params.p2Rating;
    const eloPointP = 1 / (1 + Math.pow(10, -diff / 1400));
    return Math.max(0.25, Math.min(0.75, eloPointP));
  }
  if (
    typeof params.p1WinRatePct === 'number' &&
    typeof params.p2WinRatePct === 'number' &&
    Number.isFinite(params.p1WinRatePct) &&
    Number.isFinite(params.p2WinRatePct)
  ) {
    const diff = (params.p1WinRatePct - params.p2WinRatePct) / 100;
    return Math.max(0.3, Math.min(0.7, 0.5 + diff * 0.14));
  }
  return 0.5;
}

/**
 * Full Table Tennis pre-match & live in-play model (Best of 5 or Best of 7):
 * computes exact Match Win, Set Score distribution, Set Handicap, Points Handicap ladder, and Total Points ladder.
 */
export function computeTableTennisModel(params: {
  p1PointProb: number;
  bestOf: 5 | 7;
  setHandicapLine: number; // e.g., -1.5 sets for Player 1
  pointHandicapLine: number; // e.g., -4.5 total match points for Player 1
  totalPointsLine: number; // e.g., 74.5 total match points
  isLive?: boolean;
  currentP1Sets?: number;
  currentP2Sets?: number;
  currentSetP1Pts?: number;
  currentSetP2Pts?: number;
  completedPointsTotal?: number;
  completedPointMargin?: number;
}): TableTennisModelResult {
  const bestOf: 5 | 7 = params.bestOf === 7 ? 7 : 5;
  const setsToWin = bestOf === 7 ? 4 : 3;
  const p = Math.max(0.15, Math.min(0.85, params.p1PointProb));

  const freshSet = computeTableTennisSetDP(p, 0, 0);
  const sWin = freshSet.p1Win;
  const sLose = 1 - sWin;

  const isLive = Boolean(params.isLive);
  const curS1 = isLive ? Math.max(0, Math.min(setsToWin, Math.floor(params.currentP1Sets ?? 0))) : 0;
  const curS2 = isLive ? Math.max(0, Math.min(setsToWin, Math.floor(params.currentP2Sets ?? 0))) : 0;
  const curP1 = isLive ? Math.max(0, Math.floor(params.currentSetP1Pts ?? 0)) : 0;
  const curP2 = isLive ? Math.max(0, Math.floor(params.currentSetP2Pts ?? 0)) : 0;

  const curSet = isLive ? computeTableTennisSetDP(p, curP1, curP2) : freshSet;

  // DP over (sets1, sets2) -> distribution of final set scores
  const finalScoreDist = new Map<string, number>();

  const walkSets = (w1: number, w2: number, prob: number, isFirstPendingSet: boolean): void => {
    if (prob <= 1e-12) return;
    if (w1 >= setsToWin || w2 >= setsToWin) {
      const k = `${w1}-${w2}`;
      finalScoreDist.set(k, (finalScoreDist.get(k) ?? 0) + prob);
      return;
    }
    const pSet = isFirstPendingSet ? curSet.p1Win : sWin;
    walkSets(w1 + 1, w2, prob * pSet, false);
    walkSets(w1, w2 + 1, prob * (1 - pSet), false);
  };

  walkSets(curS1, curS2, 1, isLive && (curP1 > 0 || curP2 > 0));

  const setScoreProbs: TableTennisSetScoreProb[] = [];
  let p1MatchWin = 0;
  let expectedTotalSets = 0;
  let p1SetHandicapCover = 0;

  for (const [k, prob] of finalScoreDist.entries()) {
    const [aStr, bStr] = k.split('-');
    const p1Sets = Number(aStr);
    const p2Sets = Number(bStr);
    setScoreProbs.push({ p1Sets, p2Sets, probability: prob });
    if (p1Sets > p2Sets) p1MatchWin += prob;
    expectedTotalSets += (p1Sets + p2Sets) * prob;
    if (p1Sets - p2Sets + params.setHandicapLine > 0) {
      p1SetHandicapCover += prob;
    }
  }

  setScoreProbs.sort((a, b) => b.probability - a.probability);

  // Expected remaining sets after the current active set
  const completedSets = curS1 + curS2;
  const matchOver = curS1 >= setsToWin || curS2 >= setsToWin;
  const hasActiveSet = !matchOver && (isLive ? curP1 > 0 || curP2 > 0 : false);

  const completedTotalPts = isLive
    ? (params.completedPointsTotal ?? completedSets * freshSet.expRemPoints) + (hasActiveSet ? curP1 + curP2 : 0)
    : 0;
  const completedMargin = isLive
    ? (params.completedPointMargin ?? (curS1 - curS2) * 3.2) + (hasActiveSet ? curP1 - curP2 : 0)
    : 0;

  const expectedRemainingSetsTotal = Math.max(0, expectedTotalSets - completedSets);
  const remFullSetsAfterCurrent = hasActiveSet ? Math.max(0, expectedRemainingSetsTotal - 1) : expectedRemainingSetsTotal;

  const expectedTotalPoints = matchOver
    ? completedTotalPts
    : completedTotalPts + (hasActiveSet ? curSet.expRemPoints : 0) + remFullSetsAfterCurrent * freshSet.expRemPoints;

  const expectedPointMargin = matchOver
    ? completedMargin
    : completedMargin + (hasActiveSet ? curSet.expRemMargin : 0) + remFullSetsAfterCurrent * freshSet.expRemMargin;

  // Variance scales with remaining expected sets (empirical TT std: ~9.5 pts total per 3.8-set Bo5, ~7.2 pts margin)
  const remFrac = Math.max(0.05, expectedRemainingSetsTotal / (bestOf === 7 ? 5.2 : 3.8));
  const totalPointsStd = matchOver ? 0.5 : Math.max(2.5, (bestOf === 7 ? 12.5 : 10.5) * Math.sqrt(remFrac));
  const pointMarginStd = matchOver ? 0.5 : Math.max(2.0, (bestOf === 7 ? 9.5 : 7.8) * Math.sqrt(remFrac));

  const p1PointHandicapCover = 1 - normalCdf((-params.pointHandicapLine - expectedPointMargin) / pointMarginStd);
  const p2PointHandicapCover = 1 - p1PointHandicapCover;
  const overTotalPoints = 1 - normalCdf((params.totalPointsLine - expectedTotalPoints) / totalPointsStd);
  const underTotalPoints = 1 - overTotalPoints;

  // 7-line Points Handicap Ladder in 1-point steps around -expectedPointMargin,
  // ALWAYS guaranteeing positive (+1.5, +2.5, +3.5) safety lines for the Liyamado (favored player)
  const centerHc = roundToHalf(-expectedPointMargin);
  const rawHcLines = new Set<number>([-3, -2, -1, 0, 1, 2, 3].map((delta) => Number((centerHc + delta).toFixed(1))));
  if (p1MatchWin >= 0.5) {
    // P1 is Liyamado -> guarantee +1.5, +2.5, +3.5 for P1
    rawHcLines.add(1.5);
    rawHcLines.add(2.5);
    rawHcLines.add(3.5);
  } else {
    // P2 is Liyamado -> guarantee +1.5, +2.5, +3.5 for P2 (p1Line = -1.5, -2.5, -3.5)
    rawHcLines.add(-1.5);
    rawHcLines.add(-2.5);
    rawHcLines.add(-3.5);
  }
  const sortedHcLines = Array.from(rawHcLines).sort((a, b) => a - b);
  const pointHandicapLadder: TableTennisHandicapRow[] = sortedHcLines.map((p1Line) => {
    const p1Cover = 1 - normalCdf((-p1Line - expectedPointMargin) / pointMarginStd);
    const p2Cover = 1 - p1Cover;
    return {
      p1Line,
      p1CoverProb: p1Cover,
      p2CoverProb: p2Cover,
      p1FairOdds: p1Cover > 0.005 ? 1 / p1Cover : null,
      p2FairOdds: p2Cover > 0.005 ? 1 / p2Cover : null,
    };
  });

  // 5-line Total Points Ladder in 2-point steps around expectedTotalPoints
  const centerTot = Math.max(33.5, roundToHalf(expectedTotalPoints));
  const totalPointsLadder: TableTennisTotalRow[] = [-4, -2, 0, 2, 4].map((delta) => {
    const line = Number((centerTot + delta).toFixed(1));
    const pOver = 1 - normalCdf((line - expectedTotalPoints) / totalPointsStd);
    const pUnder = 1 - pOver;
    return {
      line,
      overProb: pOver,
      underProb: pUnder,
      overFairOdds: pOver > 0.005 ? 1 / pOver : null,
      underFairOdds: pUnder > 0.005 ? 1 / pUnder : null,
    };
  });

  return {
    isLive,
    bestOf,
    p1PointProb: p,
    p1SetWinProb: sWin,
    p1CurrentSetWinProb: curSet.p1Win,
    p1MatchWin,
    p2MatchWin: Math.max(0, 1 - p1MatchWin),
    expectedTotalSets,
    expectedTotalPoints,
    expectedPointMargin,
    p1SetHandicapCover,
    p2SetHandicapCover: Math.max(0, 1 - p1SetHandicapCover),
    p1PointHandicapCover,
    p2PointHandicapCover,
    overTotalPoints,
    underTotalPoints,
    setScoreProbs,
    pointHandicapLadder,
    totalPointsLadder,
  };
}

export interface TableTennisSingleSetResult {
  setNumber: number;
  mode: 'live' | 'advance' | 'completed';
  p1SetWin: number;
  p2SetWin: number;
  expectedTotalPoints: number;
  expectedMargin: number;
  p1PointHandicapCover: number;
  p2PointHandicapCover: number;
  overTotalPoints: number;
  underTotalPoints: number;
  pointHandicapLadder: TableTennisHandicapRow[];
  totalPointsLadder: TableTennisTotalRow[];
}

/**
 * Exact single-set Table Tennis distribution (first to 11, win by 2) for Advance Set betting
 * (e.g. Set 2 Winner, Set 2 Points Handicap -2.5/+2.5, Set 2 Total Points O/U 18.5).
 */
export function computeTableTennisSingleSetMarkets(params: {
  p1PointProb: number;
  setNumber: number;
  pointHandicapLine: number;
  totalPointsLine: number;
  isLive?: boolean;
  completedSets?: number;
  currentSetP1Pts?: number;
  currentSetP2Pts?: number;
}): TableTennisSingleSetResult {
  const p = Math.max(0.15, Math.min(0.85, params.p1PointProb));
  const q = 1 - p;
  const completedSets = params.isLive ? Math.max(0, Math.floor(params.completedSets ?? 0)) : 0;
  const isThisSetLive = Boolean(params.isLive) && params.setNumber === completedSets + 1;
  const isCompleted = Boolean(params.isLive) && params.setNumber <= completedSets;

  const startA = isThisSetLive ? Math.max(0, Math.floor(params.currentSetP1Pts ?? 0)) : 0;
  const startB = isThisSetLive ? Math.max(0, Math.floor(params.currentSetP2Pts ?? 0)) : 0;

  // Forward DP over (a, b) up to 24-24 (captures >99.99% of extended deuce outcomes exactly)
  const MAX_PT = 24;
  const states = new Map<string, number>();
  states.set(`${startA}:${startB}`, 1);

  const terminalScores: Array<{ a: number; b: number; prob: number }> = [];

  for (let step = 0; step < 60 && states.size > 0; step++) {
    const next = new Map<string, number>();
    for (const [k, prob] of states.entries()) {
      if (prob < 1e-11) continue;
      const [aStr, bStr] = k.split(':');
      const a = Number(aStr);
      const b = Number(bStr);

      if ((a >= 11 || b >= 11) && Math.abs(a - b) >= 2) {
        terminalScores.push({ a, b, prob });
        continue;
      }
      if (a >= MAX_PT || b >= MAX_PT) {
        // Resolve remaining tail via exact deuce split
        const denom = p * p + q * q;
        const pWinTail = (p * p) / denom;
        terminalScores.push({ a: Math.max(a, b) + 2, b: Math.max(a, b), prob: prob * pWinTail });
        terminalScores.push({ a: Math.max(a, b), b: Math.max(a, b) + 2, prob: prob * (1 - pWinTail) });
        continue;
      }

      const k1 = `${a + 1}:${b}`;
      const k2 = `${a}:${b + 1}`;
      next.set(k1, (next.get(k1) ?? 0) + prob * p);
      next.set(k2, (next.get(k2) ?? 0) + prob * q);
    }
    states.clear();
    for (const [nk, np] of next.entries()) {
      states.set(nk, np);
    }
  }

  let totalMass = 0;
  let p1SetWin = 0;
  let expTotal = 0;
  let expMargin = 0;

  for (const t of terminalScores) {
    totalMass += t.prob;
    if (t.a > t.b) p1SetWin += t.prob;
    expTotal += (t.a + t.b) * t.prob;
    expMargin += (t.a - t.b) * t.prob;
  }
  const norm = totalMass > 0 ? totalMass : 1;
  p1SetWin /= norm;
  expTotal /= norm;
  expMargin /= norm;

  const probHandicapCover = (line: number): number => {
    let hit = 0;
    for (const t of terminalScores) {
      if (t.a - t.b + line > 0) hit += t.prob;
    }
    return hit / norm;
  };

  const probTotalOver = (line: number): number => {
    let hit = 0;
    for (const t of terminalScores) {
      if (t.a + t.b > line) hit += t.prob;
    }
    return hit / norm;
  };

  const p1PointHandicapCover = probHandicapCover(params.pointHandicapLine);
  const overTotalPoints = probTotalOver(params.totalPointsLine);

  const hcLines = [-4.5, -3.5, -2.5, -1.5, 1.5, 2.5, 3.5, 4.5];
  const pointHandicapLadder: TableTennisHandicapRow[] = hcLines.map((p1Line) => {
    const p1Cov = probHandicapCover(p1Line);
    const p2Cov = Math.max(0, 1 - p1Cov);
    return {
      p1Line,
      p1CoverProb: p1Cov,
      p2CoverProb: p2Cov,
      p1FairOdds: p1Cov > 0.005 ? 1 / p1Cov : null,
      p2FairOdds: p2Cov > 0.005 ? 1 / p2Cov : null,
    };
  });

  // Dynamic 5-line single-set Over/Under ladder centered on real-time expected set total
  const minRealisticTotal = Math.max(15.5, startA + startB + 1.5);
  const centerSetTot = Math.max(minRealisticTotal, roundToHalf(expTotal));
  const totLines = [-2, -1, 0, 1, 2].map((d) => Number(Math.max(13.5, centerSetTot + d).toFixed(1)));
  const totalPointsLadder: TableTennisTotalRow[] = totLines.map((line) => {
    const pOver = probTotalOver(line);
    const pUnder = Math.max(0, 1 - pOver);
    return {
      line,
      overProb: pOver,
      underProb: pUnder,
      overFairOdds: pOver > 0.005 ? 1 / pOver : null,
      underFairOdds: pUnder > 0.005 ? 1 / pUnder : null,
    };
  });

  return {
    setNumber: params.setNumber,
    mode: isCompleted ? 'completed' : isThisSetLive ? 'live' : 'advance',
    p1SetWin,
    p2SetWin: Math.max(0, 1 - p1SetWin),
    expectedTotalPoints: expTotal,
    expectedMargin: expMargin,
    p1PointHandicapCover,
    p2PointHandicapCover: Math.max(0, 1 - p1PointHandicapCover),
    overTotalPoints,
    underTotalPoints: Math.max(0, 1 - overTotalPoints),
    pointHandicapLadder,
    totalPointsLadder,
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
    case 'ra':
      return Number(Math.max(2.5, mean * 0.36).toFixed(2));
    case 'threes':
    case 'stl':
    case 'blk':
    case 'sb':
    case 'to':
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
  if (
    params.market === 'threes' ||
    params.market === 'stl' ||
    params.market === 'blk' ||
    params.market === 'sb' ||
    params.market === 'to'
  ) {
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
