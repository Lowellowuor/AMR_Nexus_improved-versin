"""
Centralized, immutable configuration for the AMR Nexus Python backend.
Reads strictly from server-side environment variables with safe development defaults
and strict production guardrails (no hardcoded credentials or wildcard CORS).
"""

from __future__ import annotations

import ipaddress
import os
import secrets
import tempfile
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlparse

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
ML_DIR = BASE_DIR / "ml"

MODEL_ARTIFACT_PATH = ML_DIR / "model_artifact.json"
CHALLENGER_ARTIFACT_PATH = ML_DIR / "challenger_artifact.json"
MODEL_REGISTRY_PATH = ML_DIR / "registry.json"
NCBI_ARTIFACTS_DIR = BASE_DIR.parent / "ml" / "artifacts" / "ncbi_v1"


def _is_writable_dir(directory: Path) -> bool:
    try:
        directory.mkdir(parents=True, exist_ok=True)
        probe = directory / f".write_probe_{os.getpid()}"
        probe.write_text("ok", encoding="utf-8")
        probe.unlink(missing_ok=True)
        return True
    except OSError:
        return False


def _resolve_storage_dir(preferred: Path, fallback_subdir: str) -> Path:
    if _is_writable_dir(preferred):
        return preferred
    fallback = Path(tempfile.gettempdir()) / "amr_nexus" / fallback_subdir
    fallback.mkdir(parents=True, exist_ok=True)
    return fallback


def _parse_bool(raw: str | None, default: bool) -> bool:
    if raw is None or not raw.strip():
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _parse_origins(raw: str | None, app_url: str | None) -> frozenset[str]:
    origins: set[str] = set()
    default_origins = (
        "http://localhost:3000,http://127.0.0.1:3000,"
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:4173,http://127.0.0.1:4173"
    )
    for item in (raw or default_origins).split(","):
        cleaned = item.strip().rstrip("/")
        if cleaned and cleaned != "*":
            origins.add(cleaned)
    if app_url and app_url.strip() and not app_url.strip().startswith("MY_"):
        parsed = urlparse(app_url.strip())
        if parsed.scheme in {"http", "https"} and parsed.netloc:
            origins.add(f"{parsed.scheme}://{parsed.netloc}")
    return frozenset(origins)


def _parse_trusted_proxies(raw: str | None) -> tuple[ipaddress.IPv4Network | ipaddress.IPv6Network, ...]:
    nets: list[ipaddress.IPv4Network | ipaddress.IPv6Network] = []
    if not raw:
        return tuple(nets)
    for item in raw.split(","):
        cleaned = item.strip()
        if not cleaned:
            continue
        try:
            nets.append(ipaddress.ip_network(cleaned, strict=False))
        except ValueError:
            continue
    return tuple(nets)


@dataclass(frozen=True)
class Settings:
    app_env: str
    is_production: bool
    host: str
    port: int
    db_path: Path
    backup_dir: Path
    db_backup_keep: int
    database_url: str
    db_backend: str
    jwt_secret: str
    jwt_secret_ephemeral: bool
    pseudonym_key: str
    pseudonym_key_ephemeral: bool
    trusted_proxies: tuple[ipaddress.IPv4Network | ipaddress.IPv6Network, ...]
    token_ttl_seconds: int
    allowed_origins: frozenset[str]
    seed_demo_data: bool
    bootstrap_admin_email: str
    bootstrap_admin_password: str
    login_rate_limit_max: int
    login_rate_limit_window_sec: int
    max_body_bytes: int
    smtp_host: str
    smtp_port: int
    smtp_user: str
    smtp_password: str
    smtp_from: str
    smtp_use_tls: bool
    alert_webhook_url: str
    ncbi_shadow_mode: bool
    ncbi_artifacts_dir: Path


