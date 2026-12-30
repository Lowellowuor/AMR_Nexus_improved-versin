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
import queue
import random
import threading
import time
import urllib.request
import uuid
from datetime import datetime, timezone
from email.message import EmailMessage
from typing import Any
from urllib.parse import urlparse

from backend.config import SETTINGS

_SMTP_QUEUE: queue.Queue[dict[str, Any]] = queue.Queue(maxsize=256)
_WORKER_LOCK = threading.Lock()
_WORKER_STARTED = False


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


def _deliver_email_or_webhook(job: dict[str, Any]) -> tuple[str, int]:
    nid = job["id"]
    channel = job["channel"]
    recipient_role = job["recipient_role"]
    subject = job["subject"]
    message = job["message"]
    recipient_emails = job.get("recipient_emails") or []
    now = job["now"]
    attempts = 0
    status = "logged_only"

    if channel.lower() == "email" and SETTINGS.smtp_host and recipient_emails:
        email_msg = EmailMessage()
        email_msg["Subject"] = subject[:180]
        email_msg["From"] = SETTINGS.smtp_from
        email_msg["To"] = ", ".join(recipient_emails[:20])
        email_msg.set_content(message)

        delivered = False
        for attempt in range(3):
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
                if attempt < 2:
                    # Exponential backoff with jitter (off HTTP request thread when async).
                    backoff = (0.25 * (2 ** attempt)) + random.uniform(0.0, 0.15)
                    time.sleep(backoff)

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
    return status, attempts


def _notification_worker() -> None:
    while True:
        job = _SMTP_QUEUE.get()
        try:
            _deliver_email_or_webhook(job)
        except Exception:
            pass
        finally:
            _SMTP_QUEUE.task_done()


def _ensure_worker_started() -> None:
    global _WORKER_STARTED
    with _WORKER_LOCK:
        if not _WORKER_STARTED:
            t = threading.Thread(target=_notification_worker, daemon=True, name="amr-notify-worker")
            t.start()
            _WORKER_STARTED = True


def dispatch_notification(
    conn: sqlite3.Connection,
    *,
    channel: str,
    recipient_role: str,
    subject: str,
    message: str,
    recipient_emails: list[str] | None = None,
    async_delivery: bool | None = None,
) -> dict[str, Any]:
    import os

    nid = f"nlog_{uuid.uuid4().hex[:8]}"
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    use_async = (
        async_delivery
        if async_delivery is not None
        else (os.environ.get("AMR_ASYNC_NOTIFICATIONS", "true").strip().lower() not in {"0", "false", "no"})
    )

    job = {
        "id": nid,
        "channel": channel,
        "recipient_role": recipient_role,
        "subject": subject,
        "message": message,
        "recipient_emails": recipient_emails or [],
        "now": now,
    }
    needs_network = (
        channel.lower() == "email"
        and ((SETTINGS.smtp_host and bool(recipient_emails)) or bool(SETTINGS.alert_webhook_url))
    )

    attempts = 0
    if needs_network and use_async:
        _ensure_worker_started()
        try:
            _SMTP_QUEUE.put_nowait(job)
            status = "queued_async"
        except queue.Full:
            status = "queue_full_dropped"
    else:
        status, attempts = _deliver_email_or_webhook(job)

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
