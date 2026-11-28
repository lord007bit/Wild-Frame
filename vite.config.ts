import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { viteSingleFile } from "vite-plugin-singlefile";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), viteSingleFile()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  // Allow the Arena preview host (proxied under *.e2b.app) to load the dev
  // server; Vite rejects unknown hosts by default, which would break the
  // live preview.
  server: {
    allowedHosts: [".e2b.app", "localhost"],
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
