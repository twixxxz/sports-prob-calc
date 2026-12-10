import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateOverround,
  computeBasketballModel,
  computeFootballHalves,
  computeFootballPoisson,
  computeLiveBasketballModel,
  computeLiveFootballPoisson,
  computePlayerProp,
  computeTableTennisModel,
  computeTableTennisSetDP,
  computeTableTennisSingleSetMarkets,
  estimateFootballLambdas,
  estimateTableTennisPointProb,
  evaluateBetBuilder,
  evaluateFootballCorrelatedSlip,
  evaluateMarketGroup,
  expectedValue,
  impliedProbability,
  kellyStakeFraction,
  normalCdf,
  noVigProbabilities,
  parseBasketballRemainingMinutes,
} from './math.js';

test('impliedProbability and noVigProbabilities strip bookmaker margin accurately', () => {
  assert.equal(impliedProbability(2.0), 0.5);
  assert.equal(impliedProbability(1.0), null);

  // Typical 2-way 1.91 / 1.91 market
  const overround = calculateOverround([1.91, 1.91]);
  assert.ok(overround !== null);
  assert.ok(Math.abs(overround - (2 / 1.91 - 1)) < 1e-9);

  const fair = noVigProbabilities([1.91, 1.91]);
  assert.ok(fair[0] !== null && fair[1] !== null);
  assert.ok(Math.abs(fair[0] - 0.5) < 1e-9);
  assert.ok(Math.abs(fair[1] - 0.5) < 1e-9);
});

test('expectedValue and kellyStakeFraction behave correctly for +EV and -EV bets', () => {
  // 55% win chance at 2.00 decimal odds => EV = +10%, Full Kelly = 10%, Quarter Kelly = 2.5%
  const ev = expectedValue(0.55, 2.0);
  assert.ok(ev !== null && Math.abs(ev - 0.1) < 1e-9);

  const qKelly = kellyStakeFraction(0.55, 2.0, 0.25);
  assert.ok(qKelly !== null && Math.abs(qKelly - 0.025) < 1e-9);

  // Negative EV returns 0 stake
  const negKelly = kellyStakeFraction(0.4, 2.0, 0.25);
  assert.equal(negKelly, 0);
});

test('computeFootballPoisson probabilities sum to 1 and match symmetry', () => {
  const res = computeFootballPoisson(1.4, 1.4);
  assert.ok(Math.abs(res.homeWin + res.draw + res.awayWin - 1) < 1e-9);
  assert.ok(Math.abs(res.homeWin - res.awayWin) < 1e-9);
  assert.ok(Math.abs(res.over25 + res.under25 - 1) < 1e-9);
  assert.ok(Math.abs(res.bttsYes + res.bttsNo - 1) < 1e-9);
  assert.equal(res.topScorelines.length, 6);

  const lambdas = estimateFootballLambdas({
    homeScored: 2.0,
    homeConceded: 1.0,
    awayScored: 1.0,
    awayConceded: 2.0,
    leagueAvgGoals: 1.35,
  });
  assert.ok(lambdas.lambdaHome > lambdas.lambdaAway);
});

test('computeBasketballModel produces coherent moneyline, spread, and total probabilities', () => {
  assert.ok(Math.abs(normalCdf(0) - 0.5) < 1e-6);

  const res = computeBasketballModel({
    homeScored: 116,
    homeAllowed: 110,
    awayScored: 110,
    awayAllowed: 116,
    homeCourtAdvantage: 3,
    marginStdDev: 11.5,
    totalStdDev: 18.0,
    homeSpreadLine: -9.0, // equals exact expected margin of +9 => ~50% cover
    totalPointsLine: 226.0, // equals exact expected total => ~50% over
  });

  assert.ok(Math.abs(res.expectedMargin - 9.0) < 1e-9);
  assert.ok(Math.abs(res.expectedTotal - 226.0) < 1e-9);
  assert.ok(res.homeWin > 0.75);
  assert.ok(Math.abs(res.homeSpreadCover - 0.5) < 1e-6);
  assert.ok(Math.abs(res.overTotal - 0.5) < 1e-6);
});

test('evaluateMarketGroup computes suggested stake when bankroll and odds are valid', () => {
  const evalResult = evaluateMarketGroup(
    [
      { label: 'Home', modelProb: 0.6, odds: 2.0 },
      { label: 'Away', modelProb: 0.4, odds: 1.9 },
    ],
    1000,
    0.25,
  );
  assert.ok(evalResult.overround !== null);
  assert.equal(evalResult.rows.length, 2);
  // Home: Full Kelly = (1*0.6 - 0.4)/1 = 0.2, Quarter Kelly = 0.05 => stake = 50
  assert.ok(evalResult.rows[0].suggestedStake !== null);
  assert.ok(Math.abs(evalResult.rows[0].suggestedStake - 50) < 1e-9);
  assert.equal(evalResult.rows[1].suggestedStake, 0);
});

