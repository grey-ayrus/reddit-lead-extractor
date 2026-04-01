from __future__ import annotations

import re
from typing import Any

from config import settings

_EMAIL_RE = re.compile(r"[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}")
_DISCORD_RE = re.compile(r"(?:discord(?:\.gg|app\.com)?[:/\s]*|#?\b)([a-zA-Z0-9_.]{2,32}#\d{4})", re.IGNORECASE)
_DISCORD_USER_RE = re.compile(r"(?:discord\s*(?:user(?:name)?)?[\s:]+)([a-zA-Z0-9_.]{2,32})", re.IGNORECASE)
_TELEGRAM_RE = re.compile(r"(?:t\.me/|telegram[\s:]+@?)([a-zA-Z0-9_]{5,})", re.IGNORECASE)
_TWITTER_RE = re.compile(r"(?:twitter\.com/|x\.com/|@)([a-zA-Z0-9_]{1,15})", re.IGNORECASE)

_BUDGET_PATTERNS = [
    re.compile(r"\$\s?([\d,]+(?:\.\d{2})?)\s*[-–—to]+\s*\$?\s*([\d,]+(?:\.\d{2})?)\s*(?:/\s*h(?:ou)?r|hr)?", re.IGNORECASE),
    re.compile(r"\$\s?([\d,]+(?:\.\d{2})?)\s*(?:/\s*h(?:ou)?r|hr)", re.IGNORECASE),
    re.compile(r"\$\s?([\d,]+(?:\.\d{2})?)\s*(?:fixed|flat|total|budget)?", re.IGNORECASE),
    re.compile(r"budget[\s:]*\$?\s*([\d,]+(?:\.\d{2})?)\s*[-–—to]*\s*\$?\s*([\d,]+(?:\.\d{2})?)?", re.IGNORECASE),
    re.compile(r"([\d,]+(?:\.\d{2})?)\s*(?:usd|dollars?)", re.IGNORECASE),
]

_HIRING_INDICATORS = [
    re.compile(r"\[hiring\]", re.IGNORECASE),
    re.compile(r"\bhiring\b", re.IGNORECASE),
    re.compile(r"\blooking\s+(?:for|to\s+hire)\b", re.IGNORECASE),
    re.compile(r"\bneed\s+(?:a|an)\s+\w+(?:er|or|ist|ant|dev|designer)\b", re.IGNORECASE),
    re.compile(r"\b(?:seeking|wanted|needed|searching\s+for)\b.*\b(?:developer|designer|freelancer|writer|editor|assistant|expert|specialist|contractor|consultant)\b", re.IGNORECASE),
    re.compile(r"\bjob\s*(?:opening|posting|opportunity|listing)\b", re.IGNORECASE),
    re.compile(r"\bwe(?:'re|\s+are)\s+(?:looking|hiring|seeking)\b", re.IGNORECASE),
    re.compile(r"\[task\]", re.IGNORECASE),
    re.compile(r"\[paid\]", re.IGNORECASE),
    re.compile(r"\bremote\s+(?:job|position|role|work)\b", re.IGNORECASE),
]

_FOR_HIRE_INDICATORS = [
    re.compile(r"\[for\s*hire\]", re.IGNORECASE),
    re.compile(r"\bfor\s*hire\b", re.IGNORECASE),
    re.compile(r"\bavailable\s+for\b", re.IGNORECASE),
    re.compile(r"\boffering\s+(?:my\s+)?services\b", re.IGNORECASE),
    re.compile(r"\[offer\]", re.IGNORECASE),
    re.compile(r"\bi\s+(?:can|will|am)\s+(?:help|build|create|design|develop|write|make)\b", re.IGNORECASE),
    re.compile(r"\bmy\s+(?:services|portfolio|skills|expertise)\b", re.IGNORECASE),
    re.compile(r"\bhire\s+me\b", re.IGNORECASE),
    re.compile(r"\byears?\s+(?:of\s+)?experience\b", re.IGNORECASE),
]

