import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle, ArrowDown, Bot, BrainCircuit, Calculator, Check, ChevronDown, Clock, Copy,
  Eraser, FileText, Globe, History, Loader2, Maximize, Minimize, Plus, RefreshCw,
  RotateCcw, Search, Send, SlidersHorizontal, Sparkles, Square, Trash2, Wrench, X, Zap,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  DEFAULT_SETTINGS, fetchHealth, runAgent, runDirect,
  type Health,
} from "../lib/agent";
import { msgId, newSession, useReveal, vibrate } from "../lib/store";
import type { AgentEvent, AgentSettings, Message, OllamaModel, Session, ToolCallRecord } from "../lib/types";
import Markdown from "./Markdown";
import { Reveal } from "./ui";

const LS_KEY = "unbound-sessions-v1";
const ease = [0.22, 1, 0.36, 1] as const;

function loadSessions(): Session[] {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Session[];
      if (Array.isArray(p) && p.length) return p;
    }
  } catch { /* ignore */ }
  return [newSession()];
}

const TOOL_ICONS: Record<string, typeof Search> = {
  web_search: Search,
  web_fetch: Globe,
  fetch_url: Globe,
  calculator: Calculator,
  datetime_now: Clock,
};

const SUGGESTIONS = [
  {
    icon: Search, title: "Search the web",
    prompt: "Search the web for the latest developments in local / self-hosted AI agents, then summarise the top 3 findings with source links.",
  },
  {
    icon: Globe, title: "Fetch & read a page",
    prompt: "Fetch https://example.com and tell me what that page is about in 3 bullet points.",
  },
  {
    icon: Calculator, title: "Use the calculator",
    prompt: "Use the calculator tool: compute (18453 * 1.19) / 12, rounded to 2 decimal places. Show the expression you used.",
  },
  {
    icon: Clock, title: "Server clock",
    prompt: "What is the current date and time on the machine running the agent server?",
  },
  {
    icon: BrainCircuit, title: "Reason it out",
    prompt: "Reason step by step: a Kaggle GPU session dies every 12 hours and my Cloudflare tunnel drops with it. Design a resilient setup so the agent recovers automatically. Compare 3 approaches.",
  },
  {
    icon: FileText, title: "Research a URL",
    prompt: "Search for the Ollama API chat endpoint documentation, fetch the official docs page, and give me a concise cheat-sheet of /api/chat including the tools parameter.",
  },
];

/* ---------------- tool + message bits ---------------- */

