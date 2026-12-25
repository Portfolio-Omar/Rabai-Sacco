# Rabai SACCO Gmail Mailer

A small Node.js HTTP service that sends email through Gmail SMTP using a Google App Password. Gmail credentials are read from a private local `.env` file or secure hosting environment variables. Never put real credentials in the frontend, Supabase SQL, or GitHub.

## Run locally for free

1. Install Node.js 20 or newer.
2. Open a terminal in this folder (`gmail-mailer`).
3. Install dependencies:

   ```bash
   npm install
   ```

4. Copy `.env.example` to a new file named `.env`.
5. Edit `.env` and enter your Gmail address, your newly generated Google App Password, and a separate long random mailer secret. Do not paste these values into ChatGPT or commit the file.
6. Start the mailer:

   ```bash
   npm start
   ```

7. Open `http://localhost:8080/health`. It should return `ok: true`.

To send a test message from PowerShell, replace the placeholders and run:

```powershell
$body = @{
  token = "YOUR_MAILER_SHARED_SECRET"
  to = "YOUR_TEST_RECIPIENT@gmail.com"
  subject = "Rabai SACCO mailer test"
  textBody = "Your Gmail SMTP mailer is working."
} | ConvertTo-Json

Invoke-RestMethod -Method Post -Uri "http://localhost:8080/send" -ContentType "application/json" -Body $body
```

## Important: local testing versus live subscriptions

A mailer running at `localhost` is reachable only from your own computer. Supabase's hosted Edge Functions cannot call your laptop's localhost address. This local setup lets you verify Gmail SMTP and send local test messages. To send welcome emails to real public subscribers or scheduled campaigns from the live website, the mailer must later be hosted at a public HTTPS address (or securely exposed through a tunnel) and configured as the Supabase mailer endpoint.

## Deploy on Render

Render Free web services block outbound SMTP on ports 465 and 587. This Gmail SMTP service therefore requires a paid Render web-service plan. For free practice, run it locally.

1. Create a Render Web Service connected to `Portfolio-Omar/Rabai-Sacco`.
2. Set **Root Directory** to `gmail-mailer`, **Build Command** to `npm install`, and **Start Command** to `npm start`.
3. Add `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `MAILER_SHARED_SECRET`, and optionally `MAIL_FROM_NAME` as private environment variables.
4. Deploy and test `https://YOUR-SERVICE.onrender.com/health`.

## Connect Supabase when the mailer has a public HTTPS URL

In Supabase → Project Settings → Edge Functions → Secrets, set:

- `RABAI_MAILER_URL` = the public mailer `/send` URL
- `RABAI_MAILER_SECRET` = the same value as `MAILER_SHARED_SECRET`

The existing subscription and campaign Edge Functions send the expected JSON payload to this endpoint. Gmail credentials stay on the mailer server and are not needed in Supabase.

## Security

- Never share or commit `GMAIL_APP_PASSWORD` or `MAILER_SHARED_SECRET`.
- The root repository `.gitignore` excludes `.env` and `.env.*`; only the safe `.env.example` template is committed.
- Revoke the Google App Password in Google Account settings if it is exposed.
- Send only to people who consented, and include a working unsubscribe link in marketing campaigns.
- Gmail has sending limits and is not intended for high-volume bulk marketing.
