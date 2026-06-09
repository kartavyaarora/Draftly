import json
import requests
import base64
from celery import shared_task
from core.encryption import decrypt
from core.rag import index_sent_emails, get_embedding
from .models import User, StyleProfile, AuditLog
from cryptography.fernet import InvalidToken
from .models import User, AuditLog

@shared_task(bind=True, max_retries=3, default_retry_delay=30)
def extract_style_profile_task(self, user_id: int, access_token: str):
    """
    Background task:
    1. Fetch sent emails via Gmail API
    2. Extract style profile via OpenAI (structured JSON)
    3. Embed all sent emails and store in pgvector for RAG
    4. Save everything to DB
    """

    try:
        user = User.objects.get(id=user_id)
    except User.DoesNotExist:
        return {'error': 'User not found'}

    if not user.encrypted_openai_key:
        return {'error': 'No OpenAI key'}

    try:
        openai_key = decrypt(user.encrypted_openai_key)
    except InvalidToken:
        return {'error': 'Invalid API key encryption token. Please re-enter your OpenAI key in settings.'}

    # ── 1. Fetch sent emails ──────────────────────────────────────────────────
    try:
        emails = fetch_sent_emails_full(access_token, max_results=50)
    except Exception as exc:
        raise self.retry(exc=exc)

    if not emails:
        return {'error': 'No sent emails found'}

    email_bodies = [e['body'] for e in emails if e['body']]

    # ── 2. Extract style profile ──────────────────────────────────────────────
    try:
        profile_data = extract_style_with_openai(email_bodies, openai_key, user.preferred_model, user.name)
    except Exception as exc:
        raise self.retry(exc=exc)

    StyleProfile.objects.update_or_create(
        user=user,
        defaults={
            'avg_length': profile_data.get('avgLength', 'medium'),
            'tone_leaning': profile_data.get('toneLeaning', 'neutral'),
            'common_greetings': profile_data.get('commonGreetings', []),
            'common_signoffs': profile_data.get('commonSignoffs', []),
            'sample_phrases': profile_data.get('samplePhrases', []),
            'sent_email_count_at_extraction': len(email_bodies),
        }
    )

    # ── 3. Index embeddings for RAG ───────────────────────────────────────────
    try:
        indexed = index_sent_emails(user_id, emails, openai_key)
    except Exception:
        indexed = 0  # non-fatal — style profile still saved

    # ── 4. Update user sent count ─────────────────────────────────────────────
    user.sent_email_count = len(email_bodies)
    user.save(update_fields=['sent_email_count'])

    AuditLog.objects.create(
        user=user,
        action='style_extracted',
        details={
            'email_count': len(email_bodies),
            'embeddings_indexed': indexed,
        },
    )

    return {
        'success': True,
        'emails_analysed': len(email_bodies),
        'embeddings_indexed': indexed,
    }


@shared_task(bind=True, max_retries=3, default_retry_delay=60)
def index_new_emails_task(self, user_id: int, access_token: str):
    """
    Lighter task: only re-index new sent emails for RAG.
    Triggered when 10+ new sent emails detected (no full style re-extraction).
    """

    try:
        user = User.objects.get(id=user_id)
    except User.DoesNotExist:
        return {'error': 'User not found'}

    if not user.encrypted_openai_key:
        return {'error': 'No OpenAI key'}

    try:
        openai_key = decrypt(user.encrypted_openai_key)
    except InvalidToken:
        return {'error': 'Invalid API key encryption token. Please re-enter your OpenAI key in settings.'}

    try:
        emails = fetch_sent_emails_full(access_token, max_results=20)
    except Exception as exc:
        raise self.retry(exc=exc)

    if not emails:
        print("no emails found for user id: ", user_id)
        return {'indexed': 0}

    print("emails found for user id: ", user_id)
    try:
        indexed = index_sent_emails(user_id, emails, openai_key)
    except Exception as exc:
        raise self.retry(exc=exc)

    AuditLog.objects.create(
        user=user,
        action='embeddings_updated',
        details={'new_emails_indexed': indexed},
    )

    return {'indexed': indexed}


# ── Gmail helpers ─────────────────────────────────────────────────────────────

def fetch_sent_emails_full(access_token: str, max_results: int = 50) -> list[dict]:
    """
    Fetch sent emails and return list of dicts with message_id + body.
    Used for both style extraction and RAG indexing.
    """
    base = 'https://www.googleapis.com/gmail/v1/users/me'
    headers = {'Authorization': f'Bearer {access_token}'}

    list_res = requests.get(
        f'{base}/messages',
        headers=headers,
        params={'labelIds': 'SENT', 'maxResults': max_results},
        timeout=15,
    )
    list_res.raise_for_status()
    messages = list_res.json().get('messages', [])

    result = []
    for msg in messages[:40]:
        try:
            msg_res = requests.get(
                f'{base}/messages/{msg["id"]}',
                headers=headers,
                params={'format': 'full'},
                timeout=10,
            )
            msg_res.raise_for_status()
            body = extract_body(msg_res.json())
            if body and len(body) > 30:
                result.append({
                    'message_id': msg['id'],
                    'body': body,
                })
        except Exception:
            continue

    return result


def extract_body(message: dict) -> str:
    payload = message.get('payload', {})

    def get_text(part):
        if part.get('mimeType') == 'text/plain' and part.get('body', {}).get('data'):
            data = part['body']['data'].replace('-', '+').replace('_', '/')
            return base64.b64decode(data + '==').decode('utf-8', errors='ignore')
        for sub in part.get('parts', []):
            result = get_text(sub)
            if result:
                return result
        return ''

    return get_text(payload).strip()


def extract_style_with_openai(email_bodies: list[str], api_key: str, model: str, user_name: str) -> dict:
    sample = '\n---\n'.join(email_bodies[:20])

    prompt = f"""Analyze these emails written by {user_name} and extract their writing style.
Return ONLY a valid JSON object:
{{
  "avgLength": "short" | "medium" | "long",
  "toneLeaning": "formal" | "neutral" | "casual",
  "commonGreetings": ["2-3 greeting phrases they use"],
  "commonSignoffs": ["2-3 sign-off phrases they use"],
  "samplePhrases": ["3-5 characteristic phrases or sentence patterns"]
}}

Emails:
{sample}

Return ONLY the JSON."""

    res = requests.post(
        'https://api.openai.com/v1/chat/completions',
        headers={'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'},
        json={
            'model': model,
            'messages': [{'role': 'user', 'content': prompt}],
            'max_tokens': 500,
            'temperature': 0.3,
        },
        timeout=30,
    )
    res.raise_for_status()

    content = res.json()['choices'][0]['message']['content']
    clean = content.replace('```json', '').replace('```', '').strip()

    try:
        return json.loads(clean)
    except json.JSONDecodeError:
        return {
            'avgLength': 'medium',
            'toneLeaning': 'neutral',
            'commonGreetings': ['Hi', 'Hello'],
            'commonSignoffs': ['Thanks', 'Best'],
            'samplePhrases': [],
        }
