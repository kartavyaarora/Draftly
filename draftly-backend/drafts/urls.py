from django.urls import path
from . import views

urlpatterns = [
    path('drafts/generate/', views.GenerateDraftView.as_view(), name='generate-draft'),
    path('drafts/<int:draft_log_id>/send/', views.SendDraftView.as_view(), name='send-draft'),
    path('drafts/<int:draft_log_id>/discard/', views.DiscardDraftView.as_view(), name='discard-draft'),
    path('drafts/stats/', views.DraftStatsView.as_view(), name='draft-stats'),
]
