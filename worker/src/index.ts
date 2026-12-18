import { env } from "cloudflare:workers";

/**
 * UNBOUND direct-mode proxy.
 *
 * The static GitHub Pages build talks to THIS worker (a generic public
 * URL baked into the site), never to the Ollama/Kaggle tunnel directly.
 * The real Ollama origin is a Worker secret (OLLAMA_ORIGIN) that exists
 * only in Cloudflare — it is not in this repo and not in the JS bundle.
 *
 * Routes (browser-facing):
 *   GET  /api/tags    -> origin /api/tags
 *   GET  /api/models  -> origin /api/tags   (same {models:[...]} shape)
 *   POST /api/chat    -> origin /api/chat   (streaming passthrough)
 *   GET  /api/health  -> synthetic, built from origin /api/tags
 */

const ALLOWED_ORIGINS = [
	"https://unbound.astatine.dpdns.org",
	"http://localhost:5173",
	"http://127.0.0.1:5173",
];

const json = (body: unknown, status = 200, corsOrigin = "*") =>
	new Response(JSON.stringify(body), {
		status,
		headers: {
			"Content-Type": "application/json",
			"Access-Control-Allow-Origin": corsOrigin,
			"Access-Control-Allow-Methods": "GET, POST, OPTIONS",
			"Access-Control-Allow-Headers": "Content-Type, Authorization",
			Vary: "Origin",
		},
	});

export default {
	async fetch(request: Request): Promise<Response> {
		const { OLLAMA_ORIGIN } = env as unknown as { OLLAMA_ORIGIN?: string };
		const originHeader = request.headers.get("Origin");
		const browserOrigin = originHeader && ALLOWED_ORIGINS.includes(originHeader) ? originHeader : null;

		if (originHeader && !browserOrigin) {
			return json({ error: "origin not allowed" }, 403);
		}
		const corsOrigin = browserOrigin ?? "*";

		if (request.method === "OPTIONS") {
			return new Response(null, {
				status: 204,
				headers: {
					"Access-Control-Allow-Origin": corsOrigin,
					"Access-Control-Allow-Methods": "GET, POST, OPTIONS",
					"Access-Control-Allow-Headers": "Content-Type, Authorization",
					"Access-Control-Max-Age": "43200",
					Vary: "Origin",
				},
			});
		}

		if (!OLLAMA_ORIGIN) {
			return json({ ok: false, error: "proxy not configured" }, 500, corsOrigin);
		}
		const upstream = OLLAMA_ORIGIN.replace(/\/$/, "");
		const path = new URL(request.url).pathname;

		if (path === "/api/health") {
			const started = Date.now();
			try {
				const res = await fetch(`${upstream}/api/tags`);
				if (!res.ok) throw new Error(`upstream HTTP ${res.status}`);
				const data = (await res.json()) as { models?: { name: string }[] };
				const models = (data.models ?? []).map((m) => m.name);
				return json(
					{
						ok: true,
						ollamaBase: "",
						upstreamConfigured: true,
						latencyMs: Date.now() - started,
						models,
						defaultModel: models[0] ?? "",
						tools: [],
					},
					200,
					corsOrigin,
				);
			} catch {
				return json(
					{
						ok: false,
						ollamaBase: "",
						upstreamConfigured: true,
						latencyMs: Date.now() - started,
						models: [],
						defaultModel: "",
						error: "model upstream unreachable",
						tools: [],
					},
					200,
					corsOrigin,
				);
			}
		}

		const route =
			path === "/api/chat" || path === "/api/tags" || path === "/api/models"
				? path === "/api/models"
					? "/api/tags"
					: path
				: null;
		if (!route) return json({ error: "not found" }, 404, corsOrigin);

		const needsBody = request.method === "POST";
		const upstreamRes = await fetch(`${upstream}${route}`, {
			method: request.method,
			headers: { "Content-Type": "application/json" },
			body: needsBody ? request.body : undefined,
			redirect: "manual",
		});
		return new Response(upstreamRes.body, {
			status: upstreamRes.status,
			headers: {
				"Content-Type": upstreamRes.headers.get("Content-Type") ?? "application/json",
				"Access-Control-Allow-Origin": corsOrigin,
				"Access-Control-Allow-Methods": "GET, POST, OPTIONS",
				"Access-Control-Allow-Headers": "Content-Type, Authorization",
				"Cache-Control": "no-store",
				Vary: "Origin",
			},
		});
	},
} satisfies ExportedHandler;
