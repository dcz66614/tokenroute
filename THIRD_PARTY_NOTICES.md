# Third-Party Notices — TokenRoute

This file lists the licenses of TokenRoute's direct dependencies. It is
updated whenever dependencies change (T001 initial version; license scan
evidence in `evidence/environment/T001.md`).

| Dependency | Version (locked) | License |
|---|---|---|
| @modelcontextprotocol/sdk | 1.32.2 | MIT |
| react | 19.3.1 | MIT |
| react-dom | 19.3.1 | MIT |
| typescript | 5.9.3 | Apache-2.0 |
| vite | 7.3.8 | MIT |
| @vitejs/plugin-react | 5.2.0 | MIT |
| vitest | 4.1.12 | MIT |
| playwright | 1.65.2 | Apache-2.0 |
| @playwright/test | 1.65.2 | Apache-2.0 |
| tsx | 4.23.15 | MIT |
| @types/node | 24.19.4 | MIT |
| @types/react | 19.3.3 | MIT |
| @types/react-dom | 19.3.0 | MIT |

Full lockfile scan (T001, 244 packages): MIT 220, Apache-2.0 6, ISC 13,
BSD-3-Clause 3, BSD-2-Clause 1, CC-BY-4.0 1. No UNKNOWN license, no
copyleft/restrictive license (no GPL/AGPL/LGPL/SSPL/BUSL). Lockfile SHA-256:
`7281d54f6d82f4c69b3a59e10324346a425eff6310c50f8fef186ac36e31d557`.

Notes:

- TokenRoute itself is MIT (`LICENSE`).
- The Gemini CLI source checkout (`~/workspace/test-targets/gemini-cli/`,
  Apache-2.0) is an external reference checkout, not a dependency of this
  package and not copied into this repository.
- Only free, open-source dependencies are used. No paid tools or services.
