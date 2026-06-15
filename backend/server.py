"""
Director — Auto Shop Operating System
Backend: FastAPI + MongoDB

Ported & modernized from the Director Express/SQLite codebase.
Preserves core business semantics: customers, vehicles, invoices/estimates
with line items (parts/labor/fees) + Canadian HST + work-order codes
(tech / supplier / supplier invoice #), payments with multiple methods,
inventory catalog, customer advisories ("staff reminders"), VIN decoding,
and adds AI-generated repair notes + predictive maintenance.
"""
from __future__ import annotations

import asyncio
import logging
import os
import re
import secrets
import uuid
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Any, AsyncGenerator, List, Literal, Optional

import bcrypt
import httpx
import jwt
from dotenv import load_dotenv
from fastapi import Cookie, Depends, FastAPI, Header, HTTPException, Query, Request, Response, status
from fastapi.responses import StreamingResponse
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, ConfigDict, Field, field_validator
from starlette.middleware.cors import CORSMiddleware

# AI streaming
from emergentintegrations.llm.chat import LlmChat, UserMessage, TextDelta, StreamDone

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------
ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]
EMERGENT_LLM_KEY = os.environ.get("EMERGENT_LLM_KEY", "")
JWT_SECRET = os.environ.get("DIRECTOR_JWT_SECRET", "director-secret-change-me")
JWT_ALGO = "HS256"
JWT_TTL_DAYS = 30
COOKIE_NAME = "director_token"
COOKIE_MAX_AGE = JWT_TTL_DAYS * 24 * 3600

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
log = logging.getLogger("director")

client = AsyncIOMotorClient(MONGO_URL)
db = client[DB_NAME]

# Collections
col_settings = db.shop_settings  # singleton _id="shop"
col_customers = db.customers
col_vehicles = db.vehicles
col_invoices = db.invoices
col_lines = db.invoice_lines
col_payments = db.payments
col_inventory = db.inventory_catalog
col_advisories = db.customer_advisories
col_vin_cache = db.vin_cache
col_audit = db.audit_log

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_id() -> str:
    return str(uuid.uuid4())


def round2(v: float) -> float:
    return round(float(v or 0) + 1e-9, 2)


def _strip_mongo(d: dict) -> dict:
    if d and "_id" in d:
        d = {k: v for k, v in d.items() if k != "_id"}
    return d


def hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode(), bcrypt.gensalt(rounds=12)).decode()


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode(), hashed.encode())
    except Exception:
        return False


def make_token(payload: dict) -> str:
    body = {**payload, "iat": int(datetime.now(timezone.utc).timestamp()),
            "exp": int((datetime.now(timezone.utc) + timedelta(days=JWT_TTL_DAYS)).timestamp())}
    return jwt.encode(body, JWT_SECRET, algorithm=JWT_ALGO)


def decode_token(token: str) -> dict | None:
    try:
        return jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGO])
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Models
# ---------------------------------------------------------------------------
class Customer(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=new_id)
    name: str
    company: str = ""
    address: str = ""
    city: str = ""
    province: str = "ON"
    postal_code: str = ""
    country: str = "Canada"
    phone: str = ""
    email: str = ""
    notes: str = ""
    status: str = "active"  # active | archived
    created_at: str = Field(default_factory=now_iso)
    updated_at: str = Field(default_factory=now_iso)


class CustomerCreate(BaseModel):
    name: str
    company: str = ""
    address: str = ""
    city: str = ""
    province: str = "ON"
    postal_code: str = ""
    country: str = "Canada"
    phone: str = ""
    email: str = ""
    notes: str = ""

    @field_validator("name")
    @classmethod
    def _name_req(cls, v: str) -> str:
        v = (v or "").strip()
        if not v:
            raise ValueError("Name is required")
        return v


class CustomerUpdate(BaseModel):
    name: Optional[str] = None
    company: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    province: Optional[str] = None
    postal_code: Optional[str] = None
    country: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    notes: Optional[str] = None
    status: Optional[str] = None


class Vehicle(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=new_id)
    customer_id: str
    year: Optional[int] = None
    make: str = ""
    model: str = ""
    trim: str = ""
    engine: str = ""
    vin: str = ""
    plate: str = ""
    color: str = ""
    odometer: Optional[int] = None
    notes: str = ""
    status: str = "active"
    created_at: str = Field(default_factory=now_iso)
    updated_at: str = Field(default_factory=now_iso)


class VehicleCreate(BaseModel):
    customer_id: str
    year: Optional[int] = None
    make: str
    model: str
    trim: str = ""
    engine: str = ""
    vin: str = ""
    plate: str = ""
    color: str = ""
    odometer: Optional[int] = None
    notes: str = ""

    @field_validator("vin", "plate")
    @classmethod
    def _upper(cls, v: str) -> str:
        return (v or "").strip().upper()


class VehicleUpdate(BaseModel):
    year: Optional[int] = None
    make: Optional[str] = None
    model: Optional[str] = None
    trim: Optional[str] = None
    engine: Optional[str] = None
    vin: Optional[str] = None
    plate: Optional[str] = None
    color: Optional[str] = None
    odometer: Optional[int] = None
    notes: Optional[str] = None
    status: Optional[str] = None


LineKind = Literal["part", "labor", "fee"]


class InvoiceLine(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=new_id)
    invoice_id: str
    kind: LineKind = "part"
    part_number: str = ""
    description: str
    quantity: float = 1.0
    unit_price: float = 0.0
    total: float = 0.0
    taxable: bool = True
    position: int = 0
    warranty_label: Optional[str] = None
    catalog_id: Optional[str] = None
    created_at: str = Field(default_factory=now_iso)


class InvoiceLineCreate(BaseModel):
    kind: LineKind = "part"
    part_number: str = ""
    description: str
    quantity: float = 1.0
    unit_price: float = 0.0
    taxable: bool = True
    position: Optional[int] = None
    warranty_label: Optional[str] = None


class InvoiceLineUpdate(BaseModel):
    kind: Optional[LineKind] = None
    part_number: Optional[str] = None
    description: Optional[str] = None
    quantity: Optional[float] = None
    unit_price: Optional[float] = None
    taxable: Optional[bool] = None
    position: Optional[int] = None
    warranty_label: Optional[str] = None


class Invoice(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=new_id)
    invoice_number: str
    customer_id: str
    vehicle_id: str
    document_type: Literal["invoice", "estimate"] = "invoice"
    status: Literal["open", "draft", "completed", "void"] = "open"
    issued_at: str = Field(default_factory=now_iso)
    odometer: Optional[int] = None
    notes: str = ""
    internal_notes: str = ""
    recommendation: str = ""
    vehicle_problem: str = ""
    tech_number: str = ""
    supplier_initial: str = ""
    supplier_invoice_number: str = ""
    tax_rate: float = 0.13
    discount: float = 0.0
    subtotal: float = 0.0
    tax_amount: float = 0.0
    total: float = 0.0
    amount_paid: float = 0.0
    balance: float = 0.0
    created_at: str = Field(default_factory=now_iso)
    updated_at: str = Field(default_factory=now_iso)


