import { received, type Invoice, type PolicyTrace } from "./api";

export interface Recovery {
  /** Still owed on invoices that are not fully paid. */
  overdue: number;
  /** Money already received (paid_ngn on every invoice). */
  recovered: number;
  /** Deposits customers promised and have not yet paid. */
  promised: number;
  /** Customers who have promised something that is still open. */
  openPromises: number;
}

export interface SafetyCounts { passed: number; blocked: number; total: number }

/** Everything here is derived from the invoices currently in the workspace: no stored or typed-in figures. */
export function recoveryFrom(invoices: Invoice[]): Recovery {
  const unpaid = invoices.filter((i) => i.status !== "PAID");
  const open = invoices.filter((i) => i.status === "PROMISED");
  return {
    overdue: unpaid.reduce((t, i) => t + i.amount_ngn - received(i), 0),
    recovered: invoices.reduce((t, i) => t + received(i), 0),
    promised: open.reduce((t, i) => t + Math.max(0, (i.agreed_deposit_ngn ?? 0) - received(i)), 0),
    openPromises: open.length,
  };
}

/** One policy trace is one check of what the agent was about to say: the validator and the outbound-safety filter. */
export function safetyFrom(traces: PolicyTrace[]): SafetyCounts {
  const seen = new Set<string>();
  let passed = 0, blocked = 0;
  for (const t of traces) {
    if (seen.has(t.turn_id)) continue;
    seen.add(t.turn_id);
    if (t.verdict === "PASS") passed++; else blocked++;
  }
  return { passed, blocked, total: passed + blocked };
}