# --- Geographic / timezone patterns ---

_GEO_REGION_MAP: dict[str, tuple[str, str]] = {
    "us": ("US", "America"),
    "usa": ("US", "America"),
    "united states": ("US", "America"),
    "north america": ("North America", "America"),
    "na": ("North America", "America"),
    "canada": ("Canada", "America"),
    "uk": ("UK", "Europe/London"),
    "united kingdom": ("UK", "Europe/London"),
    "eu": ("EU", "Europe"),
    "europe": ("EU", "Europe"),
    "australia": ("Australia", "Australia"),
    "apac": ("APAC", "Asia"),
    "asia": ("Asia", "Asia"),
    "india": ("India", "Asia/Kolkata"),
    "latam": ("LATAM", "America"),
    "latin america": ("LATAM", "America"),
    "africa": ("Africa", "Africa"),
    "middle east": ("Middle East", "Asia"),
    "mena": ("MENA", "Asia"),
}

_GEO_PATTERNS = [
    re.compile(r"\[([A-Za-z ]+?)\s*only\]", re.IGNORECASE),
    re.compile(r"\b(us|usa|uk|eu|na|apac|latam|mena)\s+only\b", re.IGNORECASE),
    re.compile(r"\b(?:must\s+be\s+(?:based\s+)?in|located\s+in|based\s+in|residents?\s+of)\s+(?:the\s+)?([A-Za-z ]+?)(?:\.|,|\s*$)", re.IGNORECASE),
    re.compile(r"\b(?:timezone|time\s*zone|tz)[:\s]+([A-Z]{2,5}(?:[+-]\d{1,2})?)", re.IGNORECASE),
]

_TIMEZONE_PATTERNS = [
    re.compile(r"\b(EST|EDT|CST|CDT|MST|MDT|PST|PDT|ET|CT|MT|PT)\b"),
    re.compile(r"\b(GMT|UTC)([+-]\d{1,2})?\b", re.IGNORECASE),
    re.compile(r"\b(CET|CEST|EET|EEST|IST|JST|KST|AEST|AEDT|NZST)\b"),
    re.compile(r"\btimezone[:\s]*([\w/]+)", re.IGNORECASE),
]

_TZ_REGION_MAP: dict[str, str] = {
    "EST": "America", "EDT": "America", "ET": "America",
    "CST": "America", "CDT": "America", "CT": "America",
    "MST": "America", "MDT": "America", "MT": "America",
    "PST": "America", "PDT": "America", "PT": "America",
    "GMT": "Europe", "UTC": "UTC",
    "CET": "Europe", "CEST": "Europe",
    "EET": "Europe", "EEST": "Europe",
    "IST": "Asia/Kolkata", "JST": "Asia/Tokyo", "KST": "Asia/Seoul",
    "AEST": "Australia", "AEDT": "Australia", "NZST": "Pacific/Auckland",
}


def _clean_number(s: str) -> float:
    return float(s.replace(",", ""))


def extract_budget(text: str) -> tuple[float | None, float | None]:
    for pattern in _BUDGET_PATTERNS:
        match = pattern.search(text)
        if not match:
            continue
        groups = match.groups()
        try:
            if len(groups) >= 2 and groups[1]:
                return _clean_number(groups[0]), _clean_number(groups[1])
            return _clean_number(groups[0]), None
        except (ValueError, IndexError):
            continue
    return None, None


def extract_contacts(text: str) -> dict[str, str | None]:
    emails = _EMAIL_RE.findall(text)
    email = emails[0] if emails else None

    discord = None
    dm = _DISCORD_RE.search(text)
    if dm:
        discord = dm.group(1)
    else:
        dm2 = _DISCORD_USER_RE.search(text)
        if dm2:
            discord = dm2.group(1)

    other_contacts = []
    tm = _TELEGRAM_RE.search(text)
    if tm:
        other_contacts.append(f"telegram:@{tm.group(1)}")
    tw = _TWITTER_RE.search(text)
    if tw:
        handle = tw.group(1)
        if handle.lower() not in ("com", "status", "i", "the", "a"):
            other_contacts.append(f"twitter:@{handle}")

    return {
        "contact_email": email,
        "contact_discord": discord,
        "contact_other": "; ".join(other_contacts) if other_contacts else None,
    }


