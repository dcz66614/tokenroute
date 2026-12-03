import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// TokenRoute local UI only. Dev server binds loopback only; no remote
// fonts/scripts, no telemetry. See SECURITY.md.
export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts", "tests/adapters/**/*.test.ts"],
    exclude: ["tests/e2e/**", "node_modules/**"],
  },
});
