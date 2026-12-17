import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "./types";

const KEY = "unbound-sessions-v1";
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export function newSession(): Session {
  const now = Date.now();
  return { id: uid(), title: "New session", messages: [], createdAt: now, updatedAt: now };
}

function load(): Session[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Session[];
      if (Array.isArray(parsed) && parsed.length) return parsed;
    }
  } catch { /* ignore */ }
  return [newSession()];
}

export function useSessions() {
  const [sessions, setSessions] = useState<Session[]>(load);
  const [activeId, setActiveId] = useState<string>(() => sessions[0]?.id ?? "");

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(sessions.slice(0, 30))); } catch { /* quota */ }
  }, [sessions]);

  const active = sessions.find((s) => s.id === activeId) ?? sessions[0];

  const upsert = useCallback((session: Session) => {
    setSessions((prev) => {
      const exists = prev.some((s) => s.id === session.id);
      const next = exists ? prev.map((s) => (s.id === session.id ? session : s)) : [session, ...prev];
      return [...next].sort((a, b) => b.updatedAt - a.updatedAt);
    });
  }, []);

  const create = useCallback(() => {
    const s = newSession();
    setSessions((prev) => [s, ...prev]);
    setActiveId(s.id);
    return s;
  }, []);

  const remove = useCallback((id: string) => {
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (!next.length) { const s = newSession(); setActiveId(s.id); return [s]; }
      if (id === activeId) setActiveId(next[0].id);
      return next;
    });
  }, [activeId]);

  return { sessions, active, activeId, setActiveId, upsert, create, remove };
}

export const msgId = uid;

/** Smooth typewriter reveal for a completed final answer (server sends it whole after tool rounds). */
export function useReveal(full: string, active: boolean, speed = 900) {
  const [shown, setShown] = useState(active ? "" : full);
  const raf = useRef(0);
  useEffect(() => {
    if (!active) { setShown(full); return; }
    setShown("");
    let i = 0;
    const step = () => {
      i += Math.max(2, Math.ceil(full.length / (speed / 16)));
      if (i >= full.length) { setShown(full); return; }
      setShown(full.slice(0, i));
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [full, active, speed]);
  return shown;
}

export function vibrate(pattern: number | number[]) {
  try { navigator.vibrate?.(pattern); } catch { /* unsupported */ }
}
