-- Run this in Supabase SQL Editor after accounts.sql
-- Grants the backend's service_role full access to the KoloCall tables.

GRANT USAGE ON SCHEMA public TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.kc_merchants TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.kc_invoices TO service_role;

-- Also grant sequence usage if any serial/identity columns exist in future
-- (current schema uses text IDs, so no sequences needed yet)

-- Verify
SELECT grantee, table_name, privilege_type
FROM information_schema.role_table_grants
WHERE table_name IN ('kc_merchants','kc_invoices')
ORDER BY table_name, grantee;
