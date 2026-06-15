# Director — Auto Shop Operating System (PRD)

## Original Problem Statement
> "You are inheriting an existing Automotive Repair Shop Management System codebase. Your job is NOT to rebuild from scratch unless absolutely necessary. Transform the application into a highly optimized, enterprise-grade repair shop operating system… faster, cleaner, smarter, more scalable, easier to maintain, easier to use, future-proof."

## User-confirmed choices (Jan 2026)
- **Scope**: Full end-to-end modernization.
- **Stack**: MongoDB is acceptable (was SQLite/Electron). Rebuilt as **React + FastAPI + MongoDB**.
- **AI**: Add AI repair notes + predictive maintenance + VIN decoding.
- **Auth**: Light privacy — shop-passcode unlock (no multi-user RBAC).
- **Schema**: "Do what's best" — designer's discretion.

## Architecture (delivered)
- **Backend** (`/app/backend/server.py`): FastAPI + Motor (async MongoDB). All routes under `/api`. JWT bearer auth keyed by shop passcode (bcrypt-hashed in `shop_settings._id="shop"`).
- **Frontend** (`/app/frontend/src/`): React 19 + Tailwind + Phosphor icons + Recharts + cmdk command palette. Router-based pages. Dark **Industrial OS** theme (obsidian + amber), Chivo display / Manrope body / JetBrains Mono numeric.
- **Database**: MongoDB collections — `shop_settings`, `customers`, `vehicles`, `invoices`, `invoice_lines`, `payments`, `inventory_catalog`, `customer_advisories`, `vin_cache`. Indexed by name/phone/vin/plate/customer_id/issued_at.

## Personas
- **Front desk** — books in cars, looks up customers, posts payments.
- **Technician** — opens invoice, adds parts/labor lines, uses AI to draft notes.
- **Owner** — runs HST & revenue reports, sets shop info & tax rate.

## What's been implemented (v3.0 — June 2026)
**Core business logic (parity with Director SQLite original)**
- Customers — CRUD + intelligent multi-field search + lifetime spend & open balance stats
- Vehicles — CRUD + NHTSA VIN decode (cached in Mongo) + customer linkage
- Invoices — invoice/estimate, auto-numbering (`INV-####`, `EST-####`), Canadian HST tax, discount, line items (part/labor/fee), per-line taxable flag, customer & internal notes, work-order code (tech/supplier/supplier-invoice)
- Payments — multi-method (cash/debit/credit/etransfer/check/other/adjustment), void supported, status auto-flip when balance hits 0
- Inventory catalog — kind, part #, price, taxable, warranty (months/km/label), usage counter
- Customer advisories — internal staff reminders, vehicle-linked, never printed
- Reports — period summary, revenue series (day/week/month), HST collected, top customers, cash mix

**UI/UX layer (modern, premium)**
- Industrial OS dark theme with amber accent
- Sidebar nav with G-prefix keyboard shortcuts (G D / G C / G V / G I / G N / G R / G S)
- ⌘K / Ctrl+K command palette with live customer/vehicle/invoice search
- Front-desk dashboard with KPI strip + recent activity
- Print-ready invoice view (`@media print` styles)
- Inline editable line items with auto-debounced saves & live totals
- Streaming AI repair-notes (SSE), 3 styles (customer / technical / brief)

**Phase-5 advanced features added**
- AI repair notes (Claude Sonnet via Emergent LLM key, streamed)
- AI predictive maintenance (per-vehicle, returns JSON urgency-tagged items)
- NHTSA VIN decode (cached)

**Phase-6 security & reliability (v3.1 — hardened Jun 15, 2026)**
- **HttpOnly cookie auth** — JWT session moved out of localStorage into a `Secure` / `HttpOnly` / `SameSite=Lax` cookie set on `/api/auth/login` & `/api/auth/set-passcode`. Backend `require_auth` accepts cookie OR `Authorization: Bearer` for SSE/fetch compatibility. New `POST /api/auth/logout` clears the cookie.
- Frontend localStorage now only carries a non-sensitive `director.authed` marker
- bcrypt passcode hash with 12 rounds (12-round work factor)
- All money math server-side (no client trust); soft-void over hard-delete

**Phase-7 code quality refactor (Jun 15, 2026)**
- Extracted 4 sub-components from CustomerDetailPage (was 340 → 170 LoC): `AdvisoriesPanel`, `CustomerVehiclesTable`, `CustomerInvoicesTable`, `VehicleQuickAddModal`
- Centralized status-pill logic in `/app/frontend/src/lib/status.js` (`getInvoiceTone`, `getUrgencyTone`, `getKindTone`) — eliminates nested ternaries across 5 pages
- Converted async data-loading patterns to `useCallback`+`useEffect([load])` across 6 pages
- Replaced array-index keys with stable composite keys
- `useMemo` for filter/join operations in `NewInvoiceModal`, `CommandPalette`, `CustomerInvoicesTable`
- Empty catch blocks → `console.error` + user `toast.error`
- Modal component now auto-closes on route change + Escape key
- Modal has `role="dialog"` / `aria-modal="true"`

## Test status
- Backend: 9/9 pytest backend tests PASS (`/app/backend/tests/test_director_backend.py`)
- Frontend: 100% of critical flows verified by Playwright (unlock, KPI, sidebar nav, command palette, customer create+detail, vehicle add+VIN, invoice editor with line items, AI streaming, payment posting, inventory CRUD, reports chart, settings persistence)

## Backlog / future
**P1 (next iteration)**
- Split `server.py` into router modules (auth/customers/vehicles/invoices/inventory/ai/reports)
- Inspection forms (digital walk-around with photos)
- Customer-facing invoice link (signed URL) with online payment
- CSV / Excel export for reports
- Service-history timeline view (visual)

**P2 (later)**
- Multi-tenant / multi-user with roles (Admin/Manager/Technician/Front-desk)
- SMS / email notifications to customers (Twilio / SendGrid)
- Time-tracking for technicians (productivity metrics)
- Stripe Connect for online payments

## File map
- Backend: `/app/backend/server.py`, `/app/backend/.env`
- Frontend: `/app/frontend/src/App.js`, `/app/frontend/src/lib/api.js`, `/app/frontend/src/pages/*.jsx`, `/app/frontend/src/components/{AppShell,CommandPalette,NewInvoiceModal,ui-bits}.jsx`, `/app/frontend/src/constants/testIds.js`
- Design tokens: `/app/design_guidelines.json`
- Credentials: `/app/memory/test_credentials.md`
