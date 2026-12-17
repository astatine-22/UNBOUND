import { motion } from "motion/react";
import {
  ArrowRight, BrainCircuit, Calculator, Check, Clock, Cloud, Globe, Lock,
  MonitorSmartphone, Play, Search, Server, ShieldOff, Smartphone, TerminalSquare, Zap,
} from "lucide-react";
import type { ReactNode } from "react";
import { CodeBlock, Reveal, SectionHeading } from "./ui";

function tryPrompt(text: string) {
  window.dispatchEvent(new CustomEvent("unbound:prompt", { detail: text }));
}

/* ---------------- Architecture ---------------- */

function FlowBox({ icon, title, sub, accent = false }: { icon: ReactNode; title: string; sub: string; accent?: boolean }) {
  return (
    <motion.div
      whileHover={{ y: -4 }}
      transition={{ type: "spring", stiffness: 300, damping: 22 }}
      className={`rounded-2xl border p-4 flex-1 min-w-[180px] ${accent ? "border-lime/50 bg-lime/5" : "border-line bg-panel"}`}
    >
      <span className={`inline-grid place-items-center size-9 rounded-xl ${accent ? "bg-lime text-black" : "bg-panel2 text-lime"}`}>{icon}</span>
      <p className="font-semibold text-white text-sm mt-3">{title}</p>
      <p className="font-mono text-[11px] text-faint mt-1 leading-relaxed">{sub}</p>
    </motion.div>
  );
}

function FlowArrow({ label }: { label: string }) {
  return (
    <div className="flex md:flex-col items-center justify-center gap-1 shrink-0 px-1 py-1">
      <motion.span animate={{ x: [0, 5, 0] }} transition={{ repeat: Infinity, duration: 1.6, ease: "easeInOut" }} className="text-lime rotate-90 md:rotate-0">
        <ArrowRight size={17} />
      </motion.span>
      <span className="font-mono text-[9px] tracking-wide text-faint whitespace-nowrap">{label}</span>
    </div>
  );
}

