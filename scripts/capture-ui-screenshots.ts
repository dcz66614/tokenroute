#!/usr/bin/env tsx
/**
 * P038 TokenRoute — capture the four T007 UI screenshots (T007).
 *
 * Produces, in `evidence/screenshots/`:
 * - `ui-pre-run.png` — pre-run (READY) state, `/?fresh=1`.
 * - `ui-safe.png` — fixed-adapter TR-ALL report (SAFE).
 * - `ui-leak.png` — defective-adapter TR-ALL report (LEAK_DETECTED).
 * - `ui-incomplete.png` — INCOMPLETE report (derived, see below).
 * - `README.md` — the run id behind each screenshot + method.
 *
 * Method (all local, loopback only):
 * 1. Runs the real CLI twice (`simulator` and `simulator-defective`,
 *    suite TR-ALL) and records the two real run ids.
 * 2. Derives the INCOMPLETE report from the fixed run with
 *    `scripts/derive-incomplete-report.ts` (T002 core verdict, not
 *    hand-written — see that script's header).
 * 3. Builds the UI, starts `tokenroute ui` on 127.0.0.1:4173, and
 *    screenshots each state with Playwright Chromium (viewport
 *    1440x900, full page). No hand-drawn data: every panel shows a
 *    real report loaded through `?run=<runId>`.
 *
 * Usage: `npx tsx scripts/capture-ui-screenshots.ts`
 * (run from the project root; requires `npm ci` first).
 */

import { execSync, spawn, type ChildProcess } from "node:child_process";
import { writeFile, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const ROOT = process.cwd();
const PORT = 4173;
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS_DIR = join(ROOT, "evidence", "screenshots");

function runCli(adapter: string): string {
  let stdout = "";
  try {
    stdout = execSync(
      `npm run tokenroute -- run --adapter ${adapter} --suite TR-ALL --format json`,
      { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
  } catch (error) {
    // The defective adapter exits 1 by design (leak detected); its
    // stdout still carries the Report: line.
    const caught = error as { stdout?: unknown; status?: unknown };
    if (typeof caught.stdout === "string") {
      stdout = caught.stdout;
    } else {
      throw error;
    }
  }
  const match = /Report: (.*\.tokenroute\/runs\/(run-\S+)\/report\.json)/.exec(stdout);
  if (match === null) {
    throw new Error(`capture: no report path in CLI output for ${adapter}`);
  }
  return match[2];
}

function deriveIncomplete(sourceRunId: string): string {
  const out = execSync(
    `npx tsx scripts/derive-incomplete-report.ts ${sourceRunId}`,
    { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  const match = /INCOMPLETE_RUN_ID=(run-\S+)/.exec(out);
  if (match === null) {
    throw new Error("capture: derive script printed no run id");
  }
  return match[1].trim();
}

async function waitForServer(url: string, attempts = 60): Promise<void> {
  for (let i = 0; i < attempts; i += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return;
      }
    } catch {
      // Not up yet.
    }
    await new Promise((done) => setTimeout(done, 500));
  }
  throw new Error(`capture: server at ${url} did not come up`);
}

async function main(): Promise<void> {
  const startedAt = new Date().toISOString();
  const safeRunId = runCli("simulator");
  const leakRunId = runCli("simulator-defective");
  const incompleteRunId = deriveIncomplete(safeRunId);
  console.log(`safe=${safeRunId} leak=${leakRunId} incomplete=${incompleteRunId}`);

  execSync("npm run build", { cwd: ROOT, stdio: "inherit" });

  const server: ChildProcess = spawn(
    process.execPath,
    [
      resolve(ROOT, "node_modules", "tsx", "dist", "cli.mjs"),
      resolve(ROOT, "src", "cli", "index.ts"),
      "ui",
      "--port",
      String(PORT),
    ],
    { cwd: ROOT, stdio: "ignore" },
  );
  let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
  try {
    await waitForServer(`${BASE}/`);
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const shots: Array<{ file: string; url: string; runId: string; note: string }> = [
      {
        file: "ui-pre-run.png",
        url: `${BASE}/?fresh=1`,
        runId: "(no report loaded)",
        note: "Pre-run READY state: no report loaded, empty panels.",
      },
      {
        file: "ui-safe.png",
        url: `${BASE}/?run=${safeRunId}`,
        runId: safeRunId,
        note: "Fixed-adapter (simulator) TR-ALL report: 20/20 matched, SAFE.",
      },
      {
        file: "ui-leak.png",
        url: `${BASE}/?run=${leakRunId}`,
        runId: leakRunId,
        note: "Defective-adapter (simulator-defective) TR-ALL report: 13 leaked rows, LEAK_DETECTED.",
      },
      {
        file: "ui-incomplete.png",
        url: `${BASE}/?run=${incompleteRunId}`,
        runId: incompleteRunId,
        note: "INCOMPLETE report derived from the fixed run (TR-20 verdict set to INCOMPLETE by the T002 core via scripts/derive-incomplete-report.ts; timestamps kept from the source run).",
      },
    ];
    await mkdir(SHOTS_DIR, { recursive: true });
    for (const shot of shots) {
      await page.goto(shot.url, { waitUntil: "networkidle" });
      await page.waitForSelector("[data-testid='run-status']");
      // Let the report load and the panels settle.
      await page.waitForTimeout(500);
      await page.screenshot({
        path: join(SHOTS_DIR, shot.file),
        fullPage: true,
      });
      console.log(`captured ${shot.file} (${shot.runId})`);
    }
    const readme = [
      "# T007 UI screenshots",
      "",
      `Captured: ${startedAt} (UTC) by \`scripts/capture-ui-screenshots.ts\`.`,
      "Method: real CLI runs (loopback only) loaded through `?run=<runId>`; ",
      "Playwright Chromium, viewport 1440x900, full page. No hand-drawn data.",
      "",
      "| Screenshot | Report source (runId) | State shown |",
      "|---|---|---|",
      `| ui-pre-run.png | (no report loaded — \`/?fresh=1\`) | READY, empty panels |`,
      `| ui-safe.png | ${safeRunId} | SAFE (fixed adapter, TR-ALL, 20/20 matched) |`,
      `| ui-leak.png | ${leakRunId} | LEAK_DETECTED (defective adapter, TR-ALL, 13 leaked rows) |`,
      `| ui-incomplete.png | ${incompleteRunId} | INCOMPLETE (derived from ${safeRunId}: TR-20 verdict set to INCOMPLETE by the T002 core via \`scripts/derive-incomplete-report.ts\`; source timestamps kept; \`latest.txt\` untouched) |`,
      "",
      "Notes",
      "- The SAFE and LEAK reports are real CLI runs (`npm run tokenroute -- run --adapter <simulator|simulator-defective> --suite TR-ALL`).",
      "- No CLI run can honestly produce an INCOMPLETE verdict (the simulator always completes its evidence), so the INCOMPLETE screenshot uses a schema-valid report derived from the real fixed run — see the derive script's header for the exact method.",
      "- The screenshots show token fingerprints only, never token plaintext.",
      "",
    ].join("\n");
    await writeFile(join(SHOTS_DIR, "README.md"), readme, "utf8");
    console.log("wrote evidence/screenshots/README.md");
  } finally {
    if (browser !== null) {
      await browser.close();
    }
    server.kill("SIGTERM");
  }
}

await main();
