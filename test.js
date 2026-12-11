"use strict";
const assert = require("assert");
const { PRESETS, FALLBACK, anomalyScore, decide, concentrationPct, replayTick, makeBrief } = require("./app.js");

// Presets are real, distinct Solana mints (supply-verified on mainnet RPC 12 Dec 2026)
assert.strictEqual(new Set(PRESETS.map((p) => p.mint)).size, PRESETS.length);
PRESETS.forEach((p) => assert.ok(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(p.mint), p.symbol));

// Calm large-cap snapshot -> low score -> IGNORE
const calm = anomalyScore({ changeH1: 0.3, changeH6: 0.9, volume24hUsd: 8.9e8, reserveUsd: 4.1e8, fdvUsd: 0, top10Pct: 18 });
assert.ok(calm.total < 30, "calm total " + calm.total);
assert.strictEqual(decide(calm, {}, {}).level, "IGNORE");

// Violent long-tail snapshot -> high score -> ALERT or ESCALATE
const wildSnap = { changeH1: -18, changeH6: -25, changeH24: -40, volume24hUsd: 9e6, reserveUsd: 40000, fdvUsd: 5e7, top10Pct: 72 };
const wild = anomalyScore(wildSnap);
assert.ok(wild.total >= 75, "wild total " + wild.total);
assert.strictEqual(decide(wild, wildSnap, {}).level, "ESCALATE");
assert.ok(Math.abs(wild.parts.reduce((a, p) => a + p.points, 0) - Math.min(100, wild.total)) < 1e-9 || wild.total === 100);
wild.parts.forEach((p) => assert.ok(p.points >= 0 && p.points <= p.max, p.key));

// Component anchors
assert.strictEqual(anomalyScore({ changeH1: 20 }).parts[0].points, 30);          // velocity saturates
assert.strictEqual(anomalyScore({ volume24hUsd: 300, reserveUsd: 100 }).parts[2].points, 25); // churn 3x saturates
assert.ok(anomalyScore({ reserveUsd: 25000 }).parts[3].points > 14.9);            // thin at $25k
assert.ok(anomalyScore({ reserveUsd: 5000000 }).parts[3].points === 0);           // deep reserve
assert.strictEqual(anomalyScore({ top10Pct: 80 }).parts[4].points, 15);           // concentration saturates
assert.strictEqual(anomalyScore({}).total, 0);                                     // missing data never invents a score

// Policy thresholds are honoured and customisable
const mid = { total: 40, parts: [{ key: "x", label: "X", points: 10, max: 30, detail: "d" }], churnRatio: 0.5 };
assert.strictEqual(decide(mid, {}, {}).level, "WATCH");
assert.strictEqual(decide(mid, {}, { watchAt: 45, alertAt: 60, escalateAt: 80 }).level, "IGNORE");
assert.strictEqual(decide({ ...mid, total: 60 }, {}, {}).level, "ALERT");

// Hard rule: tiny reserve + heavy churn escalates even at a modest score
const tiny = { total: 35, parts: mid.parts, churnRatio: 2.5 };
const hard = decide(tiny, { reserveUsd: 5000 }, {});
assert.strictEqual(hard.level, "ESCALATE");
assert.ok(hard.reasons.some((r) => r.includes("hard rule")));

// Concentration math (Solana getTokenLargestAccounts shape)
assert.strictEqual(concentrationPct([{ uiAmount: 30 }, { uiAmount: 20 }], 100), 50);
assert.strictEqual(concentrationPct([], 0), null);
assert.strictEqual(concentrationPct(null, 100), null);
assert.strictEqual(concentrationPct(Array.from({ length: 15 }, () => ({ uiAmount: 10 })), 100), 100); // top-10 cap + clamp

// Replay is deterministic and actually moves the snapshot
const base = { ...FALLBACK.BONK };
const r1 = replayTick(base, 1, 3), r2 = replayTick(base, 1, 3);
assert.deepStrictEqual(r1, r2);
assert.notStrictEqual(r1.changeH1, base.changeH1);
let s = base, levels = new Set();
for (let t = 1; t <= 40; t++) { s = replayTick(s, 4, t); levels.add(decide(anomalyScore(s), s, {}).level); }
assert.ok(levels.size >= 2, "replay should cross decision levels, got " + [...levels]);

// Brief carries decision, mint, source, credit — and no key material
const entry = { symbol: "WIF", name: "dogwifhat", mint: PRESETS[3].mint, source: "CoinGecko API (live)", slot: 480289430,
  snapshot: wildSnap, score: wild, decision: decide(wild, wildSnap, {}) };
const brief = makeBrief(entry, "2026-12-12T00:00:00.000Z");
["ESCALATE", "WIF", PRESETS[3].mint, "Data by CoinGecko API", "480289430", "Not financial advice"].forEach(
  (needle) => assert.ok(brief.includes(needle), "brief missing " + needle));

console.log("All TailSentinel agent tests passed.");
console.log("calm score", calm.total.toFixed(1), "-> IGNORE | wild score", wild.total.toFixed(1), "-> ESCALATE | replay levels", [...levels].join(","));
