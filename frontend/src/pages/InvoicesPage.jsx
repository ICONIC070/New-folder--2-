/** Invoices list */
import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MagnifyingGlass, Plus, Receipt } from "@phosphor-icons/react";
import { toast } from "sonner";
import { api, fmt } from "@/lib/api";
import { TID } from "@/constants/testIds";
import { getInvoiceTone } from "@/lib/status";
import {
  PageHeader,
  Panel,
  Button,
  Input,
  Pill,
  EmptyState,
  TabBar,
} from "@/components/ui-bits";
import NewInvoiceModal from "@/components/NewInvoiceModal";

const TABS = [
  { value: "all", label: "All" },
  { value: "open", label: "Open" },
  { value: "completed", label: "Paid" },
  { value: "draft", label: "Draft" },
  { value: "void", label: "Void" },
];

export default function InvoicesPage() {
  const nav = useNavigate();
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState("all");
  const [counts, setCounts] = useState({});
  const [balSum, setBalSum] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [newOpen, setNewOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.listInvoices({ search, status: tab, limit: 200 });
      setItems(data.items || []);
      setCounts(data.status_counts || {});
      setBalSum(data.balance_sum || 0);
      setTotal(data.total || 0);
    } catch (e) {
      console.error("Invoices load failed:", e);
      toast.error("Could not load invoices");
    } finally {
      setLoading(false);
    }
  }, [search, tab]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const tabsWithCounts = TABS.map((t) => ({
    ...t,
    count: counts[t.value] != null ? counts[t.value] : undefined,
    testid: TID.invoices.tab(t.value),
  }));

  return (
    <div data-testid={TID.invoices.page} className="flex h-full flex-col overflow-hidden">
      <PageHeader
        eyebrow="04 · Invoices"
        title="Invoices"
        description={`${fmt.number(total)} matching · ${fmt.money(balSum)} open balance`}
        right={
          <Button variant="primary" data-testid={TID.invoices.newBtn} onClick={() => setNewOpen(true)}>
            <Plus size={14} weight="bold" /> New invoice
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card/40 px-6 py-3">
        <div className="relative w-full max-w-sm">
          <MagnifyingGlass
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            data-testid={TID.invoices.search}
            placeholder="Search invoice # or customer name…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <TabBar value={tab} onChange={setTab} options={tabsWithCounts} />
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-4">
        <Panel>
          <table className="dtable">
            <thead>
              <tr>
                <th>Invoice #</th>
                <th>Issued</th>
                <th>Customer</th>
                <th>Vehicle</th>
                <th className="text-right">Total</th>
                <th className="text-right">Balance</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {loading && items.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-6 py-10 text-center text-muted-foreground">
                    Loading invoices…
                  </td>
                </tr>
              )}
              {!loading && items.length === 0 && (
                <tr>
                  <td colSpan={7}>
                    <EmptyState
                      icon={Receipt}
                      title="No invoices match"
                      body={search ? "Try a different search term." : "Create your first invoice from a customer file."}
                      action={
                        <Button variant="primary" onClick={() => setNewOpen(true)}>
                          <Plus size={14} /> New invoice
                        </Button>
                      }
                    />
                  </td>
                </tr>
              )}
              {items.map((i) => (
                <tr
                  key={i.id}
                  data-testid={TID.invoices.row(i.id)}
                  className="cursor-pointer"
                  onClick={() => nav(`/invoices/${i.id}`)}
                >
                  <td className="font-mono text-xs">{i.invoice_number}</td>
                  <td className="text-muted-foreground">{fmt.date(i.issued_at)}</td>
                  <td>{i.customer_name}</td>
                  <td className="text-xs text-muted-foreground">
                    {i.vehicle_label} {i.vehicle_plate ? `· ${i.vehicle_plate}` : ""}
                  </td>
                  <td className="text-right num">{fmt.money(i.total)}</td>
                  <td className="text-right num">
                    {i.balance > 0.005 ? <Pill tone="amber">{fmt.money(i.balance)}</Pill> : "—"}
                  </td>
                  <td>
                    <Pill tone={getInvoiceTone(i.status, i.balance)}>{i.status}</Pill>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>

      <NewInvoiceModal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onCreated={(inv) => {
          setNewOpen(false);
          nav(`/invoices/${inv.id}`);
        }}
      />
    </div>
  );
}
