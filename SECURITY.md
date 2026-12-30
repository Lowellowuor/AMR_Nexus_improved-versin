# Security Policy & Vulnerability Disclosure (`SECURITY.md`)

AMR Nexus handles health-surveillance workflows governed by Kenya's Data Protection Act (2019) and Digital Health Act (2023). Responsible security disclosure is welcome.

## Reporting a Vulnerability

- **Do not open public GitHub issues** for suspected security vulnerabilities.
- Send encrypted or private reports to the designated pilot security contact / MoH Digital Health Security Lead (replace placeholder before external deployment: `security@amrnexus.example.invalid`).
- Include: affected endpoint/component, reproduction steps, impact assessment, and any suggested remediation.

## Response Targets

- **Acknowledgement:** within 48 hours.
- **Triage & severity classification:** within 5 business days.
- **Critical/High remediation target:** hotfix or disabling mitigation within 72 hours (aligned with ODPC 72-hour breach notification timelines where personal data may be affected).

## Supported Scope

- Active `main` branch (`backend/`, `src/`, `server.ts`, `nginx.frontend.conf`, `docker-compose*.yml`).
- Note: `ml/artifacts/ncbi_v1/` is explicitly `clinical_ready: false` (shadow-only baseline).
