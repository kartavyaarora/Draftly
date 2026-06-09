from rest_framework import serializers
from .models import User, StyleProfile


class StyleProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = StyleProfile
        fields = [
            'avg_length', 'tone_leaning', 'common_greetings',
            'common_signoffs', 'sample_phrases',
            'sent_email_count_at_extraction', 'last_extracted',
        ]


class UserSerializer(serializers.ModelSerializer):
    style_profile = StyleProfileSerializer(read_only=True)
    has_openai_key = serializers.SerializerMethodField()
    has_refresh_token = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id', 'email', 'name', 'picture_url',
            'preferred_model', 'auto_send', 'theme',
            'default_tone', 'default_variants',
            'default_creativity', 'default_length',
            'sent_email_count', 'has_openai_key',
            'has_refresh_token', 'style_profile',
            'created_at',
        ]
        read_only_fields = ['id', 'email', 'created_at']

    def get_has_openai_key(self, obj):
        return bool(obj.encrypted_openai_key)

    def get_has_refresh_token(self, obj):
        return bool(obj.encrypted_refresh_token)


class UpdateSettingsSerializer(serializers.Serializer):
    preferred_model = serializers.ChoiceField(
        choices=['gpt-4o-mini', 'gpt-4o', 'gpt-3.5-turbo'],
        required=False
    )
    auto_send = serializers.BooleanField(required=False)
    theme = serializers.ChoiceField(choices=['dark', 'light'], required=False)
    default_tone = serializers.ChoiceField(
        choices=['formal', 'neutral', 'casual'], required=False
    )
    default_variants = serializers.IntegerField(min_value=1, max_value=3, required=False)
    default_creativity = serializers.ChoiceField(
        choices=['low', 'medium', 'high'], required=False
    )
    default_length = serializers.ChoiceField(
        choices=['brief', 'medium', 'detailed'], required=False
    )


class UpdateApiKeySerializer(serializers.Serializer):
    openai_api_key = serializers.CharField(min_length=20)
    preferred_model = serializers.ChoiceField(
        choices=['gpt-4o-mini', 'gpt-4o', 'gpt-3.5-turbo'],
        required=False
    )
