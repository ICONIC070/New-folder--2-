/** Command palette — Ctrl/Cmd+K */
import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Command } from "cmdk";
import {
  Gauge,
  UsersThree,
  Car,
  Receipt,
  Cube,
  ChartLineUp,
  GearSix,
  Plus,
  MagnifyingGlass,
} from "@phosphor-icons/react";
import { api } from "@/lib/api";
import { TID } from "@/constants/testIds";

const NAV_ITEMS = [
  { label: "Go to Front desk", path: "/front-desk", icon: Gauge },
  { label: "Go to Customers", path: "/customers", icon: UsersThree },
  { label: "Go to Vehicles", path: "/vehicles", icon: Car },
  { label: "Go to Invoices", path: "/invoices", icon: Receipt },
  { label: "Go to Inventory", path: "/inventory", icon: Cube },
  { label: "Go to Reports", path: "/reports", icon: ChartLineUp },
  { label: "Go to Settings", path: "/settings", icon: GearSix },
  { label: "New invoice", path: "/invoices/new", icon: Plus, action: "new-invoice" },
];

export default function CommandPalette({ open, onOpenChange }) {
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [results, setResults] = useState({ customers: [], invoices: [], vehicles: [] });
  const [loading, setLoading] = useState(false);

  // Reset on open/close
  useEffect(() => {
    if (open) {
      setQ("");
      setResults({ customers: [], invoices: [], vehicles: [] });
    }
  }, [open]);

  // Debounced search
  useEffect(() => {
    if (!open) return;
    if (!q.trim()) {
      setResults({ customers: [], invoices: [], vehicles: [] });
      return;
    }
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const [c, i, v] = await Promise.all([
          api.listCustomers({ search: q, limit: 6 }),
          api.listInvoices({ search: q, limit: 6 }),
          api.listVehicles({ search: q, limit: 6 }),
        ]);
        setResults({
          customers: c.items || [],
          invoices: i.items || [],
          vehicles: v.items || [],
        });
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [q, open]);

  const close = () => onOpenChange(false);
  const go = (path) => {
    onOpenChange(false);
    setTimeout(() => nav(path), 30);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 p-4 pt-[12vh] backdrop-blur-md">
      <div className="w-full max-w-xl overflow-hidden rounded-sm border border-border bg-card shadow-2xl">
        <Command
          data-testid={TID.shell.commandPalette}
          shouldFilter={false}
          className="flex flex-col"
        >
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <MagnifyingGlass size={16} weight="bold" className="text-muted-foreground" />
            <Command.Input
              data-testid={TID.shell.commandSearch}
              autoFocus
              value={q}
              onValueChange={setQ}
              placeholder="Search customers, vehicles, invoices, or jump to…"
              className="flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
              onKeyDown={(e) => {
                if (e.key === "Escape") close();
              }}
            />
            <kbd className="kbd">ESC</kbd>
          </div>

          <Command.List className="max-h-[60vh] overflow-y-auto p-2 text-sm">
            <Command.Empty className="px-3 py-6 text-center text-muted-foreground">
              {loading ? "Searching…" : q ? "Nothing found" : "Type to search"}
            </Command.Empty>

            <Command.Group heading="Navigate" className="mb-2">
              <div className="mb-1 mt-1 px-2 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                Navigate
              </div>
              {NAV_ITEMS.map((n) => {
                const Icon = n.icon;
                return (
                  <Command.Item
                    key={n.path}
                    onSelect={() => go(n.path)}
                    className="flex cursor-pointer items-center gap-2 rounded-sm px-3 py-2 text-sm aria-selected:bg-secondary"
                  >
                    <Icon size={16} className="text-muted-foreground" />
                    {n.label}
                  </Command.Item>
                );
              })}
            </Command.Group>

            {results.customers.length > 0 && (
              <Command.Group>
                <div className="mb-1 mt-2 px-2 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                  Customers
                </div>
                {results.customers.map((c) => (
                  <Command.Item
                    key={c.id}
                    value={`customer-${c.id}-${c.name}`}
                    onSelect={() => go(`/customers/${c.id}`)}
                    className="flex cursor-pointer items-center justify-between rounded-sm px-3 py-2 aria-selected:bg-secondary"
                  >
                    <div>
                      <div className="font-medium">{c.name}</div>
                      <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                        {c.phone || c.email || c.city}
                      </div>
                    </div>
                    <span className="pill pill-zinc">CUST</span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {results.vehicles.length > 0 && (
              <Command.Group>
                <div className="mb-1 mt-2 px-2 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                  Vehicles
                </div>
                {results.vehicles.map((v) => {
                  const label = [v.year, v.make, v.model].filter(Boolean).join(" ");
                  const sub = [v.plate, v.vin].filter(Boolean).join(" • ");
                  return (
                    <Command.Item
                      key={v.id}
                      value={`vehicle-${v.id}`}
                      onSelect={() => go(`/vehicles/${v.id}`)}
                      className="flex cursor-pointer items-center justify-between rounded-sm px-3 py-2 aria-selected:bg-secondary"
                    >
                      <div>
                        <div className="font-medium">{label}</div>
                        <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                          {sub}
                        </div>
                      </div>
                      <span className="pill pill-zinc">VEH</span>
                    </Command.Item>
                  );
                })}
              </Command.Group>
            )}

            {results.invoices.length > 0 && (
              <Command.Group>
                <div className="mb-1 mt-2 px-2 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                  Invoices
                </div>
                {results.invoices.map((i) => (
                  <Command.Item
                    key={i.id}
                    value={`invoice-${i.id}`}
                    onSelect={() => go(`/invoices/${i.id}`)}
                    className="flex cursor-pointer items-center justify-between rounded-sm px-3 py-2 aria-selected:bg-secondary"
                  >
                    <div>
                      <div className="font-mono text-xs">{i.invoice_number}</div>
                      <div className="text-xs text-muted-foreground">
                        {i.customer_name} — {i.vehicle_label}
                      </div>
                    </div>
                    <span className="pill pill-zinc">INV</span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}
          </Command.List>

          <div className="border-t border-border bg-background/60 px-3 py-2 text-[10px] font-mono uppercase tracking-widest text-muted-foreground">
            ↑↓ Navigate · ↵ Open · ⌘K Toggle
          </div>
        </Command>
      </div>
    </div>
  );
}
