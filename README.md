# TailSentinel

An autonomous long-tail anomaly agent for Solana, built for the
**Long Tail: a CoinGecko API Hackathon on Solana** (Superteam × CoinGecko API,
1–15 Dec 2026), **AI Agents** track.

Nobody can watch thousands of long-tail Solana tokens by eye. TailSentinel runs an
agent loop over a watchlist and only pings a human when the long tail actually moves:

1. **Observe** — CoinGecko API market data per mint: price, 1h/6h/24h change,
   24h volume, total reserve, FDV.
2. **Verify** — Solana JSON-RPC: `getTokenSupply` (mint is real, live slot) and
   `getTokenLargestAccounts` (top-10 holder concentration).
3. **Score** — a transparent 0–100 anomaly score: price velocity (30) +
   momentum acceleration (15) + volume churn vs reserve (25) + thin liquidity (15) +
   holder concentration (15).
4. **Decide** — under a user-set policy: **IGNORE / WATCH / ALERT / ESCALATE**,
   plus a hard rule (reserve < $10k with churn > 2×/day always escalates).
5. **Brief** — writes a ready-to-paste markdown alert brief with the signals,
   the reasoning and the recommended action; every cycle is logged.

Auto-watch re-runs the cycle every 60 seconds. A deterministic **replay mode**
applies simulated market shocks so judges can watch the agent change its mind
without waiting for a real anomaly. No wallet connection, no signing, no trades —
the agent watches, decides and briefs; the human acts.

Data by CoinGecko API

## Why this is a different project

TailSentinel is an autonomous monitoring agent, not a lookup tool. It shares no
code, screens or workflow with the team's other Long Tail entries: the Analytics
entry is a one-mint authority risk screener, the Trading entry is an LP
fee-vs-impermanent-loss position planner. Different user (a holder/operator who
wants to be pinged, not to query), different question ("did anything on my
watchlist just become dangerous?"), different CoinGecko endpoint
(`onchain/networks/solana/tokens/{mint}` market snapshot vs token price / token
pools), different Solana reads (supply + largest-accounts concentration), and
different core logic (policy-driven agent loop with decision log and briefs vs
static scoring / IL math). Built during the hackathon window for the AI Agents track.

## Run it

Static site, no build step:

```bash
python3 -m http.server 8000
# open http://localhost:8000
node test.js   # agent logic unit tests
```

For live CoinGecko data, paste an Analyst API key into the page (kept only in the
browser tab, never stored or committed). Without a key, Solana RPC verification is
still live and market numbers are clearly labelled FALLBACK demo snapshots, and
replay mode still demonstrates the full agent loop. **Never commit a real key** —
leaked keys disqualify Long Tail entries. See `.env.example`.

Deep link: `?mint=<solana-mint>` adds any mint to the watchlist on load.

## How CoinGecko API is used

- `GET /api/v3/onchain/networks/solana/tokens/{mint}` with the `x-cg-pro-api-key`
  header returns `price_usd`, `price_change_percentage` (h1/h6/h24), `volume_usd.h24`,
  `total_reserve_in_usd`, `fdv_usd` and `market_cap_usd`.
- Those fields are the agent's senses: velocity and acceleration come from the
  change windows, churn from volume ÷ reserve, thin-liquidity from reserve.
- Every data screen and every generated brief credits "Data by CoinGecko API".

## How Solana is used

- `getTokenSupply` proves the mint exists on Solana mainnet and stamps the
  decision with the live slot.
- `getTokenLargestAccounts` measures top-10 holder concentration against supply —
  an on-chain signal CoinGecko market data alone cannot give.
- Preset watchlist mints (BONK, JUP, PYTH, WIF, wSOL) were supply-verified on
  mainnet RPC on 12 Dec 2026 (slot ≈ 480,289,430).

## Honesty notes

- Fallback snapshots and replay ticks are labelled in the UI and in briefs; they
  are never presented as live market data.
- The anomaly score is a triage heuristic, not a prediction. Thresholds are the
  user's policy; the agent explains every decision with its component signals.
- Missing data scores 0 for that component — the agent never invents a signal.
- Not financial advice.

## Screenshots

See `screenshots/` — agent console (desktop + phone), fallback snapshots labelled.

## License

MIT
