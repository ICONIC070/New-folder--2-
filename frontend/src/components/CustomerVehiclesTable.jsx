/** Customer-facing vehicles table — extracted from CustomerDetailPage */
import React from "react";
import { Receipt } from "@phosphor-icons/react";
import { Panel, Button } from "@/components/ui-bits";
import { fmt } from "@/lib/api";

export default function CustomerVehiclesTable({ vehicles, onOpen, onCreateInvoice, onAdd }) {
  return (
    <Panel>
      <div className="border-b border-border px-5 py-3">
        <div className="eyebrow">Vehicles</div>
        <h3 className="font-heading text-base font-bold">On file</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="dtable">
          <thead>
            <tr>
              <th>Vehicle</th>
              <th>VIN</th>
              <th>Plate</th>
              <th className="text-right">Odometer</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {vehicles.map((v) => {
              const label = [v.year, v.make, v.model].filter(Boolean).join(" ");
              return (
                <tr key={v.id} onClick={() => onOpen(v)} className="cursor-pointer">
                  <td>
                    <div className="font-medium">{label}</div>
                    <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                      {v.trim || v.color}
                    </div>
                  </td>
                  <td className="font-mono text-xs">{v.vin || "—"}</td>
                  <td className="font-mono text-xs">{v.plate || "—"}</td>
                  <td className="text-right num">{fmt.km(v.odometer)}</td>
                  <td className="text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCreateInvoice(v);
                      }}
                    >
                      <Receipt size={12} /> Invoice
                    </Button>
                  </td>
                </tr>
              );
            })}
            {vehicles.length === 0 && (
              <tr>
                <td colSpan={5} className="px-6 py-8 text-center text-muted-foreground">
                  No vehicles on file.{" "}
                  <button className="text-primary underline" onClick={onAdd}>
                    Add one
                  </button>
                  .
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
