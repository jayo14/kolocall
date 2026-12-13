-- KoloCall accounts + invoices. Run once in the Supabase SQL editor (Project > SQL Editor > New query).
-- The backend talks to these tables with the service-role key only. RLS is enabled with no policies,
-- so the public anon key can never read or write them.

create table if not exists kc_merchants (
  id text primary key,
  email text not null unique,
  password_hash text not null,
  business_name text not null,
  min_deposit_pct numeric not null default 50 check (min_deposit_pct between 0 and 100),
  max_extension_days int not null default 5 check (max_extension_days between 0 and 60),
  pair_code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists kc_invoices (
  id text primary key,
  merchant_id text not null references kc_merchants(id) on delete cascade,
  customer_name text not null,
  customer_phone text not null,
  item_description text not null,
  amount_ngn numeric not null check (amount_ngn > 0),
  days_overdue int not null default 0,
  status text not null default 'OVERDUE'
    check (status in ('OVERDUE','RINGING','NEGOTIATING','PROMISED','ESCALATED','PAID')),
  agreed_deposit_ngn numeric,
  promised_balance_date text,
  promised_balance_iso text,
  sentiment text,
  created_at timestamptz not null default now()
);

create index if not exists kc_invoices_merchant_idx on kc_invoices (merchant_id, created_at);

alter table kc_merchants enable row level security;
alter table kc_invoices enable row level security;
