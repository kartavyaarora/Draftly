
import json
import requests
import tiktoken
from users.models import SentEmailEmbedding
from pgvector.django import CosineDistance
from users.models import SentEmailEmbedding

EMBEDDING_MODEL = 'text-embedding-3-small'
EMBEDDING_DIMS = 1536
SUMMARISATION_MODEL = 'gpt-4o-mini'
TOKEN_THRESHOLD = 3000      # summarise threads longer than this
RAG_TOP_K = 5               # how many similar emails to retrieve


# ── Token counting ────────────────────────────────────────────────────────────

def count_tokens(text: str, model: str = 'gpt-4o-mini') -> int:
    try:
        enc = tiktoken.encoding_for_model(model)
    except KeyError:
        enc = tiktoken.get_encoding('cl100k_base')
    return len(enc.encode(text))


# ── Thread Summarisation ──────────────────────────────────────────────────────

def maybe_summarise_thread(thread_text: str, api_key: str) -> tuple[str, bool]:
    """
    If thread_text exceeds TOKEN_THRESHOLD, summarise it with gpt-4o-mini.
    Returns (text_to_use, was_summarised).
    Always preserves the last message verbatim — the model needs to reply to it directly.
    """
    token_count = count_tokens(thread_text)

    if token_count <= TOKEN_THRESHOLD:
        return thread_text, False

    # Split off the last message to preserve verbatim
    parts = thread_text.split('\n\n---\n\n')
    last_message = parts[-1] if parts else thread_text
    earlier_thread = '\n\n---\n\n'.join(parts[:-1]) if len(parts) > 1 else ''

    if not earlier_thread:
        # Only one message but still too long — truncate
        return thread_text[:TOKEN_THRESHOLD * 4], False

    prompt = f"""Summarise this email thread concisely. Focus on:
- The main topic and context
- Key decisions, requests, or action items
- Any important facts, numbers, or deadlines mentioned
- The overall tone of the conversation

Keep the summary under 200 words. Be factual, no interpretation.

Thread:
{earlier_thread}

Summary:"""

    try:
        res = requests.post(
            'https://api.openai.com/v1/chat/completions',
            headers={
                'Authorization': f'Bearer {api_key}',
                'Content-Type': 'application/json',
            },
            json={
                'model': SUMMARISATION_MODEL,
                'messages': [{'role': 'user', 'content': prompt}],
                'max_tokens': 300,
                'temperature': 0.2,
            },
            timeout=20,
        )
        res.raise_for_status()
        summary = res.json()['choices'][0]['message']['content'].strip()

        condensed = f"[Earlier thread summary]\n{summary}\n\n---\n\n[Latest message]\n{last_message}"
        return condensed, True

    except Exception:
        # Fallback: just use last message + truncated earlier context
        truncated = earlier_thread[-2000:]
        return f"[Earlier context (truncated)]\n{truncated}\n\n---\n\n{last_message}", False


# ── Embeddings ────────────────────────────────────────────────────────────────

def get_embedding(text: str, api_key: str) -> list[float]:
    """Get embedding vector for a piece of text using text-embedding-3-small."""
    # Truncate if too long (embedding model has 8191 token limit)
    if count_tokens(text) > 8000:
        text = text[:32000]  # rough char truncation

    res = requests.post(
        'https://api.openai.com/v1/embeddings',
        headers={
            'Authorization': f'Bearer {api_key}',
            'Content-Type': 'application/json',
        },
        json={
            'model': EMBEDDING_MODEL,
            'input': text,
        },
        timeout=15,
    )
    res.raise_for_status()
    return res.json()['data'][0]['embedding']


def get_embeddings_batch(texts: list[str], api_key: str) -> list[list[float]]:
    """
    Batch embed multiple texts in one API call (max 2048 inputs per call).
    Much cheaper than calling get_embedding() in a loop.
    """
    # Truncate texts
    truncated = [t[:32000] if len(t) > 32000 else t for t in texts]

    res = requests.post(
        'https://api.openai.com/v1/embeddings',
        headers={
            'Authorization': f'Bearer {api_key}',
            'Content-Type': 'application/json',
        },
        json={
            'model': EMBEDDING_MODEL,
            'input': truncated,
        },
        timeout=30,
    )
    res.raise_for_status()

    # Results come back sorted by index
    data = sorted(res.json()['data'], key=lambda x: x['index'])
    return [item['embedding'] for item in data]


# ── RAG Retrieval ─────────────────────────────────────────────────────────────

def retrieve_similar_emails(
    query_text: str,
    user_id: int,
    api_key: str,
    top_k: int = RAG_TOP_K,
) -> list[str]:
    """
    Embed the incoming email thread, search pgvector for the most similar
    sent emails by cosine similarity, return their body snippets.
    These are injected as few-shot examples into the draft prompt.
    """

    if not SentEmailEmbedding.objects.filter(user_id=user_id).exists():
        return []

    try:
        query_embedding = get_embedding(query_text, api_key)
    except Exception:
        return []

    # pgvector cosine distance search (lower = more similar)
    similar = (
        SentEmailEmbedding.objects
        .filter(user_id=user_id)
        .annotate(distance=CosineDistance('embedding', query_embedding))
        .order_by('distance')[:top_k]
    )

    return [row.body_snippet for row in similar]


def build_rag_context(similar_emails: list[str], user_name: str) -> str:
    """
    Format retrieved similar emails as few-shot examples for the prompt.
    """
    if not similar_emails:
        return ''

    examples = '\n\n'.join([
        f'Example {i+1}:\n{email}'
        for i, email in enumerate(similar_emails)
    ])

    return f"""
Here are {len(similar_emails)} real emails {user_name} has written previously in similar contexts.
Use these to match their exact voice, vocabulary, and style:

{examples}
"""


# ── Full RAG Indexing (called from Celery task) ───────────────────────────────

def index_sent_emails(
    user_id: int,
    email_bodies: list[dict],   # [{'message_id': str, 'body': str}]
    api_key: str,
) -> int:
    """
    Embed and store sent emails in pgvector.
    Uses batch embedding for efficiency.
    Skips emails already indexed (idempotent).
    Returns count of newly indexed emails.
    """

    # Filter out already-indexed emails
    existing_ids = set(
        SentEmailEmbedding.objects
        .filter(user_id=user_id)
        .values_list('gmail_message_id', flat=True)
    )

    new_emails = [
        e for e in email_bodies
        if e['message_id'] not in existing_ids and e['body'].strip()
    ]

    if not new_emails:
        return 0

    # Batch embed in chunks of 100
    chunk_size = 100
    indexed_count = 0

    for i in range(0, len(new_emails), chunk_size):
        chunk = new_emails[i:i + chunk_size]
        texts = [e['body'][:4000] for e in chunk]  # cap body length

        try:
            embeddings = get_embeddings_batch(texts, api_key)
        except Exception:
            continue

        # Bulk insert
        to_create = []
        for email_data, embedding in zip(chunk, embeddings):
            to_create.append(SentEmailEmbedding(
                user_id=user_id,
                gmail_message_id=email_data['message_id'],
                body_snippet=email_data['body'][:1000],  # store snippet only, not full body
                embedding=embedding,
            ))

        SentEmailEmbedding.objects.bulk_create(
            to_create,
            ignore_conflicts=True,  # skip duplicates safely
        )
        indexed_count += len(to_create)

    return indexed_count
