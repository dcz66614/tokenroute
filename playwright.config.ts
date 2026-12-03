import { defineConfig } from "@playwright/test";

// E2E tests run against the real built UI served by `tokenroute ui`
// on loopback only (127.0.0.1:4173) — the same server the user runs,
// including its /api/* routes. The webServer command builds first so
// the served `dist/` always matches the current source. Browsers are
// installed via `npx playwright install chromium` (T001 records
// whether that succeeded on this VM).
export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:4173",
  },
  webServer: {
    command: "npm run build && npm run tokenroute -- ui --port 4173",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
