import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildBasketballMatchSuggestions,
  buildBasketballSafeAltPicks,
  buildFootballMatchSuggestions,
  buildFootballSafeFarmPicks,
  buildSuggestionsFromPlayer,
  buildTableTennisSet2FarmPicks,
  buildTableTennisSuggestions,
  fetchLeagueLiveData,
  formatPhilippineTime,
  groupPropSuggestionsByTeam,
  matchesAsianBasketballLeague,
  mergeMultiProviderLiveMatches,
  parseApiSportsBasketballEnrichedGame,
  parseApiSportsBasketballGames,
  parse1xBetTableTennisFeed,
  parseEspnNbaGameLog,
  parseEspnNbaPlayerStats,
  parseEspnNbaRoster,
  parseEspnScoreboard,
  parseEspnStandings,
  parseEspnSummaryToEnrichedGame,
  parseNbaCdnScoreboard,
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

test('parseEspnSummaryToEnrichedGame maps live football stats, events, and odds', () => {
  const game = parseEspnSummaryToEnrichedGame(
    {
      header: {
        id: '701234',
        competitions: [
          {
            status: { type: { state: 'in', name: 'STATUS_IN_PROGRESS', shortDetail: "67'" } },
            competitors: [
              {
                id: '359',
                homeAway: 'home',
                score: '2',
                linescores: [{ value: 1 }, { value: 1 }],
                record: [{ summary: '10-2-1' }],
                team: { id: '359', displayName: 'Arsenal', logos: [{ href: 'https://logo/ars.png' }] },
              },
              {
                id: '363',
                homeAway: 'away',
                score: '1',
                linescores: [{ value: 0 }, { value: 1 }],
                record: [{ summary: '8-3-2' }],
                team: { id: '363', displayName: 'Chelsea', logos: [{ href: 'https://logo/che.png' }] },
              },
            ],
          },
        ],
      },
      boxscore: {
        teams: [
          {
            homeAway: 'home',
            team: { id: '359' },
            statistics: [
              { name: 'possessionPct', displayValue: '58' },
              { name: 'shotsOnTarget', displayValue: '6' },
              { name: 'wonCorners', displayValue: '7' },
              { name: 'redCards', displayValue: '0' },
            ],
          },
          {
            homeAway: 'away',
            team: { id: '363' },
            statistics: [
              { name: 'possessionPct', displayValue: '42' },
              { name: 'shotsOnTarget', displayValue: '3' },
              { name: 'wonCorners', displayValue: '4' },
              { name: 'redCards', displayValue: '1' },
            ],
          },
        ],
      },
      keyEvents: [
        { clock: { displayValue: "61'" }, team: { id: '359' }, shortText: 'Goal! Bukayo Saka' },
      ],
      pickcenter: [
        {
          provider: { name: 'ESPN Bet' },
          overUnder: 3.5,
          overOdds: 110,
          underOdds: -130,
          homeTeamOdds: { moneyLine: -250 },
          awayTeamOdds: { moneyLine: 650 },
          drawOdds: { moneyLine: 340 },
        },
      ],
    },
    'football',
    'eng.1',
    '701234',
  );

  assert.equal(game.id, '701234');
  assert.equal(game.status, 'live');
  assert.equal(game.clock, "67'");
  assert.equal(game.home.name, 'Arsenal');
  assert.deepEqual(game.home.periodScores, [1, 1]);
  assert.deepEqual(game.stats?.possession, [58, 42]);
  assert.deepEqual(game.stats?.shotsOnTarget, [6, 3]);
  assert.deepEqual(game.stats?.corners, [7, 4]);
  assert.deepEqual(game.stats?.redCards, [0, 1]);
  assert.equal(game.recentEvents?.[0]?.text, 'Goal! Bukayo Saka');
  assert.equal(game.liveOdds?.bookmaker, 'ESPN Bet');
  assert.equal(game.liveOdds?.total?.line, 3.5);
  assert.deepEqual(game.sources, ['espn']);
});

test('parseEspnSummaryToEnrichedGame maps live basketball stats, period scores, and plays', () => {
  const game = parseEspnSummaryToEnrichedGame(
    {
      header: {
        id: '401700001',
        competitions: [
          {
            status: { type: { state: 'in', name: 'STATUS_IN_PROGRESS', shortDetail: '8:25 - 4th' } },
            competitors: [
              {
                id: '2',
                homeAway: 'home',
                score: '98',
                linescores: [{ value: 28 }, { value: 25 }, { value: 29 }, { value: 16 }],
                record: [{ summary: '20-4' }],
                team: { id: '2', displayName: 'Boston Celtics', logos: [{ href: 'https://logo/bos.png' }] },
              },
              {
                id: '14',
                homeAway: 'away',
                score: '92',
                linescores: [{ value: 24 }, { value: 27 }, { value: 26 }, { value: 15 }],
                record: [{ summary: '14-10' }],
                team: { id: '14', displayName: 'Miami Heat', logos: [{ href: 'https://logo/mia.png' }] },
              },
            ],
          },
        ],
      },
      boxscore: {
        teams: [
          {
            homeAway: 'home',
            team: { id: '2' },
            statistics: [
              { name: 'fieldGoalPct', displayValue: '49.2' },
              { name: 'threePointFieldGoalPct', displayValue: '38.5' },
              { name: 'totalRebounds', displayValue: '41' },
              { name: 'turnovers', displayValue: '9' },
              { name: 'fouls', displayValue: '15' },
            ],
          },
          {
            homeAway: 'away',
            team: { id: '14' },
            statistics: [
              { name: 'fieldGoalPct', displayValue: '45.1' },
              { name: 'threePointFieldGoalPct', displayValue: '33.3' },
              { name: 'totalRebounds', displayValue: '36' },
              { name: 'turnovers', displayValue: '12' },
              { name: 'fouls', displayValue: '18' },
            ],
          },
        ],
      },
      plays: [
        { clock: { displayValue: '8:30' }, period: { number: 4 }, team: { id: '2' }, text: 'Jayson Tatum makes 3pt', scoringPlay: true },
      ],
    },
    'basketball',
    'nba',
    '401700001',
  );

  assert.equal(game.status, 'live');
  assert.equal(game.clock, '8:25 - 4th');
  assert.deepEqual(game.home.periodScores, [28, 25, 29, 16]);
  assert.deepEqual(game.stats?.fgPct, [49.2, 45.1]);
  assert.deepEqual(game.stats?.threePct, [38.5, 33.3]);
  assert.deepEqual(game.stats?.rebounds, [41, 36]);
  assert.deepEqual(game.stats?.turnovers, [9, 12]);
  assert.deepEqual(game.stats?.fouls, [15, 18]);
  assert.equal(game.recentEvents?.[0]?.time, 'Q4 8:30');
});

