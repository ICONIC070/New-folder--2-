/** Add-vehicle modal — used by CustomerDetailPage & VehiclesPage. */
import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { Modal, Button, Input, Label } from "@/components/ui-bits";
import { TID } from "@/constants/testIds";
import { api } from "@/lib/api";

const emptyForm = (customerId = "") => ({
  customer_id: customerId,
  year: "",
  make: "",
  model: "",
  trim: "",
  engine: "",
  vin: "",
  plate: "",
  odometer: "",
  color: "",
});

export default function VehicleQuickAddModal({ open, onClose, customerId, onSaved }) {
  const [form, setForm] = useState(emptyForm(customerId));
  const [vinBusy, setVinBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setForm(emptyForm(customerId));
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
      const v = await api.createVehicle({
        ...form,
        year: form.year ? Number(form.year) : null,
        odometer: form.odometer ? Number(form.odometer) : null,
      });
      toast.success("Vehicle added");
      onSaved?.(v);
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
          <Input
            data-testid={TID.vehicles.odometerInput}
            value={form.odometer}
            onChange={(e) => setForm({ ...form, odometer: e.target.value })}
          />
        </div>
        <div>
          <Label>Engine</Label>
          <Input value={form.engine} onChange={(e) => setForm({ ...form, engine: e.target.value })} />
        </div>
      </div>
    </Modal>
  );
}
