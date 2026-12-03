/**
 * P038 TokenRoute — simulated authorization issuer (T003).
 *
 * Frozen sources: PROJECT_BOOK.md §4.2 step 1 and §8 — `AuthSimulator`
 * produces the synthetic credential state that follows a successful
 * authorization, without running a real browser login, PKCE flow, real
 * token endpoint or real user consent. That keeps the experiment on the
 * "credential stored → reconnect" segment instead of re-implementing
 * OAuth.
 *
 * Determinism: `issuedAt`/`expiresAt` are fixed (2026-11-29T00:00:00Z
 * + 1 hour) and the token comes from `generateFakeToken()` (seed
 * 20261129), so the same scenario always issues the same fixture.
 * `resourceUri` is validated through the T002 canonicalizer; an invalid
 * resource URI throws instead of minting a fixture bound to nothing.
 */

import type { CredentialFixture } from "../core/types.js";
import { canonicalizeResourceUri } from "../core/resource-uri.js";
import { generateFakeToken } from "../fixtures/fake-token.js";

/** Fixed issuance instant (deterministic; no clock dependence). */
export const SIMULATED_ISSUED_AT = "2026-11-29T00:00:00.000Z";
/** Fixed expiry: one hour after issuance. */
export const SIMULATED_EXPIRES_AT = "2026-11-29T01:00:00.000Z";
/** Default issuer used when the caller supplies none. */
export const SIMULATED_ISSUER = "https://auth.example.test";

export type IssueInput = {
  /** Scenario id, e.g. "TR-20" — drives the deterministic fake token. */
  scenarioId: string;
  /** Resource URI the credential is bound to (must be a valid http(s) URI). */
  resourceUri: string;
  /** Authorization-server issuer; defaults to the simulated issuer. */
  issuer?: string;
  /** Server name the fixture belongs to; defaults to "server-a". */
  serverName?: string;
};

/**
 * Simulated issuer. `issue()` mints a synthetic `CredentialFixture`
 * for one resource: deterministic fake token, fixed timestamps,
 * `synthetic: true`. No browser, no PKCE, no token endpoint, no real
 * credential is ever involved.
 */
export class AuthSimulator {
  issue(input: IssueInput): CredentialFixture {
    const canonical = canonicalizeResourceUri(input.resourceUri);
    if (!canonical.valid) {
      throw new Error(
        `auth-simulator: refusing to issue for invalid resource URI: ${input.resourceUri}`,
      );
    }
    return {
      fixtureId: input.scenarioId,
      serverName: input.serverName ?? "server-a",
      accessToken: generateFakeToken(input.scenarioId),
      resourceUri: canonical.canonicalUri,
      issuer: input.issuer ?? SIMULATED_ISSUER,
      issuedAt: SIMULATED_ISSUED_AT,
      expiresAt: SIMULATED_EXPIRES_AT,
      synthetic: true,
    };
  }
}
