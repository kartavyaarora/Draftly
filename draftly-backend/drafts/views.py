import requests
import base64
from django.utils import timezone
from rest_framework.views import APIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from core.encryption import decrypt
from core.rag import maybe_summarise_thread, retrieve_similar_emails, build_rag_context
from users.models import AuditLog
from .models import DraftLog


class GenerateDraftView(APIView):
    """
    POST /api/drafts/generate/
    Body: {
        email_thread: str,
        tone: str,
        variants: int,
        creativity: str,
        length: str,
        thread_id: str,
    }

    Pipeline:
    1. Summarise thread if > 3000 tokens
    2. Retrieve top-5 similar sent emails via pgvector RAG
    3. Build prompt with style profile + RAG examples + (summarised) thread
    4. Call OpenAI, return variants
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user

        if not user.encrypted_openai_key:
            return Response({'error': 'No OpenAI API key saved. Add it in settings first.'}, status=400)

        email_thread = request.data.get('email_thread', '')
        tone = request.data.get('tone', user.default_tone)
        variants = min(int(request.data.get('variants', user.default_variants)), 3)
        creativity = request.data.get('creativity', user.default_creativity)
        length = request.data.get('length', user.default_length)
        thread_id = request.data.get('thread_id', '')

        if not email_thread:
            return Response({'error': 'email_thread is required'}, status=400)

        model = 'gpt-4o' if creativity == 'high' else user.preferred_model
        openai_key = decrypt(user.encrypted_openai_key)

        # ── Step 1: Summarise thread if too long ──────────────────────────────
        thread_to_use, was_summarised = maybe_summarise_thread(email_thread, openai_key)

        # ── Step 2: RAG — retrieve similar sent emails ────────────────────────
        similar_emails = retrieve_similar_emails(
            query_text=thread_to_use,
            user_id=user.id,
            api_key=openai_key,
            top_k=5,
        )
        rag_context = build_rag_context(similar_emails, user.name or user.email)

        # ── Step 3: Style profile context ─────────────────────────────────────
        style_context = ''
        try:
            sp = user.style_profile
            style_context = f"""
User's writing style profile:
- Typical email length: {sp.avg_length}
- Natural tone: {sp.tone_leaning}
- Common greetings: {', '.join(sp.common_greetings)}
- Common sign-offs: {', '.join(sp.common_signoffs)}
- Characteristic phrases: {'; '.join(sp.sample_phrases)}
"""
        except Exception:
            pass

        # ── Step 4: Build prompt ───────────────────────────────────────────────
        length_map = {'brief': '1-3 sentences', 'medium': '3-6 sentences', 'detailed': '6-10 sentences'}
        temp_map = {'low': 0.3, 'medium': 0.7, 'high': 1.1}

        summarised_notice = '\n[Note: Earlier parts of this thread were summarised for brevity]\n' if was_summarised else ''

        prompt = f"""You are an email assistant for {user.name or user.email}.
{style_context}
{rag_context}
Generate {variants} distinct email repl{'ies' if variants > 1 else 'y'} to the thread below.

Requirements:
- Tone: {tone}
- Length: {length_map.get(length, '3-6 sentences')}
- Mirror the user's voice from the style profile and examples above
- Reply only to the last message in the thread
- No subject line, no explanation, no labels
{'- Separate each variant with exactly "---VARIANT---" on its own line' if variants > 1 else ''}
{summarised_notice}
Email thread:
{thread_to_use}

