import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// A relative base keeps the build working from any folder or host. Routing uses the URL hash,
// so a plain static file server needs no rewrite rules.
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: { sourcemap: false, target: "es2022" },
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "node",
  },
});
