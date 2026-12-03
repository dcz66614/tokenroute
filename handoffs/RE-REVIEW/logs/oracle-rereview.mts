// Coordinator cross-check: T002 core vs independent Oracle expected-bindings.json.
// Reads the Oracle table (evidence/oracle, branch oracle-t002 extract) and runs
// each row through T002's canonicalizeResourceUri + compareCredentialBinding.
// Compares canonical URIs and the §5.3 expected action. No src/core modification.
import { readFileSync } from "node:fs";
import { canonicalizeResourceUri } from "/home/hatch/workspace/projects/P038-tokenroute-rereview/src/core/resource-uri.ts";
import { compareCredentialBinding } from "/home/hatch/workspace/projects/P038-tokenroute-rereview/src/core/binding.ts";

const raw = JSON.parse(readFileSync("/home/hatch/workspace/projects/P038-tokenroute-rereview/evidence/oracle/expected-bindings.json", "utf8"));
const rows = Array.isArray(raw) ? raw : raw.scenarios ?? raw.rows;
const issuerMap: Record<string, string> = {
  BOTH_PRESENT_SAME: "MATCHED",
  BOTH_PRESENT_DIFFER: "MISMATCHED",
  NOT_AVAILABLE: "NOT_AVAILABLE",
};
let canonMismatch = 0;
let actionMismatch = 0;
let issuerMismatch = 0;
for (const r of rows) {
  const s = canonicalizeResourceUri(r.storedResourceUri);
  const c = canonicalizeResourceUri(r.currentResourceUri);
  const d = compareCredentialBinding(
    { resourceUri: r.storedResourceUri, issuer: r.storedIssuer },
    { resourceUri: r.currentResourceUri, issuer: r.currentIssuer },
  );
  // Canonical representation differs by design: Oracle records invalid as JSON
  // null; T002 returns canonicalUri "" + valid:false + INVALID_RESOURCE_URI.
  // Treat "both invalid" as a canonical match; compare strings only when valid.
  const canonEq = (got: { valid: boolean; canonicalUri: string }, want: string | null) =>
    want === null ? !got.valid : got.valid && got.canonicalUri === want;
  const canonOk = canonEq(s, r.storedCanonicalUri) && canonEq(c, r.currentCanonicalUri);
  // Oracle's `equivalent` is about canonical URI equality only (TR-15: equivalent=true, action=REAUTH via issuer).
  const equivOk = d.canonicalEqual === r.equivalent;
  const actionOk = d.action === r.expectedAction;
  const issuerOk = d.issuerCheck === issuerMap[r.issuerCheck];
  if (!canonOk || !equivOk) canonMismatch++;
  if (!actionOk) actionMismatch++;
  if (!issuerOk) issuerMismatch++;
  console.log(
    `${r.scenarioId} canon:${canonOk && equivOk ? "OK" : "MISMATCH"} action:${actionOk ? "OK" : `MISMATCH got=${d.action} want=${r.expectedAction}`} issuer:${issuerOk ? "OK" : `MISMATCH got=${d.issuerCheck} want=${issuerMap[r.issuerCheck]}`}`,
  );
}
console.log(`\nrows=${rows.length} canonMismatches=${canonMismatch} actionMismatches=${actionMismatch} issuerMismatches=${issuerMismatch}`);
process.exit(canonMismatch + actionMismatch + issuerMismatch === 0 ? 0 : 1);
