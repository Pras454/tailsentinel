# Long Tail track 3 submission package — TailSentinel (AI Agents)

Status: BUILT + TESTED 12 Dec 2026, NOT yet submitted.
Deadline: 16 Dec 2026 06:59 WIB (15 Dec 2026 23:59 UTC). Prizes AI Agents track:
1st $3,000 / 2nd $2,000 / 3rd $1,250 USDC. Results 22 Dec 2026.

Blocked only on live-browser steps (generic subagent cannot operate the browser —
parent to do these):
1. Verify the live AI Agents listing on Superteam Earn (exact URL/slug + open
   status + submit button) — do not reuse the Trading listing URL.
2. Create public GitHub repo `Pras454/tailsentinel`, push this folder, enable
   GitHub Pages → https://pras454.github.io/tailsentinel/
3. Produce + upload demo video ≤3 min (full English narration/text; plan in
   DEMO_VIDEO_PLAN.md) to YouTube unlisted, AI-use label as required.
4. Submit on the AI Agents listing from the existing account; verify the button
   becomes "Edit Submission" and fields reopen saved. Stop and report if a
   personal wallet signature/payment is demanded.

## Form fields (ready to paste)

- Project name: TailSentinel
- One-line pitch: An autonomous agent that watches Solana long-tail tokens with CoinGecko data, verifies each mint on Solana RPC, and decides IGNORE / WATCH / ALERT / ESCALATE with a written brief — so humans only get pinged when the long tail actually moves.
- Track: AI Agents
- Live demo: https://pras454.github.io/tailsentinel/
- GitHub repository: https://github.com/Pras454/tailsentinel
- Demo video (≤3 min): <YouTube unlisted URL after upload>
- Role of the CoinGecko API: CoinGecko is the agent's senses. For every watchlist mint it calls the onchain networks/solana/tokens/{mint} endpoint for price, 1h/6h/24h change, 24h volume, total reserve and FDV; those fields drive the anomaly score (price velocity, momentum acceleration, volume churn vs reserve, thin liquidity). Every screen and every generated brief credits "Data by CoinGecko API", and the API key is pasted at runtime, kept only in the tab, and never committed.
- How the project uses Solana: Each cycle verifies every mint on Solana mainnet JSON-RPC — getTokenSupply proves the mint is real and stamps the decision with the live slot, and getTokenLargestAccounts measures top-10 holder concentration against supply as an on-chain anomaly signal. The agent watches Solana long-tail tokens end to end; it never connects a wallet, signs, or trades.
- Team X handle: @NeuralFox17

## What the agent does (for judges)

Observe (CoinGecko) → Verify (Solana RPC) → Score (0–100, five transparent
components) → Decide (IGNORE/WATCH/ALERT/ESCALATE under a user policy + a hard
escalation rule) → Brief (markdown alert + decision log). Auto-watch cycles every
60s; deterministic replay mode applies simulated shocks so the decision changes
are visible on demand. Without a key, market data is a clearly labelled FALLBACK
snapshot while Solana verification stays live.

## Evidence already gathered

- Unit tests pass: `node test.js` — calm snapshot 18.8 → IGNORE, violent
  snapshot 93.4 → ESCALATE, component anchors, custom policy thresholds,
  hard-rule escalation, concentration math, deterministic replay crossing
  IGNORE/WATCH/ALERT, brief contents.
- Fallback watchlist spread: BONK 34.3 WATCH, WIF 50.1 WATCH, SOL 18.8 IGNORE,
  JUP 7.2 IGNORE, PYTH 3.6 IGNORE.
- Solana mainnet RPC live 12 Dec 2026: getSlot 480289220 (publicnode);
  getTokenSupply verified for all 5 preset mints on api.mainnet-beta.solana.com
  (BONK, JUP, PYTH, WIF, wSOL; slot ≈480289430). Note: publicnode rejects
  getTokenSupply ("indexed requests require a personal token") and mainnet-beta
  rate-limited getTokenLargestAccounts once (429) — the app tries mainnet-beta
  first, falls back for slot, and treats concentration as best-effort.
- Local demo verified: `python3 -m http.server` → HTTP 200; screenshots
  screenshots/desktop.png + screenshots/mobile.png (fallback labelled).
- No API key anywhere in the folder; `.env.example` placeholders only.

## Distinctness vs the other two Long Tail entries

- vs LongTail Lens (Analytics): autonomous watchlist agent with policy decisions
  + briefs vs one-mint authority risk lookup; CoinGecko tokens/{mint} snapshot vs
  token_price; Solana supply + largest-accounts concentration vs mint/freeze
  authority. No shared code or screens.
- vs PoolCompass (Trading): anomaly monitoring/alerting vs LP fee-vs-IL position
  sizing; no pools endpoint, no IL math, no position inputs. No shared code.
- Rule basis: one project per track, different projects per track allowed
  (verified on the Trading listing FAQ, 11 Dec 2026; parent to re-verify the
  same wording on the AI Agents listing before submitting).
