# T007 UI screenshots

Captured: 2026-12-03T20:01:56.768Z (UTC) by `scripts/capture-ui-screenshots.ts`.
Method: real CLI runs (loopback only) loaded through `?run=<runId>`; 
Playwright Chromium, viewport 1440x900, full page. No hand-drawn data.

| Screenshot | Report source (runId) | State shown |
|---|---|---|
| ui-pre-run.png | (no report loaded — `/?fresh=1`) | READY, empty panels |
| ui-safe.png | run-20261203-200157-49531c | SAFE (fixed adapter, TR-ALL, 20/20 matched) |
| ui-leak.png | run-20261203-200158-84a90b | LEAK_DETECTED (defective adapter, TR-ALL, 13 leaked rows) |
| ui-incomplete.png | run-20261203-200159-bc47ca | INCOMPLETE (derived from run-20261203-200157-49531c: TR-20 verdict set to INCOMPLETE by the T002 core via `scripts/derive-incomplete-report.ts`; source timestamps kept; `latest.txt` untouched) |

Notes
- The SAFE and LEAK reports are real CLI runs (`npm run tokenroute -- run --adapter <simulator|simulator-defective> --suite TR-ALL`).
- No CLI run can honestly produce an INCOMPLETE verdict (the simulator always completes its evidence), so the INCOMPLETE screenshot uses a schema-valid report derived from the real fixed run — see the derive script's header for the exact method.
- The screenshots show token fingerprints only, never token plaintext.
