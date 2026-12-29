# Public & Unauthenticated Frontend-Backend API Contract

AMR Nexus enforces a strict separation between static public routes and authenticated REST API workflows so the frontend SPA loads cleanly even before a backend session is established.

## 1. Zero-Dependency Public Routes (`/welcome`, `/privacy`)

- `/welcome` and `/privacy` render purely from bundled static React modules and self-hosted imagery (`public/images/`), requiring **zero authenticated API calls** and **zero third-party network dependencies**.

## 2. Public Pre-Auth Handshake (`/login`)

When a user navigates to `/login`, the frontend communicates with the standalone backend via `src/api/client.ts` (`VITE_API_BASE_URL`):

- **`GET /api/auth/bootstrap-status`**
  - **Expected Response:** `200 OK` with `{ "needs_setup": boolean, "requires_token": boolean, "env": string }`.
  - **Behavior:** Determines whether the fresh database requires one-time administrator initialization (`POST /api/auth/bootstrap-admin`) or standard sign-in (`POST /api/auth/login`).
  - **Error Resilience:** If the backend is unreachable (`status: 0`), the UI displays a clear connection-retry notice without crashing or redirecting blindly.

## 3. Infrastructure Health & Standards Endpoints

- **`GET /health`**: Liveness check (`200 OK`, `{ "status": "ok", "service": "amr-nexus-python-api", "env": "...", "model_id": "...", "database": "sqlite3" | "postgresql" }`).
- **`GET /ready`**: Readiness check (`200 OK`, `{ "status": "ready", "db": "ok", "model_id": "..." }`) verifying active database query execution (SQLite WAL default or PostgreSQL via `AMR_DATABASE_URL`) and ML artifact load.
- **`GET /api/standards`**: Unauthenticated standards metadata registry (`clsi_m100`, `eucast`, `clsi_m39`, `who_aware`, `who_bppl`, `who_glass`, `ai_reporting`, `legal_framework`).
