import os
import tempfile
import unittest
from pathlib import Path

from backend import auth
from backend.api.handlers import ApiError


class AuthTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        auth.AUTH_FILE = Path(self.tmp.name) / "auth.json"
        auth._fails.clear()
        auth._sessions.clear()

    def tearDown(self):
        self.tmp.cleanup()

    def test_not_configured(self):
        with self.assertRaises(ApiError) as cm:
            auth.login("khadijabensaad4@gmail.com", "x", "ip")
        self.assertEqual(cm.exception.status, 503)

    def test_login_ok_and_logout(self):
        auth.set_password("motdepasse-solide")
        self.assertNotIn("motdepasse-solide", auth.AUTH_FILE.read_text())
        tok = auth.login(" KhadijaBensaad4@gmail.com ", "motdepasse-solide", "ip")
        self.assertEqual(auth.current_user(tok), "khadijabensaad4@gmail.com")
        auth.logout(tok)
        self.assertIsNone(auth.current_user(tok))

    def test_wrong_email_or_password(self):
        auth.set_password("motdepasse-solide")
        for email, pw in (("autre@gmail.com", "motdepasse-solide"), ("khadijabensaad4@gmail.com", "faux-mot")):
            with self.assertRaises(ApiError) as cm:
                auth.login(email, pw, "ip")
            self.assertEqual(cm.exception.status, 401)

    def test_lockout(self):
        auth.set_password("motdepasse-solide")
        for _ in range(auth.MAX_FAILS):
            with self.assertRaises(ApiError):
                auth.login("khadijabensaad4@gmail.com", "faux", "1.2.3.4")
        with self.assertRaises(ApiError) as cm:
            auth.login("khadijabensaad4@gmail.com", "motdepasse-solide", "1.2.3.4")
        self.assertEqual(cm.exception.status, 429)

    def test_short_password_refused(self):
        with self.assertRaises(ValueError):
            auth.set_password("court")

    def test_cookie_parsing(self):
        self.assertEqual(auth.token_from_header("a=1; qoslab_session=abc"), "abc")
        self.assertTrue(auth.needs_auth("/api/history"))
        self.assertFalse(auth.needs_auth("/api/auth/login"))
        self.assertFalse(auth.needs_auth("/js/app.js"))


if __name__ == "__main__":
    unittest.main()
