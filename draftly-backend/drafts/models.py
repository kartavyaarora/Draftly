from django.db import models
from users.models import User


class DraftLog(models.Model):
    """
    Audit log for draft generation and sends.
    No email content stored — metadata only.
    """
    STATUS_CHOICES = [
        ('generated', 'Generated'),
        ('sent', 'Sent'),
        ('discarded', 'Discarded'),
    ]

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='draft_logs')
    thread_id = models.CharField(max_length=128)
    tone = models.CharField(max_length=20)
    creativity = models.CharField(max_length=20)
    length = models.CharField(max_length=20)
    variants_count = models.IntegerField(default=1)
    model_used = models.CharField(max_length=64)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='generated')
    tokens_used = models.IntegerField(default=0)

    # RAG + summarisation tracking
    was_summarised = models.BooleanField(default=False)
    rag_examples_used = models.IntegerField(default=0)

    created_at = models.DateTimeField(auto_now_add=True)
    sent_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = 'draft_logs'
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.user.email} - {self.status} - {self.created_at}'
