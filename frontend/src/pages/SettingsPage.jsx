/** Settings — shop info, tax/labor, AI, passcode change */
import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { Lock, FloppyDisk, CheckCircle } from "@phosphor-icons/react";
import { api, tokenStore } from "@/lib/api";
import { TID } from "@/constants/testIds";
import {
  PageHeader,
  Panel,
  Button,
  Input,
  Label,
  Textarea,
  Modal,
} from "@/components/ui-bits";

export default function SettingsPage() {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [passModal, setPassModal] = useState(false);
  const [newPass, setNewPass] = useState("");

  useEffect(() => {
    api.getSettings().then(setData).catch(() => {});
  }, []);

  if (!data) {
    return (
      <div className="flex h-full items-center justify-center font-mono text-xs uppercase tracking-widest text-muted-foreground">
        Loading settings…
      </div>
    );
  }

  const set = (k, v) => setData((d) => ({ ...d, [k]: v }));

  const save = async () => {
    setBusy(true);
    try {
      const updated = await api.updateSettings({
        shop_name: data.shop_name,
        address: data.address,
        city: data.city,
        province: data.province,
        postal_code: data.postal_code,
        phone: data.phone,
        email: data.email,
        tax_id: data.tax_id,
        default_tax_rate: Number(data.default_tax_rate || 0),
        default_labor_rate: Number(data.default_labor_rate || 0),
        invoice_footer: data.invoice_footer,
        ai_enabled: !!data.ai_enabled,
      });
      setData(updated);
      toast.success("Settings saved");
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not save");
    } finally {
      setBusy(false);
    }
  };

  const changePass = async () => {
    if (!newPass || newPass.length < 4) {
      toast.error("Passcode must be at least 4 characters");
      return;
    }
    try {
      const res = await api.setPasscode(newPass);
      if (res?.token) tokenStore.set(res.token);
      toast.success("Passcode updated");
      setPassModal(false);
      setNewPass("");
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not change passcode");
    }
  };

  return (
    <div data-testid={TID.settings.page} className="flex h-full flex-col overflow-y-auto">
      <PageHeader
        eyebrow="07 · Settings"
        title="Shop settings"
        description="One file, one shop. Updates apply immediately."
        right={
          <Button variant="primary" data-testid={TID.settings.saveBtn} disabled={busy} onClick={save}>
            <FloppyDisk size={14} weight="bold" /> {busy ? "Saving…" : "Save changes"}
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-6 px-6 py-6 lg:grid-cols-2">
        <Panel className="p-5">
          <div className="eyebrow mb-4">Shop identity</div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Shop name" className="col-span-2">
              <Input data-testid={TID.settings.shopName} value={data.shop_name} onChange={(e) => set("shop_name", e.target.value)} />
            </Field>
            <Field label="Address" className="col-span-2">
              <Input data-testid={TID.settings.address} value={data.address} onChange={(e) => set("address", e.target.value)} />
            </Field>
            <Field label="City">
              <Input data-testid={TID.settings.city} value={data.city} onChange={(e) => set("city", e.target.value)} />
            </Field>
            <Field label="Province">
              <Input data-testid={TID.settings.province} value={data.province} onChange={(e) => set("province", e.target.value)} />
            </Field>
            <Field label="Postal code">
              <Input data-testid={TID.settings.postal} value={data.postal_code} onChange={(e) => set("postal_code", e.target.value)} />
            </Field>
            <Field label="Country">
              <Input value={data.country} onChange={(e) => set("country", e.target.value)} />
            </Field>
            <Field label="Phone">
              <Input data-testid={TID.settings.phone} value={data.phone} onChange={(e) => set("phone", e.target.value)} />
            </Field>
            <Field label="Email">
              <Input data-testid={TID.settings.email} value={data.email} onChange={(e) => set("email", e.target.value)} />
            </Field>
            <Field label="Tax / HST #" className="col-span-2">
              <Input data-testid={TID.settings.taxId} value={data.tax_id} onChange={(e) => set("tax_id", e.target.value)} />
            </Field>
          </div>
        </Panel>

        <div className="space-y-6">
          <Panel className="p-5">
            <div className="eyebrow mb-4">Invoicing defaults</div>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Default tax rate (0–1)">
                <Input
                  data-testid={TID.settings.taxRate}
                  type="number"
                  step="0.01"
                  value={data.default_tax_rate}
                  onChange={(e) => set("default_tax_rate", e.target.value)}
                  className="font-mono"
                />
              </Field>
              <Field label="Default labor rate (CAD/hr)">
                <Input
                  data-testid={TID.settings.laborRate}
                  type="number"
                  value={data.default_labor_rate}
                  onChange={(e) => set("default_labor_rate", e.target.value)}
                  className="font-mono"
                />
              </Field>
              <Field label="Next invoice #">
                <Input
                  type="number"
                  value={data.next_invoice_number}
                  onChange={(e) => set("next_invoice_number", e.target.value)}
                  className="font-mono"
                />
              </Field>
              <Field label="Next estimate #">
                <Input
                  type="number"
                  value={data.next_estimate_number}
                  onChange={(e) => set("next_estimate_number", e.target.value)}
                  className="font-mono"
                />
              </Field>
              <Field label="Invoice footer" className="col-span-2">
                <Textarea
                  data-testid={TID.settings.footer}
                  rows={3}
                  value={data.invoice_footer}
                  onChange={(e) => set("invoice_footer", e.target.value)}
                />
              </Field>
            </div>
          </Panel>

          <Panel className="p-5">
            <div className="eyebrow mb-4">AI & security</div>
            <label className="flex items-center justify-between gap-4 py-2">
              <div>
                <div className="text-sm font-medium">Enable AI repair notes & predictive</div>
                <div className="text-xs text-muted-foreground">
                  Streamed from Claude Sonnet via the Emergent universal LLM key.
                </div>
              </div>
              <input
                data-testid={TID.settings.aiEnabled}
                type="checkbox"
                checked={!!data.ai_enabled}
                onChange={(e) => set("ai_enabled", e.target.checked)}
                className="accent-primary"
              />
            </label>
            <div className="mt-4 border-t border-border pt-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium">Shop passcode</div>
                  <div className="text-xs text-muted-foreground">
                    Shared by every device on the shop network.
                  </div>
                </div>
                <Button
                  variant="outline"
                  data-testid={TID.settings.changePasscode}
                  onClick={() => setPassModal(true)}
                >
                  <Lock size={12} /> Change
                </Button>
              </div>
            </div>
          </Panel>
        </div>
      </div>

      <Modal
        open={passModal}
        onClose={() => setPassModal(false)}
        title="Change shop passcode"
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPassModal(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={changePass}>
              <CheckCircle size={14} /> Update
            </Button>
          </>
        }
      >
        <div className="space-y-2">
          <Label>New passcode</Label>
          <Input
            type="password"
            value={newPass}
            onChange={(e) => setNewPass(e.target.value)}
            placeholder="At least 4 characters"
          />
        </div>
      </Modal>
    </div>
  );
}

function Field({ label, children, className }) {
  return (
    <div className={className}>
      <Label>{label}</Label>
      {children}
    </div>
  );
}
