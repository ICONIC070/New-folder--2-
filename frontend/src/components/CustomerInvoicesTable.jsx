/** Customer service history — extracted from CustomerDetailPage */
import React, { useMemo } from "react";
import { Panel, Pill } from "@/components/ui-bits";
import { fmt } from "@/lib/api";
import { getInvoiceTone } from "@/lib/status";

export default function CustomerInvoicesTable({ invoices, vehicles, onOpen }) {
  const vehicleById = useMemo(() => {
    const m = {};
    for (const v of vehicles) m[v.id] = v;
    return m;
  }, [vehicles]);

  return (
    <Panel>
      <div className="border-b border-border px-5 py-3">
        <div className="eyebrow">Service history</div>
        <h3 className="font-heading text-base font-bold">Invoices</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="dtable">
          <thead>
            <tr>
              <th>Invoice #</th>
              <th>Issued</th>
              <th>Vehicle</th>
              <th className="text-right">Total</th>
              <th className="text-right">Balance</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {invoices.map((i) => {
              const veh = vehicleById[i.vehicle_id];
              const label = veh
                ? [veh.year, veh.make, veh.model].filter(Boolean).join(" ")
                : "—";
              return (
                <tr key={i.id} className="cursor-pointer" onClick={() => onOpen(i)}>
                  <td className="font-mono text-xs">{i.invoice_number}</td>
                  <td className="text-muted-foreground">{fmt.date(i.issued_at)}</td>
                  <td className="text-xs">{label}</td>
                  <td className="text-right num">{fmt.money(i.total)}</td>
                  <td className="text-right num">
                    {i.balance > 0.005 ? (
                      <Pill tone="amber">{fmt.money(i.balance)}</Pill>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td>
                    <Pill tone={getInvoiceTone(i.status, i.balance)}>{i.status}</Pill>
                  </td>
                </tr>
              );
            })}
            {invoices.length === 0 && (
              <tr>
                <td colSpan={6} className="px-6 py-8 text-center text-muted-foreground">
                  No invoices yet for this customer.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
