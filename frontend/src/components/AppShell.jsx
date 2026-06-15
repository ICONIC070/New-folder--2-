/** AppShell — left sidebar nav + topbar with command palette */
import React, { useEffect, useState, useCallback } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import {
  Gauge,
  UsersThree,
  Car,
  Receipt,
  Cube,
  ChartLineUp,
  GearSix,
  MagnifyingGlass,
  Command,
  Lock,
  Plus,
} from "@phosphor-icons/react";
import { TID } from "@/constants/testIds";
import { api, sessionFlag } from "@/lib/api";
import CommandPalette from "@/components/CommandPalette";

const NAV = [
  { to: "/front-desk", label: "Front desk", icon: Gauge, kbd: "G D", testid: TID.shell.navFrontDesk },
  { to: "/customers", label: "Customers", icon: UsersThree, kbd: "G C", testid: TID.shell.navCustomers },
  { to: "/vehicles", label: "Vehicles", icon: Car, kbd: "G V", testid: TID.shell.navVehicles },
  { to: "/invoices", label: "Invoices", icon: Receipt, kbd: "G I", testid: TID.shell.navInvoices },
  { to: "/inventory", label: "Inventory", icon: Cube, kbd: "G N", testid: TID.shell.navInventory },
  { to: "/reports", label: "Reports", icon: ChartLineUp, kbd: "G R", testid: TID.shell.navReports },
  { to: "/settings", label: "Settings", icon: GearSix, kbd: "G S", testid: TID.shell.navSettings },
];

export default function AppShell({ children }) {
  const location = useLocation();
  const nav = useNavigate();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shopName, setShopName] = useState("Director");

  useEffect(() => {
    api.discover().then((d) => setShopName(d.shop_name || "Director")).catch(() => {});
  }, []);

  // global shortcuts
  useEffect(() => {
    const handler = (e) => {
      const tag = (e.target?.tagName || "").toLowerCase();
      const inField =
        tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen(true);
        return;
      }
      // G + X navigation when not typing
      if (!inField && e.key.toLowerCase() === "g") {
        const onNext = (ev) => {
          const k = ev.key.toLowerCase();
          if (k === "d") nav("/front-desk");
          else if (k === "c") nav("/customers");
          else if (k === "v") nav("/vehicles");
          else if (k === "i") nav("/invoices");
          else if (k === "n") nav("/inventory");
          else if (k === "r") nav("/reports");
          else if (k === "s") nav("/settings");
          window.removeEventListener("keydown", onNext, true);
        };
        window.addEventListener("keydown", onNext, true);
        setTimeout(() => window.removeEventListener("keydown", onNext, true), 900);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [nav]);

  const lock = useCallback(async () => {
    try {
      await api.logout();
    } catch (e) {
      // Even if the server call fails, clear local session
      sessionFlag.clear();
    }
    window.location.href = "/unlock";
  }, []);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-background text-foreground">
      {/* Sidebar */}
      <aside
        data-testid={TID.shell.sidebar}
        className="flex h-full w-[240px] shrink-0 flex-col border-r border-border bg-card"
      >
        <div className="flex items-center gap-3 border-b border-border px-4 py-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-sm bg-primary text-primary-foreground">
            <span className="font-heading text-base font-black leading-none">D</span>
          </div>
          <div className="flex flex-col leading-tight">
            <span className="font-heading text-sm font-bold uppercase tracking-wider">{shopName}</span>
            <span className="font-mono text-[9px] uppercase tracking-widest text-muted-foreground">
              auto shop OS
            </span>
          </div>
        </div>

        <button
          type="button"
          data-testid={TID.shell.commandPaletteTrigger}
          onClick={() => setPaletteOpen(true)}
          className="m-3 flex items-center gap-2 rounded-sm border border-border bg-secondary/60 px-3 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-secondary"
        >
          <MagnifyingGlass size={16} weight="bold" />
          <span className="flex-1 truncate">Search anything…</span>
          <kbd className="kbd">⌘K</kbd>
        </button>

        <nav className="flex-1 space-y-0.5 px-2 py-1">
          {NAV.map((n) => {
            const active =
              location.pathname === n.to ||
              (n.to !== "/front-desk" && location.pathname.startsWith(n.to));
            const Icon = n.icon;
            return (
              <Link
                key={n.to}
                to={n.to}
                data-testid={n.testid}
                data-active={active}
                className="nav-link"
              >
                <span className="nav-bar" />
                <Icon size={18} weight={active ? "fill" : "regular"} />
                <span className="flex-1">{n.label}</span>
                <span className="font-mono text-[9px] uppercase tracking-widest text-muted-foreground/60">
                  {n.kbd}
                </span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border p-3">
          <Link
            to="/invoices/new"
            data-testid={TID.shell.newInvoice}
            className="flex w-full items-center justify-center gap-2 rounded-sm border border-primary/60 bg-primary/10 px-3 py-2 text-sm font-semibold text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
          >
            <Plus size={16} weight="bold" /> New invoice
            <kbd className="kbd ml-1 border-primary/40 bg-primary/10 text-primary">N</kbd>
          </Link>
          <button
            type="button"
            onClick={lock}
            data-testid={TID.shell.lockButton}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-sm border border-border px-3 py-1.5 text-xs uppercase tracking-widest text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <Lock size={12} weight="bold" /> Lock
          </button>
        </div>
      </aside>

      <main className="relative flex flex-1 flex-col overflow-hidden">
        {children}
      </main>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}
