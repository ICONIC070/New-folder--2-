/** Customer detail — composes 3 panel components.
 * Reduced from ~340 lines to ~130 by extracting AdvisoriesPanel,
 * CustomerVehiclesTable, CustomerInvoicesTable, and VehicleQuickAddModal.
 */
import React, { useCallback, useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { Plus, ArrowLeft, Receipt } from "@phosphor-icons/react";
import { toast } from "sonner";
import { api, fmt } from "@/lib/api";
import { TID } from "@/constants/testIds";
import { PageHeader, Panel, Button } from "@/components/ui-bits";
import AdvisoriesPanel from "@/components/AdvisoriesPanel";
import CustomerVehiclesTable from "@/components/CustomerVehiclesTable";
import CustomerInvoicesTable from "@/components/CustomerInvoicesTable";
import VehicleQuickAddModal from "@/components/VehicleQuickAddModal";

export default function CustomerDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const [data, setData] = useState(null);
  const [vehicleModal, setVehicleModal] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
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
  }, [id, nav]);

  useEffect(() => {
    load();
  }, [load]);

  const newInvoice = useCallback(
    async (vehicleId) => {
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
    },
    [id, nav],
  );

  if (loading || !data) {
    return (
      <div className="flex h-full items-center justify-center font-mono text-xs uppercase tracking-widest text-muted-foreground">
        Loading customer…
      </div>
    );
  }

  const description = [data.company, data.city].filter(Boolean).join(" · ") || data.phone || data.email;
  const fullAddress =
    [data.address, data.city, data.province, data.postal_code].filter(Boolean).join(", ") || "—";

  return (
    <div data-testid={TID.customerDetail.page} className="flex h-full flex-col overflow-y-auto">
      <PageHeader
        eyebrow="Customer file"
        title={data.name}
        description={description}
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
        <div className="space-y-6">
          <Panel className="p-5">
            <div className="eyebrow mb-3">Customer info</div>
            <dl className="grid grid-cols-1 gap-y-2 text-sm">
              <Info label="Phone">{data.phone || "—"}</Info>
              <Info label="Email">{data.email || "—"}</Info>
              <Info label="Address">{fullAddress}</Info>
              <Info label="Notes" longform>
                {data.notes || "—"}
              </Info>
            </dl>
          </Panel>

          <Panel className="p-5">
            <div className="eyebrow mb-3">Stats</div>
            <ul className="space-y-2 text-sm">
              <StatRow label="Lifetime spend" value={fmt.money(data.stats.lifetime_total)} />
              <StatRow
                label="Open balance"
                value={fmt.money(data.stats.open_balance)}
                accent="text-amber-300"
              />
              <StatRow label="Invoices on file" value={data.stats.invoice_count} />
              <StatRow label="Vehicles on file" value={data.vehicles.length} />
            </ul>
          </Panel>

          <AdvisoriesPanel
            customerId={id}
            vehicles={data.vehicles}
            advisories={data.advisories || []}
            onChanged={load}
          />
        </div>

        <div className="space-y-6 lg:col-span-2">
          <CustomerVehiclesTable
            vehicles={data.vehicles}
            onOpen={(v) => nav(`/vehicles/${v.id}`)}
            onCreateInvoice={(v) => newInvoice(v.id)}
            onAdd={() => setVehicleModal(true)}
          />
          <CustomerInvoicesTable
            invoices={data.invoices}
            vehicles={data.vehicles}
            onOpen={(i) => nav(`/invoices/${i.id}`)}
          />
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

function StatRow({ label, value, accent }) {
  return (
    <li className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className={`num font-medium ${accent || ""}`.trim()}>{value}</span>
    </li>
  );
}
