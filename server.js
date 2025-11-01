import express from "express";
import cors from "cors";
import "dotenv/config";
import fetch from "node-fetch";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// --- Load KPI targets ---
const KPI_PATH = path.join(__dirname, "kpi.config.json");
let KPI = { targets: {} };
try {
  KPI = JSON.parse(fs.readFileSync(KPI_PATH, "utf8"));
} catch (e) {
  console.warn("No kpi.config.json found or invalid. Using defaults.");
}

// --- In-memory metrics (reset on server restart) ---
// For persistence, swap to a real DB later.
const metrics = {
  since: new Date().toISOString(),
  counts: { leads: 0, conversions: 0, messages: 0 },
  firstResponseTimes: [], // ms
  csatScores: [],         // integers 1..5
  // optionally store simple logs (trim to last 200)
  logs: []
};

const recordLog = (entry) => {
  metrics.logs.push({ t: new Date().toISOString(), ...entry });
  if (metrics.logs.length > 200) metrics.logs.shift();
};

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
if (!OPENAI_API_KEY) {
  console.warn("WARNING: OPENAI_API_KEY is not set. Create a .env file.");
}

// --- Chat endpoint ---
app.post("/api/chat", async (req, res) => {
  try {
    const { messages, first_response_start_ms } = req.body || {};
    if (!Array.isArray(messages)) {
      return res.status(400).json({ error: "messages must be an array of {role, content}" });
    }

    const start = Date.now();
    const resp = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${OPENAI_API_KEY}`
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.4,
        messages
      })
    });

    if (!resp.ok) {
      const errText = await resp.text();
      recordLog({ type: "error", source: "openai", details: errText });
      return res.status(resp.status).json({ error: "OpenAI API error", details: errText });
    }

    const data = await resp.json();
    const content = data?.choices?.[0]?.message?.content ?? "";

    // message count
    metrics.counts.messages += 1;
    // first response time capture (client sends start time)
    if (first_response_start_ms) {
      const frt = Date.now() - Number(first_response_start_ms);
      if (Number.isFinite(frt)) metrics.firstResponseTimes.push(frt);
    } else {
      // fallback: use server timing
      metrics.firstResponseTimes.push(Date.now() - start);
    }

    recordLog({ type: "chat", ok: true });
    res.json({ content });
  } catch (err) {
    recordLog({ type: "error", source: "server", details: String(err) });
    res.status(500).json({ error: "Server error", details: String(err) });
  }
});

// --- KPI event endpoint ---
// Accepts { type: "lead" | "conversion" | "csat", value?: number }
app.post("/api/event", (req, res) => {
  const { type, value } = req.body || {};
  if (!type) return res.status(400).json({ error: "Missing type" });
  switch (type) {
    case "lead":
      metrics.counts.leads += 1;
      recordLog({ type: "lead" });
      break;
    case "conversion":
      metrics.counts.conversions += 1;
      recordLog({ type: "conversion" });
      break;
    case "csat":
      // value must be 1..5
      if (typeof value !== "number" || value < 1 || value > 5) {
        return res.status(400).json({ error: "CSAT value must be 1..5" });
      }
      metrics.csatScores.push(value);
      recordLog({ type: "csat", value });
      break;
    default:
      return res.status(400).json({ error: "Unknown event type" });
  }
  return res.json({ ok: true });
});

// --- Metrics endpoint ---
app.get("/api/metrics", (_req, res) => {
  const { leads, conversions, messages } = metrics.counts;
  const totalFRs = metrics.firstResponseTimes.length || 1;
  const avgFR = metrics.firstResponseTimes.reduce((a,b)=>a+b,0) / totalFRs;
  const csatCount = metrics.csatScores.length || 1;
  const csatAvg = metrics.csatScores.reduce((a,b)=>a+b,0) / csatCount;
  const conversionRate = leads > 0 ? conversions / leads : 0;

  const targets = KPI.targets || {};

  res.json({
    since: metrics.since,
    counts: metrics.counts,
    kpis: {
      leads_per_day: {
        current: leads,  // naive same-day count (resets on restart)
        target: targets.leads_per_day ?? null
      },
      conversion_rate: {
        current: conversionRate,
        target: targets.conversion_rate ?? null
      },
      first_response_ms: {
        current: avgFR,
        target: targets.first_response_ms ?? null
      },
      csat_avg: {
        current: csatAvg,
        target: targets.csat_avg ?? null
      }
    },
    logs: metrics.logs.slice(-50)
  });
});

// Health check & 404 helper
app.get("/api/health", (_req, res) => res.json({ ok: true }));

// Fallback to index.html for root requests
app.get("/", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`Server running on http://localhost:${port}`);
});
