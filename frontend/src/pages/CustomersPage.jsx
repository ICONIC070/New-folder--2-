/** Customers list & creation */
import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MagnifyingGlass, Plus, UsersThree } from "@phosphor-icons/react";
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
  EmptyState,
  Textarea,
} from "@/components/ui-bits";

const blankForm = {
  name: "",
  company: "",
  phone: "",
  email: "",
  address: "",
  city: "",
  province: "ON",
  postal_code: "",
  notes: "",
};

export default function CustomersPage() {
  const nav = useNavigate();
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState(blankForm);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.listCustomers({ search, limit: 200 });
      setItems(data.items || []);
      setTotal(data.total || 0);
    } catch (e) {
      console.error("Customers load failed:", e);
      toast.error("Could not load customers");
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const t = setTimeout(load, 220);
    return () => clearTimeout(t);
  }, [load]);

  const save = async () => {
    if (!form.name.trim()) {
      toast.error("Name is required");
      return;
    }
    setSaving(true);
    try {
      const created = await api.createCustomer(form);
      toast.success("Customer added");
      setModal(false);
      setForm(blankForm);
      nav(`/customers/${created.id}`);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not create");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div data-testid={TID.customers.page} className="flex h-full flex-col overflow-hidden">
      <PageHeader
        eyebrow="02 · Customers"
        title="Customers"
        description={`${fmt.number(total)} on file`}
        right={
          <Button
            variant="primary"
            data-testid={TID.customers.addBtn}
            onClick={() => setModal(true)}
          >
            <Plus size={14} weight="bold" /> Add customer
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
            data-testid={TID.customers.search}
            placeholder="Search by name, phone, email, city…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-4">
        <Panel className="overflow-hidden">
          <table className="dtable">
            <thead>
              <tr>
                <th>Name</th>
                <th>Company</th>
                <th>Phone</th>
                <th>City</th>
                <th className="text-right">Vehicles</th>
                <th className="text-right">Invoices</th>
                <th className="text-right">Lifetime</th>
                <th className="text-right">Open AR</th>
              </tr>
            </thead>
            <tbody>
              {loading && items.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-6 py-10 text-center text-muted-foreground">
                    Loading customers…
                  </td>
                </tr>
              )}
              {!loading && items.length === 0 && (
                <tr>
                  <td colSpan={8}>
                    <EmptyState
                      icon={UsersThree}
                      title="No customers yet"
                      body="Add your first customer to start tracking vehicles, invoices, and history."
                      action={
                        <Button variant="primary" onClick={() => setModal(true)}>
                          <Plus size={14} /> Add first customer
                        </Button>
                      }
                    />
                  </td>
                </tr>
              )}
              {items.map((c) => (
                <tr
                  key={c.id}
                  data-testid={TID.customers.row(c.id)}
                  className="cursor-pointer"
                  onClick={() => nav(`/customers/${c.id}`)}
                >
                  <td className="font-medium">{c.name}</td>
                  <td className="text-muted-foreground">{c.company || "—"}</td>
                  <td className="font-mono text-xs">{c.phone || "—"}</td>
                  <td className="text-muted-foreground">{c.city || "—"}</td>
                  <td className="text-right num">{c.vehicle_count || 0}</td>
                  <td className="text-right num">{c.invoice_count || 0}</td>
                  <td className="text-right num">{fmt.money(c.lifetime_total)}</td>
                  <td className="text-right num">
                    {c.open_balance > 0.005 ? (
                      <Pill tone="amber">{fmt.money(c.open_balance)}</Pill>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>

      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title="New customer"
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModal(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              data-testid={TID.customers.saveBtn}
              disabled={saving}
              onClick={save}
            >
              {saving ? "Saving…" : "Save customer"}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-4">
          <Field label="Name *">
            <Input
              data-testid={TID.customers.nameInput}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Customer name"
              autoFocus
            />
          </Field>
          <Field label="Company">
            <Input
              data-testid={TID.customers.companyInput}
              value={form.company}
              onChange={(e) => setForm({ ...form, company: e.target.value })}
            />
          </Field>
          <Field label="Phone">
            <Input
              data-testid={TID.customers.phoneInput}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </Field>
          <Field label="Email">
            <Input
              data-testid={TID.customers.emailInput}
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </Field>
          <Field label="Address" className="col-span-2">
            <Input
              data-testid={TID.customers.addressInput}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
          </Field>
          <Field label="City">
            <Input
              data-testid={TID.customers.cityInput}
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
            />
          </Field>
          <Field label="Province">
            <Input
              data-testid={TID.customers.provinceInput}
              value={form.province}
              onChange={(e) => setForm({ ...form, province: e.target.value })}
            />
          </Field>
          <Field label="Postal code">
            <Input
              data-testid={TID.customers.postalInput}
              value={form.postal_code}
              onChange={(e) => setForm({ ...form, postal_code: e.target.value })}
            />
          </Field>
          <Field label="Country">
            <Input
              value={form.country || "Canada"}
              onChange={(e) => setForm({ ...form, country: e.target.value })}
              placeholder="Canada"
            />
          </Field>
          <Field label="Notes" className="col-span-2">
            <Textarea
              data-testid={TID.customers.notesInput}
              rows={3}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </Field>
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
