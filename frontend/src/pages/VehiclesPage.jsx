/** Vehicles list */
import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MagnifyingGlass, Plus, Car } from "@phosphor-icons/react";
import { toast } from "sonner";
import { api, fmt } from "@/lib/api";
import { TID } from "@/constants/testIds";
import {
  PageHeader,
  Panel,
  Button,
  Input,
  Label,
  Modal,
  EmptyState,
  Select,
} from "@/components/ui-bits";

export default function VehiclesPage() {
  const nav = useNavigate();
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [customers, setCustomers] = useState([]);
  const [form, setForm] = useState({
    customer_id: "",
    year: "",
    make: "",
    model: "",
    vin: "",
    plate: "",
    odometer: "",
    color: "",
    trim: "",
    engine: "",
  });
  const [vinBusy, setVinBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const data = await api.listVehicles({ search, limit: 400 });
      setItems(data.items || []);
      setTotal(data.total || 0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []); // eslint-disable-line

  useEffect(() => {
    const t = setTimeout(load, 220);
    return () => clearTimeout(t);
    // eslint-disable-next-line
  }, [search]);

  const openModal = async () => {
    try {
      const data = await api.listCustomers({ limit: 500 });
      setCustomers(data.items || []);
    } catch (e) {
      console.warn("Could not preload customers:", e);
      toast.error("Could not load customers");
    }
    setModal(true);
  };

  const decode = async () => {
    if (!form.vin) return;
    setVinBusy(true);
    try {
      const d = await api.decodeVin(form.vin);
      setForm((f) => ({
        ...f,
        year: d.year || f.year,
        make: d.make || f.make,
        model: d.model || f.model,
        trim: d.trim || f.trim,
        engine: d.engine || f.engine,
      }));
      toast.success(`VIN decoded — ${d.year || ""} ${d.make} ${d.model}`);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "VIN decode failed");
    } finally {
      setVinBusy(false);
    }
  };

  const save = async () => {
    if (!form.customer_id) return toast.error("Pick a customer");
    if (!form.make.trim() || !form.model.trim()) return toast.error("Make & model are required");
    setSaving(true);
    try {
      const v = await api.createVehicle({
        ...form,
        year: form.year ? Number(form.year) : null,
        odometer: form.odometer ? Number(form.odometer) : null,
      });
      toast.success("Vehicle added");
      setModal(false);
      nav(`/vehicles/${v.id}`);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div data-testid={TID.vehicles.page} className="flex h-full flex-col overflow-hidden">
      <PageHeader
        eyebrow="03 · Vehicles"
        title="Vehicles"
        description={`${fmt.number(total)} on file`}
        right={
          <Button
            variant="primary"
            data-testid={TID.vehicles.addBtn}
            onClick={openModal}
          >
            <Plus size={14} weight="bold" /> Add vehicle
          </Button>
        }
      />

      <div className="border-b border-border bg-card/40 px-6 py-3">
        <div className="relative max-w-md">
          <MagnifyingGlass
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            data-testid={TID.vehicles.search}
            placeholder="Search by VIN, plate, make, model…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-4">
        <Panel>
          <table className="dtable">
            <thead>
              <tr>
                <th>Vehicle</th>
                <th>VIN</th>
                <th>Plate</th>
                <th>Customer</th>
                <th className="text-right">Odometer</th>
                <th>Last touched</th>
              </tr>
            </thead>
            <tbody>
              {loading && items.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-muted-foreground">
                    Loading vehicles…
                  </td>
                </tr>
              )}
              {!loading && items.length === 0 && (
                <tr>
                  <td colSpan={6}>
                    <EmptyState
                      icon={Car}
                      title="No vehicles yet"
                      body="Add vehicles tied to a customer to track service history and predictive maintenance."
                      action={
                        <Button variant="primary" onClick={openModal}>
                          <Plus size={14} /> Add first vehicle
                        </Button>
                      }
                    />
                  </td>
                </tr>
              )}
              {items.map((v) => {
                const label = [v.year, v.make, v.model].filter(Boolean).join(" ");
                return (
                  <tr
                    key={v.id}
                    data-testid={TID.vehicles.row(v.id)}
                    className="cursor-pointer"
                    onClick={() => nav(`/vehicles/${v.id}`)}
                  >
                    <td>
                      <div className="font-medium">{label}</div>
                      <div className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                        {v.trim || v.color}
                      </div>
                    </td>
                    <td className="font-mono text-xs">{v.vin || "—"}</td>
                    <td className="font-mono text-xs">{v.plate || "—"}</td>
                    <td className="text-muted-foreground">{v.customer_name || "—"}</td>
                    <td className="text-right num">{fmt.km(v.odometer)}</td>
                    <td className="text-muted-foreground">{fmt.date(v.updated_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
      </div>

      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title="Add vehicle"
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModal(false)}>
              Cancel
            </Button>
            <Button variant="primary" data-testid={TID.vehicles.saveBtn} disabled={saving} onClick={save}>
              {saving ? "Saving…" : "Save vehicle"}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2">
            <Label>Customer *</Label>
            <Select
              data-testid={TID.vehicles.customerSelect}
              value={form.customer_id}
              onChange={(e) => setForm({ ...form, customer_id: e.target.value })}
            >
              <option value="">Pick customer…</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.company ? `· ${c.company}` : ""}
                </option>
              ))}
            </Select>
          </div>
          <div className="col-span-2">
            <Label>VIN</Label>
            <div className="flex gap-2">
              <Input
                data-testid={TID.vehicles.vinInput}
                value={form.vin}
                onChange={(e) => setForm({ ...form, vin: e.target.value.toUpperCase() })}
                placeholder="17-char VIN"
                className="font-mono"
              />
              <Button
                variant="outline"
                data-testid={TID.vehicles.vinDecode}
                disabled={!form.vin || vinBusy}
                onClick={decode}
              >
                {vinBusy ? "Decoding…" : "Decode"}
              </Button>
            </div>
          </div>
          <div>
            <Label>Year</Label>
            <Input data-testid={TID.vehicles.yearInput} value={form.year} onChange={(e) => setForm({ ...form, year: e.target.value })} />
          </div>
          <div>
            <Label>Make *</Label>
            <Input data-testid={TID.vehicles.makeInput} value={form.make} onChange={(e) => setForm({ ...form, make: e.target.value })} />
          </div>
          <div>
            <Label>Model *</Label>
            <Input data-testid={TID.vehicles.modelInput} value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} />
          </div>
          <div>
            <Label>Trim</Label>
            <Input value={form.trim} onChange={(e) => setForm({ ...form, trim: e.target.value })} />
          </div>
          <div>
            <Label>Plate</Label>
            <Input
              data-testid={TID.vehicles.plateInput}
              value={form.plate}
              onChange={(e) => setForm({ ...form, plate: e.target.value.toUpperCase() })}
              className="font-mono"
            />
          </div>
          <div>
            <Label>Color</Label>
            <Input value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} />
          </div>
          <div>
            <Label>Odometer (km)</Label>
            <Input data-testid={TID.vehicles.odometerInput} value={form.odometer} onChange={(e) => setForm({ ...form, odometer: e.target.value })} />
          </div>
          <div>
            <Label>Engine</Label>
            <Input value={form.engine} onChange={(e) => setForm({ ...form, engine: e.target.value })} />
          </div>
        </div>
      </Modal>
    </div>
  );
}
