# Reddit Lead Extractor

A full-stack Reddit scraper and client lead extraction tool. Scrapes job-related subreddits, extracts budgets, contact info, and skills, then scores and ranks leads for you.

## Quick Start

### Backend

```bash
cd backend
python -m venv venv
venv\Scripts\activate        # Windows
# source venv/bin/activate   # macOS/Linux
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

The API runs at `http://localhost:8000`. The SQLite database is created automatically on first run.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

The frontend runs at `http://localhost:5173` and proxies `/api` requests to the backend.

## Optional: Reddit API Credentials

The scraper works without credentials using Reddit's public JSON endpoints. For higher rate limits, create a Reddit app at https://www.reddit.com/prefs/apps and set environment variables:

```
RLE_REDDIT_CLIENT_ID=your_client_id
RLE_REDDIT_CLIENT_SECRET=your_client_secret
```

Or create a `.env` file in the `backend/` directory.

## Features

- Scrapes 8+ subreddits concurrently (r/forhire, r/freelance, r/remotejobs, etc.)
- Extracts budgets, email, Discord, Telegram, Twitter contacts
- Detects skills/technologies mentioned in posts
- Classifies posts as Hiring vs For Hire
- Scores leads 0-100 based on budget, contact info, recency, relevance, and author reputation
- Filter, search, sort leads with card or table view
- Export to CSV or Excel
- Configurable subreddits, keywords, and scoring weights
- Dark/light theme with full keyboard navigation and screen reader support
