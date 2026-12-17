import { motion } from "motion/react";
import { Activity, Bot, TerminalSquare } from "lucide-react";
import type { Health } from "../lib/agent";

const LINKS = [
  { href: "#architecture", label: "Architecture" },
  { href: "#capabilities", label: "Capabilities" },
  { href: "#deploy", label: "Deploy" },
];

export default function Navbar({ health, mode, onOpenChatbot }: { health: Health | null; mode: string; onOpenChatbot: () => void }) {
  const up = health?.ok;
  return (
    <motion.header
      initial={{ y: -60, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      className="fixed top-0 inset-x-0 z-50 border-b border-line/70 bg-void/75 backdrop-blur-xl"
    >
      <div className="mx-auto max-w-7xl px-4 md:px-6 h-16 flex items-center gap-4">
        <a href="#top" className="flex items-center gap-2.5 group">
          <motion.span
            whileHover={{ rotate: -8, scale: 1.08 }}
            whileTap={{ scale: 0.92 }}
            className="grid place-items-center size-9 rounded-xl bg-lime text-black"
          >
            <TerminalSquare size={19} strokeWidth={2.4} />
          </motion.span>
          <span className="font-display font-bold tracking-tight text-white text-lg leading-none">
            UNBOUND<span className="text-lime">.</span>
            <span className="block font-mono font-normal text-[9px] tracking-[0.25em] text-faint uppercase mt-0.5">agent · qwythos-9b</span>
          </span>
        </a>

        <nav className="hidden md:flex items-center gap-1 ml-8">
          {LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="px-3 py-2 rounded-lg font-mono text-xs tracking-wide text-mute hover:text-white hover:bg-panel2 transition-colors"
            >
              {l.label}
            </a>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <motion.button
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.94 }}
            onClick={onOpenChatbot}
            className="inline-flex items-center gap-2 rounded-full bg-lime text-black font-semibold px-4 py-2 text-[13px] shadow-[0_0_24px_rgba(200,245,66,0.35)] cursor-pointer"
          >
            <Bot size={16} strokeWidth={2.4} /> Chatbot
          </motion.button>
          <span className="hidden lg:inline-flex font-mono text-[10px] uppercase tracking-widest text-faint border border-line rounded-full px-2.5 py-1">
            {mode === "direct" ? "direct → ollama" : "proxy → agent server"}
          </span>
          <motion.button
            whileTap={{ scale: 0.94 }}
            onClick={onOpenChatbot}
            className="inline-flex items-center gap-2 rounded-full border px-3 py-1.5 font-mono text-[11px] transition-colors cursor-pointer"
            style={{
              borderColor: up ? "rgba(200,245,66,.4)" : "rgba(255,93,93,.45)",
              color: up ? "#c8f542" : "#ff8a8a",
              background: up ? "rgba(200,245,66,.06)" : "rgba(255,93,93,.06)",
            }}
            title={health?.error || (health?.upstreamConfigured ? "upstream configured (env)" : "checking…")}
          >
            <span className={`size-2 rounded-full ${up ? "bg-lime animate-pulse-dot" : "bg-danger"}`} />
            <Activity size={12} />
            {health ? (up ? `OLLAMA LIVE · ${health.latencyMs}ms` : "OLLAMA OFFLINE") : "CHECKING…"}
          </motion.button>
        </div>
      </div>
    </motion.header>
  );
}
