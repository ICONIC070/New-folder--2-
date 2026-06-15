/** Front desk dashboard */
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  TrendUp,
  Receipt,
  ClockCounterClockwise,
  WrenchIcon,
  Lightning,
  ArrowRight,
  Plus,
} from "@phosphor-icons/react";
import { api, fmt } from "@/lib/api";
import { TID } from "@/constants/testIds";
import { PageHeader, Panel, Stat, Button, Pill } from "@/components/ui-bits";
import { getInvoiceTone } from "@/lib/status";

export default function FrontDeskPage() {
  const nav = useNavigate();
  const [data, setData] = useState(null);

  useEffect(() => {
    api.dashboard().then(setData).catch(() => {});
  }, []);

  return (
    <div data-testid={TID.frontDesk.page} className="flex h-full flex-col overflow-y-auto">
      <PageHeader
        eyebrow="01 · Front desk"
        title="Today on the floor"
        description="Everything that matters between 7am and close."
        right={
          <div className="flex items-center gap-2">
            <Button
              variant="primary"
              onClick={() => nav("/invoices/new")}
              data-testid={TID.shell.newInvoice + "-header"}
            >
              <Plus size={14} weight="bold" /> New invoice
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-px bg-border sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          testid={TID.frontDesk.kpiToday}
          label="Revenue today"
          value={fmt.money(data?.today?.revenue || 0)}
          hint={`${data?.today?.invoice_count || 0} invoices issued`}
          accent="primary"
        />
        <Stat
          testid={TID.frontDesk.kpiMonth}
          label="Revenue this month"
          value={fmt.money(data?.month?.revenue || 0)}
          hint={`${data?.month?.invoice_count || 0} invoices · month-to-date`}
        />
        <Stat
          testid={TID.frontDesk.kpiOpen}
          label="Outstanding AR"
          value={fmt.money(data?.open_invoices?.balance || 0)}
          hint={`${data?.open_invoices?.count || 0} open invoices`}
        />
        <Stat
          testid={TID.frontDesk.kpiInShop}
          label="In shop now"
          value={String(data?.in_shop_count || 0)}
          hint={`${data?.advisories_open || 0} active reminders`}
        />
      </div>

      <div className="grid flex-1 grid-cols-1 gap-6 px-6 py-6 lg:grid-cols-3">
        <Panel className="lg:col-span-2">
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <div>
              <div className="eyebrow">Recent activity</div>
              <h3 className="font-heading text-base font-bold">Latest invoices</h3>
            </div>
            <Button size="sm" variant="ghost" onClick={() => nav("/invoices")}>
              All invoices <ArrowRight size={12} />
            </Button>
          </div>
          <div data-testid={TID.frontDesk.recentList} className="overflow-x-auto">
            <table className="dtable">
              <thead>
                <tr>
                  <th>Invoice #</th>
                  <th>Customer</th>
                  <th>Issued</th>
                  <th className="text-right">Total</th>
                  <th className="text-right">Balance</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {(data?.recent_invoices || []).map((r) => (
                  <tr
                    key={r.id}
                    className="cursor-pointer"
                    onClick={() => nav(`/invoices/${r.id}`)}
                  >
                    <td className="font-mono text-xs">{r.invoice_number}</td>
                    <td>{r.customer_name}</td>
                    <td className="text-muted-foreground">{fmt.date(r.issued_at)}</td>
                    <td className="text-right num">{fmt.money(r.total)}</td>
                    <td className="text-right num">{fmt.money(r.balance)}</td>
                    <td>
                      <StatusPill status={r.status} balance={r.balance} />
                    </td>
                  </tr>
                ))}
                {(!data?.recent_invoices || data.recent_invoices.length === 0) && (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-muted-foreground">
                      No invoices yet — create one with{" "}
                      <kbd className="kbd">⌘K</kbd>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>

        <div className="flex flex-col gap-6">
          <Panel className="p-5">
            <div className="eyebrow mb-2">Quick actions</div>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={() => nav("/customers")}>
                Find customer
              </Button>
              <Button variant="outline" onClick={() => nav("/vehicles")}>
                Find vehicle
              </Button>
              <Button variant="outline" onClick={() => nav("/inventory")}>
                Parts catalog
              </Button>
              <Button variant="outline" onClick={() => nav("/reports")}>
                Run report
              </Button>
            </div>
          </Panel>

          <Panel className="p-5">
            <div className="eyebrow mb-2">Shop snapshot</div>
            <ul className="space-y-3 text-sm">
              <li className="flex items-center justify-between">
                <span className="text-muted-foreground">Active customers</span>
                <span className="num font-medium">{fmt.number(data?.customer_total || 0)}</span>
              </li>
              <li className="flex items-center justify-between">
                <span className="text-muted-foreground">Active vehicles</span>
                <span className="num font-medium">{fmt.number(data?.vehicle_total || 0)}</span>
              </li>
              <li className="flex items-center justify-between">
                <span className="text-muted-foreground">Open reminders</span>
                <span className="num font-medium">{fmt.number(data?.advisories_open || 0)}</span>
              </li>
            </ul>
          </Panel>

          <Panel className="relative overflow-hidden p-5">
            <div className="flex items-center gap-2 text-primary">
              <Lightning size={16} weight="fill" />
              <span className="font-mono text-[10px] uppercase tracking-widest">AI · onboard</span>
            </div>
            <div className="mt-2 font-heading text-base font-bold leading-snug">
              Repair notes, written in seconds.
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Type the customer&apos;s reported problem in any invoice — Director writes a clean
              customer-facing note instantly.
            </p>
            <Button size="sm" className="mt-3" onClick={() => nav("/invoices/new")}>
              Try it now <ArrowRight size={12} />
            </Button>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function StatusPill({ status, balance }) {
  const tone = getInvoiceTone(status, balance);
  const label = status === "void" ? "Void" : status === "draft" ? "Draft" : tone === "green" ? "Paid" : "Open";
  return <Pill tone={tone}>{label}</Pill>;
}
