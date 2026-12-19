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
  paid_ngn?: number;
  promised_balance_date?: string | null;
  promised_balance_iso?: string | null;
  follow_up_due?: boolean;
  sentiment?: "COOPERATIVE" | "HESITANT" | "DISPUTED" | null;
}

export interface Policy {
  business_name: string;
  min_deposit_pct: number;
  max_extension_days: number;
}

export interface InvoiceInput { customer_name: string; customer_phone: string; item_description: string; amount_ngn: number; days_overdue: number }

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
  due_iso?: string | null;
  status: InvoiceStatus;
  message: string;
}

const TOKEN_KEY = "kolocall.token";

export interface Merchant { id: string; email: string; business_name: string; pair_code: string }

/** Login session (signed token issued by the backend). Lives in this browser only. */
export const session = {
  get(): string { return typeof window === "undefined" ? "" : localStorage.getItem(TOKEN_KEY) ?? ""; },
  set(token: string) { localStorage.setItem(TOKEN_KEY, token); },
  clear() { localStorage.removeItem(TOKEN_KEY); },
};

/**
 * Backend base URL for REST calls. Uses NEXT_PUBLIC_BACKEND_URL directly
 * (no same-origin proxy). Set NEXT_PUBLIC_BACKEND_URL to your deployed
 * Render/Railway backend; locally defaults to http://127.0.0.1:8000.
 */
export function apiUrl(): string {
  return backendUrl();
}

/**
 * Backend base URL for REST and WebSocket connections. Browsers can't set
 * headers on sockets, so the login token rides in the query. Set
 * NEXT_PUBLIC_BACKEND_URL to talk to it directly in production; otherwise
 * defaults to http://127.0.0.1:8000 (never to the frontend origin).
 */
export function backendUrl(): string {
  if (process.env.NEXT_PUBLIC_BACKEND_URL) return process.env.NEXT_PUBLIC_BACKEND_URL.replace(/\/+$/, "");
  return "http://127.0.0.1:8000";
}

/** WebSocket URL for a backend path; browsers can't set headers on sockets, so the login token rides in the query. */
export function wsUrl(path: string, params: Record<string, string> = {}): string {
  const q = new URLSearchParams(params);
  const t = session.get();
  if (t && !q.has("pair")) q.set("token", t);
  const qs = q.toString();
  return `${backendUrl().replace(/^http/, "ws")}${path}${qs ? `?${qs}` : ""}`;
}

export async function api<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${apiUrl()}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(session.get() ? { Authorization: `Bearer ${session.get()}` } : {}),
      ...(init?.headers || {}),
    },
  });
  if (res.status === 401 && typeof window !== "undefined" && !path.startsWith("/auth/login") && !path.startsWith("/auth/signup") && !path.startsWith("/auth/demo")) {
    session.clear();
    window.location.href = "/login"; // eslint-disable-line @next/next/no-location-assign-relative-destination
  }
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const d = (await res.json()).detail;
      // FastAPI validation errors come as a list of {msg}; show the first one in plain words
      detail = Array.isArray(d) ? String(d[0]?.msg ?? detail).replace(/^Value error, /, "") : d ?? detail;
    } catch {}
    throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
  }
  return res.json() as Promise<T>;
}

export async function startDemo() {
  return api<{ token: string; merchant: Merchant; pair_code: string; invoices_seeded: number }>("/auth/demo", {
    method: "POST",
  });
}

/** Money received on an invoice. Older paid records carry no figure, so they count in full. */
export const received = (i: Invoice) => (i.status === "PAID" ? i.amount_ngn : i.paid_ngn ?? 0);

export const inr = (n: number | null | undefined) => `₦${Math.round(n ?? 0).toLocaleString("en-NG")}`;
