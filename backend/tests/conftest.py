import uuid

import pytest

from app.config import settings
from app.core import app_settings, plans, supa
from app.core.security import RateLimitMiddleware


@pytest.fixture(autouse=True)
def _own_rate_limit_bucket(monkeypatch):
    """All TestClients share one address, so the per-minute API limiter would
    start answering 429 part-way through the suite. Give each test its own
    bucket — the limiter still runs, it just doesn't leak between tests."""
    key = f"test-{uuid.uuid4().hex}"
    monkeypatch.setattr(RateLimitMiddleware, "_client", lambda self, request: key)


@pytest.fixture(autouse=True)
def _fresh_plan_catalog():
    """Each test starts from the built-in plans (no cache carried between tests)."""
    plans.reset()
    app_settings.reset()
    yield
    plans.reset()
    app_settings.reset()


ADMIN_ID = "11111111-1111-4111-8111-111111111111"
CONFIRMED = "2026-01-01T00:00:00Z"
TOKENS = {
    "admin-token": {"id": ADMIN_ID, "email": "Boss@Example.com", "email_confirmed_at": CONFIRMED},
    "user-token": {"id": "u-1", "email": "someone@example.com", "email_confirmed_at": CONFIRMED},
    # Same address as the admin, but never confirmed (e.g. a squatted sign-up).
    "unconfirmed-token": {"id": "u-2", "email": "boss@example.com", "email_confirmed_at": None},
}


@pytest.fixture
def admin_env(monkeypatch):
    """ADMIN_EMAILS set, Supabase "configured", and fake session tokens."""
    monkeypatch.setattr(settings, "admin_emails", "boss@example.com, other@example.com")
    monkeypatch.setattr(supa, "is_configured", lambda: True)

    async def validate_token(token):
        return TOKENS.get(token)

    async def effective_plan(*_a, **_k):
        return "free"

    async def not_owner(*_a, **_k):
        return False

    monkeypatch.setattr(supa, "validate_token", validate_token)
    monkeypatch.setattr(supa, "effective_plan", effective_plan)
    monkeypatch.setattr(supa, "is_paying_owner", not_owner)
