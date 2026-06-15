/** Reports — revenue series, HST, top customers, period summary */
import React, { useCallback, useEffect, useState } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { ChartLineUp, ArrowRight } from "@phosphor-icons/react";
import { toast } from "sonner";
import { api, fmt } from "@/lib/api";
import { TID } from "@/constants/testIds";
import { PageHeader, Panel, Stat, Button, Label, Input, TabBar } from "@/components/ui-bits";

function isoDate(d) {
  return d.toISOString().slice(0, 10);
}
function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return isoDate(d);
}

export default function ReportsPage() {
  const today = isoDate(new Date());
  const [from, setFrom] = useState(daysAgo(30));
  const [to, setTo] = useState(today);
  const [group, setGroup] = useState("day");
  const [summary, setSummary] = useState(null);
  const [series, setSeries] = useState([]);
  const [top, setTop] = useState([]);

  const load = useCallback(async () => {
    try {
      const [s, r, t] = await Promise.all([
        api.periodSummary(from, to),
        api.revenueSeries(from, to, group),
        api.topCustomers(from, to, 10),
      ]);
      setSummary(s);
      setSeries(r.series || []);
      setTop(t || []);
    } catch (e) {
      console.error("Reports load failed:", e);
      toast.error("Could not load reports");
    }
  }, [from, to, group]);

  useEffect(() => {
    load();
  }, [load]);

  const presets = [
    { label: "7 days", from: daysAgo(7) },
    { label: "30 days", from: daysAgo(30) },
    { label: "90 days", from: daysAgo(90) },
    { label: "YTD", from: `${new Date().getFullYear()}-01-01` },
  ];

  return (
    <div data-testid={TID.reports.page} className="flex h-full flex-col overflow-y-auto">
      <PageHeader
        eyebrow="06 · Reports"
        title="Shop intelligence"
        description="HST, revenue, cash mix and top accounts — anywhere in your timeline."
        right={
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Input
                data-testid={TID.reports.rangeFrom}
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="h-9 w-[160px] font-mono"
              />
              <span className="text-muted-foreground">→</span>
              <Input
                data-testid={TID.reports.rangeTo}
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="h-9 w-[160px] font-mono"
              />
            </div>
            <Button data-testid={TID.reports.apply} variant="primary" onClick={load}>
              Apply
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card/40 px-6 py-3">
        <div className="flex items-center gap-2">
          {presets.map((p) => (
            <Button key={p.label} size="sm" variant="outline" onClick={() => { setFrom(p.from); setTo(today); }}>
              {p.label}
            </Button>
          ))}
        </div>
        <TabBar
          value={group}
          onChange={setGroup}
          options={[
            { value: "day", label: "Day" },
            { value: "week", label: "Week" },
            { value: "month", label: "Month" },
          ]}
        />
      </div>

      <div className="grid grid-cols-1 gap-px bg-border sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Revenue" value={fmt.money(summary?.revenue_total || 0)} accent="primary" hint={`${summary?.invoice_count || 0} invoices`} />
        <Stat label="HST collected" value={fmt.money(summary?.tax_sum || 0)} hint="Accrual" />
        <Stat label="Cash in" value={fmt.money(summary?.cash_total || 0)} hint={`Card: ${fmt.money(summary?.card_total || 0)}`} />
        <Stat label="Outstanding AR" value={fmt.money(summary?.outstanding_balance || 0)} hint="All-time" />
      </div>

      <div className="grid flex-1 grid-cols-1 gap-6 px-6 py-6 lg:grid-cols-3">
        <Panel className="lg:col-span-2">
          <div className="border-b border-border px-5 py-3">
            <div className="eyebrow">Revenue</div>
            <h3 className="font-heading text-base font-bold">Trend</h3>
          </div>
          <div className="h-80 min-h-[320px] w-full p-4">
            {series.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                No data in this range.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={series} margin={{ left: 0, right: 16, top: 8, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gradRev" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="hsl(45 96% 47%)" stopOpacity={0.55} />
                      <stop offset="100%" stopColor="hsl(45 96% 47%)" stopOpacity={0.04} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="hsl(240 4% 16%)" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="bucket"
                    stroke="hsl(240 4% 65%)"
                    fontSize={11}
                    tickLine={false}
                  />
                  <YAxis
                    stroke="hsl(240 4% 65%)"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => `$${v}`}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "hsl(0 0% 6.7%)",
                      border: "1px solid hsl(240 4% 16%)",
                      borderRadius: 2,
                      color: "white",
                      fontFamily: "Manrope",
                      fontSize: 12,
                    }}
                    formatter={(value, key) => [fmt.money(value), key === "revenue" ? "Revenue" : "Tax"]}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="hsl(45 96% 47%)"
                    strokeWidth={2}
                    fill="url(#gradRev)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </Panel>

        <Panel>
          <div className="border-b border-border px-5 py-3">
            <div className="eyebrow">Top accounts</div>
            <h3 className="font-heading text-base font-bold">Best customers</h3>
          </div>
          <ul className="divide-y divide-border">
            {top.map((t, i) => (
              <li key={t.customer_id} className="flex items-center justify-between px-5 py-3">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <div>
                    <div className="text-sm font-medium">{t.name}</div>
                    <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                      {t.invoices} invoices
                    </div>
                  </div>
                </div>
                <div className="num text-sm font-semibold">{fmt.money(t.revenue)}</div>
              </li>
            ))}
            {top.length === 0 && (
              <li className="px-5 py-8 text-center text-sm text-muted-foreground">
                No invoices in this period.
              </li>
            )}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