test('parse1xBetTableTennisFeed parses live 1xBet sets, current set points, and handicap/total odds', () => {
  const matches = parse1xBetTableTennisFeed(
    {
      Success: true,
      Value: [
        {
          I: 55123456,
          LE: 'TT Cup',
          O1E: 'Ivanov, A.',
          O2E: 'Smirnov, V.',
          SC: {
            CP: 3,
            FS: { S1: 1, S2: 1 },
            PS: [
              { Key: 1, Value: { S1: 11, S2: 8 } },
              { Key: 2, Value: { S1: 9, S2: 11 } },
              { Key: 3, Value: { S1: 7, S2: 5 } },
            ],
          },
          E: [
            { T: 1, C: 1.65 },
            { T: 3, C: 2.18 },
            { T: 7, P: -2.5, C: 1.9 },
            { T: 8, P: 2.5, C: 1.85 },
            { T: 9, P: 74.5, C: 1.88 },
            { T: 10, P: 74.5, C: 1.86 },
          ],
        },
      ],
    },
    'live',
  );

  assert.equal(matches.length, 1);
  assert.equal(matches[0].player1, 'Ivanov, A.');
  assert.equal(matches[0].setsP1, 1);
  assert.equal(matches[0].setsP2, 1);
  assert.equal(matches[0].currentSetP1, 7);
  assert.equal(matches[0].currentSetP2, 5);
  assert.equal(matches[0].odds.p1Win, 1.65);
  assert.equal(matches[0].odds.handicapLine, -2.5);
  assert.equal(matches[0].odds.totalLine, 74.5);
  assert.equal(matches[0].bestOf, 5);
});

test('parseEspnSummaryToEnrichedGame extracts NCAA half splits and live player box score leaders', () => {
  const ncaa = parseEspnSummaryToEnrichedGame(
    {
      header: {
        id: '401722222',
        competitions: [
          {
            status: { type: { state: 'in', name: 'STATUS_IN_PROGRESS', shortDetail: '6:15 - 2nd' } },
            competitors: [
              {
                id: '328',
                homeAway: 'home',
                score: '64',
                linescores: [{ value: 36 }, { value: 28 }],
                record: [{ summary: '9-1' }],
                team: { id: '328', displayName: 'Utah State Aggies', logos: [{ href: 'https://logo/usu.png' }] },
              },
              {
                id: '252',
                homeAway: 'away',
                score: '61',
                linescores: [{ value: 33 }, { value: 28 }],
                record: [{ summary: '8-2' }],
                team: { id: '252', displayName: 'BYU Cougars', logos: [{ href: 'https://logo/byu.png' }] },
              },
            ],
          },
        ],
      },
      boxscore: {
        players: [
          {
            team: { id: '328' },
            statistics: [
              {
                labels: ['MIN', 'FG', '3PT', 'REB', 'AST', 'PTS'],
                athletes: [
                  { athlete: { shortName: 'M. Falslev', position: { abbreviation: 'G' } }, stats: ['29', '7-12', '3-5', '6', '4', '19'] },
                  { athlete: { shortName: 'I. Martinez', position: { abbreviation: 'G' } }, stats: ['27', '5-10', '2-4', '4', '3', '15'] },
                ],
              },
            ],
          },
          {
            team: { id: '252' },
            statistics: [
              {
                labels: ['MIN', 'FG', '3PT', 'REB', 'AST', 'PTS'],
                athletes: [
                  { athlete: { shortName: 'E. Demin', position: { abbreviation: 'G' } }, stats: ['30', '6-13', '2-6', '5', '7', '17'] },
                ],
              },
            ],
          },
        ],
      },
      plays: [
        { clock: { displayValue: '6:20' }, period: { number: 2 }, team: { id: '328' }, text: 'M. Falslev makes 3pt', scoringPlay: true },
      ],
    },
    'basketball',
    'mens-college-basketball',
    '401722222',
  );

  assert.equal(ncaa.status, 'live');
  assert.deepEqual(ncaa.home.periodScores, [36, 28]);
  assert.equal(ncaa.recentEvents?.[0]?.time, '2H 6:20');
  assert.equal(ncaa.playerStats?.home[0]?.name, 'M. Falslev');
  assert.equal(ncaa.playerStats?.home[0]?.pts, 19);
  assert.equal(ncaa.playerStats?.away[0]?.name, 'E. Demin');
  assert.equal(ncaa.playerStats?.away[0]?.pts, 17);
});

