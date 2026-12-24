# Rabai SACCO Admin

Administrator-only SACCO management portal built with React, TypeScript, Vite and Supabase.

## Supabase setup

This project shares a Supabase project with another application by the owner's choice. To avoid collisions, every Rabai table and view is prefixed with `rabai_`. The SQL migration does not alter non-Rabai tables.

1. Open the Supabase SQL Editor for the agreed project.
2. Run `supabase/migrations/202612240001_rabai_sacco_core.sql`.
3. In Supabase Dashboard → Authentication → Users, create your administrator with your own email and a strong password.
4. Copy that user's UUID.
5. In SQL Editor, run this statement after replacing the UUID:

   ```sql
   insert into public.rabai_admins (user_id, display_name)
   values ('PASTE-AUTH-USER-UUID-HERE', 'Rabai Administrator');
   ```

6. Optional: run `supabase/demo_seed.sql` to add clearly labelled fictional demonstration records.
7. To remove only those demo records later, run `supabase/demo_cleanup.sql`.

## Local development

1. Install Node.js 20 or later.
2. Run `npm install`.
3. Copy `.env.example` to `.env`.
4. Put your Supabase publishable key in `VITE_SUPABASE_PUBLISHABLE_KEY`.
5. Run `npm run dev`.

## Build

`npm run build`

## Security and financial integrity

- Never commit `.env` files.
- The browser uses only the Supabase publishable key.
- Never put a Supabase secret/service-role key in frontend code.
- Rabai tables have Row Level Security and are accessible only to a user registered in `rabai_admins`.
- The administrator roster is changed through the Supabase SQL Editor, not the browser.
- Posted ledger and audit rows are append-only from the application. Correct a posted mistake with a reversing entry and an explanation.
- Demo rows are flagged with `is_demo = true` and excluded from live summary totals.
- Demo names, IDs, phone numbers and payments are fictional; do not treat them as actual SACCO records.

## Current implementation

- Secure email/password administrator sign-in using Supabase Auth.
- Administrator allow-list check against `rabai_admins`.
- Live dashboard summary and recent ledger entries.\n- Live member directory with administrator-only member registration.
- Database migration and optional demo seed/cleanup scripts.

Member, contribution, withdrawal, loan, repayment, reports and settings workflows will be implemented in subsequent stages.
