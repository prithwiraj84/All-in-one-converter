"""Email delivery: instant send with quick retries, clear errors, and the
admin setup check / test email."""
import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.core import email
from app.main import app

client = TestClient(app)
ADMIN = {"Authorization": "Bearer admin-token"}
USER = {"Authorization": "Bearer user-token"}


class FakeResend:
    """Stands in for httpx.AsyncClient; answers with the queued responses."""

    def __init__(self, answers):
        self.answers = list(answers)
        self.calls = 0

    def __call__(self, *a, **k):
        return self

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    async def post(self, url, **kwargs):
        self.calls += 1
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        status, body, headers = answer
        return httpx.Response(status, json=body, headers=headers, request=httpx.Request("POST", url))


@pytest.fixture
def resend(monkeypatch):
    monkeypatch.setattr(settings, "resend_api_key", "re_test")
    monkeypatch.setattr(settings, "smtp_host", None)
    monkeypatch.setattr(settings, "email_from", "All in one converter <noreply@example.com>")
    waits = []

    async def no_sleep(seconds):
        waits.append(seconds)

    monkeypatch.setattr(email.asyncio, "sleep", no_sleep)

    def use(*answers):
        fake = FakeResend(answers)
        monkeypatch.setattr(email.httpx, "AsyncClient", fake)
        return fake

    use.waits = waits
    return use


@pytest.mark.asyncio
async def test_sends_on_first_try_without_waiting(resend):
    fake = resend((200, {"id": "e1"}, {}))
    assert await email._deliver("a@example.com", "Hi", "<p>x</p>", "x") is True
    assert fake.calls == 1 and resend.waits == []


@pytest.mark.asyncio
async def test_rate_limit_is_retried_quickly(resend):
    fake = resend((429, {"message": "Too many requests"}, {"retry-after": "1"}), (200, {"id": "e1"}, {}))
    assert await email._deliver("a@example.com", "Hi", "<p>x</p>", "x") is True
    assert fake.calls == 2 and resend.waits == [1.0]


@pytest.mark.asyncio
async def test_network_errors_are_retried(resend):
    fake = resend(httpx.ConnectTimeout("slow"), (502, {"message": "bad gateway"}, {}), (200, {"id": "e1"}, {}))
    assert await email._deliver("a@example.com", "Hi", "<p>x</p>", "x") is True
    assert fake.calls == 3 and all(w <= 5 for w in resend.waits)


@pytest.mark.asyncio
async def test_permanent_errors_are_not_retried_and_explained(resend):
    msg = "You can only send testing emails to your own email address (me@example.com)."
    fake = resend((403, {"statusCode": 403, "message": msg, "name": "validation_error"}, {}))
    ok, err = await email._deliver_detail("a@example.com", "Hi", "<p>x</p>", "x")
    assert not ok and fake.calls == 1 and msg in err
    assert "verify your domain" in email.explain(err).lower()
    assert "isn't verified" in email.explain("The example.com domain is not verified.")


def test_status_flags_the_test_sender(monkeypatch):
    monkeypatch.setattr(settings, "resend_api_key", "re_test")
    monkeypatch.setattr(settings, "email_from", "All in one converter <onboarding@resend.dev>")
    st = email.delivery_status()
    assert st["provider"] == "resend" and st["ready"] is False and "onboarding@resend.dev" in st["problems"][0]
    monkeypatch.setattr(settings, "email_from", "All in one converter <noreply@example.com>")
    st = email.delivery_status()
    assert st["ready"] is True and st["problems"] == [] and st["sender_domain"] == "example.com"
    monkeypatch.setattr(settings, "resend_api_key", None)
    monkeypatch.setattr(settings, "smtp_host", None)
    assert email.delivery_status()["provider"] is None and not email.delivery_status()["ready"]


def test_admin_email_check_and_test_send(admin_env, resend):
    resend((200, {"id": "e1"}, {}))
    assert client.get("/api/admin/email", headers=USER).status_code == 403
    assert client.get("/api/admin/email", headers=ADMIN).json()["ready"] is True
    res = client.post("/api/admin/email/test", json={}, headers=ADMIN).json()
    assert res["sent"] is True and res["to"].lower() == "boss@example.com" and res["error"] is None
    assert client.post("/api/admin/email/test", json={"to": "not-an-email"}, headers=ADMIN).status_code == 422


def test_admin_test_send_reports_the_reason(admin_env, resend):
    resend((403, {"message": "The example.com domain is not verified. Please, add and verify your domain."}, {}))
    res = client.post("/api/admin/email/test", json={"to": "me@example.com"}, headers=ADMIN).json()
    assert res["sent"] is False and "not verified" in res["error"] and "DNS records" in res["hint"]
