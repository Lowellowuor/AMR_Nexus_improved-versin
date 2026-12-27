"""
Notification delivery gateway for AMR Nexus alerts.
Supports live SMTP delivery when configured via server environment variables
and falls back cleanly to persistent SQLite delivery logs.
"""

from __future__ import annotations

import ipaddress
import json
import smtplib
import socket
import sqlite3
import time
import urllib.request
import uuid
from datetime import datetime, timezone
from email.message import EmailMessage
from typing import Any
from urllib.parse import urlparse

from backend.config import SETTINGS


def _is_safe_webhook_url(raw_url: str) -> bool:
    """Validate webhook target is https/http and does not resolve to private/loopback/metadata IPs."""
    try:
        parsed = urlparse(raw_url.strip())
        if parsed.scheme not in {"https", "http"} or not parsed.hostname:
            return False
        host = parsed.hostname.lower()
        if host in {"localhost", "127.0.0.1", "::1"}:
            return False
        infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80))
        for info in infos:
            addr = ipaddress.ip_address(info[4][0])
            if addr.is_private or addr.is_loopback or addr.is_link_local or addr.is_reserved:
                return False
        return True
    except Exception:
        return False


def _send_webhook_failover(payload: dict[str, Any]) -> bool:
    url = SETTINGS.alert_webhook_url
    if not url or not _is_safe_webhook_url(url):
        return False
    try:
        data = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=data,
            method="POST",
            headers={"Content-Type": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=6) as resp:
            return 200 <= resp.status < 300
    except Exception:
        return False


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
    attempts = 0

    if channel.lower() == "email" and SETTINGS.smtp_host and recipient_emails:
        email_msg = EmailMessage()
        email_msg["Subject"] = subject[:180]
        email_msg["From"] = SETTINGS.smtp_from
        email_msg["To"] = ", ".join(recipient_emails[:20])
        email_msg.set_content(message)

        delivered = False
        for attempt in range(2):
            attempts += 1
            try:
                with smtplib.SMTP(SETTINGS.smtp_host, SETTINGS.smtp_port, timeout=8) as smtp:
                    if SETTINGS.smtp_use_tls:
                        smtp.starttls()
                    if SETTINGS.smtp_user and SETTINGS.smtp_password:
                        smtp.login(SETTINGS.smtp_user, SETTINGS.smtp_password)
                    smtp.send_message(email_msg)
                delivered = True
                status = "delivered_smtp"
                break
            except Exception:
                if attempt == 0:
                    time.sleep(0.25)

        if not delivered:
            if _send_webhook_failover(
                {
                    "id": nid,
                    "channel": channel,
                    "recipient_role": recipient_role,
                    "subject": subject[:180],
                    "message": message[:1000],
                    "reason": "smtp_delivery_failed",
                    "timestamp": now,
                }
            ):
                status = "delivered_webhook_failover"
            else:
                status = "failed_needs_escalation"
    elif channel.lower() == "email" and SETTINGS.alert_webhook_url:
        if _send_webhook_failover(
            {
                "id": nid,
                "channel": channel,
                "recipient_role": recipient_role,
                "subject": subject[:180],
                "message": message[:1000],
                "reason": "smtp_unconfigured_failover",
                "timestamp": now,
            }
        ):
            status = "delivered_webhook_failover"
        else:
            status = "failed_needs_escalation"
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
        "attempts": attempts,
        "smtp_configured": bool(SETTINGS.smtp_host),
        "webhook_failover_configured": bool(SETTINGS.alert_webhook_url),
        "sent_at": now,
    }
