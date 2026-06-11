from django.urls import path
from . import views

urlpatterns = [
    path('auth/google/', views.GoogleAuthView.as_view(), name='google-auth'),
    path('auth/refresh/', views.RefreshTokenView.as_view(), name='token-refresh'),
    path('user/me/', views.MeView.as_view(), name='user-me'),
    path('user/settings/', views.UpdateSettingsView.as_view(), name='user-settings'),
    path('user/api-key/', views.UpdateApiKeyView.as_view(), name='user-api-key'),
    path('user/style-profile/', views.StyleProfileView.as_view(), name='style-profile'),
    path('user/check-style-update/', views.CheckStyleUpdateView.as_view(), name='check-style-update'),
    path('user/', views.DeleteAccountView.as_view(), name='delete-account'),
]
