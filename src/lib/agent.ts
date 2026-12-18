import type { AgentEvent, AgentSettings, Message, OllamaModel } from "./types";

export const DEFAULT_MODEL = "hf.co/empero-ai/Qwythos-9B-Claude-Mythos-5-1M-GGUF:BF16";
// Direct-mode default. Set VITE_OLLAMA_DIRECT_URL in a *private* local .env/build
// only — VITE_* values are baked into the JS bundle, so never put a real tunnel
// hostname in a public build. Default mode is the agent-server proxy anyway.
export const DEFAULT_DIRECT_URL =
  (import.meta.env.VITE_OLLAMA_DIRECT_URL as string | undefined) || "http://127.0.0.1:11434";

// Static-hosting builds (GitHub Pages) bake VITE_OLLAMA_DIRECT_URL pointing at
// the public proxy Worker and have no agent server — default those to Direct
// mode so the deployed site works out of the box. Local builds keep Proxy.
const API_BASE_EARLY = ((import.meta.env.VITE_API_BASE as string | undefined) || "").replace(/\/$/, "");
const STATIC_DIRECT_DEFAULT = !API_BASE_EARLY && Boolean(import.meta.env.VITE_OLLAMA_DIRECT_URL);

export const DEFAULT_SETTINGS: AgentSettings = {
  endpoint: "/api (agent server proxy)",
  mode: STATIC_DIRECT_DEFAULT ? "direct" : "proxy",
  directUrl: DEFAULT_DIRECT_URL,
  model: DEFAULT_MODEL,
  temperature: 0.7,
  systemPrompt: "",
  token: "",
};

// Agent-server base. Empty = same origin (local Express / `npm start`).
// Set VITE_API_BASE at build time (e.g. your api subdomain on static hosting
// like GitHub Pages) to point the UI at a remotely hosted agent server.
// Never put the Ollama upstream URL here — that stays server-side in .env.
const API_BASE = ((import.meta.env.VITE_API_BASE as string | undefined) || "").replace(/\/$/, "");

const SETTINGS_KEY = "unbound-settings-v1";
export function loadSettings(): AgentSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const saved = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } as AgentSettings;
      // Static-hosting migration: visitors who opened the Pages build before
      // the Direct default existed have Proxy mode (and possibly the old
      // localhost direct URL) persisted here, which would override the new
      // default forever. On a static build there is no agent server, so
      // Proxy can only 404 — migrate those stale saves to Direct/Worker.
      if (STATIC_DIRECT_DEFAULT) {
        if (saved.mode === "proxy") saved.mode = "direct";
        if (!saved.directUrl || /(^|\/\/)(127\.0\.0\.1|localhost)([:/]|$)/.test(saved.directUrl)) {
          saved.directUrl = DEFAULT_DIRECT_URL;
        }
      }
      return saved;
    }
  } catch { /* ignore */ }
  return { ...DEFAULT_SETTINGS };
}
export function saveSettings(s: AgentSettings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

export interface Health {
  ok: boolean;
  ollamaBase: string;
  upstreamConfigured?: boolean;
  latencyMs: number;
  models: string[];
  defaultModel: string;
  error?: string;
}

export async function fetchHealth(signal?: AbortSignal, base: string = API_BASE): Promise<Health> {
  const r = await fetch(`${base.replace(/\/$/, "")}/api/health`, { signal });
  return r.json();
}

/** Health via the direct base (proxy Worker exposes /api/health too). */
export async function fetchDirectHealth(settings: AgentSettings): Promise<Health> {
  const base = settings.directUrl.replace(/\/$/, "");
  const started = Date.now();
  try {
    const r = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return (await r.json()) as Health;
  } catch (e) {
    return {
      ok: false, ollamaBase: base, upstreamConfigured: true,
      latencyMs: Date.now() - started, models: [], defaultModel: settings.model,
      error: `direct endpoint unreachable: ${String((e as Error)?.message || e)}`,
    };
  }
}

export async function fetchModels(base: string = API_BASE): Promise<OllamaModel[]> {
  const r = await fetch(`${base.replace(/\/$/, "")}/api/models`);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const data = await r.json();
  return (data.models ?? []).map((m: Record<string, unknown>) => ({
    name: String(m.name),
    size: typeof m.size === "number" ? m.size : undefined,
    parameter_size: (m.details as Record<string, unknown> | undefined)?.parameter_size as string | undefined,
    quantization_level: (m.details as Record<string, unknown> | undefined)?.quantization_level as string | undefined,
    context_length: (m.details as Record<string, unknown> | undefined)?.context_length as number | undefined,
    capabilities: (m.capabilities as string[] | undefined) ?? [],
  }));
}

function historyForModel(messages: Message[]) {
  return messages
    .filter((m) => !m.error && (m.role === "user" || m.role === "assistant"))
    .map((m) => ({ role: m.role, content: m.content }));
}

/** Full agent loop via the SSE server: model <-> tools <-> model. */
export async function runAgent(
  settings: AgentSettings,
  messages: Message[],
  onEvent: (e: AgentEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (settings.token.trim()) headers["x-ollama-token"] = settings.token.trim();
  const res = await fetch(`${API_BASE}/api/agent`, {
    method: "POST",
    headers,
    signal,
    body: JSON.stringify({
      messages: historyForModel(messages),
      model: settings.model,
      temperature: settings.temperature,
      systemPrompt: settings.systemPrompt || undefined,
    }),
  });
  if (!res.ok || !res.body) throw new Error(`Agent server HTTP ${res.status}. Is \`npm run dev:server\` running?`);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf("\n\n")) >= 0) {
      const chunk = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 2);
      if (!chunk.startsWith("data:")) continue;
      try { onEvent(JSON.parse(chunk.slice(5).trim()) as AgentEvent); } catch { /* partial */ }
    }
  }
}

/** Direct browser -> Ollama streaming chat (fallback when only static hosting is available). No server tools. */
export async function runDirect(
  settings: AgentSettings,
  messages: Message[],
  onEvent: (e: AgentEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const base = settings.directUrl.replace(/\/$/, "");
  const sys = settings.systemPrompt.trim()
    ? [{ role: "system", content: settings.systemPrompt }]
    : [];
  const res = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      model: settings.model,
      messages: [...sys, ...historyForModel(messages)],
      stream: true,
      options: { temperature: settings.temperature, num_ctx: 65536 },
    }),
  });
  if (!res.ok || !res.body) throw new Error(`Direct Ollama HTTP ${res.status} at ${base}. Check the URL and that OLLAMA_ORIGINS=* is set in Kaggle.`);
  onEvent({ type: "status", phase: "thinking", detail: `Streaming from ${base}…` });
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let content = "";
  let thinking = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const j = JSON.parse(line);
        const piece = j.message?.content ?? "";
        const think = j.message?.thinking ?? "";
        if (piece) content += piece;
        if (think) { thinking += think; onEvent({ type: "thinking", text: thinking }); }
        if (j.done) onEvent({ type: "final", content, model: j.model ?? settings.model, ms: j.total_duration ? Math.round(j.total_duration / 1e6) : 0 });
      } catch { /* skip partial */ }
    }
  }
  if (!content) onEvent({ type: "error", message: "Empty response from Ollama (direct mode)." });
}
