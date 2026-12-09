import assert from 'node:assert/strict';
import test from 'node:test';
import { parseEspnScoreboard, parseEspnStandings } from './liveData.js';

test('parseEspnStandings parses football goals per game and league average', () => {
  const payload = {
    children: [
      {
        standings: {
          entries: [
            {
              team: { id: '359', displayName: 'Arsenal', shortDisplayName: 'Arsenal' },
              stats: [
                { name: 'gamesPlayed', value: 10 },
                { name: 'wins', value: 7 },
                { name: 'ties', value: 2 },
                { name: 'losses', value: 1 },
                { name: 'pointsFor', value: 20 },
                { name: 'pointsAgainst', value: 8 },
              ],
            },
            {
              team: { id: '364', displayName: 'Liverpool', shortDisplayName: 'Liverpool' },
              stats: [
                { name: 'gamesPlayed', value: 10 },
                { name: 'wins', value: 6 },
                { name: 'ties', value: 2 },
                { name: 'losses', value: 2 },
                { name: 'pointsFor', value: 18 },
                { name: 'pointsAgainst', value: 10 },
              ],
            },
          ],
        },
      },
    ],
  };

  const result = parseEspnStandings(payload, 'football');
  assert.equal(result.teams.length, 2);
  assert.equal(result.teams[0].name, 'Arsenal');
  assert.equal(result.teams[0].avgScored, 2.0);
  assert.equal(result.teams[0].avgAllowed, 0.8);
  assert.equal(result.teams[0].record, '7-2-1');
  assert.equal(result.leagueAvgScored, 1.9);
});

test('parseEspnStandings parses basketball PPG averages', () => {
  const payload = {
    children: [
      {
        standings: {
          entries: [
            {
              team: { id: '2', displayName: 'Boston Celtics', shortDisplayName: 'Celtics' },
              stats: [
                { name: 'wins', value: 18 },
                { name: 'losses', value: 5 },
                { name: 'avgPointsFor', value: 119.44 },
                { name: 'avgPointsAgainst', value: 109.21 },
              ],
            },
          ],
        },
      },
    ],
  };

  const result = parseEspnStandings(payload, 'basketball');
  assert.equal(result.teams.length, 1);
  assert.equal(result.teams[0].avgScored, 119.4);
  assert.equal(result.teams[0].avgAllowed, 109.2);
  assert.equal(result.teams[0].record, '18-5');
});

test('parseEspnScoreboard extracts live and scheduled matches', () => {
  const payload = {
    events: [
      {
        id: 'evt-1',
        shortName: 'NY @ CHA',
        status: { type: { state: 'in', shortDetail: 'Q3 04:12' } },
        competitions: [
          {
            competitors: [
              { homeAway: 'home', score: '82', team: { id: '30', displayName: 'Charlotte Hornets' } },
              { homeAway: 'away', score: '88', team: { id: '18', displayName: 'New York Knicks' } },
            ],
          },
        ],
      },
    ],
  };

  const matches = parseEspnScoreboard(payload);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].state, 'in');
  assert.equal(matches[0].homeTeamId, '30');
  assert.equal(matches[0].awayTeamId, '18');
  assert.equal(matches[0].homeScore, '82');
  assert.equal(matches[0].awayScore, '88');
});
