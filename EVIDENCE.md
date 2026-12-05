# Acceptance Evidence

All requirements from Section 6 and Acceptance Probes 1–6 from Section 13 verified via automated integration tests (`npm test` → `tests/acceptance-probes.test.js`) and live cross-origin browser execution (`http://localhost:5500` → `http://localhost:3000`).

---

## Section 6 Requirements Checklist

### Widget Management
- [x] **Authenticated CRUD endpoints for widgets; requests without valid auth rejected:** `GET /api/widgets` without a Bearer token returns `401 Unauthorized`; authenticated tenant JWT supports `POST`, `GET`, `PATCH`, and `DELETE /api/widgets`.
- [x] **Multi-tenant isolation proven:** Tenant B (`other@beta.dev`) requesting Tenant A's widget (`aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa`) receives `404 Not Found`; all SQL queries filter by `WHERE tenant_id = $1`.
- [x] **Embed snippet generated per widget:** `POST /api/widgets` and `GET /api/widgets/:id` return `<script src="http://localhost:3000/widget.v1.js" data-widget-id="..." async></script>`.

### Widget Delivery
- [x] **Public config endpoint serves small payload with HTTP cache headers:** `GET /api/public/widgets/:id/config` responds with `Cache-Control: public, max-age=60`.
- [x] **Widget JavaScript served as a versioned bundle:** `GET /widget.v1.js` responds with `Cache-Control: public, max-age=31536000, immutable`.
- [x] **Widget renders on a different origin:** `demo-customer-site/index.html` served on `http://localhost:5500` loads `/widget.v1.js` from `http://localhost:3000`, renders the form, and submits leads cross-origin.

### Public Submission API
- [x] **Cross-origin submissions & preflight handled:** `OPTIONS /api/public/submissions` returns `204` with `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Methods: POST, OPTIONS`, and `Access-Control-Allow-Headers: Content-Type`.
- [x] **Boundary validation rejects malformed & oversized payloads with 4xx:** Invalid emails or missing required fields return `400 Bad Request`; payloads exceeding `10KB` return `413 Payload Too Large` (never `500`).
- [x] **Valid submissions stored safely linked to widget and tenant:** Persisted in PostgreSQL `submissions` table with foreign keys to `widgets(id)` and `tenants(id)`.

### Abuse Protection
- [x] **Rate limiting per IP + widget returns 429 and keeps serving legitimate traffic:** Burst of >15 submissions/min to one widget triggers `429 Too Many Requests`, while requests to other widgets continue returning `201 Created`.
- [x] **Spam-prevention honeypot blocks bots:** Submissions with a populated `_hp_website` hidden field are rejected with `422 Unprocessable Entity`.

### Enrichment & Safe Side Effects
- [x] **IP → Geo provider fallback chain:** Provider A (`ip-api.com`) down → Provider B (`ipapi.co`) answers → submission enriched with `geo_provider = 'ipapi'`.
- [x] **All providers down degrades gracefully:** Both Provider A and Provider B down → submission still succeeds (`201 Created`) with `geo_provider = 'none'` and `geo_country = NULL`.
- [x] **Failing email/webhook side effect does not block submission:** Simulated SMTP/webhook outage (`SIDE_EFFECT_MODE=fail`) logs an alert and records `side_effect_status = 'failed'`, while the visitor still receives `201 Created`.

### Documentation
- [x] **Required files present:** `README.md` (with architecture diagram, setup instructions, API reference, and limitations), `DESIGN.md`, `capstone.yaml`, `BUILDLOG.md`, `EVIDENCE.md`, and `.env.example`.

---

## Section 13 Acceptance Probes — Pasted Test Transcript (`npm test`)

```text
$ npm test

> flyrank-capstone-widget-platform@1.0.0 test
> node --test tests/*.test.js

[PASS] Multi-tenant isolation & embed snippet: <script src="http://localhost:3000/widget.v1.js" data-widget-id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" async></script>
✔ Widget Management & Multi-Tenant Isolation (Section 6) (467.5444ms)
[PASS] Cache headers verified: {
  bundleCache: 'public, max-age=31536000, immutable',
  configCache: 'public, max-age=60'
}
✔ Widget Delivery & HTTP Cache Headers (Section 6) (17.8991ms)
[PASS] PROBE 1: {
  submissionId: '1b8f8159-ad93-40f5-abed-b11d262c5bcc',
  totalSubmissions: 7
}
✔ PROBE 1 — Cross-Origin Preflight, Valid Submission & Dashboard Visibility (870.4518ms)
[PASS] PROBE 2: { badEmailStatus: 400, oversizedStatus: 413 }
✔ PROBE 2 — Malformed & Oversized Payload Rejection (4xx, Never 500) (21.9602ms)
[Geo] Provider A failed (Provider A simulated down), falling back to Provider B...
[Geo] Provider A failed (Provider A simulated down), falling back to Provider B...
[Geo] Provider B failed (Provider B simulated down), degrading gracefully.
[PASS] PROBE 4: { fallbackProvider: 'ipapi', bothDownProvider: 'none' }
✔ PROBE 4 — Geo-Enrichment Fallback Chain (A Down -> B Works; Both Down -> Degrades) (233.3683ms)
[SideEffect Alert] Delivery failed for c0297400-1f0d-4ed3-95fc-7c0a9914ddad: Simulated SMTP/webhook upstream outage
[PASS] PROBE 5: Submission returned 201 despite simulated SMTP/webhook failure.
✔ PROBE 5 — Failing Side Effect Does Not Block Submission (151.7195ms)
[PASS] PROBE 6: Bot rejected with status 422
✔ PROBE 6 — Honeypot Field Blocks Automated Bot Spam (5.0571ms)
[PASS] PROBE 3: Burst triggered 429 while legitimate traffic returned 201.
✔ PROBE 3 — Rate Limiting Burst Returns 429 and Keeps Serving Other Widgets (584.8453ms)
ℹ tests 8
ℹ suites 0
ℹ pass 8
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 3382.6809
```