test('PBA, KBL, and JBL leagues load full team directories and parse API-Sports games', async () => {
  const [pba, kbl, jbl] = await Promise.all([
    fetchLeagueLiveData('basketball', 'pba'),
    fetchLeagueLiveData('basketball', 'kbl'),
    fetchLeagueLiveData('basketball', 'jbl'),
  ]);
  assert.ok(pba.teams.length >= 12);
  assert.ok(kbl.teams.length >= 10);
  assert.ok(jbl.teams.length >= 14);
  assert.ok(pba.teams.some((t) => t.name.includes('Ginebra')));
  assert.ok(kbl.teams.some((t) => t.name.includes('Seoul SK')));
  assert.ok(jbl.teams.some((t) => t.name.includes('Ryukyu')));

  const parsedGames = parseApiSportsBasketballGames([
    {
      id: 9001,
      date: '2026-12-10T11:30:00+00:00',
      status: { long: 'Quarter 3', short: 'Q3', timer: '04:12' },
      teams: {
        home: { id: 101, name: 'Barangay Ginebra San Miguel', logo: 'https://logo/gsm.png' },
        away: { id: 102, name: 'San Miguel Beermen', logo: 'https://logo/smb.png' },
      },
      scores: {
        home: { quarter_1: 24, quarter_2: 26, quarter_3: 18, total: 68 },
        away: { quarter_1: 22, quarter_2: 25, quarter_3: 16, total: 63 },
      },
    },
  ]);
  assert.equal(parsedGames.length, 1);
  assert.equal(parsedGames[0].state, 'in');
  assert.equal(parsedGames[0].homeScore, '68');

  const enriched = parseApiSportsBasketballEnrichedGame(
    {
      id: 9001,
      status: { long: 'Quarter 3', short: 'Q3', timer: '04:12' },
      teams: {
        home: { id: 101, name: 'Barangay Ginebra San Miguel', logo: 'https://logo/gsm.png' },
        away: { id: 102, name: 'San Miguel Beermen', logo: 'https://logo/smb.png' },
      },
      scores: {
        home: { quarter_1: 24, quarter_2: 26, quarter_3: 18, total: 68 },
        away: { quarter_1: 22, quarter_2: 25, quarter_3: 16, total: 63 },
      },
    },
    'pba',
  );
  assert.equal(enriched.status, 'live');
  assert.deepEqual(enriched.home.periodScores, [24, 26, 18]);
  assert.deepEqual(enriched.sources, ['api-sports']);
});

test('parseNbaCdnScoreboard extracts live periods, records, leaders, and PHT tip-off times', () => {
  const games = parseNbaCdnScoreboard({
    scoreboard: {
      games: [
        {
          gameId: '0022600310',
          gameStatus: 2,
          gameStatusText: 'Q3 04:15',
          homeTeam: {
            teamCity: 'Oklahoma City',
            teamName: 'Thunder',
            wins: 20,
            losses: 4,
            score: 84,
            periods: [{ period: 1, score: 31 }, { period: 2, score: 29 }, { period: 3, score: 24 }],
          },
          awayTeam: {
            teamCity: 'Boston',
            teamName: 'Celtics',
            wins: 18,
            losses: 6,
            score: 79,
            periods: [{ period: 1, score: 27 }, { period: 2, score: 28 }, { period: 3, score: 24 }],
          },
          gameLeaders: {
            homeLeaders: { name: 'Shai Gilgeous-Alexander', position: 'G', points: 28, rebounds: 5, assists: 7 },
            awayLeaders: { name: 'Jayson Tatum', position: 'F', points: 24, rebounds: 8, assists: 4 },
          },
        },
        {
          gameId: '0022600311',
          gameStatus: 1,
          gameTimeUTC: '2026-12-11T00:30:00Z',
          homeTeam: { teamCity: 'Los Angeles', teamName: 'Lakers', wins: 14, losses: 10, score: 0 },
          awayTeam: { teamCity: 'Denver', teamName: 'Nuggets', wins: 16, losses: 8, score: 0 },
        },
      ],
    },
  });

  assert.equal(games.length, 2);
  assert.equal(games[0].state, 'in');
  assert.equal(games[0].homeName, 'Oklahoma City Thunder');
  assert.equal(games[0].homeRecord, '20-4');
  assert.deepEqual(games[0].homePeriods, [31, 29, 24]);
  assert.equal(games[0].homeLeader?.name, 'Shai Gilgeous-Alexander');
  assert.equal(games[0].homeLeader?.pts, 28);
  assert.equal(games[1].state, 'pre');
  assert.ok(games[1].statusText.includes('PHT'));
});

