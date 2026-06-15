/** Invoice & line-item status presentation helpers — kill nested ternaries
 * across the codebase. Centralizing here makes the visual rules consistent
 * and trivial to test.
 */

/**
 * Tone token for an invoice row Pill, based on status + balance.
 * Returns one of: 'red' | 'green' | 'amber' | 'zinc'.
 */
export function getInvoiceTone(status, balance) {
  if (status === "void") return "red";
  if (status === "completed") return "green";
  if (status === "draft") return "zinc";
  if (Number(balance || 0) > 0.005) return "amber";
  return "amber";
}

/**
 * Tone for an AI-predictive-maintenance urgency label.
 */
export function getUrgencyTone(urgency) {
  if (urgency === "high") return "red";
  if (urgency === "medium") return "amber";
  return "zinc";
}

/**
 * Tone for a catalog-item kind chip.
 */
export function getKindTone(kind) {
  if (kind === "part") return "blue";
  if (kind === "labor") return "amber";
  return "zinc";
}

/**
 * Human-friendly status label (kept for table consistency).
 */
export function getInvoiceLabel(status, balance) {
  if (status === "void") return "void";
  if (status === "draft") return "draft";
  if (status === "completed") return "paid";
  if (Number(balance || 0) > 0.005) return "open";
  return status || "—";
}
