import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSuggestionsFromPlayer,
  formatPhilippineTime,
  parseEspnNbaGameLog,
  parseEspnNbaPlayerStats,
  parseEspnNbaRoster,
  parseEspnScoreboard,
  parseEspnStandings,
} from './liveData.js';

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

test('parseEspnScoreboard extracts live and scheduled matches in PHT', () => {
  const payload = {
    events: [
      {
        id: 'evt-1',
        date: '2026-12-10T12:00:00Z',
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
      {
        id: 'evt-2',
        date: '2026-12-10T12:00:00Z',
        shortName: 'BOS @ LAL',
        status: { type: { state: 'pre', shortDetail: '12/10 - 7:00 AM EST' } },
        competitions: [
          {
            competitors: [
              { homeAway: 'home', score: '0', team: { id: '13', displayName: 'Los Angeles Lakers' } },
              { homeAway: 'away', score: '0', team: { id: '2', displayName: 'Boston Celtics' } },
            ],
          },
        ],
      },
    ],
  };

  const matches = parseEspnScoreboard(payload);
  assert.equal(matches.length, 2);
  assert.equal(matches[0].state, 'in');
  assert.equal(matches[0].statusText, 'Q3 04:12');
  assert.equal(matches[1].state, 'pre');
  assert.ok(matches[1].statusText.includes('8:00 PM PHT'));
  assert.ok((formatPhilippineTime('2026-12-10T00:00:00Z') ?? '').includes('8:00 AM PHT'));
});

test('parseEspnNbaRoster and parseEspnNbaPlayerStats extract active roster and season averages', () => {
  const roster = parseEspnNbaRoster({
    athletes: [
      { id: '2', displayName: 'Jaylen Brown', position: { abbreviation: 'SG' }, jersey: '7' },
      {
        id: '1',
        displayName: 'Derrick White',
        position: { abbreviation: 'PG' },
        jersey: '9',
        injuries: [{ status: 'Day-To-Day' }],
      },
    ],
  });
  assert.equal(roster.length, 2);
  assert.equal(roster[0].name, 'Derrick White');
  assert.equal(roster[0].injuryStatus, 'Day-To-Day');

  const stats = parseEspnNbaPlayerStats(
    {
      statistics: {
        labels: ['GP', 'MIN', 'FG%', '3P%', 'REB', 'AST', 'STL', 'BLK', 'PTS'],
        splits: [
          {
            displayName: 'Regular Season',
            stats: ['22', '34.8', '47.5', '38.1', '7.2', '6.7', '1.0', '0.7', '26.3'],
          },
        ],
      },
    },
    '4065648',
  );
  assert.ok(stats !== null);
  assert.equal(stats.pts, 26.3);
  assert.equal(stats.pra, 40.2);
  assert.equal(stats.pr, 33.5);
  assert.equal(stats.pa, 33.0);
});

test('parseEspnNbaGameLog and buildSuggestionsFromPlayer compute L10/L5 hit rates and edges', () => {
  const log = parseEspnNbaGameLog({
    labels: ['MIN', 'FG', 'FG%', '3PT', '3P%', 'FT', 'FT%', 'REB', 'AST', 'BLK', 'STL', 'PF', 'TO', 'PTS'],
    events: {
      g1: { gameDate: '2026-12-09T00:00Z', opponent: { abbreviation: 'ATL' } },
      g2: { gameDate: '2026-12-06T00:00Z', opponent: { abbreviation: 'DET' } },
      g3: { gameDate: '2026-12-03T00:00Z', opponent: { abbreviation: 'CHA' } },
      g4: { gameDate: '2026-12-01T00:00Z', opponent: { abbreviation: 'MIA' } },
    },
    seasonTypes: [
      {
        categories: [
          {
            events: [
              { eventId: 'g1', stats: ['36', '10-18', '55', '4-8', '50', '4-4', '100', '8', '6', '1', '1', '2', '2', '28'] },
              { eventId: 'g2', stats: ['34', '9-17', '52', '3-7', '42', '5-6', '83', '7', '5', '0', '1', '2', '3', '26'] },
              { eventId: 'g3', stats: ['35', '8-16', '50', '2-6', '33', '6-6', '100', '6', '7', '1', '2', '1', '2', '24'] },
              { eventId: 'g4', stats: ['32', '7-15', '46', '3-6', '50', '3-4', '75', '7', '5', '0', '1', '2', '1', '20'] },
            ],
          },
        ],
      },
    ],
  });

  assert.equal(log.length, 4);
  // Chronological oldest -> newest
  assert.equal(log[0].opponent, 'MIA');
  assert.equal(log[3].opponent, 'ATL');
  assert.equal(log[3].threes, 4);
  assert.equal(log[3].pra, 42);

  const suggestions = buildSuggestionsFromPlayer(
    { id: '1', name: 'Test Star', teamId: '2' },
    {
      athleteId: '1',
      gp: 20,
      min: 34,
      pts: 24.5,
      reb: 7.0,
      ast: 5.8,
      stl: 1.0,
      blk: 0.5,
      fgPct: 50,
      threePct: 40,
      pra: 37.3,
      pr: 31.5,
      pa: 30.3,
      threesAvg: 3.0,
      recentGames: log,
    },
  );
  assert.ok(suggestions.length >= 4);
  const ptsPick = suggestions.find((s) => s.market === 'pts');
  assert.ok(ptsPick !== undefined);
  assert.equal(ptsPick.l10Total, 4);
  assert.equal(ptsPick.l10Hits, 3);
});
