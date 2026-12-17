# chatr · community revival

Static site + Vercel functions (same setup as Sonarline). Deploy the folder to Vercel as is, no build step.

## Environment variables (Vercel > Settings > Environment Variables)

| Name | What | Needed for |
| --- | --- | --- |
| GEMINI_API_KEY | Google AI Studio API key | chatr agent chat (Talk tab, 16 languages + auto) |
| CHATR_CA | new $chatr contract on Base | CA box, buy links, live stats, chart, trades |
| X_URL | your X profile, e.g. https://x.com/yourhandle | X buttons |
| GEMINI_MODEL | optional, force one model | optional |
| DAILY_LIMIT | optional, messages per visitor per day (default 20) | optional |

Before launch leave CHATR_CA empty: the site shows "drops at launch" and disables the buy buttons.
At launch: set CHATR_CA, then Redeploy. Stats, chart and trades switch on by themselves.

## Files
- `index.html` the site
- `api/chat.js` chatr agent (Gemini, key stays on the server, per-visitor daily limit)
- `api/token.js` price, mcap, liquidity, volume from DexScreener (no key)
- `api/trades.js` latest trades from GeckoTerminal (no key)
- `api/config.js` public settings (CA, X link, agent on/off)
