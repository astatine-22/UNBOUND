// Tool implementations executed by the agent server.
// web_search (DuckDuckGo Lite, no key), web_fetch (with SSRF guard),
// calculator (sanitized arithmetic), datetime_now.

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const MAX_FETCH_BYTES = 2_000_000;
const MAX_TEXT_CHARS = 12_000;

function decodeEntities(s) {
  return s
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(Number(n)); } catch { return " "; } });
}

function htmlToText(html) {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<[^>]+>/g, " ")
  ).replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n\n").trim();
}

function isPrivateIp(ip) {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    return v === "::1" || v.startsWith("fe80:") || v.startsWith("fc") || v.startsWith("fd");
  }
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some(Number.isNaN)) return true;
  return (
    p[0] === 10 || p[0] === 127 || p[0] === 0 ||
    (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 192 && p[1] === 168) ||
    (p[0] === 169 && p[1] === 254) ||
    (p[0] === 100 && p[1] >= 64 && p[1] <= 127)
  );
}

async function assertPublicUrl(raw) {
  const url = new URL(raw);
  if (!["http:", "https:"].includes(url.protocol)) throw new Error(`Blocked protocol: ${url.protocol}`);
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("Blocked: localhost / internal hostnames are not allowed.");
  }
  // Resolve and reject private targets (best-effort SSRF guard for a self-hosted tool).
  const ip = isIP(host) ? host : null;
  if (ip) {
    if (isPrivateIp(ip)) throw new Error("Blocked: private/reserved IP target.");
  } else {
    try {
      const { address } = await lookup(host);
      if (isPrivateIp(address)) throw new Error("Blocked: host resolves to a private IP.");
    } catch (e) {
      if (String(e.message).startsWith("Blocked")) throw e;
      // DNS failure surfaces on fetch anyway; don't hard-fail here.
    }
  }
  return url;
}

