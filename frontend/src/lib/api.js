/** Director — central API client.
 *
 * Auth model: httpOnly cookie `director_token` set by the backend on
 * /auth/login or /auth/set-passcode. The cookie travels automatically
 * on same-origin requests with `withCredentials: true`. Frontend keeps
 * a non-sensitive "authed" flag in localStorage only so the router knows
 * if a session likely exists, avoiding an extra network round-trip on
 * every navigation.
 */
import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;

const FLAG_KEY = "director.authed";

export const sessionFlag = {
  isSet: () => localStorage.getItem(FLAG_KEY) === "1",
  set: () => localStorage.setItem(FLAG_KEY, "1"),
  clear: () => localStorage.removeItem(FLAG_KEY),
};

// Back-compat shim — older callers used tokenStore; map to the flag.
export const tokenStore = {
  get: () => (sessionFlag.isSet() ? "session" : ""),
  set: (_t) => sessionFlag.set(),
  clear: () => sessionFlag.clear(),
};

const client = axios.create({
  baseURL: API,
  withCredentials: true, // send/receive the httpOnly session cookie
});

client.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err?.response?.status === 401) {
      const url = err?.config?.url || "";
      if (!url.includes("/auth/login") && !url.includes("/auth/set-passcode")) {
        sessionFlag.clear();
        if (window.location.pathname !== "/unlock") {
          window.location.href = "/unlock";
        }
      }
    }
    return Promise.reject(err);
  },
);

export const api = {
  // Auth
  state: () => client.get("/auth/state").then((r) => r.data),
  login: (passcode) =>
    client.post("/auth/login", { passcode }).then((r) => {
      sessionFlag.set();
      return r.data;
    }),
  setPasscode: (passcode) =>
    client.post("/auth/set-passcode", { passcode }).then((r) => {
      sessionFlag.set();
      return r.data;
    }),
  logout: () =>
    client.post("/auth/logout").then((r) => {
      sessionFlag.clear();
      return r.data;
    }),
  discover: () => client.get("/discover").then((r) => r.data),

  // Settings
  getSettings: () => client.get("/settings").then((r) => r.data),
  updateSettings: (patch) => client.patch("/settings", patch).then((r) => r.data),

  // Dashboard
  dashboard: () => client.get("/dashboard").then((r) => r.data),
  revenueSeries: (from, to, group = "day") =>
    client
      .get("/reports/revenue-series", { params: { issued_from: from, issued_to: to, group_by: group } })
      .then((r) => r.data),
  periodSummary: (from, to) =>
    client.get("/invoices/period-summary", { params: { issued_from: from, issued_to: to } }).then((r) => r.data),
  topCustomers: (from, to, limit = 10) =>
    client
      .get("/reports/top-customers", { params: { issued_from: from, issued_to: to, limit } })
      .then((r) => r.data),

  // Customers
  listCustomers: (params) => client.get("/customers", { params }).then((r) => r.data),
  getCustomer: (id) => client.get(`/customers/${id}`).then((r) => r.data),
  createCustomer: (data) => client.post("/customers", data).then((r) => r.data),
  updateCustomer: (id, data) => client.patch(`/customers/${id}`, data).then((r) => r.data),
  archiveCustomer: (id) => client.post(`/customers/${id}/archive`).then((r) => r.data),
  restoreCustomer: (id) => client.post(`/customers/${id}/restore`).then((r) => r.data),

  // Advisories
  createAdvisory: (customerId, body) =>
    client.post(`/customers/${customerId}/advisories`, body).then((r) => r.data),
  updateAdvisory: (id, body) => client.patch(`/advisories/${id}`, body).then((r) => r.data),
  deleteAdvisory: (id) => client.delete(`/advisories/${id}`).then((r) => r.data),

  // Vehicles
  listVehicles: (params) => client.get("/vehicles", { params }).then((r) => r.data),
  getVehicle: (id) => client.get(`/vehicles/${id}`).then((r) => r.data),
  createVehicle: (data) => client.post("/vehicles", data).then((r) => r.data),
  updateVehicle: (id, data) => client.patch(`/vehicles/${id}`, data).then((r) => r.data),
  decodeVin: (vin) => client.get("/vin/decode", { params: { vin } }).then((r) => r.data),

  // Inventory
  listInventory: (params) => client.get("/inventory", { params }).then((r) => r.data),
  createInventory: (data) => client.post("/inventory", data).then((r) => r.data),
  updateInventory: (id, data) => client.patch(`/inventory/${id}`, data).then((r) => r.data),
  deleteInventory: (id) => client.delete(`/inventory/${id}`).then((r) => r.data),

  // Invoices
  listInvoices: (params) => client.get("/invoices", { params }).then((r) => r.data),
  getInvoice: (id) => client.get(`/invoices/${id}`).then((r) => r.data),
  createInvoice: (data) => client.post("/invoices", data).then((r) => r.data),
  updateInvoice: (id, data) => client.patch(`/invoices/${id}`, data).then((r) => r.data),
  voidInvoice: (id) => client.delete(`/invoices/${id}`).then((r) => r.data),
  addLine: (id, data) => client.post(`/invoices/${id}/lines`, data).then((r) => r.data),
  updateLine: (id, lineId, data) =>
    client.patch(`/invoices/${id}/lines/${lineId}`, data).then((r) => r.data),
  deleteLine: (id, lineId) => client.delete(`/invoices/${id}/lines/${lineId}`).then((r) => r.data),
  addPayment: (id, data) => client.post(`/invoices/${id}/payments`, data).then((r) => r.data),
  voidPayment: (id) => client.delete(`/payments/${id}`).then((r) => r.data),

  // AI streaming — fetch is used directly so we can read the SSE stream
  aiRepairNotes: async (body, onDelta) => {
    const res = await fetch(`${API}/ai/repair-notes`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok || !res.body) throw new Error(`AI request failed (${res.status})`);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let full = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split("\n\n");
      buffer = parts.pop() || "";
      for (const part of parts) {
        if (!part.trim()) continue;
        if (part.startsWith("event: done")) return full;
        const dataLines = part
          .split("\n")
          .filter((l) => l.startsWith("data: "))
          .map((l) => l.slice(6));
        const chunk = dataLines.join("\n");
        if (chunk === "[DONE]") return full;
        full += chunk;
        onDelta?.(chunk, full);
      }
    }
    return full;
  },
  aiPredictive: (vehicle_id) => client.post("/ai/predictive", { vehicle_id }).then((r) => r.data),
};

// formatters
export const fmt = {
  money: (n) =>
    new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(Number(n || 0)),
  number: (n) => new Intl.NumberFormat("en-CA").format(Number(n || 0)),
  date: (iso) => {
    if (!iso) return "—";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "2-digit" });
  },
  dateTime: (iso) => {
    if (!iso) return "—";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" });
  },
  km: (n) => (n == null ? "—" : `${new Intl.NumberFormat("en-CA").format(n)} km`),
};

export default client;
