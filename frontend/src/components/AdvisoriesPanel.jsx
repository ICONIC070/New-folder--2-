/** Staff reminders panel — internal-only notes per customer.
 * Extracted from CustomerDetailPage to keep the parent under 200 lines.
 */
import React, { useState } from "react";
import { Bell, Plus } from "@phosphor-icons/react";
import { toast } from "sonner";
import { Panel, Button, Textarea, Select } from "@/components/ui-bits";
import { TID } from "@/constants/testIds";
import { api, fmt } from "@/lib/api";

export default function AdvisoriesPanel({ customerId, vehicles, advisories, onChanged }) {
  const [body, setBody] = useState("");
  const [vehicleId, setVehicleId] = useState("");

  const add = async () => {
    if (!body.trim()) return;
    if (!vehicleId) {
      toast.error("Pick a vehicle for this reminder");
      return;
    }
    try {
      await api.createAdvisory(customerId, { body, vehicle_id: vehicleId });
      setBody("");
      toast.success("Reminder saved");
      onChanged?.();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not save");
    }
  };

  const resolve = async (aid) => {
    try {
      await api.updateAdvisory(aid, { status: "resolved" });
      onChanged?.();
    } catch (e) {
      toast.error("Could not resolve");
    }
  };

  return (
    <Panel className="p-5">
      <div className="mb-3 flex items-center gap-2">
        <Bell size={14} weight="fill" className="text-primary" />
        <div className="eyebrow">Staff reminders</div>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        Internal only — never printed on invoices.
      </p>
      <div className="space-y-2">
        <Select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
          <option value="">Pick vehicle…</option>
          {vehicles.map((v) => {
            const label = [v.year, v.make, v.model].filter(Boolean).join(" ");
            return (
              <option key={v.id} value={v.id}>
                {label} {v.plate ? `(${v.plate})` : ""}
              </option>
            );
          })}
        </Select>
        <Textarea
          data-testid={TID.customerDetail.advisoryInput}
          rows={2}
          placeholder="e.g. Brakes at 30% next visit"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <Button
          variant="primary"
          size="sm"
          data-testid={TID.customerDetail.advisorySave}
          onClick={add}
        >
          <Plus size={12} /> Save reminder
        </Button>
      </div>
      <ul className="mt-4 space-y-2">
        {advisories.map((a) => (
          <li
            key={a.id}
            data-testid={TID.customerDetail.advisoryRow(a.id)}
            className="flex items-start justify-between gap-3 border-l-2 border-primary/60 bg-secondary/40 px-3 py-2 text-sm"
          >
            <div>
              <div>{a.body}</div>
              <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                {fmt.date(a.created_at)}
              </div>
            </div>
            <button
              data-testid={TID.customerDetail.advisoryResolve(a.id)}
              className="text-muted-foreground transition-colors hover:text-emerald-400"
              onClick={() => resolve(a.id)}
              title="Mark resolved"
            >
              ✓
            </button>
          </li>
        ))}
        {advisories.length === 0 && (
          <li className="px-1 text-xs text-muted-foreground">No open reminders.</li>
        )}
      </ul>
    </Panel>
  );
}
