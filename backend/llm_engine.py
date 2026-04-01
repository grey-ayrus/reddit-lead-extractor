from __future__ import annotations

import asyncio
import json
import logging
from typing import Any

import httpx
from groq import AsyncGroq

from config import settings

logger = logging.getLogger(__name__)

_client: AsyncGroq | None = None


def _get_client() -> AsyncGroq:
    global _client
    if _client is None:
        import certifi
        import ssl
        try:
            ssl_ctx = ssl.create_default_context(cafile=certifi.where())
            http_client = httpx.AsyncClient(verify=ssl_ctx, timeout=30.0)
        except Exception:
            http_client = httpx.AsyncClient(verify=False, timeout=30.0)
        _client = AsyncGroq(
            api_key=settings.groq_api_key,
            http_client=http_client,
        )
    return _client


async def chat_completion(
    messages: list[dict[str, str]],
    temperature: float | None = None,
    max_tokens: int | None = None,
    response_format: dict | None = None,
) -> str:
    client = _get_client()
    kwargs: dict[str, Any] = {
        "model": settings.groq_model,
        "messages": messages,
        "temperature": temperature or settings.groq_temperature,
        "max_tokens": max_tokens or settings.groq_max_tokens,
    }
    if response_format:
        kwargs["response_format"] = response_format

    max_retries = 3
    for attempt in range(max_retries):
        try:
            resp = await client.chat.completions.create(**kwargs)
            return resp.choices[0].message.content or ""
        except Exception as e:
            if attempt < max_retries - 1:
                wait = 2 ** (attempt + 1)
                logger.warning("Groq API attempt %d failed: %s. Retrying in %ds...", attempt + 1, e, wait)
                await asyncio.sleep(wait)
            else:
                logger.error("Groq API failed after %d attempts: %s", max_retries, e)
                raise


async def parse_user_query(user_message: str) -> dict[str, Any]:
    """Turn a natural-language question into structured DB filters + an intent.
    
    The 'configure' intent means the user wants to change what gets scraped —
    new keywords, new subreddits, new platform search queries."""
    system = """You are a search-query parser for a multi-platform lead-extraction tool that scrapes Reddit, Hacker News, Twitter/X, and Upwork.

Given a user's natural language request, extract structured filters and intent.

IMPORTANT — detect the intent carefully:
- "search": User wants to find leads already in the database.
- "configure": User wants to CHANGE what gets scraped. They want new types of jobs, new keywords, new search targets. Phrases like "I want X jobs", "find me Y opportunities", "search for Z", "look for W roles", "scrape for Q" all mean configure — the user wants the system to go out and find NEW leads matching their request.
- "analyze": User wants analysis of specific leads.
- "summarize": User wants a summary of what's in the DB.
- "compare": User wants to compare trends/data.
- "recommend": User wants recommendations.

When intent is "configure", also fill in the "configure" object with what should change.

Return ONLY valid JSON:
{
  "intent": "search" | "configure" | "analyze" | "summarize" | "compare" | "recommend",
  "filters": {
    "subreddit": "string or null",
    "post_type": "hiring | for_hire | null",
    "min_score": "int or null",
    "max_score": "int or null",
    "min_budget": "float or null",
    "max_budget": "float or null",
    "skill": "string or null",
    "search": "string or null",
    "status": "new | contacted | interested | archived | null",
    "bookmarked": "bool or null",
    "geo_region": "string or null",
    "sort_by": "score | created_at | budget_max | null",
    "sort_dir": "asc | desc",
    "page_size": "int (default 10)"
  },
  "configure": {
    "add_keywords": ["list of keywords/skills to ADD to tracking"],
    "remove_keywords": ["list of keywords to REMOVE"],
    "add_subreddits": ["list of subreddit names to add (without r/)"],
    "add_platform_queries": [
      {"platform": "twitter|upwork|hackernews", "query": "search string"}
    ],
    "description": "brief summary of what the user wants to find"
  },
  "analysis_request": "what the user actually wants to know (string)",
  "skills_mentioned": ["list of specific skills/tech mentioned"]
}"""

    raw = await chat_completion(
        [
            {"role": "system", "content": system},
            {"role": "user", "content": user_message},
        ],
        temperature=0.1,
        response_format={"type": "json_object"},
    )

    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        logger.warning("LLM returned non-JSON: %s", raw[:200])
        return {
            "intent": "search",
            "filters": {"search": user_message, "page_size": 10},
            "analysis_request": user_message,
            "skills_mentioned": [],
        }


