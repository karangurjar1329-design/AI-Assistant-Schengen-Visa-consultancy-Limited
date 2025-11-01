const chatEl = document.getElementById("chat");
const form = document.getElementById("chat-form");
const input = document.getElementById("input");
const sendBtn = document.getElementById("sendBtn");
const kpisEl = document.getElementById("kpis");
const logsEl = document.getElementById("logs");

const messages = [
  { role: "system", content: "You are the virtual assistant for Schengen Visa Consultancy Limited, an England-based immigration and visa consultancy. You provide expert, friendly guidance about visa types, required documents, application steps, and appointment booking. Always aim to collect lead information (name, email, phone) politely and direct users toward our visa services in London." }
];

function addMessage(role, content) {
  const wrap = document.createElement("div");
  wrap.className = `msg ${role}`;
  const meta = document.createElement("div");
  meta.className = "role";
  meta.textContent = role.toUpperCase();
  const body = document.createElement("div");
  body.className = "content";
  body.textContent = content;
  wrap.appendChild(meta);
  wrap.appendChild(body);
  chatEl.appendChild(wrap);
  chatEl.scrollTop = chatEl.scrollHeight;
}

async function sendEvent(body) {
  try {
    const resp = await fetch("/api/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    return await resp.json();
  } catch (e) { return { error: String(e) }; }
}

async function refreshMetrics() {
  try {
    const r = await fetch("/api/metrics");
    const data = await r.json();
    const fmtPct = (n)=> (n*100).toFixed(1) + "%";
    const items = [];
    const k = data.kpis || {};
    items.push(renderKPI("Leads today", k.leads_per_day?.current, k.leads_per_day?.target));
    items.push(renderKPI("Conversion rate", (k.conversion_rate?.current*100).toFixed(1)+"%", k.conversion_rate?.target != null ? (k.conversion_rate.target*100).toFixed(0)+"%" : null));
    items.push(renderKPI("First response (avg)", Math.round(k.first_response_ms?.current)+" ms", k.first_response_ms?.target != null ? k.first_response_ms.target+" ms" : null));
    items.push(renderKPI("CSAT avg", (k.csat_avg?.current||0).toFixed(2), k.csat_avg?.target));
    kpisEl.innerHTML = items.join("");
    logsEl.textContent = (data.logs || []).map(l=>JSON.stringify(l)).join("\n");
  } catch (e) {
    kpisEl.textContent = "Failed to load metrics.";
  }
}

function renderKPI(label, current, target) {
  const goal = target != null ? `<small>Target: ${target}</small>` : "";
  return `<div class="kpi-item"><span>${label}</span><span><strong>${current ?? "-"}</strong> ${goal}</span></div>`;
}

// Wire KPI buttons
document.querySelectorAll("[data-evt]").forEach(btn => {
  btn.addEventListener("click", async () => {
    const type = btn.getAttribute("data-evt");
    await sendEvent({ type });
    await refreshMetrics();
  });
});
document.querySelectorAll("[data-csat]").forEach(btn => {
  btn.addEventListener("click", async () => {
    const value = Number(btn.getAttribute("data-csat"));
    await sendEvent({ type: "csat", value });
    await refreshMetrics();
  });
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const content = input.value.trim();
  if (!content) return;
  input.value = "";

  addMessage("user", content);
  messages.push({ role: "user", content });

  sendBtn.disabled = true;
  sendBtn.textContent = "Thinking...";
  const t0 = Date.now();

  try {
    const resp = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages, first_response_start_ms: t0 })
    });
    const data = await resp.json();
    if (!resp.ok) {
      console.error(data);
      addMessage("assistant", `Error: ${data.error || "Unknown"}\n${data.details || ""}`);
    } else {
      const text = data.content || "";
      messages.push({ role: "assistant", content: text });
      addMessage("assistant", text);
    }
  } catch (err) {
    addMessage("assistant", "Network error. Check the server logs.");
  } finally {
    sendBtn.disabled = false;
    sendBtn.textContent = "Send";
    refreshMetrics();
  }
});

// Greet on load and load metrics
addMessage("assistant", "Hi! I'm your AI assistant. You can also track Leads, Conversions, CSAT on the right.");
refreshMetrics();
setInterval(refreshMetrics, 10000);
