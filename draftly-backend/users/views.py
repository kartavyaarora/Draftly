import requests
from django.utils import timezone
from rest_framework.views import APIView
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework_simplejwt.tokens import RefreshToken


from core.encryption import encrypt
from .models import User, StyleProfile, AuditLog
from .serializers import UserSerializer, UpdateSettingsSerializer, UpdateApiKeySerializer
from .tasks import extract_style_profile_task, index_new_emails_task


def get_client_ip(request):
    x_forwarded = request.META.get('HTTP_X_FORWARDED_FOR')
    if x_forwarded:
        return x_forwarded.split(',')[0]
    return request.META.get('REMOTE_ADDR')


def log_action(user, action, details=None, request=None):
    AuditLog.objects.create(
        user=user,
        action=action,
        details=details or {},
        ip_address=get_client_ip(request) if request else None,
    )


class GoogleAuthView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        access_token = request.data.get('access_token')
        if not access_token:
            return Response({'error': 'access_token is required'}, status=400)

        google_res = requests.get(
            'https://www.googleapis.com/oauth2/v2/userinfo',
            headers={'Authorization': f'Bearer {access_token}'},
            timeout=10,
        )
        if not google_res.ok:
            return Response({'error': 'Invalid Google token'}, status=401)

        google_data = google_res.json()
        google_id = google_data.get('id')
        email = google_data.get('email')
        name = google_data.get('name', '')
        picture = google_data.get('picture', '')

        if not google_id or not email:
            return Response({'error': 'Could not retrieve user info from Google'}, status=400)

        user, created = User.objects.get_or_create(
            google_id=google_id,
            defaults={'email': email, 'name': name, 'picture_url': picture},
        )
        if not created:
            user.name = name
            user.picture_url = picture
            user.save(update_fields=['name', 'picture_url'])

        refresh = RefreshToken.for_user(user)
        log_action(user, 'login', {'method': 'google_oauth'}, request)

        return Response({
            'access': str(refresh.access_token),
            'refresh': str(refresh),
            'user': UserSerializer(user).data,
            'is_new_user': created,
        })


class RefreshTokenView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        refresh_token = request.data.get('refresh')
        if not refresh_token:
            return Response({'error': 'refresh token required'}, status=400)
        try:
            refresh = RefreshToken(refresh_token)
            return Response({'access': str(refresh.access_token)})
        except Exception:
            return Response({'error': 'Invalid or expired refresh token'}, status=401)


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(UserSerializer(request.user).data)


class UpdateSettingsView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request):
        serializer = UpdateSettingsSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=400)
        user = request.user
        for field, value in serializer.validated_data.items():
            setattr(user, field, value)
        user.save()
        log_action(user, 'settings_updated', serializer.validated_data, request)
        return Response(UserSerializer(user).data)


class UpdateApiKeyView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = UpdateApiKeySerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=400)

        user = request.user
        raw_key = serializer.validated_data['openai_api_key']

        test_res = requests.get(
            'https://api.openai.com/v1/models',
            headers={'Authorization': f'Bearer {raw_key}'},
            timeout=10,
        )
        if not test_res.ok:
            return Response({'error': 'Invalid OpenAI API key'}, status=400)

        user.encrypted_openai_key = encrypt(raw_key)
        if 'preferred_model' in serializer.validated_data:
            user.preferred_model = serializer.validated_data['preferred_model']
        user.save(update_fields=['encrypted_openai_key', 'preferred_model'])
        log_action(user, 'api_key_updated', {}, request)
        return Response({'success': True, 'message': 'API key saved and verified'})


class StyleProfileView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            profile = request.user.style_profile
            return Response(profile.to_dict())
        except StyleProfile.DoesNotExist:
            return Response({'detail': 'No style profile yet'}, status=404)

    def post(self, request):
        user = request.user
        access_token = request.data.get('access_token')
        if not access_token:
            return Response({'error': 'access_token required'}, status=400)
        if not user.encrypted_openai_key:
            return Response({'error': 'No OpenAI API key saved.'}, status=400)
        extract_style_profile_task.delay(user.id, access_token)
        return Response({'success': True, 'message': 'Style extraction started.'})


class CheckStyleUpdateView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user
        current_count = request.data.get('sent_email_count', 0)
        access_token = request.data.get('access_token', '')

        diff = current_count - user.sent_email_count
        if diff >= 10 and access_token and user.encrypted_openai_key:
            user.sent_email_count = current_count
            user.last_count_checked = timezone.now()
            user.save(update_fields=['sent_email_count', 'last_count_checked'])
            # Use lighter task — only re-index new embeddings, skip full style re-extraction
            index_new_emails_task.delay(user.id, access_token)
            return Response({'needs_update': True, 'triggered': True})
        return Response({'needs_update': False})


class DeleteAccountView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request):
        user = request.user
        log_action(user, 'account_deleted', {}, request)
        user.delete()
        return Response({'success': True})
