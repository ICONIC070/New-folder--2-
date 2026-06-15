/** Picker modal for creating a new invoice — choose customer + vehicle */
import React, { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Modal, Button, Input, Label, Select } from "@/components/ui-bits";
import { api } from "@/lib/api";

export default function NewInvoiceModal({ open, onClose, onCreated, documentType = "invoice" }) {
  const [customers, setCustomers] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [customerId, setCustomerId] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) {
      setCustomerId("");
      setVehicleId("");
      setSearch("");
      setVehicles([]);
      return;
    }
    api
      .listCustomers({ limit: 500 })
      .then((d) => setCustomers(d.items || []))
      .catch((e) => {
        console.error("Could not load customers:", e);
        toast.error("Could not load customers");
      });
  }, [open]);

  useEffect(() => {
    if (!customerId) {
      setVehicles([]);
      return;
    }
    api
      .listVehicles({ customer_id: customerId, limit: 100 })
      .then((d) => {
        setVehicles(d.items || []);
        if (d.items?.length === 1) setVehicleId(d.items[0].id);
      })
      .catch((e) => {
        console.error("Could not load vehicles:", e);
      });
  }, [customerId]);

  const submit = async () => {
    if (!customerId || !vehicleId) {
      toast.error("Pick both customer and vehicle");
      return;
    }
    setBusy(true);
    try {
      const inv = await api.createInvoice({
        customer_id: customerId,
        vehicle_id: vehicleId,
        document_type: documentType,
      });
      onCreated?.(inv);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not create");
    } finally {
      setBusy(false);
    }
  };

  const filtered = useMemo(() => {
    if (!search) return customers.slice(0, 40);
    const needle = search.toLowerCase();
    const matches = [];
    for (const c of customers) {
      if (matches.length >= 40) break;
      const hay = [c.name, c.phone, c.company, c.email].filter(Boolean).join(" ").toLowerCase();
      if (hay.includes(needle)) matches.push(c);
    }
    return matches;
  }, [customers, search]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={documentType === "estimate" ? "New estimate" : "New invoice"}
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={busy || !vehicleId} onClick={submit}>
            {busy ? "Creating…" : "Create"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <Label>Customer</Label>
          <Input
            placeholder="Find customer by name / phone…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="mt-2 max-h-56 overflow-y-auto rounded-sm border border-border">
            {filtered.map((c) => (
              <button
                key={c.id}
                onClick={() => setCustomerId(c.id)}
                data-active={customerId === c.id}
                className="flex w-full items-center justify-between border-b border-border/60 px-3 py-2 text-left text-sm transition-colors hover:bg-secondary data-[active=true]:bg-secondary"
              >
                <div>
                  <div className="font-medium">{c.name}</div>
                  <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                    {c.phone || c.email}
                  </div>
                </div>
                {customerId === c.id ? <span className="text-primary">✓</span> : null}
              </button>
            ))}
            {filtered.length === 0 && (
              <div className="px-3 py-4 text-center text-xs text-muted-foreground">
                No customers match.
              </div>
            )}
          </div>
        </div>
        <div>
          <Label>Vehicle</Label>
          <Select
            value={vehicleId}
            onChange={(e) => setVehicleId(e.target.value)}
            disabled={!customerId}
          >
            <option value="">{customerId ? "Pick vehicle…" : "Pick customer first"}</option>
            {vehicles.map((v) => {
              const label = [v.year, v.make, v.model].filter(Boolean).join(" ");
              return (
                <option key={v.id} value={v.id}>
                  {label} {v.plate ? `· ${v.plate}` : ""}
                </option>
              );
            })}
          </Select>
        </div>
      </div>
    </Modal>
  );
}
