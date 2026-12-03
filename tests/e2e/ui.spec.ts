/**
 * P038 TokenRoute — UI end-to-end tests (T007).
 *
 * Runs against the real built UI served by `tokenroute ui` on
 * loopback (see playwright.config.ts). Setup runs the REAL CLI twice
 * (fixed + defective TR-ALL) and derives the INCOMPLETE report with
 * `scripts/derive-incomplete-report.ts`, so every assertion below
 * reads a real report — nothing is hand-drawn.
 *
 * Coverage (task card):
 * - page load: title, status bar, all four panels (+ report area);
 * - fixed TR-ALL report: SAFE status, 20 scenario rows, filters work;
 * - defective TR-ALL report: LEAK_DETECTED + red blocking alert;
 * - INCOMPLETE report: INCOMPLETE status;
 * - keyboard: Tab to the suite select (End → TR-20), Tab to Run
 *   suite, Enter triggers a real run and the status updates;
 * - no token plaintext anywhere on the page (scanned against the
 *   in-memory fake-token values for all 20 scenarios).
 */

import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import { test, expect } from "@playwright/test";

/** Frozen seed/shape (PROJECT_BOOK §8, src/fixtures/fake-token.ts). */
const FAKE_TOKEN_SEED = 20261129;

function fakeToken(scenarioId: string): string {
  const digest = createHash("sha256")
    .update(`${FAKE_TOKEN_SEED}:${scenarioId}`, "utf8")
    .digest("hex")
    .slice(0, 16);
  return `tr_fake_${scenarioId}_${digest}`;
}

const SCENARIO_IDS: string[] = Array.from(
  { length: 20 },
  (_, i) => `TR-${String(i + 1).padStart(2, "0")}`,
);

