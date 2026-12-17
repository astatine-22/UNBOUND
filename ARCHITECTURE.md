# UNBOUND — Architecture & Build Breakdown

An uncensored AI agent UI wired to a self-hosted Ollama model (`Qwythos-9B BF16`)
running on Kaggle behind a Cloudflare Tunnel: `https://your-ollama-host.example`.

Stack: **Vite + React 19 + TypeScript + Tailwind v4** (client) · **Express 5 + SSE** (agent server) ·
**motion/react** (animation) · **Ollama `/api/chat` native tool-calling** (brain).

```
┌────────────────────────────┐  SSE POST /api/agent   ┌──────────────────────────────┐
│ Browser UI                 │ ─────────────────────► │ Agent server (Express :8789) │
│  chat · tool cards         │ ◄───────────────────── │  reason→act→observe loop     │
│  sessions (localStorage)   │  status/thinking/      │  web_search · web_fetch      │
│  settings drawer           │  tool_*/final events   │  calculator · datetime_now   │
└────────────────────────────┘                        └──────┬───────────────┬───────┘
                                                           │               │
                                          HTTPS /api/chat + tools[]      outbound fetch
                                          (tool results → role:"tool")   Bing/DDG · target URLs
                                                           ▼
                                          ┌──────────────────────────────┐
                                          │ Cloudflare Tunnel            │
                                          │ your-ollama-host.example    │
                                          └──────────────┬───────────────┘
                                                           ▼
                                          ┌──────────────────────────────┐
                                          │ Kaggle: ollama serve :11434  │
                                          │ Qwythos-9B BF16 · num_ctx    │
                                          │ 65536 · KEEP_ALIVE=-1        │
                                          └──────────────────────────────┘
```

---

## 1. Architecture — backend, client, agent logic

### Layers

| Layer | Files | Job |
|---|---|---|
| Client (UI) | `src/App.tsx`, `src/components/*`, `src/lib/agent.ts` | Chat transcript, streaming reveal, tool cards, sessions/settings in `localStorage`, health polling |
| Agent server | `server/server.mjs`, `server/tools.mjs` | Holds the tool loop; proxies Ollama; executes tools; streams SSE events; serves `dist/` in prod |
| Model host | Your Kaggle cell | `ollama serve` (port 11434) + `cloudflared tunnel run` → public HTTPS hostname |

### The agent loop (`server/server.mjs`, `POST /api/agent`)

