export type InvoiceStatus = "OVERDUE" | "RINGING" | "NEGOTIATING" | "PROMISED" | "ESCALATED" | "PAID";

export interface Invoice {
  id: string;
  customer_name: string;
  customer_phone: string;
  item_description: string;
  amount_ngn: number;
  days_overdue: number;
  status: InvoiceStatus;
  agreed_deposit_ngn?: number | null;
  promised_balance_date?: string | null;
  sentiment?: "COOPERATIVE" | "HESITANT" | "DISPUTED" | null;
}

export interface Policy {
  business_name: string;
  min_deposit_pct: number;
  max_extension_days: number;
}

export interface Kpis {
  total_overdue_ngn: number;
  promised_ngn: number;
  active_calls: number;
  escalations: number;
}

export interface PolicyTrace {
  turn_id: string;
  call_id: string;
  transcript_customer: string;
  extracted_terms: {
    offered_amount_ngn: number | null;
    promised_days: number | null;
    promised_date: string | null;
    dispute_detected: boolean;
    sentiment: string;
    language_register: string;
  };
  deposit_ratio_pct: number;
  min_required_pct: number;
  within_extension_limit: boolean;
  verdict: "PASS" | "BLOCKED" | "ESCALATED";
  is_commitment: boolean;
  balance_ngn: number | null;
  reasons: string[];
  agent_reply_text: string;
  latency_ms?: number;
}

export interface Settlement {
  invoice_id: string;
  customer_name: string;
  customer_phone: string;
  amount_ngn: number;
  deposit_ngn: number;
  balance_ngn: number;
  due_date: string;
  payment_link: string;
  message: string;
}

const API_TOKEN = process.env.NEXT_PUBLIC_API_TOKEN || "";

/**
 * Backend base URL. Defaults to the same-origin `/backend` proxy (see next.config.ts), so a phone
 * on HTTPS (needed for the microphone) never makes mixed-content or cross-origin calls and the
 * backend can stay bound to localhost. Set NEXT_PUBLIC_BACKEND_URL to talk to it directly.
 */
export function backendUrl(): string {
  if (process.env.NEXT_PUBLIC_BACKEND_URL) return process.env.NEXT_PUBLIC_BACKEND_URL.replace(/\/$/, "");
  if (typeof window !== "undefined") return `${window.location.origin}/backend`;
  return "http://127.0.0.1:8000";
}

/** WebSocket URL for a backend path; browsers can't set headers on sockets, so the token rides in the query. */
export function wsUrl(path: string, params: Record<string, string> = {}): string {
  const q = new URLSearchParams(params);
  if (API_TOKEN) q.set("token", API_TOKEN);
  const qs = q.toString();
  return `${backendUrl().replace(/^http/, "ws")}${path}${qs ? `?${qs}` : ""}`;
}

export async function api<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${backendUrl()}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(API_TOKEN ? { Authorization: `Bearer ${API_TOKEN}` } : {}),
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    let detail = res.statusText;
    try { detail = (await res.json()).detail ?? detail; } catch {}
    throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
  }
  return res.json() as Promise<T>;
}

export const inr = (n: number | null | undefined) => `₦${Math.round(n ?? 0).toLocaleString("en-NG")}`;