class InvoiceCreate(BaseModel):
    customer_id: str
    vehicle_id: str
    document_type: Literal["invoice", "estimate"] = "invoice"
    odometer: Optional[int] = None
    notes: str = ""
    internal_notes: str = ""
    recommendation: str = ""
    vehicle_problem: str = ""
    tax_rate: Optional[float] = None
    tech_number: str = ""
    supplier_initial: str = ""
    supplier_invoice_number: str = ""


class InvoiceUpdate(BaseModel):
    issued_at: Optional[str] = None
    odometer: Optional[int] = None
    notes: Optional[str] = None
    internal_notes: Optional[str] = None
    recommendation: Optional[str] = None
    vehicle_problem: Optional[str] = None
    tech_number: Optional[str] = None
    supplier_initial: Optional[str] = None
    supplier_invoice_number: Optional[str] = None
    tax_rate: Optional[float] = None
    discount: Optional[float] = None
    status: Optional[Literal["open", "draft", "completed", "void"]] = None


class Payment(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=new_id)
    invoice_id: str
    amount: float
    method: Literal["cash", "debit", "credit", "etransfer", "check", "other", "adjustment"] = "cash"
    reference: str = ""
    paid_at: str = Field(default_factory=now_iso)
    notes: str = ""
    status: Literal["posted", "void"] = "posted"
    created_at: str = Field(default_factory=now_iso)


class PaymentCreate(BaseModel):
    amount: float
    method: Literal["cash", "debit", "credit", "etransfer", "check", "other", "adjustment"] = "cash"
    reference: str = ""
    notes: str = ""
    paid_at: Optional[str] = None


class InventoryItem(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=new_id)
    kind: LineKind = "part"
    description: str
    part_number: str = ""
    default_unit_price: float = 0.0
    taxable: bool = True
    use_count: int = 0
    warranty_months: Optional[int] = None
    warranty_km: Optional[int] = None
    warranty_label: Optional[str] = None
    in_active_set: bool = True
    created_at: str = Field(default_factory=now_iso)
    updated_at: str = Field(default_factory=now_iso)


class InventoryCreate(BaseModel):
    kind: LineKind = "part"
    description: str
    part_number: str = ""
    default_unit_price: float = 0.0
    taxable: bool = True
    warranty_months: Optional[int] = None
    warranty_km: Optional[int] = None
    warranty_label: Optional[str] = None


class InventoryUpdate(BaseModel):
    kind: Optional[LineKind] = None
    description: Optional[str] = None
    part_number: Optional[str] = None
    default_unit_price: Optional[float] = None
    taxable: Optional[bool] = None
    warranty_months: Optional[int] = None
    warranty_km: Optional[int] = None
    warranty_label: Optional[str] = None
    in_active_set: Optional[bool] = None


class AdvisoryCreate(BaseModel):
    body: str
    vehicle_id: Optional[str] = None
    source_invoice_id: Optional[str] = None


class AdvisoryUpdate(BaseModel):
    body: Optional[str] = None
    status: Optional[Literal["open", "resolved"]] = None


class Settings(BaseModel):
    shop_name: str = "Director Auto Shop"
    address: str = "123 Industrial Pkwy"
    city: str = "Toronto"
    province: str = "ON"
    postal_code: str = "M1A 1A1"
    country: str = "Canada"
    phone: str = "(416) 555-0142"
    email: str = "shop@director.local"
    tax_id: str = ""
    default_tax_rate: float = 0.13
    default_labor_rate: float = 120.0
    invoice_footer: str = "Thank you for your business. All work warrantied 12 months / 20,000 km."
    next_invoice_number: int = 1001
    next_estimate_number: int = 1001
    ai_enabled: bool = True


class SettingsUpdate(BaseModel):
    shop_name: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    province: Optional[str] = None
    postal_code: Optional[str] = None
    country: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    tax_id: Optional[str] = None
    default_tax_rate: Optional[float] = None
    default_labor_rate: Optional[float] = None
    invoice_footer: Optional[str] = None
    next_invoice_number: Optional[int] = None
    next_estimate_number: Optional[int] = None
    ai_enabled: Optional[bool] = None


class LoginBody(BaseModel):
    passcode: str


class SetPasscodeBody(BaseModel):
    passcode: str


class AIRepairNotesBody(BaseModel):
    vehicle_problem: str
    vehicle_label: str = ""
    odometer: Optional[int] = None
    style: Literal["customer", "technical", "brief"] = "customer"


class AIPredictiveBody(BaseModel):
    vehicle_id: str


class VinDecodeResult(BaseModel):
    vin: str
    year: Optional[int] = None
    make: str = ""
    model: str = ""
    trim: str = ""
    engine: str = ""
    body_class: str = ""
    fuel_type: str = ""
    cached: bool = False


# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------
async def get_settings_doc() -> dict:
    doc = await col_settings.find_one({"_id": "shop"})
    if not doc:
        defaults = Settings().model_dump()
        defaults["_id"] = "shop"
        defaults["passcode_hash"] = ""
        defaults["created_at"] = now_iso()
        defaults["updated_at"] = now_iso()
        await col_settings.insert_one(defaults)
        doc = defaults
    return doc


async def require_auth(
    authorization: Optional[str] = Header(default=None),
    director_token: Optional[str] = Cookie(default=None),
) -> dict:
    settings_doc = await get_settings_doc()
    # If no passcode set, the shop runs in "open" mode (first-run experience).
    if not settings_doc.get("passcode_hash"):
        return {"role": "owner", "open_mode": True}

    # Accept token from httpOnly cookie OR Authorization header
    token: Optional[str] = None
    if director_token:
        token = director_token
    elif authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()

    if not token:
        raise HTTPException(status_code=401, detail="Sign in required")
    claims = decode_token(token)
    if not claims:
        raise HTTPException(status_code=401, detail="Session expired")
    return claims


def _set_session_cookie(response: Response, token: str) -> None:
    """Set the httpOnly session cookie. SameSite=Lax works because frontend and
    /api are on the same origin in our deployment; Secure is on for HTTPS."""
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        max_age=COOKIE_MAX_AGE,
        httponly=True,
        samesite="lax",
        secure=True,
        path="/",
    )


def _clear_session_cookie(response: Response) -> None:
    response.delete_cookie(key=COOKIE_NAME, path="/")


