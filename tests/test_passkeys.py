"""Passkey policy and challenge lifetime. Chromium exercises real WebAuthn."""
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from app import create_app

ORIGIN = "https://tracker.example"
PASSWORD = "test-passkey-password"
HEADERS = {"X-Tracker-Request": "1", "Origin": ORIGIN}


class PasskeyTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.config = dict(TESTING=True, SECRET_KEY="passkey-test-secret-only-1234567890",
                           TRACKER_PASSWORD=PASSWORD, DB_PATH=str(Path(temp.name) / "db"),
                           SESSION_COOKIE_SECURE=False, TRACKER_ORIGIN=ORIGIN, TRACKER_REQUEST_LOG=False)
        self.app = create_app(self.config)
        self.client = self.app.test_client()

    def post(self, path, **body):
        return self.client.post("/api/" + path, json=body, headers=HEADERS)

    def test_origin_required(self):
        path = "/api/passkeys/login/options"
        for origin in ("", "http://tracker.example"):
            client = create_app(dict(self.config, TRACKER_ORIGIN=origin)).test_client()
            self.assertEqual(client.post(path, headers=dict(HEADERS, Origin=origin)).status_code, 403)
            self.assertEqual(client.post("/api/login", json={"password": PASSWORD},
                                         headers={"X-Tracker-Request": "1"}).status_code, 200)
        for headers in ({"X-Tracker-Request": "1"}, {"Origin": ORIGIN},
                        dict(HEADERS, Origin="https://other.example")):
            self.assertEqual(self.client.post(path, headers=headers).status_code, 403)

    def test_management_requires_session_and_throttled_password(self):
        self.assertEqual(self.client.get("/api/passkeys/list").status_code, 401)
        self.assertEqual(self.post("passkeys/register/options", password=PASSWORD).status_code, 401)
        self.assertEqual(self.post("login", password=PASSWORD).status_code, 200)
        for path in ["remove", "register/options", "remove", "remove", "remove"]:
            self.assertEqual(self.post("passkeys/" + path, password="wrong").status_code, 401)
        self.assertEqual(self.post("login", password=PASSWORD).status_code, 429)

    def test_invalid_and_expired_login(self):
        self.assertEqual(self.post("passkeys/login/finish").status_code, 400)
        self.post("passkeys/login/options")
        self.assertEqual(self.post("passkeys/login/finish").status_code, 401)
        self.post("passkeys/login/options")
        with self.client.session_transaction() as session:
            session["ceremony"] = dict(session["ceremony"], expires=0)
        self.assertEqual(self.post("passkeys/login/finish").status_code, 400)
        self.assertEqual(self.client.get("/api/sync").status_code, 401)

    def test_registration_privacy_and_replay_after_removal(self):
        self.post("login", password=PASSWORD)
        response = self.post("passkeys/register/options", password=PASSWORD, label="My phone")
        self.assertTrue(response.cache_control.no_store)
        self.assertEqual(response.json["rp"]["id"], "tracker.example")
        selection = response.json["authenticatorSelection"]
        self.assertEqual(selection["residentKey"], "required")
        self.assertEqual(selection["userVerification"], "required")
        cookie = self.app.config["SESSION_COOKIE_NAME"]
        pending = self.client.get_cookie(cookie).value
        result = SimpleNamespace(credential_id=b"id", credential_public_key=b"key", sign_count=0)
        with patch("tracker.passkeys.verify_registration_response", return_value=result):
            self.assertEqual(self.post("passkeys/register/finish").status_code, 200)
            key, = self.client.get("/api/passkeys/list").json["keys"]
            self.assertEqual(set(key), {"label", "handle"})
            self.assertNotIn(b"My phone", self.client.get("/api/sync").data)
            options = self.app.test_client().post("/api/passkeys/login/options", headers=HEADERS)
            self.assertFalse(options.json.get("allowCredentials"))
            self.assertEqual(options.json["userVerification"], "required")
            self.assertNotIn(b"My phone", options.data)
            self.assertEqual(self.post("passkeys/remove", password=PASSWORD, handle=key["handle"]).status_code, 200)
            self.client.set_cookie(cookie, pending)
            self.assertEqual(self.post("passkeys/register/finish").status_code, 400)
            self.assertEqual(self.client.get("/api/passkeys/list").json["keys"], [])
