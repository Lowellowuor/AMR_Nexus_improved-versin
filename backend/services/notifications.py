"""
Notification delivery gateway for AMR Nexus alerts.
Supports live SMTP delivery when configured via server environment variables
and falls back cleanly to persistent SQLite delivery logs.
"""

from __future__ import annotations

import smtplib
import sqlite3
import uuid
from datetime import datetime, timezone
from email.message import EmailMessage
from typing import Any

from backend.config import SETTINGS


def dispatch_notification(
    conn: sqlite3.Connection,
    *,
    channel: str,
    recipient_role: str,
    subject: str,
    message: str,
    recipient_emails: list[str] | None = None,
) -> dict[str, Any]:
    nid = f"nlog_{uuid.uuid4().hex[:8]}"
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    status = "logged_only"

    if channel.lower() == "email" and SETTINGS.smtp_host and recipient_emails:
        try:
            email_msg = EmailMessage()
            email_msg["Subject"] = subject[:180]
            email_msg["From"] = SETTINGS.smtp_from
            email_msg["To"] = ", ".join(recipient_emails[:20])
            email_msg.set_content(message)

            with smtplib.SMTP(SETTINGS.smtp_host, SETTINGS.smtp_port, timeout=8) as smtp:
                if SETTINGS.smtp_use_tls:
                    smtp.starttls()
                if SETTINGS.smtp_user and SETTINGS.smtp_password:
                    smtp.login(SETTINGS.smtp_user, SETTINGS.smtp_password)
                smtp.send_message(email_msg)
            status = "delivered_smtp"
        except Exception:
            status = "smtp_failed_logged"
    elif channel.lower() in {"in-app", "in_app"}:
        status = "delivered"

    conn.execute(
        """
        INSERT INTO notification_log (id, channel, recipient_role, subject, message, status, sent_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (nid, channel[:40], recipient_role[:32], subject[:200], message[:2000], status, now),
    )
    return {
        "id": nid,
        "channel": channel,
        "recipient_role": recipient_role,
        "status": status,
        "smtp_configured": bool(SETTINGS.smtp_host),
        "sent_at": now,
    }
