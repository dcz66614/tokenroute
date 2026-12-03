#!/usr/bin/env tsx
/**
 * verify:privacy — real privacy / secret-scan gate (T008).
 *
 * Hardened from the T001 placeholder: every check below is a real
 * assertion and ANY failure exits non-zero. There is no
 * unconditional-pass path left in this script. Hit reports NEVER
 * print a matched secret value — only file, line number and pattern
 * name (a fake token is still a token-shaped value and must not be
 * echoed into a log).
 *
 * Checks:
 * (a) Fake-token plaintext scan. The 20 real fake-token values for
 *     TR-01…TR-20 are recomputed in memory with the T003 generator
 *     (`generateFakeToken`, seed 20261129) and every text file under
 *     the scanned roots is searched for any of them. Scanned roots:
 *     `evidence/`, `handoffs/`, `.tokenroute/runs/` (all run
 *     reports), `docs/`, `review/`, `src/`, `tests/`, `scripts/` (except the
 *     two gate scripts themselves — see below) and the worktree
 *     top-level `*.md` files. Binary files (by extension and by
 *     NUL-byte probe) are skipped, as are `node_modules/`, `dist/`,
 *     `.git/` and `.tokenroute/tmp/`. Any file containing any
 *     generated token value fails.
 *     Exclusion note: `scripts/verify-privacy.ts` (this file) and
 *     `scripts/verify-offline.ts` are excluded from the scan
 *     because they hold the secret-pattern table itself by design;
 *     the exclusion is logged, not silent.
 * (b) Generic secret-pattern scan over the same files. Pattern
 *     table (name → what it catches):
 *       bearer-token   — `Authorization: Bearer <non-placeholder value>`
 *                         (placeholders `<...>` / `[...]` excluded)
 *       openai-key     — `sk-<20+ alphanumerics>` (incl. `sk-proj-…`)
 *       github-token   — `ghp_/gho_/ghu_/ghs_/ghr_…` or `github_pat_…`
 *       aws-access-key — `AKIA` + 16 uppercase alphanumerics
 *       private-key    — `-----BEGIN … PRIVATE KEY-----` block header
 *       slack-token    — `xox[baprs]-…`
 *     Any hit fails and is reported as file:line:pattern-name.
 * (c) Template-vs-value distinction. The literal format string
 *     `tr_fake_<scenarioId>_<digest>` is documentation of the token
 *     shape (PROJECT_BOOK §8), not a leak: it contains no digest
 *     value and does not match the concrete-value test in (a)
 *     (concrete values are `tr_fake_<id>_<16 hex>`). The gate
 *     counts template occurrences, verifies the template string
 *     itself is NOT one of the generated values, and logs the
 *     count with the method — a template hit never fails the gate
 *     and is never reported as a secret hit.
 * (d) Latest-report check (fail-closed: no run report at all is a
 *     failure — run the suite first). The latest report (via
 *     `readLatestReport`) must have `tokenPlaintextPersisted`
 *     exactly `false`; every scenario row must carry a
 *     `tokenFingerprint` of exactly 16 lowercase hex chars; the
 *     report's only token-related keys must be
 *     `tokenFingerprint`, `tokenPlaintextPersisted` and the frozen
 *     schema boolean `fakeTokenMatched` (no other key containing
 *     "token" may exist at any depth); and the
 *     serialized report must contain none of the 20 generated
 *     token values (re-checked in memory, independent of (a)).
 *
 * Exit codes: 0 = all checks pass (0 hits); 1 = any check failed
 * or any secret hit found.
 */

import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { generateFakeToken } from "../src/fixtures/fake-token.js";
import { SCENARIOS } from "../src/fixtures/scenarios.js";
import { readLatestReport } from "../src/reports/run-store.js";

/** Worktree root (this script lives in `<root>/scripts/`). */
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** The format-documentation string: shape, not a value (see (c)). */
const TEMPLATE_STRING = "tr_fake_<scenarioId>_<digest>";

const SCAN_ROOTS = [
  "evidence",
  "handoffs",
  "docs",
  "review",
  "src",
  "tests",
  "scripts",
] as const;

const EXCLUDED_FILES = new Set([
  join("scripts", "verify-privacy.ts"),
  join("scripts", "verify-offline.ts"),
]);

const EXCLUDED_DIRS = new Set([
  "node_modules",
  "dist",
  ".git",
  "tmp",
]);

const BINARY_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".zip",
  ".gz",
  ".pdf",
  ".woff",
  ".woff2",
  ".ttf",
  ".mp4",
]);

const FINGERPRINT_PATTERN = /^[0-9a-f]{16}$/;

