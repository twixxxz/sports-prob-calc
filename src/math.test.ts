import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateOverround,
  computeBasketballModel,
  computeFootballPoisson,
  estimateFootballLambdas,
  evaluateMarketGroup,
  expectedValue,
  impliedProbability,
  kellyStakeFraction,
  normalCdf,
  noVigProbabilities,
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
