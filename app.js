"use strict";
/* TailSentinel — autonomous long-tail anomaly agent for Solana.
   Observe (CoinGecko) -> Verify (Solana RPC) -> Score -> Decide -> Brief.
   Pure core is exported for node tests; browser UI boots only in a browser. */

const PRESETS = [
  { symbol: "BONK", name: "Bonk", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" },
  { symbol: "JUP", name: "Jupiter", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN" },
  { symbol: "PYTH", name: "Pyth Network", mint: "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3" },
  { symbol: "WIF", name: "dogwifhat", mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm" },
  { symbol: "SOL", name: "Wrapped SOL", mint: "So11111111111111111111111111111111111111112" },
];

/* Clearly-labelled FALLBACK demo snapshots (used only without a CoinGecko key,
   or when the API is unreachable). They are illustrative, never shown as live. */
const FALLBACK = {
  BONK: { priceUsd: 0.0000124, changeH1: 6.8, changeH6: 11.2, changeH24: 18.5, volume24hUsd: 18400000, reserveUsd: 9200000, fdvUsd: 1090000000, marketCapUsd: 1090000000 },
  JUP:  { priceUsd: 0.214, changeH1: -1.1, changeH6: -2.4, changeH24: 3.1, volume24hUsd: 26100000, reserveUsd: 48000000, fdvUsd: 1470000000, marketCapUsd: 1470000000 },
  PYTH: { priceUsd: 0.082, changeH1: 0.4, changeH6: 1.0, changeH24: -2.2, volume24hUsd: 3900000, reserveUsd: 12500000, fdvUsd: 820000000, marketCapUsd: 820000000 },
  WIF:  { priceUsd: 0.61, changeH1: -9.6, changeH6: -14.8, changeH24: -21.3, volume24hUsd: 31700000, reserveUsd: 6100000, fdvUsd: 609000000, marketCapUsd: 609000000 },
  SOL:  { priceUsd: 142.5, changeH1: 0.3, changeH6: 0.9, changeH24: 2.4, volume24hUsd: 890000000, reserveUsd: 410000000, fdvUsd: 0, marketCapUsd: 0 },
};

const DEFAULT_POLICY = { watchAt: 30, alertAt: 55, escalateAt: 75 };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };

/* ---- Anomaly scoring: five transparent components, 0..100 total ---- */
function anomalyScore(s) {
  const parts = [];
  const h1 = num(s.changeH1), h6 = num(s.changeH6);
  const vol = num(s.volume24hUsd), reserve = num(s.reserveUsd);
  const fdv = num(s.fdvUsd), conc = num(s.top10Pct);

  // 1) Price velocity (0..30): a 20%/h move saturates.
  const velocity = h1 === null ? 0 : clamp(Math.abs(h1) * 1.5, 0, 30);
  parts.push({ key: "velocity", label: "Price velocity (1h)", points: velocity, max: 30,
    detail: h1 === null ? "no 1h change data" : `1h change ${h1.toFixed(2)}%` });

  // 2) Acceleration (0..15): latest hour vs the 6h hourly average.
  let accel = 0, accelDetail = "no 6h change data";
  if (h1 !== null && h6 !== null) {
    const gap = Math.abs(h1 - h6 / 6);
    accel = clamp(gap * 1.5, 0, 15);
    accelDetail = `1h pace vs 6h average gap ${gap.toFixed(2)} pts`;
  }
  parts.push({ key: "acceleration", label: "Momentum acceleration", points: accel, max: 15, detail: accelDetail });

  // 3) Churn (0..25): 24h volume turning over the whole reserve 3x saturates.
  let churn = 0, churnDetail = "no volume/reserve data", churnRatio = null;
  if (vol !== null && reserve !== null && reserve > 0) {
    churnRatio = vol / reserve;
    churn = clamp((churnRatio / 3) * 25, 0, 25);
    churnDetail = `volume/reserve = ${churnRatio.toFixed(2)}x per day`;
  }
  parts.push({ key: "churn", label: "Volume churn vs reserve", points: churn, max: 25, detail: churnDetail });

  // 4) Thin liquidity (0..15): reserve under $25k saturates, $2M+ scores ~0.
  let thin = 0, thinDetail = "no reserve data";
  if (reserve !== null && reserve > 0) {
    thin = clamp(15 * (1 - Math.log10(reserve / 25000) / Math.log10(2000000 / 25000)), 0, 15);
    thinDetail = `total reserve $${Math.round(reserve).toLocaleString("en-US")}`;
  }
  parts.push({ key: "thin", label: "Thin liquidity", points: thin, max: 15, detail: thinDetail });

  // 5) Holder concentration (0..15) from Solana getTokenLargestAccounts.
  let concentration = 0, concDetail = "largest-accounts read unavailable";
  if (conc !== null) {
    concentration = clamp(((conc - 20) / 60) * 15, 0, 15);
    concDetail = `top-10 accounts hold ${conc.toFixed(1)}% of supply`;
  }
  parts.push({ key: "concentration", label: "Holder concentration (Solana)", points: concentration, max: 15, detail: concDetail });

  const total = clamp(parts.reduce((a, p) => a + p.points, 0), 0, 100);
  return { total, parts, churnRatio, fdvToReserve: fdv && reserve ? fdv / reserve : null };
}

/* ---- Agent decision policy ---- */
function decide(score, snapshot, policy) {
  const p = Object.assign({}, DEFAULT_POLICY, policy || {});
  const reasons = [];
  let level = "IGNORE";
  if (score.total >= p.escalateAt) level = "ESCALATE";
  else if (score.total >= p.alertAt) level = "ALERT";
  else if (score.total >= p.watchAt) level = "WATCH";
  reasons.push(`anomaly score ${score.total.toFixed(1)}/100 vs policy watch≥${p.watchAt} alert≥${p.alertAt} escalate≥${p.escalateAt}`);

  // Hard rule: a nearly-empty pool being churned hard is never just "watch".
  const reserve = num(snapshot.reserveUsd);
  if (reserve !== null && reserve > 0 && reserve < 10000 && score.churnRatio !== null && score.churnRatio > 2) {
    if (level !== "ESCALATE") reasons.push("hard rule: reserve < $10k with churn > 2x/day forces ESCALATE");
    level = "ESCALATE";
  }
  const top = score.parts.slice().sort((a, b) => b.points / b.max - a.points / a.max)[0];
  if (top && top.points > 0) reasons.push(`dominant signal: ${top.label} — ${top.detail}`);
  const action = {
    IGNORE: "No alert. Keep on watchlist, re-check next cycle.",
    WATCH: "Log to watch brief. No human ping yet; shorten re-check interval.",
    ALERT: "Send alert brief to the human now with the signals below.",
    ESCALATE: "Escalate immediately: alert brief + advise pausing any planned trade until reviewed.",
  }[level];
  return { level, action, reasons };
}

/* ---- Concentration from Solana RPC payloads ---- */
function concentrationPct(largestAccounts, supplyUiAmount) {
  if (!Array.isArray(largestAccounts) || !supplyUiAmount || supplyUiAmount <= 0) return null;
  const held = largestAccounts.slice(0, 10)
    .reduce((a, x) => a + (num(x.uiAmount) || 0), 0);
  return clamp((held / supplyUiAmount) * 100, 0, 100);
}

/* ---- Deterministic replay tick (demo mode: watch the agent react) ---- */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function replayTick(snapshot, seed, tick) {
  const rnd = mulberry32(seed * 100003 + tick * 97);
  const shock = (rnd() - 0.42) * 14;               // slight upward drift, fat moves
  const next = Object.assign({}, snapshot);
  next.changeH1 = clamp((num(snapshot.changeH1) || 0) * 0.55 + shock, -60, 80);
  next.changeH6 = clamp((num(snapshot.changeH6) || 0) + next.changeH1 * 0.35, -80, 120);
  next.changeH24 = clamp((num(snapshot.changeH24) || 0) + next.changeH1 * 0.2, -90, 200);
  if (num(snapshot.priceUsd)) next.priceUsd = snapshot.priceUsd * (1 + next.changeH1 / 400);
  if (num(snapshot.volume24hUsd)) next.volume24hUsd = snapshot.volume24hUsd * (0.75 + rnd() * 0.9);
  if (num(snapshot.reserveUsd)) next.reserveUsd = Math.max(3000, snapshot.reserveUsd * (0.82 + rnd() * 0.36));
  return next;
}

/* ---- Human brief (markdown, copy/download ready) ---- */
function fmtUsd(v) {
  const n = num(v); if (n === null) return "n/a";
  if (Math.abs(n) >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
  if (Math.abs(n) >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  if (Math.abs(n) >= 1e3) return "$" + (n / 1e3).toFixed(1) + "k";
  return "$" + n.toFixed(n < 0.01 ? 6 : 2);
}
function makeBrief(entry, whenIso) {
  const s = entry.snapshot, sc = entry.score, d = entry.decision;
  const lines = [
    `## TailSentinel ${d.level} — ${entry.symbol} (${entry.name})`,
    ``,
    `- When: ${whenIso}`,
    `- Mint (Solana): \`${entry.mint}\``,
    `- Data source: ${entry.source}${entry.slot ? ` · Solana slot ${entry.slot}` : ""}`,
    `- Price: ${fmtUsd(s.priceUsd)} · 1h ${s.changeH1 == null ? "n/a" : s.changeH1.toFixed(2) + "%"} · 6h ${s.changeH6 == null ? "n/a" : s.changeH6.toFixed(2) + "%"} · 24h ${s.changeH24 == null ? "n/a" : s.changeH24.toFixed(2) + "%"}`,
    `- Volume 24h: ${fmtUsd(s.volume24hUsd)} · Reserve: ${fmtUsd(s.reserveUsd)} · FDV: ${fmtUsd(s.fdvUsd)}`,
    `- Anomaly score: **${sc.total.toFixed(1)}/100**`,
    ``,
    `### Why the agent decided ${d.level}`,
    ...d.reasons.map((r) => `- ${r}`),
    ...sc.parts.map((p) => `- ${p.label}: ${p.points.toFixed(1)}/${p.max} (${p.detail})`),
    ``,
    `### Agent action`,
    d.action,
    ``,
    `_Data by CoinGecko API · Solana verification via JSON-RPC · Not financial advice._`,
  ];
  return lines.join("\n");
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { PRESETS, FALLBACK, DEFAULT_POLICY, anomalyScore, decide,
    concentrationPct, replayTick, makeBrief, fmtUsd };
}

/* ================= Browser UI ================= */
if (typeof document !== "undefined") {
  const $ = (id) => document.getElementById(id);
  const RPCS = ["https://api.mainnet-beta.solana.com", "https://solana-rpc.publicnode.com"];
  let watchlist = PRESETS.map((p, i) => ({ ...p, seed: i + 1, snapshot: { ...FALLBACK[p.symbol] }, source: "FALLBACK demo snapshot", slot: null, tick: 0 }));
  let log = [];
  let autoTimer = null;

  async function rpc(method, params) {
    let lastErr;
    for (const url of RPCS) {
      try {
        const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
        const j = await r.json();
        if (j.error) throw new Error(j.error.message || "RPC error");
        return j.result;
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error("RPC unreachable");
  }

  async function fetchCoinGecko(mint, key) {
    const r = await fetch(`https://pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/${mint}`,
      { headers: { "x-cg-pro-api-key": key } });
    if (!r.ok) throw new Error("CoinGecko HTTP " + r.status);
    const a = (await r.json()).data.attributes;
    return {
      priceUsd: num(a.price_usd), fdvUsd: num(a.fdv_usd), marketCapUsd: num(a.market_cap_usd),
      reserveUsd: num(a.total_reserve_in_usd),
      volume24hUsd: a.volume_usd ? num(a.volume_usd.h24) : null,
      changeH1: a.price_change_percentage ? num(a.price_change_percentage.h1) : null,
      changeH6: a.price_change_percentage ? num(a.price_change_percentage.h6) : null,
      changeH24: a.price_change_percentage ? num(a.price_change_percentage.h24) : null,
      name: a.name, symbol: a.symbol,
    };
  }

  function policy() {
    return { watchAt: Number($("watchAt").value), alertAt: Number($("alertAt").value), escalateAt: Number($("escalateAt").value) };
  }

  function evaluate(entry) {
    entry.score = anomalyScore(entry.snapshot);
    entry.decision = decide(entry.score, entry.snapshot, policy());
    return entry;
  }

  function render() {
    $("cards").innerHTML = watchlist.map((e) => {
      evaluate(e);
      const s = e.snapshot;
      const bars = e.score.parts.map((p) =>
        `<div class="bar-row"><span>${p.label}</span><div class="bar"><i style="width:${(p.points / p.max * 100).toFixed(0)}%"></i></div><b>${p.points.toFixed(1)}/${p.max}</b></div>`).join("");
      return `<article class="card lvl-${e.decision.level}">
        <header><div><h3>${e.symbol}</h3><small>${e.name}</small></div>
        <span class="badge">${e.decision.level}</span></header>
        <div class="score">${e.score.total.toFixed(1)}<small>/100 anomaly</small></div>
        <p class="meta">${fmtUsd(s.priceUsd)} · 1h ${s.changeH1 == null ? "n/a" : s.changeH1.toFixed(2) + "%"} · vol24h ${fmtUsd(s.volume24hUsd)} · reserve ${fmtUsd(s.reserveUsd)}</p>
        ${bars}
        <p class="action">${e.decision.action}</p>
        <p class="src">${e.source}${e.slot ? " · slot " + e.slot : ""}</p>
        <button data-brief="${e.symbol}">Copy brief</button>
      </article>`;
    }).join("");
    document.querySelectorAll("[data-brief]").forEach((b) => b.addEventListener("click", async () => {
      const e = watchlist.find((x) => x.symbol === b.dataset.brief);
      const text = makeBrief(evaluate(e), new Date().toISOString());
      try { await navigator.clipboard.writeText(text); b.textContent = "Copied ✓"; }
      catch { $("briefOut").value = text; }
      $("briefOut").value = text;
    }));
    $("log").innerHTML = log.slice(-30).reverse().map((l) => `<li>${l}</li>`).join("");
  }

  function note(msg) { log.push(`${new Date().toLocaleTimeString()} — ${msg}`); }

  async function runCycle(mode) {
    const key = $("apiKey").value.trim();
    $("status").textContent = "Agent cycle running: observe → verify → score → decide → brief…";
    for (const e of watchlist) {
      try {
        if (mode === "replay") {
          e.tick += 1;
          e.snapshot = replayTick(e.snapshot, e.seed, e.tick);
          e.source = `REPLAY tick ${e.tick} (simulated from ${e.snapshot ? "last" : ""} snapshot)`;
        } else if (key) {
          const cg = await fetchCoinGecko(e.mint, key);
          if (cg.name) e.name = cg.name;
          e.snapshot = { ...e.snapshot, ...cg };
          e.source = "CoinGecko API (live)";
        } else {
          e.source = "FALLBACK demo snapshot (paste a CoinGecko key for live data)";
        }
      } catch (err) { note(`${e.symbol}: CoinGecko read failed (${err.message}); keeping last snapshot`); }
      // Solana verification (best-effort, never blocks the decision)
      try {
        const supply = await rpc("getTokenSupply", [e.mint]);
        e.slot = supply.context.slot;
        e.snapshot.supplyUi = supply.value.uiAmount;
        try {
          const largest = await rpc("getTokenLargestAccounts", [e.mint]);
          e.snapshot.top10Pct = concentrationPct(largest.value, supply.value.uiAmount);
        } catch { e.snapshot.top10Pct = e.snapshot.top10Pct ?? null; }
      } catch (err) { note(`${e.symbol}: Solana RPC verify failed (${err.message})`); }
      evaluate(e);
      note(`${e.symbol}: score ${e.score.total.toFixed(1)} → ${e.decision.level} (${e.source})`);
      render();
    }
    const alerts = watchlist.filter((e) => ["ALERT", "ESCALATE"].includes(e.decision.level));
    $("briefOut").value = alerts.length
      ? alerts.map((e) => makeBrief(e, new Date().toISOString())).join("\n\n---\n\n")
      : "No ALERT/ESCALATE this cycle. The agent logged WATCH/IGNORE decisions above and will re-check next cycle.";
    $("status").textContent = `Cycle done. ${alerts.length} alert brief(s) generated. Data by CoinGecko API.`;
    render();
  }

  document.addEventListener("DOMContentLoaded", () => {
    render();
    $("runBtn").addEventListener("click", () => runCycle("live"));
    $("replayBtn").addEventListener("click", () => runCycle("replay"));
    $("autoBtn").addEventListener("click", () => {
      if (autoTimer) { clearInterval(autoTimer); autoTimer = null; $("autoBtn").textContent = "▶ Auto-watch (60s)"; note("auto-watch stopped"); }
      else { autoTimer = setInterval(() => runCycle("live"), 60000); $("autoBtn").textContent = "⏸ Stop auto-watch"; note("auto-watch started (60s cycle)"); runCycle("live"); }
      render();
    });
    $("addBtn").addEventListener("click", () => {
      const mint = $("customMint").value.trim();
      if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) { $("status").textContent = "That does not look like a Solana mint address."; return; }
      watchlist.push({ symbol: mint.slice(0, 4) + "…", name: "Custom mint", mint, seed: watchlist.length + 1,
        snapshot: { priceUsd: null, changeH1: null, changeH6: null, changeH24: null, volume24hUsd: null, reserveUsd: null, fdvUsd: null },
        source: "awaiting first cycle", slot: null, tick: 0 });
      note(`added custom mint ${mint.slice(0, 8)}… to watchlist`);
      render();
    });
    ["watchAt", "alertAt", "escalateAt"].forEach((id) => $(id).addEventListener("input", render));
    $("downloadBtn").addEventListener("click", () => {
      const blob = new Blob([$("briefOut").value], { type: "text/markdown" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "tailsentinel-brief.md"; a.click();
      URL.revokeObjectURL(a.href);
    });
    const q = new URLSearchParams(location.search).get("mint");
    if (q) { $("customMint").value = q; $("addBtn").click(); }
  });
}
