import { motion, useReducedMotion } from "motion/react";
import { Check, Copy } from "lucide-react";
import { useState, type ReactNode } from "react";

export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: reduce ? 0 : 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

export function SectionHeading({ kicker, title, sub }: { kicker: string; title: ReactNode; sub?: string }) {
  return (
    <Reveal>
      <p className="font-mono text-[11px] tracking-[0.3em] uppercase text-lime">{kicker}</p>
      <h2 className="font-display text-4xl md:text-5xl font-700 font-bold tracking-tight mt-3 text-white">{title}</h2>
      {sub && <p className="text-mute mt-4 max-w-2xl leading-relaxed">{sub}</p>}
    </Reveal>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <motion.button
      whileTap={{ scale: 0.92 }}
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); } catch { /* noop */ }
        setOk(true);
        setTimeout(() => setOk(false), 1600);
      }}
      className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel2 px-2.5 py-1.5 font-mono text-[11px] text-mute hover:text-lime hover:border-lime/40 transition-colors cursor-pointer"
      aria-label={label}
    >
      {ok ? <Check size={13} className="text-lime" /> : <Copy size={13} />}
      {ok ? "Copied" : label}
    </motion.button>
  );
}

export function CodeBlock({ code, title }: { code: string; title?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-[#090a09] overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-line bg-panel">
        <span className="font-mono text-[11px] tracking-wider text-faint uppercase">{title ?? "shell"}</span>
        <CopyButton text={code} />
      </div>
      <pre className="px-4 py-4 overflow-x-auto font-mono text-[12.5px] leading-relaxed text-[#c9d1b8]">{code}</pre>
    </div>
  );
}