test('mergeMultiProviderLiveMatches merges ESPN, 1xBet, and NBA CDN without duplicates and preserves exact 1xBet URL', () => {
  const merged = mergeMultiProviderLiveMatches([
    [
      {
        id: '401800001',
        shortName: 'Boston Celtics @ Oklahoma City Thunder',
        statusText: 'Q3 04:15',
        state: 'in',
        liveMinute: 32,
        homeTeamId: '25',
        homeTeamName: 'Oklahoma City Thunder',
        homeScore: '84',
        awayTeamId: '2',
        awayTeamName: 'Boston Celtics',
        awayScore: '79',
        odds: null,
        leagueKey: 'nba',
        leagueLabel: 'NBA',
        sources: ['espn'],
        homeLogo: 'https://espn/okc.png',
        awayLogo: 'https://espn/bos.png',
      },
    ],
    [
      {
        id: '0022600310',
        shortName: 'Boston Celtics @ Oklahoma City Thunder',
        statusText: 'Q3 04:15',
        state: 'in',
        liveMinute: null,
        homeTeamId: 'nbacdn-h',
        homeTeamName: 'Oklahoma City Thunder',
        homeScore: '84',
        awayTeamId: 'nbacdn-a',
        awayTeamName: 'Boston Celtics',
        awayScore: '79',
        odds: null,
        sources: ['nba-cdn'],
        periodScores: { home: [31, 29, 24], away: [27, 28, 24] },
        topLeader: 'Shai Gilgeous-Alexander (28p/5r/7a)',
      },
    ],
    [
      {
        id: '777888',
        shortName: 'Boston Celtics @ Oklahoma City Thunder',
        statusText: 'NBA • Q3',
        state: 'in',
        liveMinute: 32,
        homeTeamId: '1xb-h',
        homeTeamName: 'Oklahoma City Thunder',
        homeScore: '84',
        awayTeamId: '1xb-a',
        awayTeamName: 'Boston Celtics',
        awayScore: '79',
        odds: { homeDecimal: 1.52, drawDecimal: null, awayDecimal: 2.55, overUnderLine: 224.5, homeSpread: -4.5 },
        sources: ['1xbet'],
        quickStats: [{ label: 'Fouls', home: '11', away: '14' }],
        oneXBetUrl: 'https://1xbet-ph-mobi.com/en/live/basketball/13-nba/777888-okc-bos',
      },
    ],
  ]);

  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0].sources, ['espn', 'nba-cdn', '1xbet']);
  assert.equal(merged[0].homeLogo, 'https://espn/okc.png');
  assert.deepEqual(merged[0].periodScores?.home, [31, 29, 24]);
  assert.equal(merged[0].quickStats?.[0]?.label, 'Fouls');
  assert.equal(merged[0].odds?.homeDecimal, 1.52);
  assert.equal(merged[0].oneXBetUrl, 'https://1xbet-ph-mobi.com/en/live/basketball/13-nba/777888-okc-bos');
  assert.ok(merged[0].topLeader?.includes('Shai'));
});

test('parseEspnSummaryToEnrichedGame extracts win probability and extended stats', () => {
  const enriched = parseEspnSummaryToEnrichedGame(
    {
      header: {
        id: '401800099',
        competitions: [
          {
            status: { type: { state: 'in', shortDetail: "68'" } },
            competitors: [
              { id: '1', homeAway: 'home', score: '2', team: { id: '1', displayName: 'Arsenal' } },
              { id: '2', homeAway: 'away', score: '1', team: { id: '2', displayName: 'Chelsea' } },
            ],
          },
        ],
      },
      boxscore: {
        teams: [
          {
            homeAway: 'home',
            statistics: [
              { name: 'totalShots', displayValue: '15' },
              { name: 'yellowCards', displayValue: '2' },
            ],
          },
          {
            homeAway: 'away',
            statistics: [
              { name: 'totalShots', displayValue: '8' },
              { name: 'yellowCards', displayValue: '3' },
            ],
          },
        ],
      },
      winprobability: [{ homeWinPercentage: 0.55 }, { homeWinPercentage: 0.812 }],
    },
    'football',
    'eng.1',
    '401800099',
  );

  assert.deepEqual(enriched.stats?.totalShots, [15, 8]);
  assert.deepEqual(enriched.stats?.yellowCards, [2, 3]);
  assert.deepEqual(enriched.winProb, { home: 81.2, away: 18.8 });
});

test('matchesAsianBasketballLeague matches 1xBet PBA, KBL, and B.League / JBL games accurately', () => {
  assert.equal(matchesAsianBasketballLeague('pba', 'Philippines. PBA', 'Barangay Ginebra', 'Meralco Bolts'), true);
  assert.equal(matchesAsianBasketballLeague('pba', 'Basketball', 'San Miguel Beermen', 'TNT Tropang Giga'), true);
  assert.equal(matchesAsianBasketballLeague('pba', 'NBA', 'Boston Celtics', 'Los Angeles Lakers'), false);

  assert.equal(matchesAsianBasketballLeague('kbl', 'South Korea. KBL', 'Wonju Dongbu Promy', 'Daegu KOGAS'), true);
  assert.equal(matchesAsianBasketballLeague('kbl', 'South Korea. WKBL', 'KB Stars', 'Woori Bank'), false);

  assert.equal(matchesAsianBasketballLeague('jbl', 'Japan. B.League', 'Ryukyu Golden Kings', 'Alvark Tokyo'), true);
  assert.equal(matchesAsianBasketballLeague('jbl', 'Japan. B2 League', 'Altiri Chiba', 'Shizuoka'), true);
  assert.equal(matchesAsianBasketballLeague('jbl', 'EuroLeague', 'Real Madrid', 'Olympiacos'), false);
});

test('buildTableTennisSuggestions computes +EV picks, fair odds, and Kelly % for live and pre-game matches', () => {
  const picks = buildTableTennisSuggestions([
    {
      id: 'tt-live-1',
      league: 'TT Cup',
      state: 'live',
      statusText: 'Set 2 • 7–3',
      startTimePht: null,
      player1: 'Kolesnikov, D.',
      player2: 'Petrov, M.',
      bestOf: 5,
      setsP1: 1,
      setsP2: 0,
      currentSetP1: 7,
      currentSetP2: 3,
      setScores: [{ set: 1, p1: 11, p2: 6 }],
      odds: {
        p1Win: 1.45,
        p2Win: 2.65,
        handicapLine: -5.5,
        p1HandicapOdds: 1.95,
        p2HandicapOdds: 1.80,
        totalLine: 76.5,
        overOdds: 1.85,
        underOdds: 1.92,
      },
      source: '1xbet',
    },
    {
      id: 'tt-pre-1',
      league: 'Czech Liga Pro',
      state: 'pre',
      statusText: '8:00 PM PHT',
      startTimePht: '8:00 PM PHT',
      player1: 'Novak, J.',
      player2: 'Svoboda, P.',
      bestOf: 5,
      setsP1: 0,
      setsP2: 0,
      currentSetP1: 0,
      currentSetP2: 0,
      setScores: [],
      odds: {
        p1Win: 1.85,
        p2Win: 1.90,
        handicapLine: -1.5,
        p1HandicapOdds: 1.90,
        p2HandicapOdds: 1.85,
        totalLine: 74.5,
        overOdds: 1.87,
        underOdds: 1.87,
      },
      source: '1xbet',
    },
  ]);

  assert.equal(picks.length, 2);
  const livePick = picks.find((p) => p.matchId === 'tt-live-1');
  assert.ok(livePick);
  assert.equal(livePick.state, 'live');
  assert.ok(livePick.modelProb > 0.25 && livePick.modelProb < 0.96);
  assert.ok(livePick.fairOdds > 1.0);
  assert.ok(livePick.ev !== null && livePick.ev > 0, `Expected positive EV on live TT mismatch, got ${livePick.ev}`);
  assert.equal(livePick.verdict, 'LIVE VALUE');
});

