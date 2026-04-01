from __future__ import annotations

import csv
import io
from typing import Any

from openpyxl import Workbook

EXPORT_COLUMNS = [
    "id", "title", "author", "subreddit", "url", "post_type", "score",
    "status", "bookmarked", "source_type", "source_platform",
    "budget_min", "budget_max", "skills", "contact_email", "contact_discord",
    "contact_other", "negative_flags", "geo_region", "flair", "notes",
    "num_comments", "created_at", "scraped_at",
]


def _row(lead: Any) -> list[str]:
    return [
        str(lead.id),
        lead.title,
        lead.author,
        lead.subreddit,
        lead.url,
        lead.post_type,
        str(lead.score),
        getattr(lead, "status", "new"),
        str(getattr(lead, "bookmarked", False)),
        getattr(lead, "source_type", "post"),
        getattr(lead, "source_platform", "reddit"),
        str(lead.budget_min or ""),
        str(lead.budget_max or ""),
        ", ".join(lead.skills) if lead.skills else "",
        lead.contact_email or "",
        lead.contact_discord or "",
        lead.contact_other or "",
        ", ".join(lead.negative_flags) if lead.negative_flags else "",
        getattr(lead, "geo_region", "") or "",
        lead.flair or "",
        getattr(lead, "notes", "") or "",
        str(getattr(lead, "num_comments", 0)),
        str(lead.created_at) if lead.created_at else "",
        str(lead.scraped_at) if lead.scraped_at else "",
    ]


def export_csv(leads: list[Any]) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(EXPORT_COLUMNS)
    for lead in leads:
        writer.writerow(_row(lead))
    return buf.getvalue().encode("utf-8")


def export_excel(leads: list[Any]) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Leads"
    ws.append(EXPORT_COLUMNS)
    for lead in leads:
        ws.append(_row(lead))

    for col_cells in ws.columns:
        max_len = max(len(str(cell.value or "")) for cell in col_cells)
        ws.column_dimensions[col_cells[0].column_letter].width = min(max_len + 2, 50)

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
