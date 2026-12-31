"""Security and compliance audit logging service.

Persists structured, PII-redacted event records to the ``security_audit_logs``
table so sensitive actions (profile changes, exports, deletions) are traceable.
"""

from __future__ import annotations

import json
import uuid
from typing import Any

from db import get_connection, utc_now_iso
from services.pii import redact_metadata


def log_security_event(
    *,
    action: str,
    user_id: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> None:
    """Persist a PII-redacted security/compliance audit log entry without breaking the caller."""
    safe_meta = redact_metadata(metadata)
    try:
        with get_connection() as conn:
            conn.execute(
                """
                INSERT INTO security_audit_logs (id, user_id, action, metadata_json, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    str(uuid.uuid4()),
                    user_id,
                    action,
                    json.dumps(safe_meta),
                    utc_now_iso(),
                ),
            )
            conn.commit()
    except Exception:
        # Audit logging must never crash the primary user flow
        pass