async def generate_scrape_config(
    user_request: str,
    current_keywords: list[str],
    current_subreddits: list[str],
    current_platform_sources: list[dict[str, str]],
) -> dict[str, Any]:
    """Given a user's request like 'I want LLM remote jobs', generate the
    optimal keywords, subreddits, and platform queries to find those leads."""
    system = """You are a lead-extraction configuration expert. The user wants to find specific types of jobs/leads.

Given their request and the CURRENT configuration, generate the optimal additions to find what they want.

Current tracking keywords: {keywords}
Current subreddits: {subreddits}
Current platform sources: {platform_sources}

Rules:
- Only ADD new items that don't already exist in the current config
- For keywords: add specific technologies, job titles, and relevant terms (lowercase)
- For subreddits: suggest relevant subreddits where these jobs get posted (just the name, no r/)
- For Twitter queries: create specific search phrases that would find hiring posts
- For Upwork queries: create search terms for the Upwork job RSS feed
- Keep it focused — don't add 50 keywords, add the 5-10 most relevant ones
- Be practical — only suggest subreddits that actually exist on Reddit

Return JSON:
{{
  "add_keywords": ["keyword1", "keyword2"],
  "add_subreddits": ["subreddit1", "subreddit2"],
  "add_twitter_queries": ["hiring query 1", "hiring query 2"],
  "add_upwork_queries": ["job search 1", "job search 2"],
  "search_terms": ["terms to search existing DB for"],
  "summary": "Brief description of what was configured"
}}"""

    formatted_system = system.format(
        keywords=", ".join(current_keywords[:30]),
        subreddits=", ".join(current_subreddits),
        platform_sources=json.dumps(current_platform_sources[:20]),
    )

    raw = await chat_completion(
        [
            {"role": "system", "content": formatted_system},
            {"role": "user", "content": user_request},
        ],
        temperature=0.2,
        max_tokens=1000,
        response_format={"type": "json_object"},
    )

    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        logger.warning("LLM config returned non-JSON: %s", raw[:200])
        return {
            "add_keywords": [],
            "add_subreddits": [],
            "add_twitter_queries": [],
            "add_upwork_queries": [],
            "search_terms": [user_request],
            "summary": "Could not parse configuration request",
        }


async def analyze_lead(lead_data: dict[str, Any]) -> dict[str, Any]:
    """Deep LLM analysis of a single lead — quality, fit, outreach tips."""
    system = """You are an expert freelance lead analyst. Analyze this Reddit post/lead and provide:
1. A quality assessment (is this a real opportunity or low-effort?)
2. What skills are actually needed (beyond keyword matching)
3. Estimated budget range if not specified
4. Red flags or concerns
5. A suggested outreach message opening (2-3 sentences)
6. Overall recommendation: "strong", "moderate", "weak", or "avoid"

Return valid JSON:
{
  "quality_assessment": "string",
  "actual_skills_needed": ["list"],
  "estimated_budget": "string or null",
  "red_flags": ["list"],
  "outreach_suggestion": "string",
  "recommendation": "strong | moderate | weak | avoid",
  "confidence": 0.0-1.0,
  "summary": "2-3 sentence summary of the opportunity"
}"""

    lead_text = f"""Title: {lead_data.get('title', '')}
Subreddit: r/{lead_data.get('subreddit', '')}
Author: u/{lead_data.get('author', '')}
Post Type: {lead_data.get('post_type', 'unknown')}
Budget: ${lead_data.get('budget_min', 'N/A')} - ${lead_data.get('budget_max', 'N/A')}
Skills Detected: {', '.join(lead_data.get('skills', []))}
Author Karma: {lead_data.get('author_karma', 0)}
Account Age: {lead_data.get('author_age_days', 0)} days
Geo Region: {lead_data.get('geo_region', 'N/A')}
Score: {lead_data.get('score', 0)}/100
Negative Flags: {', '.join(lead_data.get('negative_flags', []))}

Full Post:
{lead_data.get('body', '')[:3000]}"""

    raw = await chat_completion(
        [
            {"role": "system", "content": system},
            {"role": "user", "content": lead_text},
        ],
        temperature=0.2,
        max_tokens=1500,
        response_format={"type": "json_object"},
    )

    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        logger.warning("LLM analysis returned non-JSON: %s", raw[:200])
        return {
            "quality_assessment": "Unable to analyze",
            "actual_skills_needed": [],
            "estimated_budget": None,
            "red_flags": [],
            "outreach_suggestion": "",
            "recommendation": "moderate",
            "confidence": 0.0,
            "summary": raw[:300],
        }