# ---------------------------------------------------------------------------
# App
# ---------------------------------------------------------------------------
app = FastAPI(title="Director — Auto Shop OS", version="3.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)

from fastapi import APIRouter
api = APIRouter(prefix="/api")


@app.on_event("startup")
async def _startup():
    await get_settings_doc()
    # Indexes
    await col_customers.create_index([("name", 1)])
    await col_customers.create_index([("phone", 1)])
    await col_customers.create_index([("status", 1)])
    await col_vehicles.create_index([("customer_id", 1)])
    await col_vehicles.create_index([("vin", 1)])
    await col_vehicles.create_index([("plate", 1)])
    await col_invoices.create_index([("customer_id", 1), ("issued_at", -1)])
    await col_invoices.create_index([("vehicle_id", 1), ("issued_at", -1)])
    await col_invoices.create_index([("invoice_number", 1)], unique=True)
    await col_invoices.create_index([("document_type", 1), ("status", 1)])
    await col_lines.create_index([("invoice_id", 1), ("position", 1)])
    await col_payments.create_index([("invoice_id", 1)])
    await col_inventory.create_index([("description", 1), ("part_number", 1), ("kind", 1)])
    await col_inventory.create_index([("use_count", -1)])
    await col_advisories.create_index([("customer_id", 1), ("status", 1)])
    log.info("Director backend ready — DB=%s", DB_NAME)


# =============================================================================
# AUTH ROUTES
# =============================================================================
@api.get("/auth/state")
async def auth_state():
    s = await get_settings_doc()
    return {
        "passcode_set": bool(s.get("passcode_hash")),
        "shop_name": s.get("shop_name", "Director Auto Shop"),
    }


@api.post("/auth/set-passcode")
async def set_passcode(
    body: SetPasscodeBody,
    response: Response,
    authorization: Optional[str] = Header(default=None),
    director_token: Optional[str] = Cookie(default=None),
):
    s = await get_settings_doc()
    code = (body.passcode or "").strip()
    if len(code) < 4:
        raise HTTPException(400, "Passcode must be at least 4 characters")
    # If passcode is already set, require existing session to change it
    if s.get("passcode_hash"):
        existing = None
        if director_token:
            existing = decode_token(director_token)
        elif authorization and authorization.lower().startswith("bearer "):
            existing = decode_token(authorization.split(" ", 1)[1].strip())
        if not existing:
            raise HTTPException(401, "Sign in to change the passcode")
    await col_settings.update_one(
        {"_id": "shop"},
        {"$set": {"passcode_hash": hash_password(code), "updated_at": now_iso()}},
    )
    token = make_token({"sub": "owner", "role": "owner"})
    _set_session_cookie(response, token)
    return {"ok": True, "token": token}


@api.post("/auth/login")
async def login(body: LoginBody, response: Response):
    s = await get_settings_doc()
    h = s.get("passcode_hash", "")
    if not h:
        # Open mode — issue a token
        token = make_token({"sub": "owner", "role": "owner"})
        _set_session_cookie(response, token)
        return {"ok": True, "token": token, "open_mode": True}
    if not verify_password(body.passcode, h):
        raise HTTPException(401, "Wrong passcode")
    token = make_token({"sub": "owner", "role": "owner"})
    _set_session_cookie(response, token)
    return {"ok": True, "token": token}


@api.post("/auth/logout")
async def logout(response: Response):
    _clear_session_cookie(response)
    return {"ok": True}


# =============================================================================
# DISCOVER / SETTINGS
# =============================================================================
@api.get("/discover")
async def discover():
    s = await get_settings_doc()
    return {"ok": True, "shop_name": s.get("shop_name", "Director Auto Shop")}


@api.get("/settings")
async def get_settings(_=Depends(require_auth)):
    s = await get_settings_doc()
    out = _strip_mongo(dict(s))
    out.pop("passcode_hash", None)
    return out


@api.patch("/settings")
async def update_settings(patch: SettingsUpdate, _=Depends(require_auth)):
    data = {k: v for k, v in patch.model_dump().items() if v is not None}
    data["updated_at"] = now_iso()
    await col_settings.update_one({"_id": "shop"}, {"$set": data})
    s = await get_settings_doc()
    out = _strip_mongo(dict(s))
    out.pop("passcode_hash", None)
    return out


# =============================================================================
# CUSTOMERS
# =============================================================================
def _search_regex(term: str) -> dict:
    safe = re.escape(term)
    return {"$regex": safe, "$options": "i"}


@api.get("/customers")
async def list_customers(
    search: str = "",
    limit: int = Query(default=150, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    archived: int = 0,
    sort_by: str = "name",
    sort_dir: str = "asc",
    _=Depends(require_auth),
):
    q: dict[str, Any] = {}
    if not archived:
        q["status"] = "active"
    if search:
        digits = re.sub(r"\D", "", search)
        ors = [
            {"name": _search_regex(search)},
            {"company": _search_regex(search)},
            {"phone": _search_regex(search)},
            {"email": _search_regex(search)},
            {"city": _search_regex(search)},
            {"address": _search_regex(search)},
            {"postal_code": _search_regex(search)},
        ]
        if len(digits) >= 3:
            ors.append({"phone": _search_regex(digits)})
        q["$or"] = ors

    total = await col_customers.count_documents(q)
    sort_map = {"name": "name", "company": "company", "phone": "phone", "created": "created_at"}
    sk = sort_map.get(sort_by, "name")
    sd = -1 if sort_dir == "desc" else 1
    cursor = col_customers.find(q, {"_id": 0}).sort(sk, sd).skip(offset).limit(limit)
    items = await cursor.to_list(length=limit)

    # Stats per customer (lifetime, open balance, vehicle count, invoice count)
    if items:
        ids = [c["id"] for c in items]
        veh_counts = await col_vehicles.aggregate([
            {"$match": {"customer_id": {"$in": ids}, "status": "active"}},
            {"$group": {"_id": "$customer_id", "n": {"$sum": 1}}},
        ]).to_list(length=None)
        inv_stats = await col_invoices.aggregate([
            {"$match": {"customer_id": {"$in": ids}, "document_type": "invoice", "status": {"$ne": "void"}}},
            {"$group": {
                "_id": "$customer_id",
                "lifetime_total": {"$sum": "$total"},
                "open_balance": {"$sum": "$balance"},
                "invoice_count": {"$sum": 1},
            }},
        ]).to_list(length=None)
        vmap = {v["_id"]: v["n"] for v in veh_counts}
        imap = {i["_id"]: i for i in inv_stats}
        for it in items:
            cid = it["id"]
            it["vehicle_count"] = vmap.get(cid, 0)
            stats = imap.get(cid, {})
            it["lifetime_total"] = round2(stats.get("lifetime_total", 0))
            it["open_balance"] = round2(stats.get("open_balance", 0))
            it["invoice_count"] = stats.get("invoice_count", 0)

    return {"items": items, "total": total, "limit": limit, "offset": offset}


@api.get("/customers/{cid}")
async def get_customer(cid: str, _=Depends(require_auth)):
    cust = await col_customers.find_one({"id": cid}, {"_id": 0})
    if not cust:
        raise HTTPException(404, "Customer not found")
    vehicles = await col_vehicles.find({"customer_id": cid}, {"_id": 0}).sort("created_at", -1).to_list(500)
    invoices = await col_invoices.find(
        {"customer_id": cid, "document_type": "invoice"}, {"_id": 0}
    ).sort("issued_at", -1).limit(200).to_list(200)
    estimates = await col_invoices.find(
        {"customer_id": cid, "document_type": "estimate"}, {"_id": 0}
    ).sort("issued_at", -1).limit(200).to_list(200)
    advisories = await col_advisories.find(
        {"customer_id": cid, "status": "open"}, {"_id": 0}
    ).sort("created_at", -1).to_list(100)

    lifetime = sum(round2(i.get("total", 0)) for i in invoices if i.get("status") != "void")
    open_balance = sum(round2(i.get("balance", 0)) for i in invoices if i.get("status") != "void")

    return {
        **cust,
        "vehicles": vehicles,
        "invoices": invoices,
        "estimates": estimates,
        "advisories": advisories,
        "stats": {
            "lifetime_total": round2(lifetime),
            "open_balance": round2(open_balance),
            "invoice_count": len(invoices),
        },
    }


@api.post("/customers", status_code=201)
async def create_customer(body: CustomerCreate, _=Depends(require_auth)):
    cust = Customer(**body.model_dump())
    await col_customers.insert_one(cust.model_dump())
    return cust.model_dump()


@api.patch("/customers/{cid}")
async def update_customer(cid: str, body: CustomerUpdate, _=Depends(require_auth)):
    data = {k: v for k, v in body.model_dump().items() if v is not None}
    if not data:
        raise HTTPException(400, "Nothing to update")
    data["updated_at"] = now_iso()
    res = await col_customers.update_one({"id": cid}, {"$set": data})
    if res.matched_count == 0:
        raise HTTPException(404, "Customer not found")
    return await col_customers.find_one({"id": cid}, {"_id": 0})


@api.post("/customers/{cid}/archive")
async def archive_customer(cid: str, _=Depends(require_auth)):
    # Block if open balance
    agg = await col_invoices.aggregate([
        {"$match": {"customer_id": cid, "document_type": "invoice", "status": {"$ne": "void"}}},
        {"$group": {"_id": None, "s": {"$sum": "$balance"}}},
    ]).to_list(1)
    if agg and agg[0].get("s", 0) > 0.005:
        raise HTTPException(400, "Cannot archive customer with outstanding balance")
    await col_customers.update_one({"id": cid}, {"$set": {"status": "archived", "updated_at": now_iso()}})
    return {"ok": True}


@api.post("/customers/{cid}/restore")
async def restore_customer(cid: str, _=Depends(require_auth)):
    await col_customers.update_one({"id": cid}, {"$set": {"status": "active", "updated_at": now_iso()}})
    return {"ok": True}


# =============================================================================
# ADVISORIES (staff reminders)
# =============================================================================
@api.post("/customers/{cid}/advisories", status_code=201)
async def create_advisory(cid: str, body: AdvisoryCreate, _=Depends(require_auth)):
    if not await col_customers.find_one({"id": cid}, {"id": 1}):
        raise HTTPException(404, "Customer not found")
    doc = {
        "id": new_id(),
        "customer_id": cid,
        "vehicle_id": body.vehicle_id,
        "source_invoice_id": body.source_invoice_id,
        "body": body.body.strip(),
        "status": "open",
        "created_at": now_iso(),
        "resolved_at": None,
    }
    await col_advisories.insert_one(doc.copy())
    return _strip_mongo(doc)


@api.patch("/advisories/{aid}")
async def update_advisory(aid: str, body: AdvisoryUpdate, _=Depends(require_auth)):
    data = {k: v for k, v in body.model_dump().items() if v is not None}
    if "status" in data and data["status"] == "resolved":
        data["resolved_at"] = now_iso()
    res = await col_advisories.update_one({"id": aid}, {"$set": data})
    if res.matched_count == 0:
        raise HTTPException(404, "Reminder not found")
    return await col_advisories.find_one({"id": aid}, {"_id": 0})


@api.delete("/advisories/{aid}")
async def delete_advisory(aid: str, _=Depends(require_auth)):
    await col_advisories.delete_one({"id": aid})
    return {"ok": True}


# =============================================================================
# VEHICLES
# =============================================================================
@api.get("/vehicles")
async def list_vehicles(
    search: str = "",
    customer_id: Optional[str] = None,
    limit: int = Query(default=400, ge=1, le=2000),
    offset: int = Query(default=0, ge=0),
    archived: int = 0,
    _=Depends(require_auth),
):
    q: dict[str, Any] = {}
    if customer_id:
        q["customer_id"] = customer_id
    if not archived:
        q["status"] = "active"
    if search:
        q["$or"] = [
            {"make": _search_regex(search)},
            {"model": _search_regex(search)},
            {"vin": _search_regex(search.upper())},
            {"plate": _search_regex(search.upper())},
        ]
    total = await col_vehicles.count_documents(q)
    items = await col_vehicles.find(q, {"_id": 0}).sort("updated_at", -1).skip(offset).limit(limit).to_list(limit)
    # Attach customer name
    if items:
        cust_ids = list({v["customer_id"] for v in items})
        custs = await col_customers.find({"id": {"$in": cust_ids}}, {"_id": 0, "id": 1, "name": 1}).to_list(None)
        cmap = {c["id"]: c["name"] for c in custs}
        for v in items:
            v["customer_name"] = cmap.get(v["customer_id"], "")
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@api.get("/vehicles/{vid}")
async def get_vehicle(vid: str, _=Depends(require_auth)):
    v = await col_vehicles.find_one({"id": vid}, {"_id": 0})
    if not v:
        raise HTTPException(404, "Vehicle not found")
    customer = await col_customers.find_one({"id": v["customer_id"]}, {"_id": 0})
    invoices = await col_invoices.find(
        {"vehicle_id": vid, "document_type": "invoice"}, {"_id": 0}
    ).sort("issued_at", -1).limit(200).to_list(200)
    open_balance = sum(round2(i.get("balance", 0)) for i in invoices if i.get("status") != "void")
    return {**v, "customer": customer, "invoices": invoices, "open_balance": round2(open_balance)}


@api.post("/vehicles", status_code=201)
async def create_vehicle(body: VehicleCreate, _=Depends(require_auth)):
    if not await col_customers.find_one({"id": body.customer_id}, {"id": 1}):
        raise HTTPException(400, "Customer not found")
    v = Vehicle(**body.model_dump())
    await col_vehicles.insert_one(v.model_dump())
    return v.model_dump()


@api.patch("/vehicles/{vid}")
async def update_vehicle(vid: str, body: VehicleUpdate, _=Depends(require_auth)):
    data = {k: v for k, v in body.model_dump().items() if v is not None}
    if "vin" in data:
        data["vin"] = (data["vin"] or "").upper()
    if "plate" in data:
        data["plate"] = (data["plate"] or "").upper()
    if not data:
        raise HTTPException(400, "Nothing to update")
    data["updated_at"] = now_iso()
    res = await col_vehicles.update_one({"id": vid}, {"$set": data})
    if res.matched_count == 0:
        raise HTTPException(404, "Vehicle not found")
    return await col_vehicles.find_one({"id": vid}, {"_id": 0})


# =============================================================================
# VIN DECODE (NHTSA — cached in Mongo)
# =============================================================================
def _is_valid_vin(vin: str) -> bool:
    vin = vin.upper().strip()
    return bool(re.fullmatch(r"[A-HJ-NPR-Z0-9]{11,17}", vin))


@api.get("/vin/decode")
async def vin_decode(vin: str, _=Depends(require_auth)):
    vin = (vin or "").strip().upper()
    if not _is_valid_vin(vin):
        raise HTTPException(400, "Enter a VIN of 11–17 characters (no I/O/Q)")
    cached = await col_vin_cache.find_one({"vin": vin}, {"_id": 0})
    if cached:
        cached["cached"] = True
        return cached
    url = f"https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValuesExtended/{vin}?format=json"
    try:
        async with httpx.AsyncClient(timeout=10.0) as cli:
            r = await cli.get(url)
            r.raise_for_status()
            data = r.json()
    except Exception as e:
        raise HTTPException(502, f"VIN decode service unavailable: {e}")
    results = (data or {}).get("Results") or []
    row = results[0] if results else {}
    year_raw = row.get("ModelYear", "")
    try:
        year_val = int(year_raw) if year_raw else None
    except Exception:
        year_val = None
    out = {
        "vin": vin,
        "year": year_val,
        "make": str(row.get("Make", "") or "").title(),
        "model": str(row.get("Model", "") or "").title(),
        "trim": str(row.get("Trim", "") or ""),
        "engine": " ".join(filter(None, [
            str(row.get("DisplacementL", "") or ""),
            str(row.get("EngineCylinders", "") or "") + ("-cyl" if row.get("EngineCylinders") else ""),
            str(row.get("FuelTypePrimary", "") or "")
        ])).strip(),
        "body_class": str(row.get("BodyClass", "") or ""),
        "fuel_type": str(row.get("FuelTypePrimary", "") or ""),
        "cached": False,
        "decoded_at": now_iso(),
    }
    if not out["make"] and not out["model"]:
        raise HTTPException(422, "VIN did not decode (no make/model returned)")
    await col_vin_cache.insert_one(out.copy())
    return out


# =============================================================================
# INVENTORY
# =============================================================================
@api.get("/inventory")
async def list_inventory(
    search: str = "",
    limit: int = Query(default=200, ge=1, le=2000),
    offset: int = Query(default=0, ge=0),
    active_only: int = 0,
    _=Depends(require_auth),
):
    q: dict[str, Any] = {}
    if active_only:
        q["in_active_set"] = True
    if search:
        q["$or"] = [
            {"description": _search_regex(search)},
            {"part_number": _search_regex(search)},
            {"kind": _search_regex(search)},
        ]
    total = await col_inventory.count_documents(q)
    items = await col_inventory.find(q, {"_id": 0}).sort("use_count", -1).skip(offset).limit(limit).to_list(limit)
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@api.post("/inventory", status_code=201)
async def create_inventory(body: InventoryCreate, _=Depends(require_auth)):
    item = InventoryItem(**body.model_dump())
    await col_inventory.insert_one(item.model_dump())
    return item.model_dump()


@api.patch("/inventory/{iid}")
async def update_inventory(iid: str, body: InventoryUpdate, _=Depends(require_auth)):
    data = {k: v for k, v in body.model_dump().items() if v is not None}
    if not data:
        raise HTTPException(400, "Nothing to update")
    data["updated_at"] = now_iso()
    res = await col_inventory.update_one({"id": iid}, {"$set": data})
    if res.matched_count == 0:
        raise HTTPException(404, "Item not found")
    return await col_inventory.find_one({"id": iid}, {"_id": 0})


@api.delete("/inventory/{iid}")
async def delete_inventory(iid: str, _=Depends(require_auth)):
    # Check references on invoice lines
    used = await col_lines.count_documents({"catalog_id": iid})
    if used > 0:
        raise HTTPException(400, "Cannot delete: catalog item is referenced by invoice lines")
    await col_inventory.delete_one({"id": iid})
    return {"ok": True}


# =============================================================================
# INVOICES — number generation, totals, lines, payments
# =============================================================================
async def _next_invoice_number(doc_type: str) -> str:
    field = "next_estimate_number" if doc_type == "estimate" else "next_invoice_number"
    prefix = "EST-" if doc_type == "estimate" else "INV-"
    s = await col_settings.find_one_and_update(
        {"_id": "shop"},
        {"$inc": {field: 1}, "$set": {"updated_at": now_iso()}},
    )
    n = (s or {}).get(field, 1001)
    return f"{prefix}{n}"


async def _recalc_invoice_totals(invoice_id: str) -> dict:
    """Sum invoice_lines + apply tax + subtract discount + apply payments. Persist."""
    inv = await col_invoices.find_one({"id": invoice_id})
    if not inv:
        raise HTTPException(404, "Invoice not found")
    lines = await col_lines.find({"invoice_id": invoice_id}).to_list(length=None)
    taxable = 0.0
    nontax = 0.0
    for ln in lines:
        line_total = float(ln.get("quantity", 0)) * float(ln.get("unit_price", 0))
        await col_lines.update_one({"id": ln["id"]}, {"$set": {"total": round2(line_total)}})
        if ln.get("taxable", True):
            taxable += line_total
        else:
            nontax += line_total
    subtotal = round2(taxable + nontax)
    discount = float(inv.get("discount", 0) or 0)
    tax_rate = float(inv.get("tax_rate", 0.13) or 0)
    taxable_after_discount = max(0.0, taxable - discount)
    tax_amount = round2(taxable_after_discount * tax_rate)
    total = round2(subtotal - discount + tax_amount)
    # Payments (posted only, excluding void)
    paid_agg = await col_payments.aggregate([
        {"$match": {"invoice_id": invoice_id, "status": "posted"}},
        {"$group": {"_id": None, "amount_paid": {"$sum": "$amount"}}},
    ]).to_list(1)
    amount_paid = round2((paid_agg[0]["amount_paid"] if paid_agg else 0.0))
    balance = round2(total - amount_paid)
    update = {
        "subtotal": subtotal,
        "tax_amount": tax_amount,
        "total": total,
        "amount_paid": amount_paid,
        "balance": balance,
        "updated_at": now_iso(),
    }
    # auto-status (only if not void / draft override)
    if inv.get("status") not in ("void",):
        if total <= 0.005:
            update["status"] = "draft"
        elif balance <= 0.005:
            update["status"] = "completed"
        else:
            update["status"] = "open"
    await col_invoices.update_one({"id": invoice_id}, {"$set": update})
    return update


@api.get("/invoices/period-summary")
async def period_summary(issued_from: str, issued_to: str, _=Depends(require_auth)):
    if not (re.fullmatch(r"\d{4}-\d{2}-\d{2}", issued_from) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", issued_to)):
        raise HTTPException(400, "Use YYYY-MM-DD")
    if issued_from > issued_to:
        raise HTTPException(400, "issued_from must be <= issued_to")
    # Note: issued_at stored as ISO; lexical compare on first 10 chars works
    pipeline = [
        {"$match": {
            "document_type": "invoice",
            "status": {"$ne": "void"},
            "issued_at": {"$gte": issued_from, "$lt": issued_to + "T99:99:99"},
        }},
        {"$group": {
            "_id": None,
            "invoice_count": {"$sum": 1},
            "revenue_total": {"$sum": "$total"},
            "subtotal_sum": {"$sum": "$subtotal"},
            "tax_sum": {"$sum": "$tax_amount"},
            "balance_in_period": {"$sum": "$balance"},
            "customers": {"$addToSet": "$customer_id"},
            "vehicles": {"$addToSet": "$vehicle_id"},
        }},
    ]
    agg = await col_invoices.aggregate(pipeline).to_list(1)
    a = agg[0] if agg else {}
    # outstanding (all-time)
    out_agg = await col_invoices.aggregate([
        {"$match": {"document_type": "invoice", "status": {"$ne": "void"}, "balance": {"$gt": 0.005}}},
        {"$group": {"_id": None, "s": {"$sum": "$balance"}}},
    ]).to_list(1)
    # payments by method
    pay_agg = await col_payments.aggregate([
        {"$match": {"status": "posted", "paid_at": {"$gte": issued_from, "$lt": issued_to + "T99:99:99"}}},
        {"$group": {"_id": "$method", "amount": {"$sum": "$amount"}}},
    ]).to_list(None)
    cash = card = other = adjustments = 0.0
    for p in pay_agg:
        m = (p["_id"] or "").lower()
        amt = round2(p["amount"])
        if m == "adjustment":
            adjustments += amt
        elif m == "cash":
            cash += amt
        elif m in ("credit", "debit"):
            card += amt
        else:
            other += amt
    return {
        "issued_from": issued_from,
        "issued_to": issued_to,
        "invoice_count": int(a.get("invoice_count", 0) or 0),
        "revenue_total": round2(a.get("revenue_total", 0)),
        "subtotal_sum": round2(a.get("subtotal_sum", 0)),
        "tax_sum": round2(a.get("tax_sum", 0)),
        "customer_count": len(a.get("customers", []) or []),
        "vehicle_count": len(a.get("vehicles", []) or []),
        "outstanding_balance": round2(out_agg[0]["s"] if out_agg else 0),
        "cash_total": round2(cash),
        "card_total": round2(card),
        "other_payments": round2(other),
        "adjustments_total": round2(adjustments),
    }


@api.get("/invoices")
async def list_invoices(
    search: str = "",
    status_: str = Query(default="all", alias="status"),
    document_type: str = "invoice",
    limit: int = Query(default=150, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    _=Depends(require_auth),
):
    q: dict[str, Any] = {"document_type": document_type}
    if status_ and status_ != "all":
        if status_ == "open":
            q["status"] = "open"
            q["balance"] = {"$gt": 0.005}
        elif status_ == "completed":
            q["status"] = "completed"
        elif status_ in ("draft", "void"):
            q["status"] = status_
    if search:
        q["$or"] = [
            {"invoice_number": _search_regex(search)},
        ]
        # Match customer name via lookup
        cust_ids = await col_customers.distinct("id", {"name": _search_regex(search)})
        if cust_ids:
            q["$or"].append({"customer_id": {"$in": cust_ids}})

    total = await col_invoices.count_documents(q)
    items = await col_invoices.find(q, {"_id": 0}).sort("issued_at", -1).skip(offset).limit(limit).to_list(limit)
    # Attach customer + vehicle labels
    if items:
        cids = list({i["customer_id"] for i in items})
        vids = list({i["vehicle_id"] for i in items})
        custs = await col_customers.find({"id": {"$in": cids}}, {"_id": 0, "id": 1, "name": 1}).to_list(None)
        vehs = await col_vehicles.find({"id": {"$in": vids}}, {"_id": 0, "id": 1, "year": 1, "make": 1, "model": 1, "plate": 1}).to_list(None)
        cmap = {c["id"]: c["name"] for c in custs}
        vmap = {v["id"]: v for v in vehs}
        for it in items:
            it["customer_name"] = cmap.get(it["customer_id"], "")
            v = vmap.get(it["vehicle_id"], {})
            it["vehicle_label"] = " ".join(str(x) for x in [v.get("year") or "", v.get("make", ""), v.get("model", "")] if x).strip()
            it["vehicle_plate"] = v.get("plate", "")
    # status counts
    cnt_pipeline = [
        {"$match": {"document_type": document_type}},
        {"$group": {"_id": "$status", "n": {"$sum": 1}}},
    ]
    counts = {c["_id"]: c["n"] for c in await col_invoices.aggregate(cnt_pipeline).to_list(None)}
    bal_agg = await col_invoices.aggregate([
        {"$match": q},
        {"$group": {"_id": None, "s": {"$sum": "$balance"}}},
    ]).to_list(1)
    return {
        "items": items,
        "total": total,
        "limit": limit,
        "offset": offset,
        "status_counts": counts,
        "balance_sum": round2(bal_agg[0]["s"] if bal_agg else 0),
    }


@api.get("/invoices/{iid}")
async def get_invoice(iid: str, _=Depends(require_auth)):
    inv = await col_invoices.find_one({"id": iid}, {"_id": 0})
    if not inv:
        raise HTTPException(404, "Invoice not found")
    customer = await col_customers.find_one({"id": inv["customer_id"]}, {"_id": 0})
    vehicle = await col_vehicles.find_one({"id": inv["vehicle_id"]}, {"_id": 0})
    lines = await col_lines.find({"invoice_id": iid}, {"_id": 0}).sort("position", 1).to_list(None)
    payments = await col_payments.find({"invoice_id": iid}, {"_id": 0}).sort("paid_at", -1).to_list(None)
    return {**inv, "customer": customer, "vehicle": vehicle, "lines": lines, "payments": payments}


@api.post("/invoices", status_code=201)
async def create_invoice(body: InvoiceCreate, _=Depends(require_auth)):
    if not await col_customers.find_one({"id": body.customer_id}, {"id": 1}):
        raise HTTPException(400, "Customer not found")
    if not await col_vehicles.find_one({"id": body.vehicle_id}, {"id": 1}):
        raise HTTPException(400, "Vehicle not found")
    settings_doc = await get_settings_doc()
    tax = body.tax_rate if body.tax_rate is not None else float(settings_doc.get("default_tax_rate", 0.13))
    num = await _next_invoice_number(body.document_type)
    inv = Invoice(
        invoice_number=num,
        customer_id=body.customer_id,
        vehicle_id=body.vehicle_id,
        document_type=body.document_type,
        status="draft",
        odometer=body.odometer,
        notes=body.notes,
        internal_notes=body.internal_notes,
        recommendation=body.recommendation,
        vehicle_problem=body.vehicle_problem,
        tax_rate=tax,
        tech_number=body.tech_number,
        supplier_initial=body.supplier_initial,
        supplier_invoice_number=body.supplier_invoice_number,
    )
    await col_invoices.insert_one(inv.model_dump())
    return inv.model_dump()


@api.patch("/invoices/{iid}")
async def patch_invoice(iid: str, body: InvoiceUpdate, _=Depends(require_auth)):
    inv = await col_invoices.find_one({"id": iid})
    if not inv:
        raise HTTPException(404, "Invoice not found")
    if inv.get("status") == "void" and body.status != "open":
        raise HTTPException(400, "Restore the invoice before editing")
    data = {k: v for k, v in body.model_dump().items() if v is not None}
    if data:
        data["updated_at"] = now_iso()
        await col_invoices.update_one({"id": iid}, {"$set": data})
    await _recalc_invoice_totals(iid)
    return await col_invoices.find_one({"id": iid}, {"_id": 0})


@api.delete("/invoices/{iid}")
async def delete_invoice(iid: str, _=Depends(require_auth)):
    # Soft "void" rather than delete (preserves history). Only when no payments posted.
    paid = await col_payments.count_documents({"invoice_id": iid, "status": "posted"})
    if paid > 0:
        raise HTTPException(400, "Cannot void invoice with posted payments — void payments first")
    await col_invoices.update_one({"id": iid}, {"$set": {"status": "void", "updated_at": now_iso()}})
    return {"ok": True}


# Lines
@api.post("/invoices/{iid}/lines", status_code=201)
async def add_line(iid: str, body: InvoiceLineCreate, _=Depends(require_auth)):
    inv = await col_invoices.find_one({"id": iid}, {"id": 1, "status": 1})
    if not inv:
        raise HTTPException(404, "Invoice not found")
    if inv.get("status") == "void":
        raise HTTPException(400, "Cannot add lines to a void invoice")
    pos = body.position
    if pos is None:
        cnt = await col_lines.count_documents({"invoice_id": iid})
        pos = cnt
    line = InvoiceLine(
        invoice_id=iid,
        kind=body.kind,
        part_number=body.part_number,
        description=body.description,
        quantity=body.quantity,
        unit_price=body.unit_price,
        taxable=body.taxable,
        position=pos,
        warranty_label=body.warranty_label,
    )
    line.total = round2(line.quantity * line.unit_price)
    await col_lines.insert_one(line.model_dump())
    # bump catalog usage if matching
    if body.description.strip():
        existing = await col_inventory.find_one({
            "kind": body.kind,
            "description": body.description.strip(),
            "part_number": (body.part_number or "").strip(),
        })
        if existing:
            await col_inventory.update_one({"id": existing["id"]}, {"$inc": {"use_count": 1}, "$set": {"updated_at": now_iso()}})
            await col_lines.update_one({"id": line.id}, {"$set": {"catalog_id": existing["id"]}})
    await _recalc_invoice_totals(iid)
    return await col_invoices.find_one({"id": iid}, {"_id": 0})


@api.patch("/invoices/{iid}/lines/{lid}")
async def update_line(iid: str, lid: str, body: InvoiceLineUpdate, _=Depends(require_auth)):
    data = {k: v for k, v in body.model_dump().items() if v is not None}
    if not data:
        raise HTTPException(400, "Nothing to update")
    res = await col_lines.update_one({"id": lid, "invoice_id": iid}, {"$set": data})
    if res.matched_count == 0:
        raise HTTPException(404, "Line not found")
    await _recalc_invoice_totals(iid)
    return await col_invoices.find_one({"id": iid}, {"_id": 0})


@api.delete("/invoices/{iid}/lines/{lid}")
async def delete_line(iid: str, lid: str, _=Depends(require_auth)):
    await col_lines.delete_one({"id": lid, "invoice_id": iid})
    await _recalc_invoice_totals(iid)
    return await col_invoices.find_one({"id": iid}, {"_id": 0})


# Payments
@api.post("/invoices/{iid}/payments", status_code=201)
async def add_payment(iid: str, body: PaymentCreate, _=Depends(require_auth)):
    inv = await col_invoices.find_one({"id": iid}, {"id": 1, "status": 1, "balance": 1, "total": 1})
    if not inv:
        raise HTTPException(404, "Invoice not found")
    if inv.get("status") == "void":
        raise HTTPException(400, "Cannot pay a void invoice")
    pay = Payment(
        invoice_id=iid,
        amount=round2(body.amount),
        method=body.method,
        reference=body.reference,
        notes=body.notes,
        paid_at=body.paid_at or now_iso(),
    )
    await col_payments.insert_one(pay.model_dump())
    await _recalc_invoice_totals(iid)
    return pay.model_dump()


@api.delete("/payments/{pid}")
async def void_payment(pid: str, _=Depends(require_auth)):
    p = await col_payments.find_one({"id": pid})
    if not p:
        raise HTTPException(404, "Payment not found")
    await col_payments.update_one({"id": pid}, {"$set": {"status": "void"}})
    await _recalc_invoice_totals(p["invoice_id"])
    return {"ok": True}


# =============================================================================
# DASHBOARD (front desk)
# =============================================================================
@api.get("/dashboard")
async def dashboard(_=Depends(require_auth)):
    today_iso = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    month_start = datetime.now(timezone.utc).strftime("%Y-%m-01")
    # Today's revenue / counts
    today_agg = await col_invoices.aggregate([
        {"$match": {"document_type": "invoice", "status": {"$ne": "void"}, "issued_at": {"$gte": today_iso, "$lt": today_iso + "T99:99:99"}}},
        {"$group": {"_id": None, "n": {"$sum": 1}, "rev": {"$sum": "$total"}}},
    ]).to_list(1)
    month_agg = await col_invoices.aggregate([
        {"$match": {"document_type": "invoice", "status": {"$ne": "void"}, "issued_at": {"$gte": month_start}}},
        {"$group": {"_id": None, "n": {"$sum": 1}, "rev": {"$sum": "$total"}}},
    ]).to_list(1)
    open_agg = await col_invoices.aggregate([
        {"$match": {"document_type": "invoice", "status": {"$ne": "void"}, "balance": {"$gt": 0.005}}},
        {"$group": {"_id": None, "n": {"$sum": 1}, "bal": {"$sum": "$balance"}}},
    ]).to_list(1)
    # In-shop = open ledger invoices today
    in_shop = await col_invoices.count_documents({
        "document_type": "invoice",
        "status": "open",
        "issued_at": {"$gte": today_iso, "$lt": today_iso + "T99:99:99"},
    })
    customer_total = await col_customers.count_documents({"status": "active"})
    vehicle_total = await col_vehicles.count_documents({"status": "active"})
    recent = await col_invoices.find(
        {"document_type": "invoice"}, {"_id": 0}
    ).sort("issued_at", -1).limit(8).to_list(8)
    # Decorate recent
    if recent:
        cids = [r["customer_id"] for r in recent]
        custs = await col_customers.find({"id": {"$in": cids}}, {"_id": 0, "id": 1, "name": 1}).to_list(None)
        cmap = {c["id"]: c["name"] for c in custs}
        for r in recent:
            r["customer_name"] = cmap.get(r["customer_id"], "")
    # Open advisories count
    advisories_open = await col_advisories.count_documents({"status": "open"})
    return {
        "today": {
            "invoice_count": (today_agg[0]["n"] if today_agg else 0),
            "revenue": round2(today_agg[0]["rev"] if today_agg else 0),
        },
        "month": {
            "invoice_count": (month_agg[0]["n"] if month_agg else 0),
            "revenue": round2(month_agg[0]["rev"] if month_agg else 0),
        },
        "open_invoices": {
            "count": (open_agg[0]["n"] if open_agg else 0),
            "balance": round2(open_agg[0]["bal"] if open_agg else 0),
        },
        "in_shop_count": in_shop,
        "customer_total": customer_total,
        "vehicle_total": vehicle_total,
        "advisories_open": advisories_open,
        "recent_invoices": recent,
    }


@api.get("/reports/revenue-series")
async def revenue_series(
    issued_from: str,
    issued_to: str,
    group_by: Literal["day", "week", "month"] = "day",
    _=Depends(require_auth),
):
    if not (re.fullmatch(r"\d{4}-\d{2}-\d{2}", issued_from) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", issued_to)):
        raise HTTPException(400, "Use YYYY-MM-DD")
    docs = await col_invoices.find(
        {"document_type": "invoice", "status": {"$ne": "void"},
         "issued_at": {"$gte": issued_from, "$lt": issued_to + "T99:99:99"}},
        {"_id": 0, "issued_at": 1, "total": 1, "subtotal": 1, "tax_amount": 1},
    ).to_list(None)
    buckets: dict[str, dict] = {}
    for d in docs:
        key = d["issued_at"][:10]
        if group_by == "month":
            key = key[:7]
        b = buckets.setdefault(key, {"bucket": key, "revenue": 0.0, "tax": 0.0, "count": 0})
        b["revenue"] += float(d.get("total", 0) or 0)
        b["tax"] += float(d.get("tax_amount", 0) or 0)
        b["count"] += 1
    series = sorted(buckets.values(), key=lambda x: x["bucket"])
    for b in series:
        b["revenue"] = round2(b["revenue"])
        b["tax"] = round2(b["tax"])
    return {"series": series, "group_by": group_by, "issued_from": issued_from, "issued_to": issued_to}


@api.get("/reports/top-customers")
async def top_customers(
    issued_from: str,
    issued_to: str,
    limit: int = 10,
    _=Depends(require_auth),
):
    pipeline = [
        {"$match": {"document_type": "invoice", "status": {"$ne": "void"},
                    "issued_at": {"$gte": issued_from, "$lt": issued_to + "T99:99:99"}}},
        {"$group": {"_id": "$customer_id", "revenue": {"$sum": "$total"}, "invoices": {"$sum": 1}}},
        {"$sort": {"revenue": -1}},
        {"$limit": limit},
    ]
    rows = await col_invoices.aggregate(pipeline).to_list(limit)
    cids = [r["_id"] for r in rows]
    custs = await col_customers.find({"id": {"$in": cids}}, {"_id": 0, "id": 1, "name": 1}).to_list(None)
    cmap = {c["id"]: c["name"] for c in custs}
    return [{"customer_id": r["_id"], "name": cmap.get(r["_id"], "Unknown"),
             "revenue": round2(r["revenue"]), "invoices": r["invoices"]} for r in rows]


# =============================================================================
# AI — Repair notes & Predictive maintenance (streaming SSE)
# =============================================================================
async def _llm_chat(system: str, user_text: str) -> AsyncGenerator[str, None]:
    """Yield text deltas as SSE-formatted strings."""
    chat = (
        LlmChat(
            api_key=EMERGENT_LLM_KEY,
            session_id=new_id(),
            system_message=system,
        )
        .with_model("anthropic", "claude-sonnet-4-6")
    )
    async for ev in chat.stream_message(UserMessage(text=user_text)):
        if isinstance(ev, TextDelta):
            content = (ev.content or "").replace("\r", "")
            yield f"data: {content}\n\n"
        elif isinstance(ev, StreamDone):
            yield "event: done\ndata: [DONE]\n\n"
            return


@api.post("/ai/repair-notes")
async def ai_repair_notes(body: AIRepairNotesBody, _=Depends(require_auth)):
    if not EMERGENT_LLM_KEY:
        raise HTTPException(503, "AI is not configured")
    if not body.vehicle_problem.strip():
        raise HTTPException(400, "Describe the vehicle problem first")
    style_map = {
        "customer": "Write a clear, friendly customer-facing repair summary. No jargon. Confident tone. 3–5 short sentences.",
        "technical": "Write a precise technical work-order note for the shop file. Include likely root cause, diagnostic steps performed, parts/labor likely involved. Bullet points OK. ~120 words.",
        "brief": "Write a one-paragraph (≤60 words) crisp invoice note explaining what was done.",
    }
    system = (
        "You are a senior Canadian auto-shop service writer assisting a mechanic. "
        "Write factual, clear repair notes only. Never invent specific part numbers, prices, or warranties. "
        f"{style_map[body.style]}"
    )
    veh = body.vehicle_label or "the vehicle"
    odo = f" ({body.odometer:,} km)" if body.odometer else ""
    user_text = f"Vehicle: {veh}{odo}\nReported problem: {body.vehicle_problem}\n\nWrite the note."

    async def gen():
        async for chunk in _llm_chat(system, user_text):
            yield chunk
    return StreamingResponse(gen(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@api.post("/ai/predictive")
async def ai_predictive(body: AIPredictiveBody, _=Depends(require_auth)):
    if not EMERGENT_LLM_KEY:
        raise HTTPException(503, "AI is not configured")
    veh = await col_vehicles.find_one({"id": body.vehicle_id}, {"_id": 0})
    if not veh:
        raise HTTPException(404, "Vehicle not found")
    # Pull last 10 invoice lines (descriptions) for context
    inv_ids = [i["id"] for i in await col_invoices.find(
        {"vehicle_id": body.vehicle_id, "document_type": "invoice", "status": {"$ne": "void"}},
        {"_id": 0, "id": 1, "issued_at": 1},
    ).sort("issued_at", -1).limit(10).to_list(10)]
    history_lines = []
    if inv_ids:
        lines = await col_lines.find({"invoice_id": {"$in": inv_ids}}, {"_id": 0, "description": 1, "kind": 1}).limit(40).to_list(40)
        history_lines = [f"- ({ln['kind']}) {ln['description']}" for ln in lines]
    label = " ".join(str(x) for x in [veh.get("year") or "", veh.get("make", ""), veh.get("model", ""), veh.get("trim", "")] if x).strip()
    odo = veh.get("odometer")
    system = (
        "You are a master automotive technician advising a Canadian repair shop. "
        "Based on the vehicle and prior service history, list realistic predictive maintenance items the customer should consider in the next 5,000–15,000 km. "
        "Be specific to make/model where useful. "
        "Output STRICTLY as a JSON object on a single line, no markdown fences, no preface, of the form: "
        '{"items":[{"title":"...","reason":"...","urgency":"low|medium|high","timeframe":"..."}, ...]}'
    )
    user_text = (
        f"Vehicle: {label}\n"
        f"Current odometer: {odo or 'unknown'} km\n"
        f"Recent service history:\n" + ("\n".join(history_lines) if history_lines else "  (no history on file)")
        + "\n\nReturn 4–6 items."
    )

    # Non-stream — small structured output is easier as a single shot
    chat = (
        LlmChat(api_key=EMERGENT_LLM_KEY, session_id=new_id(), system_message=system)
        .with_model("anthropic", "claude-sonnet-4-6")
    )
    full = ""
    async for ev in chat.stream_message(UserMessage(text=user_text)):
        if isinstance(ev, TextDelta):
            full += ev.content or ""
        elif isinstance(ev, StreamDone):
            break
    # Find JSON in response
    m = re.search(r"\{.*\}", full, re.S)
    import json as _json
    if m:
        try:
            parsed = _json.loads(m.group(0))
            items = parsed.get("items") or []
            return {"items": items, "vehicle_label": label, "odometer": odo}
        except Exception:
            pass
    return {"items": [], "vehicle_label": label, "odometer": odo, "raw": full[:500]}


# =============================================================================
# Mount
# =============================================================================
app.include_router(api)


@app.on_event("shutdown")
async def _shutdown():
    client.close()
