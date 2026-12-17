# UNBOUND — uncensored agent on your Kaggle Ollama

Chat, web search, page fetching, calculation and reasoning — powered by your
self-hosted **Qwythos-9B (BF16)** on Kaggle via `your-ollama-host.example`,
with a motion-rich React UI (`motion/react`) and an Express SSE agent server
that runs the tool-calling loop.

## Quick start

```bash
npm install
npm run dev:all        # agent server :8789 + Vite UI :5173
# open http://localhost:5173
```

Production (one port, UI + API):

```bash
npm run build
npm start              # → http://localhost:8789
```

Docker:

```bash
docker build -t unbound .
docker run -d -p 8789:8789 -e OLLAMA_BASE=https://your-ollama-host.example unbound
```

## GitHub Pages + custom domain

Frontend deploys automatically via `.github/workflows/pages.yml` (build `dist`,
publish with Pages). Custom domain is `unbound.astatine.dpdns.org` (`public/CNAME`).

1. Repo **Settings → Pages**: Source = *GitHub Actions*; set Custom domain to
   `unbound.astatine.dpdns.org` and wait for the DNS check + HTTPS certificate.
2. DNS (Cloudflare, `astatine.dpdns.org` zone): `CNAME` name `unbound` →
   `astatine-22.github.io`, **Proxy OFF (grey cloud)**.
   Until DNS propagates, the site is at `https://astatine-22.github.io/UNBOUND/`.

Pages is static — Agent mode needs the Express server hosted somewhere. Point the
UI at it with the repo Actions variable `VITE_API_BASE` (Settings → Secrets and
variables → Actions → Variables), e.g. `https://api.astatine.dpdns.org` served by
`npm start` behind a Cloudflare Tunnel on an always-on machine, then re-run the
workflow. Without it, use **Direct** mode in Settings (paste your Ollama URL per
browser — never bake it into the build).

Clicking **Chatbot** (navbar or hero) opens a dedicated full-screen chatbot screen — `← Back to site` or `Esc` returns. The URL hash `#chatbot` deep-links straight to it.

## Try these prompts

- “Search the web for the latest Ollama release news, summarise the top 3 with links.”
- “Fetch https://example.com and tell me what it's about.”
- “Use the calculator: (18453 * 1.19) / 12, rounded to 2 decimals.”
- “Reason step by step: …” (thinking trace appears above the answer)

## Modes

- **Agent server (default):** browser → Express SSE (`/api/agent`) → Ollama tunnel. Full tools.
- **Direct:** browser → Ollama streaming chat. No server tools; works from static hosting.

Switch in the console's **Settings** drawer (model, temperature, token and system prompt live there too).

## ⚠ Lock down your tunnel

Your Kaggle cell exposes Ollama publicly (`OLLAMA_ORIGINS="*"`). Put Cloudflare
Access or a token gate in front of `your-ollama-host.example` before sharing it —
the Settings drawer can forward a bearer token for this.

Full breakdown: [ARCHITECTURE.md](./ARCHITECTURE.md) · config: [.env.example](./.env.example)
