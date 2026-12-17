import { motion, useReducedMotion, useScroll, useTransform, useSpring, useMotionValue } from "motion/react";
import { ArrowDown, ArrowRight, BrainCircuit, Globe, Search, ShieldOff, Sparkles, Zap } from "lucide-react";
import { useRef } from "react";
import type { Health } from "../lib/agent";

const ease = [0.22, 1, 0.36, 1] as const;
const container = { hidden: {}, show: { transition: { staggerChildren: 0.09, delayChildren: 0.15 } } };
const item = {
  hidden: { opacity: 0, y: 34 },
  show: { opacity: 1, y: 0, transition: { duration: 0.8, ease } },
};

const MARQUEE = [
  "WEB SEARCH", "WEB FETCH", "TOOL CALLING", "REASONING", "NO FILTER LAYER",
  "SSE STREAMING", "SESSION MEMORY", "SELF-HOSTED OLLAMA", "KAGGLE GPU", "QWYTHOS-9B",
];

export default function Hero({ health, onOpenChatbot }: { health: Health | null; onOpenChatbot: () => void }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const yOrb = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : 160]);
  const yTitle = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : 60]);
  const opacity = useTransform(scrollYProgress, [0, 0.9], [1, 0.25]);

  // Pointer parallax on the terminal card.
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rx = useSpring(useTransform(my, [-0.5, 0.5], [5, -5]), { stiffness: 160, damping: 18 });
  const ry = useSpring(useTransform(mx, [-0.5, 0.5], [-6, 6]), { stiffness: 160, damping: 18 });

  const up = health?.ok;

  return (
    <section id="top" ref={ref} className="relative overflow-hidden pt-16 bg-grid">
      {/* ambient orbs */}
      <motion.div style={{ y: yOrb }} className="pointer-events-none absolute -top-40 right-[-10%] size-[560px] rounded-full bg-lime/10 blur-[130px]" />
      <div className="pointer-events-none absolute top-[420px] left-[-12%] size-[420px] rounded-full bg-amberx/10 blur-[130px]" />

      <div className="relative mx-auto max-w-7xl px-4 md:px-6 pt-16 md:pt-24 pb-10">
        <div className="grid lg:grid-cols-[1.15fr_0.85fr] gap-14 items-center">
          <motion.div variants={container} initial="hidden" animate="show" style={{ opacity }}>
            <motion.p variants={item} className="inline-flex items-center gap-2 rounded-full border border-lime/30 bg-lime/5 px-3.5 py-1.5 font-mono text-[11px] tracking-[0.18em] uppercase text-lime">
              <Sparkles size={13} /> Uncensored agent · Your Kaggle Ollama
            </motion.p>

            <motion.h1 variants={item} style={{ y: yTitle }} className="font-display font-bold tracking-tighter leading-[0.92] mt-6 text-[17vw] sm:text-7xl lg:text-[92px] text-white">
              NO FILTERS.
              <br />
              <span className="text-stroke">JUST</span> <span className="text-lime">AGENT.</span>
            </motion.h1>

            <motion.p variants={item} className="mt-6 text-lg text-mute leading-relaxed max-w-xl">
              A self-hosted AI agent wired to your{" "}
              <span className="font-mono text-ink text-base">Qwythos-9B</span> model on Kaggle.
              It chats, <span className="text-ink">searches the web</span>, <span className="text-ink">reads pages</span>, calculates, and reasons — with spring-physics motion on every interaction.
            </motion.p>

            <motion.div variants={item} className="mt-9 flex flex-wrap items-center gap-3">
              <motion.button
                onClick={onOpenChatbot}
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.96 }}
                className="inline-flex items-center gap-2 rounded-full bg-lime text-black font-semibold px-7 py-3.5 text-sm shadow-[0_0_36px_rgba(200,245,66,0.35)] cursor-pointer"
              >
                <Zap size={17} strokeWidth={2.5} /> Open the chatbot screen
              </motion.button>
              <motion.a
                href="#architecture"
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.96 }}
                className="inline-flex items-center gap-2 rounded-full border border-line bg-panel px-7 py-3.5 text-sm font-medium text-ink hover:border-lime/50"
              >
                How it works <ArrowRight size={16} />
              </motion.a>
            </motion.div>

            <motion.div variants={item} className="mt-10 grid grid-cols-2 sm:grid-cols-4 gap-px rounded-2xl overflow-hidden border border-line bg-line max-w-xl">
              {[
                { k: "MODEL", v: "Qwythos-9B BF16" },
                { k: "CONTEXT", v: "65,536 tokens" },
                { k: "TOOLS", v: "search · fetch · calc" },
                { k: "ENDPOINT", v: up ? `${health?.latencyMs}ms live` : "checking…" },
              ].map((s) => (
                <div key={s.k} className="bg-panel px-4 py-3.5">
                  <p className="font-mono text-[9px] tracking-[0.22em] text-faint">{s.k}</p>
                  <p className="font-mono text-[12.5px] text-ink mt-1 truncate">{s.v}</p>
                </div>
              ))}
            </motion.div>
          </motion.div>

          {/* Terminal card with pointer parallax */}
          <motion.div
            initial={{ opacity: 0, y: 40, rotateX: 8 }}
            animate={{ opacity: 1, y: 0, rotateX: 0 }}
            transition={{ duration: 0.9, delay: 0.35, ease }}
            style={{ rotateX: rx, rotateY: ry, transformPerspective: 900 }}
            onMouseMove={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              mx.set((e.clientX - r.left) / r.width - 0.5);
              my.set((e.clientY - r.top) / r.height - 0.5);
            }}
            onMouseLeave={() => { mx.set(0); my.set(0); }}
            className="relative rounded-3xl border border-line bg-panel/90 backdrop-blur shadow-2xl"
          >
            <div className="flex items-center gap-2 px-5 py-3.5 border-b border-line">
              <span className="size-2.5 rounded-full bg-danger/80" />
              <span className="size-2.5 rounded-full bg-amberx/80" />
              <span className="size-2.5 rounded-full bg-lime/80" />
              <span className="ml-2 font-mono text-[11px] text-faint">kaggle · ollama-tunnel — live check</span>
              <span className={`ml-auto inline-flex items-center gap-1.5 font-mono text-[10px] ${up ? "text-lime" : "text-danger"}`}>
                <span className={`size-1.5 rounded-full ${up ? "bg-lime animate-pulse-dot" : "bg-danger"}`} />
                {up ? "200 OK" : "…"}
              </span>
            </div>
            <div className="px-5 py-5 font-mono text-[12.5px] leading-[1.9] overflow-x-auto">
              <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7 }} className="text-faint whitespace-nowrap">
                $ curl https://your-ollama-host.example/api/tags
              </motion.p>
              {[
                ['  "name" ', '"hf.co/empero-ai/Qwythos-9B-…:BF16"', "text-ink"],
                ['  "parameter_size" ', '"8.95B"', "text-ink"],
                ['  "context_length" ', "1048576", "text-ink"],
                ['  "capabilities" ', '["tools","thinking","vision"]', "text-lime"],
              ].map(([k, v, cls], i) => (
                <motion.p key={k} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.9 + i * 0.22 }} className="whitespace-nowrap">
                  <span className="text-mute">{k}</span>
                  <span className={cls}>{v}</span>
                  <span className="text-faint">,</span>
                </motion.p>
              ))}
              <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.9 }} className="mt-3 text-faint whitespace-nowrap">
                $ <span className="text-lime">ollama serve</span> → cloudflared tunnel → this UI<span className="animate-blink text-lime">▋</span>
              </motion.p>
            </div>
            <div className="grid grid-cols-3 divide-x divide-line border-t border-line">
              {[
                { icon: Search, label: "Bing + DDG" },
                { icon: Globe, label: "URL fetch" },
                { icon: BrainCircuit, label: "Tool loop" },
              ].map(({ icon: Icon, label }) => (
                <div key={label} className="flex items-center justify-center gap-2 py-3 font-mono text-[10.5px] tracking-wide text-mute">
                  <Icon size={14} className="text-lime" /> {label}
                </div>
              ))}
            </div>
          </motion.div>
        </div>

        <motion.button
          onClick={onOpenChatbot}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.6 }}
          className="mt-14 inline-flex items-center gap-2 font-mono text-[11px] tracking-[0.25em] uppercase text-faint hover:text-lime transition-colors"
        >
          <motion.span animate={reduce ? undefined : { y: [0, 6, 0] }} transition={{ repeat: Infinity, duration: 1.8, ease: "easeInOut" }}>
            <ArrowDown size={14} />
          </motion.span>
          Enter the chatbot screen
          <ShieldOff size={13} className="ml-3 text-lime/70" />
          <span className="normal-case tracking-normal">no content-filter layer between you and your model</span>
        </motion.button>
      </div>

      {/* marquee */}
      <div className="relative border-y border-line bg-panel/60 py-3 overflow-hidden">
        <div className="flex whitespace-nowrap animate-marquee w-max">
          {[...MARQUEE, ...MARQUEE].map((word, i) => (
            <span key={i} className="mx-6 font-mono text-xs tracking-[0.3em] text-faint">
              {word} <span className="text-lime ml-6">✦</span>
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
