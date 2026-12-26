import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  root: "web",
  build: { outDir: "../dist/public", emptyOutDir: true },
  server: {
    // Keep private server data (including photo references) outside Vite.
    fs: { allow: [".", "../shared", "../node_modules"] },
    proxy: {
      "/api": "http://127.0.0.1:3000",
      "/socket.io": { target: "http://127.0.0.1:3000", ws: true },
      "/health": "http://127.0.0.1:3000",
    },
  },
});