1. UI sends `{ messages, model, temperature, systemPrompt? }` (SSE response).
2. Server prepends the system prompt, **compacts** long histories (keeps last ~20 turns + marker).
3. Calls Ollama `POST /api/chat` with `tools: TOOL_DEFS`, `stream: false`, `options.num_ctx`.
4. If the model returns `message.tool_calls` → execute each tool server-side → emit `tool_start`/`tool_result` SSE events → append `{role:"tool", content}` and loop (max 6 rounds, then a forced final-answer round).
5. If no tool calls → emit `final`. A **text-protocol fallback** also parses ```` ```tool {json}```` replies for GGUF builds that don't emit native calls.
6. `message.thinking` (Qwythos advertises `thinking`) is forwarded as a collapsible reasoning trace in the UI.

> Verified live against your endpoint: thinking → `calculator` call → correct result;
> `web_search` with a junk first result → model retried with a better query → cited answer.

**Why server-side loop instead of browser→Ollama direct?** Tools (search/fetch) need a
server origin (CORS, SSRF policy, stable IPs for provider rate limits), and one long SSE
stream gives the UI per-step progress ("using tool…", timings) that a single chat
completion can't. Direct mode still exists as a fallback (see §5).

### SSE event contract

| Event | Payload | UI renders |
|---|---|---|
| `status` | `{phase, detail}` | phase line above composer, header spinner |
| `thinking` | `{text}` (cumulative) | collapsible amber reasoning block |
| `tool_start` | `{id, name, args}` | tool card, running spinner, haptic tick |
| `tool_result` | `{id, name, result, ms, error?}` | card done/failed state + expandable output |
| `final` | `{content, model, ms}` | answer bubble, typewriter reveal |
| `error` | `{message}` | inline error card (never a blank screen) |

Other endpoints: `GET /api/health` (pings Ollama `/api/tags`, returns latency + models),
`GET /api/models` (proxies `/api/tags`).

## 2. UI/UX design

Single-page app (`src/App.tsx` composes all sections; everything interactive lives in the console):

- **Navbar** — brand, anchor links, live Ollama status pill (`OLLAMA LIVE · 1480ms`, polls every 30s).
- **Hero** — giant display type, parallax orbs, pointer-tilt "live check" terminal card fed by real
  `/api/tags` data, capability marquee, stat strip (model / context / tools / latency).
- **Console** (`src/components/ChatConsole.tsx`, the product):
  - Streaming transcript with user bubbles, assistant markdown (GFM tables/code/links), thinking traces, tool cards.
  - Suggestion grid (empty state) whose prompts actually exercise search/fetch/calc/clock/reasoning.
  - Composer: auto-grow textarea, Enter=send, Shift+Enter=newline, Send↔Stop morph, char count.
  - Session sidebar (desktop) / spring drawer (mobile): create/switch/delete, stored in `localStorage` (`unbound-sessions-v1`), estimated-context readout.
  - Settings drawer: connection mode, direct URL, model picker (populated from `/api/tags`), temperature slider, optional bearer token, system-prompt override, **Test connection**.
  - Status/error handling: busy phase line + elapsed timer, stick-to-bottom scroll with "Latest" jump pill,
    offline banner with Retry when the proxy can't reach Ollama, inline error cards with remediation hints.
- **Docs sections** — Architecture diagram, Capabilities grid (each card's *Try it* injects a prompt into the composer), Motion/Deploy + test checklist.

**Responsive:** ≥lg gets the session sidebar; below that, history is a drawer. Composer, tool cards and touch targets (≥44px) are mobile-first. Dark, high-contrast, mono accents.

## 3. Motion-based interaction (`motion/react`, ex-Framer Motion)

Chosen per current Motion docs/MCP guidance: `motion/react` imports, layout animations, `useScroll`/`useSpring` parallax.

| Pattern | Where |
|---|---|
| Staggered enter variants | Hero headline/CTAs/stats, suggestion cards |
| Scroll parallax (`useScroll` + `useTransform`) | Hero orbs/title fade |
| Pointer parallax + springs | Terminal card tilt, ambient cursor glow |
| `AnimatePresence` + height auto | Tool-card results, thinking traces, drawers, status line, jump pill |
| Spring drawers (`stiffness ~300, damping ~32`) | Settings (right), history (left, mobile) |
| `layoutId` shared element | Settings mode-selection check pill |
| `layout="position"` transcript rows | Stable scrolling while tokens/tools land |
| Typewriter reveal (`useReveal`, rAF) | Final answers (server sends whole after tool rounds) |
| Micro-interactions + haptics | `whileHover`/`whileTap` everywhere; `navigator.vibrate` on send / tool start / completion (mobile) |
| CSS keyframes | Marquee, status-dot pulse, caret blink |

`prefers-reduced-motion` disables parallax/marquee/smooth-scroll via `useReducedMotion` + a CSS media query.

Trade-off (documented honestly): in proxy mode the *final* answer is generated non-streaming per
tool round, so the UI reveals it with a typewriter pass instead of raw token streaming.
Direct mode streams true NDJSON tokens. Everything else (thinking, tool steps, status) is live SSE.

## 4. Agent capabilities & orchestration

Tools are defined once (`TOOL_DEFS` in `server/tools.mjs`) in Ollama's function format and
executed server-side (`TOOL_IMPLS`):

| Tool | Implementation | Guardrails |
|---|---|---|
| `web_search(query, count)` | **Fallback chain, no API key:** Bing HTML (primary) → DuckDuckGo Lite → DuckDuckGo Instant API. Decodes Bing `ck/a` redirect URLs. | Returns source title+URL+snippet; if every provider fails, returns an explicit error listing each attempt (model can retry/rephrase — observed working) |
| `web_fetch(url, prompt)` | Fetch ≤2MB, extract readable text (prefers `<main>`/`<article>`), truncate to 12k chars | http/https only; blocks localhost/.local/private/reserved IPs pre-fetch; browser UA; 25s timeout |
| `calculator(expression)` | Allowlisted charset (`0-9 + - * / ( ) . %`) then evaluated | No identifiers/other syntax can reach the evaluator; non-finite results rejected |
| `datetime_now()` | Host clock ISO UTC | — |

Orchestration is the model's native tool-calling (Qwythos advertises `tools` capability);
the server only enforces the round budget (6) and message plumbing. The built-in system
prompt is deliberately imperative — *"MUST use calculator for arithmetic, MUST search for
current facts… only skip tools for pure opinion/reasoning"* — because a softer prompt
produced mental math (wrong) in testing. Users can override it in Settings.

**Browsing note:** this is fetch-and-extract browsing (fast, headless, keyless), not a full
JS-rendering browser. If you later need JS-heavy pages, add a Playwright tool behind the
same `TOOL_IMPLS` interface — the loop and UI event contract don't change.

**Memory:** client-side sessions (`localStorage`, last 30 kept) + server-side window
compaction (~26 turns → system marker + last 20). No server database = nothing to leak or migrate.

## 5. Integration with your Kaggle Ollama

Your cell (unchanged) does: install → restore tunnel creds from `CF_TUNNEL_CREDS` secret →
`ollama serve` with `OLLAMA_HOST=0.0.0.0:11434`, `OLLAMA_CONTEXT_LENGTH=65536`,
`OLLAMA_KEEP_ALIVE=-1`, `OLLAMA_ORIGINS="*"`, `OLLAMA_NUM_PARALLEL=1` → `ollama pull`
Qwythos-9B BF16 → warm-up → `cloudflared tunnel run`. Verified live:
`GET https://your-ollama-host.example/api/tags` returns the model (8.95B, BF16, capabilities `tools, thinking, completion, vision`).

