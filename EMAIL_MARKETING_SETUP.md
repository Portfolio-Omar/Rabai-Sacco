# Rabai SACCO email marketing setup

## Security first
Do not commit a Google App Password, Gmail password, Supabase service-role key, or mailer token to GitHub or browser code. If an App Password has been shared in chat or another public place, revoke it in Google Account > Security > App passwords.

## Gmail delivery bridge (recommended for this project)
The Supabase Edge runtime is designed for HTTPS requests, not direct SMTP socket connections. This project therefore uses a small Google Apps Script web app to send through the Gmail account that owns the script. It uses Google's authorized Gmail service and does not need a Gmail App Password.

1. Sign in to the Google account that should send Rabai SACCO mail.
2. Open https://script.google.com and create a new project.
3. Copy `google-apps-script/RabaiMailer.gs` into the script editor.
4. In Project Settings > Script Properties, add `MAILER_SHARED_SECRET` with a long random value (at least 32 characters). Keep it private.
5. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Authorize Gmail permissions when prompted.
6. Copy the deployed Web app URL (ends in `/exec`).

## Supabase Edge Function secrets
Set these under Supabase Dashboard > Edge Functions > Secrets (or with Supabase CLI):
- `RABAI_MAILER_URL`: the Apps Script Web app URL ending in /exec
- `RABAI_MAILER_SECRET`: exactly the same random secret as MAILER_SHARED_SECRET
- `RABAI_SITE_URL`: the public Rabai SACCO website URL, without a trailing slash
- `RABAI_EMAIL_CRON_SECRET`: a different long random secret used only by the scheduled dispatcher

Supabase already supplies `SUPABASE_URL`, `SUPABASE_ANON_KEY` / `SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions. Never put the service-role key in Vite environment variables.

You can set the four project secrets from a terminal after installing/logging in to the Supabase CLI:

```bash
supabase secrets set RABAI_MAILER_URL="YOUR_APPS_SCRIPT_WEB_APP_URL" RABAI_MAILER_SECRET="YOUR_LONG_RANDOM_MAILER_SECRET" RABAI_SITE_URL="YOUR_PUBLIC_NETLIFY_SITE_URL" RABAI_EMAIL_CRON_SECRET="A_DIFFERENT_LONG_RANDOM_SECRET" --project-ref ibrxgolfavywvynzhvcq
```

Deploy the three functions:
- `rabai-subscribe`
- `rabai-unsubscribe`
- `rabai-email-admin`

Use Supabase CLI from the repository root:
```bash
supabase functions deploy rabai-subscribe
supabase functions deploy rabai-unsubscribe
supabase functions deploy rabai-email-admin
```

## Database
Run `supabase/migrations/202612250003_rabai_email_marketing.sql` once in Supabase SQL Editor. It creates subscriber, campaign, run and delivery-log tables. Admin table access requires the administrator's verified authenticator session (AAL2).

## Automatic scheduled and recurring campaigns
The admin composer can save drafts, send now, schedule a one-time campaign, or repeat a campaign every N days (1 = daily). To run scheduled sends automatically, enable the Supabase `pg_cron` and `pg_net` extensions, then store the cron secret in Supabase Vault:

```sql
select vault.create_secret('REPLACE_WITH_RABAI_EMAIL_CRON_SECRET', 'rabai_email_cron_secret', 'Rabai email scheduler secret');
```

Enable the required extensions in Supabase Dashboard > Database > Extensions: `pg_cron`, `pg_net`, and `supabase_vault` (if they are not already enabled). Store the cron secret in Vault as above. Schedule a dispatcher every five minutes (replace the project reference and use the same secret stored above):
```sql
select cron.schedule(
  'rabai-email-marketing-dispatch',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/rabai-email-admin',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='rabai_email_cron_secret' limit 1)
    ),
    body := '{"action":"process_due"}'::jsonb
  );
  $$
);
```

The dispatcher checks scheduled and recurring campaigns every five minutes. Recurring campaigns advance by the configured number of days after each run. Monitor Supabase Edge Function logs and the Email Marketing page for delivery outcomes.

## Consent and deliverability
- Only send marketing campaigns to active subscribers who explicitly opted in.
- Every campaign includes an unsubscribe link.
- Keep the sender name and subject clear and relevant. Avoid sending too frequently.
- Gmail has sending quotas and may restrict bulk sending. This setup is suitable for modest community updates, not high-volume commercial email. For large mailing lists, use a dedicated email service.
- The website signup returns a successful subscription even if Gmail delivery is not configured yet; the response will indicate that the welcome email could not be sent. Configure the mailer secrets before announcing subscriptions.