test('buildTableTennisSet2FarmPicks generates Safe Farm (70%+) and Value Farm picks and skips finished Set 2 matches', () => {
  const farm = buildTableTennisSet2FarmPicks([
    {
      id: 'tt-s1-live',
      league: 'TT Cup',
      state: 'live',
      statusText: 'Set 1 • 7–3',
      startTimePht: null,
      player1: 'Kolesnikov, D.',
      player2: 'Petrov, M.',
      bestOf: 5,
      setsP1: 0,
      setsP2: 0,
      currentSetP1: 7,
      currentSetP2: 3,
      setScores: [],
      odds: {
        p1Win: 1.55,
        p2Win: 2.35,
        handicapLine: -3.5,
        p1HandicapOdds: 1.88,
        p2HandicapOdds: 1.88,
        totalLine: 74.5,
        overOdds: 1.87,
        underOdds: 1.87,
      },
      source: '1xbet',
    },
    {
      id: 'tt-s3-finished-s2',
      league: 'Setka Cup',
      state: 'live',
      statusText: 'Set 3 • 4–4',
      startTimePht: null,
      player1: 'Ivanov, S.',
      player2: 'Smirnov, A.',
      bestOf: 5,
      setsP1: 1,
      setsP2: 1,
      currentSetP1: 4,
      currentSetP2: 4,
      setScores: [
        { set: 1, p1: 11, p2: 8 },
        { set: 2, p1: 7, p2: 11 },
      ],
      odds: {
        p1Win: 1.85,
        p2Win: 1.90,
        handicapLine: -1.5,
        p1HandicapOdds: 1.88,
        p2HandicapOdds: 1.88,
        totalLine: 76.5,
        overOdds: 1.87,
        underOdds: 1.87,
      },
      source: '1xbet',
    },
  ]);

  assert.ok(farm.every((p) => p.matchId !== 'tt-s3-finished-s2'), 'Should skip matches where Set 2 is already completed');
  const safe = farm.find((p) => p.matchId === 'tt-s1-live' && p.tier === 'safe');
  const value = farm.find((p) => p.matchId === 'tt-s1-live' && p.tier === 'value');
  assert.ok(safe, 'Expected a Safe Farm Set 2 pick');
  assert.equal(safe.window, 'set1-live');
  assert.ok(safe.modelProb >= 0.7, `Expected Safe Farm >= 70% hit rate, got ${safe.modelProb}`);
  assert.ok(safe.pickLabel.includes('Set 2:'), 'Pick label should target Set 2');
  assert.ok(value, 'Expected a Value Farm Set 2 pick');
  assert.ok(value.fairOdds >= 1.5 && value.fairOdds <= 2.2, `Expected Value Farm odds ~1.5-2.2, got ${value.fairOdds}`);
  assert.equal(safe.momentumTag, 'SET 1 DOMINANCE');

  // Verify LIYAMADO BOUNCE-BACK when pre-game favorite narrowly loses Set 1 (9-11)
  const bounceFarm = buildTableTennisSet2FarmPicks([
    {
      id: 'tt-bounce-1',
      league: 'Czech Liga Pro',
      state: 'live',
      statusText: 'Set 2 • 1–1',
      startTimePht: null,
      player1: 'Novak, J.',
      player2: 'Svoboda, P.',
      bestOf: 5,
      setsP1: 0,
      setsP2: 1,
      currentSetP1: 1,
      currentSetP2: 1,
      setScores: [{ set: 1, p1: 9, p2: 11 }],
      odds: {
        p1Win: 1.52,
        p2Win: 2.45,
        handicapLine: -2.5,
        p1HandicapOdds: 1.88,
        p2HandicapOdds: 1.88,
        totalLine: 75.5,
        overOdds: 1.87,
        underOdds: 1.87,
      },
      source: '1xbet',
    },
  ]);
  assert.ok(bounceFarm.some((p) => p.momentumTag === 'LIYAMADO BOUNCE-BACK'));

  // Verify Coin-Flip (pre-game 1.87 vs 1.87) and Tilt-Risk (favorite blown out 4-11 in Set 1) flags
  const riskFarm = buildTableTennisSet2FarmPicks([
    {
      id: 'tt-coinflip',
      league: 'TT Cup',
      state: 'pre',
      statusText: '11:00 PM PHT',
      startTimePht: '11:00 PM PHT',
      player1: 'Even, A.',
      player2: 'Even, B.',
      bestOf: 5,
      setsP1: 0,
      setsP2: 0,
      currentSetP1: 0,
      currentSetP2: 0,
      setScores: [],
      odds: { p1Win: 1.87, p2Win: 1.87, handicapLine: -1.5, p1HandicapOdds: 1.88, p2HandicapOdds: 1.88, totalLine: 74.5, overOdds: 1.87, underOdds: 1.87 },
      source: '1xbet',
    },
    {
      id: 'tt-tilt',
      league: 'Setka Cup',
      state: 'live',
      statusText: 'Set 2 • 0–0',
      startTimePht: null,
      player1: 'Fav, A.',
      player2: 'Dog, B.',
      bestOf: 5,
      setsP1: 0,
      setsP2: 1,
      currentSetP1: 0,
      currentSetP2: 0,
      setScores: [{ set: 1, p1: 4, p2: 11 }],
      odds: { p1Win: 1.48, p2Win: 2.55, handicapLine: -3.5, p1HandicapOdds: 1.88, p2HandicapOdds: 1.88, totalLine: 74.5, overOdds: 1.87, underOdds: 1.87 },
      source: '1xbet',
    },
  ]);
  assert.ok(riskFarm.some((p) => p.matchId === 'tt-coinflip' && p.isCoinFlip === true));
  assert.ok(riskFarm.some((p) => p.matchId === 'tt-tilt' && p.isTiltRisk === true));
});

