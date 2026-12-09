import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { environment: "node" },
  resolve: {
    alias: {
      // Connector modules import "server-only", which throws outside Next's server build.
      "server-only": path.resolve(__dirname, "src/test/empty-module.ts"),
      "@": path.resolve(__dirname, "src"),
    },
  },
});
