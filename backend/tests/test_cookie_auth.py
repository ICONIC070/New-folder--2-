"""
Tests for new cookie auth refactor:
- POST /api/auth/login returns both JSON token AND sets httpOnly Set-Cookie director_token (HttpOnly, Secure, SameSite=lax)
- Protected endpoint works with cookie alone (no Bearer)
- POST /api/auth/logout clears the cookie (Max-Age=0)
- POST /api/auth/set-passcode without auth (with passcode_set=True) -> 401
"""
import os
import re
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
if not BASE_URL:
    try:
        with open("/app/frontend/.env") as f:
            for line in f:
                if line.startswith("REACT_APP_BACKEND_URL="):
                    BASE_URL = line.split("=", 1)[1].strip().strip('"').rstrip("/")
    except Exception:
        pass

API = f"{BASE_URL}/api"
PASSCODE = "1234"


def _ensure_passcode_set():
    r = requests.get(f"{API}/auth/state", timeout=15)
    assert r.status_code == 200
    if not r.json().get("passcode_set"):
        rp = requests.post(f"{API}/auth/set-passcode", json={"passcode": PASSCODE}, timeout=15)
        assert rp.status_code == 200, rp.text


def test_login_sets_httponly_cookie_and_returns_token():
    _ensure_passcode_set()
    r = requests.post(f"{API}/auth/login", json={"passcode": PASSCODE}, timeout=15)
    assert r.status_code == 200, r.text
    body = r.json()
    assert "token" in body and isinstance(body["token"], str) and len(body["token"]) > 20

    # Read raw Set-Cookie header
    raw_cookies = r.headers.get("set-cookie", "")
    # requests may collapse multiple set-cookie headers; use raw history
    # Try .raw if available, else fall back to .headers
    set_cookies = []
    if hasattr(r, "raw") and r.raw is not None and hasattr(r.raw, "headers"):
        try:
            set_cookies = r.raw.headers.get_all("Set-Cookie") or []
        except Exception:
            set_cookies = []
    if not set_cookies and raw_cookies:
        set_cookies = [raw_cookies]

    cookie_header = " ; ".join(set_cookies).lower()
    assert "director_token=" in cookie_header, f"director_token cookie missing: {set_cookies}"
    assert "httponly" in cookie_header, f"HttpOnly flag missing: {set_cookies}"
    assert "secure" in cookie_header, f"Secure flag missing: {set_cookies}"
    assert "samesite=lax" in cookie_header, f"SameSite=Lax missing: {set_cookies}"

    # Also confirm the session cookie was actually accepted by requests
    assert "director_token" in r.cookies, r.cookies


def test_protected_endpoint_accepts_cookie_only():
    _ensure_passcode_set()
    s = requests.Session()
    r = s.post(f"{API}/auth/login", json={"passcode": PASSCODE}, timeout=15)
    assert r.status_code == 200
    assert "director_token" in s.cookies

    # Use session WITHOUT Bearer header — only cookie
    g = s.get(f"{API}/customers", timeout=15)
    assert g.status_code == 200, g.text
    assert "items" in g.json()


def test_protected_endpoint_accepts_bearer_header():
    _ensure_passcode_set()
    r = requests.post(f"{API}/auth/login", json={"passcode": PASSCODE}, timeout=15)
    token = r.json()["token"]
    g = requests.get(f"{API}/customers",
                     headers={"Authorization": f"Bearer {token}"}, timeout=15)
    assert g.status_code == 200, g.text


def test_protected_endpoint_no_auth_returns_401():
    _ensure_passcode_set()
    r = requests.get(f"{API}/customers", timeout=15)
    assert r.status_code == 401


def test_logout_clears_cookie():
    _ensure_passcode_set()
    s = requests.Session()
    s.post(f"{API}/auth/login", json={"passcode": PASSCODE}, timeout=15)
    assert "director_token" in s.cookies

    r = s.post(f"{API}/auth/logout", timeout=15)
    assert r.status_code == 200
    # Inspect raw Set-Cookie for Max-Age=0 or expired
    set_cookies = []
    if hasattr(r, "raw") and r.raw is not None and hasattr(r.raw, "headers"):
        try:
            set_cookies = r.raw.headers.get_all("Set-Cookie") or []
        except Exception:
            set_cookies = []
    if not set_cookies and r.headers.get("set-cookie"):
        set_cookies = [r.headers.get("set-cookie")]

    combined = " ; ".join(set_cookies).lower()
    assert "director_token=" in combined, f"logout should re-set director_token: {set_cookies}"
    # Either Max-Age=0 or expires in the past (1970)
    cleared = (
        "max-age=0" in combined
        or "expires=thu, 01 jan 1970" in combined
        or 'director_token=""' in combined
        or "director_token=;" in combined
    )
    assert cleared, f"cookie should be cleared (Max-Age=0 or expired): {set_cookies}"


def test_set_passcode_unauthenticated_when_set_returns_401():
    _ensure_passcode_set()
    r = requests.post(f"{API}/auth/set-passcode", json={"passcode": PASSCODE}, timeout=15)
    assert r.status_code == 401, r.text


def test_set_passcode_authenticated_via_cookie_succeeds():
    _ensure_passcode_set()
    s = requests.Session()
    lr = s.post(f"{API}/auth/login", json={"passcode": PASSCODE}, timeout=15)
    assert lr.status_code == 200
    # change to same passcode (idempotent)
    r = s.post(f"{API}/auth/set-passcode", json={"passcode": PASSCODE}, timeout=15)
    assert r.status_code == 200, r.text
    assert r.json().get("ok") is True
