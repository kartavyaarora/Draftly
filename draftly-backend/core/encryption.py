from cryptography.fernet import Fernet
from django.conf import settings


def get_fernet() -> Fernet:
    key = settings.ENCRYPTION_KEY
    if not key:
        # Use a static fallback key in dev so web and worker processes share the same key
        key = 'MDEyMzQ1Njc4OTAxMjM0NTY3ODkwMTIzNDU2Nzg5MTI='
        print(f"[WARNING] No ENCRYPTION_KEY set. Using static dev key. Set this in production:\nENCRYPTION_KEY={key}")
        settings.ENCRYPTION_KEY = key
    if isinstance(key, str):
        key = key.encode()
    return Fernet(key)


def encrypt(value: str) -> str:
    """Encrypt a string. Returns base64 encoded ciphertext."""
    if not value:
        return ''
    f = get_fernet()
    return f.encrypt(value.encode()).decode()


def decrypt(value: str) -> str:
    """Decrypt an encrypted string. Returns plaintext."""
    if not value:
        return ''
    f = get_fernet()
    return f.decrypt(value.encode()).decode()