function ToolCard({ tool, defaultOpen = false }: { tool: ToolCallRecord; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const Icon = TOOL_ICONS[tool.name] ?? Wrench;
  const running = tool.status === "running";
  const err = tool.status === "error";
  const argText = Object.entries(tool.args ?? {})
    .filter(([, v]) => v !== undefined && v !== "")
    .map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`)
    .join("  ·  ");
  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 320, damping: 26 }}
      className={`rounded-xl border overflow-hidden ${err ? "border-danger/40 bg-danger/5" : "border-line bg-[#0a0b0a]"}`}
    >
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-left cursor-pointer"
        aria-expanded={open}
      >
        <span className={`grid place-items-center size-7 rounded-lg ${running ? "bg-lime/15 text-lime" : err ? "bg-danger/15 text-danger" : "bg-panel2 text-lime"}`}>
          {running ? <Loader2 size={14} className="animate-spin" /> : <Icon size={14} />}
        </span>
        <span className="font-mono text-xs text-ink">{tool.name}</span>
        <span className="font-mono text-[11px] text-faint truncate flex-1">{argText}</span>
        {running ? (
          <span className="font-mono text-[10px] tracking-widest text-lime uppercase shrink-0">running</span>
        ) : err ? (
          <span className="font-mono text-[10px] tracking-widest text-danger uppercase shrink-0">failed</span>
        ) : (
          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-mute shrink-0">
            <Check size={12} className="text-lime" /> {tool.ms != null ? `${tool.ms}ms` : "done"}
          </span>
        )}
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.25 }} className="text-faint shrink-0">
          <ChevronDown size={15} />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.35, ease }}
            className="overflow-hidden"
          >
            <pre className="px-3.5 pb-3.5 pt-1 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap break-words text-mute max-h-64 overflow-y-auto">
              {tool.result ?? (running ? "Waiting for result…" : "")}
            </pre>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function ThinkingBlock({ text, live }: { text: string; live: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-3 rounded-xl border border-line bg-panel2/60 overflow-hidden">
      <button onClick={() => setOpen((o) => !o)} className="w-full flex items-center gap-2 px-3.5 py-2.5 cursor-pointer" aria-expanded={open}>
        <BrainCircuit size={15} className="text-amberx" />
        <span className="font-mono text-[11px] tracking-widest uppercase text-amberx">
          {live ? "Thinking…" : "Reasoning trace"}
        </span>
        {live && <Loader2 size={13} className="animate-spin text-amberx" />}
        <motion.span animate={{ rotate: open ? 180 : 0 }} className="ml-auto text-faint"><ChevronDown size={15} /></motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease }} className="overflow-hidden">
            <p className="px-3.5 pb-3.5 font-mono text-[12px] leading-relaxed text-mute whitespace-pre-wrap max-h-72 overflow-y-auto">{text}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function AssistantText({ content, reveal }: { content: string; reveal: boolean }) {
  const shown = useReveal(content, reveal);
  return (
    <div>
      <Markdown>{shown || "…"}</Markdown>
      {reveal && shown.length < content.length && <span className="animate-blink text-lime font-mono">▋</span>}
    </div>
  );
}

/* ---------------- console ---------------- */

export default function ChatConsole({
  settings, onSettingsChange, health, onRetryHealth, models,
  screen = false, pendingPrompt = null, onPendingConsumed,
}: {
  settings: AgentSettings;
  onSettingsChange: (s: AgentSettings) => void;
  health: Health | null;
  onRetryHealth: () => void;
  models: OllamaModel[];
  /** true when rendered as the dedicated full-screen chatbot screen (no section chrome) */
  screen?: boolean;
  pendingPrompt?: string | null;
  onPendingConsumed?: () => void;
}) {
  const reduce = useReducedMotion();
  const [sessions, setSessions] = useState<Session[]>(loadSessions);
  const [activeId, setActiveId] = useState<string>(() => sessions[0]?.id ?? "");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ phase: string; detail?: string } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [revealId, setRevealId] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [showJump, setShowJump] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const startRef = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const active = sessions.find((s) => s.id === activeId) ?? sessions[0];
  const messages = active?.messages ?? [];

  useEffect(() => {
    try { localStorage.setItem(LS_KEY, JSON.stringify(sessions.slice(0, 30))); } catch { /* quota */ }
  }, [sessions]);

  // elapsed timer while busy
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setElapsed(Date.now() - startRef.current), 200);
    return () => clearInterval(t);
  }, [busy]);

  // "try it" prompt buttons from other sections
  useEffect(() => {
    const h = (e: Event) => {
      const text = (e as CustomEvent<string>).detail;
      if (typeof text === "string") {
        setDraft(text);
        (document.getElementById("chatbot") ?? document.getElementById("console"))?.scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
        setTimeout(() => taRef.current?.focus(), 450);
      }
    };
    window.addEventListener("unbound:prompt", h);
    return () => window.removeEventListener("unbound:prompt", h);
  }, [reduce]);

  // prompt handed over from landing-page "Try it" buttons: drop it in the composer
  useEffect(() => {
    if (!pendingPrompt) return;
    setDraft(pendingPrompt);
    setTimeout(() => taRef.current?.focus(), 120);
    onPendingConsumed?.();
  }, [pendingPrompt, onPendingConsumed]);

  // stick-to-bottom scrolling
  useEffect(() => {
    const el = scrollRef.current;
    if (el && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [messages, status]);

  // fullscreen tracking + Cmd/Ctrl+K focuses the composer (proper chat-app feel)
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        (document.getElementById("chatbot") ?? document.getElementById("console"))?.scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
        setTimeout(() => taRef.current?.focus(), reduce ? 0 : 350);
      }
    };
    document.addEventListener("fullscreenchange", onFs);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      window.removeEventListener("keydown", onKey);
    };
  }, [reduce]);

  const toggleFullscreen = useCallback(() => {
    vibrate(10);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else cardRef.current?.requestFullscreen().catch(() => undefined);
  }, []);

  const copyMessage = useCallback(async (text: string, id: string) => {
    try { await navigator.clipboard.writeText(text); } catch { /* clipboard unavailable */ }
    setCopiedId(id);
    vibrate(8);
    setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1600);
  }, []);

  const patchSession = useCallback((fn: (s: Session) => Session) => {
    setSessions((prev) => prev.map((s) => (s.id === activeId ? fn(s) : s)));
  }, [activeId]);

  const patchMessage = useCallback((id: string, fn: (m: Message) => Message) => {
    patchSession((s) => ({ ...s, updatedAt: Date.now(), messages: s.messages.map((m) => (m.id === id ? fn(m) : m)) }));
  }, [patchSession]);

  const stop = () => { abortRef.current?.abort(); vibrate(20); };

  const send = async (raw?: string, historyOverride?: Message[], reuseUser = false) => {
    const text = (raw ?? draft).trim();
    if (!text || busy) return;
    vibrate(12);
    if (!raw) setDraft("");
    setRevealId(null);

    const userMsg: Message = { id: msgId(), role: "user", content: text, ts: Date.now() };
    const asstId = msgId();
    const asstMsg: Message = { id: asstId, role: "assistant", content: "", tools: [], ts: Date.now() };
    patchSession((s) => ({
      ...s,
      title: s.messages.length === 0 ? text.slice(0, 44) : s.title,
      updatedAt: Date.now(),
      messages: reuseUser ? [...s.messages, asstMsg] : [...s.messages, userMsg, asstMsg],
    }));

    setBusy(true);
    setElapsed(0);
    setStatus({ phase: "thinking", detail: "Contacting Ollama…" });
    startRef.current = Date.now();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    const onEvent = (e: AgentEvent) => {
      switch (e.type) {
        case "status":
          setStatus({ phase: e.phase, detail: e.detail });
          break;
        case "thinking":
          patchMessage(asstId, (m) => ({ ...m, thinking: (m.thinking ?? "") + e.text }));
          break;
        case "tool_start":
          vibrate(10);
          setStatus({ phase: "using tool", detail: `${e.name}(${Object.values(e.args ?? {}).join(", ").slice(0, 60)})` });
          patchMessage(asstId, (m) => ({
            ...m,
            tools: [...(m.tools ?? []), { id: e.id, name: e.name, args: e.args ?? {}, status: "running" }],
          }));
          break;
        case "tool_result":
          patchMessage(asstId, (m) => ({
            ...m,
            tools: (m.tools ?? []).map((t) => (t.id === e.id ? { ...t, status: e.error ? "error" : "done", result: e.result, ms: e.ms } : t)),
          }));
          break;
        case "final":
          patchMessage(asstId, (m) => ({ ...m, content: e.content, model: e.model, ms: Date.now() - startRef.current }));
          setRevealId(asstId);
          vibrate([15, 40, 15]);
          break;
        case "error":
          patchMessage(asstId, (m) => ({ ...m, content: e.message, error: true }));
          break;
      }
    };

    try {
      const hist = historyOverride ?? [...messages, userMsg];
      if (settings.mode === "direct") await runDirect(settings, hist, onEvent, ctrl.signal);
      else await runAgent(settings, hist, onEvent, ctrl.signal);
    } catch (err) {
      const aborted = (err as Error)?.name === "AbortError";
      patchMessage(asstId, (m) => ({
        ...m,
        error: !aborted,
        content: m.content || (aborted
          ? "_(stopped by you)_"
          : `⚠ ${String((err as Error)?.message || err)}\n\nCheck: server running? Kaggle cell alive? Tunnel hostname reachable? Open Settings → Test connection.`),
      }));
    } finally {
      setBusy(false);
      setStatus(null);
      abortRef.current = null;
    }
  };

  const clearChat = () => {
    if (busy) return;
    vibrate(15);
    setRevealId(null);
    patchSession((s) => ({ ...s, title: "New session", messages: [], updatedAt: Date.now() }));
    setTimeout(() => taRef.current?.focus(), 60);
  };

  const regenerateLast = () => {
    if (busy || !messages.length) return;
    const lastUserIdx = [...messages].map((m) => m.role).lastIndexOf("user");
    if (lastUserIdx < 0) return;
    const truncated = messages.slice(0, lastUserIdx + 1);
    const prompt = messages[lastUserIdx].content;
    setRevealId(null);
    patchSession((s) => ({ ...s, messages: truncated, updatedAt: Date.now() }));
    void send(prompt, truncated, true);
  };

  const onSubmit = (e: FormEvent) => { e.preventDefault(); void send(); };

  const newChat = () => {
    if (busy) return;
    const s = newSession();
    setSessions((p) => [s, ...p]);
    setActiveId(s.id);
    setHistoryOpen(false);
    setTimeout(() => taRef.current?.focus(), 60);
  };

  const deleteSession = (id: string) => {
    if (busy) return;
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (!next.length) { const s = newSession(); setActiveId(s.id); return [s]; }
      if (id === activeId) setActiveId(next[0].id);
      return next;
    });
  };

  const estTokens = useMemo(
    () => Math.round(messages.reduce((a, m) => a + m.content.length, 0) / 4),
    [messages],
  );

  const modelName = settings.model.split("/").pop() ?? settings.model;
  const proxyDown = settings.mode === "proxy" && health !== null && !health.ok;
  const online = settings.mode === "direct" ? true : health === null ? null : health.ok;

  const sessionList = (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-4 pb-3">
        <button
          onClick={newChat}
          disabled={busy}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-lime text-black font-semibold text-sm py-2.5 hover:brightness-110 disabled:opacity-40 transition cursor-pointer"
        >
          <Plus size={16} strokeWidth={2.6} /> New session
        </button>
        <p className="mt-3 font-mono text-[10px] leading-relaxed text-faint">
          Memory lives in your browser (localStorage). Sessions &amp; context persist across reloads. Server keeps the last ~20 turns in-window.
        </p>
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-1">
        <AnimatePresence initial={false}>
          {sessions.map((s) => {
            const isActive = s.id === active.id;
            return (
              <motion.div
                key={s.id}
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: -16 }}
                className={`group flex items-center gap-1 rounded-xl px-2 ${isActive ? "bg-panel2 border border-line" : "border border-transparent hover:bg-panel2/60"}`}
              >
                <button
                  disabled={busy}
                  onClick={() => { setActiveId(s.id); setHistoryOpen(false); }}
                  className="flex-1 text-left px-2 py-2.5 min-w-0 cursor-pointer disabled:opacity-50"
                >
                  <span className={`block truncate text-[13px] ${isActive ? "text-white" : "text-mute"}`}>{s.title || "Untitled"}</span>
                  <span className="block font-mono text-[10px] text-faint mt-0.5">
                    {s.messages.length} msgs · {new Date(s.updatedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                  </span>
                </button>
                <button
                  disabled={busy}
                  onClick={() => deleteSession(s.id)}
                  className="p-1.5 rounded-md text-faint hover:text-danger opacity-0 group-hover:opacity-100 transition cursor-pointer disabled:hidden"
                  aria-label="Delete session"
                >
                  <Trash2 size={14} />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
      <div className="border-top border-line px-4 py-3.5 space-y-1.5 font-mono text-[11px] text-faint" style={{ borderTop: "1px solid #232624" }}>
        <p className="flex justify-between"><span>est. context</span><span className="text-mute">~{estTokens.toLocaleString()} tok</span></p>
        <p className="flex justify-between"><span>window (Kaggle)</span><span className="text-mute">65,536</span></p>
        <p className="flex justify-between"><span>sessions stored</span><span className="text-mute">{sessions.length}</span></p>
      </div>
    </div>
  );

  return (
    <section id="chatbot" className={screen ? "relative flex h-full min-h-0 flex-col bg-panel" : "relative scroll-mt-16 border-t border-line bg-[#070908] bg-grid"}>
      <span id="console" className="absolute -top-16" aria-hidden />
      {/* dedicated chatbot section header */}
      <div className={screen ? "hidden" : "px-3 md:px-5 pt-7 pb-4 flex flex-wrap items-center gap-x-5 gap-y-3"}>
        <div className="flex items-center gap-3.5">
          <span className="grid place-items-center size-12 rounded-2xl bg-lime text-black shadow-[0_0_32px_rgba(200,245,66,0.35)]">
            <Bot size={24} strokeWidth={2.2} />
          </span>
          <div>
            <p className="font-mono text-[10px] tracking-[0.3em] uppercase text-lime">01 · Chatbot</p>
            <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-white leading-tight">UNBOUND Chatbot</h2>
          </div>
        </div>
        <p className="hidden xl:block font-mono text-xs text-faint max-w-md leading-relaxed">
          Full tool loop via the agent server — search, fetch, calculator, clock. Or switch to Direct mode in Settings for browser→Ollama streaming.
        </p>
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel px-3 py-2 font-mono text-[11px] text-faint">
            <kbd className="rounded border border-line bg-panel2 px-1.5 py-0.5 text-[10px] text-mute">⌘K</kbd> focus composer
          </span>
          <motion.button
            whileTap={{ scale: 0.92 }}
            onClick={toggleFullscreen}
            className="inline-flex items-center gap-2 rounded-lg border border-lime/40 bg-lime/5 px-3.5 py-2 font-mono text-[11px] text-lime hover:bg-lime hover:text-black transition-colors cursor-pointer"
            aria-label={isFullscreen ? "Exit fullscreen chatbot" : "Open chatbot fullscreen"}
          >
            {isFullscreen ? <Minimize size={14} /> : <Maximize size={14} />}
            {isFullscreen ? "Exit fullscreen" : "Fullscreen"}
          </motion.button>
        </div>
      </div>

      <div className={screen ? "flex min-h-0 flex-1 flex-col" : "px-3 md:px-5 pb-4 md:pb-5"}>
      <Reveal delay={0.05} className={screen ? "chatbot-shell flex min-h-0 flex-1 flex-col" : "chatbot-shell h-[calc(100dvh-11.5rem)] min-h-[540px] max-h-[1020px]"}>
        <div ref={cardRef} className={screen ? "chatbot-card relative flex h-full min-h-0 flex-1 overflow-hidden bg-panel" : "chatbot-card relative rounded-3xl border border-line bg-panel shadow-[0_30px_80px_rgba(0,0,0,0.5)] overflow-hidden flex h-full ring-1 ring-white/5"}>
          {/* sidebar (desktop) */}
          <aside className="hidden lg:block w-80 shrink-0 border-r border-line bg-[#0a0b0a]">{sessionList}</aside>

          {/* main column */}
          <div className="flex-1 flex flex-col min-w-0">
            {/* header */}
            <div className="flex items-center gap-2.5 px-3.5 md:px-5 h-16 border-b border-line bg-panel shrink-0">
              <button onClick={() => setHistoryOpen(true)} className="lg:hidden p-2 rounded-lg border border-line text-mute cursor-pointer" aria-label="History">
                <History size={16} />
              </button>
              <span className="grid place-items-center size-10 rounded-2xl bg-lime text-black shrink-0 shadow-[0_0_18px_rgba(200,245,66,0.3)]">
                <Bot size={20} strokeWidth={2.2} />
              </span>
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-[15px] font-semibold text-white leading-tight">
                  UNBOUND
                  <span className="inline-flex items-center gap-1.5 font-mono font-normal text-[10px] uppercase tracking-widest">
                    <span className={`size-1.5 rounded-full ${online === null ? "bg-amberx" : online ? "bg-lime animate-pulse-dot" : "bg-danger"}`} />
                    <span className={online === null ? "text-amberx" : online ? "text-lime" : "text-danger"}>
                      {online === null ? "connecting" : online ? "online" : "offline"}
                    </span>
                  </span>
                </p>
                <p className="font-mono text-[10px] text-faint truncate">{active?.title || "New session"} · {modelName} · temp {settings.temperature.toFixed(2)}</p>
              </div>
              <div className="ml-auto flex items-center gap-2 shrink-0">
                <AnimatePresence mode="wait">
                  {busy ? (
                    <motion.span
                      key="busy" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
                      className="inline-flex items-center gap-1.5 font-mono text-[11px] text-lime"
                    >
                      <Loader2 size={13} className="animate-spin" /> {status?.phase ?? "working"} · {(elapsed / 1000).toFixed(1)}s
                    </motion.span>
                  ) : (
                    <motion.span key="idle" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} className="hidden sm:inline-flex items-center gap-1.5 font-mono text-[11px] text-faint">
                      <Zap size={12} className="text-lime" /> ready
                    </motion.span>
                  )}
                </AnimatePresence>
                {messages.length > 0 && !busy && (
                  <>
                    <motion.button
                      whileTap={{ scale: 0.9 }}
                      onClick={regenerateLast}
                      className="p-2.5 rounded-lg border border-line bg-panel2 text-mute hover:text-lime hover:border-lime/40 transition-colors cursor-pointer"
                      aria-label="Regenerate last response" title="Regenerate last response"
                    >
                      <RotateCcw size={15} />
                    </motion.button>
                    <motion.button
                      whileTap={{ scale: 0.9 }}
                      onClick={clearChat}
                      className="p-2.5 rounded-lg border border-line bg-panel2 text-mute hover:text-danger hover:border-danger/40 transition-colors cursor-pointer"
                      aria-label="Clear conversation" title="Clear conversation"
                    >
                      <Eraser size={15} />
                    </motion.button>
                  </>
                )}
                <motion.button
                  whileTap={{ scale: 0.9 }}
                  onClick={toggleFullscreen}
                  className="p-2.5 rounded-lg border border-line bg-panel2 text-mute hover:text-lime hover:border-lime/40 transition-colors cursor-pointer"
                  aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen chatbot"} title="Fullscreen (Esc to exit)"
                >
                  {isFullscreen ? <Minimize size={15} /> : <Maximize size={15} />}
                </motion.button>
                <motion.button
                  whileTap={{ scale: 0.9 }}
                  onClick={() => setSettingsOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel2 px-3 py-2 font-mono text-[11px] text-mute hover:text-lime hover:border-lime/40 transition-colors cursor-pointer"
                  aria-label="Settings"
                >
                  <SlidersHorizontal size={14} /> <span className="hidden sm:inline">Settings</span>
                </motion.button>
              </div>
            </div>

            {/* messages */}
            <div
              ref={scrollRef}
              onScroll={(e) => {
                const el = e.currentTarget;
                const near = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
                stickRef.current = near;
                setShowJump(!near);
              }}
              className="flex-1 overflow-y-auto px-4 md:px-6 py-6 scroll-smooth"
            >
              {messages.length === 0 ? (
                <div className="max-w-2xl mx-auto pt-4 md:pt-10">
                  <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease }} className="text-center">
                    <span className="inline-grid place-items-center size-14 rounded-2xl bg-lime text-black shadow-[0_0_40px_rgba(200,245,66,0.35)]">
                      <Sparkles size={26} strokeWidth={2.2} />
                    </span>
                    <h3 className="font-display text-2xl md:text-3xl font-bold text-white mt-5">What should we do?</h3>
                    <p className="text-mute text-sm mt-2 leading-relaxed">
                      Ask anything, or give it a job that needs the web. Tool calls run on the server and stream back here live.
                    </p>
                  </motion.div>
                  <div className="grid sm:grid-cols-2 gap-3 mt-8">
                    {SUGGESTIONS.map(({ icon: Icon, title, prompt }, i) => (
                      <motion.button
                        key={title}
                        initial={{ opacity: 0, y: 14 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.15 + i * 0.07, duration: 0.5, ease }}
                        whileHover={reduce ? undefined : { y: -3 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => void send(prompt)}
                        disabled={busy}
                        className="text-left rounded-2xl border border-line bg-panel2/70 p-4 hover:border-lime/50 hover:bg-panel2 transition-colors cursor-pointer group"
                      >
                        <span className="inline-grid place-items-center size-9 rounded-xl bg-lime/10 text-lime group-hover:scale-110 transition-transform">
                          <Icon size={17} />
                        </span>
                        <span className="block font-medium text-sm text-white mt-3">{title}</span>
                        <span className="block text-xs text-faint mt-1 leading-relaxed line-clamp-2">{prompt}</span>
                      </motion.button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="max-w-3xl mx-auto space-y-7">
                  <AnimatePresence initial={false}>
                    {messages.map((m) =>
                      m.role === "user" ? (
                        <motion.div
                          key={m.id}
                          layout="position"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.4, ease }}
                          className="flex justify-end"
                        >
                          <div className="max-w-[85%]">
                            <p className="text-right font-mono text-[10px] tracking-[0.2em] uppercase text-lime mb-1.5">You</p>
                            <div className="rounded-2xl rounded-tr-md bg-lime/10 border border-lime/25 px-4 py-3 text-[15px] leading-relaxed text-ink whitespace-pre-wrap break-words">
                              {m.content}
                            </div>
                          </div>
                        </motion.div>
                      ) : (
                        <motion.div
                          key={m.id}
                          layout="position"
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.4, ease }}
                        >
                          <p className="font-mono text-[10px] tracking-[0.2em] uppercase text-faint mb-2 flex items-center gap-2">
                            <span className="grid place-items-center size-5 rounded-md bg-lime text-black font-bold text-[9px]">U</span>
                            Unbound{busy && !m.content ? "" : m.model ? <span className="text-faint normal-case tracking-normal">· {m.model.split("/").pop()}</span> : null}
                            {m.ms != null && m.ms > 0 ? <span className="text-faint">· {Math.round(m.ms / 100) / 10}s</span> : null}
                          </p>
                          {!!m.thinking && <ThinkingBlock text={m.thinking} live={busy && !m.content} />}
                          {!!m.tools?.length && (
                            <div className="space-y-2 mb-3">
                              {m.tools.map((t) => <ToolCard key={t.id} tool={t} />)}
                            </div>
                          )}
                          {m.error ? (
                            <div className="rounded-2xl border border-danger/40 bg-danger/5 px-4 py-3.5 text-sm leading-relaxed text-[#ffb3b3] whitespace-pre-wrap break-words">
                              {m.content}
                            </div>
                          ) : m.content ? (
                            <>
                              <div className="rounded-2xl rounded-tl-md border border-line bg-panel2/50 px-4 py-3.5 text-ink">
                                <AssistantText content={m.content} reveal={revealId === m.id && !reduce} />
                              </div>
                              <button
                                onClick={() => void copyMessage(m.content, m.id)}
                                className="mt-1.5 inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 font-mono text-[10px] uppercase tracking-widest text-faint hover:text-lime transition-colors cursor-pointer"
                                aria-label="Copy message"
                              >
                                {copiedId === m.id ? <Check size={12} className="text-lime" /> : <Copy size={12} />}
                                {copiedId === m.id ? "Copied" : "Copy"}
                              </button>
                            </>
                          ) : (
                            <div className="flex items-center gap-2.5 text-mute font-mono text-xs px-1 py-2">
                              <span className="flex gap-1">
                                {[0, 1, 2].map((d) => (
                                  <motion.span
                                    key={d}
                                    className="size-1.5 rounded-full bg-lime"
                                    animate={reduce ? undefined : { opacity: [0.25, 1, 0.25], y: [0, -3, 0] }}
                                    transition={{ repeat: Infinity, duration: 1.1, delay: d * 0.18 }}
                                  />
                                ))}
                              </span>
                              {status?.detail ?? "Working…"}
                            </div>
                          )}
                        </motion.div>
                      ),
                    )}
                  </AnimatePresence>
                </div>
              )}
            </div>

            {/* jump to bottom */}
            <AnimatePresence>
              {showJump && (
                <motion.button
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  onClick={() => { const el = scrollRef.current; if (el) { el.scrollTo({ top: el.scrollHeight, behavior: "smooth" }); stickRef.current = true; } }}
                  className="absolute bottom-40 right-6 z-10 inline-flex items-center gap-1.5 rounded-full border border-line bg-panel2 px-3 py-2 font-mono text-[11px] text-mute hover:text-lime shadow-xl cursor-pointer"
                >
                  <ArrowDown size={13} /> Latest
                </motion.button>
              )}
            </AnimatePresence>

            {/* status line */}
            <AnimatePresence mode="wait">
              {busy && status && (
                <motion.div
                  key={status.phase + String(status.detail)}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.25 }}
                  className="px-4 md:px-6 py-1.5 shrink-0"
                >
                  <p className="max-w-3xl mx-auto font-mono text-[11px] text-faint truncate">
                    <span className="text-lime uppercase tracking-widest">{status.phase}</span>
                    {status.detail ? <span> — {status.detail}</span> : null}
                  </p>
                </motion.div>
              )}
            </AnimatePresence>

            {/* offline banner */}
            {proxyDown && (
              <div className="px-4 md:px-6 pb-2 shrink-0">
                <div className="max-w-3xl mx-auto flex flex-wrap items-center gap-3 rounded-xl border border-amberx/40 bg-amberx/5 px-4 py-3">
                  <AlertTriangle size={16} className="text-amberx shrink-0" />
                  <p className="text-xs leading-relaxed text-[#e8cf9a] flex-1 min-w-[220px]">
                    Agent server can't reach Ollama{health?.error ? `: ${health.error.slice(0, 120)}` : ""}.
                    Wake the Kaggle cell, then retry — or switch to Direct mode in Settings.
                  </p>
                  <button onClick={onRetryHealth} className="inline-flex items-center gap-1.5 rounded-lg border border-amberx/50 px-3 py-1.5 font-mono text-[11px] text-amberx hover:bg-amberx/10 cursor-pointer">
                    <RefreshCw size={12} /> Retry
                  </button>
                </div>
              </div>
            )}

            {/* composer */}
            <form onSubmit={onSubmit} className="px-4 md:px-6 pb-4 md:pb-5 pt-1 shrink-0">
              <div className="max-w-3xl mx-auto">
                <motion.div
                  layout
                  className={`flex items-end gap-2 rounded-2xl border bg-panel2/80 p-2 transition-colors ${busy ? "border-lime/40" : "border-line focus-within:border-lime/50"}`}
                >
                  <textarea
                    ref={taRef}
                    value={draft}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      const el = e.target;
                      el.style.height = "auto";
                      el.style.height = `${Math.min(el.scrollHeight, 170)}px`;
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); }
                    }}
                    rows={1}
                    placeholder={settings.mode === "direct" ? "Message (direct mode — no server tools)…" : "Message the agent… try “search the web for…”"}
                    className="flex-1 resize-none bg-transparent px-3 py-2.5 text-[15px] leading-relaxed text-ink placeholder:text-faint outline-none max-h-[170px]"
                    aria-label="Message"
                  />
                  {busy ? (
                    <motion.button
                      key="stop" type="button" onClick={stop}
                      initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                      whileTap={{ scale: 0.88 }}
                      className="grid place-items-center size-11 rounded-xl bg-danger text-black shrink-0 cursor-pointer"
                      aria-label="Stop"
                    >
                      <Square size={17} fill="currentColor" />
                    </motion.button>
                  ) : (
                    <motion.button
                      key="send" type="submit" disabled={!draft.trim()}
                      initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                      whileHover={draft.trim() ? { scale: 1.06 } : undefined}
                      whileTap={{ scale: 0.88 }}
                      className="grid place-items-center size-11 rounded-xl bg-lime text-black shrink-0 disabled:opacity-30 disabled:saturate-0 transition cursor-pointer"
                      aria-label="Send"
                    >
                      <Send size={18} strokeWidth={2.4} />
                    </motion.button>
                  )}
                </motion.div>
                <p className="mt-2 font-mono text-[10px] text-faint flex flex-wrap gap-x-3 gap-y-1">
                  <span>Enter ↵ send · Shift+Enter newline · ⌘K focus</span>
                  <span className="hidden sm:inline">· {settings.mode === "proxy" ? "tools: search / fetch / calc / clock" : "direct to Ollama"}</span>
                  <span className="ml-auto">{draft.length} chars</span>
                </p>
              </div>
            </form>
          </div>

          {/* mobile history drawer */}
          <AnimatePresence>
            {historyOpen && (
              <>
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setHistoryOpen(false)} className="lg:hidden absolute inset-0 bg-black/70 z-20" />
                <motion.aside
                  initial={{ x: reduce ? 0 : -320 }} animate={{ x: 0 }} exit={{ x: -320 }}
                  transition={{ type: "spring", stiffness: 300, damping: 32 }}
                  className="lg:hidden absolute inset-y-0 left-0 w-[300px] max-w-[85vw] bg-[#0a0b0a] border-r border-line z-30"
                >
                  <button onClick={() => setHistoryOpen(false)} className="absolute top-3 right-3 p-1.5 rounded-md text-mute hover:text-white cursor-pointer" aria-label="Close history"><X size={17} /></button>
                  {sessionList}
                </motion.aside>
              </>
            )}
          </AnimatePresence>
        </div>
      </Reveal>
      </div>

      {/* settings drawer */}
      <AnimatePresence>
        {settingsOpen && (
          <SettingsDrawer
            settings={settings}
            onChange={onSettingsChange}
            models={models}
            onClose={() => setSettingsOpen(false)}
          />
        )}
      </AnimatePresence>
    </section>
  );
}

function SettingsDrawer({
  settings, onChange, models, onClose,
}: {
  settings: AgentSettings;
  onChange: (s: AgentSettings) => void;
  models: OllamaModel[];
  onClose: () => void;
}) {
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const reduce = useReducedMotion();

  const set = (patch: Partial<AgentSettings>) => onChange({ ...settings, ...patch });

  const test = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      if (settings.mode === "proxy") {
        const h = await fetchHealth();
        setTestResult(h.ok ? `✓ Proxy → Ollama OK (${h.latencyMs}ms). Models: ${h.models.join(", ") || "none reported"}` : `✗ Ollama unreachable: ${h.error ?? "unknown error"}`);
      } else {
        const base = settings.directUrl.replace(/\/$/, "");
        const r = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(12000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = await r.json();
        setTestResult(`✓ Direct connection OK. Models: ${(j.models ?? []).map((m: { name: string }) => m.name).join(", ") || "none"}`);
      }
    } catch (e) {
      setTestResult(`✗ Failed: ${String((e as Error)?.message || e)}`);
    } finally { setTesting(false); }
  };

  const inputCls =
    "w-full rounded-xl border border-line bg-[#090a09] px-3.5 py-2.5 text-sm text-ink outline-none focus:border-lime/50 placeholder:text-faint";
  const labelCls = "block font-mono text-[10px] tracking-[0.2em] uppercase text-faint mb-1.5";

  return (
    <>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="fixed inset-0 bg-black/70 backdrop-blur-sm z-40" />
      <motion.aside
        initial={{ x: reduce ? 0 : 420 }} animate={{ x: 0 }} exit={{ x: 420 }}
        transition={{ type: "spring", stiffness: 300, damping: 34 }}
        className="fixed inset-y-0 right-0 w-[min(420px,94vw)] bg-panel border-l border-line z-50 overflow-y-auto"
        role="dialog" aria-label="Agent settings"
      >
        <div className="flex items-center justify-between px-6 py-5 border-b border-line sticky top-0 bg-panel/95 backdrop-blur z-10">
          <div>
            <h3 className="font-display font-bold text-white text-lg">Agent settings</h3>
            <p className="font-mono text-[10px] text-faint mt-0.5">saved instantly · localStorage</p>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg border border-line text-mute hover:text-white cursor-pointer" aria-label="Close settings"><X size={17} /></button>
        </div>

        <div className="px-6 py-6 space-y-7">
          <div>
            <span className={labelCls}>Connection mode</span>
            <div className="grid grid-cols-2 gap-2">
              {([
                { id: "proxy", title: "Agent server", sub: "SSE proxy + tools\n(recommended)" },
                { id: "direct", title: "Direct Ollama", sub: "Browser → tunnel\nchat only, no tools" },
              ] as const).map((o) => {
                const sel = settings.mode === o.id;
                return (
                  <button key={o.id} onClick={() => set({ mode: o.id })} className={`relative rounded-2xl border p-3.5 text-left cursor-pointer transition-colors ${sel ? "border-lime/60 bg-lime/5" : "border-line bg-panel2 hover:border-lime/30"}`}>
                    {sel && <motion.span layoutId="mode-check" className="absolute top-2.5 right-2.5 text-lime"><Check size={15} /></motion.span>}
                    <span className="block text-sm font-semibold text-white">{o.title}</span>
                    <span className="block text-[11px] text-faint mt-1 whitespace-pre-line leading-relaxed">{o.sub}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {settings.mode === "direct" && (
            <div>
              <label className={labelCls} htmlFor="direct-url">Ollama base URL</label>
              <input id="direct-url" className={inputCls} value={settings.directUrl} onChange={(e) => set({ directUrl: e.target.value })} placeholder="https://your-ollama-host.example" />
              <p className="text-[11px] text-faint mt-1.5 leading-relaxed">Requires <span className="font-mono text-mute">OLLAMA_ORIGINS="*"</span> on the Kaggle host (already set in your cell).</p>
            </div>
          )}

          <div>
            <label className={labelCls} htmlFor="model">Model</label>
            <input id="model" className={inputCls} value={settings.model} onChange={(e) => set({ model: e.target.value })} list="unbound-models" placeholder="hf.co/empero-ai/Qwythos-9B-…:BF16" />
            <datalist id="unbound-models">
              {models.map((m) => <option key={m.name} value={m.name} />)}
            </datalist>
            {models.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {models.map((m) => (
                  <button key={m.name} onClick={() => set({ model: m.name })} className={`rounded-full border px-2.5 py-1 font-mono text-[10px] cursor-pointer ${settings.model === m.name ? "border-lime/60 text-lime bg-lime/5" : "border-line text-mute hover:border-lime/40"}`}>
                    {m.name.split("/").pop()?.slice(0, 34)}
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-faint mt-1.5">No model list loaded yet — the proxy health check fills this in.</p>
            )}
          </div>

          <div>
            <span className={labelCls}>Temperature · {settings.temperature.toFixed(2)}</span>
            <input
              type="range" min={0} max={1.5} step={0.05} value={settings.temperature}
              onChange={(e) => set({ temperature: Number(e.target.value) })}
              className="w-full accent-[#c8f542]"
              aria-label="Temperature"
            />
            <div className="flex justify-between font-mono text-[10px] text-faint mt-1"><span>0 precise</span><span>0.7 balanced</span><span>1.5 wild</span></div>
          </div>

          <div>
            <label className={labelCls} htmlFor="token">Optional bearer token</label>
            <input id="token" type="password" className={inputCls} value={settings.token} onChange={(e) => set({ token: e.target.value })} placeholder=" forwarded as Authorization: Bearer …" />
            <p className="text-[11px] text-faint mt-1.5 leading-relaxed">
              Ollama behind your Cloudflare Tunnel has no built-in auth. If you put Cloudflare Access / a token gate in front, paste it here — the proxy forwards it. Never embed real secrets in a public build.
            </p>
          </div>

          <div>
            <label className={labelCls} htmlFor="sysprompt">System prompt override</label>
            <textarea
              id="sysprompt" rows={5} className={`${inputCls} resize-y leading-relaxed`}
              value={settings.systemPrompt}
              onChange={(e) => set({ systemPrompt: e.target.value })}
              placeholder="Leave empty for the built-in UNBOUND agent prompt (tool workflow, citations, direct tone)…"
            />
          </div>

          <div className="rounded-2xl border border-line bg-panel2 p-4">
            <button onClick={() => void test()} disabled={testing} className="inline-flex items-center gap-2 rounded-xl bg-lime text-black font-semibold text-sm px-4 py-2.5 disabled:opacity-40 cursor-pointer hover:brightness-110 transition">
              {testing ? <Loader2 size={15} className="animate-spin" /> : <Zap size={15} />} Test connection
            </button>
            {testResult && (
              <motion.p initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className={`mt-3 text-xs leading-relaxed break-words ${testResult.startsWith("✓") ? "text-lime" : "text-danger"}`}>
                {testResult}
              </motion.p>
            )}
          </div>

          <button
            onClick={() => onChange({ ...DEFAULT_SETTINGS, mode: settings.mode })}
            className="w-full rounded-xl border border-line py-2.5 font-mono text-[11px] tracking-widest uppercase text-mute hover:text-danger hover:border-danger/50 transition cursor-pointer"
          >
            Reset settings to defaults
          </button>
        </div>
      </motion.aside>
    </>
  );
}
