/** Invoice editor — line items, totals, payments, AI repair notes, void/print */
import React, { useEffect, useRef, useState, useMemo } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  Plus,
  Trash,
  Printer,
  Lightning,
  Receipt,
  XCircle,
  ArrowLeft,
  CheckCircle,
  Sparkle,
} from "@phosphor-icons/react";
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
  Select,
  Textarea,
} from "@/components/ui-bits";
import NewInvoiceModal from "@/components/NewInvoiceModal";

export default function InvoiceEditorPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const [inv, setInv] = useState(null);
  const [loading, setLoading] = useState(true);
  const [aiStyle, setAiStyle] = useState("customer");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiPreview, setAiPreview] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("cash");
  const [payRef, setPayRef] = useState("");
  const [newModal, setNewModal] = useState(false);
  const debounceRef = useRef({});

  // /invoices/new wizard
  const isNew = id === "new";

  useEffect(() => {
    if (isNew) {
      setNewModal(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    api
      .getInvoice(id)
      .then((d) => {
        setInv(d);
        setPayAmount(d.balance > 0 ? d.balance.toFixed(2) : "");
      })
      .catch(() => {
        toast.error("Invoice not found");
        nav("/invoices");
      })
      .finally(() => setLoading(false));
  }, [id, isNew, nav]);

  const refresh = async () => {
    const d = await api.getInvoice(id);
    setInv(d);
    setPayAmount(d.balance > 0 ? d.balance.toFixed(2) : "");
  };

  // Patch header fields (debounced)
  const patchHeader = (patch) => {
    setInv((prev) => ({ ...prev, ...patch }));
    Object.entries(patch).forEach(([k, v]) => {
      const key = `header-${k}`;
      clearTimeout(debounceRef.current[key]);
      debounceRef.current[key] = setTimeout(async () => {
        try {
          await api.updateInvoice(id, { [k]: v });
        } catch (e) {
          toast.error("Could not save");
        }
      }, 500);
    });
  };

  const addLine = async (preset) => {
    try {
      const updated = await api.addLine(id, {
        kind: preset?.kind || "part",
        description: preset?.description || "New item",
        quantity: preset?.quantity || 1,
        unit_price: preset?.unit_price || 0,
        taxable: preset?.taxable ?? true,
        part_number: preset?.part_number || "",
      });
      setInv((prev) => ({ ...updated, lines: prev.lines, payments: prev.payments, customer: prev.customer, vehicle: prev.vehicle }));
      await refresh();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not add line");
    }
  };

  const patchLine = (lineId, patch) => {
    setInv((prev) => ({
      ...prev,
      lines: prev.lines.map((l) => (l.id === lineId ? { ...l, ...patch } : l)),
    }));
    const key = `line-${lineId}-${Object.keys(patch).join("-")}`;
    clearTimeout(debounceRef.current[key]);
    debounceRef.current[key] = setTimeout(async () => {
      try {
        await api.updateLine(id, lineId, patch);
        await refresh();
      } catch (e) {
        toast.error("Could not save line");
      }
    }, 450);
  };

  const removeLine = async (lineId) => {
    try {
      await api.deleteLine(id, lineId);
      await refresh();
    } catch (e) {
      toast.error("Could not delete");
    }
  };

  const addPayment = async () => {
    const amt = Number(payAmount || 0);
    if (!(amt > 0)) {
      toast.error("Enter a payment amount");
      return;
    }
    try {
      await api.addPayment(id, { amount: amt, method: payMethod, reference: payRef });
      setPayRef("");
      toast.success("Payment posted");
      await refresh();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not post payment");
    }
  };

  const voidInvoice = async () => {
    if (!window.confirm("Void this invoice? This preserves the record but excludes it from totals.")) return;
    try {
      await api.voidInvoice(id);
      toast.success("Invoice voided");
      await refresh();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not void");
    }
  };

  const printNow = () => window.print();

  // AI streaming
  const generateAi = async () => {
    if (!inv?.vehicle_problem) {
      toast.error("Describe the reported problem first");
      return;
    }
    setAiBusy(true);
    setAiPreview("");
    try {
      await api.aiRepairNotes(
        {
          vehicle_problem: inv.vehicle_problem,
          vehicle_label: inv.vehicle
            ? [inv.vehicle.year, inv.vehicle.make, inv.vehicle.model].filter(Boolean).join(" ")
            : "",
          odometer: inv.odometer,
          style: aiStyle,
        },
        (_chunk, full) => setAiPreview(full),
      );
    } catch (e) {
      toast.error("AI failed: " + (e?.message || "unknown error"));
    } finally {
      setAiBusy(false);
    }
  };

  const applyAi = async () => {
    if (!aiPreview) return;
    const targetField = aiStyle === "technical" ? "internal_notes" : "notes";
    patchHeader({ [targetField]: aiPreview });
    setAiPreview("");
    toast.success(`Applied to ${targetField === "notes" ? "customer notes" : "internal notes"}`);
  };

  const totals = useMemo(() => {
    if (!inv) return {};
    return {
      subtotal: fmt.money(inv.subtotal),
      discount: fmt.money(inv.discount || 0),
      tax: fmt.money(inv.tax_amount),
      total: fmt.money(inv.total),
      paid: fmt.money(inv.amount_paid),
      balance: fmt.money(inv.balance),
    };
  }, [inv]);

  if (isNew) {
    return (
      <NewInvoiceModal
        open
        onClose={() => nav(-1)}
        onCreated={(created) => nav(`/invoices/${created.id}`, { replace: true })}
      />
    );
  }

  if (loading || !inv) {
    return (
      <div className="flex h-full items-center justify-center font-mono text-xs uppercase tracking-widest text-muted-foreground">
        Loading invoice…
      </div>
    );
  }

  const isVoid = inv.status === "void";
  const isPaid = inv.balance <= 0.005 && inv.total > 0.005;

  return (
    <div data-testid={TID.invoiceEditor.page} className="flex h-full flex-col overflow-y-auto">
      <PageHeader
        eyebrow={`${inv.document_type === "estimate" ? "Estimate" : "Invoice"} ${inv.invoice_number}`}
        title={inv.customer?.name || "—"}
        description={
          inv.vehicle
            ? `${[inv.vehicle.year, inv.vehicle.make, inv.vehicle.model].filter(Boolean).join(" ")} · ${inv.vehicle.plate || inv.vehicle.vin || "no plate"}`
            : ""
        }
        right={
          <div className="flex items-center gap-2 no-print">
            <Button variant="ghost" onClick={() => nav("/invoices")}>
              <ArrowLeft size={14} /> Back
            </Button>
            <Button variant="outline" data-testid={TID.invoiceEditor.printBtn} onClick={printNow}>
              <Printer size={14} /> Print
            </Button>
            {!isVoid && (
              <Button
                variant="danger"
                data-testid={TID.invoiceEditor.voidBtn}
                onClick={voidInvoice}
              >
                <XCircle size={14} /> Void
              </Button>
            )}
            {isVoid && <Pill tone="red">VOID</Pill>}
            {isPaid && !isVoid && <Pill tone="green">PAID</Pill>}
          </div>
        }
      />

      <div className="grid flex-1 grid-cols-1 gap-6 px-6 py-6 lg:grid-cols-[1fr_360px]">
        {/* Left column */}
        <div className="space-y-6">
          {/* Header fields */}
          <Panel className="p-5">
            <div className="eyebrow mb-3">Work order</div>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <div>
                <Label>Odometer</Label>
                <Input
                  data-testid={TID.invoiceEditor.odometer}
                  type="number"
                  value={inv.odometer ?? ""}
                  onChange={(e) => patchHeader({ odometer: e.target.value ? Number(e.target.value) : null })}
                  className="font-mono"
                />
              </div>
              <div>
                <Label>Tech ID</Label>
                <Input
                  data-testid={TID.invoiceEditor.techNumber}
                  value={inv.tech_number}
                  onChange={(e) => patchHeader({ tech_number: e.target.value.slice(0, 2).toUpperCase() })}
                  maxLength={2}
                  className="font-mono uppercase"
                />
              </div>
              <div>
                <Label>Supplier</Label>
                <Input
                  data-testid={TID.invoiceEditor.supplierInitial}
                  value={inv.supplier_initial}
                  onChange={(e) => patchHeader({ supplier_initial: e.target.value.slice(0, 2).toUpperCase() })}
                  maxLength={2}
                  className="font-mono uppercase"
                />
              </div>
              <div>
                <Label>Supplier inv #</Label>
                <Input
                  data-testid={TID.invoiceEditor.supplierInvoice}
                  value={inv.supplier_invoice_number}
                  onChange={(e) => patchHeader({ supplier_invoice_number: e.target.value.replace(/\D/g, "").slice(0, 9) })}
                  className="font-mono"
                />
              </div>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <Label>Customer-reported problem</Label>
                <Textarea
                  data-testid={TID.invoiceEditor.vehicleProblem}
                  rows={3}
                  value={inv.vehicle_problem}
                  onChange={(e) => patchHeader({ vehicle_problem: e.target.value })}
                  placeholder="e.g. Knocking sound under load, especially on cold start"
                />
              </div>
              <AIRepairPanel
                style={aiStyle}
                setStyle={setAiStyle}
                onGenerate={generateAi}
                busy={aiBusy}
                preview={aiPreview}
                onApply={applyAi}
                disabled={!inv.vehicle_problem}
              />
            </div>
          </Panel>

          {/* Line items */}
          <Panel className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-5 py-3 no-print">
              <div>
                <div className="eyebrow">Line items</div>
                <h3 className="font-heading text-base font-bold">Parts · labor · fees</h3>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => addLine({ kind: "labor", description: "Diagnostic — 0.5 hr", quantity: 0.5, unit_price: 90 })}>
                  + Diag
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  data-testid={TID.invoiceEditor.addLine}
                  onClick={() => addLine()}
                >
                  <Plus size={12} /> Add line
                </Button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="dtable">
                <thead>
                  <tr>
                    <th className="w-[80px]">Kind</th>
                    <th className="w-[110px]">Part #</th>
                    <th>Description</th>
                    <th className="w-[80px] text-right">Qty</th>
                    <th className="w-[110px] text-right">Unit price</th>
                    <th className="w-[110px] text-right">Total</th>
                    <th className="w-[60px] text-center">Tax</th>
                    <th className="w-[40px] no-print"></th>
                  </tr>
                </thead>
                <tbody>
                  {inv.lines.map((l) => (
                    <LineRow
                      key={l.id}
                      line={l}
                      onChange={(patch) => patchLine(l.id, patch)}
                      onDelete={() => removeLine(l.id)}
                      disabled={isVoid}
                    />
                  ))}
                  {inv.lines.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-6 py-10 text-center text-sm text-muted-foreground">
                        No lines yet — <button className="text-primary underline" onClick={() => addLine()}>add the first one</button>.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Panel>

          {/* Notes */}
          <Panel className="p-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <Label>Customer notes (printed)</Label>
                <Textarea
                  data-testid={TID.invoiceEditor.customerNotes}
                  rows={5}
                  value={inv.notes}
                  onChange={(e) => patchHeader({ notes: e.target.value })}
                  placeholder="What was done — visible on the printed invoice."
                />
              </div>
              <div>
                <Label>Internal notes (shop only)</Label>
                <Textarea
                  data-testid={TID.invoiceEditor.internalNotes}
                  rows={5}
                  value={inv.internal_notes}
                  onChange={(e) => patchHeader({ internal_notes: e.target.value })}
                  placeholder="Technical notes, never printed."
                />
              </div>
            </div>
          </Panel>
        </div>

        {/* Right column */}
        <div className="space-y-6">
          {/* Totals */}
          <Panel className="p-5">
            <div className="eyebrow mb-3">Totals</div>
            <ul className="space-y-2 text-sm">
              <li className="flex items-center justify-between">
                <span className="text-muted-foreground">Subtotal</span>
                <span data-testid={TID.invoiceEditor.totalsSubtotal} className="num font-medium">
                  {totals.subtotal}
                </span>
              </li>
              <li className="flex items-center justify-between">
                <span className="text-muted-foreground">
                  HST ({Math.round((inv.tax_rate || 0) * 100)}%)
                </span>
                <span data-testid={TID.invoiceEditor.totalsTax} className="num font-medium">
                  {totals.tax}
                </span>
              </li>
              <li className="flex items-center justify-between border-t border-border pt-2">
                <span className="font-heading text-base font-bold">Total</span>
                <span data-testid={TID.invoiceEditor.totalsTotal} className="font-heading text-base font-black num">
                  {totals.total}
                </span>
              </li>
              <li className="flex items-center justify-between">
                <span className="text-muted-foreground">Paid</span>
                <span className="num">{totals.paid}</span>
              </li>
              <li className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-widest text-amber-300">Balance due</span>
                <span data-testid={TID.invoiceEditor.totalsBalance} className="num font-bold text-amber-300">
                  {totals.balance}
                </span>
              </li>
            </ul>
          </Panel>

          {/* Payments */}
          <Panel className="p-5 no-print">
            <div className="eyebrow mb-3">Payments</div>
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label>Amount</Label>
                  <Input
                    data-testid={TID.invoiceEditor.paymentAmount}
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="font-mono"
                  />
                </div>
                <div>
                  <Label>Method</Label>
                  <Select
                    data-testid={TID.invoiceEditor.paymentMethod}
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                  >
                    {["cash", "debit", "credit", "etransfer", "check", "other", "adjustment"].map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
              <Input
                placeholder="Reference (optional)"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
              />
              <Button
                variant="primary"
                data-testid={TID.invoiceEditor.paymentSubmit}
                onClick={addPayment}
                disabled={isVoid || inv.balance <= 0.005}
              >
                <CheckCircle size={14} /> Post payment
              </Button>
            </div>
            {inv.payments.length > 0 && (
              <div className="mt-4">
                <div className="mb-2 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                  History
                </div>
                <ul className="space-y-1.5">
                  {inv.payments.map((p) => (
                    <li
                      key={p.id}
                      className="flex items-center justify-between border-l-2 border-border bg-secondary/40 px-2 py-1.5 text-xs"
                    >
                      <div>
                        <span className="font-mono uppercase tracking-widest">{p.method}</span>{" "}
                        <span className="text-muted-foreground">{fmt.date(p.paid_at)}</span>
                        {p.status === "void" ? <span className="ml-2 text-red-400">VOID</span> : null}
                      </div>
                      <div className="num font-medium">{fmt.money(p.amount)}</div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

function AIRepairPanel({ style, setStyle, onGenerate, busy, preview, onApply, disabled }) {
  return (
    <div className="rounded-sm border border-primary/30 bg-primary/5 p-3">
      <div className="mb-2 flex items-center gap-2 text-primary">
        <Lightning size={14} weight="fill" />
        <span className="font-mono text-[10px] uppercase tracking-widest">AI repair notes</span>
      </div>
      <div className="flex items-center gap-2">
        <Select
          data-testid={TID.invoiceEditor.aiStyle}
          value={style}
          onChange={(e) => setStyle(e.target.value)}
          className="h-8 text-xs"
        >
          <option value="customer">Customer-facing</option>
          <option value="technical">Technical (shop)</option>
          <option value="brief">Brief one-paragraph</option>
        </Select>
        <Button
          size="sm"
          variant="primary"
          data-testid={TID.invoiceEditor.aiGenerate}
          onClick={onGenerate}
          disabled={busy || disabled}
        >
          <Sparkle size={12} weight="bold" /> {busy ? "Writing…" : "Generate"}
        </Button>
      </div>
      {preview ? (
        <div className="mt-3 max-h-44 overflow-y-auto whitespace-pre-line rounded-sm bg-background/40 p-2 text-xs leading-relaxed">
          {preview}
        </div>
      ) : (
        <div className="mt-3 text-xs text-muted-foreground">
          {disabled ? "Add the reported problem first." : "Tap generate — text streams in live."}
        </div>
      )}
      {preview && !busy && (
        <Button size="sm" variant="outline" className="mt-2" onClick={onApply}>
          Apply to {style === "technical" ? "internal notes" : "customer notes"}
        </Button>
      )}
    </div>
  );
}

function LineRow({ line, onChange, onDelete, disabled }) {
  return (
    <tr data-testid={TID.invoiceEditor.lineRow(line.id)} className="hover:bg-secondary/40">
      <td>
        <select
          className="input-flat h-8 w-full px-2 text-xs uppercase tracking-widest"
          value={line.kind}
          disabled={disabled}
          onChange={(e) => onChange({ kind: e.target.value })}
        >
          <option value="part">Part</option>
          <option value="labor">Labor</option>
          <option value="fee">Fee</option>
        </select>
      </td>
      <td>
        <Input
          value={line.part_number || ""}
          onChange={(e) => onChange({ part_number: e.target.value })}
          className="h-8 font-mono text-xs"
          disabled={disabled}
        />
      </td>
      <td>
        <Input
          value={line.description}
          onChange={(e) => onChange({ description: e.target.value })}
          className="h-8 text-sm"
          disabled={disabled}
        />
      </td>
      <td>
        <Input
          type="number"
          value={line.quantity}
          step="0.01"
          onChange={(e) => onChange({ quantity: Number(e.target.value || 0) })}
          className="h-8 text-right font-mono text-xs"
          disabled={disabled}
        />
      </td>
      <td>
        <Input
          type="number"
          value={line.unit_price}
          step="0.01"
          onChange={(e) => onChange({ unit_price: Number(e.target.value || 0) })}
          className="h-8 text-right font-mono text-xs"
          disabled={disabled}
        />
      </td>
      <td className="text-right num font-medium">{fmt.money(line.total)}</td>
      <td className="text-center">
        <input
          type="checkbox"
          checked={!!line.taxable}
          onChange={(e) => onChange({ taxable: e.target.checked })}
          disabled={disabled}
          className="accent-primary"
        />
      </td>
      <td className="text-right no-print">
        <button
          data-testid={TID.invoiceEditor.deleteLine(line.id)}
          className="text-muted-foreground transition-colors hover:text-red-400"
          onClick={onDelete}
          disabled={disabled}
        >
          <Trash size={14} />
        </button>
      </td>
    </tr>
  );
}
