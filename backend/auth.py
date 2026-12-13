"""
Authentification de l'application (bibliothèque standard uniquement).

* Un seul compte autorisé : l'adresse de QOSLAB_EMAIL (par défaut celle de l'autrice).
* Le mot de passe n'est jamais stocké en clair : PBKDF2-HMAC-SHA256, sel aléatoire,
  enregistré dans data/auth.json (ignoré par git).
* Session : jeton aléatoire dans un cookie HttpOnly + SameSite=Strict, valable 12 h.
* Anti-force brute : 5 échecs en 5 minutes depuis une même adresse → blocage temporaire.

Définir ou changer le mot de passe :  python run.py --set-password
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import secrets
import threading
import time
from http.cookies import SimpleCookie
from pathlib import Path

from .api.handlers import ApiError

DEFAULT_EMAIL = "khadijabensaad4@gmail.com"
ROOT = Path(__file__).resolve().parents[1]
AUTH_FILE = Path(os.environ.get("QOSLAB_AUTH_FILE", ROOT / "data" / "auth.json"))
COOKIE = "qoslab_session"
SESSION_TTL = 12 * 3600
ITERATIONS = 240_000
MIN_LENGTH = 8
MAX_FAILS, FAIL_WINDOW = 5, 300

# routes accessibles sans être connecté
PUBLIC = {"/api/health", "/api/auth/login", "/api/auth/logout", "/api/auth/me"}

_lock = threading.Lock()
_sessions: dict[str, tuple[str, float]] = {}
_fails: dict[str, list[float]] = {}


def allowed_email() -> str:
    return os.environ.get("QOSLAB_EMAIL", DEFAULT_EMAIL).strip().lower()


def _hash(password: str, salt: bytes, iterations: int = ITERATIONS) -> bytes:
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)


def _load() -> dict | None:
    try:
        return json.loads(AUTH_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def is_configured() -> bool:
    return _load() is not None


def set_password(password: str, email: str | None = None) -> None:
    if len(password) < MIN_LENGTH:
        raise ValueError(f"Le mot de passe doit contenir au moins {MIN_LENGTH} caractères.")
    salt = secrets.token_bytes(16)
    data = {"email": (email or allowed_email()).lower(), "salt": salt.hex(),
            "iterations": ITERATIONS, "hash": _hash(password, salt).hex()}
    AUTH_FILE.parent.mkdir(parents=True, exist_ok=True)
    AUTH_FILE.write_text(json.dumps(data, indent=2), encoding="utf-8")
    try:
        os.chmod(AUTH_FILE, 0o600)
    except OSError:
        pass
    with _lock:
        _sessions.clear()  # un nouveau mot de passe déconnecte toutes les sessions


def bootstrap_from_env() -> None:
    """Permet de définir le mot de passe au démarrage via QOSLAB_PASSWORD (si aucun n'existe)."""
    pw = os.environ.get("QOSLAB_PASSWORD")
    if pw and not is_configured():
        set_password(pw)


# ---------------------------------------------------------------- connexion
def login(email: str, password: str, client: str = "?") -> str:
    data = _load()
    if not data:
        raise ApiError(503, "Aucun mot de passe défini. Lancez « python run.py --set-password ».")
    now = time.time()
    with _lock:
        recent = [t for t in _fails.get(client, []) if now - t < FAIL_WINDOW]
        _fails[client] = recent
        if len(recent) >= MAX_FAILS:
            raise ApiError(429, "Trop de tentatives. Réessayez dans quelques minutes.")
    email = (email or "").strip().lower()
    good_email = hmac.compare_digest(email, data["email"])
    good_pw = hmac.compare_digest(_hash(password or "", bytes.fromhex(data["salt"]), data["iterations"]).hex(), data["hash"])
    if not (good_email and good_pw):
        with _lock:
            _fails.setdefault(client, []).append(now)
        raise ApiError(401, "Adresse e-mail ou mot de passe incorrect.")
    token = secrets.token_urlsafe(32)
    with _lock:
        _fails.pop(client, None)
        _sessions[token] = (data["email"], now + SESSION_TTL)
    return token


def logout(token: str | None) -> None:
    if token:
        with _lock:
            _sessions.pop(token, None)


def current_user(token: str | None) -> str | None:
    if not token:
        return None
    with _lock:
        s = _sessions.get(token)
        if not s:
            return None
        if s[1] < time.time():
            _sessions.pop(token, None)
            return None
        return s[0]


# ---------------------------------------------------------------- cookies
def token_from_header(cookie_header: str | None) -> str | None:
    if not cookie_header:
        return None
    c = SimpleCookie()
    try:
        c.load(cookie_header)
    except Exception:
        return None
    m = c.get(COOKIE)
    return m.value if m else None


def set_cookie_header(token: str) -> str:
    return f"{COOKIE}={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age={SESSION_TTL}"


def clear_cookie_header() -> str:
    return f"{COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0"


def needs_auth(path: str) -> bool:
    return (path.startswith("/api/") and path not in PUBLIC) or path.startswith("/ws/")
