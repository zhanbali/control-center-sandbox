# SR&ED evidence log (throwaway burst)

**What this is for:** a tamper-evident log of technical uncertainties, experiments and results for a software project, with a monthly packet as one printable HTML page. It records and exports; it gives no eligibility opinion and files nothing.
**Last made true:** 12 Dec 2026.

Throwaway work in the sandbox only. Made-up sample data; no network, no dependencies, nothing sent anywhere.

- Contract: `CONTRACTS.md`. Design: `DESIGN.md`. Outcome and audit: `RESULT.md`.
- Test: `npm --prefix swarm test` (the root `npm test` does not run these).
- Demo page: `npm --prefix swarm run demo` writes `demo/index.html`.
- Use: `node bin/sred-log.mjs init --log my.log --project "Name"`, then `add`, `verify`, `export`.
