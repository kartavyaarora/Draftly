from django.db import models
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from pgvector.django import VectorField

class UserManager(BaseUserManager):
    def create_user(self, email, google_id, **extra_fields):
        if not email:
            raise ValueError('Email is required')
        email = self.normalize_email(email)
        user = self.model(email=email, google_id=google_id, **extra_fields)
        user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password, **extra_fields):
        user = self.model(email=email, google_id='superuser', **extra_fields)
        user.set_password(password)
        user.is_staff = True
        user.is_superuser = True
        user.save(using=self._db)
        return user


class User(AbstractBaseUser, PermissionsMixin):
    google_id = models.CharField(max_length=128, unique=True)
    email = models.EmailField(unique=True)
    name = models.CharField(max_length=256, blank=True)
    picture_url = models.URLField(blank=True)

    # Encrypted OpenAI API key
    encrypted_openai_key = models.TextField(blank=True)

    # Preferred model
    preferred_model = models.CharField(max_length=64, default='gpt-4o-mini')

    # Encrypted Google refresh token (for background tasks)
    encrypted_refresh_token = models.TextField(blank=True)

    # Sent email count for re-extraction trigger
    sent_email_count = models.IntegerField(default=0)
    last_count_checked = models.DateTimeField(null=True, blank=True)

    # Settings
    auto_send = models.BooleanField(default=False)
    theme = models.CharField(max_length=10, default='dark')
    default_tone = models.CharField(max_length=20, default='neutral')
    default_variants = models.IntegerField(default=1)
    default_creativity = models.CharField(max_length=20, default='medium')
    default_length = models.CharField(max_length=20, default='medium')

    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    objects = UserManager()

    USERNAME_FIELD = 'email'
    REQUIRED_FIELDS = []

    class Meta:
        db_table = 'users'

    def __str__(self):
        return self.email


class StyleProfile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='style_profile')
    avg_length = models.CharField(max_length=20, default='medium')
    tone_leaning = models.CharField(max_length=20, default='neutral')
    common_greetings = models.JSONField(default=list)
    common_signoffs = models.JSONField(default=list)
    sample_phrases = models.JSONField(default=list)
    sent_email_count_at_extraction = models.IntegerField(default=0)
    last_extracted = models.DateTimeField(auto_now=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'style_profiles'

    def to_dict(self):
        return {
            'avgLength': self.avg_length,
            'toneLeaning': self.tone_leaning,
            'commonGreetings': self.common_greetings,
            'commonSignoffs': self.common_signoffs,
            'samplePhrases': self.sample_phrases,
            'sentEmailCount': self.sent_email_count_at_extraction,
            'lastExtracted': self.last_extracted.isoformat(),
        }


class AuditLog(models.Model):
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='audit_logs')
    action = models.CharField(max_length=64)
    details = models.JSONField(default=dict, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'audit_logs'
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.user.email} - {self.action}'


class SentEmailEmbedding(models.Model):
    """
    Stores embeddings of user's sent emails for RAG-based style matching.
    Each row = one sent email, vectorised with text-embedding-3-small (1536 dims).
    """

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='email_embeddings')
    gmail_message_id = models.CharField(max_length=128)
    # Snippet of the email body (for few-shot injection — no full body stored)
    body_snippet = models.TextField()
    # 1536-dim vector from text-embedding-3-small
    embedding = VectorField(dimensions=1536)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'sent_email_embeddings'
        unique_together = [('user', 'gmail_message_id')]
        indexes = [
            models.Index(fields=['user']),
        ]

    def __str__(self):
        return f'{self.user.email} — {self.gmail_message_id}'
