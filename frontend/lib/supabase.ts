import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

/** True when Supabase Realtime is configured; otherwise the backend event socket is used. */
export const hasSupabase = Boolean(supabaseUrl && supabaseAnonKey);

let client: SupabaseClient | null = null;
export function getSupabase(): SupabaseClient | null {
  if (!hasSupabase) return null;
  if (!client) client = createClient(supabaseUrl, supabaseAnonKey);
  return client;
}

export const KOLOCALL_CHANNEL = "kolocall";
