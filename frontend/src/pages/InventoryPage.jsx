/** Inventory / parts catalog */
import React, { useCallback, useEffect, useState } from "react";
import { MagnifyingGlass, Plus, Cube, Trash, Pencil } from "@phosphor-icons/react";
import { toast } from "sonner";
import { api, fmt } from "@/lib/api";
import { TID } from "@/constants/testIds";
import { getKindTone } from "@/lib/status";
import {
  PageHeader,
  Panel,
  Button,
  Input,
  Label,
  Pill,
  Modal,
  Select,
  EmptyState,
} from "@/components/ui-bits";

const blank = {
  kind: "part",
  description: "",
  part_number: "",
  default_unit_price: 0,
  taxable: true,
  warranty_months: "",
  warranty_km: "",
  warranty_label: "",
};

export default function InventoryPage() {
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [edit, setEdit] = useState(null);
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await api.listInventory({ search, limit: 500 });
      setItems(d.items || []);
    } catch (e) {
      console.error("Inventory load failed:", e);
      toast.error("Could not load catalog");
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const openCreate = () => {
    setEdit(null);
    setForm(blank);
    setModal(true);
  };
  const openEdit = (it) => {
    setEdit(it);
    setForm({
      kind: it.kind,
      description: it.description,
      part_number: it.part_number,
      default_unit_price: it.default_unit_price,
      taxable: it.taxable,
      warranty_months: it.warranty_months ?? "",
      warranty_km: it.warranty_km ?? "",
      warranty_label: it.warranty_label ?? "",
    });
    setModal(true);
  };

  const save = async () => {
    if (!form.description.trim()) {
      toast.error("Description is required");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        ...form,
        default_unit_price: Number(form.default_unit_price || 0),
        warranty_months: form.warranty_months === "" ? null : Number(form.warranty_months),
        warranty_km: form.warranty_km === "" ? null : Number(form.warranty_km),
        warranty_label: form.warranty_label || null,
      };
      if (edit) await api.updateInventory(edit.id, payload);
      else await api.createInventory(payload);
      toast.success(edit ? "Item updated" : "Item added");
      setModal(false);
      await load();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not save");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (it) => {
    if (!window.confirm(`Remove "${it.description}" from catalog?`)) return;
    try {
      await api.deleteInventory(it.id);
      toast.success("Removed");
      load();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not delete");
    }
  };

  return (
    <div data-testid={TID.inventory.page} className="flex h-full flex-col overflow-hidden">
      <PageHeader
        eyebrow="05 · Inventory"
        title="Parts & labor catalog"
        description={`${fmt.number(items.length)} items in the catalog`}
        right={
          <Button variant="primary" data-testid={TID.inventory.addBtn} onClick={openCreate}>
            <Plus size={14} /> New item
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
            data-testid={TID.inventory.search}
            placeholder="Search part #, description…"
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
                <th>Kind</th>
                <th>Part #</th>
                <th>Description</th>
                <th className="text-right">Price</th>
                <th className="text-center">Tax</th>
                <th className="text-right">Used</th>
                <th>Warranty</th>
                <th className="w-[80px] text-right"></th>
              </tr>
            </thead>
            <tbody>
              {loading && items.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-6 py-10 text-center text-muted-foreground">
                    Loading catalog…
                  </td>
                </tr>
              )}
              {!loading && items.length === 0 && (
                <tr>
                  <td colSpan={8}>
                    <EmptyState
                      icon={Cube}
                      title="Catalog is empty"
                      body="Add parts and labor presets to speed up invoice entry."
                      action={
                        <Button variant="primary" onClick={openCreate}>
                          <Plus size={14} /> First item
                        </Button>
                      }
                    />
                  </td>
                </tr>
              )}
              {items.map((it) => (
                <tr key={it.id} data-testid={TID.inventory.row(it.id)}>
                  <td>
                    <Pill tone={getKindTone(it.kind)}>{it.kind}</Pill>
                  </td>
                  <td className="font-mono text-xs">{it.part_number || "—"}</td>
                  <td className="font-medium">{it.description}</td>
                  <td className="text-right num">{fmt.money(it.default_unit_price)}</td>
                  <td className="text-center text-muted-foreground">{it.taxable ? "yes" : "no"}</td>
                  <td className="text-right num">{it.use_count || 0}</td>
                  <td className="text-xs text-muted-foreground">
                    {it.warranty_label ||
                      [it.warranty_months ? `${it.warranty_months}mo` : "", it.warranty_km ? `${it.warranty_km}km` : ""]
                        .filter(Boolean)
                        .join(" / ") ||
                      "—"}
                  </td>
                  <td className="text-right">
                    <div className="flex justify-end gap-1">
                      <button
                        className="rounded-sm border border-border p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                        onClick={() => openEdit(it)}
                      >
                        <Pencil size={12} />
                      </button>
                      <button
                        className="rounded-sm border border-border p-1.5 text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-400"
                        onClick={() => remove(it)}
                      >
                        <Trash size={12} />
                      </button>
                    </div>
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
        title={edit ? "Edit catalog item" : "New catalog item"}
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModal(false)}>
              Cancel
            </Button>
            <Button variant="primary" data-testid={TID.inventory.saveBtn} disabled={busy} onClick={save}>
              {busy ? "Saving…" : edit ? "Update" : "Save"}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label>Kind</Label>
            <Select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
              <option value="part">Part</option>
              <option value="labor">Labor</option>
              <option value="fee">Fee</option>
            </Select>
          </div>
          <div>
            <Label>Part #</Label>
            <Input
              value={form.part_number}
              onChange={(e) => setForm({ ...form, part_number: e.target.value })}
              className="font-mono"
            />
          </div>
          <div className="col-span-2">
            <Label>Description *</Label>
            <Input
              data-testid="inventory-description-input"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              autoFocus
            />
          </div>
          <div>
            <Label>Default price</Label>
            <Input
              type="number"
              step="0.01"
              value={form.default_unit_price}
              onChange={(e) => setForm({ ...form, default_unit_price: e.target.value })}
              className="font-mono"
            />
          </div>
          <div className="flex items-end gap-2">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.taxable}
                onChange={(e) => setForm({ ...form, taxable: e.target.checked })}
                className="accent-primary"
              />
              Taxable
            </label>
          </div>
          <div>
            <Label>Warranty months</Label>
            <Input
              type="number"
              value={form.warranty_months}
              onChange={(e) => setForm({ ...form, warranty_months: e.target.value })}
            />
          </div>
          <div>
            <Label>Warranty km</Label>
            <Input
              type="number"
              value={form.warranty_km}
              onChange={(e) => setForm({ ...form, warranty_km: e.target.value })}
            />
          </div>
          <div className="col-span-2">
            <Label>Warranty label override</Label>
            <Input
              value={form.warranty_label}
              onChange={(e) => setForm({ ...form, warranty_label: e.target.value })}
              placeholder="e.g. 24 months / 40,000 km"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
