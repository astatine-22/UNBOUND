import { defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "unbound-direct",
		compatibilityDate: "2026-12-08",
		entrypoint,
	},
});
