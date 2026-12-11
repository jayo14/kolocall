-- KoloCall Postgres schema (Supabase). The MVP backend keeps this workspace in memory
-- for a rock-solid demo; this is the production shape it maps onto (PRD §6, §7).

create type invoice_status as enum ('OVERDUE','RINGING','NEGOTIATING','PROMISED','ESCALATED','PAID');

create table merchant_policies (
  id text primary key,
  business_name text not null,
  min_deposit_pct numeric not null default 50 check (min_deposit_pct between 0 and 100),
  max_extension_days int not null default 5 check (max_extension_days >= 0),
  tone_mode text not null default 'WARM_BILINGUAL',
  dispute_keywords text[] not null default '{refund,damaged,"wrong item",cancel,scam}'
);

create table invoices (
  id text primary key,
  policy_id text references merchant_policies(id),
  customer_name text not null,
  customer_phone text not null,
  item_description text not null,
  amount_ngn numeric not null,
  days_overdue int not null default 0,
  status invoice_status not null default 'OVERDUE',
  agreed_deposit_ngn numeric,
  promised_balance_date text,
  sentiment text
);

create table call_sessions (
  id text primary key,
  invoice_id text references invoices(id),
  status text not null default 'RINGING',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table policy_traces (
  id bigserial primary key,
  call_id text references call_sessions(id),
  turn_id text not null,
  transcript_customer text,
  verdict text not null check (verdict in ('PASS','BLOCKED','ESCALATED')),
  audit jsonb not null,
  created_at timestamptz default now()
);