async def synthesize_results(
    user_question: str,
    leads: list[dict[str, Any]],
    stats_context: dict[str, Any] | None = None,
) -> str:
    """Generate a natural-language answer summarizing the search results."""
    system = """You are an AI assistant for a Reddit lead-extraction tool. 
The user asked a question and we found matching leads from our database.
Synthesize the results into a helpful, conversational response.

Guidelines:
- Be concise but thorough
- Highlight the best opportunities
- Mention specific numbers, budgets, skills
- If there are no results, suggest what they could try instead
- Use markdown formatting for readability
- Always reference leads by their title and score"""

    leads_summary = []
    for i, lead in enumerate(leads[:15], 1):
        budget_str = ""
        if lead.get("budget_min") or lead.get("budget_max"):
            bmin = lead.get("budget_min", "?")
            bmax = lead.get("budget_max", "?")
            budget_str = f" | Budget: ${bmin}-${bmax}"

        leads_summary.append(
            f"{i}. **{lead.get('title', 'Untitled')}** "
            f"(Score: {lead.get('score', 0)}/100 | r/{lead.get('subreddit', '?')}"
            f"{budget_str} | Type: {lead.get('post_type', '?')})"
        )

    context = f"""User's question: {user_question}

Found {len(leads)} matching leads:
{chr(10).join(leads_summary) if leads_summary else 'No leads matched the criteria.'}"""

    if stats_context:
        context += f"""

Database stats: {json.dumps(stats_context, default=str)}"""

    return await chat_completion(
        [
            {"role": "system", "content": system},
            {"role": "user", "content": context},
        ],
        temperature=0.4,
        max_tokens=2000,
    )


async def generate_smart_score(lead_data: dict[str, Any]) -> dict[str, Any]:
    """LLM-enhanced scoring that goes beyond rule-based approach."""
    system = """You are a lead-scoring AI. Evaluate this freelance lead and return a JSON score breakdown.

Consider:
- Clarity of requirements (vague = lower score)
- Budget reasonableness
- Communication quality of the poster
- Market demand for requested skills
- Likelihood of actual follow-through
- Red flags (unrealistic expectations, too many requirements for the budget, etc.)

Return JSON:
{
  "llm_score": 0-100,
  "reasoning": "brief explanation",
  "clarity_score": 0-100,
  "legitimacy_score": 0-100,
  "budget_fairness": 0-100,
  "demand_score": 0-100
}"""

    post_text = f"""Title: {lead_data.get('title', '')}
Body: {lead_data.get('body', '')[:2000]}
Budget: ${lead_data.get('budget_min', 'N/A')} - ${lead_data.get('budget_max', 'N/A')}
Skills: {', '.join(lead_data.get('skills', []))}
Author Karma: {lead_data.get('author_karma', 0)}
Account Age: {lead_data.get('author_age_days', 0)} days"""

    raw = await chat_completion(
        [
            {"role": "system", "content": system},
            {"role": "user", "content": post_text},
        ],
        temperature=0.15,
        max_tokens=500,
        response_format={"type": "json_object"},
    )

    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return {
            "llm_score": lead_data.get("score", 50),
            "reasoning": "LLM scoring unavailable",
            "clarity_score": 50,
            "legitimacy_score": 50,
            "budget_fairness": 50,
            "demand_score": 50,
        }
