/** Vehicle detail — history + AI predictive maintenance */
import React, { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, Lightning, Receipt, Sparkle } from "@phosphor-icons/react";
import { toast } from "sonner";
import { api, fmt } from "@/lib/api";
import { TID } from "@/constants/testIds";
import { PageHeader, Panel, Button, Pill } from "@/components/ui-bits";

export default function VehicleDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const [data, setData] = useState(null);
  const [predict, setPredict] = useState(null);
  const [aiBusy, setAiBusy] = useState(false);

  useEffect(() => {
    api
      .getVehicle(id)
      .then(setData)
      .catch(() => {
        toast.error("Vehicle not found");
        nav("/vehicles");
      });
  }, [id, nav]);

  const runPredict = async () => {
    setAiBusy(true);
    setPredict(null);
    try {
      const out = await api.aiPredictive(id);
      setPredict(out);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "AI suggestion failed");
    } finally {
      setAiBusy(false);
    }
  };

  const newInvoice = async () => {
    try {
      const inv = await api.createInvoice({
        customer_id: data.customer_id,
        vehicle_id: id,
        document_type: "invoice",
      });
      nav(`/invoices/${inv.id}`);
    } catch (e) {
      toast.error("Could not create invoice");
    }
  };

  if (!data) {
    return (
      <div className="flex h-full items-center justify-center font-mono text-xs uppercase tracking-widest text-muted-foreground">
        Loading vehicle…
      </div>
    );
  }

  const label = [data.year, data.make, data.model, data.trim].filter(Boolean).join(" ");

  return (
    <div data-testid={TID.vehicleDetail.page} className="flex h-full flex-col overflow-y-auto">
      <PageHeader
        eyebrow="Vehicle file"
        title={label}
        description={data.customer?.name ? `Owned by ${data.customer.name}` : ""}
        right={
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={() => nav("/vehicles")}>
              <ArrowLeft size={14} /> Back
            </Button>
            <Button variant="outline" onClick={() => nav(`/customers/${data.customer_id}`)}>
              Owner file
            </Button>
            <Button variant="primary" onClick={newInvoice}>
              <Receipt size={14} /> New invoice
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-6 px-6 py-6 lg:grid-cols-3">
        {/* Left */}
        <div className="space-y-6">
          <Panel className="p-5">
            <div className="eyebrow mb-3">Spec sheet</div>
            <dl className="grid grid-cols-1 gap-y-2 text-sm">
              <Info label="VIN">
                <span className="font-mono">{data.vin || "—"}</span>
              </Info>
              <Info label="Plate">
                <span className="font-mono">{data.plate || "—"}</span>
              </Info>
              <Info label="Year">{data.year || "—"}</Info>
              <Info label="Engine">{data.engine || "—"}</Info>
              <Info label="Color">{data.color || "—"}</Info>
              <Info label="Odometer">{fmt.km(data.odometer)}</Info>
              <Info label="Open AR">
                {data.open_balance > 0.005 ? (
                  <span className="text-amber-300 num">{fmt.money(data.open_balance)}</span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </Info>
            </dl>
          </Panel>

          <Panel className="p-5">
            <div className="mb-2 flex items-center gap-2 text-primary">
              <Lightning size={14} weight="fill" />
              <span className="font-mono text-[10px] uppercase tracking-widest">AI · predictive</span>
            </div>
            <div className="font-heading text-base font-bold leading-snug">
              What this vehicle will likely need next.
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Based on make, model, mileage and prior service history on this file.
            </p>
            <Button
              size="sm"
              variant="primary"
              className="mt-3"
              data-testid={TID.vehicleDetail.predictAi}
              disabled={aiBusy}
              onClick={runPredict}
            >
              <Sparkle size={12} weight="bold" />
              {aiBusy ? "Thinking…" : "Generate suggestions"}
            </Button>

            {predict?.items?.length > 0 && (
              <ul className="mt-4 space-y-3">
                {predict.items.map((p, idx) => (
                  <li key={idx} className="border-l-2 border-primary/60 bg-secondary/40 px-3 py-2">
                    <div className="flex items-center justify-between">
                      <div className="font-medium">{p.title}</div>
                      <Pill tone={p.urgency === "high" ? "red" : p.urgency === "medium" ? "amber" : "zinc"}>
                        {p.urgency || "—"}
                      </Pill>
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">{p.reason}</div>
                    {p.timeframe ? (
                      <div className="mt-1 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                        {p.timeframe}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {predict && (!predict.items || predict.items.length === 0) && (
              <div className="mt-4 text-xs text-muted-foreground">
                No predictive items returned. Try again with more service history.
              </div>
            )}
          </Panel>
        </div>

        {/* Right: history */}
        <Panel className="lg:col-span-2">
          <div className="border-b border-border px-5 py-3">
            <div className="eyebrow">Service history</div>
            <h3 className="font-heading text-base font-bold">Invoices for this vehicle</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="dtable">
              <thead>
                <tr>
                  <th>Invoice #</th>
                  <th>Issued</th>
                  <th className="text-right">Odometer</th>
                  <th className="text-right">Total</th>
                  <th className="text-right">Balance</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.invoices.map((i) => (
                  <tr
                    key={i.id}
                    className="cursor-pointer"
                    onClick={() => nav(`/invoices/${i.id}`)}
                  >
                    <td className="font-mono text-xs">{i.invoice_number}</td>
                    <td className="text-muted-foreground">{fmt.date(i.issued_at)}</td>
                    <td className="text-right num">{fmt.km(i.odometer)}</td>
                    <td className="text-right num">{fmt.money(i.total)}</td>
                    <td className="text-right num">
                      {i.balance > 0.005 ? <Pill tone="amber">{fmt.money(i.balance)}</Pill> : "—"}
                    </td>
                    <td>
                      <Pill
                        tone={i.status === "void" ? "red" : i.status === "completed" ? "green" : "amber"}
                      >
                        {i.status}
                      </Pill>
                    </td>
                  </tr>
                ))}
                {data.invoices.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-muted-foreground">
                      No service history yet for this vehicle.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </div>
  );
}

function Info({ label, children }) {
  return (
    <div className="grid grid-cols-[110px_1fr] items-baseline gap-3">
      <dt className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
        {label}
      </dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}
