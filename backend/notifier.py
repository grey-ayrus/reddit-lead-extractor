from __future__ import annotations

import html
import logging
import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from typing import Any

import httpx

from config import settings

logger = logging.getLogger(__name__)


def _format_lead_text(lead: dict[str, Any]) -> str:
    budget = ""
    if lead.get("budget_min"):
        budget = f"${lead['budget_min']}"
        if lead.get("budget_max"):
            budget += f" - ${lead['budget_max']}"

    skills = ", ".join(lead.get("skills", [])[:8]) or "none"
    contacts = []
    if lead.get("contact_email"):
        contacts.append(lead["contact_email"])
    if lead.get("contact_discord"):
        contacts.append(f"Discord: {lead['contact_discord']}")
    if lead.get("contact_other"):
        contacts.append(lead["contact_other"])

    return (
        f"Score: {lead.get('score', 0)} | {lead.get('post_type', '?')} | r/{lead.get('subreddit', '?')}\n"
        f"{lead.get('title', 'No title')}\n"
        f"Budget: {budget or 'not specified'}\n"
        f"Skills: {skills}\n"
        f"Contact: {', '.join(contacts) or 'none'}\n"
        f"URL: {lead.get('url', '')}\n"
    )


async def send_discord_webhook(leads: list[dict[str, Any]]) -> bool:
    if not settings.discord_webhook_url:
        return False

    embeds = []
    for lead in leads[:10]:
        color = 0x00CEC9 if lead.get("score", 0) >= 70 else 0xFDCB6E
        budget = ""
        if lead.get("budget_min"):
            budget = f"${lead['budget_min']}"
            if lead.get("budget_max"):
                budget += f" - ${lead['budget_max']}"

        fields = [
            {"name": "Score", "value": str(lead.get("score", 0)), "inline": True},
            {"name": "Type", "value": lead.get("post_type", "?"), "inline": True},
            {"name": "Subreddit", "value": f"r/{lead.get('subreddit', '?')}", "inline": True},
        ]
        if budget:
            fields.append({"name": "Budget", "value": budget, "inline": True})
        skills = lead.get("skills", [])
        if skills:
            fields.append({"name": "Skills", "value": ", ".join(skills[:6]), "inline": False})

        embeds.append({
            "title": lead.get("title", "New Lead")[:256],
            "url": lead.get("url", ""),
            "color": color,
            "fields": fields,
            "footer": {"text": f"by u/{lead.get('author', '?')}"},
        })

    payload = {
        "content": f"**{len(leads)} new high-score lead{'s' if len(leads) != 1 else ''}!**",
        "embeds": embeds,
    }

    try:
        async with httpx.AsyncClient(timeout=10, verify=True) as client:
            r = await client.post(settings.discord_webhook_url, json=payload)
            r.raise_for_status()
        logger.info("Discord notification sent for %d leads", len(leads))
        return True
    except Exception as e:
        logger.error("Discord webhook failed: %s", e)
        return False


def send_email_notification(leads: list[dict[str, Any]]) -> bool:
    if not all([settings.email_smtp_host, settings.email_from, settings.email_to]):
        return False

    subject = f"[Lead Extractor] {len(leads)} new high-score lead{'s' if len(leads) != 1 else ''}!"

    body_parts = [f"Found {len(leads)} leads scoring {settings.notify_min_score}+:\n"]
    for i, lead in enumerate(leads[:20], 1):
        body_parts.append(f"--- Lead #{i} ---")
        body_parts.append(_format_lead_text(lead))
    body = "\n".join(body_parts)

    html_parts = [
        "<html><body style='font-family:sans-serif;'>",
        f"<h2>Found {len(leads)} high-score leads</h2>",
    ]
    for lead in leads[:20]:
        score = lead.get("score", 0)
        color = "#00CEC9" if score >= 70 else "#FDCB6E" if score >= 40 else "#E17055"
        html_parts.append(
            f"<div style='border:1px solid #ddd;border-radius:8px;padding:12px;margin:8px 0;'>"
            f"<span style='background:{color};color:#fff;padding:2px 8px;border-radius:12px;font-weight:bold;'>{score}</span> "
            f"<strong><a href='{html.escape(lead.get('url',''))}'>{html.escape(lead.get('title','')[:100])}</a></strong><br>"
            f"<small>r/{lead.get('subreddit','')} &middot; u/{lead.get('author','')} &middot; {lead.get('post_type','')}</small>"
            f"</div>"
        )
    html_parts.append("</body></html>")

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = settings.email_from
    msg["To"] = settings.email_to
    msg.attach(MIMEText(body, "plain"))
    msg.attach(MIMEText("\n".join(html_parts), "html"))

    try:
        with smtplib.SMTP(settings.email_smtp_host, settings.email_smtp_port, timeout=30) as server:
            server.starttls()
            if settings.email_smtp_user:
                server.login(settings.email_smtp_user, settings.email_smtp_pass)
            server.send_message(msg)
        logger.info("Email notification sent for %d leads", len(leads))
        return True
    except Exception as e:
        logger.error("Email notification failed: %s", e)
        return False


async def notify_high_score_leads(leads: list[dict[str, Any]]):
    """Send notifications for leads that meet the score threshold."""
    high_score = [l for l in leads if l.get("score", 0) >= settings.notify_min_score]
    if not high_score:
        return

    await send_discord_webhook(high_score)

    import asyncio
    await asyncio.to_thread(send_email_notification, high_score)