type SecretPattern = {
  name: string;
  regex: RegExp;
  catches: string;
};

/** Generic secret-pattern table (b). */
const SECRET_PATTERNS: SecretPattern[] = [
  {
    name: "bearer-token",
    regex: /Authorization:\s*Bearer\s+(?![<\[])[A-Za-z0-9\-_~+/=]{8,}/,
    catches: "Authorization: Bearer <non-placeholder value>",
  },
  {
    name: "openai-key",
    regex: /sk-[A-Za-z0-9]{20,}/,
    catches: "sk-<20+ alphanumerics> (OpenAI-style key)",
  },
  {
    name: "github-token",
    regex: /(?:ghp_|gho_|ghu_|ghs_|ghr_|github_pat_)[A-Za-z0-9_]{10,}/,
    catches: "ghp_/gho_/… or github_pat_ token",
  },
  {
    name: "aws-access-key",
    regex: /AKIA[0-9A-Z]{16}/,
    catches: "AKIA + 16 uppercase alphanumerics",
  },
  {
    name: "private-key",
    regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
    catches: "PEM private-key block header",
  },
  {
    name: "slack-token",
    regex: /xox[baprs]-[A-Za-z0-9-]{10,}/,
    catches: "xox[baprs]- token",
  },
];

type Hit = {
  file: string;
  line: number;
  pattern: string;
};

const failures: string[] = [];
const hits: Hit[] = [];

async function collectFiles(dir: string, out: string[]): Promise<void> {
  let entries: Array<{ name: string; isDirectory: () => boolean }>;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (EXCLUDED_DIRS.has(entry.name)) {
      continue;
    }
    const full = join(dir, entry.name);
    const rel = relative(ROOT, full);
    if (entry.isDirectory()) {
      await collectFiles(full, out);
    } else if (!EXCLUDED_FILES.has(rel)) {
      out.push(full);
    }
  }
}

function isProbablyText(buffer: Buffer, file: string): boolean {
  if (BINARY_EXTENSIONS.has(extname(file).toLowerCase())) {
    return false;
  }
  // NUL byte in the first 8 KiB = binary.
  const head = buffer.subarray(0, 8192);
  return !head.includes(0);
}

function tokenKeysOtherThanAllowed(value: unknown, path: string): string[] {
  const bad: string[] = [];
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      bad.push(...tokenKeysOtherThanAllowed(item, `${path}[${index}]`)),
    );
    return bad;
  }
  if (value !== null && typeof value === "object") {
    for (const [key, child] of Object.entries(
      value as Record<string, unknown>,
    )) {
      if (
        key.toLowerCase().includes("token") &&
        key !== "tokenFingerprint" &&
        key !== "tokenPlaintextPersisted" &&
        key !== "fakeTokenMatched"
      ) {
        bad.push(`${path}.${key}`);
      }
      bad.push(...tokenKeysOtherThanAllowed(child, `${path}.${key}`));
    }
  }
  return bad;
}