test('parseEspnSummaryToEnrichedGame includes player shots, rebounds, and free throws in Basketball recentEvents', () => {
  const enriched = parseEspnSummaryToEnrichedGame(
    {
      header: {
        competitions: [
          {
            status: { type: { state: 'in', shortDetail: 'Q4 2:10' } },
            competitors: [
              { id: '13', homeAway: 'home', score: '104', team: { id: '13', displayName: 'Los Angeles Lakers' } },
              { id: '2', homeAway: 'away', score: '101', team: { id: '2', displayName: 'Boston Celtics' } },
            ],
          },
        ],
      },
      plays: [
        { clock: { displayValue: '2:45' }, period: { number: 4 }, team: { id: '2' }, text: 'Jayson Tatum misses 3-pt jumper', scoringPlay: false },
        { clock: { displayValue: '2:42' }, period: { number: 4 }, team: { id: '13' }, text: 'Anthony Davis defensive rebound', scoringPlay: false },
        { clock: { displayValue: '2:28' }, period: { number: 4 }, team: { id: '13' }, text: 'LeBron James makes driving layup', scoringPlay: true },
        { clock: { displayValue: '2:10' }, period: { number: 4 }, team: { id: '13' }, text: 'Austin Reaves makes free throw 1 of 2', scoringPlay: true },
      ],
    },
    'basketball',
    'nba',
    '401999111',
  );

  const texts = (enriched.recentEvents ?? []).map((e) => e.text);
  assert.ok(texts.some((t) => t.includes('[FT MADE]') && t.includes('Austin Reaves')));
  assert.ok(texts.some((t) => t.includes('[SHOT MADE]') && t.includes('LeBron James')));
  assert.ok(texts.some((t) => t.includes('[REB]') && t.includes('Anthony Davis')));
  assert.ok(texts.some((t) => t.includes('[3PT MISS]') && t.includes('Jayson Tatum')));
});

test('buildBasketballSafeAltPicks finds 68%-78% Safe Alt Spread and Alt Total spots', () => {
  const safe = buildBasketballSafeAltPicks({
    sport: 'basketball',
    league: 'nba',
    leagueName: 'NBA',
    updatedAt: new Date().toISOString(),
    leagueAvgScored: 114.0,
    teams: [
      { id: '2', name: 'Boston Celtics', shortName: 'Celtics', record: '20-4', gamesPlayed: 24, avgScored: 120.5, avgAllowed: 108.0 },
      { id: '27', name: 'Washington Wizards', shortName: 'Wizards', record: '5-19', gamesPlayed: 24, avgScored: 107.0, avgAllowed: 121.0 },
    ],
    matches: [
      {
        id: 'nba-test-1',
        shortName: 'Wizards @ Celtics',
        statusText: '8:00 AM PHT',
        state: 'pre',
        liveMinute: null,
        homeTeamId: '2',
        homeTeamName: 'Boston Celtics',
        homeScore: '',
        awayTeamId: '27',
        awayTeamName: 'Washington Wizards',
        awayScore: '',
        odds: { homeDecimal: 1.18, drawDecimal: null, awayDecimal: 4.8, overUnderLine: 228.5, homeSpread: -11.5 },
      },
    ],
  });

  const sp = safe.find((p) => p.category === 'spread');
  const tot = safe.find((p) => p.category === 'total');
  assert.ok(sp, 'Expected a Safe Alt Spread pick');
  assert.ok(sp.modelProb >= 0.68 && sp.modelProb <= 0.78, `Expected 68%-78% spread hit rate, got ${sp.modelProb}`);
  assert.ok(tot, 'Expected a Safe Alt Total pick');
  assert.ok(tot.modelProb >= 0.68 && tot.modelProb <= 0.78, `Expected 68%-78% total hit rate, got ${tot.modelProb}`);
});