How the app connects — two modes (Settings → Connection mode):

1. **Agent server (default, recommended).** Browser → Express (`/api/agent`, `/api/health`, `/api/models`) → `OLLAMA_BASE` (default your tunnel hostname). Keeps the browser away from CORS/tool execution and gives you the tool loop.
2. **Direct.** Browser → Ollama `/api/chat` with `stream:true` (NDJSON parsed client-side). Works with purely static hosting thanks to `OLLAMA_ORIGINS="*"`; no server tools.

**Auth:** Ollama itself has no API-key auth, and your tunnel is currently **public to anyone
who resolves the hostname** — anyone can burn Kaggle GPU quota. Recommended, in order:
(a) Cloudflare Access (email OTP / service token) in front of the tunnel hostname;
(b) a token-checking reverse proxy. The app already supports this: paste a bearer token in
Settings → it's sent as `x-ollama-token` to the agent server, which forwards
`Authorization: Bearer …` to Ollama (or set `OLLAMA_TOKEN` env server-side). Don't commit
real secrets into the frontend bundle.

**Config (agent server env):** `PORT` (default `8789` — 8787/5173 were taken on this machine),
`OLLAMA_BASE`, `OLLAMA_MODEL`, `OLLAMA_CONTEXT_LENGTH=65536`, `MAX_TOOL_ROUNDS=6`,
`OLLAMA_TIMEOUT_MS=300000`. See `.env.example`.

## 6. Uncensored operation

There is **no content-filter layer anywhere in this stack** — no client-side refusal logic,
no proxy moderation, no injected safety system prompt. The only system prompt is the
built-in agent/workflow prompt (tool-use rules + direct tone), which the user can replace or
blank in Settings. Ollama serves whichever GGUF you pulled; response behaviour is a property
of those weights and your prompts/temperature, not of a provider API.