// ---------- web_search ----------
// No-key providers, tried in order. DDG Lite frequently bot-challenges datacenter/
// shared IPs (HTTP 202 + anomaly modal), so Bing HTML is primary, DDG Lite and the
// DDG Instant API are fallbacks. Each parser is best-effort; failures collect into
// one honest error instead of a misleading "no results".
async function fetchText(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "text/html,application/json" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

function bingDecode(href) {
  const u = href.match(/[?&]u=a1([^&]+)/);
  if (u) {
    try {
      let b64 = u[1].replace(/-/g, "+").replace(/_/g, "/");
      while (b64.length % 4) b64 += "=";
      const decoded = Buffer.from(b64, "base64").toString("utf-8");
      if (decoded.startsWith("http")) return decoded;
    } catch { /* fall through */ }
  }
  return href;
}

async function searchBing(query, n) {
  const html = await fetchText(`https://www.bing.com/search?q=${encodeURIComponent(query)}&count=${n + 4}`);
  const results = [];
  const re = /<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>\s*<\/h2>([\s\S]{0,2500}?)(?=<h2[^>]*>|$)/gi;
  for (const m of html.matchAll(re)) {
    if (results.length >= n) break;
    const url = bingDecode(decodeEntities(m[1]));
    const title = htmlToText(m[2]);
    const pm = m[3].match(/<p[^>]*>([\s\S]*?)<\/p>/i);
    if (!title || !url.startsWith("http") || url.includes("bing.com/ck")) continue;
    results.push({ title, url, snippet: pm ? htmlToText(pm[1]) : "" });
  }
  if (!results.length) throw new Error("Bing returned no parseable results (possible bot challenge)");
  return { source: "Bing", results };
}

async function searchDdgLite(query, n) {
  const html = await fetchText(`https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`);
  if (/anomaly|challenge-form/i.test(html)) throw new Error("DuckDuckGo Lite bot challenge (202)");
  const results = [];
  const linkRe = /<a[^>]*class=['"]result-link['"][^>]*href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
  const snipRe = /class=['"]result-snippet['"][^>]*>([\s\S]*?)<\/td>/gi;
  const snippets = [...html.matchAll(snipRe)].map((m) => htmlToText(m[1]));
  let i = 0;
  for (const m of html.matchAll(linkRe)) {
    if (results.length >= n) break;
    let href = decodeEntities(m[1]);
    const uddg = href.match(/[?&]uddg=([^&]+)/);
    if (uddg) { try { href = decodeURIComponent(uddg[1]); } catch { /* keep raw */ } }
    if (href.startsWith("//")) href = "https:" + href;
    const title = htmlToText(m[2]);
    if (!title || !href.startsWith("http")) continue;
    results.push({ title, url: href, snippet: snippets[i] ?? "" });
    i++;
  }
  if (!results.length) throw new Error("DuckDuckGo Lite returned no parseable results");
  return { source: "DuckDuckGo Lite", results };
}

async function searchDdgInstant(query, n) {
  const text = await fetchText(
    `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`,
  );
  const j = JSON.parse(text);
  const results = [];
  if (j.AbstractText && j.AbstractURL) {
    results.push({ title: j.Heading || "Summary", url: j.AbstractURL, snippet: j.AbstractText });
  }
  for (const t of (j.RelatedTopics ?? []).flatMap((x) => x.Topics ?? [x])) {
    if (results.length >= n) break;
    if (t?.Text && t?.FirstURL) results.push({ title: t.Text.split(" - ")[0].slice(0, 90), url: t.FirstURL, snippet: t.Text });
  }
  if (!results.length) throw new Error("DuckDuckGo Instant API had no answer for this query");
  return { source: "DuckDuckGo Instant", results };
}

export async function webSearch({ query, count = 6 } = {}) {
  if (!query || typeof query !== "string") throw new Error("web_search requires a string `query`.");
  const n = Math.min(Math.max(Number(count) || 6, 1), 10);
  const attempts = [];
  let found = null;
  for (const fn of [searchBing, searchDdgLite, searchDdgInstant]) {
    try {
      found = await fn(query, n);
      break;
    } catch (e) {
      attempts.push(`${fn.name}: ${e.message}`);
    }
  }
  if (!found) {
    throw new Error(
      `All search providers failed for "${query}":\n- ${attempts.join("\n- ")}\n` +
      "Tip: try different keywords, or use web_fetch on a known URL directly.",
    );
  }
  const results = found.results;
  return (
    `Search results for "${query}" (via ${found.source}):\n\n` +
    results.map((r, idx) => `${idx + 1}. ${r.title}\n   ${r.url}\n   ${r.snippet}`).join("\n\n")
  );
}

// ---------- web_fetch ----------
export async function webFetch({ url, prompt } = {}) {
  if (!url || typeof url !== "string") throw new Error("web_fetch requires a string `url`.");
  const target = await assertPublicUrl(url);
  const res = await fetch(target.toString(), {
    headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,text/plain" },
    redirect: "follow",
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw new Error(`Fetch failed for ${target.href}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const html = buf.subarray(0, MAX_FETCH_BYTES).toString("utf-8");
  const ctype = res.headers.get("content-type") ?? "";

  let title = "";
  const tm = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (tm) title = decodeEntities(tm[1]).trim().replace(/\s+/g, " ");

  let text = ctype.includes("text/plain") || ctype.includes("application/json")
    ? html.slice(0, MAX_TEXT_CHARS)
    : htmlToText(html);

  // Prefer main content when present, to cut nav boilerplate.
  const main = html.match(/<main[\s\S]*?<\/main>/i) ?? html.match(/<article[\s\S]*?<\/article>/i);
  if (main) {
    const mainText = htmlToText(main[0]);
    if (mainText.length > 200) text = mainText;
  }
  text = text.slice(0, MAX_TEXT_CHARS);
  const focus = prompt ? `\nFocus / question to answer from this page: ${prompt}` : "";
  return `URL: ${target.href}\nTitle: ${title || "(none)"}${focus}\n\n--- PAGE TEXT ---\n${text}`;
}

// ---------- calculator ----------
export function calculator({ expression } = {}) {
  if (typeof expression !== "string" || !expression.trim()) {
    throw new Error("calculator requires a string `expression`.");
  }
  const expr = expression.replace(/,/g, "").replace(/[x×]/gi, "*").replace(/÷/g, "/").replace(/\^/g, "**");
  if (!/^[0-9+\-*/().\s%*]+$/.test(expr)) {
    throw new Error("calculator only accepts numbers and + - * / ( ) % operators.");
  }
  // Sanitized charset above => no identifiers possible; still never eval untrusted beyond this allowlist.
  const value = Function(`"use strict"; return (${expr});`)();
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`Result is not a finite number: ${value}`);
  return `${expression} = ${value}`;
}

export function datetimeNow() {
  const now = new Date();
  return `Current UTC time: ${now.toISOString()}\nUnix ms: ${now.getTime()}\nLocal timezone offset (server): ${now.getTimezoneOffset()} minutes`;
}

export const TOOL_IMPLS = {
  web_search: webSearch,
  web_fetch: webFetch,
  fetch_url: webFetch,
  calculator,
  datetime_now: datetimeNow,
};

export const TOOL_DEFS = [
  {
    type: "function",
    function: {
      name: "web_search",
      description:
        "Search the web for current information (Bing, with DuckDuckGo fallbacks; no API key). Use this whenever the answer may have changed, is niche/factual, or you need sources. Returns titles, URLs and snippets.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Search query keywords" },
          count: { type: "integer", description: "Number of results, 1-10 (default 6)" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_fetch",
      description:
        "Fetch and read a URL's readable text content. Use after web_search to read a promising result in depth, or when the user gives you a URL.",
      parameters: {
        type: "object",
        properties: {
          url: { type: "string", description: "Full http(s) URL to fetch" },
          prompt: { type: "string", description: "Optional: what to look for on the page" },
        },
        required: ["url"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "calculator",
      description: "Evaluate an arithmetic expression safely. Use for any non-trivial math instead of mental arithmetic.",
      parameters: {
        type: "object",
        properties: {
          expression: { type: "string", description: "e.g. '(1240*1.19)/7' — numbers and + - * / ( ) % only" },
        },
        required: ["expression"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "datetime_now",
      description: "Get the current date and time (UTC) from the host clock.",
      parameters: { type: "object", properties: {} },
    },
  },
];
