---
description: Project architecture, live data providers, build/test workflow, and coding conventions for sports-prob-calc.
---

# Sports Probability & 1xBet Odds Analyzer (`sports-prob-calc`)

## 1. Project Overview & Deployment
- **Local Workspace:** `C:\Projects\sports-prob-calc`
- **GitHub Repository:** `https://github.com/twixxxz/sports-prob-calc.git` (`main` branch)
- **Production URL (Vercel):** `https://prob-calc-sports.vercel.app/` (also `https://sports-prob-calc.vercel.app`) — pushes to `origin/main` auto-deploy.
- **Local Server:** `http://localhost:4173` (`node dist/server.js`)
- **Timezone:** Always display scheduled match times and timestamps in **Philippine Time (`PHT / GMT+8`)**.

## 2. Key Architecture & Files
- **[public/index.html](public/index.html)** & **[public/styles.css](public/styles.css):** Single-page web UI with tabs for **Football**, **Basketball**, **NBA Props & Bet Builder** (`#prop-lab`), and **Table Tennis**.
- **[src/app.ts](src/app.ts):** Client-side controller (compiled to `dist/app.js` and copied to `public/app.js` via `scripts/copy-client.mjs`).
  - Handles live match cards, enriched match centers, `1xBet PH Live` / `Pop-Out 1xBet` / `Float Tracker PiP` controls, Football & Basketball probability boards, NBA Prop Lab search + L10/L5 hit-rate charts, and Table Tennis live/advance set scopes + Parlay / Bet Builder Slip (`localStorage` persisted).
  - **Table Tennis Set Scope Rule:** In live mode, finished sets (`setNum <= completedSets`) MUST be hidden and disabled, and `ttMarketScope` must auto-advance to the active live set (`Set N (Live)`) or `Full Match` once the match ends.
  - **Table Tennis Parlay Slip Rule:** Clicking any Points Handicap pill, Total Points pill, or Set Winner row directly toggles that leg in `ttBuilderLegs` and recalculates Combined Model %, Fair Combined Odds, EV %, and Kelly Stake.
- **[src/math.ts](src/math.ts):** Pure probability & betting math models:
  - Football Poisson + live in-play Poisson + 1H/2H correlated slips.
  - Basketball Normal spread/total + live in-play remaining-minutes model.
  - NBA Player Props (minutes scaling, Normal/Poisson) + Bet Builder correlation/EV/Kelly evaluator.
  - Table Tennis exact 11-point win-by-2 dynamic programming (`computeTableTennisSetDP`, `computeTableTennisModel`, `computeTableTennisSingleSetMarkets`).
- **[src/liveData.ts](src/liveData.ts):** Live feeds & enrichment:
  - **1xBet Global Feeds (`https://1xbet-ph-mobi.com/service-api`):**
    - `1xbet-all` is the default league for both **Basketball** (`sports=3`) and **Football** (`sports=1`), plus live **Table Tennis** (`sports=10`).
    - Direct match watch URLs follow `https://1xbet-ph-mobi.com/en/<live|line>/<football|basketball|table-tennis>/<LI>-<leagueSlug>/<I>-<matchSlug>`.
    - **Local Office Firewall Fallback:** When `1xbet-ph-mobi.com` is blocked on the local network, `1xbet-all` automatically falls back to aggregating all ESPN Basketball (8 leagues) or ESPN Football (18 leagues) so the UI never shows 0 games locally.
  - **ESPN Public APIs:** Standings, scoreboards, enriched summaries, NBA rosters, player stats, and game logs (with host fallback, throttling, and stale-cache fallback).
  - **Asian Basketball Leagues:** `pba`, `kbl`, `jbl` (built-in team directories + optional `API_SPORTS_KEY`).
- **[src/server.ts](src/server.ts)** & **[api/](api/):** Local HTTP server (`:4173`) and Vercel serverless API routes (`vercel.json` uses `"framework": null`).
- **[src/math.test.ts](src/math.test.ts)** & **[src/liveData.test.ts](src/liveData.test.ts):** Node built-in test runner suite (23 unit tests).

## 3. Standard Build, Test & Deploy Workflow
Always run build + tests before committing or restarting the server:
```powershell
npm run build
npm test
```
To run locally:
```powershell
node dist/server.js
```
To deploy: commit cleanly and push to `origin/main` (Vercel auto-deploys from `main`).

## 4. Coding & UX Guidelines
- Keep client bundle zero-dependency TypeScript (`src/app.ts`) matching existing dark-theme styles and helper patterns (`getEl`, `getInput`, `getSelect`, `readNum`, `fmtPct`, `fmtOdds`).
- Always preserve exact 1xBet match deep-link URLs when updating live match cards or enriched match views.
- Never hardcode secrets or API keys; read optional keys (`ONEXBET_BASE_URL`, `API_SPORTS_KEY`, `SPORTAPI_KEY`, `ODDS_API_KEY`) strictly from `process.env`.
