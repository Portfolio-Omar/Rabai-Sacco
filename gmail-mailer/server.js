import 'dotenv/config';
import express from 'express';
import nodemailer from 'nodemailer';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '256kb' }));

const port = Number(process.env.PORT || 8080);
const gmailUser = (process.env.GMAIL_USER || '').trim();
const gmailAppPassword = (process.env.GMAIL_APP_PASSWORD || '').replace(/\\s+/g, '');
const sharedSecret = process.env.MAILER_SHARED_SECRET || '';
const fromName = process.env.MAIL_FROM_NAME || 'Rabai SACCO';

let transporter;
function getTransporter() {
  if (!gmailUser || !gmailAppPassword) throw new Error('Gmail sender credentials are not configured.');
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user: gmailUser, pass: gmailAppPassword },
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 20000
    });
  }
  return transporter;
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

app.get('/health', (_req, res) => res.json({ ok: true, service: 'rabai-gmail-mailer' }));

app.post('/send', async (req, res) => {
  try {
    if (!sharedSecret || !safeEqual(String(req.body?.token || ''), sharedSecret)) {
      return res.status(401).json({ success: false, error: 'Unauthorized mail request.' });
    }

    const to = String(req.body?.to || '').trim();
    const subject = String(req.body?.subject || '').trim();
    const htmlBody = String(req.body?.htmlBody || '');
    const textBody = String(req.body?.textBody || '');

    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(to) || to.length > 254) {
      return res.status(400).json({ success: false, error: 'A valid recipient email is required.' });
    }
    if (!subject || subject.length > 180) {
      return res.status(400).json({ success: false, error: 'A subject between 1 and 180 characters is required.' });
    }
    if ((!htmlBody && !textBody) || htmlBody.length > 150000 || textBody.length > 50000) {
      return res.status(400).json({ success: false, error: 'Email content is missing or exceeds the allowed size.' });
    }

    const mailer = getTransporter();
    const info = await mailer.sendMail({
      from: { name: fromName, address: gmailUser },
      to,
      subject,
      text: textBody || 'Please view this message in an HTML-capable email client.',
      ...(htmlBody ? { html: htmlBody } : {})
    });

    return res.json({ success: true, messageId: info.messageId });
  } catch (error) {
    console.error('Gmail delivery failed:', error?.message || error);
    return res.status(502).json({ success: false, error: 'Gmail could not send this message. Check the mailer service logs and Gmail settings.' });
  }
});

app.listen(port, '0.0.0.0', () => {
  console.log(`Rabai Gmail mailer listening on port ${port}`);
});