test('buildFootballSafeFarmPicks finds 70%-83% Safe Farm picks and Live 0-0 HT Pressure Over 0.5', () => {
  const safe = buildFootballSafeFarmPicks({
    sport: 'football',
    league: 'eng.1',
    leagueName: 'Premier League',
    updatedAt: new Date().toISOString(),
    leagueAvgScored: 1.4,
    teams: [
      { id: '1', name: 'Arsenal', shortName: 'Arsenal', record: '15-3-2', gamesPlayed: 20, avgScored: 2.2, avgAllowed: 0.8 },
      { id: '2', name: 'Wolves', shortName: 'Wolves', record: '5-4-11', gamesPlayed: 20, avgScored: 1.0, avgAllowed: 1.8 },
    ],
    matches: [
      {
        id: 'fb-live-00',
        shortName: 'Arsenal vs Wolves',
        statusText: "45'",
        state: 'in',
        liveMinute: 45,
        homeTeamId: '1',
        homeTeamName: 'Arsenal',
        homeScore: '0',
        awayTeamId: '2',
        awayTeamName: 'Wolves',
        awayScore: '0',
        odds: { homeDecimal: 1.55, drawDecimal: 3.6, awayDecimal: 6.5, overUnderLine: 1.5, homeSpread: null },
      },
      {
        id: 'fb-pre-1',
        shortName: 'Arsenal vs Wolves',
        statusText: '10:00 PM PHT',
        state: 'pre',
        liveMinute: null,
        homeTeamId: '1',
        homeTeamName: 'Arsenal',
        homeScore: '',
        awayTeamId: '2',
        awayTeamName: 'Wolves',
        awayScore: '',
        odds: { homeDecimal: 1.35, drawDecimal: 4.8, awayDecimal: 8.5, overUnderLine: 2.5, homeSpread: null },
      },
    ],
  });

  const pressure = safe.find((p) => p.matchId === 'fb-live-00');
  const preSafe = safe.find((p) => p.matchId === 'fb-pre-1');
  assert.ok(pressure, 'Expected a Live 0-0 HT Pressure pick');
  assert.equal(pressure.category, 'pressure');
  assert.equal(pressure.strategyTag, '0–0 LIVE PRESSURE');
  assert.ok(preSafe, 'Expected a pre-game Safe Football Farm pick');
  assert.ok(preSafe.modelProb >= 0.68 && preSafe.modelProb <= 0.84);
});

