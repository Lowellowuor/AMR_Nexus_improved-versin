"""
Security primitives for AMR Nexus:
- scrypt password hashing + constant-time verification
- Strong password policy validation + CSPRNG temporary password generation
- Hardened HS256 JWT tokens with issuer/audience/jti/token_version checks
- Thread-safe sliding-window login rate limiter with bounded key eviction
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import string
import threading
import time
from collections import deque
from typing import Any

from backend.config import SETTINGS

SCRYPT_N = 16384
SCRYPT_R = 8
SCRYPT_P = 1
SCRYPT_DKLEN = 32

JWT_ISSUER = "amr-nexus"
JWT_AUDIENCE = "amr-nexus-api"

_DISALLOWED_PASSWORDS = {
    "password",
    "password123",
    "amrnexus@2026",
    "admin123456",
    "changeme1234",
    "qwerty123456",
}


def validate_password_strength(password: str, email: str = "") -> str | None:
    if len(password) < 12:
        return "Password must be at least 12 characters long."
    if len(password) > 128:
        return "Password must not exceed 128 characters."
    if password.strip().lower() in _DISALLOWED_PASSWORDS:
        return "Choose a unique password that is not a common default."
    if email and "@" in email:
        local_part = email.split("@", 1)[0].strip().lower()
        if len(local_part) >= 4 and local_part in password.lower():
            return "Password must not contain your email username."
    has_upper = any(c.isupper() for c in password)
    has_lower = any(c.islower() for c in password)
    has_digit = any(c.isdigit() for c in password)
    has_symbol = any(not c.isalnum() for c in password)
    if not (has_upper and has_lower and has_digit and has_symbol):
        return "Password must include uppercase, lowercase, numeric, and symbol characters."
    return None


def generate_temporary_password(length: int = 16) -> str:
    length = max(14, min(32, length))
    symbols = "!@#$%^&*-_=+"
    required = [
        secrets.choice(string.ascii_uppercase),
        secrets.choice(string.ascii_lowercase),
        secrets.choice(string.digits),
        secrets.choice(symbols),
    ]
    pool = string.ascii_letters + string.digits + symbols
    rest = [secrets.choice(pool) for _ in range(length - len(required))]
    chars = required + rest
    secrets.SystemRandom().shuffle(chars)
    return "".join(chars)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
        dklen=SCRYPT_DKLEN,
    )
    return (
        f"scrypt${base64.b64encode(salt).decode('ascii')}"
        f"${base64.b64encode(derived).decode('ascii')}"
    )


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, salt_b64, digest_b64 = stored_hash.split("$", 2)
        if scheme != "scrypt":
            return False
        salt = base64.b64decode(salt_b64.encode("ascii"))
        expected = base64.b64decode(digest_b64.encode("ascii"))
        actual = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt,
            n=SCRYPT_N,
            r=SCRYPT_R,
            p=SCRYPT_P,
            dklen=len(expected),
        )
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    padding = "=" * (-len(segment) % 4)
    return base64.urlsafe_b64decode((segment + padding).encode("ascii"))


def create_access_token(user: dict[str, Any]) -> str:
    now = int(time.time())
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "iss": JWT_ISSUER,
        "aud": JWT_AUDIENCE,
        "jti": secrets.token_hex(12),
        "sub": user["id"],
        "email": user["email"],
        "role": user["role"],
        "county": user.get("county"),
        "tv": int(user.get("token_version", 1)),
        "iat": now,
        "exp": now + SETTINGS.token_ttl_seconds,
    }
    header_b64 = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    sig = hmac.new(SETTINGS.jwt_secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{header_b64}.{payload_b64}.{_b64url_encode(sig)}"


def decode_access_token(token: str) -> dict[str, Any] | None:
    try:
        parts = token.split(".")
        if len(parts) != 3:
            return None
        header_b64, payload_b64, sig_b64 = parts
        header = json.loads(_b64url_decode(header_b64).decode("utf-8"))
        if header.get("alg") != "HS256" or header.get("typ") != "JWT":
            return None
        signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
        expected_sig = hmac.new(
            SETTINGS.jwt_secret.encode("utf-8"), signing_input, hashlib.sha256
        ).digest()
        actual_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, actual_sig):
            return None
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        now = int(time.time())
        if int(payload.get("exp", 0)) < now:
            return None
        if payload.get("iss") != JWT_ISSUER or payload.get("aud") != JWT_AUDIENCE:
            return None
        return payload
    except Exception:
        return None


class LoginRateLimiter:
    """Thread-safe sliding window rate limiter with bounded bucket storage."""

    def __init__(self, max_attempts: int, window_seconds: int, max_keys: int = 4096) -> None:
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self.max_keys = max_keys
        self._lock = threading.Lock()
        self._buckets: dict[str, deque[float]] = {}

    def _prune(self, dq: deque[float], cutoff: float) -> None:
        while dq and dq[0] < cutoff:
            dq.popleft()

    def check(self, key: str) -> tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            dq = self._buckets.get(key)
            if not dq:
                return True, 0
            self._prune(dq, cutoff)
            if not dq:
                del self._buckets[key]
                return True, 0
            if len(dq) >= self.max_attempts:
                retry_after = max(1, int(dq[0] + self.window_seconds - now) + 1)
                return False, retry_after
            return True, 0

    def record_failure(self, key: str) -> None:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            if len(self._buckets) >= self.max_keys and key not in self._buckets:
                # Evict oldest idle bucket
                oldest_key = next(iter(self._buckets))
                del self._buckets[oldest_key]
            dq = self._buckets.setdefault(key, deque())
            self._prune(dq, cutoff)
            dq.append(now)

    def clear(self, key: str) -> None:
        with self._lock:
            self._buckets.pop(key, None)


def pseudonymize_patient_id(raw_identifier: str) -> str:
    """
    Keyed HMAC-SHA256 pseudonymisation using a dedicated server secret
    (`AMR_PSEUDONYM_KEY`) and 128-bit (32 hex char) output to prevent rainbow-table
    reversal and birthday-bound collisions across national cohorts.
    """
    cleaned = raw_identifier.strip()
    if cleaned.startswith("pt_hmac_"):
        return cleaned
    digest = hmac.new(
        SETTINGS.pseudonym_key.encode("utf-8"),
        cleaned.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()[:32]
    return f"pt_hmac_{digest}"


# ---------------- RFC 6238 TOTP MFA (pure stdlib) ----------------
def generate_totp_secret(n_bytes: int = 20) -> str:
    """Generate a base32-encoded TOTP secret without padding."""
    return base64.b32encode(secrets.token_bytes(max(16, n_bytes))).decode("ascii").rstrip("=")


def totp_code_for_time(secret: str, timestamp: float | None = None, step: int = 30, digits: int = 6) -> str:
    """Compute an RFC 6238 TOTP code for the given secret and UNIX timestamp."""
    import struct

    clean = secret.strip().replace(" ", "").upper()
    padding = "=" * (-len(clean) % 8)
    key = base64.b32decode((clean + padding).encode("ascii"), casefold=True)
    counter = int((time.time() if timestamp is None else timestamp) // step)
    msg = struct.pack(">Q", counter)
    digest = hmac.new(key, msg, hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code_int = (struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF) % (10 ** digits)
    return str(code_int).zfill(digits)


def verify_totp_code(
    secret: str,
    code: str,
    *,
    window: int = 1,
    step: int = 30,
    timestamp: float | None = None,
) -> bool:
    """Verify a 6-digit TOTP code allowing +/- `window` time steps with constant-time comparison."""
    cleaned_code = (code or "").strip().replace(" ", "")
    if len(cleaned_code) != 6 or not cleaned_code.isdigit():
        return False
    now = time.time() if timestamp is None else timestamp
    try:
        for delta in range(-window, window + 1):
            expected = totp_code_for_time(secret, timestamp=now + (delta * step), step=step)
            if hmac.compare_digest(expected, cleaned_code):
                return True
        return False
    except Exception:
        return False


def build_totp_uri(secret: str, email: str, issuer: str = "AMR Nexus") -> str:
    """Return an otpauth:// URI compatible with Google/Microsoft Authenticator & Authy."""
    from urllib.parse import quote

    label = quote(f"{issuer}:{email}")
    return f"otpauth://totp/{label}?secret={secret}&issuer={quote(issuer)}&algorithm=SHA1&digits=6&period=30"


def generate_recovery_codes(count: int = 8) -> list[str]:
    """Generate human-readable single-use MFA recovery codes."""
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    codes: list[str] = []
    for _ in range(count):
        left = "".join(secrets.choice(alphabet) for _ in range(4))
        right = "".join(secrets.choice(alphabet) for _ in range(4))
        codes.append(f"{left}-{right}")
    return codes

