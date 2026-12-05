# System Design: Embeddable Widget & Lead-Capture Platform

## 1. Problem & Architecture Overview
Website owners need a lightweight way to embed lead-capture forms (newsletter signups, contact boxes, CTA popovers) onto third-party domains using a single `<script>` tag. Because submissions arrive directly from untrusted browser origins across the open internet, the backend enforces strict boundary validation, cross-origin resource sharing (CORS), per-IP/per-widget rate limiting, honeypot spam filtering, IP geolocation enrichment with a resilient fallback chain, and non-blocking post-commit side effects.

### Layered Architecture
- **HTTP / Routes Layer (`src/routes`, `src/middleware`):** Request parsing, JWT tenant auth, CORS preflight (`OPTIONS`), payload size guards (`413`), schema validation (`400`), and rate limiting (`429`).
- **Service Layer (`src/services`):** Business rules, honeypot inspection, geo-enrichment fallback chain (`ip-api.com` → `ipapi.co` → `none`), and isolated email/webhook side effects.
- **Data / Repository Layer (`src/repositories`, `src/db`):** Parameterized PostgreSQL queries enforcing `WHERE tenant_id = $1` on every authenticated read/write.

---

## 2. End-to-End Embed Flow

```text
Customer Browser (:5500)                 Widget Platform API (:3000)
         │                                            │
         ├── 1. GET /widget.v1.js ───────────────────►│ (Cache-Control: max-age=31536000, immutable)
         │◄── 200 OK (vanilla JS loader) ─────────────┤
         │                                            │
         ├── 2. GET /api/public/widgets/:id/config ──►│ (Cache-Control: max-age=60)
         │◄── 200 OK (title, fields, buttonText) ─────┤
         │                                            │
         │  [Injects DOM form + hidden _hp_website]   │
         │                                            │
         ├── 3. OPTIONS /api/public/submissions ─────►│ (CORS Preflight)
         │◄── 204 No Content (Allow-Origin: *) ───────┤
         │                                            │
         ├── 4. POST /api/public/submissions ────────►│ Validate -> RateLimit -> Honeypot -> Geo -> DB -> SMTP
         │◄── 201 Created { submissionId } ───────────┤
```

---

## 3. Database Schema & Indexes (PostgreSQL)

```sql
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE widgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  type VARCHAR(32) NOT NULL CHECK (type IN ('signup', 'contact', 'cta')),
  config_json JSONB NOT NULL,
  version INT NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  widget_id UUID NOT NULL REFERENCES widgets(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  payload_json JSONB NOT NULL,
  ip_hash VARCHAR(64) NOT NULL,
  geo_country VARCHAR(64),
  geo_city VARCHAR(120),
  geo_provider VARCHAR(32),
  side_effect_status VARCHAR(32) NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_widgets_tenant_id ON widgets(tenant_id);
CREATE INDEX idx_submissions_tenant_widget_created ON submissions(tenant_id, widget_id, created_at DESC);
CREATE INDEX idx_submissions_tenant_country ON submissions(tenant_id, geo_country);
```

---

## 4. API Contracts

### Path A — Widget Owner (Authenticated via `Authorization: Bearer <jwt>`)
| Method & Route | Purpose | Success | Failure Codes |
| :--- | :--- | :--- | :--- |
| `POST /api/auth/register` & `/login` | Issue tenant JWT | `201` / `200` | `400`, `401`, `409` |
| `POST /api/widgets` | Create widget & return `<script>` snippet | `201` | `400`, `401` |
| `GET /api/widgets` | List widgets owned by `tenant_id` | `200` | `401` |
| `GET / PATCH / DELETE /api/widgets/:id` | Read, update, or delete own widget | `200` / `204` | `401`, `404` (cross-tenant blocked) |
| `GET /api/dashboard/stats` | Total counts, per-widget & country breakdown | `200` | `401` |

### Path B — Customer Website (Public, Cached, CORS `*`)
| Method & Route | Purpose | Cache Header | Status |
| :--- | :--- | :--- | :--- |
| `GET /widget.v1.js` | Versioned vanilla JS widget loader | `public, max-age=31536000, immutable` | `200` |
| `GET /api/public/widgets/:id/config` | Public title, fields, and button config | `public, max-age=60` | `200`, `404` |

### Path C — Website Visitor (Public, Hardened, CORS `*`)
- **`OPTIONS /api/public/submissions`**: Returns `204` with `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Methods: POST, OPTIONS`, `Access-Control-Allow-Headers: Content-Type`.
- **`POST /api/public/submissions`**:
  - **Request Body:** `{ "widgetId": "uuid", "data": { "email": "user@example.com", "name": "Alex" }, "_hp_website": "" }`
  - **`201 Created`:** `{ "status": "accepted", "submissionId": "uuid", "geoProvider": "ip-api" }`
  - **`400 Bad Request`:** Malformed JSON, missing required fields, or invalid email format.
  - **`404 Not Found`:** Unknown or inactive `widgetId`.
  - **`413 Payload Too Large`:** Body exceeds `10 KB`.
  - **`422 Unprocessable Entity`:** Honeypot field populated (bot detected).
  - **`429 Too Many Requests`:** Exceeded per-IP or per-widget burst threshold.

---

## 5. Failure Boundaries & Graceful Degradation
1. **Geo-Enrichment Fallback Chain:** Calls Provider A (`ip-api.com`, 1.5s timeout). On timeout/5xx/down, falls back to Provider B (`ipapi.co`, 1.5s timeout). If both fail, stores the row with `geo_country = NULL` and `geo_provider = 'none'`.
2. **Non-Blocking Side Effects:** Webhook/SMTP confirmation runs after the `INSERT` inside an isolated `try/catch` boundary. Any failure logs an alert and marks `side_effect_status = 'failed'`, while the visitor still receives `201 Created`.

---

## 6. Explicit Non-Goal
**Out of Scope:** Custom drag-and-drop visual CSS theme editors, multi-step conditional form branching, and automated custom-domain SSL provisioning. The widget renders clean, minimal semantic HTML/CSS so engineering focus remains on multi-tenant isolation, boundary hardening, caching, and fault tolerance.