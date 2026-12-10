import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildBasketballMatchSuggestions,
  buildFootballMatchSuggestions,
  buildSuggestionsFromPlayer,
  formatPhilippineTime,
  groupPropSuggestionsByTeam,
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

test('parseEspnNbaRoster and parseEspnNbaPlayerStats extract active roster, headshots, vitals, and season averages', () => {
  const roster = parseEspnNbaRoster({
    team: { id: '9', abbreviation: 'GSW', displayName: 'Golden State Warriors' },
    athletes: [
      {
        id: '6430',
        displayName: 'Jimmy Butler III',
        position: { abbreviation: 'F' },
        jersey: '10',
        displayHeight: `6' 7"`,
        age: 37,
      },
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
  assert.equal(roster[1].name, 'Jimmy Butler III');
  assert.ok(roster[1].headshot.includes('/6430.png'));
  assert.equal(roster[1].teamAbbr, 'GSW');
  assert.ok((roster[1].teamLogo ?? '').includes('/gsw.png'));
  assert.equal(roster[1].age, 37);

  const stats = parseEspnNbaPlayerStats(
    {
      statistics: {
        labels: ['GP', 'MIN', 'FG%', '3P%', 'REB', 'AST', 'STL', 'BLK', 'TO', 'PTS'],
        splits: [
          {
            displayName: 'Regular Season',
            stats: ['22', '34.8', '47.5', '38.1', '7.2', '6.7', '1.0', '0.7', '2.1', '26.3'],
          },
        ],
      },
    },
    '4065648',
  );
  assert.ok(stats !== null);
  assert.equal(stats.pts, 26.3);
  assert.equal(stats.to, 2.1);
  assert.equal(stats.pra, 40.2);
  assert.equal(stats.pr, 33.5);
  assert.equal(stats.pa, 33.0);
  assert.equal(stats.ra, 13.9);
  assert.equal(stats.sb, 1.7);
  assert.ok((stats.headshot ?? '').includes('/4065648.png'));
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
      to: 2.0,
      fgPct: 50,
      threePct: 40,
      pra: 37.3,
      pr: 31.5,
      pa: 30.3,
      ra: 12.8,
      sb: 1.5,
      threesAvg: 3.0,
      recentGames: log,
    },
  );
  assert.ok(suggestions.length >= 4);
  const ptsPick = suggestions.find((s) => s.market === 'pts');
  assert.ok(ptsPick !== undefined);
  assert.equal(ptsPick.l10Total, 4);
  assert.equal(ptsPick.l10Hits, 3);

  const grouped = groupPropSuggestionsByTeam(suggestions, ['2'], 5);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].teamId, '2');
  assert.equal(grouped[0].players.length, 1);
});

test('buildFootballMatchSuggestions and buildBasketballMatchSuggestions rank live and upcoming picks', () => {
  const fbPicks = buildFootballMatchSuggestions({
    sport: 'football',
    league: 'eng.1',
    leagueName: 'Premier League (ENG)',
    updatedAt: '2026-12-10T00:00:00Z',
    leagueAvgScored: 1.4,
    teams: [
      { id: '1', name: 'Arsenal', shortName: 'Arsenal', record: '10-2-1', gamesPlayed: 13, avgScored: 2.3, avgAllowed: 0.7 },
      { id: '2', name: 'Southampton', shortName: 'Southampton', record: '2-3-8', gamesPlayed: 13, avgScored: 0.8, avgAllowed: 2.1 },
    ],
    matches: [
      {
        id: 'm1',
        shortName: 'Arsenal vs Southampton',
        statusText: "60'",
        state: 'in',
        liveMinute: 60,
        homeTeamId: '1',
        homeTeamName: 'Arsenal',
        homeScore: '1',
        awayTeamId: '2',
        awayTeamName: 'Southampton',
        awayScore: '0',
        odds: { homeDecimal: 1.45, drawDecimal: 4.5, awayDecimal: 8.0, overUnderLine: 2.5, homeSpread: null },
      },
    ],
  });
  assert.equal(fbPicks.length, 1);
  assert.equal(fbPicks[0].state, 'in');
  assert.ok(fbPicks[0].modelProb > 0.5);

  const bbPicks = buildBasketballMatchSuggestions({
    sport: 'basketball',
    league: 'nba',
    leagueName: 'NBA',
    updatedAt: '2026-12-10T00:00:00Z',
    leagueAvgScored: 113.5,
    teams: [
      { id: '2', name: 'Boston Celtics', shortName: 'Celtics', record: '20-4', gamesPlayed: 24, avgScored: 121.0, avgAllowed: 108.0 },
      { id: '30', name: 'Charlotte Hornets', shortName: 'Hornets', record: '6-18', gamesPlayed: 24, avgScored: 106.0, avgAllowed: 119.0 },
    ],
    matches: [
      {
        id: 'm2',
        shortName: 'Celtics vs Hornets',
        statusText: '8:00 PM PHT',
        state: 'pre',
        liveMinute: 0,
        homeTeamId: '2',
        homeTeamName: 'Boston Celtics',
        homeScore: '0',
        awayTeamId: '30',
        awayTeamName: 'Charlotte Hornets',
        awayScore: '0',
        odds: { homeDecimal: 1.35, drawDecimal: null, awayDecimal: 3.4, overUnderLine: 224.5, homeSpread: -9.5 },
      },
    ],
  });
  assert.equal(bbPicks.length, 1);
  assert.equal(bbPicks[0].sport, 'basketball');
  assert.ok(bbPicks[0].pickLabel.length > 0);
});