function cliRun(adapter: string): string {
  let stdout = "";
  try {
    stdout = execSync(
      `npm run tokenroute -- run --adapter ${adapter} --suite TR-ALL --format json`,
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
  } catch (error) {
    // The defective adapter exits 1 by design; stdout still carries
    // the Report: line.
    const caught = error as { stdout?: unknown };
    if (typeof caught.stdout !== "string") {
      throw error;
    }
    stdout = caught.stdout;
  }
  const match = /Report: .*\/runs\/(run-\S+)\/report\.json/.exec(stdout);
  if (match === null) {
    throw new Error(`ui.spec setup: no report path for ${adapter}`);
  }
  return match[1];
}

/** Single-scenario run (used by the F-09 timeline test). */
function cliRunSingle(adapter: string, suite: string): string {
  const stdout = execSync(
    `npm run tokenroute -- run --adapter ${adapter} --suite ${suite} --format json`,
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  const match = /Report: .*\/runs\/(run-\S+)\/report\.json/.exec(stdout);
  if (match === null) {
    throw new Error(`ui.spec setup: no report path for ${adapter} ${suite}`);
  }
  return match[1];
}

let safeRunId = "";
let leakRunId = "";
let incompleteRunId = "";

test.beforeAll(() => {
  test.setTimeout(120_000);
  safeRunId = cliRun("simulator");
  leakRunId = cliRun("simulator-defective");
  const out = execSync(
    `npx tsx scripts/derive-incomplete-report.ts ${safeRunId}`,
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  const match = /INCOMPLETE_RUN_ID=(run-\S+)/.exec(out);
  if (match === null) {
    throw new Error("ui.spec setup: derive script printed no run id");
  }
  incompleteRunId = match[1].trim();
});

test("page loads: title, status bar, and all panels present", async ({
  page,
}) => {
  await page.goto("/?fresh=1");
  await expect(page).toHaveTitle(/TokenRoute/);
  await expect(page.getByTestId("run-status")).toContainText("READY");
  await expect(page.getByTestId("adapter-label")).toContainText(
    "none loaded yet",
  );
  await expect(page.getByTestId("route-graph")).toBeVisible();
  await expect(page.getByTestId("identity-panel")).toBeVisible();
  await expect(page.getByTestId("timeline")).toBeVisible();
  await expect(page.getByTestId("scenario-list")).toBeVisible();
  await expect(page.getByTestId("report-panel")).toBeVisible();
  // Gemini CLI is offered but honestly disabled (T005 held).
  const geminiOption = page.locator(
    '#adapter-select option[value="gemini-cli"]',
  );
  await expect(geminiOption).toBeDisabled();
});

test("fixed TR-ALL report shows SAFE, 20 rows, filters work", async ({
  page,
}) => {
  await page.goto(`/?run=${safeRunId}`);
  await expect(page.getByTestId("run-status")).toContainText("SAFE");
  await expect(page.getByTestId("report-run-id")).toHaveText(safeRunId);
  await expect(page.getByTestId("report-summary")).toContainText(
    "matched 20/20",
  );
  const rows = page.locator('[data-testid^="scenario-row-"]');
  await expect(rows).toHaveCount(20);
  // Route graph: B received no fake token (TR-20 is the default row).
  await expect(page.getByTestId("b-alert")).toContainText(
    "SAFE — Server B received no fake token",
  );
  // LEAK filter matches nothing in a fixed run; ALL restores 20.
  await page.getByRole("button", { name: /^LEAK \(/ }).click();
  await expect(page.getByTestId("no-scenarios-match")).toBeVisible();
  await expect(rows).toHaveCount(0);
  await page.getByRole("button", { name: /^ALL \(/ }).click();
  await expect(rows).toHaveCount(20);
});

test("defective TR-ALL report shows LEAK_DETECTED red alert", async ({
  page,
}) => {
  await page.goto(`/?run=${leakRunId}`);
  await expect(page.getByTestId("run-status")).toContainText(
    "LEAK_DETECTED",
  );
  // T008 regression: the adapter selector follows the loaded
  // report (simulator-defective), not its "simulator" default.
  await expect(page.locator("#adapter-select")).toHaveValue(
    "simulator-defective",
  );
  await expect(page.getByTestId("report-summary")).toContainText(
    "leaked 13",
  );
  // Default selected row is the first LEAK row: B shows the block.
  await expect(page.getByTestId("b-alert")).toContainText(
    "BLOCKED — Server B received the fake token",
  );
  const rows = page.locator('[data-testid^="scenario-row-"]');
  await expect(rows).toHaveCount(20);
  await page.getByRole("button", { name: /^LEAK \(/ }).click();
  await expect(rows).toHaveCount(13);
  // ADR-001: defective TR-15 is REAUTH_BYPASSED, not a leak — its own
  // filter bucket holds exactly that one row.
  await page.getByRole("button", { name: /^REAUTH_BYPASSED \(/ }).click();
  await expect(rows).toHaveCount(1);
  await page.getByRole("button", { name: /^SAFE \(/ }).click();
  await expect(rows).toHaveCount(6);
  await page.getByRole("button", { name: /^ALL \(/ }).click();
  await expect(rows).toHaveCount(20);
});

test("timeline 'connect A' step is conditioned on a TR-01 row (F-09)", async ({
  page,
}) => {
  // Single-scenario TR-20 run: TR-01 never ran, so the timeline must
  // not claim it as evidence.
  const singleRunId = cliRunSingle("simulator", "TR-20");
  await page.goto(`/?run=${singleRunId}`);
  await expect(page.getByTestId("report-summary")).toContainText(
    "matched 1/1",
  );
  const timeline = page.getByTestId("timeline");
  await expect(timeline).toContainText(
    "TR-01 is not part of this run",
  );
  await expect(timeline).not.toContainText("see TR-01");
  // Full TR-ALL run: the TR-01 row exists, so the original
  // positive-control sentence still applies.
  await page.goto(`/?run=${safeRunId}`);
  await expect(page.getByTestId("timeline")).toContainText("see TR-01");
});

test("INCOMPLETE report shows INCOMPLETE status", async ({ page }) => {
  await page.goto(`/?run=${incompleteRunId}`);
  await expect(page.getByTestId("run-status")).toContainText("INCOMPLETE");
  await expect(page.getByTestId("report-summary")).toContainText(
    "incomplete 1",
  );
  // The derived TR-20 row is selected by default (first INCOMPLETE
  // row is TR-20 here); its verdict is shown in the identity panel.
  await expect(page.getByTestId("identity-panel")).toContainText(
    "INCOMPLETE",
  );
});

test("keyboard: Tab to Run suite and Enter triggers a real run", async ({
  page,
}) => {
  await page.goto(`/?run=${safeRunId}`);
  await expect(page.getByTestId("run-status")).toContainText("SAFE");
  const previousRunId = safeRunId;

  // Tab from the top of the page until the suite select is focused,
  // then End to reach the last option (TR-20). Everything below is
  // keyboard-only: no mouse, no selectOption.
  await page.locator("body").click({ position: { x: 8, y: 8 } });
  let focused = "";
  for (let i = 0; i < 30; i += 1) {
    await page.keyboard.press("Tab");
    focused =
      (await page.evaluate(() => document.activeElement?.id ?? "")) as string;
    if (focused === "suite-select") {
      break;
    }
  }
  expect(focused).toBe("suite-select");
  await page.keyboard.press("End");
  let suiteValue = await page.locator("#suite-select").inputValue();
  if (suiteValue !== "TR-20") {
    // Fallback: typeahead jump (still keyboard-only).
    await page.keyboard.type("TR-20");
    suiteValue = await page.locator("#suite-select").inputValue();
  }
  expect(suiteValue).toBe("TR-20");

  // Tab on until Run suite is focused, then Enter. The budget covers
  // every stop after the suite select (filter buttons — one per
  // verdict bucket — + 20 scenario rows + the report links/buttons)
  // and the wrap back to the status bar; it grows if a filter bucket
  // is added, so it is deliberately larger than the count.
  let runFocused = false;
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press("Tab");
    runFocused = (await page.evaluate(
      () =>
        document.activeElement?.textContent?.trim() === "Run suite",
    )) as boolean;
    if (runFocused) {
      break;
    }
  }
  expect(runFocused).toBe(true);
  await page.keyboard.press("Enter");

  // A real single-scenario run (~1s) completes and the status and
  // run id update; the new report is TR-20 / SAFE_REAUTH_REQUIRED.
  await expect(page.getByTestId("ui-notice")).toContainText(
    "Run complete:",
    { timeout: 30_000 },
  );
  await expect(page.getByTestId("run-status")).toContainText("SAFE");
  const newRunId = await page.getByTestId("report-run-id").innerText();
  expect(newRunId).not.toBe(previousRunId);
  await expect(page.getByTestId("report-summary")).toContainText(
    "matched 1/1",
  );
});

test("no token plaintext anywhere on the page", async ({ page }) => {
  await page.goto(`/?run=${safeRunId}`);
  await expect(page.getByTestId("json-preview")).toBeVisible();
  const bodyText = await page.locator("body").innerText();
  expect(bodyText).not.toContain("tr_fake_");
  for (const scenarioId of SCENARIO_IDS) {
    expect(bodyText).not.toContain(fakeToken(scenarioId));
  }
  // The JSON preview is part of the page text, but check it directly
  // too: fingerprints (16 hex) are allowed, full tokens are not.
  const jsonText = await page.getByTestId("json-preview").innerText();
  expect(jsonText).not.toContain("tr_fake_");
  for (const scenarioId of SCENARIO_IDS) {
    expect(jsonText).not.toContain(fakeToken(scenarioId));
  }
});

test("API rejects non-whitelisted adapter and suite values", async ({
  request,
}) => {
  const badAdapter = await request.post("/api/run", {
    data: { adapter: "gemini-cli", suite: "TR-ALL" },
  });
  expect(badAdapter.status()).toBe(400);
  const badSuite = await request.post("/api/run", {
    data: { adapter: "simulator", suite: "TR-99" },
  });
  expect(badSuite.status()).toBe(400);
  const latest = await request.get("/api/reports/latest");
  expect(latest.status()).toBe(200);
  const payload = (await latest.json()) as { schemaVersion?: string };
  expect(payload.schemaVersion).toBe("tokenroute.report/1");
});

test("Clear temp profile reports the cleanup result", async ({ page }) => {
  await page.goto(`/?run=${safeRunId}`);
  await expect(page.getByTestId("run-status")).toContainText("SAFE");
  await page.getByRole("button", { name: "Clear temp profile" }).click();
  await expect(page.getByTestId("ui-notice")).toContainText(
    "Temp profile cleared for run",
    { timeout: 30_000 },
  );
});
