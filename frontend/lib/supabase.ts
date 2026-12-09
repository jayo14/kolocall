import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

// Realtime channel name used by the backend to broadcast call events
export const KOLOCALL_CHANNEL = "kolocall";

// Realtime event types
export type CallEvent =
  | { type: "call_ringing"; payload: any }
  | { type: "call_active"; payload: any }
  | { type: "transcript"; payload: any }
  | { type: "policy_trace"; payload: any }
  | { type: "agent_reply"; payload: any }
  | { type: "call_promised"; payload: any }
  | { type: "call_escalated"; payload: any };