test('computePlayerProp scales by minutes and models Normal & Poisson props', () => {
  // Exact match of line == mean gives ~50% Over/Under
  const pts = computePlayerProp({
    market: 'pts',
    seasonAvg: 25.0,
    line: 25.0,
    seasonMinutes: 35,
    expectedMinutes: 35,
  });
  assert.ok(Math.abs(pts.overProb - 0.5) < 1e-4);
  assert.ok(Math.abs(pts.overProb + pts.underProb - 1) < 1e-9);

  // Higher expected minutes increases projected mean & Over prob
  const boosted = computePlayerProp({
    market: 'pts',
    seasonAvg: 25.0,
    line: 25.0,
    seasonMinutes: 30,
    expectedMinutes: 36,
  });
  assert.ok(boosted.projectedMean > 29.9);
  assert.ok(boosted.overProb > 0.65);

  // Poisson 3PM prop
  const threes = computePlayerProp({
    market: 'threes',
    seasonAvg: 3.0,
    line: 2.5,
  });
  assert.ok(threes.overProb > 0.5 && threes.overProb < 0.7);
});

test('evaluateBetBuilder combines legs, applies correlation, and computes EV & Kelly', () => {
  const res = evaluateBetBuilder({
    legs: [
      { id: '1', label: 'Player A Over 24.5 PTS', modelProb: 0.6, singleOdds: 1.85 },
      { id: '2', label: 'Player B Over 7.5 REB', modelProb: 0.5, singleOdds: 1.9 },
    ],
    offeredOdds: 4.0,
    bankroll: 1000,
    kellyMultiplier: 0.25,
    correlationAdjust: 0,
  });
  // Independent combined prob = 0.6 * 0.5 = 0.30; at 4.0 odds => EV = +20%
  assert.equal(res.legCount, 2);
  assert.ok(Math.abs(res.independentProb - 0.3) < 1e-9);
  assert.ok(res.ev !== null && Math.abs(res.ev - 0.2) < 1e-9);
  assert.ok(res.suggestedStake !== null && res.suggestedStake > 0);
});

test('computeFootballHalves and evaluateFootballCorrelatedSlip capture exact 1H/2H correlation', () => {
  const halves = computeFootballHalves(1.8, 1.0);
  const htftSum = Object.values(halves.htft).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(htftSum - 1) < 1e-6);
  assert.ok(halves.secondHalf.over05 > halves.firstHalf.over05);

  // Contradictory legs (Home Win + Away Win) must yield 0 correlated prob
  const impossible = evaluateFootballCorrelatedSlip({
    lambdaHome: 1.8,
    lambdaAway: 1.0,
    legKeys: ['ft_1', 'ft_2'],
    offeredOdds: 5.0,
    bankroll: 1000,
    kellyMultiplier: 0.25,
  });
  assert.equal(impossible.correlatedProb, 0);

  // Positively correlated legs (1st Half Home Win + Full Time Home Win) => joint > independent
  const posCorr = evaluateFootballCorrelatedSlip({
    lambdaHome: 1.8,
    lambdaAway: 1.0,
    legKeys: ['h1_1', 'ft_1'],
    offeredOdds: 3.0,
    bankroll: 1000,
    kellyMultiplier: 0.25,
  });
  assert.ok(posCorr.correlatedProb > posCorr.independentProb);
  assert.ok(posCorr.correlationLift > 0);
});

test('computeLiveFootballPoisson conditions probabilities on live score and minute', () => {
  // Home leading 2-0 at 75' should have very high win prob and 100% Over 1.5
  const live = computeLiveFootballPoisson(1.6, 1.1, 2, 0, 75);
  assert.ok(live.homeWin > 0.95);
  assert.equal(live.over15, 1);
  assert.ok(live.over25 > 0.3 && live.over25 < 0.7);
  assert.equal(live.topScorelines[0].homeGoals, 2);
  assert.equal(live.topScorelines[0].awayGoals, 0);
});

