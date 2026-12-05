# Build Log

An honest engineering record of architecture decisions, AI assistance, debugging discoveries, and fixes across each phase.

---

## Milestone 0 — Repository & Manifest Setup
- **Built:** Dedicated public repository (`flyrank-capstone-widget-platform`), 3-layer directory structure (`routes`, `services`, `repositories`, `middleware`), `.gitignore`, `.env.example`, and `capstone.yaml`.
- **AI Usage & Verification:** Used AI to scaffold the initial directory layout and manifest; manually verified every required filename against Section 11 of the capstone brief before committing.

## Phase 1 — System Design & Contracts (`DESIGN.md`)
- **Built:** Authored `DESIGN.md` defining the PostgreSQL multi-tenant schema (`tenants`, `widgets`, `submissions`), composite indexes, HTTP cache headers, API status code contracts, and explicit non-goals.
- **AI Usage & Verification:** Drafted SQL DDL and API contract tables with AI assistance; cross-checked every status code (`201`, `400`, `401`, `404`, `413`, `422`, `429`) against Section 6 and Section 13 probes.

## Phase 2 — Hardened Submission Pipeline & Bug Fix
- **Built:** Implemented JWT tenant authentication, tenant-isolated SQL repositories, CORS preflight handling, `10KB` body limit (`413`), Zod payload validation (`400`), per-IP + widget rate limiting (`429`), honeypot filtering (`422`), geo-enrichment fallback chain, and fault-isolated Mailpit SMTP side effects.
- **Where AI Was Wrong & What I Changed:** In the initial routing setup, `router.use(requireAuth)` was mounted on `/api` before `/api/public`, causing public cross-origin visitor submissions (`POST /api/public/submissions`) to fail with `401 Unauthorized`. I diagnosed the Express router precedence issue, removed the global `router.use(requireAuth)` middleware in `widgetRoutes.js`, scoped `requireAuth` per owner route, and mounted `/api/public` first in `server.js`.

## Phase 3 — Embed Bundle, Second-Origin Test Page & Deterministic Probes
- **Built:** Created `public/widget.v1.js` with `immutable` caching, `demo-customer-site/index.html` served on port `5500`, and `tests/acceptance-probes.test.js` covering all 6 acceptance probes.
- **Debugging Discovery:** While running Probe 4 against live external APIs, `ipapi.co` (Provider B) returned `HTTP 429` under rapid test execution, causing the chain to degrade to `none` instead of proving Provider B enrichment. Added deterministic `mock` mode (`GEO_PROVIDER_B_MODE=mock`) alongside `live` and `down` modes in `geoService.js` so fallback enrichment is 100% reproducible in CI/tests while preserving live API calls in production.