_SHORT_KEYWORDS = {"ai", "go", "r", "c", "d", "css", "sql", "php", "seo"}

def extract_skills(text: str) -> list[str]:
    text_lower = text.lower()
    found = []
    for kw in settings.default_keywords:
        kw_lower = kw.lower()
        if kw_lower in _SHORT_KEYWORDS:
            if re.search(r'(?<![a-z])' + re.escape(kw_lower) + r'(?![a-z])', text_lower):
                found.append(kw)
        else:
            if kw_lower in text_lower:
                found.append(kw)
    return sorted(set(found))


def detect_negative_keywords(text: str, negative_list: list[str] | None = None) -> list[str]:
    """Detect dealbreaker / red-flag keywords in text."""
    keywords = negative_list or settings.negative_keywords
    text_lower = text.lower()
    found = []
    for kw in keywords:
        kw_lower = kw.lower()
        if len(kw_lower) <= 3:
            if re.search(r'(?<![a-z])' + re.escape(kw_lower) + r'(?![a-z])', text_lower):
                found.append(kw)
        else:
            if kw_lower in text_lower:
                found.append(kw)
    return sorted(set(found))


def extract_geo(text: str) -> tuple[str | None, str | None]:
    """Extract geographic region and timezone requirement from post text.
    Returns (region_label, timezone_hint)."""
    region = None
    tz_hint = None

    for pattern in _GEO_PATTERNS:
        m = pattern.search(text)
        if m:
            raw = m.group(1).strip().lower()
            if raw in _GEO_REGION_MAP:
                region, tz_hint = _GEO_REGION_MAP[raw]
                break

    if not tz_hint:
        for pattern in _TIMEZONE_PATTERNS:
            m = pattern.search(text)
            if m:
                tz_raw = m.group(1).upper()
                tz_hint = _TZ_REGION_MAP.get(tz_raw, tz_raw)
                if not region:
                    if tz_raw in ("EST", "EDT", "ET", "CST", "CDT", "CT", "MST", "MDT", "MT", "PST", "PDT", "PT"):
                        region = "US"
                    elif tz_raw in ("GMT", "CET", "CEST", "EET", "EEST"):
                        region = "EU"
                break

    return region, tz_hint


def classify_post_type(title: str, body: str, flair: str | None) -> str:
    combined = f"{title} {body} {flair or ''}"

    hiring_score = sum(1 for p in _HIRING_INDICATORS if p.search(combined))
    for_hire_score = sum(1 for p in _FOR_HIRE_INDICATORS if p.search(combined))

    if flair:
        fl = flair.lower()
        if "hiring" in fl:
            hiring_score += 3
        elif "for hire" in fl or "forhire" in fl:
            for_hire_score += 3

    if hiring_score > for_hire_score:
        return "hiring"
    elif for_hire_score > hiring_score:
        return "for_hire"
    return "unknown"


def parse_post(normalized: dict[str, Any]) -> dict[str, Any]:
    """Run all parsers on a normalized post and return enriched fields."""
    full_text = f"{normalized['title']} {normalized['body']}"

    budget_min, budget_max = extract_budget(full_text)
    contacts = extract_contacts(full_text)
    skills = extract_skills(full_text)
    negative_flags = detect_negative_keywords(full_text)
    geo_region, geo_timezone = extract_geo(full_text)
    post_type = classify_post_type(
        normalized["title"],
        normalized["body"],
        normalized.get("flair"),
    )

    return {
        **normalized,
        "budget_min": budget_min,
        "budget_max": budget_max,
        **contacts,
        "skills": skills,
        "negative_flags": negative_flags,
        "geo_region": geo_region,
        "geo_timezone": geo_timezone,
        "post_type": post_type,
    }
