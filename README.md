# Draftly Backend

Django REST API backend for the Draftly Chrome extension.

## Stack
- Django 6 + DRF
- JWT auth via `djangorestframework-simplejwt`
- Celery + Redis for background style extraction + RAG indexing
- **pgvector** (Postgres extension) for sent email embeddings
- **OpenAI `text-embedding-3-small`** for embedding generation
- Fernet encryption for OpenAI API keys
- PostgreSQL (required — pgvector needs Postgres)

## AI Pipeline

### Draft Generation (every request)
```
incoming email thread
        │
        ▼
┌─────────────────────────────────┐
│  Step 1: Thread Summarisation   │  if thread > 3000 tokens:
│  gpt-4o-mini summarises earlier │  summarise → keep last message verbatim
│  messages, keeps last message   │
└─────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────┐
│  Step 2: RAG Retrieval          │  embed thread → cosine search pgvector
│  top-5 similar sent emails      │  → retrieve body snippets as few-shot examples
│  retrieved from pgvector        │
└─────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────┐
│  Step 3: Prompt Assembly        │  style profile (metadata)
│  style profile + RAG examples   │  + RAG examples (voice matching)
│  + summarised thread            │  + thread context
└─────────────────────────────────┘
        │
        ▼
┌─────────────────────────────────┐
│  Step 4: OpenAI Call            │  gpt-4o-mini (default)
│  returns N variants             │  gpt-4o (high creativity)
└─────────────────────────────────┘
```

### Style Extraction + RAG Indexing (background, on demand)
```
Celery task
    ├── fetch 50 sent emails via Gmail API
    ├── extract style profile via OpenAI (structured JSON → DB)
    └── batch embed all emails via text-embedding-3-small → pgvector
```

### Incremental RAG Updates (every 10 new sent emails)
```
Lighter Celery task
    ├── fetch 20 most recent sent emails
    └── embed + index only new ones (idempotent — skips already indexed)
```

## Local Setup

```bash
# 0. Postgres setup
psql -U postgres -c "CREATE DATABASE draftly;"
psql -U postgres -d draftly -c "CREATE EXTENSION IF NOT EXISTS vector;"

# 1. Clone and enter directory
cd draftly-backend

# 2. Create virtual environment
python -m venv venv
source venv/bin/activate

# 3. Install dependencies
pip install django djangorestframework django-cors-headers cryptography \
    requests celery redis djangorestframework-simplejwt \
    psycopg2-binary pgvector tiktoken

# 4. Set environment variables
cp .env.example .env
# Edit .env with your Postgres credentials and encryption key

# 5. Run migrations
python manage.py migrate

# 6. Start Django
python manage.py runserver

# 7. Start Redis (separate terminal)
redis-server

# 8. Start Celery worker (separate terminal)
celery -A core worker --loglevel=info
```

## API Endpoints

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/auth/google/` | Public | Exchange Google access token for JWT |
| POST | `/api/auth/refresh/` | Public | Refresh JWT |
| GET | `/api/user/me/` | JWT | Get current user + style profile |
| PATCH | `/api/user/settings/` | JWT | Update preferences |
| POST | `/api/user/api-key/` | JWT | Save & verify OpenAI API key (encrypted) |
| GET | `/api/user/style-profile/` | JWT | Get style profile |
| POST | `/api/user/style-profile/` | JWT | Trigger style extraction |
| POST | `/api/user/check-style-update/` | JWT | Check if re-extraction needed |
| DELETE | `/api/user/` | JWT | Delete account + all data (GDPR) |
| POST | `/api/drafts/generate/` | JWT | Generate draft via OpenAI |
| POST | `/api/drafts/{id}/send/` | JWT | Send email via Gmail API |
| POST | `/api/drafts/{id}/discard/` | JWT | Mark draft as discarded |
| GET | `/api/drafts/stats/` | JWT | Usage stats |

## Local Setup

```bash
# 1. Clone and enter directory
cd draftly-backend

# 2. Create virtual environment
python -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate

# 3. Install dependencies
pip install django djangorestframework django-cors-headers cryptography requests celery redis djangorestframework-simplejwt

# 4. Set environment variables
cp .env.example .env
# Edit .env — generate ENCRYPTION_KEY with:
# python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"

# 5. Run migrations
python manage.py migrate

# 6. Start Django
python manage.py runserver

# 7. Start Redis (in a separate terminal)
redis-server

# 8. Start Celery worker (in a separate terminal)
celery -A core worker --loglevel=info
```

## Extension ↔ Backend Flow

```
Extension                          Backend
─────────────────────────────────────────────────────
1. chrome.identity.getAuthToken()
2. POST /api/auth/google/ {access_token}  →  verify with Google, return JWT
3. Store JWT in chrome.storage
4. All subsequent requests: Authorization: Bearer <jwt>
5. POST /api/user/api-key/ {openai_api_key}  →  encrypt + store
6. POST /api/user/style-profile/ {access_token}  →  queue Celery task
7. POST /api/drafts/generate/ {email_thread, tone, ...}  →  call OpenAI, return variants
8. POST /api/drafts/{id}/send/ {access_token, to, body, ...}  →  Gmail API send
```

## What is NOT stored on the backend
- Email content (threads, bodies)
- Generated draft text
- Attachments

## What IS stored
- User identity (email, name, Google ID)
- Encrypted OpenAI API key (Fernet)
- Style profile (extracted features only — no raw emails)
- Draft generation audit logs (metadata only — no content)
- Sent/discard events

## Production Deployment (Railway / Render)

1. Set `DEBUG=False`
2. Set `SECRET_KEY` to a strong random string
3. Set `ENCRYPTION_KEY` (generate fresh, keep it safe — losing it means losing all encrypted keys)
4. Switch `DATABASES` to PostgreSQL
5. Set `ALLOWED_HOSTS` to your domain
6. Update `CORS_ALLOWED_ORIGINS` with your extension ID
7. Use Railway's Redis add-on for Celery broker
