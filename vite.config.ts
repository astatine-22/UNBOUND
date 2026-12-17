import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Dev: Vite proxies /api -> Express agent server (port 8789), which proxies Ollama.
// Prod: `npm run build` + `npm start` — Express serves dist/ and the API on one port.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      "/api": { target: "http://localhost:8789", changeOrigin: true },
    },
  },
});
