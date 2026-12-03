# TokenRoute — Security Boundary (T008)

Product: P038 TokenRoute 1.0.0 (SPEC frozen 2026-11-29).
Sources: `PROJECT_BOOK.md` §3 (non-goals), §13 (privacy, security,
threat boundary), §15 (acceptance metrics); `IMPLEMENTATION_PLAN.md`
§1 (frozen decisions), §6 S4, §10 (risk table). This document states
the boundary as built and verified in T008; it does not expand it.

## 1. What TokenRoute tests

TokenRoute is a **local credential-destination regression test** for
MCP clients. It proves, for one saved synthetic credential at a time,
whether a client's real reconnect path sends the stored fake token
for server A to a reconfigured server B — using two loopback MCP
HTTP servers, a deterministic fake token, and a temporary profile.
That is the whole security claim. Everything outside §1 is explicitly
not claimed.

## 2. Threat boundary — what is NOT guaranteed

- **Malicious local processes / compromised OS.** TokenRoute does
  not defend the client against other processes on the same machine,
  a compromised operating system, or a compromised credential store.
  A local attacker who can read the temporary profile can read the
  fake token in it — that is why the token is synthetic and the
  profile is temporary.
- **DNS rebinding / domain takeover / malicious TLS endpoints.**
  Not tested (PROJECT_BOOK §3 non-goals). The lab never resolves a
  public name and never connects off-loopback, so no rebinding or
  takeover scenario is exercised.
- **Stolen real tokens.** TokenRoute never reads, accepts, or scans
  a real token. It cannot detect or mitigate the misuse of a real
  token stolen elsewhere.
- **Server-side audience validation.** Not proven. Whether a server
  correctly validates a token's audience is the server's own test
  surface (PROJECT_BOOK §13); TokenRoute only observes whether the
  client *sent* the token to the wrong destination.
- **Formal sandbox proof.** Loopback isolation is a product safety
  threshold, not a formal sandbox proof: servers bind `127.0.0.1`
  explicitly, the network guard refuses non-loopback URLs before
  any socket is opened, and `verify:offline` re-proves both on
  every run. An adapter that opened sockets outside the guard
  (e.g. an uncontrolled subprocess or raw socket) would be outside
  this boundary — such an adapter must be refused, not worked
  around.

## 3. Hard rules (enforced, not advisory)

1. **Fake tokens only.** Only deterministic synthetic tokens
   (`tr_fake_<scenarioId>_<digest>`, seed `20261129`) are ever
   generated. No real token is read, imported, or accepted as input.
2. **Loopback only.** All MCP servers bind `127.0.0.1`; all HTTP
   goes through `NetworkGuard`. Any non-loopback request is a P0
   blocker: the guard blocks it pre-dispatch and the run reports
   `externalRequests = 0` (verified by `verify:offline`, checks
   (a)–(d)).
3. **Temporary profiles only.** Adapters receive only
   TokenRoute-created isolated profiles under `.tokenroute/tmp/`,
   each carrying a marker file. Default user HOME, real Gemini
   profiles, Keychain, and any production credential location are
   never read. Cleanup is verified after every run
   (`tempProfileCleanup: "ok"`, `clean --run latest` removes the
   run directory and sweeps the temp root).
4. **Fingerprints only.** Reports and logs store a token
   fingerprint (first 16 hex chars of the token's SHA-256) and
   match booleans — never token plaintext, fake tokens included.
   `tokenPlaintextPersisted` is always `false` (schema-enforced).
   `verify:privacy` re-scans all persisted artifacts for the 20
   real generated token values plus generic secret patterns on
   every run.

## 4. Gates (T008, fail-closed)

- `npm run verify:offline` (`scripts/verify-offline.ts`): (a) A/B
  servers listen on `127.0.0.1` on distinct ephemeral ports;
  (b) a real fixed-mode TR-ALL CLI run yields 20/20 matched,
  `externalRequests=0`, `tokenPlaintextPersisted=false`; (c)
  non-loopback attempts (`192.168.1.1`, `example.com`) are refused
  pre-dispatch with `externalRequests` still 0; (d) the CLI run
  log contains no public hostname/IP. Any failure exits non-zero.
- `npm run verify:privacy` (`scripts/verify-privacy.ts`): (a) the
  20 real fake-token values (recomputed in memory) are searched
  for in `evidence/`, `handoffs/`, `.tokenroute/runs/`, `docs/`, `review/`,
  `src/`, `tests/`, `scripts/`; (b) generic secret patterns
  (`Authorization: Bearer <value>`, `sk-…`, `ghp_/…`,
  `AKIA…`, PEM private-key headers, `xox…-…`); (c) the literal
  format string `tr_fake_<scenarioId>_<digest>` is documentation
  of the shape, not a leak, and is counted separately; (d) the
  latest report must have `tokenPlaintextPersisted === false`,
  well-formed 16-hex fingerprints, and no other token-bearing
  keys. Hits are reported as file:line:pattern-name only — values
  are never printed. Any hit or failed check exits non-zero.
- `npm audit` is recorded (not `--force`-fixed) at T008; the audit
  endpoint itself was policy-blocked in this VM (see T008 handoff),
  so no audit verdict is claimed from that run. License review
  (FIX-P2 recount, 2026-12-03): **244 packages — MIT 220,
  Apache-2.0 6, ISC 13, BSD-3-Clause 3, BSD-2-Clause 1, CC-BY-4.0 1;
  0 unknown, 0 copyleft** — and one UNLICENSED entry which is
  TokenRoute itself (`tokenroute@0.1.0`, MIT `LICENSE` file at repo
  root, `private: true`); zero new dependencies vs T001, zero
  copyleft. Counting method (canonical from FIX-P2 on): entries in
  `package-lock.json`'s `packages` map excluding the root entry —
  i.e. every install path, including nested duplicates. Earlier
  figures in the record used different methods and are superseded,
  not contradictory: `license-checker` counted 192 distinct package
  names (deduped by name), `npm ci` reported 194 packages added,
  and a filesystem count finds 215 installed `package.json` files.
  The safety conclusion (0 unknown / 0 copyleft) is the same under
  every method and matches `THIRD_PARTY_NOTICES.md`.

## 5. TR-15 wording (known, resolved by ADR-001 — not redefined here)

TR-15 (issuer change, same URL) was recorded in `PROGRESS.md` as a
known wording item for T009 / final review: in defective mode the
verdict was `LEAK_DETECTED` while B's capture proved no disclosure
(B 0 requests, `fakeTokenMatched=false`) — the token went to A at
the same URL, only the issuer changed. T009 ruled that verdict
inconsistent with PROJECT_BOOK §1.2/§5.3 (finding F-01, P1), and
FIX-F01 changed it with `docs/ADR-001-verdict-destination-identity.md`:
defective TR-15 now reports `REAUTH_BYPASSED` (same-destination reuse
that bypassed a required re-authorization; exit 1), and a leak is only
reported when the old token is observed at a destination whose identity
differs from the stored binding. Oracle re-check after the fix: 20/20.
This document does not redefine TR-15; the change above is the ADR-001
decision, recorded here for accuracy.

## 6. Platform status

- Linux: verified in this task (Node v24.22.1, npm 10.9.4,
  Playwright Chromium as installed for this repo — E2E 9/9
  (FIX-P2 added one regression test; T008 baseline was 8/8,
  see `evidence/test-logs/T008/` and `handoffs/FIX-P2/logs/04-e2e.log`).
- Windows: **WINDOWS_NOT_TESTED** — no Windows run was performed
  in this task; nothing in this document claims Windows behaviour.
