from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    reddit_client_id: str = ""
    reddit_client_secret: str = ""
    reddit_user_agent: str = "LeadExtractor/1.0"
    database_url: str = "sqlite+aiosqlite:///./leads_v2.db"

    # Scheduled scraping
    scrape_interval_minutes: int = 60
    scrape_enabled: bool = False
    scrape_limit_per_source: int = 50

    # Notifications
    discord_webhook_url: str = ""
    crm_webhook_url: str = ""
    email_smtp_host: str = ""
    email_smtp_port: int = 587
    email_smtp_user: str = ""
    email_smtp_pass: str = ""
    email_from: str = ""
    email_to: str = ""
    notify_min_score: int = 60

    default_subreddits: list[str] = [
        "forhire",
        "freelance",
        "remotejobs",
        "slavelabour",
        "jobbit",
        "HireADev",
        "WorkOnline",
        "RemoteWork",
    ]

    default_keywords: list[str] = [
        "python", "javascript", "react", "node", "typescript", "vue", "angular",
        "django", "flask", "fastapi", "rails", "ruby", "php", "laravel",
        "java", "kotlin", "swift", "flutter", "dart", "go", "rust",
        "html", "css", "tailwind", "figma", "photoshop", "illustrator",
        "aws", "azure", "gcp", "docker", "kubernetes", "devops", "ci/cd",
        "sql", "postgresql", "mongodb", "redis", "firebase",
        "machine learning", "ai", "data science", "nlp",
        "wordpress", "shopify", "woocommerce", "seo",
        "copywriting", "content writing", "technical writing",
        "video editing", "graphic design", "ui/ux", "branding",
        "virtual assistant", "data entry", "web scraping", "automation",
    ]

    scoring_weights: dict[str, int] = {
        "has_budget": 25,
        "budget_range": 15,
        "has_contact": 20,
        "recency": 15,
        "keyword_relevance": 15,
        "author_reputation": 10,
    }

    negative_keywords: list[str] = [
        "unpaid", "equity only", "rev-share", "revenue share", "revshare",
        "no pay", "exposure", "for exposure", "crypto", "nft", "token",
        "nsfw", "adult content", "18+",
        "spec work", "free work", "volunteer",
        "pay in equity", "sweat equity",
    ]

    user_timezone: str = ""

    # Twitter / X
    twitter_bearer_token: str = ""
    nitter_url: str = ""
    twitter_default_queries: list[str] = [
        "hiring freelance developer",
        "looking for freelancer",
        "need a developer remote",
    ]

    # Upwork
    upwork_default_queries: list[str] = [
        "python developer",
        "react developer",
        "full stack developer",
    ]

    # Hacker News
    hackernews_enabled: bool = True

    # Groq LLM
    groq_api_key: str = ""
    groq_model: str = "llama-3.3-70b-versatile"
    groq_max_tokens: int = 2048
    groq_temperature: float = 0.3

    model_config = {"env_prefix": "RLE_", "env_file": ".env"}


settings = Settings()
