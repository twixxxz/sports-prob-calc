import type { IncomingMessage, ServerResponse } from 'node:http';

export default function handler(_req: IncomingMessage, res: ServerResponse): void {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(
    JSON.stringify({
      espn: { active: true, tier: 'free-no-key' },
      oneXBetGlobal: { active: true, tier: 'free-no-key' },
      nbaCdn: { active: true, tier: 'free-no-key' },
      oneXBetTableTennis: { active: true, tier: 'free-no-key' },
      realApp: { active: Boolean(process.env.REAL_API_KEY?.trim()), tier: 'no-public-api (ESPN+NBA CDN active)' },
      apiSports: { active: Boolean(process.env.API_SPORTS_KEY?.trim()), tier: 'free-100/day' },
      oddsApi: { active: Boolean(process.env.ODDS_API_KEY?.trim()), tier: 'free-500/mo' },
      sportApi: { active: Boolean(process.env.SPORTAPI_KEY?.trim()), tier: 'free-1000/day' },
    }),
  );
}