test('buildTableTennisSet2FarmPicks extended mode detects Set 3/4 (2-0 Sweep, 1-1 Tight Over, 0-2 Bounce-Back), Early Dip Snipe, +EV NOW, and Circuit Tier', () => {
  const extended = buildTableTennisSet2FarmPicks(
    [
      {
        id: 'tt-20-sweep',
        league: 'WTT Star Contender',
        state: 'live',
        statusText: 'Set 3 • 0–0',
        startTimePht: null,
        player1: 'Ma, Long',
        player2: 'Challenger, X.',
        bestOf: 5,
        setsP1: 2,
        setsP2: 0,
        currentSetP1: 0,
        currentSetP2: 0,
        setScores: [
          { set: 1, p1: 11, p2: 6 },
          { set: 2, p1: 11, p2: 7 },
        ],
        odds: {
          p1Win: 1.05,
          p2Win: 8.5,
          handicapLine: 2.5,
          p1HandicapOdds: 1.45,
          p2HandicapOdds: 2.55,
          totalLine: 18.5,
          overOdds: 1.85,
          underOdds: 1.85,
        },
        source: '1xbet',
      },
      {
        id: 'tt-11-tight',
        league: 'Czech Liga Pro',
        state: 'live',
        statusText: 'Set 3 • 1–1',
        startTimePht: null,
        player1: 'Novak, J.',
        player2: 'Kral, P.',
        bestOf: 5,
        setsP1: 1,
        setsP2: 1,
        currentSetP1: 1,
        currentSetP2: 1,
        setScores: [
          { set: 1, p1: 11, p2: 9 },
          { set: 2, p1: 9, p2: 11 },
        ],
        odds: {
          p1Win: 1.88,
          p2Win: 1.88,
          handicapLine: -1.5,
          p1HandicapOdds: 1.88,
          p2HandicapOdds: 1.88,
          totalLine: 18.5,
          overOdds: 1.92,
          underOdds: 1.82,
        },
        source: '1xbet',
      },
      {
        id: 'tt-early-dip',
        league: 'TT Cup',
        state: 'live',
        statusText: 'Set 2 • 1–4',
        startTimePht: null,
        player1: 'Fav, K.',
        player2: 'Dog, M.',
        bestOf: 5,
        setsP1: 1,
        setsP2: 0,
        currentSetP1: 1,
        currentSetP2: 4,
        setScores: [{ set: 1, p1: 11, p2: 5 }],
        odds: {
          p1Win: 1.32,
          p2Win: 3.15,
          handicapLine: 3.5,
          p1HandicapOdds: 1.85,
          p2HandicapOdds: 1.95,
          totalLine: 18.5,
          overOdds: 1.85,
          underOdds: 1.85,
        },
        source: '1xbet',
      },
    ],
    { includeLaterSets: true },
  );

  const sweep = extended.find((p) => p.matchId === 'tt-20-sweep');
  const tight = extended.find((p) => p.matchId === 'tt-11-tight');
  const dip = extended.find((p) => p.matchId === 'tt-early-dip' && p.momentumTag === 'EARLY DIP SNIPE');

  assert.ok(sweep, 'Expected 2-0 Sweep Carryover Set 3 pick');
  assert.equal(sweep.targetSet, 3);
  assert.equal(sweep.circuitTier, 'HIGH');
  assert.equal(sweep.momentumTag, '2-0 SWEEP CARRYOVER');

  assert.ok(tight, 'Expected 1-1 Tight Split Set 3 Over pick');
  assert.equal(tight.momentumTag, '1-1 TIGHT OVER');
  assert.equal(tight.circuitTier, 'HIGH');

  assert.ok(dip, 'Expected Early Dip Snipe pick for favorite down 1-4');
  assert.equal(dip.circuitTier, 'MED');
  assert.equal(dip.isPlusEvNow, true);

  // Verify VOLATILE circuits never get Set 2 Safe picks and are always sorted strictly at the bottom
  const mixed = buildTableTennisSet2FarmPicks(
    [
      {
        id: 'tt-volatile-s1',
        league: 'Setka Cup',
        state: 'live',
        statusText: 'Set 1 • 7–3',
        startTimePht: null,
        player1: 'Vol, A.',
        player2: 'Vol, B.',
        bestOf: 5,
        setsP1: 0,
        setsP2: 0,
        currentSetP1: 7,
        currentSetP2: 3,
        setScores: [],
        odds: { p1Win: 1.45, p2Win: 2.6, handicapLine: -2.5, p1HandicapOdds: 1.88, p2HandicapOdds: 1.88, totalLine: 74.5, overOdds: 1.87, underOdds: 1.87 },
        source: '1xbet',
      },
      {
        id: 'tt-high-s1',
        league: 'Czech Liga Pro',
        state: 'live',
        statusText: 'Set 1 • 6–4',
        startTimePht: null,
        player1: 'Stable, A.',
        player2: 'Stable, B.',
        bestOf: 5,
        setsP1: 0,
        setsP2: 0,
        currentSetP1: 6,
        currentSetP2: 4,
        setScores: [],
        odds: { p1Win: 1.5, p2Win: 2.45, handicapLine: -2.5, p1HandicapOdds: 1.88, p2HandicapOdds: 1.88, totalLine: 74.5, overOdds: 1.87, underOdds: 1.87 },
        source: '1xbet',
      },
    ],
    { includeLaterSets: true },
  );
  assert.ok(
    mixed.every((p) => !(p.matchId === 'tt-volatile-s1' && p.tier === 'safe')),
    'VOLATILE circuit must not generate a Set 2 Safe Farm pick',
  );
  const lastVolatileIdx = mixed.findIndex((p) => p.circuitTier === 'VOLATILE');
  const firstHighIdx = mixed.findIndex((p) => p.circuitTier === 'HIGH');
  assert.ok(firstHighIdx >= 0 && (lastVolatileIdx === -1 || lastVolatileIdx > firstHighIdx), 'VOLATILE picks must sort strictly below HIGH/MED');

  // Verify live-conditioned trap rejection: a 1-0 leader with weak 1.55 live match odds is NOT a skill favorite
  const trapCheck = buildTableTennisSet2FarmPicks(
    [
      {
        id: 'tt-trap-10',
        league: 'Czech Liga Pro',
        state: 'live',
        statusText: 'Set 2 • 0–0',
        startTimePht: null,
        player1: 'Lucky, A.',
        player2: 'Strong, B.',
        bestOf: 5,
        setsP1: 1,
        setsP2: 0,
        currentSetP1: 0,
        currentSetP2: 0,
        setScores: [{ set: 1, p1: 11, p2: 9 }],
        odds: { p1Win: 1.55, p2Win: 2.35, handicapLine: -1.5, p1HandicapOdds: 1.88, p2HandicapOdds: 1.88, totalLine: 74.5, overOdds: 1.87, underOdds: 1.87 },
        source: '1xbet',
      },
    ],
    { includeLaterSets: true },
  );
  assert.ok(
    trapCheck.every((p) => !(p.matchId === 'tt-trap-10' && p.tier === 'safe' && p.favoriteName === 'Lucky, A.')),
    '1-0 leader with weak 1.55 live odds must be rejected as a Safe Farm favorite (market says underdog)',
  );

  // Verify Set 1 Action -> Set 2 Under 19.5 analyzer: dominant 11-5 market favorite is WORTH IT, tight 11-9 is SKIP
  const u195Test = buildTableTennisSet2FarmPicks(
    [
      {
        id: 'tt-u195-good',
        league: 'Czech Liga Pro',
        state: 'live',
        statusText: 'Set 2 • 0–0',
        startTimePht: null,
        player1: 'Dom, A.',
        player2: 'Weak, B.',
        bestOf: 5,
        setsP1: 1,
        setsP2: 0,
        currentSetP1: 0,
        currentSetP2: 0,
        setScores: [{ set: 1, p1: 11, p2: 5 }],
        odds: { p1Win: 1.09, p2Win: 6.2, handicapLine: -3.5, p1HandicapOdds: 1.88, p2HandicapOdds: 1.88, totalLine: 19.5, overOdds: 2.35, underOdds: 1.55 },
        source: '1xbet',
      },
      {
        id: 'tt-u195-tight',
        league: 'Czech Liga Pro',
        state: 'live',
        statusText: 'Set 2 • 0–0',
        startTimePht: null,
        player1: 'Close, A.',
        player2: 'Close, B.',
        bestOf: 5,
        setsP1: 1,
        setsP2: 0,
        currentSetP1: 0,
        currentSetP2: 0,
        setScores: [{ set: 1, p1: 11, p2: 9 }],
        odds: { p1Win: 1.25, p2Win: 3.6, handicapLine: -2.5, p1HandicapOdds: 1.88, p2HandicapOdds: 1.88, totalLine: 19.5, overOdds: 1.9, underOdds: 1.85 },
        source: '1xbet',
      },
    ],
    { includeLaterSets: true },
  );
  const goodU195 = u195Test.find((p) => p.matchId === 'tt-u195-good' && p.pickLabel === 'Set 2: Under 19.5 Pts');
  assert.ok(goodU195, 'Expected Set 2 Under 19.5 pick for dominant 11-5 Set 1 market favorite');
  assert.equal(goodU195.under195Action?.verdict, 'WORTH IT');
  assert.ok(
    u195Test.every((p) => !(p.matchId === 'tt-u195-tight' && p.pickLabel === 'Set 2: Under 19.5 Pts')),
    'Tight 11-9 Set 1 must NOT emit a Set 2 Under 19.5 pick',
  );
});