async function main(): Promise<void> {
  // Recompute this run's real fake-token values in memory (a).
  const scenarioIds = SCENARIOS.map((s) => s.scenarioId);
  const fakeTokens = scenarioIds.map((id) => generateFakeToken(id));
  console.log(
    `verify:privacy: recomputed ${fakeTokens.length} fake-token values in memory (scenarios ${scenarioIds[0]}..${scenarioIds[scenarioIds.length - 1]}); values are never printed or written to disk`,
  );

  // (c) Template-vs-value distinction, checked first so the method
  // is on the record before any scan result is reported.
  if (fakeTokens.includes(TEMPLATE_STRING)) {
    failures.push("c");
    console.log(
      "verify:privacy: [FAIL] (c) template string equals a generated token value (impossible by construction — generator changed?)",
    );
  } else {
    console.log(
      `verify:privacy: (c) template string ${JSON.stringify(TEMPLATE_STRING)} is format documentation only (no digest value; does not match any generated value)`,
    );
  }

  // Collect files from the scanned roots.
  const files: string[] = [];
  for (const root of SCAN_ROOTS) {
    await collectFiles(join(ROOT, root), files);
  }
  // `.tokenroute/runs/` (run reports) and top-level markdown files.
  await collectFiles(join(ROOT, ".tokenroute", "runs"), files);
  for (const name of ["README.md", "SECURITY.md", "THIRD_PARTY_NOTICES.md", "PROGRESS.md"]) {
    const full = join(ROOT, name);
    try {
      if ((await stat(full)).isFile()) {
        files.push(full);
      }
    } catch {
      // Absent top-level doc: nothing to scan.
    }
  }
  files.sort();
  console.log(
    `verify:privacy: scanning ${files.length} text files under ${[...SCAN_ROOTS, ".tokenroute/runs"].join(", ")} (+ top-level docs); excluded: scripts/verify-privacy.ts, scripts/verify-offline.ts (pattern table lives there by design)`,
  );

  // (a) + (b): line-by-line scan. Values are matched with indexOf;
  // only file / line / pattern name are ever recorded or printed.
  let linesScanned = 0;
  let templateOccurrences = 0;
  for (const file of files) {
    let buffer: Buffer;
    try {
      buffer = await readFile(file);
    } catch {
      continue;
    }
    if (!isProbablyText(buffer, file)) {
      continue;
    }
    const text = buffer.toString("utf8");
    const lines = text.split("\n");
    linesScanned += lines.length;
    const rel = relative(ROOT, file);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (line.includes(TEMPLATE_STRING)) {
        templateOccurrences += 1;
      }
      for (const token of fakeTokens) {
        if (line.includes(token)) {
          hits.push({ file: rel, line: i + 1, pattern: "fake-token-plaintext" });
          break;
        }
      }
      for (const pattern of SECRET_PATTERNS) {
        if (pattern.regex.test(line)) {
          hits.push({ file: rel, line: i + 1, pattern: pattern.name });
        }
      }
    }
  }
  console.log(
    `verify:privacy: (c) template-format occurrences found: ${templateOccurrences} (format documentation only — not leaks, not counted as hits)`,
  );
  if (hits.length > 0) {
    failures.push("a/b");
    for (const hit of hits) {
      console.log(
        `verify:privacy: [HIT] ${hit.file}:${hit.line} pattern=${hit.pattern}`,
      );
    }
    console.log(
      `verify:privacy: [FAIL] (a/b) ${hits.length} secret hit(s) in ${new Set(hits.map((h) => h.file)).size} file(s) — values never printed`,
    );
  } else {
    console.log(
      `verify:privacy: [PASS] (a/b) 0 hits: no fake-token plaintext and no generic-secret pattern in ${files.length} files (${linesScanned} lines)`,
    );
  }

  // (d) Latest-report check (fail-closed when no report exists).
  let latestReport: Awaited<ReturnType<typeof readLatestReport>> | null =
    null;
  try {
    latestReport = await readLatestReport();
  } catch {
    failures.push("d");
    console.log(
      "verify:privacy: [FAIL] (d) no run report found under .tokenroute/runs/ — run the suite first (fail-closed)",
    );
  }
  if (latestReport !== null) {
    const problems: string[] = [];
    const { runId, report } = latestReport;
    if (report.tokenPlaintextPersisted !== false) {
      problems.push("tokenPlaintextPersisted is not exactly false");
    }
    for (const row of report.scenarios) {
      if (!FINGERPRINT_PATTERN.test(row.tokenFingerprint)) {
        problems.push(
          `scenario ${row.scenarioId}: tokenFingerprint is not 16 lowercase hex chars`,
        );
      }
    }
    const badKeys = tokenKeysOtherThanAllowed(report, "report");
    if (badKeys.length > 0) {
      problems.push(`unexpected token-bearing keys: ${badKeys.join(", ")}`);
    }
    const serialized = JSON.stringify(report);
    for (const token of fakeTokens) {
      if (serialized.includes(token)) {
        problems.push("serialized report contains a fake-token value");
        break;
      }
    }
    if (problems.length > 0) {
      failures.push("d");
      console.log(
        `verify:privacy: [FAIL] (d) latest report ${runId}: ${problems.join("; ")}`,
      );
    } else {
      console.log(
        `verify:privacy: [PASS] (d) latest report ${runId}: tokenPlaintextPersisted=false, ${report.scenarios.length} scenario fingerprint(s) well-formed, no other token-bearing keys, no token value in serialized report`,
      );
    }
  }

  console.log("verify:privacy: pattern table (b):");
  for (const pattern of SECRET_PATTERNS) {
    console.log(`verify:privacy:   - ${pattern.name}: ${pattern.catches}`);
  }

  if (failures.length > 0) {
    console.log(
      `verify:privacy: FAIL (${failures.length} check(s) failed: ${[...new Set(failures)].join(", ")}; ${hits.length} hit(s))`,
    );
    process.exitCode = 1;
    return;
  }
  console.log(
    `verify:privacy: PASS (checks a, b, c, d all passed; 0 hits in ${files.length} files)`,
  );
}

main().catch((error: unknown) => {
  console.error(
    `verify:privacy: FAIL (gate error): ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
});
