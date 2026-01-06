"""Email sending module with console and SendGrid modes."""

import json
import os
import urllib.request
import urllib.error
from typing import Optional

from .env import get_env


def send_email(to: str, subject: str, body: str) -> None:
    """
    Send an email using either SendGrid (if API key is set) or console logging.
    
    Args:
        to: Recipient email address
        subject: Email subject
        body: Email body (plain text)
    """
    sendgrid_key = get_env('SENDGRID_API_KEY')
    from_email = get_env('EMAIL_FROM', 'no-reply@example.com')
    
    if sendgrid_key:
        _send_via_sendgrid(sendgrid_key, from_email, to, subject, body)
    else:
        _send_via_console(to, subject, body)


def _send_via_console(to: str, subject: str, body: str) -> None:
    """Log email to console (development mode)."""
    print("\n" + "=" * 60)
    print("EMAIL (console mode)")
    print("=" * 60)
    print(f"To: {to}")
    print(f"Subject: {subject}")
    print("-" * 60)
    print(body)
    print("=" * 60 + "\n")


def _send_via_sendgrid(api_key: str, from_email: str, to: str, subject: str, body: str) -> None:
    """Send email via SendGrid API."""
    url = "https://api.sendgrid.com/v3/mail/send"
    
    payload = {
        "personalizations": [
            {"to": [{"email": to}]}
        ],
        "from": {"email": from_email},
        "subject": subject,
        "content": [
            {"type": "text/plain", "value": body}
        ]
    }
    
    data = json.dumps(payload).encode('utf-8')
    
    request = urllib.request.Request(
        url,
        data=data,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json"
        },
        method="POST"
    )
    
    try:
        with urllib.request.urlopen(request) as response:
            print(f"Email sent to {to}, status: {response.status}")
    except urllib.error.HTTPError as e:
        print(f"SendGrid error: {e.code} - {e.read().decode('utf-8')}")
        raise
