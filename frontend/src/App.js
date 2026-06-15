/** Director — App entry */
import React, { useEffect, useState } from "react";
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from "react-router-dom";
import { Toaster } from "sonner";
import { api, sessionFlag } from "@/lib/api";
import AppShell from "@/components/AppShell";
import UnlockPage from "@/pages/UnlockPage";
import FrontDeskPage from "@/pages/FrontDeskPage";
import CustomersPage from "@/pages/CustomersPage";
import CustomerDetailPage from "@/pages/CustomerDetailPage";
import VehiclesPage from "@/pages/VehiclesPage";
import VehicleDetailPage from "@/pages/VehicleDetailPage";
import InvoicesPage from "@/pages/InvoicesPage";
import InvoiceEditorPage from "@/pages/InvoiceEditorPage";
import InventoryPage from "@/pages/InventoryPage";
import ReportsPage from "@/pages/ReportsPage";
import SettingsPage from "@/pages/SettingsPage";

function Protected({ children }) {
  const [authed, setAuthed] = useState(undefined);
  const nav = useNavigate();
  const loc = useLocation();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const state = await api.state().catch(() => ({ passcode_set: true }));
      const flagged = sessionFlag.isSet();
      // First-run: no passcode set → send to /unlock for onboarding
      if (!state.passcode_set && !flagged) {
        if (!cancelled) {
          nav("/unlock", { replace: true, state: { from: loc.pathname } });
        }
        return;
      }
      // Passcode set but no local session marker → also unlock
      if (state.passcode_set && !flagged) {
        if (!cancelled) nav("/unlock", { replace: true, state: { from: loc.pathname } });
        return;
      }
      if (!cancelled) setAuthed(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [nav, loc.pathname]);

  if (authed === undefined) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground pulse-bar">
          loading director...
        </div>
      </div>
    );
  }
  return children;
}

function Shell() {
  return (
    <Protected>
      <AppShell>
        <Routes>
          <Route path="/" element={<FrontDeskPage />} />
          <Route path="/front-desk" element={<FrontDeskPage />} />
          <Route path="/customers" element={<CustomersPage />} />
          <Route path="/customers/:id" element={<CustomerDetailPage />} />
          <Route path="/vehicles" element={<VehiclesPage />} />
          <Route path="/vehicles/:id" element={<VehicleDetailPage />} />
          <Route path="/invoices" element={<InvoicesPage />} />
          <Route path="/invoices/:id" element={<InvoiceEditorPage />} />
          <Route path="/inventory" element={<InventoryPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/front-desk" replace />} />
        </Routes>
      </AppShell>
    </Protected>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Toaster
        theme="dark"
        position="bottom-right"
        toastOptions={{
          style: {
            background: "hsl(0 0% 6.7%)",
            border: "1px solid hsl(240 4% 16%)",
            color: "white",
            borderRadius: 2,
            fontFamily: "Manrope",
          },
        }}
      />
      <Routes>
        <Route path="/unlock" element={<UnlockPage />} />
        <Route path="/*" element={<Shell />} />
      </Routes>
    </BrowserRouter>
  );
}
