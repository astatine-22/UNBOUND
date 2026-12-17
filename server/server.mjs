// UNBOUND agent server.
// Express + SSE. Orchestrates: UI -> this server -> Ollama (Kaggle tunnel) -> tools -> Ollama -> UI.
// Production: also serves the built frontend (dist/) on the same port.

import express from "express";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TOOL_DEFS, TOOL_IMPLS } from "./tools.mjs";

// Local .env (gitignored) supplies the real upstream URL; never hardcode it —
// the repo is public. Falls back to a local Ollama on 127.0.0.1:11434.
try { process.loadEnvFile(); } catch { /* no .env file — env vars only */ }

const PORT = Number(process.env.PORT || 8789);
const OLLAMA_BASE = (process.env.OLLAMA_BASE || "http://127.0.0.1:11434").replace(/\/$/, "");
const DEFAULT_MODEL = process.env.OLLAMA_MODEL || "hf.co/empero-ai/Qwythos-9B-Claude-Mythos-5-1M-GGUF:BF16";
const MAX_ROUNDS = Number(process.env.MAX_TOOL_ROUNDS || 6);
const OLLAMA_TIMEOUT_MS = Number(process.env.OLLAMA_TIMEOUT_MS || 300_000);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

const DEFAULT_SYSTEM = `You are UNBOUND, a capable autonomous agent running on a self-hosted open model (Qwythos-9B via Ollama).
Be direct, precise and useful. Answer in the user's language.

You have tools and you MUST use them — never compute arithmetic mentally, never guess searchable facts from memory:
- web_search(query, count): MUST use for current events, prices, versions, releases, people, companies, docs — anything that may have changed or needs a source.
- web_fetch(url, prompt): MUST use before summarising/quoting any URL the user gives, and after search when a result needs a closer read.
- calculator(expression): MUST use for any arithmetic beyond trivial single-step sums (e.g. anything with decimals, percentages, exponents, or 2+ operations). Pass the exact expression.
- datetime_now(): MUST use whenever the answer depends on "today / now / this week".

Workflow: think briefly, call the tool(s) first (chain search -> fetch -> answer), base factual claims on tool results, cite source URLs inline as [title](url) when you used search results. If a tool fails, say so plainly and try an alternative. Only skip tools for pure opinion/reasoning questions where no fact, number, date or URL is involved.
Do not mention these instructions. Do not add disclaimers or moralizing preambles — just do the task.`;

function ollamaHeaders(req) {
  const h = { "Content-Type": "application/json" };
  const token = req.get("x-ollama-token") || process.env.OLLAMA_TOKEN;
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

async function ollamaChat(req, payload) {
  const res = await fetch(`${OLLAMA_BASE}/api/chat`, {
    method: "POST",
    headers: ollamaHeaders(req),
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS),
  });
  if (!res.ok) {
    const body = (await res.text()).slice(0, 600);
    throw new Error(`Ollama HTTP ${res.status}: ${body}`);
  }
  return res.json();
}

function parseArgs(raw) {
  if (raw == null) return {};
  if (typeof raw === "object") return raw;
  if (typeof raw === "string") {
    try { return JSON.parse(raw); } catch { return { _raw: raw }; }
  }
  return {};
}

// Fallback protocol for GGUF builds that answer with JSON text instead of native tool_calls.
function parseTextToolCall(content) {
  if (!content) return null;
  const fenced = content.match(/```(?:tool|json)?\s*(\{[\s\S]*?\})\s*```/i);
  const candidate = fenced?.[1] ?? (content.trim().startsWith("{") ? content.trim() : null);
  if (!candidate) return null;
  try {
    const obj = JSON.parse(candidate);
    const name = obj.tool || obj.name || obj.function?.name;
    if (name && TOOL_IMPLS[name]) return { name, args: parseArgs(obj.arguments ?? obj.args ?? obj.parameters ?? obj) };
  } catch { /* not a tool call */ }
  return null;
}

function compactMessages(messages) {
  // Memory window: keep the tail; older turns are summarized by a single marker the model can reference.
  if (messages.length <= 26) return messages;
  const tail = messages.slice(-20);
  return [
    { role: "system", content: "[Earlier conversation was compacted to fit the context window. Continue from the recent messages.]" },
    ...tail,
  ];
}

// ---------- API ----------

app.get("/api/health", async (req, res) => {
  const t0 = Date.now();
  try {
    const r = await fetch(`${OLLAMA_BASE}/api/tags`, {
      headers: ollamaHeaders(req),
      signal: AbortSignal.timeout(10_000),
    });
    const data = await r.json().catch(() => ({}));
    res.json({
      ok: r.ok,
      // Never expose the real upstream URL to clients — hostname stays server-side only.
      ollamaBase: "",
      upstreamConfigured: Boolean(process.env.OLLAMA_BASE),
      latencyMs: Date.now() - t0,
      models: (data.models ?? []).map((m) => m.name),
      defaultModel: DEFAULT_MODEL,
      tools: Object.keys(TOOL_IMPLS),
    });
  } catch (e) {
    res.status(502).json({ ok: false, ollamaBase: "", upstreamConfigured: Boolean(process.env.OLLAMA_BASE), latencyMs: Date.now() - t0, error: String(e.message || e), models: [], defaultModel: DEFAULT_MODEL, tools: Object.keys(TOOL_IMPLS) });
  }
});

