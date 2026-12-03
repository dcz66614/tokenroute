// Reviewer live check: POST /api/clean classification on a deletion
// failure. Expects 500 + stage "report" with a mounted profile, and
// 200 on the unmounted control. Run with tsx from the review worktree.
import { execFile, execFileSync } from "node:child_process";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { startLocalServer } from "/home/hatch/workspace/projects/P038-tokenroute-review-clean-exit/src/local-server/index.js";

const WORKTREE = "/home/hatch/workspace/projects/P038-tokenroute-review-clean-exit";
const TSX_CLI = join(WORKTREE, "node_modules", "tsx", "dist", "cli.mjs");
const CLI_ENTRY = join(WORKTREE, "src", "cli", "index.ts");

function runCli(cwd: string, args: string[]): Promise<number> {
  return new Promise((resolvePromise) => {
    execFile(
      process.execPath,
      [TSX_CLI, CLI_ENTRY, ...args],
      { cwd, timeout: 120_000 },
      (error) => {
        if (error === null) resolvePromise(0);
        else {
          const code = (error as { code?: unknown }).code;
          resolvePromise(typeof code === "number" ? code : 1);
        }
      },
    );
  });
}

async function postClean(port: number): Promise<{ status: number; body: string }> {
  const res = await fetch(`http://127.0.0.1:${port}/api/clean`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ run: "latest" }),
  });
  return { status: res.status, body: await res.text() };
}

const cwd = await mkdtemp(join(tmpdir(), "tokenroute-review-apiclean-"));
try {
  const runExit = await runCli(cwd, ["run", "--adapter", "simulator", "--suite", "TR-01"]);
  console.log(`run exit=${runExit} (expect 0)`);
  const profile = join(cwd, ".tokenroute", "tmp", "tr-profile-probe");
  await mkdir(profile, { recursive: true });
  await writeFile(
    join(profile, ".tokenroute-managed.json"),
    JSON.stringify({ createdBy: "tokenroute", createdAt: new Date().toISOString() }),
    "utf8",
  );
  await writeFile(join(profile, "credential.json"), '{"server":"A","token":"fake"}', "utf8");
  const src = await mkdtemp(join(tmpdir(), "tokenroute-review-apiclean-src-"));
  await writeFile(
    join(src, ".tokenroute-managed.json"),
    JSON.stringify({ createdBy: "tokenroute", createdAt: new Date().toISOString() }),
    "utf8",
  );
  execFileSync("mount", ["--bind", src, profile], { stdio: "pipe" });
  const mounted = execFileSync("mount", { encoding: "utf8" }).includes(` on ${profile} `);
  console.log(`mounted=${mounted} (expect true)`);
  const server = await startLocalServer({ port: 0, cwd });
  try {
    const failed = await postClean(server.port);
    console.log(`POST /api/clean (mounted) status=${failed.status} (expect 500)`);
    console.log(`body: ${failed.body}`);
    execFileSync("umount", [profile], { stdio: "pipe" });
    console.log(`profile survives after unmount=${existsSync(join(profile, "credential.json"))} (expect true)`);
    // Control: fresh run, no mount -> 200.
    const run2 = await runCli(cwd, ["run", "--adapter", "simulator", "--suite", "TR-01"]);
    console.log(`run2 exit=${run2} (expect 0)`);
    const ok = await postClean(server.port);
    console.log(`POST /api/clean (control) status=${ok.status} (expect 200)`);
    console.log(`body: ${ok.body}`);
  } finally {
    await server.close();
  }
  execFileSync("rm", ["-rf", src], { stdio: "pipe" });
} finally {
  execFileSync("rm", ["-rf", cwd], { stdio: "pipe" });
}
console.log("mounts left:", execFileSync("mount", { encoding: "utf8" }).split("\n").filter((l) => l.includes("tokenroute")).length);
