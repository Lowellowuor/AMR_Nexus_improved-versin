"""
Strict typed input validation and normalization helpers for API request payloads.
"""

from __future__ import annotations

from typing import Any


class InputValidationError(ValueError):
    """Raised when incoming payload fields fail schema or domain validation."""


def require_str(
    payload: dict[str, Any],
    field: str,
    *,
    min_len: int = 1,
    max_len: int = 240,
) -> str:
    raw = payload.get(field)
    if not isinstance(raw, str):
        raise InputValidationError(f"Field '{field}' must be a string.")
    cleaned = raw.strip()
    if len(cleaned) < min_len:
        raise InputValidationError(f"Field '{field}' must be at least {min_len} character(s).")
    if len(cleaned) > max_len:
        raise InputValidationError(f"Field '{field}' must not exceed {max_len} characters.")
    return cleaned


def optional_str(
    payload: dict[str, Any],
    field: str,
    *,
    default: str | None = None,
    max_len: int = 240,
) -> str | None:
    raw = payload.get(field)
    if raw is None:
        return default
    if not isinstance(raw, str):
        raise InputValidationError(f"Field '{field}' must be a string.")
    cleaned = raw.strip()
    if not cleaned:
        return default
    if len(cleaned) > max_len:
        raise InputValidationError(f"Field '{field}' must not exceed {max_len} characters.")
    return cleaned


def require_enum(
    payload: dict[str, Any],
    field: str,
    allowed: set[str],
    *,
    case_sensitive: bool = True,
    default: str | None = None,
) -> str:
    raw = payload.get(field)
    if raw is None or (isinstance(raw, str) and not raw.strip()):
        if default is not None:
            return default
        raise InputValidationError(f"Field '{field}' is required.")
    if not isinstance(raw, str):
        raise InputValidationError(f"Field '{field}' must be a string.")
    val = raw.strip()
    if not case_sensitive:
        lookup = {a.lower(): a for a in allowed}
        matched = lookup.get(val.lower())
        if matched is None:
            raise InputValidationError(f"Field '{field}' must be one of: {', '.join(sorted(allowed))}.")
        return matched
    if val not in allowed:
        raise InputValidationError(f"Field '{field}' must be one of: {', '.join(sorted(allowed))}.")
    return val


def optional_float(
    payload: dict[str, Any],
    field: str,
    *,
    min_val: float | None = None,
    max_val: float | None = None,
) -> float | None:
    raw = payload.get(field)
    if raw is None or raw == "":
        return None
    try:
        val = float(raw)
    except (TypeError, ValueError) as exc:
        raise InputValidationError(f"Field '{field}' must be a valid number.") from exc
    if min_val is not None and val < min_val:
        raise InputValidationError(f"Field '{field}' must be >= {min_val}.")
    if max_val is not None and val > max_val:
        raise InputValidationError(f"Field '{field}' must be <= {max_val}.")
    return val


def optional_int(
    payload: dict[str, Any],
    field: str,
    *,
    min_val: int | None = None,
    max_val: int | None = None,
) -> int | None:
    raw = payload.get(field)
    if raw is None or raw == "":
        return None
    try:
        val = int(raw)
    except (TypeError, ValueError) as exc:
        raise InputValidationError(f"Field '{field}' must be an integer.") from exc
    if min_val is not None and val < min_val:
        raise InputValidationError(f"Field '{field}' must be >= {min_val}.")
    if max_val is not None and val > max_val:
        raise InputValidationError(f"Field '{field}' must be <= {max_val}.")
    return val


def parse_string_list(payload: dict[str, Any], field: str, *, max_items: int = 25) -> list[str]:
    raw = payload.get(field)
    if raw is None:
        return []
    if not isinstance(raw, list):
        raise InputValidationError(f"Field '{field}' must be an array.")
    items: list[str] = []
    for entry in raw[:max_items]:
        if isinstance(entry, str) and entry.strip():
            items.append(entry.strip()[:120])
    return items
