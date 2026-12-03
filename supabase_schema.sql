
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  description varchar(60) not null check (length(trim(description)) > 0),
  amount numeric(12,2) not null check (amount >= 0.01 and amount <= 999999999),
  transaction_date date not null,
  type text not null check (type in ('income', 'expense')),
  category text not null check (category in ('Alimentação','Moradia','Transporte','Saúde','Educação','Lazer','Salário','Freelance','Outros')),
  created_at timestamptz not null default now()
);

alter table public.transactions enable row level security;

create policy "Users can view own transactions"
on public.transactions for select
using (auth.uid() = user_id);

create policy "Users can insert own transactions"
on public.transactions for insert
with check (auth.uid() = user_id);

create policy "Users can update own transactions"
on public.transactions for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users can delete own transactions"
on public.transactions for delete
using (auth.uid() = user_id);

revoke all on table public.transactions from anon;
grant select, insert, update, delete on table public.transactions to authenticated;
