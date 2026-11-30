# Assumed Public API Contract

This frontend operates standalone without requiring a live backend on `/welcome`.

## Optional Public Health Indicator

- **Endpoint**: `GET /health` (unauthenticated, same-origin)
- **Expected Response**: HTTP `200 OK` (JSON `{ "status": "ok" }` or any 2xx response)
- **Fallback Behavior**: If `/health` is unavailable, times out (2.5s timeout), returns non-2xx, or returns an HTML SPA fallback (`text/html`), the footer indicator `"System status: operational"` remains silently hidden (`// ASSUMED CONTRACT` in `WelcomeFooter.tsx`).
