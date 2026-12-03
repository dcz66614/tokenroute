# Security Policy — TokenRoute

## What TokenRoute does

TokenRoute is a local credential-destination regression test. It proves that
after an MCP server URL changes, a client's saved credential for the old
server A is not sent to the new server B.

## Hard rules

1. **Fake tokens only.** Only synthetic, deterministic fake tokens
   (`tr_fake_<scenarioId>_<digest>`, seed `20261129`) are ever generated or
   stored. Real tokens are never accepted as input, read, imported, scanned,
   backed up, or deleted.
2. **Loopback only.** All MCP test servers bind `127.0.0.1` or `::1` only.
   No public-network requests at runtime, no telemetry, no cloud service,
   no database, no LLM, no GPU.
3. **Temporary profiles only.** Adapters only ever touch TokenRoute-created
   temporary profiles under `.tokenroute/tmp/`. They must never read the
   user's default HOME, a real Gemini profile (`~/.gemini`), a browser
   profile, or an OS Keychain.
4. **No token plaintext in reports or logs.** Reports and logs store only a
   token fingerprint, a match boolean (`fakeTokenMatched`) and request
   counts — never token plaintext.
5. **Cleanup.** Temporary profiles are removed after a run. Cleanup failure
   is reported as `INCOMPLETE`, never as PASS.
6. **External code is referenced, never copied.** The Gemini CLI checkout
   under `~/workspace/test-targets/gemini-cli/` is an external local
   checkout. TokenRoute records its remote URL and commit and reads its
   source to locate the real `createTransport()` / MCP SDK connection path;
   it never modifies that checkout and never copies its code into this repo.
7. **Honest evidence level.** The Gemini adapter target is
   `CODE_PATH_INTEGRATION`. `FULL_CLI_E2E` is only claimed after a real
   full `gemini` binary run with log proof. If the upstream API changed,
   the adapter reports `UNSUPPORTED_VERSION`.

## Reporting a vulnerability in TokenRoute itself

Open an issue in the project repository with a minimal loopback-only
reproduction using fake tokens. Do not include any real credential.
