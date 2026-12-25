# Rabai SACCO Gmail Mailer

A small Node.js HTTP service that sends mail through Gmail SMTP using a Google App Password. The App Password is stored only as a hosting environment variable; never put it in the frontend, Supabase SQL, or GitHub.

## Deploy on Render

**Important:** Render Free web services block outbound SMTP on ports 465 and 587. This Gmail SMTP service therefore requires a paid Render web-service plan. For free practice, run it locally on your computer, or use the Google Apps Script bridge already in `google-apps-script/` (that option sends through your Google account without an App Password).

1. In Render, create **New + → Web Service** and connect `Portfolio-Omar/Rabai-Sacco`.
2. Set **Root Directory** to `gmail-mailer`.
3. Set **Runtime** to Node.
4. Set **Build Command** to `npm install`.
5. Set **Start Command** to `npm start`.
6. Add these environment variables in Render (do not commit them):

| Key | Value |
|---|---|
| `GMAIL_USER` | The full Gmail address that will send the messages |
| `GMAIL_APP_PASSWORD` | The new 16-character Google App Password (spaces optional) |
| `MAILER_SHARED_SECRET` | A separate long random secret, at least 32 characters |
| `MAIL_FROM_NAME` | `Rabai SACCO` |

7. Choose a paid instance plan that permits outbound SMTP, then deploy. Test the service health URL: `https://YOUR-SERVICE.onrender.com/health`. It should return JSON with `ok: true`.

## Connect Supabase

In Supabase → Project Settings → Edge Functions → Secrets, set:

- `RABAI_MAILER_URL` = `https://YOUR-SERVICE.onrender.com/send`
- `RABAI_MAILER_SECRET` = the exact same value as Render's `MAILER_SHARED_SECRET`

The existing subscription and campaign Edge Functions already send the expected JSON payload to this endpoint. No Gmail credential is needed in Supabase.

## Security

- Never share or commit `GMAIL_APP_PASSWORD` or `MAILER_SHARED_SECRET`.
- Keep the App Password in Render environment variables only.
- Revoke the App Password in Google Account settings if it is exposed.
- This service accepts only requests carrying the shared secret and sends from the configured Gmail account.
- Gmail has sending limits and is not designed for high-volume bulk marketing. Start with small, consent-based lists and include a working unsubscribe link in every campaign.
