# Rabai SACCO Admin

Administrator-only SACCO management portal built with React, TypeScript, Vite and Supabase.

## Local development

1. Install Node.js 20 or later.
2. Run `npm install`.
3. Copy `.env.example` to `.env` and enter the dedicated Supabase project URL and publishable key.
4. Run `npm run dev`.

## Build

`npm run build`

## Security notes

- Never commit `.env` files.
- Use only a Supabase publishable key in the browser.
- Enable and test Row Level Security on every exposed table.
- Never put a Supabase secret/service-role key in frontend code.
- Financial entries should be corrected with traceable reversals, not silently deleted.

Database migrations will be added under `supabase/migrations` after the target Supabase project is confirmed.