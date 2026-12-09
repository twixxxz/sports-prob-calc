# Sports Probability & 1xBet Odds Analyzer

Football (Poisson) and Basketball (Normal) probability calculator with live ESPN team/match selection, no-vig odds, Expected Value (EV), and fractional Kelly stake sizing.

## Run Locally
```powershell
npm install
npm run dev
```
Open **http://127.0.0.1:4173**.

## Deploy Live on HTTPS (Free)

### Option 1: Render (Recommended — includes `render.yaml`)
1. Push this folder to a GitHub repository.
2. Go to [render.com](https://render.com) → **New +** → **Blueprint** (or **Web Service**).
3. Connect your GitHub repo. Render automatically reads `render.yaml` (`npm install && npm run build`, `npm start`, `/healthz`).
4. Click **Apply / Deploy** — you'll get a live `https://<your-app>.onrender.com` URL automatically.

### Option 2: Railway
1. Push this folder to GitHub.
2. Go to [railway.app](https://railway.app) → **New Project** → **Deploy from GitHub Repo**.
3. Set Build Command: `npm run build` and Start Command: `npm start`.
4. Under **Settings → Networking**, click **Generate Domain** for an automatic `https://` URL.

## Verification
```powershell
npm run typecheck
npm test
```