test('parseBasketballRemainingMinutes parses NBA/40-min clocks and quarters accurately', () => {
  assert.deepEqual(parseBasketballRemainingMinutes('8:30 - 4th', 'in', 'nba'), {
    remainingMinutes: 8.5,
    totalMinutes: 48,
  });
  assert.deepEqual(parseBasketballRemainingMinutes('Halftime', 'in', 'nba'), {
    remainingMinutes: 24,
    totalMinutes: 48,
  });
  assert.deepEqual(parseBasketballRemainingMinutes('Q3 5:00', 'in', 'kbl'), {
    remainingMinutes: 15,
    totalMinutes: 40,
  });
  assert.deepEqual(parseBasketballRemainingMinutes('2:00 - OT', 'in', 'nba'), {
    remainingMinutes: 2,
    totalMinutes: 48,
  });
});

test('computeLiveBasketballModel conditions handicap and totals on live score and remaining time', () => {
  // Home up 96-84 (+12) with 6 minutes left in a 48-min NBA game
  const live = computeLiveBasketballModel({
    homeScored: 114,
    homeAllowed: 112,
    awayScored: 112,
    awayAllowed: 114,
    homeCourtAdvantage: 2,
    marginStdDev: 11.5,
    totalStdDev: 18.0,
    homeSpreadLine: -8.5,
    totalPointsLine: 208.5,
    currentHomeScore: 96,
    currentAwayScore: 84,
    remainingMinutes: 6,
    totalMinutes: 48,
    isLive: true,
  });
  assert.equal(live.isLive, true);
  assert.ok(live.homeWin > 0.95);
  assert.ok(live.homeSpreadCover > 0.75);
  assert.ok(live.liveMarginStd < 11.5);
  assert.equal(live.handicapLadder.length, 7);
  assert.equal(live.totalLadder.length, 5);
});

test('computeTableTennisSetDP and computeTableTennisModel compute exact 11-pt win-by-2 and live Bo5 odds', () => {
  const even = computeTableTennisSetDP(0.5, 0, 0);
  assert.ok(Math.abs(even.p1Win - 0.5) < 1e-6);
  assert.ok(even.expRemPoints > 17 && even.expRemPoints < 20);

  // Advantage at 10-8 in a set should strongly favor P1
  const lead = computeTableTennisSetDP(0.5, 10, 8);
  assert.ok(lead.p1Win > 0.8);

  const p = estimateTableTennisPointProb({ p1Rating: 680, p2Rating: 580 });
  assert.ok(p > 0.52 && p < 0.62);

  const bo5 = computeTableTennisModel({
    p1PointProb: p,
    bestOf: 5,
    setHandicapLine: -1.5,
    pointHandicapLine: -4.5,
    totalPointsLine: 74.5,
  });
  assert.ok(bo5.p1MatchWin > 0.6);
  assert.ok(Math.abs(bo5.p1MatchWin + bo5.p2MatchWin - 1) < 1e-6);
  assert.ok(bo5.pointHandicapLadder.length >= 7);
  // Liyamado (P1) always gets positive +1.5, +2.5, +3.5 safety handicap lines
  assert.ok(bo5.pointHandicapLadder.some((r) => r.p1Line === 1.5));
  assert.ok(bo5.pointHandicapLadder.some((r) => r.p1Line === 2.5));
  assert.ok(bo5.pointHandicapLadder.some((r) => r.p1Line === 3.5));
  assert.equal(bo5.totalPointsLadder.length, 5);

  // Live 2-0 sets, 8-4 in 3rd set -> very high match win prob
  const liveBo5 = computeTableTennisModel({
    p1PointProb: 0.52,
    bestOf: 5,
    setHandicapLine: -1.5,
    pointHandicapLine: -6.5,
    totalPointsLine: 68.5,
    isLive: true,
    currentP1Sets: 2,
    currentP2Sets: 0,
    currentSetP1Pts: 8,
    currentSetP2Pts: 4,
  });
  assert.ok(liveBo5.p1MatchWin > 0.94);
  assert.ok(liveBo5.p1CurrentSetWinProb > 0.85);

  // Advance Set 2 while Set 1 is still live (completedSets = 0)
  const advSet2 = computeTableTennisSingleSetMarkets({
    p1PointProb: 0.55,
    setNumber: 2,
    pointHandicapLine: -2.5,
    totalPointsLine: 18.5,
    isLive: true,
    completedSets: 0,
    currentSetP1Pts: 7,
    currentSetP2Pts: 3,
  });
  assert.equal(advSet2.mode, 'advance');
  assert.ok(advSet2.p1SetWin > 0.6 && advSet2.p1SetWin < 0.75);
  assert.equal(advSet2.pointHandicapLadder.length, 8);
  assert.equal(advSet2.totalPointsLadder.length, 5);
});
