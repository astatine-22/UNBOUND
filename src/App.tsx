import { AnimatePresence, motion, useMotionValue, useSpring, useReducedMotion } from "motion/react";
import { ArrowLeft, Bot } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import ChatConsole from "./components/ChatConsole";
import Hero from "./components/Hero";
import Navbar from "./components/Navbar";
import { Architecture, Capabilities, Footer, MotionDeploy } from "./components/Sections";
import { fetchDirectHealth, fetchHealth, fetchModels, loadSettings, saveSettings, type Health } from "./lib/agent";
import type { AgentSettings, OllamaModel } from "./lib/types";

type View = "home" | "chatbot";
const viewFromHash = (): View =>
  typeof window !== "undefined" && window.location.hash.startsWith("#chatbot") ? "chatbot" : "home";

export default function App() {
  const [settings, setSettings] = useState<AgentSettings>(loadSettings);
  const [health, setHealth] = useState<Health | null>(null);
  const [models, setModels] = useState<OllamaModel[]>([]);
  // Two screens: landing site <-> dedicated full-screen chatbot. Hash-synced so
  // #chatbot deep-links / refresh / back-button all behave like a real route.
  const [view, setView] = useState<View>(viewFromHash);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const reduce = useReducedMotion();

  // soft pointer glow (desktop, springs, respects reduced motion)
  const mx = useMotionValue(-400);
  const my = useMotionValue(-400);
  const gx = useSpring(mx, { stiffness: 60, damping: 20, mass: 0.6 });
  const gy = useSpring(my, { stiffness: 60, damping: 20, mass: 0.6 });

  const refresh = useCallback(async () => {
    try {
      // Direct mode (e.g. static Pages build via the proxy Worker) pings the
      // direct base instead of the agent server.
      const h = settings.mode === "direct" ? await fetchDirectHealth(settings) : await fetchHealth();
      setHealth(h);
      if (h.ok) {
        try { setModels(await fetchModels(settings.mode === "direct" ? settings.directUrl : undefined)); } catch { /* keep previous */ }
      }
    } catch {
      setHealth({ ok: false, ollamaBase: "", latencyMs: 0, models: [], defaultModel: settings.model, error: "agent server unreachable (is `npm run dev:server` running?)" });
    }
  }, [settings.model, settings.mode, settings.directUrl]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    const t = setInterval(() => void refresh(), 30_000);
    return () => clearInterval(t);
  }, [refresh]);

  useEffect(() => { saveSettings(settings); }, [settings]);

  const openChatbot = useCallback(() => {
    setView("chatbot");
    if (window.location.hash !== "#chatbot") window.location.hash = "chatbot";
    window.scrollTo(0, 0);
  }, []);

  const goHome = useCallback(() => {
    setView("home");
    if (window.location.hash !== "#top") window.location.hash = "top";
    window.scrollTo(0, 0);
  }, []);

  // hash <-> view sync (deep link, refresh, browser back/forward)
  useEffect(() => {
    const onHash = () => setView(viewFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // lock body scroll while the chatbot screen is up; Esc (outside native fullscreen) goes back
  useEffect(() => {
    document.body.style.overflow = view === "chatbot" ? "hidden" : "";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && view === "chatbot" && !document.fullscreenElement) goHome();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [view, goHome]);

  // "Try it" buttons on the landing page: open the chatbot screen with the prompt ready
  useEffect(() => {
    const h = (e: Event) => {
      const text = (e as CustomEvent<string>).detail;
      if (typeof text !== "string" || !text) return;
      setPendingPrompt(text);
      setView("chatbot");
      if (window.location.hash !== "#chatbot") window.location.hash = "chatbot";
      window.scrollTo(0, 0);
    };
    window.addEventListener("unbound:prompt", h);
    return () => window.removeEventListener("unbound:prompt", h);
  }, []);

  const firstPointer = useRef(true);
  const up = health?.ok;
  const viewTransition = { duration: 0.45, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <div
      className="min-h-screen bg-void text-ink font-body"
      onMouseMove={(e) => {
        if (reduce) return;
        if (firstPointer.current) { firstPointer.current = false; return; }
        mx.set(e.clientX - 260);
        my.set(e.clientY - 260);
      }}
    >
      {/* ambient cursor glow */}
      {!reduce && (
        <motion.div
          style={{ x: gx, y: gy }}
          className="pointer-events-none fixed top-0 left-0 z-0 size-[520px] rounded-full bg-amberx/[0.07] blur-[100px] hidden md:block"
        />
      )}

      <AnimatePresence mode="wait" initial={false}>
        {view === "home" ? (
          <motion.div
            key="home"
            initial={{ opacity: 0, scale: reduce ? 1 : 0.99 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: reduce ? 1 : 0.97, y: reduce ? 0 : -14 }}
            transition={viewTransition}
            className="relative z-[1]"
          >
            <Navbar health={health} mode={settings.mode} onOpenChatbot={openChatbot} />
            <main>
              <Hero health={health} onOpenChatbot={openChatbot} />
              <Architecture />
              <Capabilities />
              <MotionDeploy />
            </main>
            <Footer />
          </motion.div>
        ) : (
          <motion.div
            key="chatbot"
            initial={{ opacity: 0, scale: reduce ? 1 : 0.985, y: reduce ? 0 : 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: reduce ? 1 : 0.99, y: reduce ? 0 : 10 }}
            transition={viewTransition}
            className="fixed inset-0 z-40 flex flex-col bg-void"
            role="main"
            aria-label="UNBOUND chatbot screen"
          >
            {/* chatbot screen chrome */}
            <header className="skeuo-bar flex items-center gap-3 px-3 md:px-4 h-14 shrink-0 border-b border-black/80">
              <motion.button
                whileHover={{ x: -2 }}
                whileTap={{ scale: 0.94 }}
                onClick={goHome}
                className="skeuo-btn inline-flex items-center gap-2 rounded-full px-3.5 py-2 font-mono text-[11px] tracking-wide text-mute hover:text-lime transition-colors cursor-pointer"
                aria-label="Back to the landing page"
              >
                <ArrowLeft size={14} /> <span className="hidden sm:inline">Back to site</span><span className="sm:hidden">Back</span>
              </motion.button>
              <span className="hidden sm:block w-px h-6 bg-line" aria-hidden />
              <span className="skeuo-gel grid place-items-center size-9 rounded-xl text-black shrink-0">
                <Bot size={18} strokeWidth={2.4} />
              </span>
              <div className="min-w-0">
                <p className="font-display font-bold text-white leading-tight truncate">UNBOUND Chatbot</p>
                <p className="font-mono text-[9px] tracking-[0.22em] uppercase text-faint truncate">
                  {settings.mode === "direct" ? "direct → ollama" : "agent server · tools on"} · esc to go back
                </p>
              </div>
              <span
                className="skeuo-led ml-auto inline-flex items-center gap-2 rounded-full border px-3 py-1.5 font-mono text-[11px] shrink-0"
                style={{
                  borderColor: up ? "rgba(200,245,66,.4)" : "rgba(255,93,93,.45)",
                  color: up ? "#c8f542" : "#ff8a8a",
                  background: up ? "rgba(200,245,66,.06)" : "rgba(255,93,93,.06)",
                }}
                title={health?.error || (health?.upstreamConfigured ? "upstream configured (env)" : "checking…")}
              >
                <span className={`size-2 rounded-full ${up ? "bg-lime animate-pulse-dot" : "bg-danger"}`} />
                {health ? (up ? `OLLAMA LIVE · ${health.latencyMs}ms` : "OLLAMA OFFLINE") : "CHECKING…"}
              </span>
            </header>

            <div className="flex-1 min-h-0">
              <ChatConsole
                screen
                settings={settings}
                onSettingsChange={setSettings}
                health={health}
                onRetryHealth={() => void refresh()}
                models={models}
                pendingPrompt={pendingPrompt}
                onPendingConsumed={() => setPendingPrompt(null)}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
