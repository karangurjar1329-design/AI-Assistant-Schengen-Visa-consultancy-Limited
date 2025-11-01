# Custom AI Assistant — KPI Starter

This is a minimal chat assistant **with basic KPI tracking** built in.
It keeps everything simple and local (Node + Express + vanilla JS).

## Step-by-step (super basic)
1) **Unzip** this folder.
2) Copy `.env.example` → `.env` and paste your OpenAI key:
   ```
   OPENAI_API_KEY=sk-xxxxxxxxxxxxxxxx
   PORT=3000
   ```
3) Install deps and run:
   ```bash
   npm install
   npm run dev
   ```
4) Open http://localhost:3000 (chat on left, KPIs on right).
5) Health check: http://localhost:3000/api/health should return `{ ok: true }`.

## How to put YOUR KPIs
- Open `kpi.config.json` and set your targets:
  ```json
  {
    "targets": {
      "leads_per_day": 15,
      "conversion_rate": 0.25,
      "first_response_ms": 2000,
      "csat_avg": 4.7
    }
  }
  ```
- Use the right-side buttons to record **Lead**, **Conversion**, and **CSAT** for testing.
- The app also tracks **First Response Time** automatically for each assistant reply.

## Endpoints
- `POST /api/chat` — proxy to OpenAI (do not expose your key to the frontend).
- `POST /api/event` — record KPI events.
  - Body examples:
    - `{ "type": "lead" }`
    - `{ "type": "conversion" }`
    - `{ "type": "csat", "value": 5 }`
- `GET /api/metrics` — returns current metrics & how you're doing against targets.

## Notes
- Metrics are **in-memory** (reset on server restart). Hook this to a DB later if needed.
- Tweak the system prompt in `public/app.js` to push behavior toward your goals.
- This is intentionally minimal — add CRM/webhook calls where you mark leads or conversions.

## Deploy later
Works on any Node host. For Vercel, you’ll want serverless functions instead of `server.js`.
