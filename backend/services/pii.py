"""PII redaction utilities for safe security and compliance audit logging.

Masks email local parts and replaces likely secret/credential dictionary fields
with ``[REDACTED]`` before metadata is persisted or logged.
"""

from __future__ import annotations

import re
from typing import Any

_EMAIL_RE = re.compile(r"([a-zA-Z0-9._%+-])([a-zA-Z0-9._%+-]*)(@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})")
_SECRET_KEY_FRAGMENTS = ("password", "secret", "token", "api_key", "apikey", "authorization", "card", "ssn")


def redact_email(value: str) -> str:
    """Mask the local part of an email address while preserving the domain."""
    def _mask(match: re.Match[str]) -> str:
        """Replace the interior characters of a matched email local part with asterisks."""
        first, rest, domain = match.group(1), match.group(2), match.group(3)
        return f"{first}{'*' * min(max(len(rest), 2), 6)}{domain}"

    return _EMAIL_RE.sub(_mask, value)


def redact_value(value: Any, key: str | None = None) -> Any:
    """Recursively redact likely secrets and email addresses for safe audit logging."""
    if key and any(fragment in key.lower() for fragment in _SECRET_KEY_FRAGMENTS):
        return "[REDACTED]"

    if isinstance(value, str):
        return redact_email(value)
    if isinstance(value, dict):
        return {k: redact_value(v, key=str(k)) for k, v in value.items()}
    if isinstance(value, list):
        return [redact_value(item) for item in value]
    return value


def redact_metadata(metadata: dict[str, Any] | None) -> dict[str, Any]:
    """Return a copy of an audit metadata dictionary with all sensitive values redacted."""
    if not metadata:
        return {}
    return {str(k): redact_value(v, key=str(k)) for k, v in metadata.items()}
