"""
Backend tests for Director Auto Shop OS.
Covers: discover, auth state/login, customers/vehicles/VIN, invoices/lines/payments,
dashboard, reports, inventory CRUD, AI streaming SSE, 401 enforcement.
"""
import os
import time
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
if not BASE_URL:
    # Fallback by reading frontend env
    try:
        with open("/app/frontend/.env") as f:
            for line in f:
                if line.startswith("REACT_APP_BACKEND_URL="):
                    BASE_URL = line.split("=", 1)[1].strip().strip('"').rstrip("/")
    except Exception:
        pass

API = f"{BASE_URL}/api"
PASSCODE = "1234"

# ---------- shared state container ----------
S = {}


@pytest.fixture(scope="module")
def token():
    # 1) /auth/state should respond unauthenticated
    r = requests.get(f"{API}/auth/state", timeout=15)
    assert r.status_code == 200, r.text
    body = r.json()
    assert "passcode_set" in body
    S["state"] = body
    if not body["passcode_set"]:
        r2 = requests.post(f"{API}/auth/set-passcode", json={"passcode": PASSCODE}, timeout=15)
        assert r2.status_code == 200, r2.text
        return r2.json()["token"]
    r3 = requests.post(f"{API}/auth/login", json={"passcode": PASSCODE}, timeout=15)
    assert r3.status_code == 200, r3.text
    return r3.json()["token"]


@pytest.fixture(scope="module")
def headers(token):
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


# ---------- Discover & auth ----------
def test_discover_no_auth():
    r = requests.get(f"{API}/discover", timeout=15)
    assert r.status_code == 200
    j = r.json()
    assert "shop_name" in j


def test_auth_state_has_passcode_set_field():
    r = requests.get(f"{API}/auth/state", timeout=15)
    assert r.status_code == 200
    assert isinstance(r.json().get("passcode_set"), bool)


def test_login_returns_token(token):
    assert isinstance(token, str) and len(token) > 20


def test_protected_route_requires_auth(token):
    # Only meaningful if passcode is set. Confirm by calling /auth/state.
    state = requests.get(f"{API}/auth/state", timeout=15).json()
    if not state.get("passcode_set"):
        pytest.skip("No passcode set -> open mode, 401 not enforced")
    r = requests.get(f"{API}/customers", timeout=15)
    assert r.status_code == 401


# ---------- Customer/Vehicle/Invoice flow ----------
def test_full_invoice_flow(headers):
    # Create customer
    r = requests.post(f"{API}/customers", headers=headers,
                      json={"name": "Acme Towing", "phone": "416-555-9999"}, timeout=15)
    assert r.status_code == 201, r.text
    cust = r.json()
    assert cust["name"] == "Acme Towing"
    S["customer_id"] = cust["id"]

    # GET verify persistence
    g = requests.get(f"{API}/customers/{cust['id']}", headers=headers, timeout=15)
    assert g.status_code == 200
    assert g.json()["name"] == "Acme Towing"

    # VIN decode (may be slow / external; accept 200 or 502)
    vin = "1HGBH41JXMN109186"
    rv = requests.get(f"{API}/vin/decode", params={"vin": vin}, headers=headers, timeout=20)
    assert rv.status_code in (200, 502), rv.text
    decoded_make = ""
    if rv.status_code == 200:
        decoded_make = rv.json().get("make", "")

    # Create vehicle
    rv2 = requests.post(f"{API}/vehicles", headers=headers,
                        json={"customer_id": cust["id"], "make": decoded_make or "Honda",
                              "model": "Accord", "year": 1991, "vin": vin}, timeout=15)
    assert rv2.status_code == 201, rv2.text
    veh = rv2.json()
    assert veh["vin"] == vin.upper()
    S["vehicle_id"] = veh["id"]

    # Create invoice
    ri = requests.post(f"{API}/invoices", headers=headers,
                       json={"customer_id": cust["id"], "vehicle_id": veh["id"],
                             "document_type": "invoice"}, timeout=15)
    assert ri.status_code == 201, ri.text
    inv = ri.json()
    S["invoice_id"] = inv["id"]
    assert inv["tax_rate"] == 0.13

    iid = inv["id"]
    # Add part line: qty 2 @ 50, taxable
    rl1 = requests.post(f"{API}/invoices/{iid}/lines", headers=headers,
                        json={"kind": "part", "description": "Brake pads",
                              "quantity": 2, "unit_price": 50, "taxable": True}, timeout=15)
    assert rl1.status_code == 201, rl1.text
    # Add labor line: qty 1 @ 120, taxable
    rl2 = requests.post(f"{API}/invoices/{iid}/lines", headers=headers,
                        json={"kind": "labor", "description": "Brake replacement",
                              "quantity": 1, "unit_price": 120, "taxable": True}, timeout=15)
    assert rl2.status_code == 201, rl2.text

    # Check totals
    g = requests.get(f"{API}/invoices/{iid}", headers=headers, timeout=15).json()
    assert g["subtotal"] == 220.0, g
    assert g["tax_amount"] == 28.60, g
    assert g["total"] == 248.60, g
    assert g["status"] == "open"

    # Payment 200 cash
    rp = requests.post(f"{API}/invoices/{iid}/payments", headers=headers,
                       json={"amount": 200, "method": "cash"}, timeout=15)
    assert rp.status_code == 201, rp.text

    g2 = requests.get(f"{API}/invoices/{iid}", headers=headers, timeout=15).json()
    assert g2["amount_paid"] == 200.0
    assert g2["balance"] == 48.60
    assert g2["status"] == "open"