{'Generate ' + str(variants) + ' variants:' if variants > 1 else 'Generate the reply:'}"""

        # ── Step 5: Call OpenAI ────────────────────────────────────────────────
        try:
            res = requests.post(
                'https://api.openai.com/v1/chat/completions',
                headers={
                    'Authorization': f'Bearer {openai_key}',
                    'Content-Type': 'application/json',
                },
                json={
                    'model': model,
                    'messages': [{'role': 'user', 'content': prompt}],
                    'max_tokens': 800 * variants,
                    'temperature': temp_map.get(creativity, 0.7),
                },
                timeout=30,
            )
            res.raise_for_status()
        except requests.exceptions.Timeout:
            return Response({'error': 'OpenAI request timed out. Try again.'}, status=504)
        except requests.exceptions.RequestException as e:
            return Response({'error': f'OpenAI error: {str(e)}'}, status=502)

        data = res.json()
        text = data['choices'][0]['message']['content']
        tokens_used = data.get('usage', {}).get('total_tokens', 0)

        # ── Step 6: Parse variants ─────────────────────────────────────────────
        if variants == 1:
            draft_variants = [text.strip()]
        else:
            parts = text.split('---VARIANT---')
            draft_variants = [p.strip() for p in parts if p.strip()]
            if len(draft_variants) < variants:
                draft_variants = [text.strip()]

        # ── Step 7: Log (no content stored) ───────────────────────────────────
        draft_log = DraftLog.objects.create(
            user=user,
            thread_id=thread_id,
            tone=tone,
            creativity=creativity,
            length=length,
            variants_count=variants,
            model_used=model,
            tokens_used=tokens_used,
            was_summarised=was_summarised,
            rag_examples_used=len(similar_emails),
            status='generated',
        )

        AuditLog.objects.create(
            user=user,
            action='draft_generated',
            details={
                'thread_id': thread_id,
                'model': model,
                'variants': variants,
                'tokens': tokens_used,
                'was_summarised': was_summarised,
                'rag_examples': len(similar_emails),
                'draft_log_id': draft_log.id,
            },
        )

        return Response({
            'variants': draft_variants,
            'model_used': model,
            'tokens_used': tokens_used,
            'was_summarised': was_summarised,
            'rag_examples_used': len(similar_emails),
            'draft_log_id': draft_log.id,
        })


class SendDraftView(APIView):
    """POST /api/drafts/{draft_log_id}/send/"""
    permission_classes = [IsAuthenticated]

    def post(self, request, draft_log_id):
        user = request.user
        access_token = request.data.get('access_token')
        to = request.data.get('to')
        subject = request.data.get('subject', '')
        body = request.data.get('body', '')
        thread_id = request.data.get('thread_id', '')
        in_reply_to = request.data.get('in_reply_to', '')
        references = request.data.get('references', '')

        if not all([access_token, to, body]):
            return Response({'error': 'access_token, to, and body are required'}, status=400)

        reply_subject = subject if subject.startswith('Re:') else f'Re: {subject}'
        email_lines = [
            f'To: {to}',
            f'Subject: {reply_subject}',
            f'In-Reply-To: {in_reply_to}',
            f'References: {references}',
            'Content-Type: text/plain; charset=utf-8',
            '',
            body,
        ]
        raw = base64.urlsafe_b64encode('\r\n'.join(email_lines).encode()).decode().rstrip('=')

        try:
            gmail_res = requests.post(
                'https://www.googleapis.com/gmail/v1/users/me/messages/send',
                headers={'Authorization': f'Bearer {access_token}', 'Content-Type': 'application/json'},
                json={'raw': raw, 'threadId': thread_id},
                timeout=15,
            )
            gmail_res.raise_for_status()
        except requests.exceptions.RequestException as e:
            return Response({'error': f'Gmail send failed: {str(e)}'}, status=502)

        try:
            draft_log = DraftLog.objects.get(id=draft_log_id, user=user)
            draft_log.status = 'sent'
            draft_log.sent_at = timezone.now()
            draft_log.save(update_fields=['status', 'sent_at'])
        except DraftLog.DoesNotExist:
            pass

        AuditLog.objects.create(
            user=user,
            action='draft_sent',
            details={'thread_id': thread_id, 'draft_log_id': draft_log_id},
        )

        return Response({'success': True, 'message_id': gmail_res.json().get('id')})


class DiscardDraftView(APIView):
    """POST /api/drafts/{draft_log_id}/discard/"""
    permission_classes = [IsAuthenticated]

    def post(self, request, draft_log_id):
        try:
            draft_log = DraftLog.objects.get(id=draft_log_id, user=request.user)
            draft_log.status = 'discarded'
            draft_log.save(update_fields=['status'])
        except DraftLog.DoesNotExist:
            pass

        AuditLog.objects.create(
            user=request.user,
            action='draft_discarded',
            details={'draft_log_id': draft_log_id},
        )
        return Response({'success': True})


class DraftStatsView(APIView):
    """GET /api/drafts/stats/"""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        logs = DraftLog.objects.filter(user=user)
        return Response({
            'total_generated': logs.count(),
            'total_sent': logs.filter(status='sent').count(),
            'total_discarded': logs.filter(status='discarded').count(),
            'total_tokens_used': sum(l.tokens_used for l in logs),
            'summarised_threads': logs.filter(was_summarised=True).count(),
            'rag_assisted': logs.filter(rag_examples_used__gt=0).count(),
        })
