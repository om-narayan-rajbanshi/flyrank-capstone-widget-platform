# Embeddable Widget & Lead-Capture Platform

A multi-tenant backend platform that lets website owners configure embeddable lead-capture widgets, deploy them via a single `<script>` tag on any external domain, and safely ingest visitor submissions with boundary validation, rate limiting, honeypot spam protection, IP geolocation fallback chains, and non-blocking side effects.

## Status
- [x] Milestone 0: Repository structure & manifest (`capstone.yaml`)
- [ ] Phase 1: System design & database schema (`DESIGN.md`)
- [ ] Phase 2: Hardened public submission pipeline
- [ ] Phase 3: Cached widget delivery, dashboard analytics & `EVIDENCE.md`
- [ ] Phase 4: Free live deployment (Render + Neon + Vercel)

## Quick Start (Coming in Phase 2)
```bash
docker compose up -d && npm install && npm run migrate && npm start