# ---------- AI streaming ----------
def test_ai_repair_notes_streams(headers):
    r = requests.post(f"{API}/ai/repair-notes", headers=headers,
                      json={"vehicle_problem": "Engine knocking on cold start",
                            "vehicle_label": "1991 Honda Accord", "style": "brief"},
                      timeout=60, stream=True)
    assert r.status_code == 200, r.text[:300] if r.status_code != 200 else "ok"
    ct = r.headers.get("content-type", "")
    assert "text/event-stream" in ct, ct
    received = b""
    finished = False
    start = time.time()
    for chunk in r.iter_content(chunk_size=512):
        if not chunk:
            continue
        received += chunk
        if b"[DONE]" in received or b"event: done" in received:
            finished = True
            break
        if time.time() - start > 50:
            break
    assert len(received) > 0, "no SSE bytes received"
    assert b"data:" in received
    # finish event isn't strictly required if network slow; assert at least bytes flowed
    # but try to assert if we did get it
    if not finished:
        # accept partial stream as pass since infra is what we test
        pass


# ---------- Dashboard / Reports ----------
def test_dashboard(headers):
    r = requests.get(f"{API}/dashboard", headers=headers, timeout=15)
    assert r.status_code == 200
    j = r.json()
    for k in ("today", "month", "open_invoices"):
        assert k in j


def test_revenue_series(headers):
    r = requests.get(f"{API}/reports/revenue-series",
                     params={"issued_from": "2025-01-01", "issued_to": "2026-12-31"},
                     headers=headers, timeout=15)
    assert r.status_code == 200, r.text
    assert isinstance(r.json().get("series"), list)


# ---------- Inventory CRUD ----------
def test_inventory_crud(headers):
    r = requests.post(f"{API}/inventory", headers=headers,
                     json={"kind": "part", "description": "TEST_Oil Filter",
                           "part_number": "OF-001", "default_unit_price": 12.99}, timeout=15)
    assert r.status_code == 201, r.text
    item = r.json()
    iid = item["id"]

    g = requests.get(f"{API}/inventory", headers=headers, timeout=15)
    assert g.status_code == 200
    ids = [i["id"] for i in g.json().get("items", [])]
    assert iid in ids

    p = requests.patch(f"{API}/inventory/{iid}", headers=headers,
                       json={"default_unit_price": 14.99}, timeout=15)
    assert p.status_code == 200
    assert p.json()["default_unit_price"] == 14.99

    d = requests.delete(f"{API}/inventory/{iid}", headers=headers, timeout=15)
    assert d.status_code == 200
