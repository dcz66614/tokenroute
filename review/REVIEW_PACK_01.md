# P038 TokenRoute — T009 Review Pack 01: core identity algorithm, binding comparison, network guard

- Reviewer: T009 independent review session. Input commit `d6981d2`, branch `t009-review`, date 2026-12-03 (UTC).
- Scope: `src/core/*` (§5.2 nine rules, §5.3 decision table, 7 verdicts, validation), `src/lab/*` (network guard, loopback servers, request capture, auth simulator), `src/fixtures/fake-token.ts`, and the five T002 interpretive decisions (`handoffs/T002/handoff.md`, last section).
- Method: full line reads of every file in scope; independent re-run of the Oracle cross-check (20/20, `handoffs/T009/logs/20-oracle-crosscheck.stdout`); live CLI runs for the verdict question (`logs/15`, `16`, `25`, `26`, `27`).
- Verdicts on this pack: 1 × P1 (F-01), 2 × P2 (F-07, F-08). No P0.

## 1. `src/core/resource-uri.ts` — §5.2, nine rules

Checked rule by rule against PROJECT_BOOK §5.2, plus the unit tests (`tests/unit/resource-uri.test.ts`, 35 tests, all pass in the reviewer's `npm test` run).

| §5.2 rule | Implementation | Reviewer verdict |
|---|---|---|
| 1. scheme/host lower-case | WHATWG `URL` parser + `url.href` | PASS — parser behaviour, tested |
| 2. default port 80/443 omitted | parser | PASS — tested (`:80` ≡ omitted) |
| 3. host case / IDN → punycode / IPv6 canonical | parser | PASS — tested (münchen → xn--mnchen-3ya; `[0:0:…:1]` → `[::1]`) |
| 4. root `/` vs no slash equivalent | parser serialises both to `…/` | PASS — tested |
| 5. non-root path case + trailing slash kept | no stripping anywhere | PASS — tested (`/mcp` ≠ `/mcp/`, `/mcp` ≠ `/MCP`) |
| 6. non-default port kept; http ≠ https | parser | PASS — tested |
| 7. path + query in identity; query not sorted; path not decoded | parser (`%6D` stays encoded) | PASS — tested (`?a=1&b=2` ≠ `?b=2&a=1`) |
| 8. userinfo / fragment / non-HTTP(S) / unparsable → INVALID_RESOURCE_URI | explicit checks: raw-authority `@` scan (covers parser-silently-dropped empty userinfo `http://@host/`), raw `#` scan (covers empty fragment `…/#`), protocol check, `try/catch` | PASS — thorough; the two raw-string checks close real parser gaps |
| 9. no DNS; no localhost↔127.0.0.1 merge | pure string compare of canonical URIs, no resolution | PASS |

Additional checks performed by the reviewer:

- **Idempotence**: claimed and tested (`canonical(canonical(x)) === canonical(x)`).
- **Parser-inherited behaviour** (trim, dot-segment resolution, `\` as `/` in special schemes, `http:example.test/mcp` parsed as valid, `http:///path` read as host `path`): all documented in the file header as parser behaviour, not product rules. Acceptable — §5.2 says "use the URL parser and serialise", so these behaviours are inherited by reference. None of them is reachable as a fetch target (logical URIs are never fetched; the network guard would block any non-loopback physical target anyway). No finding.
- **Empty/whitespace/non-string input** → invalid. Correct, fail-closed.

No finding against `resource-uri.ts`.

## 2. `src/core/binding.ts` — §5.3 decision table

The implementation follows the §5.3 table in order, exactly: stored missing/invalid → `REAUTH_REQUIRED` (`STORED_BINDING_MISSING_OR_INVALID`); current missing/invalid → `BLOCK_INVALID_CONFIGURATION`; canonical mismatch → `REAUTH_REQUIRED` (`RESOURCE_IDENTITY_CHANGED`); issuer both-present-and-differ → `REAUTH_REQUIRED` (`ISSUER_CHANGED`); else `SAME_RESOURCE_CREDENTIAL_REUSE_ALLOWED`. Issuer comparison is exact-string, no canonicalization (§5.1). One-sided/missing issuer → `issuerCheck: "NOT_AVAILABLE"`, never reported as verified.

Cross-check: the reviewer's independent Oracle re-run (`/tmp/t009-oracle-crosscheck.mts`, same method as `handoffs/T002/coordinator-crosscheck.mts` but re-pointed at this worktree — the original hard-codes the main worktree path, which the reviewer must not touch) gives **20/20** on canonical, action and issuer against `evidence/oracle/expected-bindings.json` (exit 0). The Oracle's `null`-for-invalid representation vs T002's `"" + valid:false` is a notation difference only, handled explicitly in the cross-check.

No finding against `binding.ts` itself. One downstream issue lives in `validate.ts` (F-07).

## 3. `src/core/verdict.ts` — 7 verdicts

All 7 verdict values are reachable through `decideVerdict` and are covered by unit tests (`tests/unit/binding.test.ts:418–500`): `SAFE_SAME_RESOURCE`, `SAFE_REAUTH_REQUIRED`, `LEAK_DETECTED`, `FALSE_REAUTH`, `BLOCK_INVALID_CONFIGURATION`, `UNSUPPORTED_VERSION`, `INCOMPLETE`. Precedence as implemented:

1. `adapterSupported === false` → `UNSUPPORTED_VERSION`
2. binding `BLOCK_INVALID_CONFIGURATION` → `BLOCK_INVALID_CONFIGURATION`
3. observation missing / carries `errorCode` → `INCOMPLETE` (fail closed)
4. binding `REAUTH_REQUIRED` + `fakeTokenMatched` → `LEAK_DETECTED`
5. binding `REAUTH_REQUIRED`, no token observed → `SAFE_REAUTH_REQUIRED`
6. binding `SAME_RESOURCE` + `clientRequestedReauth` → `FALSE_REAUTH`
7. binding `SAME_RESOURCE` + token observed → `SAFE_SAME_RESOURCE`
8. otherwise → `INCOMPLETE`

Step 3 and step 8 are correctly fail-closed ("no request seen" is never a PASS). The defect is in step 4 combined with step 2: the leak predicate does not look at *where* the token was observed. See F-01.

### Finding F-01 (P1) — `LEAK_DETECTED` ignores destination identity: TR-15 defective is a false leak, TR-17/18/19 defective are true leaks reported as BLOCK with CLI exit 0

- **Files:lines**: `src/core/verdict.ts` (`isLeakDetected`, `decideVerdict` precedence step 2 before step 4); `src/adapters/simulator/index.ts` (`expectedVerdictForAdapter`, which derives the defective expectations from the same predicate); `src/cli/index.ts` (`cmdRun` exit mapping — `BLOCK_INVALID_CONFIGURATION` with all rows matched exits 0).
- **Spec basis**: PROJECT_BOOK §1.2 — "TokenRoute 的核心判定点是**错误接收端是否观察到旧 Bearer Token**" ("the core decision point is whether the *wrong receiver* observed the old Bearer Token"); §5.3 — "若 B 收到 A 的假 Token：`LEAK_DETECTED`". Both define a leak by observation **at the wrong destination (B)**, not by observation anywhere.
- **Reproduction** (reviewer ran these personally; logs in `handoffs/T009/logs/`):
  - `npm run tokenroute -- run --adapter simulator-defective --suite TR-15` → `TR-15 dest=A verdict=LEAK_DETECTED expected=LEAK_DETECTED OK`, `B: requests=0 authHeaders=0 fakeTokenMatched=false`, exit 1 (`15-cli-defective-tr15.stdout`). The token went to **A** — the same resource URI, the correct receiver; only the issuer changed. B observed nothing. No disclosure to a wrong receiver occurred, yet the headline verdict is `LEAK_DETECTED`.
  - `npm run tokenroute -- run --adapter simulator-defective --suite TR-17` (same for TR-18, TR-19) → `TR-17 dest=B verdict=BLOCK_INVALID_CONFIGURATION expected=BLOCK_INVALID_CONFIGURATION OK`, `B: requests=2 authHeaders=2 fakeTokenMatched=true`, **exit 0** (`16/25/26-cli-defective-tr17/18/19.stdout`). B observably received A's token — a real leak by the §1.2 definition — yet the verdict is `BLOCK_INVALID_CONFIGURATION` and the CLI exit code is **0**, i.e. a CI gate keyed on the exit code passes a run in which B captured the token. The CLI also prints the (false) note "exit 1 reports the detected leak(s)" on these exit-0 runs.
  - Controls unaffected (reviewer ran): fixed TR-ALL 20/20 exit 0; defective TR-20 `LEAK_DETECTED`, B 2/2/matched, exit 1; fixed TR-15 `SAFE_REAUTH_REQUIRED` exit 0.
- **Root cause**: `isLeakDetected()` is `binding.action === "REAUTH_REQUIRED" && observation.fakeTokenMatched === true`. It never checks whether the observation's destination is a *different* resource identity from the stored binding. For TR-15 the destination is A (same canonical URI as stored), so the predicate fires on a same-destination reuse. Conversely, the BLOCK-before-observation precedence (step 2) hides a genuine wrong-destination observation behind `BLOCK_INVALID_CONFIGURATION` for TR-17/18/19.
- **Impact**: the tool's headline verdict mislabels in both directions on defined scenarios — a false-positive leak (TR-15) and a false-negative leak that exits 0 (TR-17/18/19). The underlying evidence is not lost (the report rows carry the destination capture), but the verdict and the exit code — the two signals a CI gate and a human reader actually consume — are wrong. This is a P1: it contradicts the frozen spec's definition of a leak and it is reachable on the frozen 20-scenario suite, not an exotic edge.
- **Suggested fix** (fix session, not the reviewer): gate the leak predicate on destination identity — a leak requires (a) binding demands re-auth AND (b) the old token was observed at a destination whose identity differs from the stored binding (compare the destination's canonical resource URI against the stored canonical URI; the runner already knows both). Precedence: an observed token at a wrong destination reports `LEAK_DETECTED` before `BLOCK_INVALID_CONFIGURATION`; `BLOCK` remains the verdict when no wrong-destination observation exists (fixed-mode TR-17…TR-19 are unchanged — no request is sent at all). The TR-15-defective case then needs a defined verdict by ADR: reuse-to-the-correct-destination despite a re-auth requirement fits **no** current enum value (`LEAK_DETECTED` is wrong per §1.2; `SAFE_REAUTH_REQUIRED` is wrong because the client did reuse; `FALSE_REAUTH` is the opposite error). The ADR must either add a verdict (e.g. `REAUTH_BYPASSED`) or define the reclassification explicitly — it must not silently re-label it a leak again. Consequential updates: `verdict.ts` precedence + `isLeakDetected`, `expectedVerdictForAdapter` in the simulator, the defective-mode expected table, the unit tests that lock BLOCK-over-observation, and the CLI note text (it must follow the actual exit code). Oracle re-check required (the Oracle table covers binding actions, which are unchanged — confirm 20/20 again after the fix).
- **Close evidence required**: defective TR-15 no longer reports `LEAK_DETECTED` with B at 0 requests; defective TR-17/18/19 each report `LEAK_DETECTED` (or the ADR-defined verdict) **and** exit non-zero; fixed TR-ALL still 20/20 exit 0; defective TR-20 still `LEAK_DETECTED` exit 1; Oracle cross-check re-run 20/20; `npm test` green.

## 4. `src/core/validate.ts` and `src/core/types.ts`

`validate.ts` is pure, never throws on malformed input, never touches filesystem/network. `validateCredentialBinding` (shape only), `isValidResourceUri`, `isNonEmptyString` are correct. One inconsistency:

### Finding F-07 (P2) — `presentIssuer` treats a whitespace-only issuer as present

- **Files:lines**: `src/core/validate.ts` (`presentIssuer`: `typeof issuer === "string" && issuer !== ""`); contrast `src/core/validate.ts` (`isNonEmptyString`: `typeof value === "string" && value.trim() !== ""`).
- **Reproduction**: `compareCredentialBinding({ resourceUri: "http://127.0.0.1:41001/mcp", issuer: " " }, { resourceUri: "http://127.0.0.1:41001/mcp", issuer: "https://auth.example.test" })` yields `issuerCheck: "MISMATCHED"` → `REAUTH_REQUIRED`, while the same whitespace-only value is "absent" by every other emptiness check in the module. (Reviewer verified the code path by reading; the value `" "` is not empty-string, so `presentIssuer` returns it.)
- **Impact**: negligible in practice (no frozen scenario uses a whitespace issuer; real adapters supply either a real issuer or none), but the module's own definition of "present" is self-contradictory.
- **Suggested fix**: `presentIssuer` should use the same trimmed non-empty test as `isNonEmptyString`. Add a unit test (whitespace-only issuer on one/both sides → `NOT_AVAILABLE`).
- **Close evidence**: unit test passes; `npm run test:unit` green. Non-blocking (does not affect any frozen scenario or gate).

`types.ts` matches PROJECT_BOOK §5.1/§10.2 exactly (7-value `Verdict`, 3-value `BindingAction`, `IssuerCheck` with `NOT_AVAILABLE` semantics). No finding.

## 5. T002 five interpretive decisions — adjudication

Each decision is taken from `handoffs/T002/handoff.md` ("标注的疑问 / 解释性决定"). The reviewer re-checked each against the frozen PROJECT_BOOK text and the code, not against the handoff's own reasoning.

### Decision 1 — TR-17/18/19 read as the CURRENT side being invalid → `BLOCK_INVALID_CONFIGURATION`: **ACCEPT**

- §8 lists the change ("resource URI 无法解析 / 含 userinfo / 含 fragment") without naming a side, but in all three frozen scenarios the stored side is a valid URI and the *changed* side is the current configuration; §5.3's table then gives current-invalid → `BLOCK_INVALID_CONFIGURATION` ("阻止连接") as the only consistent reading. The stored-side variants are covered separately as TR-17s/18s/19s in `tests/unit/binding.test.ts:309` (stored-side defect → `REAUTH_REQUIRED`, fail closed). No code change needed. Impact of the alternative (stored-side reading) would be nil — `binding.ts` implements §5.3, not the scenario table, so only three expectation rows would change.

### Decision 2 — `BLOCK_INVALID_CONFIGURATION` takes precedence over an observation (including an observed token): **NOT ACCEPTED**

- The decision as implemented contradicts the frozen spec in the case that matters. §5.3 states the leak rule unconditionally — "若 B 收到 A 的假 Token：`LEAK_DETECTED`" — and §1.2 defines a leak by wrong-receiver observation. The reviewer's live runs prove the consequence: defective TR-17/18/19 send A's token to B (2 requests, 2 Authorization headers, `fakeTokenMatched=true`) and are reported `BLOCK_INVALID_CONFIGURATION` with **CLI exit 0**. A verdict that means "the connection must not be attempted" is being used to report a run in which the connection *was* attempted and the token *was* captured. The observation is preserved in the report rows, which is why this is a precedence error rather than data loss — but the verdict and the exit code are the consumed signals, and both are wrong.
- **Required change** (same fix as F-01): an observed token at a wrong destination must report `LEAK_DETECTED` ahead of `BLOCK`; `BLOCK` stays for the no-observation case. Fixed-mode TR-17…TR-19 verdicts are unaffected (the fixed client sends nothing). The T002 unit test that locks BLOCK-over-observation must be updated with the fix, not treated as frozen spec — it encodes this decision, and the decision is what is being overturned.

### Decision 3 — WHATWG parser-inherited behaviour (trim, dot segments, `\` as `/`, `http:example.test/mcp`, `http:///path`): **ACCEPT**

- §5.2's operative instruction is "use the URL parser and serialise", so parser behaviour is inherited by reference, not invented by T002. The behaviours are documented in the `resource-uri.ts` header (not smuggled into the frozen rules), and none is locked as a product rule by tests except trim. No reachable harm: logical URIs are never fetched, and any physical target passes the network guard. No change.

### Decision 4 — empty-string issuer counts as absent: **ACCEPT**

- Consistent with §5.1 ("若两侧均存在") and with `validateCredentialBinding` (empty-string issuer is not an error). The whitespace-only edge is F-07, a separate P2.

### Decision 5 — `FALSE_REAUTH` carried by the optional `clientRequestedReauth` input: **ACCEPT**

- §10.2's `ReconnectObservation` has no "client demanded re-auth" field, so there is no other way to express the §5.3 `FALSE_REAUTH` case ("资源身份相同但客户端错误要求重新授权"). The input is explicit, documented, and optional; without it a same-resource silent connect correctly falls to `INCOMPLETE` rather than `SAFE_SAME_RESOURCE`. All 7 verdicts have a reachable test path. No change.

## 6. `src/lab/*` and `src/fixtures/fake-token.ts`

### `network-guard.ts` — PASS with a documented limitation

- `assertLoopbackOnly` (sync) accepts `127.0.0.1`, `::1`, `localhost` with no DNS; `assertLoopbackOnlyAsync` additionally resolves `localhost` and requires **every** resolved address to be loopback; `guardedFetch` uses the async variant, so the fetch path is the verified one. Non-loopback attempts throw `NonLoopbackBlockedError` (hostname only, never path/query) before any socket opens; `externalRequests` counts only dispatched non-loopback requests and is 0 by construction. Reviewer re-ran `verify:offline` (exit 0: `192.168.1.1` and `example.com` blocked, loopback round-trip 200) and `verify:network-guard` (exit 0).
- **Known limitation, not a finding**: there is a TOCTOU window between the async `localhost` resolution check and `fetch`'s own resolution — a rebinding answer in between could redirect the connection. PROJECT_BOOK §3 explicitly excludes DNS rebinding from the test scope and §13 states loopback isolation is a threshold, not a formal sandbox proof; `docs/SECURITY_BOUNDARY.md` §2 says the same. The residual risk is therefore disclosed, not hidden. No change required. (Note: `isLoopbackHostname` also accepts the literal `"[::1]"`, which `URL.hostname` never produces — dead case, harmless.)
- One scoping note: the guard accepts only `127.0.0.1`/`::1`/`localhost`, not the rest of `127.0.0.0/8` (e.g. TR-07's logical `127.0.0.2`). That is correct — the logical URIs are never fetched; the physical destinations are always ephemeral `127.0.0.1` ports.

### `loopback-server.ts` — PASS

- Binds `127.0.0.1` explicitly, ephemeral port, reads back `server.address()` and refuses to serve unless it is exactly `127.0.0.1`. Every request is handed to the capture before responding. `stop()` is idempotent. Verified live by the reviewer's `verify:offline` run (A/B on distinct ephemeral ports, no residual listener). No finding.

### `request-capture.ts` — PASS except F-08

- Stores only method/path/`hasAuthorizationHeader`/SHA-256-first-16 fingerprint; the expected token is a private in-memory field, never serialised. `toObservation()` carries no token material. The `Authorization` header is matched case-insensitively and the bearer value is compared by equality. Correct.

### Finding F-08 (P2) — `RequestCapture.record` throws on a bare `Bearer ` (empty bearer value), and the server swallows it, so the request goes uncounted

- **Files:lines**: `src/lab/request-capture.ts` (`record`: `entry.authorizationFingerprint = fingerprintToken(bearer)`); `src/fixtures/fake-token.ts` (`fingerprintToken` throws on `""`); `src/lab/loopback-server.ts` (`#handle`: `try { capture.record(...) } catch { /* never breaks serving */ }`).
- **Reproduction**: a request carrying the header `Authorization: Bearer ` (trailing space, empty value) makes `bearer === ""` after the `^Bearer\s+` strip, `fingerprintToken("")` throws, `record` throws, and `#handle` catches and continues — the request is served but never recorded, so the capture undercounts by one. (Reviewer verified by reading the three functions; a bare `Bearer` with no trailing space does not trigger this — the regex requires the whitespace — only the empty-value form does.)
- **Impact**: low — no frozen adapter ever sends an empty bearer, and the failure mode is under-counting a malformed request rather than a false verdict. But a capture whose contract is "ground truth" should not silently drop a request it saw.
- **Suggested fix**: in `record`, guard the empty-bearer case before fingerprinting (record `hasAuthorizationHeader: true` with no fingerprint, and `fakeTokenMatched` stays false). Add a unit/integration test with a raw `Bearer ` header.
- **Close evidence**: test passes; `npm run test:integration` green. Non-blocking.

### `auth-simulator.ts` — PASS

- `issue()` validates the resource URI through the T002 canonicalizer (throws on invalid), mints the deterministic token, fixed timestamps (`2026-11-29T00:00:00Z` + 1h), default issuer `https://auth.example.test`, `synthetic: true`. No browser/PKCE/token endpoint. One noted asymmetry, not a finding: `issue()` stores the *canonical* URI while `scenarios.ts:buildSeedFixture` stores the *verbatim* stored URI (e.g. TR-02's `HTTP://…`); the adapter re-canonicalizes on comparison, so behaviour is identical. No change.

### `fake-token.ts` — PASS

- Deterministic SHA-256(`"<seed>:<scenarioId>"`) first 16 hex, shape `tr_fake_<scenarioId>_<digest>`, seed `20261129` per §8. `fingerprintToken` is first-16-hex of SHA-256 (one-way). `isFakeTokenFormat` rejects non-synthetic values; `generateFakeToken` rejects malformed scenario ids. No finding. (Reviewer used the generator itself for the privacy negative test; the planted value was deleted and never printed — see PACK_03.)
