/** Customer detail — info, vehicles, invoices, advisories */
import React, { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { Plus, ArrowLeft, Car, Receipt, Bell, Trash } from "@phosphor-icons/react";
import { toast } from "sonner";
import { api, fmt } from "@/lib/api";
import { TID } from "@/constants/testIds";
import {
  PageHeader,
  Panel,
  Button,
  Input,
  Label,
  Pill,
  Modal,
  Textarea,
  Select,
} from "@/components/ui-bits";

export default function CustomerDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const [data, setData] = useState(null);
  const [vehicleModal, setVehicleModal] = useState(false);
  const [advisoryText, setAdvisoryText] = useState("");
  const [advisoryVehicle, setAdvisoryVehicle] = useState("");
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const d = await api.getCustomer(id);
      setData(d);
    } catch (e) {
      toast.error("Customer not found");
      nav("/customers");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line
  }, [id]);

  const addAdvisory = async () => {
    if (!advisoryText.trim()) return;
    if (!advisoryVehicle) {
      toast.error("Pick a vehicle for this reminder");
      return;
    }
    try {
      await api.createAdvisory(id, { body: advisoryText, vehicle_id: advisoryVehicle });
      setAdvisoryText("");
      toast.success("Reminder saved");
      load();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not save");
    }
  };

  const resolveAdvisory = async (aid) => {
    await api.updateAdvisory(aid, { status: "resolved" });
    load();
  };

  const newInvoice = async (vehicleId) => {
    try {
      const inv = await api.createInvoice({
        customer_id: id,
        vehicle_id: vehicleId,
        document_type: "invoice",
      });
      nav(`/invoices/${inv.id}`);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not create invoice");
    }
  };

  if (loading || !data) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground font-mono text-xs uppercase tracking-widest">
        Loading customer…
      </div>
    );
  }

  return (
    <div data-testid={TID.customerDetail.page} className="flex h-full flex-col overflow-y-auto">
      <PageHeader
        eyebrow="Customer file"
        title={data.name}
        description={[data.company, data.city].filter(Boolean).join(" · ") || data.phone || data.email}
        right={
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={() => nav("/customers")}>
              <ArrowLeft size={14} /> Back
            </Button>
            <Button
              variant="outline"
              data-testid={TID.customerDetail.addVehicle}
              onClick={() => setVehicleModal(true)}
            >
              <Plus size={14} /> Vehicle
            </Button>
            <Button
              variant="primary"
              data-testid={TID.customerDetail.newInvoice}
              disabled={data.vehicles.length === 0}
              onClick={() => newInvoice(data.vehicles[0]?.id)}
            >
              <Receipt size={14} /> New invoice
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-6 px-6 py-6 lg:grid-cols-3">
        {/* Left: info + stats */}
        <div className="space-y-6">
          <Panel className="p-5">
            <div className="eyebrow mb-3">Customer info</div>
            <dl className="grid grid-cols-1 gap-y-2 text-sm">
              <Info label="Phone">{data.phone || "—"}</Info>
              <Info label="Email">{data.email || "—"}</Info>
              <Info label="Address">
                {[data.address, data.city, data.province, data.postal_code]
                  .filter(Boolean)
                  .join(", ") || "—"}
              </Info>
              <Info label="Notes" longform>
                {data.notes || "—"}
              </Info>
            </dl>
          </Panel>

          <Panel className="p-5">
            <div className="eyebrow mb-3">Stats</div>
            <ul className="space-y-2 text-sm">
              <li className="flex items-center justify-between">
                <span className="text-muted-foreground">Lifetime spend</span>
                <span className="num font-medium">{fmt.money(data.stats.lifetime_total)}</span>
              </li>
              <li className="flex items-center justify-between">
                <span className="text-muted-foreground">Open balance</span>
                <span className="num font-medium text-amber-300">
                  {fmt.money(data.stats.open_balance)}
                </span>
              </li>
              <li className="flex items-center justify-between">
                <span className="text-muted-foreground">Invoices on file</span>
                <span className="num font-medium">{data.stats.invoice_count}</span>
              </li>
              <li className="flex items-center justify-between">
                <span className="text-muted-foreground">Vehicles on file</span>
                <span className="num font-medium">{data.vehicles.length}</span>
              </li>
            </ul>
          </Panel>

          {/* Advisories */}
          <Panel className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <Bell size={14} weight="fill" className="text-primary" />
              <div className="eyebrow">Staff reminders</div>
            </div>
            <p className="mb-3 text-xs text-muted-foreground">
              Internal only — never printed on invoices.
            </p>
            <div className="space-y-2">
              <Select
                value={advisoryVehicle}
                onChange={(e) => setAdvisoryVehicle(e.target.value)}
              >
                <option value="">Pick vehicle…</option>
                {data.vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {[v.year, v.make, v.model].filter(Boolean).join(" ")} {v.plate ? `(${v.plate})` : ""}
                  </option>
                ))}
              </Select>
              <Textarea
                data-testid={TID.customerDetail.advisoryInput}
                rows={2}
                placeholder="e.g. Brakes at 30% next visit"
                value={advisoryText}
                onChange={(e) => setAdvisoryText(e.target.value)}
              />
              <Button
                variant="primary"
                size="sm"
                data-testid={TID.customerDetail.advisorySave}
                onClick={addAdvisory}
              >
                <Plus size={12} /> Save reminder
              </Button>
            </div>
            <ul className="mt-4 space-y-2">
              {(data.advisories || []).map((a) => (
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
                    onClick={() => resolveAdvisory(a.id)}
                    title="Mark resolved"
                  >
                    ✓
                  </button>
                </li>
              ))}
              {(data.advisories || []).length === 0 && (
                <li className="px-1 text-xs text-muted-foreground">No open reminders.</li>
              )}
            </ul>
          </Panel>
        </div>

        {/* Right: vehicles + invoices */}
        <div className="space-y-6 lg:col-span-2">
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
                  {data.vehicles.map((v) => (
                    <tr key={v.id} onClick={() => nav(`/vehicles/${v.id}`)} className="cursor-pointer">
                      <td>
                        <div className="font-medium">
                          {[v.year, v.make, v.model].filter(Boolean).join(" ")}
                        </div>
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
                            newInvoice(v.id);
                          }}
                        >
                          <Receipt size={12} /> Invoice
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {data.vehicles.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-6 py-8 text-center text-muted-foreground">
                        No vehicles on file. <button className="text-primary underline" onClick={() => setVehicleModal(true)}>Add one</button>.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Panel>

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
                  {data.invoices.map((i) => {
                    const veh = data.vehicles.find((v) => v.id === i.vehicle_id);
                    return (
                      <tr
                        key={i.id}
                        className="cursor-pointer"
                        onClick={() => nav(`/invoices/${i.id}`)}
                      >
                        <td className="font-mono text-xs">{i.invoice_number}</td>
                        <td className="text-muted-foreground">{fmt.date(i.issued_at)}</td>
                        <td className="text-xs">
                          {veh ? [veh.year, veh.make, veh.model].filter(Boolean).join(" ") : "—"}
                        </td>
                        <td className="text-right num">{fmt.money(i.total)}</td>
                        <td className="text-right num">
                          {i.balance > 0.005 ? (
                            <Pill tone="amber">{fmt.money(i.balance)}</Pill>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                        <td>
                          <Pill tone={i.status === "void" ? "red" : i.status === "completed" ? "green" : "amber"}>
                            {i.status}
                          </Pill>
                        </td>
                      </tr>
                    );
                  })}
                  {data.invoices.length === 0 && (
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
        </div>
      </div>

      <VehicleQuickAddModal
        open={vehicleModal}
        onClose={() => setVehicleModal(false)}
        customerId={id}
        onSaved={() => {
          setVehicleModal(false);
          load();
        }}
      />
    </div>
  );
}

function Info({ label, children, longform }) {
  return (
    <div className="grid grid-cols-[120px_1fr] items-baseline gap-3">
      <dt className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
        {label}
      </dt>
      <dd className={longform ? "whitespace-pre-line text-sm" : "text-sm"}>{children}</dd>
    </div>
  );
}

function VehicleQuickAddModal({ open, onClose, customerId, onSaved }) {
  const [form, setForm] = useState({
    customer_id: customerId,
    year: "",
    make: "",
    model: "",
    vin: "",
    plate: "",
    odometer: "",
    color: "",
  });
  const [vinBusy, setVinBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open)
      setForm({
        customer_id: customerId,
        year: "",
        make: "",
        model: "",
        vin: "",
        plate: "",
        odometer: "",
        color: "",
      });
  }, [open, customerId]);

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
    if (!form.make.trim() || !form.model.trim()) {
      toast.error("Make and model are required");
      return;
    }
    setSaving(true);
    try {
      await api.createVehicle({
        ...form,
        year: form.year ? Number(form.year) : null,
        odometer: form.odometer ? Number(form.odometer) : null,
      });
      toast.success("Vehicle added");
      onSaved?.();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add vehicle"
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            data-testid={TID.vehicles.saveBtn}
            disabled={saving}
            onClick={save}
          >
            {saving ? "Saving…" : "Save vehicle"}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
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
          <Input
            data-testid={TID.vehicles.yearInput}
            value={form.year}
            onChange={(e) => setForm({ ...form, year: e.target.value })}
          />
        </div>
        <div>
          <Label>Make *</Label>
          <Input
            data-testid={TID.vehicles.makeInput}
            value={form.make}
            onChange={(e) => setForm({ ...form, make: e.target.value })}
          />
        </div>
        <div>
          <Label>Model *</Label>
          <Input
            data-testid={TID.vehicles.modelInput}
            value={form.model}
            onChange={(e) => setForm({ ...form, model: e.target.value })}
          />
        </div>
        <div>
          <Label>Trim</Label>
          <Input
            value={form.trim || ""}
            onChange={(e) => setForm({ ...form, trim: e.target.value })}
          />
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
          <Input
            value={form.color}
            onChange={(e) => setForm({ ...form, color: e.target.value })}
          />
        </div>
        <div>
          <Label>Odometer (km)</Label>
          <Input
            data-testid={TID.vehicles.odometerInput}
            value={form.odometer}
            onChange={(e) => setForm({ ...form, odometer: e.target.value })}
          />
        </div>
        <div>
          <Label>Engine</Label>
          <Input
            value={form.engine || ""}
            onChange={(e) => setForm({ ...form, engine: e.target.value })}
          />
        </div>
      </div>
    </Modal>
  );
}