def load_settings() -> Settings:
    raw_env = (os.environ.get("AMR_ENV") or os.environ.get("NODE_ENV") or "development").strip().lower()
    app_env = "production" if raw_env in {"prod", "production"} else "development"
    is_production = app_env == "production"

    raw_db_path = (os.environ.get("AMR_DB_PATH") or "").strip()
    if raw_db_path:
        db_path = Path(raw_db_path)
    else:
        default_db = DATA_DIR / "amr_nexus.db"
        if _is_writable_dir(DATA_DIR) and (not default_db.exists() or os.access(default_db, os.W_OK)):
            db_path = default_db
        else:
            db_path = _resolve_storage_dir(DATA_DIR, "data") / "amr_nexus.db"

    raw_backup_dir = (os.environ.get("AMR_BACKUP_DIR") or "").strip()
    backup_dir = Path(raw_backup_dir) if raw_backup_dir else _resolve_storage_dir(DATA_DIR / "backups", "backups")

    env_secret = (os.environ.get("AMR_JWT_SECRET") or "").strip()
    jwt_ephemeral = len(env_secret) < 16
    if is_production and jwt_ephemeral:
        raise RuntimeError(
            "AMR_JWT_SECRET must be set (>= 16 chars, 64 hex chars recommended) when AMR_ENV=production."
        )
    jwt_secret = env_secret if not jwt_ephemeral else secrets.token_hex(32)

    env_pseudo_key = (os.environ.get("AMR_PSEUDONYM_KEY") or "").strip()
    if env_pseudo_key and env_pseudo_key == jwt_secret:
        raise RuntimeError(
            "AMR_PSEUDONYM_KEY must be distinct from AMR_JWT_SECRET."
        )
    pseudo_ephemeral = len(env_pseudo_key) < 16
    if is_production and pseudo_ephemeral:
        raise RuntimeError(
            "AMR_PSEUDONYM_KEY must be set (>= 16 chars, 64 hex chars recommended) "
            "and distinct from AMR_JWT_SECRET when AMR_ENV=production."
        )
    if pseudo_ephemeral:
        import sys as _sys

        print(
            '{"level":"warning","event":"ephemeral_pseudonym_key",'
            '"detail":"AMR_PSEUDONYM_KEY not set or <16 chars; generated ephemeral random key for non-production."}',
            file=_sys.stderr,
            flush=True,
        )
        pseudonym_key = secrets.token_hex(32)
    else:
        pseudonym_key = env_pseudo_key

    bootstrap_pw = (os.environ.get("AMR_BOOTSTRAP_ADMIN_PASSWORD") or "").strip()
    bootstrap_email = (
        os.environ.get("AMR_BOOTSTRAP_ADMIN_EMAIL") or "admin@health.go.ke"
    ).strip().lower()

    raw_db_url = (os.environ.get("AMR_DATABASE_URL") or "").strip()
    if raw_db_url:
        parsed_db = urlparse(raw_db_url)
        if parsed_db.scheme not in {"postgres", "postgresql"}:
            raise ValueError(
                f"Unsupported AMR_DATABASE_URL scheme '{parsed_db.scheme}'. "
                "Expected 'postgresql://' or 'postgres://'."
            )
        db_backend = "postgres"
    else:
        db_backend = "sqlite"

    return Settings(
        app_env=app_env,
        is_production=is_production,
        host=(os.environ.get("AMR_BACKEND_HOST") or "127.0.0.1").strip(),
        port=int(os.environ.get("AMR_BACKEND_PORT") or "8001"),
        db_path=db_path,
        backup_dir=backup_dir,
        db_backup_keep=max(1, int(os.environ.get("AMR_DB_BACKUP_KEEP") or "7")),
        database_url=raw_db_url,
        db_backend=db_backend,
        jwt_secret=jwt_secret,
        jwt_secret_ephemeral=jwt_ephemeral,
        pseudonym_key=pseudonym_key,
        pseudonym_key_ephemeral=pseudo_ephemeral,
        trusted_proxies=_parse_trusted_proxies(os.environ.get("AMR_TRUSTED_PROXIES")),
        token_ttl_seconds=max(300, int(os.environ.get("AMR_TOKEN_TTL_SECONDS") or str(8 * 3600))),
        allowed_origins=_parse_origins(os.environ.get("AMR_ALLOWED_ORIGINS"), os.environ.get("APP_URL")),
        seed_demo_data=_parse_bool(os.environ.get("AMR_SEED_DEMO_DATA"), default=not is_production),
        bootstrap_admin_email=bootstrap_email,
        bootstrap_admin_password=bootstrap_pw,
        login_rate_limit_max=max(3, int(os.environ.get("AMR_LOGIN_RATE_LIMIT") or "8")),
        login_rate_limit_window_sec=max(60, int(os.environ.get("AMR_LOGIN_WINDOW_SECONDS") or "300")),
        max_body_bytes=2 * 1024 * 1024,
        smtp_host=(os.environ.get("AMR_SMTP_HOST") or "").strip(),
        smtp_port=int(os.environ.get("AMR_SMTP_PORT") or "587"),
        smtp_user=(os.environ.get("AMR_SMTP_USER") or "").strip(),
        smtp_password=(os.environ.get("AMR_SMTP_PASSWORD") or "").strip(),
        smtp_from=(os.environ.get("AMR_SMTP_FROM") or "noreply@amrnexus.health.go.ke").strip(),
        smtp_use_tls=_parse_bool(os.environ.get("AMR_SMTP_TLS"), default=True),
        alert_webhook_url=(os.environ.get("AMR_ALERT_WEBHOOK_URL") or "").strip(),
        ncbi_shadow_mode=_parse_bool(os.environ.get("AMR_NCBI_SHADOW_MODE"), default=False),
        ncbi_artifacts_dir=Path(
            (os.environ.get("AMR_NCBI_ARTIFACTS_DIR") or "").strip() or str(NCBI_ARTIFACTS_DIR)
        ),
    )


SETTINGS = load_settings()

# Backward-compatible module-level aliases
DB_PATH = SETTINGS.db_path
HOST = SETTINGS.host
PORT = SETTINGS.port
JWT_SECRET = SETTINGS.jwt_secret
TOKEN_TTL_SECONDS = SETTINGS.token_ttl_seconds
ALLOWED_ORIGINS = set(SETTINGS.allowed_origins)
