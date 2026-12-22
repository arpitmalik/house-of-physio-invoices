import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Served from https://<user>.github.io/<repo>/ on GitHub Pages, so use relative paths.
export default defineConfig({
  base: "./",
  plugins: [react()],
  // One personal tool: the PDF engine and fonts are big, and that is fine here.
  build: { chunkSizeWarningLimit: 2500 },
  test: { environment: "node" },
});