export function Architecture() {
  return (
    <section id="architecture" className="border-t border-line bg-[#080908] scroll-mt-16">
      <div className="mx-auto max-w-7xl px-4 md:px-6 py-20 md:py-28">
        <SectionHeading
          kicker="02 · Architecture"
          title={<>Browser → server → <span className="text-lime">your GPU</span></>}
          sub="Three layers. The UI never talks to tools directly in proxy mode — the agent server runs the reason→act→observe loop against Ollama's native tool-calling API and streams every step to the browser over SSE."
        />

        <Reveal delay={0.1} className="mt-12">
          <div className="rounded-3xl border border-line bg-panel/60 p-5 md:p-7">
            <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2">
              <FlowBox icon={<TerminalSquare size={18} />} title="Browser UI" sub="Vite + React + motion/react · Tailwind · sessions in localStorage" />
              <FlowArrow label="SSE · POST /api/agent" />
              <FlowBox icon={<Server size={18} />} title="Agent server" sub="Express :8789 · tool loop · SSRF-guarded fetch · memory compaction" accent />
              <FlowArrow label="HTTPS · /api/chat + tools[]" />
              <FlowBox icon={<Cloud size={18} />} title="Cloudflare Tunnel" sub="your-ollama-host.example → localhost:11434 on Kaggle" />
              <FlowArrow label="localhost" />
              <FlowBox icon={<Zap size={18} />} title="Ollama · Kaggle" sub="Qwythos-9B BF16 · num_ctx 65536 · KEEP_ALIVE=-1 · ORIGINS=*" accent />
            </div>

            <div className="mt-6 grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                { icon: Search, name: "web_search", desc: "Bing first, DuckDuckGo fallbacks — no API key. Titles + URLs + snippets." },
                { icon: Globe, name: "web_fetch", desc: "Readable-text extraction, <main>/<article> preferred, private-IP blocked." },
                { icon: Calculator, name: "calculator", desc: "Allowlisted arithmetic only — numbers + - * / ( ) %." },
                { icon: Clock, name: "datetime_now", desc: "Host-clock UTC time for the model to reason over." },
              ].map(({ icon: Icon, name, desc }, i) => (
                <motion.div
                  key={name}
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: i * 0.08, duration: 0.5 }}
                  className="rounded-2xl border border-dashed border-line bg-[#0a0b0a] p-4"
                >
                  <Icon size={17} className="text-lime" />
                  <p className="font-mono text-xs text-white mt-2.5">{name}</p>
                  <p className="text-xs text-faint mt-1 leading-relaxed">{desc}</p>
                </motion.div>
              ))}
            </div>
            <p className="font-mono text-[10.5px] text-faint mt-4 text-center">
              tools execute on the agent server, results return as <span className="text-mute">role:"tool"</span> messages — the model never touches the network itself
            </p>
          </div>
        </Reveal>

        <div className="grid lg:grid-cols-2 gap-6 mt-8">
          <Reveal delay={0.05}>
            <div className="rounded-3xl border border-line bg-panel p-6 md:p-7 h-full">
              <h3 className="font-display text-xl font-bold text-white">The agent loop, step by step</h3>
              <ol className="mt-5 space-y-4">
                {[
                  ["1", "You send a message", "UI appends it to the session and opens one SSE stream to POST /api/agent."],
                  ["2", "Server calls Ollama", "/api/chat with your history, system prompt, tool schemas and num_ctx — through the tunnel to Kaggle."],
                  ["3", "Model decides", "Qwythos emits native tool_calls (it advertises tools+thinking). A text-JSON fallback covers GGUF builds that answer with ```tool blocks."],
                  ["4", "Tools run server-side", "Search/fetch/calc execute, results stream back to the UI as animated tool cards, then feed the next model round. Max 6 rounds, then a forced final answer."],
                  ["5", "Answer streams home", "Final content arrives as one SSE event; the UI reveals it with a typewriter pass. Sessions persist in localStorage."],
                ].map(([n, t, d]) => (
                  <li key={n} className="flex gap-3.5">
                    <span className="grid place-items-center size-7 shrink-0 rounded-full border border-lime/40 bg-lime/10 font-mono text-xs text-lime">{n}</span>
                    <div>
                      <p className="text-sm font-medium text-white">{t}</p>
                      <p className="text-xs text-faint leading-relaxed mt-0.5">{d}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </Reveal>

          <Reveal delay={0.12}>
            <div className="space-y-6 h-full flex flex-col">
              <CodeBlock
                title="server → ollama (tools schema)"
                code={`POST https://your-ollama-host.example/api/chat
{
  "model": "hf.co/empero-ai/Qwythos-9B-...:BF16",
  "messages": [{ "role": "user", "content": "..." }],
  "stream": false,
  "tools": [{
    "type": "function",
    "function": {
      "name": "web_search",
      "parameters": {
        "type": "object",
        "properties": { "query": { "type": "string" } },
        "required": ["query"]
      }
    }
  }],
  "options": { "temperature": 0.7, "num_ctx": 65536 }
}
// tool results return as { role: "tool", content: "..." }`}
              />
              <CodeBlock
                title="kaggle host env (your cell)"
                code={`OLLAMA_HOST=0.0.0.0:11434
OLLAMA_CONTEXT_LENGTH=65536
OLLAMA_KEEP_ALIVE=-1
OLLAMA_ORIGINS="*"
OLLAMA_NUM_PARALLEL=1
# ollama serve  +  cloudflared tunnel run <TUNNEL_ID>`}
              />
              <div className="rounded-3xl border border-line bg-panel p-6 flex-1">
                <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
                  <ShieldOff size={18} className="text-lime" /> Uncensored operation
                </h3>
                <ul className="mt-4 space-y-2.5 text-sm text-mute leading-relaxed">
                  {[
                    "No content-filter layer exists in this stack — nothing between your prompt and your self-hosted weights except your own system prompt (editable in Settings, or blank for the built-in agent prompt).",
                    "Ollama serves the GGUF you pulled; it does not inject provider-side refusals. Behaviour is a property of the model you chose.",
                    "The operator responsibility sits with whoever runs the tunnel and sends prompts. Keep the endpoint private (below) — anyone who can reach it can burn your Kaggle GPU quota.",
                  ].map((t) => (
                    <li key={t.slice(0, 24)} className="flex gap-2.5"><Check size={15} className="text-lime shrink-0 mt-0.5" />{t}</li>
                  ))}
                </ul>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* ---------------- Capabilities ---------------- */

const CAPS = [
  {
    icon: Search, name: "web_search", title: "Search the live web",
    desc: "Bing under the hood with DuckDuckGo fallbacks — no API key, no quota. The agent decides when fresh facts are needed and cites source URLs in its answer.",
    example: "Search the web for the latest Ollama releases, then summarise the top 3 changes with links.",
  },
  {
    icon: Globe, name: "web_fetch", title: "Browse & read pages",
    desc: "Fetches a URL, extracts readable text (main/article first), and hands it to the model. Private/reserved IPs and localhost targets are refused server-side.",
    example: "Fetch https://ollama.com/blog and list what changed, in your own words.",
  },
  {
    icon: BrainCircuit, name: "thinking + reasoning", title: "Visible reasoning traces",
    desc: "Qwythos advertises a thinking capability. When Ollama returns message.thinking it renders as a collapsible trace above each answer — expand to audit the chain.",
    example: "Reason step by step: compare REST SSE vs WebSockets vs polling for streaming LLM tokens. Recommend one.",
  },
  {
    icon: Calculator, name: "calculator", title: "Reliable arithmetic",
    desc: "Any non-trivial math is routed to a sanitised evaluator instead of mental arithmetic — numbers and + - * / ( ) % only, nothing else can execute.",
    example: "Use the calculator: (18453 * 1.19) / 12 rounded to 2 decimals.",
  },
  {
    icon: Clock, name: "datetime_now", title: "Knows what time it is",
    desc: "Grounds relative dates (\"today\", \"next week\") in the host clock instead of the model's training cutoff.",
    example: "What is the current date and time on the agent server right now?",
  },
  {
    icon: MonitorSmartphone, name: "memory", title: "Session memory",
    desc: "Conversations persist in localStorage; the server compacts histories longer than ~26 turns into a windowed tail. New session = clean slate, one tap away.",
    example: "Remember this: my favourite colour is lime. …what did I just tell you?",
  },
];

export function Capabilities() {
  return (
    <section id="capabilities" className="border-t border-line scroll-mt-16">
      <div className="mx-auto max-w-7xl px-4 md:px-6 py-20 md:py-28">
        <SectionHeading
          kicker="03 · Capabilities"
          title={<>Six tools. <span className="text-lime">Zero babysitting.</span></>}
          sub="Every card below has a live example — hit Try it and the prompt lands in the chatbot composer, ready to send."
        />
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4 mt-12">
          {CAPS.map(({ icon: Icon, name, title, desc, example }, i) => (
            <Reveal key={name} delay={(i % 3) * 0.08}>
              <motion.div
                whileHover={{ y: -5 }}
                transition={{ type: "spring", stiffness: 300, damping: 24 }}
                className="group rounded-3xl border border-line bg-panel p-6 h-full flex flex-col hover:border-lime/40 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <span className="grid place-items-center size-11 rounded-2xl bg-lime/10 text-lime group-hover:scale-110 group-hover:bg-lime group-hover:text-black transition-all">
                    <Icon size={20} />
                  </span>
                  <span className="font-mono text-[11px] text-faint border border-line rounded-full px-2.5 py-1">{name}</span>
                </div>
                <h3 className="font-display text-lg font-bold text-white mt-5">{title}</h3>
                <p className="text-sm text-mute leading-relaxed mt-2 flex-1">{desc}</p>
                <p className="font-mono text-[11px] leading-relaxed text-faint border-l-2 border-lime/40 pl-3 mt-4">“{example}”</p>
                <motion.button
                  whileTap={{ scale: 0.95 }}
                  onClick={() => tryPrompt(example)}
                  className="mt-5 inline-flex items-center gap-2 self-start rounded-full border border-lime/40 text-lime px-4 py-2 font-mono text-[11px] tracking-wide hover:bg-lime hover:text-black transition-colors cursor-pointer"
                >
                  <Play size={12} fill="currentColor" /> TRY IT IN THE CHATBOT
                </motion.button>
              </motion.div>
            </Reveal>
          ))}
        </div>

        <Reveal delay={0.1} className="mt-6">
          <div className="rounded-3xl border border-amberx/35 bg-amberx/5 p-6 md:p-7 flex flex-col md:flex-row gap-4 md:items-center">
            <span className="grid place-items-center size-12 rounded-2xl bg-amberx/15 text-amberx shrink-0"><Lock size={22} /></span>
            <div className="flex-1">
              <h3 className="font-display font-bold text-white">Your tunnel is public right now — lock it down</h3>
              <p className="text-sm text-mute leading-relaxed mt-1.5">
                Your Kaggle cell sets <span className="font-mono text-ink">OLLAMA_ORIGINS="*"</span> and the tunnel hostname is openly resolvable: anyone can call your model and burn GPU quota.
                Put <span className="text-ink">Cloudflare Access</span> (email/OTP or a service token) in front of <span className="font-mono text-ink">your-ollama-host.example</span>, or a simple token-checking reverse proxy.
                The Settings drawer already supports forwarding a bearer token for exactly this.
              </p>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------------- Motion + Deploy ---------------- */

export function MotionDeploy() {
  return (
    <section id="deploy" className="border-t border-line bg-[#080908] scroll-mt-16">
      <div className="mx-auto max-w-7xl px-4 md:px-6 py-20 md:py-28">
        <SectionHeading
          kicker="04 · Motion & deployment"
          title={<>Feels alive. <span className="text-lime">Ships anywhere.</span></>}
          sub="Motion (motion/react) is structural, not decorative: springs drive tool cards, drawers, tabs and streaming reveals; layout animations keep the transcript stable while tokens land. prefers-reduced-motion is honoured throughout."
        />

        <div className="grid lg:grid-cols-3 gap-4 mt-12">
          {[
            {
              icon: Zap, title: "Physics, not easings on rails",
              items: ["spring tool-cards + drawers (stiffness ~300, damping ~30)", 'layoutId pill for mode selection, layout-position transcript rows', "useScroll parallax orbs + pointer-parallax terminal card (useSpring)", "whileTap / whileHover micro-interactions + navigator.vibrate haptics on send, tool start, completion"],
            },
            {
              icon: Smartphone, title: "Responsive by construction",
              items: ["desktop: session sidebar + wide transcript", "mobile: history becomes a spring drawer, composer stays thumb-reachable", "touch targets ≥44px on send/stop/settings", "auto-growing composer capped at 170px, stick-to-bottom scroll with a “Latest” jump pill"],
            },
            {
              icon: Server, title: "Progress you can see",
              items: ["live phase line: thinking → using tool → reasoning → final", "elapsed timer + per-tool ms timings", "NDJSON/SSE streaming in both modes", "offline banner with Retry when the tunnel drops, error cards inline (never a blank screen)"],
            },
          ].map(({ icon: Icon, title, items }, i) => (
            <Reveal key={title} delay={i * 0.08}>
              <div className="rounded-3xl border border-line bg-panel p-6 h-full">
                <span className="inline-grid place-items-center size-11 rounded-2xl bg-lime/10 text-lime"><Icon size={20} /></span>
                <h3 className="font-display text-lg font-bold text-white mt-5">{title}</h3>
                <ul className="mt-4 space-y-2.5">
                  {items.map((t) => (
                    <li key={t.slice(0, 28)} className="flex gap-2.5 text-[13px] text-mute leading-relaxed"><Check size={15} className="text-lime shrink-0 mt-0.5" />{t}</li>
                  ))}
                </ul>
              </div>
            </Reveal>
          ))}
        </div>

        <div className="grid lg:grid-cols-2 gap-6 mt-8">
          <Reveal>
            <div className="space-y-5">
              <CodeBlock
                title="local dev — frontend + agent server"
                code={`npm install            # deps: react, motion, express, tailwind v4
npm run dev:server     # terminal 1 → http://localhost:8789
npm run dev            # terminal 2 → http://localhost:5173 (proxies /api)
# or both at once:
npm run dev:all`}
              />
              <CodeBlock
                title="production — one port serves UI + API"
                code={`npm run build          # tsc + vite build → dist/
npm start              # express serves dist/ and /api on :8789

# env knobs
PORT=8789
OLLAMA_BASE=https://your-ollama-host.example
OLLAMA_MODEL=hf.co/empero-ai/Qwythos-9B-Claude-Mythos-5-1M-GGUF:BF16
OLLAMA_CONTEXT_LENGTH=65536
MAX_TOOL_ROUNDS=6`}
              />
              <CodeBlock
                title="docker"
                code={`docker build -t unbound .
docker run -d --name unbound -p 8789:8789 \\
  -e OLLAMA_BASE=https://your-ollama-host.example \\
  --restart unless-stopped unbound
# → http://<host>:8789`}
              />
            </div>
          </Reveal>

          <Reveal delay={0.1}>
            <div className="rounded-3xl border border-line bg-panel p-6 md:p-7 h-full">
              <h3 className="font-display text-xl font-bold text-white">End-to-end test checklist</h3>
              <ul className="mt-5 space-y-3">
                {[
                  ["Health", "curl localhost:8789/api/health → ok:true with your model listed and a latency."],
                  ["Models", "curl localhost:8789/api/models — or open Settings → Test connection."],
                  ["Tool loop", "In the chatbot: “Search the web for today's Ollama news…” — watch the web_search card run, then the answer cite sources."],
                  ["Fetch", "“Fetch https://example.com…” — web_fetch card returns page text."],
                  ["Stop button", "Send a long reasoning prompt, hit ■ mid-flight — partial answer is kept and marked stopped."],
                  ["Offline path", "Kill the Kaggle cell, send a message → inline error card + Retry banner; restart the cell, Retry recovers."],
                  ["Memory", "Reload the page — sessions survive (localStorage). New session starts clean."],
                  ["Direct mode", "Settings → Direct Ollama → Test connection ✓, then chat (no tools, streaming tokens)."],
                  ["Mobile", "DevTools device toolbar: history drawer, composer and tool cards stay usable at 375px."],
                ].map(([t, d]) => (
                  <li key={t} className="flex gap-3 text-sm">
                    <span className="grid place-items-center size-6 shrink-0 rounded-md bg-lime/10 text-lime mt-0.5"><Check size={13} /></span>
                    <span><span className="font-medium text-white">{t}.</span> <span className="text-mute">{d}</span></span>
                  </li>
                ))}
              </ul>
              <p className="font-mono text-[11px] leading-relaxed text-faint mt-6 border-t border-line pt-4">
                Full breakdown (diagrams, API contracts, Kaggle cell notes, troubleshooting) lives in{" "}
                <span className="text-lime">ARCHITECTURE.md</span> in the repo root.
              </p>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto max-w-7xl px-4 md:px-6 py-10 flex flex-col md:flex-row items-start md:items-center gap-5">
        <div className="flex items-center gap-2.5">
          <span className="grid place-items-center size-8 rounded-lg bg-lime text-black"><Zap size={16} strokeWidth={2.6} /></span>
          <div>
            <p className="font-display font-bold text-white leading-none">UNBOUND<span className="text-lime">.</span></p>
            <p className="font-mono text-[9px] tracking-[0.22em] uppercase text-faint mt-1">uncensored agent · self-hosted</p>
          </div>
        </div>
        <p className="font-mono text-[11px] text-faint md:ml-auto leading-relaxed">
          your-ollama-host.example · Qwythos-9B BF16 · motion/react · express SSE · duckduckgo lite
        </p>
        <a href="#top" className="inline-flex items-center gap-1.5 font-mono text-[11px] text-lime hover:underline">
          Back to top <ArrowRight size={12} className="-rotate-90" />
        </a>
      </div>
    </footer>
  );
}
