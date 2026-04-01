from __future__ import annotations

import hashlib
import re


def _normalize_text(text: str) -> str:
    text = text.lower().strip()
    text = re.sub(r'[^\w\s]', '', text)
    text = re.sub(r'\s+', ' ', text)
    return text


def compute_content_hash(title: str, body: str, author: str) -> str:
    normalized = _normalize_text(f"{title} {body[:500]} {author}")
    return hashlib.sha256(normalized.encode()).hexdigest()[:32]