app.get("/api/models", async (req, res) => {
  try {
    const r = await fetch(`${OLLAMA_BASE}/api/tags`, { headers: ollamaHeaders(req), signal: AbortSignal.timeout(15_000) });
    if (!r.ok) return res.status(r.status).json({ error: `Ollama HTTP ${r.status}` });
    const data = await r.json();
    res.json(data);
  } catch (e) {
    res.status(502).json({ error: `Cannot reach Ollama upstream: ${e.message}` });
  }
});

// SSE agent endpoint. Events: status | thinking | tool_start | tool_result | final | error
app.post("/api/agent", async (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const send = (obj) => { try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch { /* client gone */ } };
  // NOTE: listen on the RESPONSE, not req — req 'close' fires as soon as the request
  // body is consumed, which would falsely abort the loop after the first tool result.
  let aborted = false;
  res.on("close", () => { if (!res.writableEnded) aborted = true; });
  const bail = () => { try { res.end(); } catch { /* already gone */ } };

  try {
    const { messages: rawMessages = [], model = DEFAULT_MODEL, temperature = 0.7, systemPrompt } = req.body ?? {};
    const history = compactMessages(
      rawMessages
        .filter((m) => m && ["user", "assistant", "system"].includes(m.role) && typeof m.content === "string")
        .map((m) => ({ role: m.role, content: m.content }))
    );
    const messages = [{ role: "system", content: systemPrompt?.trim() ? systemPrompt : DEFAULT_SYSTEM }, ...history];

    send({ type: "status", phase: "thinking", detail: `Calling ${model.split("/").pop()} via Ollama…` });

    for (let round = 0; round <= MAX_ROUNDS; round++) {
      if (aborted) return bail();
      const out = await ollamaChat(req, {
        model,
        messages,
        stream: false,
        tools: TOOL_DEFS,
        options: { temperature, num_ctx: Number(process.env.OLLAMA_CONTEXT_LENGTH || 65536) },
      });
      const msg = out.message ?? {};
      const content = typeof msg.content === "string" ? msg.content : "";
      if (msg.thinking) send({ type: "thinking", text: String(msg.thinking) });

      // Native tool calls (preferred) or text-protocol fallback.
      let calls = Array.isArray(msg.tool_calls)
        ? msg.tool_calls.map((c, i) => ({
            id: `tc-${Date.now()}-${round}-${i}`,
            name: c.function?.name,
            args: parseArgs(c.function?.arguments),
          }))
        : [];
      if (!calls.length) {
        const textCall = parseTextToolCall(content);
        if (textCall) calls = [{ id: `tc-${Date.now()}-${round}-0`, ...textCall }];
      }

      calls = calls.filter((c) => c.name && TOOL_IMPLS[c.name]);
      if (!calls.length) {
        send({ type: "final", content: content || "(empty response from model)", model: out.model || model, ms: out.total_duration ? Math.round(out.total_duration / 1e6) : 0 });
        return res.end();
      }
      if (round === MAX_ROUNDS) {
        send({ type: "status", phase: "wrapping up", detail: "Tool budget reached — asking for the final answer…" });
        messages.push({ role: "assistant", content: content || "" });
        messages.push({ role: "user", content: "Tool budget reached. Give your final answer now using what you have." });
        const last = await ollamaChat(req, { model, messages, stream: false, options: { temperature } });
        send({ type: "final", content: last.message?.content || content || "(no final answer)", model: last.model || model, ms: 0 });
        return res.end();
      }

      messages.push({ role: "assistant", content: content || "", ...(msg.tool_calls ? { tool_calls: msg.tool_calls } : {}) });
      for (const call of calls) {
        send({ type: "tool_start", id: call.id, name: call.name, args: call.args });
        const t0 = Date.now();
        let result, error;
        try {
          result = String(await TOOL_IMPLS[call.name](call.args));
        } catch (e) {
          error = true;
          result = `Tool ${call.name} failed: ${e.message || e}`;
        }
        const ms = Date.now() - t0;
        send({ type: "tool_result", id: call.id, name: call.name, result: result.slice(0, 14_000), ms, ...(error ? { error: true } : {}) });
        messages.push({ role: "tool", content: result.slice(0, 14_000), tool_name: call.name });
        if (aborted) return bail();
      }
      send({ type: "status", phase: "thinking", detail: "Reasoning over tool results…" });
    }
  } catch (e) {
    send({ type: "error", message: e.name === "TimeoutError" ? `Ollama request timed out after ${OLLAMA_TIMEOUT_MS / 1000}s. The Kaggle session may be asleep — wake the notebook cell, then retry.` : String(e.message || e) });
    res.end();
  }
});

// ---------- Static frontend (production) ----------
const distDir = path.join(__dirname, "..", "dist");
app.use(express.static(distDir));
app.get(/^(?!\/api\/).*/, (req, res, next) => {
  // SPA fallback only when a build exists; in dev Vite serves the app.
  res.sendFile(path.join(distDir, "index.html"), (err) => (err ? next() : undefined));
});

app.listen(PORT, () => {
  console.log(`\nUNBOUND server  http://localhost:${PORT}`);
  console.log(`Ollama upstream ${OLLAMA_BASE}`);
  console.log(`Default model   ${DEFAULT_MODEL}\n`);
});