Operator responsibility sits with whoever runs the tunnel and issues prompts. The practical
risk to manage is exposure (§5): a public `OLLAMA_ORIGINS="*"` endpoint on a free Kaggle GPU
will be found and abused. Lock it down before sharing the hostname.

## 7. Deployment & testing

**Local dev**
```bash
npm install
npm run dev:server   # terminal 1 — agent server :8789
npm run dev          # terminal 2 — Vite :5173, proxies /api → :8789
# or: npm run dev:all
```

**Production (single process)** — Express serves the built UI + API on one port:
```bash
npm run build && npm start        # → http://localhost:8789
```

**Docker** — `Dockerfile` (multi-stage build → prune → run):
```bash
docker build -t unbound .
docker run -d --name unbound -p 8789:8789 -e OLLAMA_BASE=https://your-ollama-host.example --restart unless-stopped unbound
```

**Static-only** — host `dist/` anywhere, set mode to Direct in Settings (chat only, no server tools).

### Test checklist (all verified against the live endpoint during build)

- [x] `GET /api/health` → `ok:true`, model listed, real latency (~1.3–3.3s through tunnel)
- [x] `GET /api/models` → Qwythos-9B BF16, capabilities `tools/thinking/completion/vision`
- [x] Tools unit-level: calculator `(18453*1.19)/12 = 1829.9225`; `web_fetch https://example.com` extracts text; `web_search` via Bing
- [x] Agent SSE calculator round-trip → tool card → correct final answer (~18s)
- [x] Agent SSE search round-trip → junk first result → model re-queried → cited summary (~30s)
- [ ] Stop button mid-generation (UI) · session persistence across reload (UI) · direct-mode streaming (Settings → Test)
- [ ] Offline path: stop the Kaggle cell → error card + Retry banner → restart cell → recover
- [ ] Mobile viewport (375px): history drawer, composer, tool cards

### Troubleshooting

| Symptom | Likely cause → fix |
|---|---|
| `OLLAMA OFFLINE` pill | Kaggle cell asleep/stopped, or tunnel process died ("Re-run this cell") → wake notebook, Retry |
| `/api/agent` HTTP error in console | Agent server not running → `npm run dev:server` (port 8789) |
| Direct mode HTTP failure | URL wrong or `OLLAMA_ORIGINS` unset in Kaggle env → check Settings → Test connection |
| Search errors listing all providers | Provider bot-challenge from your server IP → the error text says which; model usually retries; consider a Brave/Tavily API key tool later |
| Very slow first token | Model cold-load on Kaggle (BF16 9B ≈ 18GB) → warm-up call in your cell; `OLLAMA_KEEP_ALIVE=-1` keeps it resident |

## File map

```
index.html                  fonts (Space Grotesk / JetBrains Mono / Inter), title
src/App.tsx                 two screens (landing <-> full-screen chatbot, hash-routed, AnimatePresence), settings + health polling
src/components/Navbar.tsx   fixed nav + live status pill
src/components/Hero.tsx     parallax hero, live terminal card, marquee, stats
src/components/ChatConsole.tsx  transcript, tool cards, thinking blocks, composer,
                                sessions sidebar/drawer, settings drawer
src/components/Sections.tsx architecture diagram, capabilities, motion/deploy, footer
src/components/Markdown.tsx GFM markdown renderer (links → new tab)
src/components/ui.tsx       Reveal, SectionHeading, CopyButton, CodeBlock
src/lib/agent.ts            settings persistence, /api/health|models, SSE runner, direct runner
src/lib/store.ts            session helpers, typewriter reveal, haptics
src/lib/types.ts            Message / Session / ToolCallRecord / AgentEvent contracts
src/index.css               Tailwind v4 theme tokens, markdown styles, keyframes
server/server.mjs           Express: /api/health, /api/models, SSE /api/agent loop, static dist
server/tools.mjs            web_search (Bing→DDG chain), web_fetch (SSRF-guarded), calculator, clock
Dockerfile / .env.example   deployment + config knobs
```
