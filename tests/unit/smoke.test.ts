import { describe, expect, it } from "vitest";

// T001 skeleton smoke test: proves `npm test` / `npm run test:unit` can go
// green before any real test exists. Real unit tests land in T002+.
describe("skeleton smoke", () => {
  it("runs", () => {
    expect(true).toBe(true);
  });
});
