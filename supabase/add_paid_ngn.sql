-- Run once in the Supabase SQL editor so payments received survive a restart.
alter table kc_invoices add column if not exists paid_ngn numeric not null default 0;
