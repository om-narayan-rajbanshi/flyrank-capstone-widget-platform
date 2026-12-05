# Embeddable Widget & Lead-Capture Platform

![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-4.x-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

A multi-tenant backend platform that lets website owners configure embeddable lead-capture widgets, deploy them onto any third-party domain with a single `<script>` tag, and safely ingest visitor submissions with boundary validation, rate limiting, honeypot spam protection, IP geolocation fallback chains, and non-blocking side effects.

---

## Live Demo
> *Deployment links will be updated once Phase 4 (Neon + Render + Vercel) is live.*
- **Third-Party Customer Demo Site:** `http://localhost:5500` *(Live URL pending)*
- **Backend API Health Check:** `http://localhost:3000/health` *(Live URL pending)*

---

## System Architecture

```text
┌───────────────────────────┐
│   Widget Owner (Admin)    │
└─────────────┬─────────────┘
              │ Bearer JWT (Tenant-Isolated)
              ▼
┌─────────────────────────────────────────────────────────────────────┐
│                        Express API (:3000)                          │
│                                                                     │
│  [Owner Path]     /api/widgets & /api/dashboard/stats               │
│  [Delivery Path]  /widget.v1.js (immutable) & /api/public/.../config│
│  [Ingestion Path] POST /api/public/submissions (CORS *)             │
│     ├─ 1. 10KB Body Guard (413) & Zod Schema Validation (400)       │
│     ├─ 2. Per-IP + Per-Widget Burst Rate Limiter (429)              │
│     ├─ 3. Hidden Honeypot Bot Filter (422)                          │
│     ├─ 4. Geo Fallback Chain: ip-api.com ─► ipapi.co ─► none        │
│     └─ 5. Fault-Isolated SMTP / Webhook Side Effect                 │
└─────────────┬───────────────────────────────────┬───────────────────┘
              │                                   │
              ▼                                   ▼
┌───────────────────────────┐       ┌───────────────────────────┐
│   PostgreSQL 16 (Docker)  │       │      Mailpit (:8025)      │
│  tenants | widgets | subs │       │   Local SMTP Sandbox      │
└───────────────────────────┘       └───────────────────────────┘
              ▲
              │ Cross-Origin Fetch / POST
┌─────────────┴─────────────┐
│  Customer Website (:5500) │
│ <script src=".../widget"> │
└───────────────────────────┘
```

---

## Quick Start (Local)

### Prerequisites
- Node.js `v20+`
- Docker Desktop (for PostgreSQL 16 and Mailpit)

### Run & Seed in 3 Commands
1. **Create your local environment file:**
   ```bash
   cp .env.example .env
   ```
2. **Start database & mail sandbox, install dependencies, migrate, seed, and start the API:**
   ```bash
   docker compose up -d && npm install && npm run migrate && npm run seed && npm start
   ```
3. **Serve the second-origin customer site (in a second terminal):**
   ```bash
   npx serve demo-customer-site -l 5500
   ```
   Open `http://localhost:5500` in your browser to see the embedded widget render and submit leads cross-origin.

### Run Automated Acceptance Probes
```bash
npm test
```

---

## API Reference

### Authentication & Widget Management (Tenant-Scoped JWT)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Register a new tenant account (`201`) |
| `POST` | `/api/auth/login` | Authenticate and receive a Bearer JWT (`200`) |
| `POST` | `/api/widgets` | Create a widget and receive its `<script>` embed snippet (`201`) |
| `GET` | `/api/widgets` | List all widgets owned by the authenticated tenant (`200`) |
| `GET / PATCH / DELETE` | `/api/widgets/:id` | Read, update (bumps version), or delete own widget (`200` / `204` / `404`) |
| `GET` | `/api/dashboard/stats` | Aggregated submission totals, per-widget counts, and country breakdown (`200`) |

### Public Delivery & Hardened Ingestion (CORS `*`)
| Method | Endpoint | Cache / Protection |
| :--- | :--- | :--- |
| `GET` | `/widget.v1.js` | `Cache-Control: public, max-age=31536000, immutable` |
| `GET` | `/api/public/widgets/:id/config` | `Cache-Control: public, max-age=60` |
| `OPTIONS` | `/api/public/submissions` | Preflight CORS response (`204`) |
| `POST` | `/api/public/submissions` | `10KB` limit (`413`), Zod validation (`400`), rate limit (`429`), honeypot (`422`), geo fallback, non-blocking SMTP (`201`) |

---

## Demo Accounts (Seeded)
| Role | Email | Password | Seeded Widget ID |
| :--- | :--- | :--- | :--- |
| **Tenant A (Primary)** | `owner@acme.dev` | `Password123!` | `aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa` |
| **Tenant B (Isolation Test)** | `other@beta.dev` | `Password123!` | *None (returns `404` on Tenant A's widget)* |

---

## Repository Structure
- `src/routes/` — Express HTTP route handlers (`authRoutes`, `widgetRoutes`, `publicRoutes`)
- `src/services/` — Business logic (`geoService` fallback chain, `sideEffectService` fault boundary)
- `src/repositories/` — Parameterized PostgreSQL queries enforcing strict `tenant_id` isolation
- `src/middleware/` — JWT auth guard and per-IP + widget rate limiter
- `public/widget.v1.js` — Versioned, self-contained vanilla JS embed bundle
- `demo-customer-site/` — Standalone HTML host page served on a second origin (`:5500`)
- `tests/` — Automated integration suite verifying all 6 acceptance probes
- `DESIGN.md` | `EVIDENCE.md` | `BUILDLOG.md` | `capstone.yaml` — Architecture, test proofs, AI build log, and evaluator manifest

---

## Known Limitations & Production Trade-offs
- **In-Memory Rate Limiting:** `express-rate-limit` stores counters in process memory; scaling horizontally across multiple API replicas would swap the store to Redis.
- **Inline Side-Effect Isolation:** Confirmation emails execute post-commit inside an isolated `try/catch` boundary so upstream SMTP failures never block `201 Created`; high-throughput workloads would offload side effects to a persistent queue (e.g., BullMQ) with exponential backoff retries.